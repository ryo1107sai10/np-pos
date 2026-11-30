import {isReportDate} from './report-period.mjs';

// Fixed whitelist: no customer details, notes, accounts receivable or inferred
// values. Day receipts are saved combined payment + deposit totals.
export const closedPeriodFields=Object.freeze({
  sales:'sales',guests:'guests',tickets:'tickets',cash:'payments.cash',card:'payments.card',qr:'payments.qr',
  expenses:'expenses',cashIn:'cashIn',cashOut:'cashOut',openingCash:'openingCash',expectedCash:'expectedCash',actualCash:'actualCash',discrepancy:'discrepancy',
});
export const maxClosedPeriodDays=366;
const signed=new Set(['expectedCash','discrepancy']);
const nonAdditive=new Set(['openingCash','expectedCash','actualCash','discrepancy']);
export function validClosedPeriodRange(start,end){return isReportDate(start)&&isReportDate(end)&&start<=end&&
  (Date.parse(end)-Date.parse(start))/86_400_000<maxClosedPeriodDays;}
export function periodFieldValue(field,value){return Number.isSafeInteger(value)&&(signed.has(field)||value>=0)?value:null;}
function dayField(day,path){return path.split('.').reduce((value,key)=>value?.[key],day);}
export function projectClosedPeriodDay(day){return {date:day.date,...Object.fromEntries(Object.entries(closedPeriodFields).map(([field,path])=>[field,periodFieldValue(field,dayField(day,path))]))};}
export function aggregateClosedPeriod(rows,start,end){
  if(!validClosedPeriodRange(start,end))throw new Error('開始営業日から終了営業日まで、366日以内で指定してください。');
  if(!Array.isArray(rows)||rows.length>maxClosedPeriodDays||rows.some((row,i)=>!isReportDate(row?.date)||row.date<start||row.date>end||i>0&&row.date>=rows[i-1].date))throw new Error('締め済み営業日の範囲を確認してください。');
  const clean=rows.map(row=>({date:row.date,...Object.fromEntries(Object.keys(closedPeriodFields).map(field=>[field,periodFieldValue(field,row[field])]))}));
  const totals={},missing={};
  for(const field of Object.keys(closedPeriodFields)){
    const absent=clean.reduce((sum,row)=>sum+(row[field]===null?1:0),0);missing[field]=absent;
    if(absent||!clean.length||nonAdditive.has(field)){totals[field]=null;continue;}
    let value=0;for(const row of clean){value+=row[field];if(!Number.isSafeInteger(value))throw new Error('集計金額が安全に処理できる範囲を超えています。期間を短くしてください。');}
    totals[field]=value;
  }
  return {start,end,days:clean.length,rows:clean,totals,missing};
}
export function demoClosedPeriod(state,{start,end}){
  if(!validClosedPeriodRange(start,end))throw new Error('開始営業日から終了営業日まで、366日以内で指定してください。');
  const history=state?.closedDays??[],dates=history.map(day=>day?.date);
  if(!dates.every(isReportDate)||new Set(dates).size!==dates.length)throw new Error('旧履歴に日付不明または重複があります。対象範囲を確定できないため集計しません。');
  const rows=history.filter(day=>day.date>=start&&day.date<=end).map(projectClosedPeriodDay).sort((a,b)=>b.date.localeCompare(a.date));
  return {source:'demo',revision:0,...aggregateClosedPeriod(rows,start,end)};
}
