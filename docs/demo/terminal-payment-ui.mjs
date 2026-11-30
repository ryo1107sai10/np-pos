import { currentAttempt,terminalPaymentEnabled,terminalPlanReady,terminalPlanAbandonable } from './terminal-payments.mjs';
const statusNames={pending:'端末の結果確認中',confirmed:'決済成功確認済み',failed:'決済失敗（受取なし）',reversed:'外部取消確認済み'};
export function renderTerminalPlan(plan,{escape,yen,button,isAdmin}){
  const pending=plan.attempts.some(row=>row.status==='pending');
  const cash=plan.rows.filter(row=>row.payment.method==='cash').reduce((n,row)=>n+row.payment.amount,0);
  return `<section class="lr-panel"><h3>端末決済の結果確認</h3><p class="ops-highlight">会計内訳は固定されています。NP POSから決済端末への送信・返金は行いません。結果が不明な支払いは再試行せず端末明細を照合してください。</p>
    ${plan.rows.map((row,index)=>{const attempt=currentAttempt(plan,index),method=row.payment.method==='card'?'カード':row.payment.method==='qr'?'QR決済':'現金';
      return `<article class="np-cloud-card"><div><strong>${plan.individualCheckout?`お客様 ${plan.individualCheckout.assignments[index]+1} · `:''}${escape(row.metadata.brandName??method)}</strong><p>会計充当 ${yen(row.payment.amount)}${row.fee?` + 加算 ${yen(row.fee)}`:''}</p><div class="result-bar"><span>${method==='現金'?'受領予定額':'端末に入力する決済額'}</span><strong>${yen(row.payment.amount+row.fee)}</strong></div></div>
      ${method==='現金'?'<p class="field-help">現金は会計確定時に記帳します。</p>':`<p class="field-help">${escape(statusNames[attempt?.status]??'未処理')}${attempt?.reference?` · 参照番号 ${escape(attempt.reference)}`:''}</p><div class="ops-actions">${(!attempt||['failed','reversed'].includes(attempt.status))?button('端末処理前に記録','terminal-attempt',{id:index,tone:'secondary',disabled:pending}):''}${attempt?.status==='pending'?button('端末結果を照合','terminal-result',{id:attempt.id,tone:'primary'}):''}${attempt?.status==='confirmed'&&isAdmin?button('外部取消を照合','terminal-reverse',{id:attempt.id,tone:'quiet',disabled:pending}):''}</div>`}</article>`;
    }).join('')}
    <div class="result-bar"><span>会計時の決済額（加算込み・前受除く）</span><strong>${yen(plan.due+plan.fee)}</strong></div>
    ${terminalPlanReady(plan)&&cash>0?`<label class="field"><span>現金のお預かり額（任意）</span><input type="number" name="cashReceived" min="${cash}" inputmode="numeric" step="1" placeholder="${cash}"></label>`:''}
    ${terminalPlanReady(plan)?'<p class="notice">全端末取引の成功確認済みです。現金受取がある場合は受領を確認して会計を確定できます。</p>':'<p class="field-help">全端末決済の成功確認後に会計を確定できます。</p>'}
    ${terminalPlanAbandonable(plan)?button('端末確認を解除','terminal-abandon',{tone:'quiet'}):'<p class="field-help">確認中・成功済みの取引がある間、確認の解除・伝票変更・取消はできません。</p>'}</section>`;
}
export function renderTerminalResult(plan,attempt,{escape,yen,reverse=false}){
 const row=plan.rows[attempt.rowIndex];return `<div class="result-bar"><span>${reverse?'外部取消確認額':'端末照合額'}</span><strong>${yen(row.payment.amount+row.fee)}</strong></div>
 <p class="form-copy">${reverse?'決済端末で実際に取引全額を取り消し、取消結果を確認した場合にのみ記録してください。この操作で返金は実行されません。':'端末の取引照会・控えで決済の成功または失敗を確定できた場合に記録してください。通信断など結果不明の場合は確認中のまま閉じてください。'}</p>
 ${reverse?'':`<label class="field"><span>照合結果</span><select name="terminalResult" required><option value="">選択してください</option><option value="confirmed">決済成功（表示額を受取済み）</option><option value="failed">明確な失敗（受取なし）</option></select></label>`}
 <label class="field"><span>${reverse?'取消取引参照番号':'端末取引参照番号（成功時必須）'}</span><input name="terminalReference" maxlength="80" ${reverse?'required':''} placeholder="例 TX-12345678" autocomplete="off" autocapitalize="characters"></label>
 <p class="field-help">取引照会番号のみ記録し、カード番号・暗証番号・顧客情報を入力しないでください。</p>
 <label class="field"><span>確認理由・参照元</span><textarea name="reason" required maxlength="120" placeholder="店舗控えで結果を確認"></textarea></label>`;
}
export function renderTerminalSettings(state,{escape,yen}){
 const plans=state.terminalPaymentPlans??[];
 return `<p class="form-copy">有効にすると、カード・QRを含む会計の際に端末処理前の記録、結果の照合、取引参照番号の保存を必須にします。会計・売上への反映は全結果の確認後です。カード・QRの前受金は対象外（現金のみ）です。</p>
 <label class="billing-switch"><span>端末決済の結果確認を必須にする</span><input type="checkbox" role="switch" name="terminalEnabled" ${terminalPaymentEnabled(state)?'checked':''}></label>
 <label class="field"><span>設定変更理由</span><textarea name="reason" required maxlength="120"></textarea></label>
 <p class="field-help">有効中の会計はオンライン接続が必要です。確認中の金額・明細等は固定します。決済端末は手動で操作してください。</p>
 <details><summary>端末決済履歴（最新20件）</summary>${plans.slice(-20).reverse().map(plan=>`<article class="np-cloud-card"><strong>${escape(plan.date)} ・ No.${plan.ticketNumber} ・ ${plan.status==='open'?'確認中':plan.status==='consumed'?'会計確定済み':'解除済み'}</strong><p>${yen(plan.due+plan.fee)}</p>${plan.attempts.map(row=>`<p class="field-help">${escape(statusNames[row.status])}${row.reference?` · ${escape(row.reference)}`:''}${row.reversalReference?` → ${escape(row.reversalReference)}`:''} · ${escape(row.resolvedBy?.label??row.startedBy.label)}${row.reason?` · ${escape(row.reason)}`:''}</p>`).join('')}</article>`).join('')||'<p class="field-help">履歴はありません。</p>'}</details>`;
}
export function renderTerminalReceipt(plan,{escape,yen}){
 if(!plan)return '';
 return `<details class="payroll-edit-section"><summary>元の端末決済確認記録</summary><p class="field-help">元会計の記録です。返金がある場合でも取引参照は変更しません。</p>${plan.rows.map((row,index)=>{const attempt=currentAttempt(plan,index);return attempt?.status==='confirmed'?`<p>${escape(row.metadata.brandName??row.payment.method)} ${yen(row.payment.amount+row.fee)} · ${escape(attempt.reference)} · ${escape(attempt.resolvedBy.label)}</p>`:''}).join('')}</details>`;
}
