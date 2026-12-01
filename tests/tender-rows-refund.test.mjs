import test from 'node:test';
import assert from 'node:assert/strict';
import {apply,createDemo,quote,summary,previewPartialRefund,getSettlementPaymentFees} from '../docs/engine.mjs';
import {planDepositRefundRows,originalTenderFeeRefundPolicy} from '../docs/partial-refund.mjs';
import {getReportDay,getReportPeriod} from '../docs/report-period.mjs';
import {buildFreeeCsv} from '../docs/freee-export.mjs';
import {buildCustomAccountingCsv} from '../docs/accounting-csv.mjs';
import {readDemoBackup,writeDemoBackup} from '../docs/demo-backup.mjs';
import {validateSnapshot,verifyCommand} from '../server/policy.mjs';
import {validRefundApprovalSnapshot} from '../docs/refund-approval.mjs';
import {openTerminalPlan,currentAttempt} from '../docs/terminal-payments.mjs';
import {expectedMerchantRows} from '../docs/merchant-reconciliation.mjs';
const date='2026-11-30',tomorrow='2026-12-01',at=Date.parse(date+'T21:00:00+09:00'),next=at+86400000;
const A={id:'refund-a',label:'管理者A',role:'admin'},B={id:'refund-b',label:'管理者B',role:'admin'};
const run=(s,a,now=at,actor=A)=>apply(s,a,now,actor);
const feeSettings={enabled:true,rateBps:775,brands:[{id:'visa',name:'Visa',method:'card',rateBps:775},{id:'qrpay',name:'QR Pay',method:'qr',rateBps:333}]};
function fixture({fee=true,fullAdvance=false,terminal=false}={}){
 let s=run(createDemo('closed',at),{type:'open',date,openingCash:40000});if(fee)s=run(s,{type:'saveCardFeeSettings',settings:feeSettings});s=run(s,{type:'seat',tableIds:['a1'],guests:1,setId:'set60'});const id=s.tickets[0].id;
 s=run(s,{type:'order',ticketId:id,items:[{menuId:'highball',quantity:4},{menuId:'castDrink',quantity:3,castIds:['cast2']}]});
 s=run(s,{type:'deposit',ticketId:id,method:'cash',amount:777});s=run(s,{type:'deposit',ticketId:id,method:'card',amount:2001,...(fee&&{brandId:'visa',expectedCardFee:155})});
 s=run(s,{type:'deposit',ticketId:id,method:'cash',amount:500});
 if(fullAdvance){const remaining=quote(s,id).remaining;s=run(s,{type:'deposit',ticketId:id,method:'cash',amount:remaining});return run(s,{type:'settle',ticketId:id,payments:[]});}
 const payments=[{method:'card',amount:3001,...(fee&&{brandId:'visa'})},{method:'qr',amount:2000,...(fee&&{brandId:'qrpay'})},{method:'cash',amount:quote(s,id).remaining-5001}];
 const expectedCardFee=getSettlementPaymentFees(s,payments).total;
 if(terminal){
   s=run(s,{type:'saveTerminalPaymentControl',enabled:true,reason:'端末照合'});s=run(s,{type:'beginTerminalPlan',ticketId:id,payments,expectedDue:quote(s,id).remaining,expectedCardFee});
   const plan=openTerminalPlan(s,id);for(const [i,payment] of payments.entries())if(payment.method!=='cash'){
     s=run(s,{type:'beginTerminalAttempt',planId:plan.id,rowIndex:i},at+i*10+1);
     s=run(s,{type:'resolveTerminalAttempt',planId:plan.id,attemptId:currentAttempt(openTerminalPlan(s,id),i).id,result:'confirmed',reference:'TEST-ORIGINAL-'+i,reason:'端末照合済み'},at+i*10+2);
   }
   return run(s,{type:'settle',ticketId:id,payments,expectedCardFee,terminalPlanId:plan.id},at+100);
 }
 return run(s,{type:'settle',ticketId:id,payments,expectedCardFee});
}
function request(s,t,menuId,quantity,rows,now=at){const line=t.lines.find(r=>r.menuId===menuId),p=previewPartialRefund(s,t,line.id,now,quantity);assert.ok(p.tenderChoice);const refundTenderRows=rows(p),plan=p.makeTenderResult(refundTenderRows);return {p,plan,cmd:{type:'refundSettledLine',ticketId:t.id,lineId:line.id,method:'tenderRows',refundTenderRows,feePolicy:originalTenderFeeRefundPolicy,expectedBaseAmount:plan.baseAmount,expectedFeeAmount:plan.feeAmount,expectedAmount:plan.amount,expectedTotal:plan.totals.total,refundQuantity:quantity,expectedQuantity:line.quantity,expectedRevision:t.settlementRevision??0,expectedPaymentsCorrectedAt:t.paymentsCorrectedAt??0,reason:'元取引と照合済みの返金'}};}
const row=(kind,id,baseAmount)=>({kind,id,baseAmount});
function threeTenders(t){return p=>[row('deposit',t.deposits[0].id,333),row('deposit',t.deposits[1].id,444),row('payment',t.payments[0].id,p.amount-777)];}
test('mixed original deposit and final card rows with fee-bearing advance preserve receipts, original-day totals and separate actual refund',async()=>{
 let s=fixture(),t=s.tickets[0],before=summary(s),original=structuredClone(t);const {cmd,plan,p}=request(s,t,'castDrink',1,threeTenders(t));
 assert.equal(plan.depositChange.reductions[1].feeAmount,155-Math.round((2001-444)*0.0775));assert.equal(plan.feeAmount,plan.paymentChange.allocation.feeAmount+plan.depositChange.reductions[1].feeAmount);verifyCommand('admin',cmd,s);assert.throws(()=>verifyCommand('staff',cmd,s),/権限/);
 assert.throws(()=>run(s,{...cmd,refundTenderRows:[...cmd.refundTenderRows,{...cmd.refundTenderRows[0]}]}),/決済方法|返金額/);assert.throws(()=>run(s,{...cmd,expectedFeeAmount:cmd.expectedFeeAmount+1,expectedAmount:cmd.expectedAmount+1}),/更新/);
 s=run(s,cmd);const record=s.partialRefunds[0];assert.deepEqual(record.depositChange.before,original.deposits);assert.deepEqual(record.paymentChange.before,original.payments);assert.deepEqual(record.tenderAllocation,plan.tenderAllocation);assert.equal(s.auditLog[0].after.refund.depositReductions.length,2);assert.equal(summary(s).sales,cmd.expectedTotal);assert.equal(summary(s).expectedCash,before.expectedCash-333);assert.deepEqual(summary(s).depositsReceived,before.depositsReceived);assert.deepEqual(summary(s).tenderPayments,before.tenderPayments);assert.equal(summary(s).depositsApplied,before.depositsApplied);assert.deepEqual(summary(s).payments,before.payments);
 validateSnapshot(s);assert.throws(()=>run(s,cmd),/更新/);
 const report=getReportDay(s),csv=buildFreeeCsv(getReportPeriod(s,{mode:'day',date}),{mode:'tickets'});assert.equal(csv.salesTotal,cmd.expectedTotal);assert.equal(csv.journalCount,2);assert.equal(report.current.refunds.cash,333);assert.equal(report.current.refunds.card,plan.refundPayments.card);const custom=buildCustomAccountingCsv(s,getReportPeriod(s,{mode:'day',date}),'tickets','検証').data;for(const value of Object.values(plan.refundPayments).filter(n=>n>0))assert.match(custom,new RegExp('-'+value));
 const restored=await readDemoBackup(await writeDemoBackup(s));assert.deepEqual(restored.snapshot.partialRefunds,s.partialRefunds);const broken=structuredClone(s);broken.partialRefunds[0].depositChange.reductions[0].depositId='wrong';assert.throws(()=>validateSnapshot(broken),/営業データ/);
 // A later fee setting change is not allowed to modify the original row terms.
 s=run(s,{type:'saveCardFeeSettings',settings:{enabled:false,rateBps:0}},at+1);const afterFirst=s.tickets[0];const second=request(s,afterFirst,'highball',1,p=>[row('deposit',afterFirst.deposits[1].id,p.amount)],at+2);s=run(s,second.cmd,at+2);assert.equal(s.tickets[0].deposits[1].cardFee,Math.round(s.tickets[0].deposits[1].amount*0.0775));validateSnapshot(s);
});
test('multi-advance exact same-method IDs support exhausting selected rows then later refunding another row',()=>{
 let s=fixture({fee:false,fullAdvance:true}),t=s.tickets[0],before=summary(s);const first=request(s,t,'castDrink',1,p=>[row('deposit',t.deposits[0].id,777),row('deposit',t.deposits[2].id,500),row('deposit',t.deposits[3].id,p.amount-1277)]);s=run(s,first.cmd);assert.equal(s.tickets[0].deposits.length,2);assert.equal(summary(s).expectedCash,before.expectedCash-first.plan.refundPayments.cash);validateSnapshot(s);
 t=s.tickets[0];const second=request(s,t,'highball',1,p=>[row('deposit',t.deposits[0].id,p.amount)],at+1);s=run(s,second.cmd,at+1);validateSnapshot(s);assert.equal(summary(s).depositsReceived.cash,before.depositsReceived.cash);assert.equal(summary(s).expectedCash,before.expectedCash-first.plan.refundPayments.cash);
});
test('historical fee-advance refund dual authorization enforces selected rows and original-day cash evidence',()=>{
 let s=fixture(),t=s.tickets[0];s=run(s,{type:'depart',ticketId:t.id});s=run(s,{type:'close',actualCash:summary(s).expectedCash});const close=structuredClone(s.closedDays[0]);s=run(s,{type:'open',date:tomorrow,openingCash:40000},next);s=run(s,{type:'enableRefundApproval',reason:'内部統制'},next+1);t=s.closedDays[0].ticketSnapshots[0];const {cmd,plan}=request(s,t,'castDrink',1,threeTenders(t),next+2);
 assert.throws(()=>run(s,cmd,next+2),/二者承認/);s=run(s,{type:'requestRefundApproval',refundAction:cmd},next+2);const entry=s.refundApproval.entries[0],id=entry.id;assert.deepEqual(entry.snapshot.additional.tenderAllocation,plan.tenderAllocation);assert.ok(validRefundApprovalSnapshot(s));
 const review={type:'reviewRefundApproval',approvalId:id,decision:'approve',reason:'確認'};assert.throws(()=>run(s,review,next+3),/異なる/);s=run(s,review,next+3,B);s=run(s,{type:'executeRefundApproval',approvalId:id,reason:'返金確認',confirmExternal:true},next+4);
 assert.equal(summary(s).expectedCash,40000-333);assert.equal(s.closedDays[0].sales,close.sales-cmd.expectedAmount);for(const key of ['expectedCash','actualCash','payments','tenderPayments','depositsReceived','depositsApplied'])assert.deepEqual(s.closedDays[0][key],close[key]);assert.ok(validRefundApprovalSnapshot(s));validateSnapshot(s);
 const csv=buildFreeeCsv(getReportPeriod(s,{mode:'range',start:date,end:tomorrow}),{mode:'tickets'});assert.equal(csv.salesTotal,cmd.expectedTotal);
});
test('deposit fee rounding remains exact through cumulative slices including rounding-to-zero remainder',()=>{
 const d={id:'row',method:'card',amount:17,cardFeeRateBps:775,cardFee:1};const a=planDepositRefundRows([d],[{depositId:'row',baseAmount:11}]);assert.equal(a.after[0].cardFee,0);const b=planDepositRefundRows(a.after,[{depositId:'row',baseAmount:4}]);const single=planDepositRefundRows([d],[{depositId:'row',baseAmount:15}]);assert.deepEqual(b.after,single.after);assert.equal(a.reductions[0].amount+b.reductions[0].amount,single.reductions[0].amount);assert.throws(()=>planDepositRefundRows([d],[{depositId:'row',baseAmount:18}]),/残元本/);
});

test('mixed deposit card refund and confirmed terminal card retain exact external reference only on the terminal part',()=>{
 let s=fixture({terminal:true}),t=s.tickets[0],oldPlan=structuredClone(s.terminalPaymentPlans[0]);const {cmd,plan}=request(s,t,'castDrink',1,threeTenders(t),at+200);s=run(s,cmd,at+200);
 assert.deepEqual(s.terminalPaymentPlans[0],oldPlan);validateSnapshot(s);
 const report=expectedMerchantRows(s,{start:date,end:date}),terminalRefund=report.expected.find(row=>row.kind==='refund'&&row.method==='card'),depositRefund=report.unresolved.find(row=>row.kind==='refund'&&row.depositId===t.deposits[1].id);
 assert.equal(terminalRefund.reference,'TEST-ORIGINAL-0');assert.equal(terminalRefund.amount,plan.paymentChange.reductions[0].amount);assert.equal(depositRefund.reference,null);assert.equal(depositRefund.amount,plan.depositChange.reductions[1].amount);assert.equal(terminalRefund.amount+depositRefund.amount,plan.refundPayments.card);
});
test('legacy ordinary refund may be followed by mixed advance rows and then ordinary refund without changing prior evidence',()=>{
 let s=fixture({fee:false}),t=s.tickets[0],line=t.lines.find(row=>row.menuId==='highball'),p=previewPartialRefund(s,t,line.id,at,1);
 const legacy={type:'refundSettledLine',ticketId:t.id,lineId:line.id,method:'cash',expectedAmount:p.amount,expectedTotal:p.totals.total,refundQuantity:1,expectedQuantity:line.quantity,expectedRevision:t.settlementRevision??0,expectedPaymentsCorrectedAt:t.paymentsCorrectedAt??0,reason:'通常の部分返金'};
 s=run(s,legacy);const prior=structuredClone(s.partialRefunds[0]);t=s.tickets[0];const next=request(s,t,'castDrink',1,threeTenders(t),at+1);s=run(s,next.cmd,at+1);assert.deepEqual(s.partialRefunds[1],prior);validateSnapshot(s);
 t=s.tickets[0];line=t.lines.find(row=>row.menuId==='highball');p=previewPartialRefund(s,t,line.id,at+2,1);s=run(s,{...legacy,expectedAmount:p.amount,expectedTotal:p.totals.total,expectedQuantity:line.quantity,expectedRevision:t.settlementRevision},at+2);validateSnapshot(s);assert.deepEqual(s.partialRefunds[2],prior);
});
