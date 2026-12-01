import test from 'node:test';
import assert from 'node:assert/strict';
import {apply,createDemo,quote,summary,previewPartialRefund,getSettlementPaymentFees} from '../docs/engine.mjs';
import {previewPayroll,getPayrollDraft} from '../docs/payroll.mjs';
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
const feeSettings={enabled:true,rateBps:775,brands:[{id:'visa',name:'Visa',method:'card',rateBps:775},{id:'qrpay',name:'QR Pay',method:'qr',rateBps:333}]};
const line=t=>t.lines.find(row=>row.menuId==='castDrink');
function open({fee=true,deposit=false}={}){
  let s=run(createDemo('closed',now),{type:'open',date,openingCash:50_000});
  s=run(s,{type:'saveCardFeeSettings',settings:fee?feeSettings:{enabled:false,rateBps:0}});
  s=run(s,{type:'seat',tableIds:['a1'],guests:1,setId:'set60'});
  const id=s.tickets[0].id;
  s=run(s,{type:'order',ticketId:id,items:[{menuId:'castDrink',quantity:3,castIds:['cast2']}]});
  if(deposit)s=run(s,{type:'deposit',ticketId:id,method:'cash',amount:2000});
  return s;
}
function fixture({multiple=false,terminal=false,fee=true,deposit=false}={}){
  let s=open({fee,deposit}),id=s.tickets[0].id,due=quote(s,id).remaining;
  const payments=multiple?[
    {method:'card',amount:3001,...(fee&&{brandId:'visa'})},{method:'card',amount:3002,...(fee&&{brandId:'visa'})},
    {method:'qr',amount:2000,...(fee&&{brandId:'qrpay'})},{method:'cash',amount:due-8003},
  ]:[{method:'card',amount:due,...(fee&&{brandId:'visa'})}];
  const expectedCardFee=getSettlementPaymentFees(s,payments).total;let terminalPlanId;
  if(terminal){
    s=run(s,{type:'saveTerminalPaymentControl',enabled:true,reason:'端末照合'});
    s=run(s,{type:'beginTerminalPlan',ticketId:id,payments,expectedDue:due,expectedCardFee});
    const p=openTerminalPlan(s,id);terminalPlanId=p.id;
    for(const [index,pay] of payments.entries())if(pay.method!=='cash'){
      s=run(s,{type:'beginTerminalAttempt',planId:p.id,rowIndex:index},now+index*10+1);
      s=run(s,{type:'resolveTerminalAttempt',planId:p.id,attemptId:currentAttempt(openTerminalPlan(s,id),index).id,reference:'TX-'+index,result:'confirmed',reason:'端末明細を照合済み'},now+index*10+2);
    }
  }
  return run(s,{type:'settle',ticketId:id,payments,expectedCardFee,...(terminalPlanId&&{terminalPlanId})},now+50);
}
function command(s,quantity,rowsOrFn,at=now+100,t=s.tickets[0]){
  const preview=previewPartialRefund(s,t,line(t).id,at,quantity),rows=typeof rowsOrFn==='function'?rowsOrFn(preview):rowsOrFn,plan=preview.makeRowResult(rows);
  return {type:'refundSettledLine',method:'rows',refundRows:rows,feePolicy:'original-proportional',expectedBaseAmount:plan.baseAmount,expectedFeeAmount:plan.feeAmount,
    ticketId:t.id,lineId:line(t).id,reason:'元決済明細の元本・加算を照合',refundQuantity:quantity,expectedQuantity:line(t).quantity,
    expectedAmount:plan.amount,expectedTotal:plan.totals.total,expectedRevision:t.settlementRevision??0,expectedPaymentsCorrectedAt:t.paymentsCorrectedAt??0};
}
const origRow=(t,index=0)=>t.payments[index];
const refundOne=(s,quantity,at=now+100,t=s.tickets[0])=>command(s,quantity,p=>[{paymentId:origRow(t).id,baseAmount:p.amount}],at,t);
const cumulativeFee=(original,principal)=>Number(BigInt(original.cardFee)*BigInt(principal)/BigInt(original.baseAmount));

test('cumulative selected original surcharge is independent of slicing and later fee settings; exact tax, stock, journal and history',async()=>{
  const initial=fixture(),ticket=initial.tickets[0],original=origRow(ticket),gross=ticket.settlement.total;
  const fullAction=refundOne(initial,3),full=run(initial,fullAction,now+100);
  let s=run(initial,{type:'saveCardFeeSettings',settings:{enabled:true,rateBps:9999}},now+60),sumFee=0,sumBase=0,sumGross=0;
  for(let i=0;i<3;i++){
    const at=now+100+i,action=refundOne(s,1,at);
    verifyCommand('admin',action,s);
    s=run(s,action,at);sumFee+=action.expectedFeeAmount;sumBase+=action.expectedBaseAmount;sumGross+=action.expectedAmount;
    assert.equal(sumFee,cumulativeFee(original,sumBase));
    assert.equal(s.tickets[0].payments[0].cardFee,original.cardFee-sumFee);
    assert.equal(s.tickets[0].payments[0].baseAmount,original.baseAmount-sumBase);
    assert.equal(s.tickets[0].payments[0].id,original.id);assert.equal(s.tickets[0].payments[0].brandName,original.brandName);
    assert.equal(summary(s).sales,gross-sumGross);assert.equal(summary(s).payments.card,gross);
    const record=s.partialRefunds[0];assert.equal(record.original.settlement.cardFee-record.result.settlement.cardFee,action.expectedFeeAmount);
    assert.equal(record.paymentChange.allocation.baseAmount,action.expectedBaseAmount);
    validateSnapshot(s);
  }
  assert.equal(sumGross,fullAction.expectedAmount);
  assert.deepEqual(s.tickets[0].settlement,full.tickets[0].settlement);
  for(const stock of s.stock)assert.equal(stock.quantity,full.stock.find(row=>row.id===stock.id).quantity);
  const period=getReportPeriod(s,{mode:'day',date});
  for(const mode of ['tickets','daily'])assert.equal(buildFreeeCsv(period,{mode}).salesTotal,gross-sumGross);
  const backup=await readDemoBackup(await writeDemoBackup(s));assert.deepEqual(backup.snapshot.partialRefunds,s.partialRefunds);
  for(const mutate of [
    row=>row.paymentChange.allocation.feeAmount++,
    row=>row.paymentChange.before[0].cardFee++,
    row=>row.result.settlement.cardFeeTax++,
    row=>row.paymentChange.reductions[0].paymentId='nonexistent',
  ]){const copy=structuredClone(s);mutate(copy.partialRefunds[0]);assert.throws(()=>validateSnapshot(copy));}
});
test('same-method no-fee rows are selected by explicit original ID, not inferred by tender',()=>{
  const initial=fixture({multiple:true,fee:false}),t=initial.tickets[0],first=origRow(t),second=origRow(t,1);
  const preview=previewPartialRefund(initial,t,line(t).id,now+100,1);
  assert.equal(preview.rowChoice,true);assert.ok(!preview.options.includes('card'));
  const action=command(initial,1,[{paymentId:second.id,baseAmount:preview.amount}]);
  const s=run(initial,action,now+100);
  assert.deepEqual(s.tickets[0].payments.find(p=>p.id===first.id),first);
  assert.equal(s.tickets[0].payments.find(p=>p.id===second.id).amount,second.amount-action.expectedBaseAmount);
  assert.equal(action.expectedFeeAmount,0);validateSnapshot(s);
});
test('grouped same-brand rounding is frozen per payment row; manual terminal references, multiple tenders, closed-day drawer and CSV',()=>{
  let s=fixture({multiple:true,terminal:true,deposit:true}),t=s.tickets[0],before=structuredClone(t.payments),terminal=structuredClone(s.terminalPaymentPlans[0]);
  const [first,second,qr,cash]=before;
  const p=previewPartialRefund(s,t,line(t).id,now+100,1);
  assert.equal(p.requiresRows,true);assert.equal(p.rowChoice,true);
  assert.deepEqual(p.rowCaps.filter(row=>row.method!=='cash').map(row=>row.reference),['TX-0','TX-1','TX-2']);
  const action=command(s,1,[{paymentId:first.id,baseAmount:1000},{paymentId:second.id,baseAmount:500},{paymentId:qr.id,baseAmount:300},{paymentId:cash.id,baseAmount:p.amount-1800}]);
  const expectedFee=cumulativeFee(first,1000)+cumulativeFee(second,500)+cumulativeFee(qr,300);
  assert.equal(action.expectedFeeAmount,expectedFee);
  s=run(s,action,now+100);
  const firstRefund=structuredClone(s.partialRefunds[0]);
  assert.deepEqual(firstRefund.paymentChange.terminalEvidence.map(row=>row.reference),['TX-0','TX-1','TX-2']);
  assert.deepEqual(s.terminalPaymentPlans[0],terminal);
  assert.equal(s.cashMovements[0].amount,p.amount-1800);
  assert.deepEqual(s.auditLog[0].after.refund.paymentTerminalEvidence,firstRefund.paymentChange.terminalEvidence);
  s=run(s,{type:'depart',ticketId:t.id},now+110);s=run(s,{type:'close',actualCash:summary(s).expectedCash},now+120);
  const closed=structuredClone(s.closedDays[0]);
  s=run(s,{type:'open',date:nextDate,openingCash:20000},tomorrow);
  t=s.closedDays[0].ticketSnapshots[0];const nextP=previewPartialRefund(s,t,line(t).id,tomorrow+1,2);
  const nextRows=[{paymentId:first.id,baseAmount:1500},{paymentId:second.id,baseAmount:1500},{paymentId:qr.id,baseAmount:500},{paymentId:cash.id,baseAmount:nextP.amount-3500}];
  const nextAction=command(s,2,nextRows,tomorrow+1,t);
  s=run(s,nextAction,tomorrow+1);
  assert.deepEqual(s.partialRefunds[1],firstRefund);
  assert.equal(s.closedDays[0].sales,closed.sales-nextAction.expectedAmount);
  assert.equal(s.closedDays[0].expectedCash,closed.expectedCash);
  assert.equal(summary(s).expectedCash,20_000-(nextP.amount-3500));
  assert.equal(s.closedDays[0].ticketSnapshots[0].settlement.deposit,2000);
  assert.deepEqual(s.terminalPaymentPlans[0],terminal);
  assert.equal(s.partialRefunds[0].paymentChange.reductions.find(row=>row.paymentId===first.id).feeAmount,cumulativeFee(first,2500)-cumulativeFee(first,1000));
  assert.ok(validTerminalPaymentSnapshot(s,{quote,fees:getSettlementPaymentFees}));
  const report=getReportPeriod(s,{mode:'range',start:date,end:nextDate});
  assert.equal(buildFreeeCsv(report,{mode:'tickets'}).salesTotal,s.closedDays[0].sales);
  assert.match(buildCustomAccountingCsv(s,report,'tickets','テスト').data,/前受金|-/);
  validateSnapshot(s);
  const broken=structuredClone(s);broken.partialRefunds[0].paymentChange.terminalEvidence[1].reference='WRONG';assert.throws(()=>validateSnapshot(broken));
});
test('dual approval binds selected payment rows, fee rule and exact tax/amount; stale or invalid requests are denied',()=>{
  let s=fixture({multiple:true,terminal:true}),t=s.tickets[0],p=previewPartialRefund(s,t,line(t).id,now+100,1);
  s=run(s,{type:'enableRefundApproval',reason:'二者承認'},now+60);
  const action=command(s,1,[{paymentId:t.payments[1].id,baseAmount:p.amount}]);
  for(const bad of [{...action,feePolicy:'unknown'},{...action,expectedFeeAmount:action.expectedFeeAmount+1},{...action,refundRows:[{paymentId:t.payments[1].id,baseAmount:1},{paymentId:t.payments[1].id,baseAmount:p.amount-1}]}]){
    assert.throws(()=>verifyCommand('admin',{type:'requestRefundApproval',refundAction:bad},s));
  }
  assert.throws(()=>run(s,action,now+100),/二者承認/);
  const request={type:'requestRefundApproval',refundAction:action};verifyCommand('admin',request,s);
  s=run(s,request,now+100,A);const entry=s.refundApproval.entries[0],id=entry.id;
  assert.equal(entry.snapshot.additional.paymentAllocation.feeAmount,action.expectedFeeAmount);
  assert.equal(entry.snapshot.additional.paymentTerminalEvidence[0].reference,'TX-1');
  const review={type:'reviewRefundApproval',approvalId:id,decision:'approve',reason:'確認'};
  assert.throws(()=>run(s,review,now+110,A),/異なる/);
  s=run(s,review,now+110,B);
  const execute={type:'executeRefundApproval',approvalId:id,reason:'元決済と返金額照合済み',confirmExternal:true};
  const altered=structuredClone(s);altered.refundApproval.entries[0].command.refundRows[0].paymentId=t.payments[0].id;
  assert.throws(()=>run(altered,execute,now+120,A),/変更|返金額/);
  assert.ok(!validRefundApprovalSnapshot(altered));
  s=run(s,execute,now+120,A);
  assert.deepEqual(s.partialRefunds[0].paymentChange.terminalEvidence,entry.snapshot.additional.paymentTerminalEvidence);
  assert.ok(validRefundApprovalSnapshot(s));validateSnapshot(s);
  assert.throws(()=>run(s,execute,now+130,A),/承認済み/);
});
test('row-specific refund refuses ambiguous corrected fee, ambiguous surcharge deposit, excess or malformed allocations',()=>{
  const initial=fixture({multiple:true}),t=initial.tickets[0],p=previewPartialRefund(initial,t,line(t).id,now+100,1);
  const action=command(initial,1,[{paymentId:t.payments[0].id,baseAmount:p.amount}]);
  for(const rows of [[{paymentId:'unknown',baseAmount:p.amount}],[{paymentId:t.payments[0].id,baseAmount:p.amount-1}],[{paymentId:t.payments[0].id,baseAmount:100},{paymentId:t.payments[0].id,baseAmount:p.amount-100}]]){
    assert.throws(()=>run(initial,{...action,refundRows:rows},now+100));
  }
  assert.throws(()=>run(initial,{...action,expectedFeeAmount:action.expectedFeeAmount+1,expectedAmount:action.expectedAmount+1},now+100),/更新/);
  const legacy={...action,method:'card',expectedAmount:p.amount,expectedTotal:p.totals.total};
  for(const key of ['refundRows','feePolicy','expectedBaseAmount','expectedFeeAmount'])delete legacy[key];
  assert.throws(()=>run(initial,legacy,now+100),/決済加算/);
  const corrected=run(initial,{type:'correctSettledTicketPayments',ticketId:t.id,payments:[{method:'cash',amount:t.settlement.total}],expectedRevision:t.settlementRevision??0,expectedPaymentsCorrectedAt:0,reason:'誤記訂正'},now+100);
  assert.throws(()=>previewPartialRefund(corrected,corrected.tickets[0],line(t).id,now+110,1),/再計算額/);
  let deposit=open(),id=deposit.tickets[0].id;
  deposit=run(deposit,{type:'deposit',ticketId:id,method:'card',amount:1000,expectedCardFee:78});
  deposit=run(deposit,{type:'settle',ticketId:id,payments:[{method:'cash',amount:quote(deposit,id).remaining}],expectedCardFee:0},now+50);
  const depositPreview=previewPartialRefund(deposit,deposit.tickets[0],line(deposit.tickets[0]).id,now+100,1);
  assert.equal(depositPreview.tenderChoice,true);assert.throws(()=>depositPreview.makeRowResult([{paymentId:deposit.tickets[0].payments[0].id,baseAmount:depositPreview.amount}]),/前受金/);
});

test('after returning all fee-bearing principal the next legacy no-fee refund keeps one continuous history',()=>{
  let s=open(),id=s.tickets[0].id,due=quote(s,id).remaining,payments=[{method:'card',amount:1000,brandId:'visa'},{method:'cash',amount:due-1000}];
  s=run(s,{type:'settle',ticketId:id,payments,expectedCardFee:getSettlementPaymentFees(s,payments).total},now+50);
  let t=s.tickets[0],fee=t.settlement.cardFee,p=previewPartialRefund(s,t,line(t).id,now+100,1);
  const action=command(s,1,[{paymentId:t.payments[0].id,baseAmount:1000},{paymentId:t.payments[1].id,baseAmount:p.amount-1000}]);
  s=run(s,action,now+100);assert.equal(action.expectedFeeAmount,fee);
  t=s.tickets[0];assert.equal(t.settlement.cardFee,undefined);assert.equal(t.payments.length,1);
  p=previewPartialRefund(s,t,line(t).id,now+110,1);
  assert.ok(p.options.includes('cash'));
  const next={type:'refundSettledLine',ticketId:id,lineId:line(t).id,method:'cash',refundQuantity:1,expectedQuantity:2,
    expectedAmount:p.amount,expectedTotal:p.totals.total,expectedRevision:t.settlementRevision??0,expectedPaymentsCorrectedAt:0,reason:'加算なし残決済の返金'};
  s=run(s,next,now+110);
  assert.equal(s.partialRefunds.length,2);assert.deepEqual(s.partialRefunds[0].original,s.partialRefunds[1].result);
  validateSnapshot(s);
});
test('prior finalized payroll stays frozen and next month receives quantity-based correction after fee refund',()=>{
  let s=fixture(),t=s.tickets[0],castId='cast2';
  s=run(s,{type:'depart',ticketId:t.id},now+60);s=run(s,{type:'close',actualCash:summary(s).expectedCash},now+70);
  s=run(s,{type:'savePayrollRate',castId,effectiveDate:date,hourlyRate:3000},now+80);
  s=run(s,{type:'savePayrollSettings',settings:{pointRate:123,commissionRounding:'nearest',commissionUnit:1000,
    statementRules:[{label:'商品数量手当',kind:'allowance',basis:'formula',left:'menu:quantity:castDrink',operator:'*',right:'number',rightValue:100}]}},now+81);
  s=run(s,{type:'savePayrollDraft',castId,month:'2026-11',work:[{date,minutes:60}],allowances:[],deductions:[],manualAdvance:0},now+82);
  s=run(s,{type:'finalizePayroll',castId,month:'2026-11',expectedNet:previewPayroll(s,getPayrollDraft(s,'2026-11',castId)).net},now+83);
  const old=structuredClone(getPayrollDraft(s,'2026-11',castId).snapshot);
  s=run(s,{type:'open',date:nextDate,openingCash:20000},tomorrow);
  s=run(s,{type:'savePayrollCarrySetting',enabled:true,reason:'翌月調整'},tomorrow+1);
  t=s.closedDays[0].ticketSnapshots[0];s=run(s,refundOne(s,1,tomorrow+2,t),tomorrow+2);
  assert.equal(s.payrollCorrections[0].beforeActuals['menu:quantity:castDrink'],3);
  assert.equal(s.payrollCorrections[0].afterActuals['menu:quantity:castDrink'],2);
  t=s.closedDays[0].ticketSnapshots[0];s=run(s,refundOne(s,2,tomorrow+3,t),tomorrow+3);
  assert.equal(s.payrollCorrections[1].afterActuals['menu:quantity:castDrink'],0);
  assert.equal(s.payrollCorrections.reduce((sum,row)=>sum+row.amount,0),3000-old.net);
  assert.deepEqual(getPayrollDraft(s,'2026-11',castId).snapshot,old);validateSnapshot(s);
});
