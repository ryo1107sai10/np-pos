import test from 'node:test';
import assert from 'node:assert/strict';
import {apply,createDemo,quote,summary,getSettlementPaymentFees,previewPartialRefund} from '../docs/engine.mjs';
import {individualEqualShares,normalizeIndividualCheckout,individualReceiptBreakdown,validIndividualCheckoutSnapshot,isCurrentIndividualCheckout} from '../docs/individual-checkout.mjs';
import {openTerminalPlan,currentAttempt,terminalPlanReady,validTerminalPaymentSnapshot} from '../docs/terminal-payments.mjs';
import {roleAllowsAction} from '../docs/role-policy.mjs';
import {validateSnapshot,verifyCommand} from '../server/policy.mjs';
import {readDemoBackup,writeDemoBackup} from '../docs/demo-backup.mjs';

const date='2026-11-30',at=Date.parse(`${date}T21:00:00+09:00`),admin={id:'admin',label:'管理者',role:'admin'};
const step=(state,action,offset=0)=>{verifyCommand(admin.role,action,state);return apply(state,action,at+offset,admin);};
function fixture(guests=3){
 let s=step(createDemo('closed',at),{type:'open',date,openingCash:20000});
 s=step(s,{type:'seat',tableIds:['a1','a2'],guests,setId:'set60'});return s;
}
function settlement(s,payments,allocation,extra={}){return {type:'settle',ticketId:s.tickets[0].id,payments,individualCheckout:allocation,expectedCardFee:getSettlementPaymentFees(s,payments).total,...extra};}

test('even split uses deterministic yen remainder and exact payer and grouped fee rows, including ticket-level deposit',async()=>{
 assert.deepEqual(individualEqualShares(10000,3),[3334,3333,3333]);assert.deepEqual(individualEqualShares(1,3),[1,0,0]);
 assert.throws(()=>individualEqualShares(10,11),/人数/);
 let s=fixture();const id=s.tickets[0].id;
 s=step(s,{type:'deposit',ticketId:id,method:'cash',amount:1});s=step(s,{type:'saveCardFeeSettings',settings:{enabled:true,rateBps:775}});
 const due=quote(s,id).remaining,shares=individualEqualShares(due,3),allocation={mode:'equal',shares,assignments:[0,0,1,2]};
 const payments=[{method:'cash',amount:1},{method:'card',amount:shares[0]-1},{method:'card',amount:shares[1]},{method:'qr',amount:shares[2]}];
 const fees=getSettlementPaymentFees(s,payments),before=summary(s).sales;
 assert.throws(()=>step(s,settlement(s,payments,{...allocation,assignments:[1,0,1,2]})),/負担額/);
 assert.throws(()=>step(s,settlement(s,payments,{...allocation,shares:[shares[0]+1,shares[1]-1,shares[2]]})),/端数/);
 assert.throws(()=>step(s,settlement(s,[...payments.slice(0,3),{method:'receivable',amount:shares[2]}],allocation)),/支払行/);
 s=step(s,settlement(s,payments,allocation));const t=s.tickets[0],snapshot=t.individualCheckout;
 assert.equal(snapshot.depositCredit,1);assert.deepEqual(snapshot.shares,shares);assert.equal(snapshot.settledTotal,quote(s,id).total);
 assert.deepEqual(snapshot.rows.map(r=>r.paymentId),t.payments.map(r=>r.id));assert.deepEqual(snapshot.rows.map(r=>r.fee),fees.fees);
 assert.equal(summary(s).sales,before+snapshot.settledTotal);assert.equal(individualReceiptBreakdown(snapshot).reduce((sum,row)=>sum+row.grossAmount,0),due+fees.total);
 assert.equal(isCurrentIndividualCheckout(t),true);assert.deepEqual(validateSnapshot(s).tickets[0].individualCheckout,snapshot);
 assert.deepEqual((await readDemoBackup(await writeDemoBackup(s))).snapshot.tickets[0].individualCheckout,snapshot);
 assert.deepEqual(s.auditLog.find(row=>row.action==='settle').after.individualCheckout,snapshot);
 const invalid=structuredClone(s);invalid.tickets[0].individualCheckout.rows[0].paymentId='wrong';assert.equal(validIndividualCheckoutSnapshot(invalid.tickets[0]),false);
 assert.throws(()=>validateSnapshot(invalid),/個別支払/);
});

test('custom shares can include zero, audit retains original attribution after payment correction and full cancellation',()=>{
 let s=fixture();const ticketId=s.tickets[0].id,due=quote(s,ticketId).remaining;
 const payments=[{method:'cash',amount:100},{method:'qr',amount:due-100}],allocation={mode:'custom',shares:[100,0,due-100],assignments:[0,2]};
 s=step(s,settlement(s,payments,allocation));const snapshot=structuredClone(s.tickets[0].individualCheckout);
 assert.equal(individualReceiptBreakdown(snapshot)[1].grossAmount,0);
 s=step(s,{type:'correctSettledTicketPayments',ticketId,payments:[{method:'cash',amount:due}],reason:'支払方法を訂正'},10);
 assert.deepEqual(s.tickets[0].individualCheckout,snapshot);assert.equal(isCurrentIndividualCheckout(s.tickets[0]),false);assert.ok(validIndividualCheckoutSnapshot(s.tickets[0]));assert.ok(validateSnapshot(s));
 s=step(s,{type:'cancelSettlement',ticketId,mode:'actualRefund',reason:'全額返金を確認'},20);
 assert.equal(s.tickets[0].individualCheckout,undefined);assert.deepEqual(s.cancelledSettlements[0].receipt.individualCheckout,snapshot);assert.ok(validateSnapshot(s));
});

test('partial refunds preserve original attribution rather than assigning recipient',()=>{
 let s=fixture(),ticketId=s.tickets[0].id;s=step(s,{type:'order',ticketId,items:[{menuId:'highball',quantity:2}]});
 const due=quote(s,ticketId).remaining,payments=[{method:'cash',amount:due}],allocation={mode:'custom',shares:[due,0,0],assignments:[0]};
 s=step(s,settlement(s,payments,allocation));const t=s.tickets[0],old=t.individualCheckout,line=t.lines.find(row=>row.menuId==='highball');
 const {amount,totals}=previewPartialRefund(s,t,line.id,at+100);
 s=step(s,{type:'refundSettledLine',ticketId,lineId:line.id,method:'cash',reason:'商品返金を確認',expectedAmount:amount,expectedTotal:totals.total,expectedRevision:t.settlementRevision,expectedPaymentsCorrectedAt:0},100);
 assert.deepEqual(s.tickets[0].individualCheckout,old);assert.equal(isCurrentIndividualCheckout(s.tickets[0]),false);assert.ok(validateSnapshot(s));
});

test('recording individual shares requires the split permission while ordinary tender combinations remain available',()=>{
 const state=fixture(2),due=quote(state,state.tickets[0].id).remaining,shares=individualEqualShares(due,2);
 const payments=[{method:'cash',amount:shares[0]},{method:'qr',amount:shares[1]}];
 const command=settlement(state,payments,{mode:'equal',shares,assignments:[0,1]});
 const staff={id:'staff',label:'スタッフ',role:'staff'};
 const profileId='role-aabbccdd-1234-4abc-8abc-123456abcdef';
 state.rolePolicy={custom:{[profileId]:{label:'レジ担当',base:'manager',allowed:['takePayment']}}};
 assert.throws(()=>verifyCommand('staff',command,state),{code:'forbidden'});
 assert.throws(()=>apply(state,command,at,staff),/店舗設定/);
 assert.throws(()=>verifyCommand('manager',command,state,profileId),{code:'forbidden'});
 assert.equal(roleAllowsAction(state,'manager','payment-equal-split',profileId),false);
 verifyCommand('staff',settlement(state,payments,undefined),state);
 state.rolePolicy.custom[profileId].allowed.push('transferTickets');
 verifyCommand('manager',command,state,profileId);
 assert.equal(roleAllowsAction(state,'manager','payment-equal-split',profileId),true);
});

test('manual terminal workflow freezes exact payer assignment and disallows changing allocation after confirmation',()=>{
 let s=fixture(2),ticketId=s.tickets[0].id,due=quote(s,ticketId).remaining;
 s=step(s,{type:'saveTerminalPaymentControl',enabled:true,reason:'端末照合開始'});
 const shares=individualEqualShares(due,2),payments=[{method:'card',amount:shares[0]},{method:'cash',amount:shares[1]}],allocation={mode:'custom',shares,assignments:[0,1]};
 s=step(s,{type:'beginTerminalPlan',ticketId,payments,expectedDue:due,expectedCardFee:0,individualCheckout:allocation});
 const p=openTerminalPlan(s,ticketId);assert.deepEqual(p.individualCheckout,allocation);
 s=step(s,{type:'beginTerminalAttempt',planId:p.id,rowIndex:0},10);
 s=step(s,{type:'resolveTerminalAttempt',planId:p.id,attemptId:currentAttempt(openTerminalPlan(s,ticketId),0).id,result:'confirmed',reference:'DEMO-INDIVIDUAL-1',reason:'端末控え確認'},20);
 assert.ok(terminalPlanReady(openTerminalPlan(s,ticketId)));
 const swapped={mode:'custom',shares:shares.slice().reverse(),assignments:[1,0]};assert.ok(normalizeIndividualCheckout(swapped,payments,due,2));
 assert.throws(()=>step(s,settlement(s,payments,swapped,{terminalPlanId:p.id}),30),/個別支払の割当/);
 assert.throws(()=>step(s,settlement(s,payments,undefined,{terminalPlanId:p.id}),30),/個別支払の割当/);
 const staff={id:'staff',label:'スタッフ',role:'staff'};
 const confirmed=settlement(s,payments,allocation,{terminalPlanId:p.id});
 verifyCommand(staff.role,confirmed,s);
 s=apply(s,confirmed,at+30,staff);
 assert.ok(validTerminalPaymentSnapshot(s,{quote,fees:getSettlementPaymentFees}));assert.ok(validateSnapshot(s));
 const tampered=structuredClone(s);tampered.terminalPaymentPlans[0].individualCheckout=swapped;assert.equal(validTerminalPaymentSnapshot(tampered,{quote,fees:getSettlementPaymentFees}),false);
});
