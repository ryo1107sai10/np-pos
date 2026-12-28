import {isRelationalManifest,relationalManifestPrefix,joinOperationalRecord,splitOperationalRecord,writeRelationalRecords} from './operational-relations.mjs';
import {ApiError,requireCondition} from './policy.mjs';
import {prepared,readRows} from './db-queries.mjs';
import {isReportDate} from '../docs/report-period.mjs';
import {isValidCashMovement} from '../docs/cash-ledger.mjs';

export const operationalManifestPrefix='NP-POS-SECTIONS-V7\n';
export const isOperationalManifest=value=>typeof value==='string'&&(value.startsWith(operationalManifestPrefix)||isRelationalManifest(value));
export const maxCashLedgerBytes=128*1024*1024;
export const operationalKeysTable={name:'np_operational_ticket_keys',columns:['ticket_id']};
export const operationalTable={name:'np_operational_records',columns:['section','position','record_kind','record_id','parent_id','business_date','person_id','status','amount_yen','method','quantity','minutes','payload']};
export const cashTable={name:'np_cash_journal',columns:['position','movement_id','business_date','kind','amount_yen','category','voided_at','stock_purchase_id','settlement_refund_id','payload']};
export const operationalRowKind='operational-record',cashRowKind='cash-record';
const encoder=new TextEncoder(),bytes=value=>encoder.encode(value).byteLength;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const object=v=>v&&typeof v==='object'&&!Array.isArray(v);
const natural=v=>Number.isSafeInteger(v)&&v>=0;
const integer=v=>Number.isSafeInteger(v)?v:null;
const text=v=>typeof v==='string'&&v.length<=256?v:null;
const id=v=>typeof v==='string'&&v.length>0&&v.length<=256&&!/[\u0000-\u001f]/.test(v);
const invalid=()=>new ApiError(503,'operational-ledger-incomplete','個別業務台帳の保存内容が一致しません。管理者に連絡してください。');
const unsupported=()=>new ApiError(422,'operational-compaction-unavailable','個別業務台帳に変換できない記録があります。元データは保持されています。');
const cashFailure=()=>new ApiError(409,'cash-ledger-scope','入出金履歴の対象日・保存内容を確認してください。');
const payloadLimit=160000,batchLimit=180000;
const date=v=>isReportDate(v)?v:null;
const nestedSection=(section,prefix)=>{
 if(!section.startsWith(prefix))return null;
 try{const parts=JSON.parse(section.slice(prefix.length));return Array.isArray(parts)&&parts.length===2&&parts.every(id)?parts:null;}catch{return null;}
};

function operationalType(section,relational,refundRelations,cancellationRelations){
 if(cancellationRelations&&relational&&section==='cancelledSettlements')return {kind:'settlement-cancellation',parent:null};
 if(refundRelations&&section==='partialRefunds')return {kind:'partial-refund',parent:null};
 if(section==='tickets')return {kind:'ticket',parent:null};
 const child=nestedSection(section,'@np-v5/ticket/');
 if(child&&['lines','payments','deposits'].includes(child[1]))return {kind:{lines:'line',payments:'payment',deposits:'deposit'}[child[1]],parent:child[0]};
 if(relational&&child)return {kind:'ticket:'+child[1],parent:child[0],primitive:true};
 if(['attendances','castAttendance','shifts'].includes(section))return {kind:section==='shifts'?'shift':'cast-attendance',parent:null};
 if(relational&&['staffLabor','payroll','staffPayroll'].includes(section))return {kind:section+':meta',parent:null,envelope:true};
 const container=nestedSection(section,'@np-v5/object/');
 if(container&&['staffLabor','payroll','staffPayroll'].includes(container[0]))return {kind:container[0]+':'+container[1],parent:null};
 return null;
}

// Route actual records, not the empty-array sentinel. The V5 header envelope
// retains exact field order/descriptors while child lines/tenders have their
// own row and an indexed parent ticket identity.
export function operationalRecord(section,position,payload,relational=false,refundRelations=false,cancellationRelations=false){
 const route=operationalType(section,relational,refundRelations,cancellationRelations);
 if(!route||payload==='[]')return null;
 try{
  if(!natural(position)||typeof payload!=='string'||bytes(payload)>payloadLimit)throw unsupported();
  const envelope=route.kind==='ticket'||route.envelope, value=JSON.parse(envelope&&payload.startsWith('!')?payload.slice(1):payload);
  const entry=envelope&&payload.startsWith('!')?value[0]:value;
  if(!object(entry)&&!route.primitive||route.kind==='ticket'&&(!payload.startsWith('!')||!id(entry.id))||
    ['line','payment','deposit'].includes(route.kind)&&!id(route.parent)||
    route.kind==='partial-refund'&&(!id(entry.id)||!id(entry.ticketId)||!isReportDate(entry.refundDate)||!natural(entry.original?.settlement?.total)||!natural(entry.result?.settlement?.total)||entry.result.settlement.total>=entry.original.settlement.total))throw unsupported();
  if(!object(entry))return [section,position,route.kind,text(entry),route.parent,null,null,null,null,null,null,null,payload];
  if(route.kind==='partial-refund')return [section,position,route.kind,entry.id,null,entry.refundDate,null,null,
   entry.original.settlement.total-entry.result.settlement.total,text(entry.method),integer(entry.quantityChange?.refundQuantity),null,payload];
  if(route.kind==='settlement-cancellation'){
   if(!id(entry.id)||!id(entry.ticketId)||entry.receipt?.id!==entry.ticketId||!isReportDate(entry.date))throw unsupported();
   return [section,position,route.kind,entry.id,null,entry.date,null,text(entry.mode),integer(entry.receipt.settlement?.total),null,null,null,payload];
  }
  const recordId=text(entry.id)??(route.kind.endsWith(':records')&&id(entry.castId??entry.personId)&&typeof entry.month==='string'?(entry.castId??entry.personId)+':'+entry.month:null);
  return [section,position,route.kind,recordId,route.parent,date(entry.date??entry.businessDate??entry.effectiveDate??entry.paidDate??(typeof entry.month==='string'?entry.month+'-01':null)),
   text(entry.castId??entry.personId),text(entry.status),integer(route.kind==='line'?entry.price:entry.amount??entry.settlement?.total??entry.snapshot?.net),
   text(entry.method),integer(entry.quantity),integer(entry.minutes),payload];
 }catch(error){if(error instanceof ApiError)throw error;throw unsupported();}
}
const cancellationSection='cancelledSettlements';
const summaryKind='settlement-cancellation-summary';
const fragmentKind='settlement-cancellation-fragment';

function cancellationSummary(value){
 const receipt=value?.receipt;
 if(!id(value?.id)||!id(value.ticketId)||receipt?.id!==value.ticketId||!isReportDate(value.date))throw unsupported();
 const reason=typeof value.reason==='string'&&value.reason.length>512
  ?value.reason.slice(0,512).replace(/[\uD800-\uDBFF]$/,'')+'…':value.reason;
 return {
  id:value.id,ticketId:value.ticketId,ticketNumber:value.ticketNumber,date:value.date,at:value.at,
  mode:value.mode,reason,reopenedAt:value.reopenedAt,refundDate:value.refundDate,
  receipt:{id:receipt.id,settlementRevision:receipt.settlementRevision,settlement:{total:receipt.settlement?.total}},
 };
}

function summaryRow(value,position,parts,frames){
 const summary=cancellationSummary(value);
 const payload=JSON.stringify({...summary,parts,frames});
 const row=operationalRecord(cancellationSection,position,payload,true,false,true);
 row[2]=summaryKind;
 return row;
}

function fragmentRow(position,{id,part,text}){
 return [cancellationSection,position,fragmentKind,null,null,null,null,null,null,null,null,null,JSON.stringify({id,part,text})];
}

function encodeCancellationGroup(frames,start){
 const framed=frames[0].startsWith('~');
 const value=JSON.parse(frames.map(frame=>framed?frame.slice(1):frame).join(''));
 const parts=[];
 for(const [frameIndex,frame] of frames.entries()){
  let startAt=0;
  while(startAt<frame.length){
   let end=Math.min(startAt+16_000,frame.length);
   if(end<frame.length&&/[\uD800-\uDBFF]/.test(frame[end-1]))end--;
   parts.push(fragmentRow(start+frameIndex,{id:value.id,part:parts.length,text:frame.slice(startAt,end)}));
   startAt=end;
  }
 }
 return [summaryRow(value,start,parts.length,frames.length),...parts];
}

function cancellationRows(pieces,fragmented){
 if(!fragmented)return pieces.map((payload,position)=>cancellationRecord(cancellationSection,position,payload)).filter(Boolean);
 if(pieces.length===1&&pieces[0]==='[]')return [];
 const rows=[];
 for(let start=0;start<pieces.length;){
  const ordinary=cancellationRecord(cancellationSection,start,pieces[start]);
  if(ordinary){rows.push(ordinary);start++;continue;}
  let end=start+1;
  if(pieces[start].startsWith('~')){
   while(end<pieces.length&&pieces[end].startsWith('~'))end++;
   if(!pieces[end]?.startsWith('^'))throw unsupported();
   end++;
  }
  rows.push(...encodeCancellationGroup(pieces.slice(start,end),start));
  start=end;
 }
 return rows;
}

function unpackCancellationParts(summaries,fragments){
 const out=[];
 for(const [id,header] of summaries){
  const summary=JSON.parse(header.at(-1));
  const parts=(fragments.get(id)??[]).sort((a,b)=>a.part-b.part);
  if(parts.length!==summary.parts||parts.some((part,index)=>part.part!==index))throw invalid();
  fragments.delete(id);
  const frames=Array.from({length:summary.frames},()=>[]);
  let previousPosition=header[1];
  for(const part of parts){
   const frame=frames[part.position-header[1]];
   if(!frame||part.position<previousPosition)throw invalid();
   frame.push(part.text);
   previousPosition=part.position;
  }
  if(frames.some(frame=>!frame.length))throw invalid();
  const joined=frames.map(frame=>frame.join(''));
  if(joined.length>1&&(joined.slice(0,-1).some(frame=>!frame.startsWith('~'))||!joined.at(-1).startsWith('^')))throw invalid();
  const full=joined.map(frame=>joined.length>1?frame.slice(1):frame).join('');
  if(!same(summaryRow(JSON.parse(full),header[1],parts.length,frames.length),header))throw invalid();
  for(const [index,payload] of joined.entries())out.push({section:cancellationSection,position:header[1]+index,payload});
 }
 if(fragments.size)throw invalid();
 return out;
}

// The inline representation remains readable during migration. A compact
// record can be indexed directly and a large receipt is partitioned before
// entering the operational ledger.

function cancellationRecord(section,position,payload){
 if(payload==='[]'||!payload.startsWith('{')||bytes(payload)>payloadLimit)return null;
 try{
  const record=operationalRecord(section,position,payload,true,false,true);
  splitOperationalRecord(record);
  return record;
 }catch(error){
  if(['operational-compaction-unavailable','operational-relations-unavailable'].includes(error.code))return null;
  throw error;
 }
}
export function operationalRowsFromFields(fields,relational=false,refundRelations=false,cancellationRelations=false,cancellationFragments=false){
 const result=new Map();
 for(const [section,pieces] of fields){
  const route=operationalType(section,relational,refundRelations,cancellationRelations);
  if(!route)continue;
  if(route.kind==='settlement-cancellation'){
   const rows=cancellationRows(pieces,cancellationFragments);
   if(rows.length)result.set(section,rows);
   continue;
  }
  const rows=pieces.map((payload,position)=>operationalRecord(section,position,payload,relational,refundRelations));
  if(rows.every(row=>row===null))continue;
  if(rows.some(row=>row===null))throw unsupported();
  result.set(section,rows);
 }
 return result;
}
export function unpackOperationalRows(rows,relational=false,refundRelations=false,cancellationRelations=false,cancellationFragments=false){
 const result=[],summaries=new Map(),fragments=new Map();
 for(const row of rows){
  let data;try{data=JSON.parse(row.payload);if(data[0]==='V8')data=joinOperationalRecord(data[1],data[2]);}catch(error){if(error instanceof ApiError)throw error;throw invalid();}
  if(!Array.isArray(data)||data.length!==operationalTable.columns.length)throw invalid();
  if(cancellationFragments&&data[0]===cancellationSection&&[summaryKind,fragmentKind].includes(data[2])){
   try{
    const value=JSON.parse(data.at(-1));
    if(data[2]===summaryKind){
     if(!natural(value.parts)||value.parts<1||value.parts>16000||
        !natural(value.frames)||value.frames<1||value.frames>value.parts||summaries.has(value.id)||
        !same(summaryRow(value,data[1],value.parts,value.frames),data))throw invalid();
     summaries.set(value.id,data);
    }else{
     if(!id(value.id)||!natural(value.part)||!natural(data[1])||typeof value.text!=='string'||!value.text||
        value.text.length>16000||!same(fragmentRow(data[1],value),data))throw invalid();
     const list=fragments.get(value.id)??[];
     list.push({...value,position:data[1]});fragments.set(value.id,list);
    }
   }catch{throw invalid();}
   continue;
  }
  let expected;try{expected=operationalRecord(data[0],data[1],data.at(-1),relational,refundRelations,cancellationRelations);}catch{throw invalid();}
  if(!same(expected,data))throw invalid();
  result.push({section:data[0],position:data[1],payload:data.at(-1)});
 }
 try{return [...result,...unpackCancellationParts(summaries,fragments)];}catch{throw invalid();}
}
export function mergeOperationalFields(sectionRows,typedRows,expectedCount,relational=false,refundRelations=false,cancellationRelations=false,cancellationFragments=false){
 if(typedRows.length!==expectedCount)throw invalid();
 const decoded=unpackOperationalRows(typedRows,relational,refundRelations,cancellationRelations,cancellationFragments);
 // Base rows cannot masquerade as typed records; sentinels remain in the base.
 for(const row of sectionRows){let actual;try{actual=cancellationRelations&&row.section===cancellationSection
   ?(cancellationFragments&&row.payload!=='[]')||cancellationRecord(row.section,row.position,row.payload):operationalRecord(row.section,row.position,row.payload,relational,refundRelations);}catch{throw invalid();}if(actual)throw invalid();}
 return [...sectionRows,...decoded].sort((a,b)=>a.section.localeCompare(b.section)||a.position-b.position);
}

export function cashRecord(position,payload){
 try{
  const row=typeof payload==='string'?JSON.parse(payload):payload,json=typeof payload==='string'?payload:JSON.stringify(payload);
  if(!natural(position)||!isValidCashMovement(row)||!id(row.id)||!isReportDate(row.date)||bytes(json)>payloadLimit||JSON.stringify(row)!==json)throw unsupported();
  return [position,row.id,row.date,row.kind,row.amount,row.category??null,row.voidedAt??null,row.stockPurchaseId??null,row.settlementRefundId??null,json];
 }catch(error){if(error instanceof ApiError)throw error;throw unsupported();}
}
export function unpackCashRows(rows){
 return rows.map(row=>{
  let data,expected;try{data=JSON.parse(row.payload);expected=cashRecord(data[0],data.at(-1));}catch{throw invalid();}
  if(!same(expected,data))throw invalid();
  return data;
 }).sort((a,b)=>a[0]-b[0]);
}
function statsOf(rows){
 const stats=new Map(),ids=new Set();
 for(const row of rows){if(ids.has(row[1]))throw invalid();ids.add(row[1]);const old=stats.get(row[2])??[0,0];stats.set(row[2],[old[0]+1,old[1]+bytes(row.at(-1))]);}
 return [...stats].sort(([a],[b])=>a.localeCompare(b)).map(([date,[count,size]])=>[date,count,size]);
}
function cashBytes(stats,count){return 2+stats.reduce((sum,row)=>sum+row[2],0)+Math.max(0,count-1);}
export function validCashEntry(entry){
 if(entry?.name!=='cashMovements'||entry.external!=='cash-ledger'||entry.count!==0||entry.reversed!==false||!natural(entry.cashCount)||!natural(entry.bytes)||!Array.isArray(entry.dateStats))return false;
 let count=0,prior='';
 for(const row of entry.dateStats){if(!Array.isArray(row)||row.length!==3||!isReportDate(row[0])||row[0]<=prior||!natural(row[1])||row[1]<1||!natural(row[2])||row[2]<row[1])return false;prior=row[0];count+=row[1];}
 return count===entry.cashCount&&cashBytes(entry.dateStats,count)===entry.bytes&&entry.bytes<=maxCashLedgerBytes;
}
function makeCashEntry(count,dateStats){
 const entry={name:'cashMovements',external:'cash-ledger',count:0,reversed:false,bytes:cashBytes(dateStats,count),cashCount:count,dateStats};
 if(!validCashEntry(entry))throw new ApiError(413,'cash-ledger-size','入出金台帳の保存容量を超えています。元データは保持されています。');
 return entry;
}
export function encodeCashJournal(value,previousStorage,{businessDate,mutation=null}={}){
 if(!Array.isArray(value))throw unsupported();
 if(!previousStorage?.cashOmitted){
  const rows=value.map((row,i)=>cashRecord(i,row)),entry=makeCashEntry(rows.length,statsOf(rows));
  if(previousStorage?.cashNormalized){
   const previous=previousStorage.cashLoadedRows;
   if(!Array.isArray(previous)||rows.length<previous.length||!previous.every((row,i)=>row[1]===rows[i][1]&&row[2]===rows[i][2]))throw cashFailure();
  }
  return {entry,rows,changed:rows.filter((row,i)=>!same(row,previousStorage?.cashLoadedRows?.[i])),omitted:false};
 }
 const prior=previousStorage.cashEntry,loaded=previousStorage.cashLoadedRows;
 if(!validCashEntry(prior)||!Array.isArray(loaded)||value.length<loaded.length)throw cashFailure();
 const stats=new Map(prior.dateStats.map(([date,count,size])=>[date,[count,size]])),rows=[],changed=[],seen=new Set();
 for(const [i,valueRow] of value.entries()){
  const old=loaded[i],position=old?old[0]:prior.cashCount+i-loaded.length,row=cashRecord(position,valueRow);
  if(seen.has(row[1])||old&&(old[1]!==row[1]||old[2]!==row[2]))throw cashFailure();
  seen.add(row[1]);rows.push(row);
  if(old&&same(old,row))continue;
  if(old&&(!mutation||mutation.movementId!==row[1]||!['editCashMovement','voidCashMovement','editArchivedCashMovement','voidArchivedCashMovement'].includes(mutation.type)
      ||row[2]!== (mutation.archiveDate??businessDate)))throw cashFailure();
  if(!old&&row[2]!==businessDate)throw cashFailure();
  const current=stats.get(row[2])??[0,0];current[0]+=old?0:1;current[1]+=bytes(row.at(-1))-(old?bytes(old.at(-1)):0);
  stats.set(row[2],current);changed.push(row);
 }
 const nextCount=prior.cashCount+value.length-loaded.length,entry=makeCashEntry(nextCount,[...stats].sort(([a],[b])=>a.localeCompare(b)).map(([date,[count,size]])=>[date,count,size]));
 return {entry,rows,changed,omitted:true};
}
export function decodeCashJournal(entry,raw,{dates=null}={}){
 if(!validCashEntry(entry))throw invalid();
 const rows=unpackCashRows(raw);
 if(rows.some((row,i)=>row[0]>=entry.cashCount||i&&row[0]<=rows[i-1][0]))throw invalid();
 const expected=dates===null?entry.dateStats:entry.dateStats.filter(row=>dates.includes(row[0]));
 if(!same(statsOf(rows),expected)||dates===null&&(rows.length!==entry.cashCount||rows.some((row,i)=>row[0]!==i)))throw invalid();
 return {entry,rows,omitted:dates!==null,values:rows.map(row=>JSON.parse(row.at(-1)))};
}
export function cashCoverageSql(storeExpr){
 return `(SELECT json_array(COUNT(*),MIN(position),MAX(position)) FROM np_cash_journal WHERE store_id=${storeExpr})`;
}
export function verifyCashCoverage(storage,raw){
 let data;try{data=JSON.parse(raw);}catch{}
 const count=storage.cashCount;
 if(!same(data,[count,count?0:null,count?count-1:null]))throw invalid();
}
const v7MarkerSql=`EXISTS (SELECT 1 FROM np_state_chunks marker WHERE marker.store_id=a.id AND marker.position=0 AND substr(marker.payload,1,${operationalManifestPrefix.length})='NP-POS-SECTIONS-V7'||char(10))`;
const bothMarkers=expr=>`substr(${expr},1,${operationalManifestPrefix.length}) IN ('NP-POS-SECTIONS-V7'||char(10),'NP-POS-SECTIONS-V8'||char(10),'NP-POS-SECTIONS-V9'||char(10),'NP-POS-SECTIONS-VA'||char(10),'NP-POS-SECTIONS-VB'||char(10),'NP-POS-SECTIONS-VC'||char(10),'NP-POS-SECTIONS-VD'||char(10),'NP-POS-SECTIONS-VE'||char(10),'NP-POS-SECTIONS-VF'||char(10),'NP-POS-SECTIONS-VG'||char(10),'NP-POS-SECTIONS-VH'||char(10),'NP-POS-SECTIONS-VI'||char(10),'NP-POS-SECTIONS-VJ'||char(10))`;
const markerSql=`EXISTS (SELECT 1 FROM np_state_chunks marker WHERE marker.store_id=a.id AND marker.position=0 AND ${bothMarkers('marker.payload')})`;
export const operationalBackupCondition=`EXISTS (SELECT 1 FROM np_state_chunks marker WHERE marker.store_id=? AND marker.position=0 AND ${bothMarkers('marker.payload')})`;
export function operationalEntityReadSql(condition='1'){
 return `SELECT h.store_id,h.section,h.position,json_array(${operationalTable.columns.map(c=>'h.'+c).join(',')}) AS payload,'${operationalRowKind}' AS row_kind FROM access a JOIN np_operational_records h ON h.store_id=a.id AND (${condition}) WHERE ${v7MarkerSql}`;
}
export function cashEntityReadSql(condition='1',partial='0'){
 const dayPredicate="h.business_date=(SELECT json_extract(d.payload,'$.date') FROM np_state_sections d WHERE d.store_id=a.id AND d.section='day' AND d.position=0)";
 const filter=partial==='1'?' AND '+dayPredicate:partial==='0'?'':' AND (NOT ('+partial+') OR '+dayPredicate+')';
 return `SELECT h.store_id,NULL AS section,h.position,json_array(${cashTable.columns.map(c=>'h.'+c).join(',')}) AS payload,'${cashRowKind}' AS row_kind FROM access a JOIN np_cash_journal h ON h.store_id=a.id AND (${condition})${filter} WHERE ${markerSql}`;
}
export async function readCashRangeContext(db,actor,storeId,current,{start,end}){
 if(!current.storage?.cashOmitted)return null;
 const expected=current.storage.cashEntry.dateStats.filter(([d])=>d>=start&&d<=end);
 requireCondition(expected.reduce((n,row)=>n+row[1],0)<=12000&&expected.reduce((n,row)=>n+row[2],0)<=4*1024*1024,413,'cash-range-size','入出金の対象期間を短くしてください（元データは保持されています）。');
 const rows=await readRows(db,`WITH access AS (SELECT s.id FROM np_stores s JOIN np_store_access m ON m.store_id=s.id AND m.uid=? AND m.role=? WHERE s.id=? AND s.revision=?)
 SELECT json_array(${cashTable.columns.map(c=>'h.'+c).join(',')}) AS payload FROM access a JOIN np_cash_journal h ON h.store_id=a.id AND h.business_date BETWEEN ? AND ? ORDER BY h.position`,actor.uid,current.role,storeId,current.revision,start,end);
 return decodeCashJournal(current.storage.cashEntry,rows,{dates:expected.map(row=>row[0])});
}
function batchRows(db,storeId,table,rows,condition,args,keys){
 const result=[];let pending=[],size=2;
 const flush=()=>{if(!pending.length)return;result.push(prepared(db,`INSERT INTO ${table.name}(store_id,${table.columns.join(',')})
 SELECT ?,${table.columns.map((_,i)=>`json_extract(value,'$[${i}]')`).join(',')} FROM json_each(?) WHERE ${condition}
 ON CONFLICT(store_id,${keys.join(',')}) DO UPDATE SET ${table.columns.filter(k=>!keys.includes(k)).map(k=>k+'=excluded.'+k).join(',')}`,storeId,'['+pending.join(',')+']',...args));pending=[];size=2;};
 for(const row of rows){const value=JSON.stringify(row),length=bytes(value)+1;if(length>batchLimit-2)throw unsupported();if(pending.length&&(pending.length>=400||size+length>batchLimit))flush();pending.push(value);size+=length;}flush();return result;
}
export function writeOperationalRecords(db,storeId,storage,previous,condition,args){
 if(!storage.typedNormalized)return [];
 const before=previous?.typedFields??new Map(),after=storage.typedFields,statements=[],changed=[];
 const oldKeys=new Set(storage.nativeTickets?[]:(before.get('tickets')??[]).map(row=>row[3])),newKeys=new Set(storage.nativeTickets?[]:(after.get('tickets')??[]).map(row=>row[3]));
 const added=[...newKeys].filter(key=>!oldKeys.has(key)),removed=[...oldKeys].filter(key=>!newKeys.has(key));
 for(let i=0;i<added.length;i+=400)statements.push(prepared(db,`INSERT INTO np_operational_ticket_keys(store_id,ticket_id)
 SELECT ?,value FROM json_each(?) WHERE ${condition} ON CONFLICT DO NOTHING`,storeId,JSON.stringify(added.slice(i,i+400)),...args));
 if(storage.relationalNormalized){
  statements.push(...writeRelationalRecords(db,storeId,storage,previous,condition,args));
  if(!previous?.relationalNormalized)statements.push(prepared(db,`DELETE FROM np_operational_records WHERE store_id=? AND ${condition}`,storeId,...args));
 }else{
 for(const [section,rows] of after){const old=before.get(section)??[];for(const [i,row] of rows.entries())if(!same(row,old[i]))changed.push(row);
  if(rows.length<old.length)statements.push(prepared(db,`DELETE FROM np_operational_records WHERE store_id=? AND section=? AND position>=? AND ${condition}`,storeId,section,rows.length,...args));
 }
 for(const section of before.keys())if(!after.has(section))statements.push(prepared(db,`DELETE FROM np_operational_records WHERE store_id=? AND section=? AND ${condition}`,storeId,section,...args));
 statements.push(...batchRows(db,storeId,operationalTable,changed,condition,args,['section','position']));
 }
 for(let i=0;i<removed.length;i+=400)statements.push(prepared(db,`DELETE FROM np_operational_ticket_keys WHERE store_id=? AND ticket_id IN (SELECT value FROM json_each(?)) AND ${condition}`,storeId,JSON.stringify(removed.slice(i,i+400)),...args));
 if(storage.cashNormalized)statements.push(...batchRows(db,storeId,cashTable,storage.cashChangedRows??[],condition,args,['position']));
 return statements;
}
export function typedSqliteRows(sqlite,storeId,table){
 return sqlite.prepare(`SELECT ${table.columns.join(',')} FROM ${table.name} WHERE store_id=? ORDER BY ${table===operationalTable?'section,position':'position'}`).all(storeId).map(row=>({payload:JSON.stringify(table.columns.map(c=>row[c]))}));
}

export function validateOperationalKeys(sqlite,storeId,state){
 const expected=state.tickets.map(row=>row.id).sort(),actual=sqlite.prepare('SELECT ticket_id FROM np_operational_ticket_keys WHERE store_id=? ORDER BY ticket_id').all(storeId).map(row=>row.ticket_id).sort();
 if(!same(expected,actual))throw invalid();
}
