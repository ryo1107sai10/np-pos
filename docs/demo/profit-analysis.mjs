import { getReportPeriod, isReportDate } from './report-period.mjs';
import { quote } from './engine.mjs';
import { getLaborReport } from './labor-report.mjs';
import { sumInventoryCosts } from './inventory-operations.mjs';
import { encodeCsv } from './csv-file.mjs';

export const profitInputFields = Object.freeze({fixedCosts:'月額固定費（人件費を除く）',laborCosts:'人件費総額（会社負担を含む）',paymentFees:'決済事業者への手数料',additionalExpenses:'その他の未記録費用（仕入・給与以外）'});
export const isProfitMonth = month => typeof month === 'string' && /^\d{4}-\d{2}$/.test(month) && isReportDate(`${month}-01`);
const validYen = value => value === null || Number.isSafeInteger(value) && value >= 0 && value <= 1_000_000_000;
const validText = (value,limit) => typeof value === 'string' && value.trim().length > 0 && value.length <= limit;
export function validProfitInputs(input) {
  return input && typeof input === 'object' && !Array.isArray(input) && isProfitMonth(input.month)
    && Object.keys(profitInputFields).every(key=>validYen(input[key]))
    && ['inventoryReviewed','expensesReviewed'].every(key=>typeof input[key] === 'boolean')
    && validText(input.reason,120);
}
export function validProfitSnapshot(state) {
  const rows=state.profitInputs;
  return rows===undefined || Array.isArray(rows) && rows.length<=1200 && new Set(rows.map(row=>row?.month)).size===rows.length
    && rows.every(row=>validProfitInputs(row)&& Number.isSafeInteger(row.at)&&row.at>=0&&validText(row.actorId,256)&&validText(row.actorLabel,320));
}
export function saveProfitInputs(state,action,at,actor) {
  if(actor.role!=='admin'||!validProfitInputs(action)) throw new Error('月次費用を確認してください。管理者のみ入力できます。');
  const row={month:action.month,reason:action.reason.trim(),at,actorId:actor.id,actorLabel:actor.label,
    ...Object.fromEntries(Object.keys(profitInputFields).map(key=>[key,action[key]])),inventoryReviewed:action.inventoryReviewed,expensesReviewed:action.expensesReviewed};
  const rows=(state.profitInputs??[]).filter(item=>item.month!==row.month);
  if(rows.length>=1200)throw new Error('月次費用の登録上限に達しました。');
  state.profitInputs=[...rows,row];
}

// Accounting-date estimate only. Receipts use their stored tax terms, not today's store settings.
export function getProfitAnalysis(state,month=state.day.date.slice(0,7)) {
  if(!isProfitMonth(month))throw new Error('集計月を指定してください。');
  const period=getReportPeriod(state,{mode:'month',month});
  const input=(state.profitInputs??[]).find(row=>row.month===month)??null;
  const within=date=>date>=period.start&&date<=period.end;
  const missing=[];
  const gross=period.totals.sales;
  let salesTax=null;
  if(period.days.length&&period.days.every(day=>day.ticketDataComplete)) {
    const taxes=period.days.flatMap(day=>day.settledTickets.map(ticket=>quote(day.state,ticket.id).tax));
    if(taxes.every(Number.isSafeInteger))salesTax=taxes.reduce((sum,tax)=>sum+tax,0);
  }
  if(!Number.isSafeInteger(gross)||!Number.isSafeInteger(salesTax))salesTax=null;
  if(salesTax===null)missing.push('売上の明細・税額');
  const netSales=salesTax===null?null:gross-salesTax;
  // Subtract only net stock consumption. Purchase payments and inventory additions are not consumed cost.
  const moves=(state.movements??[]).filter(m=>within(m.date)&&['order','return','loss','usage','stocktake','adjust'].includes(m.kind));
  const uncertainStock=(state.movements??[]).some(m=>!isReportDate(m.date)&&['order','return','loss','usage','stocktake','adjust'].includes(m.kind))
    || moves.some(m=>!Number.isFinite(m.valueChange)&&!Number.isFinite(m.cost));
  const stockValueDelta=m=>Number.isFinite(m.valueChange)?m.valueChange:Math.sign(m.quantity)*m.cost;
  const costRows=moves.filter(m=>['order','return','loss','usage'].includes(m.kind)||stockValueDelta(m)<0);
  const stockCost=Math.round(sumInventoryCosts(costRows.map(m=>-stockValueDelta(m))));
  if(!input?.inventoryReviewed||uncertainStock||moves.some(m=>m.at>input.at))missing.push('在庫原価と消費記録の確認');
  let recordedExpenses=0, expenseDetailsComplete=true;
  for(const day of period.days){
    const rows=(day.current.cashMovements??[]).filter(m=>m.kind==='expense');
    if(input&&rows.some(m=>m.at>input.at||m.voidedAt>input.at))expenseDetailsComplete=false;
    const entries=rows.filter(m=>m.voidedAt==null);
    const total=entries.reduce((n,m)=>n+m.amount,0);
    if(total!==day.current.expenses)expenseDetailsComplete=false;
    recordedExpenses+=entries.filter(m=>m.category!=='purchase').reduce((n,m)=>n+m.amount,0);
  }
  if(!input?.expensesReviewed||!expenseDetailsComplete)missing.push('入出金の経費明細と費用の重複確認');
  const labor=getLaborReport(state,{start:period.start,end:period.end});
  const laborReference=labor.hasKnownCost?labor.knownCost:null;
  for(const [key,label] of Object.entries(profitInputFields))if(input?.[key]==null)missing.push(label);
  if(!Number.isSafeInteger(stockCost)||!Number.isSafeInteger(recordedExpenses))missing.push('原価・経費の計算範囲');
  const variableCosts=missing.length?null:stockCost+recordedExpenses+input.laborCosts+input.paymentFees+input.additionalExpenses;
  const profit=variableCosts===null||netSales===null?null:netSales-variableCosts-input.fixedCosts;
  const contribution=variableCosts===null||netSales===null?null:netSales-variableCosts;
  let breakEven=null;
  if(contribution>0&&netSales>0&&Number.isSafeInteger(contribution)&&Number.isSafeInteger(netSales)) {
    const divisor=BigInt(contribution), numerator=BigInt(input.fixedCosts)*BigInt(netSales);
    const amount=(numerator+divisor-1n)/divisor;
    if(amount<=BigInt(Number.MAX_SAFE_INTEGER))breakEven=Number(amount);
  }
  return {month,days:period.days.length,gross,salesTax,netSales,stockCost,recordedExpenses,laborReference,laborPartial:labor.partial,
    input,missing,variableCosts,profit,breakEven,margin:profit===null||netSales<=0?null:profit/netSales,
    monthInProgress:state.day.date<=period.end,contribution};
}
export function buildProfitCsv(report) {
  return encodeCsv([['集計月','税込売上','売上税額','税抜売上','記録原価','記録経費（仕入除外）','固定費','人件費','決済手数料','その他費用','推定営業利益','損益分岐点売上（税抜）','未確認項目'],
    [report.month,report.gross,report.salesTax,report.netSales,report.stockCost,report.recordedExpenses,report.input?.fixedCosts,report.input?.laborCosts,
      report.input?.paymentFees,report.input?.additionalExpenses,report.profit,report.breakEven,report.missing.join(' / ')].map(v=>v??'')]);
}
