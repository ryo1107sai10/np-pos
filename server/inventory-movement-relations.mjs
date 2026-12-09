import {buildRelationTree} from './store-setting-nodes.mjs';
import {ApiError} from './policy.mjs';
import {prepared} from './db-queries.mjs';
export const movementAttributeTable={name:'np_inventory_movement_attributes',columns:['movement_id','field_name','value_kind','value_text','value_bytes']};
export const movementNodeTable={name:'np_inventory_movement_nodes',columns:['movement_id','field_name','node_id','parent_id','property_key','node_kind','value_text']};
export const movementAttributeBackupCondition="EXISTS(SELECT 1 FROM np_state_chunks marker WHERE marker.store_id=? AND marker.position=0 AND substr(marker.payload,1,19) IN ('NP-POS-SECTIONS-VH'||char(10),'NP-POS-SECTIONS-VI'||char(10),'NP-POS-SECTIONS-VJ'||char(10)))";
const kindTag='NP-MOVE-V17';
const core={
 id:['movement_id','text'],stockId:['stock_id','text'],date:['business_date','text'],at:['recorded_at','integer'],kind:['kind','text'],
 quantity:['quantity_micros','micros'],unitCost:['unit_cost_micros','micros'],valueChange:['value_change_micros','micros'],cost:['cost_micros','micros'],
 ticketId:['ticket_id','text'],sourceLineId:['source_line_id','text'],reversesId:['reverses_id','text']
};
const bytes=x=>new TextEncoder().encode(x).byteLength;
const fail=()=>new ApiError(503,'inventory-movement-relation-incomplete','入出庫の独立項目を確認できません。元データは保持されています。');
const check=x=>{if(!x)throw fail();};
export const movementRelationSql=alias=>`json_extract(${alias}.payload,'$.npRelation')='${kindTag}' AND json_type(${alias}.payload,'$.id') IS NULL AND json_type(${alias}.payload,'$.keys')='array'`;
export const movementLogicalBytesSql=alias=>`CASE WHEN ${movementRelationSql(alias)} THEN json_extract(${alias}.payload,'$.bytes') ELSE length(CAST(${alias}.payload AS BLOB)) END`;
export const movementAttributesSql=alias=>`json(COALESCE((SELECT json_group_array(json_array(f.field_name,f.value_kind,f.value_text,f.value_bytes,json(COALESCE((SELECT json_group_array(json_array(n.movement_id,n.field_name,n.node_id,n.parent_id,n.property_key,n.node_kind,n.value_text)) FROM ${movementNodeTable.name} n WHERE n.store_id=f.store_id AND n.movement_id=f.movement_id AND n.field_name=f.field_name),'[]')))) FROM ${movementAttributeTable.name} f WHERE f.store_id=${alias}.store_id AND f.movement_id=${alias}.movement_id),'[]'))`;
const eligible=(alias,j)=>Object.entries(core).map(([key,[col,type]])=>{
 const column=alias+'.'+col,match=type==='text'?`${j}.type='text' AND ${column}=${j}.atom`:type==='integer'?`${j}.type IN('integer','real') AND ${column}=${j}.atom`:`${j}.type IN('integer','real') AND ${column} IS NOT NULL AND CAST(${column} AS REAL)/1000000.0=${j}.atom`;
 return `(${j}.key='${key}' AND ((${j}.type='null' AND ${column} IS NULL) OR (${match})))`;
}).join(' OR ');
// Transform old rows in place inside the same revision-fenced transaction.
// Exact source JSON tokens are retained for any field not safely represented
// by the existing typed core (including fractional legacy precision).
export function normalizeMovementAttributeStatements(db,storeId,fromOrdinal,condition,args){
 const scope=`h.store_id=? AND h.ordinal>=? AND NOT COALESCE((${movementRelationSql('h')}),0) AND ${condition}`;
 return [
 prepared(db,`INSERT INTO ${movementAttributeTable.name}(store_id,movement_id,field_name,value_kind,value_text,value_bytes)
 SELECT h.store_id,h.movement_id,j.key,j.type,CASE WHEN j.type='null' THEN NULL WHEN j.type='text' THEN j.atom ELSE h.payload -> j.fullkey END,
 length(CAST(h.payload -> j.fullkey AS BLOB))
 FROM np_inventory_movements h CROSS JOIN json_each(h.payload) j WHERE ${scope} AND NOT COALESCE((${eligible('h','j')}),0)`,storeId,fromOrdinal,...args),
 prepared(db,`INSERT INTO ${movementNodeTable.name}(store_id,movement_id,field_name,node_id,parent_id,property_key,node_kind,value_text)
 SELECT f.store_id,f.movement_id,f.field_name,j.id,j.parent,CAST(j.key AS TEXT),j.type,CASE WHEN j.type IN('object','array','null') THEN NULL WHEN j.type='text' THEN j.atom ELSE f.value_text -> j.fullkey END
 FROM ${movementAttributeTable.name} f JOIN np_inventory_movements h ON h.store_id=f.store_id AND h.movement_id=f.movement_id CROSS JOIN json_tree(f.value_text) j WHERE ${scope} AND f.value_kind IN('object','array')`,storeId,fromOrdinal,...args),
 prepared(db,`UPDATE ${movementAttributeTable.name} AS f SET value_text=CASE value_kind WHEN 'object' THEN '{}' ELSE '[]' END WHERE f.value_kind IN('object','array') AND EXISTS(SELECT 1 FROM np_inventory_movements h WHERE h.store_id=f.store_id AND h.movement_id=f.movement_id AND ${scope})`,storeId,fromOrdinal,...args),
 prepared(db,`UPDATE np_inventory_movements AS h SET payload=json_object('npRelation','${kindTag}','keys',json(COALESCE((SELECT json_group_array(key) FROM (SELECT key FROM json_each(h.payload) ORDER BY id)),'[]')),'bytes',length(CAST(h.payload AS BLOB)),'attrs',(SELECT COUNT(*) FROM ${movementAttributeTable.name} f WHERE f.store_id=h.store_id AND f.movement_id=h.movement_id)) WHERE ${scope}`,storeId,fromOrdinal,...args)
 ];
}
export function isMovementRelation(value){return value&&typeof value==='object'&&!Array.isArray(value)&&value.npRelation===kindTag&&!Object.hasOwn(value,'id')&&Array.isArray(value.keys);}
function numberFromMicros(raw){
 const text=String(raw);check(/^-?(0|[1-9][0-9]*)$/.test(text)&&text.length<=30);
 const n=BigInt(text),a=n<0n?-n:n,result=Number((n<0n?'-':'')+(a/1000000n).toString()+'.'+(a%1000000n).toString().padStart(6,'0'));
 check(Number.isFinite(result));return result;
}
function attributeValue(row){
 const [key,kind,text,size,nodes]=row;
 check(row.length===5&&Array.isArray(nodes)&&typeof key==='string'&&Number.isSafeInteger(size)&&size>0&&size<=160000);
 let value;
 if(kind==='object'||kind==='array'){check(text===(kind==='object'?'{}':'[]')&&nodes.length);value=buildRelationTree(nodes,kind);}
 else if(kind==='null'){check(!nodes.length);check(text===null);value=null;}
 else if(kind==='text'){check(!nodes.length&&typeof text==='string');value=text;}
 else{check(!nodes.length&&typeof text==='string'&&['integer','real','true','false','object','array'].includes(kind));value=JSON.parse(text);check((kind==='integer'||kind==='real')?typeof value==='number'&&Number.isFinite(value):kind==='true'?value===true:kind==='false'?value===false:kind==='array'?Array.isArray(value):value&&typeof value==='object'&&!Array.isArray(value));}
 check(bytes(JSON.stringify(value))===size);return value;
}
export function reconstructMovement(record,attributes){
 const header=JSON.parse(record.payload);
 if(!isMovementRelation(header)){check(!attributes?.length);return header;}
 check(Object.keys(header).length===4&&header.keys.every(k=>typeof k==='string')&&new Set(header.keys).size===header.keys.length&&Number.isSafeInteger(header.bytes)&&header.bytes>0&&header.bytes<=160000&&Number.isSafeInteger(header.attrs)&&Array.isArray(attributes)&&attributes.length===header.attrs);
 const extras=new Map();
 for(const row of attributes){check(!extras.has(row[0])&&header.keys.includes(row[0]));extras.set(row[0],attributeValue(row));}
 const value=Object.create(null);
 for(const key of header.keys){
  if(extras.has(key)){value[key]=extras.get(key);continue;}
  check(Object.hasOwn(core,key));
  const [column,type]=core[key],v=record[column];check(v!==undefined);
  value[key]=v===null?null:type==='micros'?numberFromMicros(v):v;
 }
 check(bytes(JSON.stringify(value))===header.bytes);
 return JSON.parse(JSON.stringify(value));
}
export function movementSnapshotPayloadSql(alias,columns){
 return `CASE WHEN ${movementRelationSql(alias)} THEN json_array('${kindTag}',json_array(${columns.map(c=>alias+'.'+c).join(',')}),${movementAttributesSql(alias)}) ELSE ${alias}.payload END`;
}
export function decodeMovementSnapshotPayload(payload,columns,decode,expectedRelation=false){
 const value=JSON.parse(payload);
 if(!Array.isArray(value)){check(!expectedRelation);return payload;}
 check(value.length===3&&value[0]===kindTag&&Array.isArray(value[1])&&value[1].length===columns.length);
 const row=Object.fromEntries(columns.map((key,i)=>[key,value[1][i]]));
 return JSON.stringify(decode({...row,attributes_json:JSON.stringify(value[2])}).movement);
}
