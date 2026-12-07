import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {databaseAdapter} from './restore-drill.mjs';
import {apply,businessDate,createDemo,quote,summary} from '../docs/engine.mjs';
import {applyCommand,compactClosedHistory,compactCustomerMedia,compactInventoryLedger,compactStateEntities,createStore,inspectClosedHistory,inviteMember,listStores,migrateState,readState,runScheduledAutoExtensions} from './database.mjs';
import {readInventoryLedger,inventoryLedgerSqliteRows,validateRestoredInventoryLedger} from './inventory-ledger.mjs';
import {decodeStoreSections,encodeStoreSections,normalizedHistorySqliteRows} from './state-storage.mjs';
import {customerMediaSqliteRows} from './customer-media.mjs';

const schema=readFileSync(new URL('./schema.sql',import.meta.url),'utf8');
const owner={uid:'inv-compact-owner',email:'inv-owner@example.test'};
const otherAdmin={uid:'inv-compact-admin',email:'inv-admin@example.test'};

// A closed day whose orders consumed stock, migrated through every storage
// format in order: legacy -> V3 history -> V4 media -> V5 entities.
async function fixture(t){
  const sqlite=new DatabaseSync(':memory:');t.after(()=>sqlite.close());sqlite.exec(schema);
  const db=databaseAdapter(sqlite),id=(await createStore(db,owner,'在庫台帳の隔離試験')).store.id;
  const at=Date.now()-86400000;let state=createDemo('closed',at);
  const step=command=>{state=apply(state,command,at,{id:owner.uid,label:owner.email,role:'admin'});};
  step({type:'open',date:businessDate(at),openingCash:10000});
  step({type:'saveCustomer',customer:{name:'検証顧客'}});
  step({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});const ticketId=state.tickets[0].id;
  step({type:'order',ticketId,items:[{menuId:'highball',quantity:2}]});
  step({type:'settle',ticketId,payments:[{method:'cash',amount:quote(state,ticketId).remaining}]});
  step({type:'depart',ticketId});step({type:'close',actualCash:summary(state).expectedCash});
  assert.equal(state.movements.length,2);
  let r=await migrateState(db,owner,id,{operationId:crypto.randomUUID(),snapshot:state});
  r=await compactClosedHistory(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:r.revision,reason:'正規化検証'});
  r=await compactCustomerMedia(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:r.revision,reason:'分割保存検証'});
  r=await compactStateEntities(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:r.revision,reason:'個別保存検証'});
  assert.equal(r.storage.entityNormalized,true);
  return {sqlite,db,id};
}

test('V6 inventory compaction is owner-only, lossless and idempotent',async t=>{
  const {sqlite,db,id}=await fixture(t);
  const before=await readState(db,owner,id);
  const check=await inspectClosedHistory(db,owner,id);
  assert.equal(check.inventoryEligible,true);assert.equal(check.inventoryReason,'inventory-eligible');
  assert.equal(check.inventoryMovementCount,2);assert.ok(check.inventoryPreviewBytes>0);
  await inviteMember(db,owner,id,otherAdmin.email,'admin');await listStores(db,otherAdmin);
  const request={operationId:crypto.randomUUID(),expectedRevision:before.revision,reason:'在庫台帳の分離試験'};
  await assert.rejects(compactInventoryLedger(db,otherAdmin,id,request),{code:'forbidden'});
  await assert.rejects(compactInventoryLedger(db,owner,id,{...request,expectedRevision:before.revision-1}),{code:'revision-conflict'});
  const changed=await compactInventoryLedger(db,owner,id,request);
  assert.equal(changed.revision,before.revision+1);assert.equal(changed.storage.inventoryNormalized,true);
  // The movements array leaves the section store; the ledger rows stay canonical.
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM np_state_sections WHERE store_id=? AND section='movements'").get(id).n,0);
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM np_inventory_movements WHERE store_id=?').get(id).n,2);
  const after=await readState(db,owner,id);
  assert.deepEqual(after.state.movements,before.state.movements);
  assert.deepEqual(after.state.stock,before.state.stock);
  assert.deepEqual(after.state,before.state);
  const replay=await compactInventoryLedger(db,owner,id,request);assert.equal(replay.revision,changed.revision);
  const recheck=await inspectClosedHistory(db,owner,id);
  assert.equal(recheck.inventoryExternalized,true);assert.equal(recheck.inventoryReason,'inventory-already-externalized');
  assert.equal(recheck.inventoryMovementCount,2);
  await assert.rejects(compactInventoryLedger(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:recheck.revision,reason:'再切替'}),{code:'inventory-compaction-unavailable'});
  const rows=sqlite.prepare('SELECT payload FROM np_audit_events WHERE store_id=? ORDER BY revision DESC').all(id).map(row=>JSON.parse(row.payload));
  const events=rows.filter(row=>row.action==='compactInventoryLedger');
  assert.equal(events.length,1);assert.equal(events[0].reason,request.reason);assert.equal(events[0].after.inventoryMovementCount,2);
});

test('orders after V6 externalization append to the ledger and stay exactly readable',async t=>{
  const {sqlite,db,id}=await fixture(t);
  let r=await compactInventoryLedger(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:(await readState(db,owner,id)).revision,reason:'在庫台帳の分離試験'});
  const send=(command,revision=r.revision)=>applyCommand(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:revision,command});
  r=await send({type:'open',date:businessDate(),openingCash:10000});
  r=await send({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});
  const ticketId=r.state.tickets[0].id;
  r=await send({type:'order',ticketId,items:[{menuId:'highball',quantity:1}]});
  assert.equal(r.state.movements.length,4);
  // The append fast path added exactly the two new rows; nothing was rebuilt away.
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM np_inventory_movements WHERE store_id=?').get(id).n,4);
  const page=await readInventoryLedger(db,owner,id,{limit:30});
  assert.equal(page.source,'indexed');assert.equal(page.movementCount,4);
  assert.deepEqual(page.records.map(row=>row.movement.id).sort(),r.state.movements.map(row=>row.id).sort());
  const full=await readState(db,owner,id);
  assert.deepEqual(full.state.movements,r.state.movements);
  // A movement-only correction path still round-trips: settle and close the day.
  r=await send({type:'settle',ticketId,payments:[{method:'cash',amount:quote(r.state,ticketId).remaining}]},full.revision);
  r=await send({type:'depart',ticketId});
  r=await send({type:'close',actualCash:summary(r.state).expectedCash});
  const closed=await readState(db,owner,id);
  assert.deepEqual(closed.state.movements,full.state.movements);
  assert.equal((await inspectClosedHistory(db,owner,id)).inventoryMovementCount,4);
});

test('stores before V5 cannot externalize the inventory ledger',async t=>{
  const sqlite=new DatabaseSync(':memory:');t.after(()=>sqlite.close());sqlite.exec(schema);
  const db=databaseAdapter(sqlite),id=(await createStore(db,owner,'未移行店')).store.id;
  const at=Date.now()-86400000;let state=createDemo('closed',at);
  const step=command=>{state=apply(state,command,at,{id:owner.uid,label:owner.email,role:'admin'});};
  step({type:'open',date:businessDate(at),openingCash:10000});step({type:'close',actualCash:10000});
  const saved=await migrateState(db,owner,id,{operationId:crypto.randomUUID(),snapshot:state});
  const check=await inspectClosedHistory(db,owner,id);
  assert.equal(check.inventoryEligible,false);assert.equal(check.inventoryReason,'inventory-entities-required');
  await assert.rejects(compactInventoryLedger(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:saved.revision,reason:'時期尚早'}),{code:'inventory-compaction-unavailable'});
});

test('V6 scoped operations omit canonical inventory payloads, append exactly, retain old rows and support current-day reopen',async t=>{
 const {sqlite,db,id}=await fixture(t);
 let r=await compactInventoryLedger(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:(await readState(db,owner,id)).revision,reason:'分割営業台帳試験'});
 assert.ok(r.liveScope.omittedFields.includes('movements'));assert.deepEqual(r.state.movements,[]);
 const before=sqlite.prepare('SELECT * FROM np_inventory_movements WHERE store_id=? ORDER BY ordinal').all(id);
 // Any accidental full rebuild or historical row rewrite must fail this test.
 sqlite.exec(`CREATE TRIGGER test_no_inventory_delete BEFORE DELETE ON np_inventory_movements BEGIN SELECT RAISE(ABORT,'canonical history deleted'); END;
              CREATE TRIGGER test_no_inventory_update BEFORE UPDATE ON np_inventory_movements BEGIN SELECT RAISE(ABORT,'canonical history changed'); END;`);
 const statements=[],traced={...db,prepare(sql){statements.push(sql);return db.prepare(sql);}};
 const send=async command=>{
  r=await applyCommand(traced,owner,id,{operationId:crypto.randomUUID(),expectedRevision:r.revision,historyRevision:r.historyRevision,liveScope:true,allowConcurrentOrder:command.type==='order',command});
  assert.ok(r.liveScope.omittedFields.includes('movements'));assert.deepEqual(r.state.movements,[]);assert.equal(r.storage.inventoryNormalized,true);
 };
 await send({type:'open',date:businessDate(),openingCash:10000});
 await send({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});const ticketId=r.state.tickets[0].id;
 await send({type:'order',ticketId,items:[{menuId:'highball',quantity:2,castIds:[]}]});
 const afterOrder=await readState(db,owner,id),orderCount=afterOrder.state.movements.length;
 assert.equal(orderCount,before.length+2);assert.equal(r.storage.inventoryCount,orderCount);
 assert.ok(!statements.some(sql=>sql.includes("AS row_kind")&&sql.includes("'inventory-ledger' AS row_kind")),'scope must not transfer historic payloads');
 await send({type:'void',ticketId,returnStock:true,reason:'合成取消'});assert.equal(r.storage.inventoryCount,orderCount+2);
 await send({type:'reopenTicket',ticketId,tableIds:['a1'],reason:'合成再オープン'});assert.equal(r.storage.inventoryCount,orderCount+4);
 await send({type:'settle',ticketId,payments:[{method:'cash',amount:quote(r.state,ticketId).remaining}]});
 await send({type:'depart',ticketId});await send({type:'close',actualCash:r.liveScope.todayReport.expectedCash});
 const after=await readState(db,owner,id);assert.deepEqual(after.state.stock,afterOrder.state.stock);
 assert.deepEqual(sqlite.prepare('SELECT * FROM np_inventory_movements WHERE store_id=? ORDER BY ordinal LIMIT ?').all(id,before.length),before);
 assert.deepEqual(after.state.movements.slice(-before.length),before.map(row=>JSON.parse(row.payload)).reverse());
 const page=await readInventoryLedger(db,owner,id,{limit:3});assert.equal(page.movementCount,r.storage.inventoryCount);assert.equal(page.records.length,3);assert.ok(page.nextBefore!=null);
});

test('V6 omitted inventory refuses missing or mismatched ledger coverage before any write',async t=>{
 const {sqlite,db,id}=await fixture(t);
 let r=await compactInventoryLedger(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:(await readState(db,owner,id)).revision,reason:'欠損防止試験'});
 const revision=r.revision,operations=sqlite.prepare('SELECT COUNT(*) AS n FROM np_operations WHERE store_id=?').get(id).n;
 sqlite.prepare('DELETE FROM np_inventory_movements WHERE store_id=? AND ordinal=0').run(id);
 await assert.rejects(applyCommand(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:revision,historyRevision:r.historyRevision,liveScope:true,command:{type:'open',date:businessDate(),openingCash:10000}}),{code:'inventory-ledger-incomplete'});
 assert.equal(sqlite.prepare('SELECT revision FROM np_stores WHERE id=?').get(id).revision,revision);
 assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM np_operations WHERE store_id=?').get(id).n,operations);
});

test('legacy void reopen uses only indexed return rows for that ticket and restores exactly the original stock use',async t=>{
 const {sqlite,db,id}=await fixture(t);
 let r=await compactInventoryLedger(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:(await readState(db,owner,id)).revision,reason:'旧取消伝票の検証'});
 const send=async command=>r=await applyCommand(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:r.revision,historyRevision:r.historyRevision,liveScope:true,command});
 await send({type:'open',date:businessDate(),openingCash:10000});await send({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});
 const ticketId=r.state.tickets[0].id;await send({type:'order',ticketId,items:[{menuId:'highball',quantity:1,castIds:[]}]});
 const used=structuredClone(r.state.stock);
 await send({type:'void',ticketId,returnStock:true,reason:'旧取消'});const priorCount=r.storage.inventoryCount;
 // Model the exact legacy void format, where restocked line IDs were inferred
 // from immutable return rows, not persisted on the ticket.
 const chunks=sqlite.prepare('SELECT position,payload FROM np_state_chunks WHERE store_id=? ORDER BY position').all(id),sections=sqlite.prepare('SELECT section,position,payload FROM np_state_sections WHERE store_id=? ORDER BY section,position').all(id),ledger=sqlite.prepare('SELECT * FROM np_closed_ledger_projection WHERE store_id=?').get(id);
 const complete=decodeStoreSections(chunks,sections,r.revision,{historyRows:normalizedHistorySqliteRows(sqlite,id),mediaRows:customerMediaSqliteRows(sqlite,id),inventoryRows:inventoryLedgerSqliteRows(sqlite,id),ledgerSourceRevision:ledger.source_revision,ledgerFormat:ledger.format_version,ledgerOmittedDays:ledger.omitted_days});
 delete complete.state.tickets.find(row=>row.id===ticketId).voidRestockedLineIds;
 const stored=encodeStoreSections(complete.state,{previousStorage:complete.storage});
 sqlite.prepare('DELETE FROM np_state_sections WHERE store_id=?').run(id);const insert=sqlite.prepare('INSERT INTO np_state_sections(store_id,section,position,payload) VALUES(?,?,?,?)');
 for(const [section,pieces] of stored.fields)pieces.forEach((payload,position)=>insert.run(id,section,position,payload));
 sqlite.prepare('UPDATE np_state_chunks SET payload=? WHERE store_id=? AND position=0').run(stored.manifest,id);
 await send({type:'reopenTicket',ticketId,tableIds:['a1'],reason:'旧取消再オープン'});
 assert.equal(r.storage.inventoryCount,priorCount+2);assert.deepEqual(r.state.stock,used);
});

test('inventory linked cash cannot be corrected using an intentionally omitted history, and restore checks typed rows',async t=>{
 const {sqlite,db,id}=await fixture(t);
 let r=await compactInventoryLedger(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:(await readState(db,owner,id)).revision,reason:'連動入出金検証'});
 const send=async command=>r=await applyCommand(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:r.revision,historyRevision:r.historyRevision,liveScope:true,command});
 await send({type:'open',date:businessDate(),openingCash:10000});
 await send({type:'recordStockOperation',kind:'purchase',stockId:'soda',quantity:2,unitCost:50,reason:'合成仕入',cashPayment:{amount:100,destination:'合成仕入先'}});
 const movementId=r.state.cashMovements.at(-1).id,revision=r.revision;
 await assert.rejects(send({type:'voidCashMovement',movementId,correctionReason:'連動出金変更禁止'}),{code:'inventory-cash-linked'});
 assert.equal(sqlite.prepare('SELECT revision FROM np_stores WHERE id=?').get(id).revision,revision);
 const full=await readState(db,owner,id);
 assert.doesNotThrow(()=>validateRestoredInventoryLedger(sqlite,id,full.state,{inventoryCount:r.storage.inventoryCount},revision));
 sqlite.prepare('UPDATE np_inventory_items SET quantity_micros=quantity_micros+1 WHERE store_id=? AND stock_id=?').run(id,'soda');
 assert.throws(()=>validateRestoredInventoryLedger(sqlite,id,full.state,{inventoryCount:r.storage.inventoryCount},revision));
 sqlite.prepare('UPDATE np_inventory_movements SET cost_micros=? WHERE store_id=? AND ordinal=0').run('123456789',id);
 assert.throws(()=>inventoryLedgerSqliteRows(sqlite,id),{code:'inventory-ledger-incomplete'});
});

test('V6 scheduled extension after restart keeps the canonical inventory fence and does not rerun an extension',async t=>{
 const {sqlite,db,id}=await fixture(t);
 let r=await compactInventoryLedger(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:(await readState(db,owner,id)).revision,reason:'自動延長台帳検証'});
 const send=async command=>r=await applyCommand(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:r.revision,historyRevision:r.historyRevision,liveScope:true,command});
 await send({type:'saveAutoExtensionSettings',enabled:true,menuId:'extend30'});
 await send({type:'open',date:businessDate(),openingCash:10000});await send({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});
 const end=r.state.tickets[0].endsAt,originalRevision=r.revision,history=sqlite.prepare('SELECT * FROM np_inventory_movements WHERE store_id=? ORDER BY ordinal').all(id);
 await Promise.all([runScheduledAutoExtensions(db,{now:end+1000}),runScheduledAutoExtensions(db,{now:end+1000})]);
 const after=await readState(db,owner,id);
 assert.equal(after.revision,originalRevision+1);assert.equal(after.state.tickets[0].endsAt,end+30*60000);
 assert.deepEqual(sqlite.prepare('SELECT * FROM np_inventory_movements WHERE store_id=? ORDER BY ordinal').all(id),history);
 const projection=sqlite.prepare('SELECT * FROM np_inventory_projection WHERE store_id=?').get(id);assert.equal(projection.source_revision,after.revision);
});
