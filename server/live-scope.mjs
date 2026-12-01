import {ApiError,requireCondition} from './policy.mjs';
import {readRows} from './db-queries.mjs';
import {summary} from '../docs/engine.mjs';
import {isReportDate} from '../docs/report-period.mjs';
import {cashEntryMaximum,isRegisterCashAmount} from '../docs/register-cash.mjs';
import {getRegisterSettings} from '../docs/register-config.mjs';
import {roleAllowsCommand,roleGroupAllowed} from '../docs/role-policy.mjs';
import {maxNormalizedStoreBytes,maxNormalizedHistoryBytes,maxStoreSnapshotBytes} from './state-storage.mjs';

// Explicit online-only subset. Commands here must never inspect or amend a
// previous date's ticket, customer visit history, payroll or historic cash.
export const scopedCommands=Object.freeze(['open','close','seat','move','order','extend','extendOverdue','deposit','settle','depart','syncAutoExtensions','pauseVisitAutoExtension','resumeVisitAutoExtension','setTableAutoExtension','saveTicketNote','serve','kitchenStage']);
export const liveScopeThreshold=22*1024*1024;
const unavailable=()=>new ApiError(409,'live-scope-unavailable','過去履歴を分割保存した営業モードを利用できません。店舗管理者に確認してください。');
export const scopedRoles=new Set(['admin','manager','staff']);
export function scopedCommandsFor(current){
 const {state,role,profileId}=current;
 return scopedCommands.filter(type=>(!['open','close'].includes(type)||role!=='staff'&&roleGroupAllowed(state,role,'reports',profileId))&&roleAllowsCommand(state,role,{type},profileId));
}
export function canUseLiveScope(current){
 const {state,storage,revision,role,profileId,historyRevision}=current??{};
 return Boolean(state&&storage?.format===3&&storage.historyOmitted===true&&scopedRoles.has(role)&&!profileId&&
   Number.isSafeInteger(storage.totalBytes)&&storage.totalBytes<=maxNormalizedStoreBytes&&storage.normalizedHistoryBytes<=maxNormalizedHistoryBytes&&storage.totalBytes-storage.normalizedHistoryBytes<=maxStoreSnapshotBytes&&
   Array.isArray(storage.externalEntry?.dates)&&isReportDate(state.day?.date)&&
   (state.day.status==='open'?!storage.externalEntry.dates.some(date=>date>=state.day.date):state.day.status==='closed'&&storage.externalEntry.dates.includes(state.day.date)&&!storage.externalEntry.dates.some(date=>date>state.day.date))&&
   Number.isSafeInteger(historyRevision)&&storage.ledgerRevision===historyRevision&&storage.ledgerSourceRevision===revision&&storage.ledgerFormat===1&&storage.ledgerOmittedDays===0&&storage.archiveSourceRevision===revision&&Number.isSafeInteger(storage.archiveRevision)&&
   !(!state.helpCompensation&&state.tickets.some(ticket=>ticket.castRotation?.some(row=>row.assignmentKind==='help'&&row.startedAt!==null)))&&
   !state.guestOrders?.sessions?.some(row=>!row.revokedAt)&&!state.terminalPaymentPlans?.some(row=>row.status==='open'));
}
export function verifyScopedCommand(current,command,historyRevision){
 if(!canUseLiveScope(current)||current.historyRevision!==historyRevision)throw unavailable();
 requireCondition(scopedCommandsFor(current).includes(command?.type),409,'live-scope-command','この操作は過去履歴の全体確認が必要です。分割営業モードでは利用できません。');
 if(command.type==='settle')requireCondition(!command.payments?.some(row=>row.method==='receivable')&&!command.terminalPlanId,409,'live-scope-command','分割営業モードでは端末決済の連携・売掛は利用できません。');
 if(command.type==='open'){
   const latest=current.storage.externalEntry.dates.reduce((a,b)=>a>b?a:b,'');
   requireCondition(isReportDate(command.date)&&command.date>latest&&current.state.day.status==='closed'&&current.state.day.date===latest,409,'live-scope-open-date','前回の締め済み営業日より後の日を指定してください。');
 }
 if(command.type==='close')requireCondition(!current.storage.externalEntry.dates.includes(current.state.day.date),409,'live-scope-close-date','この営業日は既に締め済みです。');
}
// Scoped floor operation never edits customer master media. Omit it only
// from this explicitly limited response; canonical chunks and backups keep it.
export const scopedOmissions=Object.freeze(['closedDays','customers.photo','customers.bottleKeeps.photo']);
export function projectScopedState(source,floorMonthSales){
 const state={...source,floorMonthSales};delete state.auditLog;
 if(Array.isArray(source.customers))state.customers=source.customers.map(({photo,...customer})=>{
   if(customer.bottleKeeps)customer.bottleKeeps=customer.bottleKeeps.map(({photo,...bottle})=>bottle);
   return customer;
 });
 return state;
}
// No historical detail transfer: one authorized, version-fenced query for
// monthly scalar values and the latest valid cash header. The separate row
// count is compared against the trusted V3 marker before presenting values.
export async function scopeFacts(db,actor,storeId,current,{month=current.state.day.date.slice(0,7)}={}){
 if(!canUseLiveScope(current))throw unavailable();
 const {revision,historyRevision,storage,state}=current,dates=storage.externalEntry.dates;
 const rows=await readRows(db,`WITH access AS (
   SELECT s.id,s.revision,l.ledger_revision FROM np_stores s JOIN np_store_access m ON m.store_id=s.id AND m.uid=? AND m.role=?
   LEFT JOIN np_member_role_profiles p ON p.store_id=m.store_id AND p.uid=m.uid
   JOIN np_closed_ledger_projection l ON l.store_id=s.id AND l.source_revision=s.revision AND l.format_version=1 AND l.omitted_days=0
   JOIN np_archive_projection a ON a.store_id=s.id AND a.source_revision=s.revision AND a.unindexed_days=0
   WHERE s.id=? AND s.revision=? AND l.ledger_revision=? AND p.profile_id IS NULL
 ), facts AS (
   SELECT a.id AS id,'count' AS kind,NULL AS date,COUNT(d.business_date) AS value FROM access a LEFT JOIN np_closed_ledger_days d ON d.store_id=a.id GROUP BY a.id
   UNION ALL SELECT a.id,'month',d.business_date,CASE WHEN json_valid(d.day_payload) AND json_type(d.day_payload,'$.sales')='integer' THEN json_extract(d.day_payload,'$.sales') ELSE NULL END FROM access a JOIN np_closed_ledger_days d ON d.store_id=a.id AND d.business_date>=? AND d.business_date<=?
   UNION ALL SELECT a.id,'cash',d.business_date,CASE WHEN json_valid(d.day_payload) THEN json_extract(d.day_payload,'$.actualCash') ELSE NULL END FROM access a JOIN np_closed_ledger_days d ON d.store_id=a.id AND d.business_date=(SELECT MAX(k.business_date) FROM np_closed_ledger_days k WHERE k.store_id=a.id AND json_valid(k.day_payload) AND json_type(k.day_payload,'$.actualCash')='integer' AND json_extract(k.day_payload,'$.actualCash')>=0 AND json_extract(k.day_payload,'$.actualCash')<=${cashEntryMaximum})
 ) SELECT kind,date,value FROM facts`,actor.uid,current.role,storeId,revision,historyRevision,`${month}-01`,`${month}-31`);
 requireCondition(rows.find(row=>row.kind==='count')?.value===dates.length,409,'live-scope-stale','営業データまたは履歴が更新されました。再取得してください。');
 const monthly=rows.filter(row=>row.kind==='month'),expected=dates.filter(date=>date.startsWith(month));
 const complete=monthly.length===expected.length&&monthly.every(row=>expected.includes(row.date)&&Number.isSafeInteger(row.value)&&row.value>=0);
 let sales=complete?monthly.reduce((sum,row)=>sum+row.value,0):null;
 const currentSales=state.day.status==='open'?summary(state).sales:monthly.find(row=>row.date===state.day.date)?.value??null;
 if(sales!==null&&state.day.date.startsWith(month)&&!dates.includes(state.day.date))sales+=currentSales;
 const dailySales=Number.isSafeInteger(currentSales)&&currentSales>=0?currentSales:null;
 if(!Number.isSafeInteger(sales)||sales<0)sales=null;
 const cash=rows.find(row=>row.kind==='cash');
 const openingCashHints=cash&&dates.includes(cash.date)&&isRegisterCashAmount(cash.value)?[{date:cash.date,actualCash:cash.value}]:[];
 return {floorMonthSales:sales,openingCashHints,dailySales};
}
// doOpen historically preserves void tickets left by older builds. Prove that
// the prior finalized day already contains those IDs; give the engine only a
// synthetic read context, then verify it remains unchanged and never persist it.
export async function scopedOpenContext(db,actor,storeId,current,command){
 const facts=await scopeFacts(db,actor,storeId,current),date=current.state.day.date;
 const voidIds=current.state.tickets.filter(row=>row.status==='void').map(row=>row.id);
 const rows=await readRows(db,`WITH access AS (SELECT s.id FROM np_stores s JOIN np_store_access m ON m.store_id=s.id AND m.uid=? AND m.role=?
 JOIN np_closed_ledger_projection l ON l.store_id=s.id AND l.source_revision=s.revision AND l.ledger_revision=? AND l.omitted_days=0
 JOIN np_closed_ledger_days d ON d.store_id=s.id AND d.business_date=? AND d.snapshot_present=1 WHERE s.id=? AND s.revision=?)
 SELECT a.id,t.ticket_id FROM access a LEFT JOIN np_closed_ledger_tickets t ON t.store_id=a.id AND t.business_date=? AND t.record_kind='visit' AND t.status='void'`,actor.uid,current.role,current.historyRevision,date,storeId,current.revision,date);
 requireCondition(rows.length&&voidIds.every(id=>rows.some(row=>row.ticket_id===id)),409,'live-scope-open-incomplete','直前営業日の伝票記録を確認できません。履歴の整合性を確認してください。');
 const hint=facts.openingCashHints[0],prior={date,ticketSnapshots:voidIds.map(id=>({id,status:'void'}))};
 if(hint?.date===date)prior.actualCash=hint.actualCash;
 const stub=[prior,...(hint&&hint.date!==date?[hint]:[])];
 // A previous-cash store can only use a complete, exact latest-cash hint or
 // its configured starting cash (no valid previous cash exists).
 if(getRegisterSettings(current.state).openingMode!=='fixed'&&hint)requireCondition(hint.date<command.date,409,'live-scope-open-date','前回レジ残高の営業日を確認してください。');
 return stub;
}
