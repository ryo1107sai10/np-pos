import test from 'node:test';
import assert from 'node:assert/strict';
import {createDemo,apply,summary,quote} from '../docs/engine.mjs';
import {getProfitAnalysis,buildProfitCsv} from '../docs/profit-analysis.mjs';
import {getSalesForecast} from '../docs/sales-forecast.mjs';
import {validateSnapshot,verifyCommand,projectState} from '../server/policy.mjs';
const date='2026-11-15', now=Date.parse(`${date}T22:00:00+09:00`),month='2026-11';
const demo=()=>{let s=apply(createDemo('closed',now),{type:'open',date,openingCash:20_000},now);s=apply(s,{type:'seat',tableIds:['a1'],guests:2,setId:'set60'},now);const ticketId=s.tickets[0].id;s=apply(s,{type:'settle',ticketId,payments:[{method:'cash',amount:quote(s,ticketId).total}]},now);return apply(s,{type:'depart',ticketId},now);};
const command={type:'saveProfitInputs',month,fixedCosts:5000,laborCosts:1000,paymentFees:100,additionalExpenses:200,inventoryReviewed:true,expensesReviewed:true,reason:'月次確認'};
const run=(s,a)=>apply(s,a,now);

test('profit report leaves missing costs unknown, honors tax and excludes purchases',()=>{
  let s=demo();let p=getProfitAnalysis(s,month);
  assert.equal(p.profit,null);assert.ok(p.missing.length);assert.equal(p.gross,summary(s).sales);
  const initial=p;
  s=run(s,{type:'recordCashMovement',kind:'expense',category:'purchase',amount:1000,reason:'仕入'});
  s=run(s,{type:'recordCashMovement',kind:'expense',category:'supplies',amount:300,reason:'消耗品'});
  s=run(s,command);p=getProfitAnalysis(s,month);
  assert.equal(p.recordedExpenses,300);assert.equal(p.netSales,initial.gross-initial.salesTax);
  assert.equal(p.profit,p.netSales-p.stockCost-300-1000-100-200-5000);
  assert.equal(p.breakEven,Math.ceil(5000*p.netSales/p.contribution));
  assert.equal(p.missing.length,0);assert.match(buildProfitCsv(p),/推定営業利益/);
  s=run(s,{type:'close',actualCash:summary(s).expectedCash});
  assert.equal(getProfitAnalysis(s,month).profit,p.profit);
});
test('month data gaps and partial cash histories cannot produce a misleading estimate',()=>{
  let s=demo();s=run(s,{...command,inventoryReviewed:false});assert.equal(getProfitAnalysis(s,month).profit,null);
  s=run(s,command);s=run(s,{type:'close',actualCash:summary(s).expectedCash});
  s.closedDays[0].ticketSnapshots=[];
  assert.equal(getProfitAnalysis(s,month).netSales,null);assert.equal(getProfitAnalysis(s,month).profit,null);
  assert.equal(getProfitAnalysis(s,'2026-10').netSales,null);
  assert.throws(()=>getProfitAnalysis(s,'2026-13'));
});
test('monthly inputs are admin-only, auditable, validated and stripped from manager views',()=>{
  const s=demo();assert.throws(()=>verifyCommand('manager',command,s));
  assert.throws(()=>apply(s,command,now,{id:'m',label:'manager',role:'manager'}));
  assert.throws(()=>verifyCommand('admin',{...command,fixedCosts:-10},s));
  const saved=run(s,command);assert.equal(saved.auditLog[0].action,'saveProfitInputs');
  assert.equal(projectState(saved,'manager','m').profitInputs,undefined);
  assert.equal(validateSnapshot(saved).profitInputs[0].actorId,'imported-browser');
  const corrected=run(saved,{...command,fixedCosts:0,reason:'訂正'});
  assert.equal(corrected.profitInputs.length,1);assert.equal(corrected.auditLog[0].before.fixedCosts,5000);assert.equal(corrected.auditLog[0].after.fixedCosts,0);
  assert.throws(()=>validateSnapshot({...saved,profitInputs:[...saved.profitInputs,...saved.profitInputs]}));
});
test('forecast requires repeated weekdays and tests historical predictions without lookahead',()=>{
  const sparse=getSalesForecast({day:{date:'2026-11-30'},closedDays:[]});assert.equal(sparse.rows.length,7);assert.ok(sparse.rows.every(row=>row.median===null));
  const rows=Array.from({length:9},(_,i)=>({date:new Date(Date.UTC(2026,10,24-i*7)).toISOString().slice(0,10),sales:10000+i*1000}));
  const report=getSalesForecast({day:{date:'2026-11-30'},closedDays:rows});
  assert.equal(report.rows[0].samples,8);assert.equal(report.rows[0].median,13500);assert.equal(report.rows[1].median,null);
  assert.ok(report.verified>0);assert.ok(report.mae>0);
});
test('new expense after reviewed inputs requires fresh review before using profit',()=>{
 let s=run(demo(),command);assert.equal(getProfitAnalysis(s,month).missing.length,0);
 s=apply(s,{type:'recordCashMovement',kind:'expense',category:'supplies',amount:500,reason:'追加の経費'},now+1000);
 assert.equal(getProfitAnalysis(s,month).profit,null);assert.match(getProfitAnalysis(s,month).missing.join(' '),/経費明細/);
 s=apply(s,command,now+2000);assert.equal(getProfitAnalysis(s,month).profit!==null,true);
});
