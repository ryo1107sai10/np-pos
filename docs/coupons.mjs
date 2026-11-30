import { isReportDate } from './report-period.mjs';
import { encodeCsv } from './csv-file.mjs';
import { operationBusinessDate } from './register-config.mjs';

export const couponActions = ['issueCoupon','revokeCoupon','applyCoupon','removeCoupon'];
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const text = (value,max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
const validId = value => text(value,128);
const safeAt = value => Number.isSafeInteger(value) && value >= 0 && value<=8_640_000_000_000_000;
const yenAmount = value => Number.isSafeInteger(value) && value > 0 && value <= 100_000_000;
export const normalizeCouponCode = value => typeof value === 'string' ? value.trim().toUpperCase() : '';
const validCode = value => typeof value === 'string' && /^[A-Z0-9][A-Z0-9_-]{3,23}$/.test(value);
const historyLimit = 200;
const couponLimit = 5000;
const exact = (value,keys) => value && typeof value === 'object' && !Array.isArray(value) && Object.keys(value).every(key=>keys.includes(key));
const actorValid = actor => exact(actor,['id','label','role']) && text(actor.id,256) && text(actor.label,320) && ['admin','manager','staff'].includes(actor.role);
export const couponState = coupon => ({issued:'available',released:'available',reserved:'reserved',redeemed:'redeemed',revoked:'revoked'})[coupon?.history?.at(-1)?.type] ?? 'unknown';
export const couponLabel = coupon => ({available:'未使用',reserved:'利用予約中',redeemed:'利用済み',revoked:'無効化'})[couponState(coupon)] ?? '不明';
export function couponAvailability(coupon,date) {
  const status=couponState(coupon);
  if (status !== 'available') return status;
  return date<coupon.validFrom?'notStarted':date>coupon.validThrough?'expired':'available';
}
export const couponStatusLabel = (coupon,date) => ({available:'利用可能',notStarted:'開始前',expired:'期限切れ',reserved:'利用予約中',redeemed:'利用済み',revoked:'無効化済み'})[couponAvailability(coupon,date)] ?? '不明';
export const getCoupon = (state,id) => (state.coupons??[]).find(coupon=>coupon.id===id);
export const couponForCode = (state,code) => (state.coupons??[]).find(coupon=>coupon.code===normalizeCouponCode(code));
const snapshot = coupon => ({couponId:coupon.id,code:coupon.code,label:coupon.label,amount:coupon.amount});
export function validCouponCommand(action) {
  if (!couponActions.includes(action?.type)||!text(action.reason,120)) return false;
  switch (action.type) {
    case 'issueCoupon': return validCode(normalizeCouponCode(action.code)) && text(action.label,60) && yenAmount(action.amount)
      && isReportDate(action.validFrom) && isReportDate(action.validThrough) && action.validFrom<=action.validThrough;
    case 'applyCoupon': return validId(action.ticketId)&&validCode(normalizeCouponCode(action.code));
    case 'removeCoupon': return validId(action.ticketId)&&validId(action.couponId);
    case 'revokeCoupon': return validId(action.couponId);
  }
}
function addEvent(coupon,type,at,actor,date,reason,ticket) {
  // Keep reserved coupons releasable even at the cap. A reservation is allowed only if there is room for both events.
  assert(coupon.history.length<historyLimit,'このクーポンの履歴件数が上限に達しています。');
  assert(safeAt(at)&&(!coupon.history.length||at>=coupon.history.at(-1).at),'操作日時を確認してください。');
  coupon.history.push({type,at,date,actor:{id:actor.id,label:actor.label,role:actor.role},reason:reason.trim(),
    ...(ticket&&{ticketId:ticket.id,ticketNumber:ticket.number})});
}
function dropCoupon(ticket) {
  delete ticket.coupon;
  delete ticket.discountDetails;
  ticket.discount=0;
  ticket.discountRequest=null;
}
// Discount rules, tax/commission and deposit validation are reused from the existing billing reducer.
export function applyCouponAction(state,action,now,actor,{applyDiscount,createId}) {
  assert(actor.role==='admin','クーポンの操作には店舗管理者の権限が必要です。');
  assert(validCouponCommand(action),'クーポンのコード・期間・金額・理由を確認してください。');
  const date=operationBusinessDate(state,now);
  if(action.type==='issueCoupon'){
    const rows=state.coupons??=[];
    assert(rows.length<couponLimit,'クーポンの発行上限に達しました。');
    assert(!couponForCode(state,action.code),'過去に発行したコードは再利用できません。');
    assert(action.validThrough>=date,'有効期限が過去のクーポンは発行できません。');
    const coupon={id:createId('coupon'),code:normalizeCouponCode(action.code),label:action.label.trim(),amount:action.amount,
      validFrom:action.validFrom,validThrough:action.validThrough,history:[]};
    addEvent(coupon,'issued',now,actor,date,action.reason);rows.unshift(coupon);return;
  }
  if(action.type==='revokeCoupon'){
    const coupon=getCoupon(state,action.couponId);
    assert(coupon&&couponState(coupon)==='available','未使用のクーポンだけ無効にできます。');
    addEvent(coupon,'revoked',now,actor,date,action.reason);return;
  }
  assert(state.day.status==='open','営業中の伝票で操作してください。');
  const ticket=state.tickets.find(row=>row.id===action.ticketId&&row.status==='open');
  assert(ticket,'利用中の伝票を選択してください。');
  if(action.type==='applyCoupon'){
    const coupon=couponForCode(state,action.code);
    assert(coupon&&couponAvailability(coupon,state.day.date)==='available','利用可能なクーポンではありません。');
    assert(!ticket.coupon&&!ticket.discount&&!ticket.discountRequest,'既存の値引き・クーポンは重ねて利用できません。');
    assert(coupon.history.length<=historyLimit-3,'このクーポンの利用履歴が上限に達しています。');
    applyDiscount(ticket,coupon.amount,action.reason);
    ticket.coupon=snapshot(coupon);
    addEvent(coupon,'reserved',now,actor,state.day.date,action.reason,ticket);return;
  }
  const coupon=getCoupon(state,action.couponId),last=coupon?.history?.at(-1);
  assert(coupon&&couponState(coupon)==='reserved'&&last.ticketId===ticket.id&&ticket.coupon?.couponId===coupon.id,
    '会計確定済み、または別の伝票のクーポンは解除できません。');
  dropCoupon(ticket);
  addEvent(coupon,'released',now,actor,state.day.date,action.reason,ticket);
}

// The existing atomic state reducer and database revision cover both the ticket and coupon.
export function reconcileCoupons(state,action,now,actor) {
  if(!state.coupons?.length||!['settle','void'].includes(action.type))return;
  const ticket=state.tickets.find(row=>row.id===action.ticketId);
  if(!ticket?.coupon)return;
  const coupon=getCoupon(state,ticket.coupon.couponId),last=coupon?.history?.at(-1);
  if(!coupon||couponState(coupon)!=='reserved'||last.ticketId!==ticket.id)return;
  if(ticket.status==='paid')addEvent(coupon,'redeemed',now,actor,state.day.date,'会計確定',ticket);
  else if(ticket.status==='void'){
    addEvent(coupon,'released',now,actor,state.day.date,ticket.voidReason??'未会計伝票取消',ticket);
    dropCoupon(ticket);
  }
}

export function validCouponMarker(ticket) {
  if(ticket.coupon===undefined)return true;
  const row=ticket.coupon;
  return exact(row,['couponId','code','label','amount'])&&validId(row.couponId)&&validCode(row.code)&&text(row.label,60)&&yenAmount(row.amount)
    && ticket.discount===row.amount&&ticket.discountDetails?.reasonCode==='coupon'&&ticket.discountDetails.amount===row.amount&&!ticket.discountRequest;
}
export function validCouponsSnapshot(state) {
  try {
    const rows=state.coupons===undefined?[]:state.coupons;
    if(!Array.isArray(rows)||rows.length>couponLimit)return false;
    const byId=new Map(),codes=new Set();
    for(const row of rows){
      if(!exact(row,['id','code','label','amount','validFrom','validThrough','history'])||!validId(row.id)||byId.has(row.id)||!validCode(row.code)||codes.has(row.code)
        ||!text(row.label,60)||!yenAmount(row.amount)||!isReportDate(row.validFrom)||!isReportDate(row.validThrough)||row.validFrom>row.validThrough
        ||!Array.isArray(row.history)||!row.history.length||row.history.length>historyLimit)return false;
      let status='new',previous=null;
      for(const event of row.history){
        if(!exact(event,['type','at','date','actor','reason','ticketId','ticketNumber'])||!safeAt(event.at)||!isReportDate(event.date)||!actorValid(event.actor)||!text(event.reason,120)
          ||(previous&&event.at<previous.at))return false;
        const linked=['reserved','released','redeemed'].includes(event.type);
        if(linked?(!validId(event.ticketId)||!Number.isSafeInteger(event.ticketNumber)||event.ticketNumber<=0):(event.ticketId!==undefined||event.ticketNumber!==undefined))return false;
        if(event.type==='issued'&&status==='new'&&event.actor.role==='admin'&&event.date<=row.validThrough)status='available';
        else if(event.type==='revoked'&&status==='available'&&event.actor.role==='admin')status='revoked';
        else if(event.type==='reserved'&&status==='available'&&event.actor.role==='admin'&&event.date>=row.validFrom&&event.date<=row.validThrough)status='reserved';
        else if(['released','redeemed'].includes(event.type)&&status==='reserved'&&event.ticketId===previous.ticketId&&event.ticketNumber===previous.ticketNumber&&event.date===previous.date)status=event.type==='redeemed'?'redeemed':'available';
        else return false;
        previous=event;
      }
      byId.set(row.id,row);codes.add(row.code);
    }
    const tickets=[...(state.tickets??[]),...(state.closedDays??[]).flatMap(day=>day.ticketSnapshots??[]),...(state.cancelledSettlements??[]).map(entry=>entry.receipt)];
    for(const ticket of tickets){
      if(!validCouponMarker(ticket))return false;
      if(!ticket.coupon)continue;
      const coupon=byId.get(ticket.coupon.couponId),last=coupon?.history.at(-1);
      if(!coupon||Object.entries(snapshot(coupon)).some(([key,value])=>ticket.coupon[key]!==value)||last.ticketId!==ticket.id||last.ticketNumber!==ticket.number||!['reserved','redeemed'].includes(couponState(coupon)))return false;
    }
    for(const coupon of rows){
      const last=coupon.history.at(-1),status=couponState(coupon);
      if(status==='reserved'&&!(state.day.status==='open'&&state.day.date===last.date&&state.tickets.some(ticket=>ticket.id===last.ticketId&&ticket.status==='open'&&ticket.coupon?.couponId===coupon.id)))return false;
      if(status==='redeemed'&&!tickets.some(ticket=>ticket.id===last.ticketId&&ticket.coupon?.couponId===coupon.id&&['paid','departed'].includes(ticket.status)&&ticket.settledAt===last.at))return false;
    }
    return true;
  }catch{return false;}
}
export function sanitizeImportedCoupons(state){
  if(state.coupons)for(const coupon of state.coupons)for(const event of coupon.history)event.actor={id:'imported-browser',label:'ブラウザー移行記録',role:event.actor.role};
}
export function couponAuditValues(coupon) {
  if(!coupon)return null;
  return {...snapshot(coupon),validFrom:coupon.validFrom,validThrough:coupon.validThrough,state:couponState(coupon),lastEvent:coupon.history.at(-1)};
}
const eventLabels={issued:'発行',reserved:'利用予約',released:'予約解除',redeemed:'利用確定',revoked:'無効化'};
export function couponEventLabel(event){return eventLabels[event.type]??'不明';}
export function buildCouponCsv(state) {
  return encodeCsv([['コード','名称','金額','有効開始','有効終了','履歴','営業日','伝票No.','操作日時','担当者','理由'],
    ...(state.coupons??[]).flatMap(coupon=>coupon.history.map(event=>[coupon.code,coupon.label,coupon.amount,coupon.validFrom,coupon.validThrough,
      couponEventLabel(event),event.date,event.ticketNumber??'',new Date(event.at).toISOString(),event.actor.label,event.reason]))]);
}
