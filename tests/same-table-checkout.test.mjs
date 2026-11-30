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

test('same-table payment accepts actual cash, multiple card rows, and QR with exact per-row surcharges; stale or unconfirmed tender is rejected',async()=>{
 let s=fixture(2),id=s.tickets[0].id;
 s=step(s,{type:'saveCardFeeSettings',settings:{enabled:true,rateBps:1000,brands:[{id:'visa-test',name:'検証カード',method:'card',rateBps:1000},{id:'qr-test',name:'検証QR',method:'qr',rateBps:500}]}});
 s=step(s,{type:'deposit',ticketId:id,method:'cash',amount:1000});
 const original=quote(s,id),before=structuredClone(s),deposit=s.tickets[0].deposits[0];
 const request=draft(s,{depositIds:[deposit.id],nonCashPayments:[{method:'card',amount:1501,brandId:'visa-test'},{method:'card',amount:499,brandId:'visa-test'},{method:'qr',amount:1000,brandId:'qr-test'}],externalTenderConfirmed:true,cashReceived:10000});
 const preview=previewTicketTransfer(s,request,at+10,manager),p=preview.paymentPlan;
 const cmd={...command(s,request,10,manager),expectedCardFee:p.cardFee,expectedPaymentFees:p.fees};
 const waived=previewTicketTransfer(s,{...request,nonCashPayments:request.nonCashPayments.map((row,i)=>i===0?{...row,waiveFee:true}:row)},at+10,manager).paymentPlan;
 assert.deepEqual(waived.fees,[0,0,50,50]);assert.equal(waived.metadata[1].feeWaived,true);
 assert.deepEqual(p.fees,[0,150,50,50]);assert.equal(p.cardFee,250);assert.equal(p.checkoutQuote.total,preview.targetQuote.total+250);assert.equal(p.cash,preview.targetQuote.remaining-3000);
 assert.throws(()=>step(s,{...cmd,expectedPaymentFees:[0,151,49,50]},10,manager),/加算額が更新/);
 assert.throws(()=>step(s,{...cmd,externalTenderConfirmed:false},10,manager),/入力内容/);
 assert.throws(()=>previewTicketTransfer(s,{...request,nonCashPayments:[{method:'card',amount:100000000}]},at+10,manager),/超えています/);
 assert.throws(()=>previewTicketTransfer(s,{...request,nonCashPayments:[{method:'qr',amount:1000,brandId:'visa-test'}]},at+10,manager),/決済ブランド/);
 assert.throws(()=>previewTicketTransfer(s,{...request,nonCashPayments:[{method:'card',amount:preview.targetQuote.remaining}]},at+10,manager),/お預かり/);
 assert.throws(()=>previewTicketTransfer({...s,terminalPaymentControl:{enabled:true}},request,at+10,manager),/端末決済の結果照合/);
 assert.deepEqual(s,before);
 s=step(s,cmd,10,manager);const child=s.tickets[1];
 assert.deepEqual(child.payments.map(row=>[row.method,row.amount,row.cardFee??0]),[['cash',p.cash,0],['card',1651,150],['card',549,50],['qr',1050,50]]);
 assert.equal(child.cashTender.change,10000-p.cash);assert.equal(child.settlement.total,p.checkoutQuote.total);assert.equal(child.settlement.tax,p.checkoutQuote.tax);
 assert.equal(summary(s).payments.card,2200);assert.equal(summary(s).payments.qr,1050);assert.equal(summary(s).expectedCash,21000+p.cash);
 assert.equal(s.auditLog[0].after.tickets[1].payments.length,4);assert.equal(s.auditLog[0].after.tickets[1].cardFee,250);
 assert.ok(validateSnapshot(s));
 s=settle(s,id,20);s=step(s,{type:'depart',ticketId:id},30);assert.equal(summary(s).sales,original.total+250);assert.equal(summary(s).guests,2);
 s=step(s,{type:'close',actualCash:summary(s).expectedCash},40);assert.ok(validateSnapshot(s));
 const backup=(await readDemoBackup(await writeDemoBackup(s))).snapshot;assert.equal(backup.closedDays[0].ticketSnapshots[1].settlement.total,child.settlement.total);
});

test('same-table checkout splits repeated single and mixed extension intervals and rebases cancellation groups independently',()=>{
 let s=fixture(3),id=s.tickets[0].id;
 s.menu.push({...s.menu.find(row=>row.id==='extend30'),id:'menu-9b29e791-f0c3-4dd6-a46c-bd8b4c3c4ed9',name:'プレミアム延長30分',price:4000});
 const menuId=s.menu.at(-1).id;
 s=step(s,{type:'extend',ticketId:id,menuId:'extend30'},1);
 s=step(s,{type:'extend',ticketId:id,plans:[{menuId:'extend30',quantity:1},{menuId,quantity:2}]},2);
 const [source]=s.tickets,endsAt=source.endsAt,original=quote(s,id),physical=structuredClone(s.stock),movements=structuredClone(s.movements);
 const mixed=source.lines.filter(line=>line.category==='延長').slice(1),single=source.lines.find(line=>line.category==='延長');
 assert.throws(()=>command(s),/各延長グループ/);
 assert.throws(()=>command(s,{lines:[{lineId:single.id,quantity:1},{lineId:mixed[0].id,quantity:1}]}),/自動配分/);
 assert.throws(()=>command(s,{lines:[{lineId:mixed[1].id,quantity:2}]}),/各延長グループ/);
 s=step(s,command(s,{lines:[{lineId:mixed[0].id,quantity:1}]}),10);
 const [remaining,child]=s.tickets;
 assert.equal(remaining.endsAt,endsAt);assert.equal(child.endsAt,endsAt);assert.equal(remaining.guests,2);assert.equal(child.guests,1);
 assert.equal(quote(s,id).total+child.settlement.total,original.total);
 for(const ticket of [remaining,child]){
   const groups=Map.groupBy(ticket.lines.filter(line=>line.category==='延長'&&line.cancelledAt===null),line=>line.extensionGroupId);
   assert.equal(groups.size,2);for(const [anchor,lines] of groups){assert.equal(lines.reduce((sum,row)=>sum+row.quantity,0),ticket.guests);assert.ok(lines.some(row=>row.id===anchor));}
 }
 assert.equal(remaining.lines.filter(line=>line.category==='延長').at(-1).menuId,menuId);
 assert.equal(child.lines.filter(line=>line.category==='延長').at(-1).menuId,'extend30');assert.deepEqual(s.stock,physical);assert.deepEqual(s.movements,movements);assert.ok(validateSnapshot(s));
 const settledBefore=structuredClone(child),liveMixed=remaining.lines.filter(line=>line.category==='延長').at(-1);
 s=step(s,{type:'cancelTicketExtension',ticketId:id,lineId:liveMixed.id,reason:'延長の取消確認'},15);
 assert.equal(s.tickets[0].endsAt,endsAt-1800000);assert.deepEqual(s.tickets[1],settledBefore);
 const newer=step(s,{type:'extend',ticketId:id,menuId},18);assert.equal(newer.tickets[0].lines.at(-1).quantity,2);
 assert.ok(validateSnapshot(newer));
});

test('legacy extension still fails; nomination surcharge can transfer whole with unchanged exact cast attribution',()=>{
 let s=fixture(2),id=s.tickets[0].id;s=step(s,{type:'extend',ticketId:id,menuId:'extend30'},1);
 const malformed=structuredClone(s);delete malformed.tickets[0].lines.at(-1).extensionGroupId;
 assert.throws(()=>command(malformed),/旧形式/);
 let nominated=fixture(2);id=nominated.tickets[0].id;nominated=step(nominated,{type:'order',ticketId:id,items:[{menuId:'nomination',quantity:1,castIds:['cast1']},{menuId:'nomination',quantity:1,castIds:['cast2']}]});
 nominated=step(nominated,{type:'extend',ticketId:id,menuId:'extend30'},1);
 const before=quote(nominated,id),lines=nominated.tickets[0].lines.filter(row=>row.category==='指名'||row.menuId==='nominationExtra'),charge=lines.at(-1);
 assert.equal(charge.quantity,2);assert.throws(()=>command(nominated,{lines:[{lineId:charge.id,quantity:1}]}),/明細全体/);
 const bad=structuredClone(nominated);bad.tickets[0].lines.find(row=>row.id===charge.id).castIds=['cast1'];assert.throws(()=>command(bad),/指名延長料/);
 nominated=step(nominated,command(nominated,{lines:lines.map(row=>({lineId:row.id,quantity:row.quantity}))}),10);
 const [source,child]=nominated.tickets,childCharge=child.lines.find(row=>row.id===charge.id);
 assert.deepEqual(childCharge.castIds,charge.castIds);assert.equal(childCharge.extensionGroupId,child.lines.find(row=>row.menuId==='extend30').id);
 assert.deepEqual(child.settlement.commission,before.commission);assert.equal(quote(nominated,id).total+child.settlement.total,before.total);
 assert.equal(source.lines.some(row=>row.id===charge.id),false);assert.ok(validateSnapshot(nominated));
});

test('automatic extension before same-table checkout retains interval provenance and afterward charges only remaining guests',()=>{
 let s=fixture(2),id=s.tickets[0].id;
 s=step(s,{type:'saveAutoExtensionSettings',enabled:true,menuId:'extend30',bulkExtensionEnabled:true});
 const beforeEnd=s.tickets[0].endsAt; s=step(s,{type:'syncAutoExtensions'},beforeEnd-at+1);
 let q=quote(s,id),extension=s.tickets[0].lines.at(-1);assert.equal(extension.autoExtension,true);assert.equal(extension.quantity,2);
 const when=beforeEnd-at+10;s=step(s,command(s,{},when),when);const [source,child]=s.tickets;
 assert.equal(source.lines.at(-1).autoExtension,true);assert.equal(child.lines.at(-1).autoExtension,true);assert.equal(source.endsAt,child.endsAt);assert.equal(quote(s,id).total+child.settlement.total,q.total);
 const childCopy=structuredClone(child);s=step(s,{type:'syncAutoExtensions'},source.endsAt-at+1);
 assert.equal(s.tickets[0].lines.at(-1).quantity,1);assert.deepEqual(s.tickets[1],childCopy);assert.ok(validateSnapshot(s));
});

test('administrator allocates the exact approved ticket discount across prior extension and mixed tender settlement, preserving approval evidence',async()=>{
 let s=fixture(2),id=s.tickets[0].id;
 s=step(s,{type:'extend',ticketId:id,menuId:'extend30'},1);
 s=step(s,{type:'discount',ticketId:id,mode:'percent',value:10,reasonCode:'service',reason:'事前承認した割引'},2);
 const approved=structuredClone(s.tickets[0].discountDetails),discount=s.tickets[0].discount,original=quote(s,id);
 assert.throws(()=>command(s,{},10,manager),/店舗管理者/);
 const malformed=structuredClone(s);delete malformed.tickets[0].discountDetails;
 assert.throws(()=>command(malformed),/承認済み値引き/);
 const pending=structuredClone(s);pending.tickets[0].discountRequest={id:'pending'};assert.throws(()=>command(pending),/承認待ち/);
 s=step(s,{type:'saveCardFeeSettings',settings:{enabled:true,rateBps:1000}},3);
 const req=draft(s,{nonCashPayments:[{method:'card',amount:2000},{method:'qr',amount:1000}],externalTenderConfirmed:true});
 const p=previewTicketTransfer(s,req,at+10,owner),cmd={...command(s,req),expectedCardFee:p.paymentPlan.cardFee,expectedPaymentFees:p.paymentPlan.fees};
 s=step(s,cmd,10);const [source,child]=s.tickets;
 assert.equal(source.discount+child.discount,discount);assert.equal(source.discount,discount/2);assert.equal(child.discount,discount/2);
 for(const ticket of [source,child]){assert.equal(ticket.discountDetails.amount,ticket.discount);assert.equal(ticket.discountDetails.allocatedFromAmount,discount);assert.equal(ticket.discountDetails.allocatedFromTicketId,id);
  assert.equal(ticket.discountDetails.approvedAt,approved.approvedAt);assert.deepEqual(ticket.discountDetails.approvedBy,approved.approvedBy);assert.equal(ticket.discountDetails.reason,approved.reason);}
 assert.deepEqual(s.auditLog[0].before.tickets[0].discountDetails,approved);assert.deepEqual(s.auditLog[0].after.tickets[1].discountDetails,child.discountDetails);
 assert.equal(quote(s,id).total+child.settlement.total,original.total+200);assert.ok(validateSnapshot(s));
 s=settle(s,id,20);s=step(s,{type:'depart',ticketId:id},30);assert.equal(summary(s).sales,original.total+200);
 s=step(s,{type:'close',actualCash:summary(s).expectedCash},40);const backup=(await readDemoBackup(await writeDemoBackup(s))).snapshot;assert.equal(backup.closedDays[0].ticketSnapshots[1].discountDetails.amount,child.discount);
});

test('existing card-fee advance stays immutable in independent settlement, both fully prepaid and with new external fee',()=>{
 for(const fullyPrepaid of [false,true]){
  let s=fixture(2),id=s.tickets[0].id;
  s=step(s,{type:'saveCardFeeSettings',settings:{enabled:true,rateBps:1000,brands:[{id:'q',name:'QR検証',method:'qr',rateBps:500}]}});
  const due=quote(s,id).remaining,amount=fullyPrepaid?due/2:3000;
  s=step(s,{type:'deposit',ticketId:id,method:'card',amount,expectedCardFee:amount/10});
  const deposit=structuredClone(s.tickets[0].deposits[0]),original=quote(s,id),cashBefore=summary(s).expectedCash;
  const req=draft(s,{depositIds:[deposit.id],nonCashPayments:fullyPrepaid?[]:[{method:'qr',amount:1000,brandId:'q'}],externalTenderConfirmed:!fullyPrepaid});
  const p=previewTicketTransfer(s,req,at+10,owner),cmd={...command(s,req),expectedCardFee:p.paymentPlan.cardFee,expectedPaymentFees:p.paymentPlan.fees};
  s=step(s,cmd,10);const child=s.tickets[1];
  assert.deepEqual(child.deposits,[deposit]);assert.equal(s.tickets[0].deposits.length,0);assert.equal(child.settlement.depositFee,deposit.cardFee);
  assert.equal(child.settlement.cardFee,deposit.cardFee+(fullyPrepaid?0:50));assert.equal(summary(s).expectedCash,cashBefore+p.paymentPlan.cash);
  assert.equal(quote(s,id).total+child.settlement.total,original.total+(fullyPrepaid?0:50));if(fullyPrepaid)assert.deepEqual(child.payments,[]);
  assert.ok(validateSnapshot(s));
 }
});
