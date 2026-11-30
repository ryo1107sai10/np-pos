import test from 'node:test';
import assert from 'node:assert/strict';
import {apply,createDemo,quote,summary} from '../docs/engine.mjs';
import {getAnalytics} from '../docs/analytics.mjs';
import {buildFreeeCsv} from '../docs/freee-export.mjs';
import {buildCustomAccountingCsv} from '../docs/accounting-csv.mjs';
import {getReportDay,getReportPeriod} from '../docs/report-period.mjs';
import {buildDailyReportCsv} from '../docs/report-export.mjs';
import {getTicketHistory} from '../docs/ticket-history.mjs';
import {editableCashMovement} from '../docs/cash-ledger.mjs';
import {validateSnapshot,verifyCommand} from '../server/policy.mjs';

const date = '2026-11-17';
const tomorrow = '2026-11-18';
const now = Date.parse(date+'T21:00:00+09:00');
const next = now + 86_400_000;
const run = (state, action, at=now) => apply(state,action,at);
function seat(state) {
  return run(state,{type:'seat',tableIds:['a1'],guests:1,setId:'set60'});
}
function opened(cash=10_000) {
  return run(createDemo('closed',now),{type:'open',date,openingCash:cash});
}
function checkout(state, ticketId, at=now) {
  const paid = run(state,{type:'settle',ticketId,payments:[{method:'cash',amount:quote(state,ticketId).remaining}]},at);
  return run(paid,{type:'depart',ticketId},at);
}
const refund = ticketId => ({type:'cancelSettlement',ticketId,mode:'actualRefund',reason:'返金を現金または受付端末で実施'});
const closed = state => run(state,{type:'close',actualCash:summary(state).expectedCash});
const period = (state,start=date,end=tomorrow) => getReportPeriod(state,{mode:'range',start,end});

test('P0: previous-day cash refund preserves original drawer, posts one current-day withdrawal and accurate original-day sales reversal', () => {
  let state = seat(opened());
  const ticketId = state.tickets[0].id;
  state = checkout(state,ticketId);
  assert.equal(summary(state).sales,6600);
  state = closed(state);
  const originalDay = structuredClone(state.closedDays[0]);
  state = run(state,{type:'open',date:tomorrow,openingCash:20_000},next);
  const originalState = structuredClone(state);
  state = run(state,refund(ticketId),next);
  const record = state.cancelledSettlements[0];
  const item = state.cashMovements.find(({id})=>id === record.cashMovementId);
  assert.equal(record.date,date);
  assert.equal(record.refundDate,tomorrow);
  assert.deepEqual(record.refundPayments,{cash:6600,card:0,qr:0});
  assert.equal(summary(state).expectedCash,13_400);
  assert.equal(summary(state).cashOut,6600);
  assert.equal(summary(state).expenses,0);
  assert.equal(item.settlementRefundId,record.id);
  assert.equal(item.kind,'withdrawal');
  const prior = getReportDay(state,date);
  const current = getReportDay(state,tomorrow);
  assert.equal(prior.current.expectedCash,16_600);
  assert.equal(prior.current.actualCash,16_600);
  assert.equal(prior.current.discrepancy,0);
  assert.equal(prior.current.sales,0);
  assert.deepEqual(prior.current.payments,{cash:6600,card:0,qr:0});
  assert.equal(prior.ticketDataComplete,true);
  assert.deepEqual(prior.current.refunds,{cash:0,card:0,qr:0});
  assert.deepEqual(current.current.refunds,{cash:6600,card:0,qr:0});
  assert.equal(current.current.expectedCash,13_400);
  assert.deepEqual(record.receipt,originalDay.ticketSnapshots[0]);
  assert.equal(editableCashMovement(state,item.id),null);
  assert.throws(()=>run(state,{type:'voidCashMovement',movementId:item.id,correctionReason:'別の操作で取消'},next),/入出金を選択/);
  assert.throws(()=>run(state,refund(ticketId),next),/確定した会計/);
  assert.deepEqual(originalState.closedDays[0],originalDay);
  assert.equal(state.auditLog[0].after.refund.date,tomorrow);
  assert.equal(state.auditLog[0].after.refund.cashMovementId,item.id);
  assert.doesNotThrow(()=>validateSnapshot(structuredClone(state)));
  const broken = structuredClone(state);
  broken.cashMovements[0].amount--;
  assert.throws(()=>validateSnapshot(broken),/営業データ/);
  assert.match(buildDailyReportCsv(period(state),'検証店舗'),/現金返金/);
  for (const mode of ['daily','tickets']) {
    const saleCsv = buildFreeeCsv(period(state,date,date),{mode});
    const refundCsv = buildFreeeCsv(period(state,tomorrow,tomorrow),{mode});
    assert.equal(saleCsv.salesTotal,6600);
    assert.equal(refundCsv.salesTotal,-6600);
    assert.equal(buildFreeeCsv(period(state),{mode}).salesTotal,0);
    assert.match(saleCsv.csv,/現金,,,6600,対象外,0,売上高,,6600,課税売上10%,600/);
    assert.match(refundCsv.csv,/売上高,,,6600,課税売上10%,600,現金,,6600,対象外,0/);
    const custom = buildCustomAccountingCsv(state,period(state,tomorrow,tomorrow),mode,'検証店舗');
    assert.match(custom.data,/-6600/);
  }
  state = run(state,{type:'close',actualCash:13_400},next);
  assert.equal(getReportDay(state,tomorrow).current.discrepancy,0);
  assert.doesNotThrow(()=>validateSnapshot(structuredClone(state)));
});

test('P0: same-day mixed payments and deposits refund actual amounts once and preserve served inventory across reopening', () => {
  let state = seat(opened());
  const ticketId = state.tickets[0].id;
  state = run(state,{type:'order',ticketId,items:[{menuId:'highball',quantity:1},{menuId:'castDrink',quantity:1,castIds:['cast2']}]});
  const served = state.tickets[0].lines.find(({menuId})=>menuId === 'highball');
  state = run(state,{type:'serve',ticketId,lineId:served.id});
  state = run(state,{type:'deposit',ticketId,method:'cash',amount:1000});
  const amount = quote(state,ticketId).remaining;
  state = run(state,{type:'settle',ticketId,payments:[{method:'cash',amount:1500},{method:'card',amount:amount-1500}]});
  const orderedStock = structuredClone(state.stock);
  assert.equal(summary(state).expectedCash,12500);
  state = run(state,refund(ticketId));
  assert.equal(summary(state).sales,0);
  assert.deepEqual(summary(state).commission,[]);
  assert.equal(summary(state).expectedCash,10_000);
  assert.deepEqual(summary(state).payments,{cash:2500,card:amount-1500,qr:0});
  assert.deepEqual(getReportDay(state).current.refunds,{cash:2500,card:amount-1500,qr:0});
  assert.equal(state.stock.find(({id})=>id === 'whisky').quantity,orderedStock.find(({id})=>id === 'whisky').quantity);
  assert.equal(state.stock.find(({id})=>id === 'soda').quantity,orderedStock.find(({id})=>id === 'soda').quantity + 0.25);
  const record = state.cancelledSettlements[0];
  state = run(state,{type:'reopenTicket',ticketId,cancellationId:record.id,tableIds:['a1'],reason:'再会計'});
  const reopened = state.tickets.find(({status})=>status === 'open');
  assert.notEqual(reopened.id,ticketId);
  assert.notEqual(reopened.number,record.ticketNumber);
  assert.deepEqual(state.stock,orderedStock);
  assert.equal(summary(state).expectedCash,10_000);
  assert.throws(()=>run(state,{type:'reopenTicket',ticketId,cancellationId:record.id,tableIds:['a2'],reason:'再会計'}),/再オープン済み/);
  state = checkout(state,reopened.id);
  assert.doesNotThrow(()=>buildFreeeCsv(period(state,date,date),{mode:'tickets'}));
  assert.doesNotThrow(()=>validateSnapshot(structuredClone(state)));
});

test('P0: actual refund requires an open day and sufficient drawer cash, accounting correction stays explicit', () => {
  let state = seat(opened());
  const ticketId = state.tickets[0].id;
  state = closed(checkout(state,ticketId));
  const omitted = {type:'cancelSettlement',ticketId,reason:'区分なし'};
  assert.throws(()=>run(state,omitted),/画面を更新/);
  assert.throws(()=>verifyCommand('admin',omitted,state),/画面を更新/);
  assert.throws(()=>run(state,refund(ticketId)),/開店/);
  state = run(state,{type:'open',date:tomorrow,openingCash:100},next);
  const before = structuredClone(state);
  assert.throws(()=>run(state,refund(ticketId),next),/理論残高/);
  assert.deepEqual(state,before);
  state = run(state,{type:'cancelSettlement',ticketId,mode:'accountingCorrection',reason:'記録の誤り'},next);
  assert.equal(summary(state).expectedCash,100);
  assert.equal(getReportDay(state,date).current.expectedCash,10_000);
  assert.equal(state.cancelledSettlements[0].mode,'accountingCorrection');
  assert.equal(state.cancelledSettlements[0].refundDate,undefined);
});

test('P0: void tickets survive close and next opening without affecting sales details or historical reversals', () => {
  let state = seat(opened());
  const voidId = state.tickets[0].id;
  state = run(state,{type:'void',ticketId:voidId,returnStock:true,reason:'入力誤り'});
  state = seat(state);
  const paidId = state.tickets.at(-1).id;
  state = checkout(state,paidId);
  state = closed(state);
  assert.equal(state.closedDays[0].ticketSnapshots.length,2);
  assert.equal(state.closedDays[0].ticketSnapshots[0].settlement,null);
  state = run(state,{type:'open',date:tomorrow,openingCash:10_000},next);
  const history = getTicketHistory(state,{start:date,end:date});
  assert.equal(history.rows.find(({id})=>id === voidId).status,'void');
  assert.equal(state.closedDays[0].ticketSnapshots[0].voidReason,'入力誤り');
  assert.equal(history.count,1);
  assert.equal(history.total,6600);
  assert.equal(getReportDay(state,date).ticketDataComplete,true);
  state = run(state,{type:'cancelSettlement',ticketId:paidId,mode:'accountingCorrection',reason:'記録の誤り'},next);
  assert.equal(getReportDay(state,date).ticketDataComplete,true);
  assert.equal(getReportDay(state,date).current.sales,0);
  assert.equal(getTicketHistory(state,{start:date,end:date}).rows.find(({id})=>id===voidId).status,'void');
  assert.doesNotThrow(()=>validateSnapshot(structuredClone(state)));
});

test('P0: paid and voided served items retain consumed cost after compensation or cancellation and across archival', () => {
  let state = seat(opened());
  const ticketId = state.tickets[0].id;
  state = run(state,{type:'order',ticketId,items:[{menuId:'highball',quantity:1}]});
  const {id:lineId} = state.tickets[0].lines.at(-1);
  state = run(state,{type:'serve',ticketId,lineId});
  state = run(state,{type:'cancelLine',ticketId,lineId,returnStock:false,reason:'サービス扱い'});
  state = checkout(state,ticketId);
  assert.equal(getAnalytics(state,{start:date,end:date}).orderCost,141);
  state = seat(state);
  const voidId = state.tickets.at(-1).id;
  state = run(state,{type:'order',ticketId:voidId,items:[{menuId:'highball',quantity:1}]});
  const voidLine = state.tickets.at(-1).lines.at(-1);
  state = run(state,{type:'serve',ticketId:voidId,lineId:voidLine.id});
  state = run(state,{type:'void',ticketId:voidId,returnStock:true});
  assert.equal(getAnalytics(state,{start:date,end:date}).orderCost,283);
  state = closed(state);
  state = run(state,{type:'open',date:tomorrow,openingCash:10_000},next);
  assert.equal(getAnalytics(state,{start:date,end:date}).orderCost,283);
});
