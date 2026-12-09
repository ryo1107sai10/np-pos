import {ApiError,requireCondition} from './policy.mjs';
import {readRows} from './db-queries.mjs';
import {closedLedgerTables,closedLedgerColumnsSql,projectPayrollClosedDays,reconstructClosedHistory,closedHistoryCancellationsMatch} from './closed-ledger.mjs';
import {getPayrollDraft,previewPayroll,MissingPayrollRateError} from '../docs/payroll.mjs';
import {PayrollFormulaError} from '../docs/payroll-formula.mjs';
import {scopedCastPayrollCommands,validCastPayrollSelection,verifyScopedCastPayrollPreview} from '../docs/scoped-cast-payroll.mjs';
import {roleAllowsPage} from '../docs/role-policy.mjs';

// Only the selected month is hydrated, with complete normalized ticket and
// child row reconstruction and a SQL-side transfer budget. Do not silently
// substitute old daily aggregates lacking the complete settlement evidence.
export const maxCastPayrollHistoryBytes=8*1024*1024,maxCastPayrollHistoryRows=20000;
const incomplete=()=>new ApiError(503,'ledger-payroll-incomplete','確定給与の集計元となる伝票・締め済み履歴が一致しません。管理者へ確認してください。');
const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
export function requireCastPayrollSelection(selection){
  requireCondition(validCastPayrollSelection(selection),400,'cast-payroll-invalid','給与月とキャストを指定してください。');
}
export function requireScopedCastPayrollAccess(current,selection){
  requireCastPayrollSelection(selection);
  requireCondition(current?.role==='admin'&&!current.profileId&&roleAllowsPage(current.state,'admin','payroll'),403,'forbidden','店舗管理者の権限が必要です。');
  const {state,storage,revision,historyRevision}=current;
  requireCondition(state&&revision>0&&[...state.cast,...(state.archivedCast??[])].some(row=>row.id===selection.castId)&&selection.month<=state.day.date.slice(0,7),422,'cast-payroll-invalid','現在以前の給与月とキャストを指定してください。');
  requireCondition(storage?.historyOmitted===true&&storage.format===3&&storage.ledgerRevision===historyRevision&&Number.isSafeInteger(historyRevision)&&
    storage.ledgerFormat===1&&storage.ledgerOmittedDays===0&&storage.archiveSourceRevision===revision&&storage.ledgerSourceRevision===revision&&Array.isArray(storage.externalEntry?.dates),409,'ledger-payroll-incomplete','給与集計のための分割履歴の保存版を確認できません。');
}
export async function readCastPayrollMonthContext(db,actor,storeId,current,selection){
  requireScopedCastPayrollAccess(current,selection);
  const {state,storage,revision,historyRevision}=current;
  const start=selection.month+'-01',end=selection.month+'-31';
  const dates=storage.externalEntry.dates.filter(date=>date>=start&&date<=end);
  // date bounds and authorization/version predicates are repeated in the
  // database read. The canonical ledger rows, not client-provided snapshots,
  // are the only input to the shared salary calculation.
  const streams=Object.entries(closedLedgerTables).map(([key,{name,columns}])=>
    `SELECT '${key}' AS row_kind,v.business_date AS date,json_array(${closedLedgerColumnsSql(key,'v')}) AS payload
      FROM access a JOIN ${name} v ON v.store_id=a.id AND v.business_date BETWEEN ? AND ?`).join(' UNION ALL ');
  const ranges=Object.keys(closedLedgerTables).flatMap(()=>[start,end]);
  const rows=await readRows(db,`WITH access AS (
    SELECT s.id FROM np_stores s JOIN np_store_access a ON a.store_id=s.id AND a.uid=? AND a.role='admin'
    LEFT JOIN np_member_role_profiles p ON p.store_id=a.store_id AND p.uid=a.uid
    JOIN np_closed_ledger_projection l ON l.store_id=s.id AND l.source_revision=s.revision AND l.ledger_revision=? AND l.format_version=1 AND l.omitted_days=0
    JOIN np_archive_projection h ON h.store_id=s.id AND h.source_revision=s.revision AND h.archive_revision=? AND h.unindexed_days=0
    WHERE s.id=? AND s.revision=? AND p.profile_id IS NULL
  ), records AS (${streams}), indexes AS (
    SELECT i.business_date FROM access a JOIN np_archive_days i ON i.store_id=a.id AND i.business_date BETWEEN ? AND ?
  ), budget AS (SELECT COUNT(*) AS row_count,COALESCE(SUM(length(CAST(payload AS BLOB))),0) AS bytes FROM records),
  difference AS (SELECT (SELECT COUNT(*) FROM records WHERE row_kind='days' AND date NOT IN (SELECT business_date FROM indexes))+
    (SELECT COUNT(*) FROM indexes WHERE business_date NOT IN (SELECT date FROM records WHERE row_kind='days')) AS total)
  SELECT 'meta' AS row_kind,NULL AS date,json_array(b.row_count,b.bytes,d.total) AS payload FROM access a CROSS JOIN budget b CROSS JOIN difference d
  UNION ALL SELECT r.row_kind,r.date,r.payload FROM records r CROSS JOIN budget b WHERE b.row_count<=${maxCastPayrollHistoryRows} AND b.bytes<=${maxCastPayrollHistoryBytes}`,
  actor.uid,historyRevision,storage.archiveRevision,storeId,revision,...ranges,start,end);
  const meta=rows.filter(row=>row.row_kind==='meta');
  requireCondition(meta.length===1,409,'ledger-payroll-stale','営業データが更新されました。給与を再集計してください。');
  let count,bytes,difference;try{[count,bytes,difference]=JSON.parse(meta[0].payload);}catch{throw incomplete();}
  requireCondition(Number.isSafeInteger(count)&&count>=0&&Number.isSafeInteger(bytes)&&bytes>=0&&difference===0,503,'ledger-payroll-incomplete',incomplete().message);
  requireCondition(count<=maxCastPayrollHistoryRows&&bytes<=maxCastPayrollHistoryBytes,413,'cast-payroll-month-size','選択した給与月の集計元データが多すぎます。管理者へ確認してください。');
  requireCondition(rows.length===count+1,503,'ledger-payroll-incomplete',incomplete().message);
  const data=rows.filter(row=>row.row_kind!=='meta');
  // Independently check saved aggregate against ticket commission/points, then
  // reattach exact item/tender/cancellation child rows for advanced formulas.
  projectPayrollClosedDays(data.filter(row=>['days','tickets'].includes(row.row_kind)).map(row=>({...row,kind:row.row_kind})),dates);
  const {closedDays,cancellations}=reconstructClosedHistory(data,dates);
  const source={...state,closedDays,...(state.day.status==='closed'&&dates.includes(state.day.date)&&{tickets:[]})};
  requireCondition(closedHistoryCancellationsMatch(source,cancellations),503,'ledger-payroll-incomplete',incomplete().message);
  const verifiedDay=day=>{
    const paid=(day.ticketSnapshots??[]).filter(row=>['paid','departed'].includes(row.status));
    return Number.isSafeInteger(day.tickets)&&day.tickets>=0&&paid.length===day.tickets&&(day.tickets===0||Array.isArray(day.commission))
      &&paid.every(row=>Array.isArray(row.settlement?.commission)&&Array.isArray(row.lines));
  };
  const monthCurrent=state.day.date.startsWith(selection.month+'-')&&state.day.status==='open';
  const currentTickets=monthCurrent?source.tickets.filter(row=>['paid','departed'].includes(row.status)):[];
  const visitIds=[...closedDays.flatMap(day=>day.ticketSnapshots??[]),...currentTickets].map(row=>row.id);
  requireCondition(new Set(visitIds).size===visitIds.length&&closedDays.every(verifiedDay)&&currentTickets.every(row=>Array.isArray(row.settlement?.commission)&&Array.isArray(row.lines)),422,'cast-payroll-source-missing','締め済み給与の集計元となる確定明細が不足しています。');
  if(source.helpCompensation){
    const intervals=new Map(source.helpCompensation.intervals.map(row=>[row.assignmentId,row]));
    function verifyHelp(ticket,date){
      for(const row of ticket.castRotation??[]){
        if(row.assignmentKind!=='help'||row.startedAt===null||row.castId!==selection.castId)continue;
        const found=intervals.get(row.id);
        if(!found||found.castId!==row.castId||found.ticketId!==ticket.id||found.date!==date||
            found.startedAt!==row.startedAt||found.endedAt!==row.endedAt)throw incomplete();
      }
    }
    for(const day of closedDays) for(const ticket of day.ticketSnapshots??[])verifyHelp(ticket,day.date);
    for(const row of cancellations)verifyHelp(row.receipt,row.date);
  }
  return source;
}

export async function calculateScopedCastPayrollPreview(db,actor,storeId,current,selection){
  requireScopedCastPayrollAccess(current,selection);
  const {state,revision,historyRevision}=current,{month,castId}=selection;
  const base={source:'indexed',month,castId,revision,historyRevision};
  // Final payroll is immutable and not recomputed from today's rates. No
  // historical reads are required when displaying its frozen statement.
  const record=getPayrollDraft(state,month,castId);
  if(record?.status==='final')return verifyScopedCastPayrollPreview({...base,status:'final',pay:record.snapshot},selection,revision,historyRevision);
  const source=await readCastPayrollMonthContext(db,actor,storeId,current,selection);
  let pay;
  try{pay=previewPayroll(source,{...record,month,castId});}
  catch(error){
    if(error instanceof MissingPayrollRateError||error instanceof PayrollFormulaError)return {...base,status:'unavailable',message:error.message.slice(0,600)};
    throw new ApiError(422,'cast-payroll-calculation',error.message);
  }
  requireCondition(new TextEncoder().encode(JSON.stringify(pay)).length<=512*1024,413,'cast-payroll-preview-size','給与の明細が多すぎます。管理者へ確認してください。');
  return verifyScopedCastPayrollPreview({...base,status:record?'draft':'preview',pay},selection,revision,historyRevision);
}

// Reject unrelated mutation of account, tender, inventory, customer, archive,
// other payroll records or shared settings. Keep the hydrated source entirely
// read-only and retain all pre-existing frozen payroll snapshots byte-for-byte.
export function verifyScopedCastPayrollMutation(before,after,command){
  if(!scopedCastPayrollCommands.includes(command.type))return;
  const keys=new Set([...Object.keys(before),...Object.keys(after)]);
  const allowed=new Set(['payroll','nextId','auditLog']);
  const section=command.type==='savePayrollRate'?'rates':command.type==='assignPayrollTemplate'?'templateAssignments':'records';
  const prior=before.payroll??{},latest=after.payroll??{},payrollKeys=new Set([...Object.keys(prior),...Object.keys(latest)]);
  // First-ever payroll action may create the established empty defaults.
  const initializing=!before.payroll;
  const unrelated=rows=>(rows??[]).filter(row=>
    section==='rates'?row.castId!==command.castId||row.effectiveDate!==command.effectiveDate:
      section==='templateAssignments'?row.castId!==command.castId:row.castId!==command.castId||row.month!==command.month);
  const records=data=>(data.records??[]).filter(row=>row.status==='final');
  const target=(latest[section]??[]).filter(row=>
    section==='rates'?row.castId===command.castId&&row.effectiveDate===command.effectiveDate:
      section==='templateAssignments'?row.castId===command.castId:row.castId===command.castId&&row.month===command.month);
  const targetValid=section==='rates'?target.length===1&&target[0].hourlyRate===command.hourlyRate:
    section==='templateAssignments'?command.templateId===null?target.length===0:target.length===1&&target[0].templateId===command.templateId:
    target.length===1&&target[0].status===(command.type==='finalizePayroll'?'final':'draft');
  const old=records(prior),frozen=records(latest),byKey=new Map(frozen.map(row=>[JSON.stringify([row.castId,row.month]),row]));
  requireCondition(targetValid&&[...keys].every(key=>allowed.has(key)||equal(before[key],after[key]))&&
    [...payrollKeys].every(key=>key===section||equal(prior[key],latest[key])||initializing&&['settings','rates','records'].includes(key))&&
    equal(unrelated(prior[section]),unrelated(latest[section]))&&frozen.length===old.length+(command.type==='finalizePayroll'?1:0)&&
    byKey.size===frozen.length&&old.every(row=>equal(row,byKey.get(JSON.stringify([row.castId,row.month])))),
  409,'scoped-cast-payroll-integrity','給与の操作範囲を確認できません。確定済みの給与・営業データは変更していません。');
}
