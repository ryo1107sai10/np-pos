import test from 'node:test';
import assert from 'node:assert/strict';
import {apply,createDemo,quote,summary,previewPartialRefund} from '../docs/engine.mjs';
import {getCalculationSettings} from '../docs/calculation-settings.mjs';
import {previewPayroll,getPayrollDraft} from '../docs/payroll.mjs';
import {validRefundApprovalSnapshot} from '../docs/refund-approval.mjs';
import {readDemoBackup,writeDemoBackup} from '../docs/demo-backup.mjs';
import {getReportPeriod} from '../docs/report-period.mjs';
import {buildFreeeCsv} from '../docs/freee-export.mjs';
import {validateSnapshot,verifyCommand} from '../server/policy.mjs';

const date='2026-11-30',nextDate='2026-12-01',now=Date.parse(date+'T21:00:00+09:00'),tomorrow=now+86_400_000;
const A={id:'admin-a',label:'A',role:'admin'},B={id:'admin-b',label:'B',role:'admin'};
const run=(s,a,at=now,actor=A)=>apply(s,a,at,actor);
function fixture({discount,split=false}={}){
  let s=run(createDemo('closed',now),{type:'open',date,openingCash:20_000});
  if(discount)s=run(s,{type:'saveCalculationSettings',settings:{...getCalculationSettings(s),allowOrderLineDiscount:true}});
  s=run(s,{type:'seat',tableIds:['a1'],guests:1,setId:'set60'});
  const ticketId=s.tickets[0].id;
  s=run(s,{type:'order',ticketId,items:[{menuId:'castDrink',quantity:3,castIds:['cast2'],...(discount&&{lineDiscount:{...discount,reason:'対象商品の値引き'}})}]});
  const total=quote(s,ticketId).total,amount=Math.floor(total/3);
  return run(s,{type:'settle',ticketId,payments:split?[{method:'cash',amount},{method:'card',amount:total-amount}]:[{method:'cash',amount:total}]});
}
const castDrink=t=>t.lines.find(row=>row.menuId==='castDrink');
function request(s,q,at=now+1,method='cash',ticket=s.tickets[0]) {
  const line=castDrink(ticket);
  const p=previewPartialRefund(s,ticket,line.id,at,q);
  return {type:'refundSettledLine',ticketId:ticket.id,lineId:line.id,method,reason:'指定数量のみ返金',expectedRevision:ticket.settlementRevision??0,
    expectedPaymentsCorrectedAt:ticket.paymentsCorrectedAt??0,expectedAmount:p.amount,expectedTotal:p.totals.total,refundQuantity:q,expectedQuantity:line.quantity};
}

test('cumulative fixed discount, tax, commission, stock, and tender reconcile precisely with equivalent full-line refund',async()=>{
  const original=fixture({discount:{kind:'amount',value:101}}),t=original.tickets[0],line=castDrink(t),total=t.settlement.total;
  const full=run(original,request(original,3),now+1);
  let s=original,sum=0;
  for(let i=0;i<3;i++){
    const at=now+i+1,action=request(s,1,at);
    verifyCommand('admin',action,s);
    s=run(s,action,at);
    sum+=action.expectedAmount;
    const row=s.partialRefunds[0],remaining=2-i;
    assert.equal(row.quantityChange.refundQuantity,1);
    assert.equal(row.quantityChange.remainingQuantity,remaining);
    assert.equal(s.auditLog[0].after.refund.remainingQuantity,remaining);
    assert.equal(summary(s).payments.cash,total);
    assert.equal(summary(s).expectedCash,20_000+total-sum);
    assert.equal(summary(s).sales,total-sum);
    if(remaining){
      assert.equal(castDrink(s.tickets[0]).quantity,remaining);
      assert.equal(castDrink(s.tickets[0]).lineDiscount.value,101-Math.floor(101*(i+1)/3));
      assert.equal(castDrink(s.tickets[0]).cancelledAt,null);
    }
    validateSnapshot(s);
    assert.throws(()=>run(s,action,at+1),/更新/);
  }
  assert.equal(sum,total-full.tickets[0].settlement.total);
  assert.deepEqual(s.tickets[0].settlement,full.tickets[0].settlement);
  for(const stock of s.stock)assert.equal(stock.quantity,full.stock.find(row=>row.id===stock.id).quantity);
  const beforeStock=Object.fromEntries(line.stockUses.map(row=>[row.stockId,row.quantity]));
  for(const [id,quantity] of Object.entries(beforeStock)){
    assert.ok(Math.abs(s.partialRefunds.flatMap(row=>row.quantityChange.returns).filter(row=>row.stockId===id).reduce((n,row)=>n+row.quantity,0)-quantity)<1e-8);
  }
  assert.equal(buildFreeeCsv(getReportPeriod(s,{mode:'day',date}),{mode:'tickets'}).salesTotal,sum>0?total-sum:total);
  const restored=await readDemoBackup(await writeDemoBackup(s,now+5));
  assert.deepEqual(restored.snapshot.partialRefunds,s.partialRefunds);
  for(const mutate of [
    row=>row.quantityChange.refundQuantity++,
    row=>row.quantityChange.before.quantity++,
    row=>row.quantityChange.stockMovementIds[0]='missing',
    row=>row.quantityChange.returns[0].quantity+=1,
  ]){const copy=structuredClone(s);mutate(copy.partialRefunds[0]);assert.throws(()=>validateSnapshot(copy),/営業データ/);}
});

test('invalid or stale quantity and a method without sufficient original payment fail; smaller slice remains eligible',()=>{
  const s=fixture({split:true}),t=s.tickets[0],line=castDrink(t);
  const action=request(s,1);
  assert.ok(previewPartialRefund(s,t,line.id,now+1,1).options.includes('cash'));
  for(const qty of [0,-1,1.5,4,101,null])assert.throws(()=>previewPartialRefund(s,t,line.id,now+1,qty),/返金数量/);
  for(const q of [{...action,refundQuantity:0},{...action,refundQuantity:4},{...action,expectedQuantity:null},{...action,expectedQuantity:undefined}]){
    assert.throws(()=>verifyCommand('admin',q,s));
    assert.throws(()=>run(s,q,now+1),/数量/);
  }
  assert.throws(()=>run(s,{...action,expectedQuantity:2},now+1),/数量/);
  const whole=previewPartialRefund(s,t,line.id,now+1,3);
  assert.ok(!whole.options.includes('cash'));
  assert.throws(()=>run(s,{...action,refundQuantity:3,expectedAmount:whole.amount,expectedTotal:whole.totals.total},now+1),/元の決済方法/);
  validateSnapshot(run(s,action,now+1));
});

test('subsequent prepared quantity is never restored; previous-day refund retains closed cash and original receipt',()=>{
  let s=fixture(),t=s.tickets[0],lineId=castDrink(t).id;
  s=run(s,request(s,1),now+1);
  const before=structuredClone(s.stock);
  s=run(s,{type:'kitchenStage',ticketId:t.id,lineId,stage:'preparing'},now+2);
  s=run(s,request(s,1,now+3),now+3);
  assert.deepEqual(s.stock,before);assert.equal(s.partialRefunds[0].quantityChange.reusable,false);
  s=run(s,{type:'depart',ticketId:t.id},now+4);
  s=run(s,{type:'close',actualCash:summary(s).expectedCash},now+5);
  const closed=structuredClone(s.closedDays[0]);
  s=run(s,{type:'open',date:nextDate,openingCash:20_000},tomorrow);
  const action=request(s,1,tomorrow+1,'cash',s.closedDays[0].ticketSnapshots[0]);
  s=run(s,action,tomorrow+1);
  assert.deepEqual(s.stock,before);
  assert.equal(s.closedDays[0].sales,closed.sales-action.expectedAmount);
  assert.equal(s.closedDays[0].expectedCash,closed.expectedCash);
  assert.equal(summary(s).expectedCash,20_000-action.expectedAmount);
  validateSnapshot(s);
});

test('two-person approval binds quantity to the signed quote and rejects stale quantity and repeat execution',()=>{
  let s=run(fixture(),{type:'enableRefundApproval',reason:'二者承認'});
  const action=request(s,2);
  assert.throws(()=>run(s,action,now+1),/二者承認/);
  const cmd={type:'requestRefundApproval',refundAction:action};
  verifyCommand('admin',cmd,s);
  s=run(s,cmd,now+1);
  const row=s.refundApproval.entries[0],id=row.id;
  assert.equal(row.snapshot.line.quantity,3);assert.equal(row.snapshot.line.refundQuantity,2);assert.equal(row.snapshot.line.remainingQuantity,1);
  const review={type:'reviewRefundApproval',approvalId:id,decision:'approve',reason:'数量照合'};
  assert.throws(()=>run(s,review,now+2,A),/異なる/);
  const stale=structuredClone(s);stale.tickets[0].lines.find(l=>l.id===action.lineId).quantity=2;
  assert.throws(()=>run(stale,review,now+2,B),/数量|元会計|変更/);
  s=run(s,review,now+2,B);
  const execute={type:'executeRefundApproval',approvalId:id,reason:'実返金済み',confirmExternal:true};
  s=run(s,execute,now+3);
  assert.equal(castDrink(s.tickets[0]).quantity,1);
  assert.throws(()=>run(s,execute,now+4),/承認済み/);
  assert.deepEqual(s.refundApproval.entries[0].snapshot,row.snapshot);
  assert.ok(validRefundApprovalSnapshot(s));validateSnapshot(s);
  const broken=structuredClone(s);broken.refundApproval.entries[0].command.refundQuantity=1;
  assert.ok(!validRefundApprovalSnapshot(broken));
});

test('legacy full-line refund ledger (without quantity change) remains importable',()=>{
  const s=run(fixture(),request(fixture(),3),now+1);
  delete s.partialRefunds[0].quantityChange;
  validateSnapshot(s);
});

test('quantity-specific refund of prior finalized payroll records cumulative actual-count correction in next month',()=>{
  let s=fixture(),ticket=s.tickets[0],castId='cast2';
  s=run(s,{type:'depart',ticketId:ticket.id},now+1);
  s=run(s,{type:'close',actualCash:summary(s).expectedCash},now+2);
  s=run(s,{type:'savePayrollRate',castId,effectiveDate:date,hourlyRate:3000},now+3);
  s=run(s,{type:'savePayrollSettings',settings:{pointRate:123,commissionRounding:'nearest',commissionUnit:1000,
    statementRules:[{label:'商品数量手当',kind:'allowance',basis:'formula',left:'menu:quantity:castDrink',operator:'*',right:'number',rightValue:100}]}},now+4);
  s=run(s,{type:'savePayrollDraft',castId,month:'2026-11',work:[{date,minutes:60}],allowances:[],deductions:[],manualAdvance:0},now+5);
  const draft=getPayrollDraft(s,'2026-11',castId);
  s=run(s,{type:'finalizePayroll',castId,month:'2026-11',expectedNet:previewPayroll(s,draft).net},now+6);
  const prior=structuredClone(getPayrollDraft(s,'2026-11',castId).snapshot);
  s=run(s,{type:'open',date:nextDate,openingCash:20_000},tomorrow);
  s=run(s,{type:'savePayrollCarrySetting',enabled:true,reason:'翌月調整'},tomorrow+1);
  ticket=s.closedDays[0].ticketSnapshots.find(t=>t.status==='departed');
  s=run(s,request(s,1,tomorrow+2,'cash',ticket),tomorrow+2);
  assert.equal(s.payrollCorrections[0].beforeActuals['menu:quantity:castDrink'],3);
  assert.equal(s.payrollCorrections[0].afterActuals['menu:quantity:castDrink'],2);
  ticket=s.closedDays[0].ticketSnapshots.find(t=>t.status==='departed');
  s=run(s,request(s,2,tomorrow+3,'cash',ticket),tomorrow+3);
  assert.equal(s.payrollCorrections[1].afterActuals['menu:quantity:castDrink'],0);
  assert.equal(s.payrollCorrections.every(row=>row.targetMonth==='2026-12'),true);
  assert.deepEqual(getPayrollDraft(s,'2026-11',castId).snapshot,prior);
  assert.equal(s.payrollCorrections.reduce((n,row)=>n+row.amount,0),3000-prior.net);
  validateSnapshot(s);
});
