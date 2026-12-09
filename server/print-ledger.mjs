import {ApiError,requireCondition} from './policy.mjs';
import {prepared,readRows} from './db-queries.mjs';
import {isReportDate} from '../docs/report-period.mjs';
import {isValidPrintDocument,printDeliveryStatus,printDocumentKinds,printDeliveryStatuses,printVersion} from '../docs/print-domain.mjs';
import {buildRelationTree} from './store-setting-nodes.mjs';

export const maxPrintLedgerBytes=128*1024*1024,printOmissionThreshold=512*1024;
export const printDocumentTable={name:'np_print_documents',columns:['document_id','ordinal','business_date','ticket_id','kind','version','issue_number','person_index','recorded_at','delivery_status','logical_bytes','node_count']};
export const printNodeTable={name:'np_print_document_nodes',columns:['document_id','node_id','parent_id','property_key','node_kind','value_text']};
export const printLedgerTables=[printDocumentTable,printNodeTable];
export const printLedgerBackupCondition="EXISTS(SELECT 1 FROM np_state_chunks marker WHERE marker.store_id=? AND marker.position=0 AND substr(marker.payload,1,19) IN ('NP-POS-SECTIONS-VI'||char(10),'NP-POS-SECTIONS-VJ'||char(10)))";
const bytes=x=>new TextEncoder().encode(x).byteLength,natural=x=>Number.isSafeInteger(x)&&x>=0,same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const fail=()=>new ApiError(503,'print-ledger-incomplete','印刷履歴の独立台帳を確認できません。元の記録は保持されています。');
const invalid=()=>new ApiError(422,'print-ledger-unavailable','印刷履歴を独立保存できません。元の記録は保持されています。');
const check=x=>{if(!x)throw fail();};
const valid=x=>{if(!x)throw invalid();};
const id=x=>typeof x==='string'&&x.length>0&&x.length<=128&&!/[\u0000-\u001f]/.test(x);
const makeEntry=(recordCount,recordBytes,nodeCount)=>({name:'printDocuments',external:'print-ledger',count:0,reversed:false,recordCount,recordBytes,nodeCount,bytes:recordBytes+Math.max(0,recordCount-1)+2});
export function validPrintEntry(e){return e?.name==='printDocuments'&&e.external==='print-ledger'&&e.count===0&&e.reversed===false&&[e.recordCount,e.recordBytes,e.nodeCount].every(natural)&&(e.recordCount===0)===(e.recordBytes===0)&&e.nodeCount>=e.recordCount&&e.bytes===makeEntry(e.recordCount,e.recordBytes,e.nodeCount).bytes&&e.bytes<=maxPrintLedgerBytes;}
export function printEntryFromManifest(manifest){
 if(typeof manifest!=='string'||!['NP-POS-SECTIONS-VI\n','NP-POS-SECTIONS-VJ\n'].some(prefix=>manifest.startsWith(prefix)))return null;
 let found;try{found=JSON.parse(manifest.slice(19)).entries.filter(e=>e.external==='print-ledger');}catch{throw fail();}
 check(found.length<=1&&(!found.length||validPrintEntry(found[0])));return found[0]??null;
}
const rootOf=(record,ordinal,nodeCount)=>[record.id,ordinal,record.date,record.ticketId,record.kind,record.version,record.number,record.individual?.personIndex??-1,record.at,printDeliveryStatus(record),bytes(JSON.stringify(record)),nodeCount];
function encodeRecord(value,ordinal){
 valid(isValidPrintDocument(value)&&natural(ordinal));const nodes=[];
 function visit(node,parent,key,depth){
  valid(depth<=60&&nodes.length<12000);
  const i=nodes.length,kind=node===null?'null':Array.isArray(node)?'array':typeof node==='object'?'object':typeof node==='string'?'text':typeof node==='number'?(Number.isInteger(node)&&!/e/i.test(JSON.stringify(node))?'integer':'real'):typeof node==='boolean'?String(node):null;
  valid(kind===null?false:typeof node!=='number'||Number.isFinite(node));
  nodes.push([value.id,i,parent,key,kind,['null','object','array'].includes(kind)?null:kind==='text'?node:JSON.stringify(node)]);
  if(kind==='object')for(const [k,v] of Object.entries(node))visit(v,i,k,depth+1);
  if(kind==='array')for(const [n,v] of node.entries())visit(v,i,String(n),depth+1);
 }
 visit(value,null,null,0);const root=rootOf(value,ordinal,nodes.length);valid(root[10]<=160000);return {root,nodes,value};
}
function decodeRow(row){
 try{
  const [root,nodes]=JSON.parse(row.payload);
  check(Array.isArray(root)&&root.length===printDocumentTable.columns.length&&Array.isArray(nodes)&&nodes.length===root[11]&&nodes.every(n=>n[0]===root[0]));
  const value=buildRelationTree(nodes.map(n=>[n[0],0,...n.slice(1)]),'object');
  check(isValidPrintDocument(value)&&same(root,rootOf(value,root[1],nodes.length)));return {root,nodes,value};
 }catch(e){if(e?.code==='print-ledger-incomplete')throw e;throw fail();}
}
function entryOf(rows){return makeEntry(rows.length,rows.reduce((n,r)=>n+r.root[10],0),rows.reduce((n,r)=>n+r.root[11],0));}
export function decodePrintLedger(entry,rows,{omit=false}={}){
 check(validPrintEntry(entry)&&Array.isArray(rows));
 if(omit){check(!rows.length);return [];}
 const data=rows.map(decodeRow).sort((a,b)=>a.root[1]-b.root[1]);
 check(data.every((r,i)=>r.root[1]===i)&&same(entryOf(data),entry));try{enforceSequence(data);}catch{throw fail();}return data;
}
function enforceSequence(rows){
 const seen=new Set(),counts=new Map();
 for(const row of rows){const r=row.root,key=JSON.stringify([r[2],r[3],r[4],r[5],r[7]]);valid(!seen.has(r[0])&&r[6]===(counts.get(key)??0)+1);seen.add(r[0]);counts.set(key,r[6]);}
}
export function encodePrintLedger(value,previous,{promote=false,mutation=null}={}){
 valid(Array.isArray(value));
 const old=previous?.printLoadedRows??[],oldEntry=previous?.printEntry;
 if(promote){
  // The V17 source has one complete JSON row per ordinary document. Verify
  // the exact source before doing the SQL-only atomic data conversion.
  const pieces=previous.fields.get('printDocuments')??[];
  valid(value.length?pieces.length===value.length&&pieces.every((p,i)=>p===JSON.stringify(value[i])):pieces.length===1&&pieces[0]==='[]');
  const roots=value.map((v,i)=>({root:encodeRecord(v,i).root}));enforceSequence(roots);const entry=entryOf(roots);valid(validPrintEntry(entry));
  return {entry,changes:[],convert:true};
 }
 if(previous?.printOmitted){
  valid(oldEntry&&validPrintEntry(oldEntry)&&old.length<=1);
  const prior=old[0],issue=mutation?.type==='issuePrintDocument',update=mutation?.type==='recordPrintResult';
  valid(value.length===old.length+(issue?1:0));
  const changes=[];
  if(prior){const next=encodeRecord(value[0],prior.root[1]);valid(next.root[0]===prior.root[0]);
   if(!same(next.value,prior.value)){valid(update&&mutation.documentId===next.root[0]);changes.push({before:prior,after:next});}
  }
  if(issue){const next=encodeRecord(value.at(-1),oldEntry.recordCount);valid((prior?.value.number??0)+1===next.value.number&&(!prior||same(prior.root.slice(2,6),next.root.slice(2,6))&&prior.root[7]===next.root[7]));changes.push({before:null,after:next});}
  const entry=makeEntry(oldEntry.recordCount+(issue?1:0),oldEntry.recordBytes+changes.reduce((n,c)=>n+c.after.root[10]-(c.before?.root[10]??0),0),oldEntry.nodeCount+changes.reduce((n,c)=>n+c.after.root[11]-(c.before?.root[11]??0),0));
  valid(validPrintEntry(entry));return {entry,changes,omitted:true};
 }
 const rows=value.map(encodeRecord);enforceSequence(rows);
 valid(!oldEntry||old.length===oldEntry.recordCount&&rows.length>=old.length&&old.every((r,i)=>r.root[0]===rows[i].root[0]));
 const changes=rows.flatMap((after,i)=>old[i]&&same(old[i].value,after.value)?[]:[{before:old[i]??null,after}]);
 const entry=entryOf(rows);valid(validPrintEntry(entry));return {entry,changes,rows};
}
const payloadSql=(alias='h')=>`json_array(json_array(${printDocumentTable.columns.map(c=>alias+'.'+c).join(',')}),json(COALESCE((SELECT json_group_array(json_array(document_id,node_id,parent_id,property_key,node_kind,value_text)) FROM (SELECT * FROM np_print_document_nodes n WHERE n.store_id=${alias}.store_id AND n.document_id=${alias}.document_id ORDER BY node_id)),'[]')))`;
const access=actor=>actor?`SELECT s.id FROM np_stores s JOIN np_store_access m ON m.store_id=s.id AND m.uid=? AND m.role=? LEFT JOIN np_member_role_profiles p ON p.store_id=s.id AND p.uid=m.uid WHERE s.id=? AND s.revision=? AND p.profile_id IS ?`:'SELECT id FROM np_stores WHERE id=? AND revision=?';
const accessArgs=(actor,storeId,current)=>actor?[actor.uid,current.role,storeId,current.revision,current.profileId??null]:[storeId,current.revision];
const coverageSql=alias=>`(SELECT json_array(COUNT(*),COALESCE(SUM(logical_bytes),0),COALESCE(SUM(node_count),0),MIN(ordinal),MAX(ordinal)) FROM np_print_documents h WHERE h.store_id=${alias}.id)`;
const verifyCoverage=(entry,raw)=>check(same(JSON.parse(raw),[entry.recordCount,entry.recordBytes,entry.nodeCount,entry.recordCount?0:null,entry.recordCount?entry.recordCount-1:null]));
export async function readPrintRows(db,actor,storeId,current,entry,{omit=false}={}){
 const rows=await readRows(db,`WITH access AS (${access(actor)}) SELECT 'meta' kind,${coverageSql('a')} payload FROM access a${omit?'':` UNION ALL SELECT 'record',${payloadSql()} FROM access a JOIN np_print_documents h ON h.store_id=a.id`}`,...accessArgs(actor,storeId,current));
 const meta=rows.find(r=>r.kind==='meta');requireCondition(meta,409,'print-ledger-stale','印刷履歴の保存版が変更されました。');verifyCoverage(entry,meta.payload);return rows.filter(r=>r.kind==='record');
}
export function printSqliteRows(sqlite,storeId){return sqlite.prepare(`SELECT ${payloadSql()} payload FROM np_print_documents h WHERE store_id=? ORDER BY ordinal`).all(storeId);}
function putRows(db,storeId,table,rows,keys,condition,args){
 const out=[];let pending=[],size=2;const flush=()=>{if(pending.length){out.push(prepared(db,`INSERT INTO ${table.name}(store_id,${table.columns.join(',')}) SELECT ?,${table.columns.map((_,i)=>`json_extract(value,'$[${i}]')`).join(',')} FROM json_each(?) WHERE ${condition}${keys?' ON CONFLICT(store_id,'+keys.join(',')+') DO UPDATE SET '+table.columns.filter(c=>!keys.includes(c)).map(c=>c+'=excluded.'+c).join(','):''}`,storeId,JSON.stringify(pending),...args));pending=[];size=2;}};
 for(const row of rows){const n=bytes(JSON.stringify(row))+1;valid(n<180000);if(pending.length&&(pending.length>=300||size+n>180000))flush();pending.push(row);size+=n;}flush();return out;
}
export function writePrintRows(db,storeId,storage,condition,args){
 if(!storage.printLedgerMode||!storage.printEntry)return [];
 if(storage.printConvert){
  const source="h.store_id=? AND h.section='printDocuments' AND h.payload<>'[]' AND "+condition;
  return [
   prepared(db,`INSERT INTO np_print_documents(store_id,${printDocumentTable.columns.join(',')})
   SELECT h.store_id,json_extract(h.payload,'$.id'),h.position,json_extract(h.payload,'$.date'),json_extract(h.payload,'$.ticketId'),json_extract(h.payload,'$.kind'),json_extract(h.payload,'$.version'),json_extract(h.payload,'$.number'),COALESCE(json_extract(h.payload,'$.individual.personIndex'),-1),json_extract(h.payload,'$.at'),CASE WHEN json_type(h.payload,'$.delivery') IS NULL THEN 'legacy' ELSE COALESCE(json_extract(h.payload,'$.delivery.events[#-1].status'),'pending') END,length(CAST(h.payload AS BLOB)),(SELECT COUNT(*) FROM json_tree(h.payload))
   FROM np_state_sections h WHERE ${source}`,storeId,...args),
   prepared(db,`INSERT INTO np_print_document_nodes(store_id,${printNodeTable.columns.join(',')}) SELECT h.store_id,json_extract(h.payload,'$.id'),j.id,j.parent,CAST(j.key AS TEXT),j.type,CASE WHEN j.type IN('object','array','null') THEN NULL WHEN j.type='text' THEN j.atom ELSE h.payload -> j.fullkey END
    FROM np_state_sections h CROSS JOIN json_tree(h.payload) j WHERE ${source}`,storeId,...args)
  ];
 }
 const changes=storage.printChanges??[],out=[];
 for(const {before} of changes)if(before)out.push(prepared(db,`DELETE FROM np_print_document_nodes WHERE store_id=? AND document_id=? AND ${condition}`,storeId,before.root[0],...args));
 return [...out,...putRows(db,storeId,printDocumentTable,changes.map(c=>c.after.root),['document_id'],condition,args),...putRows(db,storeId,printNodeTable,changes.flatMap(c=>c.after.nodes),null,condition,args)];
}
async function selectOne(db,actor,storeId,current,where,params,first=false){
 const rows=await readRows(db,`WITH access AS (${access(actor)}) SELECT 'meta' kind,NULL payload FROM access UNION ALL SELECT 'record',payload FROM (SELECT ${payloadSql()} payload FROM access a JOIN np_print_documents h ON h.store_id=a.id WHERE ${where} ORDER BY h.issue_number ${first?'ASC':'DESC'} LIMIT 1)`,...accessArgs(actor,storeId,current),...params);
 requireCondition(rows.some(r=>r.kind==='meta'),409,'print-ledger-stale','印刷履歴の保存版が変更されました。');
 const found=rows.find(r=>r.kind==='record');return found?decodeRow(found):null;
}
export async function preparePrintCommand(db,actor,storeId,current,command){
 if(!current.storage?.printOmitted)return;
 let record=null;
 if(command.type==='issuePrintDocument'){
  const ticket=current.state.tickets.find(t=>t.id===command.ticketId);
  if(ticket&&Object.hasOwn(printDocumentKinds,command.kind))record=await readPrintLatest(db,actor,storeId,current,{date:command.date,ticketId:command.ticketId,kind:command.kind,version:printVersion(ticket,command.kind),personIndex:command.personIndex??-1});
 }else if(command.type==='recordPrintResult')record=await selectOne(db,actor,storeId,current,'h.document_id=? AND h.business_date=?',[command.documentId,command.date]);
 current.storage.printLoadedRows=record?[record]:[];current.state={...current.state,printDocuments:record?[record.value]:[]};
}
export function readPrintLatest(db,actor,storeId,current,{date,ticketId,kind,version,personIndex=-1},first=false){
 requireCondition(isReportDate(date)&&id(ticketId)&&Object.hasOwn(printDocumentKinds,kind)&&typeof version==='string'&&/^(draft|settled|legacy):[0-9]+$/.test(version)&&Number.isInteger(personIndex)&&personIndex>=-1&&personIndex<10,400,'print-query','印刷対象を確認してください。');
 return selectOne(db,actor,storeId,current,'h.business_date=? AND h.ticket_id=? AND h.kind=? AND h.version=? AND h.person_index=?',[date,ticketId,kind,version,personIndex],first);
}
export async function readPrintPage(db,actor,storeId,current,{date,status='all',after=0,limit=30}){
 requireCondition(isReportDate(date)&&(status==='all'||Object.hasOwn(printDeliveryStatuses,status))&&natural(after)&&natural(limit)&&limit>0&&limit<=30,400,'print-query','印刷履歴の検索条件を確認してください。');
 const filter="h.business_date=?"+(status==='all'?'':' AND h.delivery_status=?'),params=[date,...(status==='all'?[]:[status])];
 const rows=await readRows(db,`WITH access AS (${access(actor)}), candidates AS (SELECT h.document_id,h.logical_bytes,h.recorded_at,h.issue_number FROM access a JOIN np_print_documents h ON h.store_id=a.id WHERE ${filter} ORDER BY h.recorded_at DESC,h.issue_number DESC,h.document_id DESC LIMIT ? OFFSET ?),
 page AS(SELECT document_id,SUM(logical_bytes) OVER (ORDER BY recorded_at DESC,issue_number DESC,document_id DESC ROWS UNBOUNDED PRECEDING) running FROM candidates)
 SELECT 'meta' kind,json_array((SELECT COUNT(*) FROM np_print_documents h WHERE h.store_id=a.id AND ${filter})) payload FROM access a
 UNION ALL SELECT 'record',${payloadSql()} FROM access a JOIN page p JOIN np_print_documents h ON h.store_id=a.id AND h.document_id=p.document_id WHERE p.running<=512000 ORDER BY kind`,...accessArgs(actor,storeId,current),...params,limit,after,...params);
 const meta=rows.find(r=>r.kind==='meta');requireCondition(meta,409,'print-ledger-stale','印刷履歴の保存版が変更されました。');
 const [total]=JSON.parse(meta.payload),records=rows.filter(r=>r.kind==='record').map(decodeRow).map(r=>r.value).sort((a,b)=>b.at-a.at||b.number-a.number||b.id.localeCompare(a.id));
 check(natural(total)&&records.length<=limit&&(records.length||after>=total));return {records,total,nextAfter:after+records.length<total?after+records.length:null};
}
