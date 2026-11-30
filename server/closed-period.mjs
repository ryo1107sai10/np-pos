import {ApiError,requireCondition} from './policy.mjs';
import {readRows} from './db-queries.mjs';
import {closedPeriodFields,aggregateClosedPeriod,validClosedPeriodRange,maxClosedPeriodDays} from '../docs/closed-period.mjs';

// One authorization + version + date-coverage snapshot; only whitelisted
// integer values are transferred, never day_payload, tickets or client data.
// Both the exact ledger and the separate day index must be current and cover
// the same dates. Legacy/incomplete projections cannot masquerade as 0 sales.
export async function readClosedPeriod(db,actor,storeId,{start,end,revision=null}={}){
  requireCondition(validClosedPeriodRange(start,end)&& (revision===null||Number.isSafeInteger(revision)&&revision>=0),400,'ledger-period-invalid','開始営業日から終了営業日まで、366日以内で指定してください。');
  const columns=Object.entries(closedPeriodFields).map(([field,path])=>`CASE WHEN json_type(d.day_payload,'$.${path}')='integer' THEN json_extract(d.day_payload,'$.${path}') ELSE NULL END AS ${field}`).join(',');
  const rows=await readRows(db,`WITH access AS (
    SELECT s.id,s.revision,m.role,p.source_revision,p.ledger_revision,p.format_version,p.omitted_days,
      a.source_revision AS archive_source_revision,a.unindexed_days
    FROM np_stores s JOIN np_store_access m ON m.store_id=s.id AND m.uid=?
    LEFT JOIN np_closed_ledger_projection p ON p.store_id=s.id LEFT JOIN np_archive_projection a ON a.store_id=s.id WHERE s.id=?
  ), eligible AS (SELECT * FROM access WHERE role='admin' AND source_revision=revision AND archive_source_revision=revision
    AND format_version=1 AND omitted_days=0 AND unindexed_days=0 AND (? IS NULL OR ledger_revision=?)),
  d AS (SELECT l.* FROM eligible e JOIN np_closed_ledger_days l ON l.store_id=e.id AND l.business_date BETWEEN ? AND ?),
  indexed AS (SELECT i.business_date FROM eligible e JOIN np_archive_days i ON i.store_id=e.id AND i.business_date BETWEEN ? AND ?),
  mismatches AS (SELECT (SELECT COUNT(*) FROM d WHERE business_date NOT IN (SELECT business_date FROM indexed)) +
    (SELECT COUNT(*) FROM indexed WHERE business_date NOT IN (SELECT business_date FROM d)) AS total)
  SELECT a.role,a.revision,a.source_revision,a.ledger_revision,a.format_version,a.omitted_days,a.archive_source_revision,a.unindexed_days,
    (SELECT total FROM mismatches) AS mismatched_dates,d.business_date AS date,
    CASE WHEN d.business_date IS NOT NULL AND json_type(d.day_payload,'$')='object' AND json_type(d.day_payload,'$.date')='text'
      AND json_extract(d.day_payload,'$.date')=d.business_date AND json_type(d.day_payload,'$.ticketSnapshots') IS NULL
      AND (d.snapshot_present=1 OR d.snapshot_present=0 AND d.visit_count=0) THEN 1 ELSE 0 END AS header_ok,
    ${columns} FROM access a LEFT JOIN d ON a.role='admin' ORDER BY d.business_date DESC LIMIT ?`,
    actor.uid,storeId,revision,revision,start,end,start,end,maxClosedPeriodDays+1);
  const access=rows[0];
  requireCondition(access,403,'store-access','この店舗へのアクセス権がありません。');
  requireCondition(access.role==='admin',403,'forbidden','店舗管理者の権限が必要です。');
  requireCondition(access.source_revision===access.revision&&access.archive_source_revision===access.revision&&access.format_version===1
    &&access.omitted_days===0&&access.unindexed_days===0&&Number.isSafeInteger(access.ledger_revision),422,'ledger-period-incomplete','保存済みの履歴索引が不完全です。確定集計を表示しません。');
  requireCondition(revision===null||revision===access.ledger_revision,409,'ledger-revision','履歴が更新されました。最新の期間集計を開き直してください。');
  requireCondition(access.mismatched_dates===0&&rows.every(row=>row.date==null||row.header_ok===1),503,'ledger-period-incomplete','締め済み履歴の日付または集計情報を確認してください。');
  try{return {source:'indexed',revision:access.ledger_revision,...aggregateClosedPeriod(rows.filter(row=>row.date!=null),start,end)};}
  catch(error){throw new ApiError(422,'ledger-period-invalid',error.message);}
}
