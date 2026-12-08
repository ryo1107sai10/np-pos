import {ApiError,requireCondition} from './policy.mjs';
import {prepared,readRows} from './db-queries.mjs';

export const configRuleSections=['menuPriceHistory','castRateHistory','calculationRuleHistory','calculationSettings','commissionCampaigns'];
const singleton=new Set(['calculationRuleHistory','calculationSettings']);
const valueCols=['value_kind','value_key_order','value_fixed_yen','value_rate_bps','value_points_milli','service_rate_bps','service_rounding','tax_rounding','service_base','price_mode','service_rounding_unit','sales_discount_mode','allow_service_exclusion','allow_tax_override','allow_line_discount','allocation_json','value_legacy_json'];
export const ruleBookTable={name:'np_config_rule_books',columns:['section','subject_id','ordinal','baseline_price_yen','applied_date','activated_through','active_version_id','menu_id','cast_id','display_name','start_date','end_date','created_at','cancelled_at','cancel_reason','fixed_yen','rate_bps','points_milli',...valueCols,'key_order','legacy_detail','version_count','logical_bytes']};
export const ruleVersionTable={name:'np_config_rule_versions',columns:['section','subject_id','version_id','ordinal','kind','display_name','effective_from','applied_date','price_yen','target_id','recorded_at','actor_id','actor_label','actor_role','actor_key_order','reason','source',...valueCols,'key_order','legacy_detail','logical_bytes']};
export const configRuleTables=[ruleBookTable,ruleVersionTable];
// The rule engine still requires the complete effective-version set for
// deterministic scheduling. Keep an independent bounded 16 MiB workspace.
export const maxConfigRuleBytes=16*1024*1024;
const bytes=x=>new TextEncoder().encode(x).byteLength,object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x),natural=x=>Number.isSafeInteger(x)&&x>=0;
const id=x=>typeof x==='string'&&x.length>0&&x.length<=256&&!/[\u0000-\u001f]/.test(x),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const fail=()=>new ApiError(503,'config-rule-incomplete','料金・歩合設定台帳に不一致があります。元データは保持されています。');
const bad=()=>new ApiError(422,'config-rule-unavailable','料金・歩合設定台帳へ変換できないデータがあります。元データは保持されています。');
const check=x=>{if(!x)throw fail();},valid=x=>{if(!x)throw bad();};
const scalar=(v,type)=>{if(v===null)return null;if(type==='text'){valid(typeof v==='string');return v;}if(type==='bool'){valid(typeof v==='boolean');return Number(v);}if(type==='json')return JSON.stringify(v);const scale=type==='bps'?100:type==='milli'?1000:1;const n=Math.round(v*scale);valid(typeof v==='number'&&Number.isSafeInteger(n)&&n/scale===v);return n;};
const fromScalar=(v,type)=>{if(v===null)return null;if(type==='text'){check(typeof v==='string');return v;}if(type==='bool'){check(v===0||v===1);return Boolean(v);}if(type==='json')return JSON.parse(v);check(Number.isSafeInteger(v));return v/(type==='bps'?100:type==='milli'?1000:1);};
const bookSpec=[
 ['baselinePrice','baseline_price_yen','int'],['appliedDate','applied_date','text'],['activatedThrough','activated_through','text'],['activeVersionId','active_version_id','text'],
 ['menuId','menu_id','text'],['castId','cast_id','text'],['name','display_name','text'],['startDate','start_date','text'],['endDate','end_date','text'],['createdAt','created_at','int'],['cancelledAt','cancelled_at','int'],['cancelReason','cancel_reason','text'],['fixed','fixed_yen','int'],['rate','rate_bps','bps'],['points','points_milli','milli']
];
const versionSpec=[['kind','kind','text'],['name','display_name','text'],['effectiveFrom','effective_from','text'],['appliedDate','applied_date','text'],['price','price_yen','int'],['targetId','target_id','text'],['at','recorded_at','int'],['reason','reason','text'],['source','source','text']];
const valueSpec=[['fixed','value_fixed_yen','int'],['rate','value_rate_bps','bps'],['points','value_points_milli','milli'],['serviceRateBps','service_rate_bps','int'],['serviceRounding','service_rounding','text'],['taxRounding','tax_rounding','text'],['serviceBase','service_base','text'],['priceMode','price_mode','text'],['serviceRoundingUnit','service_rounding_unit','int'],['personalSalesDiscountMode','sales_discount_mode','text'],['allowOrderServiceExclusion','allow_service_exclusion','bool'],['allowOrderTaxOverride','allow_tax_override','bool'],['allowOrderLineDiscount','allow_line_discount','bool'],['castAllocation','allocation_json','json']];
const toFields=(row,value,spec)=>{for(const [key,col,type] of spec)row[col]=Object.hasOwn(value,key)?scalar(value[key],type):null;};
const valuesFor=(row,spec)=>Object.fromEntries(spec.map(([key,col,type])=>[key,fromScalar(row[col],type)]));
const orderObject=(order,fields)=>{check(Array.isArray(order)&&new Set(order).size===order.length&&order.every(k=>typeof k==='string'&&Object.hasOwn(fields,k)));return Object.fromEntries(order.map(k=>[k,fields[k]]));};
const extras=(value,skip)=>Object.fromEntries(Object.entries(value).filter(([key])=>!skip.includes(key)));
function encodeValue(row,value,present){
 for(const key of valueCols)row[key]=null;
 if(!present)return;
 if(value===null){row.value_kind='null';row.value_key_order='[]';return;}
 valid(object(value));row.value_kind='object';row.value_key_order=JSON.stringify(Object.keys(value));
 toFields(row,value,valueSpec);row.value_legacy_json=JSON.stringify(extras(value,valueSpec.map(r=>r[0])));
}
function decodeValue(row){
 if(row.value_kind==='null')return null;
 check(row.value_kind==='object');
 return orderObject(JSON.parse(row.value_key_order),{...JSON.parse(row.value_legacy_json),...valuesFor(row,valueSpec)});
}
const columnsToRow=(t,tuple)=>{check(Array.isArray(tuple)&&tuple.length===t.columns.length);return Object.fromEntries(t.columns.map((c,i)=>[c,tuple[i]]));};
const rootIdentity=(section,value)=>section==='menuPriceHistory'?value.menuId:section==='castRateHistory'?value.castId:section==='commissionCampaigns'?value.id:'store';
function encodeVersion(section,subject,value,ordinal){
 valid(object(value)&&id(value.id)&&natural(ordinal)&&(!Object.hasOwn(value,'menuId')||section==='menuPriceHistory'&&value.menuId===subject)&&(!Object.hasOwn(value,'castId')||section==='castRateHistory'&&value.castId===subject));
 const row={section,subject_id:subject,version_id:value.id,ordinal};toFields(row,value,versionSpec);
 const valueField=section==='castRateHistory'?'override':section==='calculationRuleHistory'?'settings':null;
 encodeValue(row,valueField?value[valueField]:undefined,Boolean(valueField&&Object.hasOwn(value,valueField)));
 if(Object.hasOwn(value,'actor')){
  valid(object(value.actor)&&Object.keys(value.actor).every(k=>['id','label','role'].includes(k)));
  row.actor_id=value.actor.id??null;row.actor_label=value.actor.label??null;row.actor_role=value.actor.role??null;row.actor_key_order=JSON.stringify(Object.keys(value.actor));
  valid([row.actor_id,row.actor_label,row.actor_role].every(v=>v===null||typeof v==='string'));
 }
 row.key_order=JSON.stringify(Object.keys(value));row.legacy_detail=JSON.stringify(extras(value,['id','menuId','castId','actor',...versionSpec.map(r=>r[0]),...(valueField?[valueField]:[])]));
 row.logical_bytes=bytes(JSON.stringify(value));const tuple=ruleVersionTable.columns.map(c=>row[c]??null);valid(row.logical_bytes<=160000&&bytes(JSON.stringify(tuple))<=160000);
 return {id:value.id,ordinal,value,tuple};
}
function encodeBook(section,value,ordinal){
 valid(configRuleSections.includes(section)&&object(value)&&natural(ordinal)&&id(rootIdentity(section,value)));
 const subject=rootIdentity(section,value),row={section,subject_id:subject,ordinal};toFields(row,value,bookSpec);
 if(section==='commissionCampaigns')valid(id(value.id));
 const hasVersions=['menuPriceHistory','castRateHistory','calculationRuleHistory'].includes(section);
 if(hasVersions)valid(Array.isArray(value.versions));
 const versions=hasVersions?value.versions.map((v,i)=>encodeVersion(section,subject,v,i)):[];
 valid(new Set(versions.map(r=>r.id)).size===versions.length);
 const baselineField=section==='castRateHistory'||section==='calculationRuleHistory'?'baseline':null;
 if(section==='calculationSettings')encodeValue(row,value,true);else encodeValue(row,baselineField?value[baselineField]:undefined,Boolean(baselineField&&Object.hasOwn(value,baselineField)));
 row.key_order=JSON.stringify(Object.keys(value));
 // Known price/commission values have first class typed fields. Preserve
 // only unknown legacy extension fields without duplicating known values.
 row.legacy_detail=JSON.stringify(section==='calculationSettings'?{}:extras(value,[...bookSpec.map(r=>r[0]),...(hasVersions?['versions']:[]),...(baselineField?[baselineField]:[]),...(section==='commissionCampaigns'?['id']:[])]));
 row.version_count=versions.length;row.logical_bytes=bytes(JSON.stringify(value));const tuple=ruleBookTable.columns.map(c=>row[c]??null);
 valid(bytes(JSON.stringify(tuple))<=160000);
 return {id:subject,ordinal,value,root:tuple,versions,logicalBytes:row.logical_bytes};
}
function decodeVersion(section,subject,tuple,i){
 const row=columnsToRow(ruleVersionTable,tuple);check(row.section===section&&row.subject_id===subject&&row.ordinal===i);
 const fields={...JSON.parse(row.legacy_detail),...valuesFor(row,versionSpec),id:row.version_id,menuId:subject,castId:subject};
 if(row.actor_key_order!==null)fields.actor=orderObject(JSON.parse(row.actor_key_order),{id:row.actor_id,label:row.actor_label,role:row.actor_role});
 if(row.value_kind!==null)fields[section==='castRateHistory'?'override':'settings']=decodeValue(row);
 const value=orderObject(JSON.parse(row.key_order),fields);const actual=encodeVersion(section,subject,value,i);check(same(actual.tuple,tuple));return actual;
}
function decodeBook(root,versions){
 try{
 const row=columnsToRow(ruleBookTable,root),section=row.section,subject=row.subject_id;
 check(configRuleSections.includes(section)&&id(subject)&&natural(row.ordinal)&&versions.length===row.version_count);
 const decoded=versions.map((v,i)=>decodeVersion(section,subject,v,i));
 const fields={...JSON.parse(row.legacy_detail),...valuesFor(row,bookSpec),id:subject,versions:decoded.map(v=>v.value)};
 if(row.value_kind!==null)fields.baseline=decodeValue(row);
 const value=section==='calculationSettings'?decodeValue(row):orderObject(JSON.parse(row.key_order),fields);
 const actual=encodeBook(section,value,row.ordinal);
 check(actual.id===subject&&same(actual.root,root)&&same(actual.versions.map(v=>v.tuple),versions));return actual;
 }catch(error){if(error?.code==='config-rule-incomplete')throw error;throw fail();}
}
const entryOf=(name,rows)=>({name,external:'config-rule-ledger',count:0,reversed:false,bookCount:rows.length,versionCount:rows.reduce((s,r)=>s+r.versions.length,0),recordBytes:rows.reduce((s,r)=>s+r.logicalBytes,0),bytes:rows.reduce((s,r)=>s+r.logicalBytes,0)+(singleton.has(name)?0:2+Math.max(0,rows.length-1))});
export const configRuleBytes=entries=>(entries??[]).reduce((s,r)=>s+r.bytes,0);
export function validConfigRuleEntry(e){return configRuleSections.includes(e?.name)&&e.external==='config-rule-ledger'&&e.count===0&&e.reversed===false&&['bookCount','versionCount','recordBytes','bytes'].every(k=>natural(e[k]))&&e.bytes===e.recordBytes+(singleton.has(e.name)?0:2+Math.max(0,e.bookCount-1))&&(!singleton.has(e.name)||e.bookCount===1)&&((e.bookCount===0)===(e.recordBytes===0));}
export const validConfigRuleEntries=entries=>Array.isArray(entries)&&new Set(entries.map(x=>x.name)).size===entries.length&&entries.every(validConfigRuleEntry)&&configRuleBytes(entries)<=maxConfigRuleBytes;
export function configRuleEntriesFromManifest(manifest){if(typeof manifest!=='string'||!manifest.startsWith('NP-POS-SECTIONS-VE\n'))return [];let e;try{e=JSON.parse(manifest.slice(19)).entries.filter(r=>r.external==='config-rule-ledger');}catch{throw fail();}check(validConfigRuleEntries(e));return e;}
export const configRuleBackupCondition="EXISTS(SELECT 1 FROM np_state_chunks marker WHERE marker.store_id=? AND marker.position=0 AND substr(marker.payload,1,19)='NP-POS-SECTIONS-VE'||char(10))";
export function encodeConfigRuleSection(name,value,previous){
 const values=singleton.has(name)?[value]:value;valid(Array.isArray(values));const old=new Map((previous?.configRuleRows?.[name]??[]).map(r=>[r.id,r])),rows=[],changes=[];
 for(const [i,record] of values.entries()){
  const subject=rootIdentity(name,record),prior=old.get(subject);old.delete(subject);
  const row=prior&&prior.ordinal===i&&same(prior.value,record)?prior:encodeBook(name,record,i);rows.push(row);if(row!==prior)changes.push({before:prior??null,after:row});
 }
 valid(new Set(rows.map(r=>r.id)).size===rows.length);return {entry:entryOf(name,rows),rows,changes,removed:[...old.values()]};
}
const rootSql=alias=>`json_array(${ruleBookTable.columns.map(c=>alias+'.'+c).join(',')})`;
const versionTuple=alias=>`json_array(${ruleVersionTable.columns.map(c=>alias+'.'+c).join(',')})`;
const access=actor=>actor?`SELECT s.id FROM np_stores s JOIN np_store_access m ON m.store_id=s.id AND m.uid=? AND m.role=? LEFT JOIN np_member_role_profiles p ON p.store_id=s.id AND p.uid=m.uid WHERE s.id=? AND s.revision=? AND p.profile_id IS ?`:'SELECT id FROM np_stores WHERE id=? AND revision=?';
const args=(actor,storeId,current)=>actor?[actor.uid,current.role,storeId,current.revision,current.profileId??null]:[storeId,current.revision];
export async function readConfigRuleRows(db,actor,storeId,current,entries){
 if(!entries.length)return[];
 const rows=await readRows(db,`WITH access AS (${access(actor)}) SELECT 'meta' kind,NULL section,json_array((SELECT COUNT(*) FROM np_config_rule_books WHERE store_id=a.id),(SELECT COUNT(*) FROM np_config_rule_versions WHERE store_id=a.id)) payload FROM access a
 UNION ALL SELECT 'book',h.section,${rootSql('h')} FROM access a JOIN np_config_rule_books h ON h.store_id=a.id
 UNION ALL SELECT 'version',v.section,${versionTuple('v')} FROM access a JOIN np_config_rule_versions v ON v.store_id=a.id`,...args(actor,storeId,current));
 const meta=rows.find(r=>r.kind==='meta');requireCondition(meta,409,'config-rule-stale','料金・歩合設定の保存版が変更されました。');
 check(same(JSON.parse(meta.payload),[entries.reduce((s,e)=>s+e.bookCount,0),entries.reduce((s,e)=>s+e.versionCount,0)]));return rows.filter(r=>r.kind!=='meta');
}
export function configRuleSqliteRows(sqlite,storeId){return sqlite.prepare(`SELECT 'book' kind,h.section,${rootSql('h')} payload FROM np_config_rule_books h WHERE h.store_id=? UNION ALL SELECT 'version',v.section,${versionTuple('v')} FROM np_config_rule_versions v WHERE v.store_id=?`).all(storeId,storeId);}
export function decodeConfigRules(entries,raw){
 check(validConfigRuleEntries(entries)&&Array.isArray(raw));const data=Object.fromEntries(entries.map(e=>[e.name,[]])),parents=new Map(),children=[];
 const key=(section,subject)=>JSON.stringify([section,subject]);
 for(const row of raw){
  check(Object.hasOwn(data,row.section)&&['book','version'].includes(row.kind));const tuple=JSON.parse(row.payload);
  if(row.kind==='book'){const h=columnsToRow(ruleBookTable,tuple),k=key(h.section,h.subject_id);check(h.section===row.section&&!parents.has(k));parents.set(k,{tuple,versions:[]});}
  else children.push(tuple);
 }
 for(const tuple of children){const v=columnsToRow(ruleVersionTable,tuple),parent=parents.get(key(v.section,v.subject_id));check(parent);parent.versions.push(tuple);}
 for(const {tuple,versions} of parents.values()){const row=decodeBook(tuple,versions.sort((a,b)=>a[3]-b[3]));data[tuple[0]].push(row);}
 for(const e of entries){const rows=data[e.name];rows.sort((a,b)=>a.ordinal-b.ordinal);check(rows.every((r,i)=>r.ordinal===i)&&new Set(rows.map(r=>r.id)).size===rows.length&&same(entryOf(e.name,rows),e));}
 return data;
}
export const configRuleValue=(section,rows)=>singleton.has(section)?rows[0].value:rows.map(r=>r.value);
function batches(rows,fn){const out=[];let pending=[],size=2;const flush=()=>{if(pending.length){out.push(fn(JSON.stringify(pending)));pending=[];size=2;}};for(const row of rows){const n=bytes(JSON.stringify(row))+1;valid(n<180000);if(pending.length&&(size+n>180000||pending.length>=250))flush();pending.push(row);size+=n;}flush();return out;}
function upsert(db,storeId,table,keys,rows,condition,args){
 const c=table.columns;return batches(rows,json=>prepared(db,`INSERT INTO ${table.name}(store_id,${c.join(',')}) SELECT ?,${c.map((_,i)=>`json_extract(value,'$[${i}]')`).join(',')} FROM json_each(?) WHERE ${condition} ON CONFLICT(store_id,${keys.join(',')}) DO UPDATE SET ${c.filter(k=>!keys.includes(k)).map(k=>k+'=excluded.'+k).join(',')}`,storeId,json,...args));
}
export function writeConfigRuleRows(db,storeId,storage,condition,args){
 if(!storage.profileEntry)return[];
 const changes=storage.configRuleChanges??[],removed=storage.configRuleRemoved??[],out=[];
 out.push(...batches(removed.map(r=>[r.root[0],r.id]),json=>prepared(db,`DELETE FROM np_config_rule_books WHERE store_id=? AND (section,subject_id) IN (SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]') FROM json_each(?)) AND ${condition}`,storeId,json,...args)));
 // Compatible engines append versions, activate book dates, and cancel
 // by new version. Preserve unchanged rows; no whole-history rewrite.
 const versions=[],deletes=[];
 for(const c of changes){
  const old=new Map((c.before?.versions??[]).map(v=>[v.id,v]));
  for(const v of c.after.versions){const prior=old.get(v.id);old.delete(v.id);if(!prior||!same(v.tuple,prior.tuple))versions.push(v.tuple);}
  for(const v of old.values())deletes.push([c.after.root[0],c.after.id,v.id]);
 }
 out.push(...batches(deletes,json=>prepared(db,`DELETE FROM np_config_rule_versions WHERE store_id=? AND (section,subject_id,version_id) IN(SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]') FROM json_each(?)) AND ${condition}`,storeId,json,...args)));
 out.push(...upsert(db,storeId,ruleBookTable,['section','subject_id'],changes.map(c=>c.after.root),condition,args));
 out.push(...upsert(db,storeId,ruleVersionTable,['section','subject_id','version_id'],versions,condition,args));
 return out;
}
export async function readConfigRuleRecord(db,actor,storeId,current,section,subject,versionId=null){
 requireCondition(configRuleSections.includes(section)&&id(subject)&&(versionId===null||id(versionId))&&current.role==='admin'&&!current.profileId,403,'config-rule-query','店舗管理者が対象設定を選んでください。');
 const auth=args(actor,storeId,current);
 if(versionId!==null){
  const rows=await readRows(db,`WITH access AS (${access(actor)}) SELECT 'meta' kind,NULL payload FROM access UNION ALL SELECT 'version',${versionTuple('v')} FROM access a JOIN np_config_rule_versions v ON v.store_id=a.id WHERE v.section=? AND v.subject_id=? AND v.version_id=?`,...auth,section,subject,versionId);
  requireCondition(rows.some(r=>r.kind==='meta'),409,'config-rule-stale','料金・歩合設定の保存版が変更されました。');const found=rows.find(r=>r.kind==='version');if(!found)return null;
  const t=JSON.parse(found.payload);return decodeVersion(section,subject,t,t[3]).value;
 }
 const rows=await readRows(db,`WITH access AS (${access(actor)}), selected AS (SELECT h.* FROM access a JOIN np_config_rule_books h ON h.store_id=a.id WHERE h.section=? AND h.subject_id=?)
 SELECT 'meta' kind,json_array((SELECT logical_bytes FROM selected)) payload FROM access
 UNION ALL SELECT 'book',${rootSql('h')} FROM selected h WHERE logical_bytes<=524288
 UNION ALL SELECT 'version',${versionTuple('v')} FROM selected h JOIN np_config_rule_versions v ON v.store_id=h.store_id AND v.section=h.section AND v.subject_id=h.subject_id WHERE h.logical_bytes<=524288`,...auth,section,subject);
 const meta=rows.find(r=>r.kind==='meta');requireCondition(meta,409,'config-rule-stale','料金・歩合設定の保存版が変更されました。');const [size]=JSON.parse(meta.payload);if(size===null)return null;
 requireCondition(size<=524288,413,'config-rule-query-size','設定履歴が大きいため、個別版IDを指定してください。');
 const found=rows.find(r=>r.kind==='book');check(found);
 return decodeBook(JSON.parse(found.payload),rows.filter(r=>r.kind==='version').map(r=>JSON.parse(r.payload)).sort((a,b)=>a[3]-b[3])).value;
}
