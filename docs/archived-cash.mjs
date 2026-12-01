// Closed-day cash corrections affect only an independent manual cash row;
// linked stock, refund, payroll and vault records retain their original workflow.
import {cashMovementCategories,isValidCashMovement,totalCashMovements} from './cash-ledger.mjs';
import {validCloseEvidence} from './close-evidence.mjs';
import {isReportDate} from './report-period.mjs';
import {isRegisterCashAmount} from './register-cash.mjs';

export const archivedCashCommands=Object.freeze(['editArchivedCashMovement','voidArchivedCashMovement']);
const natural=n=>Number.isSafeInteger(n)&&n>=0;
const validReason=s=>typeof s==='string'&&s.trim().length>0&&s.length<=120;
const validId=s=>typeof s==='string'&&s.trim().length>0&&s.length<=128;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function validArchivedCashCommand(command){
  if(!command||!archivedCashCommands.includes(command.type)||!isReportDate(command.archiveDate)||!validId(command.movementId)||!validReason(command.correctionReason))return false;
  if(command.type==='voidArchivedCashMovement')return true;
  const {kind,category,amount,reason,destination,cashAccountId}=command;
  return ['deposit','withdrawal','expense'].includes(kind)&&Object.hasOwn(cashMovementCategories[kind],category)&&category!=='safe'
    &&Number.isSafeInteger(amount)&&amount>=1&&amount<=100_000_000&&validReason(reason)
    &&(destination===undefined||typeof destination==='string'&&destination.length<=80)
    &&(cashAccountId==null||cashAccountId===''||typeof cashAccountId==='string'&&/^cash-account-[a-z0-9-]{1,64}$/.test(cashAccountId));
}
export function validArchivedCashHeader(day){
  if(!day||!isReportDate(day.date)||!day.closeEvidence||!validCloseEvidence(day)||!Array.isArray(day.cashMovements)
    ||day.cashMovements.length>1000||!day.cashMovements.every(row=>row?.date===day.date&&isValidCashMovement(row))
    ||new Set(day.cashMovements.map(row=>row.id)).size!==day.cashMovements.length)return false;
  const totals=totalCashMovements(day.cashMovements);
  if(!Object.entries(totals).every(([key,n])=>natural(n)&&day[key]===n)||!natural(day.openingCash)
    ||!natural(day.payments?.cash)||!natural(day.recoveries?.cash)||!Number.isSafeInteger(day.expectedCash)
    ||!isRegisterCashAmount(day.actualCash)||!Number.isSafeInteger(day.discrepancy)||day.discrepancy!==day.actualCash-day.expectedCash)return false;
  return BigInt(day.openingCash)+BigInt(day.payments.cash)+BigInt(day.recoveries.cash)+BigInt(totals.cashIn)-BigInt(totals.cashOut)===BigInt(day.expectedCash)
    &&BigInt(day.actualCash)-BigInt(day.expectedCash)===BigInt(day.discrepancy);
}
export function archivedManualCash(row){
  return Boolean(isValidCashMovement(row)&&row.voidedAt==null&&row.category!=='safe'&&row.category!=='dailyPayVault'
    &&row.cashAccountKind!=='vault'&&!row.stockPurchaseId&&!row.settlementRefundId);
}
function matchingCashCopies(state,day){
  const rows=new Map(day.cashMovements.map(row=>[row.id,row])),seen=new Set();
  for(const row of state.cashMovements??[]){
    if(row.date!==day.date&&!rows.has(row.id))continue;
    if(seen.has(row.id)||!same(rows.get(row.id),row))return false;
    seen.add(row.id);
  }
  return true;
}
export function archivedCashRecord(state,day,id,{verifiedHeader=false}={}){
  if(!state||!day||(!verifiedHeader&&!validArchivedCashHeader(day))||day.date>state.day?.date||day.date===state.day?.date&&state.day.status==='open'||!matchingCashCopies(state,day))return null;
  const row=day.cashMovements?.find(entry=>entry.id===id);
  if(!archivedManualCash(row))return null;
  // All linkage sources are in the normal live/settings region even when
  // closedDays is omitted. Never infer a linked row from its display label.
  if([state.movements,state.payroll?.dailyPays,state.cancelledSettlements,state.partialRefunds].some(list=>list?.some(entry=>entry.cashMovementId===id)))return null;
  if((state.closedDays??[]).some(old=>old.date!==day.date&&old.cashMovements?.some(entry=>entry.id===id)))return null;
  return row;
}
export function archivedCashCommandState(state,command){
  if(!validArchivedCashCommand(command))return null;
  const target=(state.closedDays??[]).filter(day=>day.date===command.archiveDate);
  if(target.length!==1||!archivedCashRecord(state,target[0],command.movementId))return null;
  if(command.type==='editArchivedCashMovement'&&command.cashAccountId
    &&(!['expense','withdrawal'].includes(command.kind)||!state.cashAccounts?.some(row=>row.id===command.cashAccountId&&row.kind==='payee'&&row.enabled!==false)))return null;
  return target[0];
}
// The indexed header is revision-fenced by the browser and re-read by the
// mutation transaction. Demo/full stores compare against the full local source.
export function archivedCashView(state,header,scope,historyRevision,{demo=false}={}){
  if(!header||header.kind!=='day'||header.day?.date!==header.date||!validArchivedCashHeader(header.day)
    ||header.date>state.day?.date||header.date===state.day?.date&&state.day.status==='open'||!matchingCashCopies(state,header.day))return null;
  if(scope){
    if(scope.role!=='admin'||!archivedCashCommands.every(type=>scope.commands?.includes(type))||!scope.closedDates?.includes(header.date)
      ||header.source!=='indexed'||header.revision!==historyRevision)return null;
  }else{
    if(demo?header.source!=='demo':!['indexed','canonical-fallback'].includes(header.source)||header.revision!==historyRevision)return null;
    const days=(state.closedDays??[]).filter(day=>day.date===header.date);
    if(days.length!==1)return null;
    const {ticketSnapshots:ignored,...day}=days[0];
    if(!same(day,header.day))return null;
  }
  const rows=header.day.cashMovements,byId=new Map(rows.map(row=>[row.id,row])),blocked=new Set();
  for(const list of [state.movements,state.payroll?.dailyPays,state.cancelledSettlements,state.partialRefunds])
    for(const entry of list??[])if(byId.has(entry.cashMovementId))blocked.add(entry.cashMovementId);
  for(const day of state.closedDays??[])if(day.date!==header.date)for(const entry of day.cashMovements??[])if(byId.has(entry.id))blocked.add(entry.id);
  const editable=rows.filter(row=>archivedManualCash(row)&&!blocked.has(row.id)).map(row=>row.id);
  return {date:header.date,rows:header.day.cashMovements,editable,cashIn:header.day.cashIn,cashOut:header.day.cashOut,expenses:header.day.expenses};
}
