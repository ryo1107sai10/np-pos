import {closeFinancialValues,validCloseEvidence} from './close-evidence.mjs';
const labels={sales:'確定売上',guests:'会計済み客数',tickets:'会計済み組数',commission:'キャスト売上・歩合・ポイント',openingCash:'釣銭準備金',openingExpected:'準備金の基準額',openingDifference:'準備金差額',expectedCash:'理論残高',actualCash:'実残高',discrepancy:'レジ差額',reason:'差額理由',cashDenominations:'金種別の枚数',payments:'決済別受取額',tenderPayments:'会計時決済額',depositsReceived:'決済別前受金',depositsApplied:'充当前受金',cashIn:'入金',cashOut:'出金',expenses:'経費'};
const actionLabels={correctRegisterCount:'レジ実残高訂正',correctSettledTicketPayments:'会計の支払訂正',correctSettledTicketContents:'会計明細訂正',refundSettledLine:'部分返金',cancelSettlement:'会計取消',editCashMovement:'入出金訂正',voidCashMovement:'入出金取消'};
const methods={cash:'現金',card:'カード',qr:'QR決済'};
const formatTime=new Intl.DateTimeFormat('ja-JP',{month:'numeric',day:'numeric',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Asia/Tokyo',hourCycle:'h23'});
const num=new Intl.NumberFormat('ja-JP',{maximumFractionDigits:3});
const sensitive=value=>/売掛|与信/.test(value)?'訂正理由は監査ログをご確認ください。':value;
export function renderCloseEvidence(day,state,{escape,yen}){
 const title='<h2>閉店確定時の記録・締め後訂正</h2>';
 const evidence=day.closeEvidence;
 if(!evidence)return `<section class="lr-panel"><div class="lr-panel-head">${title}</div><p class="form-copy">この営業日には当初の締め証跡がありません。現在の集計から元の金額を推測しません。</p></section>`;
 if(!validCloseEvidence(day))return `<section class="lr-panel"><div class="lr-panel-head">${title}</div><p role="alert" class="ops-highlight">締め証跡と現在の集計が一致しません。監査ログを確認してください。</p></section>`;
 const names=new Map([...(state.cast??[]),...(state.archivedCast??[])].map(row=>[row.id,row.name]));
 const format=(key,value)=>{
  if(value===null)return '—';
  if(key==='reason')return sensitive(value);
  if(['guests','tickets'].includes(key))return num.format(value)+(key==='guests'?'名':'組');
  if(key==='commission')return value.length?value.map(row=>`${names.get(row.castId)??row.castId}: 売上 ${yen(row.sales)}・歩合 ${yen(row.amount)}・${num.format(row.points)}pt`).join(' ／ '):'該当なし';
  if(key==='cashDenominations')return Object.entries(value).map(([denomination,count])=>`${yen(Number(denomination))}×${count}枚`).join(' ／ ')||'0枚';
  if(typeof value==='object')return Object.entries(value).filter(([method])=>Object.hasOwn(methods,method)).map(([method,amount])=>`${methods[method]} ${yen(amount)}`).join(' ／ ')||'—';
  return yen(value);
 };
 const table=changes=>`<div class="lr-scroll"><table class="lr-table"><thead><tr><th scope="col">項目</th><th scope="col">変更前</th><th scope="col">変更後</th></tr></thead><tbody>${changes.filter(row=>Object.hasOwn(labels,row.field)).map(row=>`<tr><td>${labels[row.field]}</td><td>${escape(format(row.field,row.before))}</td><td>${escape(format(row.field,row.after))}</td></tr>`).join('')}</tbody></table></div>`;
 const current=closeFinancialValues(day),comparisons=Object.keys(labels).map(field=>({field,before:evidence.original[field],after:current[field]}));
 const baseline=table(comparisons.filter(row=>['sales','expectedCash','actualCash','discrepancy','guests','tickets'].includes(row.field)));
 const adjustmentRows=evidence.adjustments.slice().reverse().map(row=>`<details class="lr-day"><summary><strong>${escape(actionLabels[row.action]??'日報訂正')}</strong><span>${escape(formatTime.format(row.at))} · ${escape(row.actor.label)}</span></summary><div class="lr-day-details"><p>操作営業日 ${escape(row.businessDate)} ／ ${escape(sensitive(row.reason))}</p>${table(row.changes)}</div></details>`).join('');
 return `<section class="lr-panel"><div class="lr-panel-head">${title}</div><p class="form-copy">${escape(formatTime.format(evidence.closedAt))} · ${escape(evidence.closedBy.label)} が確定。現在の日報は訂正後の集計です。当初の金額は変更しません。</p>${baseline}<details class="lr-day"><summary>全保存項目（当初の締めと現在の比較）</summary>${table(comparisons)}</details><h3>締め後の訂正履歴（${evidence.adjustments.length}件）</h3>${adjustmentRows||'<p class="field-help">締め後の訂正はありません。</p>'}</section>`;
}
