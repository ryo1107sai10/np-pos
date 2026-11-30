import test from 'node:test';
import assert from 'node:assert/strict';
import {apply,createDemo,quote,summary} from '../docs/engine.mjs';
import {couponState,couponAvailability,validCouponsSnapshot,buildCouponCsv} from '../docs/coupons.mjs';
import {projectState,validateSnapshot,verifyCommand} from '../server/policy.mjs';
const date='2026-11-30',at=Date.parse(`${date}T20:00:00+09:00`);
const actor={id:'admin',label:'管理者テスト',role:'admin'},staff={id:'staff',label:'スタッフ',role:'staff'},manager={id:'manager',label:'店長',role:'manager'};
const run=(s,a,offset=0,who=actor)=>apply(s,a,at+offset,who);
const issue={type:'issueCoupon',code:'WELCOME-1',label:'初回来店特典',amount:1000,validFrom:date,validThrough:'2026-12-31',reason:'販促'};
const fixture=()=>{let s=run(createDemo('closed',at),{type:'open',date,openingCash:30000});s=run(s,{type:'seat',tableIds:['a1'],guests:1,setId:'set60'},1);s=run(s,{type:'seat',tableIds:['a2'],guests:1,setId:'set60'},2);return s;};
const ticket=(s,id)=>s.tickets.find(row=>row.id===id);
const applyCoupon=(s,ticketId,offset=4,code='welcome-1')=>run(s,{type:'applyCoupon',ticketId,code,reason:'提示'},offset);
const settle=(s,ticketId,offset=5,who=staff)=>run(s,{type:'settle',ticketId,payments:[{method:'cash',amount:quote(s,ticketId).remaining}]},offset,who);

test('issue, reserve once, release and consume; billing and immutable history use existing discount logic',()=>{
 let s=fixture();const [first,second]=s.tickets.map(row=>row.id);const before=quote(s,first);s=run(s,issue,3);const couponId=s.coupons[0].id;
 assert.equal(couponState(s.coupons[0]),'available');assert.throws(()=>run(s,{...issue,code:'welcome-1'},4),/再利用/);
 s=applyCoupon(s,first);assert.equal(couponState(s.coupons[0]),'reserved');assert.equal(quote(s,first).discount,1000);assert.ok(quote(s,first).total<before.total);
 assert.throws(()=>applyCoupon(s,second,5),/利用可能/);
 assert.throws(()=>run(s,{type:'discount',ticketId:first,mode:'amount',value:0,reason:'変更',reasonCode:'other'},5),/クーポン/);
 assert.throws(()=>run(s,{type:'revokeCoupon',couponId,reason:'取消'},5),/未使用/);
 s=run(s,{type:'removeCoupon',ticketId:first,couponId,reason:'不要'},6);assert.equal(quote(s,first).total,before.total);assert.equal(ticket(s,first).coupon,undefined);
 s=applyCoupon(s,second,7);s=settle(s,second,8);assert.equal(couponState(s.coupons[0]),'redeemed');assert.equal(s.coupons[0].history.at(-1).actor.role,'staff');
 assert.throws(()=>applyCoupon(s,first,9),/利用可能/);
 assert.throws(()=>run(s,{type:'correctSettledContents',ticketId:second,discount:0,reason:'変更',expectedTotal:before.total},9),/クーポン/);
 assert.ok(validCouponsSnapshot(s));assert.ok(validateSnapshot(s));assert.match(buildCouponCsv(s),/利用確定/);assert.ok(s.auditLog.some(row=>row.action==='issueCoupon'));
 assert.equal(projectState(s,'manager','manager').coupons,undefined);
});
test('unsettled void releases a reserved voucher; reopened visit is not discounted until explicitly applied',()=>{
 let s=fixture();const id=s.tickets[0].id;s=run(s,issue,3);s=applyCoupon(s,id,4);
 s=run(s,{type:'void',ticketId:id,reason:'来店取消',returnStock:true},5,manager);
 assert.equal(couponState(s.coupons[0]),'available');assert.equal(ticket(s,id).discount,0);assert.equal(ticket(s,id).coupon,undefined);
 s=run(s,{type:'reopenTicket',ticketId:id,tableIds:['a1'],reason:'訂正'},6);
 assert.equal(ticket(s,id).discount,0);assert.ok(validCouponsSnapshot(s));
 s=applyCoupon(s,id,7);s=settle(s,id,8);assert.ok(validCouponsSnapshot(s));
});
test('accounting correction reopening of same ticket keeps the redeemed coupon; refund-created successor does not',()=>{
 let s=fixture();const id=s.tickets[0].id;s=run(s,issue,3);s=applyCoupon(s,id,4);s=settle(s,id,5);
 s=run(s,{type:'cancelSettlement',ticketId:id,mode:'accountingCorrection',reason:'誤操作'},6);
 s=run(s,{type:'reopenTicket',ticketId:id,tableIds:['a1'],reason:'再会計'},7);
 assert.equal(ticket(s,id).discount,1000);assert.equal(couponState(s.coupons[0]),'redeemed');assert.ok(validCouponsSnapshot(s));
 s=settle(s,id,8);assert.equal(s.coupons[0].history.filter(row=>row.type==='redeemed').length,1);
 s=run(s,{type:'cancelSettlement',ticketId:id,mode:'actualRefund',reason:'返金済み'},9);
 const cancellationId=s.cancelledSettlements[0].id;
 s=run(s,{type:'reopenTicket',ticketId:id,cancellationId,tableIds:['a1'],reason:'次の伝票'},10);
 const successor=s.tickets.find(row=>row.reopenedFrom?.cancellationId===cancellationId);assert.ok(successor);assert.equal(successor.discount,0);assert.equal(successor.coupon,undefined);assert.ok(validCouponsSnapshot(s));
});
test('dates, limits, authorization, migration and tampered-ledger validation',()=>{
 let s=fixture();const id=s.tickets[0].id;assert.throws(()=>verifyCommand('manager',issue,s));assert.throws(()=>run(s,issue,3,manager));
 assert.throws(()=>run(s,{...issue,validThrough:'2026-11-29',validFrom:'2026-11-01'},3));
 s=run(s,{...issue,validFrom:'2026-12-01'},3);assert.equal(couponAvailability(s.coupons[0],date),'notStarted');assert.throws(()=>applyCoupon(s,id,4));
 s=run(s,{type:'revokeCoupon',couponId:s.coupons[0].id,reason:'発行取消'},4);assert.equal(couponState(s.coupons[0]),'revoked');assert.equal(validateSnapshot(s).coupons[0].history[0].actor.id,'imported-browser');
 let t=fixture();t=run(t,issue,3);t=applyCoupon(t,t.tickets[0].id,4);const altered=structuredClone(t);altered.coupons[0].amount=900;assert.equal(validCouponsSnapshot(altered),false);assert.throws(()=>validateSnapshot(altered));
 const orphan=structuredClone(t);delete orphan.tickets[0].coupon;assert.equal(validCouponsSnapshot(orphan),false);
});
