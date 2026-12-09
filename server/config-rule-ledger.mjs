import {ApiError,requireCondition} from './policy.mjs';
import {prepared,readRows} from './db-queries.mjs';
import {isReportDate} from '../docs/report-period.mjs';
import {normalizeCalculationSettings} from '../docs/calculation-settings.mjs';
import {normalizeCastRateOverride} from '../docs/cast-rate-history.mjs';

export const configRuleSections=['menuPriceHistory','castRateHistory','calculationRuleHistory','calculationSettings','commissionCampaigns'];
const singleton=new Set(['calculationRuleHistory','calculationSettings']);
const valueCols=['value_kind','value_key_order','value_fixed_yen','value_rate_bps','value_points_milli','service_rate_bps','service_rounding','tax_rounding','service_base','price_mode','service_rounding_unit','sales_discount_mode','allow_service_exclusion','allow_tax_override','allow_line_discount','allocation_json','value_legacy_json'];
export const ruleBookTable={name:'np_config_rule_books',columns:['section','subject_id','ordinal','baseline_price_yen','applied_date','activated_through','active_version_id','menu_id','cast_id','display_name','start_date','end_date','created_at','cancelled_at','cancel_reason','fixed_yen','rate_bps','points_milli',...valueCols,'key_order','legacy_detail','version_count','logical_bytes']};
export const ruleVersionTable={name:'np_config_rule_versions',columns:['section','subject_id','version_id','ordinal','kind','display_name','effective_from','applied_date','price_yen','target_id','recorded_at','actor_id','actor_label','actor_role','actor_key_order','reason','source',...valueCols,'key_order','legacy_detail','logical_bytes']};
export const configRuleTables=[ruleBookTable,ruleVersionTable];
// V14 reads complete histories, while V15 keeps historical versions behind
// the indexed effective-date lookup. A large stored journal is not a live view.
export const maxLegacyConfigRuleBytes=16*1024*1024;
export const maxConfigRuleBytes=128*1024*1024;
export const configRuleOmissionThreshold=2*1024*1024;
export const maxConfigRuleWorkspaceBytes=16*1024*1024;
export const configRuleWorkspaceLimit=deep=>deep?24*1024*1024:maxConfigRuleWorkspaceBytes;
export const configRuleLimit=targeted=>targeted?maxConfigRuleBytes:maxLegacyConfigRuleBytes;
export const configRuleHistorySections=['menuPriceHistory','castRateHistory','calculationRuleHistory'];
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
const entryOf=(name,rows)=>({name,external:'config-rule-ledger',count:0,reversed:false,bookCount:rows.length,versionCount:rows.reduce((s,r)=>s+(r.versionCount??r.versions.length),0),recordBytes:rows.reduce((s,r)=>s+r.logicalBytes,0),bytes:rows.reduce((s,r)=>s+r.logicalBytes,0)+(singleton.has(name)?0:2+Math.max(0,rows.length-1))});
export const configRuleBytes=entries=>(entries??[]).reduce((s,r)=>s+r.bytes,0);
export function validConfigRuleEntry(e){return configRuleSections.includes(e?.name)&&e.external==='config-rule-ledger'&&e.count===0&&e.reversed===false&&['bookCount','versionCount','recordBytes','bytes'].every(k=>natural(e[k]))&&e.bytes===e.recordBytes+(singleton.has(e.name)?0:2+Math.max(0,e.bookCount-1))&&(!singleton.has(e.name)||e.bookCount===1)&&((e.bookCount===0)===(e.recordBytes===0));}
export const validConfigRuleEntries=(entries,targeted=false)=>Array.isArray(entries)&&new Set(entries.map(x=>x.name)).size===entries.length&&entries.every(validConfigRuleEntry)&&configRuleBytes(entries)<=configRuleLimit(targeted);
export function configRuleEntriesFromManifest(manifest){if(typeof manifest!=='string'||!['NP-POS-SECTIONS-VE\n','NP-POS-SECTIONS-VF\n','NP-POS-SECTIONS-VG\n','NP-POS-SECTIONS-VH\n','NP-POS-SECTIONS-VI\n','NP-POS-SECTIONS-VJ\n'].some(prefix=>manifest.startsWith(prefix)))return [];let e;try{e=JSON.parse(manifest.slice(19)).entries.filter(r=>r.external==='config-rule-ledger');}catch{throw fail();}check(validConfigRuleEntries(e,['NP-POS-SECTIONS-VF\n','NP-POS-SECTIONS-VG\n','NP-POS-SECTIONS-VH\n','NP-POS-SECTIONS-VI\n','NP-POS-SECTIONS-VJ\n'].some(prefix=>manifest.startsWith(prefix))));return e;}
export const configRuleOmissionSql=(metadata,marker)=>`CASE WHEN substr(${marker},1,19) IN ('NP-POS-SECTIONS-VF'||char(10),'NP-POS-SECTIONS-VG'||char(10),'NP-POS-SECTIONS-VH'||char(10),'NP-POS-SECTIONS-VI'||char(10),'NP-POS-SECTIONS-VJ'||char(10)) AND json_valid(${metadata}) AND (SELECT COALESCE(SUM(json_extract(value,'$.bytes')),0) FROM json_each(${metadata},'$.entries') WHERE json_extract(value,'$.external')='config-rule-ledger')>=${configRuleOmissionThreshold} THEN 1 ELSE 0 END`;
export const configRuleBackupCondition="EXISTS(SELECT 1 FROM np_state_chunks marker WHERE marker.store_id=? AND marker.position=0 AND substr(marker.payload,1,19) IN ('NP-POS-SECTIONS-VE'||char(10),'NP-POS-SECTIONS-VF'||char(10),'NP-POS-SECTIONS-VG'||char(10),'NP-POS-SECTIONS-VH'||char(10),'NP-POS-SECTIONS-VI'||char(10),'NP-POS-SECTIONS-VJ'||char(10)))";
export function encodeConfigRuleSection(name,value,previous){
 const values=singleton.has(name)?[value]:value;valid(Array.isArray(values));const old=new Map((previous?.configRuleRows?.[name]??[]).map(r=>[r.id,r])),rows=[],changes=[];
 for(const [i,record] of values.entries()){
  const subject=rootIdentity(name,record),prior=old.get(subject);old.delete(subject);
  const row=prior&&prior.ordinal===i&&same(prior.value,record)?prior:encodeBook(name,record,i);rows.push(row);if(row!==prior)changes.push({before:prior??null,after:row});
 }
 valid(new Set(rows.map(r=>r.id)).size===rows.length);return {entry:entryOf(name,rows),rows,changes,removed:[...old.values()]};
}
// Only applied-date/root metadata may change on opening a new business day.
// A selected version keeps its original ordinal. Every omitted version and
// its bytes remain canonical, and are not considered deleted by the writer.
const mutableActivationFields=['appliedDate','activatedThrough','activeVersionId'];
function projectedBook(root,versions){
 const row=columnsToRow(ruleBookTable,root),{section,subject_id:subject,ordinal}=row;
 check(configRuleHistorySections.includes(section)&&id(subject)&&natural(ordinal)&&natural(row.version_count)&&row.version_count>0&&natural(row.logical_bytes));
 const decoded=versions.map(t=>decodeVersion(section,subject,t,t[3])).sort((a,b)=>a.ordinal-b.ordinal);
 check(decoded.every(v=>v.ordinal<row.version_count&&isReportDate(v.value.effectiveFrom)&&(section==='calculationRuleHistory'||v.value.kind===(section==='menuPriceHistory'?'price':'rate')))&&new Set(decoded.map(v=>v.ordinal)).size===decoded.length&&new Set(decoded.map(v=>v.id)).size===decoded.length);
 const fields={...JSON.parse(row.legacy_detail),...valuesFor(row,bookSpec),id:subject,versions:decoded.map(v=>v.value)};
 if(row.value_kind!==null)fields.baseline=decodeValue(row);
 const value=orderObject(JSON.parse(row.key_order),fields),reencoded=encodeBook(section,value,ordinal);
 const metaColumns=new Set(['version_count','logical_bytes']);
 check(reencoded.root.every((v,i)=>metaColumns.has(ruleBookTable.columns[i])||same(v,root[i]))&&reencoded.logicalBytes<=row.logical_bytes);
 const active=selectedVersion(value,value.appliedDate);
 check(isReportDate(value.appliedDate)&&(!Object.hasOwn(value,'activeVersionId')||value.activeVersionId===(active?.id??null)));
 return {id:subject,ordinal,value,root,versions:decoded,logicalBytes:row.logical_bytes,versionCount:row.version_count,projected:true};
}
function selectedVersion(book,date){
 const latest=new Map();
 for(const row of book.versions??[]){
  if(row.kind==='cancel'){if(latest.get(row.effectiveFrom)?.id===row.targetId)latest.delete(row.effectiveFrom);}
  else latest.set(row.effectiveFrom,row);
 }
 return [...latest.values()].filter(row=>row.effectiveFrom<=date).sort((a,b)=>a.effectiveFrom.localeCompare(b.effectiveFrom)).at(-1)??null;
}
export function verifyProjectedConfigState(state){
 const open=state.day?.status==='open',menuById=new Map(state.menu.map(row=>[row.id,row])),castById=new Map(state.cast.map(row=>[row.id,row]));
 for(const book of state.menuPriceHistory??[]){
  const item=menuById.get(book.menuId);
  if(item)check((!open||book.appliedDate===state.day.date)&&item.price===(selectedVersion(book,book.appliedDate)?.price??book.baselinePrice));
 }
 for(const book of state.castRateHistory??[]){
  const person=castById.get(book.castId);
  if(person){
   const active=selectedVersion(book,book.appliedDate);
   check((!open||book.appliedDate===state.day.date)&&same(normalizeCastRateOverride(person.commissionOverride),normalizeCastRateOverride(active?active.override:book.baseline)));
  }
 }
 const book=state.calculationRuleHistory;
 if(book)check(state.calculationSettings&&(!open||book.appliedDate===state.day.date)&&same(normalizeCalculationSettings(state.calculationSettings),normalizeCalculationSettings(selectedVersion(book,book.appliedDate)?.settings??book.baseline)));
}
export const configRuleMutationTypes=['saveMenuPrice','cancelMenuPrice','saveCastRateSchedule','cancelCastRateSchedule','saveCalculationSettings'];
const sectionForCommand=type=>type==='saveCalculationSettings'?'calculationRuleHistory':type==='saveMenuPrice'||type==='cancelMenuPrice'?'menuPriceHistory':'castRateHistory';
export function encodeProjectedRuleSection(name,value,previous,activationDate=null,mutation=null){
 const prior=previous.configRuleRows[name]??[],values=singleton.has(name)?[value]:value;
 const target=mutation?.section===name?mutation:null,calculationChange=name==='calculationSettings'&&mutation?.section==='calculationRuleHistory';
 check(Array.isArray(values)&&values.length>=prior.length&&values.length<=prior.length+((target||calculationChange)?1:0));
 const changes=[],rows=values.map((v,i)=>{
  const before=prior[i],subject=rootIdentity(name,v),isTarget=target?.subject===subject;
  if(!before){
   check((isTarget||calculationChange)&&i===prior.length);
   const after=encodeBook(name,v,i);
   if(isTarget)check(after.versions.length===1&&after.versions[0].id===target.versionId);
   changes.push({before:null,after});return after;
  }
  check(before.id===subject);
  if(same(v,before.value))return before;
  requireCondition(isReportDate(activationDate)||isTarget||calculationChange,409,'config-rule-scope','履歴を省略した状態で設定を変更できません。元データは保持されています。');
  if(name==='calculationSettings'&&!before.projected&&(isReportDate(activationDate)||calculationChange)){const after=encodeBook(name,v,i);changes.push({before,after});return after;}
  requireCondition(before.projected,409,'config-rule-scope','履歴を省略した状態で設定を変更できません。');
  const comparable={...v};
  for(const k of mutableActivationFields)if(Object.hasOwn(before.value,k))comparable[k]=before.value[k];else delete comparable[k];
  let appended=null;
  if(isTarget){
   check(Array.isArray(v.versions)&&v.versions.length===before.versions.length+1&&same(v.versions.slice(0,-1),before.value.versions));
   appended=encodeVersion(name,subject,v.versions.at(-1),before.versionCount);
   check(appended.id===target.versionId&&before.versions.length>0);
   comparable.versions=before.value.versions;
  }else check(v.appliedDate===activationDate);
  check(same(comparable,before.value));
  const selected=selectedVersion(v,v.appliedDate);
  if(Object.hasOwn(v,'activeVersionId'))check(v.activeVersionId===(selected?.id??null)&&v.activatedThrough===(before.value.activatedThrough>v.appliedDate?before.value.activatedThrough:v.appliedDate));
  const actual=encodeBook(name,v,i),root=[...actual.root],logicalBytes=before.logicalBytes+actual.logicalBytes-bytes(JSON.stringify(before.value));
  check(logicalBytes>=actual.logicalBytes);
  const versionCount=before.versionCount+(appended?1:0);
  root[ruleBookTable.columns.indexOf('logical_bytes')]=logicalBytes;
  root[ruleBookTable.columns.indexOf('version_count')]=versionCount;
  const after={...before,value:v,root,logicalBytes,versionCount,versions:appended?[...before.versions,appended]:before.versions};
  changes.push({before,after});return after;
 });
 if(target)check(changes.filter(c=>c.after.id===target.subject).length===1);
 return {entry:entryOf(name,rows),rows,changes,removed:[]};
}
const rootSql=alias=>`json_array(${ruleBookTable.columns.map(c=>alias+'.'+c).join(',')})`;
const versionTuple=alias=>`json_array(${ruleVersionTable.columns.map(c=>alias+'.'+c).join(',')})`;
const access=actor=>actor?`SELECT s.id FROM np_stores s JOIN np_store_access m ON m.store_id=s.id AND m.uid=? AND m.role=? LEFT JOIN np_member_role_profiles p ON p.store_id=s.id AND p.uid=m.uid WHERE s.id=? AND s.revision=? AND p.profile_id IS ?`:'SELECT id FROM np_stores WHERE id=? AND revision=?';
const args=(actor,storeId,current)=>actor?[actor.uid,current.role,storeId,current.revision,current.profileId??null]:[storeId,current.revision];
const effectiveVersionSql=(alias,date)=>`(SELECT v.version_id FROM np_config_rule_versions v
 WHERE v.store_id=${alias}.store_id AND v.section=${alias}.section AND v.subject_id=${alias}.subject_id AND v.effective_from<=${date}
 AND (v.kind IS NULL OR v.kind IN ('price','rate'))
 AND NOT EXISTS(SELECT 1 FROM np_config_rule_versions later WHERE later.store_id=v.store_id AND later.section=v.section AND later.subject_id=v.subject_id AND later.effective_from=v.effective_from AND later.ordinal>v.ordinal)
 ORDER BY v.effective_from DESC,v.ordinal DESC LIMIT 1)`;
export async function readConfigRuleRows(db,actor,storeId,current,entries,{omit=false,openDate=null,deepRelationsMode=false}={}){
 if(!entries.length)return[];
 check(openDate===null||isReportDate(openDate));
 const selectedAt=date=>`SELECT 'version',v.section,${versionTuple('v')} FROM access a JOIN np_config_rule_books h ON h.store_id=a.id JOIN np_config_rule_versions v ON v.store_id=h.store_id AND v.section=h.section AND v.subject_id=h.subject_id AND v.version_id=${effectiveVersionSql('h',date)}`;
 const selection=omit?selectedAt('h.applied_date')+(openDate!==null?' UNION '+selectedAt('?'):''):`SELECT 'version',v.section,${versionTuple('v')} FROM access a JOIN np_config_rule_versions v ON v.store_id=a.id`;
 const rows=await readRows(db,`WITH access AS (${access(actor)}) SELECT 'meta' kind,NULL section,json_array((SELECT COUNT(*) FROM np_config_rule_books WHERE store_id=a.id),(SELECT COUNT(*) FROM np_config_rule_versions WHERE store_id=a.id),${omit?`(SELECT COUNT(*) FROM np_config_rule_books h WHERE h.store_id=a.id AND h.version_count<>(SELECT COUNT(*) FROM np_config_rule_versions v WHERE v.store_id=h.store_id AND v.section=h.section AND v.subject_id=h.subject_id))`:'0'}) payload FROM access a
 UNION ALL SELECT 'book',h.section,${rootSql('h')} FROM access a JOIN np_config_rule_books h ON h.store_id=a.id
 UNION ALL ${selection}`,...args(actor,storeId,current),...(omit&&openDate!==null?[openDate]:[]));
 const meta=rows.find(r=>r.kind==='meta');requireCondition(meta,409,'config-rule-stale','料金・歩合設定の保存版が変更されました。');
 check(same(JSON.parse(meta.payload),[entries.reduce((s,e)=>s+e.bookCount,0),entries.reduce((s,e)=>s+e.versionCount,0),0]));
 const result=rows.filter(r=>r.kind!=='meta');
 if(omit)requireCondition(result.reduce((n,row)=>n+bytes(row.payload),0)<=configRuleWorkspaceLimit(deepRelationsMode),413,'config-rule-workspace','営業用の設定が大きすぎます。管理者に連絡してください。');
 return result;
}
// Read only the affected subject's last append event and, for cancellation,
// the exact still-effective pending version. No history is materialized just
// to allocate the globally sequential version ID.
export async function prepareConfigRuleMutation(db,actor,storeId,current,source,command){
 requireCondition(current.storage?.configRulesOmitted&&current.role==='admin'&&!current.profileId&&configRuleMutationTypes.includes(command.type),409,'config-rule-scope','設定を個別に選択してください。');
 const section=sectionForCommand(command.type),subject=section==='menuPriceHistory'?command.menuId:section==='castRateHistory'?command.castId:'store';
 requireCondition(id(subject),400,'config-rule-query','設定IDを確認してください。');
 const count=current.storage.configRuleEntries.find(e=>e.name===section)?.versionCount??0;
 requireCondition(count<(section==='calculationRuleHistory'?2000:10000),413,'config-rule-version-count','設定履歴の件数上限です。元データは保持されています。');
 const versionId=section==='menuPriceHistory'?'menu-price-version-'+(count+1):section==='castRateHistory'?'cast-rate-version-'+(count+1):'calculation-rule-'+source.nextId;
 const mutation={section,subject,versionId};
 const prior=current.storage.configRuleRows[section]?.find(row=>row.id===subject),cancel=command.type.startsWith('cancel');
 const auth=args(actor,storeId,current);
 const rows=await readRows(db,`WITH access AS (${access(actor)}), book AS (SELECT h.* FROM access a JOIN np_config_rule_books h ON h.store_id=a.id WHERE h.section=? AND h.subject_id=?)
 SELECT 'meta' kind,json_array((SELECT version_count FROM book),(SELECT COUNT(*) FROM book h JOIN np_config_rule_versions v ON v.store_id=h.store_id AND v.section=h.section AND v.subject_id=h.subject_id)) payload FROM access
 UNION ALL SELECT 'last',${versionTuple('v')} FROM book h JOIN np_config_rule_versions v ON v.store_id=h.store_id AND v.section=h.section AND v.subject_id=h.subject_id AND v.ordinal=h.version_count-1
 ${cancel?`UNION ALL SELECT 'target',${versionTuple('v')} FROM book h JOIN np_config_rule_versions v ON v.store_id=h.store_id AND v.section=h.section AND v.subject_id=h.subject_id AND v.version_id=? AND v.effective_from>h.activated_through AND v.kind IN ('price','rate') AND NOT EXISTS(SELECT 1 FROM np_config_rule_versions later WHERE later.store_id=v.store_id AND later.section=v.section AND later.subject_id=v.subject_id AND later.effective_from=v.effective_from AND later.ordinal>v.ordinal)`:''}`,...auth,section,subject,...(cancel?[command.versionId]:[]));
 const meta=rows.find(r=>r.kind==='meta');requireCondition(meta,409,'config-rule-stale','保存版が更新されました。');
 check(same(JSON.parse(meta.payload),[prior?.versionCount??null,prior?.versionCount??0]));
 if(!prior){requireCondition(!cancel,409,'config-rule-cancel','予約された設定を選択してください。');return {source,mutation};}
 const last=rows.find(r=>r.kind==='last'),target=rows.find(r=>r.kind==='target');check(last);
 requireCondition(!cancel||target,409,'config-rule-cancel','未適用の有効な予約を指定してください。');
 const versions=new Map(prior.versions.map(v=>[v.id,v]));
 for(const row of [last,target].filter(Boolean)){
  const tuple=JSON.parse(row.payload),v=decodeVersion(section,subject,tuple,tuple[3]);
  check(v.ordinal<prior.versionCount&&(!versions.has(v.id)||same(versions.get(v.id).tuple,v.tuple)));
  versions.set(v.id,v);
 }
 const ordered=[...versions.values()].sort((a,b)=>a.ordinal-b.ordinal),value={...prior.value,versions:ordered.map(v=>v.value)};
 const hydrated={...prior,versions:ordered,value};
 current.storage.configRuleRows[section]=current.storage.configRuleRows[section].map(row=>row===prior?hydrated:row);
 const view=section==='calculationRuleHistory'?value:source[section].map(row=>rootIdentity(section,row)===subject?value:row);
 return {source:{...source,[section]:view},mutation};
}
export function configRuleSqliteRows(sqlite,storeId){return sqlite.prepare(`SELECT 'book' kind,h.section,${rootSql('h')} payload FROM np_config_rule_books h WHERE h.store_id=? UNION ALL SELECT 'version',v.section,${versionTuple('v')} FROM np_config_rule_versions v WHERE v.store_id=?`).all(storeId,storeId);}
export function decodeConfigRules(entries,raw,{targeted=false,omit=false}={}){
 check(validConfigRuleEntries(entries,targeted)&&Array.isArray(raw)&&(!omit||targeted));const data=Object.fromEntries(entries.map(e=>[e.name,[]])),parents=new Map(),children=[];
 const key=(section,subject)=>JSON.stringify([section,subject]);
 for(const row of raw){
  check(Object.hasOwn(data,row.section)&&['book','version'].includes(row.kind));const tuple=JSON.parse(row.payload);
  if(row.kind==='book'){const h=columnsToRow(ruleBookTable,tuple),k=key(h.section,h.subject_id);check(h.section===row.section&&!parents.has(k));parents.set(k,{tuple,versions:[]});}
  else children.push(tuple);
 }
 for(const tuple of children){const v=columnsToRow(ruleVersionTable,tuple),parent=parents.get(key(v.section,v.subject_id));check(parent);parent.versions.push(tuple);}
 for(const {tuple,versions} of parents.values()){const row=omit&&configRuleHistorySections.includes(tuple[0])?projectedBook(tuple,versions):decodeBook(tuple,versions.sort((a,b)=>a[3]-b[3]));data[tuple[0]].push(row);}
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

// Effective-date lookup resolves the final event of that date (a cancellation
// suppresses that date entirely, never reviving an older same-date price).
export async function readEffectiveConfigRule(db,actor,storeId,current,section,subject,date){
 requireCondition(configRuleHistorySections.includes(section)&&id(subject)&&isReportDate(date)&&current.role==='admin'&&!current.profileId,400,'config-rule-date','対象と適用営業日を指定してください。');
 const rows=await readRows(db,`WITH access AS (${access(actor)}), book AS (SELECT h.* FROM access a JOIN np_config_rule_books h ON h.store_id=a.id WHERE h.section=? AND h.subject_id=?)
 SELECT 'meta' kind,NULL payload FROM access UNION ALL SELECT 'book',${rootSql('h')} FROM book h
 UNION ALL SELECT 'version',${versionTuple('v')} FROM book h JOIN np_config_rule_versions v ON v.store_id=h.store_id AND v.section=h.section AND v.subject_id=h.subject_id AND v.version_id=${effectiveVersionSql('h','?')}`,...args(actor,storeId,current),section,subject,date);
 requireCondition(rows.some(r=>r.kind==='meta'),409,'config-rule-stale','料金・歩合設定の保存版が変更されました。');
 const book=rows.find(r=>r.kind==='book');if(!book)return null;
 const root=columnsToRow(ruleBookTable,JSON.parse(book.payload));check(root.section===section&&root.subject_id===subject);
 const found=rows.find(r=>r.kind==='version'),version=found?(()=>{const t=JSON.parse(found.payload);return decodeVersion(section,subject,t,t[3]).value;})():null;
 const effectiveValue=version?(section==='menuPriceHistory'?version.price:section==='castRateHistory'?version.override:version.settings):(section==='menuPriceHistory'?fromScalar(root.baseline_price_yen,'int'):decodeValue(root));
 return {effectiveDate:date,source:version?'version':'baseline',versionId:version?.id??null,effectiveValue,version};
}
export async function readConfigRulePage(db,actor,storeId,current,section,subject,{start=null,end=null,before=null}={}){
 requireCondition(configRuleHistorySections.includes(section)&&id(subject)&&current.role==='admin'&&!current.profileId&&(start===null||isReportDate(start))&&(end===null||isReportDate(end))&&(!start||!end||start<=end)&&(before===null||Number.isSafeInteger(before)&&before>=0&&before<=10000),400,'config-rule-page','対象・期間・表示位置を確認してください。');
 const pageSize=20;
 // No JSON/history payload is loaded here, including for very large old
 // versions. The full selected version is obtained by its stable ID.
 const rows=await readRows(db,`WITH access AS (${access(actor)}),book AS(SELECT h.* FROM access a JOIN np_config_rule_books h ON h.store_id=a.id WHERE h.section=? AND h.subject_id=?), page AS(
 SELECT v.version_id,v.ordinal,v.kind,v.effective_from,v.recorded_at,substr(v.display_name,1,60) display_name,substr(v.reason,1,120) reason,
 CASE WHEN v.kind IN ('price','rate') AND v.effective_from>h.activated_through AND NOT EXISTS (SELECT 1 FROM np_config_rule_versions later WHERE later.store_id=v.store_id AND later.section=v.section AND later.subject_id=v.subject_id AND later.effective_from=v.effective_from AND later.ordinal>v.ordinal) THEN 1 ELSE 0 END pending
 FROM book h JOIN np_config_rule_versions v ON v.store_id=h.store_id AND v.section=h.section AND v.subject_id=h.subject_id
 WHERE (? IS NULL OR v.effective_from>=?) AND (? IS NULL OR v.effective_from<=?) AND (? IS NULL OR v.ordinal<?) ORDER BY v.ordinal DESC LIMIT ${pageSize+1})
 SELECT 'meta' kind,NULL payload FROM access UNION ALL SELECT 'row',json_array(version_id,ordinal,kind,effective_from,recorded_at,display_name,reason,pending) FROM page`,...args(actor,storeId,current),section,subject,start,start,end,end,before,before);
 requireCondition(rows.some(r=>r.kind==='meta'),409,'config-rule-stale','料金・歩合設定の保存版が変更されました。');
 const tuples=rows.filter(r=>r.kind==='row').map(r=>JSON.parse(r.payload)).sort((a,b)=>b[1]-a[1]);
 const versions=tuples.slice(0,pageSize).map(([id,ordinal,kind,effectiveFrom,at,name,reason,pending])=>({id,ordinal,kind:kind??'calculation',effectiveFrom,at,name,reason,pending:pending===1}));
 return {versions,nextBefore:tuples.length>pageSize?versions.at(-1).ordinal:null,start,end,before};
}
