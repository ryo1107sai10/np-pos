import test from 'node:test';
import assert from 'node:assert/strict';
import {apply,createDemo,quote,summary,previewPartialRefund} from '../docs/engine.mjs';
import {getReportDay,getReportPeriod} from '../docs/report-period.mjs';
import {buildFreeeCsv} from '../docs/freee-export.mjs';
import {writeDemoBackup,readDemoBackup} from '../docs/demo-backup.mjs';
import {validateSnapshot,verifyCommand} from '../server/policy.mjs';
const date='2026-11-20',tomorrow='2026-11-21',now=Date.parse(`${date}T21:00:00+09:00`),next=now+86400000;
const A={id:'a',label:'管理者A',role:'admin'},B={id:'b',label:'管理者B',role:'admin'};
const run=(s,a,at=now,actor=A)=>apply(s,a,at,actor);
function fixture(){let s=run(createDemo('closed',now),{type:'open',date,openingCash:20000});
 s=run(s,{type:'seat',tableIds:['a1'],guests:1,setId:'set60'});const id=s.tickets[0].id;
 s=run(s,{type:'order',ticketId:id,items:[{menuId:'highball',quantity:2},{menuId:'castDrink',quantity:1,castIds:['cast2']}]});
 s=run(s,{type:'deposit',ticketId:id,method:'cash',amount:quote(s,id).remaining});
 return run(s,{type:'settle',ticketId:id,payments:[]});}
function command(s,t,menuId='highball',at=now){const line=t.lines.find(r=>r.menuId===menuId),p=previewPartialRefund(s,t,line.id,at,1);assert.ok(p.advanceChoice);
 return {type:'refundSettledLine',ticketId:t.id,lineId:line.id,method:'advance',refundDepositId:p.advanceDepositId,expectedRevision:t.settlementRevision??0,expectedPaymentsCorrectedAt:t.paymentsCorrectedAt??0,expectedAmount:p.amount,expectedTotal:p.totals.total,refundQuantity:1,expectedQuantity:line.quantity,reason:'元の現金前受金から部分返金済み'};}
test('single cash advance is partially refunded with retained original receipt, exact stock, payroll, cash and CSV',async()=>{
 let s=fixture(),t=s.tickets[0],orig=structuredClone(t),prior=summary(s);const first=command(s,t,'castDrink');
 verifyCommand('admin',first,s);assert.throws(()=>verifyCommand('staff',first,s),/権限/);assert.throws(()=>run(s,{...first,refundDepositId:'wrong'}),/前受金/);assert.throws(()=>run(s,{...first,method:'cash',refundDepositId:undefined}),/前受金/);
 s=run(s,first);assert.equal(s.tickets[0].deposits[0].id,orig.deposits[0].id);assert.equal(s.tickets[0].deposits[0].amount,first.expectedTotal);
 assert.deepEqual(s.partialRefunds[0].depositChange.before,orig.deposits);assert.equal(s.partialRefunds[0].depositChange.reduction.amount,first.expectedAmount);assert.equal(s.auditLog[0].after.refund.depositReduction.depositId,orig.deposits[0].id);
 assert.equal(summary(s).depositsReceived.cash,prior.depositsReceived.cash);assert.equal(summary(s).depositsApplied,prior.depositsApplied);assert.equal(summary(s).tenderPayments.cash,0);assert.equal(summary(s).sales,first.expectedTotal);assert.equal(summary(s).expectedCash,prior.expectedCash-first.expectedAmount);assert.equal(summary(s).commission.length,0);
 assert.ok(s.partialRefunds[0].quantityChange.stockMovementIds.length>0);validateSnapshot(s);assert.throws(()=>run(s,first),/更新/);
 const second=command(s,s.tickets[0],'highball',now+1);s=run(s,second,now+1);assert.equal(summary(s).expectedCash,prior.expectedCash-first.expectedAmount-second.expectedAmount);assert.equal(summary(s).sales,second.expectedTotal);
 assert.equal(getReportDay(s).current.refunds.cash,first.expectedAmount+second.expectedAmount);
 const csv=buildFreeeCsv(getReportPeriod(s,{mode:'day',date}),{mode:'tickets'});assert.equal(csv.salesTotal,second.expectedTotal);assert.equal(csv.journalCount,3);
 validateSnapshot(s);const restored=await readDemoBackup(await writeDemoBackup(s));assert.deepEqual(restored.snapshot.partialRefunds,s.partialRefunds);const broken=structuredClone(s);broken.partialRefunds[0].depositChange.reduction.amount++;assert.throws(()=>validateSnapshot(broken),/営業データ/);
});
test('previous day cash advance refund preserves original register evidence and reduces actual refund-day register once',()=>{
 let s=fixture(),t=s.tickets[0];s=run(s,{type:'depart',ticketId:t.id});s=run(s,{type:'close',actualCash:summary(s).expectedCash});const closed=structuredClone(s.closedDays[0]);
 s=run(s,{type:'open',date:tomorrow,openingCash:20000},next);const cmd=command(s,s.closedDays[0].ticketSnapshots[0],'highball',next);s=run(s,cmd,next);
 assert.equal(s.closedDays[0].sales,closed.sales-cmd.expectedAmount);for(const key of ['expectedCash','actualCash','discrepancy','payments','tenderPayments','depositsReceived','depositsApplied'])assert.deepEqual(s.closedDays[0][key],closed[key]);
 assert.equal(summary(s).expectedCash,20000-cmd.expectedAmount);assert.equal(getReportDay(s,tomorrow).current.refunds.cash,cmd.expectedAmount);validateSnapshot(s);
 const csv=buildFreeeCsv(getReportPeriod(s,{mode:'range',start:date,end:tomorrow}),{mode:'tickets'});assert.equal(csv.salesTotal,cmd.expectedTotal);assert.match(csv.csv,/2026\/11\/21.*売上高.*現金/);
});
test('advance refund approval fences identities and executes exact approved deposit reduction once',()=>{
 let s=fixture();s=run(s,{type:'enableRefundApproval',reason:'内部統制'},now+1);const cmd=command(s,s.tickets[0],'highball',now+2),prior=summary(s);
 assert.throws(()=>run(s,cmd,now+2),/二者承認/);s=run(s,{type:'requestRefundApproval',refundAction:cmd},now+2);const entry=s.refundApproval.entries[0],id=entry.id;
 assert.equal(entry.snapshot.before.deposits[0].amount,prior.sales);assert.equal(entry.snapshot.after.deposits[0].amount,cmd.expectedTotal);assert.equal(summary(s).expectedCash,prior.expectedCash);
 assert.throws(()=>run(s,{type:'reviewRefundApproval',approvalId:id,decision:'approve',reason:'承認確認'},now+3),/異なる/);
 s=run(s,{type:'reviewRefundApproval',approvalId:id,decision:'approve',reason:'承認確認'},now+3,B);s=run(s,{type:'executeRefundApproval',approvalId:id,reason:'現金返金確認',confirmExternal:true},now+4);
 assert.equal(summary(s).expectedCash,prior.expectedCash-cmd.expectedAmount);assert.equal(s.partialRefunds.length,1);assert.equal(s.partialRefunds[0].depositChange.reduction.depositId,cmd.refundDepositId);validateSnapshot(s);
});
