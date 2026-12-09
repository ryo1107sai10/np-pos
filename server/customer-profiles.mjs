import {ApiError,requireCondition} from './policy.mjs';
import {prepared,readRows} from './db-queries.mjs';
import {splitCustomerMedia,decodeCustomerMedia,maxEntityCustomerMediaBytes} from './customer-media.mjs';

export const profileCatalogTable={name:'np_customer_profiles',columns:['customer_id','ordinal','name','kana','phone','cast_id','flagged','first_visit_date','created_by_uid','created_at','updated_at','birthday','memo','email','receipt_recipient','credit_enabled','credit_limit_yen','photo_length','key_order','legacy_detail','logical_bytes','stored_bytes','tag_count','day_count','anniversary_count','bottle_count']};
const tagTable={name:'np_customer_tags',columns:['customer_id','ordinal','tag']};
const dayTable={name:'np_customer_days_off',columns:['customer_id','ordinal','weekday']};
const anniversaryTable={name:'np_customer_anniversaries',columns:['customer_id','ordinal','month_day','label','key_order']};
const bottleTable={name:'np_customer_bottles',columns:['customer_id','ordinal','name','quantity_text','unit','expires_at','photo_length','key_order','legacy_detail']};
export const profileTables=[profileCatalogTable,tagTable,dayTable,anniversaryTable,bottleTable];
export const maxProfileBytes=128*1024*1024,profileOmissionThreshold=2*1024*1024;
const enc=new TextEncoder(),bytes=x=>enc.encode(x).byteLength;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x),natural=x=>Number.isSafeInteger(x)&&x>=0;
const validId=x=>typeof x==='string'&&x.length>0&&x.length<=128&&!/[\u0000-\u001f]/.test(x);
const fail=()=>new ApiError(503,'customer-profile-incomplete','顧客情報の独立台帳に不一致があります。元データは保持されています。');
const incompatible=()=>new ApiError(422,'customer-profile-unavailable','分割保存できない顧客情報が含まれています。元データは保持されています。');
const check=x=>{if(!x)throw fail();},valid=x=>{if(!x)throw incompatible();};
const spec=[['name','name','text'],['kana','kana','text'],['phone','phone','text'],['castId','cast_id','text'],['flagged','flagged','bool'],['firstVisitDate','first_visit_date','text'],['createdByUid','created_by_uid','text'],['createdAt','created_at','int'],['updatedAt','updated_at','int'],['birthday','birthday','text'],['memo','memo','text'],['email','email','text'],['receiptRecipient','receipt_recipient','text'],['creditEnabled','credit_enabled','bool'],['creditLimit','credit_limit_yen','int']];
const core=new Map(spec.map(([key,col,type])=>[key,{col,type}]));
const arrays=['tags','daysOff','anniversaries','bottleKeeps'];
const summaryKeys=new Set(['id','name','kana','phone','castId','flagged','firstVisitDate','createdByUid','birthday','receiptRecipient','tags','creditEnabled','creditLimit']);
const encodeScalar=(v,type)=>{if(v===null)return null;valid(type==='text'?typeof v==='string':type==='bool'?typeof v==='boolean':Number.isSafeInteger(v));return type==='bool'?Number(v):v;};
const decodeScalar=(v,type)=>{if(v===null)return null;check(type==='text'?typeof v==='string':type==='bool'?v===0||v===1:Number.isSafeInteger(v));return type==='bool'?Boolean(v):v;};
const photoRef=n=>({npMediaV1:n});
const validPhotoLength=n=>Number.isInteger(n)&&n>=40&&n<=12000;
const photoLength=value=>{if(value===undefined||value==='')return null;valid(object(value)&&Object.keys(value).length===1&&validPhotoLength(value.npMediaV1));return value.npMediaV1;};
const photoDelta=n=>n===null?0:n+2-JSON.stringify(photoRef(n)).length;
const photoKey=(id,slot)=>JSON.stringify([id,slot]);
const canonicalKeys=(value,expected)=>object(value)&&same(Object.keys(value).sort(),[...expected].sort());
const rootIndex=Object.fromEntries(profileCatalogTable.columns.map((key,i)=>[key,i]));
function encodeBottle(id,b,i){
 valid(object(b)&&typeof b.name==='string'&&Number.isFinite(b.quantity)&&b.quantity>=0);
 const extra=Object.fromEntries(Object.entries(b).filter(([k])=>!['name','quantity','unit','expiresAt','photo'].includes(k)));
 const row=[id,i,b.name,JSON.stringify(b.quantity),b.unit??null,b.expiresAt??null,photoLength(b.photo),JSON.stringify(Object.keys(b)),JSON.stringify(extra)];
 valid((row[4]===null||typeof row[4]==='string')&&(row[5]===null||typeof row[5]==='string')&&bytes(JSON.stringify(row))<=160000);return row;
}
export function encodeProfileRecord(value,ordinal){
 valid(object(value)&&validId(value.id)&&typeof value.name==='string'&&natural(ordinal)&&!Object.hasOwn(value,'npCustomerStub'));
 const id=value.id,root={customer_id:id,ordinal},children=[];
 for(const [k,{col,type}] of core)root[col]=Object.hasOwn(value,k)?encodeScalar(value[k],type):null;
 for(const key of arrays)if(Object.hasOwn(value,key))valid(Array.isArray(value[key]));
 const tags=(value.tags??[]).map((tag,i)=>{valid(typeof tag==='string');return [id,i,tag];});
 const days=(value.daysOff??[]).map((day,i)=>{valid(typeof day==='string');return [id,i,day];});
 const anniversaries=(value.anniversaries??[]).map((a,i)=>{valid(canonicalKeys(a,['monthDay','label'])&&typeof a.monthDay==='string'&&typeof a.label==='string');return [id,i,a.monthDay,a.label,JSON.stringify(Object.keys(a))];});
 const bottles=(value.bottleKeeps??[]).map((b,i)=>encodeBottle(id,b,i));
 valid(tags.length<=15&&days.length<=7&&anniversaries.length<=10&&bottles.length<=30);
 children.push(tags,days,anniversaries,bottles);
 root.photo_length=photoLength(value.photo);
 root.key_order=JSON.stringify(Object.keys(value));
 root.legacy_detail=JSON.stringify(Object.fromEntries(Object.entries(value).filter(([k])=>k!=='id'&&k!=='photo'&&!core.has(k)&&!arrays.includes(k))));
 root.stored_bytes=bytes(JSON.stringify(value));
 const refs=[...(root.photo_length===null?[]:[[-1,root.photo_length]]),...bottles.filter(row=>row[6]!==null).map(row=>[row[1],row[6]])];
 root.logical_bytes=root.stored_bytes+refs.reduce((sum,[,n])=>sum+photoDelta(n),0);
 [root.tag_count,root.day_count,root.anniversary_count,root.bottle_count]=children.map(rows=>rows.length);
 const tuple=profileCatalogTable.columns.map(k=>root[k]);
 valid(root.stored_bytes<=512*1024&&bytes(JSON.stringify(tuple))<=160000);
 return {id,ordinal,root:tuple,children,value,refs};
}
function decodeBottle(row,id,index){
 check(row.length===9&&row[0]===id&&row[1]===index);
 const [,i,name,quantity,unit,expiresAt,photo,keyOrder,extra]=row,extras=JSON.parse(extra),order=JSON.parse(keyOrder),values={name,quantity:JSON.parse(quantity),unit,expiresAt,photo:photo===null?'':photoRef(photo)};
 const value=Object.fromEntries(order.map(k=>[k,Object.hasOwn(values,k)?values[k]:extras[k]]));check(same(encodeBottle(id,value,i),row));return value;
}
function readRoot(tuple){check(Array.isArray(tuple)&&tuple.length===profileCatalogTable.columns.length);return Object.fromEntries(profileCatalogTable.columns.map((k,i)=>[k,tuple[i]]));}
function decodeProfile(tuple,children,refs,{stub=false}={}){
 try{
  const root=readRoot(tuple),id=root.customer_id,ordinal=root.ordinal,order=JSON.parse(root.key_order);
  check(validId(id)&&natural(ordinal)&&typeof root.name==='string'&&Array.isArray(order)&&new Set(order).size===order.length&&order.every(k=>typeof k==='string')&&natural(root.logical_bytes)&&natural(root.stored_bytes)&&root.stored_bytes>0&&root.logical_bytes>=root.stored_bytes);
  check(Array.isArray(refs)&&refs.every(r=>Array.isArray(r)&&r.length===2&&Number.isInteger(r[0])&&r[0]>=-1&&r[0]<30&&validPhotoLength(r[1]))&&new Set(refs.map(r=>r[0])).size===refs.length&&root.logical_bytes===root.stored_bytes+refs.reduce((sum,[,n])=>sum+photoDelta(n),0));
  check([root.tag_count,root.day_count,root.anniversary_count,root.bottle_count].every(natural)&&root.tag_count<=15&&root.day_count<=7&&root.anniversary_count<=10&&root.bottle_count<=30);
  check(Array.isArray(children)&&children.length===4&&refs.every(([slot])=>slot===-1||slot<root.bottle_count)&&(root.photo_length===null?!refs.some(([slot])=>slot===-1):order.includes('photo')&&refs.some(([slot,n])=>slot===-1&&n===root.photo_length)));
  const tags=children[0];check(Array.isArray(tags)&&tags.length===root.tag_count&&tags.every((r,i)=>r.length===3&&r[0]===id&&r[1]===i&&typeof r[2]==='string'));
  if(stub){
   check(children.slice(1).every(rows=>Array.isArray(rows)&&!rows.length));
   const value={};for(const k of order)if(summaryKeys.has(k)){if(k==='id')value.id=id;else if(k==='tags')value.tags=tags.map(row=>row[2]);else{const {col,type}=core.get(k);value[k]=decodeScalar(root[col],type);}}
   check(value.id===id&&value.name===root.name);value.npCustomerStub=true;return {id,ordinal,root:tuple,children,value,refs,stub:true};
  }
  const extras=JSON.parse(root.legacy_detail),value=Object.create(null);
  check(object(extras)&&Array.isArray(children)&&children.length===4);
  const [t,d,a,b]=children;
  check([root.tag_count,root.day_count,root.anniversary_count,root.bottle_count].every((count,i)=>count===children[i].length));
  const nested={tags:t.map(r=>r[2]),daysOff:d.map((r,i)=>{check(r[0]===id&&r[1]===i&&typeof r[2]==='string');return r[2];}),anniversaries:a.map((r,i)=>{check(r[0]===id&&r[1]===i);return Object.fromEntries(JSON.parse(r[4]).map(k=>[k,{monthDay:r[2],label:r[3]}[k]]));}),bottleKeeps:b.map((r,i)=>decodeBottle(r,id,i))};
  for(const k of order){
   if(k==='id')value.id=id;else if(k==='photo')value.photo=root.photo_length===null?'':photoRef(root.photo_length);
   else if(core.has(k)){const {col,type}=core.get(k);value[k]=decodeScalar(root[col],type);}
   else if(arrays.includes(k))value[k]=nested[k];else{check(Object.hasOwn(extras,k));value[k]=extras[k];}
  }
  const encoded=encodeProfileRecord(JSON.parse(JSON.stringify(value)),ordinal);
  check(same(encoded.root,tuple)&&same(encoded.children,children)&&same(encoded.refs,refs));return encoded;
 }catch(error){if(error?.code==='customer-profile-incomplete')throw error;throw fail();}
}
const rootVal=(row,key)=>row.root[rootIndex[key]];
function entryOf(rows){
 const recordCount=rows.length,storedRecordBytes=rows.reduce((s,r)=>s+rootVal(r,'stored_bytes'),0),recordBytes=rows.reduce((s,r)=>s+rootVal(r,'logical_bytes'),0),mediaCount=rows.reduce((s,r)=>s+r.refs.length,0),mediaBytes=rows.reduce((s,r)=>s+r.refs.reduce((n,v)=>n+v[1],0),0),sep=2+Math.max(0,recordCount-1);
 return {name:'customers',external:'customer-profiles',count:0,reversed:false,recordCount,recordBytes,storedRecordBytes,bytes:recordBytes+sep,storedBytes:storedRecordBytes+sep,mediaCount,mediaBytes,childCount:rows.reduce((s,r)=>s+['tag_count','day_count','anniversary_count','bottle_count'].reduce((n,key)=>n+rootVal(r,key),0),0)};
}
export const customerProfileBytes=entry=>entry?entry.bytes-entry.mediaBytes:0;
export function validProfileEntry(e){
 return e?.name==='customers'&&e.external==='customer-profiles'&&e.count===0&&e.reversed===false&&['recordCount','recordBytes','storedRecordBytes','bytes','storedBytes','mediaCount','mediaBytes','childCount'].every(k=>natural(e[k]))&&e.bytes===e.recordBytes+2+Math.max(0,e.recordCount-1)&&e.storedBytes===e.storedRecordBytes+2+Math.max(0,e.recordCount-1)&&e.bytes>=e.storedBytes&&e.mediaBytes>=e.bytes-e.storedBytes&&e.mediaBytes<=maxEntityCustomerMediaBytes&&customerProfileBytes(e)<=maxProfileBytes&&(e.recordCount===0)===(e.recordBytes===0);
}
export function profileEntryFromManifest(manifest){
 if(typeof manifest!=='string'||!['NP-POS-SECTIONS-VE\n','NP-POS-SECTIONS-VF\n','NP-POS-SECTIONS-VG\n','NP-POS-SECTIONS-VH\n','NP-POS-SECTIONS-VI\n','NP-POS-SECTIONS-VJ\n'].some(prefix=>manifest.startsWith(prefix)))return null;
 let entries;try{entries=JSON.parse(manifest.slice(19)).entries.filter(e=>e.external==='customer-profiles');}catch{throw fail();}
 check(entries.length===1&&validProfileEntry(entries[0]));return entries[0];
}
export const profileOmissionSql=(metadata,marker)=>`CASE WHEN substr(${marker},1,19) IN ('NP-POS-SECTIONS-VE'||char(10),'NP-POS-SECTIONS-VF'||char(10),'NP-POS-SECTIONS-VG'||char(10),'NP-POS-SECTIONS-VH'||char(10),'NP-POS-SECTIONS-VI'||char(10),'NP-POS-SECTIONS-VJ'||char(10)) AND json_valid(${metadata}) AND EXISTS(SELECT 1 FROM json_each(${metadata},'$.entries') WHERE json_extract(value,'$.external')='customer-profiles' AND json_extract(value,'$.bytes')-json_extract(value,'$.mediaBytes')>=${profileOmissionThreshold}) THEN 1 ELSE 0 END`;
export const profileBackupCondition="EXISTS (SELECT 1 FROM np_state_chunks marker WHERE marker.store_id=? AND marker.position=0 AND substr(marker.payload,1,19) IN ('NP-POS-SECTIONS-VE'||char(10),'NP-POS-SECTIONS-VF'||char(10),'NP-POS-SECTIONS-VG'||char(10),'NP-POS-SECTIONS-VH'||char(10),'NP-POS-SECTIONS-VI'||char(10),'NP-POS-SECTIONS-VJ'||char(10)))";
function mediaFromRows(rows){
 const refs=new Map();for(const row of rows)for(const [slot,length] of row.refs)refs.set(photoKey(row.id,slot),{id:row.id,slot,length});
 const e=entryOf(rows);return {mediaOmitted:true,mediaRefs:refs,mediaRows:new Map(),mediaCount:e.mediaCount,mediaBytes:e.mediaBytes,fullBytes:e.bytes,storedBytes:e.storedBytes};
}
// Retain unknown root attributes imported from older versions during an edit.
 // Known optional fields may deliberately be cleared and must not be revived.
export function preserveProfileExtensions(previous,updated){
 if(!previous)return updated;
 return {...updated,...Object.fromEntries(Object.entries(previous).filter(([key])=>key!=='id'&&key!=='photo'&&key!=='npCustomerStub'&&!core.has(key)&&!arrays.includes(key)))};
}
export function encodeFullProfiles(media,previous){
 const old=new Map((previous?.profileRows??[]).map(r=>[r.id,r])),rows=[],changes=[];
 for(const [i,value] of media.customers.entries()){
  const before=old.get(value.id);old.delete(value.id);
  const row=before&&!before.stub&&before.ordinal===i&&same(before.value,value)?before:encodeProfileRecord(value,i);
  rows.push(row);if(row!==before)changes.push(row);
 }
 check(new Set(rows.map(r=>r.id)).size===rows.length);
 const entry=entryOf(rows);requireCondition(customerProfileBytes(entry)<=maxProfileBytes,413,'store-size','顧客台帳の保存容量を超えています。元データは保持されています。');check(validProfileEntry(entry)&&entry.bytes===media.fullBytes&&entry.storedBytes===media.storedBytes&&entry.mediaCount===media.mediaCount&&entry.mediaBytes===media.mediaBytes);
 return {entry,rows,changes,removed:[...old.keys()],patches:[],media};
}
function patchFirstVisit(before,value){
 const prior=before.value,copy={...value};if(Object.hasOwn(prior,'firstVisitDate'))copy.firstVisitDate=prior.firstVisitDate;else delete copy.firstVisitDate;
 check(same(copy,prior)&&Object.hasOwn(value,'firstVisitDate'));
 const next=value.firstVisitDate,old=prior.firstVisitDate;
 // Empty/forward date recalculation needs the complete visit ledger. Refuse
 // rather than replace the date with a value inferred from omitted history.
 requireCondition(typeof next==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(next)&&(!old||next<=old),409,'customer-profile-scope','初回来店日の再計算には全来店履歴の確認が必要です。変更を保存しませんでした。');
 const root=[...before.root],order=JSON.parse(root[rootIndex.key_order]),delta=order.includes('firstVisitDate')?bytes(JSON.stringify(next))-bytes(JSON.stringify(old)):bytes(JSON.stringify('firstVisitDate')+':'+JSON.stringify(next))+1;
 if(!order.includes('firstVisitDate'))order.push('firstVisitDate');
 root[rootIndex.first_visit_date]=next;root[rootIndex.key_order]=JSON.stringify(order);root[rootIndex.logical_bytes]+=delta;root[rootIndex.stored_bytes]+=delta;
 return {...before,root,value};
}
export function encodePartialProfiles(values,previous,editCustomerId){
 const old=new Map(previous.profileRows.map(row=>[row.id,row])),rows=[],changes=[],patches=[],refs=new Map(previous.mediaRefs),mediaRows=new Map();
 for(const [i,value] of values.entries()){
  const before=old.get(value.id);old.delete(value.id);
  if(value.id===editCustomerId){
   check(!before||before.ordinal===i);check(!value.npCustomerStub);
   const media=splitCustomerMedia([value],{maxBytes:maxEntityCustomerMediaBytes}),row=encodeProfileRecord(media.customers[0],i);
   for(const [key,ref] of refs)if(ref.id===value.id)refs.delete(key);
   for(const [key,ref] of media.mediaRefs)refs.set(key,ref);
   for(const [key,item] of media.mediaRows)mediaRows.set(key,item);
   changes.push(row);rows.push(row);continue;
  }
  check(before?.stub&&before.ordinal===i);
  if(same(before.value,value))rows.push(before);
  else{const patched=patchFirstVisit(before,value);rows.push(patched);patches.push(patched);}
 }
 check(old.size===0&&new Set(rows.map(r=>r.id)).size===rows.length);
 if(editCustomerId!==null)check(changes.length===1);
 const entry=entryOf(rows);requireCondition(validProfileEntry(entry),413,'store-size','顧客台帳の保存容量を超えています。元データは保持されています。');
 check(refs.size===entry.mediaCount&&[...refs.values()].reduce((s,r)=>s+r.length,0)===entry.mediaBytes);
 return {entry,rows,changes,patches,removed:[],media:{mediaOmitted:true,mediaRefs:refs,mediaRows,mediaCount:entry.mediaCount,mediaBytes:entry.mediaBytes,storedBytes:entry.storedBytes,fullBytes:entry.bytes,...(editCustomerId!==null&&{mediaEditCustomerId:editCustomerId})}};
}
const hiddenSummaryColumns=new Set(['memo','email','legacy_detail','created_at','updated_at']);
const rootSql=(alias,stub)=>`json_array(${profileCatalogTable.columns.map(c=>stub&&hiddenSummaryColumns.has(c)?'NULL':alias+'.'+c).join(',')})`;
const childSql=(table,alias,stub=false)=>stub?"json('[]')":`json(COALESCE((SELECT json_group_array(json_array(${table.columns.join(',')})) FROM (SELECT ${table.columns.join(',')} FROM ${table.name} c WHERE c.store_id=${alias}.store_id AND c.customer_id=${alias}.customer_id ORDER BY ordinal)),'[]'))`;
const refsSql=alias=>`json(COALESCE((SELECT json_group_array(json_array(slot,n)) FROM (SELECT -1 slot,${alias}.photo_length n WHERE ${alias}.photo_length IS NOT NULL UNION ALL SELECT ordinal,photo_length FROM np_customer_bottles b WHERE b.store_id=${alias}.store_id AND b.customer_id=${alias}.customer_id AND photo_length IS NOT NULL ORDER BY slot)),'[]'))`;
const payloadSql=(alias,stub)=>`json_array(${rootSql(alias,stub)},json_array(${profileTables.slice(1).map((table,i)=>childSql(table,alias,stub&&i>0)).join(',')}),${refsSql(alias)})`;
const accessSql=actor=>actor?`SELECT s.id FROM np_stores s JOIN np_store_access m ON m.store_id=s.id AND m.uid=? AND m.role=? LEFT JOIN np_member_role_profiles p ON p.store_id=s.id AND p.uid=m.uid WHERE s.id=? AND s.revision=? AND p.profile_id IS ?`:'SELECT id FROM np_stores WHERE id=? AND revision=?';
const accessArgs=(actor,storeId,current)=>actor?[actor.uid,current.role,storeId,current.revision,current.profileId??null]:[storeId,current.revision];
export async function readProfileRows(db,actor,storeId,current,entry,{omit=false}={}){
 if(!entry)return [];
 const rows=await readRows(db,`WITH access AS (${accessSql(actor)}) SELECT 'meta' kind,json_array((SELECT COUNT(*) FROM np_customer_profiles h WHERE h.store_id=a.id),(SELECT COUNT(*) FROM np_customer_tags WHERE store_id=a.id)+(SELECT COUNT(*) FROM np_customer_days_off WHERE store_id=a.id)+(SELECT COUNT(*) FROM np_customer_anniversaries WHERE store_id=a.id)+(SELECT COUNT(*) FROM np_customer_bottles WHERE store_id=a.id)) payload FROM access a UNION ALL SELECT 'record',${payloadSql('h',omit)} FROM access a JOIN np_customer_profiles h ON h.store_id=a.id`,...accessArgs(actor,storeId,current));
 const meta=rows.find(r=>r.kind==='meta');requireCondition(meta,409,'customer-profile-stale','顧客の保存版が更新されました。');
 check(same(JSON.parse(meta.payload),[entry.recordCount,entry.childCount]));return rows.filter(r=>r.kind==='record');
}
export function profileSqliteRows(sqlite,storeId){return sqlite.prepare(`SELECT 'record' kind,${payloadSql('h',false)} payload FROM np_customer_profiles h WHERE h.store_id=?`).all(storeId);}
export function decodeProfiles(entry,raw,{omit=false,mediaRows=[],omitMedia=false}={}){
 check(validProfileEntry(entry)&&Array.isArray(raw));
 const rows=raw.map(row=>{const [root,children,refs]=JSON.parse(row.payload);return decodeProfile(root,children,refs,{stub:omit});}).sort((a,b)=>a.ordinal-b.ordinal);
 check(rows.every((r,i)=>r.ordinal===i)&&new Set(rows.map(r=>r.id)).size===rows.length&&same(entryOf(rows),entry));
 if(omit){check(omitMedia&&!mediaRows.length);return {rows,values:rows.map(r=>r.value),media:mediaFromRows(rows)};}
 const media=decodeCustomerMedia(rows.map(r=>r.value),mediaRows,{omit:omitMedia,maxBytes:maxEntityCustomerMediaBytes});
 check(media.fullBytes===entry.bytes&&media.storedBytes===entry.storedBytes&&media.mediaCount===entry.mediaCount&&media.mediaBytes===entry.mediaBytes);
 return {rows,values:media.projected,media};
}
export async function readProfileTarget(db,actor,storeId,current,id){
 const prior=current.storage.profileRows.find(row=>row.id===id);
 requireCondition(prior?.stub,409,'customer-profile-scope','対象顧客を選択してください。');
 const rows=await readRows(db,`WITH access AS (${accessSql(actor)}) SELECT 'meta' kind,NULL payload FROM access UNION ALL SELECT 'record',${payloadSql('h',false)} FROM access a JOIN np_customer_profiles h ON h.store_id=a.id AND h.customer_id=?`,...accessArgs(actor,storeId,current),id);
 requireCondition(rows.some(row=>row.kind==='meta'),409,'customer-profile-stale','顧客の保存版が更新されました。');
 const found=rows.find(row=>row.kind==='record');check(found);
 const [root,children,refs]=JSON.parse(found.payload),full=decodeProfile(root,children,refs);
 const stubRoot=root.map((value,i)=>hiddenSummaryColumns.has(profileCatalogTable.columns[i])?null:value),stub=decodeProfile(stubRoot,[children[0],[],[],[]],refs,{stub:true});
 check(same(stub.root,prior.root)&&same(stub.value,prior.value)&&same(refs,prior.refs));
 return decodeCustomerMedia([full.value],[],{omit:true,maxBytes:maxEntityCustomerMediaBytes}).projected[0];
}
function batches(rows,write){const out=[];let pending=[],size=2;const flush=()=>{if(pending.length){out.push(write(JSON.stringify(pending)));pending=[];size=2;}};for(const row of rows){const n=bytes(JSON.stringify(row))+1;valid(n<180000);if(pending.length&&(size+n>180000||pending.length>=300))flush();pending.push(row);size+=n;}flush();return out;}
export function writeProfileRows(db,storeId,storage,condition,args){
 if(!storage.profileEntry)return [];
 const changes=storage.profileChanges??[],removed=storage.profileRemoved??[],patches=storage.profilePatches??[],ids=[...changes.map(r=>r.id),...removed],out=[];
 // Delete changed child collections; the profile row remains the stable parent.
 for(const table of profileTables.slice(1))out.push(...batches(ids.map(id=>[id]),json=>prepared(db,`DELETE FROM ${table.name} WHERE store_id=? AND customer_id IN (SELECT json_extract(value,'$[0]') FROM json_each(?)) AND ${condition}`,storeId,json,...args)));
 out.push(...batches(removed.map(id=>[id]),json=>prepared(db,`DELETE FROM np_customer_profiles WHERE store_id=? AND customer_id IN (SELECT json_extract(value,'$[0]') FROM json_each(?)) AND ${condition}`,storeId,json,...args)));
 const c=profileCatalogTable.columns;out.push(...batches(changes.map(r=>r.root),json=>prepared(db,`INSERT INTO np_customer_profiles(store_id,${c.join(',')}) SELECT ?,${c.map((_,i)=>`json_extract(value,'$[${i}]')`).join(',')} FROM json_each(?) WHERE ${condition} ON CONFLICT(store_id,customer_id) DO UPDATE SET ${c.slice(1).map(k=>k+'=excluded.'+k).join(',')}`,storeId,json,...args)));
 for(const [i,table] of profileTables.slice(1).entries())out.push(...batches(changes.flatMap(r=>r.children[i]),json=>prepared(db,`INSERT INTO ${table.name}(store_id,${table.columns.join(',')}) SELECT ?,${table.columns.map((_,i)=>`json_extract(value,'$[${i}]')`).join(',')} FROM json_each(?) WHERE ${condition}`,storeId,json,...args)));
 for(const row of patches)out.push(prepared(db,`UPDATE np_customer_profiles SET first_visit_date=?,key_order=?,logical_bytes=?,stored_bytes=? WHERE store_id=? AND customer_id=? AND ${condition}`,rootVal(row,'first_visit_date'),rootVal(row,'key_order'),rootVal(row,'logical_bytes'),rootVal(row,'stored_bytes'),storeId,row.id,...args));
 return out;
}
