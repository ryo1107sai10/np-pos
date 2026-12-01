import test from 'node:test';
import assert from 'node:assert/strict';
import {verifyScopedTodayReport,scopedTodayCashRows,scopedTodayReceipts,scopedTodayReportCsv,scopedTodayCashCsv,renderScopedTodayReport} from '../docs/scoped-today-report.mjs';
import {verifiedLiveScope,scopedCommandAllowed,liveScopeCommands} from '../docs/live-scope.mjs';

const date='2026-11-30',day={date,status:'open'},state={day,tickets:[{id:'settled',number:101,status:'paid',settlement:{total:12000}},{id:'active',number:102,status:'open'}],tables:[],stock:[],cast:[],menu:[],closedDays:[],
  cashMovements:[{id:'cash1',date,at:100,kind:'expense',category:'supplies',amount:300,reason:'備品',destination:''},{id:'cash2',date,at:200,kind:'deposit',category:'float',amount:500,reason:'釣銭',destination:''},{id:'cash3',date,at:300,kind:'expense',category:'supplies',amount:200,voidedAt:310,reason:'誤操作',destination:''}],cashAccounts:[{id:'v',kind:'vault'},{id:'p',kind:'payee'}]};
const report={date,status:'open',sales:12000,guests:2,tickets:1,cash:10000,card:2000,qr:0,cashIn:500,cashOut:300,expenses:300,openingCash:20000,expectedCash:30200,actualCash:null,discrepancy:null};

test('scope report only exposes validated fixed fields and keeps unknown values null',()=>{
  assert.deepEqual(verifyScopedTodayReport({...report,private:'no',receivableSales:900},state,'admin',true),{...report,cashMovementCount:null});
  assert.equal(verifyScopedTodayReport({...report,sales:undefined},state,'admin',true),null);assert.equal(verifyScopedTodayReport({...report,actualCash:0},state,'admin',true),null);
  assert.equal(verifyScopedTodayReport(report,state,'staff',true),null);assert.equal(verifyScopedTodayReport(report,state,'admin',false),null);
  const staff={...report};for(const key of Object.keys(staff))if(!['date','status','sales','guests','tickets'].includes(key))staff[key]=null;
  assert.ok(verifyScopedTodayReport(staff,state,'staff',true));assert.doesNotMatch(scopedTodayReportCsv(staff,'店',3,'staff'),/現金受取|経費|レジ/);
  const csv=scopedTodayReportCsv({...report,qr:null},'=3+4',5);assert.match(csv,/営業中（取得時点）/);assert.match(csv,/12000,1,2,10000,2000,,500/);assert.doesNotMatch(csv,/売掛|顧客|private/);
});

test('receipt and cash detail UI/CSV require exact stored count and monetary totals',()=>{
 assert.equal(scopedTodayReceipts(state,report).length,1);assert.equal(scopedTodayReceipts(state,{...report,sales:1}),null);assert.equal(scopedTodayCashRows(state,report).length,3);assert.equal(scopedTodayCashRows(state,{...report,expenses:0}),null);
 const csv=scopedTodayCashCsv(scopedTodayCashRows(state,report),report,'店',5);assert.match(csv,/備品/);assert.match(csv,/取消済み/);assert.doesNotMatch(csv,/売掛/);
 const html=renderScopedTodayReport('cash',state,{role:'admin',todayReport:{...report,cashOut:0}},5,{escape:String,yen:String,button:label=>label});assert.match(html,/明細が不足/);assert.doesNotMatch(html,/備品|釣銭（理由）/);
 const closed={...report,status:'closed',actualCash:30200,discrepancy:0};assert.ok(verifyScopedTodayReport(closed,{...state,day:{date,status:'closed'}},'admin',true));assert.equal(scopedTodayCashRows(state,closed),null);assert.equal(scopedTodayCashRows(state,{...closed,cashMovementCount:3}).length,3);assert.equal(scopedTodayCashRows(state,{...closed,cashMovementCount:4}),null);
 assert.equal(verifyScopedTodayReport({...closed,discrepancy:1},{...state,day:{date,status:'closed'}},'admin',true).discrepancy,null);
});

test('scope commands restrict cash and print to current authorized records; no vault or historical mutations',()=>{
 const scope=verifiedLiveScope({revision:10,historyRevision:7,role:'admin',state,liveScope:{commands:[...liveScopeCommands],closedDates:[],openingCashHints:[],todayReport:report}});
 assert.ok(scope);assert.ok(scopedCommandAllowed(scope,state,{type:'recordCashMovement',kind:'expense',category:'other',cashAccountId:'p'}));
 for(const command of [{type:'recordCashMovement',kind:'deposit',category:'safe'},{type:'recordCashMovement',kind:'expense',category:'other',cashAccountId:'v'},{type:'editCashMovement',movementId:'past'},{type:'voidCashMovement',movementId:'cash3'},{type:'issuePrintDocument',date:'2026-11-29',ticketId:'settled'},{type:'issuePrintDocument',date,ticketId:'absent'},{type:'recordStockOperation',kind:'purchaseCancellation'}])assert.equal(scopedCommandAllowed(scope,state,command),false);
 assert.ok(scopedCommandAllowed(scope,state,{type:'issuePrintDocument',date,ticketId:'settled'}));assert.ok(scopedCommandAllowed(scope,state,{type:'editCashMovement',movementId:'cash1',kind:'expense',category:'other'}));
 assert.equal(scopedCommandAllowed(scope,{...state,day:{date,status:'closed'}},{type:'recordCashMovement'}),false);
});
