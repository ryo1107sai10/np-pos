import test from 'node:test';
import assert from 'node:assert/strict';
import {apply,createDemo,quote,summary,previewSettledContents} from '../docs/engine.mjs';
import {buildSettlementFacts} from '../docs/settlement-facts.mjs';
import {getReportPeriod} from '../docs/report-period.mjs';
const date='2026-11-28',nextDate='2026-11-29';
const now=Date.parse(date+'T21:00:00+09:00'),tomorrow=now+86_400_000;
const run=(state,action,at=now)=>apply(state,action,at);
const opened=()=>run(createDemo('closed',now),{type:'open',date,openingCash:20000});
function seat(state,tableId,at=now){
  return run(state,{type:'seat',tableIds:[tableId],setId:'set60',guests:1},at);
}
function order(state,ticketId,at=now){
  return run(state,{type:'order',ticketId,items:[{menuId:'castDrink',quantity:2,castIds:['cast1']}]},at);
}
function settle(state,ticketId,at=now){
  state=run(state,{type:'settle',ticketId,payments:[{method:'cash',amount:quote(state,ticketId).remaining}]},at);
  return run(state,{type:'depart',ticketId},at);
}
const facts=(state,extra={})=>buildSettlementFacts(state,{start:date,end:nextDate,role:'admin',storeId:'test-store',revision:20,...extra});

test('deterministic period export uses settled sale/line/adjustment IDs and exact commission totals, no personal or payment details',()=>{
  let state=seat(opened(),'a1');const ticket=state.tickets[0];
  state=order(state,ticket.id);
  state=run(state,{type:'adjustPersonalSales',ticketId:ticket.id,castId:'cast1',amount:500,reason:'非公開の調整理由'});
  state=settle(state,ticket.id);
  state=run(state,{type:'close',actualCash:summary(state).expectedCash});
  state=run(state,{type:'open',date:nextDate,openingCash:20000},tomorrow);
  state=seat(state,'a1',tomorrow);
  const newTicket=state.tickets[0];
  state=order(state,newTicket.id,tomorrow);
  state=settle(state,newTicket.id,tomorrow);
  state=seat(state,'a2',tomorrow);
  const original=structuredClone(state);
  const exported=facts(state);
  assert.deepEqual(exported,facts(state));
  assert.deepEqual(state,original);
  assert.equal(exported.source.storeRevision,20);
  assert.equal(exported.source.importable,true);
  assert.deepEqual(exported.period.coveredBusinessDates,[date,nextDate]);
  const expected=getReportPeriod(state,{mode:'range',start:date,end:nextDate});
  assert.equal(exported.totals.salesYen,expected.totals.sales);
  assert.equal(exported.totals.ticketCount,2);
  assert.deepEqual(exported.days.map(row=>row.closed),[true,false]);
  assert.deepEqual(exported.days.flatMap(row=>row.tickets.map(ticket=>ticket.ticketId)),[ticket.id,newTicket.id]);
  const old=exported.days[0].tickets[0];
  const line=old.lineItems.find(row=>row.productId==='castDrink');
  assert.equal(old.commissionFacts.find(row=>row.kind==='orderLine').sourceLineId,line.sourceLineId);
  assert.equal(old.commissionFacts.find(row=>row.kind==='personalSalesAdjustment').personalSalesYen,500);
  assert.equal(exported.totals.commissionTotals.find(row=>row.castId==='cast1').pointUnits,4000);
  assert.doesNotMatch(JSON.stringify(exported),/非公開の調整理由|customerId|cashTender|payments|給与|castName/);
});

test('archived contents correction retains source key and updates revision; cancellation tombstone removes original sale date',()=>{
  let state=seat(opened(),'a1');const id=state.tickets[0].id;
  state=order(state,id);
  state=settle(state,id);
  state=run(state,{type:'close',actualCash:summary(state).expectedCash});
  const initial=facts(state);
  const ticket=state.closedDays[0].ticketSnapshots[0],line=ticket.lines[1];
  const correction={type:'correctSettledContents',ticketId:id,lineId:line.id,quantity:2,price:2000,reason:'価格訂正',adjustmentMethod:'cash'};
  const preview=previewSettledContents(state,ticket,correction);
  state=run(state,{...correction,expectedTotal:preview.totals.total});
  const corrected=facts(state,{revision:21});
  const before=initial.days[0].tickets[0],after=corrected.days[0].tickets[0];
  assert.equal(before.factKey,after.factKey);
  assert.equal(after.settlementRevision,before.settlementRevision+1);
  assert.equal(after.totalYen,preview.totals.total);
  assert.equal(before.lineItems.find(row=>row.sourceLineId===line.id).factKey,after.lineItems.find(row=>row.sourceLineId===line.id).factKey);
  state=run(state,{type:'open',date:nextDate,openingCash:50000},tomorrow);
  state=run(state,{type:'cancelSettlement',ticketId:id,mode:'actualRefund',reason:'非公開顧客情報'},tomorrow);
  const cancelled=facts(state,{revision:22});
  assert.equal(cancelled.days[0].salesYen,0);
  assert.equal(cancelled.days[0].ticketCount,0);
  assert.equal(cancelled.cancellations[0].ticketId,id);
  assert.equal(cancelled.cancellations[0].businessDate,date);
  assert.equal(cancelled.cancellations[0].refundBusinessDate,nextDate);
  assert.equal(cancelled.cancellations[0].cancelledSettlementRevision,after.settlementRevision);
  assert.doesNotMatch(JSON.stringify(cancelled),/非公開顧客情報|refundPayments/);
});

test('rejects incomplete archive, inconsistent detail, unauthorized role and invalid revision',()=>{
  let state=seat(opened(),'a1');const id=state.tickets[0].id;
  state=order(state,id);state=settle(state,id);
  state=run(state,{type:'close',actualCash:summary(state).expectedCash});
  const bad=structuredClone(state);bad.closedDays[0].sales++;
  assert.throws(()=>facts(bad),/内訳が不足/);
  const inconsistent=structuredClone(state);inconsistent.closedDays[0].ticketSnapshots[0].settlement.commissionDetails[0].amount++;
  assert.throws(()=>facts(inconsistent),/歩合内訳/);
  assert.throws(()=>facts(state,{role:'manager'}),/店舗管理者/);
  assert.throws(()=>facts(state,{revision:null}),/保存版/);
  assert.throws(()=>facts(state,{start:'2025-01-01'}),/1年以内/);
  const demo=facts(state,{storeId:null,revision:null});
  assert.equal(demo.source.importable,false);
  assert.equal(demo.source.kind,'demo');
});
