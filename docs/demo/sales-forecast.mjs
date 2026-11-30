import { isReportDate } from './report-period.mjs';

const median=values=>{const sorted=[...values].sort((a,b)=>a-b),middle=Math.floor(sorted.length/2);return sorted.length%2?sorted[middle]:Math.round((sorted[middle-1]+sorted[middle])/2);};
const weekday=date=>new Date(`${date}T00:00:00Z`).getUTCDay();
const addDays=(date,days)=>{const value=new Date(`${date}T00:00:00Z`);value.setUTCDate(value.getUTCDate()+days);return value.toISOString().slice(0,10);};
const eligible=row=>isReportDate(row.date)&&Number.isSafeInteger(row.sales)&&row.sales>=0;
const minSamples=4,maxSamples=8;

// Only completed business days available strictly before the prediction date enter the baseline.
// At least four comparable weekdays; no extrapolation into holidays or unrecorded days.
export function getSalesForecast(state) {
  const anchor=state.day.date;
  if(!isReportDate(anchor))return {rows:[],verified:0,mae:null,historyDays:0};
  const dates=new Map();
  for(const day of state.closedDays??[])if(eligible(day)&&day.date<=anchor)dates.set(day.date,day);
  const history=[...dates.values()].sort((a,b)=>a.date.localeCompare(b.date));
  const comparable=date=>history.filter(row=>row.date<date&&weekday(row.date)===weekday(date)&&row.date>=addDays(date,-84)).slice(-maxSamples);
  const forecast=date=>{const samples=comparable(date);const values=samples.map(row=>row.sales);
    return {date,samples:values.length,median:values.length>=minSamples?median(values):null,low:values.length>=minSamples?Math.min(...values):null,high:values.length>=minSamples?Math.max(...values):null};};
  const rows=Array.from({length:7},(_,i)=>forecast(addDays(anchor,i+1)));
  const errors=history.filter(row=>row.date>=addDays(anchor,-56)).flatMap(row=>{const estimate=forecast(row.date);return estimate.median===null?[]:[Math.abs(estimate.median-row.sales)];});
  return {rows,historyDays:history.length,verified:errors.length,mae:errors.length?Math.round(errors.reduce((sum,value)=>sum+value,0)/errors.length):null};
}
export function renderSalesForecast(state,{escape,yen}) {
  const report=getSalesForecast(state);
  return `<section class="lr-panel"><div class="section-head"><div><h2>7日間の売上参考予測</h2><p>同曜日の確定実績から算出。営業した場合の参考で、予約・祝日・イベントは未反映です。</p></div></div>
  <p class="notice">確定営業日 ${report.historyDays}日 ／ 過去の時系列検証 ${report.verified}件 ／ 平均絶対誤差 ${report.mae==null?'算出不可':yen(report.mae)}</p>
  <div class="table-scroll"><table><thead><tr><th>営業日</th><th>同曜日実績</th><th>中央値予測</th><th>過去の最小〜最大</th></tr></thead><tbody>${report.rows.map(row=>`<tr><td>${escape(row.date)}（${'日月火水木金土'[weekday(row.date)]}）</td><td>${row.samples}日</td><td>${row.median==null?'履歴不足':yen(row.median)}</td><td>${row.low==null?'—':`${yen(row.low)}〜${yen(row.high)}`}</td></tr>`).join('')}</tbody></table></div>
  <p class="field-help">直近12週間の同曜日、最大8日を使用し、4日未満の場合は予測しません。範囲は過去の実績の幅であり、将来の保証や信頼区間ではありません。平均絶対誤差は直近8週間の各営業日を、その日より前の履歴だけで予測した結果です。</p></section>`;
}
