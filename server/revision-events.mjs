import {readRows} from './db-queries.mjs';
import {ApiError,canOperate,requireCondition} from './policy.mjs';
import {enforceAdminMfa} from './mfa-policy.mjs';
import {isCustomRoleId} from '../docs/role-policy.mjs';

// A bounded long poll of the committed operation ledger. Notifications carry
// only revision numbers, never business data, operator IDs, or operation types.
export const revisionEventWindow=64;
export const maxRevisionWaitMs=8000;
const pollInterval=1000;
const streamRoles=new Set(['admin','manager','staff']);

export function revisionEventQuery(search){
  const number=(key,fallback)=>{
    const value=search.get(key);
    if(value===null)return fallback;
    requireCondition(/^\d+$/.test(value)&&Number.isSafeInteger(Number(value)),400,'invalid-event-cursor','同期の表示位置を確認してください。');
    return Number(value);
  };
  return {after:number('after',null),role:search.get('role'),profileId:search.get('profile'),waitMs:number('wait',maxRevisionWaitMs)};
}

function delay(ms,signal){
  return new Promise(resolve=>{
    if(signal?.aborted){resolve();return;}
    const finish=()=>{clearTimeout(timer);signal?.removeEventListener('abort',finish);resolve();};
    const timer=setTimeout(finish,ms);
    signal?.addEventListener('abort',finish,{once:true});
  });
}

export async function readRevisionEvents(db,actor,storeId,{after,role,profileId=null,waitMs=maxRevisionWaitMs}={},
  {signal,clock=Date.now,sleep=delay}={}){
  requireCondition(Number.isSafeInteger(after)&&after>=0&&streamRoles.has(role)&&
    (profileId===null||isCustomRoleId(profileId))&&Number.isSafeInteger(waitMs)&&waitMs>=0&&waitMs<=maxRevisionWaitMs,
  400,'invalid-event-cursor','同期の表示位置を確認してください。');
  const deadline=clock()+waitMs;
  const attempts=Math.ceil(waitMs/pollInterval)+1;
  for(let attempt=0;attempt<attempts;attempt++){
    if(signal?.aborted)throw new ApiError(499,'event-cancelled','同期接続を閉じました。');
    // Each iteration observes membership, scope, store revision, and ledger in
    // one authorized primary read. Revocation can never leave a subscription
    // authorized to read subsequent revisions, even when the cursor is stale.
    const primary=db.withSession?.('first-primary')??db;
    const rows=await readRows(primary,`WITH access AS (
      SELECT s.id,s.revision,m.role,p.profile_id FROM np_stores s
      JOIN np_store_access m ON m.store_id=s.id AND m.uid=?
      LEFT JOIN np_member_role_profiles p ON p.store_id=m.store_id AND p.uid=m.uid WHERE s.id=?
    ) SELECT a.revision AS head,a.role,a.profile_id,o.revision AS event_revision FROM access a
      LEFT JOIN np_operations o ON o.store_id=a.id AND a.role=? AND a.profile_id IS ?
        AND a.role IN ('admin','manager','staff') AND a.revision>? AND a.revision-?<=?
        AND o.revision>? AND o.revision<=a.revision
      ORDER BY o.revision`,actor.uid,storeId,role,profileId,after,after,revisionEventWindow,after);
    requireCondition(rows.length,403,'store-access','この店舗へのアクセス権がありません。');
    const {head,role:actualRole,profile_id:actualProfile}=rows[0];
    enforceAdminMfa(actor,actualRole);
    if(!canOperate(actualRole)||actualRole!==role||(actualProfile??null)!==profileId||head<after||head-after>revisionEventWindow)
      return {kind:'reset'};
    if(head>after){
      const revisions=rows.map(row=>row.event_revision);
      // A gap or pruned/restored ledger is a reset, not an invented event.
      if(revisions.length!==head-after||revisions.some((revision,index)=>revision!==after+index+1))return {kind:'reset'};
      return {kind:'revisions',cursor:head,revisions};
    }
    const remaining=deadline-clock();
    if(attempt===attempts-1||remaining<=0)return {kind:'idle',cursor:after};
    await sleep(Math.min(pollInterval,remaining),signal);
  }
}
