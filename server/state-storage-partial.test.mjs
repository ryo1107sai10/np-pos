import assert from 'node:assert/strict';
import test from 'node:test';
import {apply,createDemo,quote,summary,businessDate} from '../docs/engine.mjs';
import {normalizeClosedLedgerDay,appendClosedLedgerStatements,closedLedgerTables} from './closed-ledger.mjs';
import {appendArchiveIndexStatements} from './archive-history.mjs';
import {createStore,migrateState,compactClosedHistory,readState} from './database.mjs';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {databaseAdapter} from './restore-drill.mjs';
import {encodeStoreSections,decodeStoreSections,storeStorageUsage,storageUsageFromManifest,normalizedSectionManifestPrefix,maxStoreSnapshotBytes,maxFullStateBytes,maxNormalizedHistoryBytes,maxNormalizedStoreBytes} from './state-storage.mjs';

function fixture(){
  const at=Date.now()-86_400_000;
  let state=createDemo('closed',at);
  const step=(action,offset=0)=>{state=apply(state,action,at+offset);};
  step({type:'open',openingCash:1000,date:businessDate(at)});
  step({type:'seat',tableIds:['a1'],guests:1,setId:'set60'},100);
  const ticketId=state.tickets.at(-1).id;
  step({type:'settle',ticketId,payments:[{method:'cash',amount:quote(state,ticketId).remaining}]},200);
  step({type:'depart',ticketId},300);step({type:'close',actualCash:summary(state).expectedCash},400);
  delete state.auditLog;return state;
}
function archivedRows(state){
  return state.closedDays.flatMap(day=>{
    const normalized=normalizeClosedLedgerDay({day,cancellations:(state.cancelledSettlements??[]).filter(row=>row.date===day.date)});
    assert.ok(normalized);
    return Object.entries(normalized).flatMap(([row_kind,values])=>values.map(value=>({row_kind,payload:JSON.stringify(value)})));
  });
}
const sections=storage=>[...storage.fields].flatMap(([section,pieces])=>pieces.map((payload,position)=>({section,position,payload})));
const marker=storage=>[{position:0,payload:storage.manifest}];
const meta=revision=>({revision,ledgerSourceRevision:revision,ledgerFormat:1,ledgerOmittedDays:0});

test('V3 omitted archive is explicit, immutable, and full reconstitution is exact after a scoped live save',()=>{
  const state=fixture(),storage=encodeStoreSections(state,{compact:true}),historyRows=archivedRows(state);
  const revision=1,partial=decodeStoreSections(marker(storage),sections(storage),revision,{...meta(revision),omitExternalHistory:true});
  assert.equal(partial.storage.historyOmitted,true);
  assert.deepEqual(partial.state.closedDays,[]);
  assert.equal(partial.storage.compareFields.has('closedDays'),false);
  assert.equal(partial.storage.totalBytes,storage.totalBytes);
  assert.deepEqual(partial.storage.externalEntry,storage.externalEntry);
  assert.deepEqual(storageUsageFromManifest(storage.manifest,meta(revision)),storeStorageUsage(partial.storage));
  assert.deepEqual(decodeStoreSections(marker(storage),sections(storage),revision,{...meta(revision),historyRows}).state,state);
  assert.throws(()=>decodeStoreSections(marker(storage),sections(storage),revision,{...meta(revision),omitExternalHistory:true,historyRows}),{code:'state-incomplete'});
  assert.throws(()=>decodeStoreSections(marker(storage),sections(storage),revision,{...meta(0),omitExternalHistory:true}),{code:'state-incomplete'});
  assert.throws(()=>encodeStoreSections(partial.state,{previousStorage:partial.storage}),{code:'history-scope'});
  assert.throws(()=>encodeStoreSections(partial.state,{previousStorage:storage,preserveExternalHistory:true}),{code:'history-scope'});
  assert.throws(()=>encodeStoreSections({...partial.state,closedDays:state.closedDays},{previousStorage:partial.storage,preserveExternalHistory:true}),{code:'history-scope'});
  assert.throws(()=>encodeStoreSections({...partial.state,cancelledSettlements:[{date:state.day.date}]},{previousStorage:partial.storage,preserveExternalHistory:true}),{code:'history-scope'});
  const edited={...partial.state,serialCheck:'🪄局所変更'};
  const nextStorage=encodeStoreSections(edited,{previousStorage:partial.storage,preserveExternalHistory:true});
  assert.equal(nextStorage.fields.has('closedDays'),false);
  assert.deepEqual(nextStorage.externalEntry,storage.externalEntry);
  const expected={...state,serialCheck:edited.serialCheck};
  const restored=decodeStoreSections(marker(nextStorage),sections(nextStorage),revision+1,{...meta(revision+1),historyRows});
  assert.deepEqual(restored.state,expected);
  assert.equal(nextStorage.totalBytes,Buffer.byteLength(JSON.stringify(expected)));
  const v2=encodeStoreSections(state);
  const old=decodeStoreSections(marker(v2),sections(v2),revision,{omitExternalHistory:true});
  assert.notEqual(old.storage.historyOmitted,true);assert.deepEqual(old.state,state);
});

test('V3 full-compatibility ceiling, independent history/live quotas and marker bounds are explicit',()=>{
  const state=fixture(),original=encodeStoreSections(state,{compact:true});
  const partial=decodeStoreSections(marker(original),sections(original),1,{...meta(1),omitExternalHistory:true});
  const inflated={...state,syntheticCapacityProbe:'x'.repeat(maxStoreSnapshotBytes)};
  assert.throws(()=>encodeStoreSections(inflated),{code:'store-size'});
  assert.throws(()=>encodeStoreSections({...partial.state,syntheticCapacityProbe:inflated.syntheticCapacityProbe},{previousStorage:partial.storage,preserveExternalHistory:true}),{code:'store-size'});
  const usage=storeStorageUsage(original);
  assert.equal(usage.liveMaxBytes,maxStoreSnapshotBytes);assert.equal(usage.historyMaxBytes,maxNormalizedHistoryBytes);
  assert.equal(usage.maxBytes,maxNormalizedStoreBytes);assert.equal(usage.fullStateMaxBytes,maxFullStateBytes);assert.equal(usage.fullStateAvailable,true);
  assert.equal(usage.liveBytes+usage.normalizedHistoryBytes,usage.bytes);
  // Corrupt/forward-format total still permits a bounded diagnostic, but no
  // complete payload assembly or subsequent write behind the compatibility cap.
  const manifest=JSON.parse(original.manifest.slice(normalizedSectionManifestPrefix.length));
  const entry=manifest.entries.find(item=>item.external);
  const extra=maxFullStateBytes+1-manifest.totalBytes;
  manifest.totalBytes+=extra;entry.bytes+=extra;
  const oversized=normalizedSectionManifestPrefix+JSON.stringify(manifest);
  assert.equal(storageUsageFromManifest(oversized,meta(1)).fullStateAvailable,false);
  assert.throws(()=>decodeStoreSections([{position:0,payload:oversized}],sections(original),1,meta(1)),{code:'full-state-size'});
  const limited=decodeStoreSections([{position:0,payload:oversized}],sections(original),1,{...meta(1),omitExternalHistory:true});
  assert.throws(()=>encodeStoreSections(limited.state,{previousStorage:limited.storage,preserveExternalHistory:true}),{code:'store-size'});
  assert.equal(encodeStoreSections(limited.state,{previousStorage:limited.storage,preserveExternalHistory:true,allowLargeHistory:true}).totalBytes,manifest.totalBytes);
  assert.throws(()=>decodeStoreSections([{position:0,payload:oversized}],sections(original),1,{...meta(1),historyRows:archivedRows(state),allowLargeRestore:true}),{code:'state-incomplete'});
  // An independently oversized archive is rejected even below its combined
  // allowance, and an explicit scoped save cannot bypass that quota.
  const archiveExtra=maxNormalizedHistoryBytes+1-entry.bytes;
  entry.bytes+=archiveExtra;manifest.totalBytes+=archiveExtra;
  const archiveOversized=normalizedSectionManifestPrefix+JSON.stringify(manifest);
  assert.ok(manifest.totalBytes<maxNormalizedStoreBytes);
  const archivePartial=decodeStoreSections([{position:0,payload:archiveOversized}],sections(original),1,{...meta(1),omitExternalHistory:true});
  assert.throws(()=>encodeStoreSections(archivePartial.state,{previousStorage:archivePartial.storage,preserveExternalHistory:true,allowLargeHistory:true}),{code:'store-size'});
  assert.throws(()=>decodeStoreSections([{position:0,payload:archiveOversized}],sections(original),1,{...meta(1),allowLargeRestore:true}),{code:'store-size'});
  entry.dates.push(entry.dates[0]);
  assert.throws(()=>storageUsageFromManifest(normalizedSectionManifestPrefix+JSON.stringify(manifest),meta(1)),{code:'state-incomplete'});
});

test('scoped closed-day append preserves exact row ordering and size, rejects duplicate/history edits',()=>{
  const previous=fixture(),old=encodeStoreSections(previous,{compact:true});
  const partial=decodeStoreSections(marker(old),sections(old),1,{...meta(1),omitExternalHistory:true});
  let next=previous;
  const at=Date.parse(previous.day.date+'T12:00:00+09:00')+86_400_000;
  next=apply(next,{type:'open',openingCash:1000,date:businessDate(at)},at);
  next=apply(next,{type:'seat',tableIds:['a1'],guests:2,setId:'set60'},at+100);
  const ticketId=next.tickets.at(-1).id;
  next=apply(next,{type:'settle',ticketId,payments:[{method:'cash',amount:quote(next,ticketId).remaining}]},at+200);
  next=apply(next,{type:'depart',ticketId},at+300);
  next=apply(next,{type:'close',actualCash:summary(next).expectedCash},at+400);delete next.auditLog;
  assert.equal(next.closedDays.length,2);
  const scoped={...next,closedDays:[next.closedDays[0]]};
  const appended=encodeStoreSections(scoped,{previousStorage:partial.storage,preserveExternalHistory:true,appendExternalDay:true,allowLargeHistory:true});
  assert.equal(appended.appendedExternalDate,next.day.date);
  assert.deepEqual(appended.externalEntry.dates,next.closedDays.map(row=>row.date));
  assert.equal(appended.externalEntry.bytes,Buffer.byteLength(JSON.stringify([...next.closedDays].reverse())));
  assert.equal(appended.totalBytes,Buffer.byteLength(JSON.stringify(next)));
  assert.deepEqual(decodeStoreSections(marker(appended),sections(appended),2,{...meta(2),historyRows:archivedRows(next)}).state,next);
  const appendOptions={previousStorage:partial.storage,preserveExternalHistory:true,appendExternalDay:true,allowLargeHistory:true};
  assert.throws(()=>encodeStoreSections({...previous,closedDays:[previous.closedDays[0]]},appendOptions),{code:'history-append-unavailable'});
  assert.throws(()=>encodeStoreSections(next,appendOptions),{code:'history-scope'});
  assert.throws(()=>encodeStoreSections({...scoped,day:{...scoped.day,status:'open'}},appendOptions),{code:'history-append-unavailable'});
  assert.throws(()=>encodeStoreSections({...scoped,cancelledSettlements:[{date:next.day.date}]},appendOptions),{code:'history-append-unavailable'});
});

test('scoped append SQL writes only the additional date, advances fences and rolls back on conflicts',async t=>{
  const sqlite=new DatabaseSync(':memory:');t.after(()=>sqlite.close());
  sqlite.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
  const db=databaseAdapter(sqlite),actor={uid:'append-test-owner',email:'append-test@example.test'};
  const storeId=(await createStore(db,actor,'append fixture')).store.id;
  const old=await migrateState(db,actor,storeId,{operationId:'append-test-initial',snapshot:fixture()});
  const compact=await compactClosedHistory(db,actor,storeId,{operationId:'append-test-compact',expectedRevision:old.revision,reason:'append fixture'});
  const previous=compact.state,revision=compact.revision+1;
  const prior=encodeStoreSections(previous,{compact:true});
  const partial=decodeStoreSections(marker(prior),sections(prior),compact.revision,{...meta(compact.revision),omitExternalHistory:true});
  Object.assign(partial.storage,{archiveSourceRevision:compact.revision,archiveRevision:compact.revision,ledgerSourceRevision:compact.revision,ledgerRevision:compact.revision,ledgerFormat:1,ledgerOmittedDays:0});
  const at=Date.parse(previous.day.date+'T12:00:00+09:00')+86_400_000;
  let next=apply(previous,{type:'open',date:businessDate(at),openingCash:1000},at);
  next=apply(next,{type:'seat',tableIds:['a1'],guests:1,setId:'set60'},at+100);
  const ticketId=next.tickets.at(-1).id;
  next=apply(next,{type:'settle',ticketId,payments:[{method:'cash',amount:quote(next,ticketId).remaining}]},at+200);
  next=apply(next,{type:'depart',ticketId},at+300);
  next=apply(next,{type:'close',actualCash:summary(next).expectedCash},at+400);delete next.auditLog;
  const scoped={...next,closedDays:[next.closedDays[0]]};
  const append=encodeStoreSections(scoped,{previousStorage:partial.storage,preserveExternalHistory:true,appendExternalDay:true,allowLargeHistory:true});
  const oldDate=previous.closedDays[0].date;
  const readOld=()=>Object.fromEntries([...Object.values(closedLedgerTables).map(({name})=>name),'np_archive_days','np_archive_tickets'].map(table=>[table,sqlite.prepare(`SELECT * FROM ${table} WHERE store_id=? AND business_date=?`).all(storeId,oldDate)]));
  const before=readOld();
  const statements=()=>[...appendArchiveIndexStatements(db,storeId,scoped,append,partial.storage,revision,'1',[]),...appendClosedLedgerStatements(db,storeId,scoped,append,partial.storage,revision,'1',[])];
  // A failed child INSERT must roll back the new day and the projection fence.
  sqlite.exec(`CREATE TRIGGER append_rejected BEFORE INSERT ON np_closed_ledger_lines BEGIN SELECT RAISE(ABORT,'synthetic child failure'); END;`);
  await assert.rejects(db.batch(statements()),/synthetic child failure/);
  assert.equal(sqlite.prepare('SELECT count(*) n FROM np_closed_ledger_days WHERE store_id=?').get(storeId).n,1);
  assert.equal(sqlite.prepare('SELECT count(*) n FROM np_archive_days WHERE store_id=?').get(storeId).n,1);
  assert.equal(sqlite.prepare('SELECT ledger_revision FROM np_closed_ledger_projection WHERE store_id=?').get(storeId).ledger_revision,compact.revision);
  sqlite.exec('DROP TRIGGER append_rejected');
  // Complete a synthetic successful scoped transaction, with canonical data
  // and the two append helpers in the same batch (no production fixture).
  await db.batch([...statements(),db.prepare('UPDATE np_state_chunks SET payload=? WHERE store_id=? AND position=0').bind(append.manifest,storeId),db.prepare('DELETE FROM np_state_sections WHERE store_id=?').bind(storeId),...sections(append).map(row=>db.prepare('INSERT INTO np_state_sections(store_id,section,position,payload) VALUES(?,?,?,?)').bind(storeId,row.section,row.position,row.payload)),db.prepare('UPDATE np_stores SET revision=? WHERE id=?').bind(revision,storeId)]);
  assert.deepEqual(readOld(),before);
  assert.equal(sqlite.prepare('SELECT archive_revision FROM np_archive_projection WHERE store_id=?').get(storeId).archive_revision,revision);
  assert.equal(sqlite.prepare('SELECT ledger_revision FROM np_closed_ledger_projection WHERE store_id=?').get(storeId).ledger_revision,revision);
  assert.deepEqual((await readState(db,actor,storeId)).state,next);
  await assert.rejects(db.batch(statements()),/UNIQUE/);
  assert.deepEqual(readOld(),before);
});
