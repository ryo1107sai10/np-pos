import {ApiError} from './policy.mjs';
import {prepared} from './db-queries.mjs';
import {isCustomerPhoto,customerPhotoMax} from '../docs/customers.mjs';

// A photo is a single bounded data URL. Bottle keeps do not have stable IDs,
// so their slot is the current array ordinal (the profile has slot -1).
// Reordering a bottle in a full update moves its photo atomically with it.
export const customerMediaTable='np_customer_media';
export const customerMediaColumns=['customer_id','slot','payload'];
export const customerMediaRowKind='customer-media';
export const customerMediaManifestPrefix='NP-POS-SECTIONS-V4\n';
export const maxCustomerMediaBytes=32*1024*1024;
const encoder=new TextEncoder();
const bytes=value=>encoder.encode(value).byteLength;
const own=(object,key)=>Object.hasOwn(object,key);
const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const validId=id=>typeof id==='string'&&id.length>=1&&id.length<=128&&!/[\u0000-\u001f]/.test(id);
const key=(id,slot)=>JSON.stringify([id,slot]);
const photoRef=length=>({npMediaV1:length});
const isRef=value=>object(value)&&Object.keys(value).length===1&&Number.isInteger(value.npMediaV1)&&value.npMediaV1>=40&&value.npMediaV1<=customerPhotoMax;
const validPhoto=value=>typeof value==='string'&&value!==''&&isCustomerPhoto(value);
const invalid=()=>new ApiError(503,'customer-media-incomplete','顧客画像の保存内容を確認できません。データを変更せず、管理者に連絡してください。');
const incompatible=()=>new ApiError(422,'customer-media-unavailable','分割保存できない顧客画像があります。元データは保持されています。');
const scopeError=()=>new ApiError(409,'customer-media-scope','顧客画像を読み込んでいない状態ではこの顧客情報を変更できません。');

// Traversal keeps original property order; replacing only the existing value
// yields exact JSON byte accounting and reconstruction of old valid snapshots.
function mapCustomers(customers,photo,error){
  if(!Array.isArray(customers))throw error();
  const ids=new Set();
  return customers.map(customer=>{
    if(!object(customer)||!validId(customer.id)||ids.has(customer.id))throw error();
    ids.add(customer.id);
    const out=photo(customer,customer.id,-1);
    if(own(customer,'bottleKeeps')){
      if(!Array.isArray(customer.bottleKeeps)||customer.bottleKeeps.length>30||customer.bottleKeeps.some(bottle=>!object(bottle)))throw error();
      const bottles=customer.bottleKeeps.map((bottle,slot)=>photo(bottle,customer.id,slot));
      if(bottles.some((bottle,slot)=>bottle!==customer.bottleKeeps[slot]))return {...out,bottleKeeps:bottles};
    }
    return out;
  });
}

function metadata(customers,refs,rows,mediaOmitted){
  const json=JSON.stringify(customers),storedBytes=bytes(json);
  let mediaBytes=0,delta=0;
  for(const {length} of refs.values()){
    mediaBytes+=length;
    // Valid data URLs are ASCII and do not require JSON escaping.
    delta+=length+2-JSON.stringify(photoRef(length)).length;
  }
  if(!Number.isSafeInteger(mediaBytes)||mediaBytes>maxCustomerMediaBytes)throw new ApiError(413,'store-size','顧客画像の保存容量を超えています。元データは保持されています。');
  return {customers,json,storedBytes,fullBytes:storedBytes+delta,mediaBytes,mediaCount:refs.size,mediaRefs:refs,mediaRows:rows,...(mediaOmitted&&{mediaOmitted:true})};
}

export function splitCustomerMedia(customers){
  const rows=new Map(),refs=new Map();
  const stripped=mapCustomers(customers,(value,id,slot)=>{
    if(!own(value,'photo')||value.photo===undefined||value.photo==='')return value;
    if(!validPhoto(value.photo))throw incompatible();
    const identity=key(id,slot),length=value.photo.length;
    rows.set(identity,[id,slot,value.photo]);refs.set(identity,{id,slot,length});
    return {...value,photo:photoRef(length)};
  },incompatible);
  return metadata(stripped,refs,rows,false);
}

export function decodeCustomerMedia(customers,rawRows,{omit=false}={}){
  const rows=new Map(),refs=new Map();
  if(omit&&rawRows.length)throw invalid();
  for(const row of rawRows){
    let parsed;try{parsed=JSON.parse(row.payload);}catch{throw invalid();}
    if(row.row_kind!==customerMediaRowKind||!Array.isArray(parsed)||parsed.length!==3||!validId(parsed[0])||!Number.isInteger(parsed[1])||parsed[1]<-1||parsed[1]>29||!validPhoto(parsed[2]))throw invalid();
    const identity=key(parsed[0],parsed[1]);if(rows.has(identity))throw invalid();rows.set(identity,parsed);
  }
  const projected=mapCustomers(customers,(value,id,slot)=>{
    if(!own(value,'photo')||value.photo==='')return value;
    if(!isRef(value.photo))throw invalid();
    const identity=key(id,slot),length=value.photo.npMediaV1,row=rows.get(identity);
    if(!omit&&(!row||row[2].length!==length))throw invalid();
    // Bottle metadata is fenced on omitted writes: an unchanged ordinal
    // alone cannot distinguish a reordered/deleted photo-bearing bottle.
    refs.set(identity,{id,slot,length,...(slot>=0&&{bottleWithoutPhoto:JSON.stringify({...value,photo:''})})});
    return {...value,photo:omit?'':row[2]};
  },invalid);
  if(!omit&&rows.size!==refs.size)throw invalid();
  return {...metadata(customers,refs,rows,omit),projected};
}

export function preserveCustomerMedia(customers,previous){
  const refs=previous?.mediaRefs;if(previous?.mediaOmitted!==true||!(refs instanceof Map))throw scopeError();
  const seen=new Set();
  const stripped=mapCustomers(customers,(value,id,slot)=>{
    const identity=key(id,slot),ref=refs.get(identity);
    if(ref){
      if(!own(value,'photo')||value.photo!==''||slot>=0&&JSON.stringify(value)!==ref.bottleWithoutPhoto)throw scopeError();
      seen.add(identity);return {...value,photo:photoRef(ref.length)};
    }
    if(own(value,'photo')&&value.photo!==undefined&&value.photo!=='')throw scopeError();
    return value;
  },scopeError);
  if(seen.size!==refs.size)throw scopeError();
  return metadata(stripped,refs,new Map(),true);
}

export const customerMediaBackupCondition=`EXISTS (SELECT 1 FROM np_state_chunks marker WHERE marker.store_id=? AND marker.position=0 AND substr(marker.payload,1,${customerMediaManifestPrefix.length})='NP-POS-SECTIONS-V4'||char(10))`;
export function customerMediaReadSql(columns,condition='1'){
  return `UNION ALL SELECT ${columns},NULL AS section,NULL AS position,json_array(h.customer_id,h.slot,h.payload) AS payload,'${customerMediaRowKind}' AS row_kind FROM access a JOIN np_customer_media h ON h.store_id=a.id AND (${condition}) WHERE EXISTS (SELECT 1 FROM np_state_chunks marker WHERE marker.store_id=a.id AND marker.position=0 AND substr(marker.payload,1,${customerMediaManifestPrefix.length})='NP-POS-SECTIONS-V4'||char(10))`;
}
export function customerMediaSqliteRows(sqlite,storeId){
  return sqlite.prepare('SELECT customer_id,slot,payload FROM np_customer_media WHERE store_id=?').all(storeId).map(row=>({row_kind:customerMediaRowKind,payload:JSON.stringify([row.customer_id,row.slot,row.payload])}));
}

function batches(rows){
  const result=[];let current=[],length=2;
  for(const row of rows){const cost=bytes(JSON.stringify(row))+1;if(current.length&&(current.length>=300||length+cost>180_000)){result.push(JSON.stringify(current));current=[];length=2;}current.push(row);length+=cost;}
  if(current.length)result.push(JSON.stringify(current));return result;
}
// All row changes use the same successful-operation condition as state chunks
// and the store revision. Omitted media is not rewritten or deleted.
export function writeCustomerMediaStatements(db,storeId,storage,previousStorage,revision,condition,conditionArgs){
  if(!storage?.mediaNormalized){if(previousStorage?.mediaNormalized)throw scopeError();return [];}
  if(storage.mediaOmitted){if(!previousStorage?.mediaOmitted||storage.mediaCount!==previousStorage.mediaCount||storage.mediaBytes!==previousStorage.mediaBytes)throw scopeError();return [];}
  if(previousStorage?.mediaOmitted)throw scopeError();
  const before=previousStorage?.mediaRows??new Map(),after=storage.mediaRows;
  if(!(after instanceof Map)||after.size!==storage.mediaCount)throw invalid();
  const deleted=[...before].filter(([id])=>!after.has(id)).map(([,row])=>row.slice(0,2));
  const updated=[...after].filter(([id,row])=>row[2]!==before.get(id)?.[2]).map(([,row])=>row);
  const statements=[];
  for(const batch of batches(deleted))statements.push(prepared(db,`DELETE FROM np_customer_media WHERE store_id=? AND EXISTS (SELECT 1 FROM json_each(?) j WHERE json_extract(j.value,'$[0]')=customer_id AND json_extract(j.value,'$[1]')=slot) AND ${condition}`,storeId,batch,...conditionArgs));
  for(const batch of batches(updated))statements.push(prepared(db,`INSERT INTO np_customer_media(store_id,customer_id,slot,payload) SELECT ?,json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]') FROM json_each(?) WHERE ${condition}${previousStorage?.mediaNormalized?' ON CONFLICT(store_id,customer_id,slot) DO UPDATE SET payload=excluded.payload':''}`,storeId,batch,...conditionArgs));
  return statements;
}
