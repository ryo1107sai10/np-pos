import { ApiError, requireCondition } from './policy.mjs';
import { cloudConfig } from '../docs/cloud-config.mjs';

// Signature and project claims are verified before this function runs. The lookup
// is user-scoped; it needs no privileged service-account credential.
export async function requireActiveFirebaseSession(token,payload,env,{fetcher=fetch}={}) {
  const apiKey=env.FIREBASE_WEB_API_KEY ?? (env.FIREBASE_PROJECT_ID===cloudConfig.firebase.projectId ? cloudConfig.firebase.apiKey : null);
  requireCondition(apiKey,503,'auth-status-unavailable','アカウント状態を確認できません。');
  let response,body;
  try {
    response=await fetcher(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,{
      method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({idToken:token}),
      signal:AbortSignal.timeout(4000),
    });
    body=await response.json();
  } catch { throw new ApiError(503,'auth-status-unavailable','アカウント状態を確認できません。通信を確認してください。'); }
  if (!response.ok) {
    const reason=String(body?.error?.message ?? '').split(' : ')[0];
    if (['USER_DISABLED','USER_NOT_FOUND','INVALID_ID_TOKEN','TOKEN_EXPIRED','CREDENTIAL_TOO_OLD_LOGIN_AGAIN'].includes(reason)) {
      throw new ApiError(401,'session-revoked','ログインが無効になりました。もう一度ログインしてください。');
    }
    throw new ApiError(503,'auth-status-unavailable','アカウント状態を確認できません。少し待ってお試しください。');
  }
  const user=Array.isArray(body.users) && body.users.length===1 ? body.users[0] : null;
  requireCondition(user && user.localId===payload.sub && user.disabled!==true && user.emailVerified===true
    && typeof user.email==='string' && user.email.trim().toLowerCase()===payload.email.trim().toLowerCase(),
    401,'session-revoked','ログインが無効になりました。もう一度ログインしてください。');
  const validSince=typeof user.validSince==='string' && /^\d+$/.test(user.validSince) ? Number(user.validSince) : null;
  requireCondition(Number.isSafeInteger(validSince),503,'auth-status-unavailable','アカウント状態を確認できません。');
  requireCondition(payload.auth_time>=validSince,401,'session-revoked','ログインが無効になりました。もう一度ログインしてください。');
}
