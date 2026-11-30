import test from 'node:test';import assert from 'node:assert/strict';
import {apply,createDemo,quote,summary} from '../docs/engine.mjs';
import {getOperationalAlerts,validOperationalAlertReviews} from '../docs/operational-alerts.mjs';
import {projectState,validateSnapshot,verifyCommand} from '../server/policy.mjs';
const at=Date.parse('2026-11-30T20:00:00+09:00');
const admin={id:'owner',label:'合成管理者',role:'admin'};
const staff={id:'staff',label:'合成スタッフ',role:'staff'};
function fixture(){let state=apply(createDemo('closed',at),{type:'open',openingCash:20000},at,admin);state=apply(state,{type:'seat',tableIds:['a1'],guests:2,setId:'set60'},at+1000,admin);
const ticketId=state.tickets[0].id;state=apply(state,{type:'discount',ticketId,mode:'amount',value:4000,reasonCode:'coupon',reason:'合成割引'},at+2000,admin);state=apply(state,{type:'settle',ticketId,payments:[{method:'cash',amount:quote(state,ticketId).remaining}]},at+3000,admin);state=apply(state,{type:'depart',ticketId},at+4000,admin);return apply(state,{type:'close',actualCash:summary(state).expectedCash-2000,reason:'合成差額'},at+5000,admin);}
test('owner sees measurable discount and till difference candidates, acknowledges with immutable actor/reason',()=>{
 let state=fixture();const model=getOperationalAlerts(state);assert.equal(model.alerts.filter(x=>x.kind==='discount').length,1);assert.equal(model.alerts.filter(x=>x.kind==='cash').length,1);
 const alert=model.alerts.find(x=>x.kind==='cash');const cmd={type:'reviewOperationalAlert',alertId:alert.id,reason:'実査と領収証を確認'};
 assert.throws(()=>apply(state,cmd,at+6000,staff),/管理者/);assert.throws(()=>verifyCommand('manager',cmd,state),{code:'forbidden'});
 state=apply(state,cmd,at+6000,admin);const review=getOperationalAlerts(state).alerts.find(x=>x.id===alert.id).review;
 assert.equal(review.actorId,admin.id);assert.equal(review.reason,cmd.reason);assert.ok(validOperationalAlertReviews(state.operationalAlertReviews));assert.equal(state.auditLog[0].action,'reviewOperationalAlert');
 assert.throws(()=>apply(state,cmd,at+7000,admin),/変更されています/);
 assert.equal(projectState(state,'staff','staff').operationalAlertReviews,undefined);
 const migrated=validateSnapshot(state);assert.equal(migrated.operationalAlertReviews[0].actorId,'imported-browser');
});
test('review ids change when the underlying cash difference changes; no false zero baseline',()=>{
 let state=fixture();const old=getOperationalAlerts(state).alerts.find(x=>x.kind==='cash');state=apply(state,{type:'reviewOperationalAlert',alertId:old.id,reason:'確認'},at+6000,admin);
 state.closedDays[0].actualCash+=1000;
 const current=getOperationalAlerts(state).alerts.find(x=>x.kind==='cash');assert.ok(current);assert.notEqual(current.id,old.id);assert.equal(current.review,null);assert.equal(getOperationalAlerts(state).alerts.filter(x=>x.kind==='sales').length,0);
});
test('store-specific thresholds change candidates, retain review history and restrict edits',()=>{
 let state=fixture();const old=getOperationalAlerts(state).alerts.find(x=>x.kind==='cash');state=apply(state,{type:'reviewOperationalAlert',alertId:old.id,reason:'実査'},at+6000,admin);
 const thresholds={discountAmount:10000,discountPercent:30,cashDifference:5000,salesBaseline:10000,salesPercent:50,cancellationCount:4};
 const command={type:'saveAlertThresholds',thresholds,reason:'店舗基準の変更'};
 assert.throws(()=>verifyCommand('manager',command,state));assert.throws(()=>verifyCommand('admin',{...command,thresholds:{...thresholds,cashDifference:0}},state));
 state=apply(state,command,at+7000,admin);
 const model=getOperationalAlerts(state);assert.equal(model.alerts.length,0);assert.equal(model.reviews.length,1);
 assert.equal(state.auditLog[0].action,'saveAlertThresholds');assert.equal(projectState(state,'staff','staff').alertThresholds,undefined);assert.deepEqual(validateSnapshot(state).alertThresholds,thresholds);
});
