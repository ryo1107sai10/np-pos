import {backupColumns} from './backup-format.mjs';
import {sourceScopes} from './daily-backup.mjs';
import {readRows,prepared} from './db-queries.mjs';
import {ApiError,requireCondition} from './policy.mjs';
import {enforceAdminMfa,enforceRecentMfa} from './mfa-policy.mjs';

// The business archive is separate from account recovery. Do not export
// credentials, invitations, membership data, tokens, or security settings.
const excluded=new Set(['np_stores','np_groups','np_group_stores','np_group_members','np_group_invites','np_store_access_blocks','np_members','np_invites','np_member_role_profiles','np_invite_role_profiles','np_security_events']);
const tables=Object.entries(sourceScopes).filter(([name])=>!excluded.has(name)&&backupColumns[name]?.[0]==='store_id').map(([table,scope])=>({table,scope,columns:backupColumns[table]}));
tables.push({table:'np_operations',scope:'store_id = ?',columns:backupColumns.np_operations},{table:'np_audit_events',scope:'store_id = ?',columns:backupColumns.np_audit_events});
export const relationalExportTables=Object.freeze(tables.map(({table,columns})=>({table,columns})));
const byTable=new Map(tables.map(t=>[t.table,t]));
const access=`SELECT s.id,s.name,s.revision FROM np_stores s JOIN np_store_access m ON m.store_id=s.id AND m.uid=? AND m.role='admin' LEFT JOIN np_member_role_profiles p ON p.store_id=s.id AND p.uid=m.uid
 WHERE s.id=? AND s.revision=? AND s.owner_uid=m.uid AND p.profile_id IS NULL AND EXISTS(SELECT 1 FROM np_state_chunks marker WHERE marker.store_id=s.id AND marker.position=0 AND substr(marker.payload,1,19) IN ('NP-POS-SECTIONS-VI'||char(10),'NP-POS-SECTIONS-VJ'||char(10)))`;
const tableScope=spec=>spec.scope.replaceAll('?','(SELECT id FROM access)');
const auth=(actor,storeId,revision)=>{
 enforceAdminMfa(actor,'admin');enforceRecentMfa(actor);
 requireCondition(Number.isSafeInteger(revision)&&revision>0,400,'export-revision','最新の保存番号を指定してください。');
 return [actor.uid,storeId,revision];
};
const missing=()=>new ApiError(409,'export-stale','店舗所有者の権限・保存版を確認してください。営業データが変更された場合は最初から書き出してください。');
const check=x=>{if(!x)throw new ApiError(503,'export-incomplete','分割書き出しの保存行を確認できません。');};
const natural=x=>Number.isSafeInteger(x)&&x>=0;
export async function readRelationalExportManifest(db,actor,storeId,{revision}={}){
 const params=auth(actor,storeId,revision);
 const counts=tables.map(spec=>`SELECT '${spec.table}' table_name,COUNT(*) count,NULL name FROM ${spec.table} WHERE ${tableScope(spec)}`);
 const rows=[];let meta=null;
 // D1 limits the number of compound SELECT terms; every small count query
 // repeats the same owner/revision fence.
 const batches=await db.batch(counts.map(count=>prepared(db,`WITH access AS (${access}) SELECT 'meta' table_name,revision count,name FROM access UNION ALL ${count}`,...params)));
 for(const result of batches){
  const part=result.results??[],head=part.find(r=>r.table_name==='meta');if(!head)throw missing();check(head.count===revision&&(!meta||meta.name===head.name));meta=head;rows.push(...part.filter(r=>r.table_name!=='meta'));
 }
 check(rows.length===tables.length&&meta);
 const map=new Map(rows.map(r=>[r.table_name,r.count]));
 check(map.size===tables.length&&tables.every(t=>natural(map.get(t.table))));
 return {format:'np-pos-relational-export-v1',storeId,storeName:meta.name,revision,tables:tables.map(t=>({table:t.table,columns:t.columns,count:map.get(t.table)}))};
}
const cursorOk=x=>x===null||typeof x==='string'&&/^[1-9][0-9]{0,18}$/.test(x)&&BigInt(x)<=9223372036854775807n;
export async function readRelationalExportPage(db,actor,storeId,{revision,table,after=null,limit=500}={}){
 const params=auth(actor,storeId,revision),spec=byTable.get(table);
 requireCondition(spec&&cursorOk(after)&&natural(limit)&&limit>0&&limit<=500,400,'export-query','書き出すデータ分類と位置を確認してください。');
 const scope=tableScope(spec),tuple=`json_array(${spec.columns.join(',')})`;
 const rows=await readRows(db,`WITH access AS (${access}), candidates AS (
 SELECT rowid rid,${tuple} payload FROM ${table} WHERE ${scope} AND rowid>CAST(? AS INTEGER) ORDER BY rowid LIMIT ?
 ), sizes AS (SELECT rid,payload,SUM(length(CAST(payload AS BLOB))+32) OVER(ORDER BY rid) running,ROW_NUMBER() OVER(ORDER BY rid) n FROM candidates)
 SELECT 'meta' kind,NULL cursor,NULL payload,(SELECT COUNT(*) FROM ${table} WHERE ${scope}) total FROM access
 UNION ALL SELECT 'row',CAST(rid AS TEXT),payload,NULL FROM sizes WHERE running<=512000 OR n=1 ORDER BY kind`,...params,after??'0',limit+1);
 const meta=rows.find(r=>r.kind==='meta');if(!meta)throw missing();
 const found=rows.filter(r=>r.kind==='row').sort((a,b)=>BigInt(a.cursor)<BigInt(b.cursor)?-1:1).slice(0,limit);
 check(natural(meta.total)&&found.every((r,i)=>cursorOk(r.cursor)&&(i===0?after===null||BigInt(r.cursor)>BigInt(after):BigInt(r.cursor)>BigInt(found[i-1].cursor))));
 const data=found.map(r=>{const values=JSON.parse(r.payload);check(Array.isArray(values)&&values.length===spec.columns.length&&values[0]===storeId);return values;});
 // The client compares the final count to the manifest. Test whether a next
 // row exists without reading its JSON or using a byte-sized aggregate state.
 let next=null;
 if(found.length){
  const last=found.at(-1).cursor,result=await readRows(db,`WITH access AS (${access}) SELECT EXISTS(SELECT 1 FROM ${table} WHERE ${scope} AND rowid>CAST(? AS INTEGER)) more FROM access`,...params,last);
  if(result.length!==1)throw missing();if(result[0].more===1)next=last;
 }
 return {revision,table,total:meta.total,rows:data,nextAfter:next};
}
