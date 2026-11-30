import { couponState, couponAvailability, couponStatusLabel, couponEventLabel, getCoupon } from './coupons.mjs';
const timeFormat = new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',dateStyle:'medium',timeStyle:'short'});
const statuses={all:'すべて',available:'利用可能',notStarted:'開始前',expired:'期限切れ',reserved:'予約中',redeemed:'利用済み',revoked:'無効化済み'};
export function renderCoupons(state,{escape,yen,button,search='',filter='all'}) {
  const rows=state.coupons??[],date=state.day.date;
  const matching=rows.filter(row=>(filter==='all'||couponAvailability(row,date)===filter)&&`${row.code} ${row.label}`.toLowerCase().includes(search.trim().toLowerCase()));
  const metrics=[['発行済み',rows.length],['利用可能',rows.filter(row=>couponAvailability(row,date)==='available').length],['予約中',rows.filter(row=>couponState(row)==='reserved').length],['利用済み',rows.filter(row=>couponState(row)==='redeemed').length]];
  return `<div class="analytics-metrics">${metrics.map(([label,value])=>`<div class="lr-panel"><span>${label}</span><strong>${value}</strong></div>`).join('')}</div><section class="lr-panel"><div class="section-head"><div><h2>クーポン発行・利用台帳</h2><p>発行したコードは1回限り利用できます。通常の値引きとの併用はできません。</p></div><div class="actions">${button('クーポンを発行','coupon-new',{glyph:'plus',tone:'primary'})}${button('利用履歴CSV','coupon-csv',{glyph:'download'})}</div></div>
  <div class="form-grid"><label class="field"><span>コード・名称の検索</span><input type="search" data-coupon-search value="${escape(search)}" placeholder="コードまたは名称"></label><label class="field"><span>状態</span><select data-coupon-filter>${Object.entries(statuses).map(([key,name])=>`<option value="${key}" ${key===filter?'selected':''}>${name}</option>`).join('')}</select></label></div><p class="field-help">該当 ${matching.length}件${matching.length>100?'（新しい100件を表示。検索・CSVで全件確認可能）':''}</p>
  ${matching.length?`<div class="table-scroll"><table><thead><tr><th>名称 / コード</th><th>金額</th><th>期間</th><th>状態</th><th>最終操作</th><th>操作</th></tr></thead><tbody>${matching.slice(0,100).map(row=>{const last=row.history.at(-1);return `<tr><td><strong>${escape(row.label)}</strong><small class="field-help">${escape(row.code)}</small></td><td>${yen(row.amount)}</td><td>${escape(row.validFrom)}〜${escape(row.validThrough)}</td><td>${escape(couponStatusLabel(row,date))}</td><td>${escape(couponEventLabel(last))}${last.ticketNumber?` · No.${last.ticketNumber}`:''}</td><td><div class="ops-actions">${button('履歴','coupon-history',{id:row.id,tone:'quiet'})}${couponState(row)==='available'?button('無効化','coupon-revoke',{id:row.id,tone:'quiet'}):''}</div></td></tr>`}).join('')}</tbody></table></div>`:'<p class="notice">クーポンがありません。発行してから伝票に適用してください。</p>'}
  <p class="field-help">営業中の伝票に適用すると予約状態になり、会計確定で利用済みになります。未会計の取消・解除では再利用可能になります。会計取消・実返金後も利用済みコードは再発行できません。履歴は削除せず保存します。</p></section>`;
}
export function renderCouponNew(state,code,{escape}) {
  const date=state.day.date,until=new Date(`${date}T00:00:00Z`);until.setUTCDate(until.getUTCDate()+30);
  return `<p class="form-copy">1回利用できる固定額の値引きコードを発行します。過去に発行したコードは再利用できません。</p><div class="form-grid">
  <label class="field"><span>コード（英数字・_・-）</span><input name="couponCode" value="${escape(code)}" required minlength="4" maxlength="24" autocapitalize="characters"></label>
  <label class="field"><span>クーポン名</span><input name="couponLabel" required maxlength="60" placeholder="初回ご来店特典"></label>
  <label class="field"><span>値引き額（円）</span><input name="couponAmount" type="number" min="1" max="100000000" step="1" required value="1000"></label>
  <label class="field"><span>有効開始営業日</span><input name="couponFrom" type="date" required value="${escape(date)}"></label>
  <label class="field"><span>有効終了営業日</span><input name="couponThrough" type="date" required value="${escape(until.toISOString().slice(0,10))}"></label></div>
  <label class="field"><span>発行理由</span><textarea name="reason" required maxlength="120" placeholder="来店促進キャンペーン"></textarea></label>`;
}
export function renderCouponApply(state,ticket,{escape,yen}) {
  return `<p class="form-copy">伝票 No.${ticket.number} に発行済みのクーポンを予約します。金額は発行時に設定した値引き額が適用されます。</p>
  ${ticket.discount||ticket.discountRequest?'<p class="ops-highlight">既存の値引きや承認待ち申請があるため、先に値引きの状態を確認してください。</p>':''}
  <label class="field"><span>クーポンコード</span><input name="couponCode" required minlength="4" maxlength="24" placeholder="例 WELCOME-01" autocapitalize="characters"></label>
  <label class="field"><span>適用理由</span><textarea name="reason" required maxlength="120">お客様から提示</textarea></label>
  <p class="field-help">会計前の解除や伝票取消で予約を解除できます。会計済みの場合は利用済みとなります。</p>`;
}
export function renderCouponReason(coupon,action,{escape,yen}) {
  return `<p class="form-copy">${escape(coupon?.label??'クーポン')} · ${escape(coupon?.code??'')} · ${coupon?yen(coupon.amount):''}</p><p class="field-help">${action==='coupon-revoke'?'無効化すると、このコードは利用・再発行できません。':'伝票の値引きを取り除き、未使用の状態に戻します。未会計の予約のみ解除できます。'}</p><label class="field"><span>操作理由</span><textarea name="reason" required maxlength="120"></textarea></label>`;
}
export function renderCouponHistory(coupon,{escape,yen}) {
  if(!coupon)return '<p class="notice">クーポンが見つかりません。</p>';
  return `<p class="form-copy">${escape(coupon.label)} · ${escape(coupon.code)} · ${yen(coupon.amount)}</p><p class="field-help">${escape(coupon.validFrom)}〜${escape(coupon.validThrough)}</p><div class="ops-list">${coupon.history.slice().reverse().map(event=>`<article class="np-cloud-card"><strong>${escape(couponEventLabel(event))}${event.ticketNumber?` · 伝票 No.${event.ticketNumber}`:''}</strong><p>${escape(event.date)} · ${escape(timeFormat.format(event.at))} · ${escape(event.actor.label)}</p><p>${escape(event.reason)}</p></article>`).join('')}</div>`;
}
export function renderCouponTicket(state,ticket,{escape,button,yen}) {
  if(!ticket.coupon)return button('クーポン適用','coupon-apply',{id:ticket.id,glyph:'ticket',tone:'quiet'});
  const coupon=getCoupon(state,ticket.coupon.couponId);
  return `<small class="field-help">クーポン：${escape(ticket.coupon.label)} ${yen(ticket.coupon.amount)}</small>${couponState(coupon)==='reserved'?button('クーポン解除','coupon-remove',{id:ticket.id,glyph:'minus',tone:'quiet'}):''}`;
}
