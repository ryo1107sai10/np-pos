// Decimal strings preserve the six-place inventory costing scale without
// converting large accumulated yen amounts to binary floating point.
import {isReportDate} from './report-period.mjs';
export const inventoryCostKinds=Object.freeze(['order','usage','return','loss','purchase','purchaseCancellation']);
const natural=value=>Number.isSafeInteger(value)&&value>=0;
const exact=value=>typeof value==='string'&&/^-?(?:0|[1-9]\d{0,49})$/.test(value)&&value!=='-0';
export function validInventorySummaryRange({start,end,stockId=null}={}){
 return isReportDate(start)&&isReportDate(end)&&start<=end&&Date.parse(end)-Date.parse(start)<=365*86400000
   &&(stockId===null||typeof stockId==='string'&&/^[a-zA-Z0-9_.:-]{1,128}$/.test(stockId));
}
function microCost(value){
 if(typeof value!=='number'||!Number.isFinite(value)||value<0)return null;
 const [mantissa,exp='0']=value.toString().split('e'),[whole,fraction='']=mantissa.split('.');
 const power=6+Number(exp)-fraction.length;if(Math.abs(power)>40)return null;
 let n=BigInt(whole+fraction);
 if(power>=0)n*=10n**BigInt(power);else{const den=10n**BigInt(-power);if(n%den)return null;n/=den;}
 return n.toString().length<=30?n:null;
}
export function finishInventorySummary(groups,{start,end,stockId=null},source,revision,{recordCount,undatedCount,invalidCostCount}){
 const value=kind=>groups[kind]??0n;
 const amounts=invalidCostCount?null:{
   consumptionMicros:(value('order')+value('usage')-value('return')).toString(),
   returnedMicros:value('return').toString(),lossMicros:value('loss').toString(),
   purchaseMicros:value('purchase').toString(),purchaseCancellationMicros:value('purchaseCancellation').toString(),
   netPurchaseMicros:(value('purchase')-value('purchaseCancellation')).toString()
 };
 return {source,revision,start,end,stockId,recordCount,undatedCount,invalidCostCount,amounts};
}
export function localInventorySummary(movements,range,source='demo',revision=0){
 if(!validInventorySummaryRange(range))throw new Error('366日以内の開始日・終了日を指定してください。');
 const groups=Object.create(null);let recordCount=0,undatedCount=0,invalidCostCount=0;
 for(const row of movements){
  if(range.stockId&&row.stockId!==range.stockId)continue;
  if(!isReportDate(row.date)){undatedCount++;continue;}
  if(row.date<range.start||row.date>range.end)continue;
  recordCount++;
  if(!inventoryCostKinds.includes(row.kind))continue;
  const cost=microCost(row.cost);if(cost===null){invalidCostCount++;continue;}
  groups[row.kind]=(groups[row.kind]??0n)+cost;
 }
 return finishInventorySummary(groups,range,source,revision,{recordCount,undatedCount,invalidCostCount});
}
export function verifyInventorySummary(result,range,revision){
 if(!validInventorySummaryRange(range)||result?.source!=='indexed'||result.revision!==revision||!natural(revision)
   ||result.start!==range.start||result.end!==range.end||result.stockId!==(range.stockId??null)
   ||!['recordCount','undatedCount','invalidCostCount'].every(key=>natural(result[key]))
   ||result.invalidCostCount>result.recordCount)throw new Error('在庫原価集計の取得結果を確認できませんでした。');
 if(result.invalidCostCount){if(result.amounts!==null)throw new Error('原価の欠損を確認してください。');return result;}
 const a=result.amounts;
 if(!a||!['consumptionMicros','returnedMicros','lossMicros','purchaseMicros','purchaseCancellationMicros','netPurchaseMicros'].every(key=>exact(a[key]))
   ||['returnedMicros','lossMicros','purchaseMicros','purchaseCancellationMicros'].some(key=>BigInt(a[key])<0n)
   ||BigInt(a.netPurchaseMicros)!==BigInt(a.purchaseMicros)-BigInt(a.purchaseCancellationMicros))throw new Error('在庫原価集計の金額を確認できませんでした。');
 return result;
}
export function formatInventoryMicros(value){
 if(!exact(value))return '—';
 const n=BigInt(value),abs=n<0n?-n:n,whole=(abs/1000000n).toLocaleString('ja-JP'),fraction=String(abs%1000000n).padStart(6,'0').replace(/0+$/,'');
 return `${n<0n?'−':''}¥${whole}${fraction?'.'+fraction:''}`;
}
