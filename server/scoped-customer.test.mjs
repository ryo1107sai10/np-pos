import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {databaseAdapter} from './restore-drill.mjs';
import {apply,businessDate,createDemo,quote,summary} from '../docs/engine.mjs';
import {applyCommand,compactClosedHistory,compactCustomerMedia,createStore,inviteMember,listStores,migrateState,readScopedCustomerProfile,readState} from './database.mjs';
import {customerMediaSqliteRows} from './customer-media.mjs';
import {bottleKeepFacts} from '../docs/customers.mjs';

const schema=readFileSync(new URL('./schema.sql',import.meta.url),'utf8');
const owner={uid:'scope-media-owner',email:'owner@example.test'};
const manager={uid:'scope-media-manager',email:'manager@example.test'};
const staff={uid:'scope-media-staff',email:'staff@example.test'};
const portrait='data:image/png;base64,'+'AAAA'.repeat(2000);
const alternate='data:image/jpeg;base64,'+'BBBB'.repeat(1500);
const bottle='data:image/webp;base64,'+'CCCC'.repeat(100);
const args=(r,command,extra={})=>({expectedRevision:r.revision,historyRevision:r.historyRevision,liveScope:true,operationId:crypto.randomUUID(),command,...extra});
async function fixture(t){
  const sqlite=new DatabaseSync(':memory:');t.after(()=>sqlite.close());sqlite.exec(schema);
  const db=databaseAdapter(sqlite),id=(await createStore(db,owner,'分割顧客管理試験')).store.id;
  const at=Date.now()-86400000;
  let state=createDemo('closed',at);
  const step=(command,actor=owner)=>state=apply(state,command,at,{id:actor.uid,label:actor.email,role:actor===manager?'manager':'admin'});
  step({type:'open',date:businessDate(at),openingCash:10000});
  step({type:'saveCustomer',customer:{name:'編集対象',creditEnabled:true,creditLimit:2000,photo:portrait,bottleKeeps:[{name:'合成ボトルA',quantity:1,photo:bottle},{name:'合成ボトルB',quantity:2,photo:alternate}]}});
  const target=state.customers.at(-1).id;
  step({type:'seat',tableIds:['a1'],guests:1,setId:'set60',customerId:target});const ticketId=state.tickets[0].id;
  step({type:'settle',ticketId,payments:[{method:'cash',amount:quote(state,ticketId).remaining}]});
  step({type:'depart',ticketId});step({type:'close',actualCash:summary(state).expectedCash});
  let r=await migrateState(db,owner,id,{operationId:crypto.randomUUID(),snapshot:state});
  for(const [actor,role] of [[manager,'manager'],[staff,'staff']]){await inviteMember(db,owner,id,actor.email,role);await listStores(db,actor);}
  const own=await applyCommand(db,manager,id,{operationId:crypto.randomUUID(),expectedRevision:r.revision,command:{type:'saveCustomer',customer:{name:'担当顧客',photo:portrait,bottleKeeps:[{name:'保持',quantity:1,photo:bottle}]}}});
  const assigned=own.state.customers.find(row=>row.name==='担当顧客').id;r=own;
  r=await compactClosedHistory(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:r.revision,reason:'分割試験'});
  // V3 never permits image-aware scoped editing.
  await assert.rejects(applyCommand(db,owner,id,args(r,{type:'saveCustomer',customer:{name:'不許可'}})),{code:'live-scope-command'});
  r=await compactCustomerMedia(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:r.revision,reason:'画像分割試験'});
  assert.ok(r.liveScope.commands.includes('saveCustomer'));
  return {sqlite,db,id,target,assigned,r};
}

test('V4 selective customer read and scoped edits preserve other media, closed rows, audit and idempotency',async t=>{
  const {sqlite,db,id,target,assigned,r:base}=await fixture(t);
  let r=base;const fullBefore=await readState(db,owner,id);
  const untouched=()=>customerMediaSqliteRows(sqlite,id).filter(row=>JSON.parse(row.payload)[0]!==target);
  const untouchedBefore=untouched();
  const history=()=>sqlite.prepare('SELECT * FROM np_closed_ledger_days WHERE store_id=?').all(id);
  const beforeHistory=history();
  const subject=(await readScopedCustomerProfile(db,owner,id,target,r.revision)).customer;
  assert.equal(subject.photo,portrait);assert.equal(subject.bottleKeeps.length,2);assert.equal(subject.bottleKeeps[0].photo,bottle);
  assert.equal(subject.creditLimit,undefined);assert.equal(subject.creditEnabled,undefined);assert.equal(subject.createdByUid,undefined);
  assert.equal(r.state.customers.find(row=>row.id===target).photo,undefined);
  await assert.rejects(readScopedCustomerProfile(db,owner,id,target,r.revision-1),{code:'revision-conflict'});
  await assert.rejects(readScopedCustomerProfile(db,manager,id,target,r.revision),{code:'forbidden'});
  assert.equal((await readScopedCustomerProfile(db,manager,id,assigned,r.revision)).customer.photo,portrait);
  await assert.rejects(readScopedCustomerProfile(db,staff,id,target,r.revision),{code:'forbidden'});
  await assert.rejects(readScopedCustomerProfile(db,{uid:'outsider',email:'outside@example.test'},id,target,r.revision),{code:'store-access'});
  const step=async command=>r=await applyCommand(db,owner,id,args(r,command));
  await assert.rejects(step({type:'saveCustomer',customerId:target,customer:{creditLimit:0}}),{code:'invalid-command'});
  await assert.rejects(applyCommand(db,manager,id,args(r,{type:'saveCustomer',customerId:target,customer:{photo:alternate}})),{code:'forbidden'});
  // Omitted fields must preserve actual images; only the chosen target is hydrated.
  await step({type:'saveCustomer',customerId:target,customer:{name:'名前のみ更新'}});
  let full=await readState(db,owner,id),person=full.state.customers.find(row=>row.id===target);
  assert.equal(person.photo,portrait);assert.equal(person.creditLimit,2000);assert.deepEqual(person.bottleKeeps,subject.bottleKeeps);
  const operation=args(r,{type:'saveCustomer',customerId:target,customer:{photo:alternate,bottleKeeps:[{...person.bottleKeeps[1],quantity:0.5}, {...person.bottleKeeps[0],photo:''}]}});
  const prev=r.revision;
  r=await applyCommand(db,owner,id,operation);const replay=await applyCommand(db,owner,id,operation);
  assert.equal(r.revision,prev+1);assert.equal(replay.revision,r.revision);
  full=await readState(db,owner,id);person=full.state.customers.find(row=>row.id===target);
  assert.equal(person.photo,alternate);assert.equal(person.bottleKeeps[0].photo,alternate);assert.equal(person.bottleKeeps[1].photo,undefined);
  assert.ok(!r.state.customers.find(row=>row.id===target).photo);
  assert.deepEqual(untouched(),untouchedBefore);
  assert.deepEqual(history(),beforeHistory);
  assert.deepEqual(full.state.closedDays,fullBefore.state.closedDays);
  assert.equal(r.storage.bytes,Buffer.byteLength(JSON.stringify(full.state)));
  const audit=sqlite.prepare('SELECT payload FROM np_audit_events WHERE store_id=? AND operation_id=?').get(id,operation.operationId);
  assert.ok(audit);assert.ok(!audit.payload.includes('data:image'));assert.ok(JSON.parse(audit.payload).after.changedFields.includes('photo'));
  assert.equal(sqlite.prepare('SELECT COUNT(*) count FROM np_audit_events WHERE operation_id=?').get(operation.operationId).count,1);
  const change=(kind,slot,record,fields)=>({type:'saveCustomer',customerId:target,customer:{},
    bottleOperation:{kind,slot,expected:bottleKeepFacts(record),...fields}});
  await step(change('update',1,person.bottleKeeps[1],{quantity:0.25}));
  const updated=(await readScopedCustomerProfile(db,owner,id,target,r.revision)).customer;
  assert.equal(updated.bottleKeeps[0].photo,alternate);
  assert.equal(updated.bottleKeeps[1].quantity,0.25);
  await step(change('discard',0,updated.bottleKeeps[0],{reason:'期限管理のため廃棄'}));
  const afterDiscard=(await readScopedCustomerProfile(db,owner,id,target,r.revision)).customer;
  assert.deepEqual(afterDiscard.bottleKeeps,[updated.bottleKeeps[1]]);
  assert.equal(afterDiscard.photo,alternate);
  assert.deepEqual(untouched(),untouchedBefore);
  // Manager can register and edit their own photo-bearing profiles while closed.
  let own=await applyCommand(db,manager,id,args(r,{type:'saveCustomer',customer:{name:'新規担当',photo:portrait}}));
  const newId=own.state.customers.find(row=>row.name==='新規担当').id;
  assert.equal((await readScopedCustomerProfile(db,manager,id,newId,own.revision)).customer.photo,portrait);
  own=await applyCommand(db,manager,id,args(own,{type:'saveCustomer',customerId:newId,customer:{photo:''}}));
  assert.equal((await readScopedCustomerProfile(db,manager,id,newId,own.revision)).customer.photo,undefined);
  assert.equal(sqlite.prepare('SELECT COUNT(*) count FROM np_customer_media WHERE store_id=? AND customer_id=?').get(id,newId).count,0);
  const disabled=await applyCommand(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:own.revision,command:{type:'saveRolePolicy',policy:{manager:{label:'担当責任者',disabled:['customers']}}}});
  await assert.rejects(readScopedCustomerProfile(db,manager,id,newId,disabled.revision),{code:'forbidden'});
  await assert.rejects(applyCommand(db,manager,id,args(disabled,{type:'saveCustomer',customerId:newId,customer:{name:'権限停止中'}})),{code:'forbidden'});
});

test('missing targeted media and transactional failures block scoped customer changes without loss',async t=>{
  const {sqlite,db,id,target,r}=await fixture(t);
  const before=customerMediaSqliteRows(sqlite,id);
  const stateBefore=await readState(db,owner,id);
  // A failed insert inside the transaction must also roll back deletes and the CAS revision.
  sqlite.exec(`CREATE TRIGGER reject_scoped_photo BEFORE INSERT ON np_customer_media BEGIN SELECT RAISE(ABORT,'synthetic scoped photo error'); END;`);
  await assert.rejects(applyCommand(db,owner,id,args(r,{type:'saveCustomer',customerId:target,customer:{photo:alternate,bottleKeeps:[]}})),/synthetic scoped photo error/);
  sqlite.exec('DROP TRIGGER reject_scoped_photo');
  assert.deepEqual(customerMediaSqliteRows(sqlite,id),before);
  assert.deepEqual((await readState(db,owner,id)).state,stateBefore.state);
  assert.equal(sqlite.prepare('SELECT revision FROM np_stores WHERE id=?').get(id).revision,r.revision);
  sqlite.prepare('DELETE FROM np_customer_media WHERE store_id=? AND customer_id=? AND slot=-1').run(id,target);
  await assert.rejects(readScopedCustomerProfile(db,owner,id,target,r.revision),{code:'customer-media-incomplete'});
  await assert.rejects(applyCommand(db,owner,id,args(r,{type:'saveCustomer',customerId:target,customer:{name:'変更不可'}})),{code:'customer-media-incomplete'});
  assert.equal(sqlite.prepare('SELECT revision FROM np_stores WHERE id=?').get(id).revision,r.revision);
});
