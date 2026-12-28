import {validInventorySummaryRange,verifyInventorySummary} from './inventory-range-summary.mjs';
import {validCastPayrollSelection,verifyScopedCastPayrollPreview} from './scoped-cast-payroll.mjs';
import {validAccountingRange,verifyScopedAccounting} from './scoped-accounting.mjs';
import { getNextAutoExtensionAt } from './auto-extension.mjs';
import { offlineCommands, offlineLimit, openOperationQueue, orderCanWait } from './offline-operations.mjs';
import { getCastDutyMode } from './cast-duty.mjs';
import { createOfflineWorkspace, offlineWorkspaceLifetime, openOfflineWorkspaceCache, restoreOfflineExtras, sealOfflineExtras, usableOfflineWorkspace, sealScopedOfflineWorkspace, restoreScopedOfflineWorkspace } from './offline-snapshot.mjs';
import { roleAllowsCommand } from './role-policy.mjs';
import { isConcurrentOrder, isConcurrentSettlement, orderConcurrencyWindow } from './order-concurrency.mjs';
import {isRevisionStream,readRevisionStream} from './revision-stream.mjs';
import {liveOrderBasis,mergeLiveOrderResponse,storageUsageModel,verifiedHistoryRevision} from './live-order-response.mjs';
import {aggregateClosedPeriod} from './closed-period.mjs';
import {verifyScopedPayrollRange,validPayrollRangeRequest} from './scoped-payroll-range.mjs';
import {verifiedLiveScope,scopedCommandAllowed} from './live-scope.mjs';
import {isCustomerPhoto} from './customers.mjs';

const authSDK = 'https://www.gstatic.com/firebasejs/13.3.0/';
const conflictMessage = '別の端末でデータが更新されました。最新の内容を確認し、操作をやり直してください。';
const lockedMessage = '送信結果を確認中の操作があります。同期状況を確認してください。';
const offlineOrderMessage = '同じ伝票や卓に送信待ちの操作があります。同期後に最新の内容を確認してください。';
const dutyOfflineMessage = '担当キャストの勤務状況を確認するため、接続が回復してから注文を確定してください。';
const historyReadOnlyMessage = '履歴の分割閲覧モードです。営業データの全体を取得できないため、送信待ち操作は保持し、確定は店舗管理者へ確認してください。';
const scopeQueueMessage = '営業限定モードで送信待ちの内容を照合できません。送信待ちと最新の伝票を確認してください。';
const coldOfflineUnavailable = 'この端末に利用できる店舗データがありません。オンラインで店舗を開き直してください。';
const workspaceRoles = new Set(['admin','manager','staff','cast','trainee']);
const invalidSessionCodes = new Set(['auth/user-token-expired','auth/invalid-user-token','auth/user-disabled','auth/user-not-found']);
const authMessages = {
  'auth/invalid-credential': 'メールアドレスまたはパスワードを確認してください。',
  'auth/wrong-password': 'メールアドレスまたはパスワードを確認してください。',
  'auth/user-not-found': 'メールアドレスまたはパスワードを確認してください。',
  'auth/email-already-in-use': 'このメールアドレスにはアカウントがあります。ログインしてください。',
  'auth/invalid-email': 'メールアドレスを確認してください。',
  'auth/weak-password': 'パスワードを6文字以上にしてください。',
  'auth/popup-closed-by-user': 'Googleログイン画面が閉じられました。',
  'auth/cancelled-popup-request': 'Googleログインをもう一度開いてください。',
  'auth/popup-blocked': 'ブラウザーのポップアップを許可するか、メールアドレスでログインしてください。',
  'auth/network-request-failed': '通信が切断されました。接続を確認してください。',
  'auth/too-many-requests': '時間をおいてからもう一度お試しください。',
  'auth/operation-not-allowed': 'この方法でのログインは現在利用できません。',
  'auth/invalid-verification-code': '認証アプリの確認コードを確認してください。',
  'auth/code-expired': '認証コードの有効期限が切れました。新しいコードを入力してください。',
  'auth/invalid-multi-factor-session': '本人確認の有効期限が切れました。最初からやり直してください。',
  'auth/multi-factor-info-not-found': '認証方法が変更されました。最初からやり直してください。',
  'auth/multi-factor-auth-required': '二段階認証が必要です。対応する公開設定または認証方法を確認してください。',
  'auth/requires-recent-login': '安全のため、もう一度本人確認を行ってください。',
};

export class CloudError extends Error {
  constructor(code, message, status = 0) {
    super(message);
    this.name = 'CloudError';
    this.code = code;
    this.status = status;
  }
}

async function loadFirebase() {
  const [app, auth] = await Promise.all([
    import(`${authSDK}firebase-app.js`),
    import(`${authSDK}firebase-auth.js`),
  ]);
  return { ...app, ...auth };
}

function networkAvailable() {
  return globalThis.navigator?.onLine !== false;
}

function authError(error) {
  return error instanceof CloudError
    ? error
    : new CloudError(error.code || 'auth-unavailable', authMessages[error.code] || 'ログインを確認できませんでした。時間をおいてお試しください。');
}

function transient(error) {
  return error.code === 'network-unavailable' || error.status >= 500 || error.status === 429;
}

function summaryUser(user) {
  if (!user) return null;
  return { uid: user.uid, email: user.email, displayName: user.displayName, emailVerified: user.emailVerified === true };
}

function endpointFor(apiBase) {
  if (!apiBase) return '';
  const base = new URL(apiBase, globalThis.location?.href).href.replace(/\/$/, '');
  return base.endsWith('/api') ? base : `${base}/api`;
}

export function createCloudClient({ firebase, apiBase, authEmulatorUrl, mfaEnabled=false } = {}, {
  onChange = () => {},
  pollMs = 6500,
  revisionWaitMs = 8000,
  firebaseLoader = loadFirebase,
  fetchImpl = globalThis.fetch,
  isOnline = networkAvailable,
  operationQueue = openOperationQueue(globalThis.indexedDB),
  offlineCache = openOfflineWorkspaceCache(globalThis.indexedDB),
  offlineAccessAllowed = () => false,
  offlineKeyFor = () => null,
  now = Date.now,
} = {}) {
  const endpoint = endpointFor(apiBase);
  const configured = Boolean(endpoint && firebase?.apiKey && firebase.projectId);
  const cacheKey = JSON.stringify([endpoint,firebase?.projectId]);
  let current = {
    status: configured ? 'idle' : 'unavailable', cloudConfigured: configured,
    user: null, userVerified: false, stores: [], store: null, state: null, revision: null, storage: null, historyRevision:null,historyReadOnly:false,liveScope:null,
    restricted: false, pending: 0, waiting: [], pendingVolatile: false, conflict: '', error: '',
    coldOffline: false, offlineSavedAt: null, offlineExpiresAt: null, scopedOfflineReady:false,
    mfaEnabled:mfaEnabled===true, mfaSupported:false, mfaEnrollmentSupported:false,
    mfaChallenge:null,mfaEnrollment:null,mfaFactorCount:0,mfaProviders:[],mfaRequirement:null,
  };
  let sdk;
  let auth;
  let startPromise;
  let detachAuth;
  let timer;
  let leaseTimer;
  let listening = false;
  let cacheWrites = Promise.resolve();
  let activeScope;
  let takingOrder = false;
  let writingQueue = false;
  let polling = false;
  let revisionWait;
  let ended = false;
  let workspaceLocked = false;
  let pendingMfa=null,mfaTimer,mfaEpoch=0;

  const patch = (next) => {
    if (Object.keys(next).every((key) => current[key] === next[key])) return;
    current = { ...current, ...next };
    onChange(current);
  };

  const totpSignInSupported=()=>current.mfaEnabled&&typeof sdk?.getMultiFactorResolver==='function'
    &&typeof sdk?.TotpMultiFactorGenerator?.assertionForSignIn==='function';
  const totpEnrollmentSupported=()=>totpSignInSupported()&&typeof sdk?.multiFactor==='function'
    &&typeof sdk?.TotpMultiFactorGenerator?.generateSecret==='function'&&typeof sdk?.TotpMultiFactorGenerator?.assertionForEnrollment==='function';
  function mfaFactors(user){
    try{return user&&current.mfaEnabled&&sdk?.multiFactor?sdk.multiFactor(user).enrolledFactors??[]:[];}catch{return null;}
  }
  function cancelMfa(mode){
    if(mode&&pendingMfa?.mode!==mode)return;
    ++mfaEpoch;clearTimeout(mfaTimer);
    if(pendingMfa?.busy)pendingMfa.cancelled=true;
    else pendingMfa=null;
    patch({mfaChallenge:null,mfaEnrollment:null});
  }
  function armMfa(session,view){
    pendingMfa=session;
    patch(session.mode==='enroll'?{mfaEnrollment:view,mfaChallenge:null}:{mfaChallenge:view,mfaEnrollment:null});
    clearTimeout(mfaTimer);
    mfaTimer=setTimeout(()=>{if(pendingMfa===session)cancelMfa(session.mode);},Math.max(0,session.expiresAt-now()));
    mfaTimer.unref?.();
  }
  function requireMfa(mode){
    const session=pendingMfa;
    if(!session||session.mode!==mode||session.cancelled||session.expiresAt<=now()){
      if(session?.mode===mode)cancelMfa(mode);
      throw new CloudError('mfa-expired','本人確認の有効期限が切れました。最初からやり直してください。');
    }
    if(session.busy)throw new CloudError('mfa-busy','確認中です。完了をお待ちください。');
    return session;
  }
  function beginMfaChallenge(error,mode,epoch,uid=null,hadAccount=false,startedAt=now()){
    if(error?.code!=='auth/multi-factor-auth-required')throw error;
    if(epoch!==mfaEpoch||ended)throw new CloudError('mfa-cancelled','本人確認を取り消しました。');
    if(!totpSignInSupported())throw new CloudError('mfa-unsupported','この公開設定では二段階認証を利用できません。管理者に確認してください。');
    const resolver=sdk.getMultiFactorResolver(auth,error),factorId=sdk.TotpMultiFactorGenerator.FACTOR_ID??'totp';
    const hints=resolver.hints.filter(hint=>hint.factorId===factorId&&typeof hint.uid==='string').map((hint,index)=>({id:hint.uid,label:String(hint.displayName||'認証アプリ '+(index+1)).slice(0,120)}));
    if(!hints.length)throw new CloudError('mfa-unsupported','登録済みの認証方法に対応していません。管理者に確認してください。');
    const expiresAt=now()+5*60_000;
    armMfa({mode,resolver,hints,uid,hadAccount,startedAt,expiresAt,busy:false,cancelled:false},{id:epoch,mode,hints,expiresAt});
    return null;
  }
  function validMfaCode(code,length=6){
    return typeof code==='string'&&code.length===length&&/^\d+$/.test(code);
  }
  // A fresh ID token alone is insufficient: Firebase auth_time must show a
  // new authentication event using TOTP. Backend checks the signed claims.
  async function completeStepUp(user,session){
    if(!user||user.uid!==session.uid||user.emailVerified!==true||auth.currentUser?.uid!==session.uid||workspaceLocked||ended)
      throw new CloudError('mfa-cancelled','本人確認のアカウントや端末状態が変更されました。');
    const result=await user.getIdTokenResult(true);
    const timestamp=Date.parse(result.authTime);
    if(result.signInSecondFactor!=='totp'||!Number.isFinite(timestamp)||timestamp<session.startedAt-10_000||timestamp>now()+5_000)
      throw new CloudError('mfa-not-recent','新しい二段階認証を確認できません。サインアウトして認証アプリで再ログインしてください。');
    if(session.cancelled||workspaceLocked||auth.currentUser?.uid!==session.uid||ended||pendingMfa!==session)
      throw new CloudError('mfa-cancelled','本人確認を取り消しました。');
  }
  async function resolveMfa(mode,{factorId,code}){
    const session=requireMfa(mode);
    if(!session.hints.some(hint=>hint.id===factorId)||!validMfaCode(code))
      throw new CloudError('mfa-invalid','認証方法と6桁のコードを確認してください。');
    if(mode==='stepup'&&workspaceLocked)throw new CloudError('mfa-cancelled','端末の画面ロックを解除してください。');
    if(mode==='device'&&!workspaceLocked)throw new CloudError('mfa-cancelled','画面ロックの本人確認をやり直してください。');
    session.busy=true;
    try{
      const assertion=sdk.TotpMultiFactorGenerator.assertionForSignIn(factorId,code);
      const result=await session.resolver.resolveSignIn(assertion);
      if(session.cancelled||session.expiresAt<=now()||ended||pendingMfa!==session){
        if(mode==='signin'||!session.hadAccount)await sdk.signOut(auth);
        throw new CloudError('mfa-cancelled','本人確認を取り消したか、有効期限が切れました。');
      }
      if(mode==='device'&&(result.user.uid!==session.uid||!result.user.emailVerified||!workspaceLocked)){
        if(!session.hadAccount)await sdk.signOut(auth);
        throw new CloudError('device-account-mismatch','画面ロックを設定したアカウントで本人確認してください。');
      }
      if(mode==='stepup'){
        try{await completeStepUp(result.user,session);}catch(error){session.busy=false;cancelMfa(mode);throw error;}
        patch({mfaRequirement:null});
      }
      session.busy=false;cancelMfa(mode);
      await handleAuth(result.user);
      return mode==='device'?result.user.uid:null;
    }catch(error){
      if(session.cancelled||session.expiresAt<=now()||['auth/invalid-multi-factor-session','auth/multi-factor-info-not-found','auth/session-expired','auth/invalid-session-info'].includes(error.code)){
        session.busy=false;cancelMfa(mode);
        if(!session.cancelled&&session.expiresAt<=now())throw new CloudError('mfa-expired','本人確認の有効期限が切れました。最初からやり直してください。');
      }
      throw authError(error);
    }finally{
      session.busy=false;
      if(session.cancelled&&pendingMfa===session)cancelMfa(mode);
    }
  }

  function clearStore() {
    stopRevisionWait();
    activeScope = undefined;
    clearTimeout(leaseTimer);
    patch({ store: null, state: null, revision: null, storage: null, historyRevision:null,historyReadOnly:false,liveScope:null,restricted: false, pending: 0, waiting: [], pendingVolatile: false, conflict: '',
      coldOffline:false, offlineSavedAt:null, offlineExpiresAt:null, scopedOfflineReady:false });
  }

  function writeOfflineCache(record) {
    cacheWrites = cacheWrites.catch(() => {}).then(() => offlineCache.write(cacheKey,record));
    return cacheWrites;
  }

  function clearOfflineSnapshot() {
    if (activeScope) activeScope.cachedAt = undefined;
    if(current.scopedOfflineReady)patch({scopedOfflineReady:false});
    return writeOfflineCache(null).catch(() => {});
  }

  async function saveOfflineSnapshot({force = false} = {}) {
    const scope = activeScope;
    if (scope && current.historyReadOnly) {await clearOfflineSnapshot();return false;}
    if (!scope || scope.cold || !isOnline() || current.userVerified !== true || !offlineAccessAllowed(scope.uid,scope.storeId)) return false;
    const savedAt = now();
    const key = offlineKeyFor(scope.uid);
    if(current.liveScope&&(!key||!current.liveScope.commands.includes('order'))){await clearOfflineSnapshot();return false;}
    if (!force && Boolean(key) === scope.cachedExtras && scope.cachedAt !== undefined && current.revision === scope.cachedRevision && current.store.role === scope.cachedRole
      && current.store.profileId === scope.cachedProfileId && Boolean(current.liveScope)===scope.cachedSplit && savedAt >= scope.cachedAt && savedAt - scope.cachedAt < 300_000) return true;
    try {
      const state = current.state;
      const record = createOfflineWorkspace({ uid:scope.uid, store:current.store, state, revision:current.revision, savedAt });
      if (!record) { await clearOfflineSnapshot(); return false; }
      const split=current.liveScope;
      const sealed=split?await sealScopedOfflineWorkspace(record,split,current.historyRevision,key):await sealOfflineExtras(record,state,key);
      if(!sealed){await clearOfflineSnapshot();return false;}
      if (scope !== activeScope || current.state !== state || workspaceLocked) return false;
      await writeOfflineCache(sealed);
      if(scope!==activeScope||current.state!==state||workspaceLocked)return false;
      scope.cachedAt = savedAt;
      scope.cachedRevision = record.revision;
      scope.cachedRole = record.store.role;
      scope.cachedProfileId = record.store.profileId;
      scope.cachedExtras = Boolean(key);
      scope.cachedSplit=Boolean(split);
      patch({scopedOfflineReady:Boolean(split)});
      return true;
    } catch { return false; }
  }

  function stillAuthorizedOffline(scope) {
    return scope?.cold && now() >= scope.savedAt && now() < scope.expiresAt && offlineAccessAllowed(scope.uid,scope.storeId);
  }

  function expireOfflineScope(scope) {
    if (scope !== activeScope || !scope?.cold || stillAuthorizedOffline(scope)) return;
    void clearOfflineSnapshot();
    clearStore();
    patch({ user:auth?.currentUser ? summaryUser(auth.currentUser) : null, error:coldOfflineUnavailable,
      status:'offline', userVerified:auth?.currentUser?.emailVerified === true });
  }

  function attachEvents() {
    if (listening) return;
    listening = true;
    globalThis.addEventListener?.('online', onConnectivity);
    globalThis.addEventListener?.('offline', onConnectivity);
    globalThis.addEventListener?.('beforeunload', onPendingExit);
    globalThis.document?.addEventListener('visibilitychange', onConnectivity);
  }

  function assertNoPending(discard = false) {
    if ((current.pending || takingOrder || writingQueue) && !discard) throw new CloudError('sync-pending', lockedMessage);
  }

  function requireActor() {
    const actor = auth?.currentUser;
    if (!actor || current.user?.uid !== actor.uid) throw new CloudError('auth-required', '店舗を使うにはログインしてください。');
    if (!actor.emailVerified) throw new CloudError('verification-required', '確認メールのリンクを開いてから操作してください。');
    return actor;
  }

  function assertScope(scope) {
    if (!scope || scope !== activeScope || current.user?.uid !== scope.uid) {
      throw new CloudError('store-changed', '操作中の店舗が変わりました。店舗を選び直してください。');
    }
    if (scope.cold && !stillAuthorizedOffline(scope)) {
      expireOfflineScope(scope);
      throw new CloudError('offline-snapshot-expired',coldOfflineUnavailable);
    }
  }

  function assertWorkspaceUnlocked() {
    if (workspaceLocked) throw new CloudError('device-locked', '画面ロックを解除してから操作してください。', 423);
  }

  async function request(path, { method = 'GET', body, actor = requireActor(), signal, eventStream=false, timeoutMs=15000 } = {}) {
    assertWorkspaceUnlocked();
    const controller = new AbortController();
    const cancel = () => controller.abort();
    if(signal?.aborted)cancel();else signal?.addEventListener('abort',cancel,{once:true});
    let timeout;
    const restartTimeout = () => {
      clearTimeout(timeout);
      timeout = setTimeout(() => controller.abort(), timeoutMs);
    };
    restartTimeout();
    let response;
    try {
      const idToken = await actor.getIdToken();
      assertWorkspaceUnlocked();
      if(controller.signal.aborted)throw new CloudError('network-unavailable','同期接続を閉じました。');
      if (auth?.currentUser?.uid !== actor.uid) throw new CloudError('auth-required', 'ログインし直してください。');
      response = await fetchImpl(`${endpoint}${path}`, {
        method,
        headers: { Authorization: `Bearer ${idToken}`, ...(body ? { 'Content-Type': 'application/json' } : {}), ...(eventStream&&{Accept:'text/event-stream'}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
        cache: 'no-store',
        credentials: 'omit',
        signal: controller.signal,
      });
      if(response.ok&&eventStream&&isRevisionStream(response)){
        let result;
        try{result=await readRevisionStream(response,{signal:controller.signal,onBytes:restartTimeout});}
        catch{
          if(controller.signal.aborted)throw new CloudError('network-unavailable','同期ストリームがタイムアウトしました。');
          throw new CloudError('invalid-event-stream','同期ストリームを読み取れませんでした。');
        }
        if(result.kind==='access-denied')throw new CloudError('store-access','この店舗へのアクセス権がありません。',403);
        if(result.kind==='unavailable')throw new CloudError('event-stream-unavailable','同期ストリームに接続できませんでした。');
        return result;
      }
      const payload = response.status === 204 ? {} : await response.json().catch(() => ({}));
      if (!response.ok) {
        const info = payload.error;
        if(response.status===403&&['mfa-required','mfa-recent-required'].includes(info?.code)&&current.user?.uid===actor.uid)patch({mfaRequirement:info.code});
        throw new CloudError(info?.code || `http-${response.status}`,
          info?.message || 'クラウドに接続できませんでした。時間をおいてお試しください。', response.status);
      }
      return payload;
    } catch (error) {
      if (error instanceof CloudError) throw error;
      if (error.code && !['auth/network-request-failed', 'auth/timeout'].includes(error.code)) throw authError(error);
      throw new CloudError('network-unavailable', '通信が切断されました。接続を確認してください。');
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener('abort',cancel);
    }
  }

  const storePath = (scope = activeScope) => {
    assertScope(scope);
    return `/stores/${encodeURIComponent(scope.storeId)}`;
  };

  function setPending(scope, rows) {
    assertScope(scope);
    const changed = rows.length !== scope.queue.length || rows.some((row,index) => row.body.operationId !== scope.queue[index].body.operationId);
    scope.queue = rows;
    if (changed) patch({pending:rows.length,pendingVolatile:Boolean(scope.volatile),waiting:rows.map(({route,body,createdAt})=>({
      type:route === 'migrate' ? 'migrate' : body.command?.type,
      operationId:body.operationId,ticketId:body.command?.ticketId,tableIds:body.command?.tableIds,createdAt,
    }))});
  }

  async function refreshQueue(scope) {
    if (scope.volatile || scope.storageUnavailable) return;
    let rows;
    try { rows = await operationQueue.update(scope.key); }
    catch { scope.storageUnavailable = true; return; }
    setPending(scope,rows);
    if (!rows.length && current.conflict) patch({conflict:'',status:'connecting'});
  }

  async function removePending(scope, operation) {
    if (scope.volatile) {
      scope.volatile = false;
      setPending(scope,[]);
      return;
    }
    let rows;
    try {
      rows = await operationQueue.update(scope.key,(saved) => saved.filter(({body}) => body.operationId !== operation.body.operationId));
    } catch {
      throw new CloudError('queue-storage-write','端末の送信待ちを更新できませんでした。',503);
    }
    setPending(scope,rows);
  }

  function acceptState(scope, result, serial, basis = null, acknowledging = false) {
    assertScope(scope);
    if (serial < scope.roleSerial) return false;
    const patchResponse = result!=null && Object.hasOwn(result,'liveOrderPatch');
    // A response from a prior request must not restore old role/tenant data.
    // For an already newer complete projection the same-role delta is stale;
    // otherwise invalidate live and historical state together and refetch.
    if(patchResponse){
      const sameRole=result.role===current.store.role&&(result.profileId??null)===(current.store.profileId??null);
      if(sameRole&&current.state&&!scope.cold&&Number.isSafeInteger(result.revision)&&(current.revision>result.revision||current.revision===result.revision&&verifiedHistoryRevision(result)===current.historyRevision))return false;
      const merged=mergeLiveOrderResponse(current,result,basis);
      if(!merged){
        let store=current.store;
        if(workspaceRoles.has(result.role)&&!sameRole){scope.roleSerial=serial;store={...store,role:result.role,profileId:result.profileId};}
        patch({store,state:null,revision:null,storage:null,historyRevision:null,historyReadOnly:false,liveScope:null,restricted:false,status:'connecting'});
        void clearOfflineSnapshot();
        return true;
      }
      result={...result,state:merged};
    }
    if (!Number.isSafeInteger(result?.revision) || result.revision < 0) throw new CloudError('invalid-response', 'クラウドの応答を確認できませんでした。');
    const role = result.role ?? current.store.role;
    const restricted = Boolean(result.restricted || role === 'trainee' || (role === 'cast' && result.scope !== 'cast'));
    const readOnly = result.historyReadOnly===true && workspaceRoles.has(result.role) && !restricted && !result.state;
    if(result.historyReadOnly===true&&!readOnly){patch({state:null,historyRevision:null,liveScope:null,status:'connecting'});void clearOfflineSnapshot();throw new CloudError('invalid-response','履歴の分割閲覧状態を確認できませんでした。');}
    const nextLiveScope=Object.hasOwn(result,'liveScope')?verifiedLiveScope(result):null;
    if(Object.hasOwn(result,'liveScope')&&!nextLiveScope){
      // A command may have committed before an unreadable response reached the
      // browser. Invalidate the projection and keep its operation ID until a
      // fresh authorized read confirms the result (same as a malformed patch).
      patch({state:null,revision:null,storage:null,historyRevision:null,liveScope:null,status:'connecting'});void clearOfflineSnapshot();return true;
    }
    let store = current.store;
    const changedRole = result.role && (store.role !== result.role || store.profileId !== result.profileId);
    if (scope.cold && (result.unchanged || !workspaceRoles.has(result.role) || (!restricted && !result.state && !readOnly))) {
      throw new CloudError('invalid-response','クラウドから最新の営業データを受け取れませんでした。');
    }
    if (changedRole) {
      scope.roleSerial = serial;
      store = { ...store, role: result.role, profileId:result.profileId };
      if (result.unchanged && !restricted) {
        patch({ store, state: null, revision: null, storage:null, historyRevision:null,historyReadOnly:false,liveScope:null, restricted, status: 'connecting' });
        return true;
      }
    }
    if (!scope.cold && !changedRole && current.revision !== null && result.revision < current.revision) return false;
    if (store.hasState !== true && result.revision > 0) store = { ...store, hasState: true };
    const cold = scope.cold;
    if (cold) {
      scope.cold = false;
      clearTimeout(leaseTimer);
    }
    const previousSplit=Boolean(current.liveScope);
    const historyReadOnly=!restricted&&(result.unchanged?current.historyReadOnly:readOnly);
    const liveScope=!restricted&&!historyReadOnly?(result.unchanged?current.liveScope:nextLiveScope):null;
    // Queued writes remain durable; an explicit read-only mode never replays
    // them against a workspace whose complete financial data is unavailable.
    const conflict=historyReadOnly&&scope.queue.length?historyReadOnlyMessage:liveScope&&scope.queue.some(operation=>operation.body.liveScope!==true)?scopeQueueMessage:current.conflict;
    patch({
      store,
      state: restricted || historyReadOnly ? null : result.unchanged ? current.state : (result.state ?? null),
      revision: result.revision,
      storage: role !== 'admin' || restricted ? null : result.unchanged ? current.storage : storageUsageModel(result.storage),
      historyRevision: restricted || historyReadOnly ? null : result.unchanged ? current.historyRevision : verifiedHistoryRevision(result),
      historyReadOnly,liveScope,restricted,conflict,
      status: conflict ? 'conflict' : scope.queue.length && !acknowledging ? 'offline' : 'synced',
      error: '',
      ...(cold && {coldOffline:false,offlineSavedAt:null,offlineExpiresAt:null}),
    });
    if(historyReadOnly||Boolean(liveScope)!==previousSplit||changedRole)void clearOfflineSnapshot();
    return false;
  }

  async function listStores() {
    const actor = requireActor();
    const { stores } = await request('/stores', { actor });
    if (current.user?.uid !== actor.uid) throw new CloudError('auth-required', 'ログインし直してください。');
    if (!Array.isArray(stores)) throw new CloudError('invalid-response', '店舗一覧を取得できませんでした。');
    patch({ stores, error: '', ...(!activeScope ? { status: 'ready' } : {}) });
    return stores;
  }

  async function handleAuth(user) {
    if (ended) return;
    // Only the explicit resolver continuation may publish a completed MFA
    // sign-in; an observer cannot race a cancelled/expired resolver.
    if(pendingMfa?.busy&&pendingMfa.mode!=='enroll')return;
    if(auth&&(user?.uid??null)!==(auth.currentUser?.uid??null))return;
    const previous = current.user?.uid;
    const actor = summaryUser(user);
    if(pendingMfa?.mode==='enroll'&&pendingMfa.uid!==actor?.uid)cancelMfa('enroll');
    const factors=mfaFactors(user);
    if (previous && (previous !== actor?.uid || !actor.emailVerified)) void clearOfflineSnapshot();
    if (!actor || actor.uid !== previous || !actor.emailVerified) clearStore();
    patch({
      user: actor, userVerified: actor?.emailVerified ?? false, error: '',
      mfaFactorCount:factors===null?null:factors.length,
      mfaProviders:current.mfaEnabled?Array.from(new Set((user?.providerData??[]).map(row=>row.providerId).filter(provider=>['password','google.com'].includes(provider)))):[],
      ...(!activeScope && { status: !actor ? 'signed-out' : actor.emailVerified ? 'ready' : 'needs-verification' }),
      ...(actor?.uid !== previous && { stores: [],mfaRequirement:null }),
    });
    if (!actor?.emailVerified || workspaceLocked) return;
    try { await listStores(); }
    catch (error) {
      if (current.user?.uid === actor.uid && error.code !== 'device-locked') {
        patch({ error: error.message, status: transient(error) ? 'offline' : 'error' });
      }
    }
  }

  async function start() {
    if (!configured || ended) return current;
    attachEvents();
    if (!isOnline() && !startPromise) return current;
    if (startPromise) return startPromise;
    if (!activeScope?.cold) patch({ status: 'connecting', error: '' });
    startPromise = (async () => {
      try {
        sdk = await firebaseLoader();
        if (ended) return current;
        patch({mfaSupported:totpSignInSupported(),mfaEnrollmentSupported:totpEnrollmentSupported()});
        const name = 'np-pos-cloud';
        const instance = sdk.getApps().find((app) => app.name === name) ?? sdk.initializeApp(firebase, name);
        auth = sdk.getAuth(instance);
        const local = ['localhost', '127.0.0.1', '[::1]'].includes(globalThis.location?.hostname);
        if (authEmulatorUrl && local && !auth.emulatorConfig) sdk.connectAuthEmulator(auth, authEmulatorUrl, { disableWarnings: true });
        auth.languageCode = 'ja';
        await new Promise((resolve) => {
          detachAuth = sdk.onAuthStateChanged(auth, (user) => {
            void handleAuth(user).finally(resolve);
          });
        });
        return current;
      } catch (error) {
        startPromise = undefined;
        patch({ status: activeScope?.cold ? 'offline' : 'error', error: authError(error).message });
        return current;
      }
    })();
    return startPromise;
  }

  async function login(action) {
    await start();
    if (!auth) throw new CloudError('cloud-unavailable', current.error || 'クラウド接続は準備中です。');
    try { return await action(); }
    catch (error) { throw authError(error); }
  }

  function timedRefreshAt(){
    const deadline=current.state?.day?getNextAutoExtensionAt(current.state):null;
    const duty=[current.state?.castDutyProjection,current.state?.castRotationDutyProjection]
      .map(projection=>projection?.refreshAt);
    const dates=[deadline,...duty].filter(value=>Number.isFinite(value));
    return dates.length?Math.min(...dates):null;
  }

  async function refreshStore(scope = activeScope,{force=false,signal,allowPatch=true}={}) {
    assertScope(scope);
    const serial = ++scope.sequence;
    const at = Date.now();
    const deadline=timedRefreshAt();
    const due=deadline!=null&&deadline<=at;
    const since = force || scope.cold || current.revision === null || current.restricted || (!current.state&&!current.historyReadOnly) || due?null:current.revision;
    const basis=since!==null&&allowPatch&&!current.liveScope?liveOrderBasis(current):null;
    const query=new URLSearchParams();if(since!==null)query.set('since',String(since));
    if(['admin','manager','staff'].includes(current.store?.role)&&current.store.profileId==null)query.set('liveScope','1');
    const focus=scope.focusTicketId??null;if(focus&&query.has('liveScope'))query.set('focusTicket',focus);
    if(basis){query.set('liveOrderPatch','1');query.set('liveVisitDelta','1');query.set('historyRevision',String(basis.historyRevision));}
    const result = await request(`${storePath(scope)}/state${query.size?`?${query}`:''}`,{signal});
    if(signal?.aborted||focus!==(scope.focusTicketId??null))return currentStoreResult();
    assertWorkspaceUnlocked();
    if (acceptState(scope, result, serial,basis)) {
      if(!allowPatch)throw new CloudError('invalid-response','営業データの全体を取得できませんでした。');
      return refreshStore(scope,{force:true,signal,allowPatch:false});
    }
    await saveOfflineSnapshot();
    return currentStoreResult();
  }

  function stopRevisionWait(){
    revisionWait?.abort();revisionWait=undefined;
  }

  function canWaitRevision(scope=activeScope){
    return revisionWaitMs>0&&scope===activeScope&&scope&&!scope.cold&&(!scope.queue.length||Boolean(current.conflict))&&
      !current.restricted&&current.state&&Number.isSafeInteger(current.revision)&&
      ['admin','manager','staff'].includes(current.store?.role)&&Date.now()>=(scope.eventsRetryAt??0);
  }

  function nextRefreshDelay(scope=activeScope){
    const deadline=timedRefreshAt();
    if(scope&&scope.readRetryAt>Date.now())return Math.max(pollMs,scope.readRetryAt-Date.now());
    if(scope?.eventsRetryAt>Date.now()&&revisionWaitMs>0&&current.state&&!scope.cold&&!current.restricted)
      return Math.min(pollMs,1250);
    return canWaitRevision(scope)&&(deadline===null||deadline-Date.now()>=250)
      ?Math.max(100,(scope.nextEventAt??0)-Date.now()):pollMs;
  }

  async function waitForRevision(scope){
    const cursor=current.revision,role=current.store.role,profileId=current.store.profileId;
    const deadline=timedRefreshAt();
    const wait= Math.floor(Math.max(0,Math.min(8000,revisionWaitMs,deadline==null?Infinity:deadline-Date.now())));
    if(wait<250)return refreshStore(scope);
    // Under constant writes, cap resubscription frequency; each notification
    // may be followed by a state request and shares the actor's read budget.
    scope.nextEventAt=Date.now()+800;
    const controller=new AbortController();revisionWait=controller;
    const stopped=()=>controller.signal.aborted||scope!==activeScope||workspaceLocked||ended||globalThis.document?.hidden||!isOnline();
    try{
      const query=new URLSearchParams({after:String(cursor),role,wait:String(wait)});
      if(profileId)query.set('profile',profileId);
      const streamSupported=typeof globalThis.ReadableStream==='function'&&Date.now()>=(scope.eventsStreamRetryAt??0);
      let result;
      const started=Date.now();
      if(streamSupported){
        try{result=await request(`${storePath(scope)}/events?${query}`,{signal:controller.signal,eventStream:true,timeoutMs:3000});}
        catch(error){
          if(stopped()||[401,403,404,429].includes(error.status))throw error;
          // Older/proxied deployments or a corrupt stream retain the bounded
          // authorized JSON long poll; avoid rapid retries of a broken stream.
          scope.eventsStreamRetryAt=Date.now()+60_000;
          // A stalled connection already spent its wait budget. Catch up from
          // the authorized state endpoint immediately instead of waiting twice.
          if(transient(error))throw error;
          query.set('wait',String(Math.min(1000,Math.max(0,wait-(Date.now()-started)))));
          result=await request(`${storePath(scope)}/events?${query}`,{signal:controller.signal,timeoutMs:3000});
        }
      }else {
        query.set('wait',String(Math.min(wait,1000)));
        result=await request(`${storePath(scope)}/events?${query}`,{signal:controller.signal,timeoutMs:3000});
      }
      if(stopped()||takingOrder||writingQueue||(scope.queue.length&&!current.conflict)||current.revision!==cursor||
        current.store.role!==role||current.store.profileId!==profileId)return;
      if(result.kind==='reset'){
        // A changed role or a restored/pruned history needs a fresh authorized
        // projection. Clear the old projection and invalidate older responses
        // before subscribing again, including a genuinely lower restored cursor.
        scope.roleSerial=++scope.sequence;
        patch({state:null,revision:null,storage:null,historyRevision:null,historyReadOnly:false,liveScope:null,status:'connecting'});
        await clearOfflineSnapshot();
        if(!stopped())await refreshStore(scope,{force:true,signal:controller.signal});
      }else if(result.kind==='revisions'&&Number.isSafeInteger(result.cursor)&&result.cursor>cursor&&
        result.cursor-cursor<=64&&Array.isArray(result.revisions)&&result.revisions.length===result.cursor-cursor&&
        result.revisions.every((revision,index)=>revision===cursor+index+1)){
        await refreshStore(scope,{signal:controller.signal});
      }else if(result.kind==='idle'&&result.cursor===cursor){
        // Time-based duties/extensions still need a normal state refresh even
        // when no operation revision has changed. Otherwise the heartbeat is
        // a current authorization check and no heavy state response is needed.
        if(timedRefreshAt()!=null&&timedRefreshAt()<=Date.now())await refreshStore(scope,{signal:controller.signal});
        else{
          patch({status:current.conflict?'conflict':'synced',error:''});
          await saveOfflineSnapshot();
        }
      }else throw new CloudError('invalid-event-cursor','同期の順序を確認できませんでした。');
    }catch(error){
      if(stopped())return;
      // Older deployments and temporary notification failures use regular
      // polling and retry the stream later. Auth failures are never masked.
      if(error.status===401||error.status===403)throw error;
      scope.eventsRetryAt=Date.now()+Math.max(30_000,pollMs*3);
      if(error.status===429){scope.readRetryAt=Date.now()+60_000;scope.eventsRetryAt=Math.max(scope.eventsRetryAt,scope.readRetryAt);throw error;}
      await refreshStore(scope,{force:!transient(error),signal:controller.signal});
    }finally{if(revisionWait===controller)revisionWait=undefined;}
  }

  function currentStoreResult() {
    const profileId = current.store?.profileId;
    return { state: current.state, revision: current.revision, role: current.store?.role, restricted: current.restricted,
      ...(current.liveScope&&{liveScope:current.liveScope}),
      ...(profileId && {profileId}) };
  }

  function topicDenied(scope, error) {
    if (scope !== activeScope || error.code === 'device-locked') return;
    if(error.code==='mfa-recent-required'){patch({status:current.conflict?'conflict':'error',error:error.message});return;}
    if (error.status === 401 || error.status === 403 || error.status === 404) {
      void clearOfflineSnapshot();
      clearStore();
      patch({ status: 'ready', error: error.code==='mfa-required'?error.message:'この店舗にアクセスできなくなりました。店舗を選び直してください。' });
      void listStores().catch(() => {});
      return;
    }
    patch({ status: current.conflict ? 'conflict' : transient(error) ? 'offline' : 'error', error: transient(error) ? '' : error.message });
  }

  function schedule(delay = pollMs) {
    clearTimeout(timer);
    if (!activeScope || ended || workspaceLocked || globalThis.document?.hidden || !isOnline()) return;
    timer = setTimeout(() => void tick(), delay);
  }

  async function tick() {
    const scope = activeScope;
    // The active poll or write schedules its own successor. Installing the
    // idle polling timer here can defer a peer update by six seconds.
    if (!scope || polling || takingOrder || writingQueue) return;
    if (workspaceLocked || globalThis.document?.hidden || !isOnline()) return;
    polling = true;
    let sent = false;
    try {
      if (scope.cold) await revalidateOfflineScope(scope);
      await refreshQueue(scope);
      if (workspaceLocked) return;
      if(scope.queue[0]?.body.liveScope===true&&!current.state&&!current.historyReadOnly){await refreshStore(scope,{force:true});return;}
      if (scope.queue.length && !current.conflict && !current.historyReadOnly) {
        const result = await sendPending(scope);
        sent = Boolean(result && !result.queued);
      }
      else if(canWaitRevision(scope))await waitForRevision(scope);
      else await refreshStore(scope);
    } catch (error) {
      if ((!current.conflict||[401,403,404].includes(error.status))&&error.code!=='device-locked') topicDenied(scope, error);
    } finally {
      polling = false;
      schedule(sent && scope===activeScope&&scope.queue.length ? 0 : nextRefreshDelay());
    }
  }

  function onConnectivity() {
    expireOfflineScope(activeScope);
    if (workspaceLocked) return;
    if (!activeScope) {
      if (isOnline() && current.userVerified && current.status === 'offline') void listStores().catch(() => {});
      return;
    }
    if (!isOnline()||globalThis.document?.hidden)stopRevisionWait();
    if (!isOnline()) patch({ status: current.conflict ? 'conflict' : 'offline' });
    schedule(isOnline() ? 0 : pollMs);
  }

  function onPendingExit(event) {
    if (!activeScope?.volatile || !current.pending) return;
    event.preventDefault();
    event.returnValue = '';
  }

  async function restoreOfflineStore({ uid, storeId }) {
    assertWorkspaceUnlocked();
    if (activeScope?.cold && activeScope.uid === uid && activeScope.storeId === storeId && stillAuthorizedOffline(activeScope)) return current;
    if (isOnline() || ended || !uid || !storeId || !offlineAccessAllowed(uid,storeId) || activeScope
      || (auth && (!auth.currentUser || auth.currentUser.uid !== uid || !auth.currentUser.emailVerified))) {
      throw new CloudError('offline-snapshot-unavailable',coldOfflineUnavailable);
    }
    await cacheWrites.catch(() => {});
    let record;
    try { record = await offlineCache.read(cacheKey); } catch { /* Report the same user-facing cache message. */ }
    assertWorkspaceUnlocked();
    if (isOnline() || activeScope || !offlineAccessAllowed(uid,storeId)
      || (auth && (!auth.currentUser || auth.currentUser.uid !== uid || !auth.currentUser.emailVerified))
      || !usableOfflineWorkspace(record,{uid,storeId,now:now()})) {
      throw new CloudError('offline-snapshot-unavailable',coldOfflineUnavailable);
    }
    const key=offlineKeyFor(uid);
    const split=record.scopeVersion===1?await restoreScopedOfflineWorkspace(record,key):null;
    if(record.scopeVersion===1&&!split)throw new CloudError('offline-snapshot-unavailable',coldOfflineUnavailable);
    const state=split?split.state:await restoreOfflineExtras(record,key);
    assertWorkspaceUnlocked();
    if (isOnline() || activeScope || !offlineAccessAllowed(uid,storeId)
      || (auth && (!auth.currentUser || auth.currentUser.uid !== uid || !auth.currentUser.emailVerified))
      || !usableOfflineWorkspace(record,{uid,storeId,now:now()})) {
      throw new CloudError('offline-snapshot-unavailable',coldOfflineUnavailable);
    }
    attachEvents();
    const expiresAt = record.savedAt + offlineWorkspaceLifetime;
    const scope = {
      uid, storeId, key:JSON.stringify([endpoint,uid,storeId]), sequence:0,roleSerial:0,queue:[],
      cold:true,fromOffline:true,savedAt:record.savedAt,expiresAt,
    };
    activeScope = scope;
    patch({user:{uid},userVerified:false,stores:[],store:record.store,state,revision:record.revision,storage:null,historyRevision:split?.historyRevision??null,historyReadOnly:false,liveScope:split?.liveScope??null,restricted:false,scopedOfflineReady:!!split,
      status:'offline',coldOffline:true,offlineSavedAt:record.savedAt,offlineExpiresAt:expiresAt,conflict:'',error:''});
    leaseTimer = setTimeout(() => expireOfflineScope(scope),Math.max(0,expiresAt - now()));
    await refreshQueue(scope);
    return current;
  }

  async function revalidateOfflineScope(scope) {
    assertScope(scope);
    if (!scope.cold) return;
    await start();
    assertScope(scope);
    const actor = auth?.currentUser;
    if (!actor || actor.uid !== scope.uid || !actor.emailVerified) {
      throw new CloudError('network-unavailable','オンラインで店舗への接続を確認しています。');
    }
    try { await actor.getIdToken(true); }
    catch (error) {
      if (invalidSessionCodes.has(error.code)) throw new CloudError('auth-required','アカウントにサインインし直してください。',401);
      throw new CloudError('network-unavailable','オンラインで店舗への接続を確認しています。');
    }
    await refreshStore(scope);
  }

  async function enterStore(storeId) {
    assertWorkspaceUnlocked();
    const actor = requireActor();
    const store = current.stores.find(({ id }) => id === storeId);
    if (!store) throw new CloudError('store-unknown', '店舗一覧を更新してから選び直してください。');
    if (activeScope?.storeId === storeId && current.revision !== null) return current;
    assertNoPending();
    stopRevisionWait();
    if (activeScope) await clearOfflineSnapshot();
    const scope = { uid: actor.uid, storeId, key:JSON.stringify([endpoint,actor.uid,storeId]), sequence:0,roleSerial:0,queue:[] };
    activeScope = scope;
    patch({ store, state: null, revision: null, storage:null, historyRevision:null,historyReadOnly:false,liveScope:null,restricted: false, status: 'connecting', conflict: '', error: '' });
    try {
      await refreshQueue(scope);
      if (!isOnline()) {
        patch({status:'offline'});
        return current;
      }
      await refreshStore(scope);
      return current;
    } catch (error) {
      topicDenied(scope, error);
      throw error;
    } finally {
      schedule(scope.queue.length ? 0 : nextRefreshDelay(scope));
    }
  }

  async function sendPending(scope, immediateId) {
    assertScope(scope);
    const operation = scope.queue[0];
    if (!operation || current.conflict || current.historyReadOnly) return null;
    if (workspaceLocked || scope.cold || operation.body.liveScope===true&&!isOnline()) return { queued: true, operationId: operation.body.operationId };
    if(Boolean(current.liveScope)!==(operation.body.liveScope===true)){
      patch({status:'conflict',conflict:scopeQueueMessage,error:''});
      return {queued:true,operationId:operation.body.operationId};
    }
    if (scope.fromOffline && (current.restricted || !offlineRoleAllows(operation.body.command))) {
      const reason = '現在の店舗権限では送信待ちの操作を処理できません。管理者に確認してください。';
      patch({status:'conflict',conflict:reason,error:''});
      throw new CloudError('forbidden',reason,403);
    }
    if (takingOrder) throw new CloudError('sync-pending', lockedMessage);
    takingOrder = true;
    try {
      if(operation.offlineScoped&&scope.validatedOfflineOperation!==operation.body.operationId){
        await refreshStore(scope,{force:true,allowPatch:false});
        assertScope(scope);assertWorkspaceUnlocked();
        if(current.conflict||current.historyReadOnly)return {queued:true,operationId:operation.body.operationId};
        if(!current.liveScope||!scopedCommandAllowed(current.liveScope,current.state,operation.body.command)){
          patch({status:'conflict',conflict:scopeQueueMessage,error:''});
          return {queued:true,operationId:operation.body.operationId};
        }
        scope.validatedOfflineOperation=operation.body.operationId;
      }
      // Background and reconnect replay must keep its original strict revision check.
      const immediateOnline=!operation.offlineScoped&&operation.body.operationId===immediateId&&scope.queue.length===1&&isOnline();
      const operatorCommand=operation.body.command;
      const allowConcurrentOrder=immediateOnline&&isConcurrentOrder(operatorCommand);
      const allowIndependentVisit=immediateOnline&&(allowConcurrentOrder||isConcurrentSettlement(operatorCommand))&&
        !(operatorCommand.type==='settle'&&current.state?.terminalPaymentControl?.enabled);
      const isConcurrentVisit=allowConcurrentOrder||allowIndependentVisit&&operatorCommand.type==='settle';
      const canPatch=allowConcurrentOrder||isConcurrentVisit&&current.store.role!=='staff';
      const basis=canPatch&&!current.liveScope&&operation.body.expectedRevision===current.revision?liveOrderBasis(current):null;
      const body={...operation.body,...(allowConcurrentOrder&&{allowConcurrentOrder:true}),
        ...(allowIndependentVisit&&{allowIndependentVisit:true}),...(basis&&{liveOrderPatch:true,liveVisitDelta:true,historyRevision:basis.historyRevision})};
      const serial = ++scope.sequence;
      const result = await request(`${storePath(scope)}/${operation.route}`, { method: 'POST', body });
      assertScope(scope);assertWorkspaceUnlocked();
      if(acceptState(scope,result,serial,basis,immediateOnline&&isConcurrentVisit)){
        try{await refreshStore(scope,{force:true,allowPatch:false});}
        catch(error){
          if(scope!==activeScope)throw error;
          if([401,403,404].includes(error.status))throw error;
          // The write may already be committed. Keep the exact operation ID
          // and never show a rejection that could encourage a fresh order.
          if(transient(error)||error.code==='device-locked')patch({status:'offline',error:''});
          else patch({status:'conflict',conflict:'送信済み操作の反映を確認できませんでした。営業データを再取得し、伝票と送信待ちをご確認ください。',error:''});
          return {queued:true,operationId:operation.body.operationId};
        }
      }
      assertScope(scope);
      await removePending(scope,operation);
      const conflict=current.historyReadOnly&&scope.queue.length?historyReadOnlyMessage:current.liveScope&&scope.queue.some(entry=>entry.body.liveScope!==true)?scopeQueueMessage:'';
      patch({ status: conflict?'conflict':scope.queue.length ? 'offline' : 'synced', conflict, error: '' });
      if(immediateOnline&&isConcurrentVisit){
        scope.nextEventAt=Date.now();
        void saveOfflineSnapshot();
      }else await saveOfflineSnapshot();
      return currentStoreResult();
    } catch (error) {
      if (scope !== activeScope) throw error;
      if (error.status === 409 && error.code === 'revision-conflict') {
        patch({ status: 'conflict', conflict: conflictMessage, error: '' });
        void refreshStore(scope).catch(() => {});
        throw new CloudError(error.code, conflictMessage, error.status);
      }
      if (transient(error) || error.code === 'device-locked') {
        patch({ status: 'offline', error: '' });
        return { queued: true, operationId: operation.body.operationId };
      }
      if(operation.body.liveScope===true&&['live-scope-stale','live-scope-unavailable','invalid-response'].includes(error.code)){
        patch({status:'conflict',conflict:scopeQueueMessage,error:''});
        void refreshStore(scope,{force:true}).catch(()=>{});
        return {queued:true,operationId:operation.body.operationId};
      }
      if (error.code === 'mfa-required') {
        if(operation.body.operationId===immediateId&&scope.queue.length===1)await removePending(scope,operation);
        topicDenied(scope,error);throw error;
      }
      if (error.code === 'store-access' || error.status === 401) {
        topicDenied(scope,error);
        throw error;
      }
      if (operation.body.operationId !== immediateId || scope.queue.length > 1) {
        patch({status:'conflict',conflict:error.message,error:''});
        void refreshStore(scope).catch(() => {});
        throw error;
      }
      await removePending(scope,operation);
      patch({ status: 'synced', error: '' });
      if (error.code === 'auto-extension-updated') void refreshStore(scope).catch(() => {});
      throw error;
    } finally {
      takingOrder = false;
    }
  }

  async function queueOrSend(route, data,{onEnqueued,operationId=globalThis.crypto.randomUUID()}={}) {
    assertWorkspaceUnlocked();
    const scope = activeScope;
    assertScope(scope);
    if (!scope.cold) requireActor();
    if(typeof operationId!=='string'||!/^[a-f0-9-]{36}$/i.test(operationId))throw new CloudError('invalid-operation','操作番号を確認してください。');
    if (takingOrder || writingQueue || current.conflict) throw new CloudError('sync-pending', lockedMessage);
    stopRevisionWait();
    const durable = route === 'commands' && (data.liveScope===true||offlineCommands.has(data.command?.type)) && !isDutyOrder(data.command)
      && !(current.state?.terminalPaymentControl?.enabled&&data.command?.type==='settle');
    const operation = {route,body:{...data,operationId},createdAt:Date.now(),...(data.liveScope===true&&!isOnline()&&{offlineScoped:true})};
    const append = (rows) => {
      if(operation.offlineScoped&&rows.some(row=>row.body.command?.type!=='order'||row.body.liveScope!==true))throw new CloudError('sync-pending',offlineOrderMessage);
      if (rows.length >= offlineLimit) throw new CloudError('queue-full','送信待ちが30件あります。同期後に操作してください。');
      if (!orderCanWait(rows,data.command)) throw new CloudError('sync-pending',offlineOrderMessage);
      const previous = rows.at(-1);
      if (previous && (previous.body.expectedRevision < data.expectedRevision || data.expectedRevision < current.revision)) {
        throw new CloudError('sync-pending','先に送信待ちの操作を同期し、最新の内容を確認してください。');
      }
      return [...rows,{...operation,body:{...operation.body,expectedRevision:previous ? previous.body.expectedRevision + 1 : data.expectedRevision}}];
    };
    writingQueue = true;
    try {
      let rows;
      if (durable && !scope.volatile && !scope.storageUnavailable) {
        try { rows = await operationQueue.update(scope.key,append); }
        catch (error) {
          if (error instanceof CloudError) throw error;
          scope.storageUnavailable = true;
        }
      } else if (!durable) await refreshQueue(scope);
      assertScope(scope);
      if (!rows) {
        if (scope.queue.length) throw new CloudError('sync-pending',lockedMessage);
        if (!isOnline()) throw new CloudError('queue-unavailable','このブラウザーに送信待ちを保存できません。接続回復後に操作してください。');
        scope.volatile = true;
        rows = [operation];
      }
      setPending(scope,rows);
      // The draft owner may associate the exact durable operation with a local
      // draft. Listener failures must never alter the command or queue state.
      try { void Promise.resolve(onEnqueued?.(operationId)).catch(()=>{}); } catch { /* Observer only. */ }
      patch({error:''});
      if (!isOnline() || scope.cold || rows[0].body.operationId !== operationId) {
        patch({ status: 'offline' });
        return { queued: true, operationId };
      }
      return await sendPending(scope,operationId);
    } finally {
      writingQueue = false;
      schedule(current.pending > 1 && isOnline() && !current.conflict ? 0 : nextRefreshDelay(scope));
    }
  }

  function isDutyOrder(command) {
    return command?.type === 'order' && getCastDutyMode(current.state) !== 'all'
      && command.items?.some(({castIds}) => castIds?.length);
  }

  function submit(command, expectedRevision = current.revision,{onEnqueued,operationId}={}) {
    assertScope(activeScope);
    if (current.restricted || !current.state) throw new CloudError('store-restricted', 'この権限では営業データを変更できません。');
    const liveScope=current.liveScope;
    const scopedOffline=Boolean(liveScope&&!isOnline()&&canQueueScopedOfflineOrder(command));
    if(liveScope&&!scopedOffline&&(!isOnline()||current.status!=='synced'||current.pending||activeScope.cold))throw new CloudError('offline-command','営業限定モードでは、端末PINで保護された通常注文以外はオンライン接続が必要です。');
    if(liveScope&&!scopedCommandAllowed(liveScope,current.state,command))throw new CloudError('live-scope-command','この操作は過去履歴の全体確認が必要です。営業限定モードでは利用できません。');
    const canCheckNewerVisit = expectedRevision > 0 && expectedRevision < current.revision && !current.pending
      && current.revision - expectedRevision <= orderConcurrencyWindow && isOnline() && !activeScope.cold
      && (isConcurrentOrder(command)||!current.state.terminalPaymentControl?.enabled&&isConcurrentSettlement(command));
    if (!Number.isSafeInteger(expectedRevision) || (expectedRevision !== current.revision && !canCheckNewerVisit)) {
      throw new CloudError('revision-conflict', conflictMessage, 409);
    }
    if (activeScope.cold) validateColdCommand(command);
    if (!isOnline() && isDutyOrder(command)) throw new CloudError('offline-command',dutyOfflineMessage);
    if (!isOnline() && !offlineRoleAllows(command)) throw new CloudError('offline-command', 'この操作にはインターネット接続が必要です。');
    return queueOrSend('commands', { command: structuredClone(command), expectedRevision,...(liveScope&&{liveScope:true,historyRevision:current.historyRevision}) },{onEnqueued,operationId});
  }

  function canQueueScopedOfflineOrder(command){
    const scope=activeScope,state=current.state,at=now();
    const cachedAt=scope?.cold?scope.savedAt:scope?.cachedAt;
    return !current.conflict&&current.scopedOfflineReady&&scope&&state?.day?.status==='open'
      && Number.isSafeInteger(cachedAt)&&at>=cachedAt&&at<cachedAt+offlineWorkspaceLifetime
      && offlineAccessAllowed(scope.uid,scope.storeId)&&!!offlineKeyFor(scope.uid)
      && (scope.cold||scope.cachedRevision===current.revision)&&current.liveScope?.commands.includes('order')
      && isConcurrentOrder(command)&&!isDutyOrder(command)
      && state.tickets.some(row=>row.id===command.ticketId&&row.status==='open')
      && command.items.length<=100&&command.items.every(item=>Number.isSafeInteger(item.expectedUnitPrice)&&item.expectedUnitPrice>=0
        &&Number.isInteger(item.quantity)&&item.quantity>=1&&item.quantity<=100
        &&state.menu.some(menu=>menu.id===item.menuId&&menu.enabled!==false&&!['セット','延長'].includes(menu.category)));
  }

  function offlineRoleAllows(command) {
    const {role,profileId} = current.store;
    return ['admin','manager','staff'].includes(role) && !(current.state?.terminalPaymentControl?.enabled&&command?.type==='settle') && offlineCommands.has(command?.type) && command.floorBookingId === undefined && (role !== 'staff' || command.type !== 'open')
      && roleAllowsCommand(current.state,role,command,profileId);
  }

  function validateColdCommand(command) {
    if (isOnline()) throw new CloudError('offline-reauthenticating','店舗への接続を確認してから操作してください。');
    const customerIds = [command.customerId,...(Array.isArray(command.companionCustomerIds) ? command.companionCustomerIds : [])].filter(Boolean);
    if (!offlineRoleAllows(command)
      || (command.type === 'seat' && (command.customer || command.newCustomer || customerIds.some((id) => !current.state.customers.some((customer) => customer.id === id))))
      || (command.type === 'close' && !current.state.offlineCloseSummary)
      || (command.type === 'changeCastRotation' && !current.state.offlineRotation)
      || (command.type === 'settle' && (command.payments?.some(({method}) => method === 'receivable')
        || (getNextAutoExtensionAt(current.state) ?? Infinity) <= now()))) {
      throw new CloudError('offline-command','この操作は、店舗に再接続してから行ってください。');
    }
  }

  function migrate(snapshot) {
    assertScope(activeScope);
    if (current.store?.role !== 'admin' || current.store.hasState || current.revision !== 0) {
      throw new CloudError('migration-not-available', '管理者が未使用の店舗を選んでから移行してください。');
    }
    if (!isOnline()) throw new CloudError('offline-command', 'データの移行にはインターネット接続が必要です。');
    return queueOrSend('migrate', { snapshot: structuredClone(snapshot) });
  }

  async function leaveStore({ discard = false } = {}) {
    assertNoPending(discard);
    stopRevisionWait();
    const scope = activeScope;
    if (discard && scope && !scope.volatile && (scope.queue.length || !scope.storageUnavailable)) {
      await operationQueue.update(scope.key,()=>[]);
    }
    if (scope !== activeScope) return;
    await clearOfflineSnapshot();
    if (scope !== activeScope) return;
    clearTimeout(timer);
    clearStore();
    patch({ status: current.userVerified ? 'ready' : 'signed-out', error: '' });
  }

  async function compactStorage({expectedRevision,reason,operationId=globalThis.crypto.randomUUID()}={},kind='history'){
      const scope=activeScope;assertScope(scope);assertWorkspaceUnlocked();requireActor();assertNoPending();
      if(current.store?.role!=='admin'||current.restricted||scope.cold||!isOnline()||current.status!=='synced'||current.conflict)throw new CloudError('sync-required','同期済みの店舗管理者として操作してください。',409);
      if(expectedRevision!==current.revision||!Number.isSafeInteger(expectedRevision)||typeof reason!=='string'||!reason.trim()||reason.length>300||typeof operationId!=='string'||!/^[a-f0-9-]{36}$/i.test(operationId))throw new CloudError('revision-conflict','保存方式の最新確認と切替理由が必要です。',409);
      const completed=()=>kind==='streamed-archive'?current.storage?.streamedArchiveMode===true:kind==='print-ledger'?current.storage?.printLedgerMode===true:kind==='deep-relations'?current.storage?.deepRelationsMode===true:kind==='master-integrity'?current.storage?.masterIntegrityMode===true:kind==='config-rule-scope'?current.storage?.targetedConfigRules===true:kind==='profile-rules'?current.storage?.customerProfileMode===true&&current.storage?.configRuleMode===true:kind==='targeted-tickets'?current.storage?.targetedTicketMode===true:kind==='active-tickets'?current.storage?.activeTicketMode===true:kind==='tickets'?current.storage?.nativeTickets===true:kind==='schedule'?current.storage?.scheduleNormalized===true:kind==='attendance'?current.storage?.attendanceNormalized===true:kind==='relations'?current.storage?.relationalNormalized===true:kind==='entities'?current.storage?.entityNormalized===true:kind==='media'?current.storage?.mediaNormalized===true:kind==='inventory'?current.storage?.inventoryNormalized===true:kind==='operational'?current.storage?.typedNormalized===true:current.storage?.normalizedHistory===true;
      const roleSerial=scope.roleSerial;stopRevisionWait();takingOrder=true;
      const verify=()=>{assertScope(scope);assertWorkspaceUnlocked();if(scope.roleSerial!==roleSerial||current.store?.role!=='admin')throw new CloudError('forbidden','店舗管理者の権限が必要です。',403);};
      try{
        // Never cache a partial migration response as the complete state.
        try {await request(`${storePath(scope)}/ledger${kind==='history'?'':'/'+kind}`,{method:'POST',body:{expectedRevision,reason:reason.trim(),operationId}});}
        catch(error){verify();try{await refreshStore(scope,{force:true,allowPatch:false});}catch{}verify();
          if(!completed()||current.revision<=expectedRevision)throw error;
          return currentStoreResult();}
        verify();await refreshStore(scope,{force:true,allowPatch:false});verify();
        if(!completed()||current.revision<=expectedRevision)throw new CloudError('invalid-response','保存方式の切替結果を再確認してください。');
        return currentStoreResult();
      }finally{takingOrder=false;if(scope===activeScope)schedule();}
  }

  async function clearQueue() {
    assertWorkspaceUnlocked();
    if (activeScope?.cold) throw new CloudError('offline-command','店舗に再接続してから送信待ちを変更してください。');
    if (takingOrder || writingQueue) throw new CloudError('sync-pending', lockedMessage);
    stopRevisionWait();
    const scope = activeScope;
    assertScope(scope);
    if (!scope.volatile) await operationQueue.update(scope.key,()=>[]);
    scope.volatile = false;
    setPending(scope,[]);
    patch({ conflict: '', error: '', status: isOnline() ? 'synced' : 'offline' });
    schedule(0);
  }

  function dispose() {
    ended = true;
    cancelMfa();
    clearTimeout(timer);
    detachAuth?.();
    globalThis.removeEventListener?.('online', onConnectivity);
    globalThis.removeEventListener?.('offline', onConnectivity);
    globalThis.removeEventListener?.('beforeunload', onPendingExit);
    globalThis.document?.removeEventListener('visibilitychange', onConnectivity);
    clearStore();
    patch({ user: null, userVerified: false, stores: [],mfaFactorCount:0,mfaProviders:[] });
  }

  return {
    get snapshot() { return current; },
    start,
    dispose,
    restoreOfflineStore,
    saveOfflineSnapshot,
    clearOfflineSnapshot,
    checkOfflineAccess() { expireOfflineScope(activeScope); },
    async setWorkspaceLocked(locked) {
      if (workspaceLocked === locked) return;
      workspaceLocked = locked;
      if(locked&&pendingMfa?.mode!=='device')cancelMfa();
      if(!locked&&pendingMfa?.mode==='device')cancelMfa('device');
      stopRevisionWait();
      schedule(0);
      if (locked || activeScope || !current.userVerified) return;
      if (!isOnline()) { patch({status:'offline'}); return; }
      try { await listStores(); }
      catch (error) {
        if (error.code !== 'device-locked') patch({error:error.message,status:transient(error) ? 'offline' : 'error'});
      }
    },
    async verifyDeviceLockAccount(uid, { method, email, password }) {
      if (!workspaceLocked) throw new CloudError('not-device-locked', '画面はすでにロック解除されています。');
      return login(async () => {
        if(pendingMfa?.busy)throw new CloudError('mfa-busy','本人確認中です。');
        cancelMfa();const epoch=mfaEpoch;
        const account = auth.currentUser;
        if (account && account.uid !== uid) {
          throw new CloudError('device-account-mismatch', '画面ロックを設定したアカウントで本人確認してください。');
        }
        let result;
        try{if (method === 'google') {
          const provider = new sdk.GoogleAuthProvider();
          provider.setCustomParameters({ prompt: 'select_account' });
          result = account ? await sdk.reauthenticateWithPopup(account, provider) : await sdk.signInWithPopup(auth,provider);
        } else {
          const address = email.trim();
          result = account ? await sdk.reauthenticateWithCredential(account, sdk.EmailAuthProvider.credential(address, password))
            : await sdk.signInWithEmailAndPassword(auth, address, password);
        }}catch(error){return beginMfaChallenge(error,'device',epoch,uid,Boolean(account));}
        if (result.user.uid !== uid || !result.user.emailVerified) {
          if (!account) await sdk.signOut(auth);
          throw new CloudError('device-account-mismatch', '画面ロックを設定したアカウントで本人確認してください。');
        }
        await handleAuth(result.user);
        return result.user.uid;
      });
    },
    async signInGoogle() {
      return login(async () => {
        if(pendingMfa?.busy)throw new CloudError('mfa-busy','本人確認中です。');
        cancelMfa();const epoch=mfaEpoch;
        const provider = new sdk.GoogleAuthProvider();
        provider.setCustomParameters({ prompt: 'select_account' });
        try{const { user } = await sdk.signInWithPopup(auth, provider);await handleAuth(user);}
        catch(error){return beginMfaChallenge(error,'signin',epoch);}
      });
    },
    async signInEmail(email, password) {
      return login(async () => {
        if(pendingMfa?.busy)throw new CloudError('mfa-busy','本人確認中です。');
        cancelMfa();const epoch=mfaEpoch;
        try{const { user } = await sdk.signInWithEmailAndPassword(auth, email.trim(), password);await handleAuth(user);}
        catch(error){return beginMfaChallenge(error,'signin',epoch);}
      });
    },
    cancelMfa,
    resolveMfaSignIn(input){return login(()=>resolveMfa('signin',input));},
    resolveDeviceMfa(input){return login(()=>resolveMfa('device',input));},
    resolveMfaStepUp(input){return login(()=>resolveMfa('stepup',input));},
    beginMfaStepUp({method,password}){
      return login(async()=>{
        assertWorkspaceUnlocked();
        if(!totpSignInSupported()||pendingMfa?.busy)throw new CloudError('mfa-unsupported','この公開設定では二段階本人確認を利用できません。');
        const user=requireActor(),uid=user.uid;
        if(!mfaFactors(user)?.some(factor=>factor.factorId===(sdk.TotpMultiFactorGenerator.FACTOR_ID??'totp')))throw new CloudError('mfa-enrollment-required','先に認証アプリを登録してください。');
        if(!['google','email'].includes(method)||!current.mfaProviders.includes(method==='google'?'google.com':'password'))throw new CloudError('mfa-unsupported','本人確認に利用するサインイン方法を選び直してください。');
        cancelMfa();const epoch=mfaEpoch,startedAt=now();
        try{
          if(method==='google'){const provider=new sdk.GoogleAuthProvider();provider.setCustomParameters({prompt:'select_account'});await sdk.reauthenticateWithPopup(user,provider);}
          else await sdk.reauthenticateWithCredential(user,sdk.EmailAuthProvider.credential(user.email,password));
        }catch(error){
          if(auth.currentUser?.uid!==uid||workspaceLocked||epoch!==mfaEpoch||ended)throw new CloudError('mfa-cancelled','本人確認を取り消しました。');
          return beginMfaChallenge(error,'stepup',epoch,uid,true,startedAt);
        }
        // An enrolled user must produce a second-factor challenge. A first-factor
        // only response must never count as completing step-up.
        throw new CloudError('mfa-challenge-required','認証アプリの確認が必要です。サインアウトして二段階認証で再ログインしてください。');
      });
    },
    beginMfaEnrollment({method,password}){
      return login(async()=>{
        assertWorkspaceUnlocked();assertNoPending();
        if(!totpEnrollmentSupported()||pendingMfa?.busy)throw new CloudError('mfa-unsupported','この公開設定では認証アプリを登録できません。');
        const user=requireActor(),uid=user.uid;
        if(mfaFactors(user)?.length!==0)throw new CloudError('mfa-already-enrolled','登録済みの認証方法があります。管理者に確認してください。');
        if(!current.mfaProviders.includes(method==='google'?'google.com':'password'))throw new CloudError('mfa-unsupported','本人確認に利用するサインイン方法を選び直してください。');
        cancelMfa();const epoch=mfaEpoch;
        let result;
        if(method==='google'){
          const provider=new sdk.GoogleAuthProvider();provider.setCustomParameters({prompt:'select_account'});
          result=await sdk.reauthenticateWithPopup(user,provider);
        }else result=await sdk.reauthenticateWithCredential(user,sdk.EmailAuthProvider.credential(user.email,password));
        if(result.user.uid!==uid||auth.currentUser?.uid!==uid||!auth.currentUser.emailVerified||mfaFactors(auth.currentUser)?.length!==0||epoch!==mfaEpoch||workspaceLocked||ended)
          throw new CloudError('mfa-cancelled','本人確認が変更されました。最初からやり直してください。');
        const session=await sdk.multiFactor(auth.currentUser).getSession();
        const secret=await sdk.TotpMultiFactorGenerator.generateSecret(session);
        if(auth.currentUser?.uid!==uid||epoch!==mfaEpoch||workspaceLocked||ended||typeof secret.secretKey!=='string'||!secret.secretKey||secret.secretKey.length>1024||secret.codeLength!==6)
          throw new CloudError('mfa-cancelled','認証アプリの登録情報を確認できませんでした。');
        const sdkDeadline=Date.parse(secret.enrollmentCompletionDeadline);
        const expiresAt=Math.min(now()+5*60_000,Number.isFinite(sdkDeadline)?sdkDeadline:0);
        if(expiresAt<=now())throw new CloudError('mfa-expired','登録の有効期限が切れました。');
        armMfa({mode:'enroll',uid,secret,expiresAt,busy:false,cancelled:false},{id:epoch,secretKey:secret.secretKey,expiresAt,codeLength:secret.codeLength,
          algorithm:secret.hashingAlgorithm,interval:secret.codeIntervalSeconds});
      });
    },
    completeMfaEnrollment(code){
      return login(async()=>{
        assertWorkspaceUnlocked();
        const session=requireMfa('enroll'),user=requireActor();
        if(user.uid!==session.uid||mfaFactors(user)?.length!==0||!validMfaCode(code,session.secret.codeLength))throw new CloudError('mfa-invalid','本人確認と6桁の確認コードを確認してください。');
        session.busy=true;
        let enrolled=false;
        try{
          const assertion=sdk.TotpMultiFactorGenerator.assertionForEnrollment(session.secret,code);
          await sdk.multiFactor(user).enroll(assertion,'NP POS 認証アプリ');
          enrolled=true;
        }catch(error){
          if(['auth/invalid-multi-factor-session','auth/session-expired','auth/invalid-session-info','auth/requires-recent-login'].includes(error.code)||session.expiresAt<=now())cancelMfa('enroll');
          throw error;
        }finally{
          session.busy=false;
          if(enrolled||session.cancelled)cancelMfa('enroll');
        }
        // Enrollment is a completed provider action; never retry it after
        // a token-refresh failure. Refresh the account before another attempt.
        try{await sdk.reload(user);await user.getIdToken(true);await handleAuth(auth.currentUser);}
        catch{patch({mfaFactorCount:null});throw new CloudError('mfa-refresh','登録の結果を確認するため、再度サインインしてください。');}
      });
    },
    async registerEmail(email, password) {
      return login(async () => {
        cancelMfa();
        const { user } = await sdk.createUserWithEmailAndPassword(auth, email.trim(), password);
        await handleAuth(user);
        await sdk.sendEmailVerification(user);
      });
    },
    resetPassword(email) { return login(() => sdk.sendPasswordResetEmail(auth, email.trim())); },
    sendVerification() {
      return login(() => {
        if (!auth.currentUser) throw new CloudError('auth-required', 'ログインし直してください。');
        return sdk.sendEmailVerification(auth.currentUser);
      });
    },
    refreshAuth() {
      return login(async () => {
        const user = auth.currentUser;
        if (user) {
          await sdk.reload(user);
          await user.getIdToken(true);
        }
        await handleAuth(auth.currentUser);
      });
    },
    async signOut(options) {
      await leaveStore(options);
      cancelMfa();
      patch({ user: null, userVerified: false, stores: [], status: 'signed-out', error: '',mfaRequirement:null });
      if (auth) await sdk.signOut(auth);
    },
    listStores,
    storeOverview(month) { return request('/stores/overview'+(month?`?month=${encodeURIComponent(month)}`:'')); },
    async operationsGuide(topic) {
      const scope = activeScope;
      const result = await request(`${storePath(scope)}/guide`,topic ? {method:'POST',body:{topic}} : undefined);
      assertScope(scope);
      return result;
    },
    async readScopedCustomerProfile(customerId,revision){
      const scope=activeScope;assertScope(scope);const roleSerial=scope.roleSerial,role=current.store?.role;
      const check=()=>{assertWorkspaceUnlocked();assertScope(scope);
        if(scope.cold||current.status!=='synced'||current.pending||current.restricted||roleSerial!==scope.roleSerial||!['admin','manager'].includes(role)||current.store?.role!==role||!current.liveScope?.commands.includes('saveCustomer'))throw new CloudError('forbidden','顧客情報を表示できません。オンラインで最新の店舗情報を確認してください。',403);
        if(!Number.isSafeInteger(revision)||revision!==current.revision||!current.state?.customers?.some(row=>row.id===customerId&&!row.restricted))throw new CloudError('revision-conflict',conflictMessage,409);
      };
      check();const result=await request(`${storePath(scope)}/customer-profile?${new URLSearchParams({customer:customerId,revision:String(revision)})}`);check();
      const row=result?.customer;
      if(result?.revision!==revision||result.role!==role||row?.id!==customerId||row.restricted===true||typeof row.name!=='string'||!isCustomerPhoto(row.photo)||row.bottleKeeps!==undefined&&(!Array.isArray(row.bottleKeeps)||row.bottleKeeps.length>30||row.bottleKeeps.some(bottle=>!bottle||!isCustomerPhoto(bottle.photo))))throw new CloudError('invalid-response','顧客情報の取得結果を確認できませんでした。');
      return row;
    },
    listStoreGroups() { return request('/groups'); },
    createStoreGroup(name) { return request('/groups', { method: 'POST', body: { name } }); },
    renameStoreGroup(id, name) { return request(`/groups/${encodeURIComponent(id)}`, { method: 'PATCH', body: { name } }); },
    setGroupStore(id, storeId, attach) {
      return request(`/groups/${encodeURIComponent(id)}/stores/${encodeURIComponent(storeId)}`, { method: attach ? 'PUT' : 'DELETE' });
    },
    inviteGroupMember(id, email, role) {
      return request(`/groups/${encodeURIComponent(id)}/members`, { method: 'POST', body: { email, role } });
    },
    changeGroupMember(id, uid, role) {
      return request(`/groups/${encodeURIComponent(id)}/members/${encodeURIComponent(uid)}`,
        role === undefined ? { method: 'DELETE' } : { method: 'PATCH', body: { role } });
    },
    revokeGroupInvite(id, inviteId) {
      return request(`/groups/${encodeURIComponent(id)}/invites/${encodeURIComponent(inviteId)}`, { method: 'DELETE' });
    },
    async createStore(name) {
      const { store } = await request('/stores', { method: 'POST', body: { name } });
      await listStores();
      return store;
    },
    enterStore,
    leaveStore,
    submit,
    migrate,
    async listArchiveHistory({date,before,after,start,end,revision,limit=30}={}) {
      const scope=activeScope;
      assertScope(scope);
      const roleSerial=scope.roleSerial;
      const assertAdmin=()=>{
        assertWorkspaceUnlocked();
        if(current.store?.role!=='admin'||roleSerial!==scope.roleSerial||current.restricted||scope.cold)throw new CloudError('forbidden','締め済み履歴の表示には店舗管理者の権限が必要です。',403);
      };
      assertAdmin();
      const query=new URLSearchParams({limit:String(limit)});
      for(const [key,value] of Object.entries({before,after,start,end,revision}))if(value!=null)query.set(key,String(value));
      const result=await request(`${storePath(scope)}/archive${date?`/${encodeURIComponent(date)}`:''}?${query}`);
      assertScope(scope);assertAdmin();
      if(!Number.isSafeInteger(result?.revision)||result.revision<0||revision!=null&&revision!==result.revision
        ||(date!=null?(result?.day?.date!==date||!Array.isArray(result?.tickets)||result.tickets.length>limit):(!Array.isArray(result?.days)||result.days.length>limit)))throw new CloudError('invalid-response','締め済み履歴の取得結果を確認できませんでした。');
      return result;
    },
    async inspectClosedHistory(){
      const scope=activeScope;assertScope(scope);const roleSerial=scope.roleSerial;
      const assertAdmin=()=>{assertWorkspaceUnlocked();if(current.store?.role!=='admin'||roleSerial!==scope.roleSerial||current.restricted||scope.cold)throw new CloudError('forbidden','店舗管理者の権限が必要です。',403);};
      assertAdmin();const result=await request(`${storePath(scope)}/ledger`);assertScope(scope);assertAdmin();
      if(!Number.isSafeInteger(result?.revision)||result.revision<0||(!(result.closedDays===null&&result.fullStateAvailable===false)&&(!Number.isSafeInteger(result.closedDays)||result.closedDays<0)))throw new CloudError('invalid-response','保存容量の確認結果を取得できませんでした。');
      const usage=result.revision===current.revision?current.storage:null;
      return {...result,...(usage?.normalizedHistory&&Number.isSafeInteger(usage.liveBytes)&&!Number.isSafeInteger(result.liveBytes)&&{liveBytes:usage.liveBytes,liveMaxBytes:usage.liveMaxBytes,historyMaxBytes:usage.historyMaxBytes,fullStateMaxBytes:usage.fullStateMaxBytes,fullStateAvailable:usage.fullStateAvailable})};
    },
    compactClosedHistory(input){return compactStorage(input,'history');},
    compactCustomerMedia(input){return compactStorage(input,'media');},
    compactStateEntities(input){return compactStorage(input,'entities');},
    compactInventoryLedger(input){return compactStorage(input,'inventory');},
    compactOperationalLedger(input){return compactStorage(input,'operational');},
    compactOperationalRelations(input){return compactStorage(input,'relations');},
    compactActiveTicketScope(input){return compactStorage(input,'active-tickets');},
    compactStreamedArchive(input){return compactStorage(input,'streamed-archive');},
    compactPrintLedger(input){return compactStorage(input,'print-ledger');},
    compactDeepRelations(input){return compactStorage(input,'deep-relations');},
    compactMasterIntegrity(input){return compactStorage(input,'master-integrity');},
    compactConfigRuleScope(input){return compactStorage(input,'config-rule-scope');},
    compactProfileRules(input){return compactStorage(input,'profile-rules');},
    compactTargetedTicketScope(input){return compactStorage(input,'targeted-tickets');},
    async focusTicket(id){
      const scope=activeScope;assertScope(scope);assertWorkspaceUnlocked();
      if(!isOnline()||scope.cold||current.status!=='synced'||current.conflict||scope.queue.length)throw new CloudError('sync-required','オンラインで最新の伝票を取得してください。');
      if(typeof id!=='string'||!current.state?.tickets.some(row=>row.id===id))throw new CloudError('native-ticket-focus','利用中の伝票を選択してください。');
      const requestToken={};scope.focusRequest=requestToken;scope.focusTicketId=id;stopRevisionWait();
      try{return await refreshStore(scope,{force:true,allowPatch:false});}
      catch(error){
        // A failed large-receipt focus must not poison later floor polling.
        // Do not clear a newer selection made while this request was pending.
        if(scope===activeScope&&scope.focusRequest===requestToken&&scope.focusTicketId===id)scope.focusTicketId=null;
        throw error;
      }finally{if(scope.focusRequest===requestToken)delete scope.focusRequest;if(scope===activeScope)schedule(nextRefreshDelay(scope));}
    },
    compactNativeTickets(input){return compactStorage(input,'tickets');},
    compactWorkSchedule(input){return compactStorage(input,'schedule');},
    compactAttendanceLedger(input){return compactStorage(input,'attendance');},
    async readScopedStaffPayrollMonth({month,personId}){
      const scope=activeScope;assertScope(scope);assertWorkspaceUnlocked();const revision=current.revision,roleSerial=scope.roleSerial;
      if(current.store?.role!=='admin'||scope.cold||current.restricted)throw new CloudError('forbidden','店舗管理者の権限が必要です。',403);
      const result=await request(`${storePath(scope)}/ledger/staff-payroll-month?${new URLSearchParams({month,person:personId})}`);
      assertScope(scope);assertWorkspaceUnlocked();
      if(scope.roleSerial!==roleSerial||current.store?.role!=='admin'||current.revision!==revision||result?.revision!==revision||result.personId!==personId||result.month!==month||!['preview','draft','final'].includes(result.status)||result.pay?.personId!==personId||result.pay?.month!==month||!Number.isSafeInteger(result.pay.net))throw new CloudError('invalid-response','給与試算の保存内容を確認してください。');
      return result;
    },
    async readMasterCatalog({section,recordId,revision}){
      const scope=activeScope;assertScope(scope);assertWorkspaceUnlocked();const roleSerial=scope.roleSerial;
      if(current.store?.role!=='admin'||current.restricted||scope.cold||current.revision!==revision)throw new CloudError('master-catalog-query','最新の店舗管理者の保存版でマスターを検索してください。');
      const params=new URLSearchParams({section,record:recordId,revision:String(revision)});
      const result=await request(`${storePath(scope)}/ledger/master-record?${params}`);assertScope(scope);assertWorkspaceUnlocked();
      if(current.store?.role!=='admin'||scope.roleSerial!==roleSerial||current.revision!==revision||result?.revision!==revision||result.section!==section||result.recordId!==recordId||result.value!==null&&result.value?.id!==recordId)throw new CloudError('revision-conflict','最新のマスター情報を取得してください。');
      return result;
    },
    async readRelationalExportManifest(revision){
      const scope=activeScope;assertScope(scope);assertWorkspaceUnlocked();const roleSerial=scope.roleSerial;
      if(scope.cold||current.restricted||current.store?.role!=='admin'||current.revision!==revision)throw new CloudError('export-revision','最新の店舗管理者の保存版を確認してください。');
      const result=await request(`${storePath(scope)}/ledger/export-manifest?revision=${revision}`);assertScope(scope);assertWorkspaceUnlocked();
      if(scope.roleSerial!==roleSerial||current.revision!==revision||current.store?.role!=='admin'||result?.revision!==revision||result.storeId!==current.store.id)throw new CloudError('export-stale','保存版を再取得してください。');
      return result;
    },
    async readRelationalExportPage({table,revision,after=null,limit=500}){
      const scope=activeScope;assertScope(scope);assertWorkspaceUnlocked();const roleSerial=scope.roleSerial;
      if(scope.cold||current.restricted||current.store?.role!=='admin'||current.revision!==revision)throw new CloudError('export-stale','最新の保存版を確認してください。');
      const params=new URLSearchParams({table,revision:String(revision),limit:String(limit)});if(after!==null)params.set('after',after);
      const result=await request(`${storePath(scope)}/ledger/export-page?${params}`);assertScope(scope);assertWorkspaceUnlocked();
      if(scope.roleSerial!==roleSerial||current.revision!==revision||current.store?.role!=='admin'||result?.revision!==revision||result.table!==table)throw new CloudError('export-stale','営業データが変更されました。書き出しをやり直してください。');
      return result;
    },
    async readBookingHistory({revision,date,after=null,limit=30}){
      const scope=activeScope;assertScope(scope);assertWorkspaceUnlocked();const roleSerial=scope.roleSerial;
      if(scope.cold||current.restricted||current.revision!==revision)throw new CloudError('booking-ledger-stale','予約履歴の最新保存版を確認してください。');
      const params=new URLSearchParams({revision:String(revision),date,limit:String(limit)});if(after!==null)params.set('after',String(after));
      const result=await request(`${storePath(scope)}/ledger/booking-history?${params}`);assertScope(scope);assertWorkspaceUnlocked();
      if(scope.roleSerial!==roleSerial||current.revision!==revision||result?.revision!==revision||!Array.isArray(result.records)||result.records.length>limit||result.records.some(row=>row.date!==date||!['seated','cancelled','noShow','left'].includes(row.status))||(result.nextAfter!==null&&(!Number.isSafeInteger(result.nextAfter)||result.nextAfter<0||after!==null&&result.nextAfter>=after)))throw new CloudError('booking-ledger-stale','予約履歴の保存版を再取得してください。');
      return result;
    },
    async readPrintHistory(query){
      const scope=activeScope;assertScope(scope);assertWorkspaceUnlocked();const roleSerial=scope.roleSerial,revision=current.revision;
      if(scope.cold||current.restricted||query.revision!==revision)throw new CloudError('print-ledger-stale','印刷履歴の最新保存版を確認してください。');
      const params=new URLSearchParams(Object.entries(query).filter(([,v])=>v!==null&&v!==undefined).map(([k,v])=>[k,k==='latest'?'1':String(v)]));
      const result=await request(`${storePath(scope)}/ledger/print-history?${params}`);assertScope(scope);assertWorkspaceUnlocked();
      if(scope.roleSerial!==roleSerial||current.revision!==revision||result?.revision!==revision||(query.latest?(!result||!Object.hasOwn(result,'record')):!Array.isArray(result?.records)))throw new CloudError('print-ledger-stale','印刷履歴の保存版を再取得してください。');
      if(query.latest){if(result.record!==null&&(result.record.ticketId!==query.ticketId||result.record.date!==query.date||result.record.kind!==query.kind||result.record.version!==query.version||!Number.isSafeInteger(result.firstAt)))throw new CloudError('invalid-response','印刷履歴の内容を確認してください。');}
      else if(!Number.isSafeInteger(result.total)||result.total<0||result.records.length>30||result.records.some(row=>row.date!==query.date)||(result.nextAfter!==null&&(!Number.isSafeInteger(result.nextAfter)||result.nextAfter!==(query.after??0)+result.records.length)) )throw new CloudError('invalid-response','印刷履歴の内容を確認してください。');
      return result;
    },
    async readStoreConfig({section,field=null,revision}){
      const scope=activeScope;assertScope(scope);assertWorkspaceUnlocked();const roleSerial=scope.roleSerial;
      if(current.store?.role!=='admin'||current.restricted||scope.cold||current.revision!==revision)throw new CloudError('store-config-query','最新の店舗管理者の保存版で設定を検索してください。');
      const params=new URLSearchParams({section,revision:String(revision)});if(field!==null)params.set('field',field);
      const result=await request(`${storePath(scope)}/ledger/store-config?${params}`);assertScope(scope);assertWorkspaceUnlocked();
      if(current.store?.role!=='admin'||scope.roleSerial!==roleSerial||current.revision!==revision||result?.revision!==revision||result.section!==section||result.field!==field||!Object.hasOwn(result,'value'))throw new CloudError('invalid-response','最新の店舗設定を取得してください。');
      return result;
    },
    async readConfigRule({section,recordId,versionId=null,effectiveDate=null,page=false,start=null,end=null,before=null,revision}){
      const scope=activeScope;assertScope(scope);assertWorkspaceUnlocked();const roleSerial=scope.roleSerial;
      if(current.store?.role!=='admin'||current.restricted||scope.cold||current.revision!==revision)throw new CloudError('config-rule-query','最新の店舗管理者の保存版で設定を検索してください。');
      const params=new URLSearchParams({section,record:recordId,revision:String(revision)});
      if(versionId)params.set('version',versionId);
      if(effectiveDate)params.set('effectiveDate',effectiveDate);
      if(page){params.set('page','1');for(const [key,value] of Object.entries({start,end,before}))if(value!==null)params.set(key,String(value));}
      const result=await request(`${storePath(scope)}/ledger/config-rule?${params}`);assertScope(scope);assertWorkspaceUnlocked();
      if(current.store?.role!=='admin'||scope.roleSerial!==roleSerial||current.revision!==revision||result?.revision!==revision||result.section!==section||result.recordId!==recordId||result.versionId!==versionId||result.value!==null&&(typeof result.value!=='object'||Array.isArray(result.value)||versionId&&result.value.id!==versionId))throw new CloudError('revision-conflict','最新の設定情報を取得してください。');
      if(effectiveDate&&(result.effectiveDate!==effectiveDate||result.value!==null&&(result.value.effectiveDate!==effectiveDate||!['version','baseline'].includes(result.value.source)||result.value.source==='version'&&result.value.version?.id!==result.value.versionId||result.value.source==='baseline'&&(result.value.version!==null||result.value.versionId!==null))))throw new CloudError('invalid-response','適用日の設定情報が一致しません。');
      if(page){
        const v=result.value;
        if(result.page!==true||!v||v.start!==start||v.end!==end||v.before!==before||!Array.isArray(v.versions)||v.versions.length>20||v.versions.some((row,i)=>!row||typeof row.id!=='string'||!Number.isSafeInteger(row.ordinal)||row.ordinal<0||i>0&&row.ordinal>=v.versions[i-1].ordinal||before!==null&&row.ordinal>=before||typeof row.effectiveFrom!=='string'||start&&row.effectiveFrom<start||end&&row.effectiveFrom>end||typeof row.pending!=='boolean')||v.nextBefore!==null&&(v.versions.length!==20||v.nextBefore!==v.versions.at(-1).ordinal))throw new CloudError('invalid-response','設定履歴の一覧が一致しません。');
      }
      return result;
    },
    async readOperationalRecords(query){
      const scope=activeScope;assertScope(scope);const roleSerial=scope.roleSerial;
      const assertAdmin=()=>{assertWorkspaceUnlocked();if(current.store?.role!=='admin'||roleSerial!==scope.roleSerial||current.restricted||scope.cold)throw new CloudError('forbidden','店舗管理者の権限が必要です。',403);};
      assertAdmin();
      if(query.revision!==current.revision)throw new CloudError('revision-conflict','最新の保存番号で業務記録を検索してください。',409);
      const params=new URLSearchParams({kind:query.kind,revision:String(query.revision),limit:'20'});
      for(const [k,v] of Object.entries({record:query.id,ticket:query.parent,person:query.person,start:query.start,end:query.end,after:query.after}))if(v!=null)params.set(k,String(v));
      const result=await request(`${storePath(scope)}/ledger/operational-records?${params}`);assertScope(scope);assertAdmin();
      if(current.revision!==query.revision)throw new CloudError('revision-conflict','保存版が更新されました。検索をやり直してください。',409);
      return result;
    },

    async listInventoryLedger({stockId,start,end,before,revision,limit=30}={}){
      const scope=activeScope;assertScope(scope);const roleSerial=scope.roleSerial;
      const assertAdmin=()=>{assertWorkspaceUnlocked();if(current.store?.role!=='admin'||current.restricted||scope.cold||roleSerial!==scope.roleSerial)throw new CloudError('forbidden','在庫履歴の分割表示には店舗管理者の権限が必要です。',403);};
      assertAdmin();const query=new URLSearchParams({limit:String(limit)});
      for(const [key,value] of Object.entries({stock:stockId,start,end,before,revision}))if(value!=null&&value!=='')query.set(key,String(value));
      const result=await request(`${storePath(scope)}/inventory-ledger?${query}`);assertScope(scope);assertAdmin();
      if(result?.source==='unavailable')return result;
      if(result?.source!=='indexed'||!Number.isSafeInteger(result.revision)||revision!=null&&result.revision!==revision||!Array.isArray(result.records)||result.records.length>limit||result.records.some((row,index)=>!Number.isSafeInteger(row.ordinal)||!row.movement||index>0&&row.ordinal>=result.records[index-1].ordinal))throw new CloudError('invalid-response','在庫履歴の取得結果を確認できませんでした。');
      return result;
    },
    async readInventoryRangeSummary(range,revision){
      const scope=activeScope;assertScope(scope);const roleSerial=scope.roleSerial;
      const check=()=>{assertWorkspaceUnlocked();assertScope(scope);
        if(current.store?.role!=='admin'||current.restricted||scope.cold||scope.roleSerial!==roleSerial)throw new CloudError('forbidden','在庫原価の集計には店舗管理者の権限が必要です。',403);
        if(current.status!=='synced'||current.pending)throw new CloudError('sync-required','最新の店舗データを取得してください。',409);
      };
      check();if(!validInventorySummaryRange(range)||!Number.isSafeInteger(revision)||revision<=0)throw new CloudError('invalid-inventory-summary','366日以内の営業日と在庫履歴版を指定してください。');
      const query=new URLSearchParams({start:range.start,end:range.end,revision:String(revision)});
      if(range.stockId)query.set('stock',range.stockId);
      const result=await request(`${storePath(scope)}/inventory-ledger/summary?${query}`);check();
      try{return verifyInventorySummary(result,range,revision);}catch(error){throw new CloudError('invalid-response',error.message);}
    },
    async listScopedAccountingRange(range){
      const scope=activeScope;assertScope(scope);const roleSerial=scope.roleSerial,revision=current.revision;
      const check=()=>{assertWorkspaceUnlocked();assertScope(scope);
        if(current.store?.role!=='admin'||current.restricted||scope.cold||scope.roleSerial!==roleSerial)throw new CloudError('forbidden','締め済み会計の出力には店舗管理者の権限が必要です。',403);
        if(current.status!=='synced'||current.pending||current.revision!==revision||!Number.isSafeInteger(revision)||revision<=0)throw new CloudError('revision-conflict','最新の店舗データを取得してから出力してください。',409);
      };
      check();if(!validAccountingRange(range))throw new CloudError('ledger-accounting-invalid','366日以内の期間と出力形式を指定してください。');
      const query=new URLSearchParams({start:range.start,end:range.end,format:range.format,revision:String(revision)});
      const result=await request(`${storePath(scope)}/ledger/accounting-range?${query}`);check();
      try{
        if(!['stored','indexed'].includes(result?.source)||result.revision!==revision||current.liveScope&&result.historyRevision!==current.historyRevision)throw new Error();
        return verifyScopedAccounting(result,range);
      }catch{throw new CloudError('invalid-response','締め済み会計CSVの取得結果を確認できませんでした。');}
    },
    async readScopedCastPayrollMonth(selection){
      const scope=activeScope;assertScope(scope);const roleSerial=scope.roleSerial;
      const assertAdmin=()=>{assertWorkspaceUnlocked();if(current.store?.role!=='admin'||!current.liveScope||current.restricted||roleSerial!==scope.roleSerial||scope.cold||current.status!=='synced'||current.pending)
        throw new CloudError('forbidden','給与月の集計には店舗管理者権限と同期が必要です。',403);};
      assertAdmin();
      if(!validCastPayrollSelection(selection))throw new CloudError('cast-payroll-invalid','給与月とキャストを指定してください。');
      const revision=current.revision,historyRevision=current.historyRevision;
      const query=new URLSearchParams({month:selection.month,cast:selection.castId});
      const result=await request(`${storePath(scope)}/ledger/cast-payroll-month?${query}`);assertScope(scope);assertAdmin();
      if(revision!==current.revision||historyRevision!==current.historyRevision)throw new CloudError('ledger-payroll-stale','営業データが更新されました。給与を再集計してください。');
      try{return verifyScopedCastPayrollPreview(result,selection,revision,historyRevision);}
      catch{throw new CloudError('invalid-response','給与月の集計結果を確認できませんでした。');}
    },
    async listScopedPayrollRange(range){
      const scope=activeScope;assertScope(scope);const roleSerial=scope.roleSerial;
      const assertAdmin=()=>{assertWorkspaceUnlocked();if(current.store?.role!=='admin'||current.restricted||roleSerial!==scope.roleSerial||scope.cold)throw new CloudError('forbidden','給与期間集計には店舗管理者の権限が必要です。',403);};
      assertAdmin();
      if(!validPayrollRangeRequest(range))throw new CloudError('ledger-payroll-invalid','開始日・終了日（366日以内）と給与区分を指定してください。');
      const query=new URLSearchParams({start:range.start,end:range.end,kind:range.kind??'all'});
      const result=await request(`${storePath(scope)}/ledger/payroll-range?${query}`);assertScope(scope);assertAdmin();
      try{if(!['stored','indexed'].includes(result?.source))throw new Error();return verifyScopedPayrollRange(result,range);}
      catch{throw new CloudError('invalid-response','給与期間の集計結果を確認できませんでした。');}
    },
    async listClosedPeriod({start,end,revision}={}) {
      const scope=activeScope;assertScope(scope);const roleSerial=scope.roleSerial;
      const assertAdmin=()=>{assertWorkspaceUnlocked();if(current.store?.role!=='admin'||current.restricted||roleSerial!==scope.roleSerial||scope.cold)throw new CloudError('forbidden','締め済み期間集計には店舗管理者の権限が必要です。',403);};
      assertAdmin();const query=new URLSearchParams({start,end});if(revision!=null)query.set('revision',String(revision));
      const result=await request(`${storePath(scope)}/ledger/period?${query}`);assertScope(scope);assertAdmin();
      if(result?.source!=='indexed'||result.start!==start||result.end!==end||!Number.isSafeInteger(result.revision)||revision!=null&&result.revision!==revision||
        !Array.isArray(result.rows)||result.rows.length>366||result.days!==result.rows.length||!result.totals||!result.missing)throw new CloudError('invalid-response','締め済み期間集計を確認できませんでした。');
      try{const verified=aggregateClosedPeriod(result.rows,start,end);return {source:result.source,revision:result.revision,...verified};}
      catch{throw new CloudError('invalid-response','締め済み期間集計を確認できませんでした。');}
    },
    async listClosedLedger({date,kind='day',record,after,revision,limit=30}={}) {
      const scope=activeScope;assertScope(scope);
      const roleSerial=scope.roleSerial;
      const assertAdmin=()=>{
        assertWorkspaceUnlocked();
        if(current.store?.role!=='admin'||current.restricted||roleSerial!==scope.roleSerial||scope.cold)throw new CloudError('forbidden','締め済み伝票の表示には店舗管理者の権限が必要です。',403);
      };
      assertAdmin();
      const query=new URLSearchParams({kind,limit:String(limit)});
      for(const [key,value] of Object.entries({record,after,revision}))if(value!=null)query.set(key,String(value));
      const result=await request(`${storePath(scope)}/ledger/${encodeURIComponent(date)}?${query}`);
      assertScope(scope);assertAdmin();
      if(result.date!==date||result.kind!==kind||!Number.isSafeInteger(result.revision)||revision!=null&&result.revision!==revision||
        (kind==='day'?!result.day:!Array.isArray(result.records)))throw new CloudError('invalid-response','締め済み伝票の取得結果を確認できませんでした。');
      return result;
    },
    async listAudit({before,limit,ticketId,registerDate,date,actorQuery,actionQuery} = {}) {
      const scope = activeScope;
      assertScope(scope);
      const roleSerial = scope.roleSerial;
      const assertAdmin = () => {
        if (current.store?.role !== 'admin' || roleSerial !== scope.roleSerial) {
          throw new CloudError('forbidden', '監査ログの表示には店舗管理者の権限が必要です。', 403);
        }
      };
      assertAdmin();
      const query = new URLSearchParams();
      if (before != null) query.set('before', before);
      if (limit != null) query.set('limit', limit);
      if (ticketId != null) query.set('ticketId',ticketId);
      if (registerDate != null) query.set('registerDate',registerDate);
      for (const [key,value] of Object.entries({date,actorQuery,actionQuery})) if (value) query.set(key,value);
      const suffix = query.size ? `?${query}` : '';
      const result = await request(`${storePath(scope)}/audit${suffix}`);
      assertScope(scope);
      assertAdmin();
      if(!Array.isArray(result.events)||!(result.nextBefore===null||Number.isSafeInteger(result.nextBefore)
        &&result.nextBefore>0&&(before==null||result.nextBefore<before))){
        throw new CloudError('invalid-response','監査ログの取得結果を確認できませんでした。');
      }
      return result;
    },
    async listSecurityAudit({groupId,before,limit=30}={}) {
      const uid=current.user?.uid;
      const query=new URLSearchParams({limit:String(limit)});
      if (before) query.set('before',before);
      if (groupId) {
        const data=await request(`/groups/${encodeURIComponent(groupId)}/security-audit?${query}`);
        if (current.user?.uid!==uid) throw new CloudError('forbidden','ログイン状態が変わりました。',403);
        return data;
      }
      const scope=activeScope; assertScope(scope);
      const roleSerial=scope.roleSerial;
      if (current.store?.role!=='admin') throw new CloudError('forbidden','店舗管理者の権限が必要です。',403);
      const data=await request(`${storePath(scope)}/security-audit?${query}`);
      assertScope(scope);
      if (scope.roleSerial!==roleSerial||current.store?.role!=='admin') throw new CloudError('forbidden','店舗管理者の権限が必要です。',403);
      return data;
    },
    async settlementFacts({start,end}) {
      const scope=activeScope; assertScope(scope);
      const roleSerial=scope.roleSerial;
      const assertAdmin=()=>{
        if(current.store?.role!=='admin'||scope.roleSerial!==roleSerial)throw new CloudError('forbidden','店舗管理者の権限が必要です。',403);
      };
      assertAdmin();
      if(current.status!=='synced'||current.pending||current.conflict)throw new CloudError('sync-required','未同期の操作を解消してから出力してください。',409);
      const data=await request(`${storePath(scope)}/settlement-facts?${new URLSearchParams({start,end})}`);
      assertScope(scope);assertAdmin();
      return data;
    },
    listMembers() { return request(`${storePath()}/members`); },
    lineSettings() { return request(`${storePath()}/line-notifications`); },
    linePairing() { return request(`${storePath()}/line-notifications/pairing`); },
    beginLinePairing() { return request(`${storePath()}/line-notifications/pairing`,{method:'POST'}); },
    confirmLinePairing(pairing) { return request(`${storePath()}/line-notifications/pairing`,{method:'PATCH',body:pairing}); },
    saveLineSettings(settings) { return request(`${storePath()}/line-notifications`,{method:'PATCH',body:settings}); },
    queueLineTest() { return request(`${storePath()}/line-notifications/test`,{method:'POST'}); },
    inviteMember(email, role) { return request(`${storePath()}/members`, { method: 'POST', body: { email, role } }); },
    updateMember(uid, role) { return request(`${storePath()}/members/${encodeURIComponent(uid)}`, { method: 'PATCH', body: { role } }); },
    removeMember(uid) { return request(`${storePath()}/members/${encodeURIComponent(uid)}`, { method: 'DELETE' }); },
    restoreGroupMember(uid) { return request(`${storePath()}/members/${encodeURIComponent(uid)}`, { method: 'PUT' }); },
    cancelInvite(id) { return request(`${storePath()}/invites/${encodeURIComponent(id)}`, { method: 'DELETE' }); },
    async retrySync() {
      assertWorkspaceUnlocked();
      stopRevisionWait();
      const scope = activeScope;
      assertScope(scope);
      if (scope.cold) {
        if (!isOnline()) throw new CloudError('network-unavailable','インターネット接続を確認してください。');
        try { await revalidateOfflineScope(scope); }
        catch (error) { topicDenied(scope,error); throw error; }
      }
      await refreshQueue(scope);
      if(scope.queue[0]?.body.liveScope===true&&!current.state&&!current.historyReadOnly)return refreshStore(scope,{force:true});
      if (current.conflict || current.historyReadOnly) return refreshStore(scope);
      if (scope.queue.length) return sendPending(scope);
      return refreshStore(scope);
    },
    clearQueue,
  };
}
