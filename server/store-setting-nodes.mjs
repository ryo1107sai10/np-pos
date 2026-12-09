import {ApiError,requireCondition} from './policy.mjs';
import {prepared,readRows} from './db-queries.mjs';
export const settingNodeTable={name:'np_store_setting_nodes',columns:['section','field_ordinal','node_id','parent_id','property_key','node_kind','value_text']};
export const settingNodeBackupCondition="EXISTS(SELECT 1 FROM np_state_chunks marker WHERE marker.store_id=? AND marker.position=0 AND substr(marker.payload,1,19) IN ('NP-POS-SECTIONS-VH'||char(10),'NP-POS-SECTIONS-VI'||char(10),'NP-POS-SECTIONS-VJ'||char(10)))";
const bytes=x=>new TextEncoder().encode(x).byteLength;
const check=x=>{if(!x)throw new ApiError(503,'store-setting-nodes-incomplete','複合設定の独立項目を確認できません。元データは保持されています。');};
const composite=k=>k==='object'||k==='array';
export function normalizeSettingNodeStatements(db,storeId,condition,args,section=null,ordinals=null){
 const scope='f.store_id=? AND '+(section===null?'':'f.section=? AND ')+(ordinals===null?'':'f.ordinal IN (SELECT value FROM json_each(?)) AND ')+"f.value_kind IN('object','array') AND "+condition;
 const params=[storeId,...(section===null?[]:[section]),...(ordinals===null?[]:[JSON.stringify(ordinals)]),...args];
 return [
  prepared(db,`INSERT INTO ${settingNodeTable.name}(store_id,section,field_ordinal,node_id,parent_id,property_key,node_kind,value_text)
    SELECT f.store_id,f.section,f.ordinal,j.id,j.parent,CAST(j.key AS TEXT),j.type,CASE WHEN j.type IN('object','array','null') THEN NULL WHEN j.type='text' THEN j.atom ELSE f.value_text -> j.fullkey END
    FROM np_store_setting_fields f CROSS JOIN json_tree(f.value_text) j WHERE ${scope}`,...params),
  prepared(db,`UPDATE np_store_setting_fields AS f SET value_text=CASE value_kind WHEN 'object' THEN '{}' ELSE '[]' END WHERE ${scope}`,...params)
 ];
}
export function deleteSettingNodes(db,storeId,section,ordinals,condition,args){
 return prepared(db,`DELETE FROM ${settingNodeTable.name} WHERE store_id=? AND section=? AND field_ordinal IN(SELECT value FROM json_each(?)) AND ${condition}`,storeId,section,JSON.stringify(ordinals),...args);
}
export function buildRelationTree(rows,kind){
 const nodes=new Map(),children=new Map();let root=null;
 for(const [, ,id,parent,key,type,text] of rows){
  check(Number.isSafeInteger(id)&&id>=0&&!nodes.has(id));
  nodes.set(id,{type,text,key});if(parent===null){check(root===null&&key===null);root=id;}
  else{check(Number.isSafeInteger(parent)&&parent<id&&typeof key==='string');const list=children.get(parent)??[];list.push(id);children.set(parent,list);}
 }
 check(root!==null&&nodes.get(root).type===kind);
 let visited=0;
 function create(id,depth){
  check(depth<=1000&&nodes.has(id));visited++;
  const {type,text}=nodes.get(id),list=(children.get(id)??[]).sort((a,b)=>a-b);
  if(composite(type)){
   check(text===null);
   if(type==='array'){check(list.every((n,i)=>nodes.get(n).key===String(i)));return list.map(n=>create(n,depth+1));}
   const keys=list.map(n=>nodes.get(n).key);check(new Set(keys).size===keys.length);
   return Object.fromEntries(list.map(n=>[nodes.get(n).key,create(n,depth+1)]));
  }
  check(!list.length);
  if(type==='null'){check(text===null);return null;}
  if(type==='text'){check(typeof text==='string');return text;}
  check(typeof text==='string'&&['integer','real','true','false'].includes(type));let val=JSON.parse(text);
  check(type==='true'?val===true:type==='false'?val===false:typeof val==='number'&&Number.isFinite(val));return val;
 }
 const value=create(root,0);check(visited===nodes.size);return value;
}
export function hydrateSettingNodes(rows,nodeRows,{omit=false}={}){
 const groups=new Map();
 for(const r of nodeRows){const v=JSON.parse(r.payload),k=JSON.stringify(v.slice(0,2));const list=groups.get(k)??[];list.push(v);groups.set(k,list);}
 const out=rows.map(r=>{
  if(r.kind!=='field')return r;
  const field=JSON.parse(r.payload),key=JSON.stringify(field.slice(0,2)),group=groups.get(key);
  if(omit&&field[5]===1){check(field[4]===null&&!group);return r;}
  if(!composite(field[3])){check(!group);return r;}
  check(field[4]===(field[3]==='object'?'{}':'[]')&&group?.length);
  const json=JSON.stringify(buildRelationTree(group,field[3]));check(bytes(json)===field[6]);
  field[4]=json;groups.delete(key);return {...r,payload:JSON.stringify(field)};
 });
 check(groups.size===0);return out;
}
const nodeTuple='json_array('+settingNodeTable.columns.map(c=>'n.'+c).join(',')+')';
const query=(omit,section,field)=>`SELECT 'node' kind,${nodeTuple} payload FROM access a JOIN ${settingNodeTable.name} n ON n.store_id=a.id JOIN np_store_setting_fields f ON f.store_id=n.store_id AND f.section=n.section AND f.ordinal=n.field_ordinal WHERE ${omit?'f.legacy=0':'1'}${section?' AND f.section=?':''}${field!==null?' AND (f.field_name=? OR (f.field_name IS NULL AND CAST(f.ordinal AS TEXT)=?))':''}`;
export async function readSettingNodes(db,access,accessArgs,{omit=false,section=null,field=null}={}){
 // Even if legacy values are omitted, their root references must still
 // exist. This guard reads indexes and metadata, never omitted value text.
 const guard=omit?` UNION ALL SELECT 'omitted-meta',json_array(COUNT(*)) FROM access a JOIN np_store_setting_fields f ON f.store_id=a.id AND f.legacy=1 WHERE
 (f.value_kind IN('object','array') AND (SELECT COUNT(*) FROM ${settingNodeTable.name} n WHERE n.store_id=f.store_id AND n.section=f.section AND n.field_ordinal=f.ordinal AND n.parent_id IS NULL AND n.node_kind=f.value_kind)<>1)
 OR (f.value_kind NOT IN('object','array') AND EXISTS(SELECT 1 FROM ${settingNodeTable.name} n WHERE n.store_id=f.store_id AND n.section=f.section AND n.field_ordinal=f.ordinal))`:'';
 const rows=await readRows(db,`WITH access AS (${access}) SELECT 'meta' kind,NULL payload FROM access UNION ALL ${query(omit,section,field)}${guard}`,...accessArgs,...(section?[section]:[]),...(field===null?[]:[field,field]));
 requireCondition(rows.some(r=>r.kind==='meta'),409,'store-config-stale','店舗設定の保存版が変更されました。');
 if(omit)check(rows.find(r=>r.kind==='omitted-meta')?.payload==='[0]');
 return rows.filter(r=>r.kind==='node');
}
export function settingNodeSqliteRows(sqlite,storeId){return sqlite.prepare(`WITH access AS (SELECT ? id) ${query(false,null,null)}`).all(storeId);}
