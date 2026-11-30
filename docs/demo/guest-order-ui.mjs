import qrcode from './vendor-qrcode-generator.mjs';
import {guestSessionIsActive,getGuestRequests} from './guest-orders.mjs';
export function pendingGuestRequests(state,ticketId,now=Date.now()){
  const active=new Set((state.guestOrders?.sessions??[]).filter(row=>guestSessionIsActive(state,row,now)).map(row=>row.id));
  return getGuestRequests(state,ticketId).filter(row=>row.status==='pending'&&active.has(row.sessionId));
}
const labels={pending:'承認待ち',approved:'注文登録済み',rejected:'お断り',expired:'期限切れ'};
export function renderGuestOrderDialog(state,ticketId,link,linkSessionId,{escape,button,yen,cloud=false}){
  const session=(state.guestOrders?.sessions??[]).find(row=>row.ticketId===ticketId&&guestSessionIsActive(state,row));
  const requests=getGuestRequests(state,ticketId).slice().reverse();
  const live=request=>request.status==='pending'&&session?.id===request.sessionId;
  let qr='';
  if(link&&session?.id===linkSessionId){
    const code=qrcode(0,'M');code.addData(link);code.make();
    qr=`<div class="guest-qr">${code.createSvgTag(5,20)}<p>このQRコードをお客様に提示</p><label class="field">注文リンク<input value="${escape(link)}" readonly aria-label="注文リンク"></label><div class="ops-actions">${button('リンクをコピー','guest-copy',{tone:'secondary'})}<a class="btn btn-primary" href="${escape(link)}" target="_blank" rel="noopener noreferrer">注文画面を開く</a></div></div>`;
  }
  const expiry=session?new Intl.DateTimeFormat('ja-JP',{hour:'2-digit',minute:'2-digit'}).format(session.expiresAt):'';
  return `<section class="guest-staff-session"><p class="form-copy">お客様のスマホから注文依頼を受け付けます。スタッフが承認するまで伝票・在庫には反映しません。リンクは発行から60分間、現在の卓と来店だけ有効です。</p>
    ${!cloud?'<p class="ops-highlight">デモでは同じブラウザーの別タブで操作できます。スマートフォンへの注文受付はクラウド店舗でご利用ください。</p>':''}
    ${session?`<p class="notice">有効なリンクあり · ${expiry}まで</p>`:'<p class="notice">有効な注文リンクはありません。</p>'}
    ${qr}
    <div class="ops-actions">${button(session?'新しいQRを発行（旧リンク無効）':'QR注文リンクを発行','guest-issue',{tone:'primary',id:ticketId})}${session?button('リンクを無効にする','guest-revoke',{id:session.id,tone:'quiet'}):''}</div>
    </section><section class="guest-staff-requests"><div class="detail-aux"><h3>注文依頼 <small>${requests.filter(live).length}件待ち</small></h3>${button('更新','guest-refresh',{tone:'quiet',id:ticketId})}</div>
    ${requests.map(row=>`<article class="guest-staff-request"><div class="detail-aux"><strong>${labels[row.status==='pending'&&!live(row)?'expired':row.status]}</strong><small>${new Intl.DateTimeFormat('ja-JP',{hour:'2-digit',minute:'2-digit'}).format(row.submittedAt)}</small></div>
    <ul>${row.items.map(item=>`<li><span>${escape(item.name)} ×${item.quantity}</span><strong>${yen(item.unitPrice*item.quantity)}</strong></li>`).join('')}</ul>
    <div class="detail-aux"><small>商品小計</small><strong>${yen(row.items.reduce((sum,item)=>sum+item.unitPrice*item.quantity,0))}</strong></div>
    ${live(row)?`<div class="ops-actions">${button('承認・伝票に追加','guest-approve',{id:row.id,tone:'primary'})}${button('お断り','guest-reject',{id:row.id,tone:'quiet'})}</div>`:''}</article>`).join('')||'<p class="form-copy">注文依頼はまだありません。</p>'}
    </section>`;
}
