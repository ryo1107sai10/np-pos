import test from 'node:test';
import assert from 'node:assert/strict';
import {apply,createDemo,quote,summary,previewPartialRefund,getSettlementPaymentFees} from '../docs/engine.mjs';
import {getReportDay,getReportPeriod} from '../docs/report-period.mjs';
import {buildFreeeCsv} from '../docs/freee-export.mjs';
import {buildCustomAccountingCsv} from '../docs/accounting-csv.mjs';
import {openTerminalPlan,currentAttempt,validTerminalPaymentSnapshot} from '../docs/terminal-payments.mjs';
import {validRefundApprovalSnapshot} from '../docs/refund-approval.mjs';
import {readDemoBackup,writeDemoBackup} from '../docs/demo-backup.mjs';
import {validateSnapshot,verifyCommand} from '../server/policy.mjs';

const date='2026-11-30',nextDate='2026-12-01',now=Date.parse(date+'T21:00:00+09:00'),tomorrow=now+86_400_000;
const A={id:'admin-a',label:'申請者A',role:'admin'},B={id:'admin-b',label:'承認者B',role:'admin'};
const run=(s,a,at=now,actor=A)=>apply(s,a,at,actor);
const cardFeeSettings={enabled:false,rateBps:0,brands:[{id:'visa',name:'Visa',method:'card',rateBps:0},{id:'qrpay',name:'QR Pay',method:'qr',rateBps:0}]};
function fixture({duplicateCard=false,terminal=false,depositAmount=0}={}){
  let s=run(createDemo('closed',now),{type:'open',date,openingCash:1000});
  s=run(s,{type:'saveCardFeeSettings',settings:cardFeeSettings});
  s=run(s,{type:'seat',tableIds:['a1'],guests:1,setId:'set60'});
  const ticketId=s.tickets[0].id;
  s=run(s,{type:'order',ticketId,items:[{menuId:'castDrink',quantity:3,castIds:['cast2']}]});
  if(depositAmount)s=run(s,{type:'deposit',ticketId,method:'cash',amount:depositAmount});
  const due=quote(s,ticketId).remaining,card=Math.floor((due-1000)/2),qr=due-1000-card;
  const payments=[{method:'cash',amount:1000},...(duplicateCard?[{method:'card',brandId:'visa',amount:3000},{method:'card',brandId:'visa',amount:card-3000}]:[{method:'card',brandId:'visa',amount:card}]),{method:'qr',brandId:'qrpay',amount:qr}];
  let terminalPlanId;
  if(terminal){
    s=run(s,{type:'saveTerminalPaymentControl',enabled:true,reason:'端末記録'});
    s=run(s,{type:'beginTerminalPlan',ticketId,payments,expectedDue:due,expectedCardFee:0});
    const p=openTerminalPlan(s,ticketId);terminalPlanId=p.id;
    for(const index of [1,2]){
      s=run(s,{type:'beginTerminalAttempt',planId:p.id,rowIndex:index},now+index*10);
      s=run(s,{type:'resolveTerminalAttempt',planId:p.id,attemptId:currentAttempt(openTerminalPlan(s,ticketId),index).id,reference:'TX-'+index,result:'confirmed',reason:'端末明細を照合済み'},now+index*10+1);
    }
  }
  return run(s,{type:'settle',ticketId,payments,expectedCardFee:0,...(terminalPlanId&&{terminalPlanId})},now+50);
}
const line=t=>t.lines.find(row=>row.menuId==='castDrink');
function command(s,quantity,refundPayments,at=now+100,t=s.tickets[0]){
  const {amount,totals}=previewPartialRefund(s,t,line(t).id,at,quantity);
  return {type:'refundSettledLine',method:'mixed',refundPayments,ticketId:t.id,lineId:line(t).id,reason:'複数の元決済手段から返金済み',
    refundQuantity:quantity,expectedQuantity:line(t).quantity,expectedAmount:amount,expectedTotal:totals.total,expectedRevision:t.settlementRevision??0,expectedPaymentsCorrectedAt:t.paymentsCorrectedAt??0};
}
test('mixed-only refund succeeds with exact three tender allocation, original tender, drawer, tax, commission, stock, and accounting journals',async()=>{
  const initial=fixture(),ticket=initial.tickets[0],before=ticket.payments,drawer=summary(initial).expectedCash;
  const p=previewPartialRefund(initial,ticket,line(ticket).id,now+100,3);
  assert.deepEqual(p.options,[]);assert.equal(p.mixed,true);
  const refundPayments={cash:1000,card:3000,qr:p.amount-4000},action=command(initial,3,refundPayments);
  verifyCommand('admin',action,initial);
  const s=run(initial,action,now+100),record=s.partialRefunds[0];
  assert.deepEqual(record.refundPayments,refundPayments);assert.deepEqual(record.paymentChange.before,before);
  assert.equal(record.paymentChange.reductions.length,3);
  assert.deepEqual(record.paymentChange.after,s.tickets[0].payments);
  assert.ok(!s.tickets[0].payments.some(row=>row.method==='cash'));
  for(const row of s.tickets[0].payments){
    const original=before.find(p=>p.id===row.id);assert.deepEqual(row,{...original,amount:original.amount-refundPayments[row.method]});
  }
  const cash=s.cashMovements.find(row=>row.id===record.cashMovementId);
  assert.equal(cash.amount,1000);assert.equal(summary(s).expectedCash,drawer-1000);
  assert.equal(summary(s).sales,p.totals.total);assert.deepEqual(summary(s).payments,summary(initial).payments);
  assert.equal(summary(s).commission.length,0);assert.equal(record.quantityChange.refundQuantity,3);
  assert.deepEqual(getReportDay(s).current.refunds,refundPayments);
  const period=getReportPeriod(s,{mode:'day',date});
  for(const mode of ['daily','tickets'])assert.equal(buildFreeeCsv(period,{mode}).salesTotal,p.totals.total);
  assert.match(buildCustomAccountingCsv(s,period,'tickets','テスト').data,/-1000/);
  assert.deepEqual(s.auditLog[0].after.refund.paymentReductions,record.paymentChange.reductions);
  validateSnapshot(s);
  const restored=await readDemoBackup(await writeDemoBackup(s));assert.deepEqual(restored.snapshot.partialRefunds,s.partialRefunds);
  // Altering a paid row's original metadata, reduction ID, or amount must invalidate replays.
  for(const corrupt of [
    row=>row.paymentChange.reductions[0].paymentId='missing',
    row=>row.paymentChange.after[0].brandName='改変',
    row=>row.paymentChange.before[0].amount++,
    row=>row.refundPayments.card++,
    row=>delete row.paymentChange,
  ]){const copy=structuredClone(s);corrupt(copy.partialRefunds[0]);assert.throws(()=>validateSnapshot(copy),/営業データ/);}
});
test('allocation shape, sum, original tender caps, drawer balance, and ambiguous same-method external rows are enforced',()=>{
  let s=fixture(),ticket=s.tickets[0],p=previewPartialRefund(s,ticket,line(ticket).id,now+100,1);
  const good=command(s,1,{cash:1000,card:p.amount-1000,qr:0});
  for(const bad of [{cash:1,card:0,qr:0},{cash:1000.5,card:p.amount-1000.5,qr:0},{cash:1000,card:p.amount-1000},{cash:-1,card:p.amount+1,qr:0},{cash:0,card:p.amount,qr:0},{cash:1000,card:p.amount-1000,qr:0,other:0}]){
    assert.throws(()=>verifyCommand('admin',{...good,refundPayments:bad},s));assert.throws(()=>run(s,{...good,refundPayments:bad},now+100),/決済方法/);
  }
  assert.throws(()=>run(s,{...good,refundPayments:{cash:1001,card:p.amount-1001,qr:0}},now+100),/元の決済方法/);
  s=run(s,{type:'recordCashMovement',kind:'expense',category:'supplies',amount:1500,reason:'備品購入'},now+90);
  assert.throws(()=>run(s,good,now+100),/レジの理論残高/);
  assert.equal(previewPartialRefund(s,s.tickets[0],line(ticket).id,now+100,1).caps.cash,500);
  const duplicate=fixture({duplicateCard:true}),t=duplicate.tickets[0],preview=previewPartialRefund(duplicate,t,line(t).id,now+100,1);
  assert.equal(preview.caps.card,0);assert.ok(!preview.options.includes('card'));
  assert.throws(()=>run(duplicate,command(duplicate,1,{cash:100,card:100,qr:preview.amount-200}),now+100),/元の決済方法/);
  validateSnapshot(run(duplicate,command(duplicate,1,{cash:100,card:0,qr:preview.amount-100}),now+100));
});
test('sequential quantity refunds spanning closed day preserve original tender, current cash ledger, and remain reconstructable',()=>{
  let s=fixture(),t=s.tickets[0];
  s=run(s,command(s,1,{cash:300,card:1000,qr:680}),now+100);
  const first=structuredClone(s.partialRefunds[0]);
  s=run(s,{type:'depart',ticketId:t.id},now+110);s=run(s,{type:'close',actualCash:summary(s).expectedCash},now+120);
  const closed=structuredClone(s.closedDays[0]);
  s=run(s,{type:'open',date:nextDate,openingCash:2000},tomorrow);
  t=s.closedDays[0].ticketSnapshots[0];const p=previewPartialRefund(s,t,line(t).id,tomorrow+1,2);
  const second={cash:400,card:2000,qr:p.amount-2400};
  s=run(s,command(s,2,second,tomorrow+1,t),tomorrow+1);
  assert.deepEqual(s.partialRefunds[1],first);assert.deepEqual(s.partialRefunds[0].paymentChange.before,first.paymentChange.after);
  assert.equal(s.closedDays[0].expectedCash,closed.expectedCash);
  assert.deepEqual(s.closedDays[0].payments,closed.payments);
  assert.equal(summary(s).expectedCash,1600);
  assert.deepEqual(getReportDay(s,nextDate).current.refunds,second);
  const period=getReportPeriod(s,{mode:'range',start:date,end:nextDate});
  assert.equal(buildFreeeCsv(period,{mode:'tickets'}).salesTotal,s.closedDays[0].sales);
  validateSnapshot(s);
});
test('two-person authorization freezes exact mixed tender allocation and row evidence, rejects stale or repeated execution',()=>{
  let s=fixture(),t=s.tickets[0];
  s=run(s,{type:'enableRefundApproval',reason:'二者承認'},now+70);
  const p=previewPartialRefund(s,t,line(t).id,now+100,2);
  const action=command(s,2,{cash:500,card:2000,qr:p.amount-2500});
  assert.throws(()=>run(s,action,now+100),/二者承認/);
  verifyCommand('admin',{type:'requestRefundApproval',refundAction:action},s);
  s=run(s,{type:'requestRefundApproval',refundAction:action},now+100,A);
  const entry=s.refundApproval.entries[0],id=entry.id;
  assert.deepEqual(entry.snapshot.refundPayments,action.refundPayments);
  assert.throws(()=>run(s,{type:'reviewRefundApproval',approvalId:id,decision:'approve',reason:'確認'},now+110,A),/異なる/);
  s=run(s,{type:'reviewRefundApproval',approvalId:id,decision:'approve',reason:'確認'},now+110,B);
  const execute={type:'executeRefundApproval',approvalId:id,reason:'返金を照合済み',confirmExternal:true};
  const altered=structuredClone(s);altered.refundApproval.entries[0].command.refundPayments.cash++;altered.refundApproval.entries[0].command.refundPayments.card--;
  assert.throws(()=>run(altered,execute,now+120,A),/変更/);
  assert.ok(!validRefundApprovalSnapshot(altered));
  assert.throws(()=>run(s,{...execute,confirmExternal:false},now+120,A),/資金移動/);
  s=run(s,execute,now+120,A);
  assert.deepEqual(s.partialRefunds[0].refundPayments,action.refundPayments);
  assert.deepEqual(s.partialRefunds[0].paymentChange.before,entry.snapshot.before.payments);
  assert.deepEqual(s.partialRefunds[0].paymentChange.after,entry.snapshot.after.payments);
  assert.ok(validRefundApprovalSnapshot(s));validateSnapshot(s);
  assert.throws(()=>run(s,execute,now+130,A),/承認済み/);
});
test('manual terminal plan and original confirmed external references stay immutable after mixed refund',()=>{
  let s=fixture({terminal:true}),t=s.tickets[0];
  const plan=structuredClone(s.terminalPaymentPlans[0]),p=previewPartialRefund(s,t,line(t).id,now+100,3);
  s=run(s,command(s,3,{cash:1000,card:2500,qr:p.amount-3500}),now+100);
  assert.deepEqual(s.terminalPaymentPlans[0],plan);
  assert.equal(s.terminalPaymentPlans[0].attempts[0].reference,'TX-1');
  assert.equal(s.terminalPaymentPlans[0].attempts[1].reference,'TX-2');
  assert.ok(validTerminalPaymentSnapshot(s,{quote,fees:getSettlementPaymentFees}));
  validateSnapshot(s);
});
test('retained no-surcharge advance remains intact across prior-day mixed refund and accounting journals',async()=>{
  let s=fixture({terminal:true,depositAmount:2000}),t=s.tickets[0],snapshot=structuredClone(t.deposits),prior=summary(s);
  s=run(s,{type:'depart',ticketId:t.id},now+60);s=run(s,{type:'close',actualCash:summary(s).expectedCash},now+70);
  const closed=structuredClone(s.closedDays[0]);
  s=run(s,{type:'open',date:nextDate,openingCash:5000},tomorrow);
  t=s.closedDays[0].ticketSnapshots[0];const p=previewPartialRefund(s,t,line(t).id,tomorrow+1,3);
  const action=command(s,3,{cash:1000,card:3000,qr:p.amount-4000},tomorrow+1,t);
  s=run(s,action,tomorrow+1);
  const receipt=s.closedDays[0].ticketSnapshots[0],record=s.partialRefunds[0];
  assert.deepEqual(receipt.deposits,snapshot);assert.deepEqual(record.original.deposits,snapshot);assert.deepEqual(record.result.deposits,snapshot);
  assert.equal(receipt.settlement.paid,p.totals.total-2000);assert.equal(receipt.settlement.deposit,2000);assert.equal(receipt.settlement.remaining,0);
  assert.equal(summary(s).expectedCash,4000);assert.equal(s.closedDays[0].expectedCash,closed.expectedCash);
  assert.deepEqual(s.closedDays[0].depositsReceived,prior.depositsReceived);
  assert.equal(getReportDay(s,nextDate).actualRefunds[0].receipt.deposits.length,0);
  const period=getReportPeriod(s,{mode:'range',start:date,end:nextDate});
  const journal=buildFreeeCsv(period,{mode:'tickets'});assert.equal(journal.salesTotal,receipt.settlement.total);assert.match(journal.csv,/前受金/);
  assert.match(buildCustomAccountingCsv(s,period,'tickets','テスト').data,/-1000/);
  assert.ok(validTerminalPaymentSnapshot(s,{quote,fees:getSettlementPaymentFees}));validateSnapshot(s);
  const backup=await readDemoBackup(await writeDemoBackup(s));assert.deepEqual(backup.snapshot.partialRefunds,s.partialRefunds);
  const corrupted=structuredClone(s);corrupted.partialRefunds[0].result.deposits[0].amount++;assert.throws(()=>validateSnapshot(corrupted));
});
test('refund may exhaust final tender but not retained advance; fee-bearing final tender requires its explicit row',()=>{
  let s=run(createDemo('closed',now),{type:'open',date,openingCash:20000});
  s=run(s,{type:'seat',tableIds:['a1'],guests:1,setId:'set60'});const ticketId=s.tickets[0].id;
  s=run(s,{type:'order',ticketId,items:[{menuId:'castDrink',quantity:1,castIds:['cast2']}]});
  const total=quote(s,ticketId).total;
  const withDeposit=run(s,{type:'deposit',ticketId,method:'cash',amount:total-1980});
  let settled=run(withDeposit,{type:'settle',ticketId,payments:[{method:'cash',amount:1000},{method:'card',amount:980}]},now+1);
  settled=run(settled,command(settled,1,{cash:1000,card:980,qr:0}),now+100);
  assert.equal(settled.tickets[0].settlement.total,total-1980);assert.equal(settled.tickets[0].settlement.paid,0);
  assert.equal(settled.tickets[0].payments.length,0);assert.equal(settled.tickets[0].settlement.remaining,0);validateSnapshot(settled);
  assert.equal(buildFreeeCsv(getReportPeriod(settled,{mode:'day',date}),{mode:'daily'}).salesTotal,total-1980);
  const withFee=run(withDeposit,{type:'saveCardFeeSettings',settings:{enabled:true,rateBps:500}});
  const feePayment=[{method:'card',amount:1980}],fee=getSettlementPaymentFees(withFee,feePayment).total;
  const feeSettled=run(withFee,{type:'settle',ticketId,payments:feePayment,expectedCardFee:fee},now+1);
  const feeTicket=feeSettled.tickets[0],preview=previewPartialRefund(feeSettled,feeTicket,line(feeTicket).id,now+100,1);
  assert.equal(preview.requiresRows,true);
  const legacy={...command(feeSettled,1,{cash:0,card:1000,qr:980}),method:'card'};
  delete legacy.refundPayments;
  assert.throws(()=>run(feeSettled,legacy,now+100),/決済加算/);
  const rows=[{paymentId:feeTicket.payments[0].id,baseAmount:1980}],plan=preview.makeRowResult(rows);
  const rowCommand={...legacy,method:'rows',refundRows:rows,feePolicy:'original-proportional',expectedBaseAmount:1980,expectedFeeAmount:fee,expectedAmount:plan.amount,expectedTotal:plan.totals.total};
  const refunded=run(feeSettled,rowCommand,now+100);
  assert.equal(refunded.tickets[0].settlement.total,total-1980);
  assert.equal(refunded.tickets[0].settlement.cardFee,undefined);
  assert.equal(refunded.tickets[0].payments.length,0);
  assert.equal(refunded.tickets[0].settlement.paid,0);
  validateSnapshot(refunded);
});
