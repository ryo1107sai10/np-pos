import {activeMasterSections,activeMasterKnownExtra,stockValueKeys,encodeStockValues,decodeStockValues,encodeMasterExtensions,decodeMasterExtensions,extensionBytes,preserveOmittedMasterDetails,stockValueReadSql,masterExtensionReadSql,writeMasterIntegrityRows} from './master-integrity.mjs';
import {masterRuleSections,masterRuleKeys,encodeMasterRules,decodeMasterRules,canonicalMasterRules,masterRuleReadSql,masterRuleCounts,deleteMasterRules,writeMasterRules} from './master-rule-relations.mjs';
import {ApiError,requireCondition} from './policy.mjs';
import {prepared,readRows} from './db-queries.mjs';

export const masterSections=['menu','cast','stock','tables','archivedCast','archivedStock','archivedTables'];
export const archivedMaster=name=>name.startsWith('archived');
export const masterCatalogTable={name:'np_master_catalog',columns:['section','record_id','ordinal','name','category','price_yen','duration_minutes','area','capacity','unit','enabled','hidden','key_order','detail_json','recipe_count','logical_bytes']};
export const masterRecipeTable={name:'np_master_recipe',columns:['section','record_id','ordinal','stock_section','stock_id','quantity_units','key_order']};
export const masterTables=[masterCatalogTable,masterRecipeTable];
export const maxMasterBytes=128*1024*1024,maxMasterActiveBytes=16*1024*1024,masterOmissionThreshold=2*1024*1024,masterDetailOmissionThreshold=2*1024*1024;
export const masterWorkspaceLimit=deep=>deep?24*1024*1024:maxMasterActiveBytes;
const encoder=new TextEncoder(),bytes=x=>encoder.encode(x).byteLength;
const fail=()=>new ApiError(503,'master-catalog-incomplete','店舗マスター台帳の整合性を確認できません。元データは保持されています。');
const unsupported=()=>new ApiError(422,'master-catalog-unavailable','分割保存できない店舗マスターがあります。元データは保持されています。');
const check=x=>{if(!x)throw fail();},valid=x=>{if(!x)throw unsupported();};
const natural=x=>Number.isSafeInteger(x)&&x>=0,id=x=>typeof x==='string'&&x.length>0&&x.length<=256&&!/[\u0000-\u001f]/.test(x),object=x=>x&&typeof x==='object'&&!Array.isArray(x);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const spec=[['name','name','string'],['category','category','string'],['price','price_yen','integer'],['duration','duration_minutes','integer'],['area','area','string'],['capacity','capacity','integer'],['unit','unit','string'],['enabled','enabled','boolean'],['hidden','hidden','boolean']];
const core=new Map(spec.map(([key,col,type])=>[key,{col,type}]));
const encodeScalar=(v,type)=>{if(v===null)return null;valid(type==='string'?typeof v==='string':type==='integer'?Number.isSafeInteger(v):typeof v==='boolean');return type==='boolean'?Number(v):v;};
const decodeScalar=(v,type)=>{if(v===null)return null;check(type==='string'?typeof v==='string':type==='integer'?Number.isSafeInteger(v):v===0||v===1);return type==='boolean'?Boolean(v):v;};
export function encodeMasterRecord(section,value,ordinal,{extended=false,integrity=false}={}){
 valid(masterSections.includes(section)&&object(value)&&id(value.id)&&typeof value.name==='string'&&natural(ordinal));
 const fields={section,record_id:value.id,ordinal},extras=Object.create(null),extensions=Object.create(null),order=Object.keys(value);
 integrity=integrity&&activeMasterSections.includes(section);
 for(const [k,{col,type}] of core)fields[col]=Object.hasOwn(value,k)?encodeScalar(value[k],type):null;
 const recipes=[];
 if(section==='menu'&&Object.hasOwn(value,'recipe')){
  valid(Array.isArray(value.recipe));
  for(const [i,row] of value.recipe.entries()){
   valid(object(row)&&Object.keys(row).length===2&&Object.hasOwn(row,'stockId')&&Object.hasOwn(row,'quantity')&&id(row.stockId)&&Number.isFinite(row.quantity));
   const qty=Math.round(row.quantity*1e6);
   valid(Number.isSafeInteger(qty)&&qty>0&&qty/1e6===row.quantity&&!recipes.some(r=>r[4]===row.stockId));
   recipes.push([section,value.id,i,'stock',row.stockId,qty,JSON.stringify(Object.keys(row))]);
  }
 }
 const rules=extended?canonicalMasterRules(encodeMasterRules(section,value)):[[],[],[],[],[]];
 for(const [key,v] of Object.entries(value))if(key!=='id'&&!core.has(key)&&!(section==='menu'&&key==='recipe')&&!(extended&&masterRuleKeys(section).includes(key))&&!(integrity&&stockValueKeys(section).includes(key))){
  if(integrity&&!activeMasterKnownExtra(section,key))extensions[key]=v;else extras[key]=v;
 }
 const stockValues=integrity?encodeStockValues(section,value):[],extensionRows=integrity?encodeMasterExtensions(section,value.id,extensions):[];
 fields.key_order=JSON.stringify(order);fields.detail_json=JSON.stringify(extras);fields.recipe_count=recipes.length;fields.logical_bytes=bytes(JSON.stringify(value));
 valid(!Object.hasOwn(value,'npMasterStub')&&fields.logical_bytes<=160000&&bytes(fields.detail_json)<=160000);
 return {id:value.id,ordinal,value,root:masterCatalogTable.columns.map(c=>fields[c]),recipes,rules,extended,integrity,stockValues,extensionRows,logicalBytes:fields.logical_bytes};
}
function decodeMasterRecord(root,recipes,rules=[[],[],[],[],[]],stockValues=[],extensionRows=[],{stub=false,extended=false,integrity=false,omitDetails=false}={}){
 try{
  check(Array.isArray(root)&&root.length===masterCatalogTable.columns.length);
  const h=Object.fromEntries(masterCatalogTable.columns.map((c,i)=>[c,root[i]]));
  check(masterSections.includes(h.section)&&id(h.record_id)&&natural(h.ordinal)&&typeof h.name==='string'&&natural(h.logical_bytes)&&h.logical_bytes>0&&natural(h.recipe_count));
  if(stub){
   check(archivedMaster(h.section)&&h.recipe_count===0&&recipes.length===0&&rules.every(r=>!r.length)&&!stockValues.length&&!extensionRows.length);
   const value={id:h.record_id,name:h.name};for(const [k,{col,type}] of core)if(k!=='name'&&h[col]!==null)value[k]=decodeScalar(h[col],type);
   value.npMasterStub=true;return {id:h.record_id,ordinal:h.ordinal,value,root,recipes:[],logicalBytes:h.logical_bytes,stub:true};
  }
  const order=JSON.parse(h.key_order),extras=JSON.parse(h.detail_json),value=Object.create(null);
  const related=extended?decodeMasterRules(h.section,h.record_id,order,rules):{};if(!extended)check(rules.every(r=>!r.length));
  check(Array.isArray(order)&&new Set(order).size===order.length&&order.every(k=>typeof k==='string')&&object(extras)&&Array.isArray(recipes)&&recipes.length===h.recipe_count);
  const stockData=integrity?decodeStockValues(h.section,h.record_id,order,stockValues):{},extensionData=integrity?decodeMasterExtensions(h.section,h.record_id,extensionRows,{omit:omitDetails}):{rows:[],value:{}};
  if(!integrity)check(!stockValues.length&&!extensionRows.length);
  const extraKeys=new Set(extensionData.rows.map(r=>r[2]));
  check([...extraKeys].every(k=>order.includes(k)&&k!=='id'&&!core.has(k)&&!stockValueKeys(h.section).includes(k)&&!(h.section==='menu'&&k==='recipe')&&!masterRuleKeys(h.section).includes(k)&&!activeMasterKnownExtra(h.section,k)));
  for(const k of order){
   if(k==='id')value[k]=h.record_id;
   else if(core.has(k)){const {col,type}=core.get(k);value[k]=decodeScalar(h[col],type);}
   else if(k==='recipe'&&h.section==='menu')value[k]=recipes.map((r,i)=>{
    check(r.length===7&&r[0]==='menu'&&r[1]===h.record_id&&r[2]===i&&r[3]==='stock'&&id(r[4])&&natural(r[5])&&r[5]>0);
    const keys=JSON.parse(r[6]);check(same([...keys].sort(),['quantity','stockId']));
    return Object.fromEntries(keys.map(k=>[k,k==='stockId'?r[4]:r[5]/1e6]));
   });
   else if(extended&&masterRuleKeys(h.section).includes(k)){check(Object.hasOwn(related,k));value[k]=related[k];}
   else if(integrity&&stockValueKeys(h.section).includes(k)){check(Object.hasOwn(stockData,k));value[k]=stockData[k];}
   else if(integrity&&extraKeys.has(k)){if(!omitDetails)value[k]=extensionData.value[k];}
   else{check(Object.hasOwn(extras,k));value[k]=extras[k];}
  }
  let actual=encodeMasterRecord(h.section,JSON.parse(JSON.stringify(value)),h.ordinal,{extended,integrity});
  if(integrity&&omitDetails&&extensionData.rows.length)actual=preserveOmittedMasterDetails(actual,{root,extensionRows:extensionData.rows},masterCatalogTable.columns);
  check(same(actual.root,root)&&same(actual.recipes,recipes)&&same(actual.rules,rules)&&same(actual.stockValues,stockValues)&&same(actual.extensionRows,extensionData.rows));return actual;
 }catch(error){if(error?.code==='master-catalog-incomplete')throw error;throw fail();}
}
const entryOf=(name,rows,extended=false,integrity=false)=>({name,external:'master-catalog',count:0,reversed:false,recordCount:rows.length,recordBytes:rows.reduce((sum,r)=>sum+r.logicalBytes,0),recipeCount:rows.reduce((sum,r)=>sum+r.recipes.length,0),bytes:2+Math.max(0,rows.length-1)+rows.reduce((sum,r)=>sum+r.logicalBytes,0),...(extended&&{ruleCounts:masterRuleCounts(rows)}),...(integrity&&{extensionCount:rows.reduce((s,r)=>s+(r.extensionRows?.length??0),0),extensionBytes:rows.reduce((s,r)=>s+extensionBytes(r.extensionRows??[]),0),stockValueCount:rows.reduce((s,r)=>s+(r.stockValues?.length??0),0)})});
export const masterBytes=entries=>(entries??[]).reduce((sum,p)=>sum+p.bytes,0);
export const masterActiveBytes=entries=>masterBytes((entries??[]).filter(p=>!archivedMaster(p.name)));
export const masterArchivedBytes=entries=>masterBytes((entries??[]).filter(p=>archivedMaster(p.name)));
export const masterExtensionBytes=entries=>(entries??[]).reduce((s,e)=>s+(e.extensionBytes??0),0);
export const masterActiveWorkspaceBytes=entries=>masterActiveBytes(entries)-masterExtensionBytes(entries);
export const masterDetailsShouldOmit=entries=>masterExtensionBytes(entries)>=masterDetailOmissionThreshold||masterActiveBytes(entries)>maxMasterActiveBytes;
export function validMasterEntry(e){return masterSections.includes(e?.name)&&e.external==='master-catalog'&&e.count===0&&e.reversed===false&&[e.recordCount,e.recordBytes,e.recipeCount,e.bytes].every(natural)&&e.bytes===2+e.recordBytes+Math.max(0,e.recordCount-1)&&(e.recordCount===0)===(e.recordBytes===0)&&(!archivedMaster(e.name)||e.recipeCount===0)&&(e.ruleCounts===undefined||masterRuleSections.includes(e.name)&&Array.isArray(e.ruleCounts)&&e.ruleCounts.length===5&&e.ruleCounts.every(natural));}
export function validMasterEntries(entries,integrity=false,deepRelationsMode=false){
 return Array.isArray(entries)&&new Set(entries.map(p=>p.name)).size===entries.length&&entries.every(e=>validMasterEntry(e)&&(integrity&&activeMasterSections.includes(e.name)?[e.extensionCount,e.extensionBytes,e.stockValueCount].every(natural)&&e.extensionBytes<=e.recordBytes&&(e.extensionCount===0)===(e.extensionBytes===0)&&e.stockValueCount===(e.name==='stock'?e.recordCount:0):e.extensionCount===undefined&&e.extensionBytes===undefined&&e.stockValueCount===undefined))&&masterBytes(entries)<=maxMasterBytes&&masterActiveWorkspaceBytes(entries)<=masterWorkspaceLimit(deepRelationsMode);
}
export function masterEntriesFromManifest(manifest){
 if(typeof manifest!=='string'||!['NP-POS-SECTIONS-VD\n','NP-POS-SECTIONS-VE\n','NP-POS-SECTIONS-VF\n','NP-POS-SECTIONS-VG\n','NP-POS-SECTIONS-VH\n','NP-POS-SECTIONS-VI\n','NP-POS-SECTIONS-VJ\n'].some(prefix=>manifest.startsWith(prefix)))return [];
 let entries;try{entries=JSON.parse(manifest.slice(19)).entries.filter(e=>e.external==='master-catalog');}catch{throw fail();}
 check(validMasterEntries(entries,['NP-POS-SECTIONS-VG\n','NP-POS-SECTIONS-VH\n','NP-POS-SECTIONS-VI\n','NP-POS-SECTIONS-VJ\n'].some(prefix=>manifest.startsWith(prefix)),['NP-POS-SECTIONS-VH\n','NP-POS-SECTIONS-VI\n','NP-POS-SECTIONS-VJ\n'].some(prefix=>manifest.startsWith(prefix)))&&['menu','cast','stock','tables'].every(k=>entries.some(e=>e.name===k)));return entries;
}
export function encodeMasterSection(name,values,previous,{extended=false,integrity=false}={}){
 extended=extended&&masterRuleSections.includes(name);integrity=integrity&&activeMasterSections.includes(name);
 valid(Array.isArray(values));
 if(previous?.mastersOmitted&&archivedMaster(name)){
  const entry=previous.masterEntries.find(e=>e.name===name),rows=previous.masterRows[name]??[];
  check(entry&&same(values,rows.map(row=>row.value)));return {entry,rows,changed:[],removed:[]};
 }
 const old=new Map((previous?.masterRows?.[name]??[]).map(r=>[r.id,r])),rows=[],changed=[];
 for(const [i,value] of values.entries()){
  const prior=old.get(value.id);old.delete(value.id);
  let row=prior&&!prior.stub&&prior.extended===extended&&Boolean(prior.integrity)===integrity&&prior.ordinal===i&&same(prior.value,value)?prior:encodeMasterRecord(name,value,i,{extended,integrity});
  if(row!==prior&&prior?.detailsOmitted)row=preserveOmittedMasterDetails(row,prior,masterCatalogTable.columns);
  check(!rows.some(r=>r.id===row.id));rows.push(row);if(row!==prior)changed.push(row);
 }
 check([...old.values()].every(r=>!r.detailsOmitted));return {entry:entryOf(name,rows,extended,integrity),rows,changed,removed:[...old.keys()]};
}
const sqlRoot=(alias,archived)=>`json_array(${masterCatalogTable.columns.map(c=>archived&&['key_order','detail_json'].includes(c)?`CASE WHEN ${alias}.section LIKE 'archived%' THEN NULL ELSE ${alias}.${c} END`:`${alias}.${c}`).join(',')})`;
const sqlRecipes=alias=>`json(COALESCE((SELECT json_group_array(json_array(${masterRecipeTable.columns.join(',')})) FROM (SELECT ${masterRecipeTable.columns.join(',')} FROM np_master_recipe r WHERE r.store_id=${alias}.store_id AND r.section=${alias}.section AND r.record_id=${alias}.record_id ORDER BY r.ordinal)),'[]'))`;
export const masterOmissionSql=(metadata,marker)=>`CASE WHEN substr(${marker},1,19) IN ('NP-POS-SECTIONS-VD'||char(10),'NP-POS-SECTIONS-VE'||char(10),'NP-POS-SECTIONS-VF'||char(10),'NP-POS-SECTIONS-VG'||char(10),'NP-POS-SECTIONS-VH'||char(10),'NP-POS-SECTIONS-VI'||char(10),'NP-POS-SECTIONS-VJ'||char(10)) AND json_valid(${metadata}) AND (SELECT COALESCE(SUM(json_extract(value,'$.bytes')),0) FROM json_each(${metadata},'$.entries') WHERE json_extract(value,'$.external')='master-catalog' AND json_extract(value,'$.name') LIKE 'archived%')>=${masterOmissionThreshold} THEN 1 ELSE 0 END`;
export const masterDetailOmissionSql=(metadata,marker)=>`CASE WHEN substr(${marker},1,19) IN ('NP-POS-SECTIONS-VG'||char(10),'NP-POS-SECTIONS-VH'||char(10),'NP-POS-SECTIONS-VI'||char(10),'NP-POS-SECTIONS-VJ'||char(10)) AND json_valid(${metadata}) AND ((SELECT COALESCE(SUM(json_extract(value,'$.extensionBytes')),0) FROM json_each(${metadata},'$.entries') WHERE json_extract(value,'$.external')='master-catalog')>=${masterDetailOmissionThreshold} OR (SELECT COALESCE(SUM(json_extract(value,'$.bytes')),0) FROM json_each(${metadata},'$.entries') WHERE json_extract(value,'$.external')='master-catalog' AND json_extract(value,'$.name') NOT LIKE 'archived%')>${maxMasterActiveBytes}) THEN 1 ELSE 0 END`;
export const masterBackupCondition="EXISTS(SELECT 1 FROM np_state_chunks marker WHERE marker.store_id=? AND marker.position=0 AND substr(marker.payload,1,19) IN ('NP-POS-SECTIONS-VD'||char(10),'NP-POS-SECTIONS-VE'||char(10),'NP-POS-SECTIONS-VF'||char(10),'NP-POS-SECTIONS-VG'||char(10),'NP-POS-SECTIONS-VH'||char(10),'NP-POS-SECTIONS-VI'||char(10),'NP-POS-SECTIONS-VJ'||char(10)))";
export async function readMasterCatalogRows(db,actor,storeId,current,entries,{omitArchive=false,omitDetails=false,integrity=false}={}){
 if(!entries.length)return [];
 const access=actor?`SELECT s.id FROM np_stores s JOIN np_store_access m ON m.store_id=s.id AND m.uid=? AND m.role=? LEFT JOIN np_member_role_profiles p ON p.store_id=s.id AND p.uid=m.uid WHERE s.id=? AND s.revision=? AND p.profile_id IS ?`:'SELECT id FROM np_stores WHERE id=? AND revision=?';
 const args=actor?[actor.uid,current.role,storeId,current.revision,current.profileId??null]:[storeId,current.revision];
 const rows=await readRows(db,`WITH access AS (${access}) SELECT 'meta' kind,NULL section,NULL payload FROM access
 UNION ALL SELECT 'record',h.section,json_array(${sqlRoot('h',omitArchive)},${sqlRecipes('h')},${masterRuleReadSql('h')},${integrity?stockValueReadSql('h'):"json('[]')"},${integrity?masterExtensionReadSql('h',omitDetails):"json('[]')"}) FROM access a JOIN np_master_catalog h ON h.store_id=a.id ORDER BY section`,...args);
 requireCondition(rows.some(r=>r.kind==='meta'),409,'master-catalog-stale','店舗設定の保存版が変更されました。');return rows.filter(r=>r.kind==='record');
}
export function masterSqliteRows(sqlite,storeId){return sqlite.prepare(`SELECT 'record' kind,h.section,json_array(${sqlRoot('h',false)},${sqlRecipes('h')},${masterRuleReadSql('h')},${stockValueReadSql('h')},${masterExtensionReadSql('h',false)}) payload FROM np_master_catalog h WHERE h.store_id=?`).all(storeId);}
export function decodeMasterCatalog(entries,raw,{omitArchive=false,omitDetails=false,integrity=false,deepRelationsMode=false}={}){
 check(validMasterEntries(entries,integrity,deepRelationsMode)&&Array.isArray(raw));const data=Object.fromEntries(entries.map(e=>[e.name,[]]));
 for(const row of raw){check(Object.hasOwn(data,row.section));const [root,recipes,rules,stockValues=[],extensionRows=[]]=JSON.parse(row.payload),entry=entries.find(e=>e.name===row.section);data[row.section].push(decodeMasterRecord(root,recipes,rules,stockValues,extensionRows,{stub:omitArchive&&archivedMaster(row.section),extended:Boolean(entry.ruleCounts),integrity:integrity&&activeMasterSections.includes(row.section),omitDetails}));}
 for(const e of entries){
  const rows=data[e.name];rows.sort((a,b)=>a.ordinal-b.ordinal);
  check(rows.every((row,i)=>row.ordinal===i)&&new Set(rows.map(row=>row.id)).size===rows.length&&same(entryOf(e.name,rows,Boolean(e.ruleCounts),integrity&&activeMasterSections.includes(e.name)),e));
 }
 return data;
}
function insertBatches(db,storeId,table,rows,condition,args){
 const out=[];let pending=[],size=2;
 const flush=()=>{if(!pending.length)return;out.push(prepared(db,`INSERT INTO ${table.name}(store_id,${table.columns.join(',')}) SELECT ?,${table.columns.map((_,n)=>`json_extract(value,'$[${n}]')`).join(',')} FROM json_each(?) WHERE ${condition}`,storeId,'['+pending.join(',')+']',...args));pending=[];size=2;};
 for(const row of rows){const text=JSON.stringify(row),n=bytes(text)+1;valid(n<180000);if(pending.length&&(size+n>180000||pending.length>=300))flush();pending.push(text);size+=n;}flush();return out;
}
export function writeMasterCatalogRows(db,storeId,storage,condition,args){
 if(!storage.masterEntries?.length)return [];
 const changes=storage.masterChanges??[],removed=storage.masterRemoved??[],ids=[...changes.map(row=>[row.root[0],row.id]),...removed];
 const out=storage.profileEntry?deleteMasterRules(db,storeId,ids,condition,args):[];
 // Delete updated recipes before updating their inventory parents. Keep
 // referenced stock rows in place when only their quantity or label changes.
 for(let i=0;i<ids.length;i+=200)out.push(prepared(db,`DELETE FROM np_master_recipe WHERE store_id=? AND (section,record_id) IN (SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]') FROM json_each(?)) AND ${condition}`,storeId,JSON.stringify(ids.slice(i,i+200)),...args));
 for(let i=0;i<removed.length;i+=200)out.push(prepared(db,`DELETE FROM np_master_catalog WHERE store_id=? AND (section,record_id) IN (SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]') FROM json_each(?)) AND ${condition}`,storeId,JSON.stringify(removed.slice(i,i+200)),...args));
 const rootRows=changes.map(r=>r.root),recipes=changes.flatMap(r=>r.recipes);
 // Upsert instead of delete+reinsert: untouched recipes keep their FK.
 let pending=[],size=2;const flush=()=>{if(!pending.length)return;const cols=masterCatalogTable.columns;
 out.push(prepared(db,`INSERT INTO np_master_catalog(store_id,${cols.join(',')}) SELECT ?,${cols.map((_,n)=>`json_extract(value,'$[${n}]')`).join(',')} FROM json_each(?) WHERE ${condition} ON CONFLICT(store_id,section,record_id) DO UPDATE SET ${cols.slice(2).map(c=>c+'=excluded.'+c).join(',')}`,storeId,'['+pending.join(',')+']',...args));pending=[];size=2;};
 for(const row of rootRows){const json=JSON.stringify(row),n=bytes(json)+1;valid(n<180000);if(pending.length&&(size+n>180000||pending.length>=300))flush();pending.push(json);size+=n;}flush();
 return [...out,...insertBatches(db,storeId,masterRecipeTable,recipes,condition,args),...(storage.profileEntry?writeMasterRules(db,storeId,changes,condition,args):[]),...(storage.masterIntegrityMode?writeMasterIntegrityRows(db,storeId,changes,condition,args):[])];
}
export async function readMasterRecord(db,actor,storeId,current,name,recordId,{extended=false,integrity=false}={}){
 requireCondition(masterSections.includes(name)&&id(recordId)&&current.role==='admin'&&!current.profileId,403,'master-catalog-query','店舗管理者が対象マスターを選択してください。');
 const rows=await readRows(db,`WITH access AS (SELECT s.id FROM np_stores s JOIN np_store_access m ON m.store_id=s.id AND m.uid=? AND m.role='admin' LEFT JOIN np_member_role_profiles p ON p.store_id=s.id AND p.uid=m.uid WHERE s.id=? AND s.revision=? AND p.profile_id IS NULL)
 SELECT 'meta' kind,NULL payload FROM access UNION ALL SELECT 'record',json_array(${sqlRoot('h',false)},${sqlRecipes('h')},${masterRuleReadSql('h')},${integrity?stockValueReadSql('h'):"json('[]')"},${integrity?masterExtensionReadSql('h',false):"json('[]')"}) FROM access a JOIN np_master_catalog h ON h.store_id=a.id WHERE h.section=? AND h.record_id=?`,actor.uid,storeId,current.revision,name,recordId);
 requireCondition(rows.some(r=>r.kind==='meta'),409,'master-catalog-stale','店舗設定の保存版が変更されました。');
 const data=rows.find(r=>r.kind==='record');if(!data)return null;return decodeMasterRecord(...JSON.parse(data.payload),{extended,integrity:integrity&&activeMasterSections.includes(name)}).value;
}
