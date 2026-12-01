import {isReportDate} from './report-period.mjs';
import {encodeCsv} from './csv-file.mjs';

// Fixed whitelist: no customer details, notes, accounts receivable or inferred
// values. Day receipts are saved combined payment + deposit totals.
export const closedPeriodFields=Object.freeze({
  sales:'sales',guests:'guests',tickets:'tickets',cash:'payments.cash',card:'payments.card',qr:'payments.qr',
  expenses:'expenses',cashIn:'cashIn',cashOut:'cashOut',openingCash:'openingCash',expectedCash:'expectedCash',actualCash:'actualCash',discrepancy:'discrepancy',
});
export const maxClosedPeriodDays=366;
export const closedPeriodColumns=Object.freeze([
  ['sales','確定売上'],['guests','人数'],['tickets','組数'],['cash','現金受取'],['card','カード受取'],['qr','QR決済受取'],
  ['expenses','経費'],['cashIn','入金'],['cashOut','出金'],['openingCash','開始現金'],['expectedCash','理論残高'],['actualCash','実残高'],['discrepancy','現金差異'],
]);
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

// A dedicated CSV, not the full daily/freee accounting export. Blank means the
// field was not available. No receipts, names, notes or synthetic totals are
// embedded, and only a verified range's daily records can be exported.
export function buildClosedPeriodCsv(result,storeName){
  if(!result||!['indexed','demo'].includes(result.source)||!Number.isSafeInteger(result.revision)||result.revision<0)throw new Error('履歴の取得結果を確認してください。');
  const verified=aggregateClosedPeriod(result.rows,result.start,result.end);
  if(!verified.days||verified.days!==result.days)throw new Error('書き出しできる締め済み営業日がありません。');
  return encodeCsv([
    ['営業日','店舗名','集計開始営業日','集計終了営業日','履歴版','集計範囲（締め済み営業日のみ）',...closedPeriodColumns.map(([,label])=>label)],
    ...verified.rows.map(row=>[row.date,storeName,result.start,result.end,result.revision,result.source==='demo'?'デモ（取得時点）':'クラウド（取得時点）',...closedPeriodColumns.map(([field])=>row[field])]),
  ]);
}

export function closedPeriodSelection(interval,latest){
  let start=interval?.start,end=interval?.end;
  if(interval?.mode==='day'){start=end=interval.date||latest;}
  if(interval?.mode==='month'){
    start=`${interval.month??latest?.slice(0,7)}-01`;
    if(isReportDate(start)){const last=new Date(start);last.setUTCMonth(last.getUTCMonth()+1,0);end=last.toISOString().slice(0,10);}
  }
  if(validClosedPeriodRange(start,end))return {start,end,valid:true};
  return {start:isReportDate(start)?start:'',end:isReportDate(end)?end:'',valid:false};
}
