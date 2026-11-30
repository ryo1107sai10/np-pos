import test from 'node:test';
import assert from 'node:assert/strict';
import {apply,createDemo,quote,summary,getSettlementPaymentFees,previewPartialRefund,yen} from '../docs/engine.mjs';
import {getPrintDocuments,getPrintSettings,individualReceiptKind,individualPaymentReceiptBasis,canIssueIndividualPaymentReceipt,validIndividualReceiptHistory} from '../docs/print-domain.mjs';
import {renderPrintPreview,renderPrintOptions,renderPrintSettings} from '../docs/print-ui.mjs';
import {projectState,validateSnapshot,verifyCommand} from '../server/policy.mjs';
import {readDemoBackup,writeDemoBackup} from '../docs/demo-backup.mjs';

const date='2026-11-30',at=Date.parse(`${date}T21:00:00+09:00`),admin={id:'owner',label:'店長',role:'admin'},staff={id:'staff',label:'スタッフ',role:'staff'},manager={id:'manager',label:'マネージャー',role:'manager'},other={id:'other',role:'staff',label:'別担当'};
const step=(s,cmd,offset=0,actor=admin)=>{verifyCommand(actor.role,cmd,s);return apply(s,cmd,at+offset,actor);};
const api={yen,escape:str=>String(str).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')};
function fixture({depositAndFee=true}={}){
 let s=step(createDemo('closed',at),{type:'open',date,openingCash:20000});s=step(s,{type:'seat',tableIds:['a1','a2'],guests:3,setId:'set60'});
 const id=s.tickets[0].id;if(depositAndFee)s=step(s,{type:'deposit',ticketId:id,method:'cash',amount:1});s=step(s,{type:'order',ticketId:id,items:[{menuId:'highball',quantity:2}]});
 if(depositAndFee)s=step(s,{type:'saveCardFeeSettings',settings:{enabled:true,rateBps:775}});
 const due=quote(s,id).remaining,payments=[{method:'card',amount:1003},{method:'cash',amount:2000},{method:'qr',amount:due-3003}];
 return step(s,{type:'settle',ticketId:id,payments,expectedCardFee:getSettlementPaymentFees(s,payments).total,individualCheckout:{mode:'custom',shares:[3003,due-3003,0],assignments:[0,0,1]}},10);
}
function issueAction(s,personIndex,fields={},day=date){
 const t=s.tickets[0]?.individualCheckout?s.tickets[0]:s.closedDays.find(row=>row.date===day)?.ticketSnapshots[0]??s.tickets[0];
 return {type:'issuePrintDocument',ticketId:t.id,date:day,kind:individualReceiptKind,personIndex,expectedIndividualAmount:individualPaymentReceiptBasis(t,personIndex)?.amount,
   expectedIndividualRevision:t.individualCheckout?.settlementRevision,recipient:'個別の宛名',purpose:'飲食代の分割支払',...fields};
}

test('individual receipt uses original per-payer exact amount, actual grouped fee, and exact whole ticket tax reference without changing sales',async()=>{
 let s=fixture(),t=s.tickets[0],basis=individualPaymentReceiptBasis(t,0);assert.deepEqual(basis,{personIndex:0,baseAmount:3003,fee:78,amount:3081});
 assert.equal(canIssueIndividualPaymentReceipt(t,2),false);
 assert.throws(()=>step(s,issueAction(s,2),20),/受領額/);assert.throws(()=>step(s,issueAction(s,0,{expectedIndividualAmount:3082}),20),/受領額/);
 assert.throws(()=>step(s,issueAction(s,0,{expectedIndividualRevision:99}),20),/受領額/);assert.throws(()=>step(s,issueAction(s,0,{recipient:''}),20),/宛名/);
 const before=summary(s);s=step(s,issueAction(s,0,{recipient:'<個人名>'}),20,staff);
 s=step(s,issueAction(s,1),30,staff);s=step(s,issueAction(s,0),40,staff);
 s=step(s,{type:'issuePrintDocument',kind:'receipt',ticketId:t.id,date},50,staff);
 assert.deepEqual(summary(s),before);assert.deepEqual(s.printDocuments.map(row=>row.number),[1,1,2,1]);
 assert.deepEqual(s.printDocuments[0].individual,basis);
 assert.equal(getPrintDocuments(s,t,date,individualReceiptKind,0).length,2);assert.equal(getPrintDocuments(s,t,date,individualReceiptKind,1).length,1);
 assert.equal(getPrintDocuments(s,t,date,'receipt').length,1);assert.deepEqual(s.auditLog.find(row=>row.action==='issuePrintDocument'&&row.after.individual)?.after.individual,basis);
 const preview=renderPrintPreview({ticket:t,totals:t.settlement,date,kind:individualReceiptKind,personIndex:0,settings:{...getPrintSettings(s),width:80},issueNumber:2,issuedAt:at+40,recipient:'<個人名>',purpose:'分割支払'},api);
 assert.match(preview,/data-paper-width="80"/);assert.match(preview,/個別受領額<\/span><strong>¥3,081/);assert.match(preview,/再発行/);assert.match(preview,/&lt;個人名&gt;/);assert.match(preview,/負担額（加算前）<\/dt><dd>¥3,003/);
 assert.match(preview,/決済加算（税込）<\/dt><dd>¥78/);assert.match(preview,/カード<\/dt><dd>¥1,081/);assert.match(preview,/現金<\/dt><dd>¥2,000/);assert.doesNotMatch(preview,/QR決済<\/dt>/);
 assert.match(preview,/会計全体の税率別内訳/);assert.match(preview,/適格請求書ではありません/);assert.match(preview,new RegExp(yen(t.settlement.taxBreakdown[0].tax)));
 assert.match(renderPrintOptions({kind:individualReceiptKind,width:58},{escape:api.escape}),/name="printRecipient"/);
 assert.doesNotMatch(renderPrintSettings(getPrintSettings(s),{escape:api.escape}),/printItems-individualReceipt/);
 assert.deepEqual(validateSnapshot(s).printDocuments[0].individual,basis);assert.equal(validIndividualReceiptHistory(s),true);
 const backup=(await readDemoBackup(await writeDemoBackup(s))).snapshot;assert.deepEqual(backup.printDocuments,s.printDocuments);
 const tampered=structuredClone(s);tampered.printDocuments[0].individual.amount++;tampered.printDocuments[0].individual.baseAmount++;assert.equal(validIndividualReceiptHistory(tampered),false);assert.throws(()=>validateSnapshot(tampered));
 const redacted=projectState(s,'staff',other.id).printDocuments.find(row=>row.kind===individualReceiptKind);assert.equal(redacted.recipient,undefined);assert.equal(redacted.actor,undefined);assert.deepEqual(redacted.individual,basis);
});

test('immutable receipt history remains after a payment correction, cancellation and closed archive while incorrect reissues are prevented',()=>{
 let s=fixture(),ticketId=s.tickets[0].id,command=issueAction(s,0);s=step(s,command,20);const original=s.printDocuments[0];
 const amount=s.tickets[0].payments.reduce((a,b)=>a+b.amount,0);
 s=step(s,{type:'correctSettledTicketPayments',ticketId,payments:[{method:'cash',amount}],reason:'端末控えを確認し訂正'},30);
 assert.equal(canIssueIndividualPaymentReceipt(s.tickets[0],0),false);assert.throws(()=>step(s,command,40),/訂正・返金後/);assert.ok(validIndividualReceiptHistory(s));assert.ok(validateSnapshot(s));
 s=step(s,{type:'cancelSettlement',ticketId,mode:'actualRefund',reason:'返金済み'},50);assert.deepEqual(s.printDocuments[0],original);assert.ok(validIndividualReceiptHistory(s));assert.ok(validateSnapshot(s));
 let archive=fixture();ticketId=archive.tickets[0].id;const action=issueAction(archive,0);archive=step(archive,action,20);archive=step(archive,{type:'depart',ticketId},30);
 archive=step(archive,{type:'close',actualCash:summary(archive).expectedCash},40);
 archive=apply(archive,{type:'open',date:'2026-12-01',openingCash:20000},at+86400000,admin);
 assert.throws(()=>step(archive,action,86400100,staff),/過去|権限/);
 archive=step(archive,action,86400100,manager);assert.equal(archive.printDocuments.at(-1).number,2);assert.ok(validateSnapshot(archive));
});

test('partial refund keeps receipt history but rejects individual issuance because refund recipient is unknown',()=>{
 let s=fixture({depositAndFee:false}),t=s.tickets[0],line=t.lines.find(row=>row.menuId==='highball'),cmd=issueAction(s,0);
 s=step(s,cmd,20);const preview=previewPartialRefund(s,t,line.id,at+30);
 s=step(s,{type:'refundSettledLine',ticketId:t.id,lineId:line.id,method:'qr',reason:'外部返金済み',expectedAmount:preview.amount,expectedTotal:preview.totals.total,expectedRevision:t.settlementRevision,expectedPaymentsCorrectedAt:0},30);
 assert.equal(canIssueIndividualPaymentReceipt(s.tickets[0],0),false);assert.throws(()=>step(s,cmd,40),/訂正・返金後/);assert.ok(validIndividualReceiptHistory(s));assert.ok(validateSnapshot(s));
 assert.equal(s.tickets[0].individualCheckoutRetiredAt,at+30);const tampered=structuredClone(s);tampered.printDocuments[0].at=at+31;assert.equal(validIndividualReceiptHistory(tampered),false);assert.throws(()=>validateSnapshot(tampered));
});
