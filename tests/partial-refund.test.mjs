import test from 'node:test';
import assert from 'node:assert/strict';
import {apply,createDemo,quote,summary,previewPartialRefund} from '../docs/engine.mjs';
import {getReportDay,getReportPeriod} from '../docs/report-period.mjs';
import {getProfitAnalysis} from '../docs/profit-analysis.mjs';
import {buildFreeeCsv} from '../docs/freee-export.mjs';
import {buildCustomAccountingCsv} from '../docs/accounting-csv.mjs';
import {editableCashMovement} from '../docs/cash-ledger.mjs';
import {readDemoBackup,writeDemoBackup} from '../docs/demo-backup.mjs';
import {validateSnapshot,verifyCommand,projectState} from '../server/policy.mjs';
const date='2026-11-17',tomorrow='2026-11-18',now=Date.parse(date+'T21:00:00+09:00'),next=now+86_400_000;
const run=(state,action,at=now,actor)=>apply(state,action,at,actor);
function started() {
  let state=run(createDemo('closed',now),{type:'open',date,openingCash:10_000});
  state=run(state,{type:'seat',tableIds:['a1'],guests:1,setId:'set60'});
  const id=state.tickets[0].id;
  state=run(state,{type:'order',ticketId:id,items:[{menuId:'highball',quantity:2},{menuId:'castDrink',quantity:1,castIds:['cast2']}]});
  return state;
}
function paid(state,method='cash') {const ticketId=state.tickets[0].id;return run(state,{type:'settle',ticketId,payments:[{method,amount:quote(state,ticketId).total}]});}
function request(state,ticket,menuId,method,at=now) {
  const lineId=ticket.lines.find(row=>row.menuId===menuId).id;
  const {amount,totals}=previewPartialRefund(state,ticket,lineId,at);
  return {type:'refundSettledLine',ticketId:ticket.id,lineId,method,reason:'一部の注文代金を返金済み',expectedRevision:ticket.settlementRevision??0,
    expectedPaymentsCorrectedAt:ticket.paymentsCorrectedAt??0,expectedAmount:amount,expectedTotal:totals.total};
}

test('same-day partial refunds retain the original tender, reverse exact tax/commission and return unused stock only',async()=>{
  let state=started();
  const id=state.tickets[0].id;
  state=run(state,{type:'serve',ticketId:id,lineId:state.tickets[0].lines.find(row=>row.menuId==='highball').id});
  state=paid(state);
  const original=state.tickets[0],originalTotal=original.settlement.total;
  const originalStock=structuredClone(state.stock);
  const first=request(state,original,'castDrink','cash');
  verifyCommand('admin',first,state);
  assert.throws(()=>verifyCommand('manager',first,state),/権限/);
  const before=structuredClone(state);
  state=run(state,first);
  assert.deepEqual(before.tickets[0],original);
  assert.equal(summary(state).sales,originalTotal-first.expectedAmount);
  assert.equal(summary(state).payments.cash,originalTotal);
  assert.equal(summary(state).expectedCash,10_000+first.expectedTotal);
  assert.equal(getReportDay(state).current.refunds.cash,first.expectedAmount);
  assert.equal(summary(state).commission.length,0);
  const movement=state.cashMovements.find(row=>row.id===state.partialRefunds[0].cashMovementId);
  assert.equal(editableCashMovement(state,movement.id),null);
  assert.ok(state.stock.find(row=>row.id==='soda').quantity>originalStock.find(row=>row.id==='soda').quantity);
  assert.equal(state.auditLog[0].after.refund.payments.cash,first.expectedAmount);
  assert.throws(()=>run(state,first),/更新/);
  const second=request(state,state.tickets[0],'highball','cash',now+1);
  state=run(state,second,now+1);
  assert.equal(state.partialRefunds.length,2);
  assert.equal(state.stock.find(row=>row.id==='whisky').quantity,originalStock.find(row=>row.id==='whisky').quantity);
  assert.equal(summary(state).expectedCash,10_000+second.expectedTotal);
  assert.equal(summary(state).sales,second.expectedTotal);
  const profit=getProfitAnalysis(state,date.slice(0,7));
  assert.equal(profit.gross,second.expectedTotal);
  assert.equal(profit.salesTax,state.tickets[0].settlement.tax);
  assert.equal(profit.netSales,profit.gross-profit.salesTax);
  const d=getReportPeriod(state,{mode:'day',date});
  for(const mode of ['daily','tickets']) {
    const out=buildFreeeCsv(d,{mode});
    assert.equal(out.salesTotal,second.expectedTotal);
    assert.equal(out.journalCount,3);
    assert.match(buildCustomAccountingCsv(state,d,'tickets','テスト').data,new RegExp('-'+first.expectedAmount));
  }
  assert.doesNotThrow(()=>validateSnapshot(state));
  const restored=await readDemoBackup(await writeDemoBackup(state,now+2));
  assert.deepEqual(restored.snapshot?.partialRefunds??restored.partialRefunds,state.partialRefunds);
  const broken=structuredClone(state);broken.partialRefunds[0].refundPayments.cash++;
  assert.throws(()=>validateSnapshot(broken),/営業データ/);
  assert.equal(projectState(state,'staff','staff-user').partialRefunds,undefined);
  assert.throws(()=>run(state,{type:'cancelSettlement',ticketId:id,mode:'actualRefund',reason:'取消'}),/部分返金済み/);
});

test('previous-day partial refund preserves the closed drawer and reports the external reversal on its actual date',()=>{
  let state=paid(started(),'card');
  const original=state.tickets[0];
  state=run(state,{type:'depart',ticketId:original.id});
  state=run(state,{type:'close',actualCash:summary(state).expectedCash});
  const close=structuredClone(state.closedDays[0]);
  state=run(state,{type:'open',date:tomorrow,openingCash:20_000},next);
  const cmd=request(state,state.closedDays[0].ticketSnapshots[0],'castDrink','card',next);
  state=run(state,cmd,next);
  assert.equal(state.closedDays[0].sales,close.sales-cmd.expectedAmount);
  for(const key of ['expectedCash','actualCash','discrepancy','payments','tenderPayments'])assert.deepEqual(state.closedDays[0][key],close[key]);
  assert.equal(summary(state).expectedCash,20_000);
  assert.equal(state.cashMovements?.length??0,0);
  assert.equal(getReportDay(state,tomorrow).current.refunds.card,cmd.expectedAmount);
  const corrected=state.closedDays[0].ticketSnapshots[0].settlement,profit=getProfitAnalysis(state,date.slice(0,7));
  assert.equal(profit.gross,corrected.total);assert.equal(profit.salesTax,corrected.tax);
  const range=getReportPeriod(state,{mode:'range',start:date,end:tomorrow});
  assert.equal(buildFreeeCsv(range,{mode:'tickets'}).salesTotal,cmd.expectedTotal);
  assert.match(buildFreeeCsv(range,{mode:'tickets'}).csv,/2026\/11\/18.*売上高.*未収入金/);
  assert.doesNotThrow(()=>validateSnapshot(state));
});

test('partial refund cannot silently use another tender, initial set, stale quote, unspecified deposit-funded refunds, or finalized payroll',()=>{
  const state=paid(started(),'card'),ticket=state.tickets[0];
  const cmd=request(state,ticket,'castDrink','card');
  assert.throws(()=>run(state,{...cmd,expectedAmount:cmd.expectedAmount+1}),/返金額が更新/);
  assert.throws(()=>run(state,{...cmd,method:'cash'}),/元の決済方法/);
  assert.throws(()=>run(state,{...cmd,lineId:ticket.lines.find(row=>row.category==='セット').id}),/通常注文明細/);
  assert.throws(()=>run(state,cmd,now,{id:'mgr',label:'管理補助',role:'manager'}),/店舗管理者/);
  const payroll=structuredClone(state);payroll.payroll={...payroll.payroll,records:[{month:date.slice(0,7),castId:'cast2',status:'final'}]};
  assert.throws(()=>run(payroll,cmd),/確定済み給与/);
  let deposited=started();deposited=run(deposited,{type:'deposit',ticketId:deposited.tickets[0].id,method:'cash',amount:quote(deposited,deposited.tickets[0].id).total-100});
  deposited=run(deposited,{type:'settle',ticketId:deposited.tickets[0].id,payments:[{method:'cash',amount:quote(deposited,deposited.tickets[0].id).remaining}]});
  const preview=previewPartialRefund(deposited,deposited.tickets[0],deposited.tickets[0].lines.find(row=>row.menuId==='castDrink').id);
  assert.equal(preview.tenderChoice,true);assert.throws(()=>preview.makeResult('cash'),/前受金/);
});

test('tax-rate breakdown is an exact before-and-after difference and surviving card brand metadata is retained',()=>{
  let state=run(createDemo('closed',now),{type:'open',date,openingCash:10_000});
  state.menu.find(row=>row.id==='highball').taxRate=800;
  state.menu.find(row=>row.id==='highball').price=501;
  state=run(state,{type:'saveCardFeeSettings',settings:{enabled:false,rateBps:0,brands:[{id:'visa',name:'Visa',method:'card',rateBps:0}]}});
  state=run(state,{type:'seat',tableIds:['a1'],guests:1,setId:'set60'});const ticketId=state.tickets[0].id;
  state=run(state,{type:'order',ticketId,items:[{menuId:'highball',quantity:1}]});
  state=run(state,{type:'settle',ticketId,payments:[{method:'card',brandId:'visa',amount:quote(state,ticketId).total}]});
  const prior=state.tickets[0],command=request(state,prior,'highball','card');
  state=run(state,command);
  assert.equal(state.tickets[0].payments[0].id,prior.payments[0].id);
  assert.equal(state.tickets[0].payments[0].brandName,'Visa');
  const day=getReportDay(state),refund=day.actualRefunds[0];
  const original=prior.settlement.taxBreakdown.find(row=>row.rate===800);
  assert.deepEqual(refund.receipt.settlement.taxBreakdown,[original]);
  assert.equal(refund.receipt.settlement.total,original.base+original.tax);
  const csv=buildFreeeCsv(getReportPeriod(state,{mode:'day',date}),{mode:'tickets'}).csv;
  assert.match(csv,new RegExp(`売上高,,,${original.base+original.tax},課税売上8%（軽）,${original.tax},未収入金`));
  assert.doesNotThrow(()=>validateSnapshot(state));
});

test('a prior bookkeeping cancellation and same-day reopen does not prevent a later genuine partial refund',()=>{
  let state=paid(started()),ticketId=state.tickets[0].id;
  state=run(state,{type:'cancelSettlement',ticketId,mode:'accountingCorrection',reason:'帳簿上の誤り訂正'});
  state=run(state,{type:'reopenTicket',ticketId,tableIds:['a1'],reason:'会計をやり直す'});
  state=paid(state);
  state=run(state,request(state,state.tickets[0],'castDrink','cash'));
  assert.equal(state.partialRefunds.length,1);
  assert.doesNotThrow(()=>validateSnapshot(state));
});
