import {getHelpRates,getHelpIntervals} from './help-compensation.mjs';
const hms=(ms)=>{const seconds=Math.floor(ms/1000);return `${Math.floor(seconds/60)}分${seconds%60}秒`;};
const time=value=>new Date(value).toLocaleTimeString('ja-JP',{timeZone:'Asia/Tokyo',hour:'2-digit',minute:'2-digit',second:'2-digit'});
const button=(label,action,icon,id)=>`<button type="button" class="btn btn-secondary" data-action="${action}"${id?` data-id="${id}"`:''}>${icon('wallet',16)}${label}</button>`;
export function renderHelpCompensation(state,selection,{escape,yen,icon}){
  const rates=getHelpRates(state),rows=getHelpIntervals(state,selection),byId=new Map(rates.map(row=>[row.id,row]));
  return `<section class="lr-panel"><div class="lr-panel-head"><h2>ヘルプ接客手当</h2>${button('ヘルプ時給版を登録','payroll-help-rate',icon)}</div>
    <p class="field-help">付け回しで区分「ヘルプ」を開始・終了した実時間の追加手当です。基本時給と別に支給し、既存給与計算式の基礎額・日払い枠には含みません。1接客につき実ミリ秒から円単位に四捨五入し、店舗管理者の確認後に計上します。</p>
    <p class="notice">過去の接客記録は保存されている範囲のみ。未記録の接客は自動計算されません。</p>
    ${rows.length?`<div class="analytics-table" tabindex="0"><table><thead><tr><th>営業日・伝票</th><th>接客時間</th><th>時給版</th><th>審査・手当</th><th>操作</th></tr></thead><tbody>${rows.map(row=>{const rate=byId.get(row.review?.rateId??row.initialRateId);return `<tr><th scope="row">${escape(row.date)}<br>No. ${row.ticketNumber}</th><td>${time(row.startedAt)} ～ ${row.endedAt==null?'接客中':time(row.endedAt)}${row.endedAt==null?'':`<br>${hms(row.endedAt-row.startedAt)}`}</td><td>${rate?`${yen(rate.hourlyRate)} / 時<br>${escape(rate.effectiveDate)}版`:'未指定'}</td><td>${row.review?.decision==='approve'?`${yen(row.review.amount)}（承認）`:row.review?.decision==='exclude'?'対象外（確認済み）':row.endedAt==null?'接客中':'未確認'}${row.review?`<br><small>${escape(row.review.reason)}${row.review.revision>1?`・第${row.review.revision}版`:''}</small>`:''}</td><td>${row.finalized?'確定済み':row.endedAt===null?'終了後に審査':button(row.review?'訂正する':'確認・審査','payroll-help-review',icon,escape(row.assignmentId))}</td></tr>`;}).join('')}</tbody></table></div>`:'<p class="field-help">この給与月に記録されたヘルプ接客はありません。</p>'}
    <details class="payroll-rate-history"><summary>ヘルプ時給の変更履歴（全キャスト共通）</summary>${rates.length?`<dl class="lr-money-list">${rates.slice().reverse().map(r=>`<div><dt>${escape(r.effectiveDate)} 適用<br><small>${escape(r.reason)} ／ ${escape(r.actor.label)} ／ 登録 ${escape(new Date(r.createdAt).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'}))}</small></dt><dd>${yen(r.hourlyRate)} / 時</dd></div>`).join('')}</dl>`:'<p>時給の登録はありません。</p>'}</details></section>`;
}
export function renderHelpRateForm(state,{escape}){
  return `<p class="form-copy">全キャストのヘルプ接客に適用する時給を、新しい版として追加します。接客の開始後に登録した時給は自動適用されません。過去の接客は個別審査で時給版を指定できます。</p>
  <label class="field"><span>適用開始営業日</span><input type="date" name="helpRateDate" value="${escape(state.day.date)}" min="${escape(state.day.date)}" required></label><label class="field"><span>追加時給（円）</span><input name="helpHourlyRate" type="number" min="0" max="100000000" step="1" required inputmode="numeric"></label><label class="field"><span>登録理由</span><textarea name="reason" maxlength="120" required></textarea></label>`;
}
export function renderHelpReviewForm(state,assignmentId,{escape,yen}){
  const row=getHelpIntervals(state).find(r=>r.assignmentId===assignmentId);
  if(!row||row.endedAt===null||row.finalized)return null;
  const selected=row.review?.rateId??row.initialRateId??'';
  return {revision:row.review?.revision??0,body:`<p class="form-copy">${escape(row.castName)} ／ ${escape(row.date)} 伝票 No.${row.ticketNumber}<br>実接客時間 ${hms(row.endedAt-row.startedAt)}。初期版と異なる時給を選ぶ場合は、変更理由を記録してください。</p>
    <label class="field"><span>審査区分</span><select name="helpDecision"><option value="approve"${row.review?.decision==='exclude'?'':' selected'}>承認（追加手当）</option><option value="exclude"${row.review?.decision==='exclude'?' selected':''}>支給対象外</option></select></label>
    <label class="field"><span>承認する時給版</span><select name="helpRateId"><option value="">時給版を選択（対象外の場合は不要）</option>${getHelpRates(state).slice().reverse().map(rate=>`<option value="${escape(rate.id)}"${rate.id===selected?' selected':''}>${escape(rate.effectiveDate)} ／ ${yen(rate.hourlyRate)}/時 ／ ${escape(new Date(rate.createdAt).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'}))}</option>`).join('')}</select></label>
    <label class="field"><span>確認・訂正理由</span><textarea name="reason" maxlength="120" required></textarea></label>`};
}
