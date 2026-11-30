import {validIndividualCheckoutRequest,normalizeIndividualCheckout,checkoutAllocationRequest} from './individual-checkout.mjs';
// Manual reconciliation of external terminal results. This module never calls a payment provider.
const isReportDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
const tenderMethods=new Set(['cash','card','qr']);
const operators=new Set(['admin','manager','staff']);
const external=method=>method==='card'||method==='qr';
const assert=(ok,msg)=>{if(!ok)throw new Error(msg);};
const validText=(value,max)=>typeof value==='string'&&value.trim().length>0&&value.length<=max;
const validId=value=>validText(value,128);
const at=value=>Number.isSafeInteger(value)&&value>=0&&value<=8_640_000_000_000_000;
const money=value=>Number.isSafeInteger(value)&&value>=0&&value<=1_000_000_000_000;
const reason=value=>validText(value,120);
const actorOkay=actor=>actor&&validText(actor.id,256)&&validText(actor.label,320)&&operators.has(actor.role);
const who=actor=>({id:actor.id,label:actor.label,role:actor.role});
const reference=value=>typeof value==='string'?value.trim().toUpperCase():'';
const validReference=value=>typeof value==='string'&&/^[A-Z0-9][A-Z0-9._:/-]{0,79}$/.test(value);
const rowValid=row=>row&&tenderMethods.has(row.method)&&money(row.amount)&&row.amount>0&&row.amount<=100_000_000
  &&(row.brandId===undefined||external(row.method)&&validId(row.brandId))
  &&(row.waiveFee===undefined||external(row.method)&&row.waiveFee===true);
const canonicalPayment=row=>({method:row.method,amount:row.amount,...(row.brandId!==undefined&&{brandId:row.brandId}),...(row.waiveFee&&{waiveFee:true})});
const canonicalRows=rows=>rows.map(canonicalPayment);
const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export const terminalPaymentCommands=['saveTerminalPaymentControl','beginTerminalPlan','beginTerminalAttempt','resolveTerminalAttempt','reverseTerminalAttempt','abandonTerminalPlan'];
export const terminalCheckoutCommands=['beginTerminalPlan','beginTerminalAttempt','resolveTerminalAttempt','abandonTerminalPlan'];
export const terminalPaymentEnabled=state=>state.terminalPaymentControl?.enabled===true;
export const getTerminalPlan=(state,id)=>(state.terminalPaymentPlans??[]).find(row=>row.id===id);
export const openTerminalPlan=(state,ticketId)=>(state.terminalPaymentPlans??[]).find(row=>row.status==='open'&&row.ticketId===ticketId);
export const currentAttempt=(plan,index)=>plan.attempts.findLast(row=>row.rowIndex===index);
export const planPayments=plan=>plan.rows.map(row=>canonicalPayment(row.payment));
export const terminalPlanReady=plan=>Boolean(plan&&plan.status==='open'&&plan.rows.every((row,i)=>!external(row.payment.method)||currentAttempt(plan,i)?.status==='confirmed'));
export const terminalPlanAbandonable=plan=>Boolean(plan?.status==='open'&&plan.attempts.every(row=>['failed','reversed'].includes(row.status)));
const usedReference=(state,value)=>(state.terminalPaymentPlans??[]).some(plan=>plan.attempts.some(row=>row.reference===value||row.reversalReference===value));

export function validTerminalPaymentCommand(command){
  if(!command||!terminalPaymentCommands.includes(command.type))return false;
  if(command.type==='saveTerminalPaymentControl')return typeof command.enabled==='boolean'&&reason(command.reason);
  if(command.type==='beginTerminalPlan')return validId(command.ticketId)&&Array.isArray(command.payments)&&command.payments.length>=1&&command.payments.length<=10
    &&command.payments.every(rowValid)&&command.payments.some(row=>external(row.method))&&money(command.expectedCardFee)&&money(command.expectedDue)&&validIndividualCheckoutRequest(command.individualCheckout);
  if(!validId(command.planId))return false;
  if(command.type==='beginTerminalAttempt')return Number.isSafeInteger(command.rowIndex)&&command.rowIndex>=0&&command.rowIndex<10;
  if(command.type==='abandonTerminalPlan')return reason(command.reason);
  if(!validId(command.attemptId)||!reason(command.reason))return false;
  if(command.type==='reverseTerminalAttempt')return validReference(reference(command.reference));
  return ['confirmed','failed'].includes(command.result)&&(command.result==='confirmed'?validReference(reference(command.reference))
    :command.reference===undefined||command.reference===''||validReference(reference(command.reference)));
}
const paymentTerms=(state,payments,fees)=>{
  const breakdown=fees(state,payments);
  return {total:breakdown.total,rows:payments.map((payment,index)=>({payment:canonicalPayment(payment),fee:breakdown.fees[index],metadata:breakdown.metadata[index]}))};
};
const total=(rows,property)=>rows.reduce((sum,value)=>sum+property(value),0);
function validatePlanQuote(state,plan,{quote,fees}){
  const q=quote(state,plan.ticketId),fresh=paymentTerms(state,planPayments(plan),fees);
  assert(q.remaining===plan.due&&q.total===plan.quotedTotal&&fresh.total===plan.fee&&eq(fresh.rows,plan.rows),
    '伝票または決済加算条件が変わりました。端末結果を照合し、会計を再開してください。');
}
export function applyTerminalPaymentCommand(state,command,now,actor,deps){
  assert(validTerminalPaymentCommand(command),'端末決済の操作内容を確認してください。');
  assert(operators.has(actor.role),'会計の操作権限がありません。');
  if(command.type==='saveTerminalPaymentControl'){
    assert(actor.role==='admin','決済照合設定は店舗管理者が変更できます。');
    assert(!(state.terminalPaymentPlans??[]).some(row=>row.status==='open'),'確認中の端末決済がある間は設定を変更できません。');
    state.terminalPaymentControl={enabled:command.enabled};return;
  }
  assert(terminalPaymentEnabled(state),'端末決済の結果照合は店舗設定で有効にしてください。');
  assert(state.day.status==='open','営業中のみ端末決済を照合できます。');
  if(command.type==='beginTerminalPlan'){
    const ticket=state.tickets.find(row=>row.id===command.ticketId&&row.status==='open');
    assert(ticket&&!ticket.discountRequest&&!ticket.payments.length,'未会計で値引き承認待ちのない伝票を選択してください。');
    assert(!openTerminalPlan(state,ticket.id),'この伝票には既に端末決済確認が開始されています。');
    assert(!(state.terminalPaymentPlans??[]).some(row=>row.status==='consumed'&&row.ticketId===ticket.id),'確認済み端末決済の伝票です。');
    const payments=canonicalRows(command.payments),q=deps.quote(state,ticket.id),terms=paymentTerms(state,payments,deps.fees);
    assert(total(payments,row=>row.amount)===q.remaining&&command.expectedDue===q.remaining&&q.remaining>0,'会計金額が変わりました。支払内訳を確認してください。');
    assert(command.expectedCardFee===terms.total,'決済加算額が変わりました。金額を確認してください。');
    const individual=normalizeIndividualCheckout(command.individualCheckout,payments,q.remaining,ticket.guests);
    assert(deps.canWaive(actor.role)||!payments.some(row=>row.waiveFee),'決済加算を免除するにはマネージャー以上の権限が必要です。');
    assert((state.terminalPaymentPlans??[]).length<20000,'端末決済履歴の保存上限です。管理者に確認してください。');
    const pausedByPlan=ticket.autoExtensionPausedAt===undefined;
    deps.pause(state,ticket,{source:'checkout'},now,actor);
    (state.terminalPaymentPlans??=[]).push({id:deps.createId('terminal-plan'),ticketId:ticket.id,ticketNumber:ticket.number,date:state.day.date,
      status:'open',createdAt:now,createdBy:who(actor),pausedByPlan,due:q.remaining,quotedTotal:q.total,fee:terms.total,rows:terms.rows,attempts:[],...(individual&&{individualCheckout:individual})});
    return;
  }
  const plan=getTerminalPlan(state,command.planId);
  assert(plan?.status==='open'&&plan.date===state.day.date,'進行中の決済確認を選択してください。');
  const ticket=state.tickets.find(row=>row.id===plan.ticketId&&row.status==='open');
  assert(ticket,'使用中の伝票が見つかりません。');
  validatePlanQuote(state,plan,deps);
  if(command.type==='abandonTerminalPlan'){
    assert(terminalPlanAbandonable(plan),'確認中または決済成功の端末取引があります。結果照合・取消確認後に解除してください。');
    plan.status='abandoned';plan.completedAt=now;plan.completedBy=who(actor);plan.completionReason=command.reason.trim();
    if(plan.pausedByPlan)deps.resume(ticket,now,actor);
    return;
  }
  if(command.type==='beginTerminalAttempt'){
    const row=plan.rows[command.rowIndex],previous=currentAttempt(plan,command.rowIndex);
    assert(row&&external(row.payment.method),'端末決済の行を選択してください。');
    assert(!plan.attempts.some(item=>item.status==='pending'),'結果未確認の端末決済があります。結果を照合してから次に進んでください。');
    assert(!previous||['failed','reversed'].includes(previous.status),'この支払行は決済成功として確認済みです。');
    assert(plan.attempts.length<100,'端末操作履歴の上限です。管理者に確認してください。');
    plan.attempts.push({id:deps.createId('terminal-attempt'),rowIndex:command.rowIndex,status:'pending',startedAt:now,startedBy:who(actor)});return;
  }
  const attempt=plan.attempts.find(row=>row.id===command.attemptId);
  assert(attempt&&currentAttempt(plan,attempt.rowIndex)===attempt,'最新の端末操作を選択してください。');
  const ref=reference(command.reference);
  if(command.type==='resolveTerminalAttempt'){
    assert(attempt.status==='pending','この端末操作の結果は登録済みです。');
    assert(!ref||!usedReference(state,ref),'同じ取引参照番号は既に記録されています。端末明細を照合してください。');
    attempt.status=command.result;attempt.resolvedAt=now;attempt.resolvedBy=who(actor);attempt.reason=command.reason.trim();
    if(ref)attempt.reference=ref;
    return;
  }
  assert(actor.role==='admin','決済成功取消の確認には店舗管理者の権限が必要です。');
  assert(attempt.status==='confirmed'&&!plan.attempts.some(row=>row.status==='pending'),'別の端末操作が確認中、または決済成功の記録ではありません。');
  assert(ref&&!usedReference(state,ref),'取消確認の参照番号は既に記録済みです。');
  attempt.status='reversed';attempt.reversalReference=ref;attempt.reversedAt=now;attempt.reversedBy=who(actor);attempt.reversalReason=command.reason.trim();
}

export function consumeTerminalPaymentPlan(state,ticket,command,terms,now,actor,deps){
  const plan=openTerminalPlan(state,ticket.id);
  if(!plan){
    assert(!command.terminalPlanId,'端末確認の記録が変わりました。会計を開き直してください。');
    assert(!terminalPaymentEnabled(state)||!command.payments.some(row=>external(row.method)),'カード・QR決済は端末結果を確認してから会計してください。');
    return;
  }
  assert(command.terminalPlanId===plan.id&&terminalPlanReady(plan),'全ての端末決済成功を確認してから会計してください。');
  validatePlanQuote(state,plan,deps);
  assert(eq(canonicalRows(command.payments),planPayments(plan))&&terms.total===plan.fee,'端末確認した決済方法・金額と一致しません。');
  const individual=normalizeIndividualCheckout(command.individualCheckout,command.payments,plan.due,ticket.guests);
  assert(eq(individual,plan.individualCheckout),'端末確認した個別支払の割当と一致しません。');
  plan.status='consumed';plan.completedAt=now;plan.completedBy=who(actor);plan.completionReason='会計確定';
  ticket.terminalPlanId=plan.id;
}

function frozenTicket(ticket,q){return {status:ticket.status,tableIds:ticket.tableIds,guests:ticket.guests,endsAt:ticket.endsAt,
  customerId:ticket.customerId,companionCustomerIds:ticket.companionCustomerIds,discountRequest:ticket.discountRequest,discount:ticket.discount,
  deposits:ticket.deposits,calculationSettings:ticket.calculationSettings,serviceRate:ticket.serviceRate,
  lines:ticket.lines.map(({providedAt,kitchenStartedAt,kitchenReadyAt,kitchenStatus,kitchenEvents,...line})=>line),
  personalSalesAdjustments:ticket.personalSalesAdjustments,autoExtensionPausedAt:ticket.autoExtensionPausedAt,q};}
// Protect the frozen financial content even when a command changes several tickets (rotation, merge, guest order, etc.).
export function assertTerminalPlanLocks(before,after,action,deps){
  for(const original of (before.terminalPaymentPlans??[]).filter(row=>row.status==='open')){
    const plan=getTerminalPlan(after,original.id);
    assert(plan,'確認中の端末決済を削除できません。');
    if(plan.status==='consumed'&&action.type==='settle'&&action.terminalPlanId===plan.id)continue;
    if(plan.status==='abandoned'&&action.type==='abandonTerminalPlan'&&action.planId===plan.id)continue;
    assert(plan.status==='open'&&terminalPaymentEnabled(after),'端末決済を照合してから操作してください。');
    const previous=before.tickets.find(row=>row.id===original.ticketId),next=after.tickets.find(row=>row.id===original.ticketId);
    assert(previous&&next&&eq(frozenTicket(previous,deps.quote(before,previous.id)),frozenTicket(next,deps.quote(after,next.id))),
      '端末決済確認中の伝票です。結果を照合・解除してから注文・延長・値引き・伝票変更を行ってください。');
    validatePlanQuote(after,plan,deps);
  }
}
export function guardTerminalDeposit(state,ticket,command){
  if(!terminalPaymentEnabled(state))return;
  const saved=ticket.deposits.find(row=>row.id===command.depositId);
  assert(!external(command.method)&&!external(saved?.method),'端末結果照合を有効にした店舗の前受金は現金のみです。カード・QRは会計時に記録してください。');
}

export function validTerminalPaymentSnapshot(state,deps){
  try{
    if(state.terminalPaymentControl!==undefined&&(!state.terminalPaymentControl||typeof state.terminalPaymentControl.enabled!=='boolean'))return false;
    const plans=state.terminalPaymentPlans===undefined?[]:state.terminalPaymentPlans;
    if(!Array.isArray(plans)||plans.length>20000)return false;
    const ids=new Set(),refs=new Set(),openTickets=new Set(),consumedTickets=new Set();
    const tickets=[...(state.tickets??[]),...(state.closedDays??[]).flatMap(day=>day.ticketSnapshots??[]),...(state.cancelledSettlements??[]).map(row=>row.receipt)];
    const recordRef=value=>!value||validReference(value)&&!refs.has(value)&&(refs.add(value),true);
    const addId=value=>validId(value)&&!ids.has(value)&&(ids.add(value),true);
    for(const plan of plans){
      if(!plan||!addId(plan.id)||!validId(plan.ticketId)||!Number.isSafeInteger(plan.ticketNumber)||plan.ticketNumber<1||!isReportDate(plan.date)
        ||!['open','consumed','abandoned'].includes(plan.status)||!at(plan.createdAt)||!actorOkay(plan.createdBy)||typeof plan.pausedByPlan!=='boolean'
        ||!money(plan.due)||plan.due<=0||!money(plan.quotedTotal)||plan.quotedTotal<plan.due||!money(plan.fee)||!Array.isArray(plan.rows)||!plan.rows.length||plan.rows.length>10
        ||!plan.rows.some(row=>external(row?.payment?.method))||!plan.rows.every(row=>row&&rowValid(row.payment)&&money(row.fee)&&row.metadata&&Number.isInteger(row.metadata.rate)&&row.metadata.rate>=0&&row.metadata.rate<=10000)
        ||total(plan.rows,row=>row.payment.amount)!==plan.due||total(plan.rows,row=>row.fee)!==plan.fee||!Array.isArray(plan.attempts)||plan.attempts.length>100)return false;
      if(plan.individualCheckout!==undefined)normalizeIndividualCheckout(plan.individualCheckout,planPayments(plan),plan.due,plan.individualCheckout.shares?.length);
      const current=new Map();let pending=0;
      for(const attempt of plan.attempts){
        if(!attempt||!addId(attempt.id)||!Number.isSafeInteger(attempt.rowIndex)||!external(plan.rows[attempt.rowIndex]?.payment?.method)||!at(attempt.startedAt)
          ||attempt.startedAt<plan.createdAt||!actorOkay(attempt.startedBy)||!['pending','confirmed','failed','reversed'].includes(attempt.status))return false;
        const previous=current.get(attempt.rowIndex);
        if(previous&&(!['failed','reversed'].includes(previous.status)||attempt.startedAt<(previous.reversedAt??previous.resolvedAt)))return false;
        current.set(attempt.rowIndex,attempt);
        if(attempt.status==='pending'){pending++;if(attempt.resolvedAt!==undefined||attempt.reference!==undefined||attempt.reversedAt!==undefined)return false;continue;}
        if(!at(attempt.resolvedAt)||attempt.resolvedAt<attempt.startedAt||!actorOkay(attempt.resolvedBy)||!reason(attempt.reason)||!recordRef(attempt.reference)
          ||attempt.status!=='failed'&&!attempt.reference)return false;
        if(attempt.status==='reversed'){
          if(!attempt.reversalReference||!recordRef(attempt.reversalReference)||!at(attempt.reversedAt)||attempt.reversedAt<attempt.resolvedAt||attempt.reversedBy?.role!=='admin'||!actorOkay(attempt.reversedBy)||!reason(attempt.reversalReason))return false;
        }else if(attempt.reversalReference!==undefined||attempt.reversedAt!==undefined)return false;
      }
      if(pending>1)return false;
      if(plan.status==='open'){
        const ticket=state.tickets.find(row=>row.id===plan.ticketId&&row.status==='open'&&row.number===plan.ticketNumber);
        if(!terminalPaymentEnabled(state)||!ticket||state.day.status!=='open'||plan.date!==state.day.date||ticket.autoExtensionPausedAt===undefined||openTickets.has(plan.ticketId)||plan.completedAt!==undefined)return false;
        if(plan.individualCheckout!==undefined)normalizeIndividualCheckout(plan.individualCheckout,planPayments(plan),plan.due,ticket.guests);
        openTickets.add(plan.ticketId);validatePlanQuote(state,plan,deps);
      }else{
        if(pending||!at(plan.completedAt)||plan.completedAt<plan.createdAt||!actorOkay(plan.completedBy)||!reason(plan.completionReason)
          ||plan.attempts.some(row=>(row.reversedAt??row.resolvedAt)>plan.completedAt))return false;
        if(plan.status==='abandoned'&&plan.attempts.some(row=>row.status==='confirmed'))return false;
        if(plan.status==='consumed'){
          if(consumedTickets.has(plan.ticketId)||!plan.rows.every((row,i)=>!external(row.payment.method)||current.get(i)?.status==='confirmed'))return false;
          consumedTickets.add(plan.ticketId);
          const ticket=tickets.find(row=>row?.id===plan.ticketId&&row.terminalPlanId===plan.id&&['paid','departed'].includes(row.status)&&row.number===plan.ticketNumber&&row.settledAt===plan.completedAt);
          if(!ticket||!eq(checkoutAllocationRequest(ticket.individualCheckout),plan.individualCheckout))return false;
          // Original receipt amounts are retained independently of later actual partial refunds.
          const original=(state.partialRefunds??[]).filter(row=>row.ticketId===ticket.id).at(-1)?.original??ticket;
          if(original.settlement?.total!==plan.quotedTotal+plan.fee)return false;
          for(const method of tenderMethods){
            if(total(plan.rows.filter(row=>row.payment.method===method),row=>row.payment.amount+row.fee)!==total((original.payments??[]).filter(row=>row.method===method),row=>row.amount))return false;
          }
        }
      }
    }
    if([...openTickets].some(id=>consumedTickets.has(id)))return false;
    for(const ticket of tickets)if(ticket?.terminalPlanId!==undefined&&(ticket.status==='open'||!plans.some(plan=>plan.id===ticket.terminalPlanId&&plan.ticketId===ticket.id&&plan.status==='consumed')))return false;
    return true;
  }catch{return false;}
}
export function sanitizeImportedTerminalPayments(state){
  for(const plan of state.terminalPaymentPlans??[]){
    for(const row of [plan,...plan.attempts])for(const key of ['createdBy','completedBy','startedBy','resolvedBy','reversedBy'])if(row[key])row[key]={id:'imported-browser',label:'ブラウザー移行記録',role:row[key].role};
  }
}
export function projectTerminalPayments(state,role,canCheckout,actorUid){
  if(role==='admin')return;
  if(!canCheckout){delete state.terminalPaymentPlans;return;}
  if(state.terminalPaymentPlans===undefined)return;
  state.terminalPaymentPlans=(state.terminalPaymentPlans??[]).filter(plan=>plan.date===state.day.date&&plan.status==='open');
  for(const plan of state.terminalPaymentPlans)for(const row of [plan,...plan.attempts])for(const key of ['createdBy','completedBy','startedBy','resolvedBy','reversedBy'])if(row[key]?.id!==actorUid&&row[key])delete row[key].id;
}
