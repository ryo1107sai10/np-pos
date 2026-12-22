import {formatVisitEndCountdown} from './visit-end-notices.mjs';

export function visitCountdown(deadline,now) {
  if (!Number.isFinite(deadline)) return '終了時刻未設定';
  if (Math.abs(deadline-now)<3_600_000) return formatVisitEndCountdown(deadline,now);
  const seconds=deadline>now?Math.ceil((deadline-now)/1_000):Math.floor((now-deadline)/1_000);
  const hours=Math.floor(seconds/3_600);
  const minutes=String(Math.floor(seconds/60)%60).padStart(2,'0');
  return `${deadline>now?'残り':'超過'} ${hours}:${minutes}:${String(seconds%60).padStart(2,'0')}`;
}

export function nextTableAction({ticket,status,open,reservationDue,canSeat,canOrder,canExtend,canCheckout,canDepart,terminalPending}) {
  if (!open) return '営業時間外';
  if (!ticket) return reservationDue?'予約を確認':canSeat?'来店登録':'空席';
  if (ticket.npTargetStub) return '伝票を開く';
  if (status==='paid') return canDepart?'退店へ':'会計を確認';
  if (terminalPending && canCheckout) return '決済結果を確認';
  if (ticket.discountRequest && canCheckout) return '値引き承認待ち';
  if (Number.isSafeInteger(ticket.checkoutRequestedAt)&&canCheckout) return '会計へ進む';
  if (status==='soon'||status==='overtime') {
    if (canExtend&&canCheckout) return '延長・会計へ';
    if (canExtend) return '延長へ';
    if (canCheckout) return '会計へ進む';
  }
  return canOrder?'注文へ':canCheckout?'会計へ進む':'伝票を確認';
}

export function visitAmount(label,amount,yen,{attr='',heading=false}={}) {
  const tag=heading?'h3':'span';
  return `<div class="np-visit-amount"><${tag}>${label}</${tag}><strong class="money"${attr?' '+attr:''}>${yen(amount)}</strong></div>`;
}

export function tableMatchesFilter(status,filter,checkoutRequested=false) {
  return filter==='all'||filter===status||filter==='used'&&status!=='available'
    ||filter==='urgent'&&(checkoutRequested||['soon','overtime','paid'].includes(status));
}
