import test from 'node:test';
import assert from 'node:assert/strict';
import { apply, exportStoreConfiguration, parseStoreConfiguration, createDemo, quote, previewPartialRefund } from '../docs/engine.mjs';
import { createCustomerInsightsDemo } from '../docs/phase-two-demo.mjs';
import { getCustomerInsights, buildCustomerCohortCsv } from '../docs/customer-insights.mjs';
import { getCustomerRankSettings, validCustomerRankSettings } from '../docs/customer-rank-settings.mjs';
import { roleAllowsPage, roleAllowsAction } from '../docs/role-policy.mjs';
import { validateSnapshot, verifyCommand, projectState } from '../server/policy.mjs';
import { writeDemoBackup, readDemoBackup } from '../docs/demo-backup.mjs';
const now=Date.parse('2026-11-30T21:00:00+09:00'),day='2026-11-30';
const admin={id:'demo-admin',label:'テスト管理者',role:'admin'};
const manager={id:'demo-manager',label:'テストマネージャー',role:'manager'};
const calc=state=>getCustomerInsights(state,{role:'admin'});
const named=(model,part)=>model.customers.find(row=>row.name.endsWith(part));
const doIt=(state,action,at=now,actor=admin)=>apply(state,action,at,actor);

test('customer rank defaults and cohort count representative days, not companion or unlinked sales',()=>{
  const state=createCustomerInsightsDemo(now),model=calc(state),vip=named(model,'花子'),regular=named(model,'太郎'),companion=named(model,'同席者');
  assert.equal(model.rankComplete,true);assert.equal(model.start,'2026-09-02');assert.equal(model.windowDays,4);
  assert.deepEqual(model.countByRank,{vip:1,regular:1,standard:1,none:2,unknown:0,disabled:0});
  assert.equal(vip.primaryDays,4);assert.equal(vip.tickets,4);assert.equal(vip.gross,84480);assert.equal(vip.stockCost,4*260);
  assert.equal(vip.contribution,75760);assert.equal(regular.gross,29040);
  assert.equal(companion.primaryDays,0);assert.equal(companion.companionDays,1);assert.equal(companion.gross,0);assert.equal(companion.rank,'none');assert.equal(companion.contribution,null);
  assert.equal(model.linkedGross+model.unlinkedGross,model.windowSales);assert.equal(model.unlinkedTickets,1);
  const sept=model.cohorts.find(row=>row.month==='2026-09');assert.equal(sept.customers,1);assert.equal(sept.followups[0].count,1);
  assert.equal(sept.followups[1].count,null);assert.equal(sept.followups[2].count,null);assert.equal(sept.provisional,false);
  const nov=model.cohorts.find(row=>row.month==='2026-11');assert.equal(nov.provisional,true);
  assert.doesNotThrow(()=>validateSnapshot(state));
  const csv=buildCustomerCohortCsv(model);assert.match(csv,/2026-09/);assert.doesNotMatch(csv,/サンプル|customer-1/);
});

test('same-day repeat is deduplicated; partial refund, customer correction and cancellation update rank without adding returns to sales',()=>{
  let state=createCustomerInsightsDemo(now);const model=calc(state),vip=named(model,'花子'),other=named(model,'未来店');
  state=doIt(state,{type:'seat',tableIds:['a2'],guests:1,setId:'set60',customerId:vip.id});
  const extra=state.tickets.at(-1).id;
  state=doIt(state,{type:'settle',ticketId:extra,payments:[{method:'cash',amount:quote(state,extra).remaining}]},now+1);
  state=doIt(state,{type:'depart',ticketId:extra},now+2);
  let next=calc(state);assert.equal(named(next,'花子').primaryDays,4);assert.equal(named(next,'花子').tickets,5);
  assert.equal(named(next,'花子').gross,vip.gross+6600);
  const ticket=state.tickets.find(row=>row.customerId===vip.id&&row.lines.some(line=>line.menuId==='beer'));
  const lineId=ticket.lines.find(row=>row.menuId==='beer').id;
  const preview=previewPartialRefund(state,ticket,lineId,now+3);
  const refund={type:'refundSettledLine',ticketId:ticket.id,lineId,method:'cash',reason:'部分返金確認',expectedRevision:ticket.settlementRevision??0,
    expectedPaymentsCorrectedAt:ticket.paymentsCorrectedAt??0,expectedAmount:preview.amount,expectedTotal:preview.totals.total};
  state=doIt(state,refund,now+3);next=calc(state);
  assert.equal(named(next,'花子').gross,vip.gross+6600-preview.amount);assert.equal(named(next,'花子').stockCost,3*260);
  assert.equal(named(next,'花子').primaryDays,4);
  state=doIt(state,{type:'correctSettledTicketCustomer',ticketId:extra,customerId:other.id,reason:'代表顧客を訂正'},now+4);next=calc(state);
  assert.equal(named(next,'未来店').gross,6600);assert.equal(named(next,'未来店').primaryDays,1);
  assert.equal(named(next,'花子').gross,vip.gross-preview.amount);
  state=doIt(state,{type:'cancelSettlement',mode:'accountingCorrection',ticketId:extra,reason:'二重会計訂正'},now+5);next=calc(state);
  assert.equal(named(next,'未来店').gross,0);assert.equal(named(next,'未来店').primaryDays,0);assert.equal(named(next,'未来店').firstDate,'');
});

test('missing historical sales and unreconciled inventory quantities never yield confident rank or direct profit estimate',()=>{
  const state=createCustomerInsightsDemo(now),legacy=structuredClone(state);
  delete legacy.closedDays[0].ticketSnapshots;
  const missing=calc(legacy);assert.equal(missing.rankComplete,false);assert.equal(named(missing,'花子').rank,'unknown');assert.equal(named(missing,'花子').contribution,null);
  assert.ok(missing.missingDates.includes(state.closedDays[0].date));
  const noCost=structuredClone(state),target=noCost.tickets.find(row=>row.customerId===named(calc(state),'花子').id);
  const purchase=target.lines.find(row=>row.menuId==='beer');noCost.movements=noCost.movements.filter(row=>row.sourceLineId!==purchase.id);
  const uncertain=calc(noCost);assert.equal(uncertain.rankComplete,true);assert.equal(named(uncertain,'花子').rank,'vip');assert.equal(named(uncertain,'花子').contribution,null);
  assert.equal(named(uncertain,'花子').missingDirect,1);assert.equal(named(uncertain,'太郎').stockCost,520);
});

test('only admin edits or reads rank analytics; audit, configuration transfer, cloud projection and backup preserve settings correctly',async()=>{
  let state=createCustomerInsightsDemo(now);const settings={...getCustomerRankSettings(state),lookbackDays:60,vipMinSales:100000,regularMinVisits:1};
  const command={type:'saveCustomerRankSettings',settings,reason:'店舗基準を変更'};
  assert.throws(()=>verifyCommand('manager',command,state),{code:'forbidden'});
  assert.throws(()=>doIt(state,command,now,manager),/権限|許可/);
  assert.equal(getCustomerInsights(state,{role:'manager'}),null);
  assert.equal(roleAllowsPage(state,'manager','customer-insights'),false);assert.equal(roleAllowsAction(state,'staff','customer-cohort-csv'),false);
  verifyCommand('admin',command,state);state=doIt(state,command);
  assert.equal(state.auditLog[0].action,'saveCustomerRankSettings');assert.equal(state.auditLog[0].reason,command.reason);
  assert.deepEqual(state.auditLog[0].after,settings);assert.equal(named(calc(state),'花子').primaryDays,3);assert.equal(named(calc(state),'花子').rank,'regular');
  const invalid={...settings,vipMinVisits:0};assert.equal(validCustomerRankSettings(invalid),false);
  assert.throws(()=>verifyCommand('admin',{...command,settings:invalid},state));
  assert.throws(()=>validateSnapshot({...state,customerRankSettings:invalid}));
  assert.equal(projectState(state,'manager',manager.id).customerRankSettings,undefined);assert.deepEqual(projectState(state,'admin',admin.id).customerRankSettings,settings);
  const file=exportStoreConfiguration(state);assert.deepEqual(file.customerRankSettings,settings);assert.doesNotMatch(JSON.stringify(file),/サンプル 花子/);
  const applied=doIt(createDemo('closed',now),{type:'importStoreConfiguration',configuration:parseStoreConfiguration(JSON.stringify(file))});
  assert.deepEqual(applied.customerRankSettings,settings);assert.deepEqual(applied.auditLog[0].after.customerRankSettings,settings);
  const restored=await readDemoBackup(await writeDemoBackup(state,now+1));assert.deepEqual((restored.snapshot??restored).customerRankSettings,settings);
  const disabled=doIt(state,{...command,settings:{...settings,enabled:false}});assert.equal(named(calc(disabled),'花子').rank,'disabled');
});

test('partial refund of an already served item retains its linked cost and reduces the recorded contribution',()=>{
  let state=doIt(createDemo('closed',now),{type:'open',date:day,openingCash:20000});
  state=doIt(state,{type:'saveCustomer',customer:{name:'サンプル'}});
  const customerId=state.customers[0].id;
  state=doIt(state,{type:'seat',tableIds:['a1'],guests:1,setId:'set60',customerId});
  const ticketId=state.tickets.at(-1).id;
  state=doIt(state,{type:'order',ticketId,items:[{menuId:'beer',quantity:1}]});
  const lineId=state.tickets.at(-1).lines.find(row=>row.menuId==='beer').id;
  state=doIt(state,{type:'serve',ticketId,lineId});
  state=doIt(state,{type:'settle',ticketId,payments:[{method:'cash',amount:quote(state,ticketId).remaining}]});
  const original=calc(state).customers[0],ticket=state.tickets.at(-1),preview=previewPartialRefund(state,ticket,lineId,now+1);
  state=doIt(state,{type:'refundSettledLine',ticketId,lineId,method:'cash',reason:'提供後返金',expectedRevision:ticket.settlementRevision??0,expectedPaymentsCorrectedAt:ticket.paymentsCorrectedAt??0,expectedAmount:preview.amount,expectedTotal:preview.totals.total},now+1);
  const after=calc(state).customers[0];
  assert.equal(after.stockCost,original.stockCost);assert.equal(after.stockCost,260);assert.equal(after.gross,original.gross-preview.amount);
  assert.equal(after.contribution,after.gross-state.tickets.at(-1).settlement.tax-after.stockCost);
});
