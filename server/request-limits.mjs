import {prepared,resultRow} from './db-queries.mjs';
import {requireCondition} from './policy.mjs';
const windowMs=60000;
export const defaultReadLimit=180;
export const defaultWriteLimit=60;
export const defaultOwnerStoreLimit=100;
export function ownerStoreLimit(env={}){
  const value=Number(env.NP_POS_MAX_OWNED_STORES??defaultOwnerStoreLimit);
  return Number.isSafeInteger(value)&&value>=1&&value<=500?value:defaultOwnerStoreLimit;
}
export function requestLimitOptions(env={}){
  const within=(value,min,max,fallback)=>{const parsed=Number(value);return Number.isSafeInteger(parsed)&&parsed>=min&&parsed<=max?parsed:fallback;};
  return {readLimit:within(env.NP_POS_READ_LIMIT,30,600,defaultReadLimit),writeLimit:within(env.NP_POS_WRITE_LIMIT,10,300,defaultWriteLimit)};
}
// Separate budgets keep heavy reporting requests from blocking normal sales writes.
export async function consumeRequestLimit(db,actor,method,{now=Date.now(),readLimit=defaultReadLimit,writeLimit=defaultWriteLimit}={}){
  const bucket=method==='GET'?'read':'write';const limit=bucket==='read'?readLimit:writeLimit;
  const start=Math.floor(now/windowMs)*windowMs;
  const record=await resultRow(db,`INSERT INTO np_request_limits(uid,bucket,window_start,count) VALUES (?,?,?,1)
    ON CONFLICT(uid,bucket) DO UPDATE SET count=CASE WHEN window_start=excluded.window_start THEN count+1 ELSE 1 END,
    window_start=excluded.window_start WHERE np_request_limits.window_start<excluded.window_start
      OR (np_request_limits.window_start=excluded.window_start AND np_request_limits.count<?) RETURNING count`,actor.uid,bucket,start,limit);
  requireCondition(record,429,'request-limit','操作が集中しています。少し待ってからもう一度お試しください。');
  return {remaining:limit-record.count};
}
export async function pruneRequestLimits(db,{now=Date.now()}={}){
  // Bounded cleanup; entries do not accumulate across ordinary usage by the same account.
  await prepared(db,`DELETE FROM np_request_limits WHERE rowid IN (SELECT rowid FROM np_request_limits WHERE window_start<? ORDER BY window_start LIMIT 500)`,now-24*3600000).all();
}
