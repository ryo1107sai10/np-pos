import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {databaseAdapter} from './restore-drill.mjs';
import {apply,businessDate,createDemo,summary} from '../docs/engine.mjs';
import {applyCommand,compactCashLedger,compactClosedHistory,compactCustomerMedia,compactStateEntities,createStore,inspectClosedHistory,inviteMember,listStores,migrateState,readState} from './database.mjs';

const schema=readFileSync(new URL('./schema.sql',import.meta.url),'utf8');
const owner={uid:'cash-compact-owner',email:'cash-owner@example.test'};
const otherAdmin={uid:'cash-compact-admin',email:'cash-admin@example.test'};

// A closed day with three cash movements, migrated through every storage
// format in order: legacy -> V3 history -> V4 media -> V5 entities.
async function fixture(t){
  const sqlite=new DatabaseSync(':memory:');t.after(()=>sqlite.close());sqlite.exec(schema);
  const db=databaseAdapter(sqlite),id=(await createStore(db,owner,'入出金台帳の隔離試験')).store.id;
  const at=Date.now()-86400000;let state=createDemo('closed',at);
  const step=command=>{state=apply(state,command,at,{id:owner.uid,label:owner.email,role:'admin'});};
  step({type:'open',date:businessDate(at),openingCash:10000});
  step({type:'saveCustomer',customer:{name:'検証顧客'}});
  step({type:'recordCashMovement',kind:'deposit',category:'float',amount:5000,reason:'釣銭を補充'});
  step({type:'recordCashMovement',kind:'expense',category:'transport',amount:500,reason:'交通費'});
  step({type:'recordCashMovement',kind:'withdrawal',category:'bank',amount:1000,reason:'銀行へ移動'});
  step({type:'close',actualCash:summary(state).expectedCash});
  assert.equal(state.cashMovements.length,3);
  let r=await migrateState(db,owner,id,{operationId:crypto.randomUUID(),snapshot:state});
  r=await compactClosedHistory(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:r.revision,reason:'正規化検証'});
  r=await compactCustomerMedia(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:r.revision,reason:'分割保存検証'});
  r=await compactStateEntities(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:r.revision,reason:'個別保存検証'});
  assert.equal(r.storage.entityNormalized,true);
  return {sqlite,db,id};
}

test('V7 cash compaction is owner-only, lossless and idempotent',async t=>{
  const {sqlite,db,id}=await fixture(t);
  const before=await readState(db,owner,id);
  const check=await inspectClosedHistory(db,owner,id);
  assert.equal(check.cashEligible,true);assert.equal(check.cashReason,'cash-eligible');
  assert.equal(check.cashMovementCount,3);assert.ok(check.cashPreviewBytes>0);
  await inviteMember(db,owner,id,otherAdmin.email,'admin');await listStores(db,otherAdmin);
  const request={operationId:crypto.randomUUID(),expectedRevision:before.revision,reason:'入出金台帳の分離試験'};
  await assert.rejects(compactCashLedger(db,otherAdmin,id,request),{code:'forbidden'});
  await assert.rejects(compactCashLedger(db,owner,id,{...request,expectedRevision:before.revision-1}),{code:'revision-conflict'});
  const changed=await compactCashLedger(db,owner,id,request);
  assert.equal(changed.revision,before.revision+1);assert.equal(changed.storage.cashNormalized,true);
  // The cashMovements array leaves the section store; the ledger rows stay canonical.
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM np_state_sections WHERE store_id=? AND section='cashMovements'").get(id).n,0);
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM np_cash_movements WHERE store_id=?').get(id).n,3);
  const after=await readState(db,owner,id);
  assert.deepEqual(after.state,before.state);
  const replay=await compactCashLedger(db,owner,id,request);assert.equal(replay.revision,changed.revision);
  const recheck=await inspectClosedHistory(db,owner,id);
  assert.equal(recheck.cashExternalized,true);assert.equal(recheck.cashReason,'cash-already-externalized');
  assert.equal(recheck.cashMovementCount,3);
  await assert.rejects(compactCashLedger(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:recheck.revision,reason:'再切替'}),{code:'cash-compaction-unavailable'});
  const rows=sqlite.prepare('SELECT payload FROM np_audit_events WHERE store_id=? ORDER BY revision DESC').all(id).map(row=>JSON.parse(row.payload));
  const events=rows.filter(row=>row.action==='compactCashLedger');
  assert.equal(events.length,1);assert.equal(events[0].reason,request.reason);assert.equal(events[0].after.cashMovementCount,3);
});

test('appends and in-place corrections after V7 externalization stay exactly readable',async t=>{
  const {sqlite,db,id}=await fixture(t);
  let r=await compactCashLedger(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:(await readState(db,owner,id)).revision,reason:'入出金台帳の分離試験'});
  const send=(command,revision=r.revision)=>applyCommand(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:revision,command});
  r=await send({type:'open',date:businessDate(),openingCash:10000});
  r=await send({type:'recordCashMovement',kind:'deposit',category:'other',amount:300,reason:'手動入金'});
  assert.equal(r.state.cashMovements.length,4);
  // The append fast path added exactly the new row; nothing was rebuilt away.
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM np_cash_movements WHERE store_id=?').get(id).n,4);
  const movementId=r.state.cashMovements.at(-1).id;
  r=await send({type:'editCashMovement',movementId,kind:'deposit',category:'other',amount:450,reason:'金額訂正',correctionReason:'入力誤り'});
  assert.equal(r.state.cashMovements.length,4);
  assert.equal(r.state.cashMovements.at(-1).amount,450);
  // The correction rebuilt the ledger rows in place under the same ids.
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM np_cash_movements WHERE store_id=?').get(id).n,4);
  const stored=JSON.parse(sqlite.prepare('SELECT payload FROM np_cash_movements WHERE store_id=? AND movement_id=?').get(id,movementId).payload);
  assert.equal(stored.amount,450);
  r=await send({type:'voidCashMovement',movementId,correctionReason:'二重記録の取消'});
  assert.ok(r.state.cashMovements.at(-1).voidedAt);
  const full=await readState(db,owner,id);
  assert.deepEqual(full.state.cashMovements,r.state.cashMovements);
  r=await send({type:'close',actualCash:summary(r.state).expectedCash},full.revision);
  const closed=await readState(db,owner,id);
  assert.deepEqual(closed.state.cashMovements,full.state.cashMovements);
  assert.equal((await inspectClosedHistory(db,owner,id)).cashMovementCount,4);
});

test('stores before V5 cannot externalize the cash ledger',async t=>{
  const sqlite=new DatabaseSync(':memory:');t.after(()=>sqlite.close());sqlite.exec(schema);
  const db=databaseAdapter(sqlite),id=(await createStore(db,owner,'未移行店')).store.id;
  const at=Date.now()-86400000;let state=createDemo('closed',at);
  const step=command=>{state=apply(state,command,at,{id:owner.uid,label:owner.email,role:'admin'});};
  step({type:'open',date:businessDate(at),openingCash:10000});step({type:'close',actualCash:10000});
  const saved=await migrateState(db,owner,id,{operationId:crypto.randomUUID(),snapshot:state});
  const check=await inspectClosedHistory(db,owner,id);
  assert.equal(check.cashEligible,false);assert.equal(check.cashReason,'cash-entities-required');
  await assert.rejects(compactCashLedger(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:saved.revision,reason:'時期尚早'}),{code:'cash-compaction-unavailable'});
});
