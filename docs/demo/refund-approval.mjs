// Independent, store-local dual authorization for refund/cancellation records.
// A request is never an external payment instruction or a cash movement.
import {validRefundTenderSelection,refundTenderAllocation,planAdvancePartialRefund,orderedRefundRows,orderedTenderRefundRows,planDepositRefundRows,validTenderRefundRequest,originalFeeRefundPolicy,paymentPrincipal,validRefundPaymentRows,reductionTenderTotals} from './partial-refund.mjs';
export const refundApprovalCommands=['enableRefundApproval','requestRefundApproval','reviewRefundApproval','executeRefundApproval'];
export const protectedRefundCommands=['cancelSettlement','refundSettledLine'];
export const refundApprovalLifetime=20*60*1000;
const rowLimit=2000,quoteLimit=100_000;
const check=(ok,message)=>{if(!ok)throw new Error(message);};
const record=value=>value&&typeof value==='object'&&!Array.isArray(value);
const exact=(value,keys)=>record(value)&&Object.keys(value).every(key=>keys.includes(key));
const text=(value,limit)=>typeof value==='string'&&value.trim().length>0&&value.length<=limit;
const id=value=>text(value,256);
const money=value=>Number.isSafeInteger(value)&&value>=0;
const refundQty=value=>Number.isSafeInteger(value)&&value>0&&value<=100;
const validRefundQuantity=action=>action.refundQuantity===undefined?action.expectedQuantity===undefined:
  refundQty(action.refundQuantity)&&refundQty(action.expectedQuantity)&&action.refundQuantity<=action.expectedQuantity;
const date=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
const actorRecord=actor=>({id:actor.id,label:actor.label,role:actor.role});
const validActor=actor=>exact(actor,['id','label','role'])&&id(actor.id)&&text(actor.label,320)&&actor.role==='admin';
const modes=['accountingCorrection','actualRefund'];
const methods=['cash','card','qr'];
export const refundApprovalEnabled=state=>state.refundApproval?.enabled===true;
export const refundApprovalEntry=(state,approvalId)=>(state.refundApproval?.entries??[]).find(entry=>entry.id===approvalId);
export const needsRefundApproval=action=>protectedRefundCommands.includes(action?.type);
export const isActualRefund=action=>action?.type==='refundSettledLine'||action?.mode==='actualRefund';
export const rawApprovalStatus=entry=>({requested:'pending',approved:'approved',rejected:'rejected',withdrawn:'withdrawn',expired:'expired',executed:'executed',invalidated:'invalidated'})[entry?.history?.at(-1)?.type]??'unknown';
export function approvalStatus(entry,now=Date.now()){
  const status=rawApprovalStatus(entry);return ['pending','approved'].includes(status)&&now>=entry.expiresAt?'expired':status;
}
export function activeRefundApprovals(state,now=Date.now()){
  return (state.refundApproval?.entries??[]).filter(row=>['pending','approved'].includes(approvalStatus(row,now)));
}
export function guardApprovedRefundChanges(state,action,now=Date.now()){
  if(!['close','correctSettledContents','correctSettledTicketPayments'].includes(action.type))return;
  const live=activeRefundApprovals(state,now);
  if(action.type==='close'&&live.some(row=>isActualRefund(row.command)))throw new Error('未処理の実返金承認があります。閉店前に確定・取下げ・却下または期限切れを確認してください。');
  if(['correctSettledContents','correctSettledTicketPayments'].includes(action.type)&&live.some(row=>row.command.ticketId===action.ticketId&&approvalStatus(row,now)==='approved'))
    throw new Error('この伝票には承認済みの返金依頼があります。訂正の前に依頼を処理してください。');
}
export const approvalStatusLabel=status=>({pending:'承認待ち',approved:'承認済み・未記録',rejected:'却下',withdrawn:'取下げ',expired:'期限切れ',executed:'記録済み',invalidated:'移行で失効'})[status]??'不明';
export const refundApprovalLabel=action=>action.type==='disableRefundApproval'?'二者承認を無効にする':action.type==='refundSettledLine'?'部分返金':action.mode==='actualRefund'?'全額実返金':'帳簿上の会計取消';
export function validApprovalRefundAction(action){
  if(!record(action)||!text(action.reason,120))return false;
  if(action.type==='disableRefundApproval')return exact(action,['type','reason']);
  const base=['type','ticketId','expectedRevision','expectedPaymentsCorrectedAt','reason'];
  if(!id(action.ticketId)||!money(action.expectedRevision)||!money(action.expectedPaymentsCorrectedAt))return false;
  if(action.type==='cancelSettlement')return exact(action,[...base,'mode'])&&modes.includes(action.mode);
  if(action.type==='refundSettledLine')return exact(action,[...base,'lineId','method','expectedAmount','expectedTotal','refundQuantity','expectedQuantity','refundPayments','refundRows','expectedBaseAmount','expectedFeeAmount','feePolicy','refundDepositId','refundTenderRows'])&&validRefundQuantity(action)&&id(action.lineId)&&validRefundTenderSelection(action)
    &&money(action.expectedAmount)&&action.expectedAmount>0&&money(action.expectedTotal)&&action.expectedTotal>0;
  return false;
}
export function validRefundApprovalCommand(command){
  if(!record(command)||!refundApprovalCommands.includes(command.type))return false;
  if(command.type==='enableRefundApproval')return exact(command,['type','reason'])&&text(command.reason,120);
  if(command.type==='requestRefundApproval')return exact(command,['type','refundAction'])&&validApprovalRefundAction(command.refundAction);
  if(command.type==='reviewRefundApproval')return exact(command,['type','approvalId','decision','reason'])&&id(command.approvalId)&&['approve','reject','withdraw','expire'].includes(command.decision)&&text(command.reason,120);
  return exact(command,['type','approvalId','reason','confirmExternal'])&&id(command.approvalId)&&text(command.reason,120)&&typeof command.confirmExternal==='boolean';
}
export function orderedRefundAction(action){
  check(validApprovalRefundAction(action),'承認依頼の返金内容を確認してください。');
  if(action.type==='disableRefundApproval')return {type:action.type,reason:action.reason.trim()};
  const base={type:action.type,ticketId:action.ticketId,expectedRevision:action.expectedRevision,expectedPaymentsCorrectedAt:action.expectedPaymentsCorrectedAt,reason:action.reason.trim()};
  return action.type==='cancelSettlement'?{...base,mode:action.mode}:{...base,lineId:action.lineId,method:action.method,expectedAmount:action.expectedAmount,expectedTotal:action.expectedTotal,...(action.refundQuantity!==undefined&&{refundQuantity:action.refundQuantity,expectedQuantity:action.expectedQuantity}),...(action.method==='advance'&&{refundDepositId:action.refundDepositId}),...(action.method==='mixed'&&{refundPayments:refundTenderAllocation('mixed',action.expectedAmount,action.refundPayments)}),...(action.method==='rows'&&{refundRows:orderedRefundRows(action.refundRows),expectedBaseAmount:action.expectedBaseAmount,expectedFeeAmount:action.expectedFeeAmount,feePolicy:action.feePolicy}),...(action.method==='tenderRows'&&{refundTenderRows:orderedTenderRefundRows(action.refundTenderRows),expectedBaseAmount:action.expectedBaseAmount,expectedFeeAmount:action.expectedFeeAmount,feePolicy:action.feePolicy})};
}
function addEvent(entry,type,now,actor,reason,resultId){
  check(money(now)&&now>=entry.history.at(-1).at,'操作日時を確認してください。');
  entry.history.push({type,at:now,actor:actorRecord(actor),reason:reason.trim(),...(resultId&&{resultId})});
}
function liveRequest(state,command,now,actor){
  const entry=refundApprovalEntry(state,command.approvalId);
  check(entry,'承認依頼が見つかりません。');
  return entry;
}
function sameQuote(state,entry,now,actor,preview){
  const snapshot=preview(state,entry.command,now,actor);
  check(JSON.stringify(snapshot)===JSON.stringify(entry.snapshot),'会計・返金内容が変更されました。外部で返金を行わず、依頼を取り下げて最新の伝票から再申請してください。');
}
export function applyRefundApproval(state,command,now,actor,{createId,preview,execute}){
  check(actor.role==='admin'&&validActor(actorRecord(actor)),'二者承認は店舗管理者のみ操作できます。');
  check(validRefundApprovalCommand(command)&&money(now),'承認依頼・理由を確認してください。');
  if(command.type==='enableRefundApproval'){
    check(!refundApprovalEnabled(state),'二者承認は既に有効です。');
    const book=state.refundApproval??={enabled:false,settings:[],entries:[]};
    check(book.settings.length<rowLimit,'承認設定の保存上限です。');
    check(!book.settings.length||now>=book.settings.at(-1).at,'操作日時を確認してください。');
    book.enabled=true;book.settings.push({enabled:true,at:now,actor:actorRecord(actor),reason:command.reason.trim()});return;
  }
  check(refundApprovalEnabled(state),'先に二者承認を有効にしてください。');
  const book=state.refundApproval;
  if(command.type==='requestRefundApproval'){
    const action=orderedRefundAction(command.refundAction);
    check(book.entries.length<rowLimit,'承認依頼の保存上限です。履歴を保護するため新規依頼を停止しました。');
    const active=activeRefundApprovals(state,now);
    if(action.type==='disableRefundApproval')check(!active.length,'承認待ち・承認済みの依頼をすべて処理してから設定変更を申請してください。');
    else check(!active.some(row=>row.command.type==='disableRefundApproval'||row.command.ticketId===action.ticketId),'対象伝票または設定変更の未処理依頼があります。');
    const snapshot=preview(state,action,now,actor);
    check(validQuote(snapshot,action)&&JSON.stringify(snapshot).length<=quoteLimit,'承認内容が保存範囲を超えています。');
    const entry={id:createId('refund-approval'),command:action,snapshot,expiresAt:now+refundApprovalLifetime,history:[{type:'requested',at:now,actor:actorRecord(actor),reason:action.reason}]};
    book.entries.unshift(entry);return;
  }
  const entry=liveRequest(state,command,now,actor),requester=entry.history[0].actor;
  const status=rawApprovalStatus(entry);
  if(command.type==='reviewRefundApproval'){
    check(['pending','approved'].includes(status),'すでに処理済みの承認依頼です。');
    if(command.decision==='expire'){
      check(now>=entry.expiresAt,'有効期限前の依頼を失効できません。');addEvent(entry,'expired',now,actor,command.reason);return;
    }
    check(now<entry.expiresAt,'承認依頼の有効期限が切れています。');
    if(command.decision==='withdraw'){
      check(actor.id===requester.id,'依頼を取り下げられるのは申請者本人です。');addEvent(entry,'withdrawn',now,actor,command.reason);return;
    }
    check(actor.id!==requester.id,'申請者と異なる店舗管理者が審査してください。');
    if(command.decision==='reject'){addEvent(entry,'rejected',now,actor,command.reason);return;}
    check(status==='pending','この依頼は既に承認済みです。');
    sameQuote(state,entry,now,actor,preview);addEvent(entry,'approved',now,actor,command.reason);return;
  }
  check(status==='approved'&&now<entry.expiresAt,'有効期限内の承認済みの依頼を選択してください。');
  check(!isActualRefund(entry.command)||command.confirmExternal,'実返金の資金移動を確認してから記録してください。この操作は返金を実行しません。');
  if(entry.command.type==='disableRefundApproval'){
    check(!activeRefundApprovals(state,now).some(row=>row.id!==entry.id),'未処理の返金承認依頼があるため設定を変更できません。');
    sameQuote(state,entry,now,actor,preview);check(book.settings.length<rowLimit&&(now>=book.settings.at(-1).at),'設定履歴を確認してください。');
    book.enabled=false;book.settings.push({enabled:false,at:now,actor:actorRecord(actor),reason:command.reason.trim(),requestId:entry.id});addEvent(entry,'executed',now,actor,command.reason);return;
  }
  sameQuote(state,entry,now,actor,preview);
  const resultId=execute(state,entry.command,now,actor);
  check(id(resultId),'返金記録を確認してください。');addEvent(entry,'executed',now,actor,command.reason,resultId);
}
// The immutable quote is generated by the same business reducer used to execute. It contains
// the entire relevant frozen financial values and planned stock/carry-forward deltas, not customer information.
function validRowApprovalQuote(quote,action){
  const allocation=quote.additional.paymentAllocation,reductions=quote.additional.paymentReductions,evidence=quote.additional.paymentTerminalEvidence;
  if(!exact(allocation,['feePolicy','rows','baseAmount','feeAmount'])||allocation.feePolicy!==action.feePolicy
    ||allocation.baseAmount!==action.expectedBaseAmount||allocation.feeAmount!==action.expectedFeeAmount
    ||JSON.stringify(allocation.rows)!==JSON.stringify(orderedRefundRows(action.refundRows))
    ||!validRefundPaymentRows(quote.before.payments)||!validRefundPaymentRows(quote.after.payments)
    ||!Array.isArray(reductions)||((quote.before.cardFee??0)-(quote.after.cardFee??0))!==action.expectedFeeAmount)return false;
  const before=quote.before.payments,after=quote.after.payments,requested=new Map(action.refundRows.map(row=>[row.paymentId,row.baseAmount]));
  if(before.reduce((sum,row)=>sum+(row.cardFee??0),0)!==(quote.before.cardFee??0)
    ||after.reduce((sum,row)=>sum+(row.cardFee??0),0)!==(quote.after.cardFee??0))return false;
  if(after.some(row=>!before.some(old=>old.id===row.id))||action.refundRows.some(row=>!before.some(old=>old.id===row.paymentId)))return false;
  const expected=[];
  for(const previous of before){
    const next=after.find(row=>row.id===previous.id),baseAmount=requested.get(previous.id)??0;
    if(!baseAmount){if(JSON.stringify(previous)!==JSON.stringify(next))return false;continue;}
    if(next){const metadata=({amount,baseAmount,cardFee,...rest})=>rest;if(JSON.stringify(metadata(previous))!==JSON.stringify(metadata(next)))return false;}
    if(paymentPrincipal(previous)-(next?paymentPrincipal(next):0)!==baseAmount)return false;
    const feeAmount=(previous.cardFee??0)-(next?.cardFee??0),amount=previous.amount-(next?.amount??0);
    if(!money(feeAmount)||amount!==baseAmount+feeAmount)return false;
    expected.push({paymentId:previous.id,method:previous.method,amount,baseAmount,feeAmount});
  }
  if(JSON.stringify(expected)!==JSON.stringify(reductions)||JSON.stringify(reductionTenderTotals(expected))!==JSON.stringify(quote.refundPayments))return false;
  if(evidence!==undefined&&(!Array.isArray(evidence)||evidence.length>10||new Set(evidence.map(row=>row?.paymentId)).size!==evidence.length
    ||evidence.some(row=>!exact(row,['paymentId','planId','rowIndex','attemptId','reference'])||!requested.has(row.paymentId)||!id(row.planId)||!money(row.rowIndex)||row.rowIndex>=10||!id(row.attemptId)||!text(row.reference,120))))return false;
  return true;
}
function validTenderApprovalQuote(quote,action){
  try {
    const {tenderAllocation,paymentAllocation,paymentReductions,depositReductions,paymentTerminalEvidence:evidence}=quote.additional;
    if(!exact(tenderAllocation,['feePolicy','rows','baseAmount','feeAmount'])||tenderAllocation.feePolicy!==action.feePolicy||tenderAllocation.baseAmount!==action.expectedBaseAmount||tenderAllocation.feeAmount!==action.expectedFeeAmount
      ||JSON.stringify(tenderAllocation.rows)!==JSON.stringify(orderedTenderRefundRows(action.refundTenderRows))||!validTenderRefundRequest(tenderAllocation.rows,tenderAllocation.baseAmount)
      ||!validRefundPaymentRows(quote.before.payments)||!validRefundPaymentRows(quote.after.payments))return false;
    const depositPlan=planDepositRefundRows(quote.before.deposits,tenderAllocation.rows.filter(row=>row.kind==='deposit').map(row=>({depositId:row.id,baseAmount:row.baseAmount})));
    if(JSON.stringify(depositPlan.after)!==JSON.stringify(quote.after.deposits)||JSON.stringify(depositPlan.reductions)!==JSON.stringify(depositReductions))return false;
    const paymentRows=tenderAllocation.rows.filter(row=>row.kind==='payment').map(row=>({paymentId:row.id,baseAmount:row.baseAmount}));
    const requested=new Map(paymentRows.map(row=>[row.paymentId,row.baseAmount])),before=quote.before.payments,after=quote.after.payments,expected=[];
    if(after.some(row=>!before.some(old=>old.id===row.id))||paymentRows.some(row=>!before.some(old=>old.id===row.paymentId)))return false;
    for(const previous of before){
      const next=after.find(row=>row.id===previous.id),baseAmount=requested.get(previous.id)??0;
      if(!baseAmount){if(JSON.stringify(previous)!==JSON.stringify(next))return false;continue;}
      const metadata=({amount,baseAmount,cardFee,...rest})=>rest;
      if(next&&JSON.stringify(metadata(previous))!==JSON.stringify(metadata(next)))return false;
      if(paymentPrincipal(previous)-(next?paymentPrincipal(next):0)!==baseAmount)return false;
      const feeAmount=(previous.cardFee??0)-(next?.cardFee??0),amount=previous.amount-(next?.amount??0);
      if(!money(feeAmount)||amount!==baseAmount+feeAmount)return false;
      expected.push({paymentId:previous.id,method:previous.method,amount,baseAmount,feeAmount});
    }
    const paymentBase=expected.reduce((sum,row)=>sum+row.baseAmount,0),paymentFees=expected.reduce((sum,row)=>sum+row.feeAmount,0),fee=paymentFees+depositPlan.reductions.reduce((sum,row)=>sum+row.feeAmount,0);
    if(JSON.stringify(paymentReductions)!==JSON.stringify(expected)||!exact(paymentAllocation,['feePolicy','rows','baseAmount','feeAmount'])||paymentAllocation.feePolicy!==originalFeeRefundPolicy
      ||paymentAllocation.baseAmount!==paymentBase||paymentAllocation.feeAmount!==paymentFees||JSON.stringify(paymentAllocation.rows)!==JSON.stringify(orderedRefundRows(paymentRows))
      ||fee!==action.expectedFeeAmount||quote.before.cardFee-quote.after.cardFee!==fee||JSON.stringify(reductionTenderTotals([...expected,...depositPlan.reductions]))!==JSON.stringify(quote.refundPayments))return false;
    for(const row of [quote.before,quote.after])if(row.payments.reduce((sum,r)=>sum+(r.cardFee??0),0)+row.deposits.reduce((sum,r)=>sum+(r.cardFee??0),0)!==row.cardFee)return false;
    if(evidence!==undefined&&(!Array.isArray(evidence)||evidence.length>10||new Set(evidence.map(row=>row?.paymentId)).size!==evidence.length
      ||evidence.some(row=>!exact(row,['paymentId','planId','rowIndex','attemptId','reference'])||!requested.has(row.paymentId)||!id(row.planId)||!money(row.rowIndex)||row.rowIndex>=10||!id(row.attemptId)||!text(row.reference,120))))return false;
    return true;
  }catch{return false;}
}
function validQuote(quote,action){
  if(action.type==='disableRefundApproval')return exact(quote,['policyEnabled'])&&quote.policyEnabled===true;
  if(!exact(quote,['ticketId','ticketNumber','sourceDate','currentDate','dayStatus','businessDate','revision','paymentRevision','before','after','refundPayments','line','stockReturns','additional'])
    ||quote.ticketId!==action.ticketId||!money(quote.ticketNumber)||quote.ticketNumber===0||!date(quote.sourceDate)||!date(quote.currentDate)||!date(quote.businessDate)
    ||!['open','closed'].includes(quote.dayStatus)||quote.revision!==action.expectedRevision||quote.paymentRevision!==action.expectedPaymentsCorrectedAt
    ||!validFinancial(quote.before)||!(quote.after===null||validFinancial(quote.after))||!exact(quote.refundPayments,methods)||!methods.every(method=>money(quote.refundPayments[method]))
    ||!Array.isArray(quote.stockReturns)||quote.stockReturns.length>2000||quote.stockReturns.some(row=>!exact(row,['stockId','lineId','quantity','unitCost','valueChange'])||!id(row.stockId)||!id(row.lineId)||!Number.isFinite(row.quantity)||row.quantity<=0||!Number.isFinite(row.unitCost)||row.unitCost<0||!Number.isFinite(row.valueChange)||row.valueChange<0)
    ||!record(quote.additional))return false;
  if(action.type==='refundSettledLine')return record(quote.line)&&quote.line.id===action.lineId&&text(quote.line.name,500)&&money(quote.line.quantity)&&quote.line.quantity>0
    &&(action.refundQuantity===undefined?exact(quote.line,['id','name','quantity']):exact(quote.line,['id','name','quantity','refundQuantity','remainingQuantity'])&&quote.line.quantity===action.expectedQuantity&&quote.line.refundQuantity===action.refundQuantity&&quote.line.remainingQuantity===action.expectedQuantity-action.refundQuantity)&&quote.after?.total===action.expectedTotal&&quote.before.total-quote.after.total===action.expectedAmount&&(action.method==='tenderRows'?validTenderApprovalQuote(quote,action):(action.method==='advance'?validAdvanceApprovalQuote(quote,action):JSON.stringify(quote.before.deposits)===JSON.stringify(quote.after.deposits))&&(action.method==='rows'?validRowApprovalQuote(quote,action):methods.every(method=>quote.refundPayments[method]===refundTenderAllocation(action.method,action.expectedAmount,action.refundPayments)[method])));
  return quote.line===null&&quote.after===null&&(isActualRefund(action)?methods.some(method=>quote.refundPayments[method]>0):methods.every(method=>quote.refundPayments[method]===0));
}
function validAdvanceApprovalQuote(quote,action){try{return !quote.before.payments.length&&!quote.after.payments.length&&!quote.before.cardFee&&!quote.after.cardFee&&JSON.stringify(planAdvancePartialRefund(quote.before.deposits,action.refundDepositId,action.expectedAmount).after)===JSON.stringify(quote.after.deposits);}catch{return false;}}
function validFinancial(value){return record(value)&&money(value.total)&&Array.isArray(value.payments)&&Array.isArray(value.deposits)&&Array.isArray(value.taxBreakdown)&&Array.isArray(value.commission);}
export function validRefundApprovalSnapshot(state){
  try{
    if(state.refundApproval===undefined)return true;
    const book=state.refundApproval;
    if(!exact(book,['enabled','settings','entries'])||typeof book.enabled!=='boolean'||!Array.isArray(book.settings)||!book.settings.length||book.settings.length>rowLimit||!Array.isArray(book.entries)||book.entries.length>rowLimit)return false;
    const ids=new Set(),resultIds=new Set();
    for(const entry of book.entries){
      if(!exact(entry,['id','command','snapshot','expiresAt','history'])||!id(entry.id)||ids.has(entry.id)||!validApprovalRefundAction(entry.command)||!validQuote(entry.snapshot,entry.command)||JSON.stringify(entry.snapshot).length>quoteLimit||!money(entry.expiresAt)||!Array.isArray(entry.history)||entry.history.length<1||entry.history.length>3)return false;
      ids.add(entry.id);
      let status='new',requester=null,prior=-1;
      for(const event of entry.history){
        if(!exact(event,['type','at','actor','reason','resultId'])||!money(event.at)||event.at<prior||!validActor(event.actor)||!text(event.reason,120))return false;
        if(event.type==='requested'&&status==='new'&&entry.expiresAt===event.at+refundApprovalLifetime&&event.reason===entry.command.reason){status='pending';requester=event.actor.id;}
        else if(event.type==='approved'&&status==='pending'&&event.at<entry.expiresAt&&event.actor.id!==requester)status='approved';
        else if(event.type==='rejected'&&['pending','approved'].includes(status)&&event.at<entry.expiresAt&&event.actor.id!==requester)status='rejected';
        else if(event.type==='withdrawn'&&['pending','approved'].includes(status)&&event.at<entry.expiresAt&&event.actor.id===requester)status='withdrawn';
        else if(event.type==='expired'&&['pending','approved'].includes(status)&&event.at>=entry.expiresAt)status='expired';
        else if(event.type==='invalidated'&&['pending','approved'].includes(status)&&event.actor.id==='imported-browser')status='invalidated';
        else if(event.type==='executed'&&status==='approved'&&event.at<entry.expiresAt){
          const action=entry.command;
          if(action.type!=='disableRefundApproval'){
            const ledger=action.type==='refundSettledLine'?state.partialRefunds:state.cancelledSettlements;
            const result=(ledger??[]).find(row=>row.id===event.resultId);
            if(!id(event.resultId)||resultIds.has(event.resultId)||!result||result.ticketId!==action.ticketId||result.at!==event.at||result.reason!==action.reason||result.date!==entry.snapshot.sourceDate|| (action.type==='cancelSettlement'&&result.mode!==action.mode)||(action.type==='refundSettledLine'&&(result.method!==action.method||result.lineId!==action.lineId)))return false;
            if(action.type==='refundSettledLine'&&(result.original?.settlement?.total!==entry.snapshot.before.total||result.result?.settlement?.total!==entry.snapshot.after.total
              ||JSON.stringify(result.original.deposits)!==JSON.stringify(entry.snapshot.before.deposits)||JSON.stringify(result.result.deposits)!==JSON.stringify(entry.snapshot.after.deposits)
              ||(action.refundQuantity!==undefined&&(result.quantityChange?.before?.quantity!==action.expectedQuantity||result.quantityChange.refundQuantity!==action.refundQuantity||result.quantityChange.remainingQuantity!==entry.snapshot.line.remainingQuantity))
              ||(action.refundQuantity===undefined&&result.quantityChange&&result.quantityChange.remainingQuantity!==0)
              ||(['mixed','rows','tenderRows'].includes(action.method)&&!result.paymentChange)
              ||(action.method==='advance'&&(!result.depositChange||result.paymentChange!==undefined||JSON.stringify(result.depositChange)!==JSON.stringify(planAdvancePartialRefund(entry.snapshot.before.deposits,action.refundDepositId,action.expectedAmount))))
              ||(action.method==='tenderRows'&&(!result.depositChange||JSON.stringify(result.tenderAllocation)!==JSON.stringify(entry.snapshot.additional.tenderAllocation)||JSON.stringify(result.depositChange.reductions)!==JSON.stringify(entry.snapshot.additional.depositReductions)))
              ||(['rows','tenderRows'].includes(action.method)&&(JSON.stringify(result.paymentChange.allocation)!==JSON.stringify(entry.snapshot.additional.paymentAllocation)
                ||JSON.stringify(result.paymentChange.reductions)!==JSON.stringify(entry.snapshot.additional.paymentReductions)
                ||JSON.stringify(result.paymentChange.terminalEvidence)!==JSON.stringify(entry.snapshot.additional.paymentTerminalEvidence)))
              ||(result.paymentChange&&(JSON.stringify(result.paymentChange.before)!==JSON.stringify(entry.snapshot.before.payments)||JSON.stringify(result.paymentChange.after)!==JSON.stringify(entry.snapshot.after.payments)))))return false;
            if(action.type==='cancelSettlement'&&result.receipt?.settlement?.total!==entry.snapshot.before.total)return false;
            if(isActualRefund(action)&&(!methods.every(method=>result.refundPayments?.[method]===entry.snapshot.refundPayments[method])||result.refundDate!==entry.snapshot.currentDate))return false;
            resultIds.add(event.resultId);
          }
          status='executed';
        }else return false;
        if(event.type!=='executed'&&event.resultId!==undefined)return false;
        if(entry.command.type==='disableRefundApproval'&&event.resultId!==undefined)return false;
        prior=event.at;
      }
    }
    let enabled=false,prior=-1;
    for(const event of book.settings){
      if(!exact(event,['enabled','at','actor','reason','requestId'])||event.enabled!==!enabled||!money(event.at)||event.at<prior||!validActor(event.actor)||!text(event.reason,120))return false;
      if(event.enabled&&event.requestId!==undefined)return false;
      if(!event.enabled){const entry=refundApprovalEntry(state,event.requestId),last=entry?.history.at(-1);if(entry?.command.type!=='disableRefundApproval'||last?.type!=='executed'||last.at!==event.at||last.actor.id!==event.actor.id)return false;}
      enabled=event.enabled;prior=event.at;
    }
    return book.enabled===enabled;
  }catch{return false;}
}
// Browser imports can never carry a usable approval into the cloud; historical participants
// retain only anonymized source identifiers, with request/review separation preserved.
export function sanitizeImportedRefundApprovals(state){
  const book=state.refundApproval;if(!book)return;
  const aliases=new Map();
  const sanitize=actor=>{if(!aliases.has(actor.id))aliases.set(actor.id,`imported-refund-actor-${aliases.size+1}`);return {id:aliases.get(actor.id),label:'ブラウザー移行記録',role:'admin'};};
  for(const entry of book.entries){
    for(const event of entry.history){if(event.type!=='invalidated')event.actor=sanitize(event.actor);}
    if(['pending','approved'].includes(rawApprovalStatus(entry)))entry.history.push({type:'invalidated',at:entry.history.at(-1).at,actor:{id:'imported-browser',label:'ブラウザー移行記録',role:'admin'},reason:'営業データ移行により承認を失効'});
  }
  for(const event of book.settings)event.actor=sanitize(event.actor);
}
