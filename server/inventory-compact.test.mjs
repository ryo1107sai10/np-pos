import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {databaseAdapter} from './restore-drill.mjs';
import {apply,businessDate,createDemo,quote,summary} from '../docs/engine.mjs';
import {applyCommand,compactClosedHistory,compactCustomerMedia,compactInventoryLedger,compactStateEntities,createStore,inspectClosedHistory,inviteMember,listStores,migrateState,readState} from './database.mjs';
import {readInventoryLedger} from './inventory-ledger.mjs';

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
