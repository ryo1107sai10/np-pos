import { getTicketCalculationSettings } from './calculation-settings.mjs';
import { getLinkedTablesAutoExtensionEnabled, isVisitAutoExtensionPaused } from './auto-extension.mjs';
import { guestSessionIsActive } from './guest-orders.mjs';
import { openTerminalPlan } from './terminal-payments.mjs';
import {getOrderLineDiscountAmount} from './order-line-discount.mjs';

const check = (condition,message) => { if (!condition) throw new Error(message); };
const validId = id => typeof id === 'string' && id.length > 0 && id.length <= 128 && id.trim() === id;
const validYen = amount => Number.isSafeInteger(amount) && amount >= 0;
const active = ticket => ticket.lines.filter(line => line.cancelledAt === null);
const knownTransfer = type => ['splitTicket','mergeTicket','partialSettleTicket'].includes(type);
export const isTicketTransferCommand = knownTransfer;

export function isValidTicketTransferCommand(command,{preview=false}={}) {
  if (!knownTransfer(command?.type) || !validId(command.ticketId)
    || typeof command.reason !== 'string' || !command.reason.trim() || command.reason.trim().length > 120
    || (!preview && (!validYen(command.expectedSourceTotal) || !validYen(command.expectedTargetTotal)))) return false;
  if (command.type === 'mergeTicket') return validId(command.targetTicketId) && command.targetTicketId !== command.ticketId;
  const partial=command.type==='partialSettleTicket';
  if(partial&&(command.targetTableId!==undefined||(!preview&&(!validYen(command.expectedSourceDue)||!validYen(command.expectedTargetDue)
    ||!Number.isInteger(command.expectedSourceGuests)||command.expectedSourceGuests<=command.guests))
    ||(command.cashReceived!==undefined&&!validYen(command.cashReceived))))return false;
  if(partial&&command.nonCashPayments!==undefined){
    const rows=command.nonCashPayments;
    if(!Array.isArray(rows)||rows.length>9||rows.some(row=>!row||!['card','qr'].includes(row.method)||!validYen(row.amount)||row.amount<=0||row.amount>100_000_000
      ||row.brandId!==undefined&&!validId(row.brandId)||row.waiveFee!==undefined&&row.waiveFee!==true))return false;
    if(command.externalTenderConfirmed!==undefined&&typeof command.externalTenderConfirmed!=='boolean')return false;
    if(!preview&&(!validYen(command.expectedCardFee)||!Array.isArray(command.expectedPaymentFees)||command.expectedPaymentFees.length>10
      ||command.expectedPaymentFees.some(fee=>!validYen(fee))||rows.length>0&&command.externalTenderConfirmed!==true))return false;
  } else if(partial&&(command.expectedCardFee!==undefined||command.expectedPaymentFees!==undefined||command.externalTenderConfirmed!==undefined))return false;
  return (partial||validId(command.targetTableId)) && Number.isInteger(command.guests) && command.guests > 0 && command.guests < 100
    && Array.isArray(command.lines) && command.lines.length <= 100
    && new Set(command.lines.map(row=>row?.lineId)).size === command.lines.length
    && command.lines.every(row=>validId(row?.lineId) && Number.isInteger(row.quantity) && row.quantity > 0 && row.quantity <= 100)
    && Array.isArray(command.depositIds) && command.depositIds.length <= 100
    && new Set(command.depositIds).size === command.depositIds.length && command.depositIds.every(validId);
}

export function transferRestriction(ticket,{allowApprovedDiscount=false}={}) {
  if (!ticket || ticket.status !== 'open' || ticket.settlement != null || ticket.payments.length) return '会計前の伝票を選択してください。';
  if (ticket.discountRequest || ticket.personalSalesAdjustments?.length) return '値引き承認待ち・個人売上調整のある伝票は、金額の帰属を確認してから操作してください。';
  if(ticket.discount&&!allowApprovedDiscount)return '値引きのある伝票は、金額の帰属を確認してから操作してください。';
  if(ticket.discount&&allowApprovedDiscount){const approved=ticket.discountDetails;
    if(!validYen(ticket.discount)||approved?.amount!==ticket.discount||!validYen(approved.approvedAt)||!validId(approved.actor?.id)||!validId(approved.approvedBy?.id)
      ||!['amount','percent'].includes(approved.mode)||typeof approved.reason!=='string'||!approved.reason.trim()
      ||approved.managerLimitBps!==undefined&&(!Number.isInteger(approved.managerLimitBps)||approved.managerLimitBps<0||approved.managerLimitBps>10000))return '承認済み値引きの記録を確認できません。管理者に確認してください。';
  }
  if ((ticket.admittedGuests ?? ticket.guests) !== ticket.guests) return '途中入退店のある伝票は分割・統合できません。';
  if (ticket.castRotation?.some(row => row.endedAt == null)) return '付け回しを終了してから操作してください。';
  if (!ticket.tableIds.length || !Number.isInteger(ticket.guests) || ticket.guests < 1 || ticket.guests > 100) return '伝票の使用卓と人数を確認してください。';
  return '';
}

export function splitRestriction(ticket) {
  const common=transferRestriction(ticket);
  if (common) return common;
  if (ticket.guests < 2) return '2名以上の伝票を選択してください。';
  if (ticket.companionCustomerIds?.length) return '同席者の登録を解除してから分割してください。';
  const lines = active(ticket);
  const sets = lines.filter(line => line.category === 'セット');
  if (sets.length !== 1 || sets[0].quantity !== ticket.guests || sets[0].stockUses?.length || sets[0].lineDiscount
    || lines.some(line => line.category === '延長' || line.extensionGroupId || line.menuId === 'nominationExtra' || line.autoExtension))
    return '初回セット1種類・延長未登録の伝票だけ分割できます。';
  return '';
}

// The child is finalized and departed in the same atomic command. It never
// becomes a second occupied ticket; the source retains the shared tables.
export function partialSettlementRestriction(state,ticket,now=Date.now()) {
  const restriction=transferRestriction(ticket,{allowApprovedDiscount:true});if(restriction)return restriction;
  if(ticket.guests<2)return '2名以上の伝票を選択してください。';
  if(ticket.companionCustomerIds?.length)return '同席者の登録を解除してから先行会計してください。';
  const sets=active(ticket).filter(line=>line.category==='セット');
  if(sets.length!==1||sets[0].quantity!==ticket.guests||sets[0].stockUses?.length||sets[0].lineDiscount)
    return '初回セット1種類の伝票だけ先行会計できます。';
  try{partialCheckoutExtensionGroups(ticket);}catch(error){return error.message;}
  if(ticket.floorBookingId||ticket.coupon)return '予約・クーポンの帰属がある伝票は先行会計できません。';
  if(openTerminalPlan(state,ticket.id))return '端末決済の結果確認を完了、または解除してから操作してください。';
  if((state.guestOrders?.sessions??[]).some(session=>session.ticketId===ticket.id&&guestSessionIsActive(state,session,now)))
    return 'QR注文の受付を終了してから先行会計してください。';
  if((state.guestOrders?.requests??[]).some(row=>row.ticketId===ticket.id&&row.status==='pending'&&
    (state.guestOrders.sessions??[]).some(session=>session.id===row.sessionId&&guestSessionIsActive(state,session,now))))return '未確認のQR注文を処理してください。';
  if(ticket.endsAt<now)return 'セット終了時刻を過ぎた伝票は先行会計できません。延長・会計を確認してください。';
  return '';
}

// Modern extensions freeze their duration and a group identity. Each group
// must represent exactly one interval for all current guests. Existing per-cast
// nomination surcharge rows may be explicitly moved whole, but never split
// by quantity (that would change the underlying cast attribution).
export function partialCheckoutExtensionGroups(ticket){
  const groups=new Map();
  for(const line of active(ticket)){
    if(line.category!=='延長'&&!line.extensionGroupId&&!line.autoExtension&&line.menuId!=='nominationExtra')continue;
    check(line.category==='延長'&&validId(line.extensionGroupId)
      &&(line.menuId==='nominationExtra'||Number.isInteger(line.extensionDuration)&&line.extensionDuration>0&&line.extensionDuration<=1440),
      '旧形式の延長記録の帰属は確認できません。通常会計をご利用ください。');
    const rows=groups.get(line.extensionGroupId)??[];rows.push(line);groups.set(line.extensionGroupId,rows);
  }
  return [...groups.entries()].map(([id,lines])=>{
    const charges=lines.filter(row=>row.menuId!=='nominationExtra'),surcharges=lines.filter(row=>row.menuId==='nominationExtra');
    check(charges.length>0&&charges.some(row=>row.id===id)&&charges.every(row=>row.extensionDuration===charges[0].extensionDuration)
      &&lines.every(row=>row.createdAt===charges[0].createdAt&&!!row.autoExtension===!!charges[0].autoExtension)
      &&charges.reduce((sum,row)=>sum+row.quantity,0)===ticket.guests&&ticket.lines.every(row=>row.extensionGroupId!==id||row.cancelledAt===null)
      &&surcharges.length<=1&&surcharges.every(row=>Array.isArray(row.castIds)&&row.castIds.length>0&&row.quantity===row.castIds.length&&new Set(row.castIds).size===row.castIds.length),
      '延長グループの人数・時間・指名延長料・履歴が一致しません。通常会計をご利用ください。');
    if(charges.length===1)check(canPartiallyTransferLine(charges[0]),'在庫連動・調理済みの延長料金を人数で分けることはできません。');
    return {id,lines,charges,surcharges,automatic:charges.length===1,duration:charges[0].extensionDuration};
  });
}

export function canPartiallyTransferLine(line) {
  return !line.stockUses?.length && !line.lineDiscount && line.providedAt==null && line.kitchenStartedAt==null && line.kitchenReadyAt==null;
}

function aggregate(quotes) {
  // Integer yen and scaled points only. Compare every tax group and every cast,
  // including sales and incentives; an apparently equal gross total is not enough.
  const amountKeys=['subtotal','discount','service','tax','total','deposit','paid','remaining','lineDiscount','cardFee','depositFee','cardFeeTax'];
  const sums=Object.fromEntries(amountKeys.map(key=>[key,0]));
  const tax=new Map(), commission=new Map(), attribution=new Map();
  for(const quote of quotes){
    for(const key of amountKeys)sums[key]+=quote[key]??0;
    for(const row of quote.taxBreakdown??[]){
      const total=tax.get(row.rate)??{base:0,tax:0};total.base+=row.base;total.tax+=row.tax;tax.set(row.rate,total);
    }
    for(const row of quote.commission??[]){
      const total=commission.get(row.castId)??{sales:0,amount:0,points:0};
      total.sales+=row.sales;total.amount+=row.amount;total.points+=Math.round(row.points*1000);
      commission.set(row.castId,total);
    }
    for(const row of quote.commissionDetails??[]){
      const total=attribution.get(row.castId)??{quantity:0,cost:0};
      total.quantity+=Math.round((row.quantity??0)*10_000);total.cost+=row.cost??0;
      attribution.set(row.castId,total);
    }
  }
  const sorted=map=>[...map.entries()].sort(([a],[b])=>String(a).localeCompare(String(b)))
    .filter(([,row])=>Object.values(row).some(value=>value!==0));
  return JSON.stringify([sums,sorted(tax),sorted(commission),sorted(attribution)]);
}

function ensureConserved(before,after) {
  check(aggregate(before)===aggregate(after),'税・サービス料・歩合・前受金の端数差が生じるため操作できません。組合せを変更してください。');
}

function baseTransferChecks(ticket,allowApprovedDiscount=false) { const error=transferRestriction(ticket,{allowApprovedDiscount});check(!error,error); }

function allocateApprovedDiscount(source,child,now){
  if(!source.discount)return;
  const basis=ticket=>active(ticket).reduce((sum,line)=>sum+line.total-getOrderLineDiscountAmount(line),0);
  const remaining=basis(source),moved=basis(child),total=remaining+moved,amount=source.discount,details=source.discountDetails;
  check(validYen(remaining)&&validYen(moved)&&validYen(total)&&total>0&&amount<=total,'承認済み値引きの配分元金額を確認してください。');
  // Round once for the child, then assign the exact residual to the source.
  const movedDiscount=Number((2n*BigInt(amount)*BigInt(moved)+BigInt(total))/(2n*BigInt(total)));
  const allocations=[[source,remaining,amount-movedDiscount],[child,moved,movedDiscount]];
  for(const [ticket,subtotal,allocated] of allocations){
    check(allocated<=subtotal,'配分後の値引きが小計を超えています。');
    if(details.managerLimitBps!==undefined){const max=Number((BigInt(subtotal)*BigInt(details.managerLimitBps)+5000n)/10000n);
      check(allocated<=max,'配分後の値引きが元の承認上限を超えます。通常会計をご利用ください。');}
    ticket.discount=allocated;
    if(allocated)ticket.discountDetails={...structuredClone(details),amount:allocated,mode:'amount',value:allocated,subtotal,
      allocatedFromTicketId:source.id,allocatedFromAmount:amount,allocatedAt:now};
    else delete ticket.discountDetails;
  }
}

function splitLine(line,quantity,createId) {
  check(quantity>0 && quantity<=line.quantity,'分割する明細の数量を確認してください。');
  if (quantity===line.quantity) return {moved:line,remaining:null};
  check(canPartiallyTransferLine(line),'在庫連動・明細値引き・調理済みの注文は明細全体で移してください。');
  const moved={...structuredClone(line),id:createId('line'),quantity,total:quantity*line.price};
  const remaining={...line,quantity:line.quantity-quantity,total:(line.quantity-quantity)*line.price};
  return {moved,remaining};
}

function split(next,source,action,now,deps) {
  const partial=action.type==='partialSettleTicket';
  const error=partial?partialSettlementRestriction(next,source,now):splitRestriction(source);check(!error,error);
  check(action.guests<source.guests,'元の伝票にも1名以上を残してください。');
  if(!partial)check(!source.tableIds.includes(action.targetTableId),'別の空席を選択してください。');
  const tableIds=partial?source.tableIds.slice():deps.tableSet([action.targetTableId],action.guests);
  if(!partial)deps.assertReservationAvailability?.(tableIds,now,Math.max(now+60_000,source.endsAt));
  deps.tableSet(source.tableIds,source.guests-action.guests,source.id);
  const originalQuote=deps.quote(source);
  const set=active(source).find(line=>line.category==='セット');
  const requested=new Map(action.lines.map(({lineId,quantity})=>[lineId,quantity]));
  check(!requested.has(set.id),'初回セット料金は人数に応じて自動配分します。');
  const available=new Set(active(source).filter(line=>line.id!==set.id).map(line=>line.id));
  check([...requested.keys()].every(id=>available.has(id)),'移す注文明細を確認してください。');
  const extensionGroups=partial?partialCheckoutExtensionGroups(source):[];
  for(const group of extensionGroups){
    if(group.automatic){const [line]=group.charges;check(!requested.has(line.id),'単一プランの延長料金は人数に応じて自動配分します。');requested.set(line.id,action.guests);}
    else check(group.charges.reduce((sum,line)=>sum+(requested.get(line.id)??0),0)===action.guests,
      '各延長グループで先行会計するプラン別人数合計を一致させてください。');
    for(const row of group.surcharges)check(!requested.has(row.id)||requested.get(row.id)===row.quantity,
      '指名延長料はキャストごとの帰属が変わるため明細全体で配分してください。');
  }
  requested.set(set.id,action.guests);
  const depositIds=new Set(action.depositIds);
  check(action.depositIds.every(id=>source.deposits.some(row=>row.id===id)),'移す前受金を確認してください。');
  const movedLines=[],remainingLines=[];
  for (const line of source.lines) {
    if(!requested.has(line.id)){remainingLines.push(line);continue;}
    const {moved,remaining}=splitLine(line,requested.get(line.id),deps.createId);
    movedLines.push(moved);if(remaining)remainingLines.push(remaining);
  }
  // Rebase active group identity in each ticket. Cancellation thereafter only
  // affects that ticket's lines and shortens its end time once per interval.
  for(const group of extensionGroups){
    for(const lines of [remainingLines,movedLines]){
      const members=lines.filter(line=>line.cancelledAt===null&&line.extensionGroupId===group.id);
      check(members.length>0,'延長グループの配分を確認してください。');
      const anchor=members.find(row=>row.menuId!=='nominationExtra');check(anchor,'延長時間の配分を確認してください。');
      for(const line of members)line.extensionGroupId=anchor.id;
    }
  }
  const child={id:deps.createId('ticket'),number:next.nextTicket++,tableIds,guests:action.guests,
    tableHistory:tableIds.map(tableId=>({tableId,attachedAt:now,releasedAt:null})),
    createdAt:source.createdAt,status:'open',endsAt:source.endsAt,lines:movedLines,discount:0,
    deposits:source.deposits.filter(row=>depositIds.has(row.id)),payments:[],settledAt:null,departedAt:null,
    serviceRate:source.serviceRate,calculationSettings:structuredClone(getTicketCalculationSettings(source)),...(source.calculationRuleId&&{calculationRuleId:source.calculationRuleId}),settlement:null,
    splitFrom:{ticketId:source.id,ticketNumber:source.number,at:now},
    ...(partial&&{sameTableCheckout:true}),
    ...(source.setStartedAt!==undefined&&{setStartedAt:source.setStartedAt}),
    ...(source.seatRecordedAt!==undefined&&{seatRecordedAt:source.seatRecordedAt}),
    ...(source.autoExtensionResumedAt!==undefined&&{autoExtensionResumedAt:source.autoExtensionResumedAt}),
    ...(isVisitAutoExtensionPaused(source)&&{autoExtensionPausedAt:source.autoExtensionPausedAt,autoExtensionPauseSource:source.autoExtensionPauseSource}),
  };
  if(!getLinkedTablesAutoExtensionEnabled(next,source.tableIds)&&getLinkedTablesAutoExtensionEnabled(next,tableIds))
    child.autoExtensionResumedAt=now;
  source.guests-=action.guests;
  if(source.admittedGuests!==undefined)source.admittedGuests=source.guests;
  source.lines=remainingLines;
  source.deposits=source.deposits.filter(row=>!depositIds.has(row.id));
  if(partial)allocateApprovedDiscount(source,child,now);
  next.tickets.push(child);
  const after=[deps.quote(source),deps.quote(child)];
  check(after.every(row=>row.deposit<=row.total),'配分した前受金が伝票の会計額を超えています。');
  ensureConserved([originalQuote],after);
  return {source,target:child,sourceQuote:after[0],targetQuote:after[1]};
}

function merge(next,source,target,action,now,deps) {
  baseTransferChecks(source);baseTransferChecks(target);
  check(source.endsAt===target.endsAt,'終了時刻が異なる伝票は先に時刻を確認してください。');
  check(JSON.stringify(getTicketCalculationSettings(source))===JSON.stringify(getTicketCalculationSettings(target)),'会計ルールが異なる伝票は統合できません。');
  check(isVisitAutoExtensionPaused(source)===isVisitAutoExtensionPaused(target)
    && getLinkedTablesAutoExtensionEnabled(next,source.tableIds)===getLinkedTablesAutoExtensionEnabled(next,target.tableIds)
    && (source.autoExtensionResumedAt??0)===(target.autoExtensionResumedAt??0),'自動延長の状態が異なる伝票は統合できません。');
  check(!source.floorBookingId&&!target.floorBookingId,'予約・待機受付から案内した伝票は統合できません。');
  check(!source.companionCustomerIds?.length&&!target.companionCustomerIds?.length,'同席者の登録を解除してから統合してください。');
  check((source.customerId==null||source.customerId===target.customerId)
    && (!source.customer||source.customer===target.customer),'統合元の顧客を確認してください。異なる代表顧客は統合できません。');
  check(source.guests+target.guests<=100,'合計人数は100名以内にしてください。');
  check(active(source).every(line=>line.category!=='延長'&&line.menuId!=='nominationExtra')
    && active(target).every(line=>line.category!=='延長'&&line.menuId!=='nominationExtra'),'延長を登録した伝票は統合できません。');
  const before=[deps.quote(source),deps.quote(target)];
  const tableIds=[...target.tableIds,...source.tableIds];
  check(new Set(tableIds).size===tableIds.length,'卓の重複を確認してください。');
  const originalTables=source.tableIds.slice();
  deps.recordTableAssignment(source,[],now);
  source.status='void';source.voidedAt=now;
  source.voidReason=('伝票統合：'+action.reason.trim()).slice(0,120);
  source.voidRestockedLineIds=[];
  source.mergedInto={ticketId:target.id,ticketNumber:target.number,at:now};
  if(source.checkoutRequestedAt!==undefined){
    target.checkoutRequestedAt=Math.min(target.checkoutRequestedAt??source.checkoutRequestedAt,source.checkoutRequestedAt);
    delete source.checkoutRequestedAt;
  }
  // Keep cancelled order history on the source. The live order IDs and physical
  // outflows are not rewritten, duplicated or reversed.
  const sourceLines=active(source);source.lines=source.lines.filter(line=>line.cancelledAt!==null);
  const sourceDeposits=source.deposits;source.deposits=[];
  check(sourceLines.every(line=>!target.lines.some(row=>row.id===line.id)),'明細IDが重複しています。');
  check(sourceDeposits.every(row=>!target.deposits.some(deposit=>deposit.id===row.id)),'前受金IDが重複しています。');
  target.guests+=source.guests;
  if(target.admittedGuests!==undefined||source.admittedGuests!==undefined)target.admittedGuests=target.guests;
  const accepted=deps.tableSet(tableIds,target.guests,target.id);
  deps.recordTableAssignment(target,accepted,now);target.tableIds=accepted;
  target.lines.push(...sourceLines);target.deposits.push(...sourceDeposits);
  target.createdAt=Math.min(source.createdAt,target.createdAt);
  source.tableIds=originalTables; // historical reference only; status is void
  const targetQuote=deps.quote(target);
  check(targetQuote.deposit<=targetQuote.total,'前受金が会計額を超えています。');
  ensureConserved(before,[targetQuote]);
  return {source,target,sourceQuote:deps.quote(source),targetQuote};
}

export function applyTicketTransfer(next,action,now,actor,deps,{preview=false}={}) {
  check(['admin','manager'].includes(actor.role),'伝票の分割・統合にはマネージャー以上の権限が必要です。');
  check(next.day.status==='open','最初に開店してください。');
  check(isValidTicketTransferCommand(action,{preview}),'伝票・金額・操作理由を確認してください。');
  const source=next.tickets.find(row=>row.id===action.ticketId);baseTransferChecks(source,action.type==='partialSettleTicket');
  if(action.type==='partialSettleTicket'&&source.discount)check(actor.role==='admin','承認済み値引きの配分は店舗管理者が操作してください。');
  const target=action.type==='mergeTicket'?next.tickets.find(row=>row.id===action.targetTicketId):null;
  const originalGuests=source.guests;
  if(action.type==='partialSettleTicket'&&!preview)check(action.expectedSourceGuests===originalGuests,'先行会計の人数が変わりました。確認画面を開き直してください。');
  const result=action.type==='mergeTicket'?merge(next,source,target,action,now,deps):split(next,source,action,now,deps);
  if(!preview)check(action.expectedSourceTotal===result.sourceQuote.total&&action.expectedTargetTotal===result.targetQuote.total,
    '分割・統合の金額が変わりました。確認画面を開き直してください。');
  if(action.type==='partialSettleTicket'){
    check(result.targetQuote.total>0,'先行会計の会計額が0円のため通常の会計をご利用ください。');
    if(!preview)check(action.expectedSourceGuests===originalGuests&&action.expectedSourceDue===result.sourceQuote.remaining&&action.expectedTargetDue===result.targetQuote.remaining,
      '先行会計の人数・未収額が変わりました。確認画面を開き直してください。');
    // Validate tender split after the order and historical advance allocation.
    // Additional card/QR surcharge is new revenue, not a split of old revenue.
    result.paymentPlan=deps.preparePartialPayment(result.target,action,{preview});
  }
  return result;
}

export function validSameTableCheckoutSnapshot(state) {
  try {
    const tickets=[...(state.tickets??[]),...(state.closedDays??[]).flatMap(day=>day.ticketSnapshots??[]),
      ...(state.cancelledSettlements??[]).map(row=>row.receipt)];
    const byId=new Map(tickets.map(row=>[row.id,row]));
    for(const ticket of tickets){
      if(ticket.sameTableCheckout===undefined)continue;
      const link=ticket.splitFrom,source=byId.get(link?.ticketId);
      if(ticket.sameTableCheckout!==true||!source||source.id===ticket.id||source.number!==link.ticketNumber||!Number.isSafeInteger(link.at)
        ||!['departed','cancelled'].includes(ticket.status)||!Array.isArray(ticket.tableHistory)||!ticket.tableHistory.length
        ||ticket.tableHistory.some(row=>row.attachedAt!==link.at||row.releasedAt!==link.at)||ticket.departedAt!==link.at)return false;
      if(ticket.status==='departed'&&(ticket.settledAt!==link.at||!validYen(ticket.settlement?.total)))return false;
      if(ticket.status==='cancelled'&&!(state.cancelledSettlements??[]).some(row=>row.ticketId===ticket.id&&row.mode==='actualRefund'&&row.receipt?.sameTableCheckout===true))return false;
    }
    return true;
  }catch{return false;}
}

// Exact yen allocations for a payment-method split without changing a receipt.
export function equalPaymentShares(total,people) {
  check(Number.isSafeInteger(total)&&total>=0&&Number.isInteger(people)&&people>=1&&people<=100,'金額と人数を確認してください。');
  const base=Math.floor(total/people),rest=total%people;
  return Array.from({length:people},(_,index)=>base+(index<rest?1:0));
}
