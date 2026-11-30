import test from 'node:test';
import assert from 'node:assert/strict';
import {apply,createDemo,quote,summary,previewPartialRefund,previewRefundAuthorization} from '../docs/engine.mjs';
import {approvalStatus,refundApprovalEnabled,refundApprovalLifetime,validRefundApprovalSnapshot} from '../docs/refund-approval.mjs';
import {validateSnapshot,verifyCommand,projectState} from '../server/policy.mjs';
import {readDemoBackup,writeDemoBackup} from '../docs/demo-backup.mjs';
const date='2026-11-30',at=Date.parse(`${date}T20:00:00+09:00`);
const A={id:'admin-a',label:'申請者A',role:'admin'},B={id:'admin-b',label:'承認者B',role:'admin'},C={id:'manager-c',label:'店長C',role:'manager'};
const run=(s,a,offset=0,actor=A)=>apply(s,a,at+offset,actor);
function fixture(){let s=run(createDemo('closed',at),{type:'open',date,openingCash:20000});s=run(s,{type:'seat',tableIds:['a1'],guests:1,setId:'set60'},1);const id=s.tickets[0].id;s=run(s,{type:'order',ticketId:id,items:[{menuId:'highball',quantity:1},{menuId:'castDrink',quantity:1,castIds:['cast2']}]},2);return run(s,{type:'settle',ticketId:id,payments:[{method:'cash',amount:quote(s,id).total}]},3);}
const enabled=s=>run(s,{type:'enableRefundApproval',reason:'内部統制'},4);
const cancel=(s,mode='actualRefund')=>({type:'cancelSettlement',ticketId:s.tickets[0].id,mode,expectedRevision:s.tickets[0].settlementRevision??0,expectedPaymentsCorrectedAt:s.tickets[0].paymentsCorrectedAt??0,reason:'元のお客様へ返金'});
const partial=s=>{const t=s.tickets[0],lineId=t.lines.find(row=>row.menuId==='castDrink').id,p=previewPartialRefund(s,t,lineId,at);return {type:'refundSettledLine',ticketId:t.id,lineId,method:'cash',reason:'一部の商品を返金',expectedAmount:p.amount,expectedTotal:p.totals.total,expectedRevision:t.settlementRevision??0,expectedPaymentsCorrectedAt:t.paymentsCorrectedAt??0};};
const request=(s,refundAction,offset=5,actor=A)=>run(s,{type:'requestRefundApproval',refundAction},offset,actor);
const review=(s,id,decision='approve',offset=6,actor=B)=>run(s,{type:'reviewRefundApproval',approvalId:id,decision,reason:'確認結果'},offset,actor);
const execute=(s,id,confirm=true,offset=7,actor=A)=>run(s,{type:'executeRefundApproval',approvalId:id,reason:'照合を完了',confirmExternal:confirm},offset,actor);

test('full refund requires distinct requester/approver and separately records exact confirmed external payment once',async()=>{
 let s=enabled(fixture()),action=cancel(s),cash=summary(s).expectedCash,sales=summary(s).sales,stock=structuredClone(s.stock);
 assert.throws(()=>run(s,action,5),/二者承認/);assert.throws(()=>verifyCommand('manager',{type:'requestRefundApproval',refundAction:action},s),/権限/);
 const immutable=previewRefundAuthorization(s,action,at+5,A);s=request(s,action);const id=s.refundApproval.entries[0].id;
 assert.deepEqual(s.refundApproval.entries[0].snapshot,immutable);assert.equal(approvalStatus(s.refundApproval.entries[0],at+5),'pending');assert.equal(summary(s).sales,sales);assert.equal(summary(s).expectedCash,cash);assert.deepEqual(s.stock,stock);
 assert.throws(()=>request(s,action,6),/未処理/);assert.throws(()=>review(s,id,'approve',6,A),/異なる/);assert.throws(()=>review(s,id,'approve',6,C),/権限|管理者|許可/);assert.throws(()=>execute(s,id,true),/承認済み/);
 s=review(s,id);assert.throws(()=>run(s,{type:'correctSettledTicketPayments',ticketId:action.ticketId,payments:[],reason:'誤記'},7),/承認済み/);assert.throws(()=>run(s,{type:'close',actualCash:cash},7),/未処理の実返金/);assert.equal(summary(s).sales,sales);assert.equal(summary(s).expectedCash,cash);assert.equal(s.refundApproval.entries[0].history[1].actor.id,B.id);
 assert.throws(()=>execute(s,id,false),/資金移動/);s=execute(s,id);assert.equal(summary(s).expectedCash,cash-sales);assert.equal(summary(s).sales,0);assert.equal(s.cancelledSettlements.length,1);
 assert.equal(approvalStatus(s.refundApproval.entries[0],at+8),'executed');assert.equal(s.refundApproval.entries[0].history.at(-1).resultId,s.cancelledSettlements[0].id);assert.equal(s.auditLog[0].action,'cancelSettlement');assert.equal(s.auditLog[0].after.refundApproval.reviewed.actor.id,B.id);
 assert.throws(()=>execute(s,id,true,9),/承認済み/);assert.ok(validRefundApprovalSnapshot(s));validateSnapshot(s);
 assert.equal(projectState(s,'manager','manager-c').refundApproval,undefined);
 const restored=await readDemoBackup(await writeDemoBackup(s));assert.equal(restored.snapshot.refundApproval.entries[0].history.at(-1).resultId,s.cancelledSettlements[0].id);
});

test('partial refund workflow preserves tax/commission/stock until one-time execution, with immutable quote',()=>{
 let s=enabled(fixture()),action=partial(s),sales=summary(s).sales,cash=summary(s).expectedCash;assert.throws(()=>run(s,action,5),/二者承認/);
 s=request(s,action);const row=s.refundApproval.entries[0],id=row.id;assert.equal(row.snapshot.refundPayments.cash,action.expectedAmount);assert.equal(row.snapshot.after.total,action.expectedTotal);assert.ok(row.snapshot.stockReturns.length>0);
 s=review(s,id);assert.equal(summary(s).sales,sales);assert.equal(s.partialRefunds?.length??0,0);s=execute(s,id,true);assert.equal(summary(s).sales,sales-action.expectedAmount);assert.equal(summary(s).expectedCash,cash-action.expectedAmount);assert.equal(s.partialRefunds.length,1);assert.deepEqual(s.refundApproval.entries[0].snapshot,row.snapshot);assert.ok(validRefundApprovalSnapshot(s));
});

test('revised payment, amount, or target business day invalidates approval and no money is recorded',()=>{
 let s=enabled(fixture());const action=partial(s);s=request(s,action);const id=s.refundApproval.entries[0].id;
 const changed=structuredClone(s);changed.tickets[0].paymentsCorrectedAt=at+6;
 assert.throws(()=>review(changed,id),/更新/);assert.equal(changed.partialRefunds?.length??0,0);
 s=review(s,id);const altered=structuredClone(s);altered.tickets[0].settlementRevision++;assert.throws(()=>execute(altered,id,true),/更新/);assert.equal(altered.partialRefunds?.length??0,0);
 const nextDate=structuredClone(s);nextDate.day.date='2026-12-01';assert.throws(()=>execute(nextDate,id,true),/変更|営業日|更新/);
 assert.throws(()=>execute(s,id,true,5+refundApprovalLifetime),/期限/);
 s=review(s,id,'expire',5+refundApprovalLifetime,B);assert.equal(approvalStatus(s.refundApproval.entries[0],at+5+refundApprovalLifetime),'expired');assert.ok(validRefundApprovalSnapshot(s));
});

test('withdraw/reject and disabling policy also require the right identity; browser imports invalidate unresolved approvals',()=>{
 let s=enabled(fixture());s=request(s,cancel(s));let id=s.refundApproval.entries[0].id;
 assert.throws(()=>review(s,id,'withdraw',6,B),/本人/);assert.throws(()=>review(s,id,'reject',6,A),/異なる/);s=review(s,id,'reject',6,B);assert.equal(s.refundApproval.entries[0].history.at(-1).type,'rejected');
 s=request(s,cancel(s),7);id=s.refundApproval.entries[0].id;s=review(s,id,'approve',8);const migrated=validateSnapshot(s);
 assert.equal(migrated.refundApproval.entries[0].history.at(-1).type,'invalidated');assert.ok(validRefundApprovalSnapshot(migrated));assert.throws(()=>execute(migrated,id,true,9),/承認済み/);
 assert.throws(()=>request(s,{type:'disableRefundApproval',reason:'設定変更'},9),/すべて処理/);
 s=review(s,id,'withdraw',9,A);s=request(s,{type:'disableRefundApproval',reason:'二人で設定変更'},10);id=s.refundApproval.entries[0].id;
 assert.throws(()=>review(s,id,'approve',11,A),/異なる/);s=review(s,id,'approve',11,B);assert.equal(refundApprovalEnabled(s),true);
 s=execute(s,id,false,12,A);assert.equal(refundApprovalEnabled(s),false);assert.ok(validRefundApprovalSnapshot(s));s=run(s,cancel(s,'accountingCorrection'),13);assert.equal(s.cancelledSettlements.length,1);validateSnapshot(s);
});
