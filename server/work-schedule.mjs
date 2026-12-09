import {ApiError,requireCondition} from './policy.mjs';
import {prepared,readRows} from './db-queries.mjs';
import {isReportDate} from '../docs/report-period.mjs';

// Same marker length as V2–V9 for the existing version-fenced SQL predicates.
export const scheduleManifestPrefix='NP-POS-SECTIONS-VA\n';
export const isScheduleManifest=value=>typeof value==='string'&&(value.startsWith(scheduleManifestPrefix)||value.startsWith('NP-POS-SECTIONS-VB\n')||(value.startsWith('NP-POS-SECTIONS-VC\n')||(value.startsWith('NP-POS-SECTIONS-VD\n')||value.startsWith('NP-POS-SECTIONS-VE\n')||value.startsWith('NP-POS-SECTIONS-VF\n')||value.startsWith('NP-POS-SECTIONS-VG\n')||['NP-POS-SECTIONS-VH\n','NP-POS-SECTIONS-VI\n','NP-POS-SECTIONS-VJ\n'].some(prefix=>value.startsWith(prefix)))));
export const maxDailyWorkBytes=128*1024*1024,maxShiftJournalBytes=128*1024*1024;
export const scheduleOmissionThreshold=2*1024*1024;
export const scheduleSections=['attendances','shifts'];
export const dailyWorkTable={name:'np_daily_work',columns:['cast_id','business_date','ordinal','minutes','status','key_order','logical_bytes'],key:['cast_id','business_date']};
export const shiftJournalTable={name:'np_shift_journal',columns:['shift_id','cast_id','business_date','ordinal','start_minute','end_minute','status','note','key_order','logical_bytes'],key:['shift_id']};
const tables={attendances:dailyWorkTable,shifts:shiftJournalTable};
const rangeIndex=(section,{id,person,start})=>id?'':person?` INDEXED BY ${tables[section].name}_person`:start?` INDEXED BY ${tables[section].name}_date`:'';
const fieldNames={attendances:['castId','date','minutes','status'],shifts:['id','castId','date','startMinute','endMinute','status','note']};
const bytes=value=>new TextEncoder().encode(value).byteLength;
const natural=v=>Number.isSafeInteger(v)&&v>=0;
const validId=v=>typeof v==='string'&&v.length>0&&v.length<=128&&!/[\u0000-\u001f]/.test(v);
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const fail=()=>new ApiError(503,'work-schedule-incomplete','日別勤務・シフト台帳の保存内容が一致しません。元データは保持されています。');
const unsupported=()=>new ApiError(422,'work-schedule-unavailable','日別勤務・シフトに変換できない項目があります。元データは保持されています。');
const scopeFail=()=>new ApiError(409,'work-schedule-scope','対象者・対象日以外の日別勤務・シフトを変更できません。');

export function scheduleKey(section,value){
 return section==='attendances'?JSON.stringify([value.castId,value.date]):value.id;
}
function validateValue(section,value){
 if(!value||typeof value!=='object'||Array.isArray(value)||!scheduleSections.includes(section)||!validId(value.castId)||!isReportDate(value.date))throw unsupported();
 const fields=fieldNames[section],keys=Object.keys(value),order=keys.map(k=>fields.indexOf(k)).join('');
 if(keys.length!==fields.length||keys.some(k=>!fields.includes(k)))throw unsupported();
 if(section==='attendances'){
  if(!natural(value.minutes)||value.minutes>1440||!['pending','approved'].includes(value.status))throw unsupported();
 }else if(!validId(value.id)||!natural(value.startMinute)||value.startMinute>=1440||!natural(value.endMinute)||value.endMinute<=value.startMinute||value.endMinute-value.startMinute>1440||!['requested','confirmed'].includes(value.status)||typeof value.note!=='string'||value.note.length>120)throw unsupported();
 return order;
}
export function encodeScheduleRow(section,value,ordinal){
 if(!natural(ordinal))throw unsupported();
 const order=validateValue(section,value),size=bytes(JSON.stringify(value));
 const tuple=section==='attendances'?[value.castId,value.date,ordinal,value.minutes,value.status,order,size]:
 [value.id,value.castId,value.date,ordinal,value.startMinute,value.endMinute,value.status,value.note,order,size];
 return {section,ordinal,key:scheduleKey(section,value),tuple,value};
}
export function decodeScheduleRow(section,tuple){
 try{
  const fields=fieldNames[section],table=tables[section];
  if(!Array.isArray(tuple)||tuple.length!==table.columns.length)throw fail();
  const daily=section==='attendances',ordinal=tuple[daily?2:3],order=tuple.at(-2);
  if(!natural(ordinal)||typeof order!=='string'||order.length!==fields.length||new Set(order).size!==fields.length||[...order].some(c=>!/^\d$/.test(c)||Number(c)>=fields.length))throw fail();
  const values=daily?[tuple[0],tuple[1],tuple[3],tuple[4]]:[tuple[0],tuple[1],tuple[2],tuple[4],tuple[5],tuple[6],tuple[7]];
  const value=Object.fromEntries([...order].map(c=>[fields[Number(c)],values[Number(c)]]));
  const checked=encodeScheduleRow(section,value,ordinal);
  if(!same(checked.tuple,tuple))throw fail();
  return checked;
 }catch(error){if(error?.code==='work-schedule-incomplete')throw error;throw fail();}
}
const cap=section=>section==='attendances'?maxDailyWorkBytes:maxShiftJournalBytes;
export function validScheduleEntry(entry){
 return scheduleSections.includes(entry?.name)&&entry.external==='work-schedule'&&entry.count===0&&entry.reversed===false&&natural(entry.recordCount)&&natural(entry.recordBytes)&&natural(entry.nextOrdinal)&&
  entry.nextOrdinal>=entry.recordCount&&entry.recordCount<=entry.recordBytes&&(entry.recordCount===0)===(entry.recordBytes===0)&&entry.bytes===entry.recordBytes+Math.max(0,entry.recordCount-1)+2&&entry.bytes<=cap(entry.name);
}
export function scheduleEntriesFromManifest(manifest){
 if(!isScheduleManifest(manifest))return null;
 let entries;try{entries=JSON.parse(manifest.slice(scheduleManifestPrefix.length)).entries.filter(entry=>entry.external==='work-schedule');}catch{throw fail();}
 if(new Set(entries.map(entry=>entry.name)).size!==entries.length||!entries.every(validScheduleEntry))throw fail();
 return entries;
}
export function scheduleBytes(entries){return (entries??[]).reduce((sum,p)=>sum+p.bytes,0);}
export const scheduleOmissionSql=(metadata,marker)=>`CASE WHEN substr(${marker},1,${scheduleManifestPrefix.length}) IN ('NP-POS-SECTIONS-VA'||char(10),'NP-POS-SECTIONS-VB'||char(10),'NP-POS-SECTIONS-VC'||char(10),'NP-POS-SECTIONS-VD'||char(10),'NP-POS-SECTIONS-VE'||char(10),'NP-POS-SECTIONS-VF'||char(10),'NP-POS-SECTIONS-VG'||char(10),'NP-POS-SECTIONS-VH'||char(10),'NP-POS-SECTIONS-VI'||char(10),'NP-POS-SECTIONS-VJ'||char(10)) AND json_valid(${metadata}) THEN
 COALESCE((SELECT SUM(json_extract(value,'$.bytes')) FROM json_each(${metadata},'$.entries') WHERE json_extract(value,'$.external')='work-schedule'),0)>=${scheduleOmissionThreshold} ELSE 0 END`;
function entryFor(section,count,recordBytes,nextOrdinal){
 const entry={name:section,external:'work-schedule',count:0,reversed:false,recordCount:count,recordBytes,nextOrdinal,bytes:recordBytes+Math.max(0,count-1)+2};
 if(!validScheduleEntry(entry))throw new ApiError(413,'work-schedule-size','日別勤務・シフト台帳の保存容量を超えています。');
 return entry;
}
export function encodeScheduleSection(section,values,previous,{patches=[]}={}){
 if(!Array.isArray(values))throw unsupported();
 const priorEntry=previous?.scheduleEntries?.find(p=>p.name===section),omitted=previous?.scheduleOmitted===true&&priorEntry;
 if(omitted){
  if(values.length)throw scopeFail();
  let count=priorEntry.recordCount,logical=priorEntry.recordBytes,next=priorEntry.nextOrdinal;
  const seen=new Set(),changes=[];
  for(const patch of patches.filter(p=>p.section===section)){
   const before=patch.before,after=patch.after;
   if(!before&&!after)throw scopeFail();
   const key=before?.key??after.key;
   if(seen.has(key)||before&&before.ordinal>=next||before&&after&&(before.key!==after.key||before.ordinal!==after.ordinal)||!before&&after.ordinal!==next)throw scopeFail();
   seen.add(key);
   if(before){const checked=decodeScheduleRow(section,before.tuple);if(!same(checked,before))throw scopeFail();logical-=before.tuple.at(-1);}
   if(after){const checked=decodeScheduleRow(section,after.tuple);if(!same(checked,after))throw scopeFail();logical+=after.tuple.at(-1);}
   count+=before?after?0:-1:1;if(!before)next++;
   changes.push(patch);
  }
  return {entry:entryFor(section,count,logical,next),rows:[],changes};
 }
 const old=previous?.scheduleRows?.[section]??[],index=new Map(old.map(row=>[row.key,row])),seen=new Set(),rows=[],changes=[];
 let next=priorEntry?.nextOrdinal??0;
 for(const value of values){
  const key=scheduleKey(section,value);if(seen.has(key))throw unsupported();seen.add(key);
  const before=index.get(key),after=encodeScheduleRow(section,value,before?.ordinal??next++);
  rows.push(after);if(!before||!same(before.tuple,after.tuple))changes.push({section,before:before??null,after});
 }
 for(const before of old)if(!seen.has(before.key))changes.push({section,before,after:null});
 rows.sort((a,b)=>a.ordinal-b.ordinal);
 return {entry:entryFor(section,rows.length,rows.reduce((sum,row)=>sum+row.tuple.at(-1),0),next),rows,changes};
}
export function decodeScheduleSections(entries,raw,{omitted=false}={}){
 const output={};
 for(const entry of entries){
  if(!validScheduleEntry(entry))throw fail();
  const rows=raw.filter(row=>row.section===entry.name).map(row=>decodeScheduleRow(row.section,JSON.parse(row.payload))).sort((a,b)=>a.ordinal-b.ordinal);
  if(omitted){if(rows.length)throw fail();output[entry.name]=[];continue;}
  if(rows.length!==entry.recordCount||rows.some((row,i)=>row.ordinal>=entry.nextOrdinal||i&&row.ordinal<=rows[i-1].ordinal)||new Set(rows.map(row=>row.key)).size!==rows.length||rows.reduce((sum,row)=>sum+row.tuple.at(-1),0)!==entry.recordBytes)throw fail();
  output[entry.name]=rows;
 }
 if(raw.some(row=>!entries.some(entry=>entry.name===row.section)))throw fail();
 return output;
}
const marker=alias=>`EXISTS (SELECT 1 FROM np_state_chunks marker WHERE marker.store_id=${alias}.id AND marker.position=0 AND substr(marker.payload,1,${scheduleManifestPrefix.length}) IN ('NP-POS-SECTIONS-VA'||char(10),'NP-POS-SECTIONS-VB'||char(10),'NP-POS-SECTIONS-VC'||char(10),'NP-POS-SECTIONS-VD'||char(10),'NP-POS-SECTIONS-VE'||char(10),'NP-POS-SECTIONS-VF'||char(10),'NP-POS-SECTIONS-VG'||char(10),'NP-POS-SECTIONS-VH'||char(10),'NP-POS-SECTIONS-VI'||char(10),'NP-POS-SECTIONS-VJ'||char(10)))`;
export const scheduleBackupCondition=`EXISTS (SELECT 1 FROM np_state_chunks marker WHERE marker.store_id=? AND marker.position=0 AND substr(marker.payload,1,${scheduleManifestPrefix.length}) IN ('NP-POS-SECTIONS-VA'||char(10),'NP-POS-SECTIONS-VB'||char(10),'NP-POS-SECTIONS-VC'||char(10),'NP-POS-SECTIONS-VD'||char(10),'NP-POS-SECTIONS-VE'||char(10),'NP-POS-SECTIONS-VF'||char(10),'NP-POS-SECTIONS-VG'||char(10),'NP-POS-SECTIONS-VH'||char(10),'NP-POS-SECTIONS-VI'||char(10),'NP-POS-SECTIONS-VJ'||char(10)))`;
const payloadSql=(section,alias='h')=>`json_array(${tables[section].columns.map(c=>alias+'.'+c).join(',')})`;
export function scheduleSqliteRows(sqlite,storeId){
 return scheduleSections.flatMap(section=>sqlite.prepare(`SELECT '${section}' section,${payloadSql(section)} payload FROM ${tables[section].name} h WHERE h.store_id=? ORDER BY h.ordinal`).all(storeId));
}
export async function verifyScheduleCoverage(db,storeId,revision,entries){
 const rows=await readRows(db,`WITH access AS (SELECT id FROM np_stores WHERE id=? AND revision=?)
 SELECT 'meta' AS section,0 AS n,0 AS b,NULL AS maxpos FROM access
 UNION ALL SELECT h.section,h.record_count,h.record_bytes,CASE h.section WHEN 'attendances' THEN (SELECT MAX(ordinal) FROM np_daily_work WHERE store_id=a.id) ELSE (SELECT MAX(ordinal) FROM np_shift_journal WHERE store_id=a.id) END
 FROM access a JOIN np_work_schedule_stats h ON h.store_id=a.id`,storeId,revision);
 requireCondition(rows.some(row=>row.section==='meta'),409,'work-schedule-stale','日別勤務・シフトの保存版が更新されました。');
 const actual=rows.filter(row=>row.section!=='meta');
 if(actual.some(row=>!entries.some(entry=>entry.name===row.section))||entries.some(entry=>{
  const row=actual.find(row=>row.section===entry.name);
  return entry.recordCount===0?Boolean(row):!row||row.n!==entry.recordCount||row.b!==entry.recordBytes||!natural(row.maxpos)||row.maxpos>=entry.nextOrdinal;
 }))throw fail();
}
// Read the canonical typed rows through the same membership and revision.
// Internal callers have already verified a scheduled/guest capability or
// perform an isolated restore; no record is sent to the guest projection.
function accessSql(actor,current){
 return actor?`SELECT s.id FROM np_stores s JOIN np_store_access m ON m.store_id=s.id AND m.uid=? AND m.role=?
 LEFT JOIN np_member_role_profiles p ON p.store_id=s.id AND p.uid=m.uid WHERE s.id=? AND s.revision=? AND p.profile_id IS ?`:
 `SELECT id FROM np_stores WHERE id=? AND revision=?`;
}
function accessArgs(actor,storeId,current){return actor?[actor.uid,current.role,storeId,current.revision,current.profileId??null]:[storeId,current.revision];}
export async function readScheduleSnapshotRows(db,actor,storeId,current,entries){
 await verifyScheduleCoverage(db,storeId,current.revision,entries);
 if(!entries.length)return [];
 const streams=entries.map(entry=>`SELECT '${entry.name}' section,${payloadSql(entry.name)} payload FROM access a CROSS JOIN ${tables[entry.name].name} h WHERE h.store_id=a.id`).join(' UNION ALL ');
 const rows=await readRows(db,`WITH access AS (${accessSql(actor,current)}) SELECT 'meta' section,NULL payload FROM access a WHERE ${marker('a')} UNION ALL ${streams}`,...accessArgs(actor,storeId,current));
 requireCondition(rows.some(row=>row.section==='meta'),409,'work-schedule-stale','日別勤務・シフトの保存版が更新されました。');
 return rows.filter(row=>row.section!=='meta');
}
export async function readScheduleContext(db,actor,storeId,current,{section,person=null,id=null,start=null,end=null,active=false}={}){
 const entries=current.storage?.scheduleEntries??[];
 if(!current.storage?.scheduleOmitted||!entries.some(p=>p.name===section))return [];
 requireCondition(scheduleSections.includes(section)&&(!person||validId(person))&&(!id||section==='shifts'&&validId(id))&&(!start||isReportDate(start)&&isReportDate(end)&&start<=end)&&
   (id||start),400,'work-schedule-query','対象日・勤務者・シフトIDを確認してください。');
 if(!active)requireCondition(actor&&current.role==='admin'&&!current.profileId,403,'forbidden','対象別日別勤務・シフトには店舗管理者権限が必要です。');
 const args=accessArgs(actor,storeId,current),filters=[];
 if(person){filters.push('h.cast_id=?');args.push(person);}
 if(id){filters.push('h.shift_id=?');args.push(id);}
 if(start){filters.push('h.business_date BETWEEN ? AND ?');args.push(start,end);}
 const table=tables[section];
 const rows=await readRows(db,`WITH access AS (${accessSql(actor,current)}),
 selected AS (SELECT ${table.columns.map(c=>'h.'+c).join(',')} FROM access a CROSS JOIN ${table.name} h${rangeIndex(section,{id,person,start})} WHERE h.store_id=a.id AND ${filters.join(' AND ')}),
 budget AS (SELECT COUNT(*) n,COALESCE(SUM(logical_bytes),0) b FROM selected)
 SELECT 'meta' section,json_array(n,b) payload FROM access a CROSS JOIN budget WHERE ${marker('a')}
 UNION ALL SELECT '${section}',${payloadSql(section)} FROM selected h CROSS JOIN budget WHERE budget.n<=12000 AND budget.b<=4194304`,...args);
 const meta=rows.find(row=>row.section==='meta');requireCondition(meta,409,'work-schedule-stale','日別勤務・シフトの保存版が更新されました。');
 const [n,b]=JSON.parse(meta.payload);
 requireCondition(n<=12000&&b<=4194304,413,'work-schedule-range-size','対象期間の記録が多すぎます。期間を短くしてください。');
 const result=rows.filter(row=>row.section!=='meta').map(row=>decodeScheduleRow(section,JSON.parse(row.payload))).sort((a,b)=>a.ordinal-b.ordinal);
 if(result.length!==n||result.reduce((sum,row)=>sum+row.tuple.at(-1),0)!==b)throw fail();
 return result;
}
export async function readSchedulePage(db,actor,storeId,current,{kind,id=null,parent=null,person=null,start=null,end=null,after=null,limit=20}={}){
 const section=kind==='shift'?'shifts':kind==='cast-daily-attendance'?'attendances':null;
 requireCondition(section&&current.role==='admin'&&!current.profileId&&natural(current.revision)&&(person===null||validId(person))&&(id===null||section==='shifts'&&validId(id))&&parent===null&&
  (id||person||start)&&((start===null&&end===null)||(isReportDate(start)&&isReportDate(end)&&start<=end&&(Date.parse(end)-Date.parse(start))/86400000<=366))&&(after===null||natural(after))&&natural(limit)&&limit>=1&&limit<=50,400,'work-schedule-query','対象ID・期間・保存版を指定してください。');
 const args=accessArgs(actor,storeId,current),filters=['h.ordinal>?'];args.push(after??-1);
 if(person){filters.push('h.cast_id=?');args.push(person);}
 if(id){filters.push('h.shift_id=?');args.push(id);}
 if(start){filters.push('h.business_date BETWEEN ? AND ?');args.push(start,end);}
 const table=tables[section];
 const rows=await readRows(db,`WITH access AS (${accessSql(actor,current)}),
 page AS (SELECT h.ordinal,${payloadSql(section)} payload FROM access a CROSS JOIN ${table.name} h${rangeIndex(section,{id,person,start})} WHERE h.store_id=a.id AND ${filters.join(' AND ')} ORDER BY h.ordinal LIMIT ${limit+1})
 SELECT 'meta' kind,NULL cursor,NULL payload FROM access a WHERE ${marker('a')} UNION ALL SELECT 'record',ordinal,payload FROM page ORDER BY cursor`,...args);
 requireCondition(rows.some(row=>row.kind==='meta'),409,'work-schedule-stale','保存版・店舗権限を確認してください。');
 const found=rows.filter(row=>row.kind==='record'),page=found.slice(0,limit).map(row=>({cursor:row.cursor,...decodeScheduleRow(section,JSON.parse(row.payload))}));
 return {revision:current.revision,kind,rows:page,next:found.length>limit?page.at(-1).cursor:null};
}
export function writeScheduleRows(db,storeId,storage,condition,args){
 if(!storage.scheduleNormalized)return [];
 const results=[];
 for(const section of scheduleSections){
  const table=tables[section],changes=(storage.scheduleChanges??[]).filter(row=>row.section===section);
  const deleted=changes.filter(p=>!p.after),updates=changes.filter(p=>p.after);
  for(let i=0;i<deleted.length;i+=300){
   const keys=deleted.slice(i,i+300).map(p=>table.key.map(k=>p.before.tuple[table.columns.indexOf(k)]));
   results.push(prepared(db,`DELETE FROM ${table.name} WHERE store_id=? AND (${table.key.join(',')}) IN (SELECT ${table.key.map((_,i)=>`json_extract(value,'$[${i}]')`).join(',')} FROM json_each(?)) AND ${condition}`,storeId,JSON.stringify(keys),...args));
  }
  let batch=[],size=2;
  const flush=()=>{if(!batch.length)return;results.push(prepared(db,`INSERT INTO ${table.name}(store_id,${table.columns.join(',')}) SELECT ?,${table.columns.map((_,i)=>`json_extract(value,'$[${i}]')`).join(',')} FROM json_each(?) WHERE ${condition} ON CONFLICT(store_id,${table.key.join(',')}) DO UPDATE SET ${table.columns.filter(c=>!table.key.includes(c)).map(c=>c+'=excluded.'+c).join(',')}`,storeId,'['+batch.join(',')+']',...args));batch=[];size=2;};
  for(const change of updates){const json=JSON.stringify(change.after.tuple),length=bytes(json)+1;if(batch.length&&(size+length>180000||batch.length>=500))flush();batch.push(json);size+=length;}
  flush();
 }
 return results;
}
