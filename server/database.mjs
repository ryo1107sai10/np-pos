import {auditActionIds,auditDateBounds,auditQuery,auditQueryLimit} from '../docs/audit-filters.mjs';
import {isFloorBookingCommand} from '../docs/floor-queue.mjs';
import {bookingEntryFromManifest,bookingOmissionThreshold,readBookingRows,writeBookingRows,readBookingPage} from './booking-ledger.mjs';
import {normalizeArchiveExtensions,closedLineExtensions} from './archive-line-extensions.mjs';
import {printEntryFromManifest,printOmissionThreshold,readPrintRows,writePrintRows,preparePrintCommand,readPrintPage,readPrintLatest} from './print-ledger.mjs';
import {storeConfigEntriesFromManifest,storeConfigShouldOmit,storeConfigOmissionSql,readStoreConfigRows,writeStoreConfigRows,readStoreConfigRecord} from './store-config-ledger.mjs';
import {configRuleEntriesFromManifest,configRuleBytes,configRuleOmissionThreshold,configRuleOmissionSql,configRuleMutationTypes,prepareConfigRuleMutation,readConfigRuleRows,writeConfigRuleRows,readConfigRuleRecord,readEffectiveConfigRule,readConfigRulePage} from './config-rule-ledger.mjs';
import {profileEntryFromManifest,profileOmissionSql,customerProfileBytes,profileOmissionThreshold,readProfileRows,writeProfileRows,preserveProfileExtensions} from './customer-profiles.mjs';
import {masterEntriesFromManifest,masterOmissionSql,masterArchivedBytes,masterOmissionThreshold,masterDetailsShouldOmit,masterDetailOmissionSql,readMasterCatalogRows,writeMasterCatalogRows,readMasterRecord} from './master-catalog.mjs';
import {prepareTargetedVisitScope,prepareTargetedCommand,focusTargetedVisit,finalizeTargetedCommand,writeTargetedVisitRows} from './targeted-visit-scope.mjs';
import {prepareActiveArchive,writeActiveArchiveRows,appendActiveArchiveClose} from './active-ticket-scope.mjs';
import {nativeTicketEntryFromManifest,nativeTicketOmissionSql,closedTicketOmissionThreshold,activeTicketOmissionThreshold,targetedTicketThreshold,activeTicketBytes,nativeActiveStatus,readNativeTicketRows,verifyNativeTicketCoverage,verifyClosedTicketCache,writeNativeTicketRows,readNativeTicketPage,readCompletedTicketPage,readFocusedNativeTicket} from './live-ticket-ledger.mjs';
import {scheduleEntriesFromManifest,scheduleOmissionSql,scheduleBytes,scheduleOmissionThreshold,readScheduleSnapshotRows,readSchedulePage,writeScheduleRows,verifyScheduleCoverage} from './work-schedule.mjs';
import {prepareActiveSchedule,hydrateDailyWorkRange,hydratePayrollDailyWork,hydrateScheduleCommand,finalizeScheduleScope} from './schedule-scope.mjs';
import {prepareActiveAttendance,attendancePersonForCommand,hydrateAttendanceForSelection,hydratePayrollAttendance,finalizeAttendanceScope,castAttendanceCommands,castAttendanceSection,staffAttendanceSection} from './attendance-scope.mjs';
import {getStaffPayrollDraft,previewStaffPayroll} from '../docs/staff-payroll.mjs';
import {isPayrollMonth} from '../docs/payroll.mjs';
import {relationalEntityReadSql,readRelationalPage,payrollOmissionSql,verifyOmittedPayrollParts,readPersonPayrollRecords,payrollRecordSections,attendanceRecordSections,attendanceOmissionSql} from './operational-relations.mjs';
import {operationalRowKind,cashRowKind,operationalEntityReadSql,cashEntityReadSql,writeOperationalRecords,readCashRangeContext,cashCoverageSql,verifyCashCoverage,operationalManifestPrefix,operationalRecord} from './operational-ledger.mjs';
import {calculateScopedCastPayrollPreview,readCastPayrollMonthContext,requireCastPayrollSelection,verifyScopedCastPayrollMutation} from './scoped-cast-payroll.mjs';
import {verifyScopedStaffPayrollMutation} from './scoped-staff-payroll.mjs';
import {requireAccountingRange,calculateScopedAccounting} from './scoped-accounting.mjs';
import {readSettlementClosedHistory,readSettlementOpenArchive} from './scoped-settlement-facts.mjs';
import {archivedCashCommands} from '../docs/archived-cash.mjs';
import {verifyScopedOrderCoverage} from './scoped-order-coverage.mjs';
import {scopedCancellationMutation} from '../docs/scoped-settlement.mjs';
import {archivedTenderCommand} from '../docs/scoped-tender.mjs';
import {readScopedTenderContext,scopedTenderReplacementStatements,scopedTenderCasSql,scopedTenderCasArgs} from './scoped-tender.mjs';
import { refundApprovalCommands,refundApprovalEntry } from '../docs/refund-approval.mjs';
import {guestSessionIdPattern,guestTokenPattern,hashGuestToken,getGuestSession,guestPublicView,submitGuestOrder,invalidateGuestSessions} from '../docs/guest-orders.mjs';
import {consumeRequestLimit} from './request-limits.mjs';
import {calculateScopedPayrollRange,requirePayrollRange} from './scoped-payroll.mjs';
import { getProfitAnalysis, isProfitMonth } from '../docs/profit-analysis.mjs';
import { buildSettlementFacts } from '../docs/settlement-facts.mjs';
import { apply, createDemo } from '../docs/engine.mjs';
import { getNextAutoExtensionAt } from '../docs/auto-extension.mjs';
import { getMonthlyReportSales, getReportDay, isReportDate } from '../docs/report-period.mjs';
import { getCustomRole, isCustomRoleId,roleGroupAllowed } from '../docs/role-policy.mjs';
import { staffPayrollMemberRoles } from '../docs/staff-payroll.mjs';
import { isConcurrentOrder, isConcurrentSettlement, orderConcurrencyWindow } from '../docs/order-concurrency.mjs';
import { ApiError, canOperate, projectState, requireCondition, roles, validateSnapshot, verifyCommand } from './policy.mjs';
import { batchSnapshotReads, emailAddress, prepared, readRows, resultRow } from './db-queries.mjs';
import {enforceAdminMfa,enforceRouteMfa} from './mfa-policy.mjs';
import { defaultOwnerStoreLimit } from './request-limits.mjs';
import { securityBatch, securityRow } from './security-events.mjs';
import { groupInviteAcceptance } from './store-groups.mjs';
import { captureLineJobs } from './line-notifications.mjs';
import { verifyAuditPage } from './audit-integrity.mjs';

import { decodeStoreSections, encodeStoreSections, normalizedHistoryReadSql, storeStorageUsage, maxFullStateBytes, storageUsageFromManifest, normalizedSectionManifestPrefix, normalizedMarkerMatchSql, isNormalizedManifest } from './state-storage.mjs';
import { appendArchiveIndexStatements,archiveIndexStatements,readArchive } from './archive-history.mjs';
import {appendClosedLedgerStatements,closedLedgerStatements,readClosedLedger} from './closed-ledger.mjs';
import {movementLedgerStatements,inventoryLedgerEntityReadSql,inventoryLedgerRowKind,inventoryScopeFenceMatches,inventoryCoverageSql,verifyInventoryCoverageForStore,readScopedVoidReturns,requireUnlinkedInventoryCash,normalizeInventoryLedger,inventorySnapshotPayload} from './inventory-ledger.mjs';
import {readScopedRegisterHeader,readScopedCashHeader,scopedRegisterReplacementStatements} from './scoped-register.mjs';
import {customerMediaEntityReadSql,customerMediaRowKind,readScopedCustomerMedia,writeCustomerMediaStatements} from './customer-media.mjs';
import {canUseLiveScope,verifyScopedCommand,scopeFacts,scopedOpenContext,scopedCommandsFor,scopedOmissions,projectScopedState,liveScopeThreshold} from './live-scope.mjs';
// Bound CAS retries when independent visits or ordinary orders contend.
const maxOrderWriteRetries = 9;
// A bounded advisory lane smooths bursts that happen to reach the same Worker
// isolate. It stores ONLY short-lived contention metadata, never request I/O,
// actor records, business state, or an operation promise. Every invocation
// still reads and writes through its own D1 binding and database revision CAS.
// Other isolates, an expired lane, or an aborted request simply use normal CAS.
const localOrderLanes = new Map();
const localLaneLimit = 128;
const localLaneLeaseMs = 1_000;
async function withLocalOrderLane(storeId, run, {waitMs=500,leaseMs=localLaneLeaseMs}={}) {
  const token=Symbol(),began=Date.now();
  for(let attempt=0; attempt<Math.ceil(waitMs/10); attempt++) {
    const now=Date.now(),held=localOrderLanes.get(storeId);
    if(!held||held.expires<=now) {
      if(!held&&localOrderLanes.size>=localLaneLimit) {
        for(const [id,lane] of localOrderLanes)if(lane.expires<=now)localOrderLanes.delete(id);
        if(localOrderLanes.size>=localLaneLimit)return run();
      }
      localOrderLanes.set(storeId,{token,expires:now+leaseMs});
      const release=()=>{if(localOrderLanes.get(storeId)?.token===token)localOrderLanes.delete(storeId);};
      try{return await run(release);}
      finally{release();}
    }
    if(now-began>=waitMs)break;
    // This timer belongs to the calling request; it does not await anything
    // created by another request, and falls back after a bounded wait.
    await new Promise(resolve=>setTimeout(resolve,10));
  }
  return run();
}
const textEncoder = new TextEncoder();
const automaticExtensionActor = Object.freeze({uid:'np-system:auto-extension',email:'自動延長（サーバー）'});

function storeResponse(row) {
  return { id: row.id, name: row.name, role: row.role, hasState: row.revision > 0, ...profileResponse(row) };
}

function profileResponse({profile_id:profileId}) {
  return profileId ? {profileId} : {};
}

function memberRequired(row) {
  requireCondition(row, 403, 'store-access', 'この店舗へのアクセス権がありません。');
  return row;
}

function adminRequired(row) {
  requireCondition(row.role === 'admin', 403, 'forbidden', '店舗管理者の権限が必要です。');
  return row;
}

export async function listStores(db, actor) {
  await securityBatch(db,actor,'accept-invitation',[
    prepared(db, `INSERT INTO np_members (store_id, uid, email, role)
      SELECT invite.store_id, ?, invite.email, invite.role FROM np_invites invite
      WHERE invite.email = ?
      AND NOT EXISTS (SELECT 1 FROM np_store_access_blocks b WHERE b.store_id = invite.store_id
        AND (b.uid = ? OR b.email = invite.email) AND (b.uid <> ? OR b.invite_id IS NOT invite.id))
      ON CONFLICT DO NOTHING`, actor.uid, actor.email, actor.uid, actor.uid),
    prepared(db, `DELETE FROM np_store_access_blocks
      WHERE uid = ? AND EXISTS (
        SELECT 1 FROM np_invites i JOIN np_members m ON m.store_id = i.store_id AND m.uid = ? AND m.email = i.email
        WHERE i.store_id = np_store_access_blocks.store_id AND i.id = np_store_access_blocks.invite_id AND i.email = ?
      )`, actor.uid, actor.uid, actor.email),
    prepared(db, `INSERT INTO np_member_role_profiles (store_id, uid, profile_id)
      SELECT m.store_id, m.uid, p.profile_id FROM np_invite_role_profiles p JOIN np_invites i ON i.id = p.invite_id
      JOIN np_members m ON m.store_id = i.store_id AND m.email = i.email AND m.role = i.role
      JOIN np_store_access a ON a.store_id = m.store_id AND a.uid = m.uid AND a.source = 'direct'
      WHERE m.uid = ? AND m.email = ? ON CONFLICT DO NOTHING`,actor.uid,actor.email),
    prepared(db, `DELETE FROM np_invites
      WHERE email = ? AND EXISTS (SELECT 1 FROM np_members m
        WHERE m.store_id = np_invites.store_id AND m.uid = ? AND m.email = ?)`, actor.email, actor.uid, actor.email),
    ...groupInviteAcceptance(db, actor),
  ]);
  const rows = await readRows(db, `SELECT s.id, s.name, s.revision, m.role, p.profile_id
    FROM np_store_access m JOIN np_stores s ON s.id = m.store_id
    LEFT JOIN np_member_role_profiles p ON p.store_id = m.store_id AND p.uid = m.uid
    WHERE m.uid = ?
    ORDER BY s.created_at, s.id`, actor.uid);
  if(rows.some(row=>row.role==='admin'))enforceAdminMfa(actor,'admin');
  return { stores: rows.map(storeResponse) };
}

export async function getStoreOverview(db, actor, {month}={}) {
  requireCondition(month==null||isProfitMonth(month),400,'invalid-month','集計月を確認してください。');
  const limit = 20;
  const rows = await readRows(db,`SELECT s.id,s.name FROM np_members m JOIN np_stores s ON s.id = m.store_id
    WHERE m.uid = ? AND m.role = 'admin' ORDER BY s.created_at,s.id LIMIT ?`,actor.uid,limit + 1);
  const stores = [];
  for (const {id,name} of rows.slice(0,limit)) {
    let current;
    try { const bounded=await prefersOperationalScope(db,actor,id);current = await snapshot(db,actor,id,null,null,{selectLargeScope:!bounded,omitExternalHistory:bounded,omitCustomerMedia:bounded,allowLiveScope:true,allowHistoryReadOnly:true});
    }
    catch (error) {
      if (error instanceof ApiError && error.code === 'store-access') continue;
      throw error;
    }
    if (current.role !== 'admin') continue;
    if(current.storage?.historyOmitted||current.historyReadOnly){
      const state=current.state;let facts=null,selected=null;
      if(canUseLiveScope(current))try{
        facts=await scopeFacts(db,actor,id,current);
        if(month)selected=month===state.day.date.slice(0,7)?facts:await scopeFacts(db,actor,id,current,{month});
      }catch(error){if(!['live-scope-stale','live-scope-unavailable'].includes(error.code))throw error;}
      stores.push({id,name,date:state?.day?.date??null,status:state?.day?.status??'unknown',dailySales:facts?.dailySales??null,monthlySales:facts?.floorMonthSales??null,hasState:true,...(month&&{comparison:{month,gross:selected?.floorMonthSales??null,profit:null,breakEven:null}})});continue;
    }
    const {date,status} = current.state.day;
    const day = getReportDay(current.state,date);
    const dailySales = day?.current.sales ?? 0;
    let comparison;
    if(month&&current.revision>0){const p=getProfitAnalysis(current.state,month);comparison={month,days:p.days,gross:p.gross,netSales:p.netSales,profit:p.profit,breakEven:p.breakEven,missing:p.missing};}
    stores.push({id,name,date,status,dailySales,monthlySales:getMonthlyReportSales(current.state,date.slice(0,7),day?.current),
      hasState:current.revision > 0,...(comparison&&{comparison})});
  }
  const comparison=month?{month,gross:stores.some(row=>row.hasState&&row.comparison?.gross==null)?null:stores.reduce((sum,row)=>sum+(row.comparison?.gross??0),0),
    profit:rows.length<=limit&&stores.length>0&&stores.every(row=>row.comparison?.profit!=null)?stores.reduce((sum,row)=>sum+row.comparison.profit,0):null}:null;
  return {stores,...(comparison&&{comparison}),...(rows.length > limit && {truncated:true})};
}

export async function createStore(db, actor, name, {maxOwned=defaultOwnerStoreLimit}={}) {
  const label = typeof name === 'string' ? name.trim() : '';
  requireCondition(label.length > 0 && label.length <= 60 && !/[\u0000-\u001f]/.test(label),
    400, 'invalid-store-name', '店舗名を入力してください。');
  const id = crypto.randomUUID();
  const [created]=await securityBatch(db,actor,'create-store',[
    prepared(db, `INSERT INTO np_stores (id,name,owner_uid,created_at)
      SELECT ?,?,?,? WHERE (SELECT COUNT(*) FROM np_stores WHERE owner_uid=?)<? RETURNING id`, id,label,actor.uid,Date.now(),actor.uid,maxOwned),
    prepared(db, `INSERT INTO np_members (store_id,uid,email,role) SELECT ?,?,?,'admin' WHERE EXISTS(SELECT 1 FROM np_stores WHERE id=? AND owner_uid=?)`, id,actor.uid,actor.email,id,actor.uid),
  ]);
  requireCondition(created.results?.length,409,'store-quota','作成できる店舗数の上限に達しました。店舗管理者にご確認ください。');
  return { store: { id, name: label, role: 'admin', hasState: false } };
}

function findMembership(db, actor, storeId) {
  return resultRow(db, `SELECT s.id, s.owner_uid, s.revision, m.role, p.profile_id FROM np_stores s
    INNER JOIN np_store_access m ON m.store_id = s.id
    LEFT JOIN np_member_role_profiles p ON p.store_id = m.store_id AND p.uid = m.uid
    WHERE s.id = ? AND m.uid = ?`, storeId, actor.uid);
}

export async function listMembers(db, actor, storeId) {
  const store = adminRequired(memberRequired(await findMembership(db, actor, storeId)));
  const [members, invites, blocks] = await db.batch([
    prepared(db, `SELECT m.uid, m.email, m.role, m.source, p.profile_id, (m.uid = s.owner_uid) AS is_primary
      FROM np_store_access m JOIN np_stores s ON s.id = m.store_id
      LEFT JOIN np_member_role_profiles p ON p.store_id = m.store_id AND p.uid = m.uid
      WHERE m.store_id = ? AND EXISTS (SELECT 1 FROM np_store_access a WHERE a.store_id = m.store_id AND a.uid = ? AND a.role = 'admin')
      ORDER BY is_primary DESC, m.email`, storeId, actor.uid),
    prepared(db, `SELECT i.id, i.email, i.role, p.profile_id FROM np_invites i
      LEFT JOIN np_invite_role_profiles p ON p.invite_id = i.id WHERE i.store_id = ?
      AND EXISTS (SELECT 1 FROM np_store_access a WHERE a.store_id = i.store_id AND a.uid = ? AND a.role = 'admin')
      ORDER BY i.created_at, i.id`, storeId, actor.uid),
    prepared(db, `SELECT b.uid, b.email, gm.role AS group_role FROM np_store_access_blocks b
      LEFT JOIN np_group_stores gs ON gs.store_id = b.store_id
      LEFT JOIN np_group_members gm ON gm.group_id = gs.group_id AND gm.uid = b.uid
      WHERE b.store_id = ? AND EXISTS (SELECT 1 FROM np_store_access a WHERE a.store_id = b.store_id AND a.uid = ? AND a.role = 'admin')
      ORDER BY b.email`, storeId, actor.uid),
  ]);
  requireCondition(members.results?.length, 403, 'forbidden', '店舗管理者の権限が必要です。');
  return {
    members: members.results.map(({ is_primary, profile_id, ...member }) => ({ ...member, primary: Boolean(is_primary), ...profileResponse({profile_id}) })),
    invites: (invites.results ?? []).map(({profile_id,...invite}) => ({...invite,...profileResponse({profile_id})})),
    blocks: (blocks.results ?? []).map(({group_role, ...block}) => ({...block, groupRole:group_role})),
    canRestore: store.owner_uid === actor.uid,
  };
}

async function resolveStoreRole(db,actor,storeId,choice) {
  if (roles.has(choice)) return {role:choice,profileId:null,profileRevision:null};
  requireCondition(isCustomRoleId(choice),400,'invalid-role','権限を選択してください。');
  const {state,revision} = adminRequired(await snapshot(db,actor,storeId));
  const profile = getCustomRole(state,choice);
  requireCondition(profile,409,'role-not-found','カスタム役職が見つかりません。最新の設定を確認してください。');
  return {role:profile.base,profileId:choice,profileRevision:revision};
}

function assignMemberProfile(db,storeId,uid,profileId,condition,args) {
  return profileId ? prepared(db,`INSERT INTO np_member_role_profiles (store_id,uid,profile_id)
    SELECT ?,?,? WHERE ${condition} ON CONFLICT (store_id,uid) DO UPDATE SET profile_id = excluded.profile_id`,
  storeId,uid,profileId,...args)
    : prepared(db,`DELETE FROM np_member_role_profiles WHERE store_id = ? AND uid = ? AND ${condition}`,storeId,uid,...args);
}

export async function inviteMember(db, actor, storeId, emailInput, choice) {
  adminRequired(memberRequired(await findMembership(db, actor, storeId)));
  const email = emailAddress(emailInput);
  const {role,profileId,profileRevision} = await resolveStoreRole(db,actor,storeId,choice);
  const [created] = await securityBatch(db,actor,'invite-store-member',[
    prepared(db, `INSERT INTO np_invites (id, store_id, email, role, created_at)
    SELECT ?, ?, ?, ?, ?
    WHERE EXISTS (SELECT 1 FROM np_store_access a WHERE a.store_id = ? AND a.uid = ? AND a.role = 'admin')
    AND NOT EXISTS (SELECT 1 FROM np_members m WHERE m.store_id = ? AND m.email = ?)
    AND (? IS NULL OR EXISTS (SELECT 1 FROM np_stores s WHERE s.id = ? AND s.revision = ?))
    AND (EXISTS (SELECT 1 FROM np_stores s WHERE s.id = ? AND s.owner_uid = ?)
      OR NOT EXISTS (SELECT 1 FROM np_store_access_blocks b WHERE b.store_id = ? AND b.email = ?))
    ON CONFLICT (store_id, email) DO UPDATE SET role = excluded.role
    RETURNING id, email, role`, crypto.randomUUID(), storeId, email, role, Date.now(), storeId, actor.uid, storeId, email,
    profileRevision,storeId,profileRevision,
    storeId, actor.uid, storeId, email),
    profileId ? prepared(db,`INSERT INTO np_invite_role_profiles (invite_id,profile_id)
      SELECT id, ? FROM np_invites WHERE store_id = ? AND email = ? AND changes() > 0
      ON CONFLICT (invite_id) DO UPDATE SET profile_id = excluded.profile_id`,profileId,storeId,email)
      : prepared(db,`DELETE FROM np_invite_role_profiles WHERE changes() > 0
        AND invite_id = (SELECT id FROM np_invites WHERE store_id = ? AND email = ?)`,storeId,email),
    prepared(db, `UPDATE np_store_access_blocks SET invite_id = (
      SELECT i.id FROM np_invites i WHERE i.store_id = ? AND i.email = ?
    ) WHERE store_id = ? AND email = ?
    AND EXISTS (SELECT 1 FROM np_stores s WHERE s.id = ? AND s.owner_uid = ?)`, storeId,email,storeId,email,storeId,actor.uid),
  ]);
  const invite = created.results?.[0];
  if (!invite) {
    const store = adminRequired(memberRequired(await findMembership(db, actor, storeId)));
    requireCondition(profileRevision === null || store.revision === profileRevision,409,'membership-conflict','最新の役職設定を確認してください。');
    const blocked = await resultRow(db,'SELECT uid FROM np_store_access_blocks WHERE store_id = ? AND email = ?',storeId,email);
    requireCondition(!blocked || store.owner_uid === actor.uid,403,'regrant-forbidden','アクセスを再付与できるのは店舗の作成者です。');
    throw new ApiError(409, 'already-member', 'このメールアドレスは既に店舗に所属しています。');
  }
  return { invite: {...invite,...(profileId && {profileId})} };
}

export async function changeMember(db, actor, storeId, uid, choice) {
  const member = adminRequired(memberRequired(await findMembership(db, actor, storeId)));
  requireCondition(uid !== member.owner_uid, 409, 'primary-member', '最初の管理者の所属と権限は変更できません。');
  const assignment = choice === undefined ? {} : await resolveStoreRole(db,actor,storeId,choice);
  const {role,profileId} = assignment;
  let profileRevision = assignment.profileRevision ?? null;
  const target = await resultRow(db,`SELECT a.role, a.source, p.profile_id FROM np_store_access a
    LEFT JOIN np_member_role_profiles p ON p.store_id = a.store_id AND p.uid = a.uid WHERE a.store_id = ? AND a.uid = ?`,storeId,uid);
  requireCondition(target,404,'member-not-found','所属メンバーが見つかりません。');
  requireCondition(role === undefined || target.source === 'direct',409,'group-role','グループ経由の権限は店舗グループで変更してください。');
  if (target.source === 'direct' && target.role === 'cast' && role !== 'cast') {
    return revokePayrollMembership(db,actor,storeId,uid,target.role,role,profileId,profileRevision);
  }
  if (target.source === 'direct' && staffPayrollMemberRoles.includes(target.role) && role !== target.role) {
    const current = adminRequired(await snapshot(db,actor,storeId));
    requireCondition(profileRevision === null || current.revision === profileRevision,409,'membership-conflict','最新の役職設定を確認してください。');
    if (current.state.staffPayroll?.links?.some((link) => link.uid === uid)) {
      return revokePayrollMembership(db,actor,storeId,uid,target.role,role,profileId,current.revision);
    }
    profileRevision = current.revision;
  }
  const selector = `SELECT t.store_id, t.uid, t.email FROM np_store_access t JOIN np_stores s ON s.id = t.store_id
    LEFT JOIN np_member_role_profiles p ON p.store_id = t.store_id AND p.uid = t.uid
    WHERE t.store_id = ? AND t.uid = ? AND t.uid <> s.owner_uid AND t.role = ? AND t.source = ?
    AND p.profile_id IS ? AND (? IS NULL OR s.revision = ?)
    AND EXISTS (SELECT 1 FROM np_store_access a WHERE a.store_id = t.store_id AND a.uid = ? AND a.role = 'admin')`;
  const args = [storeId,uid,target.role,target.source,target.profile_id,profileRevision,profileRevision,actor.uid];
  let row;
  if (role === undefined) {
    row = await securityRow(db,actor,'change-store-member',`INSERT INTO np_store_access_blocks (store_id, uid, email) ${selector}
      ON CONFLICT DO NOTHING RETURNING uid`,...args);
  } else {
    const [updated] = await securityBatch(db,actor,'change-store-member',[
      prepared(db,`UPDATE np_members SET role = ? WHERE (store_id, uid, email) IN (${selector}) RETURNING uid`,role,...args),
      assignMemberProfile(db,storeId,uid,profileId,'changes() > 0',[]),
    ]);
    row = updated.results?.[0];
  }
  if (!row) {
    adminRequired(memberRequired(await findMembership(db, actor, storeId)));
    const fresh = await resultRow(db,'SELECT role FROM np_store_access WHERE store_id = ? AND uid = ?',storeId,uid);
    requireCondition(fresh,404,'member-not-found','所属メンバーが見つかりません。');
    throw new ApiError(409,'membership-conflict','メンバーの権限が更新されました。最新の内容を確認してください。');
  }
  return { ok: true };
}

export async function restoreGroupStoreMember(db, actor, storeId, uid) {
  const store = adminRequired(memberRequired(await findMembership(db, actor, storeId)));
  requireCondition(store.owner_uid === actor.uid,403,'regrant-forbidden','アクセスを再付与できるのは店舗の作成者です。');
  const eligible = `b.store_id = ? AND b.uid = ?
    AND EXISTS (SELECT 1 FROM np_stores s WHERE s.id = b.store_id AND s.owner_uid = ?)
    AND EXISTS (SELECT 1 FROM np_group_stores gs JOIN np_group_members gm ON gm.group_id = gs.group_id
      WHERE gs.store_id = b.store_id AND gm.uid = b.uid)`;
  const [, removed] = await securityBatch(db,actor,'restore-group-store-access',[
    prepared(db,`DELETE FROM np_invites WHERE store_id = ? AND id IN (
      SELECT b.invite_id FROM np_store_access_blocks b WHERE ${eligible}
    )`,storeId,storeId,uid,actor.uid),
    prepared(db,`DELETE FROM np_store_access_blocks AS b WHERE ${eligible} RETURNING uid`,storeId,uid,actor.uid),
  ]);
  requireCondition(removed.results?.length,409,'group-access-unavailable','現在のグループ所属を確認してください。');
  return {ok:true};
}

export async function revokeInvite(db, actor, storeId, inviteId) {
  adminRequired(memberRequired(await findMembership(db, actor, storeId)));
  const row = await securityRow(db,actor,'revoke-store-invitation', `DELETE FROM np_invites WHERE store_id = ? AND id = ?
    AND EXISTS (SELECT 1 FROM np_store_access a WHERE a.store_id = ? AND a.uid = ? AND a.role = 'admin')
    RETURNING id`, storeId, inviteId, storeId, actor.uid);
  if (!row) {
    adminRequired(memberRequired(await findMembership(db, actor, storeId)));
    throw new ApiError(404, 'invite-not-found', '招待が見つかりません。');
  }
  return { ok: true };
}

const inventoryMetadata='i.source_revision AS inventory_source_revision,i.ledger_revision AS inventory_ledger_revision,i.format_version AS inventory_format,i.supported AS inventory_supported,i.item_count AS inventory_item_count,i.movement_count AS inventory_movement_count';
const inventoryColumns='a.inventory_source_revision,a.inventory_ledger_revision,a.inventory_format,a.inventory_supported,a.inventory_item_count,a.inventory_movement_count';
function storedState(rows, revision, {omitExternalHistory=false,omitCustomerMedia=false,omitInventoryLedger=false,omitCashHistory=false,omitPayrollRecords=false,omitAttendanceRecords=false,omitSchedule=false,scheduleRows=[],omitTickets=false,ticketRows=[],omitActiveTickets=false,omitTargetedTickets=false,masterRows=[],omitMasterArchive=false,profileRows=[],omitProfiles=false,configRuleRows=[],omitConfigRules=false,omitMasterDetails=false,storeConfigRows=[],omitStoreConfig=false,printRows=[],omitPrintHistory=false,bookingRows=[],omitBookingHistory=false}={}) {
  const legacyRows = rows.filter(({section,position,row_kind})=>row_kind==null&&section === null && position != null);
  const sectionRows = rows.filter(({section,row_kind})=>row_kind==null&&section !== null && section !== undefined);
  const stored=decodeStoreSections(legacyRows,sectionRows,revision,{omitExternalHistory:omitExternalHistory&&isNormalizedManifest(legacyRows[0]?.payload),omitCustomerMedia,historyRows:rows.filter(row=>row.row_kind!=null&&row.row_kind!==customerMediaRowKind&&row.row_kind!==inventoryLedgerRowKind&&row.row_kind!==operationalRowKind&&row.row_kind!==cashRowKind),mediaRows:rows.filter(row=>row.row_kind===customerMediaRowKind),
    inventoryRows:rows.filter(row=>row.row_kind===inventoryLedgerRowKind).sort((a,b)=>a.position-b.position).map(row=>({...row,payload:inventorySnapshotPayload(row.payload,['NP-POS-SECTIONS-VH\n','NP-POS-SECTIONS-VI\n','NP-POS-SECTIONS-VJ\n'].some(prefix=>legacyRows[0]?.payload?.startsWith(prefix)))})),omitInventory:omitInventoryLedger,
    operationalRows:rows.filter(row=>row.row_kind===operationalRowKind),cashRows:rows.filter(row=>row.row_kind===cashRowKind),omitCashHistory,omitPayrollRecords,omitAttendanceRecords,omitSchedule,scheduleRows,omitTickets,ticketRows,omitActiveTickets,omitTargetedTickets,masterRows,omitMasterArchive,profileRows,omitProfiles,configRuleRows,omitConfigRules,omitMasterDetails,storeConfigRows,omitStoreConfig,printRows,omitPrintHistory,bookingRows,omitBookingHistory,
    ledgerSourceRevision:rows[0]?.ledger_source_revision,ledgerFormat:rows[0]?.ledger_format,ledgerOmittedDays:rows[0]?.ledger_omitted_days});
  if(stored?.storage){
    stored.storage.archiveSourceRevision=rows[0]?.archive_source_revision;
    stored.storage.archiveRevision=rows[0]?.archive_revision;
    stored.storage.ledgerSourceRevision=rows[0]?.ledger_source_revision;
    stored.storage.ledgerRevision=rows[0]?.ledger_revision;
    stored.storage.ledgerFormat=rows[0]?.ledger_format;
    stored.storage.ledgerOmittedDays=rows[0]?.ledger_omitted_days;
    stored.storage.inventoryLedger={sourceRevision:rows[0]?.inventory_source_revision,ledgerRevision:rows[0]?.inventory_ledger_revision,format:rows[0]?.inventory_format,supported:rows[0]?.inventory_supported,itemCount:rows[0]?.inventory_item_count,movementCount:rows[0]?.inventory_movement_count};
    if(stored.storage.inventoryNormalized){
      requireCondition(inventoryScopeFenceMatches(stored.storage,revision,stored.state),503,'inventory-ledger-incomplete','在庫台帳の保存版・件数が一致しません。');
      if(!stored.storage.inventoryOmitted){
        const ordered=rows.filter(row=>row.row_kind===inventoryLedgerRowKind).sort((a,b)=>a.position-b.position);
        requireCondition(ordered.length===stored.storage.inventoryCount&&ordered.every((row,i)=>row.position===i),503,'inventory-ledger-incomplete','在庫台帳の順序が一致しません。');
      }
    }
  }
  return stored;
}

// Workerd caps compound SELECT terms. Pack the auxiliary canonical streams
// into a subquery, retaining each stream's original access/version gate.
function auxiliaryStateReadSql(columns,condition='1',{omitCustomerMedia=false,omitInventoryLedger=false,liveCondition=condition,cashPartial='0',payrollPartial='0',attendancePartial='0'}={}){
 const streams=[...(omitCustomerMedia?[]:[customerMediaEntityReadSql(condition)]),...(omitInventoryLedger?[]:[inventoryLedgerEntityReadSql(condition)]),
   operationalEntityReadSql(liveCondition),relationalEntityReadSql(liveCondition,`(NOT (${payrollPartial}) OR h.section NOT IN ('${payrollRecordSections.join("','")}')) AND (NOT (${attendancePartial}) OR h.section NOT IN ('${attendanceRecordSections.join("','")}'))`),cashEntityReadSql(liveCondition,cashPartial)];
 return `UNION ALL SELECT ${columns},h.section,h.position,h.payload,h.row_kind FROM access a JOIN (${streams.join(' UNION ALL ')}) h ON h.store_id=a.id`;
}

function snapshotStatement(db, actor, storeId, since = null, pendingOperation = null, afterFailedWrite = false,{omitExternalHistory=false,omitCustomerMedia=false,omitInventoryLedger=false,omitCashHistory=false,allowLiveScope=false,selectLargeScope=false,omitPayrollRecords=false,omitAttendanceRecords=false,omitSchedule=false,scheduleRows=[],omitTickets=false,ticketRows=[],omitActiveTickets=false,omitTargetedTickets=false}={}) {
  // Both formats and the authorization decision share a single SQL read snapshot.
  // Unchanged polls do not join the section payloads at all.
  // An operation's deduplication record and any intervening-order count can be
  // read in that same snapshot. Materialize this one authorized row so D1
  // does not expand the manifest checks separately for every UNION arm.
  const lookup = pendingOperation ? `,o.actor_uid AS operation_actor_uid,o.fingerprint AS operation_fingerprint,
    CASE WHEN s.revision > ? AND s.revision - ? <= ? THEN (
      SELECT COUNT(*) FROM np_operations i WHERE i.store_id=s.id AND i.revision>?
        AND i.revision<=s.revision AND i.operation='order') ELSE 0 END AS intervening_orders` : '';
  const operationJoin = pendingOperation ? 'LEFT JOIN np_operations o ON o.store_id=s.id AND o.operation_id=?' : '';
  const privateColumns = pendingOperation ? ',a.operation_actor_uid,a.operation_fingerprint,a.intervening_orders' : '';
  const values = pendingOperation ? [pendingOperation.expectedRevision,pendingOperation.expectedRevision,orderConcurrencyWindow,pendingOperation.expectedRevision] : [];
  const columns=`a.revision,a.role,a.profile_id,a.archive_source_revision,a.archive_revision,a.ledger_source_revision,a.ledger_revision,a.ledger_format,a.ledger_omitted_days,${inventoryColumns},a.is_v3,a.history_read_only,a.scope_selected,a.payroll_omitted,a.attendance_omitted,a.schedule_omitted,a.tickets_omitted${privateColumns}`;
  const marker=normalizedMarkerMatchSql('marker.payload');
  const metadata=`substr(marker.payload,${normalizedSectionManifestPrefix.length+1})`;
  const payrollScope=payrollOmissionSql(metadata,'marker.payload'),attendanceScope=attendanceOmissionSql(metadata,'marker.payload'),scheduleScope=scheduleOmissionSql(metadata,'marker.payload'),ticketScope=nativeTicketOmissionSql(metadata,'marker.payload'),masterScope=masterOmissionSql(metadata,'marker.payload'),profileScope=profileOmissionSql(metadata,'marker.payload'),configScope=configRuleOmissionSql(metadata,'marker.payload'),masterDetailsScope=masterDetailOmissionSql(metadata,'marker.payload'),storeConfigScope=storeConfigOmissionSql(metadata,'marker.payload');
  const printScope=`CASE WHEN substr(marker.payload,1,19) IN ('NP-POS-SECTIONS-VI'||char(10),'NP-POS-SECTIONS-VJ'||char(10)) AND json_valid(${metadata}) AND EXISTS(SELECT 1 FROM json_each(${metadata},'$.entries') WHERE json_extract(value,'$.external')='print-ledger' AND json_extract(value,'$.bytes')>=${printOmissionThreshold}) THEN 1 ELSE 0 END`;
  const bookingScope=`CASE WHEN substr(marker.payload,1,19)='NP-POS-SECTIONS-VJ'||char(10) AND json_valid(${metadata}) AND EXISTS(SELECT 1 FROM json_each(${metadata},'$.entries') WHERE json_extract(value,'$.external')='booking-ledger' AND json_extract(value,'$.bytes')>=${bookingOmissionThreshold}) THEN 1 ELSE 0 END`;
  const guarded=`CASE WHEN ${marker} AND json_valid(${metadata}) THEN CASE WHEN (json_extract(${metadata},'$.totalBytes')>${maxFullStateBytes} OR ${payrollScope}=1 OR ${attendanceScope}=1 OR ${scheduleScope}=1 OR (${ticketScope}>0 OR ${masterScope}=1 OR ${profileScope}=1 OR ${configScope}=1 OR ${masterDetailsScope}=1 OR ${storeConfigScope}=1 OR ${printScope}=1 OR ${bookingScope}=1))${allowLiveScope?" AND NOT (m.role IN ('admin','manager','staff') AND p.profile_id IS NULL)":''} THEN 1 ELSE 0 END ELSE 0 END`;
  const selected=selectLargeScope?`CASE WHEN ${marker} AND json_valid(${metadata}) AND m.role IN ('admin','manager','staff') AND p.profile_id IS NULL AND (json_extract(${metadata},'$.totalBytes')>=CASE WHEN substr(marker.payload,1,19) IN ('NP-POS-SECTIONS-VH'||char(10),'NP-POS-SECTIONS-VI'||char(10),'NP-POS-SECTIONS-VJ'||char(10)) THEN 16777216 ELSE ${liveScopeThreshold} END OR ${payrollScope}=1 OR ${attendanceScope}=1 OR ${scheduleScope}=1 OR (${ticketScope}>0 OR ${masterScope}=1 OR ${profileScope}=1 OR ${configScope}=1 OR ${masterDetailsScope}=1 OR ${storeConfigScope}=1 OR ${printScope}=1 OR ${bookingScope}=1)) THEN 1 ELSE 0 END`:'0';
  const liveGate=`a.role IN ('admin','manager','staff','cast') AND (a.role='cast' OR ? IS NULL OR a.revision<>?) AND a.history_read_only=0`;
  const gate=liveGate+' AND a.scope_selected=0';
  return prepared(db, `WITH access AS MATERIALIZED (
    SELECT s.id,s.revision,m.role,p.profile_id,h.source_revision AS archive_source_revision,h.archive_revision,
      l.source_revision AS ledger_source_revision,l.ledger_revision,l.format_version AS ledger_format,l.omitted_days AS ledger_omitted_days,${inventoryMetadata}, CASE WHEN ${marker} THEN 1 ELSE 0 END AS is_v3,${guarded} AS history_read_only,${selected} AS scope_selected,${omitPayrollRecords||selectLargeScope?payrollScope:'0'} AS payroll_omitted,${omitAttendanceRecords||selectLargeScope?attendanceScope:'0'} AS attendance_omitted,${omitSchedule||selectLargeScope?scheduleScope:'0'} AS schedule_omitted,${omitTickets||selectLargeScope?ticketScope:'0'} AS tickets_omitted${lookup} FROM np_stores s
    JOIN np_store_access m ON m.store_id = s.id AND m.uid = ?
    LEFT JOIN np_member_role_profiles p ON p.store_id = m.store_id AND p.uid = m.uid
    LEFT JOIN np_archive_projection h ON h.store_id=s.id LEFT JOIN np_closed_ledger_projection l ON l.store_id=s.id LEFT JOIN np_inventory_projection i ON i.store_id=s.id LEFT JOIN np_state_chunks marker ON marker.store_id=s.id AND marker.position=0 ${operationJoin} WHERE s.id = ?${afterFailedWrite?' AND changes() = 0':''}
  ) SELECT ${columns},NULL AS section,c.position,c.payload,NULL AS row_kind FROM access a
    LEFT JOIN np_state_chunks c ON c.store_id = a.id AND a.role IN ('admin','manager','staff','cast')
      AND (a.role = 'cast' OR ? IS NULL OR a.revision <> ? OR a.history_read_only=1)
      AND (a.history_read_only=0 OR c.position=0)
    UNION ALL
    SELECT ${columns},c.section,c.position,c.payload,NULL AS row_kind FROM access a
    JOIN np_state_sections c ON c.store_id = a.id AND a.role IN ('admin','manager','staff','cast')
      AND (a.role = 'cast' OR ? IS NULL OR a.revision <> ?) AND a.history_read_only=0
    ${omitExternalHistory?'':normalizedHistoryReadSql(columns,gate)}
    ${auxiliaryStateReadSql(columns,gate,{omitCustomerMedia,omitInventoryLedger,liveCondition:liveGate,cashPartial:omitCashHistory?'1':'a.scope_selected=1',payrollPartial:'a.payroll_omitted=1',attendancePartial:'a.attendance_omitted=1'})}
    ORDER BY section,position`, ...values,actor.uid,...(pendingOperation?[pendingOperation.operationId]:[]),storeId,since,since,since,since,...(omitExternalHistory?[]:Array(8).fill(since)),...(omitCustomerMedia?[]:Array(2).fill(since)),...(omitInventoryLedger?[]:Array(2).fill(since)),...Array(6).fill(since));
}

function parseSnapshot(rows, since, pendingOperation,options={}) {
  const membership = memberRequired(rows[0]);
  const { revision, role } = membership;
  const profile = profileResponse(membership);
  const operationInfo = pendingOperation ? {recorded:membership.operation_actor_uid == null ? null :
    {actor_uid:membership.operation_actor_uid,fingerprint:membership.operation_fingerprint},interveningOrders:membership.intervening_orders} : {};
  if (!canOperate(role)) return { restricted: true, role, revision, ...profile,...operationInfo };
  const historyRevision=membership.is_v3===1&&membership.ledger_source_revision===revision&&membership.ledger_format===1&&membership.ledger_omitted_days===0&&Number.isSafeInteger(membership.ledger_revision)?membership.ledger_revision:undefined;
  if(membership.history_read_only===1){
    requireCondition(options.allowHistoryReadOnly===true,413,'history-full-state-unavailable','長期履歴の全状態を一度に読み込めません。履歴ページで確認してください。');
    const storage=storageUsageFromManifest(rows.find(row=>row.section===null&&row.position===0)?.payload,{revision,ledgerSourceRevision:membership.ledger_source_revision,ledgerFormat:membership.ledger_format,ledgerOmittedDays:membership.ledger_omitted_days});
    return {state:null,historyReadOnly:true,revision,role,storage,...profile};
  }
  if (since === revision && role !== 'cast') return { unchanged: true, role, revision, ...profile,...(historyRevision!==undefined&&{historyRevision}) };
  const stored = storedState(rows,revision,{...options,omitExternalHistory:options.omitExternalHistory===true||membership.scope_selected===1,omitCustomerMedia:options.omitCustomerMedia===true||membership.scope_selected===1,omitInventoryLedger:options.omitInventoryLedger===true||membership.scope_selected===1,omitCashHistory:options.omitCashHistory===true||membership.scope_selected===1,omitPayrollRecords:membership.payroll_omitted===1,omitAttendanceRecords:membership.attendance_omitted===1,omitSchedule:membership.schedule_omitted===1,omitTickets:membership.tickets_omitted===1,omitActiveTickets:membership.tickets_omitted===2,omitTargetedTickets:membership.tickets_omitted===3});
  return { state:stored?.state ?? createDemo('closed'),revision,role,storage:stored?.storage ?? null,...profile,...operationInfo,...(historyRevision!==undefined&&{historyRevision}) };
}

async function parseAuthorizedSnapshot(db,actor,storeId,rows,since,pendingOperation,options={}){
  const first=rows[0],manifest=rows.find(row=>row.row_kind==null&&row.section===null&&row.position===0)?.payload;
  const hydrate=first&&first.history_read_only!==1&&(since!==first.revision||first.role==='cast');
  const fence=hydrate&&{revision:first.revision,role:first.role,profileId:first.profile_id??null};
  const entries=scheduleEntriesFromManifest(manifest),ticketEntry=nativeTicketEntryFromManifest(manifest);
  const catalog=masterEntriesFromManifest(manifest);
  const masterIntegrityMode=['NP-POS-SECTIONS-VG\n','NP-POS-SECTIONS-VH\n','NP-POS-SECTIONS-VI\n','NP-POS-SECTIONS-VJ\n'].some(prefix=>manifest?.startsWith(prefix));
  const relationMode=['NP-POS-SECTIONS-VH\n','NP-POS-SECTIONS-VI\n','NP-POS-SECTIONS-VJ\n'].some(prefix=>manifest?.startsWith(prefix));
  const partial=options.omitExternalHistory===true||first?.scope_selected===1;
  const readCatalog=hydrate&&catalog.length,readTickets=hydrate&&ticketEntry;
  const omitMasterArchive=Boolean(readCatalog&&partial&&masterArchivedBytes(catalog)>=masterOmissionThreshold);
  const omitMasterDetails=Boolean(readCatalog&&masterIntegrityMode&&partial&&masterDetailsShouldOmit(catalog));
  const profile=profileEntryFromManifest(manifest),readProfiles=hydrate&&profile;
  const omitProfiles=Boolean(readProfiles&&partial&&customerProfileBytes(profile)>=profileOmissionThreshold);
  const ruleEntries=configRuleEntriesFromManifest(manifest);
  const omitConfigRules=Boolean(readProfiles&&partial&&['NP-POS-SECTIONS-VF\n','NP-POS-SECTIONS-VG\n','NP-POS-SECTIONS-VH\n','NP-POS-SECTIONS-VI\n','NP-POS-SECTIONS-VJ\n'].some(prefix=>manifest.startsWith(prefix))&&configRuleBytes(ruleEntries)>=configRuleOmissionThreshold);
  const storeConfigEntries=storeConfigEntriesFromManifest(manifest);
  const omitStoreConfig=Boolean(readProfiles&&masterIntegrityMode&&partial&&storeConfigShouldOmit(storeConfigEntries));
  const printEntry=printEntryFromManifest(manifest),bookingEntry=bookingEntryFromManifest(manifest);
  const omitPrintHistory=Boolean(hydrate&&printEntry&&partial),omitBookingHistory=Boolean(hydrate&&bookingEntry&&partial);
  // All parts are read-only and tied to the same role and revision. Fetch the
  // independent ledgers together so each does not add its own round trip.
  // A small snapshot is well within the D1 response budget. Hydrate its
  // independent ledgers in two request-local batches instead of competing
  // with foreground writes through separate D1 requests.
  let snapshotBytes;
  if(options.omitExternalHistory&&manifest?.startsWith('NP-POS-SECTIONS-VJ\n')){
    try{snapshotBytes=JSON.parse(manifest.slice(normalizedSectionManifestPrefix.length)).totalBytes;}
    catch{/* Snapshot validation reports a malformed manifest. */}
  }
  const reader=Number.isSafeInteger(snapshotBytes)&&snapshotBytes<2*1024*1024&&typeof db.batch==='function'
    ?batchSnapshotReads(db):db;
  const [scheduleRows,ticketRows,masterRows,profileRows,configRuleRows,storeConfigRows,printRows,bookingRows]=await Promise.all([
    hydrate&&entries&&first.schedule_omitted!==1?readScheduleSnapshotRows(reader,actor,storeId,fence,entries):[],
    readTickets&&first.tickets_omitted!==1&&first.tickets_omitted!==3?readNativeTicketRows(reader,actor,storeId,fence,ticketEntry,{activeOnly:first.tickets_omitted===2}):[],
    readCatalog?readMasterCatalogRows(reader,actor,storeId,fence,catalog,{omitArchive:omitMasterArchive,omitDetails:omitMasterDetails,integrity:masterIntegrityMode}):[],
    readProfiles?readProfileRows(reader,actor,storeId,fence,profile,{omit:omitProfiles}):[],
    readProfiles?readConfigRuleRows(reader,actor,storeId,fence,ruleEntries,{omit:omitConfigRules,openDate:options.configRuleOpenDate??null,deepRelationsMode:relationMode}):[],
    readProfiles&&masterIntegrityMode?readStoreConfigRows(reader,actor,storeId,fence,storeConfigEntries,{omit:omitStoreConfig,relationMode}):[],
    hydrate&&printEntry?readPrintRows(reader,actor,storeId,fence,printEntry,{omit:omitPrintHistory}):[],
    hydrate&&bookingEntry?readBookingRows(reader,actor,storeId,fence,bookingEntry,{omit:omitBookingHistory}):[],
    readTickets&&first.tickets_omitted===1?verifyNativeTicketCoverage(reader,storeId,first.revision,ticketEntry):undefined,
  ]);
  const current=parseSnapshot(rows,since,pendingOperation,{...options,printRows,omitPrintHistory,bookingRows,omitBookingHistory,scheduleRows,ticketRows,masterRows,omitMasterArchive,profileRows,omitProfiles,configRuleRows,omitConfigRules,omitMasterDetails,storeConfigRows,omitStoreConfig});
  if(current.storage?.payrollOmittedParts)await verifyOmittedPayrollParts(db,storeId,current.revision,current.storage.payrollOmittedParts);
  await prepareActiveAttendance(db,actor,storeId,current);
  await prepareActiveSchedule(db,actor,storeId,current);
  await prepareActiveArchive(db,actor,storeId,current);
  return prepareTargetedVisitScope(db,actor,storeId,current);
}

async function snapshot(db, actor, storeId, since = null, pendingOperation = null,options={}) {
  // Every explicit read of the partial live workspace may omit canonical
  // inventory history too. V1–5 have no external entry and decode unchanged.
  if(options.omitExternalHistory&&options.omitCustomerMedia&&options.allowLiveScope)
    options={...options,omitInventoryLedger:true,omitCashHistory:true,omitPayrollRecords:true,omitAttendanceRecords:true,omitSchedule:true,omitTickets:true};
  const {results} = await snapshotStatement(db,actor,storeId,since,pendingOperation,false,options).all();
  if(results?.length)enforceAdminMfa(actor,results[0].role);
  return parseAuthorizedSnapshot(db,actor,storeId,results??[],since,pendingOperation,options);
}

export async function readScopedCustomerProfile(db,actor,storeId,customerId,expectedRevision){
  requireCondition(Number.isSafeInteger(expectedRevision)&&expectedRevision>0,400,'invalid-revision','保存版を指定してください。');
  const current=await snapshot(db,actor,storeId,null,null,{omitExternalHistory:true,omitCustomerMedia:true,allowLiveScope:true,allowHistoryReadOnly:true});
  requireCondition(['admin','manager'].includes(current.role)&&!current.profileId&&roleGroupAllowed(current.state,current.role,'customers'),403,'forbidden','顧客管理の権限が必要です。');
  requireCondition(canUseLiveScope(current)&&scopedCommandsFor(current).includes('saveCustomer'),409,'customer-media-scope','分割営業の顧客情報を取得できません。');
  requireCondition(current.revision===expectedRevision,409,'revision-conflict','顧客情報が更新されました。最新の内容をご確認ください。');
  await scopeFacts(db,actor,storeId,current);
  const {createdByUid,creditEnabled,creditLimit,...customer}=await readScopedCustomerMedia(db,actor,storeId,current,customerId);
  return {revision:current.revision,role:current.role,customer};
}

export async function readSettlementFacts(db,actor,storeId,{start,end}={}) {
  // Only the active workspace and the selected closed dates are materialized.
  // Older versions assembled the whole store (including every closed ticket)
  // just to export one report period.
  const current=adminRequired(await snapshot(db,actor,storeId,null,null,{omitExternalHistory:true,omitCustomerMedia:true,allowLiveScope:true}));
  requireCondition(current.revision>0,409,'store-uninitialized','最初に店舗データを準備してください。');
  requireCondition(isReportDate(start)&&isReportDate(end)&&start<=end&&(Date.parse(end)-Date.parse(start))/86_400_000<=365,
    400,'settlement-facts-incomplete','開始日と終了日を1年以内の範囲で指定してください。');
  // Keep older, small stores readable until they have a relational closed
  // ledger. New/indexed stores always take the bounded path below.
  if(current.historyRevision===undefined){
    // V1/V2 history already lives in the inline snapshot. Only an omitted
    // ledger requires a second compatibility read.
    const legacy=current.storage?.historyOmitted?adminRequired(await snapshot(db,actor,storeId)):current;
    try { return buildSettlementFacts(legacy.state,{start,end,role:legacy.role,storeId,revision:legacy.revision}); }
    catch(error){ throw new ApiError(422,'settlement-facts-incomplete',error.message); }
  }
  requireCondition(current.state,409,'settlement-facts-scope','期間別の伝票台帳が利用できません。台帳の整合性を確認してください。');
  const rows=await readRows(db,`WITH access AS (
      SELECT s.id,s.revision,m.role,p.profile_id,l.source_revision AS ledger_source_revision,l.ledger_revision,l.format_version,l.omitted_days,
        a.source_revision AS archive_source_revision,a.archive_revision,a.unindexed_days
      FROM np_stores s JOIN np_store_access m ON m.store_id=s.id AND m.uid=?
      LEFT JOIN np_member_role_profiles p ON p.store_id=s.id AND p.uid=m.uid
      LEFT JOIN np_closed_ledger_projection l ON l.store_id=s.id LEFT JOIN np_archive_projection a ON a.store_id=s.id WHERE s.id=?
    ), dates AS (SELECT i.business_date FROM access x JOIN np_archive_days i ON i.store_id=x.id AND i.business_date BETWEEN ? AND ?),
    ledger_dates AS (SELECT d.business_date FROM access x JOIN np_closed_ledger_days d ON d.store_id=x.id AND d.business_date BETWEEN ? AND ?),
    differences AS (SELECT (SELECT COUNT(*) FROM dates d WHERE NOT EXISTS(SELECT 1 FROM ledger_dates l WHERE l.business_date=d.business_date))+
      (SELECT COUNT(*) FROM ledger_dates l WHERE NOT EXISTS(SELECT 1 FROM dates d WHERE d.business_date=l.business_date)) AS total)
    SELECT x.*, (SELECT COUNT(*) FROM dates) AS archive_days,(SELECT COUNT(*) FROM ledger_dates) AS ledger_days,(SELECT total FROM differences) AS date_mismatches,
      d.business_date AS indexed_date FROM access x LEFT JOIN dates d ON 1=1 ORDER BY d.business_date`,
    actor.uid,storeId,start,end,start,end);
  const meta=rows[0];
  requireCondition(meta,403,'store-access','この店舗へのアクセス権がありません。');
  requireCondition(meta.role==='admin'&&!meta.profile_id,403,'forbidden','店舗管理者のみ確定実績を出力できます。');
  enforceAdminMfa(actor,meta.role);
  requireCondition(meta.revision===current.revision&&meta.ledger_source_revision===meta.revision&&meta.ledger_revision===current.historyRevision&&
    meta.format_version===1&&meta.omitted_days===0&&meta.archive_source_revision===meta.revision&&meta.unindexed_days===0,
    409,'settlement-facts-scope','伝票台帳または営業日索引が更新されました。最新の状態を開き直してください。');
  requireCondition(Number.isSafeInteger(meta.archive_days)&&meta.archive_days<=366&&meta.ledger_days===meta.archive_days&&meta.date_mismatches===0,
    503,'settlement-facts-incomplete','対象期間の営業日台帳と索引が一致しません。');

  const dates=[...new Set(rows.map(row=>row.indexed_date).filter(Boolean))];
  requireCondition(Array.isArray(current.storage?.externalEntry?.dates)&&
    JSON.stringify([...current.storage.externalEntry.dates].filter(date=>date>=start&&date<=end).sort())===JSON.stringify(dates),
    503,'settlement-facts-incomplete','営業日の保存記録と索引が一致しません。');
  const liveDate=current.state.day?.date;
  let liveTickets=current.state.tickets;
  if(current.state.day?.status==='open'&&liveDate>=start&&liveDate<=end&&!dates.includes(liveDate)&&current.storage?.activeTicketsOmitted){
    const archived=await readSettlementOpenArchive(db,actor,storeId,current);
    liveTickets=[...current.state.tickets];
    // Keep concurrent reads bounded when many paid visits await departure.
    const paidStubs=liveTickets.filter(ticket=>ticket.npTargetStub&&ticket.status==='paid');
    const hydrated=new Map();
    for(let index=0;index<paidStubs.length;index+=8){
      const rows=await Promise.all(paidStubs.slice(index,index+8).map(ticket=>
        readFocusedNativeTicket(db,actor,storeId,current,current.storage.ticketEntry,ticket.id,{projectLegacy:true})));
      for(const row of rows)hydrated.set(row.id,row.value);
    }
    liveTickets=liveTickets.map(ticket=>hydrated.get(ticket.id)??ticket);
    liveTickets.push(...archived);
    requireCondition(new Set(liveTickets.map(ticket=>ticket.id)).size===liveTickets.length,503,'settlement-facts-incomplete','営業中の伝票IDが重複しています。');
  }
  const {closedDays,cancellations:cancelledSettlements}=dates.length
    ?await readSettlementClosedHistory(db,actor,storeId,current,{start,end,dates})
    :{closedDays:[],cancellations:[]};
  // Historical cancellations are read from the same date-scoped ledger;
  // retain only the active day's entries from the live workspace.
  const liveCancellations=dates.includes(liveDate)?[]:(current.state.cancelledSettlements??[]).filter(row=>row.date===liveDate);
  const fence=await resultRow(db,`SELECT s.revision,l.source_revision AS ledger_source_revision,l.ledger_revision,l.format_version,l.omitted_days,
      a.source_revision AS archive_source_revision,a.archive_revision,a.unindexed_days
    FROM np_stores s JOIN np_store_access m ON m.store_id=s.id AND m.uid=? AND m.role='admin'
    LEFT JOIN np_member_role_profiles p ON p.store_id=s.id AND p.uid=m.uid
    LEFT JOIN np_closed_ledger_projection l ON l.store_id=s.id LEFT JOIN np_archive_projection a ON a.store_id=s.id WHERE s.id=? AND p.profile_id IS NULL`,actor.uid,storeId);
  requireCondition(fence?.revision===current.revision&&fence.ledger_source_revision===fence.revision&&fence.ledger_revision===current.historyRevision&&
    fence.format_version===1&&fence.omitted_days===0&&fence.archive_source_revision===fence.revision&&fence.archive_revision===meta.archive_revision&&fence.unindexed_days===0,
    409,'settlement-facts-scope','取得中に営業データまたは履歴索引が更新されました。再取得してください。');
  const state={...current.state,tickets:liveTickets,closedDays,cancelledSettlements:[...cancelledSettlements,...liveCancellations]};
  if(liveTickets!==current.state.tickets){delete state.npActiveTicketRollup;delete state.npTargetedRollup;}
  try { return buildSettlementFacts(state,{start,end,role:current.role,storeId,revision:current.revision}); }
  catch(error){ throw new ApiError(422,'settlement-facts-incomplete',error.message); }
}

export function listArchiveHistory(db,actor,storeId,filters={}) {
  return readArchive(db,actor,storeId,filters,async()=>adminRequired(await snapshot(db,actor,storeId)));
}

export function listClosedLedger(db,actor,storeId,filters={}) {
  return readClosedLedger(db,actor,storeId,filters,async()=>adminRequired(await snapshot(db,actor,storeId)));
}

// The period snapshot omits independently stored media and all external
// history. The selected ledger headers are fenced by this exact live revision
// and membership in calculateScopedPayrollRange.
export async function readScopedPayrollRange(db,actor,storeId,range={}){
  requirePayrollRange(range);
  const current=adminRequired(await snapshot(db,actor,storeId,null,null,{omitExternalHistory:true,omitCustomerMedia:true,allowLiveScope:true}));
  requireCondition(!current.storage?.payrollOmittedParts?.length,409,'payroll-history-scope','大容量給与台帳は対象者・期間の個別閲覧をご利用ください。');
  requireCondition(!current.storage?.mastersOmitted||range.kind==='staff',409,'master-catalog-scope','退役マスターの詳細を必要とする給与計算は対象別処理の対応範囲外です。');
  requireCondition(!current.storage?.activeTicketsOmitted||range.kind==='staff'||range.end<current.state.day.date||range.start>current.state.day.date,409,'active-ticket-payroll-scope','営業中のキャスト給与は閉店後に集計してください。');
  const section=range.kind==='staff'?staffAttendanceSection:range.kind==='cast'?castAttendanceSection:null;
  current.state=(await hydrateAttendanceForSelection(db,actor,storeId,current,current.state,{section,start:range.start,end:range.end})).state;
  if(range.kind!=='staff')current.state=(await hydrateDailyWorkRange(db,actor,storeId,current,current.state,{start:range.start,end:range.end})).state;
  return calculateScopedPayrollRange(db,actor,storeId,current,range);
}

export async function readScopedCastPayrollMonth(db,actor,storeId,selection={}){
  requireCastPayrollSelection(selection);
  const current=adminRequired(await snapshot(db,actor,storeId,null,null,{omitExternalHistory:true,omitCustomerMedia:true,allowLiveScope:true}));
  requireCondition(!current.storage?.mastersOmitted,409,'master-catalog-scope','退役マスターの詳細を必要とする給与計算は対象別処理の対応範囲外です。');
  requireCondition(!current.storage?.activeTicketsOmitted||selection.month!==current.state.day.date.slice(0,7),409,'active-ticket-payroll-scope','営業中のキャスト給与は閉店後に集計してください。');
  const selected=await readPersonPayrollRecords(db,actor,storeId,current,payrollRecordSections[0],selection.castId);
  if(selected)current.state={...current.state,payroll:{...current.state.payroll,records:selected.map(row=>{requireCondition(JSON.stringify(operationalRecord(row[0],row[1],row.at(-1),true))===JSON.stringify(row),503,'operational-relations-incomplete','給与の関連情報が一致しません。');return JSON.parse(row.at(-1));})}};
  current.state=(await hydratePayrollAttendance(db,actor,storeId,current,current.state,selection)).state;
  current.state=(await hydratePayrollDailyWork(db,actor,storeId,current,current.state,selection)).state;
  return calculateScopedCastPayrollPreview(db,actor,storeId,current,selection);
}

export async function readScopedStaffPayrollMonth(db,actor,storeId,{month,personId}={}){
  requireCondition(isPayrollMonth(month)&&typeof personId==='string'&&personId.length>0&&personId.length<=256,400,'staff-payroll-invalid','給与月と勤務者を指定してください。');
  enforceRouteMfa(actor,{method:'GET',kind:'store',section:'ledger'});
  const current=adminRequired(await snapshot(db,actor,storeId,null,null,{omitExternalHistory:true,omitCustomerMedia:true,allowLiveScope:true}));
  requireCondition(!current.profileId&&current.state?.staffLabor?.people.some(row=>row.id===personId)&&month<=current.state.day.date.slice(0,7),403,'staff-payroll-invalid','勤務者と給与月を確認してください。');
  const selected=await readPersonPayrollRecords(db,actor,storeId,current,payrollRecordSections[1],personId);
  if(selected)current.state={...current.state,staffPayroll:{...current.state.staffPayroll,records:selected.map(row=>{
    requireCondition(JSON.stringify(operationalRecord(row[0],row[1],row.at(-1),true))===JSON.stringify(row),503,'operational-relations-incomplete','給与の関連情報が一致しません。');return JSON.parse(row.at(-1));})}};
  current.state=(await hydratePayrollAttendance(db,actor,storeId,current,current.state,{month,personId})).state;
  const draft=getStaffPayrollDraft(current.state,personId,month);
  let pay;
  try{pay=draft?.status==='final'?draft.snapshot:previewStaffPayroll(current.state,draft??{personId,month,allowances:[],deductions:[]});}
  catch(error){throw new ApiError(422,'staff-payroll-calculation',error.message);}
  requireCondition(pay?.personId===personId&&pay.month===month&&Number.isSafeInteger(pay.net)&&new TextEncoder().encode(JSON.stringify(pay)).length<=512*1024,503,'staff-payroll-incomplete','給与試算内容を確認してください。');
  return {revision:current.revision,personId,month,status:draft?.status??'preview',pay};
}

export async function readScopedAccountingRange(db,actor,storeId,range={},expectedRevision){
  requireAccountingRange(range);
  const current=adminRequired(await snapshot(db,actor,storeId,null,null,{omitExternalHistory:true,omitCustomerMedia:true,allowLiveScope:true}));
  if(current.storage?.cashOmitted&&range.format==='cash'){
    const context=await readCashRangeContext(db,actor,storeId,current,range);current.state.cashMovements=context.values;
  }
  return calculateScopedAccounting(db,actor,storeId,current,range,expectedRevision);
}

function visibleSnapshot(result, actorUid) {
  if(result.historyReadOnly)return {revision:result.revision,role:result.role,...(result.profileId&&{profileId:result.profileId}),restricted:false,state:null,historyReadOnly:true,...(result.role==='admin'&&{storage:result.storage})};
  if(result.storage?.historyOmitted)throw new ApiError(503,'history-scope','履歴を読み込んでいない状態を全状態として送信できません。');
  if (result.restricted || result.unchanged) {
    const {recorded,interveningOrders,...response} = result;
    return response;
  }
  const state = { ...result.state };
  delete state.auditLog;
  if (result.profileId && getCustomRole(state,result.profileId)?.base !== result.role) {
    return { restricted:true, role:result.role, revision:result.revision, profileId:result.profileId };
  }
  const projection = projectState(state, result.role, actorUid, result.profileId);
  if (result.role === 'cast') return {state:projection,scope:'cast',role:'cast',revision:result.revision,
    ...(!projection && {restricted:true})};
  return { state:projection, revision: result.revision, role: result.role, ...(result.profileId && {profileId:result.profileId}),
    ...(result.role === 'admin' && result.storage && {storage:storeStorageUsage(result.storage)}),...(result.historyRevision!==undefined&&{historyRevision:result.historyRevision}) };
}

// Full live projection, never a partial historical snapshot masquerading as a full state.
function hotResult(result,actorUid,baseRevision,changedTickets=null) {
  const state={...projectState(result.state,result.role,actorUid,result.profileId)};
  const omittedFields=result.role==='staff'?['floorMonthSales']:['closedDays'];
  for(const field of omittedFields)delete state[field];
  let ticketChanges;
  if(changedTickets){
    const ids=new Set(changedTickets);
    const updates=state.tickets.filter(ticket=>ids.has(ticket.id));
    if(updates.length===ids.size){
      ticketChanges={count:state.tickets.length,updates};
      delete state.tickets;
    }
  }
  return {revision:result.revision,role:result.role,historyRevision:result.historyRevision,
    liveOrderPatch:{baseRevision,omittedFields,state,...(ticketChanges&&{ticketChanges})},
    ...(result.role==='admin'&&{storage:storeStorageUsage(result.storage)})};
}

async function changedVisitIds(db,storeId,baseRevision,revision,includeSettlements){
  const distance=revision-baseRevision;
  if(distance<=0||distance>orderConcurrencyWindow)return null;
  const rows=await readRows(db,`SELECT o.revision,json_extract(a.payload,'$.target.id') AS id
    FROM np_operations o JOIN np_audit_events a ON a.store_id=o.store_id AND a.operation_id=o.operation_id AND a.revision=o.revision
    WHERE o.store_id=? AND o.revision>? AND o.revision<=?
      AND (o.operation='order' OR (?=1 AND o.operation='settle'))
      AND json_valid(a.payload) AND json_extract(a.payload,'$.action')=o.operation
      AND json_extract(a.payload,'$.target.kind')='ticket' ORDER BY o.revision`,storeId,baseRevision,revision,includeSettlements?1:0);
  if(rows.length!==distance||rows.some((row,index)=>row.revision!==baseRevision+index+1||typeof row.id!=='string'||!row.id))return null;
  return rows.map(row=>row.id);
}

function canHotOrder(result,historyRevision) {
  const {state,storage,revision,role,profileId}=result;
  return storage?.historyOmitted===true&&!storage.mediaOmitted&&!storage.configRulesOmitted&&!storage.masterDetailsOmitted&&!storage.storeConfigOmitted&&storage.format===3&&!profileId&&['admin','manager','staff'].includes(role)&&
    result.historyRevision===historyRevision&&Number.isSafeInteger(historyRevision)&&
    storage.archiveSourceRevision===revision&&Number.isSafeInteger(storage.archiveRevision)&&
    storage.ledgerSourceRevision===revision&&storage.ledgerFormat===1&&storage.ledgerOmittedDays===0&&
    state?.day.status==='open'&&!state.terminalPaymentPlans?.some(row=>row.status==='open')&&
    // A first capture of help assignments bootstraps from archive history.
    !(!state.helpCompensation&&state.tickets.some(ticket=>ticket.castRotation?.some(row=>row.assignmentKind==='help'&&row.startedAt!==null)))&&
    !state.guestOrders?.sessions?.some(row=>!row.revokedAt);
}

async function scopedVisible(db,actor,storeId,current){
  if(!canUseLiveScope(current))throw new ApiError(409,'live-scope-unavailable','分割営業モードを利用できません。最新のデータを確認してください。');
  const {floorMonthSales,openingCashHints,todayReport}=await scopeFacts(db,actor,storeId,current);
  const commands=scopedCommandsFor(current),canOpen=commands.includes('open'),admin=current.role==='admin';
  const sales=roleGroupAllowed(current.state,current.role,'reports')?floorMonthSales:null;
  const state=projectState(projectScopedState(current.state,sales),current.role,actor.uid);state.floorMonthSales=sales;
  return {revision:current.revision,role:current.role,historyRevision:current.historyRevision,state,...(admin&&{storage:storeStorageUsage(current.storage)}),
    liveScope:{commands,closedDates:admin||canOpen?[...current.storage.externalEntry.dates]:[],openingCashHints:canOpen?openingCashHints:[],...(todayReport&&{todayReport}),omittedFields:[...scopedOmissions,...(current.storage.inventoryOmitted?['movements']:[]),...(current.storage.cashOmitted?['cashMovements.history']:[]),...(current.storage.payrollOmittedParts?.length?['payroll.records.history']:[]),...(current.storage.attendanceOmittedParts?.length?['attendance.history']:[]),...(current.storage.scheduleOmitted?['work-schedule.history']:[]),...(current.storage.ticketsOmitted?['tickets.closed-cache']:[]),...(current.storage.activeTicketsOmitted?['tickets.completed-history']:[]),...(current.storage.targetedTicketsOmitted?['tickets.active-details']:[]),...(current.storage.mastersOmitted?['masters.archived-details']:[]),...(current.storage.profilesOmitted?['customers.profile-details']:[]),...(current.storage.configRulesOmitted?['settings.rule-history']:[]),...(current.storage.masterDetailsOmitted?['masters.active-extra']:[]),...(current.storage.storeConfigOmitted?['settings.legacy-details']:[]),...(current.storage.printOmitted?['printDocuments.history']:[]),...(current.storage.bookingsOmitted?['floorBookings.history']:[]),...(current.storage.ticketRows?.some(r=>r.projectedLegacy)?['tickets.legacy-details']:[])],...(current.storage.streamedArchiveMode&&{streamedArchiveMode:true}),...(current.storage.masterIntegrityMode&&{masterIntegrityMode:true}),...(current.storage.profileEntry&&{customerProfileMode:true})}};
}

function autoExtensionDue(state, now) {
  const deadline = state ? getNextAutoExtensionAt(state) : null;
  return deadline != null && deadline <= now;
}

function saveAutoExtensionSync(db, actor, storeId, current, now) {
  return saveOperation(db, actor, storeId, {
    operationId: crypto.randomUUID(), operation: 'command', value: {type:'syncAutoExtensions'},
    expectedRevision: current.revision,
    ...(current.storage?.historyOmitted&&{liveScope:true,historyRevision:current.historyRevision}),
  }, current, now);
}

async function scheduledExtensionSnapshot(db, storeId, {omitHistory=true}={}) {
  const metadata=`h.source_revision AS archive_source_revision,h.archive_revision,l.source_revision AS ledger_source_revision,l.ledger_revision,l.format_version AS ledger_format,l.omitted_days AS ledger_omitted_days,${inventoryMetadata},${omitHistory?payrollOmissionSql(`substr(marker.payload,${operationalManifestPrefix.length+1})`,'marker.payload'):'0'} AS payroll_omitted,${omitHistory?attendanceOmissionSql(`substr(marker.payload,${operationalManifestPrefix.length+1})`,'marker.payload'):'0'} AS attendance_omitted,${omitHistory?scheduleOmissionSql(`substr(marker.payload,${operationalManifestPrefix.length+1})`,'marker.payload'):'0'} AS schedule_omitted,${omitHistory?nativeTicketOmissionSql(`substr(marker.payload,${operationalManifestPrefix.length+1})`,'marker.payload'):'0'} AS tickets_omitted`;
  const joins=`LEFT JOIN np_archive_projection h ON h.store_id=s.id LEFT JOIN np_closed_ledger_projection l ON l.store_id=s.id LEFT JOIN np_inventory_projection i ON i.store_id=s.id LEFT JOIN np_state_chunks marker ON marker.store_id=s.id AND marker.position=0`;
  const columns=`a.revision,a.archive_source_revision,a.archive_revision,a.ledger_source_revision,a.ledger_revision,a.ledger_format,a.ledger_omitted_days,${inventoryColumns},a.payroll_omitted,a.attendance_omitted,a.schedule_omitted,a.tickets_omitted`;
  const rows = await readRows(db, `WITH access AS (SELECT s.id,s.revision,${metadata} FROM np_stores s ${joins} WHERE s.id=?)
    SELECT ${columns},NULL AS section,c.position,c.payload,NULL AS row_kind FROM access a JOIN np_state_chunks c ON c.store_id=a.id
    UNION ALL SELECT ${columns},c.section,c.position,c.payload,NULL AS row_kind FROM access a JOIN np_state_sections c ON c.store_id=a.id
    ${omitHistory?'':normalizedHistoryReadSql(columns)} ${auxiliaryStateReadSql(columns,'1',{omitCustomerMedia:omitHistory,omitInventoryLedger:omitHistory,cashPartial:omitHistory?'1':'0',payrollPartial:'a.payroll_omitted=1',attendancePartial:'a.attendance_omitted=1'})} ORDER BY section,position`,storeId);
  if (!rows.length) return null;
  const revision = rows[0].revision;
  const entries=scheduleEntriesFromManifest(rows.find(row=>row.row_kind==null&&row.section===null&&row.position===0)?.payload);
  const scheduleRows=entries&&rows[0].schedule_omitted!==1?await readScheduleSnapshotRows(db,null,storeId,{revision},entries):[];
  const ticketEntry=nativeTicketEntryFromManifest(rows.find(row=>row.row_kind==null&&row.section===null&&row.position===0)?.payload);
  const ticketRows=ticketEntry&&rows[0].tickets_omitted!==1&&rows[0].tickets_omitted!==3?await readNativeTicketRows(db,null,storeId,{revision},ticketEntry,{activeOnly:rows[0].tickets_omitted===2}):[];
  if(ticketEntry&&rows[0].tickets_omitted===1)await verifyNativeTicketCoverage(db,storeId,revision,ticketEntry);
  const masterManifest=rows.find(row=>row.row_kind==null&&row.section===null&&row.position===0)?.payload,masterIntegrityMode=['NP-POS-SECTIONS-VG\n','NP-POS-SECTIONS-VH\n','NP-POS-SECTIONS-VI\n','NP-POS-SECTIONS-VJ\n'].some(prefix=>masterManifest?.startsWith(prefix))===true,catalog=masterEntriesFromManifest(masterManifest);
  const omitMasterArchive=Boolean(omitHistory&&masterArchivedBytes(catalog)>=masterOmissionThreshold);
  const omitMasterDetails=Boolean(omitHistory&&masterIntegrityMode&&masterDetailsShouldOmit(catalog));
  const masterRows=await readMasterCatalogRows(db,null,storeId,{revision},catalog,{omitArchive:omitMasterArchive,omitDetails:omitMasterDetails,integrity:masterIntegrityMode});
  const profile=profileEntryFromManifest(rows.find(row=>row.row_kind==null&&row.section===null&&row.position===0)?.payload),omitProfiles=Boolean(omitHistory&&customerProfileBytes(profile)>=profileOmissionThreshold);
  const profileRows=await readProfileRows(db,null,storeId,{revision},profile,{omit:omitProfiles});
  const manifest=rows.find(row=>row.row_kind==null&&row.section===null&&row.position===0)?.payload,ruleEntries=configRuleEntriesFromManifest(manifest),omitConfigRules=Boolean(omitHistory&&['NP-POS-SECTIONS-VF\n','NP-POS-SECTIONS-VG\n','NP-POS-SECTIONS-VH\n','NP-POS-SECTIONS-VI\n','NP-POS-SECTIONS-VJ\n'].some(prefix=>manifest?.startsWith(prefix))&&configRuleBytes(ruleEntries)>=configRuleOmissionThreshold);
  const configRuleRows=await readConfigRuleRows(db,null,storeId,{revision},ruleEntries,{omit:omitConfigRules,deepRelationsMode:['NP-POS-SECTIONS-VH\n','NP-POS-SECTIONS-VI\n','NP-POS-SECTIONS-VJ\n'].some(prefix=>manifest.startsWith(prefix))});
  const storeConfigEntries=storeConfigEntriesFromManifest(manifest),omitStoreConfig=Boolean(omitHistory&&masterIntegrityMode&&storeConfigShouldOmit(storeConfigEntries));
  const storeConfigRows=masterIntegrityMode?await readStoreConfigRows(db,null,storeId,{revision},storeConfigEntries,{omit:omitStoreConfig,relationMode:['NP-POS-SECTIONS-VH\n','NP-POS-SECTIONS-VI\n','NP-POS-SECTIONS-VJ\n'].some(prefix=>manifest.startsWith(prefix))}):[];
  const printEntry=printEntryFromManifest(manifest),omitPrintHistory=Boolean(printEntry&&omitHistory);
  const printRows=printEntry?await readPrintRows(db,null,storeId,{revision},printEntry,{omit:omitPrintHistory}):[];
  const bookingEntry=bookingEntryFromManifest(manifest),omitBookingHistory=Boolean(bookingEntry&&omitHistory);
  const bookingRows=bookingEntry?await readBookingRows(db,null,storeId,{revision},bookingEntry,{omit:omitBookingHistory}):[];
  const current={...storedState(rows,revision,{printRows,omitPrintHistory,bookingRows,omitBookingHistory,masterRows,omitMasterArchive,profileRows,omitProfiles,configRuleRows,omitConfigRules,omitMasterDetails,storeConfigRows,omitStoreConfig,ticketRows,omitTickets:rows[0].tickets_omitted===1,omitActiveTickets:rows[0].tickets_omitted===2,omitTargetedTickets:rows[0].tickets_omitted===3,scheduleRows,omitSchedule:rows[0].schedule_omitted===1,omitExternalHistory:omitHistory,omitCustomerMedia:omitHistory,omitInventoryLedger:omitHistory,omitCashHistory:omitHistory,omitPayrollRecords:rows[0].payroll_omitted===1,omitAttendanceRecords:rows[0].attendance_omitted===1}),revision,role:'admin',historyRevision:rows[0].ledger_revision};
  if(current.storage?.payrollOmittedParts)await verifyOmittedPayrollParts(db,storeId,revision,current.storage.payrollOmittedParts);
  if(current.storage?.attendanceOmittedParts)await prepareActiveAttendance(db,null,storeId,current);
  await prepareActiveSchedule(db,null,storeId,current);
  await prepareActiveArchive(db,null,storeId,current);
  await prepareTargetedVisitScope(db,null,storeId,current);
  if(current.storage?.historyOmitted&&!canUseLiveScope(current))return scheduledExtensionSnapshot(db,storeId,{omitHistory:false});
  return current;
}

export async function runScheduledAutoExtensions(db,{now = Date.now(),limit = 12} = {}) {
  const due = await readRows(db,`SELECT store_id FROM np_auto_extension_schedule
    WHERE next_at IS NOT NULL AND next_at <= ? ORDER BY next_at,store_id LIMIT ?`,now,limit);
  const unindexed = await readRows(db,`SELECT s.id AS store_id FROM np_stores s
    WHERE s.revision > 0 AND NOT EXISTS (SELECT 1 FROM np_auto_extension_schedule q WHERE q.store_id = s.id)
    ORDER BY s.id LIMIT ?`,limit);
  const storeIds = new Set([...due,...unindexed].map(({store_id}) => store_id));
  for (const storeId of storeIds) {
    try {
      const current = await scheduledExtensionSnapshot(db,storeId);
      if (!current) continue;
      if (autoExtensionDue(current.state,now)) {
        await saveAutoExtensionSync(db,automaticExtensionActor,storeId,current,now);
      } else {
        await prepared(db,`INSERT INTO np_auto_extension_schedule (store_id,next_at)
          SELECT id, ? FROM np_stores WHERE id = ? AND revision = ?
          ON CONFLICT (store_id) DO UPDATE SET next_at = excluded.next_at`,
        getNextAutoExtensionAt(current.state),storeId,current.revision).all();
      }
    } catch (error) {
      // Overlapping schedulers can legitimately lose the revision fence to
      // the other successful job; the next cron will read the new deadline.
      if(error instanceof ApiError&&['live-scope-stale','revision-conflict'].includes(error.code))continue;
      console.error(JSON.stringify({event:'scheduled_auto_extension_failed',storeId,name:error.name,...(error instanceof ApiError&&{code:error.code})}));
    }
  }
}

async function readVisibleState(db, actor, storeId,{liveScope=false,focusTicketId=null}={}) {
  if(liveScope){
    for(let attempt=0;attempt<3;attempt++){
      const current=await snapshot(db,actor,storeId,null,null,{omitExternalHistory:true,omitCustomerMedia:true,allowLiveScope:true,allowHistoryReadOnly:true});
      if(!canUseLiveScope(current))break;
      try{if(focusTicketId)await focusTargetedVisit(db,actor,storeId,current,focusTicketId);return await scopedVisible(db,actor,storeId,current);}
      catch(error){if(error.code!=='live-scope-stale')throw error;}
      if(attempt===2)throw new ApiError(503,'live-scope-response-pending','操作の確定後に別の端末が更新しました。同じ操作番号で同期してください。');
    }
  }
  return visibleSnapshot(await snapshot(db, actor, storeId,null,null,{allowHistoryReadOnly:true}), actor.uid);
}

async function prefersOperationalScope(db,actor,storeId){
 const row=await resultRow(db,`SELECT substr(c.payload,1,19) IN ('NP-POS-SECTIONS-VH'||char(10),'NP-POS-SECTIONS-VI'||char(10),'NP-POS-SECTIONS-VJ'||char(10)) AS deep_relations,CASE WHEN json_valid(substr(c.payload,${operationalManifestPrefix.length+1})) THEN json_extract(substr(c.payload,${operationalManifestPrefix.length+1}),'$.totalBytes') ELSE NULL END AS total,${payrollOmissionSql(`substr(c.payload,${operationalManifestPrefix.length+1})`,'c.payload')} AS payroll_omitted,${attendanceOmissionSql(`substr(c.payload,${operationalManifestPrefix.length+1})`,'c.payload')} AS attendance_omitted,${scheduleOmissionSql(`substr(c.payload,${operationalManifestPrefix.length+1})`,'c.payload')} AS schedule_omitted,${nativeTicketOmissionSql(`substr(c.payload,${operationalManifestPrefix.length+1})`,'c.payload')} AS tickets_omitted,${masterOmissionSql(`substr(c.payload,${operationalManifestPrefix.length+1})`,'c.payload')} AS masters_omitted,${profileOmissionSql(`substr(c.payload,${operationalManifestPrefix.length+1})`,'c.payload')} AS profiles_omitted,${configRuleOmissionSql(`substr(c.payload,${operationalManifestPrefix.length+1})`,'c.payload')} AS config_rules_omitted,${masterDetailOmissionSql(`substr(c.payload,${operationalManifestPrefix.length+1})`,'c.payload')} AS master_details_omitted,${storeConfigOmissionSql(`substr(c.payload,${operationalManifestPrefix.length+1})`,'c.payload')} AS settings_omitted,CASE WHEN substr(c.payload,1,19) IN ('NP-POS-SECTIONS-VI'||char(10),'NP-POS-SECTIONS-VJ'||char(10)) AND json_valid(substr(c.payload,20)) THEN COALESCE((SELECT json_extract(value,'$.bytes') FROM json_each(substr(c.payload,20),'$.entries') WHERE json_extract(value,'$.external')='print-ledger'),0) ELSE 0 END AS print_bytes,CASE WHEN substr(c.payload,1,19)='NP-POS-SECTIONS-VJ'||char(10) AND json_valid(substr(c.payload,20)) THEN COALESCE((SELECT json_extract(value,'$.bytes') FROM json_each(substr(c.payload,20),'$.entries') WHERE json_extract(value,'$.external')='booking-ledger'),0) ELSE 0 END AS booking_bytes
 FROM np_stores s JOIN np_store_access m ON m.store_id=s.id AND m.uid=? AND m.role IN ('admin','manager','staff')
 LEFT JOIN np_member_role_profiles p ON p.store_id=s.id AND p.uid=m.uid
 JOIN np_state_chunks c ON c.store_id=s.id AND c.position=0 AND substr(c.payload,1,${operationalManifestPrefix.length}) IN ('NP-POS-SECTIONS-V7'||char(10),'NP-POS-SECTIONS-V8'||char(10),'NP-POS-SECTIONS-V9'||char(10),'NP-POS-SECTIONS-VA'||char(10),'NP-POS-SECTIONS-VB'||char(10),'NP-POS-SECTIONS-VC'||char(10),'NP-POS-SECTIONS-VD'||char(10),'NP-POS-SECTIONS-VE'||char(10),'NP-POS-SECTIONS-VF'||char(10),'NP-POS-SECTIONS-VG'||char(10),'NP-POS-SECTIONS-VH'||char(10),'NP-POS-SECTIONS-VI'||char(10),'NP-POS-SECTIONS-VJ'||char(10))
 WHERE s.id=? AND p.profile_id IS NULL`,actor.uid,storeId);
 return Number.isSafeInteger(row?.total)&&(row.total>=(row.deep_relations===1?16777216:liveScopeThreshold)||row.payroll_omitted===1||row.attendance_omitted===1||row.schedule_omitted===1||row.tickets_omitted>0||row.masters_omitted===1||row.profiles_omitted===1||row.config_rules_omitted===1||row.master_details_omitted===1||row.settings_omitted===1||row.print_bytes>=printOmissionThreshold||row.booking_bytes>=bookingOmissionThreshold);
}

export async function readState(db, actor, storeId, since,{liveOrderPatch,liveVisitDelta,historyRevision,liveScope,focusTicketId=null}={}) {
  requireCondition(focusTicketId===null||typeof focusTicketId==='string'&&focusTicketId.length>0&&focusTicketId.length<=256&&liveScope===true,400,'native-ticket-focus','利用中の伝票を選択してください。');
  const wantsPatch=liveOrderPatch===true&&Number.isSafeInteger(since)&&since>0&&Number.isSafeInteger(historyRevision)&&historyRevision>=0;
  // For V7 large stores select the date-indexed cash query directly; a
  // dynamic OR across the whole journal can scan tens of thousands of rows.
  const bounded=liveScope===true&&await prefersOperationalScope(db,actor,storeId);
  let current = await snapshot(db, actor, storeId, since,null,{omitExternalHistory:wantsPatch||bounded,omitCustomerMedia:bounded,selectLargeScope:liveScope===true&&!bounded,allowHistoryReadOnly:true,allowLiveScope:liveScope===true});
  const now = Date.now();
  if(current.storage?.historyOmitted){
    if(liveScope===true&&(current.storage.totalBytes>=(current.storage.deepRelationsMode?16777216:liveScopeThreshold)||current.storage.payrollOmittedParts?.length||current.storage.attendanceOmittedParts?.length||current.storage.scheduleOmitted||current.storage.ticketsOmitted||current.storage.activeTicketsOmitted||current.storage.mastersOmitted||current.storage.profilesOmitted||current.storage.configRulesOmitted||current.storage.masterDetailsOmitted||current.storage.storeConfigOmitted||current.storage.printOmitted||current.storage.bookingsOmitted)&&canUseLiveScope(current)){
      if(autoExtensionDue(current.state,now))return saveAutoExtensionSync(db,actor,storeId,current,now);
      if(focusTicketId)await focusTargetedVisit(db,actor,storeId,current,focusTicketId);
      return scopedVisible(db,actor,storeId,current);
    }
    if(wantsPatch&&canHotOrder(current,historyRevision)&&!autoExtensionDue(current.state,now)){
      const changed=liveVisitDelta===true?await changedVisitIds(db,storeId,since,current.revision,current.role!=='staff'):null;
      if(changed||await hasOnlyInterveningOrders(db,storeId,since,current.revision,current.role!=='staff'))return hotResult(current,actor.uid,since,changed);
    }
    current=await snapshot(db,actor,storeId,since,null,{allowHistoryReadOnly:true});
  }

  if (current.role !== 'cast' && autoExtensionDue(current.state, now)) return saveAutoExtensionSync(db, actor, storeId, current, now);
  return visibleSnapshot(current, actor.uid);
}

export async function listAudit(db, actor, storeId, { before = null, limit = 50, ticketId = null, registerDate = null, date = null, actorQuery = null, actionQuery = null } = {}, auditVault) {
  requireCondition(before === null || (Number.isSafeInteger(before) && before > 0),
    400, 'invalid-audit-cursor', '監査ログの表示位置を確認してください。');
  requireCondition(Number.isInteger(limit) && limit >= 1 && limit <= 100,
    400, 'invalid-audit-limit', '監査ログの表示件数を確認してください。');
  requireCondition(ticketId === null || typeof ticketId === 'string' && /^[a-zA-Z0-9_.:-]{1,128}$/.test(ticketId),
    400,'invalid-audit-target','伝票の操作履歴を確認してください。');
  requireCondition(registerDate === null || ticketId === null && isReportDate(registerDate),
    400,'invalid-audit-target','レジの操作履歴を確認する営業日を指定してください。');
  requireCondition(date===null||isReportDate(date),400,'invalid-audit-date','監査ログの操作日を確認してください。');
  requireCondition([actorQuery,actionQuery].every(value=>value===null||typeof value==='string'&&value.length<=auditQueryLimit),
    400,'invalid-audit-query','担当者または操作の検索条件を確認してください。');
  const operator=auditQuery(actorQuery)||null,operation=auditQuery(actionQuery)||null;
  const bounds=date===null?null:auditDateBounds(date);
  const rows = await readRows(db, `SELECT m.role, s.revision AS store_revision, e.revision, e.payload FROM np_store_access m
    JOIN np_stores s ON s.id = m.store_id
    LEFT JOIN np_audit_events e ON e.store_id = m.store_id AND m.role = 'admin'
      AND (? IS NULL OR e.revision < ?)
      AND (? IS NULL OR CASE WHEN json_valid(e.payload) THEN json_extract(e.payload,'$.target.kind') = 'ticket'
        AND (json_extract(e.payload,'$.target.id') = ? OR EXISTS (SELECT 1 FROM json_each(e.payload,'$.relatedTicketIds') r WHERE r.value = ?)) END)
      AND (? IS NULL OR CASE WHEN json_valid(e.payload) THEN json_extract(e.payload,'$.businessDate') = ?
        AND json_extract(e.payload,'$.action') IN ('close','correctRegisterCount') END)
      AND (? IS NULL OR CASE WHEN json_valid(e.payload) THEN json_type(e.payload,'$.at') IN ('integer','real')
        AND json_extract(e.payload,'$.at') >= ? AND json_extract(e.payload,'$.at') < ? END)
      AND (? IS NULL OR CASE WHEN json_valid(e.payload) THEN instr(lower(json_extract(e.payload,'$.actor.label')),?) > 0
        OR instr(lower(json_extract(e.payload,'$.actor.id')),?) > 0 END)
      AND (? IS NULL OR CASE WHEN json_valid(e.payload) THEN json_extract(e.payload,'$.action') IN (SELECT value FROM json_each(?))
        OR instr(lower(json_extract(e.payload,'$.action')),?) > 0
        OR (json_extract(e.payload,'$.action') = 'saveCustomer' AND instr(lower(json_extract(e.payload,'$.after.bottleAction')),?) > 0) END)
    WHERE m.store_id = ? AND m.uid = ? ORDER BY e.revision DESC LIMIT ?`,
  before,before,ticketId,ticketId,ticketId,registerDate,registerDate,date,bounds?.start??null,bounds?.end??null,
  operator,operator,operator,operation,operation?JSON.stringify(auditActionIds(operation)):null,operation,operation,storeId,actor.uid,limit+1);
  adminRequired(memberRequired(rows[0]));
  const page = rows.slice(0, limit).filter((row) => row.payload !== null);
  const nextBefore = rows.length > limit ? page.at(-1).revision : null;
  const integrity = auditVault ? await verifyAuditPage(auditVault.binding,auditVault.secret,storeId,{
    rows:page,minRevision:nextBefore ?? 1,maxRevision:before === null ? rows[0].store_revision : before - 1,
    filtered:[ticketId,registerDate,date,operator,operation].some(value=>value!==null),currentRevision:rows[0].store_revision,
  }) : undefined;
  const events = page.flatMap(({payload}) => {
    try { const event = JSON.parse(payload); return event && typeof event === 'object' && !Array.isArray(event) ? [event] : []; }
    catch { return []; }
  });
  return {events,nextBefore,...(integrity && {integrity:events.length === page.length ? integrity : {...integrity,status:'mismatch'}})};
}


async function getFingerprint(operation, value) {
  const hash = await crypto.subtle.digest('SHA-256', textEncoder.encode(JSON.stringify([operation, value])));
  return [...new Uint8Array(hash)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

function operationLog(db, storeId, operationId) {
  return resultRow(db, `SELECT actor_uid, fingerprint FROM np_operations WHERE store_id = ? AND operation_id = ?`, storeId, operationId);
}

function matchingOperation(record, actor, fingerprint) {
  if (!record) return false;
  requireCondition(record.actor_uid === actor.uid && record.fingerprint === fingerprint, 409, 'operation-reused',
    '同じ操作番号で異なる内容を保存できません。');
  return true;
}

const currentOperation = `EXISTS (SELECT 1 FROM np_operations o JOIN np_stores s ON s.id = o.store_id
  WHERE o.store_id = ? AND o.operation_id = ? AND o.actor_uid = ? AND o.revision = ? AND s.revision = ?)`;

function writeSnapshot(db, storeId, state, storage, previousStorage, revision, conditionArgs,previousState) {
  const statements = [...writePrintRows(db,storeId,storage,currentOperation,conditionArgs),...writeBookingRows(db,storeId,storage,currentOperation,conditionArgs),...(storage.normalizeStreamedArchive?normalizeArchiveExtensions(db,storeId,closedLineExtensions,currentOperation,conditionArgs):[])];
  const baseFields=source=>new Map([...(source?.fields??new Map())].filter(([name])=>name==='cancelledSettlements'||!source?.typedFields?.has(name)));
  const previous = [2,3].includes(previousStorage?.format) ? baseFields(previousStorage) : new Map();
  const nextFields=baseFields(storage);
  const cancellationPositions=source=>new Set((source?.typedFields?.get('cancelledSettlements')??[]).map(row=>row[1]));
  const oldCancellationPositions=cancellationPositions(previousStorage);
  const nextCancellationPositions=cancellationPositions(storage);
  // Keep D1 statements bounded by both its parameter count and payload size.
  // Multiple small sections normally change together (orders, stock, movement,
  // settlements). One guarded upsert for that group avoids per-section overhead.
  let changed = [], changedBytes = 0;
  const flush = () => {
    if (!changed.length) return;
    if(storage.entityNormalized){
      // V5 stores thousands of small independent rows. Bound the JSON bind by
      // bytes, not the number of D1 parameters; migration remains one CAS batch.
      statements.push(prepared(db,`INSERT INTO np_state_sections (store_id,section,position,payload)
        SELECT ?,json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]') FROM json_each(?) WHERE ${currentOperation}
        ON CONFLICT (store_id,section,position) DO UPDATE SET payload=excluded.payload`,storeId,JSON.stringify(changed),...conditionArgs));
    }else{
      const values = changed.map(() => '(?,?,?)').join(',');
      statements.push(prepared(db,`INSERT INTO np_state_sections (store_id,section,position,payload)
        SELECT ?,column1,column2,column3 FROM (VALUES ${values}) WHERE ${currentOperation}
        ON CONFLICT (store_id,section,position) DO UPDATE SET payload = excluded.payload`,
        storeId,...changed.flat(),...conditionArgs));
    }
    changed = []; changedBytes = 0;
  };
  for (const [section,pieces] of nextFields) {
    const before = previous.get(section) ?? [];
    const mixedCancellation=section==='cancelledSettlements';
    const movedToLedger=[];
    for (const [position,payload] of pieces.entries()) {
      const previouslyTyped=mixedCancellation&&oldCancellationPositions.has(position);
      if(mixedCancellation&&nextCancellationPositions.has(position)){
        if(!previouslyTyped&&before[position]!==undefined)movedToLedger.push(position);
        continue;
      }
      if (!previouslyTyped&&payload === before[position]) continue;
      // The conservative UTF-8 upper bound avoids repeatedly encoding chunks.
      const bytes = (section.length + payload.length) * 3 + 32;
      if (changed.length >= (storage.entityNormalized?600:28) || changedBytes + bytes > 750_000) flush();
      changed.push([section,position,payload]);changedBytes+=bytes;
    }
    for(let i=0;i<movedToLedger.length;i+=400){
      statements.push(prepared(db,`DELETE FROM np_state_sections WHERE store_id=? AND section=?
        AND position IN (SELECT value FROM json_each(?)) AND ${currentOperation}`,storeId,section,JSON.stringify(movedToLedger.slice(i,i+400)),...conditionArgs));
    }
    if (pieces.length < before.length) statements.push(prepared(db,`DELETE FROM np_state_sections
      WHERE store_id = ? AND section = ? AND position >= ? AND ${currentOperation}`,storeId,section,pieces.length,...conditionArgs));
  }
  flush();
  for (const section of previous.keys()) {
    if (!nextFields.has(section)) statements.push(prepared(db,`DELETE FROM np_state_sections
      WHERE store_id = ? AND section = ? AND ${currentOperation}`,storeId,section,...conditionArgs));
  }
  if (storage.manifest !== previousStorage?.manifest) statements.push(prepared(db,`INSERT INTO np_state_chunks (store_id,position,payload)
    SELECT ?,0,? WHERE ${currentOperation} ON CONFLICT (store_id,position) DO UPDATE SET payload = excluded.payload`,
  storeId,storage.manifest,...conditionArgs));
  if (previousStorage?.format === 1) statements.push(prepared(db,`DELETE FROM np_state_chunks
    WHERE store_id = ? AND position > 0 AND ${currentOperation}`,storeId,...conditionArgs));
  statements.push(prepared(db,`INSERT INTO np_auto_extension_schedule (store_id,next_at)
    SELECT ?, ? WHERE ${currentOperation}
    ON CONFLICT (store_id) DO UPDATE SET next_at = excluded.next_at WHERE next_at IS NOT excluded.next_at`,
  storeId,getNextAutoExtensionAt(state),...conditionArgs));
  if(storage.replacedExternalTender){
    statements.push(...scopedTenderReplacementStatements(db,storeId,storage,previousStorage,revision,currentOperation,conditionArgs));
  }else if(storage.replacedExternalHeader){
    statements.push(...scopedRegisterReplacementStatements(db,storeId,storage,previousStorage,revision,currentOperation,conditionArgs));
  }else if(storage.activeArchiveClose){
    statements.push(...appendActiveArchiveClose(db,storeId,state,storage,previousStorage,revision,currentOperation,conditionArgs));
  }else if(storage.appendedExternalDate){
    statements.push(...appendArchiveIndexStatements(db,storeId,state,storage,previousStorage,revision,currentOperation,conditionArgs));
    statements.push(...appendClosedLedgerStatements(db,storeId,state,storage,previousStorage,revision,currentOperation,conditionArgs));
  }else if(storage.historyOmitted){
    // The encoder has checked the marker and unchanged cancellation section.
    // The authorizing operation CAS checks both old projection fences; only
    // source_revision changes, the archived rows and archive version remain.
    statements.push(prepared(db,`UPDATE np_archive_projection SET source_revision=? WHERE store_id=? AND ${currentOperation}`,revision,storeId,...conditionArgs));
    statements.push(prepared(db,`UPDATE np_closed_ledger_projection SET source_revision=? WHERE store_id=? AND ${currentOperation}`,revision,storeId,...conditionArgs));
  }else{
    statements.push(...archiveIndexStatements(db,storeId,state,previousState,storage,previousStorage,revision,currentOperation,conditionArgs));
    statements.push(...closedLedgerStatements(db,storeId,state,previousState,storage,previousStorage,revision,currentOperation,conditionArgs));
  }
  statements.push(...movementLedgerStatements(db,storeId,state,previousState,storage,previousStorage,revision,currentOperation,conditionArgs));
  statements.push(...writeCustomerMediaStatements(db,storeId,storage,previousStorage,revision,currentOperation,conditionArgs));
  statements.push(...writeOperationalRecords(db,storeId,storage,previousStorage,currentOperation,conditionArgs));
  statements.push(...writeScheduleRows(db,storeId,storage,currentOperation,conditionArgs));
  statements.push(...writeNativeTicketRows(db,storeId,storage,previousStorage,currentOperation,conditionArgs));
  statements.push(...writeActiveArchiveRows(db,storeId,state,previousState,storage,previousStorage,currentOperation,conditionArgs));
  statements.push(...writeTargetedVisitRows(db,storeId,state,storage,currentOperation,conditionArgs));
  statements.push(...writeMasterCatalogRows(db,storeId,storage,currentOperation,conditionArgs));
  statements.push(...writeProfileRows(db,storeId,storage,currentOperation,conditionArgs));
  statements.push(...writeConfigRuleRows(db,storeId,storage,currentOperation,conditionArgs));
  statements.push(...writeStoreConfigRows(db,storeId,storage,currentOperation,conditionArgs));
  statements.push(prepared(db,`UPDATE np_stores SET revision = ? WHERE id = ? AND ${currentOperation}`,revision,storeId,...conditionArgs));
  return statements;
}

async function revokePayrollMembership(db,actor,storeId,memberUid,oldRole,role,profileId,profileRevision) {
  const current = adminRequired(await snapshot(db,actor,storeId));
  requireCondition(profileRevision === null || current.revision === profileRevision,409,'membership-conflict','最新の役職設定を確認してください。');
  if (current.revision === 0) {
    const filter = `WHERE store_id = ? AND uid = ? AND role = ?
      AND EXISTS (SELECT 1 FROM np_stores s WHERE s.id = ? AND s.revision = 0)
      AND EXISTS (SELECT 1 FROM np_store_access m WHERE m.store_id = ? AND m.uid = ? AND m.role = 'admin')`;
    const values = [storeId,memberUid,oldRole,storeId,storeId,actor.uid];
    let row;
    if (role === undefined) {
      row = await securityRow(db,actor,'revoke-payroll-membership',`INSERT INTO np_store_access_blocks (store_id, uid, email)
        SELECT store_id, uid, email FROM np_members ${filter} ON CONFLICT DO NOTHING RETURNING uid`,...values);
    } else {
      const [updated] = await securityBatch(db,actor,'revoke-payroll-membership',[
        prepared(db,`UPDATE np_members SET role = ? ${filter} RETURNING uid`,role,...values),
        assignMemberProfile(db,storeId,memberUid,profileId,'changes() > 0',[]),
      ]);
      row = updated.results?.[0];
    }
    requireCondition(row,409,'membership-conflict','メンバーの権限が更新されました。最新の内容を確認してください。');
    return {ok:true};
  }
  const operationId = crypto.randomUUID();
  const revision = current.revision + 1;
  const cast = oldRole === 'cast';
  const links = cast ? current.state.castAccounts : current.state.staffPayroll?.links;
  const oldLink = links?.find(({uid}) => uid === memberUid);
  const remaining = oldLink ? links.filter(({uid}) => uid !== memberUid) : null;
  const state = !oldLink ? current.state : cast ? {...current.state,castAccounts:remaining}
    : {...current.state,staffPayroll:{...current.state.staffPayroll,links:remaining}};
  const now = Date.now();
  const operation = cast ? 'revokeCastMembership' : 'revokeStaffPayrollMembership';
  const fingerprint = await getFingerprint(operation,{memberUid,role:role ?? null});
  const args = [storeId,operationId,actor.uid,revision,current.revision];
  const statements = [prepared(db, `INSERT INTO np_operations (store_id, operation_id, actor_uid, operation, fingerprint, revision, recorded_at)
    SELECT s.id, ?, ?, ?, ?, ?, ? FROM np_stores s WHERE s.id = ? AND s.revision = ?
    AND EXISTS (SELECT 1 FROM np_store_access m WHERE m.store_id = s.id AND m.uid = ? AND m.role = 'admin')
    AND EXISTS (SELECT 1 FROM np_store_access t WHERE t.store_id = s.id AND t.uid = ? AND t.role = ? AND t.source = 'direct') ON CONFLICT DO NOTHING`,
  operationId,actor.uid,operation,fingerprint,revision,now,storeId,current.revision,actor.uid,memberUid,oldRole)];
  if (oldLink) {
    const payload = JSON.stringify({id:operationId,at:now,action:cast ? 'bindCastAccount' : 'bindStaffPayrollAccount',businessDate:current.state.day.date,
      actor:{id:actor.uid,label:actor.email,role:'admin'},target:cast ? {kind:'cast',id:oldLink.castId,label:'キャスト本人アカウント'}
        : {kind:'payroll',id:oldLink.personId,label:'従業員の支給明細アカウント'},
      before:cast ? {castId:oldLink.castId} : {personId:oldLink.personId},after:null,reason:'アカウントの所属・権限変更により連携を解除'});
    statements.push(prepared(db,`INSERT INTO np_audit_events (store_id,operation_id,revision,payload)
      SELECT ?, ?, ?, ? WHERE ${currentOperation}`,storeId,operationId,revision,payload,...args));
  }
  const memberFilter = `WHERE store_id = ? AND uid = ? AND role = ? AND ${currentOperation}`;
  if (role === undefined) statements.push(prepared(db,`INSERT INTO np_store_access_blocks (store_id, uid, email)
    SELECT store_id, uid, email FROM np_members ${memberFilter}`,storeId,memberUid,oldRole,...args));
  else statements.push(
    prepared(db,`UPDATE np_members SET role = ? ${memberFilter}`,role,storeId,memberUid,oldRole,...args),
    assignMemberProfile(db,storeId,memberUid,profileId,currentOperation,args),
  );
  // Advance the revision even when there was no link, so in-flight binds cannot target a membership that has been revoked and renewed.
  const storage = encodeStoreSections(state,{previousStorage:current.storage});
  statements.push(...writeSnapshot(db,storeId,state,storage,current.storage,revision,args,current.state));
  const results = await securityBatch(db,actor,'revoke-payroll-membership',statements);
  if (!results[0]?.meta?.changes) {
    adminRequired(memberRequired(await findMembership(db,actor,storeId)));
    throw new ApiError(409,'membership-conflict','メンバーの権限が更新されました。最新の内容を確認してください。');
  }
  return {ok:true};
}

// Keep the locally committed response when a newer revision contains only
// independent hot operations. Recheck current access and the history fence.
async function confirmVisitRevision(db,actor,storeId,revision,storage,allowNewer=false){
  const row=await resultRow(db,`SELECT s.revision,m.role,p.profile_id,l.ledger_revision
    FROM np_stores s JOIN np_store_access m ON m.store_id=s.id AND m.uid=?
    LEFT JOIN np_member_role_profiles p ON p.store_id=s.id AND p.uid=m.uid
    LEFT JOIN np_closed_ledger_projection l ON l.store_id=s.id AND l.source_revision=s.revision AND l.format_version=1 AND l.omitted_days=0
    WHERE s.id=? AND (s.revision=? OR (?=1 AND s.revision>? AND s.revision-?<=?
      AND l.ledger_revision IS NOT NULL AND p.profile_id IS NULL
      AND (SELECT COUNT(*) FROM np_operations o WHERE o.store_id=s.id AND o.revision>?
        AND o.revision<=s.revision AND (o.operation='order' OR (m.role<>'staff' AND o.operation='settle')))=s.revision-?))`,
    actor.uid,storeId,revision,allowNewer?1:0,revision,revision,orderConcurrencyWindow,revision,revision);
  if(!row||!['admin','manager','staff'].includes(row.role))return null;
  enforceAdminMfa(actor,row.role);
  return {unchanged:true,role:row.role,revision,...profileResponse(row),
    ...(storage.format===3&&Number.isSafeInteger(row.ledger_revision)&&{historyRevision:row.ledger_revision})};
}

async function hasOnlyInterveningOrders(db, storeId, expectedRevision, latestRevision, includeSettlements = false) {
  const distance = latestRevision - expectedRevision;
  if (distance <= 0 || distance > orderConcurrencyWindow) return false;
  // The log has one row per revision. Missing or unrelated operations prevent reuse.
  const { count } = await resultRow(db, `SELECT COUNT(*) AS count FROM np_operations
    WHERE store_id = ? AND revision > ? AND revision <= ? AND (operation = 'order' OR (? = 1 AND operation = 'settle'))`, storeId, expectedRevision, latestRevision,includeSettlements?1:0);
  return count === distance;
}

async function hasIndependentVisitChanges(db,storeId,expectedRevision,revision,ticketId,order){
  const distance=revision-expectedRevision;
  if(distance<=0||distance>orderConcurrencyWindow)return false;
  const {count}=await resultRow(db,`SELECT COUNT(*) AS count FROM np_operations o
    LEFT JOIN np_audit_events a ON a.store_id=o.store_id AND a.revision=o.revision AND a.operation_id=o.operation_id
    WHERE o.store_id=? AND o.revision>? AND o.revision<=?
    AND CASE WHEN ?=1 AND o.operation='order' THEN 1
      WHEN o.operation IN ('order','settle') AND json_valid(a.payload) THEN
        json_extract(a.payload,'$.action')=o.operation AND json_extract(a.payload,'$.target.kind')='ticket'
        AND json_type(a.payload,'$.target.id')='text' AND length(json_extract(a.payload,'$.target.id'))>0
        AND json_extract(a.payload,'$.target.id')<>?
      ELSE 0 END`,storeId,expectedRevision,revision,order?1:0,ticketId);
  return count===distance;
}

async function saveOperation(db, actor, storeId, command, observed, observedAt, orderRetries = maxOrderWriteRetries, releaseLane) {
  const { operationId, operation, value, expectedRevision = 0, allowConcurrentOrder, allowIndependentVisit, liveOrderPatch,liveVisitDelta,historyRevision,liveScope } = command;
  requireCondition(typeof operationId === 'string' && /^[a-zA-Z0-9_-]{16,100}$/.test(operationId),
    400, 'invalid-operation-id', '操作番号が無効です。');
  requireCondition(Number.isSafeInteger(expectedRevision) && expectedRevision >= 0,
    400, 'invalid-revision', '保存番号が無効です。');
  enforceRouteMfa(actor,{method:'POST',kind:'store',section:operation==='command'?'commands':operation==='migrate'?'migrate':'ledger',command:operation==='command'?value:null});
  const scheduled = actor === automaticExtensionActor;
  const pendingOperation = {operationId,expectedRevision};
  const canRebaseOrder = operation === 'command' && allowConcurrentOrder === true && expectedRevision > 0 && isConcurrentOrder(value);
  const canRebaseVisit=operation==='command'&&allowIndependentVisit===true&&expectedRevision>0&&
    typeof value?.ticketId==='string'&&value.ticketId.length>0&&(canRebaseOrder||isConcurrentSettlement(value));
  const wantsPatch=(canRebaseOrder||canRebaseVisit&&value.type==='settle')&&liveOrderPatch===true&&Number.isSafeInteger(historyRevision)&&historyRevision>=0;
  const wantsScope=operation==='command'&&liveScope===true;
  const compactingMedia=operation==='compact-media',compactingEntities=operation==='compact-entities',compactingInventory=operation==='compact-inventory',compactingOperational=operation==='compact-operational',compactingRelations=operation==='compact-relations',compactingAttendance=operation==='compact-attendance',compactingSchedule=operation==='compact-schedule',compactingTickets=operation==='compact-tickets',compactingActiveTickets=operation==='compact-active-tickets',compactingTargetedTickets=operation==='compact-targeted-tickets',compactingProfileRules=operation==='compact-profile-rules',compactingConfigRuleScope=operation==='compact-config-rule-scope',compactingMasterIntegrity=operation==='compact-master-integrity',compactingDeepRelations=operation==='compact-deep-relations',compactingPrintLedger=operation==='compact-print-ledger',compactingStreamedArchive=operation==='compact-streamed-archive',compactingScoped=compactingStreamedArchive||compactingPrintLedger||compactingDeepRelations||compactingMasterIntegrity||compactingConfigRuleScope||compactingProfileRules||compactingTargetedTickets||compactingActiveTickets||compactingTickets||compactingSchedule||compactingMedia||compactingEntities||compactingInventory||compactingOperational||compactingRelations||compactingAttendance;
  const configRuleOpenDate=operation==='command'&&value.type==='open'&&isReportDate(value.date)?value.date:null;
  const patchOptions={configRuleOpenDate,omitExternalHistory:wantsPatch||wantsScope||compactingScoped,omitCustomerMedia:wantsScope||compactingStreamedArchive||compactingPrintLedger||compactingDeepRelations||compactingMasterIntegrity||compactingConfigRuleScope||compactingProfileRules||compactingTargetedTickets||compactingActiveTickets||compactingTickets||compactingSchedule||compactingEntities||compactingInventory||compactingOperational||compactingRelations||compactingAttendance,allowLiveScope:wantsScope||compactingScoped};
  // Concurrent orders formerly loaded live snapshots before entering the lane,
  // and then loaded it again after waiting. Authorize membership with a
  // small read before the advisory lane instead. The complete, revision-
  // fenced state and command authorization are always checked INSIDE the lane,
  // and the original/new role must match (except an idempotent retry).
  if((canRebaseOrder||canRebaseVisit)&&!observed){
    const initial=memberRequired(await findMembership(db,actor,storeId));
    enforceAdminMfa(actor,initial.role);
    return withLocalOrderLane(storeId,async release=>{
      const latest=await snapshot(db,actor,storeId,null,pendingOperation,patchOptions);
      if(latest.recorded?.actor_uid!==actor.uid)
        requireCondition(latest.role===initial.role&&(latest.profileId??null)===(initial.profile_id??null),403,'forbidden','操作の権限が変更されました。');
      return saveOperation(db,actor,storeId,command,latest,undefined,orderRetries,release);
    },{waitMs:1200,leaseMs:1600});
  }
  let current=observed??await snapshot(db,actor,storeId,null,pendingOperation,patchOptions);
  if(!wantsScope&&!compactingScoped&&current.storage?.historyOmitted&&(!canHotOrder(current,historyRevision)||value.type==='settle'&&current.role==='staff'||autoExtensionDue(current.state,observedAt??Date.now())))current=await snapshot(db,actor,storeId,null,pendingOperation);
  const scoped=(wantsScope||compactingScoped)&&current.storage?.historyOmitted===true;
  const hot=!scoped&&current.storage?.historyOmitted===true;
  const partial=hot||scoped;
  const hotOptions={configRuleOpenDate,omitExternalHistory:partial,omitCustomerMedia:scoped,omitInventoryLedger:scoped,omitCashHistory:scoped,omitPayrollRecords:scoped,omitAttendanceRecords:scoped,omitSchedule:scoped,omitTickets:scoped,allowLiveScope:scoped};
  const fenceHistoryRevision=compactingScoped?current.historyRevision:historyRevision;
  enforceAdminMfa(actor,current.role);
  const recorded = Object.hasOwn(current,'recorded') ? current.recorded : await operationLog(db, storeId, operationId);
  // Acknowledging a committed retry uses the operator's current store read access.
  if (!recorded || recorded.actor_uid !== actor.uid) {
    if (operation === 'migrate'||operation === 'compact-history'||compactingScoped||compactingInventory) adminRequired(current);
    else verifyCommand(current.role, value, current.state, current.profileId);
  }
  const fingerprint = await getFingerprint(operation, value);
  if (matchingOperation(recorded, actor, fingerprint)) {
    return readVisibleState(db, actor, storeId,{liveScope:scoped});
  }
  if(wantsScope){
    if(current.storage?.targetedTicketsOmitted)await prepareTargetedCommand(db,scheduled?null:actor,storeId,current,value,observedAt??Date.now());
    await preparePrintCommand(db,scheduled?null:actor,storeId,current,value);
    requireCondition(scoped,409,'live-scope-unavailable','分割営業モードを利用できません。最新のデータを確認してください。');
    verifyScopedCommand(current,value,historyRevision);
    if(canRebaseOrder)await verifyScopedOrderCoverage(db,actor,storeId,current);
    else if(!scheduled&&value.type!=='open')await scopeFacts(db,actor,storeId,current);
    else {
      await verifyInventoryCoverageForStore(db,storeId,current);
      if(current.storage.cashNormalized){const row=await resultRow(db,`SELECT ${cashCoverageSql('id')} AS cash FROM np_stores WHERE id=? AND revision=?`,storeId,current.revision);verifyCashCoverage(current.storage,row?.cash);}
    }
    if(scheduled&&current.storage.mediaNormalized){const counts=await resultRow(db,`SELECT COUNT(h.slot) AS count,COALESCE(SUM(h.byte_count),0) AS bytes FROM np_stores s LEFT JOIN np_customer_media h ON h.store_id=s.id WHERE s.id=? AND s.revision=? GROUP BY s.id`,storeId,current.revision);
      requireCondition(counts?.count===current.storage.mediaCount&&counts?.bytes===current.storage.mediaBytes,503,'customer-media-incomplete','顧客画像の保存件数または容量が一致しません。');}
  }
  if(operation==='compact-history'||compactingScoped||compactingInventory){
    const store=adminRequired(memberRequired(await findMembership(db,actor,storeId)));
    requireCondition(store.owner_uid===actor.uid,403,'forbidden','店舗作成者のみ保存方式を切り替えられます。');
    requireCondition(store.revision===current.revision&&current.revision===expectedRevision,409,'revision-conflict','最新版を再取得してください。');
    requireCondition(current.revision>0&&current.state.day.status==='closed',409,'history-compaction-closed','営業を閉店してから保存方式を切り替えてください。');
    if(compactingStreamedArchive){
      requireCondition(scoped&&canUseLiveScope(current)&&current.storage.printLedgerMode&&!current.storage.streamedArchiveMode,409,'archive-compaction-unavailable','V18の閉店店舗のみ切り替えできます。');
      await scopeFacts(db,actor,storeId,current);
      if(current.storage.ticketsOmitted)await verifyClosedTicketCache(db,actor,storeId,current);
    }else if(compactingPrintLedger){
      requireCondition(scoped&&canUseLiveScope(current)&&current.storage.deepRelationsMode&&!current.storage.printLedgerMode,409,'print-compaction-unavailable','V17の閉店店舗のみ切り替えできます。');
      await scopeFacts(db,actor,storeId,current);
      if(current.storage.ticketsOmitted)await verifyClosedTicketCache(db,actor,storeId,current);
    }else if(compactingDeepRelations){
      requireCondition(scoped&&canUseLiveScope(current)&&current.storage.masterIntegrityMode&&!current.storage.deepRelationsMode,409,'deep-relations-compaction-unavailable','V16の閉店店舗のみ切り替えできます。');
      await scopeFacts(db,actor,storeId,current);
      if(current.storage.ticketsOmitted)await verifyClosedTicketCache(db,actor,storeId,current);
    }else if(compactingMasterIntegrity){
      requireCondition(scoped&&canUseLiveScope(current)&&current.storage.targetedConfigRules&&!current.storage.masterIntegrityMode,409,'master-integrity-compaction-unavailable','V15の閉店店舗のみ切り替えできます。');
      await scopeFacts(db,actor,storeId,current);
      if(current.storage.ticketsOmitted)await verifyClosedTicketCache(db,actor,storeId,current);
    }else if(compactingConfigRuleScope){
      requireCondition(scoped&&canUseLiveScope(current)&&current.storage.profileEntry&&!current.storage.targetedConfigRules,409,'config-rule-compaction-unavailable','V14の閉店店舗のみ切り替えできます。');
      await scopeFacts(db,actor,storeId,current);
      if(current.storage.ticketsOmitted)await verifyClosedTicketCache(db,actor,storeId,current);
    }else if(compactingProfileRules){
      requireCondition(scoped&&canUseLiveScope(current)&&current.storage.ticketEntry?.targeted&&!current.storage.profileEntry,409,'customer-profile-compaction-unavailable','V13の閉店店舗のみ切り替えできます。');
      await scopeFacts(db,actor,storeId,current);
      if(current.storage.ticketsOmitted)await verifyClosedTicketCache(db,actor,storeId,current);
    }else if(compactingTargetedTickets){
      requireCondition(scoped&&canUseLiveScope(current)&&current.storage.activeTicketMode&&!current.storage.ticketEntry.targeted,409,'targeted-ticket-compaction-unavailable','V12の閉店店舗のみ切り替えできます。');
      await scopeFacts(db,actor,storeId,current);
      if(current.storage.ticketsOmitted)await verifyClosedTicketCache(db,actor,storeId,current);
      else requireCondition(!current.state.tickets.some(nativeActiveStatus),409,'targeted-ticket-compaction-unavailable','利用中の伝票を確認してください。');
    }else if(compactingActiveTickets){
      requireCondition(scoped&&canUseLiveScope(current)&&current.storage.nativeTickets&&!current.storage.activeTicketMode,409,'active-ticket-compaction-unavailable','V11の閉店店舗のみ営業中の対象別処理へ切り替えできます。');
      await scopeFacts(db,actor,storeId,current);
      if(current.storage.ticketsOmitted)await verifyClosedTicketCache(db,actor,storeId,current);
      else requireCondition(!current.state.tickets.some(nativeActiveStatus),409,'active-ticket-compaction-unavailable','利用中の伝票を確認してください。');
    }else if(compactingTickets){
      requireCondition(scoped&&canUseLiveScope(current)&&current.storage.scheduleNormalized&&!current.storage.nativeTickets,409,'native-ticket-compaction-unavailable','V10の閉店店舗のみ営業伝票専用保存へ変更できます。');
      await scopeFacts(db,actor,storeId,current);
    }else if(compactingSchedule){
      requireCondition(scoped&&canUseLiveScope(current)&&current.storage.attendanceNormalized&&!current.storage.scheduleNormalized,409,'schedule-compaction-unavailable','V9勤怠台帳保存の閉店店舗のみ日別勤務・シフト台帳に切り替えできます。');
      await scopeFacts(db,actor,storeId,current);
    }else if(compactingAttendance){
      requireCondition(scoped&&canUseLiveScope(current)&&current.storage.relationalNormalized&&!current.storage.attendanceNormalized,409,'attendance-compaction-unavailable','V8関連レコード保存の閉店店舗のみ勤怠台帳に切り替えできます。');
      await scopeFacts(db,actor,storeId,current);
    }else if(compactingRelations){
      requireCondition(scoped&&canUseLiveScope(current)&&current.storage.typedNormalized&&!current.storage.relationalNormalized,409,'relations-compaction-unavailable','V7の業務台帳を使用している閉店店舗のみ変更できます。');
      await scopeFacts(db,actor,storeId,current);
    }else if(compactingOperational){
      requireCondition(scoped&&canUseLiveScope(current)&&current.storage.inventoryNormalized&&!current.storage.typedNormalized,409,'operational-compaction-unavailable','在庫台帳を分割保存済みの閉店店舗のみ、業務台帳へ変更できます。');
      await scopeFacts(db,actor,storeId,current);
    }else if(compactingEntities){
      requireCondition(scoped&&canUseLiveScope(current)&&current.storage.mediaNormalized&&!current.storage.entityNormalized,409,'entity-compaction-unavailable','写真と締め履歴を分割保存済みの店舗のみ、個別レコード保存方式に変更できます。');
      await scopeFacts(db,actor,storeId,current);
    }else if(compactingMedia){
      requireCondition(scoped&&canUseLiveScope(current)&&!current.storage.mediaNormalized,409,'media-compaction-unavailable','締め済み履歴を分割保存済みで営業を閉店した店舗のみ、画像保存方式を変更できます。');
      await scopeFacts(db,actor,storeId,current);
    }else if(compactingInventory){
      requireCondition(scoped&&canUseLiveScope(current)&&current.storage?.entityNormalized===true&&current.storage?.inventoryNormalized!==true,409,'inventory-compaction-unavailable','個別レコード保存方式の店舗のみ、在庫台帳の保存方式を変更できます。');
      requireCondition(normalizeInventoryLedger(current.state)!==null,422,'inventory-compaction-unavailable','分割保存できない在庫履歴が含まれています。');
      await scopeFacts(db,actor,storeId,current);
    }else requireCondition(current.storage?.format!==3,409,'history-already-compacted','すでに締め済み履歴は分割保存されています。');
  }
  // Recovery fence is database metadata, not part of the verified business snapshot.
  // Never use a pre-restore pending or approved instruction for a real refund.
  if(operation==='command'&&refundApprovalCommands.includes(value.type)){
    let guard;
    try{guard=await resultRow(db,'SELECT refund_approval_not_before FROM np_stores WHERE id = ?',storeId);}
    catch{throw new ApiError(503,'approval-storage-unavailable','返金承認用のデータベース更新を完了してください。');}
    requireCondition(Number.isSafeInteger(guard?.refund_approval_not_before),503,'approval-storage-unavailable','返金承認の復旧状態を確認してください。');
    const bound=guard.refund_approval_not_before,entry=refundApprovalEntry(current.state,value.approvalId);
    if(value.type==='requestRefundApproval')requireCondition(Date.now()>bound,409,'refund-approval-recovery','復旧後の時刻と外部の決済記録を確認してから再度申請してください。');
    if(value.type==='executeRefundApproval'||value.type==='reviewRefundApproval'&&value.decision==='approve')
      requireCondition(!entry||bound===0||entry.history[0].at>bound,422,'refund-approval-recovery','復元前の承認は利用できません。実際の返金記録を照合し、古い依頼を却下・取下げ・期限切れにして再申請してください。');
  }
  const syncExtensions = operation === 'command' && value.type === 'syncAutoExtensions';
  if (scheduled && !syncExtensions) throw new Error('Invalid scheduled store command');
  const now = observedAt ?? Date.now();
  const due = operation === 'command' && current.role !== 'cast' && autoExtensionDue(current.state, now);
  if (syncExtensions && (!due || current.revision !== expectedRevision)) return scheduled?{changed:false}:scoped?scopedVisible(db,actor,storeId,current):visibleSnapshot(current, actor.uid);
  const checkAccess = (role, profileId) => {
    enforceAdminMfa(actor,role);
    requireCondition(role === current.role && profileId === current.profileId, 403, 'forbidden', '操作の権限が変更されました。');
  };
  const checkRevision = (revision) => {
    if (operation === 'migrate') {
      requireCondition(revision === 0, 409, 'migration-not-empty', '営業データがすでにある店舗には移行できません。');
    } else {
      requireCondition(revision === expectedRevision, 409, 'revision-conflict',
        '別の端末が更新しました。最新の内容を確認してからもう一度操作してください。');
    }
  };
  const onlyOrders = () => Object.hasOwn(current,'interveningOrders') ?
    current.revision > expectedRevision && current.revision - expectedRevision <= orderConcurrencyWindow &&
    current.interveningOrders === current.revision - expectedRevision : hasOnlyInterveningOrders(db,storeId,expectedRevision,current.revision);
  let rebasedIndependentVisit=false;
  if(current.revision!==expectedRevision&&!(canRebaseOrder&&await onlyOrders())){
    // A current quote and the audit identity of each intervening visit are
    // checked on both the first write and each CAS retry. An order or a second
    // payment on the same receipt can never rebase a stale checkout.
    rebasedIndependentVisit=canRebaseVisit&&!(value.type==='settle'&&current.state.terminalPaymentControl?.enabled)
      &&await hasIndependentVisitChanges(db,storeId,expectedRevision,current.revision,value.ticketId,canRebaseOrder);
    if(!rebasedIndependentVisit)checkRevision(current.revision);
  }
  if (due && !syncExtensions) {
    await saveAutoExtensionSync(db, actor, storeId, current, now);
    throw new ApiError(409, 'auto-extension-updated', '自動延長で伝票が更新されました。伝票を開き直して金額を確認してください。');
  }
  const operator = { id: actor.uid, label: actor.email, role: current.role, ...(current.profileId && {profileId:current.profileId}) };
  const castBinding = operation === 'command' && value.type === 'bindCastAccount';
  const staffBinding = operation === 'command' && value.type === 'bindStaffPayrollAccount';
  if (castBinding || staffBinding) requireCondition(current.revision > 0,409,'store-not-initialized','店舗の営業データを準備してから従業員を連携してください。');
  const bindingUid = castBinding && value.castId !== null || staffBinding && value.personId !== null ? value.memberUid : null;
  const bindingRole = castBinding ? 'cast' : staffBinding && value.personId !== null
    ? current.state.staffLabor?.people.find(({id}) => id === value.personId)?.role ?? null : null;
  const requireBindableMember = async () => {
    if (!bindingUid) return;
    const target = await resultRow(db,"SELECT role FROM np_store_access WHERE store_id = ? AND uid = ? AND source = 'direct'",storeId,bindingUid);
    requireCondition(bindingRole && target?.role === bindingRole,422,castBinding ? 'invalid-cast-member' : 'invalid-staff-member',
      castBinding ? 'この店舗に参加済みのキャストアカウントを選択してください。' : 'この店舗に直接参加していて、勤務者と役職が一致するアカウントを選択してください。');
  };
  await requireBindableMember();
  let next;
  let event;
  let registerContext=null,tenderContext=null,editCustomerMediaId=null,configRuleMutation=null,payrollRecordPatch=null,attendanceRecordPatches=[],schedulePatches=[];
  if (operation === 'migrate') {
    next = validateSnapshot(value);
    if(next.guestOrders) {for(const session of next.guestOrders.sessions)if(!session.revokedAt){session.revokedAt=now;session.revokedReason='visit-changed';}invalidateGuestSessions(next,now);}
    event = { action: 'migrate', businessDate: next.day.date,
      target: { kind: 'store', id: storeId, label: '店舗データ' }, before: null,
      after: { tables: next.tables.length, tickets: next.tickets.length, closedDays: next.closedDays.length },
      reason: 'このブラウザーの営業データを移行' };
  }
  else if(operation==='compact-history'){
    next={...current.state};
    event={action:'compactClosedHistory',businessDate:next.day.date,target:{kind:'store',id:storeId,label:'締め済み履歴の保存方式'},
      before:{format:current.storage?.format},after:{format:3,closedDays:next.closedDays.length},reason:value.reason};
  }else if(compactingEntities){
    next={...current.state};event={action:'compactStateEntities',businessDate:next.day.date,target:{kind:'store',id:storeId,label:'個別レコード保存方式'},before:{format:4},after:{format:5},reason:value.reason};
  }else if(compactingMedia){
    next={...current.state};event={action:'compactCustomerMedia',businessDate:next.day.date,target:{kind:'store',id:storeId,label:'顧客画像の保存方式'},before:{format:3},after:{format:4},reason:value.reason};
  }else if(compactingStreamedArchive){
    next={...current.state};
    if(current.storage.attendanceOmittedParts?.length)next=finalizeAttendanceScope(current,current.state,next,current.storage.attendanceActiveRows??[],null,value).next;
    if(current.storage.scheduleOmitted)next=finalizeScheduleScope(current,current.state,next,current.storage.scheduleActiveRows??[],null,value).next;
    event={action:'compactStreamedArchive',businessDate:next.day.date,target:{kind:'store',id:storeId,label:'明細旧追加情報・分割閲覧台帳'},before:{format:18},after:{format:19},reason:value.reason};
  }else if(compactingPrintLedger){
    next={...current.state};
    if(current.storage.attendanceOmittedParts?.length)next=finalizeAttendanceScope(current,current.state,next,current.storage.attendanceActiveRows??[],null,value).next;
    if(current.storage.scheduleOmitted)next=finalizeScheduleScope(current,current.state,next,current.storage.scheduleActiveRows??[],null,value).next;
    event={action:'compactPrintLedger',businessDate:next.day.date,target:{kind:'store',id:storeId,label:'印刷履歴・対象別営業台帳'},before:{format:17},after:{format:18},reason:value.reason};
  }else if(compactingDeepRelations){
    next={...current.state};
    if(current.storage.attendanceOmittedParts?.length)next=finalizeAttendanceScope(current,current.state,next,current.storage.attendanceActiveRows??[],null,value).next;
    if(current.storage.scheduleOmitted)next=finalizeScheduleScope(current,current.state,next,current.storage.scheduleActiveRows??[],null,value).next;
    event={action:'compactDeepRelations',businessDate:next.day.date,target:{kind:'store',id:storeId,label:'入出庫・複合設定台帳'},before:{format:16},after:{format:17},reason:value.reason};
  }else if(compactingMasterIntegrity){
    next={...current.state};
    if(current.storage.attendanceOmittedParts?.length)next=finalizeAttendanceScope(current,current.state,next,current.storage.attendanceActiveRows??[],null,value).next;
    if(current.storage.scheduleOmitted)next=finalizeScheduleScope(current,current.state,next,current.storage.scheduleActiveRows??[],null,value).next;
    event={action:'compactMasterIntegrity',businessDate:next.day.date,target:{kind:'store',id:storeId,label:'有効マスター・店舗設定台帳'},before:{format:15},after:{format:16},reason:value.reason};
  }else if(compactingConfigRuleScope){
    next={...current.state};
    if(current.storage.attendanceOmittedParts?.length)next=finalizeAttendanceScope(current,current.state,next,current.storage.attendanceActiveRows??[],null,value).next;
    if(current.storage.scheduleOmitted)next=finalizeScheduleScope(current,current.state,next,current.storage.scheduleActiveRows??[],null,value).next;
    event={action:'compactConfigRuleScope',businessDate:next.day.date,target:{kind:'store',id:storeId,label:'料金・歩合の適用日別台帳'},before:{format:14},after:{format:15},reason:value.reason};
  }else if(compactingProfileRules){
    next={...current.state};
    if(current.storage.attendanceOmittedParts?.length)next=finalizeAttendanceScope(current,current.state,next,current.storage.attendanceActiveRows??[],null,value).next;
    if(current.storage.scheduleOmitted)next=finalizeScheduleScope(current,current.state,next,current.storage.scheduleActiveRows??[],null,value).next;
    event={action:'compactProfileRules',businessDate:next.day.date,target:{kind:'store',id:storeId,label:'顧客・商品設定の独立台帳'},before:{format:13},after:{format:14},reason:value.reason};
  }else if(compactingTargetedTickets){
    next={...current.state};
    if(current.storage.attendanceOmittedParts?.length)next=finalizeAttendanceScope(current,current.state,next,current.storage.attendanceActiveRows??[],null,value).next;
    if(current.storage.scheduleOmitted)next=finalizeScheduleScope(current,current.state,next,current.storage.scheduleActiveRows??[],null,value).next;
    event={action:'compactTargetedTicketScope',businessDate:next.day.date,target:{kind:'store',id:storeId,label:'利用中の対象伝票・卓割当台帳'},before:{format:12},after:{format:13},reason:value.reason};
  }else if(compactingActiveTickets){
    next={...current.state};
    if(current.storage.attendanceOmittedParts?.length)next=finalizeAttendanceScope(current,current.state,next,current.storage.attendanceActiveRows??[],null,value).next;
    if(current.storage.scheduleOmitted)next=finalizeScheduleScope(current,current.state,next,current.storage.scheduleActiveRows??[],null,value).next;
    event={action:'compactActiveTicketScope',businessDate:next.day.date,target:{kind:'store',id:storeId,label:'営業中の対象伝票・完了台帳'},before:{format:11},after:{format:12},reason:value.reason};
  }else if(compactingTickets){
    next={...current.state};
    if(current.storage.attendanceOmittedParts?.length)next=finalizeAttendanceScope(current,current.state,next,current.storage.attendanceActiveRows??[],null,value).next;
    if(current.storage.scheduleOmitted)next=finalizeScheduleScope(current,current.state,next,current.storage.scheduleActiveRows??[],null,value).next;
    event={action:'compactNativeTickets',businessDate:next.day.date,target:{kind:'store',id:storeId,label:'営業伝票専用台帳'},before:{format:10},after:{format:11},reason:value.reason};
  }else if(compactingSchedule){
    next={...current.state};
    if(current.storage.attendanceOmittedParts?.length)next=finalizeAttendanceScope(current,current.state,next,current.storage.attendanceActiveRows??[],null,value).next;
    event={action:'compactWorkSchedule',businessDate:next.day.date,target:{kind:'store',id:storeId,label:'日別勤務・シフト台帳'},before:{format:9},after:{format:10},reason:value.reason};
  }else if(compactingAttendance){
    next={...current.state};event={action:'compactAttendanceLedger',businessDate:next.day.date,target:{kind:'store',id:storeId,label:'勤怠台帳の保存方式'},before:{format:8},after:{format:9},reason:value.reason};
  }else if(compactingRelations){
    next={...current.state};event={action:'compactOperationalRelations',businessDate:next.day.date,target:{kind:'store',id:storeId,label:'業務関連レコード'},before:{format:7},after:{format:8},reason:value.reason};
  }else if(compactingOperational){
    next={...current.state};event={action:'compactOperationalLedger',businessDate:next.day.date,target:{kind:'store',id:storeId,label:'業務台帳の保存方式'},before:{format:6},after:{format:7},reason:value.reason};
  }else if(compactingInventory){
    next={...current.state};event={action:'compactInventoryLedger',businessDate:next.day.date,target:{kind:'store',id:storeId,label:'在庫台帳の保存方式'},before:{format:current.storage?.format},after:{format:3,movements:next.movements.length},reason:value.reason};
  }else {
    delete current.state.auditLog;
    if(scoped&&current.storage.ticketsOmitted){requireCondition(value.type==='open'||current.storage.streamedArchiveMode&&isFloorBookingCommand(value.type),409,'native-ticket-scope','閉店伝票の全量を省略しているため開店以外の変更はできません。');await verifyClosedTicketCache(db,actor,storeId,current);}
    const openContext=scoped&&value.type==='open'?await scopedOpenContext(db,actor,storeId,current,value):null;
    if(scoped&&value.type==='correctRegisterCount')registerContext=await readScopedRegisterHeader(db,actor,storeId,current,value.date);
    if(scoped&&archivedCashCommands.includes(value.type))registerContext=await readScopedCashHeader(db,actor,storeId,current,value);
    if(scoped&&archivedTenderCommand(value))tenderContext=await readScopedTenderContext(db,actor,storeId,current,value);
    let source=openContext?{...current.state,closedDays:openContext}:registerContext?{...current.state,closedDays:[registerContext.day]}:tenderContext?{...current.state,closedDays:[tenderContext.day]}:current.state;
    const castRecordMutation=['savePayrollDraft','finalizePayroll'].includes(value.type),staffRecordMutation=['saveStaffPayrollDraft','finalizeStaffPayroll'].includes(value.type);
    const targetPayroll=castRecordMutation?'payroll':staffRecordMutation?'staffPayroll':null;
    const targetSection=castRecordMutation?payrollRecordSections[0]:staffRecordMutation?payrollRecordSections[1]:null;
    const targetPerson=castRecordMutation?value.castId:staffRecordMutation?value.personId:null;
    const personRows=targetSection?await readPersonPayrollRecords(db,actor,storeId,current,targetSection,targetPerson):null;
    if(personRows)for(const row of personRows)requireCondition(JSON.stringify(operationalRecord(row[0],row[1],row.at(-1),true))===JSON.stringify(row),503,'operational-relations-incomplete','給与の関連情報が一致しません。');
    if(personRows)source={...source,[targetPayroll]:{...source[targetPayroll],records:personRows.map(row=>JSON.parse(row.at(-1)))}};
    // At most one attendance subject is editable. Existing clocks are
    // hydrated by person (including overlapping intervals), while paycheck
    // calculations require only the exact selected payroll month.
    const attendanceSelection=current.storage?.attendanceNormalized?
      await attendancePersonForCommand(db,actor,storeId,current,value):null;
    let attendanceLoadedRows=current.storage?.attendanceActiveRows??[];
    if(attendanceSelection&&current.storage?.attendanceOmittedParts?.some(part=>part.section===attendanceSelection.section)){
      const context=await hydrateAttendanceForSelection(db,actor,storeId,current,source,{...attendanceSelection,wholePerson:true});
      source=context.state;attendanceLoadedRows=context.rows;
    }else if(castRecordMutation||staffRecordMutation){
      const context=await hydratePayrollAttendance(db,actor,storeId,current,source,value);
      source=context.state;attendanceLoadedRows=context.rows;
    }
    // A cast correction must never skip the original finalized-month guards.
    const castGuard=attendanceSelection?.section===castAttendanceSection&&current.storage.payrollOmittedParts?.some(part=>part.section===payrollRecordSections[0])?
      await readPersonPayrollRecords(db,actor,storeId,current,payrollRecordSections[0],attendanceSelection.person):null;
    if(castGuard){
      for(const row of castGuard)requireCondition(JSON.stringify(operationalRecord(row[0],row[1],row.at(-1),true))===JSON.stringify(row),503,'operational-relations-incomplete','給与の関連情報が一致しません。');
      source={...source,payroll:{...source.payroll,records:castGuard.map(row=>JSON.parse(row.at(-1)))}};
    }
    const scheduleContext=await hydrateScheduleCommand(db,actor,storeId,current,source,value,attendanceSelection);
    source=scheduleContext.state;
    const payrollContext=scoped&&castRecordMutation?await readCastPayrollMonthContext(db,actor,storeId,{...current,state:source},value):null;
    if(payrollContext)source=payrollContext;
    if(current.storage?.cashOmitted&&archivedCashCommands.includes(value.type)){
      const target=await readCashRangeContext(db,actor,storeId,current,{start:value.archiveDate,end:value.archiveDate});
      const all=new Map(current.storage.cashLoadedRows.map(row=>[row[0],row]));for(const row of target.rows)all.set(row[0],row);
      const loaded=[...all.values()].sort((a,b)=>a[0]-b[0]);current.storage.cashLoadedRows=loaded;
      source={...source,cashMovements:loaded.map(row=>JSON.parse(row.at(-1)))};
    }
    let movementContext=null;
    if(current.storage?.inventoryOmitted){
      if(archivedCashCommands.includes(value.type)||['editCashMovement','voidCashMovement'].includes(value.type))
        await requireUnlinkedInventoryCash(db,storeId,current,value.movementId);
      if(value.type==='reopenTicket'){
        const ticket=current.state.tickets.find(row=>row.id===value.ticketId);
        if(ticket?.status==='void'&&ticket.voidRestockedLineIds==null){
          movementContext=await readScopedVoidReturns(db,storeId,current,ticket.id);
          source={...source,movements:movementContext};
        }
      }
    }
    if(scoped&&value.type==='saveCustomer'&&value.customerId){
      // Hydrate the one authorized target so an omitted field preserves the
      // actual stored photo, and the audit sees the exact old image identity.
      const customer=await readScopedCustomerMedia(db,actor,storeId,current,value.customerId);
      source={...source,customers:source.customers.map(row=>row.id===customer.id?customer:row)};
    }
    if(scoped&&current.storage.configRulesOmitted&&configRuleMutationTypes.includes(value.type)){
      const prepared=await prepareConfigRuleMutation(db,actor,storeId,current,source,value);source=prepared.source;configRuleMutation=prepared.mutation;
    }
    const ruleContext=configRuleMutation?.section==='menuPriceHistory'?{menuPriceVersionId:configRuleMutation.versionId}:configRuleMutation?.section==='castRateHistory'?{castRateVersionId:configRuleMutation.versionId}:null;
    try { next = apply(source, tenderContext?{...value,recordOrdinal:0}:value, now, operator,ruleContext); }
    catch (error) {
      if (error instanceof TypeError || error instanceof RangeError) {
        throw new ApiError(400, 'invalid-command', '入力した操作内容を確認してください。');
      }
      throw new ApiError(422, 'rejected-command', error.message);
    }
    if(current.storage?.profileEntry&&value.type==='saveCustomer'&&value.customerId){
      const previous=source.customers.find(row=>row.id===value.customerId);
      next.customers=next.customers.map(row=>row.id===value.customerId?preserveProfileExtensions(previous,row):row);
    }
    if(movementContext){
      requireCondition(next.movements.length>=movementContext.length&&JSON.stringify(next.movements.slice(next.movements.length-movementContext.length))===JSON.stringify(movementContext),
        409,'inventory-scope','取消時の在庫履歴が変更されました。');
      next.movements=next.movements.slice(0,next.movements.length-movementContext.length);
    }
    if(openContext){requireCondition(JSON.stringify(next.closedDays)===JSON.stringify(openContext),409,'live-scope-open-incomplete','締め済み履歴の更新が必要です。全履歴を確認してください。');next.closedDays=[];}
    if (value.type === 'seat') next.tickets.at(-1).seatedByUid = actor.uid;
    if(scoped&&value.type==='saveCustomer'){
      editCustomerMediaId=value.customerId||next.customers.at(-1)?.id;
      const ids=current.state.customers.map(row=>row.id);
      if(!value.customerId)ids.push(editCustomerMediaId);
      requireCondition(typeof editCustomerMediaId==='string'&&JSON.stringify(ids)===JSON.stringify(next.customers.map(row=>row.id)),409,'customer-media-scope','対象以外の顧客情報の変更には対応していません。');
    }
    if(scoped)verifyScopedCastPayrollMutation(source,next,value);
    if(payrollContext){next.closedDays=[];next.tickets=current.state.tickets;}
    if(scoped)verifyScopedStaffPayrollMutation(source,next,value);
    if(personRows){
      const selected=row=>(castRecordMutation?row.castId:row.personId)===targetPerson&&row.month===value.month;
      const beforeRow=personRows.find(row=>selected(JSON.parse(row.at(-1))))??null;
      const afterRecord=next[targetPayroll].records.find(selected),part=current.storage.payrollOmittedParts.find(part=>part.section===targetSection);
      const unchanged=records=>records.filter(row=>!selected(row));
      requireCondition(JSON.stringify(unchanged(source[targetPayroll].records))===JSON.stringify(unchanged(next[targetPayroll].records))&&next[targetPayroll].records.filter(selected).length===1,409,'payroll-history-scope','給与の対象者・対象月以外を変更できません。');
      requireCondition(afterRecord&&part,409,'payroll-history-scope','給与の対象レコードを確認してください。');
      const afterRow=operationalRecord(targetSection,beforeRow?.[1]??part.count,JSON.stringify(afterRecord));
      payrollRecordPatch={section:targetSection,before:beforeRow,after:afterRow};
      next[targetPayroll]={...next[targetPayroll],records:[]};
    }
    event = next.auditLog?.[0];
    if(castGuard){
      requireCondition(JSON.stringify(next.payroll?.records)===JSON.stringify(source.payroll?.records),409,'attendance-scope-integrity','確定給与を変更できません。');
      next.payroll={...next.payroll,records:[]};
    }
    if(current.storage?.attendanceOmittedParts?.length){
      const scopedAttendance=finalizeAttendanceScope(current,source,next,attendanceLoadedRows,attendanceSelection,value);
      next=scopedAttendance.next;attendanceRecordPatches=scopedAttendance.patches;
    }
    if(current.storage?.scheduleOmitted){
      const scopedSchedule=finalizeScheduleScope(current,source,next,scheduleContext.rows,scheduleContext.selection,value);
      next=scopedSchedule.next;schedulePatches=scopedSchedule.patches;
    }
    if(archivedCashCommands.includes(value.type)||archivedTenderCommand(value)){
      const old=source.closedDays.find(day=>day.date===value.archiveDate)?.closeEvidence?.adjustments??[];
      const latest=next.closedDays.find(day=>day.date===value.archiveDate)?.closeEvidence?.adjustments;
      if(latest?.length===old.length+1&&latest.at(-1).auditId===event?.id)latest.at(-1).auditId=operationId;
    }
  }
  delete next.auditLog;
  delete next.npActiveTicketRollup;delete next.npTargetedRollup;
  const encodeState=finalizeTargetedCommand(current,next);
  const activeArchiveClose=scoped&&current.storage?.activeTicketsOmitted&&value.type==='close'?current.storage.activeArchiveRollup:null;
  const storage = encodeStoreSections(encodeState,{previousStorage:current.storage,compact:operation==='compact-history',preserveExternalHistory:partial,appendExternalDay:scoped&&value.type==='close',replaceExternalHeader:registerContext,replaceExternalTender:tenderContext,allowLargeHistory:scoped,normalizeMedia:compactingMedia,normalizeEntities:compactingEntities,preserveCustomerMedia:current.storage?.mediaOmitted===true,editCustomerMediaId,scopedCancellation:scoped&&operation==='command'?scopedCancellationMutation(current.state,value):null,normalizeInventory:compactingInventory,appendInventory:current.storage?.inventoryOmitted===true,normalizeOperational:compactingOperational,normalizeRelations:compactingRelations,normalizeAttendance:compactingAttendance,normalizeSchedule:compactingSchedule,normalizeTickets:compactingTickets,normalizeActiveTickets:compactingActiveTickets,normalizeTargetedTickets:compactingTargetedTickets,normalizeProfileRules:compactingProfileRules,normalizeConfigRuleScope:compactingConfigRuleScope,normalizeMasterIntegrity:compactingMasterIntegrity,normalizeDeepRelations:compactingDeepRelations,normalizePrintLedger:compactingPrintLedger,normalizeStreamedArchive:compactingStreamedArchive,printMutation:operation==='command'?value:null,configRuleActivationDate:configRuleOpenDate,configRuleMutation,activeArchiveClose,ticketReset:current.storage?.ticketsOmitted===true&&operation==='command'&&value.type==='open',schedulePatches,payrollRecordPatch,attendanceRecordPatches,cashMutation:operation==='command'?value:null});
  const replacement=storage.replacedExternalHeader??storage.replacedExternalTender;
  if(compactingPrintLedger)event.after={...event.after,printCount:storage.printEntry?.recordCount??0};
  if(compactingMasterIntegrity)event.after={...event.after,stockCount:storage.masterEntries.find(e=>e.name==='stock')?.stockValueCount??0,settingCount:storage.storeConfigEntries.length};
  if(compactingConfigRuleScope)event.after={...event.after,versionCount:storage.configRuleEntries.reduce((n,e)=>n+e.versionCount,0)};
  if(compactingProfileRules)event.after={...event.after,customerCount:storage.profileEntry.recordCount};
  if(compactingActiveTickets||compactingTargetedTickets)event.after={...event.after,ticketCount:storage.ticketEntry.ticketCount};
  if(compactingTickets)event.after={...event.after,ticketCount:storage.ticketEntry.ticketCount,lineCount:storage.ticketEntry.lineCount,paymentCount:storage.ticketEntry.paymentCount};
  if(compactingSchedule)event.after={...event.after,recordCount:storage.scheduleEntries.reduce((sum,p)=>sum+p.recordCount,0)};
  if(compactingAttendance)event.after={...event.after,attendanceCount:storage.attendanceParts.reduce((sum,p)=>sum+p.count,0)};
  if(compactingRelations)event.after={...event.after,relationCellCount:storage.relationCellCount,relationRecordBytes:storage.relationRecordBytes};
  if(compactingOperational)event.after={...event.after,typedRows:storage.typedRowCount,cashCount:storage.cashCount??0};
  if(compactingEntities)event.after={...event.after,entityRowsCount:storage.entityRowsCount};
  if(compactingMedia)event.after={...event.after,mediaCount:storage.mediaCount,mediaBytes:storage.mediaBytes};
  if(compactingInventory)event.after={...event.after,inventoryBytes:storage.inventoryBytes,inventoryMovementCount:storage.inventoryCount};
  const revision = current.revision + 1;
  const conditionArgs = [storeId, operationId, actor.uid, revision, current.revision];
  const rolePolicyChange = operation === 'command' && value.type === 'saveRolePolicy';
  const declaredProfiles = rolePolicyChange ? JSON.stringify(Object.entries(next.rolePolicy.custom ?? {})
    .map(([id,{base}]) => id + '=' + base)) : null;
  // Fence canonical inventory coverage in the same atomic operation that
  // authorizes the write; even an unexpected projection change cannot turn an
  // omitted history into a destructive rebuild.
  const inventoryFence=current.storage?.inventoryOmitted?JSON.stringify([
    current.revision,current.storage.inventoryLedger.ledgerRevision,1,1,current.storage.inventoryLedger.itemCount,
    current.storage.inventoryCount,current.storage.inventoryLedger.itemCount,current.storage.inventoryCount,
    current.storage.inventoryCount?0:null,current.storage.inventoryCount?current.storage.inventoryCount-1:null
  ]):null;
  const cashFence=current.storage?.cashNormalized?JSON.stringify([current.storage.cashCount,current.storage.cashCount?0:null,current.storage.cashCount?current.storage.cashCount-1:null]):null;
  const statements = [
    scheduled ? prepared(db, `INSERT INTO np_operations (store_id,operation_id,actor_uid,operation,fingerprint,revision,recorded_at)
      SELECT id, ?, ?, ?, ?, ?, ? FROM np_stores WHERE id = ? AND revision = ?
      AND (? = 0 OR (EXISTS (SELECT 1 FROM np_archive_projection a WHERE a.store_id=np_stores.id AND a.source_revision=np_stores.revision AND a.archive_revision=? AND a.unindexed_days=0)
        AND EXISTS (SELECT 1 FROM np_closed_ledger_projection l WHERE l.store_id=np_stores.id AND l.source_revision=np_stores.revision AND l.ledger_revision=? AND l.format_version=1 AND l.omitted_days=0)))
      ${inventoryFence?'AND '+inventoryCoverageSql('np_stores.id')+'=?':''} ${cashFence?'AND '+cashCoverageSql('np_stores.id')+'=?':''} ON CONFLICT DO NOTHING`,
    operationId,actor.uid,value.type,fingerprint,revision,now,storeId,current.revision,partial?1:0,partial?current.storage.archiveRevision:null,partial?fenceHistoryRevision:null,...(inventoryFence?[inventoryFence]:[]),...(cashFence?[cashFence]:[]))
    : prepared(db, `INSERT INTO np_operations (store_id, operation_id, actor_uid, operation, fingerprint, revision, recorded_at)
      SELECT s.id, ?, m.uid, ?, ?, ?, ? FROM np_stores s JOIN np_store_access m ON m.store_id = s.id
      LEFT JOIN np_member_role_profiles p ON p.store_id = m.store_id AND p.uid = m.uid
      WHERE s.id = ? AND s.revision = ? AND m.uid = ? AND m.role = ? AND p.profile_id IS ?
      AND (? = 0 OR s.owner_uid=m.uid)
      AND (? = 0 OR (EXISTS (SELECT 1 FROM np_archive_projection a WHERE a.store_id=s.id AND a.source_revision=s.revision AND a.archive_revision=? AND a.unindexed_days=0)
        AND EXISTS (SELECT 1 FROM np_closed_ledger_projection l WHERE l.store_id=s.id AND l.source_revision=s.revision AND l.ledger_revision=? AND l.format_version=1 AND l.omitted_days=0)))
      ${inventoryFence?'AND '+inventoryCoverageSql('s.id')+'=?':''}
      ${cashFence?'AND '+cashCoverageSql('s.id')+'=?':''}
      AND (? IS NULL OR EXISTS (SELECT 1 FROM np_closed_ledger_days d JOIN np_archive_days a ON a.store_id=d.store_id AND a.business_date=d.business_date WHERE d.store_id=s.id AND d.business_date=? AND d.day_payload=? AND a.summary=?))
      ${storage.replacedExternalTender?scopedTenderCasSql(storage.replacedExternalTender.projectedLines):''}
      AND (? IS NULL OR EXISTS (SELECT 1 FROM np_store_access c WHERE c.store_id = s.id AND c.uid = ? AND c.role = ? AND c.source = 'direct'))
      AND (? IS NULL OR NOT EXISTS (
        SELECT mp.profile_id || '=' || nm.role FROM np_member_role_profiles mp
          JOIN np_members nm ON nm.store_id = mp.store_id AND nm.uid = mp.uid WHERE mp.store_id = s.id
        UNION SELECT ip.profile_id || '=' || ni.role FROM np_invite_role_profiles ip
          JOIN np_invites ni ON ni.id = ip.invite_id WHERE ni.store_id = s.id
        EXCEPT SELECT value FROM json_each(?)
      ))
      ON CONFLICT DO NOTHING`,
    operationId, operation === 'migrate' ? 'migrate' : value.type, fingerprint, revision, now, storeId, current.revision, actor.uid, current.role,
    current.profileId ?? null,operation==='compact-history'||compactingScoped||compactingInventory?1:0,partial?1:0,partial?current.storage.archiveRevision:null,partial?fenceHistoryRevision:null,...(inventoryFence?[inventoryFence]:[]),...(cashFence?[cashFence]:[]),replacement?.date??null,replacement?.date??null,replacement?.beforePayload??null,replacement?.archiveBefore??null,...(storage.replacedExternalTender?scopedTenderCasArgs(storage.replacedExternalTender):[]),bindingUid,bindingUid,bindingRole,declaredProfiles,declaredProfiles),
  ];
  if (operation === 'command' && value.type === 'issueGuestOrderSession') {
    const session=getGuestSession(next,value.sessionId);
    statements.push(prepared(db,`INSERT INTO np_guest_order_tokens (store_id,session_id,token_hash,expires_at)
      SELECT ?,?,?,? WHERE ${currentOperation}`,storeId,session.id,value.tokenHash,session.expiresAt,...conditionArgs));
  }
  // Revocations and ticket closure are enforced even by the capability lookup.
  const revoked=(next.guestOrders?.sessions??[]).filter(session=>session.revokedAt && !current.state.guestOrders?.sessions?.find(old=>old.id===session.id)?.revokedAt);
  if(revoked.length) statements.push(prepared(db,`DELETE FROM np_guest_order_tokens WHERE store_id=? AND session_id IN (SELECT value FROM json_each(?)) AND ${currentOperation}`,storeId,JSON.stringify(revoked.map(row=>row.id)),...conditionArgs));
  if (event) {
    const payload = JSON.stringify({ ...event, id: operationId, at: now, actor: operator });
    statements.push(prepared(db, `INSERT INTO np_audit_events (store_id, operation_id, revision, payload)
      SELECT ?, ?, ?, ? WHERE ${currentOperation}`, storeId, operationId, revision, payload, ...conditionArgs));
  }
  if (operation === 'command') statements.push(...captureLineJobs(db,storeId,current.state,next,{
    operationId,now,condition:currentOperation,conditionArgs,
  }));
  statements.push(...writeSnapshot(db,storeId,next,storage,current.storage,revision,conditionArgs,current.state));
  // In the same atomic batch as the compare-and-swap, collect the winning
  // snapshot only if the final revision update changed no rows. The read is an
  // optimization, not authority to write: all retries repeat membership and
  // command guards with the new revision. Missing reads use the normal fallback.
  // A local lane already serializes ordinary competing writes. Prepare the
  // full retry query only without a lane, where a CAS miss is more likely.
  const captureRetry = (canRebaseOrder||canRebaseVisit) && orderRetries > 0 && storage.format===3 && !releaseLane;
  if(captureRetry)statements.push(snapshotStatement(db,actor,storeId,null,pendingOperation,true,hotOptions));
  const results = await db.batch(statements);
  if (results[0]?.meta?.changes && storeStorageUsage(storage).warning && !storeStorageUsage(current.storage)?.warning) {
    console.warn(JSON.stringify({event:'store_storage_warning',storeId,...storeStorageUsage(storage)}));
  }
  if (scheduled) return {changed:Boolean(results[0]?.meta?.changes)};
  if (!results[0]?.meta?.changes) {
    if ((canRebaseOrder||canRebaseVisit) && orderRetries > 0) {
      // One atomic authorized read replaces the previous sequence of operation,
      // membership, state and order-window reads after an optimistic write loses.
      const currentRows = captureRetry ? results.at(-1)?.results : null;
      const latest = currentRows?.length ? await parseAuthorizedSnapshot(db,actor,storeId,currentRows,null,pendingOperation,hotOptions) : await snapshot(db,actor,storeId,null,pendingOperation,hotOptions);
      if (matchingOperation(latest.recorded,actor,fingerprint)) return readVisibleState(db,actor,storeId,{liveScope:scoped});
      checkAccess(latest.role,latest.profileId);
      if(latest.revision > current.revision && latest.revision - expectedRevision <= orderConcurrencyWindow)
        return saveOperation(db,actor,storeId,command,latest,undefined,orderRetries - 1,releaseLane);
      checkRevision(latest.revision);
      throw new ApiError(409, 'revision-conflict', '更新が重なりました。最新の内容を確認してください。');
    }
    if (matchingOperation(await operationLog(db, storeId, operationId), actor, fingerprint) || syncExtensions) {
      return readVisibleState(db, actor, storeId,{liveScope:scoped});
    }
    const fresh = memberRequired(await findMembership(db, actor, storeId));
    checkAccess(fresh.role,fresh.profile_id ?? undefined);
    checkRevision(fresh.revision);
    await requireBindableMember();
    requireCondition(!rolePolicyChange,409,'role-in-use','メンバーや招待に使われているカスタム役職は削除・基本役職の変更ができません。');
    throw new ApiError(409, 'revision-conflict', '更新が重なりました。最新の内容を確認してください。');
  }
  // The CAS has committed. Let the next device enter the write lane while
  // this response reauthorizes and constructs its read projection.
  releaseLane?.();
  // V6 has a separately advancing canonical inventory projection. Re-read
  // the bounded live state (without inventory payloads) to verify the exact
  // committed fence and ensure no appended rows masquerade as full history.
  if(storage.streamedArchiveMode&&storage.bookingEntry?.bytes>=bookingOmissionThreshold)return readVisibleState(db,actor,storeId,{liveScope:true,focusTicketId:value.ticketId??null});
  if(storage.printLedgerMode&&storage.printEntry?.bytes>=printOmissionThreshold)return readVisibleState(db,actor,storeId,{liveScope:true,focusTicketId:value.ticketId??null});
  if(storage.masterIntegrityMode&&(masterDetailsShouldOmit(storage.masterEntries)||storeConfigShouldOmit(storage.storeConfigEntries)))return readVisibleState(db,actor,storeId,{liveScope:true,focusTicketId:value.ticketId??null});
  if(storage.targetedConfigRules&&configRuleBytes(storage.configRuleEntries)>=configRuleOmissionThreshold)return readVisibleState(db,actor,storeId,{liveScope:true,focusTicketId:value.ticketId??null});
  if(storage.profileEntry&&customerProfileBytes(storage.profileEntry)>=profileOmissionThreshold)return readVisibleState(db,actor,storeId,{liveScope:true,focusTicketId:value.ticketId??null});
  if(storage.masterEntries?.length&&masterArchivedBytes(storage.masterEntries)>=masterOmissionThreshold)return readVisibleState(db,actor,storeId,{liveScope:true,focusTicketId:value.ticketId??null});
  if(storage.ticketEntry?.targeted&&storage.ticketEntry.dayStatus==='open'&&activeTicketBytes(storage.ticketEntry)>=targetedTicketThreshold)return readVisibleState(db,actor,storeId,{liveScope:true,focusTicketId:value.ticketId??(value.type==='seat'?next.tickets.at(-1)?.id:null)});
  if(scoped&&storage.inventoryNormalized)return readVisibleState(db,actor,storeId,{liveScope:true});
  // Native current-day scope must return a newly committed bounded projection:
  // the departed ticket's financial row is now part of the independent rollup.
  if(storage.activeTicketMode&&(!current.profileId&&['admin','manager','staff'].includes(current.role))&&(current.storage?.activeTicketsOmitted||storage.ticketEntry.dayStatus==='open'&&storage.ticketEntry.bytes>=activeTicketOmissionThreshold&&storage.ticketEntry.ticketCount>storage.ticketEntry.active.ticketCount))
    return readVisibleState(db,actor,storeId,{liveScope:true});
  if(scoped&&canRebaseOrder){
    // After the successful CAS, scopeFacts itself is an authorized read at
    // exactly the committed revision and same role/ledger/archive versions.
    // It checks archived day and media coverage before returning any state.
    // Avoid an extra authorization-only snapshot round trip on every order;
    // role or version changes take the original fresh-read fallback.
    const scopedStorage={...storage,archiveSourceRevision:revision,archiveRevision:current.storage.archiveRevision,
      ledgerSourceRevision:revision,ledgerRevision:current.historyRevision,ledgerFormat:1,ledgerOmittedDays:0};
    const committed={revision,role:current.role,historyRevision:current.historyRevision,storage:scopedStorage,state:{...next,closedDays:[]}};
    try{return await scopedVisible(db,actor,storeId,await prepareActiveSchedule(db,actor,storeId,await prepareActiveAttendance(db,actor,storeId,committed)));}
    catch(error){if(!['live-scope-stale','live-scope-unavailable'].includes(error.code))throw error;}
    return readVisibleState(db,actor,storeId,{liveScope:true});
  }
  // Crossing the schedule scope threshold is a storage-mode transition.
  // Re-read the bounded active projection instead of returning the just-encoded full journal.
  if(scoped&&storage.nativeTickets&&storage.ticketEntry.dayStatus==='closed'&&storage.ticketEntry.bytes>=closedTicketOmissionThreshold)return readVisibleState(db,actor,storeId,{liveScope:true});
  if(scoped&&storage.scheduleNormalized&&!storage.scheduleOmitted&&scheduleBytes(storage.scheduleEntries)>=scheduleOmissionThreshold)
    return readVisibleState(db,actor,storeId,{liveScope:true});
  if(scoped){
    // The successful atomic batch is the source of this exact state. Confirm
    // its revision and role before using it; a concurrent write or role change
    // falls back to a fresh authorized snapshot. This avoids a second transfer
    // of potentially multi-megabyte live sections per routine command.
    const confirmed=await snapshot(db,actor,storeId,revision,null,hotOptions);
    if(confirmed.unchanged&&confirmed.role===current.role&&confirmed.profileId===current.profileId&&Number.isSafeInteger(confirmed.historyRevision)){
      const scopedStorage={...storage,archiveSourceRevision:revision,archiveRevision:storage.appendedExternalDate||storage.replacedExternalHeader||storage.replacedExternalTender?revision:current.storage.archiveRevision,
        ledgerSourceRevision:revision,ledgerRevision:confirmed.historyRevision,ledgerFormat:1,ledgerOmittedDays:0};
      const committed={...confirmed,storage:scopedStorage,state:{...next,closedDays:[]}};
      try{return await scopedVisible(db,actor,storeId,await prepareActiveSchedule(db,actor,storeId,await prepareActiveAttendance(db,actor,storeId,committed)));}
      catch(error){if(!['live-scope-stale','live-scope-unavailable'].includes(error.code))throw error;}
    }
    return readVisibleState(db,actor,storeId,{liveScope:true});
  }
  // Reauthorize at the committed revision as before. If no other write occurred,
  // there is no reason to transfer and decode the snapshot we just encoded.
  const confirmed=((canRebaseOrder||canRebaseVisit)&&!current.profileId
    ?await confirmVisitRevision(db,actor,storeId,revision,storage,hot&&liveVisitDelta===true)
    :null)??await snapshot(db,actor,storeId,revision,null,hotOptions);
  const committed=confirmed.unchanged?{state:next,storage,revision,role:confirmed.role,historyRevision:confirmed.historyRevision,...(confirmed.profileId&&{profileId:confirmed.profileId})}:confirmed;
  if(hot){
    if(rebasedIndependentVisit&&current.role==='staff')return readVisibleState(db,actor,storeId);
    // A successful CAS is not proof that response privileges or archive revision
    // remained unchanged. Do not return partial or stale projection after role
    // changes, subsequent unrelated updates, or archive edits.
    if(confirmed.unchanged&&confirmed.role===current.role&&confirmed.profileId===current.profileId&&confirmed.historyRevision===historyRevision){
      const changed=liveVisitDelta!==true?null:current.revision===expectedRevision?[value.ticketId]:
        await changedVisitIds(db,storeId,expectedRevision,revision,current.role!=='staff');
      return hotResult(committed,actor.uid,expectedRevision,changed);
    }
    if(canHotOrder(confirmed,historyRevision)&&confirmed.role===current.role&&confirmed.profileId===current.profileId){
      const changed=liveVisitDelta===true?await changedVisitIds(db,storeId,expectedRevision,confirmed.revision,current.role!=='staff'):null;
      if(changed||await hasOnlyInterveningOrders(db,storeId,expectedRevision,confirmed.revision,current.role!=='staff'))return hotResult(confirmed,actor.uid,expectedRevision,changed);
    }
    return readVisibleState(db,actor,storeId);
  }
  return visibleSnapshot(committed,actor.uid);
}

export function applyCommand(db, actor, storeId, { operationId, command, expectedRevision, allowConcurrentOrder,allowIndependentVisit,liveOrderPatch,liveVisitDelta,historyRevision,liveScope }) {
  requireCondition(expectedRevision !== undefined, 400, 'invalid-revision', '保存番号が無効です。');
  return saveOperation(db, actor, storeId, { operationId, operation: 'command', value: command, expectedRevision, allowConcurrentOrder,allowIndependentVisit,liveOrderPatch,liveVisitDelta,historyRevision,liveScope });
}

export function migrateState(db, actor, storeId, { operationId, snapshot: value }) {
  return saveOperation(db, actor, storeId, { operationId, operation: 'migrate', value });
}

export async function inspectClosedHistory(db,actor,storeId){
  const current=adminRequired(await snapshot(db,actor,storeId,null,null,{omitExternalHistory:true,omitCustomerMedia:true,allowLiveScope:true,allowHistoryReadOnly:true}));
  const membership=adminRequired(memberRequired(await findMembership(db,actor,storeId)));
  requireCondition(membership.revision===current.revision,409,'revision-conflict','最新版を再取得してください。');
  const usage=current.historyReadOnly?current.storage:storeStorageUsage(current.storage);
  const owner=membership.owner_uid===actor.uid,normalized=usage?.normalizedHistory===true;
  const closedDays=current.historyReadOnly?null:(current.storage?.externalEntry?.dates?.length??current.state.closedDays?.length??0);
  const historyBytes=normalized?usage.normalizedHistoryBytes:textEncoder.encode(JSON.stringify(current.state.closedDays??[])).byteLength;
  const inventoryFields={inventoryBytes:usage?.inventoryNormalized?usage.inventoryBytes:(current.state?textEncoder.encode(JSON.stringify(current.state.movements??[])).byteLength:0),inventoryMovementCount:usage?.inventoryNormalized?usage.inventoryCount:(current.state?.movements?.length??0),...(usage?.inventoryNormalized&&{inventoryMaxBytes:usage.inventoryMaxBytes}),
    ...(usage?.inventoryNormalized?{inventoryExternalized:true,inventoryEligible:false,inventoryReason:'inventory-already-externalized'}:{inventoryEligible:false,inventoryReason:usage?.entityNormalized?'inventory-not-checked':'inventory-entities-required'})};
  if(!usage?.inventoryNormalized&&usage?.entityNormalized&&!current.historyReadOnly){
    if(!owner)inventoryFields.inventoryReason='inventory-owner-required';
    else if(current.state?.day?.status!=='closed')inventoryFields.inventoryReason='inventory-store-open';
    else try{requireCondition(canUseLiveScope(current)&&normalizeInventoryLedger(current.state)!==null,422,'inventory-compaction-unavailable','分割保存できない在庫履歴が含まれています。');const trial=encodeStoreSections(current.state,{previousStorage:current.storage,preserveExternalHistory:true,preserveCustomerMedia:true,allowLargeHistory:true,normalizeInventory:true});
      inventoryFields.inventoryEligible=true;inventoryFields.inventoryReason='inventory-eligible';inventoryFields.inventoryPreviewBytes=trial.inventoryBytes;inventoryFields.inventoryPreviewCount=trial.inventoryCount;}
    catch(error){if(error instanceof ApiError)inventoryFields.inventoryReason='inventory-unsupported';else throw error;}
  }
  const operationalFields={typedNormalized:usage?.typedNormalized===true,typedEligible:false,typedReason:usage?.typedNormalized?'typed-already-normalized':'typed-inventory-required',
    ...(usage?.typedNormalized&&{typedRowCount:usage.typedRowCount,cashBytes:usage.cashBytes,cashCount:usage.cashCount,cashMaxBytes:usage.cashMaxBytes})};
  if(usage?.inventoryNormalized&&!usage?.typedNormalized&&!current.historyReadOnly){
    if(!owner)operationalFields.typedReason='typed-owner-required';
    else if(current.state?.day?.status!=='closed')operationalFields.typedReason='typed-store-open';
    else try{
      requireCondition(canUseLiveScope(current),409,'operational-compaction-unavailable','営業履歴を確認してください。');
      const trial=encodeStoreSections(current.state,{previousStorage:current.storage,preserveExternalHistory:true,preserveCustomerMedia:true,allowLargeHistory:true,appendInventory:current.storage.inventoryOmitted===true,normalizeOperational:true});
      operationalFields.typedEligible=true;operationalFields.typedReason='typed-eligible';operationalFields.typedPreviewRows=trial.typedRowCount;operationalFields.cashPreviewCount=trial.cashCount??0;
    }catch(error){if(error instanceof ApiError)operationalFields.typedReason='typed-unsupported';else throw error;}
  }
  const relationFields={relationalNormalized:usage?.relationalNormalized===true,relationsEligible:false,relationsReason:usage?.relationalNormalized?'relations-already-normalized':'relations-v7-required',
    ...(usage?.relationalNormalized&&{relationCellCount:usage.relationCellCount,relationRecordBytes:usage.relationRecordBytes,payrollBytes:usage.payrollBytes,payrollCount:usage.payrollCount,payrollMaxBytes:usage.payrollMaxBytes})};
  if(usage?.typedNormalized&&!usage?.relationalNormalized&&!current.historyReadOnly){
    if(!owner)relationFields.relationsReason='relations-owner-required';
    else if(current.state?.day?.status!=='closed')relationFields.relationsReason='relations-store-open';
    else try{
      requireCondition(canUseLiveScope(current),409,'relations-compaction-unavailable','営業履歴を確認してください。');
      const trial=encodeStoreSections(current.state,{previousStorage:current.storage,preserveExternalHistory:true,preserveCustomerMedia:true,allowLargeHistory:true,appendInventory:current.storage.inventoryOmitted===true,normalizeRelations:true});
      relationFields.relationsEligible=true;relationFields.relationsReason='relations-eligible';relationFields.relationPreviewCells=trial.relationCellCount;
    }catch(error){if(error instanceof ApiError)relationFields.relationsReason='relations-unsupported';else throw error;}
  }
  const attendanceFields={attendanceNormalized:usage?.attendanceNormalized===true,attendanceEligible:false,attendanceReason:usage?.attendanceNormalized?'attendance-already-normalized':'attendance-v8-required',
    ...(usage?.attendanceNormalized&&{attendanceBytes:usage.attendanceBytes,attendanceCount:usage.attendanceCount,attendanceMaxBytes:usage.attendanceMaxBytes})};
  if(usage?.relationalNormalized&&!usage?.attendanceNormalized&&!current.historyReadOnly){
    if(!owner)attendanceFields.attendanceReason='attendance-owner-required';
    else if(current.state?.day?.status!=='closed')attendanceFields.attendanceReason='attendance-store-open';
    else try{
      requireCondition(canUseLiveScope(current),409,'attendance-compaction-unavailable','営業履歴を確認してください。');
      const trial=encodeStoreSections(current.state,{previousStorage:current.storage,preserveExternalHistory:true,preserveCustomerMedia:true,allowLargeHistory:true,appendInventory:current.storage.inventoryOmitted===true,normalizeAttendance:true});
      attendanceFields.attendanceEligible=true;attendanceFields.attendanceReason='attendance-eligible';attendanceFields.attendancePreviewCount=trial.attendanceParts.reduce((sum,p)=>sum+p.count,0);
    }catch(error){if(error instanceof ApiError)attendanceFields.attendanceReason='attendance-unsupported';else throw error;}
  }
  const scheduleFields={scheduleNormalized:usage?.scheduleNormalized===true,scheduleEligible:false,scheduleReason:usage?.scheduleNormalized?'schedule-already-normalized':'schedule-v9-required',
    ...(usage?.scheduleNormalized&&{dailyWorkBytes:usage.dailyWorkBytes,dailyWorkCount:usage.dailyWorkCount,dailyWorkMaxBytes:usage.dailyWorkMaxBytes,shiftJournalBytes:usage.shiftJournalBytes,shiftJournalCount:usage.shiftJournalCount,shiftJournalMaxBytes:usage.shiftJournalMaxBytes})};
  if(usage?.attendanceNormalized&&!usage?.scheduleNormalized&&!current.historyReadOnly){
    if(!owner)scheduleFields.scheduleReason='schedule-owner-required';
    else if(current.state?.day?.status!=='closed')scheduleFields.scheduleReason='schedule-store-open';
    else try{
      requireCondition(canUseLiveScope(current),409,'schedule-compaction-unavailable','営業履歴を確認してください。');
      const next=current.storage.attendanceOmittedParts?.length?finalizeAttendanceScope(current,current.state,current.state,current.storage.attendanceActiveRows??[],null,{}).next:current.state;
      const trial=encodeStoreSections(next,{previousStorage:current.storage,preserveExternalHistory:true,preserveCustomerMedia:true,allowLargeHistory:true,appendInventory:current.storage.inventoryOmitted===true,normalizeSchedule:true});
      scheduleFields.scheduleEligible=true;scheduleFields.scheduleReason='schedule-eligible';scheduleFields.schedulePreviewCount=trial.scheduleEntries.reduce((n,p)=>n+p.recordCount,0);
    }catch(error){if(error instanceof ApiError)scheduleFields.scheduleReason='schedule-unsupported';else throw error;}
  }
  const ticketFields={nativeTickets:usage?.nativeTickets===true,ticketEligible:false,ticketReason:usage?.nativeTickets?'ticket-already-normalized':'ticket-v10-required',
    ...(usage?.nativeTickets&&{ticketCount:usage.ticketCount,lineCount:usage.lineCount,paymentCount:usage.paymentCount,depositCount:usage.depositCount,ticketFieldCount:usage.ticketFieldCount,ticketBytes:usage.ticketBytes,ticketMaxBytes:usage.ticketMaxBytes,activeTicketMaxBytes:usage.activeTicketMaxBytes})};
  if(usage?.scheduleNormalized&&!usage?.nativeTickets&&!current.historyReadOnly){
    if(!owner)ticketFields.ticketReason='ticket-owner-required';
    else if(current.state?.day?.status!=='closed')ticketFields.ticketReason='ticket-store-open';
    else try{
      requireCondition(canUseLiveScope(current),409,'native-ticket-compaction-unavailable','営業履歴を確認してください。');
      let next=current.state;
      if(current.storage.attendanceOmittedParts?.length)next=finalizeAttendanceScope(current,current.state,next,current.storage.attendanceActiveRows??[],null,{}).next;
      if(current.storage.scheduleOmitted)next=finalizeScheduleScope(current,current.state,next,current.storage.scheduleActiveRows??[],null,{}).next;
      const trial=encodeStoreSections(next,{previousStorage:current.storage,preserveExternalHistory:true,preserveCustomerMedia:true,allowLargeHistory:true,appendInventory:current.storage.inventoryOmitted===true,normalizeTickets:true});
      ticketFields.ticketEligible=true;ticketFields.ticketReason='ticket-eligible';ticketFields.ticketPreviewCount=trial.ticketEntry.ticketCount;
    }catch(error){if(error instanceof ApiError)ticketFields.ticketReason='ticket-unsupported';else throw error;}
  }
  const activeTicketFields={activeTicketMode:usage?.activeTicketMode===true,activeTicketEligible:false,activeTicketReason:usage?.activeTicketMode?'active-ticket-already-normalized':'active-ticket-v11-required',
    ...(usage?.activeTicketMode&&{activeTicketBytes:usage.activeTicketBytes,activeTicketCount:usage.activeTicketCount})};
  if(usage?.nativeTickets&&!usage?.activeTicketMode&&!current.historyReadOnly){
    if(!owner)activeTicketFields.activeTicketReason='active-ticket-owner-required';
    else if(current.state?.day?.status!=='closed')activeTicketFields.activeTicketReason='active-ticket-store-open';
    else try{
      requireCondition(canUseLiveScope(current),409,'active-ticket-compaction-unavailable','営業履歴を確認してください。');
      if(current.storage.ticketsOmitted)await verifyClosedTicketCache(db,actor,storeId,current);
      else requireCondition(!current.state.tickets.some(nativeActiveStatus),409,'active-ticket-compaction-unavailable','利用中の伝票を確認してください。');
      activeTicketFields.activeTicketEligible=true;activeTicketFields.activeTicketReason='active-ticket-eligible';
    }catch(error){if(error instanceof ApiError)activeTicketFields.activeTicketReason='active-ticket-unsupported';else throw error;}
  }
  const targetedTicketFields={targetedTicketMode:usage?.targetedTicketMode===true,targetedTicketEligible:usage?.activeTicketMode===true&&!usage.targetedTicketMode&&activeTicketFields.activeTicketReason==='active-ticket-already-normalized'&&owner&&current.state?.day.status==='closed'&&canUseLiveScope(current),activeTicketBytes:usage?.activeTicketBytes??null,...(usage?.targetedTicketMode&&{focusedTicketMaxBytes:usage.focusedTicketMaxBytes})};
  if(targetedTicketFields.targetedTicketEligible&&current.storage.ticketsOmitted){try{await verifyClosedTicketCache(db,actor,storeId,current);}catch(error){if(error instanceof ApiError)targetedTicketFields.targetedTicketEligible=false;else throw error;}}
  const profileRuleFields={streamedArchiveMode:usage?.streamedArchiveMode===true,...(usage?.streamedArchiveMode&&{bookingBytes:usage.bookingBytes,bookingCount:usage.bookingCount,bookingActiveCount:usage.bookingActiveCount,bookingMaxBytes:usage.bookingMaxBytes}),streamedArchiveEligible:usage?.printLedgerMode===true&&!usage.streamedArchiveMode&&owner&&current.state?.day.status==='closed'&&canUseLiveScope(current),printLedgerMode:usage?.printLedgerMode===true,printLedgerEligible:usage?.deepRelationsMode===true&&!usage.printLedgerMode&&owner&&current.state?.day.status==='closed'&&canUseLiveScope(current),...(usage?.printLedgerMode&&{printBytes:usage.printBytes,printMaxBytes:usage.printMaxBytes,printCount:usage.printCount}),deepRelationsMode:usage?.deepRelationsMode===true,deepRelationsEligible:usage?.masterIntegrityMode===true&&!usage.deepRelationsMode&&owner&&current.state?.day.status==='closed'&&canUseLiveScope(current),masterIntegrityMode:usage?.masterIntegrityMode===true,masterIntegrityEligible:usage?.targetedConfigRules===true&&!usage.masterIntegrityMode&&owner&&current.state?.day.status==='closed'&&canUseLiveScope(current),...(usage?.masterIntegrityMode&&{masterExtensionBytes:usage.masterExtensionBytes,masterActiveWorkspaceBytes:usage.masterActiveWorkspaceBytes,masterActiveWorkspaceMaxBytes:usage.masterActiveWorkspaceMaxBytes,stockValueCount:usage.stockValueCount,storeConfigBytes:usage.storeConfigBytes,storeConfigMaxBytes:usage.storeConfigMaxBytes,storeConfigWorkspaceBytes:usage.storeConfigWorkspaceBytes,storeConfigCount:usage.storeConfigCount,rolePolicyCount:usage.rolePolicyCount,rolePermissionCount:usage.rolePermissionCount}),targetedConfigRules:usage?.targetedConfigRules===true,configRuleScopeEligible:usage?.customerProfileMode===true&&!usage.targetedConfigRules&&owner&&current.state?.day.status==='closed'&&canUseLiveScope(current),customerProfileMode:usage?.customerProfileMode===true,profileRuleEligible:usage?.targetedTicketMode===true&&!usage.customerProfileMode&&owner&&current.state?.day.status==='closed'&&canUseLiveScope(current),...(usage?.customerProfileMode&&{customerProfileBytes:usage.customerProfileBytes,customerProfileCount:usage.customerProfileCount,customerProfileMaxBytes:usage.customerProfileMaxBytes,configRuleMode:usage.configRuleMode,configRuleBytes:usage.configRuleBytes,configRuleMaxBytes:usage.configRuleMaxBytes,configRuleCount:usage.configRuleCount,configRuleVersionCount:usage.configRuleVersionCount})};
  const base={revision:current.revision,closedDays,historyBytes,owner,normalized,...profileRuleFields,...targetedTicketFields,aggregateBytes:usage?.bytes??0,maxBytes:usage?.maxBytes??null,...inventoryFields,...operationalFields,...relationFields,...attendanceFields,...scheduleFields,...ticketFields,...activeTicketFields,
    ...(normalized&&{liveBytes:usage.liveBytes,liveMaxBytes:usage.liveMaxBytes,historyMaxBytes:usage.historyMaxBytes,fullStateMaxBytes:usage.fullStateMaxBytes,fullStateAvailable:usage.fullStateAvailable}),
    ...(usage?.mediaNormalized&&{mediaNormalized:true,mediaBytes:usage.mediaBytes,mediaCount:usage.mediaCount,mediaMaxBytes:usage.mediaMaxBytes}),
    ...(usage?.entityNormalized&&{entityNormalized:true,entityRowsCount:usage.entityRowsCount}),...(usage?.masterCatalog&&{masterCatalog:true,masterBytes:usage.masterBytes,masterMaxBytes:usage.masterMaxBytes,masterActiveBytes:usage.masterActiveBytes,masterActiveMaxBytes:usage.masterActiveMaxBytes,masterCount:usage.masterCount})};
  if(normalized){
    const result={...base,eligible:false,reason:'already-normalized',mediaEligible:false};
    if(usage?.mediaNormalized){
      const entityBase={...result,mediaReason:'media-already-normalized',entityEligible:false};
      if(usage.entityNormalized)return {...entityBase,entityReason:'entity-already-normalized'};
      if(!owner)return {...entityBase,entityReason:'entity-owner-required'};
      if(current.state?.day?.status!=='closed')return {...entityBase,entityReason:'entity-store-open'};
      if(!canUseLiveScope(current))return {...entityBase,entityReason:'entity-unsupported'};
      try{const trial=encodeStoreSections(current.state,{previousStorage:current.storage,preserveExternalHistory:true,preserveCustomerMedia:true,allowLargeHistory:true,normalizeEntities:true});
        return {...entityBase,entityEligible:true,entityReason:'entity-eligible',entityPreviewRows:trial.entityRowsCount};}
      catch(error){if(error instanceof ApiError)return {...entityBase,entityReason:'entity-unsupported'};throw error;}
    }
    if(!owner)return {...result,mediaReason:'media-owner-required'};
    if(current.state?.day?.status!=='closed')return {...result,mediaReason:'media-store-open'};
    if(!canUseLiveScope(current))return {...result,mediaReason:'media-unsupported'};
    try{const trial=encodeStoreSections(current.state,{previousStorage:current.storage,preserveExternalHistory:true,allowLargeHistory:true,normalizeMedia:true});
      return {...result,mediaEligible:true,mediaReason:'media-eligible',mediaPreviewCount:trial.mediaCount,mediaPreviewBytes:trial.mediaBytes};}
    catch(error){if(error instanceof ApiError)return {...result,mediaReason:'media-unsupported'};throw error;}
  }
  if(!owner)return {...base,eligible:false,reason:'owner-required'};
  if(!current.revision||!closedDays)return {...base,eligible:false,reason:'no-history'};
  if(current.state.day.status!=='closed')return {...base,eligible:false,reason:'store-open'};
  try{encodeStoreSections(current.state,{compact:true});return {...base,eligible:true,reason:'eligible'};}
  catch(error){if(error instanceof ApiError&&['history-compaction-unavailable','store-size'].includes(error.code))return {...base,eligible:false,reason:'unsupported'};throw error;}
}

export function compactClosedHistory(db,actor,storeId,{operationId,expectedRevision,reason}={}){
  requireCondition(Number.isSafeInteger(expectedRevision)&&expectedRevision>0&&typeof reason==='string'&&reason.trim().length>0&&reason.length<=300,
    400,'invalid-history-compaction','保存番号と分割保存の理由を入力してください。');
  return saveOperation(db,actor,storeId,{operationId,expectedRevision,operation:'compact-history',value:{type:'compactClosedHistory',reason:reason.trim()}});
}

export function compactCustomerMedia(db,actor,storeId,{operationId,expectedRevision,reason}={}){
  requireCondition(Number.isSafeInteger(expectedRevision)&&expectedRevision>0&&typeof reason==='string'&&reason.trim().length>0&&reason.length<=300,400,'invalid-media-compaction','保存番号と画像分割保存の理由を入力してください。');
  return saveOperation(db,actor,storeId,{operationId,expectedRevision,operation:'compact-media',value:{type:'compactCustomerMedia',reason:reason.trim()}});
}

export function compactStateEntities(db,actor,storeId,{operationId,expectedRevision,reason}={}){
  requireCondition(Number.isSafeInteger(expectedRevision)&&expectedRevision>0&&typeof reason==='string'&&reason.trim().length>0&&reason.length<=300,400,'invalid-entity-compaction','保存番号と個別レコード保存への切替理由を入力してください。');
  return saveOperation(db,actor,storeId,{operationId,expectedRevision,operation:'compact-entities',value:{type:'compactStateEntities',reason:reason.trim()}});
}

export function compactInventoryLedger(db,actor,storeId,{operationId,expectedRevision,reason}={}){
  requireCondition(Number.isSafeInteger(expectedRevision)&&expectedRevision>0&&typeof reason==='string'&&reason.trim().length>0&&reason.length<=300,400,'invalid-inventory-compaction','保存番号と在庫台帳の分割保存の理由を入力してください。');
  return saveOperation(db,actor,storeId,{operationId,expectedRevision,operation:'compact-inventory',value:{type:'compactInventoryLedger',reason:reason.trim()}});
}

export function compactOperationalLedger(db,actor,storeId,{operationId,expectedRevision,reason}={}){
  requireCondition(Number.isSafeInteger(expectedRevision)&&expectedRevision>0&&typeof reason==='string'&&reason.trim().length>0&&reason.length<=300,400,'invalid-operational-compaction','保存番号と業務台帳への切替理由を入力してください。');
  return saveOperation(db,actor,storeId,{operationId,expectedRevision,operation:'compact-operational',value:{type:'compactOperationalLedger',reason:reason.trim()}});
}

export function compactOperationalRelations(db,actor,storeId,{operationId,expectedRevision,reason}={}){
  requireCondition(Number.isSafeInteger(expectedRevision)&&expectedRevision>0&&typeof reason==='string'&&reason.trim().length>0&&reason.length<=300,400,'invalid-relations-compaction','保存番号と関連レコードへの切替理由を入力してください。');
  return saveOperation(db,actor,storeId,{operationId,expectedRevision,operation:'compact-relations',value:{type:'compactOperationalRelations',reason:reason.trim()}});
}
export function compactAttendanceLedger(db,actor,storeId,{operationId,expectedRevision,reason}={}){
  requireCondition(Number.isSafeInteger(expectedRevision)&&expectedRevision>0&&typeof reason==='string'&&reason.trim().length>0&&reason.length<=300,400,'invalid-attendance-compaction','保存番号と勤怠台帳への切替理由を入力してください。');
  return saveOperation(db,actor,storeId,{operationId,expectedRevision,operation:'compact-attendance',value:{type:'compactAttendanceLedger',reason:reason.trim()}});
}
export function compactWorkSchedule(db,actor,storeId,{operationId,expectedRevision,reason}={}){
  requireCondition(Number.isSafeInteger(expectedRevision)&&expectedRevision>0&&typeof reason==='string'&&reason.trim().length>0&&reason.length<=300,400,'invalid-schedule-compaction','保存番号と日別勤務・シフト台帳への切替理由を入力してください。');
  return saveOperation(db,actor,storeId,{operationId,expectedRevision,operation:'compact-schedule',value:{type:'compactWorkSchedule',reason:reason.trim()}});
}
export function compactNativeTickets(db,actor,storeId,{operationId,expectedRevision,reason}={}){
  requireCondition(Number.isSafeInteger(expectedRevision)&&expectedRevision>0&&typeof reason==='string'&&reason.trim().length>0&&reason.length<=300,400,'invalid-native-ticket-compaction','保存番号と営業伝票台帳への切替理由を入力してください。');
  return saveOperation(db,actor,storeId,{operationId,expectedRevision,operation:'compact-tickets',value:{type:'compactNativeTickets',reason:reason.trim()}});
}
export function compactActiveTicketScope(db,actor,storeId,{operationId,expectedRevision,reason}={}){
  requireCondition(Number.isSafeInteger(expectedRevision)&&expectedRevision>0&&typeof reason==='string'&&reason.trim().length>0&&reason.length<=300,400,'invalid-active-ticket-compaction','保存番号と対象伝票処理への切替理由を入力してください。');
  return saveOperation(db,actor,storeId,{operationId,expectedRevision,operation:'compact-active-tickets',value:{type:'compactActiveTicketScope',reason:reason.trim()}});
}
export function compactTargetedTicketScope(db,actor,storeId,{operationId,expectedRevision,reason}={}){
 requireCondition(Number.isSafeInteger(expectedRevision)&&expectedRevision>0&&typeof reason==='string'&&reason.trim().length>0&&reason.length<=300,400,'invalid-targeted-ticket-compaction','保存番号と対象伝票処理への切替理由を入力してください。');
 return saveOperation(db,actor,storeId,{operationId,expectedRevision,operation:'compact-targeted-tickets',value:{type:'compactTargetedTicketScope',reason:reason.trim()}});
}
export function compactProfileRules(db,actor,storeId,{operationId,expectedRevision,reason}={}){
 requireCondition(Number.isSafeInteger(expectedRevision)&&expectedRevision>0&&typeof reason==='string'&&reason.trim().length>0&&reason.length<=300,400,'invalid-profile-rule-compaction','保存番号と切替理由を入力してください。');
 return saveOperation(db,actor,storeId,{operationId,expectedRevision,operation:'compact-profile-rules',value:{type:'compactProfileRules',reason:reason.trim()}});
}
export function compactConfigRuleScope(db,actor,storeId,{operationId,expectedRevision,reason}={}){
 requireCondition(Number.isSafeInteger(expectedRevision)&&expectedRevision>0&&typeof reason==='string'&&reason.trim().length>0&&reason.length<=300,400,'invalid-config-rule-compaction','保存番号と切替理由を入力してください。');
 return saveOperation(db,actor,storeId,{operationId,expectedRevision,operation:'compact-config-rule-scope',value:{type:'compactConfigRuleScope',reason:reason.trim()}});
}
export function compactMasterIntegrity(db,actor,storeId,{operationId,expectedRevision,reason}={}){
 requireCondition(Number.isSafeInteger(expectedRevision)&&expectedRevision>0&&typeof reason==='string'&&reason.trim().length>0&&reason.length<=300,400,'invalid-master-integrity-compaction','保存番号と切替理由を入力してください。');
 return saveOperation(db,actor,storeId,{operationId,expectedRevision,operation:'compact-master-integrity',value:{type:'compactMasterIntegrity',reason:reason.trim()}});
}
export function compactDeepRelations(db,actor,storeId,{operationId,expectedRevision,reason}={}){
 requireCondition(Number.isSafeInteger(expectedRevision)&&expectedRevision>0&&typeof reason==='string'&&reason.trim().length>0&&reason.length<=300,400,'invalid-deep-relations-compaction','保存番号と切替理由を入力してください。');
 return saveOperation(db,actor,storeId,{operationId,expectedRevision,operation:'compact-deep-relations',value:{type:'compactDeepRelations',reason:reason.trim()}});
}
export function compactStreamedArchive(db,actor,storeId,{operationId,expectedRevision,reason}={}){
 requireCondition(Number.isSafeInteger(expectedRevision)&&expectedRevision>0&&typeof reason==='string'&&reason.trim().length>0&&reason.length<=300,400,'invalid-archive-compaction','保存番号と切替理由を入力してください。');
 return saveOperation(db,actor,storeId,{operationId,expectedRevision,operation:'compact-streamed-archive',value:{type:'compactStreamedArchive',reason:reason.trim()}});
}
export function compactPrintLedger(db,actor,storeId,{operationId,expectedRevision,reason}={}){
 requireCondition(Number.isSafeInteger(expectedRevision)&&expectedRevision>0&&typeof reason==='string'&&reason.trim().length>0&&reason.length<=300,400,'invalid-print-compaction','保存番号と切替理由を入力してください。');
 return saveOperation(db,actor,storeId,{operationId,expectedRevision,operation:'compact-print-ledger',value:{type:'compactPrintLedger',reason:reason.trim()}});
}
export async function readBookingHistory(db,actor,storeId,query={}){
 enforceRouteMfa(actor,{method:'GET',kind:'store',section:'ledger'});
 const current=await snapshot(db,actor,storeId,null,null,{omitExternalHistory:true,omitCustomerMedia:true,omitInventoryLedger:true,omitCashHistory:true,omitPayrollRecords:true,omitAttendanceRecords:true,omitSchedule:true,omitTickets:true,allowLiveScope:true});
 requireCondition(current.storage?.streamedArchiveMode&&current.role!=='cast'&&!current.profileId&&current.state&&roleGroupAllowed(current.state,current.role,'seatGuests'),403,'forbidden','予約履歴の取得権限を確認してください。');
 requireCondition(query.revision===current.revision,409,'booking-ledger-stale','最新の保存番号を指定してください。');
 requireCondition(isReportDate(query.date),400,'booking-query','営業日を指定してください。');
 if(current.role==='staff'&&query.date!==current.state.day.date)return {revision:current.revision,records:[],nextAfter:null};
 const result=current.storage.bookingEntry?await readBookingPage(db,actor,storeId,current,query):{records:[],nextAfter:null};
 return {revision:current.revision,...result};
}
export async function readPrintHistory(db,actor,storeId,query={}){
 enforceRouteMfa(actor,{method:'GET',kind:'store',section:'ledger'});
 const current=await snapshot(db,actor,storeId,null,null,{omitExternalHistory:true,omitCustomerMedia:true,omitInventoryLedger:true,omitCashHistory:true,omitPayrollRecords:true,omitAttendanceRecords:true,omitSchedule:true,omitTickets:true,allowLiveScope:true});
 requireCondition(current.storage?.printLedgerMode&&current.role!=='cast'&&!current.profileId&&current.state&&roleGroupAllowed(current.state,current.role,'printing'),403,'forbidden','印刷履歴の取得権限を確認してください。');
 requireCondition(query.revision===current.revision,409,'print-ledger-stale','最新の保存番号を指定してください。');
 requireCondition(isReportDate(query.date)&&(query.date===current.state.day.date||current.role!=='staff'&&roleGroupAllowed(current.state,current.role,'reports')&&current.storage.externalEntry.dates.includes(query.date)),403,'forbidden','対象営業日の閲覧権限を確認してください。');
 const redact=records=>projectState({...current.state,printDocuments:records},current.role,actor.uid).printDocuments??[];
 if(query.latest){const found=current.storage.printEntry?await readPrintLatest(db,actor,storeId,current,query):null;const first=found?await readPrintLatest(db,actor,storeId,current,query,true):null;return {revision:current.revision,record:found?redact([found.value])[0]??null:null,firstAt:first?.value.at??null};}
 const result=current.storage.printEntry?await readPrintPage(db,actor,storeId,current,query):{records:[],total:0,nextAfter:null};
 return {revision:current.revision,...result,records:redact(result.records)};
}
export async function readStoreConfig(db,actor,storeId,{section,field=null,revision}={}){
 enforceRouteMfa(actor,{method:'GET',kind:'store',section:'ledger'});
 const access=adminRequired(memberRequired(await findMembership(db,actor,storeId)));enforceAdminMfa(actor,access.role);
 requireCondition(!access.profile_id&&Number.isSafeInteger(revision)&&access.revision===revision,409,'store-config-stale','最新の保存番号を指定してください。');
 const marker=await resultRow(db,'SELECT payload FROM np_state_chunks WHERE store_id=? AND position=0',storeId);
 requireCondition(['NP-POS-SECTIONS-VG\n','NP-POS-SECTIONS-VH\n','NP-POS-SECTIONS-VI\n','NP-POS-SECTIONS-VJ\n'].some(prefix=>marker?.payload?.startsWith(prefix)),409,'store-config-query','店舗設定の保存方式を確認してください。');
 const value=await readStoreConfigRecord(db,actor,storeId,{role:'admin',revision,profileId:null,deepRelationsMode:['NP-POS-SECTIONS-VH\n','NP-POS-SECTIONS-VI\n','NP-POS-SECTIONS-VJ\n'].some(prefix=>marker.payload.startsWith(prefix))},storeConfigEntriesFromManifest(marker.payload),section,field);
 return {revision,section,field,value};
}
export async function readConfigRule(db,actor,storeId,{section,recordId,versionId=null,effectiveDate=null,page=false,start=null,end=null,before=null,revision}={}){
 enforceRouteMfa(actor,{method:'GET',kind:'store',section:'ledger'});
 const access=adminRequired(memberRequired(await findMembership(db,actor,storeId)));enforceAdminMfa(actor,access.role);
 requireCondition(!access.profile_id&&Number.isSafeInteger(revision)&&access.revision===revision,409,'config-rule-stale','最新の保存番号を指定してください。');
 const marker=await resultRow(db,'SELECT payload FROM np_state_chunks WHERE store_id=? AND position=0',storeId);
 requireCondition(profileEntryFromManifest(marker?.payload),409,'config-rule-query','対象設定の保存方式を確認してください。');
 requireCondition(!(effectiveDate!==null&&versionId!==null)&&!(page&&(effectiveDate!==null||versionId!==null))&&(page||start===null&&end===null&&before===null),400,'config-rule-query','版ID・適用日・履歴一覧のいずれかを選択してください。');
 const fence={role:'admin',revision,profileId:null};
 const value=page?await readConfigRulePage(db,actor,storeId,fence,section,recordId,{start,end,before}):effectiveDate!==null?await readEffectiveConfigRule(db,actor,storeId,fence,section,recordId,effectiveDate):await readConfigRuleRecord(db,actor,storeId,fence,section,recordId,versionId);
 return {revision,section,recordId,versionId,...(effectiveDate!==null&&{effectiveDate}),...(page&&{page:true}),value};
}
export async function readCatalogMaster(db,actor,storeId,{section,recordId,revision}={}){
 enforceRouteMfa(actor,{method:'GET',kind:'store',section:'ledger'});
 const access=adminRequired(memberRequired(await findMembership(db,actor,storeId)));enforceAdminMfa(actor,access.role);
 requireCondition(!access.profile_id&&Number.isSafeInteger(revision)&&access.revision===revision,409,'master-catalog-stale','最新の保存番号を指定してください。');
 const marker=await resultRow(db,'SELECT payload FROM np_state_chunks WHERE store_id=? AND position=0',storeId);
 const entry=masterEntriesFromManifest(marker?.payload).find(e=>e.name===section);requireCondition(entry,409,'master-catalog-query','対象マスターの保存方式を確認してください。');
 const value=await readMasterRecord(db,actor,storeId,{role:'admin',revision,profileId:null},section,recordId,{extended:Boolean(entry.ruleCounts),integrity:['NP-POS-SECTIONS-VG\n','NP-POS-SECTIONS-VH\n','NP-POS-SECTIONS-VI\n','NP-POS-SECTIONS-VJ\n'].some(prefix=>marker?.payload?.startsWith(prefix))===true});
 return {revision,section,recordId,value};
}
export async function readOperationalRecords(db,actor,storeId,query){
  enforceRouteMfa(actor,{method:'GET',kind:'store',section:'ledger'});
  const access=adminRequired(memberRequired(await findMembership(db,actor,storeId)));
  enforceAdminMfa(actor,access.role);
  requireCondition(!access.profile_id,403,'forbidden','店舗管理者の権限が必要です。');
  if(['ticket','line','payment','deposit','completed-ticket'].includes(query?.kind)){
    const marker=await resultRow(db,`SELECT c.payload FROM np_stores s JOIN np_store_access m ON m.store_id=s.id AND m.uid=? AND m.role='admin'
      JOIN np_state_chunks c ON c.store_id=s.id AND c.position=0 WHERE s.id=?`,actor.uid,storeId);
    const entry=nativeTicketEntryFromManifest(marker?.payload);
    if(entry){
      requireCondition(query.revision===access.revision,409,'revision-conflict','最新の保存番号を指定してください。');
      const page=await (query.kind==='completed-ticket'?readCompletedTicketPage:readNativeTicketPage)(db,actor,storeId,{role:'admin',revision:access.revision,profileId:null,deepRelationsMode:['NP-POS-SECTIONS-VH\n','NP-POS-SECTIONS-VI\n','NP-POS-SECTIONS-VJ\n'].some(prefix=>marker.payload.startsWith(prefix))},entry,query);
      return {...page,rows:page.rows.map(row=>{
        const header=['ticket','completed-ticket'].includes(query.kind);const section=header?'tickets':'@np-v5/ticket/'+JSON.stringify([row.ticketId,{line:'lines',payment:'payments',deposit:'deposits'}[query.kind]]);
        return {cursor:row.cursor,record:operationalRecord(section,row.ordinal,row.headerPayload??(header?'!'+JSON.stringify([row.value,[]]):JSON.stringify(row.value)),true)};
      })};
    }
  }
  if(['shift','cast-daily-attendance'].includes(query?.kind)){
    const marker=await resultRow(db,`SELECT c.payload FROM np_stores s JOIN np_store_access m ON m.store_id=s.id AND m.uid=? AND m.role='admin'
      JOIN np_state_chunks c ON c.store_id=s.id AND c.position=0 WHERE s.id=?`,actor.uid,storeId);
    const entries=scheduleEntriesFromManifest(marker?.payload);
    if(entries){
      requireCondition(Number.isSafeInteger(query.revision)&&query.revision>0,400,'work-schedule-query','保存番号を確認してください。');
      requireCondition(query.revision===access.revision,409,'revision-conflict','最新の保存番号を指定してください。');
      await verifyScheduleCoverage(db,storeId,access.revision,entries);
      const page=await readSchedulePage(db,actor,storeId,{role:'admin',revision:access.revision,profileId:null},query);
      return {...page,rows:page.rows.map(row=>({cursor:row.cursor,record:operationalRecord(row.section,row.ordinal,JSON.stringify(row.value),true)}))};
    }
  }
  const page=await readRelationalPage(db,actor,storeId,query);
  for(const item of page.rows)requireCondition(JSON.stringify(operationalRecord(item.record[0],item.record[1],item.record.at(-1),true,query.kind==='partial-refund',query.kind==='settlement-cancellation'))===JSON.stringify(item.record),503,'operational-relations-incomplete','業務レコードの関連情報が一致しません。');
  return page;
}

// A guest capability is independent of Firebase membership. Never expose stored state
// through this entry point; only a projection of this one live visit is returned.
export async function guestOrderAccess(db,storeId,sessionId,token,{input,now=Date.now()}={}){
  const denied=()=>new ApiError(403,'guest-link-invalid','注文リンクが無効です。スタッフにお声がけください。');
  if(!guestSessionIdPattern.test(sessionId??'')||!guestTokenPattern.test(token??''))throw denied();
  const hash=await hashGuestToken(token);
  const access=await resultRow(db,'SELECT session_id FROM np_guest_order_tokens WHERE store_id=? AND session_id=? AND token_hash=? AND expires_at>?',storeId,sessionId,hash,now);
  if(!access)throw denied();
  const actor={uid:'guest-session:'+sessionId};
  await consumeRequestLimit(db,actor,input===undefined?'GET':'POST',{now,readLimit:60,writeLimit:15});
  const read=async()=>{
    const columns=`a.revision,a.archive_source_revision,a.archive_revision,a.ledger_source_revision,a.ledger_revision,a.ledger_format,a.ledger_omitted_days,${inventoryColumns}`;
    const rows=await readRows(db,`WITH access AS (
      SELECT s.id,s.revision,h.source_revision AS archive_source_revision,h.archive_revision,l.source_revision AS ledger_source_revision,l.ledger_revision,
        l.format_version AS ledger_format,l.omitted_days AS ledger_omitted_days,${inventoryMetadata} FROM np_stores s JOIN np_guest_order_tokens t ON t.store_id=s.id
      LEFT JOIN np_archive_projection h ON h.store_id=s.id LEFT JOIN np_closed_ledger_projection l ON l.store_id=s.id LEFT JOIN np_inventory_projection i ON i.store_id=s.id
      WHERE s.id=? AND t.session_id=? AND t.token_hash=? AND t.expires_at>?
    ) SELECT ${columns},NULL AS section,c.position,c.payload,NULL AS row_kind FROM access a
      LEFT JOIN np_state_chunks c ON c.store_id=a.id
      UNION ALL SELECT ${columns},c.section,c.position,c.payload,NULL AS row_kind FROM access a
      JOIN np_state_sections c ON c.store_id=a.id ${normalizedHistoryReadSql(columns)} ${auxiliaryStateReadSql(columns)} ORDER BY section,position`,storeId,sessionId,hash,now);
    if(!rows.length||!rows[0].revision)throw denied();
    const revision=rows[0].revision,entries=scheduleEntriesFromManifest(rows.find(row=>row.row_kind==null&&row.section===null&&row.position===0)?.payload);
    requireCondition(scheduleBytes(entries)<scheduleOmissionThreshold,413,'history-full-state-unavailable','大容量店舗のゲスト注文はスタッフにお声がけください。');
    const scheduleRows=entries?await readScheduleSnapshotRows(db,null,storeId,{revision},entries):[];
    const ticketEntry=nativeTicketEntryFromManifest(rows.find(row=>row.row_kind==null&&row.section===null&&row.position===0)?.payload);
    requireCondition(!ticketEntry||ticketEntry.bytes<closedTicketOmissionThreshold,413,'history-full-state-unavailable','大容量店舗のゲスト注文はスタッフにお声がけください。');
    const ticketRows=ticketEntry?await readNativeTicketRows(db,null,storeId,{revision},ticketEntry):[];
    const stored=storedState(rows,revision,{scheduleRows,ticketRows});
    if(!stored)throw denied();
    let view;
    try {view=guestPublicView(stored.state,sessionId,now);}catch {throw denied();}
    return {...stored,revision,view};
  };
  for(let attempt=0;attempt<4;attempt++){
    const current=await read();
    if(input===undefined)return current.view;
    let submission;
    try{submission=submitGuestOrder(current.state,sessionId,input,now);}
    catch(error){throw new ApiError(422,'guest-order-rejected',error.message);}
    if(submission.replayed)return current.view;
    const next=submission.state;
    const request=next.guestOrders.requests.find(row=>row.id===submission.requestId);
    const operationId='guest-'+sessionId+'-'+request.id;
    const fingerprint=await getFingerprint('guest-order',input);
    const revision=current.revision+1;
    const conditionArgs=[storeId,operationId,actor.uid,revision,current.revision];
    const storage=encodeStoreSections(next,{previousStorage:current.storage});
    const event={id:operationId,at:now,actor:{id:actor.uid,label:'ゲスト注文',role:'guest'},action:'submitGuestOrder',businessDate:request.date,
      target:{kind:'ticket',id:request.ticketId,label:'QR注文依頼'},before:null,after:request,reason:'ゲストから注文依頼'};
    const results=await db.batch([
      prepared(db,`INSERT INTO np_operations(store_id,operation_id,actor_uid,operation,fingerprint,revision,recorded_at)
        SELECT s.id,?,?,?,?,?,? FROM np_stores s JOIN np_guest_order_tokens t ON t.store_id=s.id
        WHERE s.id=? AND s.revision=? AND t.session_id=? AND t.token_hash=? AND t.expires_at>?
        ON CONFLICT DO NOTHING`,operationId,actor.uid,'submitGuestOrder',fingerprint,revision,now,storeId,current.revision,sessionId,hash,now),
      prepared(db,`INSERT INTO np_audit_events(store_id,operation_id,revision,payload) SELECT ?,?,?,? WHERE ${currentOperation}`,
        storeId,operationId,revision,JSON.stringify(event),...conditionArgs),
      ...writeSnapshot(db,storeId,next,storage,current.storage,revision,conditionArgs,current.state),
    ]);
    if(results[0]?.meta?.changes)return guestPublicView(next,sessionId,now);
  }
  throw new ApiError(409,'revision-conflict','更新が重なりました。同じ注文を再送してください。');
}
export async function pruneGuestOrderTokens(db,now=Date.now()){
  await prepared(db,`DELETE FROM np_guest_order_tokens WHERE rowid IN (SELECT rowid FROM np_guest_order_tokens WHERE expires_at<=? ORDER BY expires_at LIMIT 500)`,now).all();
}
