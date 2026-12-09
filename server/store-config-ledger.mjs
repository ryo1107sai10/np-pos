import {normalizeSettingNodeStatements,deleteSettingNodes,hydrateSettingNodes,readSettingNodes,settingNodeSqliteRows} from './store-setting-nodes.mjs';
import {normalizeRolePolicy} from '../docs/role-policy.mjs';
import {ApiError,requireCondition} from './policy.mjs';
import {prepared,readRows} from './db-queries.mjs';

// Explicit configuration domains. Operational journals are not included.
export const storeConfigSections=['controls','printSettings','autoExtensionSettings','cardFeeSettings','terminalPaymentControl','layoutAreas','customMenuCategories','initialSetSchedule','seatPricing','cashAccounts','accountingCsv','alertThresholds','customerRankSettings','tableAutoExtension','bulkExtensionEnabled','payrollCarryEnabled'];
export const maxStoreConfigBytes=128*1024*1024,maxStoreConfigWorkspaceBytes=16*1024*1024,storeConfigOmissionThreshold=2*1024*1024;
export const storeConfigWorkspaceLimit=deep=>deep?24*1024*1024:maxStoreConfigWorkspaceBytes;
const sectionTable={name:'np_store_setting_sections',columns:['section','root_kind','logical_bytes','field_count']};
const fieldTable={name:'np_store_setting_fields',columns:['section','ordinal','field_name','value_kind','value_text','legacy','value_bytes']};
const roleRoot={name:'np_store_role_policy_root',columns:['key_order']};
const roleTable={name:'np_store_role_policy_roles',columns:['role_id','kind','ordinal','label','base_role','key_order']};
const permissionTable={name:'np_store_role_policy_permissions',columns:['role_id','permission_id','ordinal']};
export const storeConfigTables=[sectionTable,fieldTable,roleRoot,roleTable,permissionTable];
const bytes=x=>new TextEncoder().encode(x).byteLength,same=(a,b)=>JSON.stringify(a)===JSON.stringify(b),natural=x=>Number.isSafeInteger(x)&&x>=0;
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const keyOk=x=>typeof x==='string'&&x.length<=256&&!/[\u0000-\u001f]/.test(x)&&x!=='__proto__';
const fail=()=>new ApiError(503,'store-config-incomplete','店舗設定台帳の整合性を確認できません。元データは保持されています。');
const bad=()=>new ApiError(422,'store-config-unavailable','店舗設定を独立保存できません。元データは保持されています。');
const check=x=>{if(!x)throw fail();},valid=x=>{if(!x)throw bad();};
const knownControls=new Set(['managerDiscountRateBps','castDutyMode','register']);
const legacyField=(section,key)=>section==='controls'&&key!==null&&!knownControls.has(key);
const scalarKind=v=>v===null?'null':Array.isArray(v)?'array':object(v)?'object':typeof v==='string'?'text':typeof v==='boolean'?'boolean':Number.isSafeInteger(v)?'integer':typeof v==='number'&&Number.isFinite(v)?'number':null;
function encodeField(section,ordinal,key,value){
 const kind=scalarKind(value),json=JSON.stringify(value);valid(kind&&typeof json==='string'&&bytes(json)<=160000&&(key===null||keyOk(key)));
 const text=kind==='null'?null:kind==='text'?value:json;
 const row=[section,ordinal,key,kind,text,Number(legacyField(section,key)),bytes(json)];valid(bytes(JSON.stringify(row))<180000);return row;
}
function fieldValue(row){
 const [,ordinal,key,kind,text,legacy,n]=row;
 check(natural(ordinal)&&(key===null||keyOk(key))&&[0,1].includes(legacy)&&natural(n)&&n>0&&n<=160000);
 let value;
 if(kind==='null'){check(text===null);value=null;}
 else if(kind==='text'){check(typeof text==='string');value=text;}
 else{check(typeof text==='string');value=JSON.parse(text);}
 check(scalarKind(value)===kind&&bytes(JSON.stringify(value))===n&&same(encodeField(row[0],ordinal,key,value),row));return value;
}
const fieldBytes=(row,kind)=>row[6]+(kind==='object'?bytes(JSON.stringify(row[2]))+1:0);
const measured=(rows,kind)=>kind==='scalar'?rows[0]?.[6]:2+Math.max(0,rows.length-1)+rows.reduce((s,row)=>s+fieldBytes(row,kind),0);
const legacyBytes=(rows,kind)=>rows.filter(row=>row[5]===1).reduce((s,row)=>s+fieldBytes(row,kind)+1,0);
const sectionEntry=(name,kind,rows)=>({name,external:'store-settings-ledger',count:0,reversed:false,rootKind:kind,fieldCount:rows.length,legacyCount:rows.filter(r=>r[5]===1).length,legacyBytes:legacyBytes(rows,kind),bytes:measured(rows,kind)});
function encodeSection(name,value){
 valid(storeConfigSections.includes(name));
 const kind=Array.isArray(value)?'array':object(value)?'object':'scalar';
 const pairs=kind==='object'?Object.entries(value):kind==='array'?value.map(v=>[null,v]):[[null,value]];
 const rows=pairs.map(([key,v],i)=>encodeField(name,i,key,v)),entry=sectionEntry(name,kind,rows);
 valid(entry.bytes===bytes(JSON.stringify(value)));
 return {name,value,root:[name,kind,entry.bytes,rows.length],rows,entry};
}
function decodeSection(root,rows,entry,{omit=false}={}){
 check(Array.isArray(root)&&root.length===4&&same(root,[entry.name,entry.rootKind,entry.bytes,entry.fieldCount]));
 rows.sort((a,b)=>a[1]-b[1]);check(rows.length===entry.fieldCount&&rows.every((r,i)=>r.length===7&&r[0]===entry.name&&r[1]===i&&r[5]===Number(legacyField(entry.name,r[2]))&&natural(r[6])&&r[6]>0&&r[6]<=160000));
 const kind=root[1];check((kind==='object'?rows.every(r=>keyOk(r[2]))&&new Set(rows.map(r=>r[2])).size===rows.length:rows.every(r=>r[2]===null))&&(kind!=='scalar'||rows.length===1));
 check(same(sectionEntry(entry.name,kind,rows),entry));
 const values=rows.filter(row=>!(omit&&row[5]===1)).map(row=>[row[2],fieldValue(row)]);
 if(omit)check(rows.filter(r=>r[5]===1).every(r=>r[4]===null));
 const value=kind==='object'?Object.fromEntries(values):kind==='array'?values.map(([,v])=>v):values[0][1];
 if(!omit||!entry.legacyCount)check(same(encodeSection(entry.name,value).rows,rows));
 return {name:entry.name,value,root,rows,entry,omitted:omit&&entry.legacyCount>0};
}
function encodeProjectedSection(name,value,old){
 check(old.omitted&&object(value)&&old.entry.rootKind==='object');
 const existing=old.rows.filter(r=>r[5]===0).map(r=>r[2]),keys=Object.keys(value);
 check(keys.length>=existing.length&&same(keys.slice(0,existing.length),existing)&&keys.every(k=>!legacyField(name,k)));
 const rows=old.rows.map(r=>r[5]===1?r:encodeField(name,r[1],r[2],value[r[2]]));
 for(const k of keys.slice(existing.length))rows.push(encodeField(name,rows.length,k,value[k]));
 const entry=sectionEntry(name,'object',rows);return {name,value,root:[name,'object',entry.bytes,rows.length],rows,entry,omitted:true};
}

const roleEntry=(value,roles,permissions)=>({name:'rolePolicy',external:'role-policy-ledger',count:0,reversed:false,roleCount:roles.length,permissionCount:permissions.length,bytes:bytes(JSON.stringify(value))});
function encodeRolePolicy(value){
 valid(object(value));
 try{normalizeRolePolicy(value);}catch{throw bad();}
 const order=Object.keys(value),roles=[],permissions=[];
 for(const [i,key] of order.entries()){
  const entries=key==='custom'?Object.entries(value.custom):[[key,value[key]]];
  for(const [j,[roleId,role]] of entries.entries()){
   const custom=key==='custom',expected=custom?['allowed','base','label']:['disabled','label'];
   valid(object(role)&&same(Object.keys(role).sort(),expected)&&typeof role.label==='string');
   roles.push([roleId,custom?'custom':'builtin',custom?j:i,role.label,custom?role.base:key,JSON.stringify(Object.keys(role))]);
   const list=custom?role.allowed:role.disabled;
   list.forEach((permission,k)=>permissions.push([roleId,permission,k]));
  }
 }
 return {value,root:[JSON.stringify(order)],roles,permissions,entry:roleEntry(value,roles,permissions)};
}
const roleCompare=(a,b)=>a[1]===b[1]?a[2]-b[2]:a[1]<b[1]?-1:1;
const permissionCompare=(a,b)=>a[0]===b[0]?a[2]-b[2]:a[0]<b[0]?-1:1;
function decodeRolePolicy(root,roles,permissions,entry){
 check(root?.length===1&&roles.length===entry.roleCount&&permissions.length===entry.permissionCount);
 const order=JSON.parse(root[0]);check(Array.isArray(order)&&new Set(order).size===order.length&&order.every(k=>['manager','staff','custom'].includes(k)));
 const byId=new Map(),groups=new Map();
 for(const row of permissions){check(row.length===3&&natural(row[2]));const list=groups.get(row[0])??[];list.push(row);groups.set(row[0],list);}
 for(const row of roles){
  check(row.length===6&&['builtin','custom'].includes(row[1])&&natural(row[2])&&!byId.has(row[0]));
  const [id,kind,,label,base,keyOrder]=row,assigned=(groups.get(id)??[]).sort((a,b)=>a[2]-b[2]);
  check(assigned.every((p,i)=>p[2]===i)&&new Set(assigned.map(p=>p[1])).size===assigned.length);groups.delete(id);
  const fields=kind==='custom'?{label,base,allowed:assigned.map(p=>p[1])}:{label,disabled:assigned.map(p=>p[1])};
  const keys=JSON.parse(keyOrder);check(Array.isArray(keys)&&same([...keys].sort(),Object.keys(fields).sort()));
  byId.set(id,Object.fromEntries(keys.map(k=>[k,fields[k]])));
 }
 check(groups.size===0);
 const value=Object.fromEntries(order.map(k=>[k,k==='custom'?Object.fromEntries(roles.filter(r=>r[1]==='custom').sort((a,b)=>a[2]-b[2]).map(r=>[r[0],byId.get(r[0])])):byId.get(k)]));
 const actual=encodeRolePolicy(value);
 check(same(actual.root,root)&&same(actual.roles.sort(roleCompare),roles.sort(roleCompare))&&same(actual.permissions.sort(permissionCompare),permissions.sort(permissionCompare))&&same(actual.entry,entry));
 return actual;
}
export const storeConfigBytes=entries=>(entries??[]).reduce((s,e)=>s+e.bytes,0);
export const storeConfigLegacyBytes=entries=>(entries??[]).reduce((s,e)=>s+(e.legacyBytes??0),0);
export const storeConfigWorkspaceBytes=entries=>storeConfigBytes(entries)-storeConfigLegacyBytes(entries);
export const storeConfigShouldOmit=entries=>storeConfigLegacyBytes(entries)>=storeConfigOmissionThreshold||storeConfigBytes(entries)>maxStoreConfigWorkspaceBytes;
export function validStoreConfigEntry(e){
 if(!e||e.count!==0||e.reversed!==false||!natural(e.bytes)||e.bytes<1)return false;
 if(e.external==='role-policy-ledger')return e.name==='rolePolicy'&&natural(e.roleCount)&&e.roleCount<=26&&natural(e.permissionCount);
 return e.external==='store-settings-ledger'&&storeConfigSections.includes(e.name)&&['object','array','scalar'].includes(e.rootKind)&&[e.fieldCount,e.legacyCount,e.legacyBytes].every(natural)&&e.legacyCount<=e.fieldCount&&e.legacyBytes<e.bytes&&((e.legacyCount===0)===(e.legacyBytes===0))&&(e.name==='controls'||e.legacyCount===0)&&(e.rootKind!=='scalar'||e.fieldCount===1);
}
export function validStoreConfigEntries(entries,deepRelationsMode=false){return Array.isArray(entries)&&new Set(entries.map(e=>e.name)).size===entries.length&&entries.every(validStoreConfigEntry)&&storeConfigBytes(entries)<=maxStoreConfigBytes&&storeConfigWorkspaceBytes(entries)<=storeConfigWorkspaceLimit(deepRelationsMode);}
export function storeConfigEntriesFromManifest(manifest){
 if(typeof manifest!=='string'||!['NP-POS-SECTIONS-VG\n','NP-POS-SECTIONS-VH\n','NP-POS-SECTIONS-VI\n','NP-POS-SECTIONS-VJ\n'].some(prefix=>manifest.startsWith(prefix)))return [];
 let entries;try{entries=JSON.parse(manifest.slice(19)).entries.filter(e=>['store-settings-ledger','role-policy-ledger'].includes(e.external));}catch{throw fail();}
 check(validStoreConfigEntries(entries,['NP-POS-SECTIONS-VH\n','NP-POS-SECTIONS-VI\n','NP-POS-SECTIONS-VJ\n'].some(prefix=>manifest.startsWith(prefix))));return entries;
}
export const storeConfigOmissionSql=(metadata,marker)=>`CASE WHEN substr(${marker},1,19) IN ('NP-POS-SECTIONS-VG'||char(10),'NP-POS-SECTIONS-VH'||char(10),'NP-POS-SECTIONS-VI'||char(10),'NP-POS-SECTIONS-VJ'||char(10)) AND json_valid(${metadata}) AND ((SELECT COALESCE(SUM(json_extract(value,'$.legacyBytes')),0) FROM json_each(${metadata},'$.entries') WHERE json_extract(value,'$.external')='store-settings-ledger')>=${storeConfigOmissionThreshold} OR (SELECT COALESCE(SUM(json_extract(value,'$.bytes')),0) FROM json_each(${metadata},'$.entries') WHERE json_extract(value,'$.external') IN ('store-settings-ledger','role-policy-ledger'))>${maxStoreConfigWorkspaceBytes}) THEN 1 ELSE 0 END`;
export const storeConfigBackupCondition="EXISTS(SELECT 1 FROM np_state_chunks marker WHERE marker.store_id=? AND marker.position=0 AND substr(marker.payload,1,19) IN ('NP-POS-SECTIONS-VG'||char(10),'NP-POS-SECTIONS-VH'||char(10),'NP-POS-SECTIONS-VI'||char(10),'NP-POS-SECTIONS-VJ'||char(10)))";
export function encodeStoreConfig(name,value,previous){
 const old=previous?.storeConfigRows?.[name];
 if(old&&same(value,old.value))return {record:old,change:null};
 const record=name==='rolePolicy'?encodeRolePolicy(value):old?.omitted?encodeProjectedSection(name,value,old):encodeSection(name,value);
 return {record,change:{before:old??null,after:record}};
}
const tuple=(table,alias,omit=false)=>`json_array(${table.columns.map(c=>omit&&c==='value_text'?`CASE WHEN ${alias}.legacy=1 THEN NULL ELSE ${alias}.value_text END`:`${alias}.${c}`).join(',')})`;
const access=actor=>actor?`SELECT s.id FROM np_stores s JOIN np_store_access m ON m.store_id=s.id AND m.uid=? AND m.role=? LEFT JOIN np_member_role_profiles p ON p.store_id=s.id AND p.uid=m.uid WHERE s.id=? AND s.revision=? AND p.profile_id IS ?`:'SELECT id FROM np_stores WHERE id=? AND revision=?';
const args=(actor,storeId,current)=>actor?[actor.uid,current.role,storeId,current.revision,current.profileId??null]:[storeId,current.revision];
const specs=[[sectionTable,'section'],[fieldTable,'field'],[roleRoot,'role-root'],[roleTable,'role'],[permissionTable,'permission']];
export async function readStoreConfigRows(db,actor,storeId,current,entries,{omit=false,relationMode=false}={}){
 if(!entries.length)return [];
 const streams=specs.map(([table,kind])=>`SELECT '${kind}' kind,${tuple(table,'r',omit&&kind==='field')} payload FROM access a JOIN ${table.name} r ON r.store_id=a.id`);
 const rows=await readRows(db,`WITH access AS (${access(actor)}) SELECT 'meta' kind,NULL payload FROM access UNION ALL SELECT * FROM (${streams.join(' UNION ALL ')})`,...args(actor,storeId,current));
 requireCondition(rows.some(r=>r.kind==='meta'),409,'store-config-stale','店舗設定の保存版が変更されました。');const data=rows.filter(r=>r.kind!=='meta');return relationMode?hydrateSettingNodes(data,await readSettingNodes(db,access(actor),args(actor,storeId,current),{omit}),{omit}):data;
}
export function storeConfigSqliteRows(sqlite,storeId){const data=specs.flatMap(([table,kind])=>sqlite.prepare(`SELECT '${kind}' kind,${tuple(table,'r')} payload FROM ${table.name} r WHERE r.store_id=?`).all(storeId));const marker=sqlite.prepare('SELECT payload FROM np_state_chunks WHERE store_id=? AND position=0').get(storeId);return ['NP-POS-SECTIONS-VH\n','NP-POS-SECTIONS-VI\n','NP-POS-SECTIONS-VJ\n'].some(prefix=>marker?.payload?.startsWith(prefix))?hydrateSettingNodes(data,settingNodeSqliteRows(sqlite,storeId)):data;}
export function decodeStoreConfigs(entries,rows,{omit=false,deepRelationsMode=false}={}){
 check(validStoreConfigEntries(entries,deepRelationsMode)&&Array.isArray(rows));const result=Object.create(null),sections=new Map(),fields=new Map(),roles=[],permissions=[];let root=null;
 for(const row of rows){
  const v=JSON.parse(row.payload);
  if(row.kind==='section'){check(!sections.has(v[0]));sections.set(v[0],v);}
  else if(row.kind==='field'){const list=fields.get(v[0])??[];list.push(v);fields.set(v[0],list);}
  else if(row.kind==='role-root'){check(root===null);root=v;}
  else if(row.kind==='role')roles.push(v);else if(row.kind==='permission')permissions.push(v);else check(false);
 }
 for(const entry of entries){
  if(entry.name==='rolePolicy'){result.rolePolicy=decodeRolePolicy(root,roles,permissions,entry);root=null;roles.length=0;permissions.length=0;continue;}
  result[entry.name]=decodeSection(sections.get(entry.name),fields.get(entry.name)??[],entry,{omit});sections.delete(entry.name);fields.delete(entry.name);
 }
 check(!sections.size&&!fields.size&&root===null&&!roles.length&&!permissions.length);return result;
}
function batches(rows,fn){
 const out=[];let pending=[],size=2;const flush=()=>{if(pending.length){out.push(fn(JSON.stringify(pending)));pending=[];size=2;}};
 for(const row of rows){const n=bytes(JSON.stringify(row))+1;valid(n<180000);if(pending.length&&(size+n>180000||pending.length>=250))flush();pending.push(row);size+=n;}flush();return out;
}
function put(db,storeId,table,rows,keys,condition,args){
 const cols=table.columns;
 return batches(rows,json=>prepared(db,`INSERT INTO ${table.name}(store_id,${cols.join(',')}) SELECT ?,${cols.map((_,i)=>`json_extract(value,'$[${i}]')`).join(',')} FROM json_each(?) WHERE ${condition}${keys?' ON CONFLICT(store_id'+(keys.length?','+keys.join(','):'')+') DO UPDATE SET '+cols.filter(k=>!keys.includes(k)).map(k=>k+'=excluded.'+k).join(','):''}`,storeId,json,...args));
}
export function writeStoreConfigRows(db,storeId,storage,condition,args){
 if(!storage.masterIntegrityMode)return [];
 const out=[];
 for(const name of storage.storeConfigRemoved??[]){
  if(name==='rolePolicy')out.push(prepared(db,`DELETE FROM ${roleRoot.name} WHERE store_id=? AND ${condition}`,storeId,...args));
  else out.push(prepared(db,`DELETE FROM ${sectionTable.name} WHERE store_id=? AND section=? AND ${condition}`,storeId,name,...args));
 }
 for(const {before,after} of storage.storeConfigChanges??[]){
  const name=after.entry.name;
  if(name==='rolePolicy'){
   out.push(prepared(db,`DELETE FROM ${roleRoot.name} WHERE store_id=? AND ${condition}`,storeId,...args),...put(db,storeId,roleRoot,[after.root],null,condition,args),...put(db,storeId,roleTable,after.roles,null,condition,args),...put(db,storeId,permissionTable,after.permissions,null,condition,args));continue;
  }
  out.push(...put(db,storeId,sectionTable,[after.root],['section'],condition,args));
  if(after.omitted){
   check(before?.omitted);
   const changed=after.rows.filter((r,i)=>!same(r,before.rows[i]));check(changed.every(r=>r[5]===0));
   if(storage.deepRelationsMode&&!storage.normalizeDeepRelations&&changed.length)out.push(deleteSettingNodes(db,storeId,name,changed.map(r=>r[1]),condition,args));
   out.push(...put(db,storeId,fieldTable,changed,['section','ordinal'],condition,args));
   if(storage.deepRelationsMode&&!storage.normalizeDeepRelations&&changed.length)out.push(...normalizeSettingNodeStatements(db,storeId,condition,args,name,changed.map(r=>r[1])));
  }else{
   out.push(prepared(db,`DELETE FROM ${fieldTable.name} WHERE store_id=? AND section=? AND ${condition}`,storeId,name,...args),...put(db,storeId,fieldTable,after.rows,null,condition,args));
   if(storage.deepRelationsMode&&!storage.normalizeDeepRelations)out.push(...normalizeSettingNodeStatements(db,storeId,condition,args,name));
  }
 }
 if(storage.normalizeDeepRelations)out.push(...normalizeSettingNodeStatements(db,storeId,condition,args));
 return out;
}
export async function readStoreConfigRecord(db,actor,storeId,current,entries,section,field=null){
 requireCondition(current.role==='admin'&&!current.profileId&&(section==='rolePolicy'||storeConfigSections.includes(section))&&(field===null||keyOk(field)),400,'store-config-query','店舗設定の種類・項目を指定してください。');
 const entry=entries.find(e=>e.name===section);if(!entry){const rows=await readRows(db,`WITH access AS (${access(actor)}) SELECT id FROM access`,...args(actor,storeId,current));requireCondition(rows.length===1,409,'store-config-stale','店舗設定の保存版が変更されました。');return null;}
 if(section==='rolePolicy'){
  const streams=specs.filter(([,kind])=>['role-root','role','permission'].includes(kind)).map(([table,kind])=>`SELECT '${kind}' kind,${tuple(table,'r')} payload FROM access a JOIN ${table.name} r ON r.store_id=a.id`);
  const rows=await readRows(db,`WITH access AS (${access(actor)}) SELECT 'meta' kind,NULL payload FROM access UNION ALL ${streams.join(' UNION ALL ')}`,...args(actor,storeId,current));
  requireCondition(rows.some(r=>r.kind==='meta'),409,'store-config-stale','店舗設定の保存版が変更されました。');
  const value=decodeStoreConfigs([entry],rows.filter(r=>r.kind!=='meta')).rolePolicy.value;
  return field===null?value:value[field]??value.custom?.[field]??null;
 }
 if(field===null)requireCondition(entry.bytes<=512*1024,413,'store-config-query-size','設定が大きいため項目名を指定してください。');
 const rows=await readRows(db,`WITH access AS (${access(actor)}) SELECT 'meta' kind,NULL payload FROM access UNION ALL SELECT 'section',${tuple(sectionTable,'r')} FROM access a JOIN ${sectionTable.name} r ON r.store_id=a.id AND r.section=? UNION ALL SELECT 'field',${tuple(fieldTable,'r')} FROM access a JOIN ${fieldTable.name} r ON r.store_id=a.id AND r.section=? ${field===null?'':'AND (r.field_name=? OR (r.field_name IS NULL AND CAST(r.ordinal AS TEXT)=?))'}`,...args(actor,storeId,current),section,section,...(field===null?[]:[field,field]));
 requireCondition(rows.some(r=>r.kind==='meta'),409,'store-config-stale','店舗設定の保存版が変更されました。');
 const root=rows.find(r=>r.kind==='section');check(root&&same(JSON.parse(root.payload),[entry.name,entry.rootKind,entry.bytes,entry.fieldCount]));
 const data=current.deepRelationsMode?hydrateSettingNodes(rows,await readSettingNodes(db,access(actor),args(actor,storeId,current),{section,field})):rows;
 const values=data.filter(r=>r.kind==='field').map(r=>JSON.parse(r.payload));
 return field===null?decodeSection(JSON.parse(root.payload),values,entry).value:values.length?fieldValue(values[0]):null;
}
