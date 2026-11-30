import test from 'node:test';
import assert from 'node:assert/strict';
import {apply,createDemo,previewTicketTransfer,quote,summary,getTicketForTable,tableStatus} from '../docs/engine.mjs';
import {validSameTableCheckoutSnapshot} from '../docs/ticket-transfer.mjs';
import {validateSnapshot,verifyCommand} from '../server/policy.mjs';
import {readDemoBackup,writeDemoBackup} from '../docs/demo-backup.mjs';
import {getPrintDocuments} from '../docs/print-domain.mjs';
import {roleAllowsCommand,roleAllowsAction} from '../docs/role-policy.mjs';
const date='2026-11-30',at=Date.parse(`${date}T21:00:00+09:00`),owner={id:'owner',label:'店長',role:'admin'},manager={id:'manager',label:'担当者',role:'manager'},staff={id:'staff',label:'スタッフ',role:'staff'};
const step=(state,action,offset=0,actor=owner)=>{verifyCommand(actor.role,action,state,actor.profileId);return apply(state,action,at+offset,actor);};
function fixture(guests=3){let s=step(createDemo('closed',at),{type:'open',date,openingCash:20000});return step(s,{type:'seat',tableIds:['a1','a2'],guests,setId:'set60'});}
function draft(s,extra={}){return {type:'partialSettleTicket',ticketId:s.tickets[0].id,guests:1,lines:[],depositIds:[],reason:'先に退店されるお客様の会計',...extra};}
function command(s,extra={},offset=10,actor=owner){const d=draft(s,extra),p=previewTicketTransfer(s,d,at+offset,actor);return {...d,expectedSourceTotal:p.sourceQuote.total,expectedTargetTotal:p.targetQuote.total,expectedSourceDue:p.sourceQuote.remaining,expectedTargetDue:p.targetQuote.remaining,expectedSourceGuests:p.source.guests+p.target.guests};}
const settle=(s,id,offset=10)=>step(s,{type:'settle',ticketId:id,payments:quote(s,id).remaining?[{method:'cash',amount:quote(s,id).remaining}]:[]},offset);

test('same-table partial checkout creates exact independent sale, keeps all tables active and supports remaining orders and archived close',async()=>{
 let s=fixture(),id=s.tickets[0].id;s=step(s,{type:'order',ticketId:id,items:[{menuId:'castDrink',quantity:2,castIds:['cast1']}]});
 s=step(s,{type:'deposit',ticketId:id,method:'cash',amount:3000});
 const prior=structuredClone(s),source=s.tickets[0],original=quote(s,id),line=source.lines.find(row=>row.menuId==='castDrink'),deposit=source.deposits[0];
 const cmd=command(s,{lines:[{lineId:line.id,quantity:line.quantity}],depositIds:[deposit.id],cashReceived:20000},10,manager);
 const beforeCash=summary(s).expectedCash;
 s=step(s,cmd,10,manager);const [remaining,child]=s.tickets;
 assert.equal(remaining.id,id);assert.equal(remaining.status,'open');assert.equal(remaining.guests,2);assert.deepEqual(remaining.tableIds,source.tableIds);
 assert.equal(child.sameTableCheckout,true);assert.equal(child.splitFrom.ticketId,id);assert.equal(child.status,'departed');assert.equal(child.guests,1);assert.equal(child.departedAt,child.settledAt);
 for(const tableId of source.tableIds){assert.equal(getTicketForTable(s,tableId).id,id);assert.notEqual(tableStatus(s,tableId,at+10),'available');}
 assert.equal(quote(s,id).total+child.settlement.total,original.total);assert.deepEqual(child.deposits,[deposit]);assert.equal(remaining.deposits.length,0);
 assert.equal(summary(s).sales,child.settlement.total);assert.equal(summary(s).expectedCash,beforeCash+cmd.expectedTargetDue);assert.equal(summary(s).guests,1);
 assert.equal(child.cashTender.received,20000);assert.equal(child.cashTender.change,20000-cmd.expectedTargetDue);
 assert.deepEqual(s.movements,prior.movements);assert.deepEqual(s.stock,prior.stock);assert.deepEqual(child.settlement.commission,original.commission);
 assert.equal(s.auditLog[0].action,'partialSettleTicket');assert.deepEqual(s.auditLog[0].relatedTicketIds,[id,child.id]);assert.equal(s.auditLog[0].after.sameTableCheckout,true);
 assert.throws(()=>step(s,cmd,20,manager),/変わりました/);assert.throws(()=>step(s,{type:'close',actualCash:summary(s).expectedCash},20),/使用中/);
 assert.throws(()=>step(s,{type:'depart',ticketId:id},20),/会計を確定/);
 assert.ok(validSameTableCheckoutSnapshot(s));assert.ok(validateSnapshot(s));
 const copy=(await readDemoBackup(await writeDemoBackup(s))).snapshot;assert.equal(copy.tickets[1].sameTableCheckout,true);
 const tampered=structuredClone(s);tampered.tickets[1].splitFrom.ticketId='not-a-real-source';assert.throws(()=>validateSnapshot(tampered),/同卓先行会計|分割・統合伝票/);
 s=step(s,{type:'issuePrintDocument',ticketId:child.id,kind:'receipt',date},20,manager);assert.equal(getPrintDocuments(s,child,date,'receipt').length,1);
 s=step(s,{type:'order',ticketId:id,items:[{menuId:'highball',quantity:1}]},30);s=step(s,{type:'extend',ticketId:id,menuId:'extend30'},35);assert.equal(s.tickets[0].lines.find(row=>row.menuId==='extend30').quantity,2);const total=quote(s,id).total+child.settlement.total;
 assert.equal(summary(s).sales,child.settlement.total);s=settle(s,id,40);s=step(s,{type:'depart',ticketId:id},50);assert.equal(summary(s).sales,total);assert.equal(summary(s).guests,3);
 s=step(s,{type:'close',actualCash:summary(s).expectedCash},60);assert.equal(s.closedDays[0].tickets,2);assert.equal(s.closedDays[0].guests,3);assert.equal(s.closedDays[0].sales,total);assert.ok(validateSnapshot(s));
 s=apply(s,{type:'open',date:'2026-12-01',openingCash:20000},at+86400000,owner);assert.ok(validateSnapshot(s));
});

test('reject invalid amount, stale guests, rounding, staff and locked or extended tickets atomically',()=>{
 let s=fixture(2);const cmd=command(s),before=structuredClone(s);
 assert.throws(()=>step(s,cmd,10,staff),/権限/);assert.throws(()=>step(s,{...cmd,expectedSourceGuests:3},10),/人数/);assert.throws(()=>step(s,{...cmd,expectedTargetTotal:1},10),/金額/);
 assert.throws(()=>step(s,{...cmd,cashReceived:1},10),/お預かり/);assert.throws(()=>previewTicketTransfer(s,draft(s,{guests:2}),at+10,owner),/1名以上/);assert.deepEqual(s,before);
 assert.throws(()=>previewTicketTransfer(s,draft(s),at+3600001,owner),/終了時刻/);
 let rounded=step(createDemo('closed',at),{type:'open',date,openingCash:20000});rounded.menu.find(row=>row.id==='set60').price=5004;rounded=step(rounded,{type:'seat',tableIds:['a1'],guests:2,setId:'set60'});assert.throws(()=>command(rounded),/端数差/);
 s=step(s,{type:'saveTerminalPaymentControl',enabled:true,reason:'照合を使う'});const id=s.tickets[0].id,due=quote(s,id).remaining;
 s=step(s,{type:'beginTerminalPlan',ticketId:id,payments:[{method:'card',amount:due}],expectedDue:due,expectedCardFee:0},2);assert.throws(()=>command(s),/端末決済/);
});

test('actual refund on completed child never restores occupied ticket or reopens retired child',()=>{
 let s=fixture(2),id=s.tickets[0].id;const cmd=command(s);s=step(s,cmd,10);const child=s.tickets[1],amount=child.settlement.total;
 assert.throws(()=>step(s,{type:'cancelSettlement',ticketId:child.id,mode:'accountingCorrection',reason:'誤記訂正'},20),/実返金/);
 const cash=summary(s).expectedCash,before=structuredClone(s.tickets[0]);
 s=step(s,{type:'cancelSettlement',ticketId:child.id,mode:'actualRefund',reason:'実返金済み'},20);
 assert.equal(summary(s).sales,0);assert.equal(summary(s).expectedCash,cash-amount);assert.deepEqual(s.tickets[0],before);assert.equal(getTicketForTable(s,'a1').id,id);
 const cancelled=s.cancelledSettlements[0];assert.equal(cancelled.receipt.sameTableCheckout,true);
 assert.throws(()=>step(s,{type:'reopenTicket',ticketId:child.id,cancellationId:cancelled.id,tableIds:['a3'],reason:'復元'},30),/再オープンできません/);assert.ok(validateSnapshot(s));
 s=settle(s,id,40);s=step(s,{type:'depart',ticketId:id},50);s=step(s,{type:'close',actualCash:summary(s).expectedCash},60);assert.ok(validateSnapshot(s));
});

test('atomic prior checkout can precede another prior checkout without duplicating guest or cash totals',()=>{
 let s=fixture(3),id=s.tickets[0].id,original=quote(s,id).total;
 s=step(s,command(s),10);s=step(s,command(s,{},20),20);assert.equal(s.tickets[0].guests,1);assert.ok(s.tickets.slice(1).every(row=>row.status==='departed'));assert.equal(summary(s).guests,2);
 s=settle(s,id,30);s=step(s,{type:'depart',ticketId:id},40);assert.equal(summary(s).sales,original);assert.equal(summary(s).guests,3);assert.equal(summary(s).expectedCash,20000+original);assert.ok(validateSnapshot(s));
});


test('custom manager requires both checkout and transfer permissions',()=>{
 const s=fixture(2),action=draft(s),ids=['role-0bb13d6c-bcbf-4de9-8ccf-d57189978e1a','role-0bb13d6c-bcbf-4de9-8ccf-d57189978e1b','role-0bb13d6c-bcbf-4de9-8ccf-d57189978e1c'];s.rolePolicy={custom:{[ids[0]]:{base:'manager',label:'分割担当',allowed:['transferTickets']},[ids[1]]:{base:'manager',label:'会計担当',allowed:['takePayment']},[ids[2]]:{base:'manager',label:'責任者',allowed:['takePayment','transferTickets']}}};
 for(const profile of ids.slice(0,2)){assert.equal(roleAllowsCommand(s,'manager',action,profile),false);assert.equal(roleAllowsAction(s,'manager','ticket-partial-settle',profile),false);}
 assert.equal(roleAllowsCommand(s,'manager',action,ids[2]),true);assert.equal(roleAllowsAction(s,'manager','ticket-partial-settle',ids[2]),true);
});
