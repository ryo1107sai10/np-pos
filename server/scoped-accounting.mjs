import {ApiError,requireCondition} from './policy.mjs';
import {readRows} from './db-queries.mjs';
import {closedLedgerTables,projectAccountingClosedDays} from './closed-ledger.mjs';
import {validAccountingRange,buildScopedAccounting} from '../docs/scoped-accounting.mjs';

export const maxAccountingInputBytes=4*1024*1024;
export const maxAccountingInputRows=12000;
export function requireAccountingRange(range){
 requireCondition(validAccountingRange(range),400,'ledger-accounting-invalid','366日以内の期間と出力形式を指定してください。');
}
export async function calculateScopedAccounting(db,actor,storeId,current,range,expectedRevision){
 requireAccountingRange(range);
 requireCondition(current?.role==='admin'&&!current.profileId,403,'forbidden','店舗管理者の権限が必要です。');
 requireCondition(current.revision>0&&current.state,409,'store-uninitialized','先に店舗データを準備してください。');
 requireCondition(Number.isSafeInteger(expectedRevision)&&current.revision===expectedRevision,409,'revision-conflict','最新の営業データを取得してから出力してください。');
 const {state,storage,revision,historyRevision}=current,{start,end,format}=range;
 let calculatedState=state,storeName;
 if(storage?.historyOmitted){
  requireCondition(storage.format===3&&storage.ledgerSourceRevision===revision&&storage.ledgerFormat===1&&storage.ledgerOmittedDays===0&&
    Number.isSafeInteger(historyRevision)&&storage.ledgerRevision===historyRevision&&storage.archiveSourceRevision===revision&&Number.isSafeInteger(storage.archiveRevision)&&Array.isArray(storage.externalEntry?.dates),422,'ledger-accounting-incomplete','締め済み履歴の整合性を確認してください。');
  const columns=kind=>closedLedgerTables[kind].columns.map(name=>'v.'+name).join(',');
  const extra=format==='cash'?'':`
   UNION ALL SELECT 'tickets',v.business_date,json_array(${columns('tickets')}) FROM access a JOIN np_closed_ledger_tickets v ON v.store_id=a.id AND v.business_date BETWEEN ? AND ?
   UNION ALL SELECT 'tenders',v.business_date,json_array(${columns('tenders')}) FROM access a JOIN np_closed_ledger_tenders v ON v.store_id=a.id AND v.business_date BETWEEN ? AND ?`;
  const rows=await readRows(db,`WITH access AS (
     SELECT s.id,s.name FROM np_stores s JOIN np_store_access a ON a.store_id=s.id AND a.uid=? AND a.role='admin'
     LEFT JOIN np_member_role_profiles p ON p.store_id=a.store_id AND p.uid=a.uid
     JOIN np_closed_ledger_projection l ON l.store_id=s.id AND l.source_revision=s.revision AND l.ledger_revision=? AND l.format_version=1 AND l.omitted_days=0
     JOIN np_archive_projection h ON h.store_id=s.id AND h.source_revision=s.revision AND h.archive_revision=? AND h.unindexed_days=0
     WHERE s.id=? AND s.revision=? AND p.profile_id IS NULL
    ), records AS (
     SELECT 'days' AS kind,v.business_date AS date,json_array(${columns('days')}) AS payload FROM access a JOIN np_closed_ledger_days v ON v.store_id=a.id AND v.business_date BETWEEN ? AND ?
     ${extra}
    ), indexes AS (SELECT i.business_date FROM access a JOIN np_archive_days i ON i.store_id=a.id AND i.business_date BETWEEN ? AND ?),
    budget AS (SELECT COUNT(*) AS rows,COALESCE(SUM(length(CAST(payload AS BLOB))),0) AS bytes FROM records),
    differences AS (SELECT (SELECT COUNT(*) FROM records WHERE kind='days' AND date NOT IN (SELECT business_date FROM indexes))+
       (SELECT COUNT(*) FROM indexes WHERE business_date NOT IN (SELECT date FROM records WHERE kind='days')) AS total)
    SELECT 'meta' AS kind,NULL AS date,json_array(a.name,b.rows,b.bytes,d.total) AS payload FROM access a CROSS JOIN budget b CROSS JOIN differences d
    UNION ALL SELECT r.kind,r.date,r.payload FROM records r CROSS JOIN budget b WHERE b.rows<=${maxAccountingInputRows} AND b.bytes<=${maxAccountingInputBytes}`,
    actor.uid,historyRevision,storage.archiveRevision,storeId,revision,start,end,...(format==='cash'?[]:[start,end,start,end]),start,end);
  const meta=rows.filter(row=>row.kind==='meta');
  requireCondition(meta.length===1,409,'ledger-accounting-stale','取得中に営業データまたは担当権限が変更されました。再取得してください。');
  let count,size,diff;
  try{[storeName,count,size,diff]=JSON.parse(meta[0].payload);}catch{throw new ApiError(503,'ledger-accounting-incomplete','履歴の照合に失敗しました。');}
  requireCondition(typeof storeName==='string'&&Number.isSafeInteger(count)&&count>=0&&Number.isSafeInteger(size)&&size>=0&&diff===0,503,'ledger-accounting-incomplete','締め済み履歴の件数・日付が一致しません。');
  requireCondition(count<=maxAccountingInputRows&&size<=maxAccountingInputBytes,413,'ledger-accounting-range-size','対象の明細量が多すぎます。期間を短くしてください。');
  requireCondition(rows.length===count+1,503,'ledger-accounting-incomplete','締め済み明細の件数が一致しません。');
  const dates=storage.externalEntry.dates.filter(date=>date>=start&&date<=end);
  const closedDays=projectAccountingClosedDays(rows.filter(row=>row.kind!=='meta'),dates,{cashOnly:format==='cash',cancellations:state.cancelledSettlements});
  calculatedState={...state,closedDays};
 }else{
  const rows=await readRows(db,`SELECT s.name FROM np_stores s JOIN np_store_access a ON a.store_id=s.id AND a.uid=? AND a.role='admin'
    LEFT JOIN np_member_role_profiles p ON p.store_id=a.store_id AND p.uid=a.uid WHERE s.id=? AND s.revision=? AND p.profile_id IS NULL`,actor.uid,storeId,revision);
  requireCondition(rows.length===1&&typeof rows[0].name==='string',409,'ledger-accounting-stale','取得中に営業データまたは担当権限が変更されました。再取得してください。');
  storeName=rows[0].name;
 }
 try{return buildScopedAccounting(calculatedState,range,{source:storage?.historyOmitted?'indexed':'stored',revision,historyRevision:storage?.historyOmitted?historyRevision:null,storeName,storeId});}
 catch(error){if(error instanceof ApiError)throw error;throw new ApiError(422,'ledger-accounting-calculation',error.message);}
}
