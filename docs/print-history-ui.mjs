import {canRecordPrintResult,printDeliveryModes,printDeliveryStatuses,printDeliveryStatus,printDocumentKinds} from './print-domain.mjs';
const clock=new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const time=value=>Number.isSafeInteger(value)&&Number.isFinite(new Date(value).getTime())?clock.format(value):'—';
const statusOptions=Object.entries(printDeliveryStatuses);
const statusText=record=>printDeliveryStatuses[printDeliveryStatus(record)];
export const printHistoryPageSize=30;
export function visiblePrintHistory(state,{date,status='all',limit=printHistoryPageSize},actor,allowPast){
  const scopeDate=allowPast?date:state.day.date;
  const rows=(state.printDocuments??[]).filter(row=>row.date===scopeDate&&(status==='all'||printDeliveryStatus(row)===status)).sort((a,b)=>b.at-a.at||b.number-a.number||b.id.localeCompare(a.id));
  return {date:scopeDate,rows:rows.slice(0,limit).map(row=>({row,editable:canRecordPrintResult(row,actor,state.day.date)})),more:rows.length>limit,total:rows.length};
}
export function renderPrintHistory(state,model,actor,allowPast,{escape,button}){
  const local=visiblePrintHistory(state,model,actor,allowPast);
  const {date,rows,more,total}=model.remote?{date:model.date,rows:(model.records??[]).map(row=>({row,editable:row.date===state.day.date&&canRecordPrintResult(row,actor,state.day.date)})),more:model.nextAfter!=null,total:model.total??0}:local;
  const renderStatus=row=>`<strong>${escape(statusText(row))}</strong>`;
  return `<p class="form-copy">帳票の発行と実際の用紙への印刷は別です。ブラウザーの印刷画面やプリンターの応答だけでは出力を保証できないため、用紙を確認して結果を記録してください。</p>
  <div class="form-grid"><label class="field"><span>営業日</span><input type="date" name="printHistoryDate" value="${escape(date)}" ${allowPast?'':'disabled'}></label>
  <label class="field"><span>結果の絞り込み</span><select name="printHistoryStatus"><option value="all">すべて</option>${statusOptions.map(([key,text])=>`<option value="${key}"${model.status===key?' selected':''}>${text}</option>`).join('')}</select></label></div>
  <div class="actions">${button('絞り込み','print-history-filter',{tone:'secondary',disabled:model.loading===true})}</div><p class="form-hint">${total}件の発行記録</p>${model.loading?'<p class="notice" role="status">取得中です…</p>':''}${model.error?`<p class="notice" role="alert">${escape(model.error)}</p>`:''}
  ${rows.length?`<div class="np-cloud-portfolio">${rows.map(({row,editable})=>`<article class="np-cloud-card"><div class="np-cloud-identity"><strong>${escape(printDocumentKinds[row.kind]??'帳票')} ・ No. ${escape(row.ticketNumber)}</strong><small>${escape(time(row.at))} ／ ${row.number===1?'初回発行':`再発行 ${escape(row.number-1)} 回目`} ${row.individual?`／ お客様 ${escape(row.individual.personIndex+1)}`:''}</small></div>
  <p class="form-copy">${renderStatus(row)}${row.delivery?` ／ ${escape(printDeliveryModes[row.delivery.mode])}・${escape(row.delivery.width)}mm`:''}</p>
  ${row.delivery?.events.length?`<details><summary>結果の変更履歴（${row.delivery.events.length}件）</summary><ul>${row.delivery.events.map(event=>`<li>${escape(time(event.at))} ・ ${escape(printDeliveryStatuses[event.status])}${event.actor?.label?` ／ ${escape(event.actor.label)}`:''}${event.reason?`<br>${escape(event.reason)}`:''}</li>`).join('')}</ul></details>`:''}
  ${editable?`<div class="actions">${button('印刷結果を記録','print-history-result',{id:row.id,tone:'primary'})}</div>`:''}</article>`).join('')}</div>`:'<p class="notice">該当する発行記録はありません。</p>'}
  ${more?`<div class="actions">${button('さらに30件表示','print-history-more',{tone:'secondary',disabled:model.loading===true})}</div>`:''}
  <p class="field-help">出力不明の場合は、用紙やプリンターを確認してから再発行してください。再発行は伝票の印刷画面から行い、別の発行記録になります。</p>`;
}
export function renderPrintResult(row,{escape}){
  const status=printDeliveryStatus(row);
  return `<p class="form-copy">伝票 No. ${escape(row.ticketNumber)} ／ ${escape(printDocumentKinds[row.kind])} ／ ${escape(time(row.at))}</p><p class="ops-highlight">現在の記録：${escape(statusText(row))}</p>
    <p class="field-help">紙が実際に出たことを確認できた場合だけ「印刷済みを確認」を選択してください。確認できなければ「出力不明」を選び、二重印刷を避けてください。</p>
    <label class="field"><span>今回確認した結果</span><select name="printResultStatus" required><option value="">選択してください</option>${['confirmed','failed','unknown'].filter(key=>key!==status).map(key=>`<option value="${key}">${printDeliveryStatuses[key]}</option>`).join('')}</select></label>
    <label class="field"><span>確認・訂正の理由</span><textarea name="printResultReason" required maxlength="160" rows="3" placeholder="用紙確認、紙切れ、印刷状態不明など"></textarea></label>`;
}
