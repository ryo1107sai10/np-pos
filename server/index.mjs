import {readRelationalExportManifest,readRelationalExportPage} from './relational-export.mjs';
import {readClosedPeriod} from './closed-period.mjs';
import {readInventoryLedger,readInventoryRangeSummary} from './inventory-ledger.mjs';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { guestOrderAccess,pruneGuestOrderTokens,applyCommand, compactClosedHistory, compactCustomerMedia, compactStateEntities, compactInventoryLedger, compactOperationalLedger, compactOperationalRelations, compactAttendanceLedger, compactWorkSchedule, compactNativeTickets, compactActiveTicketScope, compactTargetedTicketScope, compactProfileRules, compactConfigRuleScope, compactMasterIntegrity, compactDeepRelations, compactPrintLedger, compactStreamedArchive, readBookingHistory, readPrintHistory, readStoreConfig, readConfigRule, readCatalogMaster, readOperationalRecords, inspectClosedHistory, changeMember, createStore, getStoreOverview, inviteMember, listArchiveHistory,listClosedLedger,readScopedPayrollRange,readScopedCastPayrollMonth,readScopedStaffPayrollMonth,readScopedAccountingRange,listAudit, listMembers, listStores, migrateState, readState, readScopedCustomerProfile, readSettlementFacts, restoreGroupStoreMember, revokeInvite, runScheduledAutoExtensions } from './database.mjs';
import { changeGroupMember, createStoreGroup, inviteGroupMember, listStoreGroups, renameStoreGroup, revokeGroupInvite, setGroupStore } from './store-groups.mjs';
import { maxStoreSnapshotBytes } from './state-storage.mjs';
import { listSecurityEvents } from './security-events.mjs';
import { consumeRequestLimit,ownerStoreLimit,pruneRequestLimits,requestLimitOptions } from './request-limits.mjs';
import { requireActiveFirebaseSession } from './session-status.mjs';
import { actorWithVerifiedMfa,enforceRouteMfa,enforceAdminMfa } from './mfa-policy.mjs';
import { ApiError, isRecord, requireCondition } from './policy.mjs';
import { answerGuideTopic, getGuideAccess } from './guide-assistant.mjs';
import { readBackupHealth, requireBackupMonitor } from './backup-health.mjs';
import { runDailyBackup } from './daily-backup.mjs';
import { openBackupVault } from './backup-vault.mjs';
import { mirrorSecurityEvents,readSecuritySealHealth } from './security-seals.mjs';
import { mirrorAuditVault } from './audit-integrity.mjs';
import { dispatchLineJobs, getLineSettings, primeLineReminders, queueLineTest, saveLineSettings } from './line-notifications.mjs';
import { beginLinePairing, confirmLinePairing, getLinePairing, processLineWebhook } from './line-pairing.mjs';
import {readRevisionEvents,revisionEventQuery} from './revision-events.mjs';
import {openRevisionStream,wantsRevisionStream} from './revision-stream.mjs';

const firebaseKeys = createRemoteJWKSet(new URL(
  'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com',
), { cacheMaxAge: 10 * 60_000, timeoutDuration: 4000 });
const defaultOrigin = 'https://ryo1107sai10.github.io';

function extraHeaders(request, env) {
  const origin = request.headers.get('origin');
  if (!origin) return {};
  let local = false;
  try {
    const url = new URL(origin);
    local = ['http:', 'https:'].includes(url.protocol) && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
      && url.origin === origin;
  } catch { /* An invalid Origin is not allowed. */ }
  const allowed = (env.ALLOWED_ORIGINS || defaultOrigin).split(',').map((item) => item.trim());
  requireCondition(local || allowed.includes(origin), 403, 'origin-forbidden', 'この場所からは接続できません。');
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
  };
}

export async function firebaseActor(request, env, {keys=firebaseKeys,activeSession=requireActiveFirebaseSession}={}) {
  const projectId = env.FIREBASE_PROJECT_ID;
  requireCondition(projectId, 503, 'not-configured', 'クラウド保存の準備ができていません。');
  const authorization = request.headers.get('Authorization') ?? '';
  const token = /^Bearer ([\w.-]+)$/i.exec(authorization)?.[1];
  requireCondition(token && token.length <= 8192, 401, 'unauthenticated', 'ログインしてください。');
  let verified;
  try {
    verified = await jwtVerify(token, keys, {
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
      algorithms: ['RS256'],
      requiredClaims: ['aud', 'iss', 'sub', 'iat', 'exp', 'auth_time'],
      clockTolerance: 5,
    });
  } catch {
    throw new ApiError(401, 'invalid-token', 'ログインの有効期限が切れました。もう一度ログインしてください。');
  }
  const { payload, protectedHeader } = verified;
  const now = Date.now() / 1000 + 5;
  requireCondition(typeof protectedHeader.kid === 'string' && protectedHeader.kid.length > 0
    && payload.aud === projectId && typeof payload.sub === 'string' && payload.sub.length > 0 && payload.sub.length <= 128
    && Number.isFinite(payload.iat) && payload.iat <= now
    && Number.isFinite(payload.auth_time) && payload.auth_time <= now,
  401, 'invalid-token', 'ログイン情報を確認できません。');
  requireCondition(payload.email_verified === true && typeof payload.email === 'string' && payload.email.length <= 254,
    403, 'email-unverified', 'メールアドレスの確認を済ませてからログインしてください。');
  await activeSession(token,payload,env);
  return actorWithVerifiedMfa({ uid: payload.sub, email: payload.email.trim().toLowerCase() },payload,env);
}

async function jsonBody(request, limit = 512 * 1024) {
  requireCondition(request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() === 'application/json',
    415, 'unsupported-content-type', '入力形式を確認してください。');
  const length = Number(request.headers.get('content-length'));
  const size = () => new ApiError(413, 'body-size', '入力データが大きすぎます。');
  if (length > limit) throw size();
  const reader = request.body?.getReader();
  if (!reader) throw new ApiError(400, 'invalid-body', '入力内容を確認してください。');
  const decoder = new TextDecoder();
  let body = '';
  let bytes = 0;
  while (true) {
    const result = await reader.read();
    if (result.done) break;
    bytes += result.value.byteLength;
    if (bytes > limit) {
      await reader.cancel();
      throw size();
    }
    body += decoder.decode(result.value, { stream: true });
  }
  body += decoder.decode();
  try {
    const data = JSON.parse(body);
    if (!isRecord(data)) throw new Error();
    return data;
  } catch {
    throw new ApiError(400, 'invalid-body', '入力内容を確認してください。');
  }
}

function sinceRevision(search) {
  const value = search.get('since');
  if (value === null || value === '') return null;
  requireCondition(/^\d+$/.test(value) && Number.isSafeInteger(Number(value)),
    400, 'invalid-revision', '保存番号が無効です。');
  return Number(value);
}

function auditPage(search) {
  const before = search.get('before');
  const limit = search.get('limit');
  const ticketId = search.get('ticketId');
  requireCondition(before === null || /^\d+$/.test(before), 400, 'invalid-audit-cursor', '監査ログの表示位置を確認してください。');
  requireCondition(limit === null || /^\d+$/.test(limit), 400, 'invalid-audit-limit', '監査ログの表示件数を確認してください。');
  requireCondition(ticketId === null || /^[a-zA-Z0-9_.:-]{1,128}$/.test(ticketId),
    400,'invalid-audit-target','伝票の操作履歴を確認してください。');
  return { before: before === null ? undefined : Number(before), limit: limit === null ? undefined : Number(limit),
    ticketId, registerDate:search.get('registerDate'), date:search.get('date'),
    actorQuery:search.get('actorQuery'),actionQuery:search.get('actionQuery') };
}

function securityPage(search) {
  return {before:search.get('before'),limit:search.has('limit')?Number(search.get('limit')):50};
}

function archiveQuery(search,date){
  const number=key=>{
    if(!search.has(key))return undefined;
    const value=search.get(key);
    requireCondition(/^\d+$/.test(value)&&Number.isSafeInteger(Number(value)),400,'invalid-archive-query','履歴の表示位置を確認してください。');
    return Number(value);
  };
  return {date:date??null,before:search.get('before'),start:search.get('start'),end:search.get('end'),
    limit:number('limit'),after:number('after'),revision:number('revision')};
}

function ledgerQuery(search,date){
  const number=key=>{
    if(!search.has(key))return undefined;
    const value=search.get(key);
    requireCondition(/^\d+$/.test(value)&&Number.isSafeInteger(Number(value)),400,'invalid-ledger-query','締め済み伝票の取得条件を確認してください。');
    return Number(value);
  };
  return {date,kind:search.get('kind')??undefined,record:number('record'),after:number('after'),limit:number('limit'),revision:number('revision')};
}

function validPathId(value) {
  try {
    const id = decodeURIComponent(value);
    return typeof id === 'string' && id.length <= 128 && /^[a-zA-Z0-9_.:-]+$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

async function routeGroups(request, db, actor, [, rawGroup, section, rawId], auditVault) {
  const method = request.method;
  const groupId = rawGroup && validPathId(rawGroup);
  const id = rawId && validPathId(rawId);
  requireCondition((!rawGroup || groupId) && (!rawId || id), 404, 'not-found', 'ページが見つかりません。');
  if (!groupId) {
    if (method === 'GET') return listStoreGroups(db, actor);
    if (method === 'POST') return createStoreGroup(db, actor, (await jsonBody(request)).name);
  }
  if (section === 'security-audit' && groupId && !id && method === 'GET') return listSecurityEvents(db,actor,'group',groupId,securityPage(new URL(request.url).searchParams),auditVault);
  if (groupId && !section && method === 'PATCH') {
    const { name } = await jsonBody(request);
    return renameStoreGroup(db, actor, groupId, name);
  }
  if (section === 'stores' && id && (method === 'PUT' || method === 'DELETE')) {
    return setGroupStore(db, actor, groupId, id, method === 'PUT');
  }
  if (section === 'members' && !id && method === 'POST') {
    const { email, role } = await jsonBody(request);
    return inviteGroupMember(db, actor, groupId, email, role);
  }
  if (section === 'members' && id && method === 'PATCH') {
    const { role } = await jsonBody(request);
    requireCondition(typeof role === 'string', 400, 'invalid-role', 'グループ権限を選択してください。');
    return changeGroupMember(db, actor, groupId, id, role);
  }
  if (section === 'members' && id && method === 'DELETE') return changeGroupMember(db, actor, groupId, id);
  if (section === 'invites' && id && method === 'DELETE') return revokeGroupInvite(db, actor, groupId, id);
  throw new ApiError(404, 'not-found', 'ページが見つかりません。');
}

async function route(request, env, url) {
  const method = request.method;
  if (method === 'GET' && url.pathname === '/api/health') {
    const row = await env.DB.prepare('SELECT 1 AS ready').first();
    return { ok: row?.ready === 1 };
  }
  if (method === 'POST' && url.pathname === '/api/line/webhook') {
    const db = env.DB.withSession?.('first-primary') ?? env.DB;
    return processLineWebhook(db,env,request);
  }
  const guestMatch=/^\/api\/guest-orders\/([^/]+)\/([^/]+)$/.exec(url.pathname);
  if(guestMatch&&['GET','POST'].includes(method)){
    const db=env.DB.withSession?.('first-primary')??env.DB;
    const storeId=validPathId(guestMatch[1]),sessionId=validPathId(guestMatch[2]);
    const token=/^Bearer ([a-f0-9]{64})$/.exec(request.headers.get('Authorization')??'')?.[1];
    requireCondition(storeId&&sessionId&&token,403,'guest-link-invalid','注文リンクが無効です。スタッフにお声がけください。');
    return guestOrderAccess(db,storeId,sessionId,token,method==='POST'?{input:await jsonBody(request,8192)}:{});
  }
  const overview = method === 'GET' && url.pathname === '/api/stores/overview';
  const groupMatch = /^\/api\/groups(?:\/([^/]+)(?:\/(stores|members|invites|security-audit)(?:\/([^/]+))?)?)?$/.exec(url.pathname);
  const match = /^\/api\/stores(?:\/([^/]+)\/(state|events|commands|migrate|members|invites|audit|archive|ledger|inventory-ledger|security-audit|guide|line-notifications|settlement-facts|customer-profile)(?:\/([^/]+))?)?$/.exec(url.pathname);
  if (!overview && !match && !groupMatch) throw new ApiError(404, 'not-found', 'ページが見つかりません。');
  const actor = await firebaseActor(request, env);
  const db = env.DB.withSession?.('first-primary') ?? env.DB;
  await consumeRequestLimit(db,actor,method,requestLimitOptions(env));
  const securityVault={binding:env.NP_POS_BACKUP_VAULT,secret:env.NP_POS_SECURITY_AUDIT_KEY??env.NP_POS_AUDIT_KEY??env.NP_POS_BACKUP_KEY};
  if (groupMatch) {
    enforceRouteMfa(actor,{method,kind:'group',groupId:groupMatch[1],section:groupMatch[2]});
    const result=await routeGroups(request, db, actor, groupMatch,securityVault);
    if(result?.groups?.some(group=>group.role==='owner')||result?.attachable?.length)enforceAdminMfa(actor,'owner');
    return result;
  }
  if (overview) {enforceRouteMfa(actor,{method,kind:'overview'});return getStoreOverview(db,actor,{month:url.searchParams.get('month')});}
  const [, rawStore, section, rawId] = match;
  if (!section) {
    enforceRouteMfa(actor,{method,kind:'stores'});
    if (method === 'GET') return listStores(db, actor);
    if (method === 'POST') return createStore(db, actor, (await jsonBody(request)).name,{maxOwned:ownerStoreLimit(env)});
  }
  const storeId = rawStore && validPathId(rawStore);
  const id = rawId && validPathId(rawId);
  requireCondition(storeId && (!rawId || id), 404, 'not-found', 'ページが見つかりません。');
  enforceRouteMfa(actor,{method,kind:'store',section});
  if (section === 'guide' && !id && ['GET','POST'].includes(method)) {
    const access = await getGuideAccess(db,env,actor,storeId);
    if (method === 'GET') return {enabled:access.enabled};
    return answerGuideTopic(db,env,storeId,access,(await jsonBody(request,1024)).topic);
  }
  if (section === 'line-notifications') {
    if (method === 'GET' && !id) return getLineSettings(db,env,actor,storeId);
    if (id === 'pairing') {
      if (method === 'GET') return getLinePairing(db,env,actor,storeId);
      if (method === 'POST') return beginLinePairing(db,env,actor,storeId);
      if (method === 'PATCH') {
        await confirmLinePairing(db,env,actor,storeId,await jsonBody(request,1024));
        return getLineSettings(db,env,actor,storeId);
      }
    }
    if (method === 'PATCH' && !id) {
      const settings = await saveLineSettings(db,env,actor,storeId,await jsonBody(request,1024));
      if (settings.enabled && settings.extension) {
        try { await primeLineReminders(db,storeId,await readState(db,actor,storeId)); }
        catch (error) { console.error(JSON.stringify({event:'line_reminder_initialization_failed',name:error.name})); }
      }
      return settings;
    }
    if (method === 'POST' && id === 'test') return queueLineTest(db,env,actor,storeId);
  }
  if (section === 'settlement-facts' && method === 'GET' && !id) return readSettlementFacts(db,actor,storeId,{start:url.searchParams.get('start'),end:url.searchParams.get('end')});
  if(section==='customer-profile'&&method==='GET'&&!id)return readScopedCustomerProfile(db,actor,storeId,url.searchParams.get('customer'),sinceRevision(new URLSearchParams({since:url.searchParams.get('revision')??''})));
  if (section === 'archive' && method === 'GET') return listArchiveHistory(db,actor,storeId,archiveQuery(url.searchParams,id));
  if(section==='inventory-ledger'&&method==='GET'&&id==='summary'){
    const q=url.searchParams,rev=q.has('revision')&&/^\d+$/.test(q.get('revision'))?Number(q.get('revision')):NaN;
    return readInventoryRangeSummary(db,actor,storeId,{stockId:q.get('stock'),start:q.get('start'),end:q.get('end')},rev);
  }
  if(section==='inventory-ledger'&&method==='GET'&&!id){
    const q=url.searchParams,number=key=>q.has(key)&&/^\d+$/.test(q.get(key))?Number(q.get(key)):q.has(key)?NaN:undefined;
    return readInventoryLedger(db,actor,storeId,{stockId:q.get('stock'),start:q.get('start'),end:q.get('end'),before:number('before')??null,revision:number('revision')??null,limit:number('limit')??30});
  }
  if(section==='ledger'&&method==='GET'&&id==='operational-records'){
    const q=url.searchParams,number=(key,fallback)=>q.has(key)&&/^\d+$/.test(q.get(key))?Number(q.get(key)):q.has(key)?NaN:fallback;
    return readOperationalRecords(db,actor,storeId,{kind:q.get('kind'),id:q.get('record'),parent:q.get('ticket'),person:q.get('person'),start:q.get('start'),end:q.get('end'),after:number('after',null),revision:number('revision',NaN),limit:number('limit',20)});
  }
  if(section==='ledger'&&method==='GET'&&id==='accounting-range'){
    const q=url.searchParams,rev=q.has('revision')&&/^\d+$/.test(q.get('revision'))?Number(q.get('revision')):NaN;
    return readScopedAccountingRange(db,actor,storeId,{start:q.get('start'),end:q.get('end'),format:q.get('format')},rev);
  }
  if(section==='ledger'&&method==='GET'&&id==='staff-payroll-month'){
    const q=url.searchParams;return readScopedStaffPayrollMonth(db,actor,storeId,{month:q.get('month'),personId:q.get('person')});
  }
  if(section==='ledger'&&method==='GET'&&id==='cast-payroll-month'){
    const q=url.searchParams;return readScopedCastPayrollMonth(db,actor,storeId,{month:q.get('month'),castId:q.get('cast')});
  }
  if(section==='ledger'&&method==='GET'&&id==='payroll-range'){
    const q=url.searchParams;return readScopedPayrollRange(db,actor,storeId,{start:q.get('start'),end:q.get('end'),kind:q.get('kind')??'all'});
  }
  if(section==='ledger'&&method==='GET'&&id==='period'){
    const q=url.searchParams;return readClosedPeriod(db,actor,storeId,{start:q.get('start'),end:q.get('end'),revision:ledgerQuery(q,id).revision??null});
  }
  if(section==='ledger'&&method==='GET'&&id)return listClosedLedger(db,actor,storeId,ledgerQuery(url.searchParams,id));
  if(section==='ledger'&&method==='GET'&&!id)return inspectClosedHistory(db,actor,storeId);
  if(section==='ledger'&&method==='POST'&&id==='entities')return compactStateEntities(db,actor,storeId,await jsonBody(request,2048));
  if(section==='ledger'&&method==='GET'&&id==='config-rule')return readConfigRule(db,actor,storeId,{section:url.searchParams.get('section'),recordId:url.searchParams.get('record'),versionId:url.searchParams.get('version'),effectiveDate:url.searchParams.get('effectiveDate'),page:url.searchParams.get('page')==='1',start:url.searchParams.get('start'),end:url.searchParams.get('end'),before:url.searchParams.has('before')?Number(url.searchParams.get('before')):null,revision:Number(url.searchParams.get('revision'))});
  if(section==='ledger'&&method==='GET'&&id==='master-record')return readCatalogMaster(db,actor,storeId,{section:url.searchParams.get('section'),recordId:url.searchParams.get('record'),revision:Number(url.searchParams.get('revision'))});
  if(section==='ledger'&&method==='GET'&&id==='export-manifest')return readRelationalExportManifest(db,actor,storeId,{revision:Number(url.searchParams.get('revision'))});
  if(section==='ledger'&&method==='GET'&&id==='export-page')return readRelationalExportPage(db,actor,storeId,{revision:Number(url.searchParams.get('revision')),table:url.searchParams.get('table'),after:url.searchParams.get('after'),limit:Number(url.searchParams.get('limit')??500)});
  if(section==='ledger'&&method==='POST'&&id==='streamed-archive')return compactStreamedArchive(db,actor,storeId,await jsonBody(request,2048));
  if(section==='ledger'&&method==='POST'&&id==='print-ledger')return compactPrintLedger(db,actor,storeId,await jsonBody(request,2048));
  if(section==='ledger'&&method==='GET'&&id==='booking-history'){const q=url.searchParams;return readBookingHistory(db,actor,storeId,{revision:Number(q.get('revision')),date:q.get('date'),after:q.has('after')?Number(q.get('after')):null,limit:Number(q.get('limit')??30)});}
  if(section==='ledger'&&method==='GET'&&id==='print-history'){
    const q=url.searchParams;return readPrintHistory(db,actor,storeId,{revision:Number(q.get('revision')),date:q.get('date'),status:q.get('status')??'all',after:Number(q.get('after')??0),limit:Number(q.get('limit')??30),latest:q.get('latest')==='1',ticketId:q.get('ticketId'),kind:q.get('kind'),version:q.get('version'),personIndex:Number(q.get('personIndex')??-1)});
  }
  if(section==='ledger'&&method==='POST'&&id==='deep-relations')return compactDeepRelations(db,actor,storeId,await jsonBody(request,2048));
  if(section==='ledger'&&method==='POST'&&id==='master-integrity')return compactMasterIntegrity(db,actor,storeId,await jsonBody(request,2048));
  if(section==='ledger'&&method==='GET'&&id==='store-config')return readStoreConfig(db,actor,storeId,{section:url.searchParams.get('section'),field:url.searchParams.get('field'),revision:Number(url.searchParams.get('revision'))});
  if(section==='ledger'&&method==='POST'&&id==='config-rule-scope')return compactConfigRuleScope(db,actor,storeId,await jsonBody(request,2048));
  if(section==='ledger'&&method==='POST'&&id==='profile-rules')return compactProfileRules(db,actor,storeId,await jsonBody(request,2048));
  if(section==='ledger'&&method==='POST'&&id==='targeted-tickets')return compactTargetedTicketScope(db,actor,storeId,await jsonBody(request,2048));
  if(section==='ledger'&&method==='POST'&&id==='active-tickets')return compactActiveTicketScope(db,actor,storeId,await jsonBody(request,2048));
  if(section==='ledger'&&method==='POST'&&id==='tickets')return compactNativeTickets(db,actor,storeId,await jsonBody(request,2048));
  if(section==='ledger'&&method==='POST'&&id==='schedule')return compactWorkSchedule(db,actor,storeId,await jsonBody(request,2048));
  if(section==='ledger'&&method==='POST'&&id==='attendance')return compactAttendanceLedger(db,actor,storeId,await jsonBody(request,2048));
  if(section==='ledger'&&method==='POST'&&id==='relations')return compactOperationalRelations(db,actor,storeId,await jsonBody(request,2048));
  if(section==='ledger'&&method==='POST'&&id==='operational')return compactOperationalLedger(db,actor,storeId,await jsonBody(request,2048));
  if(section==='ledger'&&method==='POST'&&id==='inventory')return compactInventoryLedger(db,actor,storeId,await jsonBody(request,2048));
  if(section==='ledger'&&method==='POST'&&id==='media')return compactCustomerMedia(db,actor,storeId,await jsonBody(request,2048));
  if(section==='ledger'&&method==='POST'&&!id)return compactClosedHistory(db,actor,storeId,await jsonBody(request,2048));
  if(section==='events'&&method==='GET'&&!id){
    const query=revisionEventQuery(url.searchParams);
    return wantsRevisionStream(request)?openRevisionStream(env.DB,actor,storeId,query,{signal:request.signal})
      :readRevisionEvents(env.DB,actor,storeId,query,{signal:request.signal});
  }
  if (section === 'state' && method === 'GET' && !id) return readState(db, actor, storeId, sinceRevision(url.searchParams),{liveScope:url.searchParams.get('liveScope')==='1',focusTicketId:url.searchParams.get('focusTicket'),liveOrderPatch:url.searchParams.get('liveOrderPatch')==='1',liveVisitDelta:url.searchParams.get('liveVisitDelta')==='1',historyRevision:sinceRevision(new URLSearchParams({since:url.searchParams.get('historyRevision')??''}))});
  if (section === 'security-audit' && method === 'GET' && !id) return listSecurityEvents(db,actor,'store',storeId,securityPage(url.searchParams),securityVault);
  if (section === 'audit' && method === 'GET' && !id) return listAudit(db, actor, storeId, auditPage(url.searchParams),{
    binding:env.NP_POS_BACKUP_VAULT,secret:env.NP_POS_AUDIT_KEY ?? env.NP_POS_BACKUP_KEY,
  });
  if (section === 'commands' && method === 'POST' && !id) {
    const body=await jsonBody(request);
    enforceRouteMfa(actor,{method,kind:'store',section,command:body.command??{}});
    return applyCommand(db,actor,storeId,body);
  }
  if (section === 'migrate' && method === 'POST' && !id) return migrateState(db, actor, storeId, await jsonBody(request, maxStoreSnapshotBytes + 256 * 1024));
  if (section === 'members' && !id) {
    if (method === 'GET') return listMembers(db, actor, storeId);
    if (method === 'POST') {
      const { email, role } = await jsonBody(request);
      return inviteMember(db, actor, storeId, email, role);
    }
  }
  if (section === 'members' && id) {
    if (method === 'DELETE') return changeMember(db, actor, storeId, id);
    if (method === 'PUT') return restoreGroupStoreMember(db, actor, storeId, id);
    if (method === 'PATCH') {
      const { role } = await jsonBody(request);
      requireCondition(typeof role === 'string', 400, 'invalid-role', '権限を選択してください。');
      return changeMember(db, actor, storeId, id, role);
    }
  }
  if (section === 'invites' && method === 'DELETE' && id) return revokeInvite(db, actor, storeId, id);
  throw new ApiError(404, 'not-found', 'ページが見つかりません。');
}

export default {
  async scheduled(_controller,env) {
    const db = env.DB.withSession?.('first-primary') ?? env.DB;
    const backupEnv = env.NP_POS_BACKUP_VAULT && !env.NP_POS_BACKUPS
      ? {...env,NP_POS_BACKUPS:openBackupVault(env.NP_POS_BACKUP_VAULT)} : env;
    const [line,backup,extensions,audit,securityAudit,limits,guestTokens] = await Promise.allSettled([
      dispatchLineJobs(db,env),runDailyBackup(backupEnv),runScheduledAutoExtensions(db),
      mirrorAuditVault(db,env.NP_POS_BACKUP_VAULT,env.NP_POS_AUDIT_KEY ?? env.NP_POS_BACKUP_KEY),
      mirrorSecurityEvents(db,env.NP_POS_BACKUP_VAULT,env.NP_POS_SECURITY_AUDIT_KEY??env.NP_POS_AUDIT_KEY??env.NP_POS_BACKUP_KEY),
      pruneRequestLimits(db),pruneGuestOrderTokens(db),
    ]);
    if (backup.status === 'rejected') console.error(JSON.stringify({event:'daily_backup_failed',name:backup.reason?.name ?? 'Error'}));
    if (extensions.status === 'rejected') console.error(JSON.stringify({event:'scheduled_auto_extensions_failed',name:extensions.reason?.name ?? 'Error'}));
    if (audit.status === 'rejected') console.error(JSON.stringify({event:'audit_vault_seal_failed',name:audit.reason?.name ?? 'Error'}));
    if (securityAudit.status==='rejected') console.error(JSON.stringify({event:'security_event_seal_failed',name:securityAudit.reason?.name??'Error'}));
    if(guestTokens.status==='rejected')console.error(JSON.stringify({event:'guest_order_token_cleanup_failed',name:guestTokens.reason?.name??'Error'}));
    if (limits.status==='rejected') console.error(JSON.stringify({event:'request_limits_cleanup_failed',name:limits.reason?.name??'Error'}));
    if (line.status === 'rejected') throw line.reason;
    if (backup.status === 'rejected') throw backup.reason;
  },
  async fetch(request, env) {
    let headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
    try {
      const url = new URL(request.url);
      if(request.method==='GET'&&url.pathname==='/api/operations/security-audit-health'){
        await requireBackupMonitor(request,env);
        const db=env.DB.withSession?.('first-primary')??env.DB;
        const result=await readSecuritySealHealth(db,env.NP_POS_BACKUP_VAULT,env.NP_POS_SECURITY_AUDIT_KEY??env.NP_POS_AUDIT_KEY??env.NP_POS_BACKUP_KEY);
        return Response.json(result,{status:result.ok?200:503,headers});
      }
      if (request.method==='GET' && url.pathname==='/api/operations/backup-health') {
        await requireBackupMonitor(request,env);
        const result=await readBackupHealth(env);
        return Response.json(result,{status:result.ok?200:503,headers});
      }
      headers = { ...headers, ...extraHeaders(request, env) };
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
      const result=await route(request, env, url);
      if(result instanceof Response){
        const responseHeaders=new Headers(result.headers);
        for(const [key,value] of Object.entries(headers)){
          if(key==='Vary')responseHeaders.append(key,value);
          else if(key!=='Cache-Control'||!responseHeaders.has(key))responseHeaders.set(key,value);
        }
        return new Response(result.body,{status:result.status,headers:responseHeaders});
      }
      return Response.json(result, { headers });
    } catch (error) {
      if (error instanceof ApiError) {
        if(error.status===429)headers['Retry-After']='60';
        return Response.json({ error: { code: error.code, message: error.message } }, { status: error.status, headers });
      }
      console.error('NP POS API request failed', error.name, error.message);
      return Response.json({ error: { code: 'server-error', message: '保存先に接続できません。少し待ってもう一度お試しください。' } },
        { status: 500, headers });
    }
  },
};
