import {ApiError,requireCondition} from './policy.mjs';
import {readRows} from './db-queries.mjs';
import {closedLedgerTables,projectPayrollClosedDays} from './closed-ledger.mjs';
import {validPayrollRangeRequest,buildScopedPayrollRange} from '../docs/scoped-payroll-range.mjs';

// Payroll period math reads only the requested business-date header, settled
// allocation and help-rotation snapshots. No item/tender detail is consumed
// by the dated (not monthly finalization) calculation. Keep a byte/count gate
// in SQL, before transferring any history into worker memory.
export const maxPayrollHistoryBytes=4*1024*1024;
export const maxPayrollHistoryRows=8000;
const incomplete=()=>new ApiError(503,'ledger-payroll-incomplete','締め済みの給与集計元データが一致しません。管理者へ確認してください。');
export function requirePayrollRange(range){
  requireCondition(validPayrollRangeRequest(range),400,'ledger-payroll-invalid','開始日・終了日（366日以内）と給与区分を指定してください。');
}

export async function calculateScopedPayrollRange(db,actor,storeId,current,range){
  requirePayrollRange(range);
  requireCondition(current?.role==='admin'&&!current.profileId,403,'forbidden','店舗管理者の権限が必要です。');
  requireCondition(current.revision>0&&current.state,409,'store-uninitialized','最初に店舗データを準備してください。');
  const {state,storage,historyRevision,revision}=current;
  const {start,end,kind='all'}=range;
  let calculatedState=state;
  if(storage?.historyOmitted){
    requireCondition(storage.format===3&&storage.ledgerRevision===historyRevision&&Number.isSafeInteger(historyRevision)&&
      storage.ledgerFormat===1&&storage.ledgerOmittedDays===0&&storage.archiveSourceRevision===revision&&storage.ledgerSourceRevision===revision&&Array.isArray(storage.externalEntry?.dates),422,'ledger-payroll-incomplete','給与集計に必要な履歴版を確認できません。');
    if(kind!=='staff'){
      const columns=table=>closedLedgerTables[table].columns.map(name=>'v.'+name).join(',');
      const rows=await readRows(db,`WITH access AS (
        SELECT s.id FROM np_stores s JOIN np_store_access a ON a.store_id=s.id AND a.uid=? AND a.role='admin'
        LEFT JOIN np_member_role_profiles p ON p.store_id=a.store_id AND p.uid=a.uid
        JOIN np_closed_ledger_projection l ON l.store_id=s.id AND l.source_revision=s.revision AND l.ledger_revision=? AND l.format_version=1 AND l.omitted_days=0
        JOIN np_archive_projection h ON h.store_id=s.id AND h.source_revision=s.revision AND h.unindexed_days=0
        WHERE s.id=? AND s.revision=? AND p.profile_id IS NULL
      ), records AS (
        SELECT 'days' AS kind,v.business_date AS date,json_array(${columns('days')}) AS payload
          FROM access a JOIN np_closed_ledger_days v ON v.store_id=a.id AND v.business_date BETWEEN ? AND ?
        UNION ALL SELECT 'tickets',v.business_date,json_array(${columns('tickets')}) FROM access a
          JOIN np_closed_ledger_tickets v ON v.store_id=a.id AND v.business_date BETWEEN ? AND ?
      ), indexes AS (
        SELECT i.business_date FROM access a JOIN np_archive_days i ON i.store_id=a.id AND i.business_date BETWEEN ? AND ?
      ), budget AS (SELECT COUNT(*) AS rows,COALESCE(SUM(length(CAST(payload AS BLOB))),0) AS bytes FROM records),
      differences AS (SELECT (SELECT COUNT(*) FROM records WHERE kind='days' AND date NOT IN (SELECT business_date FROM indexes))+
        (SELECT COUNT(*) FROM indexes WHERE business_date NOT IN (SELECT date FROM records WHERE kind='days')) AS total)
      SELECT 'meta' AS kind,NULL AS date,json_array(b.rows,b.bytes,d.total) AS payload FROM access a CROSS JOIN budget b CROSS JOIN differences d
        UNION ALL SELECT r.kind,r.date,r.payload FROM records r CROSS JOIN budget b WHERE b.rows<=${maxPayrollHistoryRows} AND b.bytes<=${maxPayrollHistoryBytes}`,
        actor.uid,historyRevision,storeId,revision,start,end,start,end,start,end);
      const meta=rows.find(row=>row.kind==='meta');
      requireCondition(meta&&rows.filter(row=>row.kind==='meta').length===1,409,'ledger-payroll-stale','営業データまたは履歴が更新されました。集計をやり直してください。');
      let count,bytes,differences;try{[count,bytes,differences]=JSON.parse(meta.payload);}catch{throw incomplete();}
      requireCondition(Number.isSafeInteger(count)&&count>=0&&Number.isSafeInteger(bytes)&&bytes>=0&&differences===0,503,'ledger-payroll-incomplete',incomplete().message);
      requireCondition(count<=maxPayrollHistoryRows&&bytes<=maxPayrollHistoryBytes,413,'ledger-payroll-range-size','指定期間の給与集計元データが多すぎます。期間を短くして集計してください。');
      requireCondition(rows.length===count+1,503,'ledger-payroll-incomplete',incomplete().message);
      // The manifest is an additional independent date coverage check. The
      // archive index and ledger cannot both omit one date and silently pass.
      const dates=storage.externalEntry.dates.filter(date=>date>=start&&date<=end);
      const closedDays=projectPayrollClosedDays(rows.filter(row=>row.kind!=='meta'),dates);
      // A closed date's normalized ledger is authoritative; don't let the
      // engine's compatibility override with a duplicate current-floor cache.
      calculatedState={...state,closedDays,...(state.day.status==='closed'&&dates.includes(state.day.date)&&{tickets:[]})};
    }
  }
  try{return buildScopedPayrollRange(calculatedState,range,storage?.historyOmitted?'indexed':'stored',revision,storage?.historyOmitted?historyRevision:null);}
  catch(error){if(error instanceof ApiError)throw error;throw new ApiError(422,'ledger-payroll-calculation',error.message);}
}
