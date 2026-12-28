import {mkdtemp,writeFile,open,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {inspectRelationalExport} from './inspect-relational-export.mjs';
import {readRelationalExportManifest,readRelationalExportPage} from './relational-export.mjs';
import {writeRelationalExport} from '../docs/relational-export.mjs';
import {printSqliteRows,decodePrintLedger} from './print-ledger.mjs';
import {writeStoreConfigRows} from './store-config-ledger.mjs';
import {writeConfigRuleRows} from './config-rule-ledger.mjs';
import {getCalculationSettings} from '../docs/calculation-settings.mjs';
import {writeProfileRows} from './customer-profiles.mjs';
import {writeMasterCatalogRows} from './master-catalog.mjs';
import {writeTargetedVisitRows} from './targeted-visit-scope.mjs';
import {verifiedLiveScope} from '../docs/live-scope.mjs';
import {storageUsageModel} from '../docs/live-order-response.mjs';
import {writeActiveArchiveRows,openArchiveTables} from './active-ticket-scope.mjs';
import {writeProjectedArchiveExtensions} from './archive-line-extensions.mjs';
import {writeNativeTicketRows,nativeTicketSqliteRows} from './live-ticket-ledger.mjs';
import {closeFinancialValues} from '../docs/close-evidence.mjs';
import {writeScheduleRows,scheduleSqliteRows,decodeScheduleRow} from './work-schedule.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { apply, businessDate, createDemo, quote, summary, previewPartialRefund, previewSettledContents } from '../docs/engine.mjs';
import { applyCommand, compactClosedHistory, compactCustomerMedia, compactStateEntities, compactInventoryLedger, compactOperationalLedger, compactOperationalRelations, compactAttendanceLedger, compactWorkSchedule, compactNativeTickets, compactActiveTicketScope, compactTargetedTicketScope, compactProfileRules, compactConfigRuleScope, compactMasterIntegrity, compactDeepRelations, compactPrintLedger, compactStreamedArchive, readBookingHistory, readPrintHistory, readStoreConfig, readConfigRule, readScopedCustomerProfile, readCatalogMaster, runScheduledAutoExtensions, readOperationalRecords, readScopedCastPayrollMonth, readScopedStaffPayrollMonth, inspectClosedHistory, createStore, inviteMember, listArchiveHistory,listClosedLedger,listStores, migrateState, readState } from './database.mjs';
import { databaseAdapter } from './restore-drill.mjs';
import { decodeStoreSections, encodeStoreSections, maxStoreSnapshotBytes, maxFullStateBytes, maxNormalizedStoreBytes, maxMediaNormalizedStoreBytes, maxEntityNormalizedStoreBytes, normalizedHistorySqliteRows, sectionManifestPrefix, storeStorageUsage } from './state-storage.mjs';
import { runDailyBackup } from './daily-backup.mjs';
import { restoreArchives } from './restore-backup.mjs';
import { backupPrefix } from './backup-format.mjs';
import {closedLedgerTables,normalizeClosedLedgerDay,reconstructClosedHistory} from './closed-ledger.mjs';
import {buildArchiveProjection} from '../docs/archive-history.mjs';
import {customerMediaManifestPrefix,customerMediaSqliteRows,writeCustomerMediaStatements} from './customer-media.mjs';
import {normalizeMovementAttributeStatements} from './inventory-movement-relations.mjs';
import {movementLedgerStatements,inventoryLedgerSqliteRows,readInventoryLedger,requireUnlinkedInventoryCash} from './inventory-ledger.mjs';
import {writeOperationalRecords,typedSqliteRows,operationalTable,cashTable} from './operational-ledger.mjs';
import {relationalSqliteRows,joinOperationalRecord} from './operational-relations.mjs';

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

async function restoreFixture(t,db,storeId,{withSqlite=false,maxTicks=160,day='2026-11-30'}={}) {
  const bucket=encryptedFixtureBucket();
  const secret='39'.repeat(32);
  const start=Date.parse(`${day}T06:15:00+09:00`);
  const marker=`${backupPrefix}/${day}/complete.npb`;
  for(let tick=0;tick<maxTicks&&!bucket.objects.has(marker);tick++)await runDailyBackup({DB:db,NP_POS_BACKUPS:bucket,
    NP_POS_BACKUP_KEY:secret,NP_POS_BACKUP_RUN:'1'},{now:start+tick*minute});
  assert.ok(bucket.objects.has(marker));
  const restored=new DatabaseSync(':memory:');
  t.after(()=>restored.close());
  await restoreArchives(restored,secret,day,[storeId],bucket.read);
  return withSqlite?{sqlite:restored,db:databaseAdapter(restored)}:databaseAdapter(restored);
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

async function capacityProxy(t,syntheticActors=[owner]){
  // The same local D1 binding is exercised from an actual Workerd HTTP
  // context as well as Node; this synthetic authenticated fixture is not a
  // route or bundle of the deployable application Worker.
  const {Miniflare}=await import('miniflare'),{build}=await import('esbuild'),{fileURLToPath}=await import('node:url');
  const {outputFiles}=await build({stdin:{contents:`
    import {readState,applyCommand,compactCustomerMedia,compactStateEntities,compactInventoryLedger,compactOperationalLedger,compactOperationalRelations,compactAttendanceLedger,readOperationalRecords,readCatalogMaster,readScopedStaffPayrollMonth,readScopedCustomerProfile,readScopedPayrollRange,readScopedAccountingRange,readScopedCastPayrollMonth} from ${JSON.stringify(fileURLToPath(new URL('./database.mjs',import.meta.url)))};
    import {readInventoryRangeSummary} from ${JSON.stringify(fileURLToPath(new URL('./inventory-ledger.mjs',import.meta.url)))};
    export default {async fetch(request,env){
      try{const url=new URL(request.url),storeId=url.searchParams.get('storeId'),actor=${JSON.stringify(syntheticActors)}[Number(url.searchParams.get('actor')??0)];
      if(!actor)return new Response('Unknown synthetic actor',{status:403});
      if(url.searchParams.has('masterRecord'))return Response.json(await readCatalogMaster(env.DB,actor,storeId,{section:url.searchParams.get('section'),recordId:url.searchParams.get('record'),revision:Number(url.searchParams.get('revision'))}));
      if(url.searchParams.has('operationalRecords'))return Response.json(await readOperationalRecords(env.DB,actor,storeId,{kind:url.searchParams.get('kind'),id:url.searchParams.get('record'),parent:url.searchParams.get('ticket'),person:url.searchParams.get('person'),start:url.searchParams.get('start'),end:url.searchParams.get('end'),revision:Number(url.searchParams.get('revision')),after:url.searchParams.has('after')?Number(url.searchParams.get('after')):null,limit:20}));
      if(url.searchParams.has('inventorySummary'))return Response.json(await readInventoryRangeSummary(env.DB,actor,storeId,{start:url.searchParams.get('start'),end:url.searchParams.get('end')},Number(url.searchParams.get('revision'))));
      if(url.searchParams.has('customer'))return Response.json(await readScopedCustomerProfile(env.DB,actor,storeId,url.searchParams.get('customer'),Number(url.searchParams.get('revision'))));
      if(url.searchParams.has('accountingRange'))return Response.json(await readScopedAccountingRange(env.DB,actor,storeId,{start:url.searchParams.get('start'),end:url.searchParams.get('end'),format:url.searchParams.get('format')},Number(url.searchParams.get('revision'))));
      if(url.searchParams.has('staffPayroll'))return Response.json(await readScopedStaffPayrollMonth(env.DB,actor,storeId,{month:url.searchParams.get('month'),personId:url.searchParams.get('personId')}));
      if(url.searchParams.has('castPayroll'))return Response.json(await readScopedCastPayrollMonth(env.DB,actor,storeId,{month:url.searchParams.get('month'),castId:url.searchParams.get('castId')}));
      if(url.searchParams.has('payrollRange'))return Response.json(await readScopedPayrollRange(env.DB,actor,storeId,{start:url.searchParams.get('start'),end:url.searchParams.get('end'),kind:url.searchParams.get('kind')??'all'}));
      return Response.json(request.method==='POST'?url.searchParams.get('compactAttendance')==='1'?await compactAttendanceLedger(env.DB,actor,storeId,await request.json()):url.searchParams.get('compactRelations')==='1'?await compactOperationalRelations(env.DB,actor,storeId,await request.json()):url.searchParams.get('compactOperational')==='1'?await compactOperationalLedger(env.DB,actor,storeId,await request.json()):url.searchParams.get('compactInventory')==='1'?await compactInventoryLedger(env.DB,actor,storeId,await request.json()):url.searchParams.get('compactEntities')==='1'?await compactStateEntities(env.DB,actor,storeId,await request.json()):url.searchParams.get('compactMedia')==='1'?await compactCustomerMedia(env.DB,actor,storeId,await request.json()):await applyCommand(env.DB,actor,storeId,await request.json()):await readState(env.DB,actor,storeId,undefined,{liveScope:url.searchParams.get('liveScope')==='1',focusTicketId:url.searchParams.get('focusTicket')}));}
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

// Real isolated D1 migration and ordinary photo additions beyond the old live
// 16MiB quota. Full compatibility remains under 24MiB; live scope exercises
// photo omission, exact photo preservation and independent encrypted recovery.
test('real local V4 customer media crosses old live quota, scoped sale and exact independent restore',{skip:process.env.NP_POS_TEST_MEDIA_D1!=='1'},async t=>{
  const {proxy,db}=await capacityProxy(t),storeId=(await createStore(db,owner,'合成顧客画像分割検証')).store.id;
  const fixture=denseCapacityFixture(60);fixture.customers=syntheticCustomers(fixture,1000);
  fixture.customers[0].bottleKeeps=[{name:'合成ボトル',quantity:1,unit:'本',expiresAt:'2026-12-31',photo}];
  let current=await migrateState(db,owner,storeId,{operationId:'media-v2-fixture',snapshot:fixture});
  current=await compactClosedHistory(db,owner,storeId,{operationId:'media-v3-fixture',expectedRevision:current.revision,reason:'隔離検証・締め済み履歴の分割'});
  const before=current.state,previousBytes=current.storage.bytes;
  const url='http://localhost/?storeId='+encodeURIComponent(storeId),start=performance.now();
  const response=await proxy.dispatchFetch(url+'&compactMedia=1',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({operationId:'media-v4-fixture',expectedRevision:current.revision,reason:'隔離検証・画像の分割'})});
  const conversion=await response.json(),conversionMs=Math.round(performance.now()-start);assert.equal(response.ok,true,response.ok?'':JSON.stringify(conversion));
  current=await readState(db,owner,storeId);assert.deepEqual(current.state,before);assert.equal(current.storage.bytes,previousBytes);assert.equal(current.storage.mediaNormalized,true);
  assert.equal(current.storage.mediaCount,1001);assert.equal(current.storage.mediaBytes,1001*photo.length);
  const marker=await db.prepare('SELECT payload FROM np_state_chunks WHERE store_id=? AND position=0').bind(storeId).first();assert.ok(marker.payload.startsWith(customerMediaManifestPrefix));
  const section=await db.prepare("SELECT sum(length(payload)) bytes,MAX(instr(payload,'data:image/')) inline FROM np_state_sections WHERE store_id=? AND section='customers'").bind(storeId).first();assert.equal(section.inline,0);assert.ok(section.bytes<500_000);
  for(const [batch,count] of [500,250].entries())current=await command(db,owner,storeId,current.revision,{type:'importCustomers',customers:Array.from({length:count},(_,i)=>({name:`追加合成写真-${batch}-${i}`,photo}))});
  assert.ok(current.storage.mediaBytes>maxStoreSnapshotBytes);assert.ok(current.storage.bytes<maxFullStateBytes);assert.ok(current.storage.bytes>22*1024*1024);
  const fullCustomers=current.state.customers,fullHistory=current.state.closedDays;
  assert.equal(current.storage.mediaCount,1751);assert.equal(current.storage.mediaBytes,1751*photo.length);
  const mediaCount=await db.prepare('SELECT COUNT(*) count,COALESCE(SUM(byte_count),0) bytes FROM np_customer_media WHERE store_id=?').bind(storeId).first();assert.equal(mediaCount.count,1751);assert.equal(mediaCount.bytes,current.storage.mediaBytes);
  const scopedUrl=url+'&liveScope=1',timings={};
  async function scope(action){const start=performance.now(),res=await proxy.dispatchFetch(scopedUrl,action?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({operationId:crypto.randomUUID(),expectedRevision:current.revision,historyRevision:current.historyRevision,command:action,liveScope:true})}:{}),text=await res.text();
    const result=JSON.parse(text);assert.equal(res.ok,true,res.ok?'':text);timings[action?.type??'get']={ms:Math.round(performance.now()-start),bytes:Buffer.byteLength(text)};assert.ok(result.liveScope);current=result;}
  await scope();assert.ok(!current.state.customers[0].photo);assert.ok(!current.state.customers[0].bottleKeeps[0].photo);
  await scope({type:'open',date:businessDate(),openingCash:1000});
  await scope({type:'seat',tableIds:['a1'],guests:1,setId:'set60',customerId:fullCustomers[0].id});
  const ticketId=current.state.tickets[0].id;
  await scope({type:'order',ticketId,items:[{menuId:'highball',quantity:2,castIds:[]}]});
  await scope({type:'settle',ticketId,payments:[{method:'cash',amount:quote(current.state,ticketId).remaining}]});
  await scope({type:'depart',ticketId});await scope({type:'close',actualCash:summary(current.state).expectedCash});
  assert.deepEqual(await db.prepare('SELECT COUNT(*) count,COALESCE(SUM(byte_count),0) bytes FROM np_customer_media WHERE store_id=?').bind(storeId).first(),mediaCount);
  const latest=await readState(db,owner,storeId);assert.deepEqual(latest.state.closedDays.slice(1),fullHistory);
  assert.deepEqual(latest.state.customers.map(row=>({id:row.id,photo:row.photo,bottleKeeps:row.bottleKeeps})),fullCustomers.map(row=>({id:row.id,photo:row.photo,bottleKeeps:row.bottleKeeps})));
  const restored=await restoreFixture(t,db,storeId,{withSqlite:true,maxTicks:500});
  const restoredFull=await readState(restored.db,owner,storeId);assert.deepEqual(restoredFull.state,latest.state);assert.deepEqual(restoredFull.storage,latest.storage);
  assert.equal(customerMediaSqliteRows(restored.sqlite,storeId).length,1751);
  t.diagnostic(`V4 normal growth: ${latest.storage.bytes} total, ${latest.storage.liveBytes} nonmedia live, ${latest.storage.mediaBytes} media/${latest.storage.mediaCount} photos, ${latest.storage.normalizedHistoryBytes} archive; Workerd conversion ${conversionMs}ms, ${JSON.stringify(timings)}, exact independent restoration`);
});

// This local-only scenario crosses the compatibility boundary through a real
// closed-day append, continues the next business day, then verifies the entire
// history against the independent encrypted backup and restore. It uses dense
// genuine ticket lines plus valid synthetic customer data, no production data.
test('real local V3 scoped close crosses twenty-four MiB and survives next opening and exact independent restore',{skip:process.env.NP_POS_TEST_CAPACITY_SCOPED_D1!=='1'},async t=>{
  const {proxy,db}=await capacityProxy(t);
  const storeId=(await createStore(db,owner,'実D1 分割営業の容量検証')).store.id;
  const fixture=denseCapacityFixture(400),historyBytes=Buffer.byteLength(JSON.stringify(fixture.closedDays));
  assert.ok(historyBytes>14_000_000&&Buffer.byteLength(JSON.stringify(fixture))<maxStoreSnapshotBytes);
  let current=await migrateState(db,owner,storeId,{operationId:'scoped-v2-fixture',snapshot:fixture});
  current=await compactClosedHistory(db,owner,storeId,{operationId:'scoped-v3-fixture',expectedRevision:current.revision,reason:'隔離環境の長期履歴検証'});
  const originalHistory=current.state.closedDays,originalRevision=current.historyRevision;
  // Approach the old full-state cap from below using ordinary customer import;
  // use the resulting close append (not an oversized marker) to cross it.
  for(let batch=0;batch<5;batch++){
    const count=Math.min(500,Math.floor((maxFullStateBytes-current.storage.bytes-85_000)/12_500));
    if(count<=0)break;
    current=await command(db,owner,storeId,current.revision,{type:'importCustomers',customers:Array.from({length:count},(_,i)=>({name:`合成分割顧客 ${batch}-${i}`,photo,memo:'容量検証'}))});
  }
  assert.ok(current.storage.bytes>maxFullStateBytes-300_000&&current.storage.bytes<maxFullStateBytes);
  const customers=current.state.customers;
  const url='http://localhost/?storeId='+encodeURIComponent(storeId)+'&liveScope=1';
  const timings={};
  const get=async()=>{const start=performance.now(),response=await proxy.dispatchFetch(url);const value=await response.json();assert.equal(response.ok,true,response.ok?'':JSON.stringify(value));timings.get=Math.round(performance.now()-start);return value;};
  current=await get();assert.ok(current.liveScope);assert.equal(current.historyRevision,originalRevision);
  const step=async function(value){
    const start=performance.now(),response=await proxy.dispatchFetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({operationId:crypto.randomUUID(),expectedRevision:current.revision,historyRevision:current.historyRevision,command:value,liveScope:true})});
    const json=await response.json();assert.equal(response.ok,true,response.ok?'':JSON.stringify(json));
    (timings[value.type]??=[]).push(Math.round(performance.now()-start));current=json;assert.ok(current.liveScope);return current;
  };
  await step({type:'open',date:businessDate(),openingCash:1000});
  await step({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});
  const ticketId=current.state.tickets[0].id;
  for(let i=0;i<3;i++)await step({type:'order',ticketId,items:Array.from({length:100},()=>({menuId:'highball',quantity:1,castIds:[]}))});
  await step({type:'settle',ticketId,payments:[{method:'cash',amount:quote(current.state,ticketId).remaining}]});
  await step({type:'depart',ticketId});
  const beforeCloseBytes=current.storage.bytes;
  assert.ok(beforeCloseBytes<maxFullStateBytes,`before close ${beforeCloseBytes}`);
  await step({type:'close',actualCash:summary(current.state).expectedCash});
  const afterCloseBytes=current.storage.bytes;
  assert.ok(afterCloseBytes>maxFullStateBytes&&afterCloseBytes<maxNormalizedStoreBytes,`after close ${afterCloseBytes}`);
  assert.equal(current.storage.fullStateAvailable,false);
  assert.equal(current.liveScope.closedDates.length,originalHistory.length+1);
  const closedDate=current.state.day.date,closedRevision=current.historyRevision;
  assert.ok(closedRevision>originalRevision);
  const limited=await readState(db,owner,storeId);assert.equal(limited.historyReadOnly,true);assert.equal(limited.state,null);
  const archive=await listArchiveHistory(db,owner,storeId,{limit:30});assert.equal(archive.source,'indexed');assert.equal(archive.days[0].date,closedDate);
  assert.equal(archive.days[0].sales,summary(current.state).sales);
  const nextDate=businessDate(Date.parse(closedDate+'T12:00:00+09:00')+86_400_000);
  await step({type:'open',date:nextDate,openingCash:1000});
  await step({type:'seat',tableIds:['a2'],guests:1,setId:'set60'});
  for(let i=0;i<4;i++){
    await step({type:'order',ticketId:current.state.tickets[0].id,items:Array.from({length:100},()=>({menuId:'highball',quantity:1,castIds:[]}))});
    if(current.storage.bytes>maxFullStateBytes)break;
  }
  assert.equal(current.historyRevision,closedRevision);assert.ok(current.storage.bytes>maxFullStateBytes);
  const restored=await restoreFixture(t,db,storeId,{withSqlite:true,maxTicks:1000});
  const restoredState=await readState(restored.db,owner,storeId,undefined,{liveScope:true});
  assert.deepEqual(restoredState.state,current.state);assert.deepEqual(restoredState.storage,current.storage);
  const chunks=restored.sqlite.prepare('SELECT position,payload FROM np_state_chunks WHERE store_id=? ORDER BY position').all(storeId),sections=restored.sqlite.prepare('SELECT section,position,payload FROM np_state_sections WHERE store_id=? ORDER BY section,position').all(storeId),ledger=restored.sqlite.prepare('SELECT * FROM np_closed_ledger_projection WHERE store_id=?').get(storeId);
  const complete=decodeStoreSections(chunks,sections,current.revision,{historyRows:normalizedHistorySqliteRows(restored.sqlite,storeId),ledgerSourceRevision:ledger.source_revision,ledgerFormat:ledger.format_version,ledgerOmittedDays:ledger.omitted_days,allowLargeRestore:true});
  assert.deepEqual(complete.state.closedDays.slice(1),originalHistory);
  assert.equal(complete.state.closedDays[0].date,closedDate);assert.equal(complete.state.closedDays[0].ticketSnapshots[0].lines.length,301);
  assert.deepEqual(complete.state.customers,customers);
  assert.equal(complete.storage.totalBytes,current.storage.bytes);
  t.diagnostic(`Scoped close ${beforeCloseBytes} -> ${afterCloseBytes}; final ${current.storage.bytes} total, ${current.storage.liveBytes} live, ${current.storage.normalizedHistoryBytes} history, 401 days, 40,701 historical lines, exact retained history and independent encrypted restore, Workerd HTTP ${JSON.stringify(timings)}ms (includes ${current.state.customers.length} customer photos)`);
});

// Construct a dense but economical synthetic history: the template is a
// genuine engine-calculated day with 101 line records; historical copies
// retain all calculations while assigning unique dates, IDs and timestamps.
// This avoids quadratic engine fixture-generation work without manufacturing
// opaque oversized fields or relying on media alone for the archive volume.
function denseCapacityFixture(dayCount=250,{castPay=false}={}){
  const at=Date.now()-86_400_000;
  let state=createDemo('closed',at);
  state.menu.find(item=>item.id==='highball').recipe=[];
  if(castPay)state.menu.find(item=>item.id==='castDrink').recipe=[];
  const step=(action,offset=0)=>{state=apply(state,action,at+offset);};
  step({type:'open',date:businessDate(at),openingCash:1000});
  step({type:'seat',tableIds:['a1'],guests:1,setId:'set60'},100);
  const ticketId=state.tickets.at(-1).id;
  step({type:'order',ticketId,items:Array.from({length:100},(_,i)=>castPay&&i===0?{menuId:'castDrink',quantity:1,castIds:['cast1']}:{menuId:'highball',quantity:1,castIds:[]})},200);
  step({type:'settle',ticketId,payments:[{method:'cash',amount:quote(state,ticketId).remaining}]},300);
  step({type:'depart',ticketId},400);step({type:'close',actualCash:summary(state).expectedCash},500);
  delete state.auditLog;
  const day=state.closedDays[0],ticketNumber=Math.max(1000,dayCount+1);state.tickets[0].number=ticketNumber;day.ticketSnapshots[0].number=ticketNumber;state.nextTicket=ticketNumber+1;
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

// Seed an isolated V3 fixture directly, not by claiming 820 simulated visits
// were executed over HTTP. The marker is assembled by the actual scoped
// encoder; each entity is produced by the canonical normalizer. No production
// data or deployed endpoint participates in this optional stress test.
async function seedDenseV3(db,storeId,state,{media=false,entities=false,inventory=false,operational=false,relations=false,attendance=false,schedule=false,nativeTickets=false,activeTicketMode=false,targetedTicketMode=false,profileRuleMode=false,targetedConfigRules=false,masterIntegrityMode=false,deepRelationsMode=false,printLedgerMode=false,streamedArchiveMode=false,includeCancellations=false}={}){
  const chronological=[...state.closedDays].reverse();
  const beforeCatalog=targetedTicketMode?{...state,...(profileRuleMode&&{customers:[]}),...Object.fromEntries(['archivedCast','archivedStock','archivedTables'].filter(key=>Object.hasOwn(state,key)).map(key=>[key,[]]))}:state;
  if(targetedConfigRules)for(const k of ['menuPriceHistory','castRateHistory','calculationRuleHistory','calculationSettings','commissionCampaigns'])delete beforeCatalog[k];
  if(deepRelationsMode)delete beforeCatalog.printDocuments;
  if(masterIntegrityMode){
    if(beforeCatalog.controls)beforeCatalog.controls=Object.fromEntries(Object.entries(beforeCatalog.controls).filter(([k])=>['managerDiscountRateBps','castDutyMode','register'].includes(k)));
    beforeCatalog.cast=beforeCatalog.cast.map(({legacyExtension,...row})=>row);
    beforeCatalog.stock=beforeCatalog.stock.map(({legacyNote,...row})=>row);
  }
  const noTickets=nativeTickets?{...beforeCatalog,tickets:[]}:beforeCatalog;
  const noSchedule=schedule?{...noTickets,attendances:[],shifts:[]}:noTickets;
  const noAttendance=attendance?{...noSchedule,...(state.staffLabor&&{staffLabor:{...state.staffLabor,attendance:[]}}),...(state.castAttendance&&{castAttendance:[]})}:noSchedule;
  const small=relations?{...noAttendance,...(state.staffPayroll&&{staffPayroll:{...state.staffPayroll,records:[]}}),...(state.payroll&&{payroll:{...state.payroll,records:[]}})}:noAttendance;
  const seed={...small,customers:[],closedDays:[chronological[0]],...(inventory&&{movements:[]}),...(operational&&{cashMovements:[]})};
  const encoded=encodeStoreSections(seed,{compact:true});
  const sectionRows=storage=>[...storage.fields].flatMap(([section,pieces])=>pieces.map((payload,position)=>({section,position,payload})));
  let previous=decodeStoreSections([{position:0,payload:encoded.manifest}],sectionRows(encoded),1,{ledgerSourceRevision:1,ledgerFormat:1,ledgerOmittedDays:0,omitExternalHistory:true}).storage;
  if(entities){
    const partial={...seed,closedDays:[]};
    previous=encodeStoreSections(partial,{previousStorage:previous,preserveExternalHistory:true,allowLargeHistory:true,normalizeMedia:true});
    previous=encodeStoreSections(partial,{previousStorage:previous,preserveExternalHistory:true,allowLargeHistory:true,normalizeEntities:true});
  }
  const commands=[];
  const execute=async()=>{while(commands.length)await db.batch(commands.splice(0,nativeTickets?4:72));};
  const insertTuples=(table,columns,rows)=>{
    let batch=[],size=2;
    const flush=()=>{if(batch.length)commands.push(db.prepare(`INSERT INTO ${table}(store_id,${columns.join(',')}) SELECT ?,${columns.map((_,i)=>`json_extract(value,'$[${i}]')`).join(',')} FROM json_each(?)`).bind(storeId,'['+batch.join(',')+']'));batch=[];size=2;};
    for(const row of rows){const json=JSON.stringify(row),n=Buffer.byteLength(json)+1;if(batch.length&&(size+n>175000||batch.length>=400))flush();batch.push(json);size+=n;}flush();
  };
  const index=buildArchiveProjection(state);assert.equal(index.unindexedDays,0);
  for(const [i,day] of chronological.entries()){
    if(i)previous=encodeStoreSections({...seed,day:{...seed.day,date:day.date},closedDays:[day]},{previousStorage:previous,preserveExternalHistory:true,appendExternalDay:true,allowLargeHistory:true});
    const normalized=normalizeClosedLedgerDay({day,cancellations:includeCancellations?(state.cancelledSettlements??[]).filter(row=>row.date===day.date):[]});assert.ok(normalized);
    for(const [key,{name,columns}] of Object.entries(closedLedgerTables))insertTuples(name,columns,normalized[key]);
    const entry=index.entries.get(day.date);
    insertTuples('np_archive_days',['business_date','summary'],[[day.date,JSON.stringify(entry.day)]]);
    insertTuples('np_archive_tickets',['business_date','ordinal','summary'],entry.tickets.map(ticket=>[day.date,ticket.ordinal,JSON.stringify(ticket)]));
    if(commands.length>=72)await execute();
  }
  await execute();
  let storage=encodeStoreSections({...small,closedDays:[],...(inventory&&{movements:[]}),...(operational&&{cashMovements:[]})},{previousStorage:previous,preserveExternalHistory:true,allowLargeHistory:true,normalizeMedia:media&&!entities});
  if(inventory){
    storage=encodeStoreSections({...small,closedDays:[],...(operational&&{cashMovements:[]})},{previousStorage:storage,preserveExternalHistory:true,allowLargeHistory:true,normalizeInventory:true});
    const writes=movementLedgerStatements(db,storeId,state,null,storage,null,1,'1',[]);
    for(let i=0;i<writes.length;i+=16)await db.batch(writes.slice(i,i+16));
  }
  if(operational){
    storage=encodeStoreSections({...small,closedDays:[],...(relations&&{cashMovements:state.cashMovements})},{previousStorage:storage,preserveExternalHistory:true,allowLargeHistory:true,normalizeOperational:true});
    if(relations)storage=encodeStoreSections({...noAttendance,closedDays:[]},{previousStorage:storage,preserveExternalHistory:true,allowLargeHistory:true,normalizeRelations:true});
    if(attendance)storage=encodeStoreSections({...noSchedule,closedDays:[]},{previousStorage:storage,preserveExternalHistory:true,allowLargeHistory:true,normalizeAttendance:true});
    if(schedule){storage=encodeStoreSections({...noTickets,closedDays:[]},{previousStorage:storage,preserveExternalHistory:true,allowLargeHistory:true,normalizeSchedule:true});const writes=writeScheduleRows(db,storeId,storage,'1',[]);for(let i=0;i<writes.length;i+=3)await db.batch(writes.slice(i,i+3));}
    if(nativeTickets){
      if(activeTicketMode){
        const closedEmpty={...noTickets,day:{...state.day,status:'closed'},closedDays:[]};
        storage=encodeStoreSections(closedEmpty,{previousStorage:storage,preserveExternalHistory:true,allowLargeHistory:true,normalizeTickets:true});
        storage=encodeStoreSections(closedEmpty,{previousStorage:storage,preserveExternalHistory:true,allowLargeHistory:true,normalizeActiveTickets:true});
        if(targetedTicketMode)storage=encodeStoreSections(closedEmpty,{previousStorage:storage,preserveExternalHistory:true,allowLargeHistory:true,normalizeTargetedTickets:true});
        if(profileRuleMode)storage=encodeStoreSections(closedEmpty,{previousStorage:storage,preserveExternalHistory:true,allowLargeHistory:true,normalizeProfileRules:true});
        if(targetedConfigRules)storage=encodeStoreSections(closedEmpty,{previousStorage:storage,preserveExternalHistory:true,allowLargeHistory:true,normalizeConfigRuleScope:true});
        if(masterIntegrityMode)storage=encodeStoreSections(closedEmpty,{previousStorage:storage,preserveExternalHistory:true,allowLargeHistory:true,normalizeMasterIntegrity:true});
        if(deepRelationsMode)storage=encodeStoreSections(closedEmpty,{previousStorage:storage,preserveExternalHistory:true,allowLargeHistory:true,normalizeDeepRelations:true});
        if(printLedgerMode)storage=encodeStoreSections(closedEmpty,{previousStorage:storage,preserveExternalHistory:true,allowLargeHistory:true,normalizePrintLedger:true});
        if(streamedArchiveMode)storage=encodeStoreSections(closedEmpty,{previousStorage:storage,preserveExternalHistory:true,allowLargeHistory:true,normalizeStreamedArchive:true});
        storage=encodeStoreSections({...state,closedDays:[]},{previousStorage:storage,preserveExternalHistory:true,allowLargeHistory:true});
      }else storage=encodeStoreSections({...state,closedDays:[]},{previousStorage:storage,preserveExternalHistory:true,allowLargeHistory:true,normalizeTickets:true});
      const writes=writeNativeTicketRows(db,storeId,storage,null,'1',[]);for(let i=0;i<writes.length;i+=4)await db.batch(writes.slice(i,i+4));
      if(activeTicketMode){
        const stage=writeActiveArchiveRows(db,storeId,state,{...state,tickets:[]},storage,null,'1',[]);
        for(let i=0;i<stage.length;i+=4)await db.batch(stage.slice(i,i+4));
        if(targetedTicketMode){
          const writes=writeTargetedVisitRows(db,storeId,state,storage,'1',[]);for(let i=0;i<writes.length;i+=4)await db.batch(writes.slice(i,i+4));
          storage.masterChanges=Object.values(storage.masterRows).flat();storage.masterRemoved=[];
          const catalog=writeMasterCatalogRows(db,storeId,storage,'1',[]);for(let i=0;i<catalog.length;i+=4)await db.batch(catalog.slice(i,i+4));
          if(profileRuleMode){storage.profileChanges=storage.profileRows;storage.profileRemoved=[];const profiles=writeProfileRows(db,storeId,storage,'1',[]);for(let i=0;i<profiles.length;i+=4)await db.batch(profiles.slice(i,i+4));storage.configRuleChanges=Object.values(storage.configRuleRows).flat().map(after=>({before:null,after}));storage.configRuleRemoved=[];const rules=writeConfigRuleRows(db,storeId,storage,'1',[]);for(let i=0;i<rules.length;i+=4)await db.batch(rules.slice(i,i+4));}
          if(masterIntegrityMode){
            storage.storeConfigChanges=Object.values(storage.storeConfigRows).map(after=>({before:null,after}));storage.storeConfigRemoved=[];
            const settings=writeStoreConfigRows(db,storeId,storage,'1',[]);for(let i=0;i<settings.length;i+=4)await db.batch(settings.slice(i,i+4));
            await db.prepare("UPDATE np_inventory_items SET payload=json_object('id',stock_id),quantity_micros=CASE WHEN archived=1 THEN NULL ELSE quantity_micros END,minimum_micros=CASE WHEN archived=1 THEN NULL ELSE minimum_micros END,unit_cost_micros=CASE WHEN archived=1 THEN NULL ELSE unit_cost_micros END,value_micros=CASE WHEN archived=1 THEN NULL ELSE value_micros END WHERE store_id=?").bind(storeId).run();
          }
        }
      }
    }
    if(relations&&storage.cashNormalized)storage.cashChangedRows=storage.cashLoadedRows;
    const writes=writeOperationalRecords(db,storeId,storage,null,'1',[]),batchSize=attendance?2:relations?4:16;
    for(let i=0;i<writes.length;i+=batchSize)await db.batch(writes.slice(i,i+batchSize));
  }
  if(deepRelationsMode)await db.batch(normalizeMovementAttributeStatements(db,storeId,0,'1',[]));
  assert.equal(storage.totalBytes,Buffer.byteLength(JSON.stringify(state)));assert.equal(storage.externalEntry.bytes,Buffer.byteLength(JSON.stringify(state.closedDays)));assert.deepEqual(storage.externalEntry.dates,state.closedDays.map(row=>row.date));
  const sections=sectionRows(storage).filter(row=>!storage.typedFields?.has(row.section));
  for(let i=0;i<sections.length;i+=16)await db.batch(sections.slice(i,i+16).map(row=>db.prepare('INSERT INTO np_state_sections(store_id,section,position,payload) VALUES(?,?,?,?)').bind(storeId,row.section,row.position,row.payload)));
  if(media){const writes=writeCustomerMediaStatements(db,storeId,storage,previous,1,'1',[]);for(let i=0;i<writes.length;i+=16)await db.batch(writes.slice(i,i+16));}
  await db.batch([
    db.prepare('INSERT INTO np_state_chunks(store_id,position,payload) VALUES(?,0,?)').bind(storeId,storage.manifest),
    db.prepare('INSERT INTO np_operations(store_id,operation_id,actor_uid,operation,fingerprint,revision,recorded_at) VALUES(?,?,?,?,?,1,?)').bind(storeId,'synthetic-dense-v3-seed',owner.uid,'migrate','synthetic-isolated-fixture',Date.now()),
    db.prepare('INSERT INTO np_closed_ledger_projection(store_id,source_revision,ledger_revision,format_version,omitted_days) VALUES(?,1,1,1,0)').bind(storeId),
    db.prepare('INSERT INTO np_archive_projection(store_id,source_revision,archive_revision,unindexed_days) VALUES(?,1,1,0)').bind(storeId),
    db.prepare('UPDATE np_stores SET revision=1 WHERE id=?').bind(storeId),
  ]);
  return storage;
}

test('explicit media migration of seeded V3 above twenty-four MiB preserves all canonical data',{skip:process.env.NP_POS_TEST_MEDIA_MIGRATION_D1!=='1'},async t=>{
  const {proxy,db}=await capacityProxy(t),storeId=(await createStore(db,owner,'長期履歴画像移行合成検証')).store.id;
  const fixture=denseCapacityFixture(365);fixture.customers=syntheticCustomers(fixture,1000);
  const old=await seedDenseV3(db,storeId,fixture),usage=storeStorageUsage(old);assert.ok(usage.bytes>maxFullStateBytes);
  const url='http://localhost/?storeId='+encodeURIComponent(storeId)+'&compactMedia=1',input={operationId:'media-large-conversion-seeded',expectedRevision:1,reason:'隔離大容量移行検証'};
  const migrate=async()=>{const start=performance.now(),response=await proxy.dispatchFetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(input)}),text=await response.text();assert.equal(response.ok,true,response.ok?'':text);return {result:JSON.parse(text),elapsed:Math.round(performance.now()-start),bytes:Buffer.byteLength(text)};};
  const first=await migrate(),current=first.result;assert.equal(current.revision,2);assert.equal(current.storage.bytes,old.totalBytes);assert.equal(current.storage.mediaCount,1000);assert.ok(current.liveScope);
  const replay=await migrate();assert.equal(replay.result.revision,current.revision);assert.deepEqual(replay.result.state,current.state);
  const media=await db.prepare('SELECT COUNT(*) count,COALESCE(SUM(byte_count),0) bytes FROM np_customer_media WHERE store_id=?').bind(storeId).first();assert.equal(media.count,1000);assert.equal(media.bytes,1000*photo.length);
  const restored=await restoreFixture(t,db,storeId,{withSqlite:true,maxTicks:1000}),chunks=restored.sqlite.prepare('SELECT position,payload FROM np_state_chunks WHERE store_id=? ORDER BY position').all(storeId),sections=restored.sqlite.prepare('SELECT section,position,payload FROM np_state_sections WHERE store_id=? ORDER BY section,position').all(storeId),ledger=restored.sqlite.prepare('SELECT * FROM np_closed_ledger_projection WHERE store_id=?').get(storeId);
  const complete=decodeStoreSections(chunks,sections,current.revision,{historyRows:normalizedHistorySqliteRows(restored.sqlite,storeId),mediaRows:customerMediaSqliteRows(restored.sqlite,storeId),ledgerSourceRevision:ledger.source_revision,ledgerFormat:ledger.format_version,ledgerOmittedDays:ledger.omitted_days,allowLargeRestore:true});
  assert.deepEqual(complete.state,fixture);assert.equal(complete.storage.totalBytes,old.totalBytes);
  t.diagnostic(`V3 seeded ${old.totalBytes} logical bytes -> V4 same bytes, 365 days/36,865 lines, 1000 media rows, migration ${first.elapsed}ms/${first.bytes}B, replay ${replay.elapsed}ms, exact independent restore`);
});

test('seeded V4 beyond forty-eight MiB supports real scoped operations and exact independent backup restore',{skip:process.env.NP_POS_TEST_MEDIA_LARGE_D1!=='1'},async t=>{
  const {proxy,db}=await capacityProxy(t),storeId=(await createStore(db,owner,'大容量画像分割合成D1検証')).store.id;
  const fixture=denseCapacityFixture(830);fixture.customers=syntheticCustomers(fixture,2350);
  fixture.customers[0].bottleKeeps=[{name:'合成ボトル',quantity:1,unit:'本',expiresAt:'2026-12-31',photo}];
  const seeded=await seedDenseV3(db,storeId,fixture,{media:true}),seedUsage=storeStorageUsage(seeded);
  assert.ok(seedUsage.bytes>maxNormalizedStoreBytes&&seedUsage.bytes<seedUsage.maxBytes);assert.ok(seedUsage.normalizedHistoryBytes>28*1024*1024&&seedUsage.mediaBytes>26*1024*1024);
  const url='http://localhost/?storeId='+encodeURIComponent(storeId)+'&liveScope=1',timings={};
  async function call(action,current){const start=performance.now(),response=await proxy.dispatchFetch(url,action?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({operationId:crypto.randomUUID(),expectedRevision:current.revision,historyRevision:current.historyRevision,command:action,liveScope:true})}:{}),text=await response.text(),value=JSON.parse(text);
    assert.equal(response.ok,true,response.ok?'':text);timings[action?.type??'get']={ms:Math.round(performance.now()-start),bytes:Buffer.byteLength(text)};assert.ok(value.liveScope);return value;}
  let current=await call();assert.deepEqual(current.storage,seedUsage);assert.equal(current.liveScope.closedDates.length,830);assert.ok(!current.state.customers[0].photo&&!current.state.customers[0].bottleKeeps[0].photo);
  // Selective customer editing on the actual >48MiB fixture: a GET only
  // returns this customer's photos, and the subsequent command must change
  // just their rows while retaining all other original image identities.
  const target=fixture.customers[0],readTarget=async()=>{
    const started=performance.now(),response=await proxy.dispatchFetch(url+'&customer='+encodeURIComponent(target.id)+'&revision='+current.revision);
    const text=await response.text();assert.equal(response.ok,true,response.ok?'':text);timings.customerProfile={ms:Math.round(performance.now()-started),bytes:Buffer.byteLength(text)};
    const result=JSON.parse(text);assert.equal(result.revision,current.revision);return result.customer;
  };
  const profile=await readTarget();assert.equal(profile.photo,target.photo);assert.deepEqual(profile.bottleKeeps,target.bottleKeeps);
  const changedPhoto='data:image/png;base64,'+'BBBB'.repeat(2500),updatedBottles=[{...profile.bottleKeeps[0],quantity:0.5,photo:changedPhoto}];
  current=await call({type:'saveCustomer',customerId:target.id,customer:{photo:changedPhoto,bottleKeeps:updatedBottles,memo:'隔離大容量顧客編集'}},current);
  const edited=await readTarget();assert.equal(edited.photo,changedPhoto);assert.deepEqual(edited.bottleKeeps,updatedBottles);assert.equal(edited.memo,'隔離大容量顧客編集');
  target.photo=changedPhoto;target.bottleKeeps=updatedBottles;
  current=await call({type:'open',date:businessDate(),openingCash:1000},current);current=await call({type:'seat',tableIds:['a1'],guests:1,setId:'set60',customerId:fixture.customers[0].id},current);
  const ticketId=current.state.tickets[0].id;
  current=await call({type:'order',ticketId,items:[{menuId:'highball',quantity:2,castIds:[]}]},current);
  current=await call({type:'settle',ticketId,payments:[{method:'cash',amount:quote(current.state,ticketId).remaining}]},current);
  const amount=current.state.tickets[0].settlement.total,originalReceipt=structuredClone(current.state.tickets[0]);
  current=await call({type:'correctSettledTicketPayments',ticketId,payments:[{method:'card',amount}],reason:'隔離会計訂正'},current);
  assert.equal(current.liveScope.todayReport.expectedCash,1000);assert.equal(current.liveScope.todayReport.sales,amount);
  current=await call({type:'correctSettledTicketPayments',ticketId,payments:[{method:'cash',amount}],reason:'隔離現金訂正'},current);
  assert.equal(current.liveScope.todayReport.expectedCash,1000+amount);
  current=await call({type:'cancelSettlement',ticketId,mode:'accountingCorrection',reason:'隔離会計取消'},current);
  assert.equal(current.liveScope.todayReport.sales,0);assert.equal(current.liveScope.todayReport.expectedCash,1000);
  const cancellationId=current.state.cancelledSettlements[0].id;
  assert.equal(current.state.cancelledSettlements[0].receipt.settlement.total,originalReceipt.settlement.total);
  current=await call({type:'reopenTicket',ticketId,cancellationId,tableIds:['a1'],reason:'隔離再オープン'},current);
  assert.equal(current.state.tickets[0].status,'open');assert.equal(current.state.cancelledSettlements[0].reopenedTicketId,ticketId);
  current=await call({type:'settle',ticketId,payments:[{method:'cash',amount:quote(current.state,ticketId).remaining}]},current);
  assert.equal(current.liveScope.todayReport.sales,amount);
  current=await call({type:'depart',ticketId},current);current=await call({type:'close',actualCash:summary(current.state).expectedCash},current);
  assert.equal(current.liveScope.closedDates.length,831);assert.ok(current.storage.bytes>maxNormalizedStoreBytes);assert.equal(current.storage.mediaCount,2351);
  const closedDate=current.state.day.date,lastRows=[];
  for(const [row_kind,{name,columns}] of Object.entries(closedLedgerTables)){
    const {results}=await db.prepare(`SELECT ${columns.join(',')} FROM ${name} WHERE store_id=? AND business_date=?`).bind(storeId,closedDate).all();for(const row of results)lastRows.push({row_kind,payload:JSON.stringify(columns.map(column=>row[column]))});
  }
  const normalized=reconstructClosedHistory(lastRows,[closedDate]),day=normalized.closedDays[0];assert.equal(day.ticketSnapshots[0].lines.length,2);assert.equal(normalized.cancellations.length,1);assert.equal(normalized.cancellations[0].id,cancellationId);
  const restored=await restoreFixture(t,db,storeId,{withSqlite:true,maxTicks:1000}),recovered=await readState(restored.db,owner,storeId,undefined,{liveScope:true});
  assert.deepEqual(recovered.state,current.state);assert.deepEqual(recovered.storage,current.storage);
  const chunks=restored.sqlite.prepare('SELECT position,payload FROM np_state_chunks WHERE store_id=? ORDER BY position').all(storeId),sections=restored.sqlite.prepare('SELECT section,position,payload FROM np_state_sections WHERE store_id=? ORDER BY section,position').all(storeId),ledger=restored.sqlite.prepare('SELECT * FROM np_closed_ledger_projection WHERE store_id=?').get(storeId);
  const exact=decodeStoreSections(chunks,sections,current.revision,{historyRows:normalizedHistorySqliteRows(restored.sqlite,storeId),mediaRows:customerMediaSqliteRows(restored.sqlite,storeId),ledgerSourceRevision:ledger.source_revision,ledgerFormat:ledger.format_version,ledgerOmittedDays:ledger.omitted_days,allowLargeRestore:true});
  assert.deepEqual(exact.state.closedDays,[day,...fixture.closedDays]);assert.deepEqual(exact.state.customers.map(({photo,bottleKeeps,id})=>({photo,bottleKeeps,id})),fixture.customers.map(({photo,bottleKeeps,id})=>({photo,bottleKeeps,id})));assert.equal(exact.storage.totalBytes,current.storage.bytes);
  t.diagnostic(`V4 seeded ${seedUsage.bytes} bytes -> ${current.storage.bytes} bytes total; ${current.storage.liveBytes} nonmedia live, ${current.storage.normalizedHistoryBytes} archive, ${current.storage.mediaBytes} media/2351 photos, 831 days/83,832 visit lines and a 2-line cancellation, exact independent restoration; local Workerd HTTP ${JSON.stringify(timings)}`);
});

test('seeded forty-plus MiB V3 normalized D1 supports live scope and complete independent restoration',{skip:process.env.NP_POS_TEST_CAPACITY_LARGE_SCOPED_D1!=='1'},async t=>{
  const {proxy,db}=await capacityProxy(t),storeId=(await createStore(db,owner,'大容量合成D1検証')).store.id;
  const fixture=denseCapacityFixture(830);fixture.customers=syntheticCustomers(fixture,1100);
  const seeded=await seedDenseV3(db,storeId,fixture),seedUsage=storeStorageUsage(seeded);
  assert.ok(seedUsage.bytes>40*1024*1024&&seedUsage.bytes<maxNormalizedStoreBytes);
  assert.ok(seedUsage.normalizedHistoryBytes>28*1024*1024&&seedUsage.normalizedHistoryBytes<seedUsage.historyMaxBytes);
  t.diagnostic(`Seeded synthetic normalized V3: ${JSON.stringify(seedUsage)}, ${fixture.closedDays.length} days`);
  const url='http://localhost/?storeId='+encodeURIComponent(storeId)+'&liveScope=1',timings={};
  async function call(action,current){
    const start=performance.now(),response=await proxy.dispatchFetch(url,action?{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({operationId:crypto.randomUUID(),expectedRevision:current.revision,historyRevision:current.historyRevision,command:action,liveScope:true})}:{});
    const text=await response.text(),value=JSON.parse(text);assert.equal(response.ok,true,response.ok?'':text);
    timings[action?.type??'get']={ms:Math.round(performance.now()-start),bytes:Buffer.byteLength(text)};assert.ok(value.liveScope);return value;
  }
  let current=await call();assert.deepEqual(current.storage,seedUsage);assert.equal(current.liveScope.closedDates.length,830);
  current=await call({type:'open',date:businessDate(),openingCash:1000},current);
  current=await call({type:'seat',tableIds:['a1'],guests:1,setId:'set60'},current);
  const ticketId=current.state.tickets[0].id;
  current=await call({type:'order',ticketId,items:[{menuId:'highball',quantity:2,castIds:[]}]},current);
  current=await call({type:'settle',ticketId,payments:[{method:'cash',amount:quote(current.state,ticketId).remaining}]},current);
  current=await call({type:'depart',ticketId},current);
  current=await call({type:'close',actualCash:summary(current.state).expectedCash},current);
  assert.equal(current.liveScope.closedDates.length,831);assert.ok(current.storage.bytes>40*1024*1024);
  assert.equal((await readState(db,owner,storeId)).historyReadOnly,true);
  const closedDate=current.state.day.date,page=await listArchiveHistory(db,owner,storeId,{limit:30});assert.equal(page.days[0].date,closedDate);
  const lastRows=[];
  for(const [row_kind,{name,columns}] of Object.entries(closedLedgerTables)){
    const {results}=await db.prepare(`SELECT ${columns.join(',')} FROM ${name} WHERE store_id=? AND business_date=?`).bind(storeId,closedDate).all();
    for(const row of results)lastRows.push({row_kind,payload:JSON.stringify(columns.map(column=>row[column]))});
  }
  const newDay=reconstructClosedHistory(lastRows,[closedDate]).closedDays[0];
  assert.equal(newDay.ticketSnapshots[0].lines.length,2);assert.equal(newDay.sales,summary(current.state).sales);
  t.diagnostic(`Scoped HTTP from seeded fixture: ${JSON.stringify(timings)}`);
  const restored=await restoreFixture(t,db,storeId,{withSqlite:true,maxTicks:1000});
  const recovered=await readState(restored.db,owner,storeId,undefined,{liveScope:true});assert.deepEqual(recovered.state,current.state);assert.deepEqual(recovered.storage,current.storage);
  const chunks=restored.sqlite.prepare('SELECT position,payload FROM np_state_chunks WHERE store_id=? ORDER BY position').all(storeId),sections=restored.sqlite.prepare('SELECT section,position,payload FROM np_state_sections WHERE store_id=? ORDER BY section,position').all(storeId),ledger=restored.sqlite.prepare('SELECT * FROM np_closed_ledger_projection WHERE store_id=?').get(storeId);
  const exact=decodeStoreSections(chunks,sections,current.revision,{historyRows:normalizedHistorySqliteRows(restored.sqlite,storeId),ledgerSourceRevision:ledger.source_revision,ledgerFormat:ledger.format_version,ledgerOmittedDays:ledger.omitted_days,allowLargeRestore:true});
  assert.deepEqual(exact.state.closedDays,[newDay,...fixture.closedDays]);assert.deepEqual(exact.state.customers,fixture.customers);assert.equal(exact.storage.totalBytes,current.storage.bytes);
  t.diagnostic(`Restored ${current.storage.bytes} bytes: ${current.storage.liveBytes} live, ${current.storage.normalizedHistoryBytes} archive, 831 days, 83,832 lines, 1,100 photos, exact retained and added days`);
});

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

// Actual Workerd/D1, V4 plus one historical register correction. The closed
// day's ticket/line/tender rows, other day and both photos must stay exact.
test('real V4 scoped historical register count updates only header and independently restores exact state',{skip:process.env.NP_POS_TEST_REGISTER_D1!=='1'},async t=>{
 const {proxy,db}=await capacityProxy(t),storeId=(await createStore(db,owner,'分割レジ訂正の合成試験')).store.id;
 const fixture=denseCapacityFixture(2);fixture.customers=syntheticCustomers(fixture,2);
 let current=await migrateState(db,owner,storeId,{operationId:'register-v4-test-migration',snapshot:fixture});
 current=await compactClosedHistory(db,owner,storeId,{operationId:'register-v4-test-history',expectedRevision:current.revision,reason:'隔離分割試験'});
 current=await compactCustomerMedia(db,owner,storeId,{operationId:'register-v4-test-media',expectedRevision:current.revision,reason:'隔離写真分割試験'});
 const fullBefore=await readState(db,owner,storeId),target=fullBefore.state.closedDays.at(-1),date=target.date;
 const rawRows=async()=>{const all={};for(const [kind,{name,columns}] of Object.entries(closedLedgerTables))if(kind!=='days'){const {results}=await db.prepare(`SELECT ${columns.join(',')} FROM ${name} WHERE store_id=? ORDER BY 1,2,3`).bind(storeId).all();all[kind]=results;}return all;},before=await rawRows();
 const action={type:'correctRegisterCount',date,actualCash:target.actualCash+550,reason:'隔離レジ金再確認'};
 const started=performance.now(),result=await proxy.dispatchFetch('http://localhost/?storeId='+encodeURIComponent(storeId)+'&liveScope=1',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({operationId:'register-v4-test-adjust',expectedRevision:current.revision,historyRevision:current.historyRevision,liveScope:true,command:action})});
 current=await result.json();assert.equal(result.ok,true,result.ok?'':JSON.stringify(current));assert.ok(current.liveScope);assert.ok(current.historyRevision>fullBefore.historyRevision);
 const full=await readState(db,owner,storeId);assert.equal(full.state.closedDays.at(-1).actualCash,target.actualCash+550);assert.equal(full.state.closedDays.at(-1).discrepancy,target.discrepancy+550);assert.deepEqual(full.state.closedDays[0],fullBefore.state.closedDays[0]);assert.deepEqual(full.state.closedDays.at(-1).ticketSnapshots,target.ticketSnapshots);assert.deepEqual(full.state.customers,fullBefore.state.customers);assert.deepEqual(await rawRows(),before);
 const restored=await restoreFixture(t,db,storeId);assert.deepEqual((await readState(restored,owner,storeId)).state,full.state);
 t.diagnostic(`V4 old-day header correction and exact restoration; scoped HTTP ${Math.round(performance.now()-started)}ms including independent backup recheck`);
});

// Stress the explicit online scope on a seeded large V4 archive, not the old
// complete-state compatibility path. All actors and data are synthetic.
test('V4 large-scope 60 tables and 10 concurrent operators preserve exact orders and inventory',{skip:process.env.NP_POS_TEST_SCOPE_PEAK_D1!=='1'},async t=>{
 const actors=[owner,...Array.from({length:9},(_,i)=>({uid:`scope-peak-${i}`,email:`scope-peak-${i}@example.test`}))];
 const {proxy,db}=await capacityProxy(t,actors),storeId=(await createStore(db,owner,'大容量ピーク合成試験')).store.id;
 for(const operator of actors.slice(1)){await inviteMember(db,owner,storeId,operator.email,'staff');await listStores(db,operator);}
 const fixture=denseCapacityFixture(830);fixture.customers=syntheticCustomers(fixture,2350);fixture.customers[0].bottleKeeps=[{name:'合成ボトル',quantity:1,unit:'本',expiresAt:'2026-12-31',photo}];
 fixture.archivedTables=fixture.tables;fixture.layoutAreas=Array.from({length:6},(_,i)=>`フロア${i+1}`);fixture.tables=Array.from({length:60},(_,i)=>({id:`scope-table-${i}`,name:`卓${i+1}`,area:fixture.layoutAreas[Math.floor(i/10)],capacity:4,x:(i%10)%5*2,y:Math.floor((i%10)/5)*2}));
 const normalRecipe=createDemo('closed').menu.find(m=>m.id==='highball').recipe;fixture.menu.find(m=>m.id==='highball').recipe=normalRecipe;
 const seeded=await seedDenseV3(db,storeId,fixture,{media:true}),base=storeStorageUsage(seeded);assert.ok(base.bytes>maxNormalizedStoreBytes);
 const url='http://localhost/?storeId='+encodeURIComponent(storeId)+'&liveScope=1';let current=await readState(db,owner,storeId,undefined,{liveScope:true});
 const step=async action=>current=await command(db,owner,storeId,current.revision,action,crypto.randomUUID(),{liveScope:true,historyRevision:current.historyRevision});
 await step({type:'open',date:businessDate(),openingCash:1000});for(const table of fixture.tables)await step({type:'seat',tableIds:[table.id],guests:1,setId:'set60'});
 const tickets=current.state.tickets.map(row=>row.id),start=current.revision,historyRevision=current.historyRevision,stockBefore=current.state.stock;
 const durations=[];for(let round=0;round<6;round++){
  const expectedRevision=start+round*10;
  await Promise.all(actors.map(async(_,i)=>{
   const began=performance.now(),res=await proxy.dispatchFetch(`${url}&actor=${i}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({operationId:`v4-peak-${round}-operator-${i}`,expectedRevision,historyRevision,allowConcurrentOrder:true,liveScope:true,command:{type:'order',ticketId:tickets[round*10+i],items:[{menuId:'highball',quantity:1,castIds:[]}]}})});
   const json=await res.json();durations.push(performance.now()-began);assert.equal(res.ok,true,res.ok?'':JSON.stringify(json));assert.ok(json.liveScope);assert.equal(json.historyRevision,historyRevision);
  }));
 }
 const saved=await readState(db,owner,storeId,undefined,{liveScope:true});assert.equal(saved.revision,start+60);assert.equal(saved.liveScope.closedDates.length,830);assert.equal(saved.storage.mediaCount,2351);
 const lines=saved.state.tickets.flatMap(row=>row.lines).filter(row=>row.menuId==='highball');assert.equal(lines.length,60);assert.equal(new Set(lines.map(row=>row.id)).size,60);
 for(const {stockId,quantity} of normalRecipe)assert.equal(saved.state.stock.find(row=>row.id===stockId).quantity,stockBefore.find(row=>row.id===stockId).quantity-quantity*60);
 const audit=await db.prepare(`SELECT COUNT(*) AS count FROM np_operations o JOIN np_audit_events a ON a.store_id=o.store_id AND a.operation_id=o.operation_id AND a.revision=o.revision WHERE o.store_id=? AND o.operation='order'`).bind(storeId).first();assert.equal(audit.count,60);
 durations.sort((a,b)=>a-b);t.diagnostic(JSON.stringify({bytes:base.bytes,days:830,media:2351,tables:60,operators:10,committedOrders:60,duplicates:0,audits:60,p50Ms:Math.round(durations[29]),p95Ms:Math.round(durations[56]),maxMs:Math.round(durations.at(-1))}));
});

test('V4 scoped payroll date ranges through isolated Workerd/D1 at 830 days and 2351 photos',{skip:process.env.NP_POS_TEST_SCOPE_PAYROLL_D1!=='1'},async t=>{
  const {buildScopedPayrollRange}=await import('../docs/scoped-payroll-range.mjs');
  const {proxy,db}=await capacityProxy(t),storeId=(await createStore(db,owner,'大容量給与期間合成D1試験')).store.id;
  let fixture=denseCapacityFixture(830,{castPay:true});
  fixture.customers=syntheticCustomers(fixture,2350);
  fixture.customers[0].bottleKeeps=[{name:'合成ボトル',quantity:1,unit:'本',expiresAt:'2026-12-31',photo}];
  const end=fixture.day.date,start=fixture.closedDays[30].date,yearStart=fixture.closedDays[365].date;
  fixture=apply(fixture,{type:'savePayrollRate',castId:'cast1',effectiveDate:yearStart,hourlyRate:3000},Date.now());
  fixture=apply(fixture,{type:'savePayrollDraft',month:end.slice(0,7),castId:'cast1',work:[{date:end,minutes:120}]},Date.now());
  delete fixture.auditLog;
  const seeded=await seedDenseV3(db,storeId,fixture,{media:true}),usage=storeStorageUsage(seeded);
  assert.ok(usage.bytes>maxNormalizedStoreBytes);assert.equal(usage.mediaCount,2351);
  const timings={};
  for(const [label,range] of [['month',{start,end,kind:'all'}],['year',{start:yearStart,end,kind:'cast'}]]){
    const expected=buildScopedPayrollRange(fixture,range),request=new URLSearchParams({storeId,payrollRange:'1',...range});
    const began=performance.now(),response=await proxy.dispatchFetch('http://localhost/?'+request),text=await response.text();
    assert.equal(response.ok,true,response.ok?'':text);const result=JSON.parse(text);timings[label]={ms:Math.round(performance.now()-began),bytes:Buffer.byteLength(text)};
    assert.equal(result.source,'indexed');assert.deepEqual(result.rows,expected.rows);assert.ok(result.rows[0].commission>0);
  }
  assert.equal((await db.prepare('SELECT revision FROM np_stores WHERE id=?').bind(storeId).first()).revision,1);
  t.diagnostic(JSON.stringify({bytes:usage.bytes,days:830,media:2351,selectedDays:[31,366],timings}));
});

test('actual V4 scoped historical manual cash edit and void preserve closed receipts and independent backup restore',{skip:process.env.NP_POS_TEST_ARCHIVED_CASH_D1!=='1'},async t=>{
 const {proxy,db}=await capacityProxy(t),storeId=(await createStore(db,owner,'締め済み入出金訂正の隔離試験')).store.id;
 const oldAt=Date.now()-3*86400000;
 let fixture=apply(createDemo('closed',oldAt),{type:'open',date:businessDate(oldAt),openingCash:20000},oldAt);
 fixture=apply(fixture,{type:'recordCashMovement',kind:'expense',category:'transport',amount:500,reason:'交通費'},oldAt+1);
 fixture=apply(fixture,{type:'recordCashMovement',kind:'deposit',category:'other',amount:1000,reason:'手動入金'},oldAt+2);
 fixture=apply(fixture,{type:'seat',tableIds:['a1'],guests:1,setId:'set60'},oldAt+3);
 const ticketId=fixture.tickets[0].id;fixture=apply(fixture,{type:'settle',ticketId,payments:[{method:'cash',amount:quote(fixture,ticketId).remaining}]},oldAt+4);
 fixture=apply(fixture,{type:'depart',ticketId},oldAt+5);fixture=apply(fixture,{type:'close',actualCash:summary(fixture).expectedCash},oldAt+6);
 const nextAt=oldAt+86400000;fixture=apply(fixture,{type:'open',date:businessDate(nextAt),openingCash:20000},nextAt);
 fixture=apply(fixture,{type:'close',actualCash:summary(fixture).expectedCash},nextAt+1);fixture.customers=syntheticCustomers(fixture,2);
 let current=await migrateState(db,owner,storeId,{operationId:'archived-cash-v4-migrate',snapshot:fixture});
 current=await compactClosedHistory(db,owner,storeId,{operationId:'archived-cash-v4-history',expectedRevision:current.revision,reason:'隔離台帳分割'});
 current=await compactCustomerMedia(db,owner,storeId,{operationId:'archived-cash-v4-media',expectedRevision:current.revision,reason:'隔離画像分割'});
 const before=(await readState(db,owner,storeId)).state,target=before.closedDays.at(-1),date=target.date,movementId=target.cashMovements[0].id,timings={};
 const rawRows=async()=>{const all={};for(const [kind,{name,columns}] of Object.entries(closedLedgerTables))if(kind!=='days'){const {results}=await db.prepare(`SELECT ${columns.join(',')} FROM ${name} WHERE store_id=? ORDER BY 1,2,3`).bind(storeId).all();all[kind]=results;}return all;},entities=await rawRows();
 async function command(action){
   const started=performance.now(),response=await proxy.dispatchFetch('http://localhost/?storeId='+encodeURIComponent(storeId)+'&liveScope=1',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({operationId:crypto.randomUUID(),expectedRevision:current.revision,historyRevision:current.historyRevision,liveScope:true,command:action})});
   current=await response.json();assert.equal(response.ok,true,response.ok?'':JSON.stringify(current));timings[action.type]=Math.round(performance.now()-started);assert.ok(current.liveScope);
 }
 await command({type:'open',date:businessDate(),openingCash:40000});
 const drawer=current.liveScope.todayReport.expectedCash;
 await command({type:'editArchivedCashMovement',archiveDate:date,movementId,kind:'expense',category:'transport',amount:700,reason:'精算書',correctionReason:'過去帳簿誤記'});
 assert.equal(current.liveScope.todayReport.expectedCash,drawer);
 await command({type:'voidArchivedCashMovement',archiveDate:date,movementId,correctionReason:'二重記録の取消'});
 const full=await readState(db,owner,storeId),after=full.state.closedDays.at(-1);
 assert.equal(after.expectedCash,target.expectedCash+500);assert.equal(after.discrepancy,-500);assert.equal(after.expenses,0);
 assert.deepEqual(after.closeEvidence.original,target.closeEvidence.original);assert.equal(after.closeEvidence.adjustments.length,target.closeEvidence.adjustments.length+2);
 assert.deepEqual(after.ticketSnapshots,target.ticketSnapshots);assert.deepEqual(full.state.closedDays[0],before.closedDays[0]);assert.deepEqual(full.state.customers,before.customers);assert.deepEqual(await rawRows(),entities);assert.equal(current.liveScope.todayReport.expectedCash,drawer);
 const restored=await restoreFixture(t,db,storeId);assert.deepEqual((await readState(restored,owner,storeId)).state,full.state);
 t.diagnostic(JSON.stringify({timings,exactRestore:true,unrelatedHistoryEqual:true,currentDrawerUnchanged:true}));
});

test('actual V4 D1 archived tender correction keeps unrelated normalized rows and independently restores exact state',{skip:process.env.NP_POS_TEST_ARCHIVED_TENDER_D1!=='1'},async t=>{
 const {proxy,db}=await capacityProxy(t),storeId=(await createStore(db,owner,'締め済み支払訂正の合成試験')).store.id,oldAt=Date.now()-3*86400000,date=businessDate(oldAt);
 let fixture=apply(createDemo('closed',oldAt),{type:'open',date,openingCash:10000},oldAt);
 for(const tableId of ['a1','a2']){
   fixture=apply(fixture,{type:'seat',tableIds:[tableId],guests:1,setId:'set60'},oldAt+1);const ticketId=fixture.tickets.at(-1).id;
   fixture=apply(fixture,{type:'order',ticketId,items:[{menuId:'highball',quantity:2}]},oldAt+2);
   if(tableId==='a2')fixture=apply(fixture,{type:'deposit',ticketId,method:'cash',amount:1000},oldAt+3);
   fixture=apply(fixture,{type:'settle',ticketId,payments:[{method:'cash',amount:quote(fixture,ticketId).remaining}]},oldAt+4);
   fixture=apply(fixture,{type:'depart',ticketId},oldAt+5);
 }
 fixture=apply(fixture,{type:'close',actualCash:summary(fixture).expectedCash},oldAt+6);
 let nextAt=oldAt+86400000;fixture=apply(fixture,{type:'open',date:businessDate(nextAt),openingCash:12345},nextAt);fixture=apply(fixture,{type:'close',actualCash:summary(fixture).expectedCash},nextAt+1);
 fixture.customers=syntheticCustomers(fixture,2);
 let current=await migrateState(db,owner,storeId,{operationId:'archived-tender-v4-migrate',snapshot:fixture});
 current=await compactClosedHistory(db,owner,storeId,{operationId:'archived-tender-v4-history',expectedRevision:current.revision,reason:'隔離台帳分割'});
 current=await compactCustomerMedia(db,owner,storeId,{operationId:'archived-tender-v4-media',expectedRevision:current.revision,reason:'隔離画像分割'});
 const before=(await readState(db,owner,storeId)).state,old=before.closedDays.at(-1),target=old.ticketSnapshots[1],amount=target.payments[0].amount;
 const rawRows=async()=>{const all={};for(const [kind,{name,columns}] of Object.entries(closedLedgerTables))if(kind!=='days'){
   const {results}=await db.prepare(`SELECT ${columns.join(',')} FROM ${name} WHERE store_id=? ORDER BY 1,2,3`).bind(storeId).all();
   all[kind]=results.filter(row=>kind==='lines'||row.business_date!==date||(kind==='tickets'?row.ordinal!==1:row.record_ordinal!==1||row.tender_kind!=='payment'));
 }return all;},entities=await rawRows();
 const url='http://localhost/?storeId='+encodeURIComponent(storeId)+'&liveScope=1',timings={};
 async function call(action){
  const started=performance.now(),response=await proxy.dispatchFetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({operationId:crypto.randomUUID(),expectedRevision:current.revision,historyRevision:current.historyRevision,liveScope:true,command:action})});
  current=await response.json();assert.equal(response.ok,true,response.ok?'':JSON.stringify(current));timings[action.type]=Math.round(performance.now()-started);assert.ok(current.liveScope);
 }
 await call({type:'open',date:businessDate(),openingCash:25000});const today=current.liveScope.todayReport;
 await call({type:'correctSettledTicketPayments',archiveDate:date,recordOrdinal:1,ticketId:target.id,payments:[{method:'card',amount}],reason:'隔離試験・決済方法の帳簿訂正'});
 assert.deepEqual(current.liveScope.todayReport,today);assert.deepEqual(await rawRows(),entities);
 const full=await readState(db,owner,storeId),adjusted=full.state.closedDays.at(-1),receipt=adjusted.ticketSnapshots[1];
 assert.equal(adjusted.expectedCash,old.expectedCash-amount);assert.equal(adjusted.actualCash,old.actualCash);assert.equal(adjusted.sales,old.sales);
 assert.deepEqual(receipt.lines,target.lines);assert.deepEqual(receipt.deposits,target.deposits);assert.deepEqual(receipt.settlement,target.settlement);assert.equal(receipt.payments[0].method,'card');
 assert.deepEqual(full.state.closedDays[0],before.closedDays[0]);assert.deepEqual(full.state.customers,before.customers);
 const restored=await restoreFixture(t,db,storeId);assert.deepEqual((await readState(restored,owner,storeId)).state,full.state);
 t.diagnostic(JSON.stringify({timings,exactRestore:true,unrelatedRowsEqual:true,currentReportUnchanged:true}));
});

test('V4 bounded closed accounting range exports exact CSV at 830 days and 2351 images',{skip:process.env.NP_POS_TEST_SCOPE_ACCOUNTING_D1!=='1'},async t=>{
 const {buildScopedAccounting}=await import('../docs/scoped-accounting.mjs');
 const {proxy,db}=await capacityProxy(t),storeName='大容量会計CSV合成D1試験',storeId=(await createStore(db,owner,storeName)).store.id;
 const fixture=denseCapacityFixture(830);fixture.customers=syntheticCustomers(fixture,2350);
 fixture.customers[0].bottleKeeps=[{name:'合成ボトル',quantity:1,unit:'本',expiresAt:'2026-12-31',photo}];
 // One genuine, distinct historic day with an unlinked expense and a paid
 // receipt is inserted into the dense synthetic history before seeding.
 const targetDate=fixture.closedDays[10].date,targetAt=Date.parse(targetDate+'T20:00:00+09:00');
 let day=createDemo('closed',targetAt);day.nextId=500000;day.nextTicket=500000;
 const localStep=action=>day=apply(day,action,targetAt);
 localStep({type:'open',date:targetDate,openingCash:20000});
 localStep({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});const targetId=day.tickets[0].id;
 localStep({type:'settle',ticketId:targetId,payments:[{method:'cash',amount:quote(day,targetId).remaining}]});localStep({type:'depart',ticketId:targetId});
 localStep({type:'recordCashMovement',kind:'expense',category:'supplies',amount:500,reason:'隔離備品費',destination:''});
 localStep({type:'close',actualCash:summary(day).expectedCash});
 fixture.closedDays[10]=day.closedDays[0];fixture.cashMovements=day.cashMovements;fixture.nextId=day.nextId;fixture.nextTicket=day.nextTicket;
 const original=fixture.closedDays[10],ticket=original.ticketSnapshots[0],movement=original.cashMovements[0];

 const seeded=await seedDenseV3(db,storeId,fixture,{media:true}),usage=storeStorageUsage(seeded);
 assert.ok(usage.bytes>maxNormalizedStoreBytes);assert.equal(usage.mediaCount,2351);
 const end=fixture.day.date,timings={};
 for(const [label,start,format] of [['month',fixture.closedDays[30].date,'daily'],['year',fixture.closedDays[365].date,'tickets'],['cash',fixture.closedDays[365].date,'cash']]){
   const range={start,end,format},expected=buildScopedAccounting(fixture,range,{source:'indexed',revision:1,historyRevision:1,storeName,storeId});
   const url='http://localhost/?'+new URLSearchParams({storeId,accountingRange:'1',revision:'1',...range});
   const began=performance.now(),response=await proxy.dispatchFetch(url),content=await response.text(),result=JSON.parse(content);
   assert.equal(response.ok,true,response.ok?'':content);assert.deepEqual(result,expected);timings[label]={ms:Math.round(performance.now()-began),bytes:Buffer.byteLength(content),days:result.dayCount,records:result.recordCount};
 }
 assert.equal((await db.prepare('SELECT revision FROM np_stores WHERE id=?').bind(storeId).first()).revision,1);
 // Both independent historical correction paths operate above the full-state
 // ceiling; the subsequent bounded CSV must reflect the corrected evidence.
 let current=await readState(db,owner,storeId,undefined,{liveScope:true}),today=structuredClone(current.liveScope.todayReport);
 const call=async(action)=>{
   const began=performance.now(),res=await proxy.dispatchFetch('http://localhost/?'+new URLSearchParams({storeId,liveScope:'1'}),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({operationId:crypto.randomUUID(),expectedRevision:current.revision,historyRevision:current.historyRevision,liveScope:true,command:action})});
   const content=await res.text();assert.equal(res.ok,true,res.ok?'':content);current=JSON.parse(content);timings[action.type]={ms:Math.round(performance.now()-began),bytes:Buffer.byteLength(content)};
   assert.ok(current.liveScope);assert.deepEqual(current.liveScope.todayReport,today);
 };
 await call({type:'correctSettledTicketPayments',archiveDate:targetDate,recordOrdinal:0,ticketId:targetId,payments:[{method:'card',amount:ticket.payments[0].amount}],reason:'隔離歴史会計の決済訂正'});
 await call({type:'editArchivedCashMovement',archiveDate:targetDate,movementId:movement.id,kind:'expense',category:'supplies',amount:700,reason:'隔離領収書の額',correctionReason:'隔離歴史経費訂正'});
 // Staff compensation is derived only from retained attendance/rates. The
 // monthly finalized record must remain independent of all closed sales.
 await call({type:'saveStaffPerson',name:'隔離給与試験従業員',role:'staff',enabled:true});
 const personId=current.state.staffLabor.people.find(row=>row.name==='隔離給与試験従業員').id,month=targetDate.slice(0,7);
 await call({type:'saveStaffRate',personId,effectiveDate:targetDate,hourlyRate:2000});
 await call({type:'saveStaffAttendance',personId,date:targetDate,clockInAt:targetAt,clockOutAt:targetAt+120*60_000,breakMinutes:0,reason:'隔離勤怠'});
 await call({type:'saveStaffPayrollDraft',personId,month,allowances:[{label:'手当',amount:500}],deductions:[{label:'控除',amount:100}]});
 await call({type:'finalizeStaffPayroll',personId,month,expectedNet:4400});
 const finalized=current.state.staffPayroll.records.find(row=>row.personId===personId&&row.month===month);assert.equal(finalized.status,'final');assert.equal(finalized.snapshot.net,4400);

 const restored=await restoreFixture(t,db,storeId,{withSqlite:true,maxTicks:1000});
 const chunks=restored.sqlite.prepare('SELECT position,payload FROM np_state_chunks WHERE store_id=? ORDER BY position').all(storeId),sections=restored.sqlite.prepare('SELECT section,position,payload FROM np_state_sections WHERE store_id=? ORDER BY section,position').all(storeId),ledger=restored.sqlite.prepare('SELECT * FROM np_closed_ledger_projection WHERE store_id=?').get(storeId);
 const exact=decodeStoreSections(chunks,sections,current.revision,{historyRows:normalizedHistorySqliteRows(restored.sqlite,storeId),mediaRows:customerMediaSqliteRows(restored.sqlite,storeId),ledgerSourceRevision:ledger.source_revision,ledgerFormat:ledger.format_version,ledgerOmittedDays:ledger.omitted_days,allowLargeRestore:true});
 assert.equal(exact.storage.totalBytes,current.storage.bytes);assert.deepEqual(exact.state.customers,fixture.customers);
 assert.deepEqual(exact.state.closedDays.filter(row=>row.date!==targetDate),fixture.closedDays.filter(row=>row.date!==targetDate));
 const corrected=exact.state.closedDays.find(row=>row.date===targetDate),amount=ticket.payments[0].amount;
 assert.equal(corrected.sales,original.sales);assert.equal(corrected.actualCash,original.actualCash);assert.equal(corrected.expectedCash,original.expectedCash-amount-200);
 assert.deepEqual(corrected.closeEvidence.original,original.closeEvidence.original);
 assert.deepEqual(corrected.ticketSnapshots[0].lines,ticket.lines);assert.equal(corrected.ticketSnapshots[0].payments[0].method,'card');
 assert.equal(corrected.cashMovements[0].amount,700);assert.equal(corrected.closeEvidence.adjustments.length,2);assert.deepEqual(exact.state.stock,fixture.stock);
 assert.deepEqual(exact.state.staffPayroll.records.find(row=>row.personId===personId&&row.month===month),finalized);
 for(const format of ['daily','cash']){
   const range={start:targetDate,end:targetDate,format},expected=buildScopedAccounting(exact.state,range,{source:'indexed',revision:current.revision,historyRevision:current.historyRevision,storeName,storeId});
   const response=await proxy.dispatchFetch('http://localhost/?'+new URLSearchParams({storeId,accountingRange:'1',revision:String(current.revision),...range})),result=await response.json();
   assert.equal(response.ok,true,JSON.stringify(result));assert.deepEqual(result,expected);
 }

 t.diagnostic(JSON.stringify({bytes:usage.bytes,days:830,media:2351,timings,exact:true,readPhaseNoWrite:true,exactRestoreAfterCorrections:true,staffPayrollNet:finalized.snapshot.net}));
});

// Real owner-only migration, with closed history and photos intentionally
// omitted from the operational snapshot. Every original byte is reconstructed
// from the retained canonical rows after the atomic format change.
test('V4 to V5 migration is explicit, closed-store owner-only, idempotent and lossless',async t=>{
 const {db,sqlite}=memoryDatabase(t),id=(await createStore(db,owner,'V5 保存方式の隔離試験')).store.id;
 const original=denseCapacityFixture(2);original.customers=syntheticCustomers(original,3);
 let current=await migrateState(db,owner,id,{operationId:crypto.randomUUID(),snapshot:original});
 current=await compactClosedHistory(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:current.revision,reason:'正規化検証'});
 current=await compactCustomerMedia(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:current.revision,reason:'分割保存検証'});
 const before=await readState(db,owner,id),check=await inspectClosedHistory(db,owner,id);
 assert.equal(check.entityEligible,true);assert.ok(check.entityPreviewRows>0);
 await inviteMember(db,owner,id,staff.email,'admin');await listStores(db,staff);
 const request={operationId:crypto.randomUUID(),expectedRevision:before.revision,reason:'個別保存試験'};
 await assert.rejects(compactStateEntities(db,staff,id,request),{code:'forbidden'});
 await assert.rejects(compactStateEntities(db,owner,id,{...request,expectedRevision:before.revision-1}),{code:'revision-conflict'});
 const changed=await compactStateEntities(db,owner,id,request);
 assert.equal(changed.revision,before.revision+1);assert.equal(changed.storage.entityNormalized,true);
 assert.equal(changed.storage.maxBytes,maxEntityNormalizedStoreBytes);
 assert.equal(changed.storage.bytes,before.storage.bytes);
 assert.deepEqual((await readState(db,owner,id)).state,before.state);
 const replay=await compactStateEntities(db,owner,id,request);assert.equal(replay.revision,changed.revision);
 assert.equal((await inspectClosedHistory(db,owner,id)).entityReason,'entity-already-normalized');
 assert.match(sqlite.prepare('SELECT payload FROM np_state_chunks WHERE store_id=? AND position=0').get(id).payload,/^NP-POS-SECTIONS-V5\n/);
 const rows=sqlite.prepare('SELECT payload FROM np_audit_events WHERE store_id=? ORDER BY revision DESC').all(id).map(row=>JSON.parse(row.payload));
 assert.equal(rows.filter(row=>row.action==='compactStateEntities').length,1);assert.equal(rows[0].reason,request.reason);
});

test('V5 seeded store over 80MiB accepts real D1 scoped floor operations, paged accounting and independent exact restore',{skip:process.env.NP_POS_TEST_ENTITY_LARGE_D1!=='1'},async t=>{
 const {proxy,db}=await capacityProxy(t),storeName='V5大容量合成隔離試験',id=(await createStore(db,owner,storeName)).store.id;
 const fixture=denseCapacityFixture(1400);fixture.customers=syntheticCustomers(fixture,3500);
 const seeded=await seedDenseV3(db,id,fixture,{media:true,entities:true}),usage=storeStorageUsage(seeded);
 assert.equal(usage.entityNormalized,true);assert.ok(usage.bytes>maxMediaNormalizedStoreBytes);
 assert.ok(usage.normalizedHistoryBytes>32*1048576);assert.ok(usage.mediaBytes>32*1048576);
 const timing={};const url='http://localhost/?'+new URLSearchParams({storeId:id,liveScope:'1'});
 let current=await readState(db,owner,id,undefined,{liveScope:true});assert.ok(current.liveScope);
 const call=async action=>{
  const started=performance.now(),response=await proxy.dispatchFetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({command:action,operationId:crypto.randomUUID(),expectedRevision:current.revision,historyRevision:current.historyRevision,liveScope:true})});
  const raw=await response.text();assert.equal(response.ok,true,raw.slice(0,700));current=JSON.parse(raw);assert.equal(current.storage.entityNormalized,true);timing[action.type]=Math.round(performance.now()-started);
 };
 const date=businessDate(Date.now());await call({type:'open',date,openingCash:1000});await call({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});
 const ticketId=current.state.tickets.at(-1).id;
 await call({type:'order',ticketId,items:[{menuId:'highball',quantity:2,castIds:[]}]});
 const receipt=quote(current.state,ticketId);
 await call({type:'settle',ticketId,payments:[{method:'cash',amount:receipt.remaining}]});
 await call({type:'depart',ticketId});await call({type:'close',actualCash:current.liveScope.todayReport.expectedCash});
 const range={start:fixture.closedDays[365].date,end:fixture.day.date,format:'tickets'};
 const started=performance.now(),response=await proxy.dispatchFetch('http://localhost/?'+new URLSearchParams({storeId:id,accountingRange:'1',revision:String(current.revision),...range}));
 const csv=await response.json();assert.equal(response.ok,true,JSON.stringify(csv).slice(0,500));timing.accounting=Math.round(performance.now()-started);
 const restored=await restoreFixture(t,db,id,{withSqlite:true,maxTicks:1400});
 const chunks=restored.sqlite.prepare('SELECT position,payload FROM np_state_chunks WHERE store_id=? ORDER BY position').all(id),sections=restored.sqlite.prepare('SELECT section,position,payload FROM np_state_sections WHERE store_id=? ORDER BY section,position').all(id),ledger=restored.sqlite.prepare('SELECT * FROM np_closed_ledger_projection WHERE store_id=?').get(id);
 const exact=decodeStoreSections(chunks,sections,current.revision,{historyRows:normalizedHistorySqliteRows(restored.sqlite,id),mediaRows:customerMediaSqliteRows(restored.sqlite,id),ledgerSourceRevision:ledger.source_revision,ledgerFormat:ledger.format_version,ledgerOmittedDays:ledger.omitted_days,allowLargeRestore:true});
 assert.equal(exact.storage.totalBytes,current.storage.bytes);assert.deepEqual(exact.state.customers,fixture.customers);assert.deepEqual(exact.state.closedDays.slice(1),fixture.closedDays);
 assert.equal(exact.state.closedDays[0].date,date);assert.equal(exact.state.closedDays[0].ticketSnapshots[0].lines.length,2);
 const {buildScopedAccounting}=await import('../docs/scoped-accounting.mjs');
 assert.deepEqual(csv,buildScopedAccounting(exact.state,range,{source:'indexed',revision:current.revision,historyRevision:current.historyRevision,storeName,storeId:id}));
 t.diagnostic(JSON.stringify({initialBytes:usage.bytes,finalBytes:current.storage.bytes,historyBytes:current.storage.normalizedHistoryBytes,mediaBytes:current.storage.mediaBytes,days:1401,mediaCount:3500,entityRows:current.storage.entityRowsCount,timing,exactRestore:true}));
});

test('real D1 owner can migrate a V4 store beyond the complete-state ceiling to V5 without reading all historical or media payloads',{skip:process.env.NP_POS_TEST_ENTITY_LARGE_D1!=='1'},async t=>{
 const {proxy,db}=await capacityProxy(t),id=(await createStore(db,owner,'大容量V4移行隔離')).store.id;
 const fixture=denseCapacityFixture(400);fixture.customers=syntheticCustomers(fixture,1200);
 const seeded=await seedDenseV3(db,id,fixture,{media:true}),usage=storeStorageUsage(seeded);
 assert.ok(usage.bytes>maxFullStateBytes);
 const check=await inspectClosedHistory(db,owner,id);assert.equal(check.entityEligible,true);
 const request={operationId:crypto.randomUUID(),expectedRevision:1,reason:'大容量V4移行検証'};
 const url='http://localhost/?'+new URLSearchParams({storeId:id,compactEntities:'1'});
 const call=async()=>{const started=performance.now(),raw=await proxy.dispatchFetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(request)}),text=await raw.text();assert.equal(raw.ok,true,text.slice(0,700));return {result:JSON.parse(text),ms:Math.round(performance.now()-started)};};
 const {result,ms}=await call();assert.equal(result.storage.entityNormalized,true);assert.equal(result.storage.bytes,usage.bytes);assert.equal(result.revision,2);
 assert.equal((await call()).result.revision,2);
 const after=await inspectClosedHistory(db,owner,id);assert.equal(after.entityReason,'entity-already-normalized');
 const restored=await restoreFixture(t,db,id,{withSqlite:true,maxTicks:800});
 const chunks=restored.sqlite.prepare('SELECT position,payload FROM np_state_chunks WHERE store_id=? ORDER BY position').all(id),sections=restored.sqlite.prepare('SELECT section,position,payload FROM np_state_sections WHERE store_id=? ORDER BY section,position').all(id),ledger=restored.sqlite.prepare('SELECT * FROM np_closed_ledger_projection WHERE store_id=?').get(id);
 const exact=decodeStoreSections(chunks,sections,2,{historyRows:normalizedHistorySqliteRows(restored.sqlite,id),mediaRows:customerMediaSqliteRows(restored.sqlite,id),ledgerSourceRevision:ledger.source_revision,ledgerFormat:ledger.format_version,ledgerOmittedDays:ledger.omitted_days,allowLargeRestore:true});
 assert.deepEqual(exact.state,fixture);assert.equal(exact.storage.totalBytes,usage.bytes);
 t.diagnostic(JSON.stringify({bytes:usage.bytes,days:400,media:1200,migrationMs:ms,entityRows:after.entityRowsCount,exactRestore:true}));
});

test('V5 closed archive beyond 24MiB supports cast monthly preview, version-fenced payroll and independent restore',{skip:process.env.NP_POS_TEST_V5_CAST_D1!=='1'},async t=>{
 const {proxy,db}=await capacityProxy(t),id=(await createStore(db,owner,'大容量キャスト給与隔離')).store.id;
 const fixture=denseCapacityFixture(360,{castPay:true});fixture.customers=syntheticCustomers(fixture,1200);
 const seeded=await seedDenseV3(db,id,fixture,{media:true,entities:true}),usage=storeStorageUsage(seeded);assert.ok(usage.bytes>maxFullStateBytes);
 let current=await readState(db,owner,id,undefined,{liveScope:true}),timing={};
 const call=async command=>{
  const started=performance.now(),response=await proxy.dispatchFetch('http://localhost/?'+new URLSearchParams({storeId:id,liveScope:'1'}),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({command,operationId:crypto.randomUUID(),expectedRevision:current.revision,historyRevision:current.historyRevision,liveScope:true})});
  const json=await response.json();assert.equal(response.ok,true,JSON.stringify(json).slice(0,700));current=json;timing[command.type]=Math.round(performance.now()-started);
 };
 const date=fixture.closedDays[65].date,month=date.slice(0,7),castId='cast1',selection={month,castId};
 await call({type:'savePayrollRate',castId,effectiveDate:month+'-01',hourlyRate:3000});
 const draft={type:'savePayrollDraft',...selection,work:[{date,minutes:120}],allowances:[{label:'隔離手当',amount:1000}],deductions:[{label:'隔離控除',amount:200}],manualAdvance:0};
 await call(draft);
 const started=performance.now(),response=await proxy.dispatchFetch('http://localhost/?'+new URLSearchParams({storeId:id,castPayroll:'1',...selection})),preview=await response.json();
 assert.equal(response.ok,true,JSON.stringify(preview).slice(0,500));assert.equal(preview.status,'draft');assert.ok(preview.pay.rawCommission>0);timing.preview=Math.round(performance.now()-started);
 await call({type:'finalizePayroll',...selection,expectedNet:preview.pay.net,expectedPayrollRevision:current.revision});
 const frozen=current.state.payroll.records.find(row=>row.month===month&&row.castId===castId);assert.equal(frozen.status,'final');assert.deepEqual(frozen.snapshot,preview.pay);
 const restored=await restoreFixture(t,db,id,{withSqlite:true,maxTicks:800});
 const chunks=restored.sqlite.prepare('SELECT position,payload FROM np_state_chunks WHERE store_id=? ORDER BY position').all(id),sections=restored.sqlite.prepare('SELECT section,position,payload FROM np_state_sections WHERE store_id=? ORDER BY section,position').all(id),ledger=restored.sqlite.prepare('SELECT * FROM np_closed_ledger_projection WHERE store_id=?').get(id);
 const exact=decodeStoreSections(chunks,sections,current.revision,{historyRows:normalizedHistorySqliteRows(restored.sqlite,id),mediaRows:customerMediaSqliteRows(restored.sqlite,id),ledgerSourceRevision:ledger.source_revision,ledgerFormat:ledger.format_version,ledgerOmittedDays:ledger.omitted_days,allowLargeRestore:true});
 assert.deepEqual(exact.state.closedDays,fixture.closedDays);assert.deepEqual(exact.state.customers,fixture.customers);assert.deepEqual(exact.state.payroll.records.find(row=>row.month===month&&row.castId===castId),frozen);
 const {previewPayroll}=await import('../docs/payroll.mjs');assert.deepEqual(previewPayroll(exact.state,draft),preview.pay);
 t.diagnostic(JSON.stringify({bytes:usage.bytes,days:360,photos:1200,rawCommission:preview.pay.rawCommission,net:preview.pay.net,timing,exactRestore:true}));
});

// Real, isolated Workerd/D1 and an inventory stream larger than the former
// entire live-state allowance. Synthetic records use the business engine's
// actual stock adjustment shape and balanced increments/decrements.
test('V6 over 24MiB inventory-only history serves bounded sales, concurrent orders and exact independent restore',{skip:process.env.NP_POS_TEST_V6_INVENTORY_D1!=='1'},async t=>{
 const {proxy,db}=await capacityProxy(t),storeId=(await createStore(db,owner,'大容量在庫台帳隔離試験')).store.id;
 const fixture=denseCapacityFixture(35),at=Date.now()-86400000;
 let scratch=apply(createDemo('closed',at),{type:'open',date:businessDate(at),openingCash:1000},at);
 for(const quantity of [0.25,-0.25])scratch=apply(scratch,{type:'stockAdjust',stockId:'soda',quantity,reason:'合成在庫履歴'.repeat(12)},at);
 // The synthetic rows are ordered oldest first in SQL; each pair nets zero.
 const count=52000;
 fixture.movements=Array.from({length:count},(_,i)=>({...scratch.movements[i%2],id:'synthetic-inventory-'+(count-i),at:at-i*1000,date:businessDate(at-i*1000)}));
 fixture.menu.find(row=>row.id==='highball').recipe=structuredClone(createDemo().menu.find(row=>row.id==='highball').recipe);
 const seeded=await seedDenseV3(db,storeId,fixture,{media:true,entities:true,inventory:true}),usage=storeStorageUsage(seeded);
 assert.ok(usage.inventoryBytes>maxFullStateBytes);assert.ok(usage.bytes>maxFullStateBytes);
 assert.ok(usage.liveBytes<maxStoreSnapshotBytes);assert.equal(usage.inventoryCount,count);
 const url='http://localhost/?'+new URLSearchParams({storeId,liveScope:'1'});
 const start=performance.now(),initialResponse=await proxy.dispatchFetch(url),initial=await initialResponse.json();
 assert.equal(initialResponse.ok,true,JSON.stringify(initial).slice(0,700));assert.ok(initial.liveScope.omittedFields.includes('movements'));assert.deepEqual(initial.state.movements,[]);
 let r=initial;const timing={read:Math.round(performance.now()-start)};
 const send=async command=>{
  const began=performance.now(),response=await proxy.dispatchFetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({command,operationId:crypto.randomUUID(),expectedRevision:r.revision,historyRevision:r.historyRevision,liveScope:true})});
  const text=await response.text();assert.equal(response.ok,true,text.slice(0,700));r=JSON.parse(text);assert.deepEqual(r.state.movements,[]);assert.ok(r.liveScope.omittedFields.includes('movements'));
  timing[command.type]=Math.round(performance.now()-began);
 };
 const date=businessDate(Date.now());
 await send({type:'open',date,openingCash:10000});await send({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});
 const ticketId=r.state.tickets[0].id,expectedRevision=r.revision,historyRevision=r.historyRevision;
 const orders=await Promise.all(Array.from({length:5},async()=>{const began=performance.now(),response=await proxy.dispatchFetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({command:{type:'order',ticketId,items:[{menuId:'highball',quantity:1,castIds:[]}]},operationId:crypto.randomUUID(),expectedRevision,historyRevision,liveScope:true,allowConcurrentOrder:true})});const text=await response.text();assert.equal(response.ok,true,text.slice(0,700));return Math.round(performance.now()-began);}));
 r=await readState(db,owner,storeId,undefined,{liveScope:true});assert.equal(r.storage.inventoryCount,count+10);
 assert.equal(r.state.tickets[0].lines.length,6);timing.concurrentOrders=orders;
 await send({type:'settle',ticketId,payments:[{method:'cash',amount:quote(r.state,ticketId).remaining}]});await send({type:'depart',ticketId});await send({type:'close',actualCash:r.liveScope.todayReport.expectedCash});
 const page=await readInventoryLedger(db,owner,storeId,{limit:30});assert.equal(page.movementCount,count+10);assert.equal(page.records.length,30);assert.equal(page.records[0].ordinal,count+9);
 const range={start:fixture.closedDays.at(-1).date,end:date};
 const summaryStarted=performance.now(),summaryResponse=await proxy.dispatchFetch('http://localhost/?'+new URLSearchParams({storeId,inventorySummary:'1',revision:String(page.revision),...range})),costSummary=await summaryResponse.json();
 assert.equal(summaryResponse.ok,true,JSON.stringify(costSummary).slice(0,600));assert.equal(costSummary.recordCount,count+10);timing.inventorySummary=Math.round(performance.now()-summaryStarted);
 const restored=await restoreFixture(t,db,storeId,{withSqlite:true,maxTicks:1200});
 const inventory=inventoryLedgerSqliteRows(restored.sqlite,storeId);
 assert.deepEqual(inventory.slice(0,count).map(row=>JSON.parse(row.payload)).reverse(),fixture.movements);
 assert.equal(inventory.length,count+10);
 const chunks=restored.sqlite.prepare('SELECT position,payload FROM np_state_chunks WHERE store_id=? ORDER BY position').all(storeId),sections=restored.sqlite.prepare('SELECT section,position,payload FROM np_state_sections WHERE store_id=? ORDER BY section,position').all(storeId),ledger=restored.sqlite.prepare('SELECT * FROM np_closed_ledger_projection WHERE store_id=?').get(storeId);
 const exact=decodeStoreSections(chunks,sections,r.revision,{historyRows:normalizedHistorySqliteRows(restored.sqlite,storeId),mediaRows:customerMediaSqliteRows(restored.sqlite,storeId),inventoryRows:inventory,ledgerSourceRevision:ledger.source_revision,ledgerFormat:ledger.format_version,ledgerOmittedDays:ledger.omitted_days,allowLargeRestore:true});
 assert.deepEqual(exact.state.closedDays.slice(1),fixture.closedDays);assert.equal(exact.storage.totalBytes,r.storage.bytes);assert.deepEqual(exact.state.stock,r.state.stock);
 assert.deepEqual(exact.state.movements.slice(-count),fixture.movements);
 const {localInventorySummary}=await import('../docs/inventory-range-summary.mjs');assert.deepEqual(costSummary,localInventorySummary(exact.state.movements,range,'indexed',page.revision));
 t.diagnostic(JSON.stringify({bytes:usage.bytes,inventoryBytes:usage.inventoryBytes,liveBytes:usage.liveBytes,inventoryRows:count+10,days:36,timing,exactRestore:true}));
});

test('real D1 V5 store above 24MiB can promote inventory to V6 without full history transfer',{skip:process.env.NP_POS_TEST_V6_INVENTORY_D1!=='1'},async t=>{
 const {proxy,db}=await capacityProxy(t),storeId=(await createStore(db,owner,'V5大容量在庫移行隔離')).store.id;
 const fixture=denseCapacityFixture(340);fixture.customers=syntheticCustomers(fixture,1200);
 const at=Date.now()-86400000;let stock=apply(createDemo('closed',at),{type:'open',date:businessDate(at),openingCash:1000},at);
 for(const quantity of [0.25,-0.25])stock=apply(stock,{type:'stockAdjust',stockId:'soda',quantity,reason:'V5移行の実在庫形状'},at);
 fixture.movements=stock.movements;
 const seeded=await seedDenseV3(db,storeId,fixture,{media:true,entities:true}),usage=storeStorageUsage(seeded);
 assert.ok(usage.bytes>maxFullStateBytes);
 const check=await inspectClosedHistory(db,owner,storeId);assert.equal(check.inventoryEligible,true);
 const request={operationId:crypto.randomUUID(),expectedRevision:1,reason:'大容量の在庫台帳移行検証'};
 const url='http://localhost/?'+new URLSearchParams({storeId,compactInventory:'1'});
 const call=async()=>{const start=performance.now(),response=await proxy.dispatchFetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(request)}),text=await response.text();assert.equal(response.ok,true,text.slice(0,700));return {result:JSON.parse(text),ms:Math.round(performance.now()-start)};};
 const {result,ms}=await call();assert.equal(result.revision,2);assert.equal(result.storage.inventoryNormalized,true);assert.equal(result.storage.bytes,usage.bytes);
 assert.ok(result.liveScope.omittedFields.includes('movements'));assert.equal((await call()).result.revision,2);
 const read=await readState(db,owner,storeId,undefined,{liveScope:true});assert.deepEqual(read.state.movements,[]);assert.equal(read.storage.inventoryCount,fixture.movements.length);
 t.diagnostic(JSON.stringify({bytes:usage.bytes,days:340,media:1200,migrationMs:ms,inventoryCount:read.storage.inventoryCount,replay:true}));
});

// A genuine engine-calculated 110-expense day, cloned across unique business
// dates and record IDs. Both global journal and immutable close evidence are
// consistent. The synthetic fixture is seeded before any measured operation.
function denseCashFixture(dayCount=500,rowsPerDay=110){
 const at=Date.now()-86400000;let state=createDemo('closed',at);
 const actor={id:owner.uid,label:'合成経費管理者',role:'admin'};
 state.menu.find(row=>row.id==='highball').recipe=[];
 const step=(command,offset=0)=>state=apply(state,command,at+offset,actor);
 step({type:'open',date:businessDate(at),openingCash:30000});
 for(let i=0;i<rowsPerDay;i++)step({type:'recordCashMovement',kind:'expense',category:'supplies',amount:10,reason:'合成経費'.repeat(24),destination:'合成支払先'},i);
 step({type:'seat',tableIds:['a1'],guests:1,setId:'set60'},200);const ticketId=state.tickets.at(-1).id;
 step({type:'order',ticketId,items:[{menuId:'highball',quantity:1,castIds:[]}]},210);
 step({type:'settle',ticketId,payments:[{method:'cash',amount:quote(state,ticketId).remaining}]},220);step({type:'depart',ticketId},230);step({type:'close',actualCash:summary(state).expectedCash},240);
 delete state.auditLog;const day=state.closedDays[0],number=dayCount+1000;state.tickets[0].number=number;day.ticketSnapshots[0].number=number;state.nextTicket=number+1;
 for(let i=1;i<dayCount;i++){
  const delta=-i*86400000,copy=structuredClone(day),ticket=copy.ticketSnapshots[0];copy.date=businessDate(at+delta);copy.openedAt+=delta;copy.closedAt+=delta;copy.closeEvidence.closedAt+=delta;
  for(const row of copy.cashMovements){row.id+='-past-'+i;row.date=copy.date;row.at+=delta;}
  ticket.id+='-past-'+i;ticket.number-=i;
  for(const field of ['createdAt','endsAt','settledAt','departedAt'])ticket[field]+=delta;
  for(const row of ticket.tableHistory){row.attachedAt+=delta;row.releasedAt+=delta;}
  for(const line of ticket.lines){line.id+='-past-'+i;line.createdAt+=delta;}
  for(const payment of ticket.payments){payment.id+='-past-'+i;payment.at+=delta;}
  state.closedDays.push(copy);
 }
 state.cashMovements=[...state.closedDays].reverse().flatMap(row=>row.cashMovements);
 state.customers=[];return state;
}

test('V7 cash journal exceeds former live/full limits; scoped sales, dated cash correction and independent exact restore',{skip:process.env.NP_POS_TEST_V7_OPERATIONAL_D1!=='1'},async t=>{
 const {proxy,db}=await capacityProxy(t),storeName='V7大容量入出金隔離試験',storeId=(await createStore(db,owner,storeName)).store.id;
 const fixture=denseCashFixture(500,110),seeded=await seedDenseV3(db,storeId,fixture,{media:true,entities:true,inventory:true,operational:true}),usage=storeStorageUsage(seeded);
 assert.ok(usage.cashBytes>maxFullStateBytes);assert.ok(usage.liveBytes<maxStoreSnapshotBytes);assert.equal(usage.cashCount,55000);
 const url='http://localhost/?'+new URLSearchParams({storeId,liveScope:'1'}),start=performance.now(),res=await proxy.dispatchFetch(url),initial=await res.json();
 assert.equal(res.ok,true,JSON.stringify(initial).slice(0,700));assert.ok(initial.liveScope.omittedFields.includes('cashMovements.history'));assert.equal(initial.state.cashMovements.length,110);
 let r=initial;const timing={read:Math.round(performance.now()-start)};
 const send=async command=>{
  const began=performance.now(),response=await proxy.dispatchFetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({command,operationId:crypto.randomUUID(),expectedRevision:r.revision,historyRevision:r.historyRevision,liveScope:true})});
  const text=await response.text();assert.equal(response.ok,true,text.slice(0,700));r=JSON.parse(text);assert.ok(r.liveScope.omittedFields.includes('cashMovements.history'));assert.ok(r.state.cashMovements.every(row=>row.date===r.state.day.date));timing[command.type]=Math.round(performance.now()-began);
 };
 const date=businessDate(Date.now()),target=fixture.closedDays[10].cashMovements[0],targetDate=target.date;
 await send({type:'open',date,openingCash:30000});assert.deepEqual(r.state.cashMovements,[]);
 await send({type:'recordCashMovement',kind:'expense',category:'supplies',amount:100,reason:'隔離本日経費'});
 await send({type:'editArchivedCashMovement',archiveDate:targetDate,movementId:target.id,kind:'expense',category:'supplies',amount:20,reason:'隔離訂正',correctionReason:'領収書確認'});
 assert.equal(r.state.cashMovements.length,1);assert.equal(r.state.cashMovements[0].amount,100);
 await send({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});const ticketId=r.state.tickets[0].id;
 await send({type:'order',ticketId,items:[{menuId:'highball',quantity:1,castIds:[]}]});
 await send({type:'settle',ticketId,payments:[{method:'cash',amount:quote(r.state,ticketId).remaining}]});await send({type:'depart',ticketId});await send({type:'close',actualCash:r.liveScope.todayReport.expectedCash});
 const range={start:fixture.closedDays[15].date,end:fixture.closedDays[8].date,format:'cash'},began=performance.now();
 const csvResponse=await proxy.dispatchFetch('http://localhost/?'+new URLSearchParams({storeId,accountingRange:'1',revision:String(r.revision),...range})),csv=await csvResponse.json();
 assert.equal(csvResponse.ok,true,JSON.stringify(csv).slice(0,700));timing.cashCsv=Math.round(performance.now()-began);
 const restored=await restoreFixture(t,db,storeId,{withSqlite:true,maxTicks:1600});
 const chunks=restored.sqlite.prepare('SELECT position,payload FROM np_state_chunks WHERE store_id=? ORDER BY position').all(storeId),sections=restored.sqlite.prepare('SELECT section,position,payload FROM np_state_sections WHERE store_id=? ORDER BY section,position').all(storeId),ledger=restored.sqlite.prepare('SELECT * FROM np_closed_ledger_projection WHERE store_id=?').get(storeId);
 const exact=decodeStoreSections(chunks,sections,r.revision,{historyRows:normalizedHistorySqliteRows(restored.sqlite,storeId),mediaRows:customerMediaSqliteRows(restored.sqlite,storeId),inventoryRows:inventoryLedgerSqliteRows(restored.sqlite,storeId),operationalRows:typedSqliteRows(restored.sqlite,storeId,operationalTable),cashRows:typedSqliteRows(restored.sqlite,storeId,cashTable),ledgerSourceRevision:ledger.source_revision,ledgerFormat:ledger.format_version,ledgerOmittedDays:ledger.omitted_days,allowLargeRestore:true});
 assert.equal(exact.state.cashMovements.length,55001);assert.equal(exact.state.cashMovements.find(row=>row.id===target.id).amount,20);
 assert.deepEqual(exact.state.cashMovements.filter(row=>row.id!==target.id&&row.date!==date),fixture.cashMovements.filter(row=>row.id!==target.id));
 assert.deepEqual(exact.state.closedDays.filter(row=>row.date!==targetDate&&row.date!==date),fixture.closedDays.filter(row=>row.date!==targetDate));
 assert.equal(exact.state.closedDays.find(row=>row.date===targetDate).cashMovements[0].amount,20);
 const {buildScopedAccounting}=await import('../docs/scoped-accounting.mjs');
 assert.deepEqual(csv,buildScopedAccounting(exact.state,range,{source:'indexed',revision:r.revision,historyRevision:r.historyRevision,storeName,storeId}));
 t.diagnostic(JSON.stringify({initialBytes:usage.bytes,cashBytes:usage.cashBytes,liveBytes:usage.liveBytes,cashRows:55001,days:501,timing,exactRestore:true}));
});

test('real D1 V6 store above 24MiB can migrate to V7 with exact journal and typed receipt rows',{skip:process.env.NP_POS_TEST_V7_OPERATIONAL_D1!=='1'},async t=>{
 const {proxy,db}=await capacityProxy(t),id=(await createStore(db,owner,'V6大容量から業務台帳へ')).store.id;
 const fixture=denseCashFixture(20,10);fixture.customers=syntheticCustomers(fixture,2200);
 const seeded=await seedDenseV3(db,id,fixture,{media:true,entities:true,inventory:true}),before=storeStorageUsage(seeded);
 assert.ok(before.bytes>maxFullStateBytes);
 const check=await inspectClosedHistory(db,owner,id);assert.equal(check.typedEligible,true);
 const request={operationId:crypto.randomUUID(),expectedRevision:1,reason:'大容量V6業務台帳移行'},url='http://localhost/?'+new URLSearchParams({storeId:id,compactOperational:'1'});
 const call=async()=>{const start=performance.now(),res=await proxy.dispatchFetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(request)}),raw=await res.text();assert.equal(res.ok,true,raw.slice(0,700));return {result:JSON.parse(raw),ms:Math.round(performance.now()-start)};};
 const {result,ms}=await call();assert.equal(result.storage.typedNormalized,true);assert.equal(result.storage.bytes,before.bytes);assert.equal(result.storage.cashCount,200);assert.equal(result.state.cashMovements.length,10);assert.equal((await call()).result.revision,2);
 const rows=await db.prepare('SELECT payload FROM np_cash_journal WHERE store_id=? ORDER BY position').bind(id).all();assert.deepEqual(rows.results.map(row=>JSON.parse(row.payload)),fixture.cashMovements);
 const typed=await db.prepare("SELECT COUNT(*) AS n FROM np_operational_records WHERE store_id=? AND record_kind='ticket'").bind(id).first();assert.equal(typed.n,fixture.tickets.length);
 t.diagnostic(JSON.stringify({bytes:before.bytes,days:20,photos:2200,cashCount:result.storage.cashCount,typedRows:result.storage.typedRowCount,migrationMs:ms,replay:true}));
});

// A valid frozen staff statement (engine-produced), cloned over distinct
// staff IDs and completed months. All calculated amounts, frozen details,
// names, IDs and month keys agree; the synthetic ledger is never public.
function densePayrollFixture(peopleCount=80,months=20){
 const state=denseCashFixture(2,2),date=state.day.date,month=date.slice(0,7),now=Date.now();
 const actor={id:owner.uid,label:'合成給与管理者',role:'admin'};
 let s=apply(state,{type:'saveStaffPerson',name:'合成勤務者',role:'staff',enabled:true},now,actor);
 const first=s.staffLabor.people.at(-1),personId=first.id;
 const allowance=Array.from({length:20},(_,i)=>({label:(('合成手当'+i).repeat(20)).slice(0,60),amount:100}));
 const deduction=Array.from({length:20},(_,i)=>({label:(('合成控除'+i).repeat(20)).slice(0,60),amount:100}));
 s=apply(s,{type:'saveStaffPayrollDraft',personId,month,allowances:allowance,deductions:deduction},now,actor);
 s=apply(s,{type:'finalizeStaffPayroll',personId,month,expectedNet:0},now,actor);
 const template=s.staffPayroll.records[0];
 const people=[],records=[];
 for(let i=0;i<peopleCount;i++){
   const person={...first,id:'synthetic-worker-'+i,name:'合成勤務者'+i};people.push(person);
   for(let j=1;j<=months;j++){
     const [y,m]=month.split('-').map(Number),d=new Date(Date.UTC(y,m-1-j,1)),period=d.toISOString().slice(0,7);
     const r=structuredClone(template);r.personId=person.id;r.month=period;
     Object.assign(r.snapshot,{personId:person.id,personName:person.name,month:period});records.push(r);
   }
 }
 s.staffLabor.people=[...people,first];s.staffPayroll.records=records;delete s.auditLog;
 return {state:s,personId,month,storedPerson:people[0].id,storedMonth:records[0].month,records};
}
test('V8 payroll records above 24MiB stay independent of floor and selected person writes on real D1',{skip:process.env.NP_POS_TEST_V8_RELATIONS_D1!=='1'},async t=>{
 const {proxy,db}=await capacityProxy(t),id=(await createStore(db,owner,'V8大容量給与・台帳')).store.id;
 const fixture=densePayrollFixture(92,20);
 const syntheticActor={id:owner.uid,label:'合成給与管理者',role:'admin'};
 fixture.state=apply(fixture.state,{type:'savePayrollRate',castId:'cast1',effectiveDate:fixture.month+'-01',hourlyRate:2000},Date.now(),syntheticActor);
 fixture.state=apply(fixture.state,{type:'savePayrollDraft',castId:'cast1',month:fixture.month,work:[],allowances:[{label:'合成キャスト手当',amount:1000}],deductions:[],manualAdvance:0},Date.now(),syntheticActor);
 delete fixture.state.auditLog;
 const seeded=await seedDenseV3(db,id,fixture.state,{media:true,entities:true,inventory:true,operational:true,relations:true}),usage=storeStorageUsage(seeded);
 assert.ok(usage.payrollBytes>maxFullStateBytes,JSON.stringify(usage));assert.ok(usage.liveBytes<maxStoreSnapshotBytes);
 const url='http://localhost/?'+new URLSearchParams({storeId:id,liveScope:'1'}),timing={};
 const call=async (target,options,key)=>{
  const began=performance.now(),response=await proxy.dispatchFetch(target,options),raw=await response.text();assert.equal(response.ok,true,raw.slice(0,900));timing[key]=Math.round(performance.now()-began);return JSON.parse(raw);
 };
 let r=await call(url,{},'read');assert.ok(r.liveScope.omittedFields.includes('payroll.records.history'));assert.deepEqual(r.state.staffPayroll.records,[]);
 assert.equal(r.storage.payrollCount,1841);assert.equal(r.storage.payrollBytes,usage.payrollBytes);
 const direct=(person,month,rev)=>url+'&'+new URLSearchParams({operationalRecords:'1',kind:'staffPayroll:records',person,start:month+'-01',end:month+'-28',revision:String(rev)});
 const old=await call(direct(fixture.storedPerson,fixture.storedMonth,r.revision),{},'firstPeriod');assert.equal(old.rows.length,1);assert.deepEqual(JSON.parse(old.rows[0].record.at(-1)),fixture.records[0]);
 const send=async command=>{r=await call(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({command,operationId:crypto.randomUUID(),expectedRevision:r.revision,historyRevision:r.historyRevision,liveScope:true})},command.type);assert.ok(r.liveScope.omittedFields.includes('payroll.records.history'));assert.deepEqual(r.state.staffPayroll.records,[]);};
 await send({type:'open',date:businessDate(),openingCash:10000});await send({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});const ticketId=r.state.tickets[0].id;
 await send({type:'order',ticketId,items:[{menuId:'highball',quantity:1,castIds:[]}]});await send({type:'settle',ticketId,payments:[{method:'cash',amount:quote(r.state,ticketId).remaining}]});
 await send({type:'depart',ticketId});await send({type:'close',actualCash:r.liveScope.todayReport.expectedCash});
 await send({type:'saveStaffPayrollDraft',personId:fixture.personId,month:fixture.month,allowances:[{label:'合成手当',amount:1000}],deductions:[]});
 await send({type:'finalizeStaffPayroll',personId:fixture.personId,month:fixture.month,expectedNet:1000});
 const final=await call(direct(fixture.personId,fixture.month,r.revision),{},'finalPeriod');
 assert.equal(JSON.parse(final.rows[0].record.at(-1)).snapshot.net,1000);assert.equal(r.storage.payrollCount,1842);
 const castPreview=await call(url+'&'+new URLSearchParams({castPayroll:'1',castId:'cast1',month:fixture.month}),{},'castPreview');
 assert.equal(castPreview.status,'draft');
 await send({type:'finalizePayroll',castId:'cast1',month:fixture.month,expectedNet:castPreview.pay.net,expectedPayrollRevision:r.revision});
 const castFinal=await call(url+'&'+new URLSearchParams({operationalRecords:'1',kind:'payroll:records',person:'cast1',start:fixture.month+'-01',end:fixture.month+'-28',revision:String(r.revision)}),{},'castFinal');
 assert.equal(JSON.parse(castFinal.rows[0].record.at(-1)).status,'final');
 assert.equal(JSON.parse(castFinal.rows[0].record.at(-1)).snapshot.net,castPreview.pay.net);
 const preserved=await call(direct(fixture.storedPerson,fixture.storedMonth,r.revision),{},'preservedPeriod');
 assert.deepEqual(preserved.rows,old.rows);
 const count=await db.prepare("SELECT COUNT(*) n FROM np_operation_entities WHERE store_id=? AND record_kind='staffPayroll:records'").bind(id).first();assert.equal(count.n,1841);
 let exactRestore=false;
 if(process.env.NP_POS_TEST_V8_RELATIONS_RESTORE==='1'){
   const recovered=await restoreFixture(t,db,id,{withSqlite:true,maxTicks:1200});
   const restoredRows=relationalSqliteRows(recovered.sqlite,id).map(row=>{const [_tag,root,cells]=JSON.parse(row.payload);return joinOperationalRecord(root,cells);}).filter(row=>row[2]==='staffPayroll:records').sort((a,b)=>a[1]-b[1]);
   assert.deepEqual(restoredRows.slice(0,-1).map(row=>JSON.parse(row.at(-1))),fixture.records);
   assert.equal(JSON.parse(restoredRows.at(-1).at(-1)).snapshot.net,1000);
   const resumed=await readState(recovered.db,owner,id,undefined,{liveScope:true});
   assert.equal(resumed.storage.payrollCount,r.storage.payrollCount);assert.equal(resumed.storage.relationCellCount,r.storage.relationCellCount);exactRestore=true;
 }
 t.diagnostic(JSON.stringify({bytes:usage.bytes,payrollBytes:usage.payrollBytes,liveBytes:usage.liveBytes,payrollCount:r.storage.payrollCount,cellCount:r.storage.relationCellCount,timing,exactRestore}));
});

test('V7 store above 24MiB migrates atomically to V8 on real D1 without full compatibility transfer',{skip:process.env.NP_POS_TEST_V8_RELATIONS_D1!=='1'},async t=>{
 const {proxy,db}=await capacityProxy(t),id=(await createStore(db,owner,'V7大容量からV8関連レコードへ')).store.id;
 const fixture=denseCashFixture(20,10);fixture.customers=syntheticCustomers(fixture,2200);
 const seeded=await seedDenseV3(db,id,fixture,{media:true,entities:true,inventory:true,operational:true}),before=storeStorageUsage(seeded);
 assert.ok(before.bytes>maxFullStateBytes);
 const check=await inspectClosedHistory(db,owner,id);assert.equal(check.relationsEligible,true);
 const request={operationId:crypto.randomUUID(),expectedRevision:1,reason:'隔離V8への移行'},url='http://localhost/?'+new URLSearchParams({storeId:id,compactRelations:'1'});
 const call=async()=>{const start=performance.now(),res=await proxy.dispatchFetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(request)}),raw=await res.text();assert.equal(res.ok,true,raw.slice(0,900));return {result:JSON.parse(raw),ms:Math.round(performance.now()-start)};};
 const {result,ms}=await call();assert.equal(result.storage.relationalNormalized,true);assert.equal(result.storage.bytes,before.bytes);assert.equal(result.storage.cashCount,200);assert.equal(result.state.cashMovements.length,10);assert.equal((await call()).result.revision,2);
 const payment=await readOperationalRecords(db,owner,id,{kind:'payment',parent:result.state.tickets[0].id,revision:2});assert.deepEqual(payment.rows.map(row=>JSON.parse(row.record.at(-1))),fixture.tickets[0].payments);
 assert.equal((await db.prepare('SELECT COUNT(*) n FROM np_operational_records WHERE store_id=?').bind(id).first()).n,0);
 t.diagnostic(JSON.stringify({bytes:before.bytes,migrationMs:ms,relationCells:result.storage.relationCellCount,replay:true}));
});

function denseAttendanceFixture(peopleCount=90,days=400){
 let state=denseCashFixture(2,2),now=Date.now();
 const actor={id:owner.uid,label:'合成管理者',role:'admin'},step=c=>state=apply(state,c,now,actor);
 const oldDate=businessDate(now-35*86400000),month=oldDate.slice(0,7),at=Date.parse(oldDate+'T18:00:00+09:00');
 step({type:'saveStaffPerson',name:('合成勤務者').repeat(12),role:'staff',enabled:true});const target=state.staffLabor.people.at(-1),personId=target.id;
 step({type:'saveStaffRate',personId,effectiveDate:month+'-01',hourlyRate:1500});
 step({type:'saveStaffAttendance',personId,date:oldDate,clockInAt:at,clockOutAt:at+2*3600000,breakMinutes:0,reason:('合成勤怠理由').repeat(20)});
 const original=state.staffLabor.attendance[0],staffId=original.id;
 const people=[],records=[];
 for(let i=0;i<peopleCount;i++){
   const p={...target,id:'synthetic-attendance-person-'+i,name:target.name};people.push(p);
   for(let j=10;j<10+days;j++){
    const date=businessDate(now-j*86400000),start=Date.parse(date+'T18:00:00+09:00');
    records.push({...original,id:'synthetic-work-'+i+'-'+j,personId:p.id,personName:p.name,date,clockInAt:start,clockOutAt:start+2*3600000});
   }
 }
 step({type:'saveStaffPerson',name:'旧未退勤検証者',role:'staff',enabled:true});const unresolved=state.staffLabor.people.at(-1);
 const unresolvedDate=businessDate(now-20*86400000),unresolvedAt=Date.parse(unresolvedDate+'T18:00:00+09:00');
 step({type:'saveStaffAttendance',personId:unresolved.id,date:unresolvedDate,clockInAt:unresolvedAt,clockOutAt:null,breakMinutes:0,reason:'未退勤記録の保持'});
 const unresolvedRow=state.staffLabor.attendance.at(-1);
 step({type:'saveManagedAttendance',castId:'cast1',date:oldDate,classification:'late',clockInAt:at,clockOutAt:at+2*3600000,breaks:[],reason:'キャスト旧勤怠'});
 const castRow=state.castAttendance.at(-1);
 step({type:'savePayrollRate',castId:'cast1',effectiveDate:month+'-01',hourlyRate:2000});
 step({type:'savePayrollDraft',castId:'cast1',month,work:[],allowances:[],deductions:[],manualAdvance:0});
 state.staffLabor.people=[...people,...state.staffLabor.people];
 state.staffLabor.attendance=[...records,original,unresolvedRow];delete state.auditLog;
 return {state,personId,staffId,oldDate,month,castRow,unresolvedRow,records,original};
}
test('V9 attendance history above 24MiB supports active duty, historical edits, selected payroll and exact old records in real D1',{skip:process.env.NP_POS_TEST_V9_ATTENDANCE_D1!=='1'},async t=>{
 const fixture=denseAttendanceFixture(),{proxy,db}=await capacityProxy(t),id=(await createStore(db,owner,'V9勤怠大容量隔離店舗')).store.id;
 const seeded=await seedDenseV3(db,id,fixture.state,{media:true,entities:true,inventory:true,operational:true,relations:true,attendance:true}),usage=storeStorageUsage(seeded);
 assert.ok(usage.attendanceBytes>maxFullStateBytes,JSON.stringify(usage));assert.ok(usage.liveBytes<maxStoreSnapshotBytes);
 const timing={},url='http://localhost/?'+new URLSearchParams({storeId:id,liveScope:'1'});
 const call=async (target,options,key)=>{
   const start=performance.now(),res=await proxy.dispatchFetch(target,options),text=await res.text();
   assert.equal(res.ok,true,text.slice(0,900));timing[key]=Math.round(performance.now()-start);return JSON.parse(text);
 };
 let r=await call(url,{},'read');assert.ok(r.liveScope.omittedFields.includes('attendance.history'));
 assert.deepEqual(r.state.staffLabor.attendance,[fixture.unresolvedRow]);assert.deepEqual(r.state.castAttendance,[]);
 const direct=(person,date,rev,kind='staffLabor:attendance')=>url+'&'+new URLSearchParams({operationalRecords:'1',kind,person,start:date,end:date,revision:String(rev)});
 const old=await call(direct(fixture.records[0].personId,fixture.records[0].date,r.revision),{},'history');
 assert.deepEqual(JSON.parse(old.rows[0].record.at(-1)),fixture.records[0]);
 const send=async command=>{r=await call(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({command,operationId:crypto.randomUUID(),expectedRevision:r.revision,historyRevision:r.historyRevision,liveScope:true})},command.type);assert.ok(r.liveScope.omittedFields.includes('attendance.history'));};
 const start=Date.parse(fixture.oldDate+'T18:00:00+09:00');
 await send({type:'saveStaffAttendance',attendanceId:fixture.staffId,personId:fixture.personId,date:fixture.oldDate,clockInAt:start,clockOutAt:start+3*3600000,breakMinutes:0,reason:'対象旧勤怠の訂正'});
 const revised=await call(direct(fixture.personId,fixture.oldDate,r.revision),{},'revised');assert.equal(JSON.parse(revised.rows[0].record.at(-1)).minutes,180);
 await send({type:'saveManagedAttendance',attendanceId:fixture.castRow.id,castId:'cast1',date:fixture.oldDate,classification:'late',clockInAt:start,clockOutAt:start+3*3600000,breaks:[],reason:'対象キャスト勤怠訂正'});
 await send({type:'saveStaffPayrollDraft',personId:fixture.personId,month:fixture.month,allowances:[],deductions:[]});
 const staffPreview=await call(url+'&'+new URLSearchParams({staffPayroll:'1',personId:fixture.personId,month:fixture.month}),{},'staffPreview');
 assert.equal(staffPreview.pay.net,4500);
 await send({type:'finalizeStaffPayroll',personId:fixture.personId,month:fixture.month,expectedNet:4500});
 const castPreview=await call(url+'&'+new URLSearchParams({castPayroll:'1',castId:'cast1',month:fixture.month}),{},'castPreview');
 // The selected cast's daily approved aggregate and complete attendance
 // details must both participate in the original payroll calculation.
 assert.equal(castPreview.pay.work.some(row=>row.date===fixture.oldDate&&row.minutes===180),true);
 await send({type:'finalizePayroll',castId:'cast1',month:fixture.month,expectedNet:castPreview.pay.net,expectedPayrollRevision:r.revision});
 const previousRevision=r.revision;
 const denied=await proxy.dispatchFetch(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({command:{type:'saveManagedAttendance',attendanceId:fixture.castRow.id,castId:'cast1',date:fixture.oldDate,classification:'worked',clockInAt:start,clockOutAt:start+4*3600000,breaks:[],reason:'確定済み変更の拒否'},operationId:crypto.randomUUID(),expectedRevision:r.revision,historyRevision:r.historyRevision,liveScope:true})});
 assert.equal(denied.ok,false);assert.equal((await denied.json()).code,'rejected-command');assert.equal((await call(url,{},'afterReject')).revision,previousRevision);
 await send({type:'open',date:businessDate(),openingCash:10000});
 await send({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});const ticketId=r.state.tickets[0].id;
 await send({type:'order',ticketId,items:[{menuId:'highball',quantity:1,castIds:[]}]});await send({type:'settle',ticketId,payments:[{method:'cash',amount:quote(r.state,ticketId).remaining}]});
 await send({type:'depart',ticketId});await send({type:'close',actualCash:r.liveScope.todayReport.expectedCash});
 const preserved=await call(direct(fixture.records[0].personId,fixture.records[0].date,r.revision),{},'preserved');assert.deepEqual(preserved.rows,old.rows);
 assert.equal(r.storage.attendanceCount,usage.attendanceCount);
 let exactRestore=false;
 if(process.env.NP_POS_TEST_V9_ATTENDANCE_RESTORE==='1'){
   const restored=await restoreFixture(t,db,id,{withSqlite:true,maxTicks:1500});
   const rows=relationalSqliteRows(restored.sqlite,id).map(row=>{const [_tag,root,cells]=JSON.parse(row.payload);return joinOperationalRecord(root,cells);}).filter(row=>row[0]==='@np-v5/object/["staffLabor","attendance"]').sort((a,b)=>a[1]-b[1]);
   assert.deepEqual(rows.slice(0,fixture.records.length).map(row=>JSON.parse(row.at(-1))),fixture.records);
   assert.equal(JSON.parse(rows.at(-2).at(-1)).minutes,180);
   const recovered=await readState(restored.db,owner,id,undefined,{liveScope:true});
   assert.equal(recovered.storage.attendanceCount,r.storage.attendanceCount);assert.deepEqual(recovered.state.staffLabor.attendance,[fixture.unresolvedRow]);exactRestore=true;
 }
 t.diagnostic(JSON.stringify({bytes:usage.bytes,attendanceBytes:usage.attendanceBytes,liveBytes:usage.liveBytes,attendanceCount:r.storage.attendanceCount,cellCount:r.storage.relationCellCount,timing,exactRestore}));
});

test('V9 simultaneous omitted attendance and payroll retains all non-target records, rejects finalized correction and migrates to V10',async t=>{
 const {db,sqlite}=memoryDatabase(t),id=(await createStore(db,owner,'勤怠・給与同時分割')).store.id;
 const fixture=denseAttendanceFixture(10,320),salary=densePayrollFixture(10,20);
 // Frozen salary fixtures belong to a disjoint synthetic person namespace.
 fixture.state.staffLabor.people.push(...salary.state.staffLabor.people.filter(row=>row.id.startsWith('synthetic-worker-')));
 fixture.state.staffPayroll={records:salary.records};
 const seeded=await seedDenseV3(db,id,fixture.state,{media:true,entities:true,inventory:true,operational:true,relations:true,attendance:true});
 assert.ok(storeStorageUsage(seeded).payrollBytes>2*1024*1024);assert.ok(storeStorageUsage(seeded).attendanceBytes>2*1024*1024);
 let r=await readState(db,owner,id,undefined,{liveScope:true});
 assert.ok(r.liveScope.omittedFields.includes('attendance.history'));assert.ok(r.liveScope.omittedFields.includes('payroll.records.history'));
 const send=async command=>{r=await applyCommand(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:r.revision,historyRevision:r.historyRevision,liveScope:true,command});};
 const start=Date.parse(fixture.oldDate+'T18:00:00+09:00');
 await send({type:'saveManagedAttendance',attendanceId:fixture.castRow.id,castId:'cast1',date:fixture.oldDate,classification:'late',clockInAt:start,clockOutAt:start+3*3600000,breaks:[],reason:'対象を訂正'});
 const castPreview=await readScopedCastPayrollMonth(db,owner,id,{castId:'cast1',month:fixture.month});assert.ok(castPreview.pay.work.some(row=>row.date===fixture.oldDate&&row.minutes===180));
 await send({type:'finalizePayroll',castId:'cast1',month:fixture.month,expectedNet:castPreview.pay.net,expectedPayrollRevision:r.revision});
 const finalizedRevision=r.revision;
 await assert.rejects(send({type:'saveManagedAttendance',attendanceId:fixture.castRow.id,castId:'cast1',date:fixture.oldDate,classification:'worked',clockInAt:start,clockOutAt:start+4*3600000,breaks:[],reason:'確定済み不可'}),{code:'rejected-command'});
 assert.equal((await readState(db,owner,id,undefined,{liveScope:true})).revision,finalizedRevision);
 await send({type:'saveStaffPayrollDraft',personId:fixture.personId,month:fixture.month,allowances:[],deductions:[]});
 const pay=await readScopedStaffPayrollMonth(db,owner,id,{personId:fixture.personId,month:fixture.month});assert.equal(pay.pay.net,3000);
 await send({type:'finalizeStaffPayroll',personId:fixture.personId,month:fixture.month,expectedNet:3000});
 const payroll=await readOperationalRecords(db,owner,id,{kind:'staffPayroll:records',person:salary.storedPerson,start:salary.storedMonth+'-01',end:salary.storedMonth+'-28',revision:r.revision});
 assert.deepEqual(JSON.parse(payroll.rows[0].record.at(-1)),salary.records[0]);
 assert.equal((await inspectClosedHistory(db,owner,id)).scheduleEligible,true);
 r=await compactWorkSchedule(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:r.revision,reason:'V9分割勤怠・給与を保持してV10移行'});
 assert.ok(r.storage.scheduleNormalized);assert.ok(r.liveScope.omittedFields.includes('attendance.history'));assert.ok(r.liveScope.omittedFields.includes('payroll.records.history'));
 assert.deepEqual(r.state.staffLabor.attendance,[fixture.unresolvedRow]);
 assert.deepEqual((await readOperationalRecords(db,owner,id,{kind:'staffPayroll:records',person:salary.storedPerson,start:salary.storedMonth+'-01',end:salary.storedMonth+'-28',revision:r.revision})).rows,payroll.rows);
 // The trigger-maintained registry and manifest must agree; an unexpectedly
 // removed historical root cannot silently become an empty attendance page.
 sqlite.prepare("DELETE FROM np_operation_entities WHERE store_id=? AND record_kind='staffLabor:attendance' AND record_id=?").run(id,fixture.records[0].id);
 await assert.rejects(readState(db,owner,id,undefined,{liveScope:true}),{code:'operational-relations-incomplete'});
});


function denseScheduleFixture(people=96,days=620){
 const fixture=denseAttendanceFixture(0,0),state=fixture.state,now=Date.now(),cast=state.cast[0];
 const shifts=[],daily=[],roster=[];
 for(let i=0;i<people;i++){
  const person={...cast,id:'synthetic-shift-cast-'+i,name:'合成シフト '+i};roster.push(person);
  for(let j=10;j<10+days;j++){
   const date=businessDate(now-j*86400000);
   shifts.push({id:'synthetic-shift-'+i+'-'+j,castId:person.id,date,startMinute:1080,endMinute:1560,status:'confirmed',note:'合'.repeat(120)});
   daily.push({castId:person.id,date,minutes:480,status:'approved'});
  }
 }
 state.cast=[...state.cast,...roster];
 const currentShift={id:'synthetic-current-shift',castId:'cast1',date:new Date(now+9*3600000).toISOString().slice(0,10),startMinute:0,endMinute:1440,status:'confirmed',note:'現行シフト'};
 const targetShift={id:'synthetic-old-overnight',castId:'cast1',date:fixture.oldDate,startMinute:1080,endMinute:1560,status:'confirmed',note:'旧シフト'};
 state.shifts=[...shifts,targetShift,currentShift];state.controls={...state.controls,castDutyMode:'shifts'};
 state.attendances=[...daily,...state.attendances];
 return {...fixture,shifts,daily,targetShift,currentShift};
}
test('V10 >24MiB independently stored work schedules support selected date writes, overnight overlap, payroll and close in D1',{skip:process.env.NP_POS_TEST_V10_SCHEDULE_D1!=='1'},async t=>{
 const fixture=denseScheduleFixture(),{proxy,db}=await capacityProxy(t),id=(await createStore(db,owner,'V10日別勤務・シフト隔離店舗')).store.id;
 const seeded=await seedDenseV3(db,id,fixture.state,{media:true,entities:true,inventory:true,operational:true,relations:true,attendance:true,schedule:true}),usage=storeStorageUsage(seeded);
 assert.ok(usage.dailyWorkBytes+usage.shiftJournalBytes>maxFullStateBytes,JSON.stringify(usage));assert.ok(usage.liveBytes<maxStoreSnapshotBytes);
 const timing={},url='http://localhost/?'+new URLSearchParams({storeId:id,liveScope:'1'});
 const call=async(target,options,key)=>{const start=performance.now(),res=await proxy.dispatchFetch(target,options),body=await res.text();assert.equal(res.ok,true,body.slice(0,1000));timing[key]=Math.round(performance.now()-start);return JSON.parse(body);};
 let r=await call(url,{},'read');assert.ok(r.liveScope.omittedFields.includes('work-schedule.history'));assert.deepEqual(r.state.shifts,[fixture.currentShift]);assert.deepEqual(r.state.attendances,[]);
 const direct=(kind,person,date,rev)=>url+'&'+new URLSearchParams({operationalRecords:'1',kind,person,start:date,end:date,revision:String(rev)});
 const search=(kind,person,date,key)=>call(direct(kind,person,date,r.revision),{},key);
 const preserved=fixture.shifts[0],old=await search('shift',preserved.castId,preserved.date,'shiftLookup');
 assert.deepEqual(JSON.parse(old.rows[0].record.at(-1)),preserved);
 const options=command=>({method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({command,operationId:crypto.randomUUID(),expectedRevision:r.revision,historyRevision:r.historyRevision,liveScope:true})});
 const send=async command=>{r=await call(url,options(command),command.type);assert.ok(r.liveScope.omittedFields.includes('work-schedule.history'));assert.deepEqual(r.state.shifts,[fixture.currentShift]);};
 const oldDaily=await search('cast-daily-attendance','cast1',fixture.oldDate,'dailyLookup');assert.equal(JSON.parse(oldDaily.rows[0].record.at(-1)).minutes,120);
 const start=Date.parse(fixture.oldDate+'T18:00:00+09:00');
 const movedDate=new Date(Date.parse(fixture.oldDate)-86400000).toISOString().slice(0,10);
 await send({type:'saveManagedAttendance',attendanceId:fixture.castRow.id,castId:'cast1',date:movedDate,classification:'worked',clockInAt:start-86400000,clockOutAt:start-86400000+2*3600000,breaks:[],reason:'営業日訂正'});
 assert.deepEqual((await search('cast-daily-attendance','cast1',fixture.oldDate,'oldDailyRemoved')).rows,[]);
 assert.equal(JSON.parse((await search('cast-daily-attendance','cast1',movedDate,'movedDaily')).rows[0].record.at(-1)).minutes,120);
 await send({type:'saveManagedAttendance',attendanceId:fixture.castRow.id,castId:'cast1',date:movedDate,classification:'absent',clockInAt:null,clockOutAt:null,breaks:[],reason:'欠勤訂正'});
 assert.deepEqual((await search('cast-daily-attendance','cast1',movedDate,'absentDaily')).rows,[]);
 await send({type:'saveManagedAttendance',attendanceId:fixture.castRow.id,castId:'cast1',date:fixture.oldDate,classification:'worked',clockInAt:start,clockOutAt:start+3*3600000,breaks:[],reason:'日別勤務訂正'});
 const changed=await search('cast-daily-attendance','cast1',fixture.oldDate,'dailyChanged');assert.equal(JSON.parse(changed.rows[0].record.at(-1)).minutes,180);
 const preview=await call(url+'&'+new URLSearchParams({castPayroll:'1',castId:'cast1',month:fixture.month}),{},'payrollPreview');
 assert.ok(preview.pay.work.some(row=>row.date===fixture.oldDate&&row.minutes===180));
 const castRange=await call(url+'&'+new URLSearchParams({payrollRange:'1',start:fixture.oldDate,end:fixture.oldDate,kind:'cast'}),{},'castRange');
 assert.equal(castRange.rows.find(row=>row.personId==='cast1').minutes,180);
 // A one-year internal-staff report must not fetch tens of thousands of
 // unrelated daily cast aggregates and hit their selection budget.
 const staffStart=new Date(Date.parse(fixture.oldDate)-330*86400000).toISOString().slice(0,10);
 const staffRange=await call(url+'&'+new URLSearchParams({payrollRange:'1',start:staffStart,end:fixture.oldDate,kind:'staff'}),{},'staffRange');
 assert.equal(staffRange.rows.find(row=>row.personId===fixture.personId).minutes,120);
 const adjacent=new Date(Date.parse(fixture.oldDate)+86400000).toISOString().slice(0,10);
 const denied=await proxy.dispatchFetch(url,options({type:'saveShift',castId:'cast1',date:adjacent,startMinute:60,endMinute:180,status:'confirmed',note:''}));
 assert.equal(denied.ok,false);assert.equal((await denied.json()).code,'rejected-command');
 await send({type:'saveShift',shiftId:fixture.targetShift.id,castId:'cast1',date:fixture.oldDate,startMinute:1080,endMinute:1440,status:'confirmed',note:'旧シフト訂正'});
 await send({type:'removeShift',shiftId:fixture.targetShift.id});
 assert.deepEqual((await search('shift','cast1',fixture.oldDate,'removed')).rows,[]);
 await send({type:'saveShift',castId:'cast1',date:fixture.oldDate,startMinute:1080,endMinute:1440,status:'confirmed',note:'旧シフト追加'});
 await send({type:'open',date:businessDate(),openingCash:10000});
 await send({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});const ticketId=r.state.tickets[0].id;
 await send({type:'order',ticketId,items:[{menuId:'castDrink',quantity:1,castIds:['cast1']}]});
 await send({type:'settle',ticketId,payments:[{method:'cash',amount:quote(r.state,ticketId).remaining}]});
 await send({type:'depart',ticketId});await send({type:'close',actualCash:r.liveScope.todayReport.expectedCash});
 assert.deepEqual((await search('shift',preserved.castId,preserved.date,'preserved')).rows,old.rows);
 assert.equal(r.storage.shiftJournalCount,usage.shiftJournalCount);assert.equal(r.storage.dailyWorkCount,usage.dailyWorkCount);
 let exactRestore=false;
 if(process.env.NP_POS_TEST_V10_SCHEDULE_RESTORE==='1'){
  const restored=await restoreFixture(t,db,id,{withSqlite:true,maxTicks:1500});
  const rows=scheduleSqliteRows(restored.sqlite,id).map(row=>decodeScheduleRow(row.section,JSON.parse(row.payload)));
  assert.deepEqual(rows.filter(row=>row.section==='shifts').slice(0,fixture.shifts.length).map(row=>row.value),fixture.shifts);
  assert.deepEqual(rows.filter(row=>row.section==='attendances').slice(0,fixture.daily.length).map(row=>row.value),fixture.daily);
  const recovered=await readState(restored.db,owner,id,undefined,{liveScope:true});assert.deepEqual(recovered.state.shifts,[fixture.currentShift]);assert.equal(recovered.storage.dailyWorkCount,r.storage.dailyWorkCount);exactRestore=true;
 }
 t.diagnostic(JSON.stringify({bytes:usage.bytes,dailyWorkBytes:usage.dailyWorkBytes,shiftJournalBytes:usage.shiftJournalBytes,liveBytes:usage.liveBytes,shiftJournalCount:r.storage.shiftJournalCount,dailyWorkCount:r.storage.dailyWorkCount,timing,exactRestore}));
});


function denseNativeTicketFixture(count=240){
 const state=denseCashFixture(2,0),day=state.closedDays[0],source=state.tickets[0],archived=day.ticketSnapshots[0];
 state.cashMovements??=[];
 // Synthetic legacy extension stress data: the actual receipt totals and line identities
 // are unchanged, but each historical line carries a large independent audit note.
 for(const ticket of [source,archived])for(const line of ticket.lines)line.legacyExtension={description:'合'.repeat(20000)};
 const baseNumber=state.nextTicket;
 const clone=(ticket,i)=>{
  const row=structuredClone(ticket),suffix='-v11-'+i;
  row.id+=suffix;row.number=baseNumber+i;
  for(const line of row.lines)line.id+=suffix;
  for(const tender of [...row.payments,...row.deposits])if(tender.id)tender.id+=suffix;
  // Every cloned visit keeps the original set/orders/payment/frozen quote.
  return row;
 };
 state.tickets=Array.from({length:count},(_,i)=>clone(source,i));
 day.ticketSnapshots=Array.from({length:count},(_,i)=>clone(archived,i));
 state.nextTicket=baseNumber+count;
 for(const key of ['sales','guests','tickets','depositsApplied','receivableSales'])day[key]*=count;
 for(const key of ['payments','tenderPayments','depositsReceived'])for(const method of Object.keys(day[key]))day[key][method]*=count;
 day.expectedCash=day.openingCash+day.payments.cash+day.recoveries.cash+day.cashIn-day.cashOut;day.actualCash=day.expectedCash;day.discrepancy=0;state.day.closingCash=day.actualCash;
 day.closeEvidence.original=closeFinancialValues(day);
 return state;
}
test('V11 a native closed-day receipt cache above 24MiB has direct record reads and resumes business without loading it',{skip:process.env.NP_POS_TEST_V11_TICKETS_D1!=='1'},async t=>{
 const fixture=denseNativeTicketFixture(),{proxy,db}=await capacityProxy(t),id=(await createStore(db,owner,'V11大容量伝票隔離試験')).store.id;
 const seeded=await seedDenseV3(db,id,fixture,{media:true,entities:true,inventory:true,operational:true,relations:true,attendance:true,schedule:true,nativeTickets:true}),usage=storeStorageUsage(seeded);
 assert.ok(usage.ticketBytes>maxFullStateBytes,JSON.stringify(usage));assert.ok(usage.liveBytes<maxStoreSnapshotBytes);
 const timing={},url='http://localhost/?'+new URLSearchParams({storeId:id,liveScope:'1'});
 const call=async(target,options,key)=>{const start=performance.now(),res=await proxy.dispatchFetch(target,options),body=await res.text();assert.equal(res.ok,true,body.slice(0,1200));timing[key]=Math.round(performance.now()-start);return JSON.parse(body);};
 let r=await call(url,{},'read');assert.ok(r.liveScope.omittedFields.includes('tickets.closed-cache'));assert.deepEqual(r.state.tickets,[]);
 assert.equal(r.liveScope.todayReport.sales,fixture.closedDays[0].sales);
 assert.equal(r.storage.ticketCount,fixture.tickets.length);
 const target=fixture.tickets.at(-1),lookup=(kind,filters)=>url+'&'+new URLSearchParams({operationalRecords:'1',kind,revision:String(r.revision),...filters});
 const header=await call(lookup('ticket',{record:target.id}),{},'ticketLookup');assert.equal(JSON.parse(header.rows[0].record.at(-1).slice(1))[0].id,target.id);
 const lines=await call(lookup('line',{ticket:target.id}),{},'lineLookup');assert.deepEqual(lines.rows.map(row=>JSON.parse(row.record.at(-1))),target.lines.slice(0,20));
 const payments=await call(lookup('payment',{ticket:target.id}),{},'paymentLookup');assert.deepEqual(payments.rows.map(row=>JSON.parse(row.record.at(-1))),target.payments);
 assert.ok(r.liveScope.commands.includes('open'));assert.ok(!r.liveScope.commands.includes('seat'));
 const options=command=>({method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({command,operationId:crypto.randomUUID(),expectedRevision:r.revision,historyRevision:r.historyRevision,liveScope:true})});
 const send=async command=>{r=await call(url,options(command),command.type);assert.ok(r.storage.nativeTickets);};
 // Check exact restoration with the large native cache still present when requested.
 let exactRestore=false;
 if(process.env.NP_POS_TEST_V11_TICKETS_RESTORE==='1'){
  const restored=await restoreFixture(t,db,id,{withSqlite:true,maxTicks:3000});
  const rows=nativeTicketSqliteRows(restored.sqlite,id);
  assert.equal(rows.filter(row=>row.kind==='ticket').length,fixture.tickets.length);
  const restoredScope=await readState(restored.db,owner,id,undefined,{liveScope:true});assert.ok(restoredScope.liveScope.omittedFields.includes('tickets.closed-cache'));
  const page=await readOperationalRecords(restored.db,owner,id,{kind:'line',parent:target.id,revision:restoredScope.revision});assert.deepEqual(page.rows,lines.rows);exactRestore=true;
 }
 // The old native cache is not discarded if even one corresponding archived line is missing.
 const savedLine=await db.prepare('SELECT * FROM np_closed_ledger_lines WHERE store_id=? AND business_date=? AND record_ordinal=0 AND ordinal=0').bind(id,fixture.day.date).first();
 await db.prepare('DELETE FROM np_closed_ledger_lines WHERE store_id=? AND business_date=? AND record_ordinal=0 AND ordinal=0').bind(id,fixture.day.date).run();
 const denied=await proxy.dispatchFetch(url,options({type:'open',date:businessDate(),openingCash:10000}));
 assert.equal(denied.ok,false);assert.equal((await denied.json()).code,'native-ticket-archive-incomplete');
 assert.equal((await db.prepare('SELECT COUNT(*) n FROM np_live_visits WHERE store_id=?').bind(id).first()).n,fixture.tickets.length);
 await db.prepare(`INSERT INTO np_closed_ledger_lines(${Object.keys(savedLine).join(',')}) VALUES(${Object.keys(savedLine).map(()=>'?').join(',')})`).bind(...Object.values(savedLine)).run();
 await send({type:'open',date:businessDate(),openingCash:10000});
 assert.deepEqual(r.state.tickets,[]);assert.equal(r.storage.ticketCount,0);assert.ok(!r.liveScope.omittedFields.includes('tickets.closed-cache'));
 await send({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});const ticketId=r.state.tickets[0].id;
 await send({type:'order',ticketId,items:[{menuId:'highball',quantity:1,castIds:[]}]});
 await send({type:'deposit',ticketId,method:'cash',amount:1000});
 await send({type:'settle',ticketId,payments:[{method:'cash',amount:quote(r.state,ticketId).remaining}]});
 await send({type:'depart',ticketId});await send({type:'close',actualCash:r.liveScope.todayReport.expectedCash});
 assert.equal((await db.prepare("SELECT COUNT(*) n FROM np_closed_ledger_tickets WHERE store_id=? AND business_date=? AND record_kind='visit'").bind(id,fixture.day.date).first()).n,fixture.tickets.length);
 assert.equal(r.storage.ticketCount,1);
 t.diagnostic(JSON.stringify({bytes:usage.bytes,ticketBytes:usage.ticketBytes,liveBytes:usage.liveBytes,ticketCount:usage.ticketCount,lineCount:usage.lineCount,fieldCount:usage.ticketFieldCount,timing,exactRestore}));
});


test('V11 independent active-day ticket budget crosses the previous 16 MiB live allowance',{skip:process.env.NP_POS_TEST_V11_ACTIVE_D1!=='1'},async t=>{
 const fixture=denseNativeTicketFixture(150);fixture.closedDays.shift();
 fixture.day={...fixture.day,status:'open',closedAt:null,closingCash:null};
 const {proxy,db}=await capacityProxy(t),id=(await createStore(db,owner,'V11営業中容量隔離試験')).store.id;
 const seeded=await seedDenseV3(db,id,fixture,{media:true,entities:true,inventory:true,operational:true,relations:true,attendance:true,schedule:true,nativeTickets:true}),usage=storeStorageUsage(seeded);
 assert.ok(usage.ticketBytes>maxStoreSnapshotBytes&&usage.ticketBytes<maxFullStateBytes);assert.ok(usage.liveBytes<maxStoreSnapshotBytes);
 const timing={},url='http://localhost/?'+new URLSearchParams({storeId:id,liveScope:'1'});
 const call=async(target,options,key)=>{const start=performance.now(),res=await proxy.dispatchFetch(target,options),body=await res.text();assert.equal(res.ok,true,body.slice(0,1200));timing[key]=Math.round(performance.now()-start);return JSON.parse(body);};
 let r=await call(url,{},'read');assert.equal(r.state.tickets.length,150);
 const send=async command=>{r=await call(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({command,operationId:crypto.randomUUID(),expectedRevision:r.revision,historyRevision:r.historyRevision,liveScope:true})},command.type);assert.ok(r.storage.nativeTickets);};
 await send({type:'seat',tableIds:['a2'],guests:1,setId:'set60'});const ticketId=r.state.tickets.at(-1).id;
 await send({type:'order',ticketId,items:[{menuId:'highball',quantity:1,castIds:[]}]});
 await send({type:'settle',ticketId,payments:[{method:'cash',amount:quote(r.state,ticketId).remaining}]});
 await send({type:'depart',ticketId});assert.equal(r.state.tickets.length,151);
 assert.deepEqual(r.state.tickets[0],fixture.tickets[0]);
 await send({type:'close',actualCash:r.liveScope.todayReport.expectedCash});
 assert.equal(r.state.day.status,'closed');assert.ok(r.liveScope.omittedFields.includes('tickets.closed-cache'));assert.equal(r.storage.ticketCount,151);
 assert.equal((await db.prepare("SELECT COUNT(*) n FROM np_closed_ledger_tickets WHERE store_id=? AND business_date=? AND record_kind='visit'").bind(id,fixture.day.date).first()).n,151);
 t.diagnostic(JSON.stringify({bytes:usage.bytes,ticketBytes:usage.ticketBytes,liveBytes:usage.liveBytes,timing}));
});


test('V11 converts a V10 closed cache beyond the omission threshold and preserves the exact archive before clearing it',async t=>{
 const {sqlite,db}=memoryDatabase(t),id=(await createStore(db,owner,'V10からV11の大容量切替')).store.id;
 const fixture=denseNativeTicketFixture(20);
 const seeded=await seedDenseV3(db,id,fixture,{media:true,entities:true,inventory:true,operational:true,relations:true,attendance:true,schedule:true});
 assert.ok(storeStorageUsage(seeded).liveBytes>2*1024*1024);
 const before=await readState(db,owner,id),check=await inspectClosedHistory(db,owner,id);
 assert.equal(check.ticketEligible,true);
 let r=await compactNativeTickets(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:before.revision,reason:'既存V10閉店伝票の切替'});
 assert.ok(r.storage.nativeTickets);assert.ok(r.liveScope.omittedFields.includes('tickets.closed-cache'));assert.equal(r.state.tickets.length,0);
 assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM np_operation_entities WHERE store_id=? AND (section='tickets' OR section LIKE '@np-v5/ticket/%')").get(id).n,0);
 const target=fixture.tickets.at(-1);
 const page=await readOperationalRecords(db,owner,id,{kind:'line',parent:target.id,revision:r.revision});
 assert.deepEqual(page.rows.map(row=>JSON.parse(row.record.at(-1))),target.lines);
 r=await applyCommand(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:r.revision,historyRevision:r.historyRevision,liveScope:true,command:{type:'open',date:businessDate(),openingCash:10000}});
 assert.equal(r.storage.ticketCount,0);
 const full=await readState(db,owner,id);assert.deepEqual(full.state.closedDays,before.state.closedDays);
});


test('V12 open-day receipt history above 24MiB omits departed data and closes by in-database archival transfer',{skip:process.env.NP_POS_TEST_V12_ACTIVE_D1!=='1'},async t=>{
 const fixture=denseNativeTicketFixture(240);fixture.closedDays.shift();
 fixture.day={...fixture.day,status:'open',closedAt:null,closingCash:null};
 const initialTotals=summary(fixture),{proxy,db}=await capacityProxy(t),id=(await createStore(db,owner,'V12営業中の大容量分割')).store.id;
 const seeded=await seedDenseV3(db,id,fixture,{media:true,entities:true,inventory:true,operational:true,relations:true,attendance:true,schedule:true,nativeTickets:true,activeTicketMode:true}),usage=storeStorageUsage(seeded);
 assert.ok(usage.ticketBytes>maxFullStateBytes,JSON.stringify(usage));assert.equal(usage.activeTicketCount,0);
 const timing={},url='http://localhost/?'+new URLSearchParams({storeId:id,liveScope:'1'});
 const call=async(target,options,key)=>{const start=performance.now(),res=await proxy.dispatchFetch(target,options),body=await res.text();assert.equal(res.ok,true,body.slice(0,1200));timing[key]=Math.round(performance.now()-start);return JSON.parse(body);};
 let r=await call(url,{},'read');assert.ok(verifiedLiveScope(r));assert.equal(storageUsageModel(r.storage)?.activeTicketMode,true);assert.ok(r.liveScope.omittedFields.includes('tickets.completed-history'));assert.deepEqual(r.state.tickets,[]);assert.equal(r.liveScope.todayReport.sales,initialTotals.sales);assert.equal(r.liveScope.todayReport.expectedCash,initialTotals.expectedCash);
 assert.equal(r.state.npActiveTicketRollup,undefined);
 const target=fixture.tickets.at(-1),lookup=url+'&'+new URLSearchParams({operationalRecords:'1',kind:'line',ticket:target.id,revision:String(r.revision)});
 const line=await call(lookup,{},'lineLookup');assert.deepEqual(line.rows.map(row=>JSON.parse(row.record.at(-1))),target.lines);
 const listURL=url+'&'+new URLSearchParams({operationalRecords:'1',kind:'completed-ticket',revision:String(r.revision)});
 const page=await call(listURL,{},'list');assert.equal(page.rows.length,20);assert.equal(page.next,19);
 assert.equal(JSON.parse(page.rows[0].record.at(-1).slice(1))[0].id,fixture.tickets[0].id);
 const secondPage=await call(listURL+'&after='+page.next,{},'listNext');assert.equal(JSON.parse(secondPage.rows[0].record.at(-1).slice(1))[0].id,fixture.tickets[20].id);
 const options=command=>({method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({command,operationId:crypto.randomUUID(),expectedRevision:r.revision,historyRevision:r.historyRevision,liveScope:true})});
 const send=async command=>{r=await call(url,options(command),command.type);assert.ok(r.storage.activeTicketMode);assert.ok(verifiedLiveScope(r),JSON.stringify(r.liveScope));};
 // A missing archived line must prevent a new operation instead of silently producing
 // a lower sum or archiving an incomplete receipt.
 const saved=await db.prepare('SELECT * FROM np_open_archive_lines WHERE store_id=? AND business_date=? AND record_ordinal=0 AND ordinal=0').bind(id,fixture.day.date).first();
 await db.prepare('DELETE FROM np_open_archive_lines WHERE store_id=? AND business_date=? AND record_ordinal=0 AND ordinal=0').bind(id,fixture.day.date).run();
 const denied=await proxy.dispatchFetch(url,options({type:'seat',tableIds:['a2'],guests:1,setId:'set60'}));assert.equal(denied.ok,false);assert.equal((await denied.json()).code,'active-archive-incomplete');
 await db.prepare(`INSERT INTO np_open_archive_lines(${Object.keys(saved).join(',')}) VALUES(${Object.keys(saved).map(()=>'?').join(',')})`).bind(...Object.values(saved)).run();
 await send({type:'seat',tableIds:['a2'],guests:1,setId:'set60'});const ticketId=r.state.tickets[0].id;
 const priorStock=r.state.stock.find(row=>row.id==='soda').quantity;
 await send({type:'order',ticketId,items:[{menuId:'castDrink',quantity:1,castIds:['cast1']}]});
 assert.equal(r.state.stock.find(row=>row.id==='soda').quantity,priorStock-0.25);
 await send({type:'deposit',ticketId,method:'cash',amount:1000});
 const remaining=quote(r.state,ticketId).remaining;
 await send({type:'settle',ticketId,payments:[{method:'cash',amount:remaining}]});
 assert.equal(r.state.tickets.length,1);const addedSale=r.state.tickets[0].settlement.total;
 assert.equal(r.liveScope.todayReport.sales,initialTotals.sales+addedSale);
 const addedCommission=r.state.tickets[0].settlement.commission;
 await send({type:'depart',ticketId});assert.deepEqual(r.state.tickets,[]);assert.equal(r.liveScope.todayReport.sales,initialTotals.sales+addedSale);
 assert.equal(r.storage.ticketCount,241);
 const facts=await db.prepare('SELECT COUNT(*) n FROM np_open_archive_facts WHERE store_id=?').bind(id).first();assert.equal(facts.n,241);
 let exactRestore=false;
 if(process.env.NP_POS_TEST_V12_ACTIVE_RESTORE==='1'){
  const restored=await restoreFixture(t,db,id,{withSqlite:true,maxTicks:3000});
  const recovered=await readState(restored.db,owner,id,undefined,{liveScope:true});assert.deepEqual(recovered.state.tickets,[]);assert.deepEqual(recovered.liveScope.todayReport,r.liveScope.todayReport);
  exactRestore=true;
 }
 await send({type:'close',actualCash:r.liveScope.todayReport.expectedCash});
 assert.equal(r.state.day.status,'closed');assert.ok(r.liveScope.omittedFields.includes('tickets.closed-cache'));
 const archived=await db.prepare('SELECT day_payload,visit_count FROM np_closed_ledger_days WHERE store_id=? AND business_date=?').bind(id,fixture.day.date).first();
 const day=JSON.parse(archived.day_payload);assert.equal(archived.visit_count,241);assert.equal(day.sales,initialTotals.sales+addedSale);
 assert.deepEqual(day.commission,addedCommission);assert.equal(day.expectedCash,initialTotals.expectedCash+addedSale);
 const header=await db.prepare('SELECT summary FROM np_archive_days WHERE store_id=? AND business_date=?').bind(id,fixture.day.date).first();assert.equal(JSON.parse(header.summary).detailsComplete,true);
 assert.equal((await db.prepare('SELECT COUNT(*) n FROM np_open_archive_tickets WHERE store_id=?').bind(id).first()).n,0);
 let exactClosedRestore=false;
 if(process.env.NP_POS_TEST_V12_ACTIVE_RESTORE==='1'){
  const restored=await restoreFixture(t,db,id,{withSqlite:true,maxTicks:3000,day:'2026-12-01'});
  const recovered=await readState(restored.db,owner,id,undefined,{liveScope:true});
  assert.ok(recovered.liveScope.omittedFields.includes('tickets.closed-cache'));
  assert.deepEqual(recovered.liveScope.todayReport,r.liveScope.todayReport);
  assert.equal(restored.sqlite.prepare("SELECT COUNT(*) n FROM np_closed_ledger_tickets WHERE store_id=? AND business_date=? AND record_kind='visit'").get(id,fixture.day.date).n,241);
  exactClosedRestore=true;
 }
 // Independent closed ledger retains all old lines after clearing native cache.
 await send({type:'open',date:businessDate(),openingCash:10000});
 assert.equal(r.storage.ticketCount,0);
 assert.equal((await db.prepare("SELECT COUNT(*) n FROM np_closed_ledger_tickets WHERE store_id=? AND business_date=? AND record_kind='visit'").bind(id,fixture.day.date).first()).n,241);
 const savedLine=await db.prepare('SELECT line_payload FROM np_closed_ledger_lines WHERE store_id=? AND business_date=? AND record_ordinal=? AND ordinal=?').bind(id,fixture.day.date,fixture.tickets.length-1,1).first();assert.equal(JSON.parse(savedLine.line_payload).id,target.lines[1].id);
 t.diagnostic(JSON.stringify({bytes:usage.bytes,ticketBytes:usage.ticketBytes,activeTicketBytes:usage.activeTicketBytes,baseTickets:usage.ticketCount,totalClosed:241,timing,exactRestore,exactClosedRestore}));
});


test('V12 upgrades an omitted V11 closed cache without loading the full history',async t=>{
 const {sqlite,db}=memoryDatabase(t),id=(await createStore(db,owner,'V11からV12の分割切替')).store.id;
 const fixture=denseNativeTicketFixture(20);
 await seedDenseV3(db,id,fixture,{media:true,entities:true,inventory:true,operational:true,relations:true,attendance:true,schedule:true,nativeTickets:true});
 const before=await readState(db,owner,id,undefined,{liveScope:true});
 assert.ok(before.liveScope.omittedFields.includes('tickets.closed-cache'));
 const check=await inspectClosedHistory(db,owner,id);assert.equal(check.activeTicketEligible,true);
 let r=await compactActiveTicketScope(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:before.revision,reason:'V11営業台帳の分割切替'});
 assert.equal(r.storage.activeTicketMode,true);assert.ok(r.liveScope.omittedFields.includes('tickets.closed-cache'));
 const target=fixture.tickets.at(-1),page=await readOperationalRecords(db,owner,id,{kind:'line',parent:target.id,revision:r.revision});
 assert.deepEqual(page.rows.map(row=>JSON.parse(row.record.at(-1))),target.lines);
 r=await applyCommand(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:r.revision,historyRevision:r.historyRevision,liveScope:true,command:{type:'open',date:businessDate(),openingCash:10000}});
 assert.equal(r.storage.ticketCount,0);assert.equal(r.storage.activeTicketCount,0);
 assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM np_closed_ledger_tickets WHERE store_id=? AND business_date=? AND record_kind='visit'").get(id,fixture.day.date).n,20);
});

test('V12 hot transition to bounded live scope keeps the new visit and zero-loss void stock restoration',async t=>{
 const {sqlite,db}=memoryDatabase(t),id=(await createStore(db,owner,'V12営業中の境界切替')).store.id;
 const fixture=denseNativeTicketFixture(17);fixture.closedDays.shift();fixture.day={...fixture.day,status:'open',closedAt:null,closingCash:null};
 const targetBytes=2*1024*1024-100,extra=targetBytes-Buffer.byteLength(JSON.stringify(fixture.tickets));
 assert.ok(extra>0&&extra<70000);fixture.tickets[0].lines[0].legacyExtension.description+='a'.repeat(extra);
 const storage=await seedDenseV3(db,id,fixture,{media:true,entities:true,inventory:true,operational:true,relations:true,attendance:true,schedule:true,nativeTickets:true,activeTicketMode:true});
 assert.equal(storage.ticketEntry.bytes,targetBytes);
 let r=await readState(db,owner,id,undefined,{liveScope:true});assert.equal(r.state.tickets.length,17);
 const total=summary(fixture),send=async command=>{
  r=await applyCommand(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:r.revision,historyRevision:r.historyRevision,liveScope:r.liveScope!=null,command});
  assert.ok(verifiedLiveScope(r));assert.ok(r.liveScope.omittedFields.includes('tickets.completed-history'));
 };
 await send({type:'seat',tableIds:['a2'],guests:1,setId:'set60'});assert.equal(r.state.tickets.length,1);
 const ticketId=r.state.tickets[0].id,soda=r.state.stock.find(row=>row.id==='soda').quantity;
 await send({type:'order',ticketId,items:[{menuId:'castDrink',quantity:1,castIds:['cast1']}]});assert.equal(r.state.stock.find(row=>row.id==='soda').quantity,soda-0.25);
 await send({type:'void',ticketId,returnStock:true,reason:'隔離された取消試験'});assert.equal(r.state.stock.find(row=>row.id==='soda').quantity,soda);
 assert.equal(r.state.tickets.length,0);assert.equal(r.liveScope.todayReport.sales,total.sales);
 assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM np_live_visits WHERE store_id=? AND status='void'").get(id).n,1);
 assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM np_open_archive_tickets WHERE store_id=? AND status='void'").get(id).n,1);
 const wrong=sqlite.prepare('UPDATE np_open_archive_facts SET sales=sales+1 WHERE store_id=? AND ordinal=0');wrong.run(id);
 await assert.rejects(readState(db,owner,id,undefined,{liveScope:true}),{code:'active-archive-incomplete'});
 sqlite.prepare('UPDATE np_open_archive_facts SET sales=sales-1 WHERE store_id=? AND ordinal=0').run(id);
 sqlite.prepare('UPDATE np_open_archive_facts SET cash_tender=cash_tender+1 WHERE store_id=? AND ordinal=0').run(id);
 await assert.rejects(readState(db,owner,id,undefined,{liveScope:true}),{code:'active-archive-incomplete'});
 sqlite.prepare('UPDATE np_open_archive_facts SET cash_tender=cash_tender-1 WHERE store_id=? AND ordinal=0').run(id);
 await send({type:'seat',tableIds:['a2'],guests:1,setId:'set60'});assert.equal(r.state.tickets.length,1);
 const newId=r.state.tickets[0].id;await send({type:'deposit',ticketId:newId,method:'cash',amount:1000});
 const remaining=quote(r.state,newId).remaining;
 await send({type:'settle',ticketId:newId,payments:[{method:'card',amount:remaining}]});
 const added=r.state.tickets[0].settlement.total;await send({type:'depart',ticketId:newId});
 assert.equal(r.liveScope.todayReport.sales,total.sales+added);assert.equal(r.liveScope.todayReport.cash,total.payments.cash+1000);assert.equal(r.liveScope.todayReport.card,total.payments.card+remaining);
 r=await applyCommand(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:r.revision,historyRevision:r.historyRevision,liveScope:true,command:{type:'close',actualCash:r.liveScope.todayReport.expectedCash}});
 assert.ok(r.liveScope.omittedFields.includes('tickets.closed-cache'));
 const day=JSON.parse(sqlite.prepare('SELECT day_payload FROM np_closed_ledger_days WHERE store_id=? AND business_date=?').get(id,fixture.day.date).day_payload);
 assert.equal(day.sales,total.sales+added);assert.equal(day.tickets,18);
 assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM np_closed_ledger_tickets WHERE store_id=? AND status='void'").get(id).n,1);
});

test('V12 60 occupied tables and ten concurrent operators preserve 60 orders in real local D1',{skip:process.env.NP_POS_TEST_V12_PEAK_D1!=='1'},async t=>{
 const actors=Array.from({length:10},(_,i)=>i===0?owner:{uid:'v12-synthetic-peak-'+i,email:'v12-peak-'+i+'@example.test'});
 const fixture=denseNativeTicketFixture(240);fixture.closedDays.shift();fixture.day={...fixture.day,status:'open',closedAt:null,closingCash:null};
 const completed=fixture.tickets;fixture.tickets=[];
 fixture.layoutAreas=[...new Set(fixture.tables.map(row=>row.area)),'負荷試験フロア'];
 while(fixture.tables.length<60){const i=fixture.tables.length;fixture.tables.push({id:'synthetic-t-'+i,name:'卓 '+i,area:'負荷試験フロア',capacity:4,x:i%6*3,y:Math.floor(i/6)*2});}
 const now=Date.now()-60000;
 let work=fixture;for(const table of fixture.tables)work=apply(work,{type:'seat',tableIds:[table.id],guests:1,setId:'set60'},now);
 const active=work.tickets.map(row=>row.id);assert.equal(active.length,60);work.tickets=[...completed,...work.tickets];
 const {proxy,db}=await capacityProxy(t,actors),id=(await createStore(db,owner,'V12 60卓 10端末 隔離試験')).store.id;
 for(const actor of actors.slice(1)){await inviteMember(db,owner,id,actor.email,'staff');await listStores(db,actor);}
 const seeded=await seedDenseV3(db,id,work,{media:true,entities:true,inventory:true,operational:true,relations:true,attendance:true,schedule:true,nativeTickets:true,activeTicketMode:true}),usage=storeStorageUsage(seeded);
 const endpoint='http://localhost/?'+new URLSearchParams({storeId:id,liveScope:'1'});
 let res=await proxy.dispatchFetch(endpoint),result=await res.json();assert.equal(res.ok,true,JSON.stringify(result).slice(0,400));assert.equal(result.state.tickets.length,60);const start=result.revision,historyRevision=result.historyRevision;
 const durations=[],statuses=[];
 for(let round=0;round<6;round++){
 const expectedRevision=result.revision;
 await Promise.all(actors.map(async(actor,index)=>{
 const began=performance.now(),r=await proxy.dispatchFetch(endpoint+'&actor='+index,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({operationId:crypto.randomUUID(),expectedRevision,historyRevision,liveScope:true,allowConcurrentOrder:true,command:{type:'order',ticketId:active[round===0?0:round*10+index],items:[{menuId:'highball',quantity:1,castIds:[]}]}})});const body=await r.json();
 durations.push(Math.round(performance.now()-began));statuses.push({status:r.status,code:body.code??null,revision:body.revision??null});assert.equal(r.ok,true,JSON.stringify(body).slice(0,400));return body;
 }));
 result=await (await proxy.dispatchFetch(endpoint)).json();
 }
 assert.ok(verifiedLiveScope(result));assert.equal(result.state.tickets.length,60);
 const lines=result.state.tickets.flatMap(row=>row.lines).filter(row=>row.menuId==='highball');
 const committed=result.revision-start;
 durations.sort((a,b)=>a-b);
 t.diagnostic(JSON.stringify({bytes:usage.bytes,activeBytes:usage.activeTicketBytes,committed,lines:lines.length,p50:durations[Math.ceil(durations.length*.5)-1],p95:durations[Math.ceil(durations.length*.95)-1],max:durations.at(-1),successes:statuses.filter(row=>row.status===200).length}));
 assert.equal(committed,60);assert.equal(lines.length,60);assert.equal(new Set(lines.map(row=>row.id)).size,60);
 assert.equal(new Set(statuses.map(row=>row.revision)).size,60);
 for(const {stockId,quantity} of work.menu.find(row=>row.id==='highball').recipe)
  assert.equal(result.state.stock.find(row=>row.id===stockId).quantity,work.stock.find(row=>row.id===stockId).quantity-quantity*60);
 const {results:audit}=await db.prepare("SELECT o.operation_id,o.actor_uid,o.revision,a.payload FROM np_operations o JOIN np_audit_events a ON a.store_id=o.store_id AND a.revision=o.revision AND a.operation_id=o.operation_id WHERE o.store_id=? AND o.operation='order' ORDER BY o.revision").bind(id).all();
 assert.equal(audit.length,60);for(const [index,row] of audit.entries()){
  assert.equal(row.revision,start+index+1);const event=JSON.parse(row.payload);assert.equal(event.id,row.operation_id);assert.equal(event.actor.id,row.actor_uid);assert.equal(event.action,'order');assert.ok(actors.some(actor=>actor.uid===row.actor_uid));
 }
 assert.equal((await db.prepare("SELECT COUNT(*) n FROM np_open_archive_tickets WHERE store_id=?").bind(id).first()).n,240);
});

test('V13 owner-only closed migration preserves V12 history and writes independent table assignments',async t=>{
 const {sqlite,db}=memoryDatabase(t),id=(await createStore(db,owner,'V13閉店移行検証')).store.id;
 const fixture=denseNativeTicketFixture(20);
 await seedDenseV3(db,id,fixture,{media:true,entities:true,inventory:true,operational:true,relations:true,attendance:true,schedule:true,nativeTickets:true,activeTicketMode:true});
 const before=await readState(db,owner,id,undefined,{liveScope:true});assert.ok(before.storage.activeTicketMode);assert.ok(before.liveScope.omittedFields.includes('tickets.closed-cache'));
 const check=await inspectClosedHistory(db,owner,id);assert.equal(check.targetedTicketEligible,true);
 const input={operationId:crypto.randomUUID(),expectedRevision:before.revision,reason:'利用中伝票対象別保存の移行'};
 await inviteMember(db,owner,id,staff.email,'admin');await listStores(db,staff);
 await assert.rejects(compactTargetedTicketScope(db,staff,id,input),{code:'forbidden'});
 let r=await compactTargetedTicketScope(db,owner,id,input);assert.equal(r.storage.targetedTicketMode,true);
 assert.equal((await compactTargetedTicketScope(db,owner,id,input)).revision,r.revision);
 const send=async command=>r=await applyCommand(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:r.revision,historyRevision:r.historyRevision,liveScope:true,command});
 await send({type:'open',date:businessDate(),openingCash:10000});assert.equal(r.storage.ticketCount,0);
 await send({type:'seat',tableIds:['a1','a2'],guests:2,setId:'set60'});
 const ticket=r.state.tickets[0];assert.ok(ticket);
 assert.deepEqual(sqlite.prepare('SELECT table_id FROM np_live_visit_active_tables WHERE store_id=? AND ticket_id=? ORDER BY ordinal').all(id,ticket.id).map(row=>row.table_id),['a1','a2']);
 await send({type:'move',ticketId:ticket.id,tableIds:['a3']});
 assert.deepEqual(sqlite.prepare('SELECT table_id FROM np_live_visit_active_tables WHERE store_id=? AND ticket_id=? ORDER BY ordinal').all(id,ticket.id).map(row=>row.table_id),['a3']);
});

function targetedDenseFixture(count=60,notes=8){
 let s=denseNativeTicketFixture(1);s.closedDays.shift();s.day={...s.day,status:'open',closedAt:null,closingCash:null};s.tickets=[];
 s.layoutAreas=[...new Set(s.tables.map(t=>t.area)),'追加卓'];
 s.menu.find(row=>row.id==='highball').recipe=createDemo('closed').menu.find(row=>row.id==='highball').recipe;
 while(s.tables.length<count+1){const n=s.tables.length;s.tables.push({id:'targeted-table-'+n,name:'検証卓'+n,capacity:4,area:'追加卓',x:n%8*3,y:Math.floor(n/8)*2});}
 const now=Date.now()-60000;
 for(const table of s.tables.slice(0,count)){
  s=apply(s,{type:'seat',tableIds:[table.id],guests:1,setId:'set60'},now);
  const ticketId=s.tickets.at(-1).id;
  s=apply(s,{type:'order',ticketId,items:Array.from({length:notes},()=>({menuId:'nomination',quantity:1,castIds:['cast1']}))},now);
 }
 for(const row of s.tickets)for(const line of row.lines)line.legacyExtension={description:'合'.repeat(20000)};
 return s;
}

test('V13 active workspace over 24 MiB uses all table relations but hydrates one full visit',{skip:process.env.NP_POS_TEST_V13_TARGET_D1!=='1'},async t=>{
 const fixture=targetedDenseFixture(),{proxy,db}=await capacityProxy(t),id=(await createStore(db,owner,'V13大容量利用中伝票検証')).store.id;
 const storage=await seedDenseV3(db,id,fixture,{media:true,entities:true,inventory:true,operational:true,relations:true,attendance:true,schedule:true,nativeTickets:true,activeTicketMode:true,targetedTicketMode:true}),usage=storeStorageUsage(storage);
 assert.ok(usage.activeTicketBytes>24*1024*1024);
 const root='http://localhost/?'+new URLSearchParams({storeId:id,liveScope:'1'}),timing={};
 const call=async(url,options,key)=>{const start=performance.now(),res=await proxy.dispatchFetch(url,options),body=await res.text();assert.equal(res.ok,true,body.slice(0,900));timing[key]=Math.round(performance.now()-start);return JSON.parse(body);};
 let r=await call(root,{},'floor');assert.ok(verifiedLiveScope(r));assert.equal(storageUsageModel(r.storage)?.masterCatalog,true);assert.equal(storageUsageModel(r.storage)?.targetedTicketMode,true);assert.ok(r.liveScope.omittedFields.includes('tickets.active-details'));assert.ok(r.state.tickets.every(row=>row.npTargetStub&&row.lines.length===0));assert.equal(r.state.tickets.length,60);
 const target=fixture.tickets[15],ticketId=target.id;
 await db.prepare("UPDATE np_live_visit_scope SET cash_deposit=cash_deposit+1 WHERE store_id=? AND ticket_id=?").bind(id,ticketId).run();
 const denied=await proxy.dispatchFetch(root);assert.equal(denied.ok,false);assert.equal((await denied.json()).code,'targeted-visit-incomplete');
 await db.prepare("UPDATE np_live_visit_scope SET cash_deposit=cash_deposit-1 WHERE store_id=? AND ticket_id=?").bind(id,ticketId).run();
 assert.deepEqual(r.state.tickets.find(t=>t.id===ticketId).npFloorQuote,{total:quote(fixture,ticketId).total,remaining:quote(fixture,ticketId).remaining});
 r=await call(root+'&focusTicket='+encodeURIComponent(ticketId),{},'focus');assert.deepEqual(r.state.tickets.find(row=>row.id===ticketId),target);assert.equal(r.state.tickets.filter(row=>!row.npTargetStub).length,1);
 const send=async command=>r=await call(root,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({command,operationId:crypto.randomUUID(),expectedRevision:r.revision,historyRevision:r.historyRevision,liveScope:true})},command.type);
 const maybeBad=await proxy.dispatchFetch(root,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({command:{type:'seat',tableIds:fixture.tickets[0].tableIds,guests:1,setId:'set60'},operationId:crypto.randomUUID(),expectedRevision:r.revision,historyRevision:r.historyRevision,liveScope:true})});
 assert.equal(maybeBad.ok,false);
 const soda=r.state.stock.find(row=>row.id==='soda').quantity;
 await send({type:'order',ticketId,items:[{menuId:'highball',quantity:1,castIds:[]}]});
 assert.equal(r.state.stock.find(row=>row.id==='soda').quantity,soda-0.25);assert.equal(r.state.tickets.filter(row=>!row.npTargetStub).length,1);
 await send({type:'move',ticketId,tableIds:[fixture.tables.at(-1).id]});assert.equal(r.state.tickets.find(row=>row.id===ticketId).tableIds[0],fixture.tables.at(-1).id);
 await send({type:'deposit',ticketId,method:'cash',amount:1000});
 const remaining=quote(r.state,ticketId).remaining;await send({type:'settle',ticketId,payments:[{method:'cash',amount:remaining}]});
 const sale=r.state.tickets.find(row=>row.id===ticketId).settlement.total;
 assert.equal(r.liveScope.todayReport.sales,sale);
 await send({type:'depart',ticketId});assert.equal(r.state.tickets.length,59);assert.equal(r.liveScope.todayReport.sales,sale);
 const native=await db.prepare('SELECT COUNT(*) n FROM np_live_visits WHERE store_id=?').bind(id).first();assert.equal(native.n,60);
 assert.equal((await db.prepare('SELECT COUNT(*) n FROM np_live_visit_scope WHERE store_id=?').bind(id).first()).n,59);
 if(process.env.NP_POS_TEST_V13_TARGET_RESTORE==='1'){
  const restored=await restoreFixture(t,db,id,{withSqlite:true,maxTicks:3000});
  const recovered=await readState(restored.db,owner,id,undefined,{liveScope:true,focusTicketId:fixture.tickets[0].id});assert.deepEqual(recovered.state.tickets.find(row=>row.id===fixture.tickets[0].id),fixture.tickets[0]);assert.equal(recovered.liveScope.todayReport.sales,sale);
 }
 t.diagnostic(JSON.stringify({activeBytes:usage.activeTicketBytes,ticketBytes:usage.ticketBytes,count:usage.activeTicketCount,remaining:r.state.tickets.length,timing}));
});

test('V13 independent master catalog removes retired records from the live 16 MiB budget',{skip:process.env.NP_POS_TEST_V13_MASTER_D1!=='1'},async t=>{
 const fixture=denseNativeTicketFixture(1);
 fixture.archivedCast=Array.from({length:310},(_,i)=>({id:'retired-'+i,name:'合成退役キャスト'+i,color:'rose',initials:'退',legacyExtension:{description:'合'.repeat(20000)}}));
 fixture.menu.find(row=>row.id==='highball').recipe=createDemo('closed').menu.find(row=>row.id==='highball').recipe;
 const {proxy,db}=await capacityProxy(t),id=(await createStore(db,owner,'V13店舗マスター大容量検証')).store.id;
 const seeded=await seedDenseV3(db,id,fixture,{media:true,entities:true,inventory:true,operational:true,relations:true,attendance:true,schedule:true,nativeTickets:true,activeTicketMode:true,targetedTicketMode:true}),usage=storeStorageUsage(seeded);
 assert.ok(usage.masterBytes>maxStoreSnapshotBytes);assert.ok(usage.liveBytes<maxStoreSnapshotBytes);
 const root='http://localhost/?'+new URLSearchParams({storeId:id,liveScope:'1'}),timing={};
 const call=async(url,options,key)=>{const start=performance.now(),res=await proxy.dispatchFetch(url,options),body=await res.text();assert.equal(res.ok,true,body.slice(0,900));timing[key]=Math.round(performance.now()-start);return JSON.parse(body);};
 let r=await call(root,{},'read');
 assert.ok(verifiedLiveScope(r));assert.equal(storageUsageModel(r.storage)?.masterCatalog,true);assert.ok(r.liveScope.omittedFields.includes('masters.archived-details'));assert.equal(r.state.archivedCast.length,310);
 assert.ok(r.state.archivedCast.every(row=>row.npMasterStub===true&&!row.legacyExtension));
 const target=fixture.archivedCast.at(-1),get=()=>root+'&'+new URLSearchParams({masterRecord:'1',section:'archivedCast',record:target.id,revision:String(r.revision)});
 assert.deepEqual((await call(get(),{},'masterLookup')).value,target);
 assert.equal((await db.prepare("SELECT COUNT(*) n FROM np_master_recipe WHERE store_id=? AND record_id='highball'").bind(id).first()).n,2);
 const send=async command=>r=await call(root,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({command,operationId:crypto.randomUUID(),expectedRevision:r.revision,historyRevision:r.historyRevision,liveScope:true})},command.type);
 await send({type:'open',date:businessDate(),openingCash:10000});await send({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});
 const ticketId=r.state.tickets[0].id,soda=r.state.stock.find(row=>row.id==='soda').quantity;
 await send({type:'order',ticketId,items:[{menuId:'highball',quantity:1,castIds:[]}]});assert.equal(r.state.stock.find(row=>row.id==='soda').quantity,soda-0.25);
 await send({type:'settle',ticketId,payments:[{method:'cash',amount:quote(r.state,ticketId).remaining}]});await send({type:'depart',ticketId});await send({type:'close',actualCash:r.liveScope.todayReport.expectedCash});
 assert.deepEqual((await call(get(),{},'afterLookup')).value,target);
 if(process.env.NP_POS_TEST_V13_MASTER_RESTORE==='1'){
  const restored=await restoreFixture(t,db,id,{withSqlite:true,maxTicks:3000});
  const recovered=await readState(restored.db,owner,id,undefined,{liveScope:true});
  assert.deepEqual((await readCatalogMaster(restored.db,owner,id,{section:'archivedCast',recordId:target.id,revision:recovered.revision})).value,target);
  assert.equal(restored.sqlite.prepare("SELECT COUNT(*) n FROM np_master_catalog WHERE store_id=? AND section='archivedCast'").get(id).n,310);
 }
 t.diagnostic(JSON.stringify({masterBytes:usage.masterBytes,masterActiveBytes:usage.masterActiveBytes,liveBytes:usage.liveBytes,count:usage.masterCount,timing}));
});

test('V13 scheduled auto extension hydrates due visits independently and closes after leaving the targeted boundary',async t=>{
 const {sqlite,db}=memoryDatabase(t),id=(await createStore(db,owner,'V13延長と閉店の境界')).store.id;
 const fixture=targetedDenseFixture(12,8),now=Date.now();
 fixture.autoExtensionSettings={enabled:true,menuId:'extend30',effectiveAt:now-2*3600000};
 fixture.tickets[0].endsAt=now-3000;fixture.tickets[1].endsAt=now-2000;
 const first=fixture.tickets[0].id,second=fixture.tickets[1].id,original=fixture.tickets[0].lines.length;
 await seedDenseV3(db,id,fixture,{media:true,entities:true,inventory:true,operational:true,relations:true,attendance:true,schedule:true,nativeTickets:true,activeTicketMode:true,targetedTicketMode:true});
 await runScheduledAutoExtensions(db,{now,limit:12});
 assert.equal(sqlite.prepare('SELECT line_count FROM np_live_visits WHERE store_id=? AND ticket_id=?').get(id,first).line_count,original+2);
 assert.equal(sqlite.prepare('SELECT line_count FROM np_live_visits WHERE store_id=? AND ticket_id=?').get(id,second).line_count,original);
 assert.equal(sqlite.prepare('SELECT next_at FROM np_auto_extension_schedule WHERE store_id=?').get(id).next_at,fixture.tickets[1].endsAt);
 await runScheduledAutoExtensions(db,{now,limit:12});
 assert.equal(sqlite.prepare('SELECT line_count FROM np_live_visits WHERE store_id=? AND ticket_id=?').get(id,second).line_count,original+2);
 let r=await readState(db,owner,id,undefined,{liveScope:true});assert.ok(r.liveScope.omittedFields.includes('tickets.active-details'));
 let sale=0;
 const send=async command=>r=await applyCommand(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:r.revision,historyRevision:r.historyRevision,liveScope:true,command});
 for(const visit of fixture.tickets){
  r=await readState(db,owner,id,undefined,{liveScope:true,focusTicketId:visit.id});
  const remaining=quote(r.state,visit.id).remaining;await send({type:'settle',ticketId:visit.id,payments:[{method:'cash',amount:remaining}]});
  sale+=r.state.tickets.find(row=>row.id===visit.id).settlement.total;
  await send({type:'depart',ticketId:visit.id});
 }
 assert.equal(r.liveScope.todayReport.sales,sale);await send({type:'close',actualCash:r.liveScope.todayReport.expectedCash});
 assert.equal(r.state.day.status,'closed');assert.equal(r.liveScope.todayReport.sales,sale);
 assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM np_closed_ledger_tickets WHERE store_id=? AND business_date=? AND record_kind='visit'").get(id,fixture.day.date).n,12);
 assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM np_live_visit_scope WHERE store_id=?').get(id).n,0);
});

test('V13 migrates an existing V12 closed catalog near its former live storage boundary',{skip:process.env.NP_POS_TEST_V13_MIGRATION_D1!=='1'},async t=>{
 const fixture=denseNativeTicketFixture(1);fixture.archivedCast=Array.from({length:210},(_,i)=>({id:'v12-archive-'+i,name:'退役キャスト'+i,color:'rose',initials:'退',legacyExtension:{description:'合'.repeat(20000)}}));
 const {db}=await capacityProxy(t),id=(await createStore(db,owner,'V12からV13の店舗マスター移行')).store.id;
 const before=await seedDenseV3(db,id,fixture,{media:true,entities:true,inventory:true,operational:true,relations:true,attendance:true,schedule:true,nativeTickets:true,activeTicketMode:true});
 const usage=storeStorageUsage(before);assert.ok(usage.liveBytes>12*1024*1024);assert.ok(usage.liveBytes<maxStoreSnapshotBytes);
 const check=await inspectClosedHistory(db,owner,id);assert.ok(check.targetedTicketEligible);
 const start=performance.now(),r=await compactTargetedTicketScope(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:1,reason:'既存V12店舗マスターの移行'});
 assert.equal(r.storage.masterCatalog,true);assert.ok(r.liveScope.omittedFields.includes('masters.archived-details'));
 const target=fixture.archivedCast.at(-1);
 assert.deepEqual((await readCatalogMaster(db,owner,id,{section:'archivedCast',recordId:target.id,revision:r.revision})).value,target);
 assert.equal(r.storage.masterCount,fixture.archivedCast.length+fixture.menu.length+fixture.tables.length+fixture.stock.length+fixture.cast.length+(fixture.archivedTables?.length??0)+(fixture.archivedStock?.length??0));
 t.diagnostic(JSON.stringify({oldLiveBytes:usage.liveBytes,newLiveBytes:r.storage.liveBytes,masterBytes:r.storage.masterBytes,migrationMs:Math.round(performance.now()-start)}));
});

const v14Photo='data:image/png;base64,'+'AAAA'.repeat(100);
function profileFixture(count=2,legacy=false){
 const s=denseNativeTicketFixture(1);
 s.customers=Array.from({length:count},(_,i)=>({
   id:'v14-customer-'+i,name:'合成顧客'+i,kana:'ごうせい'+i,phone:'090-0000-0000',castId:'cast1',flagged:false,firstVisitDate:'',createdByUid:owner.uid,
   memo:'変更前',birthday:'2000-01-01',tags:['試験','顧客'],daysOff:['月'],anniversaries:[{monthDay:'02-01',label:'記念日'}],
   bottleKeeps:[{name:'試験ボトル',quantity:2.5,unit:'本',expiresAt:'2027-01-01',...(i===0&&{photo:v14Photo})}],
   ...(i===0&&{photo:v14Photo}),...(legacy&&i!==0&&{legacyExtension:{description:'合'.repeat(20000)}})
  }));
 return s;
}

test('V14 owner-only profile migration preserves exact V13 customer records and child/media relations',async t=>{
 const {sqlite,db}=memoryDatabase(t),id=(await createStore(db,owner,'V14顧客台帳移行')).store.id,fixture=profileFixture();
 await seedDenseV3(db,id,fixture,{media:true,entities:true,inventory:true,operational:true,relations:true,attendance:true,schedule:true,nativeTickets:true,activeTicketMode:true,targetedTicketMode:true});
 const before=await readState(db,owner,id);
 const check=await inspectClosedHistory(db,owner,id);assert.equal(check.profileRuleEligible,true);
 await inviteMember(db,owner,id,staff.email,'admin');await listStores(db,staff);
 const input={operationId:crypto.randomUUID(),expectedRevision:before.revision,reason:'顧客分割保存へ切替'};
 await assert.rejects(compactProfileRules(db,staff,id,input),{code:'forbidden'});
 const r=await compactProfileRules(db,owner,id,input);assert.equal(r.storage.customerProfileMode,true);
 assert.equal((await compactProfileRules(db,owner,id,input)).revision,r.revision);
 const after=await readState(db,owner,id);assert.deepEqual(after.state,before.state);
 assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM np_customer_profiles WHERE store_id=?").get(id).n,2);
 assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM np_customer_bottles WHERE store_id=?").get(id).n,2);
 assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM np_customer_tags WHERE store_id=?").get(id).n,4);
});

test('V14 independent customer profiles exceed the former live budget with ID detail, media, first visit and targeted update',{skip:process.env.NP_POS_TEST_V14_PROFILE_D1!=='1'},async t=>{
 const fixture=profileFixture(310,true),{proxy,db}=await capacityProxy(t),id=(await createStore(db,owner,'V14大容量顧客検証')).store.id;
 const storage=await seedDenseV3(db,id,fixture,{media:true,entities:true,inventory:true,operational:true,relations:true,attendance:true,schedule:true,nativeTickets:true,activeTicketMode:true,targetedTicketMode:true,profileRuleMode:true}),usage=storeStorageUsage(storage);
 assert.ok(usage.customerProfileBytes>maxStoreSnapshotBytes);assert.ok(usage.liveBytes<maxStoreSnapshotBytes);
 const root='http://localhost/?'+new URLSearchParams({storeId:id,liveScope:'1'}),timing={};
 const call=async(url,options,key)=>{const start=performance.now(),res=await proxy.dispatchFetch(url,options),body=await res.text();assert.equal(res.ok,true,body.slice(0,1000));timing[key]=Math.round(performance.now()-start);return JSON.parse(body);};
 let r=await call(root,{},'list');assert.ok(verifiedLiveScope(r));assert.equal(storageUsageModel(r.storage)?.customerProfileMode,true);assert.equal(storageUsageModel(r.storage)?.configRuleMode,true);assert.ok(r.liveScope.omittedFields.includes('customers.profile-details'));assert.equal(r.state.customers.length,310);assert.ok(r.state.customers.every(row=>row.npCustomerStub&&!Object.hasOwn(row,'memo')&&!row.legacyExtension));
 const target=fixture.customers[0],large=fixture.customers.at(-1);
 const detail=async customerId=>(await call(root+'&'+new URLSearchParams({customer:customerId,revision:String(r.revision)}),{},'detail')).customer;
 const current=await detail(target.id);assert.equal(current.photo,target.photo);assert.deepEqual(current.bottleKeeps,target.bottleKeeps);assert.deepEqual(current.tags,target.tags);
 assert.deepEqual((await detail(large.id)).legacyExtension,large.legacyExtension);
 const send=async command=>r=await call(root,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({command,operationId:crypto.randomUUID(),expectedRevision:r.revision,historyRevision:r.historyRevision,liveScope:true})},command.type);
 await send({type:'open',date:businessDate(),openingCash:10000});await send({type:'seat',tableIds:['a1'],guests:1,setId:'set60',customerId:target.id});
 assert.equal(r.state.customers.find(row=>row.id===target.id).firstVisitDate,r.state.day.date);assert.equal((await detail(target.id)).firstVisitDate,r.state.day.date);
 await send({type:'saveCustomer',customerId:target.id,customer:{memo:'更新済み',tags:['変更','大容量'],bottleKeeps:[{...target.bottleKeeps[0],quantity:1.5}]}});
 const edited=await detail(target.id);assert.equal(edited.memo,'更新済み');assert.equal(edited.photo,target.photo);assert.equal(edited.bottleKeeps[0].photo,v14Photo);assert.equal(edited.bottleKeeps[0].quantity,1.5);
 await send({type:'saveCustomer',customerId:large.id,customer:{memo:'旧拡張保持'}});
 assert.deepEqual((await detail(large.id)).legacyExtension,large.legacyExtension);
 if(process.env.NP_POS_TEST_V14_PROFILE_RESTORE==='1'){
  const restored=await restoreFixture(t,db,id,{withSqlite:true,maxTicks:3000}),recovered=await readState(restored.db,owner,id,undefined,{liveScope:true});
  const restoredProfile=(await readScopedCustomerProfile(restored.db,owner,id,target.id,recovered.revision)).customer;assert.deepEqual(restoredProfile,edited);
  assert.equal(restored.sqlite.prepare('SELECT COUNT(*) n FROM np_customer_profiles WHERE store_id=?').get(id).n,310);
 }
 t.diagnostic(JSON.stringify({profileBytes:usage.customerProfileBytes,liveBytes:usage.liveBytes,mediaBytes:usage.mediaBytes,count:usage.customerProfileCount,timing}));
});

function v14RuleFixture(){
 let state=profileFixture(2),now=Date.now(),tomorrow=businessDate(now+86400000);
 const item=state.menu.find(row=>row.id==='highball');
 item.recipe=createDemo('closed').menu.find(row=>row.id==='highball').recipe;
 item.optionGroups=[
  {id:'z-group',name:'サイズ',required:true,choices:[{id:'z-choice',name:'大',priceDelta:150,recipeDelta:[{stockId:'soda',quantity:0.05}]},{id:'a-choice',name:'小',priceDelta:0,recipeDelta:[]}]},
  {id:'a-group',name:'氷',required:false,choices:[{id:'normal',name:'普通',priceDelta:0,recipeDelta:[]}]}
 ];
 item.commission={fixed:35,rate:12.5,points:1.25};
 state.cast.find(row=>row.id==='cast1').commissionOverride={fixed:120,rate:7.5,points:2.25};
 const bundle=state.menu.find(row=>row.id==='oolong');bundle.bundleComponents=[{menuId:'water',quantity:1}];if(!state.menu.some(row=>row.id==='water'))delete bundle.bundleComponents;
 const actor={id:owner.uid,label:owner.email,role:'admin'};
 const step=command=>state=apply(state,command,now++,actor);
 step({type:'saveMenuPrice',menuId:'highball',price:1800,effectiveFrom:tomorrow,reason:'翌営業日の合成料金'});
 step({type:'saveCastRateSchedule',castId:'cast1',override:{fixed:430,rate:13.25,points:2.5},effectiveFrom:tomorrow,reason:'翌営業日の合成歩合'});
 step({type:'saveCalculationSettings',settings:{...getCalculationSettings(state),serviceRateBps:500,castAllocation:{sales:{unit:10,mode:'round'}}},effectiveFrom:tomorrow,reason:'翌営業日の合成計算'});
 step({type:'addCommissionCampaign',rule:{menuId:'castDrink',castId:'cast1',name:'合成キャンペーン',startDate:tomorrow,endDate:tomorrow,fixed:500,rate:4.5,points:2.25}});
 return {state,tomorrow};
}

test('V14 typed option and effective-date price/commission relations migrate losslessly, activate and restore',async t=>{
 const {state:fixture,tomorrow}=v14RuleFixture(),{sqlite,db}=memoryDatabase(t),id=(await createStore(db,owner,'V14料金歩合移行試験')).store.id;
 await seedDenseV3(db,id,fixture,{media:true,entities:true,inventory:true,operational:true,relations:true,attendance:true,schedule:true,nativeTickets:true,activeTicketMode:true,targetedTicketMode:true});
 const before=await readState(db,owner,id);
 let r=await compactProfileRules(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:before.revision,reason:'商品・料金・歩合の関係化'});
 assert.equal(r.storage.configRuleMode,true);assert.ok(r.storage.configRuleVersionCount>=3);
 assert.deepEqual((await readState(db,owner,id)).state,before.state);
 assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM np_menu_option_groups WHERE store_id=? AND record_id='highball'").get(id).n,2);
 assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM np_menu_option_choices WHERE store_id=? AND record_id='highball'").get(id).n,3);
 assert.equal(sqlite.prepare("SELECT quantity_units FROM np_menu_option_recipe_deltas WHERE store_id=? AND record_id='highball'").get(id).quantity_units,50000);
 const root=sqlite.prepare("SELECT detail_json FROM np_master_catalog WHERE store_id=? AND section='menu' AND record_id='highball'").get(id);
 assert.equal(Object.hasOwn(JSON.parse(root.detail_json),'optionGroups'),false);assert.equal(Object.hasOwn(JSON.parse(root.detail_json),'commission'),false);
 const commission=sqlite.prepare("SELECT fixed_yen,rate_bps,points_milli FROM np_master_commission_rules WHERE store_id=? AND section='menu' AND record_id='highball'").get(id);assert.deepEqual({...commission},{fixed_yen:35,rate_bps:1250,points_milli:1250});
 const version=fixture.menuPriceHistory.find(row=>row.menuId==='highball').versions[0];
 assert.deepEqual((await readConfigRule(db,owner,id,{section:'menuPriceHistory',recordId:'highball',versionId:version.id,revision:r.revision})).value,version);
 const send=async command=>r=await applyCommand(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:r.revision,historyRevision:r.historyRevision,liveScope:r.liveScope!=null,command});
 await send({type:'open',date:tomorrow,openingCash:10000});
 assert.equal(r.state.menu.find(row=>row.id==='highball').price,1800);
 assert.deepEqual(r.state.cast.find(row=>row.id==='cast1').commissionOverride,{fixed:430,rate:13.25,points:2.5});
 assert.equal(getCalculationSettings(r.state).serviceRateBps,500);
 await send({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});const ticketId=r.state.tickets[0].id,soda=r.state.stock.find(row=>row.id==='soda').quantity;
 await send({type:'order',ticketId,items:[{menuId:'highball',quantity:1,castIds:['cast1'],optionSelections:[{groupId:'z-group',choiceId:'z-choice'}],expectedUnitPrice:1950}]});
 assert.equal(r.state.tickets[0].lines.at(-1).price,1950);assert.equal(r.state.stock.find(row=>row.id==='soda').quantity,soda-0.3);
 await send({type:'settle',ticketId,payments:[{method:'cash',amount:quote(r.state,ticketId).remaining}]});await send({type:'depart',ticketId});await send({type:'close',actualCash:summary(r.state).expectedCash});
 const last=await readState(db,owner,id),restored=await restoreFixture(t,db,id,{withSqlite:true,maxTicks:1500});
 assert.deepEqual((await readState(restored.db,owner,id)).state,last.state);
});

test('V14 migrates an existing V13 customer directory near the former 16 MiB live limit',{skip:process.env.NP_POS_TEST_V14_MIGRATION_D1!=='1'},async t=>{
 const fixture=profileFixture(210,true),{db}=await capacityProxy(t),id=(await createStore(db,owner,'V13からV14の顧客移行')).store.id;
 const before=await seedDenseV3(db,id,fixture,{media:true,entities:true,inventory:true,operational:true,relations:true,attendance:true,schedule:true,nativeTickets:true,activeTicketMode:true,targetedTicketMode:true});
 const usage=storeStorageUsage(before);assert.ok(usage.liveBytes>12*1024*1024&&usage.liveBytes<maxStoreSnapshotBytes);
 const check=await inspectClosedHistory(db,owner,id);assert.equal(check.profileRuleEligible,true);
 const start=performance.now(),r=await compactProfileRules(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:check.revision,reason:'既存V13顧客台帳を分割'});
 assert.equal(r.storage.customerProfileMode,true);assert.ok(verifiedLiveScope(r));assert.ok(r.liveScope.omittedFields.includes('customers.profile-details'));
 assert.equal(r.storage.customerProfileCount,210);assert.ok(r.storage.liveBytes<1024);
 const target=fixture.customers.at(-1),actual=(await readScopedCustomerProfile(db,owner,id,target.id,r.revision)).customer;
 assert.deepEqual(actual.legacyExtension,target.legacyExtension);assert.deepEqual(actual.bottleKeeps,target.bottleKeeps);
 assert.equal(actual.memo,target.memo);assert.equal(actual.name,target.name);
 t.diagnostic(JSON.stringify({oldLiveBytes:usage.liveBytes,newLiveBytes:r.storage.liveBytes,profileBytes:r.storage.customerProfileBytes,migrationMs:Math.round(performance.now()-start)}));
});

function v15RuleFixture(count=40){
 const {state,tomorrow}=v14RuleFixture(),book=state.menuPriceHistory.find(row=>row.menuId==='highball'),future=book.versions[0];
 const past=state.day.date;
 const history=Array.from({length:count},(_,i)=>({...future,id:'menu-price-version-'+(i+1),price:book.baselinePrice,effectiveFrom:past,at:future.at-count+i,legacyExtension:{description:'合'.repeat(20000)}}));
 const futureVersion={...future,id:'menu-price-version-'+(count+1)};
 const later=businessDate(Date.parse(tomorrow+'T18:00:00+09:00')+86400000);
 const rejected={...future,id:'menu-price-version-'+(count+2),price:9999,effectiveFrom:later,at:future.at+1};
 const cancelled={kind:'cancel',id:'menu-price-version-'+(count+3),menuId:'highball',name:future.name,targetId:rejected.id,effectiveFrom:later,appliedDate:book.activatedThrough,at:future.at+2,actor:future.actor,reason:'合成予約の取消',source:'manual'};
 book.versions=[...history,futureVersion,rejected,cancelled];book.activeVersionId=history.at(-1).id;
 return {state,tomorrow,later,history,futureVersion,cancelled};
}
const v15SeedModes={media:true,entities:true,inventory:true,operational:true,relations:true,attendance:true,schedule:true,nativeTickets:true,activeTicketMode:true,targetedTicketMode:true,profileRuleMode:true};

test('V15 owner-only rule-scope migration and effective-day activation keep every historical row',async t=>{
 const {state:fixture,tomorrow,later,history,futureVersion,cancelled}=v15RuleFixture(),{sqlite,db}=memoryDatabase(t),id=(await createStore(db,owner,'V15料金台帳移行')).store.id;
 const legacy=await seedDenseV3(db,id,fixture,v15SeedModes),before=storeStorageUsage(legacy);
 assert.ok(before.configRuleBytes>2*1024*1024);assert.equal(before.configRuleMaxBytes,16*1024*1024);
 const check=await inspectClosedHistory(db,owner,id);assert.equal(check.configRuleScopeEligible,true);
 await inviteMember(db,owner,id,staff.email,'admin');await listStores(db,staff);
 const input={operationId:crypto.randomUUID(),expectedRevision:check.revision,reason:'適用日別台帳へ'};
 await assert.rejects(compactConfigRuleScope(db,staff,id,input),{code:'forbidden'});
 let r=await compactConfigRuleScope(db,owner,id,input);assert.equal((await compactConfigRuleScope(db,owner,id,input)).revision,r.revision);
 assert.equal(r.storage.targetedConfigRules,true);assert.equal(r.storage.configRuleMaxBytes,128*1024*1024);
 assert.ok(verifiedLiveScope(r));assert.equal(storageUsageModel(r.storage)?.targetedConfigRules,true);assert.ok(r.liveScope.omittedFields.includes('settings.rule-history'));
 assert.equal(r.state.menuPriceHistory[0].versions.length,1);assert.equal(r.state.menuPriceHistory[0].versions[0].id,history.at(-1).id);assert.equal(r.storage.fullStateAvailable,false);
 const query={section:'menuPriceHistory',recordId:'highball',revision:r.revision};
 const effective=await readConfigRule(db,owner,id,{...query,effectiveDate:later});assert.equal(effective.value.versionId,futureVersion.id);assert.equal(effective.value.effectiveValue,1800);
 const early=await readConfigRule(db,owner,id,{...query,effectiveDate:'2000-01-01'});assert.equal(early.value.source,'baseline');assert.equal(early.value.effectiveValue,fixture.menuPriceHistory[0].baselinePrice);
 const firstPage=(await readConfigRule(db,owner,id,{...query,page:true})).value;assert.equal(firstPage.versions.length,20);assert.equal(firstPage.versions[0].id,cancelled.id);assert.notEqual(firstPage.nextBefore,null);
 const secondPage=(await readConfigRule(db,owner,id,{...query,page:true,before:firstPage.nextBefore})).value;assert.equal(secondPage.versions.length,20);assert.ok(secondPage.versions.every(v=>!firstPage.versions.some(p=>p.id===v.id)));
 const filtered=(await readConfigRule(db,owner,id,{...query,page:true,start:later,end:later})).value;assert.equal(filtered.versions.length,2);assert.ok(filtered.versions.every(v=>!v.pending));
 await assert.rejects(readConfigRule(db,owner,id,{...query,revision:r.revision-1,effectiveDate:later}),{code:'config-rule-stale'});
 const initialVersionRows=sqlite.prepare('SELECT * FROM np_config_rule_versions WHERE store_id=? ORDER BY section,subject_id,ordinal').all(id);
 const send=async command=>r=await applyCommand(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:r.revision,historyRevision:r.historyRevision,liveScope:true,command});
 await send({type:'open',date:later,openingCash:10000});assert.equal(r.state.menu.find(row=>row.id==='highball').price,1800);assert.equal(r.state.menuPriceHistory[0].versions[0].id,futureVersion.id);assert.equal(getCalculationSettings(r.state).serviceRateBps,500);assert.equal(r.state.cast.find(row=>row.id==='cast1').commissionOverride.fixed,430);
 await send({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});const ticketId=r.state.tickets[0].id;
 await send({type:'order',ticketId,items:[{menuId:'highball',quantity:1,castIds:['cast1'],optionSelections:[{groupId:'z-group',choiceId:'z-choice'}],expectedUnitPrice:1950}]});
 assert.equal(r.state.tickets[0].lines.at(-1).price,1950);assert.equal(r.state.tickets[0].lines.at(-1).menuPriceBasis.versionId,futureVersion.id);
 await send({type:'settle',ticketId,payments:[{method:'cash',amount:quote(r.state,ticketId).remaining}]});await send({type:'depart',ticketId});await send({type:'close',actualCash:r.liveScope.todayReport.expectedCash});
 assert.deepEqual(sqlite.prepare('SELECT * FROM np_config_rule_versions WHERE store_id=? ORDER BY section,subject_id,ordinal').all(id),initialVersionRows);
 const direct=await readConfigRule(db,owner,id,{section:'menuPriceHistory',recordId:'highball',versionId:history[0].id,revision:r.revision});assert.deepEqual(direct.value,history[0]);
 assert.deepEqual((await readConfigRule(db,owner,id,{section:'menuPriceHistory',recordId:'highball',versionId:cancelled.id,revision:r.revision})).value,cancelled);
 const restored=await restoreFixture(t,db,id,{withSqlite:true,maxTicks:1600});
 assert.deepEqual(restored.sqlite.prepare('SELECT * FROM np_config_rule_versions WHERE store_id=? ORDER BY section,subject_id,ordinal').all(id),initialVersionRows);
});

test('V15 targeted append and cancellation use canonical version IDs without rewriting older history',async t=>{
 const {state:fixture,tomorrow,later,history}=v15RuleFixture(),{sqlite,db}=memoryDatabase(t),id=(await createStore(db,owner,'V15設定追加・取消')).store.id;
 await seedDenseV3(db,id,fixture,{...v15SeedModes,targetedConfigRules:true});
 const originals=sqlite.prepare('SELECT * FROM np_config_rule_versions WHERE store_id=? ORDER BY section,subject_id,ordinal').all(id);
 let r=await readState(db,owner,id,undefined,{liveScope:true});assert.ok(verifiedLiveScope(r));assert.ok(r.liveScope.commands.includes('saveMenuPrice'));
 const send=async (command,operationId=crypto.randomUUID())=>{const input={operationId,expectedRevision:r.revision,historyRevision:r.historyRevision,liveScope:true,command};r=await applyCommand(db,owner,id,input);return input;};
 const nextPriceId='menu-price-version-'+(history.length+4);
 const saved=await send({type:'saveMenuPrice',menuId:'highball',price:2100,effectiveFrom:later,reason:'追加予約'});
 assert.equal((await applyCommand(db,owner,id,saved)).revision,r.revision);
 assert.equal((await readConfigRule(db,owner,id,{section:'menuPriceHistory',recordId:'highball',versionId:nextPriceId,revision:r.revision})).value.price,2100);
 await send({type:'cancelMenuPrice',menuId:'highball',versionId:nextPriceId,reason:'追加予約取消'});
 const beforeReject=r.revision;
 await assert.rejects(applyCommand(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:r.revision,historyRevision:r.historyRevision,liveScope:true,command:{type:'cancelMenuPrice',menuId:'highball',versionId:nextPriceId,reason:'二重取消'}}),{code:'config-rule-cancel'});
 assert.equal((await readState(db,owner,id,undefined,{liveScope:true})).revision,beforeReject);
 await send({type:'saveMenuPrice',menuId:'oolong',price:1234,effectiveFrom:tomorrow,reason:'別商品の予約'});
 await send({type:'saveCastRateSchedule',castId:'cast1',override:{fixed:800},effectiveFrom:later,reason:'個人歩合予約'});
 await send({type:'cancelCastRateSchedule',castId:'cast1',versionId:'cast-rate-version-2',reason:'歩合予約取消'});
 await send({type:'saveCalculationSettings',effectiveFrom:later,settings:{...getCalculationSettings(r.state),serviceRateBps:700},reason:'計算設定予約'});
 await send({type:'open',date:later,openingCash:10000});
 assert.equal(r.state.menu.find(row=>row.id==='highball').price,1800);assert.equal(r.state.menu.find(row=>row.id==='oolong').price,1234);
 assert.equal(r.state.cast.find(row=>row.id==='cast1').commissionOverride.fixed,430);assert.equal(getCalculationSettings(r.state).serviceRateBps,700);
 for(const row of originals){const restored=sqlite.prepare('SELECT * FROM np_config_rule_versions WHERE store_id=? AND section=? AND subject_id=? AND version_id=?').get(id,row.section,row.subject_id,row.version_id);assert.deepEqual(restored,row);}
 assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM np_config_rule_versions WHERE store_id=?').get(id).n,originals.length+6);
 const backup=await restoreFixture(t,db,id,{withSqlite:true,maxTicks:1600});
 assert.deepEqual(backup.sqlite.prepare('SELECT * FROM np_config_rule_versions WHERE store_id=? ORDER BY section,subject_id,ordinal').all(id),sqlite.prepare('SELECT * FROM np_config_rule_versions WHERE store_id=? ORDER BY section,subject_id,ordinal').all(id));
});

test('V15 real local D1 rule journal exceeds former sixteen and twenty-four MiB limits with targeted activation, writes and recovery',{skip:process.env.NP_POS_TEST_V15_RULE_D1!=='1'},async t=>{
 const {state:fixture,tomorrow,later,history,futureVersion}=v15RuleFixture(450),{proxy,db}=await capacityProxy(t),id=(await createStore(db,owner,'V15大容量料金歩合')).store.id;
 const storage=await seedDenseV3(db,id,fixture,{...v15SeedModes,targetedConfigRules:true}),usage=storeStorageUsage(storage);
 assert.ok(usage.configRuleBytes>maxFullStateBytes);assert.equal(usage.configRuleMaxBytes,128*1024*1024);
 const root='http://localhost/?'+new URLSearchParams({storeId:id,liveScope:'1'}),timing={},wire={};
 const call=async(url,opts,key)=>{const start=performance.now(),res=await proxy.dispatchFetch(url,opts),body=await res.text();assert.equal(res.ok,true,body.slice(0,1000));timing[key]=Math.round(performance.now()-start);wire[key]=Buffer.byteLength(body);return JSON.parse(body);};
 let r=await call(root,{},'floor');assert.ok(verifiedLiveScope(r));assert.equal(storageUsageModel(r.storage)?.targetedConfigRules,true);assert.ok(r.liveScope.omittedFields.includes('settings.rule-history'));assert.equal(r.state.menuPriceHistory[0].versions.length,1);assert.ok(wire.floor<256*1024);
 const effective=(await readConfigRule(db,owner,id,{section:'menuPriceHistory',recordId:'highball',effectiveDate:later,revision:r.revision})).value;assert.equal(effective.effectiveValue,1800);
 const firstPage=(await readConfigRule(db,owner,id,{section:'menuPriceHistory',recordId:'highball',page:true,revision:r.revision})).value;assert.equal(firstPage.versions.length,20);assert.notEqual(firstPage.nextBefore,null);
 const legacy=history[0];assert.deepEqual((await readConfigRule(db,owner,id,{section:'menuPriceHistory',recordId:'highball',versionId:legacy.id,revision:r.revision})).value,legacy);
 const send=async command=>r=await call(root,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({command,operationId:crypto.randomUUID(),expectedRevision:r.revision,historyRevision:r.historyRevision,liveScope:true})},command.type);
 await send({type:'saveMenuPrice',menuId:'highball',price:9999,effectiveFrom:later,reason:'大容量で個別追加'});
 await send({type:'cancelMenuPrice',menuId:'highball',versionId:'menu-price-version-'+(history.length+4),reason:'個別追加を取消'});
 await send({type:'open',date:later,openingCash:10000});assert.equal(r.state.menu.find(row=>row.id==='highball').price,1800);assert.equal(r.state.menuPriceHistory[0].versions[0].id,futureVersion.id);
 await send({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});const ticketId=r.state.tickets[0].id;
 await send({type:'order',ticketId,items:[{menuId:'highball',quantity:1,castIds:['cast1'],optionSelections:[{groupId:'z-group',choiceId:'z-choice'}],expectedUnitPrice:1950}]});
 assert.equal(r.state.tickets[0].lines.at(-1).price,1950);
 await send({type:'settle',ticketId,payments:[{method:'cash',amount:quote(r.state,ticketId).remaining}]});await send({type:'depart',ticketId});await send({type:'close',actualCash:r.liveScope.todayReport.expectedCash});
 assert.deepEqual((await readConfigRule(db,owner,id,{section:'menuPriceHistory',recordId:'highball',versionId:legacy.id,revision:r.revision})).value,legacy);
 if(process.env.NP_POS_TEST_V15_RULE_RESTORE==='1'){
  const restored=await restoreFixture(t,db,id,{withSqlite:true,maxTicks:3500}),recovered=await readState(restored.db,owner,id,undefined,{liveScope:true});
  assert.deepEqual((await readConfigRule(restored.db,owner,id,{section:'menuPriceHistory',recordId:'highball',versionId:legacy.id,revision:recovered.revision})).value,legacy);
  assert.equal(restored.sqlite.prepare('SELECT COUNT(*) n FROM np_config_rule_versions WHERE store_id=?').get(id).n,r.storage.configRuleVersionCount);
 }
 t.diagnostic(JSON.stringify({ruleBytes:usage.configRuleBytes,liveBytes:usage.liveBytes,versionCount:usage.configRuleVersionCount,timing,wire}));
});

test('V15 migrates a large V14 price journal without rewriting versions',{skip:process.env.NP_POS_TEST_V15_MIGRATION_D1!=='1'},async t=>{
 const {state:fixture,history}=v15RuleFixture(210),{db}=await capacityProxy(t),id=(await createStore(db,owner,'V14からV15へ既存料金台帳移行')).store.id;
 const storage=await seedDenseV3(db,id,fixture,v15SeedModes),usage=storeStorageUsage(storage);assert.ok(usage.configRuleBytes>12*1024*1024&&usage.configRuleBytes<16*1024*1024);
 const check=await inspectClosedHistory(db,owner,id);assert.equal(check.configRuleScopeEligible,true);
 const start=performance.now(),r=await compactConfigRuleScope(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:check.revision,reason:'適用日別に移行'});
 assert.equal(r.storage.configRuleBytes,usage.configRuleBytes);assert.equal(r.storage.configRuleVersionCount,usage.configRuleVersionCount);assert.ok(verifiedLiveScope(r));
 const actual=(await readConfigRule(db,owner,id,{section:'menuPriceHistory',recordId:'highball',versionId:history[0].id,revision:r.revision})).value;assert.deepEqual(actual,history[0]);
 t.diagnostic(JSON.stringify({ruleBytes:usage.configRuleBytes,versionCount:usage.configRuleVersionCount,ms:Math.round(performance.now()-start)}));
});

test('V15 scheduled automatic extension uses the active price without loading old rule versions',async t=>{
 const fixture=v15RuleFixture(),now=Date.now(),{sqlite,db}=memoryDatabase(t),id=(await createStore(db,owner,'V15自動延長と料金版')).store.id;
 const actor={id:owner.uid,label:owner.email,role:'admin'};
 let state=apply(fixture.state,{type:'saveMenuPrice',menuId:'extend30',price:2400,effectiveFrom:fixture.tomorrow,reason:'自動延長の新料金'},now+10,actor);
 const version=state.menuPriceHistory.find(row=>row.menuId==='extend30').versions.at(-1);
 state.autoExtensionSettings={enabled:true,menuId:'extend30',effectiveAt:now-7200000};
 await seedDenseV3(db,id,state,{...v15SeedModes,targetedConfigRules:true});
 let r=await readState(db,owner,id,undefined,{liveScope:true});
 const send=async command=>r=await applyCommand(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:r.revision,historyRevision:r.historyRevision,liveScope:true,command});
 await send({type:'open',date:fixture.tomorrow,openingCash:10000});
 await send({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});
 const before=sqlite.prepare('SELECT COUNT(*) n FROM np_config_rule_versions WHERE store_id=?').get(id).n;
 await runScheduledAutoExtensions(db,{now:r.state.tickets[0].endsAt+1000,limit:12});
 r=await readState(db,owner,id,undefined,{liveScope:true});assert.ok(r.liveScope.omittedFields.includes('settings.rule-history'));
 const extension=r.state.tickets[0].lines.find(line=>line.menuId==='extend30');assert.ok(extension);assert.equal(extension.price,2400);assert.equal(extension.menuPriceBasis.versionId,version.id);
 assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM np_config_rule_versions WHERE store_id=?').get(id).n,before);
});

test('V15 creates previously absent rule sections and preserves frozen earlier order prices',async t=>{
 const {state:fixture,tomorrow,later}=v15RuleFixture(),{db}=memoryDatabase(t),id=(await createStore(db,owner,'V15新設定と確定明細')).store.id;
 delete fixture.castRateHistory;delete fixture.calculationRuleHistory;delete fixture.calculationSettings;
 await seedDenseV3(db,id,fixture,{...v15SeedModes,targetedConfigRules:true});
 let r=await readState(db,owner,id,undefined,{liveScope:true});
 const send=async command=>r=await applyCommand(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:r.revision,historyRevision:r.historyRevision,liveScope:true,command});
 await send({type:'saveCastRateSchedule',castId:'cast1',override:{fixed:550},effectiveFrom:tomorrow,reason:'初めての個別歩合'});
 await send({type:'saveCalculationSettings',effectiveFrom:tomorrow,settings:{...getCalculationSettings(r.state),serviceRateBps:600},reason:'初めての計算設定予約'});
 await send({type:'open',date:later,openingCash:10000});
 assert.equal(r.state.cast.find(row=>row.id==='cast1').commissionOverride.fixed,550);assert.equal(getCalculationSettings(r.state).serviceRateBps,600);
 await send({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});const ticketId=r.state.tickets[0].id;
 const order=price=>({type:'order',ticketId,items:[{menuId:'highball',quantity:1,castIds:['cast1'],optionSelections:[{groupId:'z-group',choiceId:'z-choice'}],expectedUnitPrice:price}]});
 await send(order(1950));const prior=r.state.tickets[0].lines.at(-1);
 await send({type:'saveMenuPrice',menuId:'highball',price:2000,effectiveFrom:later,reason:'営業中の新規注文料金変更'});
 await send(order(2150));
 const lines=r.state.tickets[0].lines.filter(line=>line.menuId==='highball');
 assert.equal(lines.length,2);assert.deepEqual(lines[0],prior);assert.equal(lines[1].price,2150);assert.notEqual(lines[0].menuPriceBasis.versionId,lines[1].menuPriceBasis.versionId);
});

const v16Profile='role-2a9e1b91-cb2d-46e3-8baa-396ebba92402';
function v16Fixture(){
 const {state:fixture,tomorrow}=v14RuleFixture();
 fixture.controls={managerDiscountRateBps:1000,castDutyMode:'all',legacyRemark:{memo:'既存店舗の追加設定'}};
 fixture.rolePolicy={manager:{label:'マネージャー',disabled:['reports']},custom:{[v16Profile]:{label:'入庫担当',base:'manager',allowed:['inventory','editInventory']}}};
 fixture.stock.find(s=>s.id==='soda').legacyNote={memo:'既存品目の追加情報'};
 const item=fixture.stock.find(s=>s.id==='soda');item.minimum=2.125;item.maximum=100.25;item.defaultUnitCost=42.123456;
 return {fixture,tomorrow};
}
test('V16 owner-only migration separates stock valuation, role grants and common settings without changing existing values',async t=>{
 const {fixture}=v16Fixture(),{sqlite,db}=memoryDatabase(t),id=(await createStore(db,owner,'V16保存方式移行')).store.id;
 await seedDenseV3(db,id,fixture,{...v15SeedModes,targetedConfigRules:true});
 const before=await readState(db,owner,id),check=await inspectClosedHistory(db,owner,id);assert.equal(check.masterIntegrityEligible,true);
 await inviteMember(db,owner,id,staff.email,'admin');await listStores(db,staff);
 const input={operationId:crypto.randomUUID(),expectedRevision:check.revision,reason:'在庫と役職・共通設定を独立保存'};
 await assert.rejects(compactMasterIntegrity(db,staff,id,input),{code:'forbidden'});
 const r=await compactMasterIntegrity(db,owner,id,input);assert.equal(r.storage.masterIntegrityMode,true);assert.equal((await compactMasterIntegrity(db,owner,id,input)).revision,r.revision);
 assert.deepEqual((await readState(db,owner,id)).state,before.state);
 const stock=fixture.stock.find(s=>s.id==='soda'),row=sqlite.prepare("SELECT * FROM np_master_stock_values WHERE store_id=? AND record_id='soda'").get(id);
 assert.equal(row.quantity_micros,String(stock.quantity*1000000));assert.equal(row.minimum_micros,'2125000');assert.equal(row.maximum_micros,'100250000');assert.equal(row.default_unit_cost_micros,'42123456');
 const details=JSON.parse(sqlite.prepare("SELECT detail_json FROM np_master_catalog WHERE store_id=? AND section='stock' AND record_id='soda'").get(id).detail_json);
 for(const key of ['quantity','minimum','maximum','unitCost','defaultUnitCost','value','legacyNote'])assert.equal(Object.hasOwn(details,key),false);
 assert.deepEqual(JSON.parse(sqlite.prepare("SELECT payload FROM np_inventory_items WHERE store_id=? AND stock_id='soda'").get(id).payload),{id:'soda'});
 assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM np_store_role_policy_roles WHERE store_id=?').get(id).n,2);
 assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM np_store_role_policy_permissions WHERE store_id=? AND role_id=?').get(id,v16Profile).n,2);
 assert.deepEqual((await readStoreConfig(db,owner,id,{section:'rolePolicy',field:v16Profile,revision:r.revision})).value,fixture.rolePolicy.custom[v16Profile]);
 assert.deepEqual((await readStoreConfig(db,owner,id,{section:'controls',field:'legacyRemark',revision:r.revision})).value,fixture.controls.legacyRemark);
 assert.deepEqual((await readCatalogMaster(db,owner,id,{section:'stock',recordId:'soda',revision:r.revision})).value,stock);
 const restored=await restoreFixture(t,db,id,{withSqlite:true,maxTicks:1600});assert.deepEqual((await readState(restored.db,owner,id)).state,before.state);
});

function v16LargeFixture(count=310){
 const {fixture,tomorrow}=v16Fixture(),extra='合'.repeat(20000);
 for(let i=0;i<count;i++){
  fixture.cast.push({id:'v16-active-cast-'+i,name:'合成キャスト'+i,initials:'合',color:'rose',enabled:true,legacyExtension:{description:extra}});
  fixture.controls['legacyField'+i]={description:extra};
 }
 fixture.stock.find(s=>s.id==='soda').legacyNote={description:extra};
 return {fixture,tomorrow};
}
test('V16 real local D1 active masters and common configuration cross both former sixteen MiB limits with exact stock, role and backup', {skip:process.env.NP_POS_TEST_V16_MASTER_D1!=='1'},async t=>{
 const {fixture,tomorrow}=v16LargeFixture(),{proxy,db}=await capacityProxy(t),id=(await createStore(db,owner,'V16大容量有効マスターと設定')).store.id;
 const storage=await seedDenseV3(db,id,fixture,{...v15SeedModes,targetedConfigRules:true,masterIntegrityMode:true}),usage=storeStorageUsage(storage);
 assert.ok(usage.masterActiveBytes>maxStoreSnapshotBytes&&usage.storeConfigBytes>maxStoreSnapshotBytes);
 assert.equal(usage.masterActiveMaxBytes,128*1024*1024);assert.equal(usage.storeConfigMaxBytes,128*1024*1024);
 assert.ok(usage.masterActiveWorkspaceBytes<100000&&usage.storeConfigWorkspaceBytes<10000&&usage.bytes>maxFullStateBytes);
 const url='http://localhost/?'+new URLSearchParams({storeId:id,liveScope:'1'}),timing={},wire={};
 const call=async(url,opts,key)=>{const start=performance.now(),res=await proxy.dispatchFetch(url,opts),body=await res.text();assert.equal(res.ok,true,body.slice(0,1000));timing[key]=Math.round(performance.now()-start);wire[key]=Buffer.byteLength(body);return JSON.parse(body);};
 let r=await call(url,{},'floor');assert.ok(verifiedLiveScope(r));assert.equal(storageUsageModel(r.storage)?.masterIntegrityMode,true);
 assert.ok(r.liveScope.omittedFields.includes('masters.active-extra')&&r.liveScope.omittedFields.includes('settings.legacy-details'));
 assert.equal(r.state.cast.length,fixture.cast.length);assert.ok(r.state.cast.every(c=>!c.legacyExtension));assert.equal(Object.hasOwn(r.state.controls,'legacyField0'),false);assert.ok(wire.floor<256*1024);
 const cast=fixture.cast.at(-1);assert.deepEqual((await readCatalogMaster(db,owner,id,{section:'cast',recordId:cast.id,revision:r.revision})).value,cast);
 const legacy=fixture.controls.legacyField0;assert.deepEqual((await readStoreConfig(db,owner,id,{section:'controls',field:'legacyField0',revision:r.revision})).value,legacy);
 const send=async command=>r=await call(url,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({command,operationId:crypto.randomUUID(),expectedRevision:r.revision,historyRevision:r.historyRevision,liveScope:true})},command.type);
 assert.ok(r.liveScope.commands.includes('saveControls')&&r.liveScope.commands.includes('saveRolePolicy'));
 await send({type:'saveControls',managerDiscountRateBps:1500});assert.equal(r.state.controls.managerDiscountRateBps,1500);
 await send({type:'saveRolePolicy',policy:{manager:{label:'限定担当',disabled:['reports','inventory']},custom:{[v16Profile]:{label:'入庫担当',base:'manager',allowed:['inventory']}}}});
 assert.equal(r.state.rolePolicy.manager.label,'限定担当');assert.deepEqual(r.state.rolePolicy.custom[v16Profile].allowed,['inventory']);
 await send({type:'open',date:tomorrow,openingCash:10000});await send({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});const ticketId=r.state.tickets[0].id,soda=r.state.stock.find(s=>s.id==='soda').quantity;
 await send({type:'order',ticketId,items:[{menuId:'highball',quantity:1,castIds:['cast1'],optionSelections:[{groupId:'z-group',choiceId:'z-choice'}],expectedUnitPrice:1950}]});
 assert.equal(r.state.stock.find(s=>s.id==='soda').quantity,soda-0.3);
 await send({type:'stockAdjust',stockId:'soda',quantity:0.123456,reason:'小数在庫の補充'});
 const stock=r.state.stock.find(s=>s.id==='soda'),target=(await readCatalogMaster(db,owner,id,{section:'stock',recordId:'soda',revision:r.revision})).value;
 assert.equal(stock.quantity,Math.round((soda-0.3+0.123456)*1e6)/1e6);assert.deepEqual(target.legacyNote,fixture.stock.find(s=>s.id==='soda').legacyNote);
 assert.deepEqual((await readStoreConfig(db,owner,id,{section:'controls',field:'legacyField0',revision:r.revision})).value,legacy);
 await send({type:'settle',ticketId,payments:[{method:'cash',amount:quote(r.state,ticketId).remaining}]});await send({type:'depart',ticketId});await send({type:'close',actualCash:r.liveScope.todayReport.expectedCash});
 if(process.env.NP_POS_TEST_V16_MASTER_RESTORE==='1'){
  const restored=await restoreFixture(t,db,id,{withSqlite:true,maxTicks:6000}),recovered=await readState(restored.db,owner,id,undefined,{liveScope:true});assert.ok(verifiedLiveScope(recovered));
  assert.deepEqual((await readCatalogMaster(restored.db,owner,id,{section:'stock',recordId:'soda',revision:recovered.revision})).value,target);
  assert.deepEqual((await readStoreConfig(restored.db,owner,id,{section:'controls',field:'legacyField0',revision:recovered.revision})).value,legacy);
  assert.deepEqual(recovered.state.rolePolicy,r.state.rolePolicy);
 }
 t.diagnostic(JSON.stringify({activeMasterBytes:usage.masterActiveBytes,masterWorkspace:usage.masterActiveWorkspaceBytes,settingBytes:usage.storeConfigBytes,settingWorkspace:usage.storeConfigWorkspaceBytes,liveBytes:usage.liveBytes,timing,wire}));
});

test('V16 normalized role grants enforce membership and preserve references on edits',async t=>{
 const {fixture}=v16Fixture(),{sqlite,db}=memoryDatabase(t),id=(await createStore(db,owner,'V16カスタム権限')).store.id,helper={uid:'v16-inventory-helper',email:'v16-helper@example.test'};
 await seedDenseV3(db,id,fixture,{...v15SeedModes,targetedConfigRules:true,masterIntegrityMode:true});
 await inviteMember(db,owner,id,helper.email,v16Profile);await listStores(db,helper);
 let r=await readState(db,owner,id);const before=await readState(db,helper,id);
 assert.equal(before.profileId,v16Profile);
 const send=async (actor,command)=>{const current=await readState(db,actor,id);return applyCommand(db,actor,id,{operationId:crypto.randomUUID(),expectedRevision:current.revision,command});};
 await assert.rejects(readStoreConfig(db,helper,id,{section:'rolePolicy',revision:before.revision}),{code:'forbidden'});
 await send(helper,{type:'stockAdjust',stockId:'soda',quantity:0.125,reason:'権限で許可された入庫'});
 await assert.rejects(send(owner,{type:'saveRolePolicy',policy:{manager:{label:'マネージャー',disabled:['reports']}}}),{code:'role-in-use'});
 r=await send(owner,{type:'saveRolePolicy',policy:{manager:{label:'マネージャー',disabled:['reports']},custom:{[v16Profile]:{label:'閲覧担当',base:'manager',allowed:['inventory']}}}});
 assert.deepEqual((await readStoreConfig(db,owner,id,{section:'rolePolicy',field:v16Profile,revision:r.revision})).value,{label:'閲覧担当',base:'manager',allowed:['inventory']});
 await assert.rejects(send(helper,{type:'stockAdjust',stockId:'soda',quantity:1,reason:'変更後は閲覧のみ'}),{code:'forbidden'});
 assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM np_store_role_policy_permissions WHERE store_id=? AND role_id=?').get(id,v16Profile).n,1);
});
test('V16 migrates V15 active master and common setting boundaries independently without data loss',{skip:process.env.NP_POS_TEST_V16_MIGRATION_D1!=='1'},async t=>{
 for(const kind of ['master','settings']){
  const {fixture}=v16LargeFixture(210);if(kind==='master'){for(const k of Object.keys(fixture.controls))if(k.startsWith('legacyField'))delete fixture.controls[k];}
  else fixture.cast=fixture.cast.filter(c=>!c.legacyExtension);
  const {db}=await capacityProxy(t),id=(await createStore(db,owner,'V15からV16 '+kind)).store.id;
  const storage=await seedDenseV3(db,id,fixture,{...v15SeedModes,targetedConfigRules:true}),usage=storeStorageUsage(storage);
  const bytes=kind==='master'?usage.masterActiveBytes:usage.liveBytes;assert.ok(bytes>12*1024*1024&&bytes<16*1024*1024);
  const check=await inspectClosedHistory(db,owner,id);assert.equal(check.masterIntegrityEligible,true);const start=performance.now();
  const r=await compactMasterIntegrity(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:check.revision,reason:'V16分離'});
  assert.ok(verifiedLiveScope(r));assert.equal(r.storage.masterIntegrityMode,true);
  if(kind==='master'){
   const cast=fixture.cast.at(-1);assert.deepEqual((await readCatalogMaster(db,owner,id,{section:'cast',recordId:cast.id,revision:r.revision})).value,cast);
   assert.equal(r.storage.masterActiveBytes,usage.masterActiveBytes);
  }else{assert.deepEqual((await readStoreConfig(db,owner,id,{section:'controls',field:'legacyField0',revision:r.revision})).value,fixture.controls.legacyField0);assert.ok(r.storage.liveBytes<10000);}
  t.diagnostic(JSON.stringify({kind,oldBytes:bytes,newActiveBytes:r.storage.masterActiveBytes,newSettingBytes:r.storage.storeConfigBytes,newLiveBytes:r.storage.liveBytes,ms:Math.round(performance.now()-start)}));
 }
});

test('V16 scheduled extensions keep current stock and role settings under the new format',async t=>{
 const {fixture,tomorrow}=v16Fixture(),now=Date.now(),{db}=memoryDatabase(t),id=(await createStore(db,owner,'V16自動延長')).store.id;
 fixture.autoExtensionSettings={enabled:true,menuId:'extend30',effectiveAt:now-7200000};
 await seedDenseV3(db,id,fixture,{...v15SeedModes,targetedConfigRules:true,masterIntegrityMode:true});
 let r=await readState(db,owner,id);const send=async command=>r=await applyCommand(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:r.revision,historyRevision:r.historyRevision,liveScope:r.liveScope!=null,command});
 await send({type:'open',date:tomorrow,openingCash:10000});await send({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});
 await runScheduledAutoExtensions(db,{now:r.state.tickets[0].endsAt+1000,limit:12});
 r=await readState(db,owner,id);assert.ok(r.state.tickets[0].lines.some(line=>line.menuId==='extend30'));assert.deepEqual(r.state.rolePolicy,fixture.rolePolicy);
});

test('V17 migration preserves exact historical movement and composite setting values, writes and independently restores',async t=>{
 const {fixture,tomorrow}=v16Fixture(),{sqlite,db}=memoryDatabase(t),id=(await createStore(db,owner,'V17正規化')).store.id;
 fixture.controls.legacyRemark={memo:'既存店舗の追加設定',items:[{k:'文字',v:0.123456789012345,'引用符"':1,'点.と\\':true},false,null,[],{}]};
 fixture.movements=[{id:'v17-history',stockId:'soda',date:fixture.day.date,at:123456789,kind:'adjust',quantity:1.125,unitCost:42.123456,valueChange:47.388888,cost:47.388888,ticketId:null,reason:'旧履歴',cashMovementId:'v17-linked',legacy:{memo:'過去の設定',fields:[null,true,0.00000001,{'記号"':false}]}}];
 await seedDenseV3(db,id,fixture,{...v15SeedModes,targetedConfigRules:true,masterIntegrityMode:true});
 const before=await readState(db,owner,id),check=await inspectClosedHistory(db,owner,id);assert.equal(check.deepRelationsEligible,true);
 await inviteMember(db,owner,id,staff.email,'admin');await listStores(db,staff);
 const input={operationId:crypto.randomUUID(),expectedRevision:check.revision,reason:'V17保存方式'};
 await assert.rejects(compactDeepRelations(db,staff,id,input),{code:'forbidden'});
 let r=await compactDeepRelations(db,owner,id,input);assert.equal(r.storage.deepRelationsMode,true);assert.equal(storageUsageModel(r.storage)?.deepRelationsMode,true);assert.equal(r.storage.focusedTicketMaxBytes,16*1024*1024);
 assert.deepEqual((await readState(db,owner,id)).state,before.state);assert.equal((await compactDeepRelations(db,owner,id,input)).revision,r.revision);
 const header=JSON.parse(sqlite.prepare("SELECT payload FROM np_inventory_movements WHERE store_id=? AND movement_id='v17-history'").get(id).payload);assert.equal(header.npRelation,'NP-MOVE-V17');
 const rows=sqlite.prepare("SELECT field_name,value_text FROM np_inventory_movement_attributes WHERE store_id=? AND movement_id='v17-history'").all(id);assert.ok(rows.some(x=>x.field_name==='reason'));assert.ok(!rows.some(x=>x.field_name==='quantity'));assert.equal(rows.find(x=>x.field_name==='legacy').value_text,'{}');assert.ok(sqlite.prepare('SELECT COUNT(*) n FROM np_inventory_movement_nodes WHERE store_id=?').get(id).n>4);
 assert.equal(sqlite.prepare("SELECT value_text FROM np_store_setting_fields WHERE store_id=? AND section='controls' AND field_name='legacyRemark'").get(id).value_text,'{}');
 assert.ok(sqlite.prepare('SELECT COUNT(*) n FROM np_store_setting_nodes WHERE store_id=?').get(id).n>8);
 const lookup=await readStoreConfig(db,owner,id,{section:'controls',field:'legacyRemark',revision:r.revision});assert.deepEqual(lookup.value,fixture.controls.legacyRemark);
 assert.deepEqual((await readInventoryLedger(db,owner,id,{stockId:'soda'})).records[0].movement,fixture.movements[0]);
 const restored=await restoreFixture(t,db,id,{withSqlite:true,maxTicks:1600});assert.deepEqual((await readState(restored.db,owner,id)).state,before.state);
 await assert.rejects(requireUnlinkedInventoryCash(db,id,r,'v17-linked'),{code:'inventory-cash-linked'});
 await requireUnlinkedInventoryCash(db,id,r,'v17-unlinked');
 // A missing dependent node is not interpreted as an empty configuration.
 sqlite.prepare("DELETE FROM np_store_setting_nodes WHERE store_id=? AND section='controls' AND property_key='memo'").run(id);
 await assert.rejects(readStoreConfig(db,owner,id,{section:'controls',field:'legacyRemark',revision:r.revision}),{code:'store-setting-nodes-incomplete'});
});

test('V17 real local D1 migrates over 16 MiB historical movements and nested settings with scoped operations',{skip:process.env.NP_POS_TEST_V17_D1!=='1'},async t=>{
 const {fixture,tomorrow}=v16Fixture(),extra='合'.repeat(20000),{proxy,db}=await capacityProxy(t),id=(await createStore(db,owner,'V17分離大容量')).store.id;
 fixture.movements=Array.from({length:310},(_,i)=>({id:'v17-synthetic-'+i,stockId:'soda',date:fixture.day.date,at:Date.now()-i,kind:'adjust',quantity:0,unitCost:42.123456,valueChange:0,cost:0,reason:'旧記録',legacy:{description:extra}}));
 for(let i=0;i<310;i++)fixture.controls['legacyField'+i]={description:extra,parts:[{value:1.125},true,[]]};
 const seeded=await seedDenseV3(db,id,fixture,{...v15SeedModes,targetedConfigRules:true,masterIntegrityMode:true}),usage=storeStorageUsage(seeded);
 assert.ok(usage.inventoryBytes>maxStoreSnapshotBytes&&usage.storeConfigBytes>maxStoreSnapshotBytes);
 const start=performance.now(),r0=await compactDeepRelations(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:1,reason:'大容量旧データ移行'}),migrationMs=Math.round(performance.now()-start);
 assert.equal(r0.storage.deepRelationsMode,true);
 const query='http://localhost/?'+new URLSearchParams({storeId:id,liveScope:'1'}),timing={},wire={};
 const call=async(opts,key)=>{const start=performance.now(),res=await proxy.dispatchFetch(query,opts),body=await res.text();assert.equal(res.ok,true,body.slice(0,900));timing[key]=Math.round(performance.now()-start);wire[key]=Buffer.byteLength(body);return JSON.parse(body);};
 let r=await call({},'floor');assert.ok(verifiedLiveScope(r));
 assert.deepEqual((await readStoreConfig(db,owner,id,{section:'controls',field:'legacyField309',revision:r.revision})).value,fixture.controls.legacyField309);
 assert.deepEqual((await readInventoryLedger(db,owner,id,{stockId:'soda',limit:1})).records[0].movement,fixture.movements[0]);
 const n=await db.prepare("SELECT COUNT(*) n FROM np_inventory_movements WHERE store_id=? AND json_extract(payload,'$.npRelation')='NP-MOVE-V17'").bind(id).first();assert.equal(n.n,310);
 const send=async command=>r=await call({method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({command,operationId:crypto.randomUUID(),expectedRevision:r.revision,historyRevision:r.historyRevision,liveScope:true})},command.type);
 await send({type:'saveControls',managerDiscountRateBps:1500});
 const printRules={receipt:{grouping:'product',items:'show',showTender:true,storeCopy:false}};
 // Use the actual settings command twice so nested nodes must replace, not append.
 await send({type:'savePrintSettings',settings:{width:80,storeName:'NP POS試験',address:'',phone:'',registrationNumber:'',showItems:true,autoReceipt:false,documents:printRules}});
 await send({type:'savePrintSettings',settings:{width:58,storeName:'NP POS試験',address:'',phone:'',registrationNumber:'',showItems:true,autoReceipt:false,documents:{receipt:{...printRules.receipt,grouping:'line'}}}});
 assert.deepEqual((await readStoreConfig(db,owner,id,{section:'printSettings',field:'documents',revision:r.revision})).value,{receipt:{...printRules.receipt,grouping:'line'}});
 await send({type:'open',date:tomorrow,openingCash:10000});await send({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});const ticketId=r.state.tickets[0].id;
 await send({type:'order',ticketId,items:[{menuId:'highball',quantity:1,castIds:[],optionSelections:[{groupId:'z-group',choiceId:'z-choice'}],expectedUnitPrice:1950}]});
 await send({type:'stockAdjust',stockId:'soda',quantity:0.123456,reason:'補充'});
 await send({type:'settle',ticketId,payments:[{method:'cash',amount:quote(r.state,ticketId).remaining}]});await send({type:'depart',ticketId});
 await send({type:'seat',tableIds:['a2'],guests:1,setId:'set60'});const voidTicket=r.state.tickets.find(row=>row.status==='open').id,stockBefore=r.state.stock.find(row=>row.id==='soda').quantity;
 await send({type:'order',ticketId:voidTicket,items:[{menuId:'highball',quantity:1,castIds:[],optionSelections:[{groupId:'z-group',choiceId:'z-choice'}],expectedUnitPrice:1950}]});
 await send({type:'void',ticketId:voidTicket,returnStock:true,reason:'在庫返品の検証'});assert.equal(r.state.stock.find(row=>row.id==='soda').quantity,stockBefore);
 await send({type:'close',actualCash:r.liveScope.todayReport.expectedCash});
 assert.deepEqual((await readStoreConfig(db,owner,id,{section:'controls',field:'legacyField309',revision:r.revision})).value,fixture.controls.legacyField309);
 if(process.env.NP_POS_TEST_V17_RESTORE==='1'){
  const restored=await restoreFixture(t,db,id,{withSqlite:true,maxTicks:6000}),recovered=await readState(restored.db,owner,id,undefined,{liveScope:true});assert.ok(verifiedLiveScope(recovered));
  assert.deepEqual((await readStoreConfig(restored.db,owner,id,{section:'controls',field:'legacyField309',revision:recovered.revision})).value,fixture.controls.legacyField309);
  const all=inventoryLedgerSqliteRows(restored.sqlite,id).map(row=>JSON.parse(row.payload));
  assert.deepEqual(all.slice(0,310).reverse(),fixture.movements);
 }
 t.diagnostic(JSON.stringify({inventoryBytes:usage.inventoryBytes,settingBytes:usage.storeConfigBytes,migrationMs,timing,wire}));
});

test('V17 real local D1 processes a selected receipt larger than four MiB without loading other receipts',{skip:process.env.NP_POS_TEST_V17_FOCUS_D1!=='1'},async t=>{
 const fixture=targetedDenseFixture(2,90),{proxy,db}=await capacityProxy(t),id=(await createStore(db,owner,'V17大容量伝票')).store.id;
 if(process.env.NP_POS_TEST_V17_FOCUS_NEAR_LIMIT==='1')for(const line of fixture.tickets[0].lines)line.legacyExtension.description='合'.repeat(50000);
 for(const row of fixture.tickets.slice(1))for(const line of row.lines)delete line.legacyExtension;
 const storage=await seedDenseV3(db,id,fixture,{...v15SeedModes,targetedConfigRules:true,masterIntegrityMode:true,deepRelationsMode:true}),usage=storeStorageUsage(storage);
 const target=fixture.tickets[0],ticketId=target.id,logicalBytes=Buffer.byteLength(JSON.stringify(target));assert.ok(logicalBytes>4*1024*1024);
 const root='http://localhost/?'+new URLSearchParams({storeId:id,liveScope:'1'}),timing={},wire={};
 const call=async(url,opts,key)=>{const start=performance.now(),res=await proxy.dispatchFetch(url,opts),body=await res.text();assert.equal(res.ok,true,body.slice(0,900));timing[key]=Math.round(performance.now()-start);wire[key]=Buffer.byteLength(body);return JSON.parse(body);};
 let r=await call(root,{},'floor');assert.ok(verifiedLiveScope(r));assert.ok(r.state.tickets.every(t=>t.npTargetStub));
 const page=await readOperationalRecords(db,owner,id,{kind:'ticket',id:ticketId,revision:r.revision});
 assert.equal(page.rows.length,1);assert.ok(Buffer.byteLength(JSON.stringify(page))<10000);
 const focused=root+'&focusTicket='+encodeURIComponent(ticketId);r=await call(focused,{},'focus');assert.deepEqual(r.state.tickets.find(t=>t.id===ticketId),target);assert.ok(r.state.tickets.find(t=>t.id!==ticketId).npTargetStub);
 const send=async command=>r=await call(root,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({command,operationId:crypto.randomUUID(),expectedRevision:r.revision,historyRevision:r.historyRevision,liveScope:true})},command.type);
 await send({type:'order',ticketId,items:[{menuId:'highball',quantity:1,castIds:[]}]});
 r=await call(focused,{},'focusAfter');const current=r.state.tickets.find(t=>t.id===ticketId);assert.equal(current.lines.length,target.lines.length+1);assert.deepEqual(current.lines.slice(0,target.lines.length),target.lines);
 await send({type:'settle',ticketId,payments:[{method:'cash',amount:quote(r.state,ticketId).remaining}]});
 await send({type:'depart',ticketId});assert.ok(r.state.tickets.every(t=>t.id!==ticketId));
 t.diagnostic(JSON.stringify({logicalBytes,focusedMaxBytes:usage.focusedTicketMaxBytes,timing,wire}));
});

test('V17 real local D1 crosses former sixteen MiB residual operational workspace with valid print history',{skip:process.env.NP_POS_TEST_V17_WORKSPACE_D1!=='1'},async t=>{
 const {fixture,tomorrow}=v16Fixture(),{proxy,db}=await capacityProxy(t),id=(await createStore(db,owner,'V17営業作業枠')).store.id;
 const ticket=fixture.tickets[0],actor={id:owner.uid,label:'合'.repeat(320),role:'admin'},at=ticket.settledAt??Date.now();
 fixture.printDocuments=Array.from({length:750},(_,i)=>({id:'print-synthetic-'+i,ticketId:ticket.id,ticketNumber:ticket.number,date:fixture.day.date,kind:'receipt',version:'settled:1',number:i+1,at,recipient:'',purpose:'',actor:actor,delivery:{mode:'browser',width:58,events:Array.from({length:16},(_,j)=>({status:j%2?'failed':'unknown',at:at+j,actor,reason:'合'.repeat(160)}))}}));
 const {isValidPrintDocument}=await import('../docs/print-domain.mjs');assert.ok(fixture.printDocuments.every(isValidPrintDocument));
 const seeded=await seedDenseV3(db,id,fixture,{...v15SeedModes,targetedConfigRules:true,masterIntegrityMode:true,deepRelationsMode:true}),usage=storeStorageUsage(seeded);
 assert.ok(usage.liveBytes>maxStoreSnapshotBytes);assert.equal(usage.liveMaxBytes,24*1024*1024);
 const root='http://localhost/?'+new URLSearchParams({storeId:id,liveScope:'1'}),timing={},wire={};
 const call=async(opts,key)=>{const start=performance.now(),res=await proxy.dispatchFetch(root,opts),body=await res.text();assert.equal(res.ok,true,body.slice(0,900));timing[key]=Math.round(performance.now()-start);wire[key]=Buffer.byteLength(body);return JSON.parse(body);};
 let r=await call({},'floor');assert.ok(verifiedLiveScope(r));assert.deepEqual(r.state.printDocuments,fixture.printDocuments);
 const send=async command=>r=await call({method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({command,operationId:crypto.randomUUID(),expectedRevision:r.revision,historyRevision:r.historyRevision,liveScope:true})},command.type);
 await send({type:'open',date:tomorrow,openingCash:10000});await send({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});
 assert.deepEqual(r.state.printDocuments,fixture.printDocuments);
 t.diagnostic(JSON.stringify({liveBytes:usage.liveBytes,liveMaxBytes:usage.liveMaxBytes,timing,wire}));
});

function v18PrintFixture(count=1){
 const {fixture,tomorrow}=v16Fixture(),ticket=fixture.tickets[0],actor={id:owner.uid,label:'合'.repeat(count>1?320:4),role:'admin'},at=ticket.settledAt??Date.now();
 fixture.printDocuments=Array.from({length:count},(_,i)=>({id:'print-synthetic-'+i,ticketId:ticket.id,ticketNumber:ticket.number,date:fixture.day.date,kind:'receipt',version:'settled:1',number:i+1,at,recipient:'',purpose:'',actor:actor,delivery:{mode:'browser',width:58,events:Array.from({length:16},(_,j)=>({status:j%2?'failed':'unknown',at:at+j,actor,reason:'合'.repeat(count>1?160:4)}))}}));
 return {fixture,tomorrow};
}
test('V18 owner migration preserves print evidence, uses typed indexed pages and restores independently',async t=>{
 const {fixture}=v18PrintFixture(),{sqlite,db}=memoryDatabase(t),id=(await createStore(db,owner,'V18印刷台帳')).store.id;
 await seedDenseV3(db,id,fixture,{...v15SeedModes,targetedConfigRules:true,masterIntegrityMode:true,deepRelationsMode:true});
 const check=await inspectClosedHistory(db,owner,id);assert.equal(check.printLedgerEligible,true);
 await inviteMember(db,owner,id,staff.email,'admin');await listStores(db,staff);
 const input={operationId:crypto.randomUUID(),expectedRevision:check.revision,reason:'V18独立台帳'};
 await assert.rejects(compactPrintLedger(db,staff,id,input),{code:'forbidden'});
 const before=await readState(db,owner,id),r=await compactPrintLedger(db,owner,id,input);
 assert.equal(r.storage.printLedgerMode,true);assert.equal(storageUsageModel(r.storage)?.printLedgerMode,true);assert.equal(r.storage.printCount,1);assert.deepEqual((await readState(db,owner,id)).state,before.state);
 assert.equal((await compactPrintLedger(db,owner,id,input)).revision,r.revision);
 const page=await readPrintHistory(db,owner,id,{revision:r.revision,date:fixture.day.date,status:'failed',after:0,limit:30});
 assert.deepEqual(page.records,fixture.printDocuments);assert.equal(page.total,1);assert.equal(page.nextAfter,null);
 const helper={uid:'v18-print-staff',email:'v18-print-staff@example.test'};await inviteMember(db,owner,id,helper.email,'staff');await listStores(db,helper);
 const limited=await readPrintHistory(db,helper,id,{revision:r.revision,date:fixture.day.date,limit:30});assert.equal(limited.records.length,1);assert.equal(limited.records[0].actor,undefined);assert.equal(limited.records[0].delivery.events[0].reason,undefined);
 await assert.rejects(readPrintHistory(db,helper,id,{revision:r.revision,date:'2025-01-01',limit:30}),{code:'forbidden'});

 assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM np_state_sections WHERE store_id=? AND section='printDocuments'").get(id).n,0);
 assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM np_print_documents WHERE store_id=?').get(id).n,1);
 assert.ok(sqlite.prepare('SELECT COUNT(*) n FROM np_print_document_nodes WHERE store_id=?').get(id).n>30);
 const manifest=await readRelationalExportManifest(db,owner,id,{revision:r.revision});assert.equal(manifest.tables.find(t=>t.table==='np_print_documents').count,1);
 await assert.rejects(readRelationalExportManifest(db,staff,id,{revision:r.revision}),{code:'export-stale'});
 await assert.rejects(readRelationalExportPage(db,owner,id,{revision:r.revision,table:'np_members'}),{code:'export-query'});
 await assert.rejects(readRelationalExportPage(db,owner,id,{revision:r.revision-1,table:'np_print_documents'}),{code:'export-stale'});
 const text=[];const exportResult=await writeRelationalExport(manifest,q=>readRelationalExportPage(db,owner,id,q),chunk=>text.push(chunk));
 const data=text.join('').trim().split('\n').map(JSON.parse);assert.equal(data.at(-1).type,'complete');assert.equal(data.at(-1).rows,exportResult.rows);
 assert.equal(data.filter(x=>x.table==='np_print_document_nodes').length,manifest.tables.find(t=>t.table==='np_print_document_nodes').count);
 const temporary=await mkdtemp(join(tmpdir(),'np-pos-v18-export-'));t.after(()=>rm(temporary,{recursive:true,force:true}));
 const file=join(temporary,'business.ndjson');await writeFile(file,text.join(''));
 const decoded=await inspectRelationalExport(file);assert.deepEqual(decoded.state,before.state);
 await writeFile(join(temporary,'incomplete.ndjson'),data.slice(0,-1).map(JSON.stringify).join('\n')+'\n');
 await assert.rejects(inspectRelationalExport(join(temporary,'incomplete.ndjson')),/Incomplete or invalid/);

 const restored=await restoreFixture(t,db,id,{withSqlite:true,maxTicks:1600});assert.deepEqual((await readState(restored.db,owner,id)).state,before.state);
});

test('V18 real local D1 isolates 18 MiB print history, pages records and keeps ordinary operations bounded',{skip:process.env.NP_POS_TEST_V18_PRINT_D1!=='1'},async t=>{
 const {fixture,tomorrow}=v18PrintFixture(750),{proxy,db}=await capacityProxy(t),id=(await createStore(db,owner,'V18印刷履歴18MiB')).store.id;
 if(process.env.NP_POS_TEST_V18_EXPORT_D1==='1')fixture.movements=Array.from({length:180},(_,i)=>({id:'export-movement-'+i,stockId:'soda',date:fixture.day.date,at:Date.now()-i,kind:'adjust',quantity:0,unitCost:42.123456,valueChange:0,cost:0,reason:'旧記録',legacy:{description:'合'.repeat(20000)}}));
 const original=await seedDenseV3(db,id,fixture,{...v15SeedModes,targetedConfigRules:true,masterIntegrityMode:true,deepRelationsMode:true}),before=storeStorageUsage(original);
 assert.ok(before.liveBytes>maxStoreSnapshotBytes);
 const begin=performance.now(),m=await compactPrintLedger(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:1,reason:'V18大容量印刷履歴'}),conversion=Math.round(performance.now()-begin);
 assert.equal(m.storage.printLedgerMode,true);assert.equal(m.storage.printCount,750);assert.ok(m.storage.printBytes>maxStoreSnapshotBytes&&m.storage.liveBytes<50000);
 const root='http://localhost/?'+new URLSearchParams({storeId:id,liveScope:'1'}),timing={},wire={};
 const call=async(opts,key)=>{const start=performance.now(),res=await proxy.dispatchFetch(root,opts),body=await res.text();assert.equal(res.ok,true,body.slice(0,900));timing[key]=Math.round(performance.now()-start);wire[key]=Buffer.byteLength(body);return JSON.parse(body);};
 let r=await call({},'floor');assert.ok(r.liveScope&&r.liveScope.omittedFields.includes('printDocuments.history'));assert.deepEqual(r.state.printDocuments,[]);assert.ok(wire.floor<256000);
 const first=await readPrintHistory(db,owner,id,{revision:r.revision,date:fixture.day.date,status:'failed',limit:30});
 assert.equal(first.total,750);assert.ok(first.records.length>0&&first.nextAfter===first.records.length);assert.deepEqual(first.records[0],fixture.printDocuments.at(-1));
 const second=await readPrintHistory(db,owner,id,{revision:r.revision,date:fixture.day.date,status:'failed',after:first.nextAfter,limit:30});assert.equal(second.total,750);assert.equal(new Set([...first.records,...second.records].map(a=>a.id)).size,first.records.length+second.records.length);
 const send=async command=>r=await call({method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({command,operationId:crypto.randomUUID(),expectedRevision:r.revision,historyRevision:r.historyRevision,liveScope:true})},command.type);
 await send({type:'open',date:tomorrow,openingCash:10000});await send({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});const ticketId=r.state.tickets[0].id;
 await send({type:'order',ticketId,items:[{menuId:'highball',quantity:1,castIds:[],optionSelections:[{groupId:'z-group',choiceId:'z-choice'}],expectedUnitPrice:1950}]});
 await send({type:'issuePrintDocument',ticketId,date:tomorrow,kind:'check',transport:'browser',paperWidth:58});
 const created=await readPrintHistory(db,owner,id,{revision:r.revision,date:tomorrow,status:'all',limit:30});assert.equal(created.total,1);assert.equal(created.records[0].number,1);const docId=created.records[0].id;
 await send({type:'recordPrintResult',documentId:docId,date:tomorrow,status:'confirmed',reason:'用紙確認'});
 await send({type:'issuePrintDocument',ticketId,date:tomorrow,kind:'check',transport:'browser',paperWidth:80});
 const now=await readPrintHistory(db,owner,id,{revision:r.revision,date:tomorrow,status:'all',limit:30});assert.equal(now.total,2);assert.equal(now.records[0].number,2);assert.equal(now.records[1].delivery.events[0].status,'confirmed');
 await send({type:'settle',ticketId,payments:[{method:'cash',amount:quote(r.state,ticketId).remaining}]});await send({type:'depart',ticketId});await send({type:'close',actualCash:r.liveScope.todayReport.expectedCash});
 if(process.env.NP_POS_TEST_V18_EXPORT_D1==='1'){
  assert.ok(r.storage.bytes>maxFullStateBytes);
  const manifest=await readRelationalExportManifest(db,owner,id,{revision:r.revision});let exportBytes=0,last='',pages=0,maxPage=0;
  const temporary=await mkdtemp(join(tmpdir(),'np-pos-v18-large-export-'));t.after(()=>rm(temporary,{recursive:true,force:true}));const file=join(temporary,'business.ndjson'),handle=await open(file,'wx');
  const begin=performance.now();let result;
  try{result=await writeRelationalExport(manifest,async q=>{const page=await readRelationalExportPage(db,owner,id,q);pages++;maxPage=Math.max(maxPage,Buffer.byteLength(JSON.stringify(page)));return page;},async chunk=>{exportBytes+=Buffer.byteLength(chunk);last=chunk;await handle.writeFile(chunk);});}finally{await handle.close();}
  assert.ok(exportBytes>maxFullStateBytes);assert.equal(JSON.parse(last).type,'complete');assert.equal(JSON.parse(last).rows,result.rows);assert.ok(maxPage<1024*1024);
  const exportMs=Math.round(performance.now()-begin),decodeBegin=performance.now(),decoded=await inspectRelationalExport(file);assert.equal(decoded.logicalBytes,r.storage.bytes);assert.deepEqual(decoded.state.printDocuments.slice(0,750),fixture.printDocuments);assert.deepEqual(decoded.state.movements.slice(-180),fixture.movements);
  t.diagnostic(JSON.stringify({exportLogicalBytes:r.storage.bytes,exportBytes,pages,rows:result.rows,maxPage,exportMs,localDecodeMs:Math.round(performance.now()-decodeBegin)}));
 }
 const restored=await restoreFixture(t,db,id,{withSqlite:true,maxTicks:6000});
 const all=decodePrintLedger({name:'printDocuments',external:'print-ledger',count:0,reversed:false,recordCount:r.storage.printCount,recordBytes:r.storage.printBytes-r.storage.printCount-1,nodeCount:restored.sqlite.prepare('SELECT SUM(node_count) n FROM np_print_documents WHERE store_id=?').get(id).n,bytes:r.storage.printBytes},printSqliteRows(restored.sqlite,id)).map(x=>x.value);assert.deepEqual(all.slice(0,750),fixture.printDocuments);assert.equal(all.length,752);
 t.diagnostic(JSON.stringify({oldLiveBytes:before.liveBytes,newLiveBytes:m.storage.liveBytes,printBytes:m.storage.printBytes,conversion,timing,wire}));
});

test('V18 real local D1 handles a receipt beyond 16 MiB using projected business fields and preserves every original line',{skip:process.env.NP_POS_TEST_V18_FOCUS_D1!=='1'},async t=>{
 let fixture=targetedDenseFixture(2,90);const targetId=fixture.tickets[0].id;
 fixture=apply(fixture,{type:'order',ticketId:targetId,items:Array.from({length:30},()=>({menuId:'nomination',quantity:1,castIds:['cast1']}))},Date.now());
 for(const line of fixture.tickets[0].lines)line.legacyExtension={description:'合'.repeat(50000)};
 for(const row of fixture.tickets.slice(1))for(const line of row.lines)delete line.legacyExtension;
 const target=fixture.tickets[0],logicalBytes=Buffer.byteLength(JSON.stringify(target));assert.ok(logicalBytes>16*1024*1024);
 const {proxy,db}=await capacityProxy(t),id=(await createStore(db,owner,'V18大容量個別伝票')).store.id;
 const storage=await seedDenseV3(db,id,fixture,{...v15SeedModes,targetedConfigRules:true,masterIntegrityMode:true,deepRelationsMode:true,printLedgerMode:true}),usage=storeStorageUsage(storage);assert.equal(usage.focusedTicketMaxBytes,32*1024*1024);
 const root='http://localhost/?'+new URLSearchParams({storeId:id,liveScope:'1'}),focused=root+'&focusTicket='+encodeURIComponent(targetId),timing={},wire={};
 const call=async(url,opts,key)=>{const start=performance.now(),res=await proxy.dispatchFetch(url,opts),body=await res.text();assert.equal(res.ok,true,body.slice(0,900));timing[key]=Math.round(performance.now()-start);wire[key]=Buffer.byteLength(body);return JSON.parse(body);};
 let r=await call(root,{},'floor');assert.ok(verifiedLiveScope(r));assert.ok(r.state.tickets.every(t=>t.npTargetStub));
 r=await call(focused,{},'focus');assert.ok(verifiedLiveScope(r));assert.ok(r.liveScope.omittedFields.includes('tickets.legacy-details'));assert.ok(wire.focus<256000);
 const projected=structuredClone(target);for(const line of projected.lines)delete line.legacyExtension;
 assert.deepEqual(r.state.tickets.find(t=>t.id===targetId),projected);
 const oldLine=target.lines[0],before=await readOperationalRecords(db,owner,id,{kind:'line',id:oldLine.id,parent:targetId,revision:r.revision});assert.deepEqual(JSON.parse(before.rows[0].record.at(-1)),oldLine);
 const send=async command=>r=await call(root,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({command,operationId:crypto.randomUUID(),expectedRevision:r.revision,historyRevision:r.historyRevision,liveScope:true})},command.type);
 await send({type:'order',ticketId:targetId,items:[{menuId:'highball',quantity:1,castIds:[]}]});
 r=await call(focused,{},'focusAfter');assert.equal(r.state.tickets.find(t=>t.id===targetId).lines.length,target.lines.length+1);assert.ok(wire.order<256000);
 const after=await readOperationalRecords(db,owner,id,{kind:'line',id:oldLine.id,parent:targetId,revision:r.revision});assert.deepEqual(JSON.parse(after.rows[0].record.at(-1)),oldLine);
 await send({type:'settle',ticketId:targetId,payments:[{method:'cash',amount:quote(r.state,targetId).remaining}]});
 const selected=r.state.tickets.find(row=>row.id===targetId);assert.equal(selected.status,'paid');
 await send({type:'depart',ticketId:targetId});assert.ok(r.state.tickets.every(t=>t.id!==targetId));
 const archived=await db.prepare('SELECT line_payload FROM np_open_archive_lines WHERE store_id=? AND line_id=?').bind(id,oldLine.id).first();assert.deepEqual(JSON.parse(archived.line_payload),oldLine);
 timing.largeSettle=timing.settle;timing.largeDepart=timing.depart;wire.largeSettle=wire.settle;wire.largeDepart=wire.depart;const second=fixture.tickets[1].id;const other=root+'&focusTicket='+encodeURIComponent(second);r=await call(other,{},'focusSecond');
 await send({type:'settle',ticketId:second,payments:[{method:'cash',amount:quote(r.state,second).remaining}]});await send({type:'depart',ticketId:second});
 // Preserve separate timing for large receipt settlement and departure.
 await send({type:'close',actualCash:r.liveScope.todayReport.expectedCash});
 const closed=await db.prepare('SELECT line_payload FROM np_closed_ledger_lines WHERE store_id=? AND line_id=?').bind(id,oldLine.id).first();assert.deepEqual(JSON.parse(closed.line_payload),oldLine);

 t.diagnostic(JSON.stringify({logicalBytes,focusWireBytes:wire.focus,oldPayloadBytes:Buffer.byteLength(JSON.stringify(oldLine)),timing,wire}));
});

test('V19 owner migration separates historical line extension trees without altering closed receipt values',async t=>{
 const {fixture}=v16Fixture(),{sqlite,db}=memoryDatabase(t),id=(await createStore(db,owner,'V19過去明細分離')).store.id;
 const line=fixture.tickets[0].lines[0],extension={description:'旧追加項目',details:[{note:'文字"と点.',amount:0.123456789},false,null,[],{}]};
 line.legacyExtension=extension;const closed=fixture.closedDays[0].ticketSnapshots.find(r=>r.id===fixture.tickets[0].id);assert.ok(closed);closed.lines.find(l=>l.id===line.id).legacyExtension=extension;
 await seedDenseV3(db,id,fixture,{...v15SeedModes,targetedConfigRules:true,masterIntegrityMode:true,deepRelationsMode:true,printLedgerMode:true});
 const before=await readState(db,owner,id),check=await inspectClosedHistory(db,owner,id);assert.equal(check.streamedArchiveEligible,true);
 await inviteMember(db,owner,id,staff.email,'admin');await listStores(db,staff);
 const input={operationId:crypto.randomUUID(),expectedRevision:check.revision,reason:'V19旧追加項目分離'};
 await assert.rejects(compactStreamedArchive(db,staff,id,input),{code:'forbidden'});
 const r=await compactStreamedArchive(db,owner,id,input);assert.equal(r.storage.streamedArchiveMode,true);
 assert.equal((await compactStreamedArchive(db,owner,id,input)).revision,r.revision);
 const full=await readState(db,owner,id);assert.deepEqual(full.state,before.state);
 const root=sqlite.prepare("SELECT COUNT(*) n FROM np_closed_ledger_line_extensions WHERE store_id=?").get(id);assert.ok(root.n>=1);
 assert.equal(sqlite.prepare("SELECT json_type(line_payload,'$.legacyExtension') kind FROM np_closed_ledger_lines WHERE store_id=? AND line_id=?").get(id,line.id).kind,null);
 const read=await listClosedLedger(db,owner,id,{date:fixture.day.date,kind:'lines',record:0,revision:r.historyRevision,limit:10});
 assert.deepEqual(read.records.find(x=>x.lineId===line.id).line.legacyExtension,extension);
 const restored=await restoreFixture(t,db,id,{withSqlite:true,maxTicks:1600});assert.deepEqual((await readState(restored.db,owner,id)).state,before.state);
});

test('V20 projected archive copies each extension using a composite line-range index',t=>{
 const {sqlite}=memoryDatabase(t),mock={prepare:sql=>({bind:(...args)=>({sql,args})})};
 const row={id:'receipt-1',ordinal:3,records:[{kind:'line',key:'line-1',ordinal:0,projectedLegacy:true,legacyRange:[2,5],omittedBytes:17,tuple:[null,null,null,null,null,null,null,null,JSON.stringify(['id','legacyExtension'])]}]};
 const statements=writeProjectedArchiveExtensions(mock,'store-1','2026-12-10',row,{lines:[{id:'line-1'}]},'EXISTS(SELECT 1 FROM np_stores s WHERE s.id=? AND s.revision=?)',['store-1',1]);
 assert.equal(statements.length,2);
 const {sql,args}=statements[1],plan=sqlite.prepare('EXPLAIN QUERY PLAN '+sql).all(...args).map(r=>r.detail);
 assert.ok(plan.some(line=>/SEARCH f USING.*ticket_id=\?.*record_key=\?.*ordinal>\?.*ordinal<\?/.test(line)),plan.join(' | '));
});

test('V19 real local D1 edits, corrects, approves refunds and closes a receipt above 32 MiB without hydrating extensions',{skip:process.env.NP_POS_TEST_V19_FOCUS_D1!=='1'&&process.env.NP_POS_TEST_STORAGE_D1!=='1'},async t=>{
 let fixture=targetedDenseFixture(3,90);const targetId=fixture.tickets[0].id;
 for(const n of [100,50])fixture=apply(fixture,{type:'order',ticketId:targetId,items:Array.from({length:n},()=>({menuId:'nomination',quantity:1,castIds:['cast1']}))},Date.now());
 for(const line of fixture.tickets[0].lines)line.legacyExtension={description:'合'.repeat(50000),tags:[true,null,0.123456789]};
 const extensionCount=5;
 for(const [index,line] of fixture.tickets[1].lines.entries()){
  if(index<extensionCount)line.legacyExtension={description:'合'.repeat(50000)};
  else delete line.legacyExtension;
 }
 const cancelId=fixture.tickets[2].id;
 // This receipt fits independently, while the combined active state exceeds
 // the full-read budget. Keep its detailed evidence to exercise cancellation.
 for(const line of fixture.tickets[2].lines)delete line.legacyExtension;
 fixture=apply(fixture,{type:'order',ticketId:cancelId,items:[{menuId:'highball',quantity:1,castIds:[]}]},Date.now());
 const target=fixture.tickets[0],logicalBytes=Buffer.byteLength(JSON.stringify(target));assert.ok(logicalBytes>32*1024*1024);
 const reviewer={uid:'v22-reviewer',email:'v22-reviewer@example.test'};
 const actors=[owner,staff,{uid:'v19-other-staff',email:'v19-other@example.test'},reviewer];
 const {proxy,db}=await capacityProxy(t,actors),id=(await createStore(db,owner,'V19 32MiB超伝票')).store.id;
 const storage=await seedDenseV3(db,id,fixture,{...v15SeedModes,targetedConfigRules:true,masterIntegrityMode:true,deepRelationsMode:true,printLedgerMode:true,streamedArchiveMode:true});assert.ok(storage.streamedArchiveMode);
 for(const actor of actors.slice(1)){await inviteMember(db,owner,id,actor.email,actor===reviewer?'admin':'staff');await listStores(db,actor);}
 const root='http://localhost/?'+new URLSearchParams({storeId:id,liveScope:'1'}),focused=root+'&focusTicket='+encodeURIComponent(targetId),timing={},wire={};
 const call=async(url,opts,key)=>{const start=performance.now(),res=await proxy.dispatchFetch(url,opts),body=await res.text();assert.equal(res.ok,true,body.slice(0,900));timing[key]=Math.round(performance.now()-start);wire[key]=Buffer.byteLength(body);return JSON.parse(body);};
 let r=await call(root,{},'floor');assert.ok(verifiedLiveScope(r));assert.ok(r.state.tickets.every(t=>t.npTargetStub));
 r=await call(focused,{},'focus');assert.ok(r.liveScope.omittedFields.includes('tickets.legacy-details'));assert.ok(wire.focus<256000);
 const targetLine=target.lines[1],cancelLine=target.lines[2],firstLine=target.lines[0];
 const readLine=async lineId=>JSON.parse((await readOperationalRecords(db,owner,id,{kind:'line',id:lineId,parent:targetId,revision:r.revision})).rows[0].record.at(-1));
 assert.deepEqual(await readLine(targetLine.id),targetLine);
 const bodyFor=command=>({method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({command,operationId:crypto.randomUUID(),expectedRevision:r.revision,historyRevision:r.historyRevision,liveScope:true})});
 const send=async(command,actor=0)=>r=await call(actor?root+'&actor='+actor:root,bodyFor(command),command.type);
 await send({type:'serve',ticketId:targetId,lineId:targetLine.id});
 let changed=await readLine(targetLine.id);assert.deepEqual(changed.legacyExtension,targetLine.legacyExtension);assert.ok(changed.providedAt);
 await send({type:'cancelLine',ticketId:targetId,lineId:cancelLine.id,reason:'対象明細取消',returnStock:false});
 const cancelled=await readLine(cancelLine.id);assert.deepEqual(cancelled.legacyExtension,cancelLine.legacyExtension);assert.ok(cancelled.cancelledAt);
 await send({type:'order',ticketId:targetId,items:[{menuId:'highball',quantity:1,castIds:[]}]});
 r=await call(focused,{},'focusAfter');assert.equal(r.state.tickets.find(t=>t.id===targetId).lines.length,target.lines.length+1);
 // Three independent terminals use the same revision and receipt; a successful
 // response is deliberately discarded before retransmitting that operation ID.
 const sameRevision=r.revision,oldHistory=r.historyRevision,stockBefore=r.state.stock.find(v=>v.id==='soda').quantity;
 const payloads=actors.slice(0,3).map(()=>({command:{type:'order',ticketId:targetId,items:[{menuId:'highball',quantity:1,castIds:[]}]},operationId:crypto.randomUUID(),expectedRevision:sameRevision,historyRevision:oldHistory,liveScope:true,allowConcurrentOrder:true}));
 const parallelStart=performance.now();
 const responses=await Promise.all(payloads.map(async (body,i)=>{
  const res=await proxy.dispatchFetch(root+'&actor='+i,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)}),data=await res.text();assert.equal(res.ok,true,data.slice(0,800));return JSON.parse(data);
 }));
 timing.concurrentThree=Math.round(performance.now()-parallelStart);
 r=await call(focused,{},'focusAfterConcurrent');assert.equal(r.revision,sameRevision+3);
 assert.equal(r.state.tickets.find(t=>t.id===targetId).lines.length,target.lines.length+4);
 const stockAfter=r.state.stock.find(v=>v.id==='soda').quantity;assert.ok(stockAfter<stockBefore);
 await call(root+'&actor=1',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payloads[1])},'reconnectRetry');
 r=await call(focused,{},'focusAfterRetry');assert.equal(r.revision,sameRevision+3);assert.equal(r.state.stock.find(v=>v.id==='soda').quantity,stockAfter);
 assert.equal(r.state.tickets.find(t=>t.id===targetId).lines.length,target.lines.length+4);
 if(process.env.NP_POS_TEST_V20_ACTIVE_VIEW==='1'||process.env.NP_POS_TEST_STORAGE_D1==='1'){
  const ids=new Set(),projected=r.state.tickets.find(t=>t.id===targetId).lines;let cursor=null,pages=0,total=0,max=0;
  do{
   const result=await readOperationalRecords(db,owner,id,{kind:'line',parent:targetId,revision:r.revision,after:cursor,limit:20});
   for(const {record} of result.rows){const value=JSON.parse(record.at(-1));assert.equal(ids.has(value.id),false);ids.add(value.id);total+=Buffer.byteLength(JSON.stringify(value));if(target.lines.some(l=>l.id===value.id))assert.deepEqual(value.legacyExtension,target.lines.find(l=>l.id===value.id).legacyExtension);}
   max=Math.max(max,Buffer.byteLength(JSON.stringify(result)));pages++;cursor=result.next;
  }while(cursor!==null);
  assert.deepEqual([...ids],projected.map(l=>l.id));assert.ok(total>32*1024*1024);assert.ok(max<600000);
  t.diagnostic(JSON.stringify({activeViewRows:ids.size,activeViewBytes:total,activeViewMax:max,activeViewPages:pages}));
 }
 await send({type:'settle',ticketId:targetId,payments:[{method:'cash',amount:quote(r.state,targetId).remaining}]});
 const paid=r.state.tickets.find(row=>row.id===targetId);
 const paidReport=r.liveScope.todayReport;
 assert.ok(verifiedLiveScope(r));
 const amount=paid.payments[0].amount;
 await send({type:'correctSettledTicketPayments',ticketId:targetId,payments:[{method:'card',amount}],reason:'決済種別をカードへ訂正'});
 assert.equal(r.liveScope.todayReport.sales,paidReport.sales);
 assert.equal(r.liveScope.todayReport.expectedCash,paidReport.expectedCash-amount);
 await send({type:'correctSettledTicketPayments',ticketId:targetId,payments:[{method:'cash',amount}],reason:'レジ現金へ訂正'});
 assert.equal(r.liveScope.todayReport.expectedCash,paidReport.expectedCash);
 const edit={lineId:targetLine.id,quantity:1,price:targetLine.price-100,castIds:targetLine.castIds,discount:paid.discount};
 const pricePreview=previewSettledContents(r.state,paid,edit);
 await send({type:'correctSettledContents',ticketId:targetId,...edit,adjustmentMethod:'cash',reason:'会計済み明細の単価を訂正',expectedTotal:pricePreview.totals.total});
 assert.equal(r.liveScope.todayReport.sales,paidReport.sales+pricePreview.change);
 assert.equal(r.liveScope.todayReport.expectedCash,paidReport.expectedCash+pricePreview.change);
 const corrected=await readLine(targetLine.id);
 assert.equal(corrected.price,edit.price);
 assert.deepEqual(corrected.legacyExtension,targetLine.legacyExtension);
 const beforeRefund=r.liveScope.todayReport;
 const correctedTicket=r.state.tickets.find(row=>row.id===targetId);
 const refundLine=correctedTicket.lines.find(row=>row.menuId==='highball'&&row.cancelledAt==null);
 const plan=previewPartialRefund(r.state,correctedTicket,refundLine.id,Date.now(),1);
 const sodaBeforeRefund=r.state.stock.find(row=>row.id==='soda').quantity;
 const refund={type:'refundSettledLine',ticketId:targetId,lineId:refundLine.id,refundQuantity:1,expectedQuantity:1,expectedRevision:correctedTicket.settlementRevision??0,expectedPaymentsCorrectedAt:correctedTicket.paymentsCorrectedAt??0,method:'cash',expectedAmount:plan.amount,expectedTotal:plan.totals.total,reason:'明細単位の実返金'};
 const projectedCancel={type:'cancelSettlement',ticketId:targetId,mode:'accountingCorrection',reason:'原本の保護を確認'};
 const blockedCancel=await proxy.dispatchFetch(root,bodyFor(projectedCancel));
 assert.equal((await blockedCancel.json()).code,'live-scope-settlement');
 await send({type:'enableRefundApproval',reason:'二者承認を検証'});
 const denied=await proxy.dispatchFetch(root+'&actor=1',bodyFor(refund));
 assert.equal((await denied.json()).code,'forbidden');
 const bypass=await proxy.dispatchFetch(root,bodyFor(refund));
 assert.equal((await bypass.json()).code,'live-scope-settlement');
 await send({type:'requestRefundApproval',refundAction:refund});
 assert.equal(r.liveScope.todayReport.sales,beforeRefund.sales);
 assert.equal(r.state.stock.find(row=>row.id==='soda').quantity,sodaBeforeRefund);
 const approvalId=r.state.refundApproval.entries[0].id;
 const review={type:'reviewRefundApproval',approvalId,decision:'approve',reason:'別の管理者が証跡を照合'};
 const selfApprove=await proxy.dispatchFetch(root,bodyFor(review));
 assert.match((await selfApprove.json()).message,/異なる/);
 await send(review,3);
 const staleExecution=bodyFor({type:'executeRefundApproval',approvalId,reason:'資金を照合',confirmExternal:true});
 await send({type:'saveTicketNote',ticketId:cancelId,note:'無関係の伝票を別端末で更新'});
 const stale=await proxy.dispatchFetch(root,staleExecution);
 assert.equal((await stale.json()).code,'revision-conflict');
 const refundBody=bodyFor({type:'executeRefundApproval',approvalId,reason:'実返金の資金移動を照合',confirmExternal:true});
 r=await call(root,refundBody,'refund');
 assert.ok(verifiedLiveScope(r));
 assert.equal(r.liveScope.todayReport.sales,beforeRefund.sales-plan.amount);
 assert.equal(r.liveScope.todayReport.expectedCash,beforeRefund.expectedCash-plan.amount);
 assert.equal(r.state.partialRefunds.length,1);
 assert.equal(r.state.stock.find(row=>row.id==='soda').quantity,sodaBeforeRefund+refundLine.stockUses.find(row=>row.stockId==='soda').quantity);
 const refundRevision=r.revision,storedRefund=structuredClone(r.state.partialRefunds[0]);
 const refundQuery={kind:'partial-refund',start:fixture.day.date,end:fixture.day.date,revision:refundRevision};
 const entries=await readOperationalRecords(db,owner,id,{...refundQuery,parent:targetId});
 assert.deepEqual(entries.rows.map(row=>JSON.parse(row.record.at(-1))),[storedRefund]);
 assert.equal(entries.rows[0].record[8],plan.amount);
 assert.deepEqual((await readOperationalRecords(db,owner,id,{...refundQuery,parent:cancelId})).rows,[]);
 assert.deepEqual((await readOperationalRecords(db,owner,id,{kind:'partial-refund',id:storedRefund.id,revision:refundRevision})).rows,entries.rows);
 await assert.rejects(readOperationalRecords(db,staff,id,refundQuery),{code:'forbidden'});
 r=await call(root,refundBody,'retryRefund');
 assert.equal(r.revision,refundRevision);
 assert.equal(r.state.partialRefunds.length,1);
 assert.deepEqual(r.state.refundApproval.entries[0].history.map(row=>row.actor.id),[owner.uid,reviewer.uid,owner.uid]);
 r=await call(root+'&focusTicket='+encodeURIComponent(cancelId),{},'focusCancellation');
 await send({type:'settle',ticketId:cancelId,payments:[{method:'cash',amount:quote(r.state,cancelId).remaining}]});
 const cancellationTicket=r.state.tickets.find(row=>row.id===cancelId);
 const cancelBefore=r.liveScope.todayReport,stockBeforeCancellation=r.state.stock.find(row=>row.id==='soda').quantity;
 const cancellation={type:'cancelSettlement',ticketId:cancelId,mode:'accountingCorrection',
  reason:'誤った会計記録を取消',expectedRevision:cancellationTicket.settlementRevision??0,expectedPaymentsCorrectedAt:cancellationTicket.paymentsCorrectedAt??0};
 await send({type:'requestRefundApproval',refundAction:cancellation});
 const cancelApprovalId=r.state.refundApproval.entries[0].id;
 await send({...review,approvalId:cancelApprovalId},3);
 await send({type:'executeRefundApproval',approvalId:cancelApprovalId,reason:'誤計上の取消を記録',confirmExternal:false});
 assert.equal(r.liveScope.todayReport.sales,cancelBefore.sales-cancellationTicket.settlement.total);
 assert.equal(r.liveScope.todayReport.expectedCash,cancelBefore.expectedCash-cancellationTicket.settlement.total);
 assert.ok(r.state.stock.find(row=>row.id==='soda').quantity>stockBeforeCancellation);
 assert.deepEqual(r.state.cancelledSettlements[0].receipt.lines,cancellationTicket.lines);
 assert.ok(r.state.tickets.every(row=>row.id!==cancelId));
 await send({type:'depart',ticketId:targetId});assert.ok(r.state.tickets.every(t=>t.id!==targetId));
 const staged=await db.prepare('SELECT COUNT(*) n FROM np_open_archive_line_extensions WHERE store_id=?').bind(id).first();assert.equal(staged.n,target.lines.length);
 const second=fixture.tickets[1].id;timing.largeSettle=timing.settle;timing.largeDepart=timing.depart;wire.largeSettle=wire.settle;wire.largeDepart=wire.depart;
 r=await call(root+'&focusTicket='+encodeURIComponent(second),{},'focusSecond');await send({type:'settle',ticketId:second,payments:[{method:'cash',amount:quote(r.state,second).remaining}]});await send({type:'depart',ticketId:second});
 await send({type:'close',actualCash:r.liveScope.todayReport.expectedCash});
 const archived=await db.prepare('SELECT COUNT(*) n FROM np_closed_ledger_line_extensions WHERE store_id=?').bind(id).first();assert.equal(archived.n,target.lines.length+extensionCount);
 const savedCancellation=await listClosedLedger(db,owner,id,{date:fixture.day.date,kind:'tickets',revision:r.historyRevision,limit:5});
 assert.ok(savedCancellation.records.some(row=>row.kind==='cancellation'&&row.ticketId===cancelId));
 const page=await listClosedLedger(db,owner,id,{date:fixture.day.date,kind:'lines',record:0,revision:r.historyRevision,limit:3});
 assert.deepEqual(page.records[0].line,firstLine);assert.deepEqual(page.records[1].line,corrected);assert.deepEqual(page.records[2].line,cancelled);
 const legacyView=await readState(db,owner,id);assert.equal(legacyView.historyReadOnly,true);
 // The five legacy extensions exceed the previous 512 KB scoped tender read
 // budget. Check that closed tender correction leaves them byte-exact.
 const historicalDate=fixture.day.date,nextDate=new Date(Date.parse(historicalDate)+86400000).toISOString().slice(0,10);
 const beforeLines=await listClosedLedger(db,owner,id,{date:historicalDate,kind:'lines',record:1,revision:r.historyRevision,limit:2});
 const tenders=await listClosedLedger(db,owner,id,{date:historicalDate,kind:'payments',record:1,revision:r.historyRevision,limit:2});
 const oldAmount=tenders.records[0].tender.amount;
 await send({type:'open',date:nextDate,openingCash:5000});
 await send({type:'correctSettledTicketPayments',ticketId:second,archiveDate:historicalDate,recordOrdinal:1,payments:[{method:'card',amount:oldAmount}],reason:'締め済みの決済種別を訂正'});
 const afterLines=await listClosedLedger(db,owner,id,{date:historicalDate,kind:'lines',record:1,revision:r.historyRevision,limit:2});
 const afterTenders=await listClosedLedger(db,owner,id,{date:historicalDate,kind:'payments',record:1,revision:r.historyRevision,limit:2});
 assert.deepEqual(afterLines.records,beforeLines.records);
 assert.equal(afterTenders.records[0].tender.amount,oldAmount);
 assert.equal(afterTenders.records[0].tender.method,'card');
 assert.equal(r.liveScope.todayReport.expectedCash,5000);
 const manifest=await readRelationalExportManifest(db,owner,id,{revision:r.revision}),spec=manifest.tables.find(t=>t.table==='np_closed_ledger_line_extension_nodes');
 assert.ok(spec.count>target.lines.length);
 let cursor=null,viewRows=0,viewBytes=0,viewMax=0,pageCount=0;
 do{const data=await readRelationalExportPage(db,owner,id,{revision:r.revision,table:spec.table,after:cursor,limit:20});viewRows+=data.rows.length;viewBytes+=Buffer.byteLength(JSON.stringify(data));viewMax=Math.max(viewMax,Buffer.byteLength(JSON.stringify(data)));cursor=data.nextAfter;pageCount++;}while(cursor!==null);
 assert.equal(viewRows,spec.count);assert.ok(viewBytes>32*1024*1024);assert.ok(viewMax<600000);t.diagnostic(JSON.stringify({viewRows,viewBytes,viewMax,pageCount}));

 if(process.env.NP_POS_TEST_V19_RESTORE==='1'){
  const restored=await restoreFixture(t,db,id,{withSqlite:true,maxTicks:6000});
  const recovered=await listClosedLedger(restored.db,owner,id,{date:fixture.day.date,kind:'lines',record:0,revision:r.revision,limit:3});assert.deepEqual(recovered.records,page.records);
  const recoveredRefunds=await readOperationalRecords(restored.db,owner,id,{...refundQuery,revision:r.revision});assert.deepEqual(recoveredRefunds.rows,entries.rows);
 }
 t.diagnostic(JSON.stringify({logicalBytes,focusWire:wire.focus,archivedLines:archived.n,timing,wire}));
});

test('V19 booking records migrate to independent rows, browse by date and retain completed bookings',async t=>{
 const {fixture,tomorrow}=v16Fixture(),{db,sqlite}=memoryDatabase(t),id=(await createStore(db,owner,'V19予約履歴')).store.id;
 const at=Date.parse(fixture.day.date+'T20:00:00+09:00'),future=Date.parse(tomorrow+'T20:00:00+09:00');
 fixture.floorBookings=Array.from({length:1600},(_,i)=>({id:'booking-v19-'+i,kind:'reservation',status:'cancelled',date:fixture.day.date,alias:'予約'+i,guests:1,visitType:'standard',note:'記録'.repeat(80),tableIds:['a1'],startAt:at,endAt:at+3600000,createdAt:at-3600000,updatedAt:at-1000,closedAt:at-1000,closedReason:'取消'}));
 const active={id:'booking-v19-future',kind:'reservation',status:'reserved',date:tomorrow,alias:'翌日予約',guests:1,visitType:'standard',note:'',tableIds:['a1'],startAt:future,endAt:future+3600000,createdAt:at,updatedAt:at};
 fixture.floorBookings.push(active);
 await seedDenseV3(db,id,fixture,{...v15SeedModes,targetedConfigRules:true,masterIntegrityMode:true,deepRelationsMode:true,printLedgerMode:true});
 const before=await readState(db,owner,id),migrated=await compactStreamedArchive(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:before.revision,reason:'予約履歴を独立させる'});
 assert.equal(migrated.storage.streamedArchiveMode,true);assert.equal(migrated.storage.bookingCount,1601);
 assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM np_floor_booking_records WHERE store_id=?').get(id).n,1601);
 assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM np_floor_booking_tables WHERE store_id=?').get(id).n,1601);
 let r=await readState(db,owner,id,undefined,{liveScope:true});assert.ok(verifiedLiveScope(r));assert.ok(r.liveScope.omittedFields.includes('floorBookings.history'));assert.deepEqual(r.state.floorBookings,[active]);
 const page=await readBookingHistory(db,owner,id,{revision:r.revision,date:fixture.day.date,limit:3});assert.deepEqual(page.records,fixture.floorBookings.slice(1597,1600).reverse());assert.notEqual(page.nextAfter,null);
 const second=await readBookingHistory(db,owner,id,{revision:r.revision,date:fixture.day.date,limit:3,after:page.nextAfter});assert.equal(second.records[0].id,'booking-v19-1596');
 const send=async command=>r=await applyCommand(db,owner,id,{command,operationId:crypto.randomUUID(),expectedRevision:r.revision,historyRevision:r.historyRevision,liveScope:true});
 await send({type:'open',date:tomorrow,openingCash:0});
 await send({type:'saveFloorBooking',kind:'walkIn',alias:'当日受付',visitType:'standard',guests:1,note:'',tableIds:[]});
 const waiting=r.state.floorBookings.find(row=>row.alias==='当日受付');assert.ok(waiting);
 await send({type:'seat',tableIds:['a1'],guests:1,setId:'set60',floorBookingId:waiting.id});
 const seated=await readBookingHistory(db,owner,id,{revision:r.revision,date:tomorrow,limit:10});assert.equal(seated.records[0].status,'seated');assert.equal(seated.records[0].id,waiting.id);assert.equal(seated.records[0].ticketId,r.state.tickets[0].id);
 assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM np_floor_booking_records WHERE store_id=?').get(id).n,1602);
 const restore=await restoreFixture(t,db,id,{withSqlite:true,maxTicks:3000});
 const recovered=await readBookingHistory(restore.db,owner,id,{revision:r.revision,date:tomorrow,limit:10});assert.deepEqual(recovered,seated);
});

test('checkout requests are writable and visible on the targeted floor without loading receipt lines',async t=>{
 const fixture=targetedDenseFixture(8,10),idOfTicket=fixture.tickets[0].id;
 const {db}=memoryDatabase(t),id=(await createStore(db,owner,'会計依頼の検証')).store.id;
 await seedDenseV3(db,id,fixture,{...v15SeedModes,targetedConfigRules:true,masterIntegrityMode:true,deepRelationsMode:true,printLedgerMode:true,streamedArchiveMode:true});
 const read=()=>readState(db,owner,id,undefined,{liveScope:true});
 let result=await read();
 const openTicket=()=>result.state.tickets.find(row=>row.id===idOfTicket);
 const send=async command=>{result=await applyCommand(db,owner,id,{command,operationId:crypto.randomUUID(),expectedRevision:result.revision,historyRevision:result.historyRevision,liveScope:true});};
 assert.ok(verifiedLiveScope(result),JSON.stringify({role:result.role,scope:result.liveScope,restricted:result.restricted,mode:result.storage?.targetedTicketMode}));assert.ok(openTicket().npTargetStub);assert.ok(result.liveScope.commands.includes('setCheckoutRequest'));
 await send({type:'setCheckoutRequest',ticketId:idOfTicket,requested:true});
 result=await read();
 const timestamp=openTicket().checkoutRequestedAt;
 assert.ok(openTicket().npTargetStub);assert.ok(Number.isSafeInteger(timestamp));
 await send({type:'setCheckoutRequest',ticketId:idOfTicket,requested:true});
 result=await read();assert.equal(openTicket().checkoutRequestedAt,timestamp);
 await send({type:'setCheckoutRequest',ticketId:idOfTicket,requested:false});
 result=await read();assert.equal(openTicket().checkoutRequestedAt,undefined);
 await send({type:'setCheckoutRequest',ticketId:idOfTicket,requested:true});
 result=await read();
 await send({type:'settle',ticketId:idOfTicket,payments:[{method:'cash',amount:openTicket().npFloorQuote.remaining}]});
 result=await read();assert.equal(openTicket().status,'paid');assert.equal(openTicket().checkoutRequestedAt,undefined);
});

test('V20 receipt child keyset pages verify selected-parent ordinal coverage and preserve exact rows',async t=>{
 let fixture=targetedDenseFixture(2,3),target=fixture.tickets[0],at=Date.now();
 fixture=apply(fixture,{type:'deposit',ticketId:target.id,amount:100,method:'cash'},at);
 const remaining=quote(fixture,target.id).remaining;
 fixture=apply(fixture,{type:'settle',ticketId:target.id,payments:[{method:'cash',amount:100},{method:'cash',amount:remaining-100}]},at+1);
 target=fixture.tickets.find(t=>t.id===target.id);
 const {db,sqlite}=memoryDatabase(t),id=(await createStore(db,owner,'V20伝票明細検索')).store.id;
 await seedDenseV3(db,id,fixture,{...v15SeedModes,targetedConfigRules:true,masterIntegrityMode:true,deepRelationsMode:true,printLedgerMode:true,streamedArchiveMode:true});
 const snapshot=await readState(db,owner,id),revision=snapshot.revision;
 for(const [kind,expected] of [['line',target.lines],['payment',target.payments],['deposit',target.deposits]]){
  let after=null;const values=[];
  do{const page=await readOperationalRecords(db,owner,id,{kind,parent:target.id,revision,after,limit:1});
   assert.equal(page.rows.length,1);assert.equal(page.rows[0].cursor,values.length);
   values.push(JSON.parse(page.rows[0].record.at(-1)));after=page.next;
  }while(after!==null);
  assert.deepEqual(values,expected);
 }
 const none=await readOperationalRecords(db,owner,id,{kind:'line',parent:'missing-ticket',revision,limit:1});assert.deepEqual(none.rows,[]);
 // Simulate an incomplete restore on the throwaway test fixture: table-wide
 // counts still agree, but the target's canonical ordinal coverage does not.
 sqlite.prepare('UPDATE np_live_visit_lines SET ordinal=99 WHERE store_id=? AND ticket_id=? AND line_id=?').run(id,target.id,target.lines[1].id);
 await assert.rejects(readOperationalRecords(db,owner,id,{kind:'line',parent:target.id,revision,limit:1}),{code:'native-ticket-incomplete'});
});

test('scoped settlement facts include completed and paid visits in an open targeted workspace',async t=>{
 const {sqlite,db}=memoryDatabase(t),id=(await createStore(db,owner,'営業中実績の合成検証')).store.id;
 let fixture=targetedDenseFixture(12,8);
 const first=fixture.tickets[0].id,second=fixture.tickets[1].id,third=fixture.tickets[2].id,now=Date.now();
 // Preserve the large legacy data while producing both paid and departed visits.
 for(const ticketId of [first,second,third]){
  fixture=apply(fixture,{type:'settle',ticketId,payments:[{method:'card',amount:quote(fixture,ticketId).remaining}]},now);
  if(ticketId!==third)fixture=apply(fixture,{type:'depart',ticketId},now);
 }
 const seeded=await seedDenseV3(db,id,fixture,{media:true,entities:true,inventory:true,operational:true,relations:true,attendance:true,schedule:true,nativeTickets:true,activeTicketMode:true,targetedTicketMode:true});
 assert.ok(storeStorageUsage(seeded).activeTicketBytes>=4*1024*1024);
 const {readSettlementFacts}=await import('./database.mjs');
 const {buildSettlementFacts}=await import('../docs/settlement-facts.mjs');
 const snapshot=await readState(db,owner,id,undefined,{liveScope:true});
 assert.ok(snapshot.liveScope.omittedFields.includes('tickets.active-details'));
 assert.ok(snapshot.liveScope.omittedFields.includes('tickets.completed-history'));
 const date=fixture.day.date;
 const actual=await readSettlementFacts(db,owner,id,{start:date,end:date});
 const expected=buildSettlementFacts(fixture,{start:date,end:date,role:'admin',storeId:id,revision:snapshot.revision});
 assert.deepEqual(actual,expected);
 sqlite.prepare('DELETE FROM np_open_archive_lines WHERE store_id=? AND record_ordinal=0 AND ordinal=0').run(id);
 await assert.rejects(readSettlementFacts(db,owner,id,{start:date,end:date}),{code:'active-archive-incomplete'});
});

test('V19 stores checkout cancellations by identity, preserves reopen evidence and restores independently',async t=>{
 const {sqlite,db}=memoryDatabase(t),id=(await createStore(db,owner,'会計取消台帳の合成検証')).store.id;
 const fixture=denseNativeTicketFixture(1);
 await seedDenseV3(db,id,fixture,{...v15SeedModes,targetedConfigRules:true,masterIntegrityMode:true,deepRelationsMode:true,printLedgerMode:true,streamedArchiveMode:true});
 let current=await readState(db,owner,id,undefined,{liveScope:true});
 const send=async command=>{
  current=await applyCommand(db,owner,id,{command,operationId:crypto.randomUUID(),expectedRevision:current.revision,
    ...(current.liveScope&&{liveScope:true,historyRevision:current.historyRevision})});
 };
 const date=businessDate();
 await send({type:'open',date,openingCash:20000});
 await send({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});
 const ticketId=current.state.tickets.at(-1).id;
 await send({type:'settle',ticketId,payments:[{method:'cash',amount:quote(current.state,ticketId).remaining}]});
 await send({type:'cancelSettlement',ticketId,mode:'accountingCorrection',reason:'合成取消'});
 const original=current.state.cancelledSettlements[0];
 const lookup=()=>readOperationalRecords(db,owner,id,{kind:'settlement-cancellation',revision:current.revision,id:original.id,parent:ticketId,start:date,end:date});
 const normalized=await lookup();
 const {operationalLookupResponse}=await import('../docs/operational-record-ui.mjs');
 assert.deepEqual(operationalLookupResponse(normalized,{kind:'settlement-cancellation',revision:current.revision,
   id:original.id,parent:ticketId,start:date,end:date}).rows[0].value,original);

 assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM np_state_sections WHERE store_id=? AND section='cancelledSettlements'").get(id).n,0);
 await send({type:'reopenTicket',ticketId,cancellationId:original.id,tableIds:['a1'],reason:'合成再オープン'});
 await send({type:'settle',ticketId,payments:[{method:'card',amount:quote(current.state,ticketId).remaining}]});
 await send({type:'cancelSettlement',ticketId,mode:'actualRefund',reason:'合成実返金'});
 const page=await lookup();
 assert.equal(page.rows[0].record[1],0);
 assert.ok(JSON.parse(page.rows[0].record.at(-1)).reopenedAt);
 assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM np_operation_entities WHERE store_id=? AND record_kind='settlement-cancellation'").get(id).n,2);
 const restored=await restoreFixture(t,db,id,{withSqlite:true,maxTicks:2000});
 const expected=await readState(db,owner,id);
 assert.deepEqual((await readState(restored.db,owner,id)).state.cancelledSettlements,expected.state.cancelledSettlements);
});

test('V19 promotes small and oversized legacy cancellations to independent indexed records',async t=>{
 const {sqlite,db}=memoryDatabase(t),id=(await createStore(db,owner,'旧会計取消台帳の合成検証')).store.id;
 let fixture=denseNativeTicketFixture(1);
 const date=businessDate(),at=Date.now();
 fixture=apply(fixture,{type:'open',date,openingCash:20000},at);
 for(const size of ['small','large']){
  fixture=apply(fixture,{type:'seat',tableIds:['a1'],guests:1,setId:'set60'},at);
  const ticketId=fixture.tickets.at(-1).id;
  if(size==='large'){
   fixture=apply(fixture,{type:'order',ticketId,items:Array.from({length:4},()=>({menuId:'nomination',quantity:1,castIds:['cast1']}))},at);
   for(const line of fixture.tickets.at(-1).lines)line.legacyExtension='旧'.repeat(19_000);
  }
  fixture=apply(fixture,{type:'settle',ticketId,payments:[{method:'card',amount:quote(fixture,ticketId).remaining}]},at);
  fixture=apply(fixture,{type:'cancelSettlement',ticketId,mode:'actualRefund',reason:'合成取消'},at);
 }
 fixture=apply(fixture,{type:'close',actualCash:summary(fixture).expectedCash},at);
 await seedDenseV3(db,id,fixture,{...v15SeedModes,targetedConfigRules:true,masterIntegrityMode:true,deepRelationsMode:true,printLedgerMode:true,includeCancellations:true});
 const before=await readState(db,owner,id);
 assert.ok(Buffer.byteLength(JSON.stringify(before.state.cancelledSettlements[0]))>160000);
 const promoted=await compactStreamedArchive(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:before.revision,reason:'混在記録を移行'});
 const after=await readState(db,owner,id);
 assert.equal(after.revision,promoted.revision);
 assert.deepEqual(after.state.cancelledSettlements,before.state.cancelledSettlements);
 assert.deepEqual(sqlite.prepare("SELECT record_id FROM np_operation_entities WHERE store_id=? AND record_kind='settlement-cancellation'").all(id).map(row=>row.record_id),[before.state.cancelledSettlements[1].id]);
 assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM np_state_sections WHERE store_id=? AND section='cancelledSettlements'").get(id).n,0);
 assert.ok(sqlite.prepare("SELECT COUNT(*) n FROM np_operation_entities WHERE store_id=? AND record_kind='settlement-cancellation-fragment'").get(id).n>1);
 const selected=await readOperationalRecords(db,owner,id,{kind:'settlement-cancellation',revision:after.revision,id:before.state.cancelledSettlements[1].id});
 assert.deepEqual(JSON.parse(selected.rows[0].record.at(-1)),before.state.cancelledSettlements[1]);
 const history=await readOperationalRecords(db,owner,id,{kind:'settlement-cancellation',revision:after.revision,start:date,end:date});
 const large=history.rows.map(row=>JSON.parse(row.record.at(-1))).find(row=>row.id===before.state.cancelledSettlements[0].id);
 assert.equal(large.receipt.settlement.total,before.state.cancelledSettlements[0].receipt.settlement.total);
 assert.ok(Buffer.byteLength(JSON.stringify(large))<2000);
 const {readSettlementFacts}=await import('./database.mjs');
 const exported=await readSettlementFacts(db,owner,id,{start:date,end:date});
 assert.deepEqual(exported.cancellations.map(row=>row.cancellationId).sort(),before.state.cancelledSettlements.map(row=>row.id).sort());
 const recovered=await restoreFixture(t,db,id,{withSqlite:true,maxTicks:2000});
 assert.deepEqual((await readState(recovered.db,owner,id)).state.cancelledSettlements,before.state.cancelledSettlements);
 sqlite.prepare("DELETE FROM np_operation_entities WHERE store_id=? AND record_kind='settlement-cancellation-fragment' AND entity_key=(SELECT MIN(entity_key) FROM np_operation_entities WHERE store_id=? AND record_kind='settlement-cancellation-fragment')").run(id,id);
 await assert.rejects(readState(db,owner,id),{code:'operational-ledger-incomplete'});
});
