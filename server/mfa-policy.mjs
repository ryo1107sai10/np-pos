import {requireCondition} from './policy.mjs';

// These claims are read only from the Firebase JWT after signature, audience,
// issuer, expiry, and active-session checks by firebaseActor. Never use an
// account's enrolled-factor list or a browser-supplied boolean as proof.
const verifiedEvidence=Symbol('np-pos-verified-auth-evidence');
const policyModes=new Set(['off','admin','all']);
const clockTolerance=5;
const privilegedStoreSections=new Set(['migrate','members','invites','audit','archive','ledger','inventory-ledger','security-audit','line-notifications','settlement-facts']);
// A deliberately small allowlist of routine service operations. New commands
// default to step-up until reviewed. Ordinary live orders and settlement do not
// interrupt every customer; corrections, money movements, deletion, settings,
// approval, pay/finalization, and migration require recent TOTP when enabled.
const routineCommands=new Set([
  'staffClockIn','staffClockOut','castClockIn','castClockOut','castRequestShift','castRequestDailyPay',
  'seat','move','order','extend','extendOverdue','deposit','settle','depart','serve','kitchenStage','saveTicketNote','setCheckoutRequest',
  'beginTerminalPlan','beginTerminalAttempt','resolveTerminalAttempt',
  'issuePrintDocument','recordPrintResult','recordPrintDocumentResult','syncAutoExtensions','setTableAutoExtension',
  'pauseVisitAutoExtension','resumeVisitAutoExtension','setTicketCustomer','setTicketCompanion','changeCastRotation',
  'issueGuestOrderSession','revokeGuestOrderSession','reviewGuestOrderRequest','markFloorBookingArrival','saveFloorBooking','closeFloorBooking',
  'setMenuSoldOut','saveCustomer','saveShift','saveShiftBatch','requestDailyPay',
]);

export function mfaPolicy(env={}){
  const mode=env.NP_POS_MFA_MODE??'off';
  const sensitive=env.NP_POS_SENSITIVE_MFA??'0';
  const ageText=env.NP_POS_MFA_MAX_AGE_SECONDS??'300';
  const maxAge=typeof ageText==='string'&&/^\d{1,4}$/.test(ageText)?Number(ageText):NaN;
  requireCondition(policyModes.has(mode)&&['0','1'].includes(sensitive)&&maxAge>=60&&maxAge<=900,
    503,'mfa-policy-invalid','二段階認証の運用設定が無効です。店舗管理者に確認してください。');
  return Object.freeze({mode,sensitive:sensitive==='1',maxAge});
}

export function actorWithVerifiedMfa(actor,payload,env){
  const policy=mfaPolicy(env);
  const {auth_time:authTime,iat}=payload;
  const validTime=Number.isSafeInteger(authTime)&&authTime>0&&Number.isSafeInteger(iat)&&authTime<=iat+clockTolerance;
  const totp=payload.firebase?.sign_in_second_factor==='totp'&&validTime;
  const evidence=Object.freeze({policy,totp,authTime:validTime?authTime:null});
  // Internal non-enumerable symbol is not part of the API representation,
  // operation fingerprints, backup or audit records.
  return Object.defineProperty({...actor},verifiedEvidence,{value:evidence});
}

function requireTotp(evidence){
  requireCondition(evidence?.totp,403,'mfa-required','認証アプリによる二段階認証が必要です。「店舗・アカウント」で本人確認してください。');
}
export function enforceAdminMfa(actor,role){
  const evidence=actor?.[verifiedEvidence];
  if(evidence&&(evidence.policy.mode==='all'||evidence.policy.mode==='admin'&&['admin','owner'].includes(role)))requireTotp(evidence);
}
export function enforceRecentMfa(actor,now=Date.now()){
  const evidence=actor?.[verifiedEvidence];
  if(!evidence?.policy.sensitive)return;
  const age=Math.floor(now/1000)-evidence.authTime;
  requireCondition(evidence.totp&&age>=-clockTolerance&&age<=evidence.policy.maxAge,
    403,'mfa-recent-required','重要な操作には直近の二段階本人確認が必要です。「店舗・アカウント」で本人確認し、操作内容を再確認してから実行してください。');
}
export function enforceRouteMfa(actor,{method,kind,section=null,groupId=null,command=null}){
  // mode=all covers all authenticated routes; mode=admin also has exact-role
  // checks against the D1 membership for normal state access and event streams.
  enforceAdminMfa(actor,null);
  const write=method!=='GET';
  if(kind==='overview'||kind==='stores'&&write||kind==='group'&&(write||section==='security-audit')||
    kind==='store'&&privilegedStoreSections.has(section))enforceAdminMfa(actor,'admin');
  if(kind==='overview')return;
  const important=kind==='store'&&section==='settlement-facts'||write&&(
    kind==='stores'||kind==='group'||kind==='store'&&section!=='commands'&&section!=='guide'||
    kind==='store'&&section==='commands'&&command!==null&&!routineCommands.has(command?.type));
  if(important)enforceRecentMfa(actor);
}
