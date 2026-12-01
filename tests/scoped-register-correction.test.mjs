import test from 'node:test';import assert from 'node:assert/strict';
import {verifiedLiveScope,scopedCommandAllowed,scopedRegisterRecord,liveScopeCommands} from '../docs/live-scope.mjs';
import {renderArchiveHistory} from '../docs/archive-history-ui.mjs';
const date='2026-11-30',state={day:{date:'2026-12-01',status:'open'},tables:[],tickets:[],stock:[],menu:[],cast:[],closedDays:[]};
const envelope={revision:31,historyRevision:25,role:'admin',state,liveScope:{commands:[...liveScopeCommands],closedDates:[date],openingCashHints:[]}};
const header={source:'indexed',revision:25,date,kind:'day',ticketSnapshotsPresent:true,day:{date,expectedCash:10000,actualCash:9990,discrepancy:-10,cashDenominations:{'5000':1,'1000':4,'500':1,'100':4,'50':1,'10':4}}};
const command={type:'correctRegisterCount',date,actualCash:9990,reason:'実残高確認',cashDenominations:header.day.cashDenominations};
test('scoped register correction accepts only current indexed history, correct denominations and authorized historical date',()=>{
 const scope=verifiedLiveScope(envelope);assert.ok(scope);assert.deepEqual(scopedRegisterRecord(scope,state,header,25),header.day);assert.ok(scopedCommandAllowed(scope,state,command));
 assert.ok(scopedCommandAllowed(scope,{...state,day:{date,status:'closed'}},command));
 for(const bad of [{...header,revision:24},{...header,source:'canonical-fallback'},{...header,date:'2026-11-29'},{...header,day:{...header.day,discrepancy:42}},{...header,day:{...header.day,cashDenominations:{'1000':1}}}])assert.equal(scopedRegisterRecord(scope,state,bad,25),null);
 for(const bad of [{...command,date:'2026-11-29'},{...command,actualCash:10000},{...command,reason:''},{...command,cashDenominations:{'1000':1}},{...command,actualCash:-1}])assert.equal(scopedCommandAllowed(scope,state,bad),false);
 const manager={...envelope,role:'manager',liveScope:{...envelope.liveScope,commands:['open','correctRegisterCount']}};assert.equal(verifiedLiveScope(manager),null);
 assert.equal(scopedRegisterRecord({...scope,commands:['open']},state,header,25),null);
});
test('archive ledger correction control is not rendered with stale or absent validated record',()=>{
 const modal={ledger:{date,kind:'tickets',header,result:{records:[],revision:25,nextAfter:null}}};const api={escape:String,yen:String,button:(label,action)=>`<button data-action="${action}">${label}</button>`};
 assert.doesNotMatch(renderArchiveHistory(modal,api),/archive-register-correct/);assert.match(renderArchiveHistory(modal,{...api,registerCorrection:header.day}),/archive-register-correct/);
 assert.doesNotMatch(renderArchiveHistory({...modal,failed:'更新済'},{...api,registerCorrection:header.day}),/archive-register-correct/);
});

test('historically independent price and calculation setting changes remain admin-only and validate dates and targets',()=>{
 const activeState={...state,day:{date:'2026-12-01',status:'open'},menu:[{id:'set60',price:5000}],menuPriceHistory:[{menuId:'set60',activatedThrough:'2026-12-01',versions:[{id:'price-test',kind:'price',effectiveFrom:'2026-12-02',price:6000}]}]},scope=verifiedLiveScope({...envelope,state:activeState});
 const save={type:'saveMenuPrice',menuId:'set60',price:6000,effectiveFrom:'2026-12-02',reason:'価格変更'},cancel={type:'cancelMenuPrice',menuId:'set60',versionId:'price-test',reason:'予約取消'},calc={type:'saveCalculationSettings',effectiveFrom:'2026-12-02',reason:'計算条件変更',settings:{serviceRateBps:500,serviceRounding:'floor',taxRounding:'floor',serviceBase:'afterDiscount',priceMode:'exclusive'}};
 for(const good of [save,cancel,calc])assert.ok(scopedCommandAllowed(scope,activeState,good));
 for(const bad of [{...save,menuId:'absent'},{...save,price:-1},{...save,effectiveFrom:'2026-11-30'},{...cancel,versionId:'unknown'},{...calc,effectiveFrom:'2026-11-30'},{...calc,settings:{}},{type:'saveStoreSettings'},{type:'importStoreConfiguration'}])assert.equal(scopedCommandAllowed(scope,activeState,bad),false);
 const manager={...envelope,role:'manager',state:activeState,liveScope:{...envelope.liveScope,commands:['open','saveMenuPrice']}};assert.equal(verifiedLiveScope(manager),null);
});
