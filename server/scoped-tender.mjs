import {hydrateArchiveLinePayload} from './archive-line-extensions.mjs';
import {ApiError,requireCondition} from './policy.mjs';
import {prepared,readRows} from './db-queries.mjs';
import {closedLedgerTables,reconstructClosedHistory,normalizeClosedLedgerDay,closedLedgerColumnsSql} from './closed-ledger.mjs';
import {readScopedRegisterHeader} from './scoped-register.mjs';
import {validCloseEvidence} from '../docs/close-evidence.mjs';
import {archivedTenderTargetAllowed,archivedTenderDateAllowed,validArchivedTenderCommand} from '../docs/scoped-tender.mjs';
const bytes=s=>new TextEncoder().encode(s).length;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const failure=()=>new ApiError(503,'tender-history-incomplete','締め済み伝票の支払記録または日報の保存内容を確認できません。');
const guard=(ok)=>{if(!ok)throw failure();};
const methods=['cash','card','qr'];
const natural=n=>Number.isSafeInteger(n)&&n>=0;
const cols=closedLedgerColumnsSql;
const payload=(kind,alias)=>'json_array('+cols(kind,alias)+')';
const projectedLinePayload=alias=>'json_array('+closedLedgerTables.lines.columns.map(column=>alias+'.'+column).join(',')+')';
const headerBudget=160000,readBudget=512000,tenderBudget=150000;
function parse(raw){try{const v=JSON.parse(raw);if(Array.isArray(v))return v;}catch{}throw failure();}
const tableName=kind=>closedLedgerTables[kind].name;
const paymentTotals=rows=>Object.fromEntries(methods.map(method=>[method,rows.filter(row=>row.method===method).reduce((n,row)=>n+row.amount,0)]));
function tenderGross(row){return row.amount+(row.cardFee??0);}
function validReceipt(state,ticket){
 return archivedTenderTargetAllowed(state,ticket)&&Array.isArray(ticket.deposits)&&Array.isArray(ticket.lines)
  &&natural(ticket.settlement.paid)&&ticket.settlement.paid===ticket.payments.reduce((n,row)=>n+row.amount,0)
  &&ticket.settlement.total===ticket.settlement.paid+ticket.deposits.reduce((n,row)=>n+tenderGross(row),0)
  &&Number.isSafeInteger(ticket.settledAt)&&ticket.settledAt>=0;
}
function relevant(ticket){
 // The current closed cache may omit display tableLabels/castNames. Compare
 // exact financial evidence; the engine then corrects both copies atomically.
 const {id,status,settlement,payments,deposits,cashTender,paymentsCorrectedAt,terminalPlanId,individualCheckout,individualCheckoutRetiredAt,settledAt}=ticket;
 return {id,status,settlement,payments,deposits,cashTender,paymentsCorrectedAt,terminalPlanId,individualCheckout,individualCheckoutRetiredAt,settledAt};
}
function exactRow(values,kind,ord){
 const row=[...values];if(kind==='tickets')row[1]=ord;
 if(['lines','tenders'].includes(kind))row[1]=ord;
 return row;
}
// Load just one recorded visit and its exact children, under the same store,
// membership, archive and history revisions. SQL gates size before returning
// any children; unrelated days and receipts remain unloaded.
export async function readScopedTenderContext(db,actor,storeId,current,command){
 const date=command.archiveDate,ordinal=command.recordOrdinal;
 // Tender corrections do not consume legacy line extensions. Use the same
 // frozen indexed line facts in the read and the write fence, without
 // transferring or replacing the independently stored extension rows.
 const projectedLines=current.storage.streamedArchiveMode===true;
 const linePayload=projectedLines?projectedLinePayload('l'):payload('lines','l');
 requireCondition(current.role==='admin'&&!current.profileId&&validArchivedTenderCommand(command)&&archivedTenderDateAllowed(current.state,date),409,'live-scope-tender','締め済み伝票と保存版を確認してください。');
 const header=await readScopedRegisterHeader(db,actor,storeId,current,date);
 const archive=JSON.parse(header.archiveBefore);
 guard(archive.detailsComplete===true&&archive.sales===header.day.sales&&archive.ticketCount===header.day.tickets&&methods.every(method=>
   natural(header.day.payments?.[method])&&natural(header.day.tenderPayments?.[method])));
 const records=await readRows(db,`WITH access AS (
   SELECT s.id FROM np_stores s JOIN np_store_access m ON m.store_id=s.id AND m.uid=? AND m.role='admin'
   LEFT JOIN np_member_role_profiles p ON p.store_id=m.store_id AND p.uid=m.uid
   JOIN np_closed_ledger_projection l ON l.store_id=s.id AND l.source_revision=s.revision AND l.ledger_revision=? AND l.format_version=1 AND l.omitted_days=0
   JOIN np_archive_projection a ON a.store_id=s.id AND a.source_revision=s.revision AND a.archive_revision=? AND a.unindexed_days=0
   WHERE s.id=? AND s.revision=? AND p.profile_id IS NULL
 ), selected AS (
   SELECT t.* FROM access a JOIN np_closed_ledger_tickets t ON t.store_id=a.id
   JOIN np_closed_ledger_days d ON d.store_id=t.store_id AND d.business_date=t.business_date
   WHERE t.business_date=? AND t.ordinal=? AND t.record_kind='visit' AND t.record_id=? AND t.ticket_id=t.record_id
   AND t.ordinal<d.visit_count AND d.snapshot_present=1 AND d.day_payload=? AND t.array_mask=7
   AND t.payment_count BETWEEN 1 AND 10 AND t.deposit_count<=30 AND t.line_count<=300
 ), entities AS (
   SELECT 'tickets' AS kind,${payload('tickets','t')} AS payload FROM selected t
   UNION ALL SELECT 'lines',${linePayload} FROM selected t JOIN np_closed_ledger_lines l ON l.store_id=t.store_id AND l.business_date=t.business_date AND l.record_ordinal=t.ordinal
   UNION ALL SELECT 'tenders',${payload('tenders','p')} FROM selected t JOIN np_closed_ledger_tenders p ON p.store_id=t.store_id AND p.business_date=t.business_date AND p.record_ordinal=t.ordinal
 ), budget AS (SELECT COUNT(*) AS n,COALESCE(SUM(length(CAST(payload AS BLOB))),0) AS bytes,COALESCE(SUM(CASE WHEN kind<>'lines' THEN length(CAST(payload AS BLOB)) ELSE 0 END),0) AS tender_bytes FROM entities)
 SELECT kind,payload FROM entities,budget WHERE budget.n BETWEEN 2 AND 341 AND budget.bytes<=${readBudget} AND budget.tender_bytes<=${tenderBudget}`,
 actor.uid,current.historyRevision,current.storage.archiveRevision,storeId,current.revision,date,ordinal,command.ticketId,header.beforePayload);
 const raw=Object.fromEntries(['tickets','lines','tenders'].map(kind=>[kind,records.filter(row=>row.kind===kind).map(row=>({text:row.payload,values:parse(row.payload)}))]));
 guard(raw.tickets.length===1);
 const ticketRow=raw.tickets[0].values;
 const synthetic=[{row_kind:'days',payload:JSON.stringify([date,header.beforePayload,1,1,0])},...Object.entries(raw).flatMap(([kind,rows])=>rows.map(({values})=>({row_kind:kind,payload:JSON.stringify(exactRow(values,kind,0))})))];
 const day=reconstructClosedHistory(synthetic,[date]).closedDays[0],ticket=day.ticketSnapshots[0];
 requireCondition(ticket.id===command.ticketId&&validReceipt(current.state,ticket),422,'tender-history-unsupported','この伝票は返金・外部端末・売掛等が関連するか、元の支払額を確認できないため分割訂正できません。');
 const currentCopies=current.state.tickets.filter(row=>row.id===ticket.id);
 const sameDay=current.state.day.date===date;
 requireCondition(sameDay?currentCopies.length===1&&same(relevant(currentCopies[0]),relevant(ticket)):currentCopies.length===0,503,'tender-history-incomplete','現在の伝票と締め済み記録の整合性を確認できません。');
 const normalized=normalizeClosedLedgerDay({day,cancellations:[]});
 guard(normalized&&same(normalized.tickets[0],exactRow(ticketRow,'tickets',0))&&['lines','tenders'].every(kind=>{
   const actual=raw[kind].map(({values})=>{const row=exactRow(values,kind,0);if(kind==='lines'&&!projectedLines)row[row.length-1]=hydrateArchiveLinePayload(row.at(-1));return JSON.stringify(row);}).sort();
   return same(actual,normalized[kind].map(row=>JSON.stringify(row)).sort());
 }));
 return {...header,day,ticket,ordinal,raw,previous:current.state,sameDay,projectedLines};
}

const mutableHeader=new Set(['payments','tenderPayments','expectedCash','discrepancy','closeEvidence','ticketSnapshots']);
const immutableHeader=day=>Object.fromEntries(Object.entries(day).filter(([name])=>!mutableHeader.has(name)));
const mutableTicket=new Set(['payments','cashTender','paymentsCorrectedAt','individualCheckoutRetiredAt','settlement']);
const immutableTicket=ticket=>Object.fromEntries(Object.entries(ticket).filter(([name])=>!mutableTicket.has(name)));
function verifyCorrectedTicket(before,after){
 guard(same(immutableTicket(before),immutableTicket(after))&&same(before.settlement,after.settlement)
  &&natural(after.paymentsCorrectedAt)&&after.paymentsCorrectedAt>=before.settledAt
  &&(before.paymentsCorrectedAt===undefined||after.paymentsCorrectedAt>=before.paymentsCorrectedAt));
 const old=paymentTotals(before.payments),next=paymentTotals(after.payments);
 guard(after.payments.length>0&&after.payments.length<=10&&after.payments.every(row=>methods.includes(row.method)&&natural(row.amount)&&row.amount>0)
  &&Object.values(old).reduce((n,row)=>n+row,0)===Object.values(next).reduce((n,row)=>n+row,0)
  &&!same(old,next)&&same(after.cashTender,old.cash===next.cash?before.cashTender:undefined)
  &&after.individualCheckoutRetiredAt===(before.individualCheckout&&before.individualCheckoutRetiredAt===undefined?after.paymentsCorrectedAt:before.individualCheckoutRetiredAt));
 return Object.fromEntries(methods.map(method=>[method,next[method]-old[method]]));
}
export function prepareScopedTenderReplacement(next,context){
 const before=context.day,after=next.closedDays[0],ticket=after.ticketSnapshots?.[0];
 guard(next.closedDays.length===1&&after.ticketSnapshots?.length===1&&ticket?.id===context.ticket.id&&same(immutableHeader(before),immutableHeader(after))&&validCloseEvidence(before)&&validCloseEvidence(after));
 const delta=verifyCorrectedTicket(context.ticket,ticket);
 for(const key of ['payments','tenderPayments']){
  const expected={...before[key]};for(const method of methods){expected[method]+=delta[method];guard(natural(expected[method]));}
  guard(same(after[key],expected));
 }
 guard(Number.isSafeInteger(after.expectedCash)&&after.expectedCash===before.expectedCash+delta.cash&&after.actualCash===before.actualCash&&after.discrepancy===after.actualCash-after.expectedCash);
 if(before.closeEvidence!==undefined){
  const {adjustments:prior,...base}=before.closeEvidence,{adjustments:later,...newBase}=after.closeEvidence;
  guard(same(base,newBase)&&later.length===prior.length+1&&same(later.slice(0,prior.length),prior)&&later.at(-1).action==='correctSettledTicketPayments');
 }else guard(after.closeEvidence===undefined);
 // The archived reducer must leave current-day accounting, other visits and
 // all other mutable live sections untouched. Only new payment IDs advance.
 const omit=new Set(['closedDays','auditLog','nextId',...(context.sameDay?['tickets']:[])]);
 const other=s=>Object.fromEntries(Object.entries(s).filter(([name])=>!omit.has(name)));
 guard(same(other(context.previous),other(next))&&next.nextId===context.previous.nextId+ticket.payments.length);
 if(context.sameDay){
  guard(next.tickets.length===context.previous.tickets.length);
  for(const [i,row] of next.tickets.entries()){
   const old=context.previous.tickets[i];
   if(row.id===ticket.id){verifyCorrectedTicket(old,row);guard(same(relevant(row),relevant(ticket)));}
   else guard(same(row,old));
  }
 }
 const normalized=normalizeClosedLedgerDay({day:after,cancellations:[]});guard(normalized);
 const afterPayload=normalized.days[0][1];
 requireCondition(bytes(afterPayload)<=headerBudget,413,'tender-history-size','訂正証跡の保存上限に達しました。元のデータは保持されています。');
 const oldRow=context.raw.tickets[0].values,newRow=exactRow(normalized.tickets[0],'tickets',context.ordinal);
 guard(oldRow.every((value,i)=>i===11||i===13||same(value,newRow[i])));
 // All child line and deposit rows already remain identical in the reducer
 // and are left physically untouched by the write.
 const paymentRows=normalized.tenders.filter(row=>row[2]==='payment').map(row=>exactRow(row,'tenders',context.ordinal));
 const archive=JSON.parse(context.archiveBefore),archiveAfter=JSON.stringify({...archive,expectedCash:after.expectedCash>=0?after.expectedCash:null,discrepancy:after.discrepancy});
 return {date:context.date,ordinal:context.ordinal,beforePayload:context.beforePayload,afterPayload,archiveBefore:context.archiveBefore,archiveAfter,
   byteDelta:bytes(JSON.stringify(after))-bytes(JSON.stringify(before)),ticketBefore:context.raw.tickets[0].text,
   ticketAfter:newRow[13],paymentRows,beforeTenders:context.raw.tenders.map(row=>row.text),beforeLines:context.raw.lines.map(row=>row.text),lineCount:oldRow[10],projectedLines:context.projectedLines};
}
// Guard the initial operation CAS, before any dependent mutation. Compare
// exact selected ticket, tender rows and line rows, under the
// parent revision fence. No mutation occurs if any check has changed.
export const scopedTenderCasSql=projectedLines=>`AND (? IS NULL OR (
 EXISTS (SELECT 1 FROM np_closed_ledger_tickets t WHERE t.store_id=s.id AND t.business_date=? AND t.ordinal=? AND ${payload('tickets','t')}=?)
 AND (SELECT COUNT(*) FROM np_closed_ledger_lines l WHERE l.store_id=s.id AND l.business_date=? AND l.record_ordinal=?)=?
 AND NOT EXISTS (SELECT 1 FROM np_closed_ledger_lines l WHERE l.store_id=s.id AND l.business_date=? AND l.record_ordinal=? AND ${projectedLines?projectedLinePayload('l'):payload('lines','l')} NOT IN (SELECT value FROM json_each(?)))
 AND (SELECT COUNT(*) FROM np_closed_ledger_tenders t WHERE t.store_id=s.id AND t.business_date=? AND t.record_ordinal=?)=?
 AND NOT EXISTS (SELECT 1 FROM np_closed_ledger_tenders t WHERE t.store_id=s.id AND t.business_date=? AND t.record_ordinal=? AND ${payload('tenders','t')} NOT IN (SELECT value FROM json_each(?)))
))`;
export function scopedTenderCasArgs(row){
 const date=row?.date??null,ordinal=row?.ordinal??null;
 return [date,date,ordinal,row?.ticketBefore??null,date,ordinal,row?.lineCount??null,date,ordinal,row?JSON.stringify(row.beforeLines):null,date,ordinal,row?.beforeTenders.length??null,date,ordinal,row?JSON.stringify(row.beforeTenders):null];
}
export function scopedTenderReplacementStatements(db,storeId,storage,previous,revision,condition,args){
 const r=storage.replacedExternalTender;
 requireCondition(storage.historyOmitted&&previous.historyOmitted&&previous.externalEntry.dates.includes(r?.date)&&previous.archiveSourceRevision===revision-1&&previous.ledgerSourceRevision===revision-1,409,'history-scope','締め履歴の訂正範囲を確認してください。');
 const tenderCols=closedLedgerTables.tenders.columns;
 return [
   prepared(db,`UPDATE np_closed_ledger_days SET day_payload=? WHERE store_id=? AND business_date=? AND day_payload=? AND ${condition}`,r.afterPayload,storeId,r.date,r.beforePayload,...args),
   prepared(db,`UPDATE np_archive_days SET summary=? WHERE store_id=? AND business_date=? AND summary=? AND ${condition}`,r.archiveAfter,storeId,r.date,r.archiveBefore,...args),
   prepared(db,`UPDATE np_closed_ledger_tickets SET ticket_payload=?,payment_count=? WHERE store_id=? AND business_date=? AND ordinal=? AND ${condition}`,r.ticketAfter,r.paymentRows.length,storeId,r.date,r.ordinal,...args),
   prepared(db,`DELETE FROM np_closed_ledger_tenders WHERE store_id=? AND business_date=? AND record_ordinal=? AND tender_kind='payment' AND ${condition}`,storeId,r.date,r.ordinal,...args),
   prepared(db,`INSERT INTO ${tableName('tenders')} (store_id,${tenderCols.join(',')}) SELECT ?,${tenderCols.map((_,i)=>`json_extract(value,'$[${i}]')`).join(',')} FROM json_each(?) WHERE ${condition}`,storeId,JSON.stringify(r.paymentRows),...args),
   prepared(db,`UPDATE np_closed_ledger_projection SET source_revision=?,ledger_revision=? WHERE store_id=? AND ${condition}`,revision,revision,storeId,...args),
   prepared(db,`UPDATE np_archive_projection SET source_revision=?,archive_revision=? WHERE store_id=? AND ${condition}`,revision,revision,storeId,...args),
 ];
}
