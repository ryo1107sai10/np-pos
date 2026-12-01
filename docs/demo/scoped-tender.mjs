// Bounded bookkeeping correction of a closed visit: never invoke refund,
// payment-terminal or receivable workflows on an archival receipt.
import {isReportDate} from './report-period.mjs';
const methods=['cash','card','qr'];
const yen=n=>Number.isSafeInteger(n)&&n>=0;
const id=s=>typeof s==='string'&&/^[a-zA-Z0-9_.:-]{1,128}$/.test(s);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export const archivedTenderCommand=command=>command?.type==='correctSettledTicketPayments'&&(Object.hasOwn(command,'archiveDate')||Object.hasOwn(command,'recordOrdinal'));
export function validArchivedTenderCommand(command){
 return archivedTenderCommand(command)&&isReportDate(command.archiveDate)&&Number.isSafeInteger(command.recordOrdinal)&&command.recordOrdinal>=0&&id(command.ticketId)
  &&typeof command.reason==='string'&&command.reason.trim().length>0&&command.reason.length<=120
  &&command.creditDueDate===undefined&&Array.isArray(command.payments)&&command.payments.length>0&&command.payments.length<=10
  &&command.payments.every(row=>row&&methods.includes(row.method)&&yen(row.amount)&&row.amount>0&&Object.keys(row).every(k=>['method','amount'].includes(k)));
}
export function archivedTenderTargetAllowed(state,ticket){
 if(!Array.isArray(ticket?.payments)||ticket.deposits!==undefined&&!Array.isArray(ticket.deposits))return false;
 const items=[...ticket.payments,...(ticket.deposits??[])];
 return Boolean(ticket&&['paid','departed'].includes(ticket.status)&&ticket.settlement&&yen(ticket.settlement.total)&&!ticket.terminalPlanId
   &&!(ticket.settlement.receivable>0)&&!items.some(row=>!row||!methods.includes(row.method)||!yen(row.amount)||row.terminalReference!=null||row.terminalEvidence!=null)
   &&!(state.receivables??[]).some(row=>row.ticketId===ticket.id&&row.cancelledAt==null)
   &&!(state.terminalPaymentPlans??[]).some(row=>row.ticketId===ticket.id&&row.status==='consumed')
   &&!(state.partialRefunds??[]).some(row=>row.ticketId===ticket.id)
   &&!(state.cancelledSettlements??[]).some(row=>row.ticketId===ticket.id)
   &&Array.isArray(ticket.payments)&&ticket.payments.length>0&&ticket.payments.length<=10
   &&ticket.payments.every(row=>row.amount>0)&&yen(ticket.payments.reduce((sum,row)=>sum+row.amount,0)));
}
export function archivedTenderDateAllowed(state,date){
 return isReportDate(date)&&typeof state?.day?.date==='string'&&(date<state.day.date||date===state.day.date&&state.day.status==='closed');
}
// The archived list can only render a button from a complete payment page,
// pinned to the selected visit, and a known financial receipt. The server
// separately checks every authoritative row including deposits and lines.
export function archivedTenderView(state,ledger,scope,historyRevision){
 const {date,selected,result,header}=ledger??{};
 if(!archivedTenderDateAllowed(state,date)||!header||header.date!==date||header.kind!=='day'||header.ticketSnapshotsPresent!==true||!selected||selected.kind!=='visit'||!id(selected.ticketId)
  ||selected.ticket?.id!==selected.ticketId||!Number.isSafeInteger(selected.ordinal)||selected.ordinal<0||selected.ordinal>=header.visitCount
  ||!selected.arrays?.payments||!result||result.date!==date||result.kind!=='payments'||result.nextAfter!==null
  ||result.revision!==header.revision||!Array.isArray(result.records)||result.records.length!==selected.counts?.payments||ledger.after!==null
  ||!['demo','indexed'].includes(result.source)||header.source!==result.source
  ||!result.records.every((row,i)=>row&&row.ordinal===i&&row.method===row.tender?.method&&row.amountYen===row.tender?.amount
     &&(row.tenderId??null)===(row.tender?.id??null)))return null;
 const payments=result.records.map(row=>row.tender),ticket={...selected.ticket,payments};
 if(!archivedTenderTargetAllowed(state,ticket)||selected.totalYen!==ticket.settlement.total)return null;
 if(scope){
  if(result.source!=='indexed'||scope.role!=='admin'||!scope.commands?.includes('correctSettledTicketPayments')||!scope.closedDates?.includes(date)||result.revision!==historyRevision)return null;
 }else{
  if(result.source!=='demo'||result.revision!==0)return null;
  const original=state.closedDays.find(row=>row.date===date)?.ticketSnapshots?.[selected.ordinal];
  if(original?.id!==ticket.id||!same(original.payments,payments)||!same(original.settlement,ticket.settlement)||!archivedTenderTargetAllowed(state,original))return null;
 }
 return {date,ordinal:selected.ordinal,ticket,revision:result.revision};
}
