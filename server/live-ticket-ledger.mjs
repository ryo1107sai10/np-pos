import {mergedLegacyOrder} from './archive-line-extensions.mjs';
import {ApiError,requireCondition} from './policy.mjs';
import {readRows,prepared,resultRow} from './db-queries.mjs';
import {isReportDate} from '../docs/report-period.mjs';

export const nativeTicketManifestPrefix='NP-POS-SECTIONS-VB\n';
export const activeTicketManifestPrefix='NP-POS-SECTIONS-VC\n';
export const targetedTicketManifestPrefix='NP-POS-SECTIONS-VD\n';
export const profileRuleManifestPrefix='NP-POS-SECTIONS-VE\n';
export const targetedConfigRuleManifestPrefix='NP-POS-SECTIONS-VF\n';
export const masterIntegrityManifestPrefix='NP-POS-SECTIONS-VG\n';
export const deepRelationsManifestPrefix='NP-POS-SECTIONS-VH\n';
export const printLedgerManifestPrefix='NP-POS-SECTIONS-VI\n';
export const streamedArchiveManifestPrefix='NP-POS-SECTIONS-VJ\n';
export const isStreamedArchiveManifest=value=>typeof value==='string'&&value.startsWith(streamedArchiveManifestPrefix);
export const isPrintLedgerManifest=value=>typeof value==='string'&&(value.startsWith(printLedgerManifestPrefix)||isStreamedArchiveManifest(value));
export const isDeepRelationsManifest=value=>typeof value==='string'&&(value.startsWith(deepRelationsManifestPrefix)||isPrintLedgerManifest(value));
export const isMasterIntegrityManifest=value=>typeof value==='string'&&(value.startsWith(masterIntegrityManifestPrefix)||isDeepRelationsManifest(value));
export const isTargetedConfigRuleManifest=value=>typeof value==='string'&&(value.startsWith(targetedConfigRuleManifestPrefix)||isMasterIntegrityManifest(value));
export const isProfileRuleManifest=value=>typeof value==='string'&&(value.startsWith(profileRuleManifestPrefix)||isTargetedConfigRuleManifest(value));
export const isTargetedTicketManifest=value=>typeof value==='string'&&(value.startsWith(targetedTicketManifestPrefix)||isProfileRuleManifest(value));
export const isActiveTicketManifest=value=>typeof value==='string'&&(value.startsWith(activeTicketManifestPrefix)||isTargetedTicketManifest(value));
export const isNativeTicketManifest=value=>typeof value==='string'&&(value.startsWith(nativeTicketManifestPrefix)||isActiveTicketManifest(value));
export const maxNativeTicketBytes=128*1024*1024;
export const closedTicketOmissionThreshold=2*1024*1024;
export const activeTicketOmissionThreshold=2*1024*1024;
// A deliberately bounded active workspace. The closed cache and archive can
// be much larger; they are never resent to the floor for a subsequent opening.
export const maxActiveTicketBytes=24*1024*1024;
export const targetedTicketThreshold=4*1024*1024;
export const maxFocusedTicketBytes=4*1024*1024;
export const focusedTicketLimit=(deep,targeted=false)=>targeted?32*1024*1024:deep?16*1024*1024:maxFocusedTicketBytes;
export const liveVisitTable={name:'np_live_visits',columns:['ticket_id','ordinal','ticket_number','status','customer_id','guests','created_at','ends_at','settled_at','departed_at','discount_yen','settlement_total_yen','key_order','line_count','payment_count','deposit_count','field_count','logical_bytes'],key:['ticket_id']};
export const liveLineTable={name:'np_live_visit_lines',columns:['ticket_id','line_id','ordinal','menu_id','quantity','unit_price_yen','total_yen','cancelled_at','key_order','field_count','logical_bytes'],key:['ticket_id','line_id']};
export const liveTenderTable={name:'np_live_visit_tenders',columns:['ticket_id','tender_kind','record_key','ordinal','tender_id','method','amount_yen','card_fee_yen','key_order','field_count','logical_bytes'],key:['ticket_id','tender_kind','record_key']};
export const liveFieldTable={name:'np_live_visit_fields',columns:['ticket_id','record_kind','record_key','ordinal','parent_ordinal','field_name','value_kind','value_text'],key:['ticket_id','record_kind','record_key','ordinal']};
export const liveTicketTables=[liveVisitTable,liveLineTable,liveTenderTable,liveFieldTable];
const arrayFields=['lines','payments','deposits'],kinds=['ticket','line','payment','deposit'];
const specs={
 ticket:[['id','ticket_id','id'],['number','ticket_number','integer'],['status','status','string'],['customerId','customer_id','id'],['guests','guests','integer'],['createdAt','created_at','integer'],['endsAt','ends_at','integer'],['settledAt','settled_at','integer'],['departedAt','departed_at','integer'],['discount','discount_yen','integer']],
 line:[['id','line_id','id'],['menuId','menu_id','id'],['quantity','quantity','integer'],['price','unit_price_yen','integer'],['total','total_yen','integer'],['cancelledAt','cancelled_at','integer']],
 payment:[['id','tender_id','id'],['method','method','string'],['amount','amount_yen','integer'],['cardFee','card_fee_yen','integer']],
};
specs.deposit=specs.payment;
const tableFor=kind=>kind==='ticket'?liveVisitTable:kind==='line'?liveLineTable:liveTenderTable;
const enc=new TextEncoder(),bytes=x=>enc.encode(x).byteLength;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
// Engine commands clone the state, but the majority of visits do not change.
// Compare the exact JSON traversal without serializing unchanged large notes.
function exactValue(a,b){
 if(a===b)return true;
 if(a===null||b===null||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
 const ak=Object.keys(a),bk=Object.keys(b);
 return ak.length===bk.length&&ak.every((key,i)=>key===bk[i]&&exactValue(a[key],b[key]));
}
const natural=x=>Number.isSafeInteger(x)&&x>=0;
const validId=x=>typeof x==='string'&&x.length>0&&x.length<=256&&!/[\u0000-\u001f]/.test(x);
const fail=()=>new ApiError(503,'native-ticket-incomplete','営業伝票の専用台帳に欠損または不一致があります。元データは保持されています。');
const unsupported=()=>new ApiError(422,'native-ticket-unavailable','専用台帳に変換できない伝票項目があります。元データは保持されています。');
const scopeFail=()=>new ApiError(409,'native-ticket-scope','締め済み伝票を省略した状態ではこの操作を実行できません。');
const typeOk=(value,type)=>value===null||(type==='id'?validId(value):type==='integer'?Number.isSafeInteger(value):typeof value==='string'&&value.length<=256);
const maxFields=12000,maxEntityBytes=160000,batchLimit=180000;
function encodeTree(value){
 const rows=[];
 function visit(node,parent,field,depth){
  if(depth>60||rows.length>=maxFields)throw unsupported();
  const kind=node===null?'null':Array.isArray(node)?'array':typeof node;
  if(!['null','array','object','string','number','boolean'].includes(kind)||kind==='number'&&!Number.isFinite(node))throw unsupported();
  const text=kind==='string'?node:kind==='number'?JSON.stringify(node):kind==='boolean'?(node?'1':'0'):null;
  if(text!==null&&bytes(text)>maxEntityBytes)throw unsupported();
  const at=rows.length;rows.push([parent,field,kind,text]);
  if(kind==='object')for(const [key,v] of Object.entries(node))visit(v,at,key,depth+1);
  else if(kind==='array')for(const v of node)visit(v,at,null,depth+1);
 }
 visit(value,null,null,0);return rows;
}
function decodeTree(rows){
 if(!Array.isArray(rows)||!rows.length||rows.length>maxFields)throw fail();
 const nodes=[];
 for(const [i,row] of rows.entries()){
  if(!Array.isArray(row)||row.length!==4)throw fail();
  const [parent,field,kind,text]=row;
  if(i===0?(parent!==null||field!==null):(!natural(parent)||parent>=i))throw fail();
  let value;
  if(kind==='object'||kind==='array'||kind==='null'){
   if(text!==null)throw fail();value=kind==='object'?Object.create(null):kind==='array'?[]:null;
  }else if(kind==='string'){if(typeof text!=='string')throw fail();value=text;}
  else if(kind==='number'){if(typeof text!=='string')throw fail();value=JSON.parse(text);if(typeof value!=='number'||!Number.isFinite(value)||JSON.stringify(value)!==text)throw fail();}
  else if(kind==='boolean'&&['0','1'].includes(text))value=text==='1';
  else throw fail();
  nodes.push(value);
  if(i){
   const base=nodes[parent];
   if(Array.isArray(base)){if(field!==null)throw fail();base.push(value);}
   else if(object(base)){if(typeof field!=='string'||Object.hasOwn(base,field))throw fail();base[field]=value;}
   else throw fail();
  }
 }
 if(!object(nodes[0])||!same(encodeTree(nodes[0]),rows))throw fail();
 return nodes[0];
}
function tenderKey(value,ordinal){return validId(value.id)?'id:'+value.id:'pos:'+ordinal;}
const recordKey=(kind,value,ordinal)=>kind==='ticket'||kind==='line'?value.id:tenderKey(value,ordinal);
function encodeRecord(kind,ticketId,value,ordinal){
 if(!kinds.includes(kind)||!validId(ticketId)||!object(value)||!natural(ordinal))throw unsupported();
 if(kind==='ticket'&&(value.id!==ticketId||!Number.isSafeInteger(value.number)||typeof value.status!=='string')||kind==='line'&&!validId(value.id))throw unsupported();
 const table=tableFor(kind),fields=specs[kind],core=new Map(fields.map(([key,col,type])=>[key,{col,type}]));
 const order=Object.keys(value),extras=Object.create(null),raw={ticket_id:ticketId,ordinal};
 for(const [key,{col,type}] of core){
  const val=Object.hasOwn(value,key)?value[key]:null;if(!typeOk(val,type))throw unsupported();raw[col]=val;
 }
 for(const key of order)if(!core.has(key)&&!(kind==='ticket'&&arrayFields.includes(key)))extras[key]=value[key];
 const cells=encodeTree(extras);
 if(bytes(JSON.stringify([order,cells]))>900000)throw unsupported();
 raw.key_order=JSON.stringify(order);raw.field_count=cells.length;raw.logical_bytes=bytes(JSON.stringify(value));
 if(kind!=='ticket'&&raw.logical_bytes>maxEntityBytes)throw unsupported();
 if(kind==='ticket'){
  for(const field of arrayFields)if(Object.hasOwn(value,field)&&!Array.isArray(value[field]))throw unsupported();
  raw.line_count=value.lines?.length??0;raw.payment_count=value.payments?.length??0;raw.deposit_count=value.deposits?.length??0;
  raw.settlement_total_yen=value.settlement?.total??null;
  if(raw.settlement_total_yen!==null&&!Number.isSafeInteger(raw.settlement_total_yen))throw unsupported();
 }else if(kind!=='line'){raw.tender_kind=kind;raw.record_key=tenderKey(value,ordinal);}
 const tuple=table.columns.map(col=>raw[col]??null);
 const key=recordKey(kind,value,ordinal);
 if(!validId(key)&&!(kind==='payment'||kind==='deposit')||typeof key!=='string'||bytes(JSON.stringify(tuple))>batchLimit)throw unsupported();
 return {kind,ticketId,key,ordinal,tuple,cells};
}
function decodeRecord(kind,tuple,cells,skipExact=false){
 try{
  const table=tableFor(kind);if(!Array.isArray(tuple)||tuple.length!==table.columns.length)throw fail();
  const raw=Object.fromEntries(table.columns.map((col,i)=>[col,tuple[i]])),ticketId=raw.ticket_id,ordinal=raw.ordinal;
  if(!validId(ticketId)||!natural(ordinal)||cells.length!==raw.field_count)throw fail();
  const order=JSON.parse(raw.key_order);if(!Array.isArray(order)||new Set(order).size!==order.length||order.some(k=>typeof k!=='string'))throw fail();
  const spec=new Map(specs[kind].map(([key,col,type])=>[key,{col,type}])),extras=decodeTree(cells),value=Object.create(null);
  for(const key of order){
   if(spec.has(key)){const {col,type}=spec.get(key);if(!typeOk(raw[col],type))throw fail();value[key]=raw[col];}
   else if(kind==='ticket'&&arrayFields.includes(key))value[key]=[];
   else {if(!Object.hasOwn(extras,key))throw fail();value[key]=extras[key];}
  }
  if(Object.keys(extras).some(key=>!order.includes(key)||spec.has(key)||kind==='ticket'&&arrayFields.includes(key)))throw fail();
  const meta={kind,ticketId,key:recordKey(kind,value,ordinal),ordinal,tuple,cells,value,raw};
  if(kind!=='ticket'&&!skipExact){const check=encodeRecord(kind,ticketId,value,ordinal);if(!same(check.tuple,tuple)||!same(check.cells,cells))throw fail();}
  return meta;
 }catch(error){if(error?.code==='native-ticket-incomplete')throw error;throw fail();}
}
function encodeTicket(value,ordinal){
 const header=encodeRecord('ticket',value?.id,value,ordinal),records=[header],seen=new Set();
 for(const [field,kind] of [['lines','line'],['payments','payment'],['deposits','deposit']])
  for(const [position,child] of (value[field]??[]).entries()){
   const row=encodeRecord(kind,value.id,child,position),identity=kind+':'+row.key;
   if(seen.has(identity))throw unsupported();seen.add(identity);records.push(row);
  }
 return {id:value.id,ordinal,value,records,logicalBytes:header.tuple.at(-1)};
}
// Legacy extension fields are not used by pricing, inventory, commission,
// printing or receipt mutations. Carry their immutable native cells by
// reference only; no normal order rewrites them. A command trying to edit
// a projected old line fails closed and must use the full-record path.
function encodeProjectedTicket(value,ordinal,prior,streamedArchiveMode=false){
 const row=encodeTicket(value,ordinal);let delta=0;
 const priorLines=new Map(prior.records.filter(r=>r.projectedLegacy).map(r=>[r.key,r]));
 row.records=row.records.map(record=>{
  if(record.kind!=='line'||!priorLines.has(record.key))return record;
  const old=priorLines.get(record.key);priorLines.delete(record.key);
  const current=value.lines[record.ordinal];requireCondition(record.ordinal===old.ordinal,409,'native-ticket-projected-edit','旧追加情報がある明細の順序は変更できません。');
  delta+=old.omittedBytes;
  if(exactValue(current,old.value))return old;
  requireCondition(streamedArchiveMode,409,'native-ticket-projected-edit','旧追加情報がある注文明細は明細別に確認してください。元データは保持されています。');
  const [oldStart,oldStop]=old.legacyRange??[],count=oldStop-oldStart;
  const keyIndex=liveLineTable.columns.indexOf('key_order'),countIndex=liveLineTable.columns.indexOf('field_count'),order=mergedLegacyOrder(JSON.parse(old.tuple[keyIndex]),Object.keys(current));
  const successors=new Set(order.slice(order.indexOf('legacyExtension')+1));
  const after=record.cells.findIndex(([parent,field])=>parent===0&&successors.has(field)),insertAt=after<0?record.cells.length:after;
  requireCondition(natural(oldStart)&&natural(oldStop)&&count>0&&insertAt>=1&&record.cells.length+count<=maxFields,409,'native-ticket-projected-edit','明細の独立項目を確認してください。');
  const tuple=[...record.tuple];tuple[keyIndex]=JSON.stringify(order);tuple[countIndex]=record.cells.length+count;tuple[tuple.length-1]+=old.omittedBytes;
  requireCondition(tuple.at(-1)<=maxEntityBytes,413,'native-ticket-query-size','個別明細の保存上限を超えています。');
  const sparseCells=record.cells.map((cell,i)=>{const [parent,...tail]=cell;return [i<insertAt?i:i+count,parent===null?null:parent<insertAt?parent:parent+count,...tail];});
  return {...record,value:current,tuple,projectedLegacy:true,omittedBytes:old.omittedBytes,logicalFieldCount:record.cells.length+count,legacyRange:[insertAt,insertAt+count],oldLegacyRange:[oldStart,oldStop],sparseCells};
 });
 if(priorLines.size)throw scopeFail();
 row.logicalBytes+=delta;row.records[0].tuple[row.records[0].tuple.length-1]=row.logicalBytes;
 return {...row,projectedLegacy:delta>0,projectedBytes:row.logicalBytes-delta};
}
export const nativeActiveStatus=value=>['open','paid'].includes(value?.status);
const statsKeys=['ticketCount','recordBytes','lineCount','paymentCount','depositCount','fieldCount'];
export function nativeTicketStats(rows){
 const stats={ticketCount:rows.length,recordBytes:0,lineCount:0,paymentCount:0,depositCount:0,fieldCount:0};
 for(const row of rows){stats.recordBytes+=row.logicalBytes;for(const record of row.records){if(record.kind!=='ticket')stats[record.kind+'Count']++;stats.fieldCount+=record.logicalFieldCount??record.cells.length;}}
 return stats;
}
const statsBytes=stats=>stats.recordBytes+Math.max(0,stats.ticketCount-1)+2;
const validStats=stats=>stats&&statsKeys.every(k=>natural(stats[k]))&&(stats.ticketCount===0)===(stats.recordBytes===0)&&stats.fieldCount>=stats.ticketCount+stats.lineCount+stats.paymentCount+stats.depositCount&&(stats.ticketCount!==0||stats.lineCount+stats.paymentCount+stats.depositCount+stats.fieldCount===0);
const currentStats=entry=>Object.fromEntries(statsKeys.map(k=>[k,entry[k]]));
function entryFromStats(stats,day,active=null,targeted=false){
 const entry={name:'tickets',external:'live-ticket-ledger',count:0,reversed:false,bytes:statsBytes(stats),recordBytes:stats.recordBytes,ticketCount:stats.ticketCount,
  lineCount:stats.lineCount,paymentCount:stats.paymentCount,depositCount:stats.depositCount,fieldCount:stats.fieldCount,businessDate:day?.date,dayStatus:day?.status,...(active&&{active}),...(targeted&&{targeted:true})};
 if(!validNativeTicketEntry(entry))throw new ApiError(413,'native-ticket-size','営業伝票台帳の保存容量を超えています。元データは保持されています。');
 if(!targeted&&entry.dayStatus==='open'&&(active?statsBytes(active):entry.bytes)>maxActiveTicketBytes)throw new ApiError(413,'native-ticket-workspace-size','利用中の伝票が営業画面の取得上限を超えています。');
 return entry;
}
function makeEntry(rows,day,activeMode=false,targeted=false){return entryFromStats(nativeTicketStats(rows),day,activeMode?nativeTicketStats(rows.filter(row=>nativeActiveStatus(row.value))):null,targeted);}
export function validNativeTicketEntry(entry){
 return entry?.name==='tickets'&&entry.external==='live-ticket-ledger'&&entry.count===0&&entry.reversed===false&&
  validStats(entry)&&natural(entry.bytes)&&entry.bytes===statsBytes(entry)&&entry.bytes<=maxNativeTicketBytes&&isReportDate(entry.businessDate)&&['open','closed'].includes(entry.dayStatus)&&
  (entry.targeted===undefined||entry.targeted===true&&Boolean(entry.active))&&(entry.active===undefined||validStats(entry.active)&&statsKeys.every(k=>entry.active[k]<=entry[k])&&(entry.dayStatus!=='closed'||entry.active.ticketCount===0));
}
export const activeTicketBytes=entry=>entry?.active?statsBytes(entry.active):entry?.bytes;
export function nativeTicketEntryFromManifest(manifest){
 if(!isNativeTicketManifest(manifest))return null;
 let entries;try{entries=JSON.parse(manifest.slice(nativeTicketManifestPrefix.length)).entries.filter(entry=>entry.external==='live-ticket-ledger');}catch{throw fail();}
 if(entries.length!==1||!validNativeTicketEntry(entries[0])||Boolean(entries[0].active)!==isActiveTicketManifest(manifest)||Boolean(entries[0].targeted)!==isTargetedTicketManifest(manifest))throw fail();return entries[0];
}
export const nativeTicketOmissionSql=(metadata,marker)=>`CASE WHEN substr(${marker},1,${nativeTicketManifestPrefix.length}) IN ('NP-POS-SECTIONS-VB'||char(10),'NP-POS-SECTIONS-VC'||char(10),'NP-POS-SECTIONS-VD'||char(10),'NP-POS-SECTIONS-VE'||char(10),'NP-POS-SECTIONS-VF'||char(10),'NP-POS-SECTIONS-VG'||char(10),'NP-POS-SECTIONS-VH'||char(10),'NP-POS-SECTIONS-VI'||char(10),'NP-POS-SECTIONS-VJ'||char(10)) AND json_valid(${metadata}) THEN
 CASE WHEN EXISTS(SELECT 1 FROM json_each(${metadata},'$.entries') WHERE json_extract(value,'$.external')='live-ticket-ledger' AND json_extract(value,'$.dayStatus')='closed' AND json_extract(value,'$.bytes')>=${closedTicketOmissionThreshold}) THEN 1
 WHEN substr(${marker},1,${nativeTicketManifestPrefix.length}) IN ('NP-POS-SECTIONS-VD'||char(10),'NP-POS-SECTIONS-VE'||char(10),'NP-POS-SECTIONS-VF'||char(10),'NP-POS-SECTIONS-VG'||char(10),'NP-POS-SECTIONS-VH'||char(10),'NP-POS-SECTIONS-VI'||char(10),'NP-POS-SECTIONS-VJ'||char(10)) AND EXISTS(SELECT 1 FROM json_each(${metadata},'$.entries') WHERE json_extract(value,'$.external')='live-ticket-ledger' AND json_extract(value,'$.dayStatus')='open' AND json_extract(value,'$.active.recordBytes')+MAX(0,json_extract(value,'$.active.ticketCount')-1)+2>=${targetedTicketThreshold}) THEN 3
 WHEN substr(${marker},1,${nativeTicketManifestPrefix.length}) IN ('NP-POS-SECTIONS-VC'||char(10),'NP-POS-SECTIONS-VD'||char(10),'NP-POS-SECTIONS-VE'||char(10),'NP-POS-SECTIONS-VF'||char(10),'NP-POS-SECTIONS-VG'||char(10),'NP-POS-SECTIONS-VH'||char(10),'NP-POS-SECTIONS-VI'||char(10),'NP-POS-SECTIONS-VJ'||char(10)) AND EXISTS(SELECT 1 FROM json_each(${metadata},'$.entries') WHERE json_extract(value,'$.external')='live-ticket-ledger' AND json_extract(value,'$.dayStatus')='open' AND json_extract(value,'$.bytes')>=${activeTicketOmissionThreshold} AND json_extract(value,'$.ticketCount')>json_extract(value,'$.active.ticketCount')) THEN 2 ELSE 0 END ELSE 0 END`;
export const nativeTicketBackupCondition=`EXISTS (SELECT 1 FROM np_state_chunks marker WHERE marker.store_id=? AND marker.position=0 AND substr(marker.payload,1,${nativeTicketManifestPrefix.length}) IN ('NP-POS-SECTIONS-VB'||char(10),'NP-POS-SECTIONS-VC'||char(10),'NP-POS-SECTIONS-VD'||char(10),'NP-POS-SECTIONS-VE'||char(10),'NP-POS-SECTIONS-VF'||char(10),'NP-POS-SECTIONS-VG'||char(10),'NP-POS-SECTIONS-VH'||char(10),'NP-POS-SECTIONS-VI'||char(10),'NP-POS-SECTIONS-VJ'||char(10)))`;
const canOmit=entry=>entry?.dayStatus==='closed'&&entry.bytes>=closedTicketOmissionThreshold;
export function encodeNativeTickets(values,day,previous,{reset=false,activeMode=false,activate=false,targeted=false,activateTargeted=false,preserveClosedCache=false}={}){
 if(!Array.isArray(values))throw unsupported();
 if(previous?.ticketsOmitted){
  if((activate||activateTargeted||preserveClosedCache)&&!reset&&values.length===0&&day.status==='closed'&&day.date===previous.ticketEntry.businessDate){
   return {entry:entryFromStats(currentStats(previous.ticketEntry),day,nativeTicketStats([]),targeted),rows:[],changes:[],removed:[],reset:false,closedOmitted:true};
  }
  if(!reset||values.length||day.status!=='open'||day.date<=previous.ticketEntry.businessDate)throw scopeFail();
  return {entry:makeEntry([],day,activeMode,targeted),rows:[],changes:[],removed:[],reset:true};
 }
 if(reset)throw scopeFail();
 const scoped=previous?.activeTicketsOmitted===true;
 const targetPartial=previous?.targetedTicketsOmitted===true;
 const old=new Map((previous?.ticketRows??[]).map(row=>[row.id,row])),changes=[],removed=[];
 const priorRows=[...old.values()];
 let ordinal=previous?.ticketEntry?.ticketCount??0;
 const rows=values.map((value,index)=>{
  const prior=old.get(value?.id);
  const position=scoped?prior?.ordinal??ordinal++:index;
  return prior&&prior.ordinal===position&&exactValue(prior.value,value)?prior:prior?.projectedLegacy?encodeProjectedTicket(JSON.parse(JSON.stringify(value)),position,prior,previous?.streamedArchiveMode===true):encodeTicket(JSON.parse(JSON.stringify(value)),position);
 });
 if(new Set(rows.map(row=>row.id)).size!==rows.length)throw unsupported();
 for(const row of rows){const prior=old.get(row.id);old.delete(row.id);if(prior===row)continue;
  const before=new Map((prior?.records??[]).map(record=>[record.kind+':'+record.key,record]));
  for(const record of row.records){const key=record.kind+':'+record.key,existing=before.get(key);before.delete(key);if(!existing||!same(existing.tuple,record.tuple)||!same(existing.cells,record.cells))changes.push({before:existing??null,after:record});}
  for(const record of before.values())changes.push({before:record,after:null});
 }
 for(const row of old.values())removed.push(row.id);
 if(scoped){
  if(!activeMode||removed.length||day.date!==previous.ticketEntry.businessDate||!['open','closed'].includes(day.status)||day.status==='closed'&&rows.some(row=>nativeActiveStatus(row.value)))throw scopeFail();
  const prior=nativeTicketStats(priorRows),after=nativeTicketStats(rows),stats=Object.fromEntries(statsKeys.map(k=>[k,previous.ticketEntry[k]-prior[k]+after[k]]));
  const activeBefore=nativeTicketStats(priorRows.filter(row=>nativeActiveStatus(row.value))),activeAfter=nativeTicketStats(rows.filter(row=>nativeActiveStatus(row.value)));
  const active=targetPartial?Object.fromEntries(statsKeys.map(k=>[k,previous.ticketEntry.active[k]-activeBefore[k]+activeAfter[k]])):activeAfter;
  if(targetPartial&&day.status==='closed'&&active.ticketCount!==0)throw scopeFail();
  return {entry:entryFromStats(stats,day,active,targeted),rows,changes,removed,reset:false,activeOmitted:day.status==='open',targetedOmitted:targetPartial&&day.status==='open'};
 }
 return {entry:makeEntry(rows,day,activeMode,targeted),rows,changes,removed,reset:false};
}
export function decodeNativeTickets(entry,raw,{omitted=false,singleTicketId=null,activeOnly=false,targetedOmitted=false}={}){
 if(!validNativeTicketEntry(entry)||!Array.isArray(raw))throw fail();
 if(omitted){if(!canOmit(entry)||raw.length)throw fail();return [];}
 if(targetedOmitted){if(!entry.targeted||entry.dayStatus!=='open'||activeTicketBytes(entry)<targetedTicketThreshold||raw.length)throw fail();return [];}
 try{
  const parents=new Map(),children=[];
  for(const row of raw){const [tuple,cells]=JSON.parse(row.payload),record=decodeRecord(row.kind,tuple,cells);
   if(row.kind==='ticket'){if(parents.has(record.ticketId))throw fail();parents.set(record.ticketId,{header:record,children:[]});}
   else children.push(record);
  }
  for(const record of children){const parent=parents.get(record.ticketId);if(!parent)throw fail();parent.children.push(record);}
  const ordered=[...parents.values()].sort((a,b)=>a.header.ordinal-b.header.ordinal),sortedOrdinals=ordered.map(row=>row.header.ordinal);
  const rows=ordered.map(({header,children},i)=>{
   if(singleTicketId?header.ticketId!==singleTicketId:activeOnly?header.ordinal>=entry.ticketCount||i>0&&header.ordinal<=sortedOrdinals[i-1]:header.ordinal!==i)throw fail();
   const orderedChildren=[];
   for(const [field,kind,key] of [['lines','line','line_count'],['payments','payment','payment_count'],['deposits','deposit','deposit_count']]){
    const selected=children.filter(row=>row.kind===kind).sort((a,b)=>a.ordinal-b.ordinal);
    if(selected.length!==header.raw[key]||selected.some((row,index)=>row.ordinal!==index)||(!Object.hasOwn(header.value,field)&&selected.length))throw fail();
    if(Object.hasOwn(header.value,field))header.value[field]=selected.map(row=>row.value);
    orderedChildren.push(...selected);
   }
   // The children already passed decodeRecord's exact tuple and tree checks.
   // Re-encode the header once with the reconstructed children to verify its
   // counts and logical byte size without encoding every child a second time.
   const value=JSON.parse(JSON.stringify(header.value));
   const encodedHeader=encodeRecord('ticket',header.ticketId,value,header.ordinal);
   if(!same(encodedHeader.tuple,header.tuple)||!same(encodedHeader.cells,header.cells))throw fail();
   const identities=new Set(children.map(child=>child.kind+':'+child.key));
   if(identities.size!==children.length)throw fail();
   const records=[encodedHeader,...orderedChildren];
   return {id:header.ticketId,ordinal:header.ordinal,value,records,logicalBytes:encodedHeader.tuple.at(-1)};
  });
  if(singleTicketId?rows.length!==1:activeOnly?!entry.active||rows.some(row=>!nativeActiveStatus(row.value))||!same(nativeTicketStats(rows),entry.active):!same(makeEntry(rows,{date:entry.businessDate,status:entry.dayStatus},Boolean(entry.active),Boolean(entry.targeted)),entry))throw fail();
  return rows;
 }catch(error){if(error?.code==='native-ticket-incomplete')throw error;throw fail();}
}
const marker=alias=>`EXISTS(SELECT 1 FROM np_state_chunks c WHERE c.store_id=${alias}.id AND c.position=0 AND substr(c.payload,1,${nativeTicketManifestPrefix.length}) IN ('NP-POS-SECTIONS-VB'||char(10),'NP-POS-SECTIONS-VC'||char(10),'NP-POS-SECTIONS-VD'||char(10),'NP-POS-SECTIONS-VE'||char(10),'NP-POS-SECTIONS-VF'||char(10),'NP-POS-SECTIONS-VG'||char(10),'NP-POS-SECTIONS-VH'||char(10),'NP-POS-SECTIONS-VI'||char(10),'NP-POS-SECTIONS-VJ'||char(10)))`;
const accessSql=(actor,current)=>actor?`SELECT s.id FROM np_stores s JOIN np_store_access m ON m.store_id=s.id AND m.uid=? AND m.role=?
 LEFT JOIN np_member_role_profiles p ON p.store_id=s.id AND p.uid=m.uid WHERE s.id=? AND s.revision=? AND p.profile_id IS ?`:`SELECT id FROM np_stores WHERE id=? AND revision=?`;
const accessArgs=(actor,storeId,current)=>actor?[actor.uid,current.role,storeId,current.revision,current.profileId??null]:[storeId,current.revision];
function payloadSql(kind,alias='h'){
 const table=tableFor(kind),key=kind==='ticket'?'ticket_id':kind==='line'?'line_id':'record_key';
 return `json_array(json_array(${table.columns.map(c=>alias+'.'+c).join(',')}),json(COALESCE((SELECT json_group_array(json_array(parent_ordinal,field_name,value_kind,value_text)) FROM (SELECT parent_ordinal,field_name,value_kind,value_text FROM np_live_visit_fields f WHERE f.store_id=${alias}.store_id AND f.ticket_id=${alias}.ticket_id AND f.record_kind='${kind}' AND f.record_key=${alias}.${key} ORDER BY f.ordinal)), '[]')))`;
}
const kindFilter=(kind,alias='h')=>kind==='payment'||kind==='deposit'?` AND ${alias}.tender_kind='${kind}'`:'';
export function nativeTicketSqliteRows(sqlite,storeId){
 return kinds.flatMap(kind=>sqlite.prepare(`SELECT '${kind}' kind,${payloadSql(kind)} payload FROM ${tableFor(kind).name} h WHERE h.store_id=?${kindFilter(kind)}`).all(storeId));
}
const coverageColumns=[
 ['ticketCount','(SELECT COUNT(*) FROM np_live_visits h WHERE h.store_id=s.id)'],
 ['recordBytes','(SELECT COALESCE(SUM(logical_bytes),0) FROM np_live_visits h WHERE h.store_id=s.id)'],
 ['lineCount','(SELECT COUNT(*) FROM np_live_visit_lines h WHERE h.store_id=s.id)'],
 ['paymentCount',"(SELECT COUNT(*) FROM np_live_visit_tenders h WHERE h.store_id=s.id AND tender_kind='payment')"],
 ['depositCount',"(SELECT COUNT(*) FROM np_live_visit_tenders h WHERE h.store_id=s.id AND tender_kind='deposit')"],
 ['fieldCount','(SELECT COUNT(*) FROM np_live_visit_fields h WHERE h.store_id=s.id)'],
 ['keyCount','(SELECT COUNT(*) FROM np_operational_ticket_keys h WHERE h.store_id=s.id)'],
 ['missingKeys','(SELECT COUNT(*) FROM np_live_visits h WHERE h.store_id=s.id AND NOT EXISTS(SELECT 1 FROM np_operational_ticket_keys k WHERE k.store_id=s.id AND k.ticket_id=h.ticket_id))'],
];
function checkNativeTicketCoverage(counts,entry){
 const [tickets,recordBytes,lines,payments,deposits,fields,keys,missing]=counts;
 if(tickets!==entry.ticketCount||recordBytes!==entry.recordBytes||lines!==entry.lineCount||payments!==entry.paymentCount||
    deposits!==entry.depositCount||fields!==entry.fieldCount||keys!==entry.ticketCount||missing!==0)throw fail();
}
export async function verifyNativeTicketCoverage(db,storeId,revision,entry){
 const row=await resultRow(db,`SELECT ${coverageColumns.map(([key,sql])=>sql+' AS '+key).join(',')}
 FROM np_stores s WHERE s.id=? AND s.revision=?`,storeId,revision);
 requireCondition(row,409,'native-ticket-stale','営業伝票の保存版が更新されました。');
 checkNativeTicketCoverage(coverageColumns.map(([key])=>row[key]),entry);
}
export async function readNativeTicketRows(db,actor,storeId,current,entry,{activeOnly=false}={}){
 if(entry.dayStatus==='open'&&(activeOnly?activeTicketBytes(entry):entry.bytes)>maxActiveTicketBytes)throw new ApiError(413,'native-ticket-workspace-size','営業中の伝票が営業画面の取得上限を超えています。');
 const args=accessArgs(actor,storeId,current);
 const streams=kinds.map(kind=>activeOnly?
  `SELECT '${kind}' kind,${payloadSql(kind)} payload FROM target a CROSS JOIN ${tableFor(kind).name} h WHERE h.store_id=a.id AND h.ticket_id=a.ticket_id${kindFilter(kind)}`:
  `SELECT '${kind}' kind,${payloadSql(kind)} payload FROM access a CROSS JOIN ${tableFor(kind).name} h WHERE h.store_id=a.id${kindFilter(kind)}`);
 const rows=await readRows(db,`WITH access AS (${accessSql(actor,current)})${activeOnly?", target AS (SELECT a.id,h.ticket_id FROM access a JOIN np_live_visits h ON h.store_id=a.id AND h.status IN ('open','paid'))":""}
   SELECT 'meta' kind,json_array(${coverageColumns.map(([,sql])=>sql).join(',')}) payload FROM access s WHERE ${marker('s')}
   UNION ALL ${streams.join(' UNION ALL ')}`,...args);
 const meta=rows.find(row=>row.kind==='meta');
 requireCondition(meta,409,'native-ticket-stale','営業伝票の保存版または権限が更新されました。');
 checkNativeTicketCoverage(JSON.parse(meta.payload),entry);
 return rows.filter(row=>row.kind!=='meta');
}
// Verify that every omitted native ticket already exists in the independently
// committed closed day archive BEFORE a new opening discards the old cache.
export async function verifyClosedTicketCache(db,actor,storeId,current){
 const entry=current.storage?.ticketEntry;
 if(!current.storage?.ticketsOmitted||entry?.dayStatus!=='closed'||current.state.day.status!=='closed'||entry.businessDate!==current.state.day.date)throw scopeFail();
 await verifyNativeTicketCoverage(db,storeId,current.revision,entry);
 const row=await resultRow(db,`WITH access AS (${accessSql(actor,current)}),
 matched AS (SELECT h.ticket_id,h.status,h.line_count,h.payment_count,h.deposit_count,c.ordinal archiveOrdinal
 FROM access a JOIN np_live_visits h ON h.store_id=a.id JOIN np_closed_ledger_tickets c ON c.store_id=a.id AND c.business_date=? AND c.ticket_id=h.ticket_id AND c.ticket_number=h.ticket_number
 WHERE (h.status IN ('paid','departed','void') AND c.record_kind='visit' AND c.status=h.status AND c.total_yen IS h.settlement_total_yen AND c.line_count=h.line_count AND c.payment_count=h.payment_count AND c.deposit_count=h.deposit_count)
 OR (h.status='cancelled' AND c.record_kind='cancellation' AND c.line_count=h.line_count AND h.payment_count=0 AND h.deposit_count=0)),
 selected AS (SELECT ticket_id,MAX(archiveOrdinal) archiveOrdinal FROM matched GROUP BY ticket_id)
 SELECT (SELECT COUNT(*) FROM selected) matchedCount,
 (SELECT COUNT(*) FROM np_closed_ledger_days d WHERE d.store_id=a.id AND d.business_date=? AND d.snapshot_present=1) dayCount,
 (SELECT COUNT(*) FROM np_live_visit_lines h JOIN selected m ON m.ticket_id=h.ticket_id
 WHERE h.store_id=a.id AND NOT EXISTS(SELECT 1 FROM np_closed_ledger_lines c WHERE c.store_id=a.id AND c.business_date=? AND c.record_ordinal=m.archiveOrdinal AND c.ordinal=h.ordinal AND c.line_id=h.line_id AND c.menu_id IS h.menu_id AND c.quantity IS h.quantity AND c.unit_price_yen IS h.unit_price_yen AND c.total_yen IS h.total_yen AND c.cancelled_at IS h.cancelled_at)) missingLines,
 (SELECT COUNT(*) FROM np_live_visit_tenders h JOIN selected m ON m.ticket_id=h.ticket_id
 WHERE h.store_id=a.id AND NOT EXISTS(SELECT 1 FROM np_closed_ledger_tenders c WHERE c.store_id=a.id AND c.business_date=? AND c.record_ordinal=m.archiveOrdinal AND c.tender_kind=h.tender_kind AND c.ordinal=h.ordinal AND c.tender_id IS h.tender_id AND c.method IS h.method AND c.amount_yen IS h.amount_yen AND c.card_fee_yen IS h.card_fee_yen)) missingTenders
 FROM access a WHERE ${marker('a')}`,...accessArgs(actor,storeId,current),entry.businessDate,entry.businessDate,entry.businessDate,entry.businessDate);
 requireCondition(row?.matchedCount===entry.ticketCount&&row.dayCount===1&&row.missingLines===0&&row.missingTenders===0,409,'native-ticket-archive-incomplete','締め済み伝票と営業台帳が一致しません。開店を中止しました。');
}
function batchRows(db,storeId,table,rows,condition,args){
 let batch=[],size=2;const out=[];
 const flush=()=>{if(!batch.length)return;out.push(prepared(db,`INSERT INTO ${table.name}(store_id,${table.columns.join(',')}) SELECT ?,${table.columns.map((_,i)=>`json_extract(value,'$[${i}]')`).join(',')} FROM json_each(?) WHERE ${condition}
 ON CONFLICT(store_id,${table.key.join(',')}) DO UPDATE SET ${table.columns.filter(c=>!table.key.includes(c)).map(c=>c+'=excluded.'+c).join(',')}`,storeId,'['+batch.join(',')+']',...args));batch=[];size=2;};
 for(const row of rows){const json=JSON.stringify(row),n=bytes(json)+1;if(n>batchLimit-2)throw unsupported();if(batch.length&&(size+n>batchLimit||batch.length>=500))flush();batch.push(json);size+=n;}flush();return out;
}
function deletes(db,storeId,table,columns,keys,condition,args){
 const out=[];
 for(let i=0;i<keys.length;i+=300)out.push(prepared(db,`DELETE FROM ${table} WHERE store_id=? AND (${columns.join(',')}) IN (SELECT ${columns.map((_,n)=>`json_extract(value,'$[${n}]')`).join(',')} FROM json_each(?)) AND ${condition}`,storeId,JSON.stringify(keys.slice(i,i+300)),...args));
 return out;
}
const entityKey=record=>record.kind==='ticket'?[record.ticketId]:record.kind==='line'?[record.ticketId,record.key]:[record.ticketId,record.kind,record.key];
export function writeNativeTicketRows(db,storeId,storage,previous,condition,args){
 if(!storage.nativeTickets)return [];
 const {ticketChanges=[],ticketRemoved=[],ticketReset=false}=storage,out=[];
 if(ticketReset){
  out.push(prepared(db,`DELETE FROM np_live_visits WHERE store_id=? AND ${condition}`,storeId,...args));
  out.push(prepared(db,`DELETE FROM np_operational_ticket_keys WHERE store_id=? AND ${condition}`,storeId,...args));return out;
 }
 for(let i=0;i<ticketRemoved.length;i+=300){
  const payload=JSON.stringify(ticketRemoved.slice(i,i+300));
  out.push(prepared(db,`DELETE FROM np_live_visits WHERE store_id=? AND ticket_id IN(SELECT value FROM json_each(?)) AND ${condition}`,storeId,payload,...args));
  out.push(prepared(db,`DELETE FROM np_operational_ticket_keys WHERE store_id=? AND ticket_id IN(SELECT value FROM json_each(?)) AND ${condition}`,storeId,payload,...args));
 }
 const added=ticketChanges.filter(p=>p.after?.kind==='ticket'&&!p.before).map(p=>p.after.ticketId);
 for(let i=0;i<added.length;i+=300)out.push(prepared(db,`INSERT INTO np_operational_ticket_keys(store_id,ticket_id) SELECT ?,value FROM json_each(?) WHERE ${condition} ON CONFLICT DO NOTHING`,storeId,JSON.stringify(added.slice(i,i+300)),...args));
 const removed=ticketChanges.filter(p=>!p.after).map(p=>p.before);
 for(const table of [liveLineTable,liveTenderTable]){
  const rows=removed.filter(r=>tableFor(r.kind)===table).map(entityKey);
  out.push(...deletes(db,storeId,table.name,table.key,rows,condition,args));
 }
 // Move the preserved subtree out of the way inside the same guarded
 // transaction. Insert the known cells with the new gap, then put those
 // exact old values back into their relative ordinal positions.
 const preserved=ticketChanges.filter(p=>p.after?.sparseCells&&p.before?.projectedLegacy&&(!same(p.before.cells,p.after.cells)||!same(p.before.legacyRange,p.after.legacyRange)));
 const stageOffset=maxFields;
 for(const p of preserved){
  const r=p.after,[start,stop]=r.oldLegacyRange;
  out.push(prepared(db,`UPDATE np_live_visit_fields SET ordinal=ordinal+?,parent_ordinal=CASE WHEN parent_ordinal=0 THEN 0 ELSE parent_ordinal+? END WHERE store_id=? AND ticket_id=? AND record_kind='line' AND record_key=? AND ordinal>=? AND ordinal<? AND ${condition}`,stageOffset,stageOffset,storeId,r.ticketId,r.key,start,stop,...args));
  out.push(prepared(db,`DELETE FROM np_live_visit_fields WHERE store_id=? AND ticket_id=? AND record_kind='line' AND record_key=? AND ordinal<? AND ${condition}`,storeId,r.ticketId,r.key,stageOffset,...args));
 }
 const replaced=ticketChanges.filter(p=>p.before&&!preserved.includes(p)&&(!p.after||!same(p.before.cells,p.after.cells))).map(p=>[p.before.ticketId,p.before.kind,p.before.key]);
 out.push(...deletes(db,storeId,liveFieldTable.name,['ticket_id','record_kind','record_key'],replaced,condition,args));
 for(const table of [liveVisitTable,liveLineTable,liveTenderTable]){
  const rows=ticketChanges.filter(p=>p.after&&tableFor(p.after.kind)===table).map(p=>p.after.tuple);out.push(...batchRows(db,storeId,table,rows,condition,args));
 }
 const cells=ticketChanges.filter(p=>p.after&&(!p.before||!same(p.before.cells,p.after.cells)||preserved.includes(p))).flatMap(p=>preserved.includes(p)?p.after.sparseCells.map(cell=>[p.after.ticketId,p.after.kind,p.after.key,...cell]):p.after.cells.map((cell,i)=>[p.after.ticketId,p.after.kind,p.after.key,i,...cell]));
 out.push(...batchRows(db,storeId,liveFieldTable,cells,condition,args));
 for(const p of preserved){
  const r=p.after,[oldStart,oldStop]=r.oldLegacyRange,[start]=r.legacyRange,shift=start-oldStart-stageOffset;
  out.push(prepared(db,`UPDATE np_live_visit_fields SET ordinal=ordinal+?,parent_ordinal=CASE WHEN parent_ordinal=0 THEN 0 ELSE parent_ordinal+? END WHERE store_id=? AND ticket_id=? AND record_kind='line' AND record_key=? AND ordinal>=? AND ordinal<? AND ${condition}`,shift,shift,storeId,r.ticketId,r.key,stageOffset+oldStart,stageOffset+oldStop,...args));
 }
 return out;
}
// V17: a header lookup requires only typed header fields and child totals.
// The actual child payloads are retrieved by their existing paged endpoint.
async function readDeepTicketHeader(db,actor,storeId,current,id,after,revision){
 const totals=(table,filter='')=>`(SELECT json_array(COUNT(*),COALESCE(SUM(logical_bytes),0),MIN(ordinal),MAX(ordinal)) FROM ${table} x WHERE x.store_id=h.store_id AND x.ticket_id=h.ticket_id ${filter})`;
 const rows=await readRows(db,`WITH access AS (${accessSql(actor,current)})
 SELECT 'meta' kind,NULL payload FROM access a WHERE ${marker('a')}
 UNION ALL SELECT 'header',json_array(${payloadSql('ticket')},json_array(${totals('np_live_visit_lines')},${totals('np_live_visit_tenders',"AND x.tender_kind='payment'")},${totals('np_live_visit_tenders',"AND x.tender_kind='deposit'")}))
 FROM access a JOIN np_live_visits h ON h.store_id=a.id AND h.ticket_id=? AND h.ordinal>?`,...accessArgs(actor,storeId,current),id,after??-1);
 requireCondition(rows.some(row=>row.kind==='meta'),409,'native-ticket-stale','営業伝票の保存版または権限が更新されました。');
 const found=rows.filter(row=>row.kind==='header');if(!found.length)return {revision,kind:'ticket',rows:[],next:null};if(found.length!==1)throw fail();
 const [[tuple,cells],stats]=JSON.parse(found[0].payload),record=decodeRecord('ticket',tuple,cells),value=record.value,raw=record.raw;
 const expected=encodeRecord('ticket',id,value,record.ordinal);
 if(!same(expected.cells,cells)||!same(expected.tuple.slice(0,-5),tuple.slice(0,-5))||expected.tuple.at(-2)!==tuple.at(-2))throw fail();
 const descriptions=new Map(),header={...value};let logicalBytes=bytes(JSON.stringify(value));
 for(const [i,field] of arrayFields.entries()){
  const [count,childBytes,minimum,maximum]=stats[i],countName=['line_count','payment_count','deposit_count'][i];
  if(!natural(count)||!natural(childBytes)||count!==raw[countName]||minimum!==(count?0:null)||maximum!==(count?count-1:null)||count&&!Object.hasOwn(value,field))throw fail();
  const arrayBytes=childBytes+Math.max(0,count-1)+2;
  if(Object.hasOwn(value,field)){logicalBytes+=arrayBytes-2;descriptions.set(field,[field,count,Math.max(1,count),arrayBytes]);}
 }
 if(logicalBytes!==raw.logical_bytes)throw fail();
 const descriptors=[];
 for(const [key,v] of Object.entries(value))if(Array.isArray(v)){header[key]=null;descriptors.push(descriptions.get(key)??[key,v.length,Math.max(1,v.length),bytes(JSON.stringify(v))]);}
 return {revision,kind:'ticket',rows:[{cursor:record.ordinal,value:header,headerPayload:'!'+JSON.stringify([header,descriptors]),ticketId:id,ordinal:record.ordinal}],next:null};
}
// Direct, revision/role-fenced pages of headers or children. Parent and row
// identities are indexed; callers never need to reconstruct unrelated visits.
// Selecting one receipt's child records is the common paginated path. Native
// ordinals are already canonical and indexed; don't rank all the historical
// candidates again for every page. Verify coverage for just this parent as
// well as the manifest-level checks performed by the caller.
async function readNativeChildrenByOrdinal(db,actor,storeId,current,{kind,parent,after,limit,revision}){
 const table=tableFor(kind),keyColumn=kind==='line'?'line_id':'record_key';
 const countColumn={line:'line_count',payment:'payment_count',deposit:'deposit_count'}[kind];
 const rows=await readRows(db,`WITH access AS (${accessSql(actor,current)}),
 target AS (SELECT a.id,h.ticket_id,h.${countColumn} expected FROM access a JOIN np_live_visits h ON h.store_id=a.id AND h.ticket_id=?),
 coverage AS (SELECT COUNT(h.ordinal) n,COALESCE(MIN(h.ordinal),0) lo,COALESCE(MAX(h.ordinal),-1) hi,COUNT(DISTINCT h.ordinal) distinctCount
 FROM target a CROSS JOIN ${table.name} h WHERE h.store_id=a.id AND h.ticket_id=a.ticket_id${kindFilter(kind)}),
 candidates AS (SELECT h.ticket_id,h.${keyColumn} recordKey,h.logical_bytes,h.field_count,h.ordinal cursor
 FROM target a CROSS JOIN ${table.name} h WHERE h.store_id=a.id AND h.ticket_id=a.ticket_id${kindFilter(kind)} AND h.ordinal>? ORDER BY h.ordinal LIMIT ${limit}),
 page AS (SELECT *,SUM(logical_bytes) OVER(ORDER BY cursor) runningBytes,SUM(field_count) OVER(ORDER BY cursor) runningFields FROM candidates)
 SELECT 'meta' tag,NULL cursor,json_array(COALESCE((SELECT expected FROM target),0),c.n,c.lo,c.hi,c.distinctCount) payload FROM access a CROSS JOIN coverage c WHERE ${marker('a')}
 UNION ALL SELECT 'record',p.cursor,${payloadSql(kind)} FROM access a CROSS JOIN page p CROSS JOIN ${table.name} h
 WHERE h.store_id=a.id AND h.ticket_id=p.ticket_id AND h.${keyColumn}=p.recordKey${kindFilter(kind)} AND p.runningBytes<=524288 AND p.runningFields<=15000 ORDER BY cursor`,...accessArgs(actor,storeId,current),parent,after??-1);
 const meta=rows.find(row=>row.tag==='meta');requireCondition(meta,409,'native-ticket-stale','営業伝票の保存版または権限が更新されました。');
 const [total,count,lo,hi,distinctCount]=JSON.parse(meta.payload);
 if(!natural(total)||count!==total||distinctCount!==total||lo!==0||hi!==total-1)throw fail();
 let previous=after??-1;
 const selected=rows.filter(row=>row.tag==='record').map(row=>{
  const [tuple,cells]=JSON.parse(row.payload),record=decodeRecord(kind,tuple,cells);
  if(row.cursor!==previous+1||record.ordinal!==row.cursor||record.ticketId!==parent||row.cursor>=total)throw fail();
  previous=row.cursor;return {cursor:row.cursor,...record};
 });
 if(!selected.length&&total>(after??-1)+1)throw new ApiError(413,'native-ticket-query-size','対象の明細が取得上限を超えています。');
 return {revision,kind,rows:selected,next:selected.length&&selected.at(-1).cursor+1<total?selected.at(-1).cursor:null};
}

export async function readNativeTicketPage(db,actor,storeId,current,entry,{kind,id=null,parent=null,person=null,start=null,end=null,after=null,limit=20,revision}={}){
 requireCondition(kinds.includes(kind)&&current.role==='admin'&&!current.profileId&&revision===current.revision&&natural(revision)&&revision>0&&
  (id===null||validId(id))&&(parent===null||validId(parent))&&person===null&&start===null&&end===null&&(after===null||natural(after))&&natural(limit)&&limit>=1&&limit<=50&&
  (kind==='ticket'?id!==null&&parent===null:parent!==null||id!==null),400,'native-ticket-query','対象伝票ID・保存版を指定してください。');
 await verifyNativeTicketCoverage(db,storeId,revision,entry);
 if(kind==='ticket'){
  if(current.deepRelationsMode)return readDeepTicketHeader(db,actor,storeId,current,id,after,revision);
  const args=accessArgs(actor,storeId,current),streams=kinds.map(k=>`SELECT '${k}' kind,${payloadSql(k)} payload FROM target a CROSS JOIN ${tableFor(k).name} h WHERE h.store_id=a.id AND h.ticket_id=a.ticket_id${kindFilter(k)}`);
  const rows=await readRows(db,`WITH access AS (${accessSql(actor,current)}), selected AS (SELECT a.id,h.ticket_id,h.ordinal,h.logical_bytes FROM access a JOIN np_live_visits h ON h.store_id=a.id AND h.ticket_id=? AND h.ordinal>?),
   target AS (SELECT id,ticket_id FROM selected WHERE logical_bytes<=4194304)
   SELECT 'meta' kind,json_array((SELECT logical_bytes FROM selected)) payload FROM access a WHERE ${marker('a')} UNION ALL ${streams.join(' UNION ALL ')}`,...args,id,after??-1);
  requireCondition(rows.some(row=>row.kind==='meta'),409,'native-ticket-stale','営業伝票の保存版または権限が更新されました。');
  const [size]=JSON.parse(rows.find(row=>row.kind==='meta').payload);
  if(size===null)return {revision,kind,rows:[],next:null};
  requireCondition(size<=4194304,413,'native-ticket-query-size','伝票の詳細が大きいため注文明細・決済の個別閲覧を利用してください。');
  const [record]=decodeNativeTickets(entry,rows.filter(row=>row.kind!=='meta'),{singleTicketId:id});
  const header={...record.value},descriptors=[];
  for(const [key,value] of Object.entries(record.value))if(Array.isArray(value)){header[key]=null;descriptors.push([key,value.length,Math.max(1,value.length),bytes(JSON.stringify(value))]);}
  return {revision,kind,rows:[{cursor:record.ordinal,value:header,headerPayload:'!'+JSON.stringify([header,descriptors]),ticketId:id,ordinal:record.ordinal}],next:null};
 }
 if(parent!==null&&id===null)return readNativeChildrenByOrdinal(db,actor,storeId,current,{kind,parent,after,limit,revision});
 const table=tableFor(kind),clauses=[],args=accessArgs(actor,storeId,current);
 const keyColumn=kind==='line'?'line_id':'record_key';
 if(parent!==null){clauses.push('h.ticket_id=?');args.push(parent);}
 if(id!==null){clauses.push(kind==='line'?'h.line_id=?':'h.tender_id=?');args.push(id);}
 const rows=await readRows(db,`WITH access AS (${accessSql(actor,current)}),
 candidates AS (SELECT h.ticket_id,h.${keyColumn} recordKey,h.logical_bytes,h.field_count,ROW_NUMBER() OVER(ORDER BY h.ticket_id,h.ordinal,h.${keyColumn})-1 cursor
 FROM access a CROSS JOIN ${table.name} h WHERE h.store_id=a.id${kindFilter(kind)} AND ${clauses.join(' AND ')}),
 page AS (SELECT *,SUM(logical_bytes) OVER(ORDER BY cursor) runningBytes,SUM(field_count) OVER(ORDER BY cursor) runningFields FROM (SELECT * FROM candidates WHERE cursor>? ORDER BY cursor LIMIT ${limit}))
 SELECT 'meta' tag,NULL cursor,json_array((SELECT COUNT(*) FROM candidates)) payload FROM access a WHERE ${marker('a')}
 UNION ALL SELECT 'record',p.cursor,${payloadSql(kind)} FROM access a JOIN page p JOIN ${table.name} h ON h.store_id=a.id AND h.ticket_id=p.ticket_id AND h.${keyColumn}=p.recordKey${kindFilter(kind)} WHERE p.runningBytes<=524288 AND p.runningFields<=15000 ORDER BY cursor`,...args,after??-1);
 const meta=rows.find(row=>row.tag==='meta');requireCondition(meta,409,'native-ticket-stale','営業伝票の保存版または権限が更新されました。');
 const [total]=JSON.parse(meta.payload);if(!natural(total))throw fail();
 const selected=rows.filter(row=>row.tag==='record').map(row=>{const [tuple,cells]=JSON.parse(row.payload),record=decodeRecord(kind,tuple,cells);return {cursor:row.cursor,...record};});
 if(!selected.length&&total>(after??-1)+1)throw new ApiError(413,'native-ticket-query-size','対象の明細が取得上限を超えています。');
 return {revision,kind,rows:selected,next:selected.length&&selected.at(-1).cursor+1<total?selected.at(-1).cursor:null};
}

// A size-bounded list of the already completed receipts. It deliberately
// exposes only reference identifiers and frozen amounts, then the exact
// selected receipt or its child rows are available through the existing API.
export async function readCompletedTicketPage(db,actor,storeId,current,entry,{id=null,parent=null,person=null,start=null,end=null,after=null,limit=20,revision}={}){
 requireCondition(current.role==='admin'&&!current.profileId&&revision===current.revision&&natural(revision)&&revision>0&&[id,parent,person,start,end].every(x=>x===null)&&(after===null||natural(after))&&natural(limit)&&limit>=1&&limit<=50,400,'native-ticket-query','最新の保存番号と取得位置を指定してください。');
 await verifyNativeTicketCoverage(db,storeId,revision,entry);
 const rows=await readRows(db,`WITH access AS (${accessSql(actor,current)}),
 page AS (SELECT h.ordinal cursor,h.ticket_id,h.ticket_number,h.status,h.guests,h.settlement_total_yen FROM access a CROSS JOIN np_live_visits h WHERE h.store_id=a.id AND h.ordinal>? AND h.status IN ('departed','void','cancelled') ORDER BY h.ordinal LIMIT ${limit+1})
 SELECT 'meta' tag,NULL cursor,NULL payload FROM access a WHERE ${marker('a')}
 UNION ALL SELECT 'record',cursor,json_array(ticket_id,ticket_number,status,guests,settlement_total_yen) FROM page ORDER BY cursor`,...accessArgs(actor,storeId,current),after??-1);
 requireCondition(rows.some(row=>row.tag==='meta'),409,'native-ticket-stale','営業伝票の保存版または権限が更新されました。');
 const found=rows.filter(row=>row.tag==='record'),page=found.slice(0,limit).map(row=>{
  const [id,number,status,guests,total]=JSON.parse(row.payload);
  if(!validId(id)||!natural(number)||!['departed','void','cancelled'].includes(status)||!natural(row.cursor)||guests!==null&&!natural(guests)||total!==null&&!natural(total))throw fail();
  return {cursor:row.cursor,ordinal:row.cursor,value:{id,number,status,guests,settlement:total===null?null:{total}}};
 });
 return {revision,kind:'completed-ticket',rows:page,next:found.length>limit?page.at(-1).cursor:null};
}

// The only omitted field is the explicitly legacy, non-engine extension at
// the root of a line. Its native field range and full logical byte metadata
// remain in the database. Every ordinary typed field is still decoded.
function decodeProjectedLine(tuple,rawCells,start,stop){
 if(start===null){if(stop!==null)throw fail();return decodeRecord('line',tuple,rawCells.map((r,i)=>{if(r[0]!==i)throw fail();return r.slice(1);}));}
 const original=Object.fromEntries(liveLineTable.columns.map((col,i)=>[col,tuple[i]])),order=JSON.parse(original.key_order);
 if(!natural(start)||!natural(stop)||start<1||stop<=start||stop>original.field_count||!Array.isArray(order)||order.filter(k=>k==='legacyExtension').length!==1||rawCells.length!==original.field_count-(stop-start))throw fail();
 const indices=new Map(),cells=[];
 for(const [i,row] of rawCells.entries()){
  const [at,parent,field,kind,text]=row,expected=i<start?i:i+stop-start;
  if(at!==expected||parent!==null&&!indices.has(parent))throw fail();
  indices.set(at,i);cells.push([parent===null?null:indices.get(parent),field,kind,text]);
 }
 const adjusted=[...tuple];adjusted[liveLineTable.columns.indexOf('key_order')]=JSON.stringify(order.filter(k=>k!=='legacyExtension'));adjusted[liveLineTable.columns.indexOf('field_count')]=cells.length;
 const decoded=decodeRecord('line',adjusted,cells,true),canonical=encodeRecord('line',decoded.ticketId,decoded.value,decoded.ordinal);
 if(!same(canonical.tuple.slice(0,-1),adjusted.slice(0,-1))||!same(canonical.cells,cells)||canonical.tuple.at(-1)>=tuple.at(-1))throw fail();
 return {...decoded,tuple,logicalFieldCount:original.field_count,projectedLegacy:true,legacyRange:[start,stop],omittedBytes:tuple.at(-1)-canonical.tuple.at(-1)};
}
function decodeProjectedTicket(entry,raw,id){
 let header;const children=[];
 for(const row of raw){const data=JSON.parse(row.payload);
  if(row.kind==='ticket'){if(header)throw fail();header=decodeRecord('ticket',...data);}
  else children.push(row.kind==='line'?decodeProjectedLine(...data):decodeRecord(row.kind,...data));
 }
 if(!header||header.ticketId!==id||header.ordinal>=entry.ticketCount||children.some(r=>r.ticketId!==id))throw fail();
 for(const [field,kind,key] of [['lines','line','line_count'],['payments','payment','payment_count'],['deposits','deposit','deposit_count']]){
  const selected=children.filter(r=>r.kind===kind).sort((a,b)=>a.ordinal-b.ordinal);
  if(selected.length!==header.raw[key]||selected.some((r,i)=>r.ordinal!==i)||!Object.hasOwn(header.value,field)&&selected.length)throw fail();
  if(Object.hasOwn(header.value,field))header.value[field]=selected.map(r=>r.value);
 }
 const value=JSON.parse(JSON.stringify(header.value)),encoded=encodeTicket(value,header.ordinal),delta=children.reduce((n,r)=>n+(r.omittedBytes??0),0);
 if(header.raw.logical_bytes!==encoded.logicalBytes+delta||!same(header.tuple.slice(0,-1),encoded.records[0].tuple.slice(0,-1))||!same(header.cells,encoded.records[0].cells))throw fail();
 const records=[header,...children],byKey=new Map(records.map(r=>[r.kind+':'+r.key,r]));if(byKey.size!==records.length||records.length!==encoded.records.length)throw fail();
 for(const r of encoded.records.slice(1)){const old=byKey.get(r.kind+':'+r.key);if(!old||!old.projectedLegacy&&!same(old.tuple,r.tuple)||!same(old.cells,r.cells))throw fail();}
 return {id,ordinal:header.ordinal,value,records:encoded.records.map(r=>byKey.get(r.kind+':'+r.key)),logicalBytes:header.raw.logical_bytes,projectedLegacy:delta>0,projectedBytes:encoded.logicalBytes};
}
export async function readProjectedNativeTicket(db,actor,storeId,current,entry,id){
 const cte=`WITH access AS (${accessSql(actor,current)}), target AS (SELECT a.id,h.ticket_id FROM access a JOIN np_live_visits h ON h.store_id=a.id AND h.ticket_id=? AND h.status IN ('open','paid')),
 cuts AS(SELECT h.store_id,h.ticket_id,h.line_id,h.field_count,(SELECT MIN(ordinal) FROM np_live_visit_fields f WHERE f.store_id=h.store_id AND f.ticket_id=h.ticket_id AND f.record_kind='line' AND f.record_key=h.line_id AND f.parent_ordinal=0 AND f.field_name='legacyExtension') start
 FROM target a JOIN np_live_visit_lines h ON h.store_id=a.id AND h.ticket_id=a.ticket_id),
 ranges AS(SELECT h.*,CASE WHEN start IS NULL THEN NULL ELSE COALESCE((SELECT MIN(ordinal) FROM np_live_visit_fields f WHERE f.store_id=h.store_id AND f.ticket_id=h.ticket_id AND f.record_kind='line' AND f.record_key=h.line_id AND f.parent_ordinal=0 AND f.ordinal>h.start),h.field_count) END stop FROM cuts h)`;
 const params=[...accessArgs(actor,storeId,current),id];
 const meta=await resultRow(db,`${cte} SELECT COUNT(f.ordinal) count,COALESCE(SUM(length(CAST(COALESCE(f.value_text,'') AS BLOB))+length(CAST(COALESCE(f.field_name,'') AS BLOB))+64),0) bytes
 FROM target a JOIN np_live_visit_fields f ON f.store_id=a.id AND f.ticket_id=a.ticket_id LEFT JOIN ranges r ON r.store_id=f.store_id AND r.ticket_id=f.ticket_id AND f.record_kind='line' AND r.line_id=f.record_key
 WHERE r.start IS NULL OR f.ordinal<r.start OR f.ordinal>=r.stop GROUP BY a.id`,...params);
 requireCondition(meta&&natural(meta.count)&&meta.count>0&&meta.count<=100000&&natural(meta.bytes)&&meta.bytes<=24*1024*1024,413,'native-ticket-workspace-size','対象伝票の営業用項目が大きすぎます。注文明細を個別に確認してください。');
 const linePayload=`json_array(json_array(${liveLineTable.columns.map(c=>'h.'+c).join(',')}),json(COALESCE((SELECT json_group_array(json_array(ordinal,parent_ordinal,field_name,value_kind,value_text)) FROM (SELECT ordinal,parent_ordinal,field_name,value_kind,value_text FROM np_live_visit_fields f WHERE f.store_id=h.store_id AND f.ticket_id=h.ticket_id AND f.record_kind='line' AND f.record_key=h.line_id AND (r.start IS NULL OR f.ordinal<r.start OR f.ordinal>=r.stop) ORDER BY ordinal)),'[]')),r.start,r.stop)`;
 const streams=kinds.map(kind=>kind==='line'?`SELECT 'line' kind,${linePayload} payload FROM target a JOIN np_live_visit_lines h ON h.store_id=a.id AND h.ticket_id=a.ticket_id JOIN ranges r ON r.store_id=h.store_id AND r.ticket_id=h.ticket_id AND r.line_id=h.line_id`:`SELECT '${kind}' kind,${payloadSql(kind)} payload FROM target a JOIN ${tableFor(kind).name} h ON h.store_id=a.id AND h.ticket_id=a.ticket_id${kindFilter(kind)}`);
 const raw=await readRows(db,`${cte} SELECT 'meta' kind,NULL payload FROM access a WHERE ${marker('a')} UNION ALL ${streams.join(' UNION ALL ')}`,...params);
 requireCondition(raw.some(r=>r.kind==='meta'),409,'native-ticket-stale','営業伝票の保存版または権限が更新されました。');
 const row=decodeProjectedTicket(entry,raw.filter(r=>r.kind!=='meta'),id);
 requireCondition(row.projectedBytes<=focusedTicketLimit(current.storage.deepRelationsMode,true),413,'native-ticket-query-size','対象伝票の営業用項目が大きすぎます。');
 return row;
}
export async function readFocusedNativeTicket(db,actor,storeId,current,entry,id,{projectLegacy=false}={}){
 requireCondition(validId(id)&&entry?.targeted&&entry.dayStatus==='open',400,'native-ticket-focus','利用中の伝票を選択してください。');
 if(current.storage?.printLedgerMode&&projectLegacy)return readProjectedNativeTicket(db,actor,storeId,current,entry,id);
 const args=accessArgs(actor,storeId,current);
 const streams=kinds.map(kind=>`SELECT '${kind}' kind,${payloadSql(kind)} payload FROM target a CROSS JOIN ${tableFor(kind).name} h WHERE h.store_id=a.id AND h.ticket_id=a.ticket_id${kindFilter(kind)}`);
 const rows=await readRows(db,`WITH access AS (${accessSql(actor,current)}), selected AS (SELECT a.id,h.ticket_id,h.logical_bytes FROM access a JOIN np_live_visits h ON h.store_id=a.id AND h.ticket_id=? AND h.status IN ('open','paid')), target AS (SELECT id,ticket_id FROM selected WHERE logical_bytes<=${focusedTicketLimit(current.storage?.deepRelationsMode,current.storage?.printLedgerMode)})
 SELECT 'meta' kind,json_array((SELECT logical_bytes FROM selected)) payload FROM access a WHERE ${marker('a')} UNION ALL ${streams.join(' UNION ALL ')}`,...args,id);
 requireCondition(rows.some(row=>row.kind==='meta'),409,'native-ticket-stale','営業伝票の保存版または権限が更新されました。');
 const [size]=JSON.parse(rows.find(row=>row.kind==='meta').payload);
 requireCondition(size!==null,409,'native-ticket-focus','対象伝票は退店済みか変更されています。');
 requireCondition(size<=focusedTicketLimit(current.storage?.deepRelationsMode,current.storage?.printLedgerMode),413,'native-ticket-query-size','個別伝票の取得上限を超えています。管理者に確認してください。');
 return decodeNativeTickets(entry,rows.filter(row=>row.kind!=='meta'),{singleTicketId:id})[0];
}
