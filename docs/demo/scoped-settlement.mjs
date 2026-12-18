// In the partial workspace only today's *live* receipt may be changed.
// The entire cancellation, refund and approval journals are still present.
// Never infer a missing archived receipt or alter a closed day's totals.
import {refundApprovalCommands,refundApprovalEnabled,refundApprovalEntry} from './refund-approval.mjs';
export const scopedSettlementCommands=Object.freeze(['correctSettledTicketCustomer','correctSettledTicketCompanion','correctSettledTicketPayments','correctSettledContents','refundSettledLine','cancelSettlement','reopenTicket','requestRefundApproval','reviewRefundApproval','executeRefundApproval','enableRefundApproval']);
export const targetedPaidReceiptCommands=Object.freeze(['correctSettledContents','correctSettledTicketPayments','refundSettledLine','cancelSettlement',...refundApprovalCommands]);
const protectedTypes=new Set(['refundSettledLine','cancelSettlement']);
const approvalIntent=action=>protectedTypes.has(action?.type)?action:action?.type==='disableRefundApproval'?{type:'settingsOnly'}:null;
const corrections=new Set(scopedSettlementCommands.slice(0,6));
export function scopedSettlementIntent(state,command){
  if(!scopedSettlementCommands.includes(command?.type))return null;
  if(command.type==='enableRefundApproval')return !refundApprovalEnabled(state)?{type:'settingsOnly'}:null;
  if(command.type==='requestRefundApproval')return refundApprovalEnabled(state)?approvalIntent(command.refundAction):null;
  if(['reviewRefundApproval','executeRefundApproval'].includes(command.type)){
    const entry=refundApprovalEntry(state,command.approvalId);
    if(!refundApprovalEnabled(state)||!entry)return null;
    // A rejection, withdrawal or expiration only appends an approval event.
    // Do not force an older pending request to remain unresolved.
    if(command.type==='reviewRefundApproval'&&['reject','withdraw','expire'].includes(command.decision))return {type:'reviewOnly'};
    return approvalIntent(entry.command);
  }
  if(protectedTypes.has(command.type)&&refundApprovalEnabled(state))return null;
  return command;
}
function noHiddenReceivable(state,ticket){
 return ![...(ticket.payments??[]),...(ticket.deposits??[])].some(row=>row.method==='receivable')
   &&!(ticket.settlement?.receivable>0)&&!(state.receivables??[]).some(row=>row.ticketId===ticket.id&&row.cancelledAt==null);
}
export function scopedSettlementAllowed(state,command,{activeOnly=false,allowTargetStub=false,legacyOmitted=false}={}){
 const intent=scopedSettlementIntent(state,command);
 if(!intent)return false;
 if(['reviewOnly','settingsOnly'].includes(intent.type))return true;
 if(state.day.status!=='open')return false;
 const ticket=state.tickets.find(row=>row.id===intent.ticketId);
 if(!ticket||activeOnly&&ticket.status!=='paid')return false;
 if(intent.type==='cancelSettlement'&&legacyOmitted)return false;
 if(ticket.npTargetStub===true)return allowTargetStub&&activeOnly&&ticket.status==='paid'&&targetedPaidReceiptCommands.includes(intent.type);
 if(intent.type==='reopenTicket'){
   const cancellation=(state.cancelledSettlements??[]).find(row=>row.ticketId===intent.ticketId&&(intent.cancellationId===undefined||intent.cancellationId===row.id));
   if(cancellation&&cancellation.date!==state.day.date)return false;
   return !ticket.sameTableCheckout&&!ticket.mergedInto&&['void','cancelled'].includes(ticket.status)
     &&(intent.cancellationId===undefined||!!cancellation)&&(!cancellation||!cancellation.reopenedTicketId);
 }
 return corrections.has(intent.type)&&['paid','departed'].includes(ticket.status)&&!ticket.terminalPlanId&&noHiddenReceivable(state,ticket)
   &&(intent.type!=='correctSettledTicketPayments'||Array.isArray(intent.payments)&&intent.payments.every(row=>['cash','card','qr'].includes(row.method)));
}
// Only non-historical journal updates are supported by the encoder. For
// a direct or approved execute operation, prove exactly one new record or
// one reopen link; all previous records remain byte-for-byte unchanged.
export function scopedCancellationMutation(state,command){
 if(!scopedSettlementAllowed(state,command))return null;
 if(command.type==='cancelSettlement')return {type:'cancelSettlement',ticketId:command.ticketId,date:state.day.date};
 if(command.type==='executeRefundApproval'){
   const intent=scopedSettlementIntent(state,command);
   return intent.type==='cancelSettlement'?{type:intent.type,ticketId:intent.ticketId,date:state.day.date}:null;
 }
 if(command.type==='reopenTicket'){
   const record=(state.cancelledSettlements??[]).find(row=>row.ticketId===command.ticketId&&(command.cancellationId===undefined||row.id===command.cancellationId));
   return record?{type:'reopenTicket',ticketId:command.ticketId,cancellationId:record.id,date:state.day.date}:null;
 }
 return null;
}
