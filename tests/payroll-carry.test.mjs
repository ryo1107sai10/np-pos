import test from 'node:test';import assert from 'node:assert/strict';
import {apply,createDemo,quote,summary,previewPartialRefund,previewSettledContents} from '../docs/engine.mjs';
import {previewPayroll,getPayrollDraft,validatePayrollCarrySnapshot} from '../docs/payroll.mjs';
import {validateSnapshot,verifyCommand,projectState} from '../server/policy.mjs';
import {writeDemoBackup,readDemoBackup} from '../docs/demo-backup.mjs';
const oldDate='2026-10-31',currentDate='2026-11-01',source='2026-10',target='2026-11',castId='cast2';
const oldAt=Date.parse(oldDate+'T20:00:00+09:00'),currentAt=Date.parse(currentDate+'T20:00:00+09:00');
const baseDraft=(month,date)=>({type:'savePayrollDraft',castId,month,work:[{date,minutes:60}],allowances:[],deductions:[],manualAdvance:0});
const admin={id:'owner',label:'管理者',role:'admin'};const run=(s,cmd,at=currentAt)=>apply(s,cmd,at,admin);
function fixture({advanced=false,rules=null,carry=true}={}){
 let s=createDemo('closed',oldAt),at=oldAt;const step=cmd=>{s=run(s,cmd,++at);};
 step({type:'open',date:oldDate,openingCash:20000});step({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});const ticketId=s.tickets[0].id;
 for(let i=0;i<2;i++)step({type:'order',ticketId,items:[{menuId:'castDrink',quantity:1,castIds:[castId]}]});
 step({type:'settle',ticketId,payments:[{method:'cash',amount:quote(s,ticketId).remaining}]});step({type:'depart',ticketId});step({type:'close',actualCash:summary(s).expectedCash});
 step({type:'savePayrollRate',castId,effectiveDate:oldDate,hourlyRate:3000});
 step({type:'savePayrollSettings',settings:{pointRate:123,commissionRounding:'nearest',commissionUnit:1000,statementRules:rules??(advanced?[{label:'実績式',kind:'allowance',basis:'formula',left:'commission',operator:'*',right:'number',rightValue:1}]:[])}});
 step(baseDraft(source,oldDate));const draft=getPayrollDraft(s,source,castId);step({type:'finalizePayroll',month:source,castId,expectedNet:previewPayroll(s,draft).net});
 at=currentAt;step({type:'open',date:currentDate,openingCash:50000});if(carry)step({type:'savePayrollCarrySetting',enabled:true,reason:'翌月調整導入'});
 step(baseDraft(target,currentDate));return s;
}
function archivedTicket(s){return s.closedDays[0].ticketSnapshots.find(t=>t.status==='departed');}
function refund(s,offset){const t=archivedTicket(s),line=t.lines.find(l=>l.menuId==='castDrink'&&l.cancelledAt==null),at=currentAt+100+offset;const p=previewPartialRefund(s,t,line.id,at);return run(s,{type:'refundSettledLine',ticketId:t.id,lineId:line.id,method:'cash',reason:'実返金済み',expectedRevision:t.settlementRevision??0,expectedPaymentsCorrectedAt:t.paymentsCorrectedAt??0,expectedAmount:p.amount,expectedTotal:p.totals.total},at);}
test('post-finalized-month refunds use cumulative original rounding and points, keep old statement frozen, and finalize the next payroll once',async()=>{
 let s=fixture();const original=structuredClone(getPayrollDraft(s,source,castId).snapshot);assert.equal(original.rawCommission,600);assert.equal(original.commission,1000);assert.equal(original.pointPay,246);assert.equal(original.net,4246);
 s=refund(s,1);assert.equal(s.payrollCorrections[0].amount,-1123);assert.equal(s.payrollCorrections[0].targetMonth,target);assert.deepEqual(getPayrollDraft(s,source,castId).snapshot,original);
 s=refund(s,2);assert.deepEqual(s.payrollCorrections.map(row=>row.amount),[-1123,-123]);const next=getPayrollDraft(s,target,castId);const pay=previewPayroll(s,next);assert.equal(pay.carryForwardAmount,-1246);assert.equal(pay.net,1754);assert.equal(pay.carryForwardAdjustments.length,2);
 s=run(s,{type:'finalizePayroll',month:target,castId,expectedNet:1754},currentAt+200);assert.equal(getPayrollDraft(s,target,castId).snapshot.net,1754);
 assert.deepEqual(getPayrollDraft(s,source,castId).snapshot,original);validatePayrollCarrySnapshot(s);assert.doesNotThrow(()=>validateSnapshot(s));
 const restored=await readDemoBackup(await writeDemoBackup(s,currentAt+201));assert.equal(restored.snapshot.payrollCorrections.length,2);
 const broken=structuredClone(s);broken.payrollCorrections[0].amount++;assert.throws(()=>validateSnapshot(broken));
 assert.equal(projectState(s,'manager','m').payrollCorrections,undefined);assert.ok(s.auditLog.some(e=>e.after?.payrollCarry?.length));
});
test('opt-in full cancellation posts to first unfinalized target and former statement remains intact',()=>{
 let s=fixture();const old=getPayrollDraft(s,source,castId).snapshot;const existing=previewPayroll(s,getPayrollDraft(s,target,castId));s=run(s,{type:'finalizePayroll',month:target,castId,expectedNet:existing.net},currentAt+50);
 const ticket=archivedTicket(s);s=run(s,{type:'cancelSettlement',ticketId:ticket.id,mode:'actualRefund',reason:'実返金済み'},currentAt+100);
 assert.equal(s.payrollCorrections[0].targetMonth,'2026-12');assert.equal(s.payrollCorrections[0].amount,-1246);assert.deepEqual(getPayrollDraft(s,source,castId).snapshot,old);assert.equal(getPayrollDraft(s,target,castId).snapshot.net,existing.net);assert.doesNotThrow(()=>validateSnapshot(s));
});
test('disabled carry remains blocked and settings are admin-only',()=>{
 const disabled=fixture({carry:false});assert.throws(()=>refund(disabled,1),/確定済み給与/);assert.equal(disabled.payrollCorrections,undefined);
 const s=fixture();assert.throws(()=>verifyCommand('manager',{type:'savePayrollCarrySetting',enabled:true,reason:'設定'},s));
});

test('bookkeeping correction changes the source commission while preserving a frozen final statement',()=>{
 let s=fixture();const old=structuredClone(getPayrollDraft(s,source,castId).snapshot),t=archivedTicket(s),line=t.lines.find(l=>l.menuId==='castDrink');
 const correction={type:'correctSettledContents',ticketId:t.id,lineId:line.id,cancelLine:true,returnStock:true,adjustmentMethod:'cash',reason:'原会計の誤記訂正'};
 const preview=previewSettledContents(s,t,correction);s=run(s,{...correction,expectedTotal:preview.totals.total},currentAt+100);
 assert.equal(s.payrollCorrections[0].operation,'correctSettledContents');assert.equal(s.payrollCorrections[0].amount,-1123);assert.deepEqual(getPayrollDraft(s,source,castId).snapshot,old);assert.doesNotThrow(()=>validateSnapshot(s));
});

test('approved refund previews and executes one exact carry adjustment after distinct administration review',()=>{
 let s=fixture();const t=archivedTicket(s),line=t.lines.find(l=>l.menuId==='castDrink');s=run(s,{type:'enableRefundApproval',reason:'二者確認'},currentAt+20);
 const p=previewPartialRefund(s,t,line.id,currentAt+21),refundAction={type:'refundSettledLine',ticketId:t.id,lineId:line.id,method:'cash',reason:'実返金済み',expectedRevision:t.settlementRevision??0,expectedPaymentsCorrectedAt:t.paymentsCorrectedAt??0,expectedAmount:p.amount,expectedTotal:p.totals.total};
 s=run(s,{type:'requestRefundApproval',refundAction},currentAt+21);assert.equal(s.payrollCorrections,undefined);const entry=s.refundApproval.entries[0];assert.equal(entry.snapshot.additional.payrollCorrections[0].amount,-1123);
 s=apply(s,{type:'reviewRefundApproval',approvalId:entry.id,decision:'approve',reason:'差額確認'},currentAt+22,{id:'reviewer',label:'別の管理者',role:'admin'});
 s=run(s,{type:'executeRefundApproval',approvalId:entry.id,reason:'実返金照合',confirmExternal:true},currentAt+23);
 assert.equal(s.payrollCorrections.length,1);assert.equal(s.payrollCorrections[0].amount,-1123);assert.doesNotThrow(()=>validateSnapshot(s));
});

const multiply=(label,left,value)=>({label,kind:'allowance',basis:'formula',left,operator:'*',right:'number',rightValue:value});
test('advanced formula chain, thresholds and progressive adjustments reuse immutable calculation context',()=>{
 const rules=[{...multiply('確定歩合の倍額','commission',2),kind:'intermediate'},
 {label:'追加歩合',kind:'allowance',basis:'threshold',left:'item:0',threshold:1000,below:0,above:500},
 {label:'超過額',kind:'deduction',basis:'progressive',left:'commission',threshold:500,rate:10},
 multiply('勤務手当','workdays',100)];
 let s=fixture({rules});const original=structuredClone(getPayrollDraft(s,source,castId).snapshot);assert.equal(original.net,4796);
 // Today's settings differ completely. Original month uses the frozen formula.
 s=run(s,{type:'savePayrollSettings',settings:{pointRate:0,commissionRounding:'floor',commissionUnit:1,statementRules:[]}},currentAt+50);
 s=refund(s,1);const row=s.payrollCorrections[0];assert.equal(row.amount,-1573);assert.equal(row.beforeActuals.workdays,1);assert.deepEqual(row.afterActuals,row.beforeActuals);
 s=refund(s,2);assert.equal(s.payrollCorrections[1].amount,-123);assert.deepEqual(getPayrollDraft(s,source,castId).snapshot,original);assert.doesNotThrow(()=>validateSnapshot(s));
});
test('transaction-dependent menu quantity, personal sales, and category sales actuals follow cumulative partial refund deltas',async()=>{
 const rules=[multiply('商品数量手当','menu:quantity:castDrink',100),multiply('売上手当','personalSales',0.1),multiply('商品歩合手当','menu:commission:castDrink',1)];
 let s=fixture({rules});const original=structuredClone(getPayrollDraft(s,source,castId).snapshot);assert.equal(original.formulaContext.actuals['menu:quantity:castDrink'],2);assert.equal(original.net,5346);
 s=run(s,{type:'savePayrollSettings',settings:{pointRate:0,commissionRounding:'floor',commissionUnit:1,statementRules:[]}},currentAt+50);
 s=refund(s,1);const row=s.payrollCorrections[0];assert.equal(row.beforeActuals['menu:quantity:castDrink'],2);assert.equal(row.afterActuals['menu:quantity:castDrink'],1);assert.equal(row.amount,-1673);assert.equal(row.beforeNet,original.net);
 s=refund(s,2);assert.equal(s.payrollCorrections[1].afterActuals['menu:quantity:castDrink'],0);assert.equal(s.payrollCorrections[1].amount,-673);assert.deepEqual(getPayrollDraft(s,source,castId).snapshot,original);assert.doesNotThrow(()=>validateSnapshot(s));
 const broken=structuredClone(s);broken.payrollCorrections.at(-1).afterActuals['menu:quantity:castDrink']=1;assert.throws(()=>validateSnapshot(broken));
 const restored=await readDemoBackup(await writeDemoBackup(s,currentAt+201));assert.deepEqual(restored.snapshot.payrollCorrections.map(r=>r.afterActuals),s.payrollCorrections.map(r=>r.afterActuals));
});

test('advanced category-based salary adjustment on full cancellation preserves the final payroll',()=>{
 const rules=[multiply('ドリンク売上手当','category:sales:%E3%83%89%E3%83%AA%E3%83%B3%E3%82%AF',0.1)];
 let s=fixture({rules});const original=structuredClone(getPayrollDraft(s,source,castId).snapshot);assert.equal(original.net,4546);
 const t=archivedTicket(s);s=run(s,{type:'cancelSettlement',ticketId:t.id,mode:'actualRefund',reason:'実返金済み'},currentAt+100);
 const row=s.payrollCorrections[0];assert.equal(row.amount,-1546);assert.equal(row.afterActuals[rules[0].left],0);assert.deepEqual(getPayrollDraft(s,source,castId).snapshot,original);assert.doesNotThrow(()=>validateSnapshot(s));
});
test('advanced personal-sales and menu-quantity rules handle bookkeeping changes and refuse a mismatched frozen source',()=>{
 const rules=[multiply('商品数量手当','menu:quantity:castDrink',100),multiply('売上手当','personalSales',0.1)];
 let s=fixture({rules}),t=archivedTicket(s),line=t.lines.find(l=>l.menuId==='castDrink');
 const action={type:'correctSettledContents',ticketId:t.id,lineId:line.id,cancelLine:true,returnStock:true,adjustmentMethod:'cash',reason:'原会計の誤記訂正'};
 const preview=previewSettledContents(s,t,action);
 const broken=structuredClone(s);broken.payroll.records.find(r=>r.month===source).snapshot.formulaContext.actuals.personalSales+=100;
 assert.throws(()=>run(broken,{...action,expectedTotal:preview.totals.total},currentAt+100));
 s=run(s,{...action,expectedTotal:preview.totals.total},currentAt+100);
 assert.equal(s.payrollCorrections[0].amount,-1373);assert.doesNotThrow(()=>validateSnapshot(s));
});
