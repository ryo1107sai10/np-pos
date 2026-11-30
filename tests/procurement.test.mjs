import test from 'node:test';
import assert from 'node:assert/strict';
import {apply,createDemo,summary,exportStoreConfiguration} from '../docs/engine.mjs';
import {purchaseCancellationBlocker} from '../docs/inventory-operations.mjs';
import {getProcurement,receivedQuantity,remainingQuantity,outstandingProcurement,reorderSuggestion,purchaseOrderAmount,validateProcurementSnapshot} from '../docs/procurement.mjs';
import {verifyCommand,validateSnapshot,projectState} from '../server/policy.mjs';
import {writeDemoBackup,readDemoBackup} from '../docs/demo-backup.mjs';
const base=Date.parse('2026-11-30T10:00:00+09:00');
const admin={id:'a',label:'管理者',role:'admin'},manager={id:'m',label:'担当者',role:'manager'},staff={id:'s',label:'ホール',role:'staff'};
function setup(){
 let state=createDemo('closed',base);let now=base;
 const run=(command,actor=admin)=>{state=apply(state,command,++now,actor);return state;};
 run({type:'saveSupplier',name:'仕入先テスト',contact:'営業窓口',memo:'定期仕入',enabled:true,reason:'新規登録'});
 const supplier=()=>state.procurement.suppliers[0];
 const order=()=>state.procurement.orders[0];
 const stock=()=>state.stock[0];
 const request=(lines=[{stockId:stock().id,quantity:2.5,unitCost:1000.2}])=>run({type:'requestPurchaseOrder',supplierId:supplier().id,lines,dueDate:'2026-12-01',reason:'補充'},manager);
 const approve=()=>run({type:'approvePurchaseOrder',orderId:order().id,reason:'内容確認'},admin);
 const receive=(quantity,lineId=order().lines[0].id)=>run({type:'receivePurchaseOrder',orderId:order().id,lines:[{lineId,quantity}],reason:'納品検品'},manager);
 const reverse=()=>run({type:'cancelPurchaseReceipt',orderId:order().id,receiptId:order().receipts.at(-1).id,reason:'数量の訂正'},admin);
 return {run,request,approve,receive,reverse,supplier,order,stock,get:()=>state};
}
test('supplier and PO approval do not alter stock or drawer; partial receipts use approved cost and complete exactly once',()=>{
 const h=setup(),initial=structuredClone(h.stock()),cash=summary(h.get()).expectedCash;
 h.request();assert.equal(h.order().status,'requested');assert.equal(outstandingProcurement(h.get(),initial.id),2.5);assert.deepEqual(h.stock(),initial);
 assert.equal(purchaseOrderAmount(h.order()),2501);
 assert.throws(()=>h.receive(1),/承認済み/);
 h.approve();assert.equal(h.order().status,'approved');assert.deepEqual(h.stock(),initial);
 h.receive(.5);const first=h.order().receipts[0];assert.equal(h.order().status,'partial');assert.equal(remainingQuantity(h.order(),h.order().lines[0]),2);
 assert.equal(h.stock().quantity,initial.quantity+.5);assert.equal(h.stock().value,initial.value+500.1);
 assert.equal(h.get().movements[0].purchaseReceiptId,first.id);assert.equal(h.get().movements[0].purchaseOrderId,h.order().id);
 assert.equal(h.get().movements[0].unitCost,1000.2);assert.equal(summary(h.get()).expectedCash,cash);
 const before=h.get();assert.throws(()=>h.receive(2.000001),/超え/);assert.equal(h.get(),before);
 h.receive(2);assert.equal(h.stock().quantity,initial.quantity+2.5);assert.equal(h.stock().value,initial.value+2500.5);assert.equal(h.order().status,'received');
 assert.equal(outstandingProcurement(h.get(),initial.id),0);assert.throws(()=>h.receive(.1),/承認済み/);
 assert.equal(h.get().auditLog[0].action,'receivePurchaseOrder');assert.equal(h.get().auditLog[0].actor.id,'m');
 validateProcurementSnapshot(h.get());validateSnapshot(h.get());
});
test('receipt reversal is explicit, atomic and restores only the linked remaining commitment',()=>{
 const h=setup(),initial=structuredClone(h.stock());h.request();h.approve();h.receive(.5);
 const original=h.get().movements[0];assert.match(purchaseCancellationBlocker(h.get(),original),/発注書/);
 assert.throws(()=>h.run({type:'recordStockOperation',kind:'purchaseCancellation',stockId:initial.id,purchaseId:original.id,reason:'誤記'}),/発注書/);
 h.reverse();assert.equal(h.order().status,'approved');assert.equal(receivedQuantity(h.order(),h.order().lines[0].id),0);assert.equal(h.stock().quantity,initial.quantity);assert.equal(h.stock().value,initial.value);
 assert.equal(h.get().movements[0].reversesId,original.id);assert.ok(h.order().receipts[0].reversedAt);
 assert.throws(()=>h.reverse(),/未取消/);validateProcurementSnapshot(h.get());
 h.receive(1);h.run({type:'cancelPurchaseOrder',orderId:h.order().id,reason:'残りの納品を停止'});assert.equal(h.order().status,'cancelled');assert.equal(h.stock().quantity,initial.quantity+1);
 assert.equal(outstandingProcurement(h.get(),initial.id),0);assert.throws(()=>h.receive(1),/承認済み/);h.reverse();assert.equal(h.order().status,'cancelled');assert.equal(h.stock().quantity,initial.quantity);
 validateProcurementSnapshot(h.get());
});
test('supplier deactivation preserves old names and blocks new requests; stock unit cannot change during unfinished order',()=>{
 const h=setup(),before=h.supplier().name;h.request();
 h.run({type:'saveSupplier',supplierId:h.supplier().id,name:'改名後',contact:'',memo:'',enabled:false,reason:'取引停止'});
 assert.equal(h.order().supplierName,before);assert.throws(()=>h.request(),/有効な仕入先/);assert.throws(()=>h.approve(),/停止中/);
 const settings=exportStoreConfiguration(h.get()).settings;
 settings.stock[0].unit='異なる単位';assert.throws(()=>h.run({type:'saveStoreSettings',settings}),/未入庫の発注/);
 h.run({type:'cancelPurchaseOrder',orderId:h.order().id,reason:'停止'});assert.equal(h.order().status,'cancelled');
});
test('multi-line receipt failure leaves whole state unchanged; receipt links validate on migration and backups',async()=>{
 const h=setup(),other=h.get().stock[1],initial=h.stock();h.request([{stockId:initial.id,quantity:1,unitCost:5},{stockId:other.id,quantity:2,unitCost:10}]);h.approve();
 const previous=h.get();assert.throws(()=>h.run({type:'receivePurchaseOrder',orderId:h.order().id,lines:[{lineId:h.order().lines[0].id,quantity:1},{lineId:h.order().lines[1].id,quantity:3}],reason:'誤検品'},manager),/超え/);assert.equal(h.get(),previous);
 h.run({type:'receivePurchaseOrder',orderId:h.order().id,lines:h.order().lines.map(line=>({lineId:line.id,quantity:line.quantity})),reason:'検品完了'},manager);validateProcurementSnapshot(h.get());
 const migrated=validateSnapshot(h.get());assert.equal(migrated.procurement.orders[0].createdBy.id,'imported-browser');assert.equal(migrated.procurement.orders[0].receipts[0].receivedBy.id,'imported-browser');
 const broken=structuredClone(h.get());broken.procurement.orders[0].receipts[0].lines[0].movementId='stock-forged';assert.throws(()=>validateSnapshot(broken),/営業データ/);
 const backup=await writeDemoBackup(h.get());assert.deepEqual((await readDemoBackup(backup)).snapshot.procurement,h.get().procurement);
 await assert.rejects(writeDemoBackup(broken),/バックアップ/);
});
test('authorization and projection hide procurement from staff and restricted managers; no duplicate reorder proposals',()=>{
 const h=setup(),state=h.get();const request={type:'requestPurchaseOrder',supplierId:h.supplier().id,lines:[{stockId:h.stock().id,quantity:2,unitCost:2}],reason:'補充'};
 assert.throws(()=>verifyCommand('staff',request,state),{code:'forbidden'});assert.throws(()=>apply(state,request,base+10,staff),/権限/);
 assert.doesNotThrow(()=>verifyCommand('manager',request,state));assert.throws(()=>verifyCommand('manager',{type:'saveSupplier',name:'禁止',enabled:true,reason:'登録'},state),{code:'forbidden'});
 assert.equal(projectState(state,'staff',staff.id).procurement,undefined);
 const denied={...state,rolePolicy:{manager:{label:'制限',disabled:['inventory']}}};assert.equal(projectState(denied,'manager',manager.id).procurement,undefined);assert.throws(()=>verifyCommand('manager',request,denied),{code:'forbidden'});
 const local=structuredClone(state);const stock=local.stock[0];stock.minimum=stock.quantity+1;stock.maximum=stock.quantity+5;assert.equal(reorderSuggestion(local,stock),5);
 const requested=apply(local,request,base+50,manager);assert.equal(reorderSuggestion(requested,requested.stock[0]),0);
});

test('zero-stock item cannot be deleted while an order references unfinished quantities',()=>{
 const h=setup(),id='stock-343c2c93-de88-4a0b-854b-9f38ba5eecb1';
 const settings=exportStoreConfiguration(h.get()).settings;settings.stock.push({id,name:'合成仕入品',unit:'個',minimum:0,defaultUnitCost:10});
 h.run({type:'saveStoreSettings',settings});h.request([{stockId:id,quantity:1,unitCost:10}]);
 const removeSettings=exportStoreConfiguration(h.get()).settings;removeSettings.stock=removeSettings.stock.filter(row=>row.id!==id);
 assert.throws(()=>h.run({type:'saveStoreSettings',settings:removeSettings,removeStockIds:[id]}),/未入庫の発注/);
 h.run({type:'cancelPurchaseOrder',orderId:h.order().id,reason:'発注停止'});h.run({type:'saveStoreSettings',settings:removeSettings,removeStockIds:[id]});
 assert.equal(h.get().stock.some(row=>row.id===id),false);assert.equal(h.order().lines[0].stockName,'合成仕入品');validateProcurementSnapshot(h.get());
});
