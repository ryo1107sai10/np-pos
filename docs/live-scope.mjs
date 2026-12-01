import {isReportDate} from './report-period.mjs';
import {verifiedHistoryRevision} from './live-order-response.mjs';
import {openingCashSuggestion} from './register-config.mjs';
import {roleAllowsCommand,roleGroupAllowed} from './role-policy.mjs';

// A deliberately narrow online-only workspace for large normalized stores.
// Historical records are not loaded into this view, so the set of commands is
// a strict intersection of the server's authorization and this client version.
export const liveScopeCommands=Object.freeze([
  'open','seat','move','order','extend','extendOverdue','deposit','settle','depart','close','syncAutoExtensions',
  'pauseVisitAutoExtension','resumeVisitAutoExtension','setTableAutoExtension','saveTicketNote','serve','kitchenStage',
]);
const allowed=new Set(liveScopeCommands);
const allowedOmissions=new Set(['closedDays','customers.photo','customers.bottleKeeps.photo']);
const natural=value=>Number.isSafeInteger(value)&&value>=0;
export function verifiedLiveScope(result){
  const scope=result?.liveScope,state=result?.state,role=result?.role;
  if(!scope||typeof scope!=='object'||Array.isArray(scope)||!['admin','manager','staff'].includes(role)||result.profileId!=null||result.restricted||result.historyReadOnly||result.unchanged||result.liveOrderPatch
    ||verifiedHistoryRevision(result)===null||!state||typeof state!=='object'||Array.isArray(state)||!isReportDate(state.day?.date)||!['open','closed'].includes(state.day?.status)
    ||!['tables','tickets','stock','menu','cast','closedDays'].every(field=>Array.isArray(state[field]))||state.closedDays.length
    ||(state.floorMonthSales!=null&&!natural(state.floorMonthSales))||!Array.isArray(scope.commands)||!scope.commands.every(type=>allowed.has(type))||new Set(scope.commands).size!==scope.commands.length
    ||!Array.isArray(scope.closedDates)||scope.closedDates.some(date=>!isReportDate(date))||new Set(scope.closedDates).size!==scope.closedDates.length
    ||(scope.omittedFields!==undefined&&(!Array.isArray(scope.omittedFields)||scope.omittedFields.some(field=>!allowedOmissions.has(field))||new Set(scope.omittedFields).size!==scope.omittedFields.length))
    ||!Array.isArray(scope.openingCashHints)||scope.openingCashHints.some(hint=>!isReportDate(hint?.date)||!natural(hint.actualCash)||!scope.closedDates.includes(hint.date))
    ||new Set(scope.openingCashHints.map(hint=>hint.date)).size!==scope.openingCashHints.length)return null;
  const reports=roleGroupAllowed(state,role,'reports');
  if(role!=='admin'&&result.storage!=null||!reports&&state.floorMonthSales!=null||role==='staff'&&scope.commands.some(type=>['open','close'].includes(type))
    ||!reports&&scope.commands.some(type=>['open','close'].includes(type))||(!scope.commands.includes('open')||role==='staff')&&(scope.closedDates.length||scope.openingCashHints.length)
    ||scope.commands.some(type=>!roleAllowsCommand(state,role,{type},undefined)))return null;
  return {role,commands:[...scope.commands],closedDates:[...scope.closedDates].sort(),openingCashHints:scope.openingCashHints.map(({date,actualCash})=>({date,actualCash})),...(scope.omittedFields&&{omittedFields:[...scope.omittedFields]})};
}

export function scopedOpeningCash(state,scope,date){
  return scope?openingCashSuggestion({...state,closedDays:scope.openingCashHints},date):openingCashSuggestion(state,date);
}

export function scopedCommandAllowed(scope,state,command){
  if(!scope?.commands.includes(command?.type)||!roleAllowsCommand(state,scope.role,command,undefined))return false;
  // Historical opening dates need the complete close context. A scope supports
  // only the next business date; the server also validates canonical rows.
  if(command.type==='open'&&(!isReportDate(command.date)||scope.closedDates.length&&command.date<=scope.closedDates.at(-1)))return false;
  // Hardware-confirmed multi-step settlement and names/notes for new customer
  // master records are outside this scoped mutation path.
  if(command.type==='settle'&&(state.terminalPaymentControl?.enabled||command.payments?.some(row=>row?.method==='receivable')))return false;
  if(command.type==='seat'&&(command.floorBookingId!=null||command.newCustomer!=null))return false;
  return true;
}
