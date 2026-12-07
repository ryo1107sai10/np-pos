import {scopedCastPayrollCommands} from '../docs/scoped-cast-payroll.mjs';
import {scopedStaffPayrollCommands} from '../docs/scoped-staff-payroll.mjs';
import test from 'node:test';
import {scopedSettlementCommands} from '../docs/scoped-settlement.mjs';
import assert from 'node:assert/strict';
import {verifiedLiveScope,scopedCommandAllowed,scopedOpeningCash,liveScopeCommands} from '../docs/live-scope.mjs';
import {liveOrderBasis} from '../docs/live-order-response.mjs';
import {buildClosedPeriodCsv,aggregateClosedPeriod,closedPeriodSelection} from '../docs/closed-period.mjs';

const state={day:{date:'2026-11-30',status:'closed'},tables:[],tickets:[],stock:[],menu:[],cast:[],closedDays:[],floorMonthSales:null,
  controls:{register:{openingMode:'previous',openingCash:1000}}};
const response={revision:30,role:'admin',historyRevision:25,state,liveScope:{commands:[...liveScopeCommands],closedDates:['2026-11-30','2026-11-29'],openingCashHints:[{date:'2026-11-29',actualCash:5000}]}};

test('scoped workspace validation keeps exact dates, opening hints and unavailable month sales without history merging',()=>{
  const scope=verifiedLiveScope(response);assert.deepEqual(scope.closedDates,['2026-11-29','2026-11-30']);
  assert.equal(scopedOpeningCash(state,scope,'2026-12-01'),5000);
  assert.equal(scopedCommandAllowed(scope,state,{type:'open',date:'2026-12-01'}),true);
  for(const command of [{type:'open',date:'2026-11-29'},{type:'saveStoreSettings'},{type:'cancelSettlement'},{type:'settle',payments:[{method:'receivable'}]},{type:'seat',floorBookingId:'booking'}])assert.equal(scopedCommandAllowed(scope,state,command),false);
  assert.equal(scopedCommandAllowed(scope,{...state,terminalPaymentControl:{enabled:true}},{type:'settle',payments:[]}),false);
  assert.equal(liveOrderBasis({state,store:{id:'a',role:'admin'},user:{uid:'u'},revision:30,historyRevision:25,liveScope:scope}),null);
});
test('invalid role, historical state, date, opening amount and command envelopes cannot become scoped state',()=>{
  const mutate=[r=>r.role='cast',r=>r.role='staff',r=>r.profileId='custom',r=>r.historyRevision=31,r=>r.state.closedDays=[{sales:1}],r=>r.state.floorMonthSales=-1,r=>r.liveScope.closedDates.push('2026-11-31'),r=>r.liveScope.closedDates.push('2026-11-30'),r=>r.liveScope.openingCashHints.push({date:'2026-11-28',actualCash:1000}),r=>r.liveScope.openingCashHints[0].actualCash=-1,r=>r.liveScope.commands.push('refundSettledLine')];
  for(const f of mutate){const copy=structuredClone(response);f(copy);assert.equal(verifiedLiveScope(copy),null);}
});
test('built-in non-admin scopes validate only authorized commands and never expose staff cash hints or hidden sales',()=>{
  const staff=structuredClone(response);staff.role='staff';staff.liveScope.commands=['seat','order','settle'];staff.liveScope.closedDates=[];staff.liveScope.openingCashHints=[];
  assert.ok(verifiedLiveScope(staff));assert.equal(scopedCommandAllowed(verifiedLiveScope(staff),staff.state,{type:'order'}),true);assert.equal(scopedCommandAllowed(verifiedLiveScope(staff),staff.state,{type:'open',date:'2026-12-01'}),false);
  const manager=structuredClone(response);manager.role='manager';manager.liveScope.commands=manager.liveScope.commands.filter(type=>!['approveDiscount','rejectDiscount','correctRegisterCount','saveCalculationSettings','saveMenuPrice','cancelMenuPrice','saveCastRateSchedule','cancelCastRateSchedule','saveLayout','saveAutoExtensionSettings','saveCardFeeSettings','savePrintSettings','editArchivedCashMovement','voidArchivedCashMovement',...scopedSettlementCommands,...scopedStaffPayrollCommands,...scopedCastPayrollCommands,'saveManagedAttendance','reviewCastAttendance','saveShift','removeShift'].includes(type));assert.ok(verifiedLiveScope(manager));manager.state.rolePolicy={manager:{disabled:['reports','checkout']}};assert.equal(verifiedLiveScope(manager),null);
  manager.liveScope={commands:['order','seat'],closedDates:[],openingCashHints:[]};assert.ok(verifiedLiveScope(manager));manager.state.floorMonthSales=100;assert.equal(verifiedLiveScope(manager),null);
});
test('closed-period CSV is exact daily-only data with missing values blank, no customer or receivable fields',()=>{
  const rows=[{date:'2026-11-30',sales:3000,expenses:null,expectedCash:2000,actualCash:1950,discrepancy:-50,customer:'非公開顧客',receivables:999},
    {date:'2026-11-29',sales:0,expenses:50,openingCash:1000}];
  const result={source:'indexed',revision:25,...aggregateClosedPeriod(rows,'2026-11-01','2026-11-30')};
  const csv=buildClosedPeriodCsv(result,'=3+4');assert.equal(csv.split('\r\n').length,4);assert.ok(csv.includes('2026-11-30,\'=3+4,2026-11-01,2026-11-30,25,クラウド（取得時点）,3000'));
  assert.ok(csv.includes(',2000,1950,-50'));assert.ok(csv.includes('取得時点）,0,'));assert.doesNotMatch(csv,/非公開顧客|売掛|999/);
  assert.throws(()=>buildClosedPeriodCsv({...result,rows:[]},'店'));
  assert.deepEqual(closedPeriodSelection({mode:'month',month:'2024-02'},'2026-11-30'),{start:'2024-02-01',end:'2024-02-29',valid:true});
  assert.equal(closedPeriodSelection({mode:'range',start:'2024-01-01',end:'2026-01-01'},'2026-11-30').valid,false);
});

test('V11 closed-ticket cache omission is accepted only with an empty closed workspace and safe opening command',()=>{
 const closed=structuredClone(response);closed.liveScope.commands=['open'];closed.liveScope.omittedFields=['closedDays','tickets.closed-cache'];
 assert.ok(verifiedLiveScope(closed));
 const active=structuredClone(closed);active.state.day.status='open';assert.equal(verifiedLiveScope(active),null);
 const unsafe=structuredClone(closed);unsafe.liveScope.commands.push('order');assert.equal(verifiedLiveScope(unsafe),null);
 const partial=structuredClone(closed);partial.state.tickets=[{id:'partial-receipt'}];assert.equal(verifiedLiveScope(partial),null);
});

test('V12 completed-history omission accepts solely occupying visits and active-day operations',()=>{
 const active=structuredClone(response);active.state.day.status='open';active.state.tickets=[{id:'open',status:'open'},{id:'paid',status:'paid'}];active.liveScope.commands=['open','order','settle','depart','seat','close'];active.liveScope.closedDates=['2026-11-29'];active.liveScope.omittedFields=['closedDays','tickets.completed-history'];
 assert.ok(verifiedLiveScope(active));assert.equal(scopedCommandAllowed(verifiedLiveScope(active),active.state,{type:'order'}),true);
 for(const mutate of [r=>r.state.tickets.push({id:'done',status:'departed'}),r=>r.state.day.status='closed',r=>r.liveScope.commands.push('saveLayout'),r=>r.state.npActiveTicketRollup={sales:10}]){
  const wrong=structuredClone(active);mutate(wrong);assert.equal(verifiedLiveScope(wrong),null);
 }
});
