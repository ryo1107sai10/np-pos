import {archivedCashCommandState,archivedManualCash,validArchivedCashHeader} from '../docs/archived-cash.mjs';
import {ApiError,requireCondition} from './policy.mjs';
import {readRows,prepared} from './db-queries.mjs';
import {isReportDate} from '../docs/report-period.mjs';
import {validCloseEvidence} from '../docs/close-evidence.mjs';
import {isRegisterCashAmount} from '../docs/register-cash.mjs';
const encoder=new TextEncoder(), bytes=value=>encoder.encode(value).byteLength;
const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
const failure=()=>new ApiError(503,'register-history-incomplete','締め済み日報の保存内容または当初の締め証跡を確認できません。');
function parseExact(raw){let value;try{value=JSON.parse(raw);}catch{throw failure();}if(!object(value)||JSON.stringify(value)!==raw)throw failure();return value;}
function verifyHeader(day,date){return day.date===date&&isReportDate(date)&&!Object.hasOwn(day,'ticketSnapshots')&&Number.isSafeInteger(day.expectedCash)&&isRegisterCashAmount(day.actualCash)&&Number.isSafeInteger(day.discrepancy)&&day.discrepancy===day.actualCash-day.expectedCash&&validCloseEvidence(day);}
// Only a single, revision-fenced scalar header and its corresponding day index.
// Ticket, line and tender entities are never read, reconstructed or rewritten.
export async function readScopedRegisterHeader(db,actor,storeId,current,date){
  requireCondition(current.role==='admin'&&!current.profileId&&isReportDate(date)&&current.storage?.externalEntry?.dates.includes(date),403,'forbidden','管理者が締め済み営業日を選択してください。');
  const rows=await readRows(db,`SELECT d.day_payload,a.summary FROM np_stores s
    JOIN np_store_access m ON m.store_id=s.id AND m.uid=? AND m.role='admin'
    LEFT JOIN np_member_role_profiles p ON p.store_id=m.store_id AND p.uid=m.uid
    JOIN np_closed_ledger_projection l ON l.store_id=s.id AND l.source_revision=s.revision AND l.ledger_revision=? AND l.format_version=1 AND l.omitted_days=0
    JOIN np_archive_projection x ON x.store_id=s.id AND x.source_revision=s.revision AND x.archive_revision=? AND x.unindexed_days=0
    JOIN np_closed_ledger_days d ON d.store_id=s.id AND d.business_date=?
    JOIN np_archive_days a ON a.store_id=s.id AND a.business_date=d.business_date
    WHERE s.id=? AND s.revision=? AND p.profile_id IS NULL`,actor.uid,current.historyRevision,current.storage.archiveRevision,date,storeId,current.revision);
  requireCondition(rows.length===1,409,'live-scope-stale','締め履歴が変更されました。最新の営業日を確認してください。');
  const beforePayload=rows[0].day_payload,archiveBefore=rows[0].summary,day=parseExact(beforePayload),archive=parseExact(archiveBefore);
  if(!verifyHeader(day,date)||archive.date!==date||archive.actualCash!==day.actualCash||archive.discrepancy!==day.discrepancy||archive.expectedCash!==(day.expectedCash>=0?day.expectedCash:null))throw failure();
  return {date,day,beforePayload,archiveBefore};
}
export async function readScopedCashHeader(db,actor,storeId,current,command){
  const context=await readScopedRegisterHeader(db,actor,storeId,current,command.archiveDate);
  requireCondition(archivedCashCommandState({...current.state,closedDays:[context.day]},command),409,'cash-history-ineligible','締め済み入出金の元記録・関連履歴・残高を確認できません。');
  return {...context,movementId:command.movementId,cashMutation:command.type};
}
const mutableFields=new Set(['actualCash','discrepancy','reason','cashDenominations','closeEvidence']);
const mutableCashFields=new Set(['cashMovements','cashIn','cashOut','expenses','expectedCash','discrepancy','closeEvidence']);
const unchangedHeader=(day,fields=mutableFields)=>JSON.stringify(Object.fromEntries(Object.entries(day).filter(([key])=>!fields.has(key))));
function verifyCashReplacement(before,after,context){
  if(!validArchivedCashHeader(before)||!validArchivedCashHeader(after)||unchangedHeader(before,mutableCashFields)!==unchangedHeader(after,mutableCashFields)
    ||before.cashMovements.length!==after.cashMovements.length)return false;
  const index=before.cashMovements.findIndex(row=>row.id===context.movementId),old=before.cashMovements[index],row=after.cashMovements[index];
  if(index<0||!archivedManualCash(old)||!row||old.id!==row.id||old.date!==row.date||old.at!==row.at||JSON.stringify(old.actor)!==JSON.stringify(row.actor)
    ||JSON.stringify(old)===JSON.stringify(row)||before.cashMovements.some((entry,i)=>i!==index&&JSON.stringify(entry)!==JSON.stringify(after.cashMovements[i])))return false;
  if(context.cashMutation==='voidArchivedCashMovement'){
    const {voidedAt,voidReason,...other}=row;
    return Number.isSafeInteger(voidedAt)&&!!voidReason&&JSON.stringify(other)===JSON.stringify(old);
  }
  return context.cashMutation==='editArchivedCashMovement'&&archivedManualCash(row);
}
// The on-disk header omits ticketSnapshots. Header-byte difference equals the
// canonical day-byte difference because the detached array stays byte-for-byte
// unchanged. Bound the result by the existing normalized entity size limit.
export function prepareScopedRegisterReplacement(after,context){
  const before=parseExact(context.beforePayload),archive=parseExact(context.archiveBefore),date=context.date;
  if(!verifyHeader(before,date)||!verifyHeader(after,date)||(context.movementId? !verifyCashReplacement(before,after,context):unchangedHeader(before)!==unchangedHeader(after))||archive.date!==date||archive.actualCash!==before.actualCash||archive.discrepancy!==before.discrepancy)throw failure();
  if(before.closeEvidence!==undefined){const {adjustments:prior,...base}=before.closeEvidence,{adjustments:later,...newBase}=after.closeEvidence??{};
    if(!Array.isArray(later)||JSON.stringify(base)!==JSON.stringify(newBase)||later.length<prior.length||later.length>prior.length+1||JSON.stringify(later.slice(0,prior.length))!==JSON.stringify(prior))throw failure();
  }else if(after.closeEvidence!==undefined)throw failure();
  const afterPayload=JSON.stringify(after);
  requireCondition(bytes(afterPayload)<=160000,413,'register-history-size','締め済み日報の訂正証跡が保存上限に達しました。元データは保持されています。');
  const archiveAfter=JSON.stringify({...archive,actualCash:after.actualCash,discrepancy:after.discrepancy,...(context.movementId&&{expectedCash:after.expectedCash>=0?after.expectedCash:null})});
  return {date,beforePayload:context.beforePayload,afterPayload,archiveBefore:context.archiveBefore,archiveAfter,byteDelta:bytes(afterPayload)-bytes(context.beforePayload)};
}
export function scopedRegisterReplacementStatements(db,storeId,storage,previousStorage,revision,condition,args){
  const r=storage.replacedExternalHeader;
  requireCondition(storage.historyOmitted&&previousStorage.historyOmitted&&previousStorage.externalEntry.dates.includes(r?.date)&&previousStorage.archiveSourceRevision===revision-1&&previousStorage.ledgerSourceRevision===revision-1,409,'history-scope','締め履歴の訂正範囲を確認してください。');
  return [prepared(db,`UPDATE np_closed_ledger_days SET day_payload=? WHERE store_id=? AND business_date=? AND day_payload=? AND ${condition}`,r.afterPayload,storeId,r.date,r.beforePayload,...args),
    prepared(db,`UPDATE np_archive_days SET summary=? WHERE store_id=? AND business_date=? AND summary=? AND ${condition}`,r.archiveAfter,storeId,r.date,r.archiveBefore,...args),
    prepared(db,`UPDATE np_closed_ledger_projection SET source_revision=?,ledger_revision=? WHERE store_id=? AND ${condition}`,revision,revision,storeId,...args),
    prepared(db,`UPDATE np_archive_projection SET source_revision=?,archive_revision=? WHERE store_id=? AND ${condition}`,revision,revision,storeId,...args)];
}
