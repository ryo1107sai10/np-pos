import {isScheduleManifest} from './work-schedule.mjs';
import {ApiError,requireCondition} from './policy.mjs';
import {prepared,readRows} from './db-queries.mjs';
import {isReportDate} from '../docs/report-period.mjs';

export const relationalManifestPrefix='NP-POS-SECTIONS-V8\n';
export const attendanceManifestPrefix='NP-POS-SECTIONS-V9\n';
export const isAttendanceManifest=value=>typeof value==='string'&&(value.startsWith(attendanceManifestPrefix)||isScheduleManifest(value));
export const isRelationalManifest=value=>typeof value==='string'&&(value.startsWith(relationalManifestPrefix)||isAttendanceManifest(value));
export const rootTable={name:'np_operation_entities',columns:['section','entity_key','position','record_kind','record_id','parent_id','business_date','person_id','status','amount_yen','method','quantity','minutes','envelope','cell_count','logical_bytes']};
export const cellTable={name:'np_operation_cells',columns:['section','entity_key','ordinal','parent_ordinal','field_name','value_kind','value_text']};
export const relationalBackupCondition=`EXISTS (SELECT 1 FROM np_state_chunks marker WHERE marker.store_id=? AND marker.position=0 AND substr(marker.payload,1,${relationalManifestPrefix.length}) IN ('NP-POS-SECTIONS-V8'||char(10),'NP-POS-SECTIONS-V9'||char(10),'NP-POS-SECTIONS-VA'||char(10),'NP-POS-SECTIONS-VB'||char(10),'NP-POS-SECTIONS-VC'||char(10),'NP-POS-SECTIONS-VD'||char(10),'NP-POS-SECTIONS-VE'||char(10),'NP-POS-SECTIONS-VF'||char(10),'NP-POS-SECTIONS-VG'||char(10),'NP-POS-SECTIONS-VH'||char(10),'NP-POS-SECTIONS-VI'||char(10),'NP-POS-SECTIONS-VJ'||char(10)))`;
const markerSql=alias=>`EXISTS (SELECT 1 FROM np_state_chunks marker WHERE marker.store_id=${alias}.id AND marker.position=0 AND substr(marker.payload,1,${relationalManifestPrefix.length}) IN ('NP-POS-SECTIONS-V8'||char(10),'NP-POS-SECTIONS-V9'||char(10),'NP-POS-SECTIONS-VA'||char(10),'NP-POS-SECTIONS-VB'||char(10),'NP-POS-SECTIONS-VC'||char(10),'NP-POS-SECTIONS-VD'||char(10),'NP-POS-SECTIONS-VE'||char(10),'NP-POS-SECTIONS-VF'||char(10),'NP-POS-SECTIONS-VG'||char(10),'NP-POS-SECTIONS-VH'||char(10),'NP-POS-SECTIONS-VI'||char(10),'NP-POS-SECTIONS-VJ'||char(10)))`;
const encoder=new TextEncoder(), bytes=value=>encoder.encode(value).byteLength;
const invalid=()=>new ApiError(503,'operational-relations-incomplete','業務の関連レコードに欠損または不一致があります。データを変更せず管理者に確認してください。');
const unsupported=()=>new ApiError(422,'operational-relations-unavailable','関連レコードに変換できない項目があります。元データは保持されています。');
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const isNatural=v=>Number.isSafeInteger(v)&&v>=0;
const text=v=>typeof v==='string';
const scalarKinds=new Set(['object','array','null','string','number','boolean']);
const maxCells=12000, maxGroupBytes=900000;

// Use identity rather than display order for keyed business records. Historic
// releases contain unkeyed rule/assignment rows; retain their ordinal until
// they have an explicit natural identity. A section is a trusted namespaced ID.
function identity(row,entry){
 if(row[2]==='settlement-cancellation-fragment')return 'fragment:'+JSON.stringify([entry.id,entry.part]);
 const id=row[3];
 if(text(id)&&id.length)return 'id:'+id;
 const person=entry?.castId??entry?.personId, date=entry?.date??entry?.businessDate??entry?.effectiveDate??entry?.month;
 if(text(person)&&text(date)&&['payroll:rates','staffPayroll:rates','staffLabor:rates','payroll:templateAssignments','staffPayroll:templateAssignments'].includes(row[2]))
   return 'natural:'+JSON.stringify([person,date]);
 return 'position:'+row[1];
}
export function splitOperationalRecord(row){
 try{
  const raw=row.at(-1),envelope=raw.startsWith('!')?1:0;
  const value=JSON.parse(envelope?raw.slice(1):raw);
  if((envelope?'!':'')+JSON.stringify(value)!==raw)throw unsupported();
  const entry=envelope?value[0]:value;
  const key=identity(row,entry),cells=[];
  const visit=(node,parent,field,depth)=>{
   if(depth>60||cells.length>=maxCells)throw unsupported();
   const ordinal=cells.length,kind=node===null?'null':Array.isArray(node)?'array':typeof node;
   if(!scalarKinds.has(kind))throw unsupported();
   const val=kind==='string'?node:kind==='number'?JSON.stringify(node):kind==='boolean'?(node?'1':'0'):null;
   cells.push([parent,field,kind,val]);
   if(kind==='object')for(const [k,v] of Object.entries(node))visit(v,ordinal,k,depth+1);
   else if(kind==='array')for(const v of node)visit(v,ordinal,null,depth+1);
  };
  visit(value,null,null,0);
  const [section,position,...indexed]=row.slice(0,-1);
  const root=[section,key,position,...indexed,envelope,cells.length,bytes(raw)];
  if(bytes(JSON.stringify([root,cells]))>maxGroupBytes)throw unsupported();
  return {root,cells};
 }catch(e){if(e instanceof ApiError)throw e;throw unsupported();}
}
export function joinOperationalRecord(root,cells){
 try{
  if(!Array.isArray(root)||root.length!==rootTable.columns.length||!Array.isArray(cells)||!cells.length||cells.length!==root[14]||cells.length>maxCells||![0,1].includes(root[13]))throw invalid();
  const values=[],parents=[],names=[];
  for(let i=0;i<cells.length;i++){
   const cell=cells[i];
   if(!Array.isArray(cell)||cell.length!==4)throw invalid();
   const [parent,field,kind,val]=cell;
   if(!scalarKinds.has(kind)||i===0&&(parent!==null||field!==null)||i>0&&(!isNatural(parent)||parent>=i))throw invalid();
   let value;
   if(kind==='object'||kind==='array'||kind==='null'){if(val!==null)throw invalid();value=kind==='object'?Object.create(null):kind==='array'?[]:null;}
   else if(kind==='string'){if(!text(val))throw invalid();value=val;}
   else if(kind==='number'){if(!text(val))throw invalid();value=JSON.parse(val);if(typeof value!=='number'||!Number.isFinite(value)||JSON.stringify(value)!==val)throw invalid();}
   else {if(!['0','1'].includes(val))throw invalid();value=val==='1';}
   values.push(value);parents.push(parent);names.push(field);
   if(i){
    const container=values[parent];
    if(Array.isArray(container)){if(field!==null)throw invalid();container.push(value);}
    else if(object(container)){if(!text(field)||Object.hasOwn(container,field))throw invalid();container[field]=value;}
    else throw invalid();
   }
  }
  const raw=(root[13]?'!':'')+JSON.stringify(values[0]);
  const row=[root[0],root[2],...root.slice(3,13),raw];
  if(bytes(raw)!==root[15])throw invalid();
  const checked=splitOperationalRecord(row);
  // Require the canonical traversal, key, column values and exact ordinals.
  if(!same(root,checked.root)||!same(cells,checked.cells))throw invalid();
  return row;
 }catch(e){if(e?.code==='operational-relations-incomplete')throw e;throw invalid();}
}
export function validateRelationalFields(fields){
 let count=0,logical=0;
 for(const rows of fields.values()){
  const keys=new Set();
  for(const row of rows){
   const record=splitOperationalRecord(row);
   if(keys.has(record.root[1]))throw unsupported();
   keys.add(record.root[1]);count+=record.cells.length;logical+=record.root[15];
  }
 }
 return {relationCellCount:count,relationRecordBytes:logical};
}
const rootColumns=rootTable.columns.map(c=>'h.'+c).join(',');
function cellJson(alias='h'){
 return `(SELECT CASE WHEN MIN(ordinal)=0 AND MAX(ordinal)=COUNT(*)-1 THEN json_group_array(json_array(parent_ordinal,field_name,value_kind,value_text)) ELSE NULL END FROM (SELECT ordinal,parent_ordinal,field_name,value_kind,value_text FROM np_operation_cells c WHERE c.store_id=${alias}.store_id AND c.section=${alias}.section AND c.entity_key=${alias}.entity_key ORDER BY ordinal))`;
}
export function relationalPayloadSql(){
 return `json_array('V8',json_array(${rootColumns}),json(${cellJson()}))`;
}
export function relationalEntityReadSql(condition='1',sectionCondition='1'){
 // Resolve the small set of allowed sections via the covering section index
 // before joining root rows and aggregating their field values. A dynamic
 // omission predicate on every root alone scans the large history on each order.
 return `SELECT h.store_id,h.section,h.position,${relationalPayloadSql()} AS payload,'operational-record' AS row_kind FROM access a
 CROSS JOIN np_operation_sections selected
 CROSS JOIN np_operation_entities h INDEXED BY np_operation_entity_order
 WHERE selected.store_id=a.id AND (${sectionCondition.replaceAll('h.section','selected.section')}) AND h.store_id=a.id AND h.section=selected.section AND (${condition}) AND ${markerSql('a')}`;
}
function batches(db,storeId,table,rows,condition,args,keys){
 let batch=[],size=2;const list=[];
 const flush=()=>{if(!batch.length)return;list.push(prepared(db,`INSERT INTO ${table.name}(store_id,${table.columns.join(',')}) SELECT ?,${table.columns.map((_,i)=>`json_extract(value,'$[${i}]')`).join(',')} FROM json_each(?) WHERE ${condition}
 ON CONFLICT(store_id,${keys.join(',')}) DO UPDATE SET ${table.columns.filter(c=>!keys.includes(c)).map(c=>c+'=excluded.'+c).join(',')}`,storeId,'['+batch.join(',')+']',...args));batch=[];size=2;};
 for(const row of rows){const json=JSON.stringify(row),length=bytes(json)+1;if(length>180000)throw unsupported();if(batch.length&&(size+length>180000||batch.length>=500))flush();batch.push(json);size+=length;}
 flush();return list;
}
function keyed(fields){
 const records=new Map();
 for(const rows of (fields??new Map()).values())for(const row of rows){
  const r=splitOperationalRecord(row),key=JSON.stringify(r.root.slice(0,2));
  if(records.has(key))throw unsupported();records.set(key,r);
 }
 return records;
}
export function writeRelationalRecords(db,storeId,storage,previous,condition,args){
 const before=keyed(previous?.relationalNormalized?previous.typedFields:null),after=keyed(storage.typedFields);
 const patches=[...(storage.payrollRecordPatch?[storage.payrollRecordPatch]:[]),...(storage.attendanceRecordPatches??[])];
 for(const patch of patches)for(const [map,row] of [[before,patch.before],[after,patch.after]])if(row){const r=splitOperationalRecord(row);map.set(JSON.stringify(r.root.slice(0,2)),r);}
 const deleted=[],replace=[],rootUpdates=[],cells=[];
 for(const [key,old] of before)if(!after.has(key))deleted.push(old.root.slice(0,2));
 for(const [key,r] of after){
  const old=before.get(key);
  if(old&&same(old.root,r.root)&&same(old.cells,r.cells))continue;
  rootUpdates.push(r.root);
  if(!old||!same(old.cells,r.cells)){
   if(old)replace.push(r.root.slice(0,2));
   for(const [i,cell] of r.cells.entries())cells.push([...r.root.slice(0,2),i,...cell]);
  }
 }
 const list=[];
 for(const [table,keys] of [[rootTable.name,deleted],[cellTable.name,replace]]){
  for(let i=0;i<keys.length;i+=300)list.push(prepared(db,`DELETE FROM ${table} WHERE store_id=? AND (section,entity_key) IN (SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]') FROM json_each(?)) AND ${condition}`,storeId,JSON.stringify(keys.slice(i,i+300)),...args));
 }
 list.push(...batches(db,storeId,rootTable,rootUpdates,condition,args,['section','entity_key']));
 list.push(...batches(db,storeId,cellTable,cells,condition,args,['section','entity_key','ordinal']));
 return list;
}
export function relationalSqliteRows(sqlite,storeId){
 return sqlite.prepare(`SELECT ${relationalPayloadSql()} AS payload FROM np_operation_entities h WHERE h.store_id=? ORDER BY h.section,h.position`).all(storeId);
}

// No snapshot assembly; one authenticated, revision-fenced page of selected
// roots and field rows. Limit both logical bytes and actual response size.
const kinds=new Set(['settlement-cancellation','partial-refund','ticket','line','payment','deposit','cast-attendance','cast-daily-attendance','shift','staffLabor:attendance','payroll:records','staffPayroll:records']);
const validId=v=>typeof v==='string'&&v.length>0&&v.length<=256&&!/[\u0000-\u001f]/.test(v);
export async function readRelationalPage(db,actor,storeId,{kind,id=null,parent=null,person=null,start=null,end=null,after=null,revision,limit=20}={}){
 requireCondition(kinds.has(kind)&&[id,parent,person].every(v=>v===null||validId(v))&&Number.isSafeInteger(revision)&&revision>0&&Number.isSafeInteger(limit)&&limit>=1&&limit<=50&&
  (after===null||Number.isSafeInteger(after)&&after>=0)&&(id!==null||parent!==null||person!==null||start!==null)&&
  ((start===null&&end===null)||(isReportDate(start)&&isReportDate(end)&&start<=end&&(Date.parse(end)-Date.parse(start))/86400000<=366))&&
  (!(kind==='ticket'||['line','payment','deposit'].includes(kind))||id!==null||parent!==null),400,'operational-query-invalid','対象ID、期間、保存番号を指定してください。');
 // Access is deliberately limited to the built-in administrator. The
 // relational payload includes personal and accounting fields.
 const cancellation=kind==='settlement-cancellation';
 const filter=cancellation?["h.record_kind IN ('settlement-cancellation','settlement-cancellation-summary')"]:['h.record_kind=?'];
 const args=cancellation?[]:[kind==='cast-daily-attendance'?'cast-attendance':kind];
 if(kind==='cast-attendance'||kind==='cast-daily-attendance'){filter.push('h.section=?');args.push(kind==='cast-attendance'?'castAttendance':'attendances');}
 const refund=kind==='partial-refund';
 if(cancellation){
  requireCondition(person===null,400,'operational-query-invalid','取消ID、伝票IDまたは営業日を指定してください。');
  filter.push("h.section='cancelledSettlements'");
 }
 for(const [column,value] of [['record_id',id],['parent_id',refund||cancellation?null:parent],['person_id',person]])if(value!==null){filter.push('h.'+column+'=?');args.push(value);}
 if((refund||cancellation)&&parent!==null){
  // Cancellation and archived receipts have no live parent key. Match the
  // preserved ticket ID field of the independent refund record.
  filter.push(`EXISTS (SELECT 1 FROM np_operation_cells f WHERE f.store_id=h.store_id AND f.section=h.section AND f.entity_key=h.entity_key
     AND f.parent_ordinal=0 AND f.field_name='ticketId' AND f.value_kind='string' AND f.value_text=?)`);
  args.push(parent);
 }
 // An exact ID can be returned from a mixed-format journal. Date searches
 // require complete coverage so an omitted legacy row never looks absent.
 const journalAvailability=cancellation?`(${id!==null?'(SELECT COUNT(*) FROM candidates)=1 OR ':''}NOT EXISTS(
   SELECT 1 FROM np_state_chunks marker JOIN json_each(substr(marker.payload,20),'$.entries') e
   WHERE marker.store_id=a.id AND marker.position=0 AND json_extract(e.value,'$.name')='cancelledSettlements'
     AND json_extract(e.value,'$.bytes')>2 AND (json_extract(e.value,'$.reversed')<>1 OR json_extract(e.value,'$.entityCount')<>
       (SELECT COUNT(*) FROM np_operation_entities h WHERE h.store_id=a.id AND h.section='cancelledSettlements' AND h.record_kind IN ('settlement-cancellation','settlement-cancellation-summary')))))`:refund?`NOT EXISTS (SELECT 1 FROM np_state_chunks marker JOIN json_each(substr(marker.payload,20),'$.entries') e
   WHERE marker.store_id=a.id AND marker.position=0 AND json_extract(e.value,'$.name')='partialRefunds'
     AND json_extract(e.value,'$.bytes')>2 AND json_extract(e.value,'$.reversed')<>1)`:'1';
 if(start!==null){filter.push('h.business_date BETWEEN ? AND ?');args.push(start,end);}
 // A kind may span multiple sections (e.g. cast attendance aliases); cursor
 // uses a stable encoded row number within a fixed revision.
 const rows=await readRows(db,`WITH access AS (
  SELECT s.id FROM np_stores s JOIN np_store_access m ON m.store_id=s.id AND m.uid=? AND m.role='admin'
  LEFT JOIN np_member_role_profiles p ON p.store_id=s.id AND p.uid=m.uid
  WHERE s.id=? AND s.revision=? AND p.profile_id IS NULL
 ), candidates AS (
  SELECT h.section,h.entity_key,h.logical_bytes,h.cell_count,ROW_NUMBER() OVER(ORDER BY h.section,h.position,h.entity_key)-1 AS cursor
  FROM access a JOIN np_operation_entities h ON h.store_id=a.id WHERE ${markerSql('a')} AND ${filter.join(' AND ')}
 ), page AS (SELECT *,SUM(logical_bytes) OVER(ORDER BY cursor) AS running_bytes,SUM(cell_count) OVER(ORDER BY cursor) AS running_cells
    FROM (SELECT * FROM candidates WHERE cursor>? ORDER BY cursor LIMIT ${limit+1}))
 SELECT 'meta' AS kind,NULL AS cursor,json_array((SELECT COUNT(*) FROM candidates),${journalAvailability}) AS payload FROM access a WHERE ${markerSql('a')}
 UNION ALL
 SELECT 'record',p.cursor,${relationalPayloadSql()} FROM access a JOIN page p JOIN np_operation_entities h ON h.store_id=a.id AND h.section=p.section AND h.entity_key=p.entity_key
 WHERE p.running_bytes<=524288 AND p.running_cells<=15000 AND p.cursor<? ORDER BY cursor`,actor.uid,storeId,revision,...args,after??-1,(after??-1)+limit+1);
 const meta=rows.find(row=>row.kind==='meta');requireCondition(meta,409,'operational-query-stale','対象店舗の権限・保存版・V8保存方式を確認してください。');
 const [total,available]=JSON.parse(meta.payload);if(!isNatural(total))throw invalid();
 requireCondition(available===1,409,cancellation?'cancellation-ledger-unavailable':'refund-ledger-unavailable',
  cancellation?'一部の取消は伝票履歴で確認してください。':'返金履歴の分割保存が完了していません。日報や伝票履歴で確認してください。');
 const result=rows.filter(row=>row.kind==='record').map(row=>{
  let raw;try{const [tag,root,cells]=JSON.parse(row.payload);if(tag!=='V8')throw invalid();raw=joinOperationalRecord(root,cells);}catch(e){throw invalid();}
  if(cancellation&&raw[2]==='settlement-cancellation-summary')raw[2]='settlement-cancellation';
  return {cursor:row.cursor,record:raw};
 });
 // A budget-limited page keeps the same revision and its last returned
 // cursor. An individual supported record fits the fixed budget.
 return {revision,kind,rows:result,next:result.length&&result.at(-1).cursor<total-1?result.at(-1).cursor:null};
}

// The immutable/draft monthly statement collections are independently
// budgeted. A partial workspace retains their exact descriptors and only
// reads/writes a selected person's records for supported payroll operations.
export const payrollRecordSections=['@np-v5/object/["payroll","records"]','@np-v5/object/["staffPayroll","records"]'];
export const maxPayrollRecordBytes=128*1024*1024;
export const payrollOmissionThreshold=2*1024*1024;
export function payrollPart(section,rows){
 if(!payrollRecordSections.includes(section)||!Array.isArray(rows)||!rows.length)throw unsupported();
 const records=rows.map(splitOperationalRecord);
 return {section,count:rows.length,bytes:2+rows.reduce((sum,row)=>sum+bytes(row.at(-1)),0)+rows.length-1,
  cells:records.reduce((sum,row)=>sum+row.cells.length,0),recordBytes:records.reduce((sum,row)=>sum+row.root[15],0)};
}
export function validPayrollParts(parts){
 return Array.isArray(parts)&&parts.length<=2&&new Set(parts.map(p=>p?.section)).size===parts.length&&parts.every(p=>p&&payrollRecordSections.includes(p.section)&&
  isNatural(p.count)&&p.count>=1&&isNatural(p.bytes)&&isNatural(p.cells)&&p.cells>=p.count&&isNatural(p.recordBytes)&&p.recordBytes>=p.count&&p.bytes===p.recordBytes+p.count+1)
  &&parts.reduce((sum,p)=>sum+p.bytes,0)<=maxPayrollRecordBytes;
}
export const payrollPartBytes=parts=>(parts??[]).reduce((sum,p)=>sum+p.bytes,0);
export function payrollPartsMatch(a,b){
 return same([...a].sort((x,y)=>x.section.localeCompare(y.section)),[...b].sort((x,y)=>x.section.localeCompare(y.section)));
}
export function payrollPartsFromFields(fields){
 return payrollRecordSections.filter(section=>fields.has(section)).map(section=>payrollPart(section,fields.get(section)));
}
export const payrollOmissionSql=(metadata,marker)=>`CASE WHEN substr(${marker},1,${relationalManifestPrefix.length}) IN ('NP-POS-SECTIONS-V8'||char(10),'NP-POS-SECTIONS-V9'||char(10),'NP-POS-SECTIONS-VA'||char(10),'NP-POS-SECTIONS-VB'||char(10),'NP-POS-SECTIONS-VC'||char(10),'NP-POS-SECTIONS-VD'||char(10),'NP-POS-SECTIONS-VE'||char(10),'NP-POS-SECTIONS-VF'||char(10),'NP-POS-SECTIONS-VG'||char(10),'NP-POS-SECTIONS-VH'||char(10),'NP-POS-SECTIONS-VI'||char(10),'NP-POS-SECTIONS-VJ'||char(10)) AND json_valid(${metadata}) THEN
 COALESCE((SELECT SUM(json_extract(value,'$.bytes')) FROM json_each(${metadata},'$.payrollParts')),0)>=${payrollOmissionThreshold} ELSE 0 END`;
export function verifyOmittedPayrollParts(db,storeId,revision,parts){
 return readRows(db,`SELECT h.section,COUNT(*) AS count,SUM(h.cell_count) AS cells,SUM(h.logical_bytes) AS recordBytes,MIN(h.position) AS minpos,MAX(h.position) AS maxpos
 FROM np_stores s JOIN np_operation_entities h ON h.store_id=s.id WHERE s.id=? AND s.revision=? AND h.section IN (?,?) GROUP BY h.section`,storeId,revision,...payrollRecordSections).then(rows=>{
  if(!payrollPartsMatch(rows.map(row=>({section:row.section,count:row.count,bytes:row.recordBytes+row.count+1,cells:row.cells,recordBytes:row.recordBytes})),parts)||rows.some(row=>row.minpos!==0||row.maxpos!==row.count-1))throw invalid();
 });
}
export async function readPersonPayrollRecords(db,actor,storeId,current,section,person){
 const part=current.storage?.payrollOmittedParts?.find(row=>row.section===section);
 if(!part)return null;
 requireCondition(current.role==='admin'&&!current.profileId&&validId(person),403,'forbidden','給与の対象者を確認してください。');
 const rows=await readRows(db,`WITH access AS (SELECT s.id FROM np_stores s JOIN np_store_access m ON m.store_id=s.id AND m.uid=? AND m.role='admin'
 LEFT JOIN np_member_role_profiles p ON p.store_id=s.id AND p.uid=m.uid WHERE s.id=? AND s.revision=? AND p.profile_id IS NULL),
 roots AS (SELECT h.entity_key,h.position,h.logical_bytes,h.cell_count FROM access a JOIN np_operation_entities h ON h.store_id=a.id
 WHERE h.section=? AND h.person_id=?), budget AS (SELECT COUNT(*) AS n,COALESCE(SUM(logical_bytes),0) AS b,COALESCE(SUM(cell_count),0) AS c FROM roots)
 SELECT 'meta' AS kind,json_array(n,b,c) AS payload FROM access a CROSS JOIN budget
 UNION ALL SELECT 'record',${relationalPayloadSql()} FROM access a JOIN roots r JOIN np_operation_entities h ON h.store_id=a.id AND h.section=? AND h.entity_key=r.entity_key CROSS JOIN budget
 WHERE budget.b<=2097152 AND budget.c<=60000 AND budget.n<=1000`,actor.uid,storeId,current.revision,section,person,section);
 const meta=rows.find(row=>row.kind==='meta');requireCondition(meta,409,'operational-query-stale','給与の保存番号が更新されました。');
 const [count,logical,cellCount]=JSON.parse(meta.payload);
 requireCondition(count<=1000&&logical<=2097152&&cellCount<=60000,413,'payroll-person-size','対象者の給与履歴が多すぎます。期間指定の閲覧をご利用ください。');
 const records=rows.filter(row=>row.kind==='record').map(row=>{const [tag,root,cells]=JSON.parse(row.payload);if(tag!=='V8')throw invalid();return joinOperationalRecord(root,cells);}).sort((a,b)=>a[1]-b[1]);
 if(records.length!==count||records.some(row=>row[0]!==section||row[6]!==person)||records.reduce((sum,row)=>sum+bytes(row.at(-1)),0)!==logical)throw invalid();
 return records;
}

// The attendance arrays retain their V8 physical identity and exact original
// order. V9 budgets them separately and may omit their entire record stream
// from the compatibility workspace. A separate selected-row read supplies
// the evidence needed by the existing engine.
export const attendanceRecordSections=['castAttendance','@np-v5/object/["staffLabor","attendance"]'];
export const maxAttendanceRecordBytes=128*1024*1024;
export const attendanceOmissionThreshold=2*1024*1024;
export function attendancePart(section,rows){
 if(!attendanceRecordSections.includes(section)||!rows.length)throw unsupported();
 const records=rows.map(splitOperationalRecord);
 return {section,count:rows.length,bytes:2+rows.reduce((sum,row)=>sum+bytes(row.at(-1)),0)+rows.length-1,
  cells:records.reduce((sum,row)=>sum+row.cells.length,0),recordBytes:records.reduce((sum,row)=>sum+row.root[15],0)};
}
export function validAttendanceParts(parts){
 return Array.isArray(parts)&&parts.length<=2&&new Set(parts.map(p=>p?.section)).size===parts.length&&parts.every(p=>p&&attendanceRecordSections.includes(p.section)&&
  isNatural(p.count)&&p.count>=1&&isNatural(p.bytes)&&isNatural(p.cells)&&p.cells>=p.count&&isNatural(p.recordBytes)&&p.recordBytes>=p.count&&p.bytes===p.recordBytes+p.count+1)
  &&parts.reduce((sum,p)=>sum+p.bytes,0)<=maxAttendanceRecordBytes;
}
export const attendancePartBytes=parts=>(parts??[]).reduce((sum,p)=>sum+p.bytes,0);
export const attendancePartsFromFields=fields=>attendanceRecordSections.filter(section=>fields.has(section)).map(section=>attendancePart(section,fields.get(section)));
export const attendanceOmissionSql=(metadata,marker)=>`CASE WHEN substr(${marker},1,${attendanceManifestPrefix.length}) IN ('NP-POS-SECTIONS-V9'||char(10),'NP-POS-SECTIONS-VA'||char(10),'NP-POS-SECTIONS-VB'||char(10),'NP-POS-SECTIONS-VC'||char(10),'NP-POS-SECTIONS-VD'||char(10),'NP-POS-SECTIONS-VE'||char(10),'NP-POS-SECTIONS-VF'||char(10),'NP-POS-SECTIONS-VG'||char(10),'NP-POS-SECTIONS-VH'||char(10),'NP-POS-SECTIONS-VI'||char(10),'NP-POS-SECTIONS-VJ'||char(10)) AND json_valid(${metadata}) THEN
 COALESCE((SELECT SUM(json_extract(value,'$.bytes')) FROM json_each(${metadata},'$.attendanceParts')),0)>=${attendanceOmissionThreshold} ELSE 0 END`;

export async function verifyOmittedAttendanceParts(db,storeId,revision,parts){
 const rows=await readRows(db,`WITH access AS (SELECT id FROM np_stores WHERE id=? AND revision=?)
 SELECT 'meta' AS kind,NULL AS section,NULL AS count,NULL AS cells,NULL AS recordBytes,NULL AS minpos,NULL AS maxpos FROM access
 UNION ALL SELECT 'part',r.section,r.record_count,r.cell_count,r.logical_bytes,
 (SELECT MIN(position) FROM np_operation_entities h INDEXED BY np_operation_entity_order WHERE h.store_id=a.id AND h.section=r.section),
 (SELECT MAX(position) FROM np_operation_entities h INDEXED BY np_operation_entity_order WHERE h.store_id=a.id AND h.section=r.section)
 FROM access a JOIN np_operation_sections r ON r.store_id=a.id WHERE r.section IN (?,?)`,storeId,revision,...attendanceRecordSections);
 requireCondition(rows.some(row=>row.kind==='meta'),409,'live-scope-stale','勤怠データが更新されました。');
 const actual=rows.filter(row=>row.kind==='part');
 // The count and outer position envelope independently pin omitted parts.
 if(!payrollPartsMatch(actual.map(row=>({section:row.section,count:row.count,bytes:row.recordBytes+row.count+1,cells:row.cells,recordBytes:row.recordBytes})),parts)||actual.some(row=>row.minpos!==0||row.maxpos!==row.count-1))throw invalid();
}

// All selectors use store identity, membership and revision at the read.
// The scheduled process is an internal trusted caller and never exposes the
// returned rows. Read only record metadata before any expensive field data.
export async function readAttendanceContext(db,actor,storeId,current,{mode,section=null,person=null,id=null,start=null,end=null,currentDate=null}={}){
 const parts=current.storage?.attendanceOmittedParts??[];
 if(!parts.length)return [];
 requireCondition(['active','person','period','id'].includes(mode)&&(!section||attendanceRecordSections.includes(section))&&
  (mode!=='person'||validId(person)&&section)&&(mode!=='id'||validId(id)&&section)&&
  (mode!=='period'||isReportDate(start)&&isReportDate(end)&&start<=end&&(!person||validId(person)))&&
  (mode!=='active'||isReportDate(start)&&isReportDate(currentDate)),400,'attendance-query-invalid','勤怠の対象者・期間を確認してください。');
 const allowed=parts.filter(part=>!section||part.section===section).map(part=>part.section);
 if(!allowed.length)return [];
 const scopedRole=current.role;
 const access=actor?`SELECT s.id FROM np_stores s JOIN np_store_access m ON m.store_id=s.id AND m.uid=? AND m.role=?
 LEFT JOIN np_member_role_profiles p ON p.store_id=s.id AND p.uid=m.uid WHERE s.id=? AND s.revision=? AND p.profile_id IS NULL`:
 `SELECT id FROM np_stores WHERE id=? AND revision=?`;
 if(actor)requireCondition(['admin','manager','staff'].includes(scopedRole)&&!current.profileId,403,'forbidden','勤怠の閲覧権限がありません。');
 if(mode!=='active')requireCondition(actor&&scopedRole==='admin',403,'forbidden','対象別勤怠には店舗管理者権限が必要です。');
 const args=actor?[actor.uid,scopedRole,storeId,current.revision]:[storeId,current.revision];
 const placeholders=allowed.map(()=>'?').join(',');
 let rootQuery;
 if(mode==='active'){
  // Current date and previous two dates cover overnight intervals. Old
  // open/pending clock-ins are retained even if the store has been closed.
  // Use the narrow partial index for old unclosed staff, not a join over
  // each historical staff attendance payload.
  rootQuery=`SELECT h.section,h.entity_key,h.position,h.logical_bytes,h.cell_count FROM access a JOIN np_operation_entities h INDEXED BY np_operation_attendance_date ON h.store_id=a.id
    WHERE h.section IN (${placeholders}) AND h.business_date>=?
    UNION SELECT h.section,h.entity_key,h.position,h.logical_bytes,h.cell_count FROM access a JOIN np_operation_entities h INDEXED BY np_operation_attendance_date ON h.store_id=a.id
    WHERE h.section IN (${placeholders}) AND h.business_date=?
    UNION SELECT h.section,h.entity_key,h.position,h.logical_bytes,h.cell_count FROM access a JOIN np_operation_entities h INDEXED BY np_operation_attendance_status ON h.store_id=a.id
    WHERE h.section IN (${placeholders}) AND h.section='castAttendance' AND h.status IN ('open','pending')
    UNION SELECT h.section,h.entity_key,h.position,h.logical_bytes,h.cell_count FROM access a
    JOIN np_operation_cells c INDEXED BY np_operation_open_clock ON c.store_id=a.id AND c.section='@np-v5/object/["staffLabor","attendance"]' AND c.parent_ordinal=0 AND c.field_name='clockOutAt' AND c.value_kind='null'
    JOIN np_operation_entities h ON h.store_id=a.id AND h.section=c.section AND h.entity_key=c.entity_key
    WHERE h.section IN (${placeholders}) AND NOT EXISTS (SELECT 1 FROM np_operation_cells v WHERE v.store_id=c.store_id AND v.section=c.section AND v.entity_key=c.entity_key AND v.parent_ordinal=0 AND v.field_name='voidedAt')`;
  args.push(...allowed,start,...allowed,currentDate,...allowed,...allowed);
 }else{
  const criteria=[`h.section IN (${placeholders})`];args.push(...allowed);
  if(person){criteria.push('h.person_id=?');args.push(person);}
  if(id){criteria.push('h.record_id=?');args.push(id);}
  if(mode==='period'){criteria.push('h.business_date BETWEEN ? AND ?');args.push(start,end);}
  rootQuery=`SELECT h.section,h.entity_key,h.position,h.logical_bytes,h.cell_count FROM access a JOIN np_operation_entities h ON h.store_id=a.id WHERE ${criteria.join(' AND ')}`;
 }
 const limitBytes=mode==='period'?4*1024*1024:2*1024*1024,limitCells=mode==='period'?120000:60000,limitRows=mode==='period'?12000:5000;
 const rows=await readRows(db,`WITH access AS (${access}),roots AS (${rootQuery}),
 budget AS (SELECT COUNT(*) n,COALESCE(SUM(logical_bytes),0) b,COALESCE(SUM(cell_count),0) c FROM roots)
 SELECT 'meta' AS kind,json_array(n,b,c) AS payload FROM access a CROSS JOIN budget
 UNION ALL SELECT 'record',${relationalPayloadSql()} FROM access a CROSS JOIN roots r CROSS JOIN np_operation_entities h CROSS JOIN budget
 WHERE h.store_id=a.id AND h.section=r.section AND h.entity_key=r.entity_key AND budget.b<=${limitBytes} AND budget.c<=${limitCells} AND budget.n<=${limitRows}`,...args);
 const meta=rows.find(row=>row.kind==='meta');requireCondition(meta,409,'attendance-scope-stale','勤怠の保存版が更新されました。最新の内容で再取得してください。');
 const [n,b,c]=JSON.parse(meta.payload);
 requireCondition(n<=limitRows&&b<=limitBytes&&c<=limitCells,413,'attendance-scope-size','対象の勤怠記録が多すぎます。期間を短くしてください。');
 const result=rows.filter(row=>row.kind==='record').map(row=>{const [tag,root,cells]=JSON.parse(row.payload);if(tag!=='V8')throw invalid();return joinOperationalRecord(root,cells);}).sort((a,b)=>a[0].localeCompare(b[0])||a[1]-b[1]);
 if(result.length!==n||result.reduce((sum,row)=>sum+bytes(row.at(-1)),0)!==b||result.some(row=>!allowed.includes(row[0])||person&&row[6]!==person||id&&row[3]!==id||mode==='period'&&(row[5]<start||row[5]>end)))throw invalid();
 return result;
}
