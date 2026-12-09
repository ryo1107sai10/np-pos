import {ApiError,requireCondition} from './policy.mjs';
import {prepared,readRows} from './db-queries.mjs';
import {isReportDate} from '../docs/report-period.mjs';
import {isActiveBooking,floorQueueStatusLabels} from '../docs/floor-queue.mjs';

export const bookingMaxBytes=128*1024*1024,bookingActiveMaxBytes=8*1024*1024,bookingOmissionThreshold=512*1024;
const fields=[['id','booking_id'],['date','business_date'],['kind','kind'],['status','status'],['alias','alias'],['guests','guests'],['visitType','visit_type'],['note','note'],['createdAt','created_at'],['updatedAt','updated_at'],['startAt','start_at'],['endAt','end_at'],['arrivedAt','arrived_at'],['seatedAt','seated_at'],['ticketId','ticket_id'],['ticketNumber','ticket_number'],['closedAt','closed_at'],['closedReason','closed_reason']];
const keys=new Map(fields),lists=['tableIds','seatedTableIds'];
export const bookingRootTable={name:'np_floor_booking_records',columns:['booking_id','ordinal',...fields.slice(1).map(f=>f[1]),'key_order','logical_bytes','table_count']};
export const bookingTableRelation={name:'np_floor_booking_tables',columns:['booking_id','list_kind','ordinal','table_id']};
export const bookingLedgerTables=[bookingRootTable,bookingTableRelation];
export const bookingBackupCondition="EXISTS(SELECT 1 FROM np_state_chunks marker WHERE marker.store_id=? AND marker.position=0 AND substr(marker.payload,1,19)='NP-POS-SECTIONS-VJ'||char(10))";
const natural=n=>Number.isSafeInteger(n)&&n>=0,bytes=s=>new TextEncoder().encode(s).byteLength,same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const id=v=>typeof v==='string'&&v.length>0&&v.length<=128&&!/[\u0000-\u001f]/.test(v);
const valid=(x)=>{if(!x)throw new ApiError(422,'booking-ledger-unavailable','予約・待機履歴を分割保存できません。元データは保持されています。');};
const check=(x)=>{if(!x)throw new ApiError(503,'booking-ledger-incomplete','予約・待機履歴の保存内容を確認できません。元データは保持されています。');};
const active=row=>['reserved','waiting'].includes(row[4]);
const colIndex=k=>bookingRootTable.columns.indexOf(k),sizeIndex=colIndex('logical_bytes'),countIndex=colIndex('table_count');
function encode(v,ordinal){
 valid(v&&typeof v==='object'&&!Array.isArray(v)&&id(v.id)&&isReportDate(v.date)&&['reservation','walkIn'].includes(v.kind)&&Object.hasOwn(floorQueueStatusLabels,v.status)&&natural(ordinal)&&Number.isInteger(v.guests)&&v.guests>=1&&v.guests<=100&&natural(v.createdAt)&&natural(v.updatedAt)&&v.updatedAt>=v.createdAt&&typeof v.alias==='string'&&typeof v.note==='string');
 valid(Object.keys(v).every(k=>keys.has(k)||lists.includes(k))&&Array.isArray(v.tableIds));
 const children=[];
 for(const name of lists)if(Object.hasOwn(v,name)){valid(Array.isArray(v[name])&&new Set(v[name]).size===v[name].length&&v[name].every(id));v[name].forEach((tableId,i)=>children.push([v.id,name,i,tableId]));}
 for(const [k] of fields)if(Object.hasOwn(v,k))valid(v[k]===null||typeof v[k]==='string'||Number.isSafeInteger(v[k]));
 const size=bytes(JSON.stringify(v));valid(size<=160000);
 const root=[v.id,ordinal,...fields.slice(1).map(([k])=>v[k]??null),JSON.stringify(Object.keys(v)),size,children.length];
 return {root,children,value:v};
}
const entry=(recordCount,recordBytes,tableCount,activeCount,activeBytes)=>({name:'floorBookings',external:'booking-ledger',count:0,reversed:false,recordCount,recordBytes,tableCount,activeCount,activeBytes,bytes:recordBytes+Math.max(0,recordCount-1)+2});
const entryOf=rows=>entry(rows.length,rows.reduce((n,r)=>n+r.root[sizeIndex],0),rows.reduce((n,r)=>n+r.children.length,0),rows.filter(r=>isActiveBooking(r.value)).length,rows.filter(r=>isActiveBooking(r.value)).reduce((n,r)=>n+r.root[sizeIndex],0));
export function validBookingEntry(e){return e?.name==='floorBookings'&&e.external==='booking-ledger'&&e.count===0&&e.reversed===false&&[e.recordCount,e.recordBytes,e.tableCount,e.activeCount,e.activeBytes].every(natural)&&e.activeCount<=e.recordCount&&e.activeBytes<=e.recordBytes&&e.activeBytes<=bookingActiveMaxBytes&&(e.recordCount===0)===(e.recordBytes===0)&&(e.activeCount===0)===(e.activeBytes===0)&&e.bytes===entry(e.recordCount,e.recordBytes,e.tableCount,e.activeCount,e.activeBytes).bytes&&e.bytes<=bookingMaxBytes;}
export function bookingEntryFromManifest(manifest){
 if(typeof manifest!=='string'||!manifest.startsWith('NP-POS-SECTIONS-VJ\n'))return null;
 const found=JSON.parse(manifest.slice(19)).entries.filter(e=>e.external==='booking-ledger');check(found.length<=1&&(!found.length||validBookingEntry(found[0])));return found[0]??null;
}
function decodeRow(payload){
 const [root,children]=JSON.parse(payload);check(Array.isArray(root)&&root.length===bookingRootTable.columns.length&&Array.isArray(children)&&children.length===root[countIndex]);
 const raw=Object.fromEntries(bookingRootTable.columns.map((c,i)=>[c,root[i]])),order=JSON.parse(raw.key_order);
 check(Array.isArray(order)&&order.every(k=>keys.has(k)||lists.includes(k))&&new Set(order).size===order.length&&order.includes('tableIds'));
 const byList=Object.fromEntries(lists.map(name=>[name,[]]));
 for(const row of children){const [bid,name,i,tableId]=row;check(row.length===4&&bid===raw.booking_id&&lists.includes(name)&&natural(i)&&id(tableId));byList[name].push([i,tableId]);}
 for(const name of lists){byList[name].sort((a,b)=>a[0]-b[0]);check(byList[name].every((r,i)=>r[0]===i)&&new Set(byList[name].map(r=>r[1])).size===byList[name].length&&(!byList[name].length||order.includes(name)));}
 const value=Object.fromEntries(order.map(k=>[k,keys.has(k)?raw[keys.get(k)]:byList[k].map(r=>r[1])]));
 const actual=encode(value,raw.ordinal);
 check(same(actual.root,root)&&same(actual.children.map(JSON.stringify).sort(),children.map(JSON.stringify).sort()));return actual;
}
export function encodeBookingLedger(value,previous,{promote=false}={}){
 valid(Array.isArray(value)&&new Set(value.map(r=>r?.id)).size===value.length);
 const prior=previous?.bookingLoadedRows??[],oldEntry=previous?.bookingEntry;
 if(promote){const pieces=previous.fields.get('floorBookings')??[];valid(value.length?pieces.length===value.length&&pieces.every((p,i)=>p===JSON.stringify(value[i])):pieces.length===1&&pieces[0]==='[]');const result=entryOf(value.map(encode));valid(validBookingEntry(result));return {entry:result,convert:true,changes:[],rows:[]};}
 const before=new Map(prior.map(r=>[r.value.id,r])),changes=[];let added=0;
 const rows=value.map((v,i)=>{
  const old=before.get(v.id);before.delete(v.id);const ordinal=previous?.bookingsOmitted?(old?.root[1]??oldEntry.recordCount+added++):i;
  const next=encode(v,ordinal);valid(!old||old.root[1]===ordinal);
  if(!old||!same(old.value,next.value))changes.push({before:old??null,after:next});
  return next;
 });
 valid(before.size===0);
 let result=entryOf(rows);
 if(previous?.bookingsOmitted){
  const beforeStats=entryOf(prior),afterStats=result;
  result=entry(oldEntry.recordCount+added,oldEntry.recordBytes-beforeStats.recordBytes+afterStats.recordBytes,oldEntry.tableCount-beforeStats.tableCount+afterStats.tableCount,oldEntry.activeCount-beforeStats.activeCount+afterStats.activeCount,oldEntry.activeBytes-beforeStats.activeBytes+afterStats.activeBytes);
 }
 valid(validBookingEntry(result));return {entry:result,changes,rows,omitted:previous?.bookingsOmitted===true};
}
export function decodeBookingLedger(entry,rows,{omit=false}={}){
 check(validBookingEntry(entry));const decoded=rows.map(r=>decodeRow(r.payload)).sort((a,b)=>a.root[1]-b.root[1]);
 check(new Set(decoded.map(r=>r.value.id)).size===decoded.length&&decoded.every((r,i)=>r.root[1]<entry.recordCount&&(omit?isActiveBooking(r.value)&&(!i||r.root[1]>decoded[i-1].root[1]):r.root[1]===i)));
 const actual=entryOf(decoded);check(omit?actual.recordCount===entry.activeCount&&actual.recordBytes===entry.activeBytes&&actual.activeCount===entry.activeCount:same(actual,entry));return decoded;
}
const access=actor=>actor?`SELECT s.id FROM np_stores s JOIN np_store_access m ON m.store_id=s.id AND m.uid=? AND m.role=? LEFT JOIN np_member_role_profiles p ON p.store_id=s.id AND p.uid=m.uid WHERE s.id=? AND s.revision=? AND p.profile_id IS ?`:'SELECT id FROM np_stores WHERE id=? AND revision=?';
const params=(actor,id,current)=>actor?[actor.uid,current.role,id,current.revision,current.profileId??null]:[id,current.revision];
const payload=(alias='h')=>`json_array(json_array(${bookingRootTable.columns.map(c=>alias+'.'+c).join(',')}),json(COALESCE((SELECT json_group_array(json_array(booking_id,list_kind,ordinal,table_id)) FROM (SELECT * FROM np_floor_booking_tables r WHERE r.store_id=${alias}.store_id AND r.booking_id=${alias}.booking_id ORDER BY list_kind,ordinal)),'[]')))`;
export async function readBookingRows(db,actor,storeId,current,entry,{omit=false}={}){
 const rows=await readRows(db,`WITH access AS (${access(actor)}) SELECT 'meta' kind,json_array((SELECT COUNT(*) FROM np_floor_booking_records h WHERE h.store_id=a.id),(SELECT COALESCE(SUM(logical_bytes),0) FROM np_floor_booking_records h WHERE h.store_id=a.id),(SELECT COUNT(*) FROM np_floor_booking_tables r WHERE r.store_id=a.id),(SELECT COUNT(*) FROM np_floor_booking_records h WHERE h.store_id=a.id AND h.status IN('reserved','waiting')),(SELECT COALESCE(SUM(logical_bytes),0) FROM np_floor_booking_records h WHERE h.store_id=a.id AND h.status IN('reserved','waiting'))) payload FROM access a
 UNION ALL SELECT 'record',${payload()} FROM access a JOIN np_floor_booking_records h ON h.store_id=a.id ${omit?"WHERE h.status IN('reserved','waiting')":''}`,...params(actor,storeId,current));
 const meta=rows.find(r=>r.kind==='meta');requireCondition(meta,409,'booking-ledger-stale','予約履歴の保存版が更新されました。');
 check(same(JSON.parse(meta.payload),[entry.recordCount,entry.recordBytes,entry.tableCount,entry.activeCount,entry.activeBytes]));return rows.filter(r=>r.kind==='record');
}
export async function readBookingPage(db,actor,storeId,current,{date,after=null,limit=30}){
 requireCondition(isReportDate(date)&&(after===null||natural(after))&&natural(limit)&&limit>=1&&limit<=30,400,'booking-query','予約履歴の取得条件を確認してください。');
 const rows=await readRows(db,`WITH access AS (${access(actor)}) SELECT 'meta' kind,NULL payload FROM access UNION ALL SELECT 'record',payload FROM (SELECT ${payload()} payload FROM access a JOIN np_floor_booking_records h ON h.store_id=a.id
 WHERE h.business_date=? AND h.status NOT IN('reserved','waiting') AND (? IS NULL OR h.ordinal<?) ORDER BY h.ordinal DESC LIMIT ?)`,...params(actor,storeId,current),date,after,after,limit+1);
 requireCondition(rows.some(r=>r.kind==='meta'),409,'booking-ledger-stale','予約履歴の保存版が更新されました。');const result=rows.filter(r=>r.kind==='record').map(r=>decodeRow(r.payload)).sort((a,b)=>b.root[1]-a.root[1]);
 return {records:result.slice(0,limit).map(r=>r.value),nextAfter:result.length>limit?result[limit-1].root[1]:null};
}
export function bookingSqliteRows(sqlite,storeId){return sqlite.prepare(`SELECT ${payload()} payload FROM np_floor_booking_records h WHERE store_id=? ORDER BY ordinal`).all(storeId);}
function puts(db,storeId,table,rows,keys,condition,args){
 const out=[];let pending=[],size=2;const flush=()=>{if(pending.length){out.push(prepared(db,`INSERT INTO ${table.name}(store_id,${table.columns.join(',')}) SELECT ?,${table.columns.map((_,i)=>`json_extract(value,'$[${i}]')`).join(',')} FROM json_each(?) WHERE ${condition}${keys?' ON CONFLICT(store_id,'+keys.join(',')+') DO UPDATE SET '+table.columns.filter(c=>!keys.includes(c)).map(c=>c+'=excluded.'+c).join(','):''}`,storeId,JSON.stringify(pending),...args));pending=[];size=2;}};
 for(const row of rows){const n=bytes(JSON.stringify(row))+1;valid(n<180000);if(pending.length&&(pending.length>=300||size+n>180000))flush();pending.push(row);size+=n;}flush();return out;
}
export function writeBookingRows(db,storeId,storage,condition,args){
 if(!storage.streamedArchiveMode||!storage.bookingEntry)return [];
 if(storage.bookingConvert){
  const scope="h.store_id=? AND h.section='floorBookings' AND h.payload<>'[]' AND "+condition,root=bookingRootTable;
  return [
   prepared(db,`INSERT INTO ${root.name}(store_id,${root.columns.join(',')}) SELECT h.store_id,json_extract(h.payload,'$.id'),h.position,${fields.slice(1).map(([k])=>`json_extract(h.payload,'$.${k}')`).join(',')},(SELECT json_group_array(key) FROM json_each(h.payload)),length(CAST(h.payload AS BLOB)),COALESCE(json_array_length(h.payload,'$.tableIds'),0)+COALESCE(json_array_length(h.payload,'$.seatedTableIds'),0)
    FROM np_state_sections h WHERE ${scope}`,storeId,...args),
   ...lists.map(name=>prepared(db,`INSERT INTO np_floor_booking_tables(store_id,booking_id,list_kind,ordinal,table_id) SELECT h.store_id,json_extract(h.payload,'$.id'),'${name}',j.key,j.atom FROM np_state_sections h CROSS JOIN json_each(h.payload,'$.${name}') j WHERE ${scope}`,storeId,...args))
  ];
 }
 const changes=storage.bookingChanges??[],out=[];
 for(const {before} of changes)if(before)out.push(prepared(db,`DELETE FROM np_floor_booking_tables WHERE store_id=? AND booking_id=? AND ${condition}`,storeId,before.value.id,...args));
 return [...out,...puts(db,storeId,bookingRootTable,changes.map(c=>c.after.root),['booking_id'],condition,args),...puts(db,storeId,bookingTableRelation,changes.flatMap(c=>c.after.children),null,condition,args)];
}
