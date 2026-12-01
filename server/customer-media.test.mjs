import assert from 'node:assert/strict';
import test from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {apply,businessDate,createDemo,summary} from '../docs/engine.mjs';
import {normalizeClosedLedgerDay} from './closed-ledger.mjs';
import {customerMediaManifestPrefix,customerMediaRowKind,customerMediaSqliteRows,decodeCustomerMedia,maxCustomerMediaBytes,maxEntityCustomerMediaBytes,preserveCustomerMedia,splitCustomerMedia,writeCustomerMediaStatements} from './customer-media.mjs';
import {decodeStoreSections,encodeStoreSections,isMediaNormalizedManifest,maxMediaNormalizedStoreBytes,maxStoreSnapshotBytes,storeStorageUsage,storageUsageFromManifest} from './state-storage.mjs';
import {databaseAdapter,d1RestoreStatements} from './restore-drill.mjs';

const schema=readFileSync(new URL('./schema.sql',import.meta.url),'utf8'),migration=readFileSync(new URL('./migrations/20261201-customer-media.sql',import.meta.url),'utf8');
const at=Date.now()-86_400_000,portrait='data:image/png;base64,'+'AAAA'.repeat(2990),bottlePhoto='data:image/webp;base64,'+'BBBB'.repeat(220),secondPhoto='data:image/jpeg;base64,'+'CCCC'.repeat(200);
function customers(){return [{id:'顧客-1',name:'合成\'😀',photo:portrait,bottleKeeps:[{name:'写真あり',quantity:1.5,unit:'本',photo:bottlePhoto},{name:'明示空白',quantity:0,photo:''}]},{id:'no-photo',name:'写真なし'},{id:'empty-photo',name:'空白',photo:''}];}
function fixture(){let state=createDemo('closed',at);state=apply(state,{type:'open',date:businessDate(at),openingCash:1000},at);state=apply(state,{type:'close',actualCash:summary(state).expectedCash},at+100);delete state.auditLog;state.customers=customers();return state;}
const rowList=storage=>[...storage.mediaRows.values()].map(row=>({row_kind:customerMediaRowKind,payload:JSON.stringify(row)}));
const sectionRows=storage=>[...storage.fields].flatMap(([section,pieces])=>pieces.map((payload,position)=>({section,position,payload})));
const marker=storage=>[{position:0,payload:storage.manifest}];
const meta=revision=>({ledgerSourceRevision:revision,ledgerFormat:1,ledgerOmittedDays:0});
function archive(state){const normalized=normalizeClosedLedgerDay({day:state.closedDays[0],cancellations:[]});assert.ok(normalized);return Object.entries(normalized).flatMap(([row_kind,rows])=>rows.map(row=>({row_kind,payload:JSON.stringify(row)})));}

test('customer and bottle photo references are exact, preserve empty/absent values and fail closed on missing or extra rows',()=>{
  const original=customers(),split=splitCustomerMedia(original);
  assert.equal(split.mediaCount,2);assert.equal(split.mediaBytes,portrait.length+bottlePhoto.length);
  assert.equal(split.fullBytes,Buffer.byteLength(JSON.stringify(original)));assert.ok(!split.json.includes('data:image'));
  assert.deepEqual(decodeCustomerMedia(JSON.parse(split.json),rowList(split)).projected,original);
  assert.throws(()=>decodeCustomerMedia(JSON.parse(split.json),rowList(split).slice(1)),{code:'customer-media-incomplete'});
  assert.throws(()=>decodeCustomerMedia(JSON.parse(split.json),[...rowList(split),{row_kind:customerMediaRowKind,payload:JSON.stringify(['no-photo',-1,secondPhoto])}]),{code:'customer-media-incomplete'});
  assert.throws(()=>decodeCustomerMedia(JSON.parse(split.json),[...rowList(split),rowList(split)[0]]),{code:'customer-media-incomplete'});
  const wrong=rowList(split);wrong[0]={row_kind:customerMediaRowKind,payload:JSON.stringify(['顧客-1',-1,secondPhoto])};
  assert.throws(()=>decodeCustomerMedia(JSON.parse(split.json),wrong),{code:'customer-media-incomplete'});
  assert.throws(()=>splitCustomerMedia([{id:'invalid',photo:'not-a-photo'}]),{code:'customer-media-unavailable'});
  assert.throws(()=>splitCustomerMedia(Array.from({length:Math.ceil(maxCustomerMediaBytes/portrait.length)+1},(_,i)=>({id:String(i),photo:portrait}))),{code:'store-size'});
});

test('V4 customers are detached and media-omitted history writes keep existing image identity, byte accounting and exact restore',()=>{
  const state=fixture(),v3=encodeStoreSections(state,{compact:true}),v4=encodeStoreSections(state,{previousStorage:v3,normalizeMedia:true});
  assert.ok(v4.manifest.startsWith(customerMediaManifestPrefix));assert.equal(isMediaNormalizedManifest(v4.manifest),true);
  assert.equal(v4.totalBytes,Buffer.byteLength(JSON.stringify(state)));assert.equal(v4.mediaCount,2);
  const usage=storeStorageUsage(v4);assert.equal(usage.maxBytes,maxMediaNormalizedStoreBytes);assert.equal(usage.liveBytes+usage.normalizedHistoryBytes+usage.mediaBytes,usage.bytes);
  assert.deepEqual(storageUsageFromManifest(v4.manifest,{revision:2,...meta(2)}),usage);
  assert.equal(usage.liveMaxBytes,maxStoreSnapshotBytes);
  assert.ok(!v4.fields.get('customers').join('').includes('data:image'));
  assert.deepEqual(decodeStoreSections(marker(v4),sectionRows(v4),2,{...meta(2),historyRows:archive(state),mediaRows:rowList(v4)}).state,state);
  assert.throws(()=>decodeStoreSections(marker(v4),sectionRows(v4),2,{...meta(2),historyRows:archive(state)}),{code:'customer-media-incomplete'});
  const partial=decodeStoreSections(marker(v4),sectionRows(v4),2,{...meta(2),omitExternalHistory:true,omitCustomerMedia:true});
  assert.equal(partial.storage.mediaOmitted,true);assert.equal(partial.state.customers[0].photo,'');assert.equal(partial.state.customers[0].bottleKeeps[0].photo,'');
  assert.throws(()=>encodeStoreSections(partial.state,{previousStorage:partial.storage,preserveExternalHistory:true}),{code:'customer-media-scope'});
  const opts={previousStorage:partial.storage,preserveExternalHistory:true,preserveCustomerMedia:true,allowLargeHistory:true};
  const changed=structuredClone(partial.state);changed.customers[0].firstVisitDate='2026-11-30';changed.customers.push({id:'new',name:'新規'});
  const expected=structuredClone(state);expected.customers[0].firstVisitDate='2026-11-30';expected.customers.push({id:'new',name:'新規'});
  const stored=encodeStoreSections(changed,opts);assert.equal(stored.mediaOmitted,true);assert.equal(stored.totalBytes,Buffer.byteLength(JSON.stringify(expected)));
  assert.deepEqual(decodeStoreSections(marker(stored),sectionRows(stored),3,{...meta(3),historyRows:archive(state),mediaRows:rowList(v4)}).state,expected);
  for(const edit of [s=>{s.customers[0].photo=secondPhoto;},s=>{delete s.customers[0].photo;},s=>{s.customers.shift();},s=>{s.customers[0].bottleKeeps.reverse();},s=>{s.customers[0].bottleKeeps[0].name='別ボトル';},s=>{s.customers[1].photo=secondPhoto;}]){
    const altered=structuredClone(partial.state);edit(altered);assert.throws(()=>encodeStoreSections(altered,opts),{code:'customer-media-scope'});
  }
  assert.throws(()=>decodeStoreSections(marker(v4),sectionRows(v4),2,{...meta(2),omitExternalHistory:true,omitCustomerMedia:true,mediaRows:rowList(v4)}),{code:'state-incomplete'});
});

test('media row add/change/delete is atomic, untouched row payload is stable, omitted writes generate no media SQL',async t=>{
  const sqlite=new DatabaseSync(':memory:');t.after(()=>sqlite.close());sqlite.exec(schema);sqlite.exec(migration);sqlite.exec(migration);
  sqlite.prepare('INSERT INTO np_stores(id,name,owner_uid,revision,created_at) VALUES(?,?,?,?,?)').run('s','synthetic','owner',1,at);
  const db=databaseAdapter(sqlite),state=fixture(),v3=encodeStoreSections(state,{compact:true}),v4=encodeStoreSections(state,{previousStorage:v3,normalizeMedia:true});
  await db.batch(writeCustomerMediaStatements(db,'s',v4,v3,2,'1',[]));
  const original=customerMediaSqliteRows(sqlite,'s');assert.equal(original.length,2);
  const amended=structuredClone(state);amended.customers[0].photo=secondPhoto;delete amended.customers[0].bottleKeeps[0].photo;amended.customers[1].photo=portrait;
  const next=encodeStoreSections(amended,{previousStorage:v4});
  sqlite.exec(`CREATE TRIGGER reject_media BEFORE INSERT ON np_customer_media BEGIN SELECT RAISE(ABORT,'synthetic media failure');END;`);
  await assert.rejects(db.batch(writeCustomerMediaStatements(db,'s',next,v4,3,'1',[])),/synthetic media failure/);
  assert.deepEqual(customerMediaSqliteRows(sqlite,'s'),original);
  sqlite.exec('DROP TRIGGER reject_media');
  await db.batch(writeCustomerMediaStatements(db,'s',next,v4,3,'1',[]));
  assert.deepEqual(decodeStoreSections(marker(next),sectionRows(next),3,{...meta(3),historyRows:archive(state),mediaRows:customerMediaSqliteRows(sqlite,'s')}).state,amended);
  const partial=decodeStoreSections(marker(next),sectionRows(next),3,{...meta(3),omitExternalHistory:true,omitCustomerMedia:true});
  const preserved=encodeStoreSections(partial.state,{previousStorage:partial.storage,preserveExternalHistory:true,preserveCustomerMedia:true,allowLargeHistory:true});
  assert.deepEqual(writeCustomerMediaStatements(db,'s',preserved,partial.storage,4,'1',[]),[]);
  // The downloadable recovery SQL must not attempt an INSERT into the
  // generated byte_count column; D1 recomputes it from the exact payload.
  const exported=new DatabaseSync(':memory:');t.after(()=>exported.close());
  for(const sql of d1RestoreStatements(sqlite))exported.exec(sql);
  assert.deepEqual(customerMediaSqliteRows(exported,'s'),customerMediaSqliteRows(sqlite,'s'));
  assert.equal(exported.prepare('SELECT SUM(byte_count) bytes FROM np_customer_media WHERE store_id=?').get('s').bytes,next.mediaBytes);
});


test('V5 enlarges only the image allocation: V4 rejects the same data while V5 preserves every omitted reference',()=>{
  const count=Math.ceil(maxCustomerMediaBytes/portrait.length)+1;
  const large=Array.from({length:count},(_,i)=>({id:'large-media-'+i,photo:portrait}));
  assert.throws(()=>splitCustomerMedia(large),{code:'store-size'});
  const options={maxBytes:maxEntityCustomerMediaBytes};
  const split=splitCustomerMedia(large,options);
  assert.equal(split.mediaCount,count);
  assert.ok(split.mediaBytes>maxCustomerMediaBytes&&split.mediaBytes<maxEntityCustomerMediaBytes);
  const parsed=JSON.parse(split.json);
  assert.throws(()=>decodeCustomerMedia(parsed,[],{omit:true}),{code:'store-size'});
  const decoded=decodeCustomerMedia(parsed,[],{omit:true,...options});
  assert.equal(decoded.projected.every(row=>row.photo===''),true);
  assert.throws(()=>preserveCustomerMedia(decoded.projected,decoded),{code:'store-size'});
  const preserved=preserveCustomerMedia(decoded.projected,decoded,options);
  assert.equal(preserved.mediaBytes,split.mediaBytes);
  assert.equal(preserved.fullBytes,split.fullBytes);
  assert.equal(preserved.json,split.json);
  assert.equal(preserved.mediaRows.size,0);
  const above=Array.from({length:Math.ceil(maxEntityCustomerMediaBytes/portrait.length)+1},(_,i)=>({id:'too-large-media-'+i,photo:portrait}));
  assert.throws(()=>splitCustomerMedia(above,options),{code:'store-size'});
});
