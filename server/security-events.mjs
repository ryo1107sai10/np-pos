import { prepared, readRows } from './db-queries.mjs';
import { verifySecurityEventPage } from './security-seals.mjs';
import { requireCondition } from './policy.mjs';

// D1 batch is one atomic transaction. Context never survives a successful batch,
// and a failed statement rolls back both its audit rows and authorization change.
export async function securityBatch(db,actor,action,statements) {
  const results = await db.batch([
    prepared(db,`INSERT INTO np_security_context(singleton,actor_uid,actor_email,action,request_id,recorded_at)
      VALUES (1,?,?,?,?,?)`,actor.uid,actor.email,action,crypto.randomUUID(),Date.now()),
    ...statements,
    prepared(db,'DELETE FROM np_security_context WHERE singleton=1'),
  ]);
  return results.slice(1,-1);
}

export async function securityRow(db,actor,action,sql,...args) {
  const [result] = await securityBatch(db,actor,action,[prepared(db,sql,...args)]);
  return result.results?.[0] ?? null;
}

export async function listSecurityEvents(db,actor,kind,id,{before=null,limit=50}={},auditVault=null) {
  requireCondition(['store','group'].includes(kind),400,'invalid-security-scope','対象を確認してください。');
  requireCondition(before===null || /^[0-9a-f]{32}$/.test(before),400,'invalid-audit-cursor','監査ログの表示位置を確認してください。');
  requireCondition(Number.isInteger(limit) && limit>=1 && limit<=100,400,'invalid-audit-limit','監査ログの表示件数を確認してください。');
  const access = kind==='store'
    ? `SELECT store_id AS id FROM np_store_access WHERE store_id=? AND uid=? AND role='admin'`
    : `SELECT id FROM np_groups WHERE id=? AND owner_uid=?`;
  const rows = await readRows(db,`WITH allowed AS (${access}), cursor AS (
    SELECT recorded_at,id FROM np_security_events WHERE scope_kind=? AND scope_id=? AND id=?
  ) SELECT a.id AS allowed_id,(SELECT recorded_at FROM cursor) AS cursor_at,e.* FROM allowed a LEFT JOIN np_security_events e
    ON e.scope_kind=? AND e.scope_id=a.id AND (? IS NULL OR EXISTS (
      SELECT 1 FROM cursor c WHERE (e.recorded_at,e.id)<(c.recorded_at,c.id)
    )) ORDER BY e.recorded_at DESC,e.id DESC LIMIT ?`,id,actor.uid,kind,id,before,kind,before,limit+1);
  requireCondition(rows.length,403,'forbidden','管理者の権限が必要です。');
  requireCondition(!before||rows[0].cursor_at!=null,409,'audit-cursor-missing','監査記録の表示位置が変わりました。最初から読み込み直してください。');
  const page=rows.slice(0,limit).filter(row=>row.id!=null);
  const nextBefore=rows.length>limit?page.at(-1).id:null;
  const integrity=auditVault?await verifySecurityEventPage(auditVault.binding,auditVault.secret,kind,id,{rows:page,limit,upper:before?{at:rows[0].cursor_at,id:before}:null,lower:nextBefore?{at:page.at(-1).recorded_at,id:nextBefore}:null}):null;
  return {events:page.map(row=>({id:row.id,at:row.recorded_at,actor:{id:row.actor_uid,label:row.actor_email},
    action:row.action,requestId:row.request_id,target:row.target_table,before:row.before_json===null?null:JSON.parse(row.before_json),
    after:row.after_json===null?null:JSON.parse(row.after_json)})),nextBefore,...(integrity&&{integrity})};
}
