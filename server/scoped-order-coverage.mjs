import {cashCoverageSql,verifyCashCoverage} from './operational-ledger.mjs';
import {inventoryCoverageSql,verifyInventoryScopeCoverage} from './inventory-ledger.mjs';
import {requireCondition} from './policy.mjs';
import {resultRow} from './db-queries.mjs';

// The order reducer cannot edit closed days or photos. Before applying an
// online concurrent order, verify the same canonical row coverage as
// scopeFacts, but don't calculate reports or project customer records that
// this request does not return until after the write. The current revision,
// membership/role, and ledger/archive versions fence the read.
export async function verifyScopedOrderCoverage(db,actor,storeId,current){
  const {storage,revision,historyRevision,role}=current;
  const row=await resultRow(db,`SELECT
      (SELECT COUNT(*) FROM np_closed_ledger_days d WHERE d.store_id=s.id) AS days
      ${storage.mediaNormalized?', (SELECT json_array(COUNT(*),COALESCE(SUM(h.byte_count),0)) FROM np_customer_media h WHERE h.store_id=s.id) AS media':''}
      ${storage.inventoryNormalized?', '+inventoryCoverageSql('s.id')+' AS inventory':''}
      ${storage.cashNormalized?', '+cashCoverageSql('s.id')+' AS cash':''}
    FROM np_stores s
    JOIN np_store_access m ON m.store_id=s.id AND m.uid=? AND m.role=?
    LEFT JOIN np_member_role_profiles p ON p.store_id=m.store_id AND p.uid=m.uid
    JOIN np_closed_ledger_projection l ON l.store_id=s.id AND l.source_revision=s.revision AND l.ledger_revision=? AND l.format_version=1 AND l.omitted_days=0
    JOIN np_archive_projection a ON a.store_id=s.id AND a.source_revision=s.revision AND a.archive_revision=? AND a.unindexed_days=0
    WHERE s.id=? AND s.revision=? AND p.profile_id IS NULL`,actor.uid,role,historyRevision,storage.archiveRevision,storeId,revision);
  requireCondition(row?.days===storage.externalEntry.dates.length,409,'live-scope-stale','営業データまたは履歴が更新されました。再取得してください。');
  if(storage.cashNormalized)verifyCashCoverage(storage,row?.cash);
  if(storage.inventoryNormalized)verifyInventoryScopeCoverage(storage,revision,current.state,row?.inventory);
  if(storage.mediaNormalized){
    let media;try{media=JSON.parse(row.media);}catch{}
    requireCondition(Array.isArray(media)&&media.length===2&&media[0]===storage.mediaCount&&media[1]===storage.mediaBytes,
      503,'customer-media-incomplete','顧客画像の保存件数または容量が一致しません。管理者に連絡してください。');
  }
}
