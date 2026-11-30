import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {databaseAdapter} from './restore-drill.mjs';
import {createStore,listStores,inviteMember,applyCommand,migrateState,readState,listAudit} from './database.mjs';
import {createDemo} from '../docs/engine.mjs';

const owner={uid:'procurement-owner',email:'owner@example.test'},manager={uid:'procurement-manager',email:'manager@example.test'},staff={uid:'procurement-staff',email:'staff@example.test'};

test('cloud purchase receipts are revision-protected, idempotent and audited, with store role projection',async t=>{
 const sqlite=new DatabaseSync(':memory:');t.after(()=>sqlite.close());sqlite.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
 const db=databaseAdapter(sqlite),store=(await createStore(db,owner,'合成店舗')).store.id;
 for(const [actor,role] of [[manager,'manager'],[staff,'staff']]){await inviteMember(db,owner,store,actor.email,role);await listStores(db,actor);}
 const snapshot=createDemo('closed');const initial=snapshot.stock[0].quantity;
 let latest=await migrateState(db,owner,store,{operationId:'purchase-fixture-migration',snapshot});
 let serial=0;
 const call=async(actor,command,id=`purchase-operation-${++serial}`,expectedRevision=latest.revision)=>applyCommand(db,actor,store,{operationId:id,expectedRevision,command});
 latest=await call(owner,{type:'saveSupplier',name:'合成仕入先',contact:'購買担当',enabled:true,reason:'登録'});
 const supplierId=latest.state.procurement.suppliers[0].id;
 await assert.rejects(call(staff,{type:'requestPurchaseOrder',supplierId,lines:[{stockId:snapshot.stock[0].id,quantity:5,unitCost:100}],reason:'補充'}),{code:'forbidden'});
 latest=await call(manager,{type:'requestPurchaseOrder',supplierId,lines:[{stockId:snapshot.stock[0].id,quantity:5,unitCost:100}],reason:'補充'});
 const orderId=latest.state.procurement.orders[0].id;
 await assert.rejects(call(manager,{type:'approvePurchaseOrder',orderId,reason:'確認'}),{code:'forbidden'});
 latest=await call(owner,{type:'approvePurchaseOrder',orderId,reason:'確認'});
 const receipt={type:'receivePurchaseOrder',orderId,lines:[{lineId:latest.state.procurement.orders[0].lines[0].id,quantity:3}],reason:'第一便の検品'};
 const priorRevision=latest.revision,operationId='purchase-receipt-replay';
 latest=await call(manager,receipt,operationId,priorRevision);
 const replay=await call(manager,receipt,operationId,priorRevision);assert.equal(replay.revision,latest.revision);assert.equal(replay.state.stock[0].quantity,initial+3);
 await assert.rejects(call(manager,{...receipt,reason:'重複した別の端末'},'different-purchase-receipt',priorRevision),{code:'revision-conflict'});
 const read=await readState(db,owner,store);assert.equal(read.state.stock[0].quantity,initial+3);assert.equal(read.state.procurement.orders[0].receipts.length,1);
 assert.equal((await readState(db,staff,store)).state.procurement,undefined);
 const audit=await listAudit(db,owner,store);assert.equal(audit.events.filter(row=>row.action==='receivePurchaseOrder').length,1);
 assert.equal(audit.events.find(row=>row.action==='receivePurchaseOrder').actor.id,manager.uid);
});
