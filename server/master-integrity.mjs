import {inventoryMicros} from './inventory-ledger.mjs';
import {ApiError} from './policy.mjs';
import {prepared} from './db-queries.mjs';

export const stockValueTable={name:'np_master_stock_values',columns:['section','record_id','quantity_micros','minimum_micros','maximum_micros','unit_cost_micros','default_unit_cost_micros','value_micros']};
export const masterExtensionTable={name:'np_master_extension_fields',columns:['section','record_id','field_name','value_json','value_bytes']};
export const masterIntegrityTables=[stockValueTable,masterExtensionTable];
export const activeMasterSections=['menu','stock','cast','tables'];
const stockFields=['quantity','minimum','maximum','unitCost','defaultUnitCost','value'];
export const stockValueKeys=section=>section==='stock'?stockFields:[];
// These are the extra fields consumed by the engine, settings validator and
// frontend. Unknown imported extension attributes are retained separately.
// Known business fields are NEVER silently omitted.
const knownExtras={
 menu:new Set(['popular','requiresCast','taxRate','serviceEligible','printName','hideReceiptLine','productImage','stockRecipe','optionSnapshot','bundleSnapshot']),
 stock:new Set(['itemCode','barcode']),
 cast:new Set(['initials','color','profileId','role','roleKey','roleName']),
 tables:new Set(['x','y','layoutSourceId'])
};
export const activeMasterKnownExtra=(section,key)=>knownExtras[section]?.has(key)===true;
const bytes=x=>new TextEncoder().encode(x).byteLength,same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const fail=()=>new ApiError(503,'master-integrity-incomplete','有効マスターの独立項目を確認できません。元データは保持されています。');
const unsupported=()=>new ApiError(422,'master-integrity-unavailable','有効マスターの数量・原価・追加項目を分割保存できません。元データは保持されています。');
const check=x=>{if(!x)throw fail();},valid=x=>{if(!x)throw unsupported();};
const keyOk=x=>typeof x==='string'&&x.length<=256&&!/[\u0000-\u001f]/.test(x)&&x!=='__proto__';
const compare=(a,b)=>a===b?0:a<b?-1:1;
export function microsNumber(value){
 if(value===null)return null;
 check(typeof value==='string'&&/^-?(0|[1-9][0-9]*)$/.test(value)&&value.length<=30);
 const n=BigInt(value),absolute=n<0n?-n:n;
 const result=Number((n<0n?'-':'')+(absolute/1000000n).toString()+'.'+(absolute%1000000n).toString().padStart(6,'0'));
 check(Number.isFinite(result)&&inventoryMicros(result)===value);return result;
}
export function encodeStockValues(section,value){
 if(section!=='stock')return [];
 const fields=stockFields.map(key=>{
  if(!Object.hasOwn(value,key)||value[key]===null)return null;
  const micros=inventoryMicros(value[key]);valid(micros!==null);return micros;
 });
 return [[section,value.id,...fields]];
}
export function decodeStockValues(section,id,order,rows){
 check(Array.isArray(rows));
 if(section!=='stock'){check(!rows.length);return {};}
 check(rows.length===1&&rows[0].length===stockValueTable.columns.length&&rows[0][0]===section&&rows[0][1]===id);
 const result=Object.fromEntries(stockFields.filter(k=>order.includes(k)).map(k=>[k,microsNumber(rows[0][stockFields.indexOf(k)+2])]));
 check(same(encodeStockValues(section,{id,...result}),rows));return result;
}
export function encodeMasterExtensions(section,id,fields){
 return Object.entries(fields).map(([key,value])=>{
  const json=JSON.stringify(value);valid(keyOk(key)&&typeof json==='string'&&bytes(json)<=160000);
  return [section,id,key,json,bytes(json)];
 }).sort((a,b)=>compare(a[2],b[2]));
}
export const extensionBytes=rows=>rows.reduce((sum,row)=>sum+bytes(JSON.stringify(row[2]))+1+row[4]+1,0);
export function decodeMasterExtensions(section,id,rows,{omit=false}={}){
 check(Array.isArray(rows));
 const sorted=[...rows].sort((a,b)=>compare(a[2],b[2])),value=Object.create(null);
 check(new Set(sorted.map(r=>r[2])).size===sorted.length);
 for(const row of sorted){
  check(row.length===5&&row[0]===section&&row[1]===id&&keyOk(row[2])&&Number.isSafeInteger(row[4])&&row[4]>0&&row[4]<=160000);
  if(omit){check(row[3]===null);continue;}
  check(typeof row[3]==='string'&&bytes(row[3])===row[4]);
  value[row[2]]=JSON.parse(row[3]);check(JSON.stringify(value[row[2]])===row[3]);
 }
 return {rows:sorted,value};
}
export const stockValueReadSql=alias=>`json(COALESCE((SELECT json_group_array(json_array(${stockValueTable.columns.join(',')})) FROM ${stockValueTable.name} r WHERE r.store_id=${alias}.store_id AND r.section=${alias}.section AND r.record_id=${alias}.record_id),'[]'))`;
export const masterExtensionReadSql=(alias,omit)=>`json(COALESCE((SELECT json_group_array(json_array(r.section,r.record_id,r.field_name,${omit?'NULL':'r.value_json'},r.value_bytes)) FROM ${masterExtensionTable.name} r WHERE r.store_id=${alias}.store_id AND r.section=${alias}.section AND r.record_id=${alias}.record_id),'[]'))`;
export const masterIntegrityBackupCondition="EXISTS(SELECT 1 FROM np_state_chunks marker WHERE marker.store_id=? AND marker.position=0 AND substr(marker.payload,1,19) IN ('NP-POS-SECTIONS-VG'||char(10),'NP-POS-SECTIONS-VH'||char(10),'NP-POS-SECTIONS-VI'||char(10),'NP-POS-SECTIONS-VJ'||char(10)))";

// Only known values may be updated in an omitted-detail view. Original
// key order/byte count includes the untouched extension values, which are
// never reserialized or deleted by an ordinary order or stock adjustment.
export function preserveOmittedMasterDetails(actual,prior,rootColumns){
 const refs=prior.extensionRows??[];
 check(actual.extensionRows.length===0&&refs.every(row=>row[3]===null));
 const root=[...actual.root],orderIndex=rootColumns.indexOf('key_order'),bytesIndex=rootColumns.indexOf('logical_bytes');
 const oldOrder=JSON.parse(prior.root[orderIndex]),current=JSON.parse(root[orderIndex]),omitted=new Set(refs.map(r=>r[2]));
 check(!current.some(k=>omitted.has(k))&&oldOrder.filter(k=>omitted.has(k)).length===omitted.size);
 const merged=oldOrder.filter(k=>omitted.has(k)||current.includes(k));
 for(const k of current)if(!merged.includes(k))merged.push(k);
 check(same(merged.filter(k=>!omitted.has(k)),current));
 root[orderIndex]=JSON.stringify(merged);const logicalBytes=actual.logicalBytes+extensionBytes(refs);
 check(logicalBytes<=160000);root[bytesIndex]=logicalBytes;
 return {...actual,root,logicalBytes,extensionRows:refs,detailsOmitted:true};
}
function batches(rows,fn){
 let pending=[],length=2;const result=[],flush=()=>{if(pending.length){result.push(fn(JSON.stringify(pending)));pending=[];length=2;}};
 for(const row of rows){const n=bytes(JSON.stringify(row))+1;valid(n<180000);if(pending.length&&(length+n>180000||pending.length>=200))flush();pending.push(row);length+=n;}flush();return result;
}
export function writeMasterIntegrityRows(db,storeId,changes,condition,args){
 const changedStocks=changes.filter(r=>r.integrity&&r.root[0]==='stock'),changedExtras=changes.filter(r=>r.integrity&&!r.detailsOmitted),out=[];
 const deleteFor=(table,records)=>batches(records.map(r=>[r.root[0],r.id]),json=>prepared(db,`DELETE FROM ${table.name} WHERE store_id=? AND (section,record_id) IN(SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]') FROM json_each(?)) AND ${condition}`,storeId,json,...args));
 const insert=(table,rows)=>batches(rows,json=>prepared(db,`INSERT INTO ${table.name}(store_id,${table.columns.join(',')}) SELECT ?,${table.columns.map((_,i)=>`json_extract(value,'$[${i}]')`).join(',')} FROM json_each(?) WHERE ${condition}`,storeId,json,...args));
 out.push(...deleteFor(stockValueTable,changedStocks),...insert(stockValueTable,changedStocks.flatMap(r=>r.stockValues)));
 out.push(...deleteFor(masterExtensionTable,changedExtras),...insert(masterExtensionTable,changedExtras.flatMap(r=>r.extensionRows)));
 return out;
}
