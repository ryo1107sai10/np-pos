import {ApiError,requireCondition} from './policy.mjs';
import {prepared,readRows} from './db-queries.mjs';

const schemaFor=prefix=>({
 root:{name:prefix+'_line_extensions',columns:['business_date','record_ordinal','line_ordinal','key_order','full_bytes','node_count']},
 nodes:{name:prefix+'_line_extension_nodes',columns:['business_date','record_ordinal','line_ordinal','node_id','parent_id','field_name','node_kind','value_text']},
 lines:prefix+'_lines'
});
export const openLineExtensions=schemaFor('np_open_archive'),closedLineExtensions=schemaFor('np_closed_ledger');
export const archiveExtensionTables=[closedLineExtensions.root,closedLineExtensions.nodes,openLineExtensions.root,openLineExtensions.nodes];
export const archiveExtensionBackupCondition="EXISTS(SELECT 1 FROM np_state_chunks marker WHERE marker.store_id=? AND marker.position=0 AND substr(marker.payload,1,19)='NP-POS-SECTIONS-VJ'||char(10))";
const tag='NP-ARCHIVE-LINE-V19',bytes=value=>new TextEncoder().encode(value).byteLength;
const natural=v=>Number.isSafeInteger(v)&&v>=0;
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const fail=()=>new ApiError(503,'archive-line-extension-incomplete','締め済み明細の旧追加情報を確認できません。元の記録は保持されています。');
const check=x=>{if(!x)throw fail();};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
// Keep the original extension relative to surviving original properties.
// New fields retain their actual projected order. An existing engine field
// that changes value does not move the extension or lose it.
export function mergedLegacyOrder(original,projected){
 check(Array.isArray(original)&&Array.isArray(projected)&&original.filter(k=>k==='legacyExtension').length===1&&!projected.includes('legacyExtension')&&new Set(original).size===original.length&&new Set(projected).size===projected.length);
 const index=original.indexOf('legacyExtension'),next=original.slice(index+1).find(k=>projected.includes(k));
 if(next!==undefined){const at=projected.indexOf(next);return [...projected.slice(0,at),'legacyExtension',...projected.slice(at)];}
 const prev=original.slice(0,index).reverse().find(k=>projected.includes(k)),at=prev===undefined?0:projected.indexOf(prev)+1;
 return [...projected.slice(0,at),'legacyExtension',...projected.slice(at)];
}
const match=(alias,line)=>`${alias}.store_id=${line}.store_id AND ${alias}.business_date=${line}.business_date AND ${alias}.record_ordinal=${line}.record_ordinal AND ${alias}.line_ordinal=${line}.ordinal`;
export function archiveLinePayloadSql(alias,schema=closedLineExtensions){
 const r=schema.root.name,n=schema.nodes.name;
 // A text envelope, not a compatibility JSON rewrite in SQL. Projection
 // consumers can still read indexed fields, and only a selected/full reader
 // assembles the original line from these independent relations.
 return `COALESCE((SELECT json_array('${tag}',${alias}.line_payload,e.key_order,e.full_bytes,e.node_count,json(COALESCE((SELECT json_group_array(json_array(node_id,parent_id,field_name,node_kind,value_text)) FROM (SELECT node_id,parent_id,field_name,node_kind,value_text FROM ${n} f WHERE ${match('f',alias)} ORDER BY node_id)),'[]'))) || '' FROM ${r} e WHERE ${match('e',alias)}),${alias}.line_payload)`;
}
export function hydrateArchiveLinePayload(payload){
 const envelope=JSON.parse(payload);
 if(!Array.isArray(envelope))return payload;
 check(envelope.length===6&&envelope[0]===tag&&typeof envelope[1]==='string'&&typeof envelope[2]==='string');
 const [,projectedJson,orderText,fullBytes,count,nodes]=envelope,projected=JSON.parse(projectedJson),order=JSON.parse(orderText);
 check(object(projected)&&!Object.hasOwn(projected,'legacyExtension')&&Array.isArray(order)&&order.filter(k=>k==='legacyExtension').length===1&&same(order.filter(k=>k!=='legacyExtension'),Object.keys(projected))&&new Set(order).size===order.length&&natural(count)&&count>0&&count<=12000&&Array.isArray(nodes)&&nodes.length===count);
 const byId=new Map();let root,rootSeen=false,previous=-1;
 for(const row of nodes){
  const [id,parent,field,kind,text]=row;check(row.length===5&&natural(id)&&id>previous);previous=id;
  let value;
  if(kind==='object'||kind==='array'||kind==='null'){check(text===null);value=kind==='object'?Object.create(null):kind==='array'?[]:null;}
  else if(kind==='string'){check(typeof text==='string');value=text;}
  else if(kind==='number'){check(typeof text==='string');value=JSON.parse(text);check(typeof value==='number'&&Number.isFinite(value)&&JSON.stringify(value)===text);}
  else if(kind==='boolean'){check(text==='0'||text==='1');value=text==='1';}else throw fail();
  byId.set(id,value);
  if(parent===null){check(!rootSeen&&field===null);rootSeen=true;root=value;}
  else{check(rootSeen&&natural(parent)&&parent<id&&byId.has(parent));const container=byId.get(parent);
   if(Array.isArray(container)){check(field===null);container.push(value);}
   else{check(object(container)&&typeof field==='string'&&!Object.hasOwn(container,field));container[field]=value;}
  }
 }
 check(rootSeen);
 const result=JSON.stringify(Object.fromEntries(order.map(k=>[k,k==='legacyExtension'?root:projected[k]])));
 check(bytes(result)===fullBytes&&fullBytes<=160000);return result;
}
// Convert existing compatibility JSON without transferring its legacy value
// into the Worker. The original byte count and ordered root keys are kept.
export function normalizeArchiveExtensions(db,storeId,schema,condition,args,{date=null}={}){
 const scope=`h.store_id=?${date===null?'':' AND h.business_date=?'} AND json_type(h.line_payload,'$.legacyExtension') IS NOT NULL AND ${condition}`;
 const params=[storeId,...(date===null?[]:[date]),...args];
 const root=schema.root.name,n=schema.nodes.name;
 return [
 prepared(db,`INSERT INTO ${root}(store_id,${schema.root.columns.join(',')})
 SELECT h.store_id,h.business_date,h.record_ordinal,h.ordinal,(SELECT json_group_array(key) FROM json_each(h.line_payload)),length(CAST(h.line_payload AS BLOB)),(SELECT COUNT(*) FROM json_tree(h.line_payload,'$.legacyExtension'))
 FROM ${schema.lines} h WHERE ${scope}`,...params),
 prepared(db,`INSERT INTO ${n}(store_id,${schema.nodes.columns.join(',')})
 SELECT h.store_id,h.business_date,h.record_ordinal,h.ordinal,j.id,j.parent,CASE WHEN j.parent IS NULL OR typeof(j.key)='integer' THEN NULL ELSE CAST(j.key AS TEXT) END,
 CASE j.type WHEN 'text' THEN 'string' WHEN 'integer' THEN 'number' WHEN 'real' THEN 'number' WHEN 'true' THEN 'boolean' WHEN 'false' THEN 'boolean' ELSE j.type END,
 CASE j.type WHEN 'text' THEN j.atom WHEN 'integer' THEN h.line_payload -> j.fullkey WHEN 'real' THEN h.line_payload -> j.fullkey WHEN 'true' THEN '1' WHEN 'false' THEN '0' ELSE NULL END
 FROM ${schema.lines} h CROSS JOIN json_tree(h.line_payload,'$.legacyExtension') j WHERE ${scope}`,...params),
 prepared(db,`UPDATE ${schema.lines} AS h SET line_payload=json_remove(h.line_payload,'$.legacyExtension') WHERE ${scope}`,...params)
 ];
}
// Copy the omitted native subtree by ID and ordinal, in the same commit
// that freezes the receipt. No omitted value is read into JS.
export function writeProjectedArchiveExtensions(db,storeId,date,row,snapshot,condition,args){
 const records=row.records.filter(r=>r.kind==='line'&&r.projectedLegacy),out=[];
 if(!records.length)return out;
 const rows=records.map(r=>{
  const [start,stop]=r.legacyRange??[],projected=snapshot.lines[r.ordinal],order=JSON.parse(r.tuple[8]);
  check(projected?.id===r.key&&natural(start)&&natural(stop)&&stop>start&&r.omittedBytes>0);
  const keyOrder=mergedLegacyOrder(order,Object.keys(projected));
  return [date,row.ordinal,r.ordinal,row.id,r.key,start,stop,JSON.stringify(keyOrder),bytes(JSON.stringify(projected))+r.omittedBytes,stop-start];
 });
 for(let i=0;i<rows.length;i+=200){
  const payload=JSON.stringify(rows.slice(i,i+200)),root=openLineExtensions.root,n=openLineExtensions.nodes;
  const fields=['0','1','2','7','8','9'];
  out.push(prepared(db,`INSERT INTO ${root.name}(store_id,${root.columns.join(',')}) SELECT ?,${fields.map(k=>"json_extract(value,'$["+k+"]')").join(',')} FROM json_each(?) WHERE ${condition}`,storeId,payload,...args));
  // Keep the small manifest on the outer side. SQLite otherwise often scans every
  // native field of the store for each manifest entry, including large TEXT.
  // CROSS JOIN preserves the indexed ticket / line / ordinal range lookup.
  out.push(prepared(db,`INSERT INTO ${n.name}(store_id,${n.columns.join(',')})
   SELECT ?,json_extract(j.value,'$[0]'),json_extract(j.value,'$[1]'),json_extract(j.value,'$[2]'),
   f.ordinal-json_extract(j.value,'$[5]'),CASE WHEN f.ordinal=json_extract(j.value,'$[5]') THEN NULL ELSE f.parent_ordinal-json_extract(j.value,'$[5]') END,
   CASE WHEN f.ordinal=json_extract(j.value,'$[5]') THEN NULL ELSE f.field_name END,f.value_kind,f.value_text
   FROM json_each(?) j CROSS JOIN np_live_visit_fields f ON f.store_id=? AND f.ticket_id=json_extract(j.value,'$[3]') AND f.record_kind='line' AND f.record_key=json_extract(j.value,'$[4]')
    AND f.ordinal>=json_extract(j.value,'$[5]') AND f.ordinal<json_extract(j.value,'$[6]') WHERE ${condition}`,storeId,payload,storeId,...args));
 }
 return out;
}
export function appendArchiveExtensions(db,storeId,date,ordered,condition,args){
 return ['root','nodes'].map(kind=>{
  const target=closedLineExtensions[kind],source=openLineExtensions[kind];
  return prepared(db,`${ordered} INSERT INTO ${target.name}(store_id,${target.columns.join(',')})
    SELECT h.store_id,${target.columns.map(c=>c==='record_ordinal'?'o.newOrdinal':'h.'+c).join(',')} FROM ${source.name} h JOIN ordered o ON o.oldOrdinal=h.record_ordinal WHERE h.store_id=? AND h.business_date=? AND ${condition}`,storeId,date,storeId,date,...args);
 });
}
// The root provides logical size; node count and existence are separately
// checked before transferring the staged archive at close.
export async function verifyOpenExtensionCoverage(db,storeId,revision,date){
 const e=openLineExtensions.root.name,n=openLineExtensions.nodes.name;
 const rows=await readRows(db,`SELECT (SELECT COUNT(*) FROM ${e} e WHERE e.store_id=s.id AND e.business_date=? AND (e.node_count<>(SELECT COUNT(*) FROM ${n} f WHERE f.store_id=e.store_id AND f.business_date=e.business_date AND f.record_ordinal=e.record_ordinal AND f.line_ordinal=e.line_ordinal) OR (SELECT COUNT(*) FROM ${n} f WHERE f.store_id=e.store_id AND f.business_date=e.business_date AND f.record_ordinal=e.record_ordinal AND f.line_ordinal=e.line_ordinal AND parent_id IS NULL)<>1)) +
 (SELECT COUNT(*) FROM np_open_archive_lines l JOIN np_open_archive_tickets t ON t.store_id=l.store_id AND t.business_date=l.business_date AND t.ordinal=l.record_ordinal
 JOIN np_live_visit_lines h ON h.store_id=t.store_id AND h.ticket_id=t.ticket_id AND h.line_id=l.line_id
 LEFT JOIN ${e} x ON x.store_id=l.store_id AND x.business_date=l.business_date AND x.record_ordinal=l.record_ordinal AND x.line_ordinal=l.ordinal
 WHERE l.store_id=s.id AND l.business_date=? AND ((EXISTS(SELECT 1 FROM json_each(h.key_order) WHERE value='legacyExtension'))<>(x.store_id IS NOT NULL) OR json_type(l.line_payload,'$.legacyExtension') IS NOT NULL)) AS missing
 FROM np_stores s WHERE s.id=? AND s.revision=?`,date,date,storeId,revision);
 requireCondition(rows.length===1,409,'active-archive-stale','営業データが更新されました。');check(rows[0].missing===0);
}
