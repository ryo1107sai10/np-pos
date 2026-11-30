import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { apply, businessDate, createDemo, quote, summary } from '../docs/engine.mjs';
import { applyCommand, compactClosedHistory, createStore, inviteMember, listArchiveHistory,listStores, migrateState, readState } from './database.mjs';
import { databaseAdapter } from './restore-drill.mjs';
import { decodeStoreSections, encodeStoreSections, maxStoreSnapshotBytes, maxFullStateBytes, sectionManifestPrefix, storeStorageUsage } from './state-storage.mjs';
import { runDailyBackup } from './daily-backup.mjs';
import { restoreArchives } from './restore-backup.mjs';
import { backupPrefix } from './backup-format.mjs';

const schema = readFileSync(new URL('./schema.sql',import.meta.url),'utf8');
const migration = readFileSync(new URL('./migrations/20261130-state-sections.sql',import.meta.url),'utf8');
const owner = {uid:'storage-test-owner',email:'storage-owner@example.test'};
const staff = {uid:'storage-test-staff',email:'storage-staff@example.test'};
const photo = 'data:image/png;base64,' + 'AAAA'.repeat(2990);
const minute = 60_000;
const command = (db,actor,storeId,revision,command,operationId=crypto.randomUUID(),extra={}) =>
  applyCommand(db,actor,storeId,{expectedRevision:revision,operationId,command,...extra});

function memoryDatabase(t) {
  const sqlite = new DatabaseSync(':memory:');
  t.after(()=>sqlite.close());
  sqlite.exec(schema);
  return {sqlite,db:databaseAdapter(sqlite)};
}

function insertLegacySnapshot(sqlite,storeId,state) {
  const json = JSON.stringify(state);
  const chunks = [];
  for (let start=0; start<json.length;) {
    let end = Math.min(start+200_000,json.length);
    if (end<json.length && /[\uD800-\uDBFF]/.test(json[end-1])) end--;
    chunks.push(json.slice(start,end)); start=end;
  }
  const insert = sqlite.prepare('INSERT INTO np_state_chunks (store_id,position,payload) VALUES (?,?,?)');
  chunks.forEach((payload,position)=>insert.run(storeId,position,payload));
  sqlite.prepare(`INSERT INTO np_operations (store_id,operation_id,actor_uid,operation,fingerprint,revision,recorded_at)
    VALUES (?,?,?,?,?,1,?)`).run(storeId,'legacy-snapshot-commit',owner.uid,'migrate','legacy-fingerprint',Date.now());
  sqlite.prepare('UPDATE np_stores SET revision = 1 WHERE id = ?').run(storeId);
}

function syntheticCustomers(state,count) {
  return Array.from({length:count},(_,index)=>({id:`synthetic-customer-${index}`,name:`合成顧客 ${index} 🪄`,photo,
    memo:'写真と履歴の分割検証用',firstVisitDate:'',createdAt:0,updatedAt:0,createdByUid:owner.uid}));
}

// Build legitimate daily archives with the business engine, not invented totals.
function yearFixture({active=true}={}) {
  const time = Date.now();
  const earliest = time - 365*24*60*minute;
  let state = createDemo('closed',earliest);
  for (let index=0;index<365;index++) {
    const at = earliest + index*24*60*minute;
    const step = (action,offset=0)=>{state=apply(state,action,at+offset*minute);};
    step({type:'open',date:businessDate(at),openingCash:20000});
    step({type:'seat',tableIds:['a1'],guests:1,setId:'set60'},1);
    const ticketId = state.tickets.at(-1).id;
    step({type:'settle',ticketId,payments:[{method:'cash',amount:quote(state,ticketId).remaining}]},15);
    step({type:'depart',ticketId},16);
    step({type:'close',actualCash:summary(state).expectedCash},17);
    // Cloud stores keep audit separately; this fixture does not duplicate the ledger in state.
    delete state.auditLog;
  }
  if(!active){state.customers=syntheticCustomers(state,640);delete state.auditLog;return state;}
  state = apply(state,{type:'open',date:businessDate(time),openingCash:20000},time);
  state.layoutAreas = ['フロア1','フロア2','フロア3'];
  state.tables = Array.from({length:30},(_,index)=>({id:`table-${crypto.randomUUID()}`,name:`卓${index+1}`,
    area:state.layoutAreas[Math.floor(index/10)],capacity:4,x:index%10%4*3,y:Math.floor(index%10/4)*2}));
  for (const table of state.tables) state=apply(state,{type:'seat',tableIds:[table.id],guests:1,setId:'set60'},time);
  state.customers=syntheticCustomers(state,640);
  delete state.auditLog;
  return state;
}

function encryptedFixtureBucket() {
  const objects = new Map();
  return {objects,async head(key){return objects.has(key)?{}:null;},async put(key,value){
    if(objects.has(key))return null;
    objects.set(key,Uint8Array.from(value));return {};
  },async get(key){return objects.has(key)?{arrayBuffer:async()=>objects.get(key).slice().buffer}:null;},
  read:key=>objects.get(key)};
}

async function restoreFixture(t,db,storeId) {
  const bucket=encryptedFixtureBucket();
  const secret='39'.repeat(32);
  const day='2026-11-30';
  const start=Date.parse(`${day}T06:15:00+09:00`);
  const marker=`${backupPrefix}/${day}/complete.npb`;
  for(let tick=0;tick<160&&!bucket.objects.has(marker);tick++)await runDailyBackup({DB:db,NP_POS_BACKUPS:bucket,
    NP_POS_BACKUP_KEY:secret,NP_POS_BACKUP_RUN:'1'},{now:start+tick*minute});
  assert.ok(bucket.objects.has(marker));
  const restored=new DatabaseSync(':memory:');
  t.after(()=>restored.close());
  await restoreArchives(restored,secret,day,[storeId],bucket.read);
  return databaseAdapter(restored);
}

test('legacy chunked snapshot is still readable, backed up, and migrates in one successful revision',async(t)=>{
  const {sqlite,db}=memoryDatabase(t);
  const storeId=(await createStore(db,owner,'旧保存形式の検証')).store.id;
  const state=createDemo('closed');
  state.customers=syntheticCustomers(state,40);
  insertLegacySnapshot(sqlite,storeId,state);
  // Verify that the additive migration is repeatable and does not touch legacy data.
  sqlite.exec('DROP TABLE np_state_sections');sqlite.exec(migration);sqlite.exec(migration);
  const oldRows=sqlite.prepare('SELECT * FROM np_state_chunks WHERE store_id = ? ORDER BY position').all(storeId);
  assert.ok(oldRows.length>1);
  assert.deepEqual((await readState(db,owner,storeId)).state,state);
  assert.equal((await listArchiveHistory(db,owner,storeId)).source,'canonical-fallback');
  const restored=await restoreFixture(t,db,storeId);
  assert.deepEqual((await readState(restored,owner,storeId)).state,state);
  await assert.rejects(command(db,owner,storeId,1,{type:'stockAdjust',stockId:'nonexistent',quantity:1,reason:'検証'}),{code:'rejected-command'});
  assert.deepEqual(sqlite.prepare('SELECT * FROM np_state_chunks WHERE store_id = ? ORDER BY position').all(storeId),oldRows);
  const operationId='legacy-migration-batch-retry';
  sqlite.exec(`CREATE TRIGGER reject_test_storage_write BEFORE INSERT ON np_state_sections
    WHEN NEW.section='day' BEGIN SELECT RAISE(ABORT,'Synthetic storage transaction failure'); END;`);
  await assert.rejects(command(db,owner,storeId,1,{type:'open',openingCash:1000},operationId),/Synthetic storage transaction failure/);
  assert.deepEqual(sqlite.prepare('SELECT * FROM np_state_chunks WHERE store_id = ? ORDER BY position').all(storeId),oldRows);
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM np_state_sections WHERE store_id = ?').get(storeId).n,0);
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM np_operations WHERE store_id = ?').get(storeId).n,1);
  assert.equal((await readState(db,owner,storeId)).revision,1);
  sqlite.exec('DROP TRIGGER reject_test_storage_write');
  const saved=await command(db,owner,storeId,1,{type:'open',openingCash:1000},operationId);
  assert.equal(saved.revision,2);
  assert.deepEqual(saved.state.customers,state.customers);
  assert.equal(saved.state.day.openingCash,1000);
  assert.equal((await listArchiveHistory(db,owner,storeId)).source,'indexed');
  const marker=sqlite.prepare('SELECT payload FROM np_state_chunks WHERE store_id = ?').all(storeId);
  assert.equal(marker.length,1);assert.ok(marker[0].payload.startsWith(sectionManifestPrefix));
  // An old Worker cannot interpret a v2 marker as a valid business snapshot.
  assert.throws(()=>JSON.parse(marker[0].payload));
  assert.ok(sqlite.prepare('SELECT count(*) AS n FROM np_state_sections WHERE store_id = ?').get(storeId).n>1);
});

test('one year, 640 customer photos, 30 occupied tables and five concurrent orders survive the old 7 MiB ceiling',async(t)=>{
  const {sqlite,db}=memoryDatabase(t);
  const storeId=(await createStore(db,owner,'大容量検証店')).store.id;
  const state=yearFixture();
  const migrated=await migrateState(db,owner,storeId,{operationId:'large-state-migration',snapshot:state});
  assert.ok(migrated.storage.bytes>7*1024*1024);
  assert.equal(migrated.storage.maxBytes,maxStoreSnapshotBytes);
  assert.equal(migrated.state.closedDays.length,365);
  assert.equal(migrated.state.customers.length,640);
  assert.equal(migrated.state.tickets.length,30);
  const large=migrated.state;
  const orderId='large-state-order-retry';
  const added=await command(db,owner,storeId,migrated.revision,{type:'saveCustomer',customer:{name:'追加合成顧客',photo}});
  assert.equal(added.state.customers.length,641);
  const statements=[];
  const traced={...db,prepare(sql){statements.push(sql);return db.prepare(sql);}};
  const firstArchive=await listArchiveHistory(traced,owner,storeId,{limit:30});
  assert.equal(firstArchive.source,'indexed');assert.equal(firstArchive.days.length,30);
  assert.ok(firstArchive.nextBefore);
  assert.ok(Buffer.byteLength(JSON.stringify(firstArchive))<12_000);
  t.diagnostic(`30営業日の索引応答 ${Buffer.byteLength(JSON.stringify(firstArchive))} bytes; 正本 ${added.storage.bytes} bytes`);
  assert.ok(statements.every(sql=>!sql.includes('np_state_sections')&&!sql.includes('np_state_chunks')));
  assert.deepEqual(firstArchive.days.map(({date,sales,ticketCount})=>({date,sales,ticketCount})),
    added.state.closedDays.slice(0,30).map(({date,sales,tickets})=>({date,sales,ticketCount:tickets})));
  // Confirm ordinary order writes do not rewrite bulky customer/history sections.
  sqlite.exec(`CREATE TABLE storage_write_log (section TEXT);
    CREATE TRIGGER storage_update_log AFTER UPDATE ON np_state_sections BEGIN INSERT INTO storage_write_log VALUES (NEW.section); END;
    CREATE TRIGGER storage_insert_log AFTER INSERT ON np_state_sections BEGIN INSERT INTO storage_write_log VALUES (NEW.section); END;
    CREATE TRIGGER archive_insert_log AFTER INSERT ON np_archive_days BEGIN INSERT INTO storage_write_log VALUES ('archive-days'); END;
    CREATE TRIGGER archive_delete_log AFTER DELETE ON np_archive_days BEGIN INSERT INTO storage_write_log VALUES ('archive-days'); END;
    CREATE TRIGGER archive_ticket_insert_log AFTER INSERT ON np_archive_tickets BEGIN INSERT INTO storage_write_log VALUES ('archive-tickets'); END;
    CREATE TRIGGER archive_ticket_delete_log AFTER DELETE ON np_archive_tickets BEGIN INSERT INTO storage_write_log VALUES ('archive-tickets'); END;`);
  const actors=[owner,...Array.from({length:4},(_,i)=>({uid:`storage-order-${i}`,email:`storage-order-${i}@example.test`}))];
  for(const actor of actors.slice(1)){await inviteMember(db,owner,storeId,actor.email,'staff');await listStores(db,actor);}
  const results=await Promise.all(actors.map((actor,i)=>command(db,actor,storeId,added.revision,
    {type:'order',ticketId:large.tickets[0].id,items:[{menuId:'highball',quantity:1,castIds:[]}]},`${orderId}-${i}`,{allowConcurrentOrder:true})));
  assert.equal(new Set(results.map(({revision})=>revision)).size,5);
  const saved=await readState(db,owner,storeId);
  assert.equal(saved.revision,added.revision+5);
  const secondArchive=await listArchiveHistory(db,owner,storeId,{limit:30,before:firstArchive.nextBefore,revision:firstArchive.revision});
  // Live orders do not invalidate archive cursors or rewrite frozen days.
  assert.equal(secondArchive.revision,firstArchive.revision);
  assert.equal(secondArchive.days.length,30);
  assert.ok(secondArchive.days.every(row=>row.date<firstArchive.nextBefore));
  await assert.rejects(listArchiveHistory(db,actors[1],storeId),{code:'forbidden'});
  const archived=await listArchiveHistory(db,owner,storeId,{date:firstArchive.days[0].date,revision:firstArchive.revision});
  assert.equal(archived.day.detailsComplete,true);assert.equal(archived.tickets.length,1);
  assert.equal(archived.tickets[0].total,archived.day.sales);
  assert.equal(saved.state.tickets[0].lines.filter(({menuId})=>menuId==='highball').length,5);
  assert.deepEqual(saved.state.customers,added.state.customers);
  assert.deepEqual(saved.state.closedDays,large.closedDays);
  assert.equal(sqlite.prepare("SELECT count(*) AS n FROM storage_write_log WHERE section IN ('customers','closedDays')").get().n,0);
  assert.equal(sqlite.prepare("SELECT count(*) AS n FROM storage_write_log WHERE section IN ('archive-days','archive-tickets')").get().n,0);
  assert.equal((await readState(db,actors[1],storeId)).storage,undefined);
  const retry=await command(db,owner,storeId,added.revision,{type:'order',ticketId:large.tickets[0].id,items:[{menuId:'highball',quantity:1,castIds:[]}]},`${orderId}-0`,{allowConcurrentOrder:true});
  assert.equal(retry.revision,saved.revision);
  const restored=await restoreFixture(t,db,storeId);
  assert.deepEqual(await readState(restored,owner,storeId),saved);
  assert.deepEqual(await readState(restored,actors[1],storeId),await readState(db,actors[1],storeId));
  const rebuilt=await listArchiveHistory(restored,owner,storeId,{limit:30});
  assert.equal(rebuilt.source,'indexed');assert.deepEqual(rebuilt.days,firstArchive.days);
  // Restored cursors are invalidated; data and administrator scope survive.
  assert.equal(rebuilt.revision,saved.revision);
  await assert.rejects(listArchiveHistory(restored,actors[1],storeId),{code:'forbidden'});
  t.diagnostic(`合成データ ${saved.storage.bytes} bytes・365日・写真641件・30卓・5端末・復元一致`);
});

test('manifest detects incomplete sections; oversized writes are rejected without changing the revision',async(t)=>{
  const {sqlite,db}=memoryDatabase(t);
  const storeId=(await createStore(db,owner,'容量境界と欠損検証')).store.id;
  const state=createDemo('closed');
  assert.equal(storeStorageUsage(encodeStoreSections(state)).warning,false);
  assert.equal(storeStorageUsage(encodeStoreSections({...state,largeSyntheticField:'x'.repeat(12*1024*1024)})).warning,true);
  assert.throws(()=>encodeStoreSections({...state,unexpectedLargeField:'x'.repeat(maxStoreSnapshotBytes)}),{code:'store-size'});
  await assert.rejects(migrateState(db,owner,storeId,{operationId:'oversize-storage-attempt',snapshot:{...state,unexpectedLargeField:'x'.repeat(maxStoreSnapshotBytes)}}),{code:'store-size'});
  assert.equal((await readState(db,owner,storeId)).revision,0);
  const next=await command(db,owner,storeId,0,{type:'open',openingCash:1000});
  sqlite.prepare("DELETE FROM np_state_sections WHERE store_id = ? AND section = 'stock'").run(storeId);
  await assert.rejects(readState(db,owner,storeId),{code:'state-incomplete'});
  await assert.rejects(command(db,owner,storeId,next.revision,{type:'close',actualCash:1000}),{code:'state-incomplete'});
  assert.equal(sqlite.prepare('SELECT revision FROM np_stores WHERE id=?').get(storeId).revision,next.revision);
});

test('section encoder retains surrogate pairs and reverse history order',()=>{
  const state={...createDemo('closed'),movements:[{id:'new',reason:'新'.repeat(200_000)},{id:'old',reason:'🪄'.repeat(110_000)}]};
  const storage=encodeStoreSections(state);
  const rows=[...storage.fields].flatMap(([section,items])=>items.map((payload,position)=>({section,position,payload})));
  for(const {payload} of rows)assert.ok(!/[\uD800-\uDBFF]$/.test(payload));
  const decoded=decodeStoreSections([{position:0,payload:storage.manifest}],rows,1);
  assert.deepEqual(decoded.state,state);
  assert.equal(decoded.storage.totalBytes,Buffer.byteLength(JSON.stringify(state)));
});

// Local-only real D1 binding verification. The Node-side client does not impose the Worker isolate
// heap limit, so deployment still needs a staged end-to-end device/Worker verification.
test('real local D1 persists and updates a store larger than 7 MiB',{skip:process.env.NP_POS_TEST_STORAGE_D1!=='1'},async(t)=>{
  const {getPlatformProxy}=await import('wrangler');
  const {fileURLToPath}=await import('node:url');
  const proxy=await getPlatformProxy({configPath:fileURLToPath(new URL('../wrangler.jsonc',import.meta.url)),persist:false,remoteBindings:false});
  t.after(()=>proxy.dispose());
  const db=proxy.env.DB;
  const parser=new DatabaseSync(':memory:');
  try{parser.exec(schema);await db.batch(parser.prepare('SELECT sql FROM sqlite_schema WHERE sql IS NOT NULL ORDER BY rowid').all().map(({sql})=>db.prepare(sql)));}
  finally{parser.close();}
  const storeId=(await createStore(db,owner,'実D1大容量検証')).store.id;
  const migrated=await migrateState(db,owner,storeId,{operationId:'runtime-large-state-load',snapshot:yearFixture()});
  assert.ok(migrated.storage.bytes>7*1024*1024);
  const added=await command(db,owner,storeId,migrated.revision,{type:'saveCustomer',customer:{name:'合成追加',photo}});
  const saved=await command(db,owner,storeId,added.revision,{type:'order',ticketId:added.state.tickets[0].id,items:[{menuId:'highball',quantity:1,castIds:[]}]});
  assert.equal(saved.revision,3);
  assert.deepEqual((await readState(db,owner,storeId)).state,saved.state);
  assert.equal(saved.state.customers.length,641);
  assert.equal(saved.state.closedDays.length,365);
  const archive=await listArchiveHistory(db,owner,storeId,{limit:30});
  assert.equal(archive.source,'indexed');assert.equal(archive.days.length,30);
  t.diagnostic(`real local workerd D1: ${saved.storage.bytes} bytes, revision ${saved.revision}`);
});

// Optional real D1 verification specifically exercises authoritative history.
test('real local D1 compacts eight MiB and 365 days, restores exact archived state and accepts a new live order',{skip:process.env.NP_POS_TEST_NORMALIZED_D1!=='1'},async t=>{
  const {getPlatformProxy}=await import('wrangler'),{fileURLToPath}=await import('node:url');
  const proxy=await getPlatformProxy({configPath:fileURLToPath(new URL('../wrangler.jsonc',import.meta.url)),persist:false,remoteBindings:false});t.after(()=>proxy.dispose());
  const db=proxy.env.DB,parser=new DatabaseSync(':memory:');
  try{parser.exec(schema);await db.batch(parser.prepare('SELECT sql FROM sqlite_schema WHERE sql IS NOT NULL ORDER BY rowid').all().map(({sql})=>db.prepare(sql)));}finally{parser.close();}
  const storeId=(await createStore(db,owner,'実D1分割正本検証')).store.id;
  const migrated=await migrateState(db,owner,storeId,{operationId:'v3-large-state-load',snapshot:yearFixture({active:false})});
  assert.ok(migrated.storage.bytes>8_000_000);
  const before=await db.prepare("SELECT sum(length(CAST(payload AS BLOB))) AS bytes FROM np_state_sections WHERE store_id=? AND section='closedDays'").bind(storeId).first();
  const started=performance.now();
  const compacted=await compactClosedHistory(db,owner,storeId,{operationId:'v3-compact-fixture',expectedRevision:migrated.revision,reason:'隔離D1正本分割'});
  const elapsed=Math.round(performance.now()-started);
  assert.equal(compacted.storage.normalizedHistory,true);assert.equal(compacted.storage.normalizedHistoryBytes,before.bytes);
  assert.equal((await db.prepare("SELECT count(*) AS n FROM np_state_sections WHERE store_id=? AND section='closedDays'").bind(storeId).first()).n,0);
  assert.deepEqual((await readState(db,owner,storeId)).state,migrated.state);
  let current=await command(db,owner,storeId,compacted.revision,{type:'open',date:businessDate(),openingCash:1000});
  current=await command(db,owner,storeId,current.revision,{type:'seat',tableIds:['a1'],guests:1,setId:'set60'});
  current=await command(db,owner,storeId,current.revision,{type:'order',ticketId:current.state.tickets[0].id,items:[{menuId:'highball',quantity:1,castIds:[]}]});
  assert.equal(current.storage.normalizedHistory,true);
  const fresh=await readState(db,owner,storeId);assert.deepEqual(fresh,current);
  assert.deepEqual(fresh.state.closedDays,migrated.state.closedDays);
  const restored=await restoreFixture(t,db,storeId);
  assert.deepEqual(await readState(restored,owner,storeId),{...current,historyRevision:current.revision});
  t.diagnostic(`V3: ${fresh.storage.bytes} logical bytes, ${before.bytes} redundant bytes removed, 365 days, conversion ${elapsed}ms, local backup exact`);
});

async function capacityProxy(t){
  // The same local D1 binding is exercised from an actual Workerd HTTP
  // context as well as Node; this synthetic authenticated fixture is not a
  // route or bundle of the deployable application Worker.
  const {Miniflare}=await import('miniflare'),{build}=await import('esbuild'),{fileURLToPath}=await import('node:url');
  const {outputFiles}=await build({stdin:{contents:`
    import {readState} from ${JSON.stringify(fileURLToPath(new URL('./database.mjs',import.meta.url)))};
    export default {async fetch(request,env){
      try{return Response.json(await readState(env.DB,${JSON.stringify(owner)},new URL(request.url).searchParams.get('storeId')));}
      catch(error){return Response.json({name:error.name,code:error.code,message:error.message},{status:500});}
    }};`,resolveDir:fileURLToPath(new URL('.',import.meta.url)),sourcefile:'capacity-local-fixture.mjs'},bundle:true,format:'esm',platform:'browser',target:'es2022',write:false});
  const proxy=new Miniflare({host:'127.0.0.1',workers:[{config:{name:'np-pos-capacity-synthetic',compatibilityDate:'2026-11-16',
    manifest:{mainModule:'fixture.mjs',modulesRoot:fileURLToPath(new URL('.',import.meta.url)),modules:{'fixture.mjs':{type:'esm',contents:outputFiles[0].text}}},
    env:{DB:{type:'d1',id:'np-pos-capacity-synthetic',dev:{remote:false}}}}}]});t.after(()=>proxy.dispose());
  const db=await proxy.getD1Database('DB'),parser=new DatabaseSync(':memory:');
  try{parser.exec(schema);await db.batch(parser.prepare('SELECT sql FROM sqlite_schema WHERE sql IS NOT NULL ORDER BY rowid').all().map(({sql})=>db.prepare(sql)));}finally{parser.close();}
  return {proxy,db};
}

// Local-only crossing of the former aggregate limit through actual supported
// writes. Build a real year of closed days, then exercise ordinary customer
// import while retaining the authoritative year, exact backup and page reads.
test('real local V3 D1 continues beyond the old sixteen MiB aggregate ceiling and restores every row',{skip:process.env.NP_POS_TEST_CAPACITY_D1!=='1'},async t=>{
  const {proxy,db}=await capacityProxy(t);
  const storeId=(await createStore(db,owner,'実D1 新容量境界')).store.id;
  const state=yearFixture({active:false});
  state.customers=[];
  const emptyBytes=Buffer.byteLength(JSON.stringify(state));
  const sample=syntheticCustomers(state,1)[0];
  // Build inside the old V2 limit; let a real, bounded import take the
  // normalized store beyond it. Leave room for identifier length differences.
  const count=Math.floor((maxStoreSnapshotBytes-emptyBytes-100_000)/(Buffer.byteLength(JSON.stringify(sample))+30));
  state.customers=syntheticCustomers(state,count);
  assert.ok(Buffer.byteLength(JSON.stringify(state))<maxStoreSnapshotBytes);
  const migration=await migrateState(db,owner,storeId,{operationId:'capacity-v2-fixture',snapshot:state});
  assert.ok(migration.storage.bytes<maxStoreSnapshotBytes);
  assert.ok(migration.storage.bytes>maxStoreSnapshotBytes-300_000);
  const compacted=await compactClosedHistory(db,owner,storeId,{operationId:'capacity-v3-compaction',expectedRevision:migration.revision,reason:'大容量履歴の隔離検証'});
  assert.equal(compacted.storage.normalizedHistory,true);
  const customers=Array.from({length:34},(_,index)=>({name:`追加合成顧客 ${index}`,photo,memo:'容量境界検証'}));
  const added=await command(db,owner,storeId,compacted.revision,{type:'importCustomers',customers});
  assert.ok(added.storage.bytes>maxStoreSnapshotBytes);
  assert.ok(added.storage.liveBytes<=added.storage.liveMaxBytes);
  assert.ok(added.storage.normalizedHistoryBytes>0&&added.storage.normalizedHistoryBytes<added.storage.historyMaxBytes);
  assert.equal(added.storage.fullStateAvailable,true);
  assert.equal(added.state.customers.length,count+customers.length);
  let next=await command(db,owner,storeId,added.revision,{type:'open',date:businessDate(),openingCash:1000});
  next=await command(db,owner,storeId,next.revision,{type:'seat',tableIds:['a1'],guests:1,setId:'set60'});
  next=await command(db,owner,storeId,next.revision,{type:'order',ticketId:next.state.tickets[0].id,items:[{menuId:'highball',quantity:1,castIds:[]}]});
  assert.deepEqual(next.state.closedDays,compacted.state.closedDays);
  assert.deepEqual(next.state.customers,added.state.customers);
  const page=await listArchiveHistory(db,owner,storeId,{limit:30});
  assert.equal(page.source,'indexed');assert.equal(page.days.length,30);
  assert.ok(Buffer.byteLength(JSON.stringify(page))<12_000);
  const latest=await readState(db,owner,storeId);
  assert.deepEqual(latest,next);
  const start=performance.now(),response=await proxy.dispatchFetch('http://localhost/?storeId='+encodeURIComponent(storeId));
  assert.equal(response.ok,true,`Workerd complete state ${response.status}`);
  const json=await response.json(),httpMs=Math.round(performance.now()-start);assert.deepEqual(json,latest);
  const restored=await restoreFixture(t,db,storeId);
  assert.deepEqual(await readState(restored,owner,storeId),{...latest,historyRevision:latest.revision});
  t.diagnostic(`V3 crossed 16 MiB: ${latest.storage.bytes} total, ${latest.storage.liveBytes} live, ${latest.storage.normalizedHistoryBytes} history, ${latest.state.customers.length} customers, 365 days, exact Workerd HTTP ${httpMs}ms and independent restore`);
});

// Construct a dense but economical synthetic history: the template is a
// genuine engine-calculated day with 101 line records; historical copies
// retain all calculations while assigning unique dates, IDs and timestamps.
// This avoids quadratic engine fixture-generation work without manufacturing
// opaque oversized fields or relying on media alone for the archive volume.
function denseCapacityFixture(dayCount=250){
  const at=Date.now()-86_400_000;
  let state=createDemo('closed',at);
  state.menu.find(item=>item.id==='highball').recipe=[];
  const step=(action,offset=0)=>{state=apply(state,action,at+offset);};
  step({type:'open',date:businessDate(at),openingCash:1000});
  step({type:'seat',tableIds:['a1'],guests:1,setId:'set60'},100);
  const ticketId=state.tickets.at(-1).id;
  step({type:'order',ticketId,items:Array.from({length:100},()=>({menuId:'highball',quantity:1,castIds:[]}))},200);
  step({type:'settle',ticketId,payments:[{method:'cash',amount:quote(state,ticketId).remaining}]},300);
  step({type:'depart',ticketId},400);step({type:'close',actualCash:summary(state).expectedCash},500);
  delete state.auditLog;
  const day=state.closedDays[0];state.tickets[0].number=1000;day.ticketSnapshots[0].number=1000;state.nextTicket=1001;
  state.closedDays.push(...Array.from({length:dayCount-1},(_,index)=>{
    const i=index+1,delta=-i*86_400_000,copy=structuredClone(day),ticket=copy.ticketSnapshots[0];
    copy.date=businessDate(at+delta);copy.openedAt+=delta;copy.closedAt+=delta;copy.closeEvidence.closedAt+=delta;
    ticket.id+='-past-'+i;ticket.number-=i;
    for(const field of ['createdAt','endsAt','settledAt','departedAt'])ticket[field]+=delta;
    for(const row of ticket.tableHistory){row.attachedAt+=delta;row.releasedAt+=delta;}
    for(const line of ticket.lines){line.id+='-past-'+i;line.createdAt+=delta;}
    for(const payment of ticket.payments){payment.id+='-past-'+i;payment.at+=delta;}
    return copy;
  }));
  state.customers=[];
  return state;
}

// Separate opt-in boundary stress: significant normalized history (>9 MB,
// 25,250 ticket line rows) plus regular live data, near the deliberate
// full-state compatibility maximum. The large customer imports here call
// the local DB business function directly for fixture setup, not a relaxed
// production HTTP body limit. The other capacity test uses a <=512KB import.
test('real local V3 near twenty-four MiB compatibility limit validates closed lines, order and full HTTP state',{skip:process.env.NP_POS_TEST_CAPACITY_BOUNDARY_D1!=='1'},async t=>{
  const {proxy,db}=await capacityProxy(t);
  const storeId=(await createStore(db,owner,'実D1 正規化上限')).store.id;
  const fixture=denseCapacityFixture(),historyBytes=Buffer.byteLength(JSON.stringify(fixture.closedDays));
  assert.ok(historyBytes>9_000_000);
  const rowBudget=12_500;
  const baseBytes=Buffer.byteLength(JSON.stringify(fixture));
  fixture.customers=syntheticCustomers(fixture,Math.floor((maxStoreSnapshotBytes-baseBytes-100_000)/rowBudget));
  let result=await migrateState(db,owner,storeId,{operationId:'boundary-v2-fixture',snapshot:fixture});
  assert.ok(result.storage.bytes<maxStoreSnapshotBytes);
  result=await compactClosedHistory(db,owner,storeId,{operationId:'boundary-v3-compaction',expectedRevision:result.revision,reason:'上限付近の隔離検証'});
  const originalHistory=result.state.closedDays,originalHistoryBytes=result.storage.normalizedHistoryBytes;
  for(let batch=0;batch<4;batch++){
    const count=Math.min(500,Math.floor((maxFullStateBytes-result.storage.bytes-120_000)/rowBudget));
    if(count<=0)break;
    result=await command(db,owner,storeId,result.revision,{type:'importCustomers',customers:Array.from({length:count},(_,i)=>({name:`合成境界顧客 ${batch}-${i}`,photo,memo:'容量境界'}))});
  }
  assert.ok(result.storage.bytes>23*1024*1024&&result.storage.bytes<maxFullStateBytes);
  assert.ok(result.storage.liveBytes<result.storage.liveMaxBytes);
  assert.equal(result.storage.normalizedHistoryBytes,originalHistoryBytes);assert.ok(originalHistoryBytes>8_500_000);
  result=await command(db,owner,storeId,result.revision,{type:'open',date:businessDate(),openingCash:1000});
  result=await command(db,owner,storeId,result.revision,{type:'seat',tableIds:['a1'],guests:1,setId:'set60'});
  const beforeOrder=structuredClone(result.state.closedDays);
  result=await command(db,owner,storeId,result.revision,{type:'order',ticketId:result.state.tickets[0].id,items:[{menuId:'highball',quantity:1,castIds:[]}]});
  assert.deepEqual(result.state.closedDays,originalHistory);assert.deepEqual(result.state.closedDays,beforeOrder);
  const page=await listArchiveHistory(db,owner,storeId,{limit:30});
  assert.equal(page.source,'indexed');assert.equal(page.days.length,30);assert.ok(Buffer.byteLength(JSON.stringify(page))<12_000);
  const start=performance.now(),response=await proxy.dispatchFetch('http://localhost/?storeId='+encodeURIComponent(storeId));
  assert.equal(response.ok,true,`Workerd near-limit complete state ${response.status}`);
  const complete=await response.json(),elapsed=Math.round(performance.now()-start);assert.deepEqual(complete,result);
  const beforeRevision=result.revision;
  await assert.rejects(command(db,owner,storeId,beforeRevision,{type:'importCustomers',customers:Array.from({length:100},(_,i)=>({name:`上限超過合成 ${i}`,photo}))}),{code:'store-size'});
  const latest=await readState(db,owner,storeId);assert.equal(latest.revision,beforeRevision);assert.deepEqual(latest,complete);
  t.diagnostic(`V3 near 24 MiB: ${latest.storage.bytes} total, ${latest.storage.liveBytes} live, ${latest.storage.normalizedHistoryBytes} history, 250 days, 25,250 lines; Workerd complete response ${elapsed}ms; excessive write rejected intact`);
});
