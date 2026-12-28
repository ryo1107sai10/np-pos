import {ApiError,requireCondition} from './policy.mjs';
import {readRows} from './db-queries.mjs';
import {closedLedgerTables,closedLedgerColumnsSql,reconstructClosedHistory,closedHistoryCancellationsMatch} from './closed-ledger.mjs';
import {openArchiveTables} from './active-ticket-scope.mjs';
import {archiveLinePayloadSql} from './archive-line-extensions.mjs';

const pageRows=100,pageBytes=512_000;
const resolvedCancellationLine=archiveLinePayloadSql('v');
const incomplete=()=>new ApiError(503,'settlement-facts-incomplete','締め済み伝票の明細または取消履歴が一致しません。');
// Each stream has a unique, indexed order within a business date. The tender
// kind is part of the cursor because payments and deposits share ordinals.
const cursors={
  days:['0','0','0'],tickets:['v.ordinal','0','0'],
  lines:['v.record_ordinal','v.ordinal','0'],
  tenders:['v.record_ordinal',"CASE v.tender_kind WHEN 'payment' THEN 0 WHEN 'deposit' THEN 1 ELSE 2 END",'v.ordinal'],
};
const compare=(a,b)=>a[0]===b[0]?a[1]-b[1]||a[2]-b[2]||a[3]-b[3]:a[0]<b[0]?-1:1;

// Read the selected period in bounded pages. Each page is authorized and
// fenced to the same store, ledger and archive revisions. No unrelated dates
// or per-ticket requests are needed.
export async function readSettlementClosedHistory(db,actor,storeId,current,{start,end,dates}){
  const {revision,historyRevision,storage}=current;
  requireCondition(current.role==='admin'&&!current.profileId&&Number.isSafeInteger(historyRevision)&&
    storage?.ledgerSourceRevision===revision&&storage.ledgerRevision===historyRevision&&storage.ledgerFormat===1&&
    storage.ledgerOmittedDays===0&&storage.archiveSourceRevision===revision&&Number.isSafeInteger(storage.archiveRevision),
    409,'settlement-facts-scope','締め済み台帳の保存版を確認してください。');
  const records=[];
  for(const [kind,{name}] of Object.entries(closedLedgerTables)){
    const [a,b,c]=cursors[kind];
    // Compatibility extensions cannot affect exported amounts. Only retain
    // them for cancellations, whose archived copies are compared exactly.
    const columns=kind==='lines'?closedLedgerTables.lines.columns.map(column=>column==='line_payload'?
      `CASE WHEN EXISTS(SELECT 1 FROM np_closed_ledger_tickets t WHERE t.store_id=v.store_id AND t.business_date=v.business_date
        AND t.ordinal=v.record_ordinal AND t.record_kind='cancellation') THEN ${resolvedCancellationLine}
        ELSE json_remove(v.line_payload,'$.legacyExtension') || '' END`:'v.'+column).join(','):closedLedgerColumnsSql(kind,'v');
    let cursor=['',-1,-1,-1];
    for(;;){
      const rows=await readRows(db,`WITH access AS (
        SELECT s.id FROM np_stores s JOIN np_store_access m ON m.store_id=s.id AND m.uid=? AND m.role='admin'
        LEFT JOIN np_member_role_profiles p ON p.store_id=s.id AND p.uid=m.uid
        JOIN np_closed_ledger_projection l ON l.store_id=s.id AND l.source_revision=s.revision AND l.ledger_revision=? AND l.format_version=1 AND l.omitted_days=0
        JOIN np_archive_projection h ON h.store_id=s.id AND h.source_revision=s.revision AND h.archive_revision=? AND h.unindexed_days=0
        WHERE s.id=? AND s.revision=? AND p.profile_id IS NULL
      ), candidates AS (
        SELECT v.*,${a} AS ca,${b} AS cb,${c} AS cc FROM access x JOIN ${name} v ON v.store_id=x.id
        WHERE v.business_date BETWEEN ? AND ? AND (v.business_date,${a},${b},${c})>(?,?,?,?)
        ORDER BY v.business_date,ca,cb,cc LIMIT ${pageRows}
      ), payloads AS (
        SELECT v.business_date AS date,v.ca,v.cb,v.cc,json_array(${columns}) AS payload FROM candidates v
      ), bounded AS (
        SELECT *,SUM(length(CAST(payload AS BLOB))) OVER(ORDER BY date,ca,cb,cc) AS running_bytes,
          ROW_NUMBER() OVER(ORDER BY date,ca,cb,cc) AS row_number FROM payloads
      ) SELECT 'meta' AS tag,NULL AS date,NULL AS ca,NULL AS cb,NULL AS cc,NULL AS payload FROM access
      UNION ALL SELECT 'row',date,ca,cb,cc,payload FROM bounded WHERE running_bytes<=${pageBytes} OR row_number=1
      ORDER BY tag DESC,date,ca,cb,cc`,actor.uid,historyRevision,storage.archiveRevision,storeId,revision,start,end,...cursor);
      requireCondition(rows.filter(row=>row.tag==='meta').length===1,409,'settlement-facts-scope','取得中に営業データまたは権限が更新されました。');
      const page=rows.filter(row=>row.tag==='row');
      if(!page.length)break;
      for(const row of page){
        const next=[row.date,row.ca,row.cb,row.cc];
        if(compare(next,cursor)<=0)throw incomplete();
        cursor=next;records.push({row_kind:kind,payload:row.payload});
      }
    }
  }
  const result=reconstructClosedHistory(records,dates);
  requireCondition(closedHistoryCancellationsMatch({closedDays:result.closedDays,cancelledSettlements:current.state.cancelledSettlements},result.cancellations),
    503,'settlement-facts-incomplete',incomplete().message);
  return result;
}

// Completed visits are staged independently while the business day is open.
// Read the same receipt columns as the closed ledger, without legacy-only
// extensions that do not participate in settlement facts.
export async function readSettlementOpenArchive(db,actor,storeId,current){
  const date=current.state.day.date,revision=current.revision;
  requireCondition(current.role==='admin'&&!current.profileId&&current.storage?.activeTicketsOmitted&&current.storage.activeArchiveRollup,
    409,'settlement-facts-scope','営業中の完了伝票台帳を確認してください。');
  const records=[];
  for(const kind of ['tickets','lines','tenders']){
    const {name,columns}=openArchiveTables[kind], [a,b,c]=cursors[kind];
    let cursor=['',-1,-1,-1];
    for(;;){
      const cols=columns.map(col=>kind==='lines'&&col==='line_payload'?"(json_remove(v.line_payload,'$.legacyExtension') || '')":'v.'+col).join(',');
      const rows=await readRows(db,`WITH access AS (
        SELECT s.id FROM np_stores s JOIN np_store_access m ON m.store_id=s.id AND m.uid=? AND m.role='admin'
        LEFT JOIN np_member_role_profiles p ON p.store_id=s.id AND p.uid=m.uid WHERE s.id=? AND s.revision=? AND p.profile_id IS NULL
      ), candidates AS (
        SELECT v.*,${a} ca,${b} cb,${c} cc FROM access x JOIN ${name} v ON v.store_id=x.id
        WHERE v.business_date=? AND (v.business_date,${a},${b},${c})>(?,?,?,?)
        ORDER BY v.business_date,ca,cb,cc LIMIT ${pageRows}
      ), payloads AS (SELECT v.business_date date,v.ca,v.cb,v.cc,json_array(${cols}) payload FROM candidates v),
      bounded AS (SELECT *,SUM(length(CAST(payload AS BLOB))) OVER(ORDER BY date,ca,cb,cc) running_bytes,
        ROW_NUMBER() OVER(ORDER BY date,ca,cb,cc) row_number FROM payloads)
      SELECT 'meta' tag,NULL date,NULL ca,NULL cb,NULL cc,NULL payload FROM access
      UNION ALL SELECT 'row',date,ca,cb,cc,payload FROM bounded WHERE running_bytes<=${pageBytes} OR row_number=1
      ORDER BY tag DESC,date,ca,cb,cc`,actor.uid,storeId,revision,date,...cursor);
      requireCondition(rows.filter(row=>row.tag==='meta').length===1,409,'settlement-facts-scope','取得中に営業データまたは権限が更新されました。');
      const page=rows.filter(row=>row.tag==='row');if(!page.length)break;
      for(const row of page){
        const next=[row.date,row.ca,row.cb,row.cc];if(compare(next,cursor)<=0)throw incomplete();
        cursor=next;records.push({row_kind:kind,payload:row.payload});
      }
    }
  }
  const ticketRows=records.filter(row=>row.row_kind==='tickets'),ordinals=new Map();
  for(const [index,row] of ticketRows.entries()){
    const values=JSON.parse(row.payload),original=values[1];
    if(ordinals.has(original)||values[2]!=='visit')throw incomplete();
    ordinals.set(original,index);values[1]=index;row.payload=JSON.stringify(values);
  }
  for(const row of records.filter(row=>row.row_kind!=='tickets')){
    const values=JSON.parse(row.payload);
    if(!ordinals.has(values[1]))throw incomplete();
    values[1]=ordinals.get(values[1]);row.payload=JSON.stringify(values);
  }
  records.push({row_kind:'days',payload:JSON.stringify([date,JSON.stringify({date}),1,ticketRows.length,0])});
  const {closedDays}=reconstructClosedHistory(records,[date]);
  return closedDays[0].ticketSnapshots;
}
