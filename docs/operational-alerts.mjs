import {quote} from './engine.mjs';
import {getReportDates,getReportPeriod} from './report-period.mjs';
import {operationBusinessDate} from './register-config.mjs';
const text=(value,max)=>typeof value==='string'&&value.trim().length>0&&value.length<=max;
const safe=value=>Number.isSafeInteger(value);
const reviewId=(kind,date,ref,metric)=>JSON.stringify([kind,date,ref,metric]);
const latestWindow=60;
const median=values=>{const sorted=values.slice().sort((a,b)=>a-b),n=sorted.length;return n%2?sorted[(n-1)/2]:Math.round((sorted[n/2-1]+sorted[n/2])/2);};
export function getOperationalAlerts(state){
  const dates=getReportDates(state).slice(-latestWindow);const alerts=[];
  if(!dates.length)return {alerts,dates,reviews:state.operationalAlertReviews??[]};
  const add=(kind,date,ref,metric,title,detail)=>alerts.push({id:reviewId(kind,date,ref,metric),kind,date,title,detail});
  const period=getReportPeriod(state,{mode:'range',start:dates[0],end:dates.at(-1)});
  for(const day of period.days){
    for(const ticket of day.settledTickets){
      const totals=quote(day.state,ticket.id);
      if(totals.subtotal>0&&totals.discount*100>=totals.subtotal*30&&totals.discount>=1000){
        const rate=(totals.discount/totals.subtotal*100).toFixed(1);
        add('discount',day.date,ticket.id,`${totals.discount}/${totals.subtotal}`,'大きな値引き',`伝票 No. ${ticket.number}：値引き ${totals.discount.toLocaleString('ja-JP')}円、値引率 ${rate}%。基準：1,000円以上かつ30%以上。`);
      }
    }
    if(day.closed&&safe(day.closed.actualCash)&&safe(day.closed.expectedCash)){
      const difference=day.closed.actualCash-day.closed.expectedCash;
      if(Math.abs(difference)>=1000)add('cash',day.date,'register',difference,'締め現金の差額',`実残高と理論残高の差額 ${difference.toLocaleString('ja-JP')}円。基準：絶対値1,000円以上。`);
    }
    if(!day.closed||!safe(day.current.sales))continue;
    const weekday=new Date(day.date).getUTCDay();
    const samples=period.days.filter(row=>row.closed&&row.date<day.date&&new Date(row.date).getUTCDay()===weekday&&safe(row.current.sales)).slice(-6).map(row=>row.current.sales);
    if(samples.length>=4){const baseline=median(samples);const difference=day.current.sales-baseline;
      if(baseline>=10000&&Math.abs(difference)*2>=baseline)add('sales',day.date,'weekday',`${day.current.sales}/${baseline}`,'同曜日の売上変動',`確定売上 ${day.current.sales.toLocaleString('ja-JP')}円、過去同曜日${samples.length}営業日の中央値 ${baseline.toLocaleString('ja-JP')}円。基準：50%以上の変動。`);
    }
  }
  const recent=new Set(dates),byDate=new Map();
  for(const entry of state.cancelledSettlements??[]){
    if(!safe(entry.at))continue;
    const date=entry.refundDate??operationBusinessDate({...state,day:{status:'closed'}},entry.at);
    if(!recent.has(date))continue;
    const list=byDate.get(date)??[];list.push(entry);byDate.set(date,list);
    if(date!==entry.date)add('after-close',date,entry.id,entry.date,'過去営業日の会計取消',`元の営業日 ${entry.date}、伝票 No. ${entry.ticketNumber}。理由と差額を確認してください。`);
  }
  for(const [date,entries] of byDate){if(entries.length>=3)add('cancellations',date,'all',`${entries.length}:${entries.map(entry=>entry.id).sort().join(':').slice(0,350)}`,'会計取消が集中',`${entries.length}件の会計取消が記録されています。基準：同営業日3件以上。`);}
  const reviews=state.operationalAlertReviews??[];
  const byId=new Map(reviews.map(review=>[review.alertId,review]));
  for(const alert of alerts)alert.review=byId.get(alert.id)??null;
  return {alerts:alerts.sort((a,b)=>b.date.localeCompare(a.date)||a.kind.localeCompare(b.kind)),dates,reviews};
}
export function validOperationalAlertReviews(value){
  if(value===undefined)return true;
  return Array.isArray(value)&&value.every(row=>row&&text(row.alertId,512)&&text(row.title,80)&&text(row.date,10)&&text(row.detail,500)&&text(row.reason,120)&&safe(row.reviewedAt)&&row.reviewedAt>0&&text(row.actorLabel,320)&&text(row.actorId,128))&&new Set(value.map(row=>row.alertId)).size===value.length;
}
export function reviewOperationalAlert(state,command,now,actor){
  if(actor.role!=='admin')throw new Error('確認候補の記録には店舗管理者の権限が必要です。');
  if(!text(command.alertId,512)||!text(command.reason,120))throw new Error('確認した内容を120文字以内で入力してください。');
  const alert=getOperationalAlerts(state).alerts.find(row=>row.id===command.alertId);
  if(!alert||alert.review)throw new Error('確認候補が変更されています。最新の内容を確認してください。');
  state.operationalAlertReviews??=[];
  state.operationalAlertReviews.push({alertId:alert.id,title:alert.title,date:alert.date,detail:alert.detail,reason:command.reason.trim(),reviewedAt:now,actorId:actor.id,actorLabel:actor.label});
}
