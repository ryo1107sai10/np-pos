import {getOperationalAlerts,getAlertThresholds,alertThresholdFields} from './operational-alerts.mjs';
export function renderOperationalAlerts(state,{escape,button}){
  const {alerts,dates,reviews}=getOperationalAlerts(state);const pending=alerts.filter(row=>!row.review),done=reviews.slice().sort((a,b)=>b.reviewedAt-a.reviewedAt);
  const reviewRows=done.slice(0,100).map(row=>`<article class="np-cloud-card"><strong>${escape(row.title)}</strong><p>${escape(row.date)} · ${escape(row.detail)}</p><p>${escape(row.actorLabel)} · ${escape(new Date(row.reviewedAt).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'}))}</p><p>${escape(row.reason)}</p></article>`).join('');
  return `<div class="analytics-metrics"><div class="lr-panel"><span>確認待ち</span><strong>${pending.length}</strong></div><div class="lr-panel"><span>確認済み履歴</span><strong>${reviews.length}</strong></div></div><p class="notice">これは取引記録から抽出した確認候補です。不正を断定しません。対象は直近${dates.length}記録営業日、基準を各項目に表示します。</p><section class="lr-panel"><div class="section-head"><h2>管理者の確認候補</h2>${button('確認基準を設定','alert-thresholds',{glyph:'settings'})}</div>${pending.length?pending.slice(0,100).map(row=>`<article class="np-cloud-card"><h3>${escape(row.title)}</h3><p>${escape(row.date)} · ${escape(row.detail)}</p><div class="ops-actions">${button('内容を確認して記録','review-operational-alert',{id:row.id,tone:'secondary'})}</div></article>`).join(''):'<p class="field-help">現在の条件に該当する未確認の候補はありません。</p>'}</section><details class="lr-panel"><summary>確認履歴（最新100件まで）</summary>${reviewRows||'<p class="field-help">確認履歴はまだありません。</p>'}</details>`;
}

export function renderAlertThresholds(state,{escape}) {
 const values=getAlertThresholds(state);
 return `<p class="form-copy">店舗ごとの確認基準を設定します。変更は現在の確認候補の抽出に反映し、保存済みの確認履歴は残ります。</p><div class="form-grid">${Object.entries(alertThresholdFields).map(([key,[label,,min,max]])=>`<label class="field"><span>${escape(label)}</span><input type="number" name="${key}" min="${min}" max="${max}" step="1" value="${values[key]}" required></label>`).join('')}</div><label class="field"><span>変更理由</span><textarea name="reason" required maxlength="120"></textarea></label>`;
}
export function readAlertThresholds(data){return {type:'saveAlertThresholds',thresholds:Object.fromEntries(Object.keys(alertThresholdFields).map(key=>[key,Number(data.get(key))])),reason:String(data.get('reason')??'')};}
