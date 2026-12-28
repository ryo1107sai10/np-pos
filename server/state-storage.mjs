import {bookingMaxBytes,bookingOmissionThreshold,validBookingEntry,encodeBookingLedger,decodeBookingLedger} from './booking-ledger.mjs';
import {archiveLinePayloadSql} from './archive-line-extensions.mjs';
import {maxPrintLedgerBytes,printOmissionThreshold,validPrintEntry,encodePrintLedger,decodePrintLedger} from './print-ledger.mjs';
import {storeConfigSections,storeConfigBytes,storeConfigLegacyBytes,storeConfigWorkspaceBytes,storeConfigShouldOmit,maxStoreConfigBytes,maxStoreConfigWorkspaceBytes,storeConfigWorkspaceLimit,validStoreConfigEntry,validStoreConfigEntries,encodeStoreConfig,decodeStoreConfigs} from './store-config-ledger.mjs';
import {configRuleSections,configRuleBytes,configRuleLimit,configRuleOmissionThreshold,validConfigRuleEntry,validConfigRuleEntries,encodeConfigRuleSection,encodeProjectedRuleSection,verifyProjectedConfigState,decodeConfigRules,configRuleValue} from './config-rule-ledger.mjs';
import {customerProfileBytes,maxProfileBytes,validProfileEntry,profileOmissionThreshold,encodeFullProfiles,encodePartialProfiles,decodeProfiles} from './customer-profiles.mjs';
import {masterSections,masterBytes,masterActiveBytes,masterArchivedBytes,masterExtensionBytes,masterActiveWorkspaceBytes,masterDetailsShouldOmit,maxMasterBytes,maxMasterActiveBytes,masterWorkspaceLimit,masterOmissionThreshold,validMasterEntry,validMasterEntries,encodeMasterSection,decodeMasterCatalog} from './master-catalog.mjs';
import {nativeTicketManifestPrefix,activeTicketManifestPrefix,targetedTicketManifestPrefix,profileRuleManifestPrefix,targetedConfigRuleManifestPrefix,masterIntegrityManifestPrefix,deepRelationsManifestPrefix,isDeepRelationsManifest,printLedgerManifestPrefix,isPrintLedgerManifest,streamedArchiveManifestPrefix,isStreamedArchiveManifest,focusedTicketLimit,isMasterIntegrityManifest,isTargetedConfigRuleManifest,isProfileRuleManifest,isNativeTicketManifest,isActiveTicketManifest,isTargetedTicketManifest,targetedTicketThreshold,maxFocusedTicketBytes,maxNativeTicketBytes,maxActiveTicketBytes,activeTicketBytes,closedTicketOmissionThreshold,activeTicketOmissionThreshold,validNativeTicketEntry,encodeNativeTickets,decodeNativeTickets} from './live-ticket-ledger.mjs';
import {scheduleManifestPrefix,isScheduleManifest,scheduleSections,maxDailyWorkBytes,maxShiftJournalBytes,scheduleOmissionThreshold,validScheduleEntry,scheduleBytes,encodeScheduleSection,decodeScheduleSections} from './work-schedule.mjs';
import {relationalManifestPrefix,isRelationalManifest,attendanceManifestPrefix,isAttendanceManifest,attendanceRecordSections,attendancePartsFromFields,validAttendanceParts,attendancePartBytes,maxAttendanceRecordBytes,attendanceOmissionThreshold,validateRelationalFields,payrollRecordSections,payrollPartsFromFields,payrollPartsMatch,validPayrollParts,payrollPartBytes,maxPayrollRecordBytes,payrollOmissionThreshold,splitOperationalRecord} from './operational-relations.mjs';
import {operationalManifestPrefix,isOperationalManifest,maxCashLedgerBytes,operationalRecord,operationalRowsFromFields,mergeOperationalFields,encodeCashJournal,decodeCashJournal,validCashEntry} from './operational-ledger.mjs';
import { ApiError } from './policy.mjs';
import {isReportDate} from '../docs/report-period.mjs';
import {closedHistoryCancellationsMatch,closedLedgerTables,normalizableClosedHistory,normalizeClosedLedgerDay,reconstructClosedHistory} from './closed-ledger.mjs';
import {prepareScopedRegisterReplacement} from './scoped-register.mjs';
import {prepareScopedTenderReplacement} from './scoped-tender.mjs';
import {customerMediaManifestPrefix,entitySectionManifestPrefix,decodeCustomerMedia,maxCustomerMediaBytes,maxEntityCustomerMediaBytes,preserveCustomerMedia as preserveMedia,splitCustomerMedia} from './customer-media.mjs';

// The legacy/full-live request limit remains unchanged. V3 keeps closed history
// in independently paginated rows, so its own allowance no longer comes out of
// the live section's allowance. The complete-state compatibility view still
// has a deliberately conservative ceiling until all workflows are paged.
export const maxStoreSnapshotBytes = 16 * 1024 * 1024;
// V17 keeps a bounded residual workspace; separately queried ledgers do not
// count against this envelope. Older snapshot formats keep their limits.
export const liveWorkspaceLimit=deep=>deep?24*1024*1024:maxStoreSnapshotBytes;
export const maxNormalizedHistoryBytes = 32 * 1024 * 1024;
export const maxFullStateBytes = 24 * 1024 * 1024;
export const maxNormalizedStoreBytes = maxStoreSnapshotBytes + maxNormalizedHistoryBytes;
export const maxMediaNormalizedStoreBytes=maxNormalizedStoreBytes+maxCustomerMediaBytes;
// V5 extends independent history and image storage, while retaining the
// live-state and complete HTTP view ceilings until all live reads are paged.
export const maxEntityNormalizedHistoryBytes=128*1024*1024;
export const maxEntityNormalizedStoreBytes=maxStoreSnapshotBytes+maxEntityNormalizedHistoryBytes+maxEntityCustomerMediaBytes;
// V6 moves the inventory ledger (state.movements) behind an external manifest
// entry backed by np_inventory_movements. Its bytes leave the live allowance
// and are capped independently, like normalized history.
export const maxInventoryLedgerBytes=128*1024*1024;
export const maxInventoryNormalizedStoreBytes=maxEntityNormalizedStoreBytes+maxInventoryLedgerBytes;
export const maxOperationalNormalizedStoreBytes=maxInventoryNormalizedStoreBytes+maxCashLedgerBytes;
export const maxRelationalNormalizedStoreBytes=maxOperationalNormalizedStoreBytes+maxPayrollRecordBytes;
export const maxAttendanceNormalizedStoreBytes=maxRelationalNormalizedStoreBytes+maxAttendanceRecordBytes;
export const maxScheduleNormalizedStoreBytes=maxAttendanceNormalizedStoreBytes+maxDailyWorkBytes+maxShiftJournalBytes;
export const maxNativeTicketNormalizedStoreBytes=maxScheduleNormalizedStoreBytes+maxNativeTicketBytes;
export {entitySectionManifestPrefix};
const warningBytes = 12 * 1024 * 1024;
export const stateChunkLength = 200_000;
const encoder = new TextEncoder();
export const sectionManifestPrefix = 'NP-POS-SECTIONS-V2\n';
export const normalizedSectionManifestPrefix = 'NP-POS-SECTIONS-V3\n';
// Fixed source tables/columns only; these SQL clauses never interpolate a caller-supplied identifier.
export const normalizedMarkerMatchSql=payload=>`substr(${payload},1,${normalizedSectionManifestPrefix.length}) IN ('NP-POS-SECTIONS-V3'||char(10),'NP-POS-SECTIONS-V4'||char(10),'NP-POS-SECTIONS-V5'||char(10),'NP-POS-SECTIONS-V7'||char(10),'NP-POS-SECTIONS-V8'||char(10),'NP-POS-SECTIONS-V9'||char(10),'NP-POS-SECTIONS-VA'||char(10),'NP-POS-SECTIONS-VB'||char(10),'NP-POS-SECTIONS-VC'||char(10),'NP-POS-SECTIONS-VD'||char(10),'NP-POS-SECTIONS-VE'||char(10),'NP-POS-SECTIONS-VF'||char(10),'NP-POS-SECTIONS-VG'||char(10),'NP-POS-SECTIONS-VH'||char(10),'NP-POS-SECTIONS-VI'||char(10),'NP-POS-SECTIONS-VJ'||char(10))`;
const normalizedMarkerSql = alias=>`EXISTS (SELECT 1 FROM np_state_chunks marker WHERE marker.store_id=${alias}.id AND marker.position=0 AND ${normalizedMarkerMatchSql('marker.payload')})`;
export function normalizedHistoryReadSql(columns,condition='1'){
  // D1 limits the number of terms in a compound SELECT. Keep the four
  // entity streams inside a bounded subquery, each scoped before selection.
  const entities=Object.entries(closedLedgerTables).map(([kind,{name,columns:fields}])=>`SELECT h.store_id,json_array(${fields.map(field=>kind==='lines'&&field==='line_payload'?archiveLinePayloadSql('h'):`h.${field}`).join(',')}) AS payload,'${kind}' AS row_kind FROM access a JOIN ${name} h ON h.store_id=a.id AND (${condition}) WHERE ${normalizedMarkerSql('a')}`).join('\nUNION ALL ');
  return `UNION ALL SELECT ${columns},NULL AS section,NULL AS position,h.payload,h.row_kind FROM access a JOIN (${entities}) h ON h.store_id=a.id`;
}
export const normalizedHistoryBackupCondition = `EXISTS (SELECT 1 FROM np_state_chunks marker WHERE marker.store_id=? AND marker.position=0 AND ${normalizedMarkerMatchSql('marker.payload')})`;
export function normalizedHistorySqliteRows(sqlite,storeId){
  return Object.entries(closedLedgerTables).flatMap(([kind,{name,columns}])=>sqlite.prepare(`SELECT ${columns.map(c=>kind==='lines'&&c==='line_payload'?`${archiveLinePayloadSql('h')} AS line_payload`:'h.'+c).join(',')} FROM ${name} h WHERE store_id=?`).all(storeId).map(row=>({row_kind:kind,payload:JSON.stringify(columns.map(column=>row[column]))})));
}
export const isInventoryExternalizedManifest=value=>typeof value==='string'&&value.includes('"external":"inventory-ledger"');
export const isEntityNormalizedManifest=value=>typeof value==='string'&&(value.startsWith(entitySectionManifestPrefix)||isOperationalManifest(value));
export const isMediaNormalizedManifest=value=>typeof value==='string'&&(value.startsWith(customerMediaManifestPrefix)||isEntityNormalizedManifest(value));
export const isNormalizedManifest = value=>typeof value==='string'&&(value.startsWith(normalizedSectionManifestPrefix)||isMediaNormalizedManifest(value));
// These histories prepend new records, so store oldest-first to keep existing chunks stable.
const newestFirst = new Set(['closedDays','movements']);

function bytes(value) {
  return encoder.encode(value).byteLength;
}

function chunks(value) {
  const result = [];
  for (let start = 0; start < value.length;) {
    let end = Math.min(start + stateChunkLength,value.length);
    if (end < value.length && /[\uD800-\uDBFF]/.test(value[end - 1])) end--;
    result.push(value.slice(start,end));
    start = end;
  }
  return result;
}

const samePieces=(left,right)=>left?.length===right?.length&&(left??[]).every((value,index)=>value===right?.[index]);
// Each array element occupies a record row rather than sharing a JSON text
// chunk with its neighbours. The original ordinal keeps the compatibility
// view exact; unusually large records use explicit continuation/terminal
// frames. Empty arrays have one sentinel but no logical record.
function frameRecords(records){
  if(!records.length)return ['[]'];
  const result=[];
  for(const record of records){
    const parts=chunks(record);
    if(parts.length===1)result.push(record);
    else for(const [i,part] of parts.entries())result.push((i===parts.length-1?'^':'~')+part);
  }
  return result;
}
function unframeRecords(pieces,entityCount){
  if(entityCount===0){if(pieces.length!==1||pieces[0]!=='[]')invalidState();return [];}
  const records=[];let pending=[];
  const complete=record=>{if(records.length>=entityCount)invalidState();records.push(record);};
  for(const piece of pieces){
    if(piece.startsWith('~')){
      if(piece.length<stateChunkLength||piece.length>stateChunkLength+1)invalidState();
      pending.push(piece.slice(1));continue;
    }
    if(piece.startsWith('^')){
      if(!pending.length||piece.length<2||piece.length>stateChunkLength+1)invalidState();
      pending.push(piece.slice(1));const record=pending.join('');
      if(record.length<=stateChunkLength||!samePieces(chunks(record),pending))invalidState();
      pending=[];complete(record);continue;
    }
    if(pending.length||piece.length>stateChunkLength)invalidState();
    complete(piece);
  }
  if(pending.length||records.length!==entityCount)invalidState();
  return records;
}
const recordJson=value=>JSON.stringify(value)??'null';
const arrayJson=records=>'['+records.join(',')+']';
function parseRecord(record){
  const value=JSON.parse(record);
  if(JSON.stringify(value)!==record)invalidState();
  return value;
}
function entityRows(values,json){
  const records=values.map(value=>recordJson(value));
  // Never silently reinterpret a non-JSON value when switching layouts.
  if(arrayJson(records)!==json)invalidState();
  return frameRecords(records);
}
function decodeEntityRows(pieces,entityCount){
  const records=unframeRecords(pieces,entityCount);
  return {parsed:records.map(parseRecord),json:arrayJson(records)};
}
// Child arrays of a ticket get a stable namespace per ticket ID and field so
// adding a line/payment/deposit does not shift another ticket's child rows.
// Null slots in each header preserve original property order; descriptors
// carry child record counts and exact logical byte sizes for reconstruction.
export const ticketEntitySectionPrefix='@np-v5/ticket/';
export const objectEntitySectionPrefix='@np-v5/object/';
const ticketChildSection=(id,key)=>ticketEntitySectionPrefix+JSON.stringify([id,key]);
const objectChildSection=(name,key)=>objectEntitySectionPrefix+JSON.stringify([name,key]);
const reservedSection=name=>name.startsWith(ticketEntitySectionPrefix)||name.startsWith(objectEntitySectionPrefix);
const validTicketKey=value=>typeof value==='string'&&value.length>0&&value.length<=256&&!/[\u0000-\u001f]/.test(value);
const isObject=value=>Boolean(value&&typeof value==='object'&&!Array.isArray(value));
const entityUnavailable=()=>new ApiError(422,'entity-compaction-unavailable','項目別保存に変更できないデータがあります。元データは保持されています。');
function encodeContainer(value,sectionForKey,fields,omittedParts=[]){
  const header={...value},descriptors=[];let childCount=0;
  for(const [key,list] of Object.entries(value)){
    if(!Array.isArray(list))continue;
    if(!validTicketKey(key))throw entityUnavailable();
    const section=sectionForKey(key),childJson=JSON.stringify(list);
    const omitted=omittedParts.find(part=>part.section===section);
    if(omitted){if(list.length)throw entityUnavailable();childCount+=omitted.count;header[key]=null;descriptors.push([key,omitted.count,omitted.count,omitted.bytes]);continue;}
    const pieces=entityRows(list,childJson);
    if(fields.has(section))throw entityUnavailable();
    fields.set(section,pieces);
    childCount+=list.length;header[key]=null;
    descriptors.push([key,list.length,pieces.length,bytes(childJson)]);
  }
  return {record:'!'+JSON.stringify([header,descriptors]),childCount};
}
function decodeContainer(record,sectionForKey,grouped,fields,consumed,omittedParts=[]){
  if(!record.startsWith('!'))invalidState();
  const envelope=parseRecord(record.slice(1));
  if(!Array.isArray(envelope)||envelope.length!==2)invalidState();
  const [header,descriptors]=envelope;
  if(!isObject(header)||Object.values(header).some(Array.isArray)||!Array.isArray(descriptors))invalidState();
  const keys=Object.keys(header);let index=-1,childCount=0,omittedBytes=0;
  for(const descriptor of descriptors){
    if(!Array.isArray(descriptor)||descriptor.length!==4)invalidState();
    const [key,count,rowCount,byteCount]=descriptor,at=keys.indexOf(key);
    if(!validTicketKey(key)||at<=index||header[key]!==null||!Number.isSafeInteger(count)||count<0||!Number.isSafeInteger(rowCount)||rowCount<Math.max(1,count)||
      !Number.isSafeInteger(byteCount)||byteCount<2||rowCount>byteCount)invalidState();
    index=at;
    const section=sectionForKey(header,key);
    const omitted=omittedParts.find(part=>part.section===section);
    if(omitted){if(grouped.has(section)||count!==omitted.count||rowCount!==count||byteCount!==omitted.bytes)invalidState();header[key]=[];childCount+=count;omittedBytes+=byteCount-2;continue;}
    if(!grouped.has(section)||consumed.has(section))invalidState();
    const childPieces=contiguous(grouped.get(section));
    if(childPieces.length!==rowCount)invalidState();
    const child=decodeEntityRows(childPieces,count);
    if(bytes(child.json)!==byteCount)invalidState();
    header[key]=child.parsed;childCount+=count;fields.set(section,childPieces);consumed.add(section);
  }
  return {header,childCount,omittedBytes};
}
function encodeTicketRows(values,json,fields){
  const seen=new Set(),records=[],originals=[];let childCount=0;
  for(const value of values){
    if(!isObject(value)||!validTicketKey(value.id)||seen.has(value.id))throw entityUnavailable();
    seen.add(value.id);originals.push(recordJson(value));
    const encoded=encodeContainer(value,key=>ticketChildSection(value.id,key),fields);
    records.push(encoded.record);childCount+=encoded.childCount;
  }
  if(arrayJson(originals)!==json)invalidState();
  return {pieces:frameRecords(records),childCount};
}
function decodeTicketRows(pieces,entry,grouped,fields,consumed){
  const records=unframeRecords(pieces,entry.entityCount),parsed=[],seen=new Set();let childCount=0;
  for(const record of records){
    const decoded=decodeContainer(record,(header,key)=>{
      if(!validTicketKey(header.id)||seen.has(header.id))invalidState();
      return ticketChildSection(header.id,key);
    },grouped,fields,consumed);
    if(!validTicketKey(decoded.header.id)||seen.has(decoded.header.id))invalidState();
    seen.add(decoded.header.id);parsed.push(decoded.header);childCount+=decoded.childCount;
  }
  if(childCount!==entry.childCount)invalidState();
  return {parsed,json:JSON.stringify(parsed)};
}
const entityMetrics=entries=>({entityNormalized:true,entityRowsCount:entries.reduce((total,entry)=>total+(entry.entityCount??0)+(entry.childCount??0)+(entry.objectRowsVersion?1:0),0)});
const historyLimit=entities=>entities?maxEntityNormalizedHistoryBytes:maxNormalizedHistoryBytes;
const mediaLimit=entities=>entities?maxEntityCustomerMediaBytes:maxCustomerMediaBytes;
const storeLimit=(entities,media,deep=false)=>(entities?maxEntityNormalizedStoreBytes:media?maxMediaNormalizedStoreBytes:maxNormalizedStoreBytes)+liveWorkspaceLimit(deep)-maxStoreSnapshotBytes;
const sectionCost=(entry,index)=>bytes(JSON.stringify(entry.name))+1+entry.bytes+(index?1:0);
const sizeError=()=>new ApiError(413,'store-size','店舗データの保存容量を超えています。データを消さず、管理者に連絡してください。');
function limits(totalBytes,historyBytes,normalized,allowLargeHistory=false,media,entities=false,inventoryBytes=0,cashBytes=0,typed=false,payrollBytes=0,relational=false,attendanceBytes=0,attendanceNormalized=false,workScheduleBytes=0,scheduleNormalized=false,ticketBytes=0,nativeTickets=false,masterCatalogBytes=0,masterCatalog=false,profileBytes=0,profileMode=false,ruleBytes=0,ruleMax=0,settingBytes=0,settingMode=false,deepRelationsMode=false,printBytes=0,printLedgerMode=false,bookingBytes=0,streamedArchiveMode=false){
  if(!normalized){if(totalBytes>maxStoreSnapshotBytes)throw sizeError();return;}
  if(totalBytes>(allowLargeHistory?storeLimit(entities,media,deepRelationsMode)+(inventoryBytes?maxInventoryLedgerBytes:0)+(typed?maxCashLedgerBytes:0)+(relational?maxPayrollRecordBytes:0)+(attendanceNormalized?maxAttendanceRecordBytes:0)+(scheduleNormalized?maxDailyWorkBytes+maxShiftJournalBytes:0)+(nativeTickets?maxNativeTicketBytes:0)+(masterCatalog?maxMasterBytes:0)+(profileMode?maxProfileBytes:0)+ruleMax+(settingMode?maxStoreConfigBytes:0)+(printLedgerMode?maxPrintLedgerBytes:0)+(streamedArchiveMode?bookingMaxBytes:0):maxFullStateBytes)||totalBytes-historyBytes-(media?.mediaBytes??0)-inventoryBytes-cashBytes-payrollBytes-attendanceBytes-workScheduleBytes-ticketBytes-masterCatalogBytes-profileBytes-ruleBytes-settingBytes-printBytes-bookingBytes>liveWorkspaceLimit(deepRelationsMode)||historyBytes>historyLimit(entities)||media&&media.mediaBytes>mediaLimit(entities)||inventoryBytes>maxInventoryLedgerBytes||cashBytes>maxCashLedgerBytes||payrollBytes>maxPayrollRecordBytes||attendanceBytes>maxAttendanceRecordBytes||workScheduleBytes>maxDailyWorkBytes+maxShiftJournalBytes||ticketBytes>maxNativeTicketBytes||masterCatalogBytes>maxMasterBytes||profileBytes>maxProfileBytes||ruleBytes>ruleMax||settingBytes>(settingMode?maxStoreConfigBytes:0)||printBytes>(printLedgerMode?maxPrintLedgerBytes:0)||bookingBytes>(streamedArchiveMode?bookingMaxBytes:0))throw sizeError();
}
function validExternalEntry(entry){
  return entry?.name==='closedDays'&&entry.external==='closed-ledger'&&entry.count===0&&entry.reversed===true&&
    Number.isSafeInteger(entry.bytes)&&entry.bytes>=2&&Array.isArray(entry.dates)&&entry.dates.length>0&&
    new Set(entry.dates).size===entry.dates.length&&entry.dates.every(isReportDate);
}
function validInventoryEntry(entry){
  return entry?.name==='movements'&&entry.external==='inventory-ledger'&&entry.count===0&&entry.reversed===true&&
    Number.isSafeInteger(entry.bytes)&&entry.bytes>=2&&Number.isSafeInteger(entry.movementCount)&&entry.movementCount>=0&&
    (entry.movementCount===0?entry.bytes===2:entry.bytes>2);
}
const inventoryEntryOf=storage=>storage?.inventoryEntry??null;
function normalizedStorage(manifest,fields,totalBytes,compareFields,externalEntry,historyOmitted=false,media,entities,inventory,typed){
  return {manifest,fields,totalBytes,format:3,compareFields,normalizedHistoryBytes:externalEntry.bytes,
    externalEntry:{...externalEntry,dates:[...externalEntry.dates]},...(historyOmitted&&{historyOmitted:true}),...(entities??{}),...(typed??{}),
    ...(media&&{mediaNormalized:true,mediaCount:media.mediaCount,mediaBytes:media.mediaBytes,mediaRefs:media.mediaRefs,mediaRows:media.mediaRows,...(media.mediaOmitted&&{mediaOmitted:true}),...(media.mediaEditCustomerId!==undefined&&{mediaEditCustomerId:media.mediaEditCustomerId})}),
    ...(inventory&&{inventoryNormalized:true,inventoryBytes:inventory.entry.bytes,inventoryCount:inventory.entry.movementCount,inventoryEntry:{...inventory.entry},...(inventory.omitted&&{inventoryOmitted:true})})};
}

function validScopedCancellation(beforePieces,afterPieces,mutation,externalEntry,state){
 try{
  if(!mutation||state.day.status!=='open'||mutation.date!==state.day.date||externalEntry.dates.includes(mutation.date))return false;
  const before=JSON.parse(beforePieces?.join('')??'[]'),after=JSON.parse(afterPieces?.join('')??'[]');
  if(!Array.isArray(before)||!Array.isArray(after))return false;
  if(mutation.type==='cancelSettlement'){
   const row=after[0];
   return after.length===before.length+1&&row.date===mutation.date&&row.ticketId===mutation.ticketId
      &&!before.some(old=>old.id===row.id)&&JSON.stringify(after.slice(1))===JSON.stringify(before);
  }
  if(mutation.type==='reopenTicket'){
   const i=before.findIndex(row=>row.id===mutation.cancellationId&&row.date===mutation.date&&row.ticketId===mutation.ticketId);
   if(i<0||before[i].reopenedTicketId!==undefined||before[i].reopenedAt!==undefined||before.length!==after.length)return false;
   const {reopenedTicketId,reopenedAt,...rest}=after[i];
   return typeof reopenedTicketId==='string'&&Number.isSafeInteger(reopenedAt)&&reopenedAt>=before[i].at
     &&state.tickets.some(row=>row.id===reopenedTicketId&&row.status==='open')&&JSON.stringify(rest)===JSON.stringify(before[i])
     &&before.every((row,j)=>j===i||JSON.stringify(row)===JSON.stringify(after[j]));
  }
  return false;
 }catch{return false;}
}

const inventoryUnavailable=()=>new ApiError(422,'inventory-compaction-unavailable','在庫台帳を分割保存できないデータがあります。元データは保持されています。');
function inventoryEntryFor(value,{append=false,previous=null}={}){
  if(append){
    if(!validInventoryEntry(previous)||!Array.isArray(value))throw new ApiError(409,'inventory-scope','在庫履歴の全量確認が必要です。最新のデータを開き直してください。');
    const seen=new Set();let delta=previous.movementCount>0?0:-1;
    for(const record of value){
      if(!isObject(record)||!validTicketKey(record.id)||!validTicketKey(record.stockId)||seen.has(record.id))throw inventoryUnavailable();
      seen.add(record.id);
      const json=recordJson(record);parseRecord(json);
      delta+=bytes(json)+1;
    }
    const entry={...previous,bytes:previous.bytes+Math.max(0,delta),movementCount:previous.movementCount+value.length};
    if(!validInventoryEntry(entry))throw inventoryUnavailable();
    return entry;
  }
  if(!Array.isArray(value))throw inventoryUnavailable();
  const entry={name:'movements',external:'inventory-ledger',count:0,reversed:true,bytes:bytes(JSON.stringify(value)),movementCount:value.length};
  if(!validInventoryEntry(entry))throw inventoryUnavailable();
  return entry;
}

export function encodeStoreSections(state,{previousStorage,compact=false,preserveExternalHistory=false,appendExternalDay=false,replaceExternalHeader=null,replaceExternalTender=null,allowLargeHistory=false,normalizeMedia=false,normalizeEntities=false,preserveCustomerMedia=false,editCustomerMediaId=null,scopedCancellation=null,normalizeInventory=false,appendInventory=false,normalizeOperational=false,normalizeRelations=false,normalizeAttendance=false,normalizeSchedule=false,normalizeTickets=false,normalizeActiveTickets=false,normalizeTargetedTickets=false,normalizeProfileRules=false,normalizeConfigRuleScope=false,normalizeMasterIntegrity=false,normalizeDeepRelations=false,normalizePrintLedger=false,normalizeStreamedArchive=false,printMutation=null,configRuleActivationDate=null,configRuleMutation=null,activeArchiveClose=null,ticketReset=false,payrollRecordPatch=null,attendanceRecordPatches=[],schedulePatches=[],cashMutation=null}={}) {
  const preserve=preserveExternalHistory===true;
  const append=appendExternalDay===true,replace=replaceExternalHeader!==null||replaceExternalTender!==null;
  if(replaceExternalHeader!==null&&replaceExternalTender!==null)throw new ApiError(409,'history-scope','訂正する履歴を確認してください。');
  const useMedia=normalizeMedia===true||previousStorage?.mediaNormalized===true;
  const useEntities=normalizeEntities===true||previousStorage?.entityNormalized===true;
  if(normalizeEntities&&(previousStorage?.format!==3||!previousStorage.mediaNormalized||previousStorage.entityNormalized||normalizeMedia))
    throw new ApiError(409,'entity-compaction-unavailable','分割画像保存を使用している店舗のみ、項目別保存へ変更できます。');
  const useInventory=normalizeInventory===true||previousStorage?.inventoryNormalized===true;
  const useTyped=normalizeOperational===true||previousStorage?.typedNormalized===true;
  const useRelations=normalizeRelations===true||previousStorage?.relationalNormalized===true;
  const useAttendance=normalizeAttendance===true||previousStorage?.attendanceNormalized===true;
  const useSchedule=normalizeSchedule===true||previousStorage?.scheduleNormalized===true;
  const useNativeTickets=normalizeTickets===true||previousStorage?.nativeTickets===true;
  const activeTicketMode=normalizeActiveTickets===true||previousStorage?.activeTicketMode===true;
  const targetedTicketMode=normalizeTargetedTickets===true||previousStorage?.ticketEntry?.targeted===true;
  const profileRuleMode=normalizeProfileRules===true||Boolean(previousStorage?.profileEntry);
  const targetedConfigRules=normalizeConfigRuleScope===true||previousStorage?.targetedConfigRules===true;
  const streamedArchiveMode=normalizeStreamedArchive===true||previousStorage?.streamedArchiveMode===true;
  if(normalizeStreamedArchive&&(!previousStorage?.printLedgerMode||previousStorage.streamedArchiveMode||state.day.status!=='closed'))invalidState();
  const printLedgerMode=normalizePrintLedger===true||previousStorage?.printLedgerMode===true;
  if(normalizePrintLedger&&(!previousStorage?.deepRelationsMode||previousStorage.printLedgerMode||state.day.status!=='closed'))invalidState();
  const deepRelationsMode=normalizeDeepRelations===true||previousStorage?.deepRelationsMode===true;
  if(normalizeDeepRelations&&(!previousStorage?.masterIntegrityMode||previousStorage.deepRelationsMode||state.day.status!=='closed'))invalidState();
  const masterIntegrityMode=normalizeMasterIntegrity===true||previousStorage?.masterIntegrityMode===true;
  if(normalizeMasterIntegrity&&(!previousStorage?.targetedConfigRules||previousStorage.masterIntegrityMode||state.day.status!=='closed'))invalidState();
  if((previousStorage?.masterDetailsOmitted||previousStorage?.storeConfigOmitted)&&(!masterIntegrityMode||!preserve||!allowLargeHistory))invalidState();
  if(normalizeConfigRuleScope&&(!previousStorage?.profileEntry||previousStorage.targetedConfigRules||state.day.status!=='closed'))invalidState();
  if(previousStorage?.configRulesOmitted&&(!targetedConfigRules||!preserve||!allowLargeHistory))invalidState();
  if(normalizeProfileRules&&(!previousStorage?.ticketEntry?.targeted||previousStorage.profileEntry||state.day.status!=='closed'))invalidState();
  if(normalizeTargetedTickets&&(!previousStorage?.activeTicketMode||previousStorage.ticketEntry.targeted||state.day.status!=='closed'))invalidState();
  if(normalizeActiveTickets&&(!previousStorage?.nativeTickets||previousStorage.activeTicketMode||normalizeTickets||state.day?.status!=='closed'))throw new ApiError(409,'active-ticket-compaction-unavailable','V11の閉店店舗のみ対象伝票処理へ切り替えできます。');
  if(state.npActiveTicketRollup!==undefined||state.npTargetedRollup!==undefined||state.tickets?.some(row=>row.npTargetStub!==undefined||row.npFloorQuote!==undefined))invalidState();
  if(activeArchiveClose!==null&&(!append||!previousStorage?.activeTicketsOmitted||state.day?.status!=='closed'||state.closedDays?.[0]?.ticketSnapshots?.length!==0||!Number.isSafeInteger(activeArchiveClose.visitCount)||activeArchiveClose.visitCount<0||!Number.isSafeInteger(activeArchiveClose.snapshotBytes)||activeArchiveClose.snapshotBytes<0))invalidState();
  if(previousStorage?.activeTicketsOmitted&&append!==Boolean(activeArchiveClose))invalidState();
  if(normalizeTickets&&(!previousStorage?.scheduleNormalized||previousStorage.nativeTickets||normalizeSchedule))throw new ApiError(409,'native-ticket-compaction-unavailable','V10保存方式の店舗のみ営業伝票専用台帳に変更できます。');
  if(normalizeSchedule&&(!previousStorage?.attendanceNormalized||previousStorage.scheduleNormalized||normalizeAttendance))throw new ApiError(409,'schedule-compaction-unavailable','V9勤怠台帳を使用している店舗のみ日別勤務・シフト台帳へ変更できます。');
  if(previousStorage?.scheduleOmitted&&(!useSchedule||!preserve||!allowLargeHistory))throw new ApiError(409,'work-schedule-scope','日別勤務・シフトの全量が必要な操作です。');
  if(!Array.isArray(schedulePatches)||schedulePatches.length>4||schedulePatches.length&&!previousStorage?.scheduleOmitted)invalidState();
  if(normalizeAttendance&&(!previousStorage?.relationalNormalized||previousStorage.attendanceNormalized||normalizeRelations))
    throw new ApiError(409,'attendance-compaction-unavailable','V8の関連レコード保存を使用している店舗のみ勤怠台帳へ変更できます。');
  if(normalizeRelations&&(!previousStorage?.typedNormalized||previousStorage.relationalNormalized||normalizeOperational))throw new ApiError(409,'relations-compaction-unavailable','V7の業務台帳を使用している店舗のみ関連レコードに変更できます。');
  if(normalizeOperational&&(!previousStorage?.inventoryNormalized||previousStorage.typedNormalized||normalizeInventory))
    throw new ApiError(409,'operational-compaction-unavailable','在庫台帳を分割保存済みの店舗のみ、業務台帳へ変更できます。');
  const payrollOmittedParts=(previousStorage?.payrollOmittedParts??[]).map(part=>({...part}));
  const attendanceOmittedParts=(previousStorage?.attendanceOmittedParts??[]).map(part=>({...part}));
  const omittedParts=[...payrollOmittedParts,...attendanceOmittedParts];
  if(omittedParts.length&&(!useRelations||!preserve||!allowLargeHistory))throw new ApiError(409,'payroll-history-scope','給与台帳の全量が必要な保存処理です。');
  if(payrollRecordPatch!==null){
    const part=payrollOmittedParts.find(row=>row.section===payrollRecordPatch.section),after=payrollRecordPatch.after,before=payrollRecordPatch.before;
    if(!part||!after||after[0]!==part.section||before&&before[0]!==part.section||before&&before[1]!==after[1]||!before&&after[1]!==part.count)invalidState();
    const updated=splitOperationalRecord(after),prior=before?splitOperationalRecord(before):null;
    if(prior&&prior.root[1]!==updated.root[1])invalidState();
    part.count+=prior?0:1;part.recordBytes+=updated.root[15]-(prior?.root[15]??0);part.cells+=updated.cells.length-(prior?.cells.length??0);part.bytes=part.recordBytes+part.count+1;
    if(!validPayrollParts(payrollOmittedParts))throw sizeError();
  }
  // Omitted attendance can only be amended by keyed record replacement or
  // append; never interpret a partial view as the canonical array.
  if(!Array.isArray(attendanceRecordPatches)||attendanceRecordPatches.length>2||
    attendanceRecordPatches.length&&!attendanceOmittedParts.length)invalidState();
  for(const patch of attendanceRecordPatches){
    const part=attendanceOmittedParts.find(row=>row.section===patch.section),before=patch.before,after=patch.after;
    if(!part||!after||after[0]!==part.section||before&&(before[0]!==part.section||before[1]!==after[1]||before[1]>=part.count)||!before&&after[1]!==part.count)invalidState();
    const updated=splitOperationalRecord(after),prior=before?splitOperationalRecord(before):null;
    if(!after[3]||prior&&(prior.root[1]!==updated.root[1]||before[6]!==after[6]))invalidState();
    part.count+=prior?0:1;part.recordBytes+=updated.root[15]-(prior?.root[15]??0);part.cells+=updated.cells.length-(prior?.cells.length??0);part.bytes=part.recordBytes+part.count+1;
    if(!validAttendanceParts(attendanceOmittedParts))throw sizeError();
  }
  const appendInv=appendInventory===true;
  if(normalizeInventory&&(previousStorage?.format!==3||!previousStorage.entityNormalized||previousStorage.inventoryNormalized||normalizeEntities||appendInv))
    throw new ApiError(409,'inventory-compaction-unavailable','項目別保存を使用している店舗のみ、在庫台帳の分割保存へ変更できます。');
  if(useInventory&&(previousStorage?.inventoryOmitted===true)!==appendInv||appendInv&&!previousStorage?.inventoryNormalized)
    throw new ApiError(409,'inventory-scope','在庫履歴の全量確認が必要です。最新のデータを開き直してください。');
  const keepMedia=preserveCustomerMedia===true;
  if(editCustomerMediaId!==null&&!keepMedia)throw new ApiError(409,'customer-media-scope','顧客画像の保存方式を確認してください。');
  if((previousStorage?.mediaOmitted===true)!==keepMedia||keepMedia&&!preserve||normalizeMedia&&(previousStorage?.format!==3||previousStorage.mediaNormalized||keepMedia))
    throw new ApiError(409,'customer-media-scope','顧客画像の保存方式を確認してください。');
  // Never treat an intentionally omitted history array as an actual empty
  // canonical history. Only the opt-in, history-independent command path may
  // copy the exact external manifest entry without loading it.
  if((previousStorage?.historyOmitted===true)!==preserve||(append||replace)&&!preserve||append&&replace||allowLargeHistory&&!preserve||preserve&&(compact||previousStorage?.format!==3||
    !validExternalEntry(previousStorage.externalEntry)||!Array.isArray(state.closedDays)||state.closedDays.length!==((append||replace)?1:0)))
    throw new ApiError(409,'history-scope','締め履歴の全量確認が必要です。最新のデータを開き直してください。');
  if(append){
    const day=state.closedDays[0],date=day?.date;
    if(state.day?.status!=='closed'||state.day.date!==date||previousStorage.externalEntry.dates.includes(date)||
      !normalizeClosedLedgerDay({day,cancellations:(state.cancelledSettlements??[]).filter(row=>row.date===date)}))
      throw new ApiError(422,'history-append-unavailable','締め済み営業日の分割保存内容を確認してください。');
  }
  const replacement=replaceExternalTender?prepareScopedTenderReplacement(state,replaceExternalTender):replace?prepareScopedRegisterReplacement(state.closedDays[0],replaceExternalHeader):null;
  if(replacement&&!previousStorage.externalEntry.dates.includes(replacement.date))throw new ApiError(409,'history-scope','締め済み営業日を確認してください。');
  const fields = new Map(), compareFields=new Map();
  const entries = [];
  let media,profileResult;
  let inventoryResult,cashResult,printResult,bookingResult;
  let totalBytes = 2; // object braces
  const scheduleEntries=[],scheduleRows={},scheduleChanges=[];let ticketResult=null;
  const masterEntries=[],masterRows={},masterChanges=[],masterRemoved=[];
  const configRuleEntries=[],configRuleRows={},configRuleChanges=[],configRuleRemoved=[];
  const storeConfigEntries=[],storeConfigRows={},storeConfigChanges=[],storeConfigRemoved=[];
  for (const [name,value] of Object.entries(state)) {
    if(streamedArchiveMode&&name==='floorBookings'){
      bookingResult=encodeBookingLedger(value,previousStorage,{promote:normalizeStreamedArchive});entries.push(bookingResult.entry);totalBytes+=sectionCost(bookingResult.entry,entries.length-1);continue;
    }
    if(printLedgerMode&&name==='printDocuments'){
      printResult=encodePrintLedger(value,previousStorage,{promote:normalizePrintLedger,mutation:printMutation});entries.push(printResult.entry);totalBytes+=sectionCost(printResult.entry,entries.length-1);continue;
    }
    if(masterIntegrityMode&&(name==='rolePolicy'||storeConfigSections.includes(name))){
      const {record,change}=encodeStoreConfig(name,value,previousStorage);
      storeConfigEntries.push(record.entry);storeConfigRows[name]=record;if(change)storeConfigChanges.push(change);
      totalBytes+=sectionCost(record.entry,entries.length);entries.push(record.entry);continue;
    }
    if(profileRuleMode&&configRuleSections.includes(name)){
      const encoded=previousStorage?.configRulesOmitted?encodeProjectedRuleSection(name,value,previousStorage,configRuleActivationDate,configRuleMutation):encodeConfigRuleSection(name,value,previousStorage);configRuleEntries.push(encoded.entry);configRuleRows[name]=encoded.rows;configRuleChanges.push(...encoded.changes);configRuleRemoved.push(...encoded.removed);
      totalBytes+=sectionCost(encoded.entry,entries.length);entries.push(encoded.entry);continue;
    }
    if(profileRuleMode&&name==='customers'){
      if(previousStorage?.profilesOmitted){profileResult=encodePartialProfiles(value,previousStorage,editCustomerMediaId);media=profileResult.media;}
      else{
        media=keepMedia?preserveMedia(value,previousStorage,{editCustomerId:editCustomerMediaId,maxBytes:mediaLimit(useEntities)}):splitCustomerMedia(value,{maxBytes:mediaLimit(useEntities)});
        profileResult=encodeFullProfiles(media,previousStorage);
      }
      entries.push(profileResult.entry);totalBytes+=sectionCost(profileResult.entry,entries.length-1);continue;
    }
    if(targetedTicketMode&&masterSections.includes(name)){
      const encoded=encodeMasterSection(name,value,previousStorage,{extended:profileRuleMode,integrity:masterIntegrityMode});
      masterEntries.push(encoded.entry);masterRows[name]=encoded.rows;masterChanges.push(...encoded.changed);masterRemoved.push(...encoded.removed.map(id=>[name,id]));
      totalBytes+=sectionCost(encoded.entry,entries.length);entries.push(encoded.entry);continue;
    }
    if(useNativeTickets&&name==='tickets'){
      ticketResult=encodeNativeTickets(value,state.day,previousStorage,{reset:ticketReset,activeMode:activeTicketMode,activate:normalizeActiveTickets,targeted:targetedTicketMode,activateTargeted:normalizeTargetedTickets,preserveClosedCache:streamedArchiveMode&&state.day.status==='closed'});
      totalBytes+=sectionCost(ticketResult.entry,entries.length);entries.push(ticketResult.entry);continue;
    }
    if(useSchedule&&scheduleSections.includes(name)){
      const encoded=encodeScheduleSection(name,value,previousStorage,{patches:schedulePatches});
      scheduleEntries.push(encoded.entry);scheduleRows[name]=encoded.rows;scheduleChanges.push(...encoded.changes);
      totalBytes+=sectionCost(encoded.entry,entries.length);entries.push(encoded.entry);continue;
    }
    const topAttendance=attendanceOmittedParts.find(part=>part.section===name);
    if(topAttendance){
      if(name!=='castAttendance'||!Array.isArray(value)||value.length)invalidState();
      const entry={name,count:topAttendance.count,bytes:topAttendance.bytes,reversed:false,rowsVersion:1,entityCount:topAttendance.count};
      totalBytes+=sectionCost(entry,entries.length);entries.push(entry);continue;
    }
    if(useEntities&&reservedSection(name))throw entityUnavailable();
    if(useTyped&&name==='cashMovements'){
      cashResult=encodeCashJournal(value,previousStorage,{businessDate:state.day?.date,mutation:cashMutation});
      totalBytes+=sectionCost(cashResult.entry,entries.length);entries.push(cashResult.entry);continue;
    }
    if(useInventory&&name==='movements'){
      const entry=inventoryEntryFor(value,{append:appendInv,previous:inventoryEntryOf(previousStorage)});
      totalBytes+=sectionCost(entry,entries.length);entries.push(entry);
      // Comparison pieces keep the stored (oldest-first) order, as in V5.
      if(!appendInv)compareFields.set(name,chunks(JSON.stringify([...value].reverse())));
      inventoryResult={entry,omitted:appendInv};continue;
    }
    if(preserve&&name==='closedDays'){
      const entry={...previousStorage.externalEntry,dates:[...previousStorage.externalEntry.dates]};
      // The on-disk array is oldest first. A new day's JSON and exactly one
      // separator are appended, while the canonical date list is newest first.
      if(append){entry.bytes+=bytes(JSON.stringify(state.closedDays[0]))+1+(activeArchiveClose?activeArchiveClose.snapshotBytes+Math.max(0,activeArchiveClose.visitCount-1):0);entry.dates.unshift(state.closedDays[0].date);}
      if(replacement){entry.bytes+=replacement.byteDelta;if(!validExternalEntry(entry))invalidState();}
      totalBytes+=sectionCost(entry,entries.length);entries.push(entry);continue;
    }
    // Refunds are appended oldest-first in the relational format so an
    // additional refund never rewrites the previous records' ordinals.
    const refundRelations=streamedArchiveMode&&name==='partialRefunds'&&Array.isArray(value)&&(
      previousStorage?.refundRelations||value.every((row,position)=>{
        try{return Boolean(splitOperationalRecord(operationalRecord(name,position,JSON.stringify(row),true,true)));}
        catch(error){if(!(error instanceof ApiError)||!['operational-compaction-unavailable','operational-relations-unavailable'].includes(error.code))throw error;return false;}
      })
    );
    const cancellationRelations=streamedArchiveMode&&name==='cancelledSettlements'&&Array.isArray(value);
    const reversed = (newestFirst.has(name)||refundRelations||cancellationRelations) && Array.isArray(value);
    if(useMedia&&name==='customers')media=keepMedia?preserveMedia(value,previousStorage,{editCustomerId:editCustomerMediaId,maxBytes:mediaLimit(useEntities)}):splitCustomerMedia(value,{maxBytes:mediaLimit(useEntities)});
    const mediaEntry=useMedia&&name==='customers'?media:null;
    const storedValue=mediaEntry?mediaEntry.customers:reversed?[...value].reverse():value;
    const json = mediaEntry?mediaEntry.json:JSON.stringify(storedValue);
    if (json === undefined) continue;
    const omittedForContainer=omittedParts.filter(part=>part.section===objectChildSection(name,'records')||part.section===objectChildSection(name,'attendance'));
    const omittedBytes=omittedForContainer.reduce((sum,part)=>sum+part.bytes-2,0);
    if(omittedForContainer.some(part=>{const key=part.section===objectChildSection(name,'records')?'records':'attendance';return !Array.isArray(storedValue?.[key])||storedValue[key].length;}))invalidState();
    const sectionBytes = (mediaEntry?mediaEntry.fullBytes:bytes(json))+omittedBytes;
    const entry={name,count:0,bytes:sectionBytes,reversed,...(cancellationRelations&&{cancellationFragments:1}),...(mediaEntry&&{storedBytes:mediaEntry.storedBytes,mediaCount:mediaEntry.mediaCount,mediaBytes:mediaEntry.mediaBytes})};
    totalBytes += sectionCost(entry,entries.length);
    // Bound work even when a huge input will eventually fall back to V2.
    if (totalBytes > (allowLargeHistory&&preserve?storeLimit(useEntities,useMedia,deepRelationsMode)+(useInventory?maxInventoryLedgerBytes:0)+(useTyped?maxCashLedgerBytes:0)+(useRelations?maxPayrollRecordBytes:0)+(useAttendance?maxAttendanceRecordBytes:0)+(useSchedule?maxDailyWorkBytes+maxShiftJournalBytes:0)+(useNativeTickets?maxNativeTicketBytes:0)+(targetedTicketMode?maxMasterBytes:0)+(profileRuleMode?maxProfileBytes+configRuleLimit(targetedConfigRules):0)+(masterIntegrityMode?maxStoreConfigBytes:0)+(printLedgerMode?maxPrintLedgerBytes:0)+(streamedArchiveMode?bookingMaxBytes:0):compact||previousStorage?.format===3?maxFullStateBytes:maxStoreSnapshotBytes)) throw sizeError();
    const virtual=chunks(json);
    compareFields.set(name,cancellationRelations?chunks(JSON.stringify(value)):virtual);
    if(useEntities&&name!=='closedDays'&&Array.isArray(storedValue)){
      let pieces;
      if(name==='tickets'){
        const normalizedTickets=encodeTicketRows(storedValue,json,fields);
        pieces=normalizedTickets.pieces;entry.childCount=normalizedTickets.childCount;
      }else pieces=entityRows(storedValue,json);
      entry.count=pieces.length;entry.rowsVersion=1;entry.entityCount=storedValue.length;
      fields.set(name,pieces);
    }else if(useEntities&&isObject(storedValue)&&Object.values(storedValue).some(Array.isArray)){
      // Labor attendance, cast/staff payroll records and similar object
      // containers store each direct array in a separate record stream.
      if(!validTicketKey(name))throw entityUnavailable();
      const encoded=encodeContainer(storedValue,key=>objectChildSection(name,key),fields,omittedForContainer);
      const pieces=frameRecords([encoded.record]);entry.count=pieces.length;entry.objectRowsVersion=1;entry.childCount=encoded.childCount;
      fields.set(name,pieces);
    }else{entry.count=virtual.length;fields.set(name,virtual);}
    entries.push(entry);
  }
  const wantsNormalized=compact||previousStorage?.format===3;
  if(preserve&&!samePieces(compareFields.get('cancelledSettlements'),previousStorage.compareFields?.get('cancelledSettlements'))
    &&!validScopedCancellation(previousStorage.compareFields?.get('cancelledSettlements'),compareFields.get('cancelledSettlements'),scopedCancellation,previousStorage.externalEntry,state))
    throw new ApiError(409,'history-scope','締め履歴に関係する取消が変更されました。最新のデータを開き直してください。');
  const unchanged=previousStorage?.format===3&&['closedDays','cancelledSettlements'].every(name=>samePieces(compareFields.get(name),previousStorage.compareFields?.get(name)));
  const normalized=preserve||wantsNormalized&&(unchanged||normalizableClosedHistory(state));
  if(compact&&!normalized)throw new ApiError(422,'history-compaction-unavailable','分割保存できない旧営業日があるか、締め済み営業日がありません。元データは保持されています。');
  if(useMedia&&(!normalized||!media))throw new ApiError(422,'customer-media-unavailable','顧客画像を分割保存できません。元データは保持されています。');
  if(useInventory&&!normalized)throw inventoryUnavailable();
  if(useInventory&&!inventoryResult){
    const entry=appendInv?{...inventoryEntryOf(previousStorage)}:inventoryEntryFor([],{});
    if(!validInventoryEntry(entry))throw inventoryUnavailable();
    totalBytes+=sectionCost(entry,entries.length);entries.push(entry);
    if(!appendInv)compareFields.set('movements',chunks('[]'));
    inventoryResult={entry};
  }
  let externalEntry;
  if(normalized){
    externalEntry=entries.find(({name})=>name==='closedDays');
    if(!externalEntry)invalidState();
    if(!preserve){externalEntry.external='closed-ledger';externalEntry.count=0;externalEntry.dates=state.closedDays.map(({date})=>date);fields.delete('closedDays');}
  }
  if(previousStorage?.cashNormalized&&!cashResult)throw new ApiError(409,'cash-ledger-scope','入出金台帳を削除できません。');
  if(previousStorage?.scheduleEntries?.some(entry=>!scheduleEntries.some(next=>next.name===entry.name))||schedulePatches.some(p=>!scheduleEntries.some(entry=>entry.name===p.section)))invalidState();
  if(targetedTicketMode){
    if(!validMasterEntries(masterEntries,masterIntegrityMode,deepRelationsMode)||!['menu','cast','stock','tables'].every(k=>masterEntries.some(e=>e.name===k)))throw sizeError();
    for(const prior of previousStorage?.masterEntries??[])if(!masterEntries.some(e=>e.name===prior.name)){
      if(previousStorage.mastersOmitted)invalidState();
      masterRemoved.push(...(previousStorage.masterRows[prior.name]??[]).map(row=>[prior.name,row.id]));
    }
  }
  const refundRelations=entries.some(entry=>entry.name==='partialRefunds'&&entry.reversed);
  const cancellationRelations=entries.some(entry=>entry.name==='cancelledSettlements'&&entry.reversed);
  const typedFields=useTyped?operationalRowsFromFields(fields,useRelations,refundRelations,cancellationRelations,cancellationRelations):null,typedCount=typedFields?[...typedFields.values()].reduce((sum,rows)=>sum+rows.length,0)+omittedParts.reduce((sum,part)=>sum+part.count,0):0;
  const payrollParts=useRelations?[...payrollPartsFromFields(typedFields),...payrollOmittedParts]:[];
  const attendanceParts=useAttendance?[...attendancePartsFromFields(typedFields),...attendanceOmittedParts]:[];
  if(useRelations&&!validPayrollParts(payrollParts))throw sizeError();
  if(omittedParts.some(part=>!entries.some(entry=>part.section===objectChildSection(entry.name,'records')||part.section===objectChildSection(entry.name,'attendance')||part.section===entry.name)))invalidState();
  if(useAttendance&&!validAttendanceParts(attendanceParts))throw sizeError();
  const relationStats=useRelations?validateRelationalFields(typedFields):null;
  if(relationStats){
    relationStats.relationCellCount+=omittedParts.reduce((sum,p)=>sum+p.cells,0);
    relationStats.relationRecordBytes+=omittedParts.reduce((sum,p)=>sum+p.recordBytes,0);
  }
  if(useNativeTickets&&!ticketResult||profileRuleMode&&!profileResult||previousStorage?.printEntry&&!printResult||previousStorage?.bookingEntry&&!bookingResult)invalidState();
  if(profileRuleMode){if(!validConfigRuleEntries(configRuleEntries,targetedConfigRules))throw sizeError();if(previousStorage?.configRulesOmitted&&(previousStorage.configRuleEntries.some(prior=>!configRuleEntries.some(e=>e.name===prior.name))||configRuleEntries.some(e=>!previousStorage.configRuleEntries.some(prior=>prior.name===e.name)&&!(configRuleMutation&&(e.name===configRuleMutation.section||e.name==='calculationSettings'&&configRuleMutation.section==='calculationRuleHistory')))))invalidState();for(const prior of previousStorage?.configRuleEntries??[])if(!configRuleEntries.some(e=>e.name===prior.name))configRuleRemoved.push(...(previousStorage.configRuleRows[prior.name]??[]));}
  if(masterIntegrityMode){
    if(!validStoreConfigEntries(storeConfigEntries,deepRelationsMode))throw sizeError();
    for(const old of previousStorage?.storeConfigEntries??[])if(!storeConfigEntries.some(e=>e.name===old.name)){
      if(previousStorage.storeConfigRows[old.name]?.omitted)invalidState();storeConfigRemoved.push(old.name);
    }
  }
  const typed=useTyped?{typedNormalized:true,...(streamedArchiveMode&&{streamedArchiveMode:true,normalizeStreamedArchive,...(bookingResult&&{bookingEntry:bookingResult.entry,bookingChanges:bookingResult.changes,bookingConvert:bookingResult.convert,bookingLoadedRows:bookingResult.rows??[],...(bookingResult.omitted&&{bookingsOmitted:true})})}),...(printLedgerMode&&{printLedgerMode:true,...(printResult&&{printEntry:printResult.entry,printChanges:printResult.changes,printConvert:printResult.convert,printLoadedRows:printResult.rows??[],...(printResult.omitted&&{printOmitted:true})})}),typedRowCount:typedCount,typedFields,...(refundRelations&&{refundRelations}),...(useRelations&&{relationalNormalized:true,...relationStats,payrollParts,...(payrollOmittedParts.length&&{payrollOmittedParts}),...(payrollRecordPatch&&{payrollRecordPatch}),...(useAttendance&&{attendanceNormalized:true,attendanceParts,...(attendanceOmittedParts.length&&{attendanceOmittedParts}),...(attendanceRecordPatches.length&&{attendanceRecordPatches})}),...(useSchedule&&{scheduleNormalized:true,scheduleEntries,scheduleRows,scheduleChanges,...(previousStorage?.scheduleOmitted&&{scheduleOmitted:true})})}),
    ...(profileResult&&{configRuleEntries,configRuleRows,configRuleChanges,configRuleRemoved,...(targetedConfigRules&&{targetedConfigRules:true}),...(previousStorage?.configRulesOmitted&&{configRulesOmitted:true}),profileEntry:profileResult.entry,profileRows:profileResult.rows,profileChanges:profileResult.changes,profilePatches:profileResult.patches,profileRemoved:profileResult.removed,...(previousStorage?.profilesOmitted&&{profilesOmitted:true})}),
    ...(masterIntegrityMode&&{masterIntegrityMode:true,...(deepRelationsMode&&{deepRelationsMode:true,normalizeDeepRelations}),storeConfigEntries,storeConfigRows,storeConfigChanges,storeConfigRemoved,...(previousStorage?.storeConfigOmitted&&{storeConfigOmitted:true}),...(previousStorage?.masterDetailsOmitted&&{masterDetailsOmitted:true})}),
    ...(targetedTicketMode&&{masterEntries,masterRows,masterChanges,masterRemoved,...(previousStorage?.mastersOmitted&&{mastersOmitted:true})}),
    ...(ticketResult&&{nativeTickets:true,...(activeTicketMode&&{activeTicketMode:true}),...(ticketResult.closedOmitted&&{ticketsOmitted:true}),...(ticketResult.activeOmitted&&{activeTicketsOmitted:true}),...(ticketResult.targetedOmitted&&{targetedTicketsOmitted:true}),...(activeArchiveClose&&{activeArchiveClose}),ticketEntry:ticketResult.entry,ticketRows:ticketResult.rows,ticketChanges:ticketResult.changes,ticketRemoved:ticketResult.removed,...(ticketResult.reset&&{ticketReset:true})}),...(cashResult&&{cashNormalized:true,cashEntry:cashResult.entry,cashBytes:cashResult.entry.bytes,cashCount:cashResult.entry.cashCount,cashLoadedRows:cashResult.rows,cashChangedRows:cashResult.changed,...(cashResult.omitted&&{cashOmitted:true})})}:null;
  limits(totalBytes,externalEntry?.bytes??0,normalized,allowLargeHistory&&preserve,media,useEntities,inventoryResult?.entry.bytes??0,cashResult?.entry.bytes??0,useTyped,payrollPartBytes(payrollParts),useRelations,attendancePartBytes(attendanceParts),useAttendance,scheduleBytes(scheduleEntries),useSchedule,ticketResult?.entry.bytes??0,useNativeTickets,masterBytes(masterEntries),targetedTicketMode,customerProfileBytes(profileResult?.entry),profileRuleMode,configRuleBytes(configRuleEntries),profileRuleMode?configRuleLimit(targetedConfigRules):0,storeConfigBytes(storeConfigEntries),masterIntegrityMode,deepRelationsMode,printResult?.entry.bytes??0,printLedgerMode,bookingResult?.entry.bytes??0,streamedArchiveMode);
  const manifest = (streamedArchiveMode?streamedArchiveManifestPrefix:printLedgerMode?printLedgerManifestPrefix:deepRelationsMode?deepRelationsManifestPrefix:masterIntegrityMode?masterIntegrityManifestPrefix:targetedConfigRules?targetedConfigRuleManifestPrefix:profileRuleMode?profileRuleManifestPrefix:targetedTicketMode?targetedTicketManifestPrefix:activeTicketMode?activeTicketManifestPrefix:useNativeTickets?nativeTicketManifestPrefix:useSchedule?scheduleManifestPrefix:useAttendance?attendanceManifestPrefix:useRelations?relationalManifestPrefix:useTyped?operationalManifestPrefix:useEntities?entitySectionManifestPrefix:useMedia?customerMediaManifestPrefix:normalized?normalizedSectionManifestPrefix:sectionManifestPrefix) + JSON.stringify({entries,totalBytes,...(useTyped&&{typedCount}),...(relationStats??{}),...(useRelations&&{payrollParts}),...(useAttendance&&{attendanceParts})});
  // The table row limit is 2 MB; cap metadata independently even for unusual imported keys.
  if (bytes(manifest) > 600_000) throw new ApiError(413,'store-size','店舗データの項目数が保存容量を超えています。');
  return normalized?{...normalizedStorage(manifest,fields,totalBytes,compareFields,externalEntry,preserve,media,useEntities?entityMetrics(entries):null,inventoryResult,typed),...(append&&{appendedExternalDate:state.closedDays[0].date}),...(appendInv&&inventoryResult?{appendedInventoryCount:state.movements?.length??0}:{}),...(replacement&&(replaceExternalTender?{replacedExternalTender:replacement}:{replacedExternalHeader:replacement}))}:{manifest,fields,totalBytes,format:2};
}

function invalidState() {
  throw new ApiError(503,'state-incomplete','店舗データの保存内容を確認できません。データの変更はせず、管理者に連絡してください。');
}

function contiguous(rows) {
  if (rows.some(({position,payload},index)=>position !== index || typeof payload !== 'string' || payload.length === 0)) invalidState();
  return rows.map(({payload})=>payload);
}

function parseManifest(manifest,{revision,ledgerSourceRevision,ledgerFormat,ledgerOmittedDays}={}){
  if(typeof manifest!=='string'||bytes(manifest)>600_000)invalidState();
  const normalized=isNormalizedManifest(manifest);
  const mediaNormalized=isMediaNormalizedManifest(manifest);
  const entityNormalized=isEntityNormalizedManifest(manifest),typedNormalized=isOperationalManifest(manifest),relationalNormalized=isRelationalManifest(manifest),attendanceNormalized=isAttendanceManifest(manifest),scheduleNormalized=isScheduleManifest(manifest),nativeTickets=isNativeTicketManifest(manifest),activeTicketMode=isActiveTicketManifest(manifest);
  if(!normalized&&!manifest.startsWith(sectionManifestPrefix))invalidState();
  const {entries,totalBytes,typedCount,relationCellCount,relationRecordBytes,payrollParts,attendanceParts}=JSON.parse(manifest.slice((normalized?normalizedSectionManifestPrefix:sectionManifestPrefix).length));
  if(attendanceNormalized&&!validAttendanceParts(attendanceParts)||!attendanceNormalized&&attendanceParts!==undefined)invalidState();
  if(relationalNormalized&&(!Number.isSafeInteger(relationCellCount)||relationCellCount<typedCount||!Number.isSafeInteger(relationRecordBytes)||relationRecordBytes<typedCount||!validPayrollParts(payrollParts))||!relationalNormalized&&(relationCellCount!==undefined||relationRecordBytes!==undefined||payrollParts!==undefined))invalidState();
  if(!Array.isArray(entries)||!Number.isSafeInteger(totalBytes)||totalBytes<2||typedNormalized&&(!Number.isSafeInteger(typedCount)||typedCount<0)||!typedNormalized&&typedCount!==undefined)invalidState();
  const names=new Set();let measured=2;const external=[];let mediaEntry;
  for(const [index,entry] of entries.entries()){
    if(!entry||typeof entry.name!=='string'||names.has(entry.name)||!Number.isSafeInteger(entry.bytes)||entry.bytes<1||
      !Number.isSafeInteger(entry.count)||typeof entry.reversed!=='boolean'||(entry.reversed&&!newestFirst.has(entry.name)&&!(['partialRefunds','cancelledSettlements'].includes(entry.name)&&isStreamedArchiveManifest(manifest)&&entry.rowsVersion===1&&entry.external===undefined)))invalidState();
    if(entry.external!==undefined){
      if(entry.name==='closedDays'){if(!validExternalEntry(entry))invalidState();}
      else if(entry.name==='movements'){if(!validInventoryEntry(entry))invalidState();}
      else if(entry.name==='floorBookings'){if(!isStreamedArchiveManifest(manifest)||!validBookingEntry(entry))invalidState();}
      else if(entry.name==='printDocuments'){if(!isPrintLedgerManifest(manifest)||!validPrintEntry(entry))invalidState();}
      else if(entry.name==='cashMovements'){if(!typedNormalized||!validCashEntry(entry))invalidState();}
      else if(['store-settings-ledger','role-policy-ledger'].includes(entry.external)){if(!isMasterIntegrityManifest(manifest)||!validStoreConfigEntry(entry))invalidState();}
      else if(entry.external==='config-rule-ledger'){if(!isProfileRuleManifest(manifest)||!validConfigRuleEntry(entry))invalidState();}
      else if(entry.external==='customer-profiles'){if(!isProfileRuleManifest(manifest)||!validProfileEntry(entry))invalidState();}
      else if(entry.external==='master-catalog'){if(!isTargetedTicketManifest(manifest)||!validMasterEntry(entry))invalidState();}
      else if(entry.name==='tickets'){if(!nativeTickets||!validNativeTicketEntry(entry))invalidState();}
      else if(scheduleSections.includes(entry.name)){if(!scheduleNormalized||!validScheduleEntry(entry))invalidState();}
      else invalidState();
      external.push(entry);
    }
    else if(entry.count<1||isStreamedArchiveManifest(manifest)&&entry.name==='floorBookings'||isPrintLedgerManifest(manifest)&&entry.name==='printDocuments'||scheduleNormalized&&scheduleSections.includes(entry.name)||nativeTickets&&entry.name==='tickets'||isTargetedTicketManifest(manifest)&&masterSections.includes(entry.name)||isProfileRuleManifest(manifest)&&configRuleSections.includes(entry.name)||isMasterIntegrityManifest(manifest)&&(entry.name==='rolePolicy'||storeConfigSections.includes(entry.name)))invalidState();
    if(entry.cancellationFragments!==undefined&&(entry.name!=='cancelledSettlements'||entry.cancellationFragments!==1||
      !entry.reversed||!isStreamedArchiveManifest(manifest)))invalidState();
    if(entityNormalized&&reservedSection(entry.name))invalidState();
    if(entry.rowsVersion!==undefined||entry.entityCount!==undefined){
      if(!entityNormalized||entry.external!==undefined||entry.objectRowsVersion!==undefined||entry.rowsVersion!==1||!Number.isSafeInteger(entry.entityCount)||entry.entityCount<0||entry.count<Math.max(1,entry.entityCount)||
        (entry.entityCount===0&&entry.count!==1)||entry.count>entry.bytes)invalidState();
      if(entry.name==='tickets'){
        if(!Number.isSafeInteger(entry.childCount)||entry.childCount<0||entry.entityCount+entry.childCount>entry.bytes)invalidState();
      }else if(entry.childCount!==undefined)invalidState();
    }else if(entry.objectRowsVersion!==undefined){
      if(!entityNormalized||entry.external!==undefined||entry.objectRowsVersion!==1||!validTicketKey(entry.name)||entry.reversed||entry.count>entry.bytes||
        !Number.isSafeInteger(entry.childCount)||entry.childCount<0||entry.childCount>entry.bytes||['tickets','customers'].includes(entry.name))invalidState();
    }else if(!(isProfileRuleManifest(manifest)&&entry.external==='customer-profiles')&&(entry.childCount!==undefined||entityNormalized&&['tickets','customers'].includes(entry.name)&&!(nativeTickets&&entry.name==='tickets'&&entry.external==='live-ticket-ledger')))invalidState();
    if(mediaNormalized&&entry.name==='customers'){
      if(entry.external&&(!isProfileRuleManifest(manifest)||entry.external!=='customer-profiles')||entry.reversed||!Number.isSafeInteger(entry.storedBytes)||entry.storedBytes<2||entry.storedBytes>entry.bytes||
        !Number.isSafeInteger(entry.mediaCount)||entry.mediaCount<0||!Number.isSafeInteger(entry.mediaBytes)||entry.mediaBytes<0||entry.mediaBytes>mediaLimit(entityNormalized)||
        entry.mediaCount*40>entry.mediaBytes||entry.mediaBytes>entry.mediaCount*12000||entry.bytes-entry.storedBytes>entry.mediaBytes||
        (entry.mediaCount===0&&entry.bytes!==entry.storedBytes))invalidState();
      mediaEntry=entry;
    }else if(entry.storedBytes!==undefined||entry.mediaCount!==undefined||entry.mediaBytes!==undefined)invalidState();
    names.add(entry.name);measured+=sectionCost(entry,index);
    if(!Number.isSafeInteger(measured))invalidState();
  }
  const configRuleEntries=external.filter(entry=>entry.external==='config-rule-ledger');
  const bookingEntry=external.find(e=>e.external==='booking-ledger');
  const streamedArchiveMode=isStreamedArchiveManifest(manifest),printLedgerMode=isPrintLedgerManifest(manifest),printEntry=external.find(e=>e.external==='print-ledger');
  const targetedConfigRules=isTargetedConfigRuleManifest(manifest),masterIntegrityMode=isMasterIntegrityManifest(manifest),deepRelationsMode=isDeepRelationsManifest(manifest),storeConfigEntries=external.filter(e=>['store-settings-ledger','role-policy-ledger'].includes(e.external));
  if(!validStoreConfigEntries(storeConfigEntries,deepRelationsMode)||!masterIntegrityMode&&storeConfigEntries.length)invalidState();
  if(!validConfigRuleEntries(configRuleEntries,targetedConfigRules))invalidState();
  const profileEntry=external.find(entry=>entry.external==='customer-profiles');
  if(isProfileRuleManifest(manifest)!==Boolean(profileEntry))invalidState();
  const masterEntries=external.filter(entry=>entry.external==='master-catalog');
  if(masterEntries.some(e=>Boolean(e.ruleCounts)!==(isProfileRuleManifest(manifest)&&['menu','cast'].includes(e.name))))invalidState();
  if(!validMasterEntries(masterEntries,masterIntegrityMode,deepRelationsMode)||isTargetedTicketManifest(manifest)&&!['menu','cast','stock','tables'].every(k=>masterEntries.some(e=>e.name===k))||!isTargetedTicketManifest(manifest)&&masterEntries.length)invalidState();
  const scheduleEntries=external.filter(entry=>entry.external==='work-schedule'),ticketEntry=external.find(entry=>entry.external==='live-ticket-ledger');
  if(nativeTickets!==Boolean(ticketEntry)||activeTicketMode!==Boolean(ticketEntry?.active)||isTargetedTicketManifest(manifest)!==Boolean(ticketEntry?.targeted))invalidState();
  const closedExternal=external.filter(entry=>entry.name==='closedDays'),inventoryExternal=external.filter(entry=>entry.name==='movements'),cashExternal=external.filter(entry=>entry.name==='cashMovements');
  if(measured!==totalBytes||!names.has('day')||!names.has('tickets')||
    (normalized?(closedExternal.length!==1||inventoryExternal.length>1||!Number.isSafeInteger(revision)||revision<1||ledgerSourceRevision!==revision||ledgerFormat!==1||ledgerOmittedDays!==0):external.length!==0)||mediaNormalized&&!mediaEntry||typedNormalized&&inventoryExternal.length!==1||cashExternal.length>1)invalidState();
  return {entries,totalBytes,normalized,externalEntry:closedExternal[0],inventoryEntry:inventoryExternal[0],cashEntry:cashExternal[0],mediaEntry,entities:entityNormalized?entityMetrics(entries):null,typedNormalized,typedCount,relationalNormalized,relationCellCount,relationRecordBytes,payrollParts,attendanceNormalized,attendanceParts,scheduleNormalized,scheduleEntries,nativeTickets,ticketEntry,activeTicketMode,masterEntries,profileEntry,configRuleEntries,targetedConfigRules,masterIntegrityMode,deepRelationsMode,storeConfigEntries,printLedgerMode,printEntry,streamedArchiveMode,bookingEntry};
}

// Read-only guard metadata from the manifest. It makes no assertion that the
// omitted live or history rows themselves are intact. Page and full reads
// continue validating their own payloads.
export function storageUsageFromManifest(manifest,metadata){
  try{
    const {totalBytes,normalized,externalEntry,mediaEntry,entities,inventoryEntry,cashEntry,typedNormalized,typedCount,relationalNormalized,relationCellCount,relationRecordBytes,payrollParts,attendanceNormalized,attendanceParts,scheduleNormalized,scheduleEntries,nativeTickets,ticketEntry,activeTicketMode,masterEntries,profileEntry,configRuleEntries,targetedConfigRules,masterIntegrityMode,deepRelationsMode,storeConfigEntries,printLedgerMode,printEntry,streamedArchiveMode,bookingEntry}=parseManifest(manifest,metadata);
    return storeStorageUsage({totalBytes,format:normalized?3:2,normalizedHistoryBytes:externalEntry?.bytes,...(entities??{}),...(mediaEntry&&{mediaNormalized:true,mediaBytes:mediaEntry.mediaBytes,mediaCount:mediaEntry.mediaCount}),...(inventoryEntry&&{inventoryNormalized:true,inventoryBytes:inventoryEntry.bytes,inventoryCount:inventoryEntry.movementCount}),...(typedNormalized&&{typedNormalized:true,typedRowCount:typedCount,...(relationalNormalized&&{relationalNormalized,relationCellCount,relationRecordBytes,payrollParts,...(attendanceNormalized&&{attendanceNormalized,attendanceParts}),...(scheduleNormalized&&{scheduleNormalized,scheduleEntries}),...(nativeTickets&&{nativeTickets,ticketEntry,activeTicketMode}),...(masterEntries.length&&{masterEntries}),...(profileEntry&&{profileEntry,configRuleEntries,targetedConfigRules}),...(masterIntegrityMode&&{masterIntegrityMode,deepRelationsMode,storeConfigEntries,printLedgerMode,printEntry,streamedArchiveMode,bookingEntry})})}),...(cashEntry&&{cashNormalized:true,cashBytes:cashEntry.bytes,cashCount:cashEntry.cashCount})});
  }catch(error){if(error instanceof ApiError)throw error;invalidState();}
}

// rows from both tables must originate in the same database snapshot. The legacy marker
// deliberately is NOT JSON: an older Worker fails closed rather than opening an empty demo.
export function decodeStoreSections(legacyRows,sectionRows,revision,{historyRows=[],mediaRows=[],inventoryRows=[],operationalRows=[],cashRows=[],ledgerSourceRevision,ledgerFormat,ledgerOmittedDays,omitExternalHistory=false,omitCustomerMedia=false,omitInventory=false,omitCashHistory=false,omitPayrollRecords=false,omitAttendanceRecords=false,scheduleRows=[],omitSchedule=false,ticketRows=[],omitTickets=false,omitActiveTickets=false,omitTargetedTickets=false,masterRows=[],omitMasterArchive=false,profileRows=[],omitProfiles=false,configRuleRows=[],omitConfigRules=false,omitMasterDetails=false,storeConfigRows=[],omitStoreConfig=false,printRows=[],omitPrintHistory=false,bookingRows=[],omitBookingHistory=false,allowLargeRestore=false}={}) {
  try {
    const legacy = contiguous(legacyRows);
    if (!legacy.length && !sectionRows.length && revision === 0) return null;
    if (!legacy.length || revision <= 0) invalidState();
    const normalized=isNormalizedManifest(legacy[0]);
    if (!normalized&&!legacy[0].startsWith(sectionManifestPrefix)) {
      if (sectionRows.length||historyRows.length||mediaRows.length||inventoryRows.length||operationalRows.length||cashRows.length) invalidState();
      const json = legacy.join('');
      const state = JSON.parse(json);
      if (!state?.day || !Array.isArray(state?.tickets)) invalidState();
      return {state,storage:{format:1,legacy,totalBytes:bytes(json)}};
    }
    if (legacy.length !== 1) invalidState();
    const manifest = legacy[0];
    const {entries,totalBytes,externalEntry,mediaEntry,entities,inventoryEntry,cashEntry,typedNormalized,typedCount,relationalNormalized,relationCellCount,relationRecordBytes,payrollParts,attendanceNormalized,attendanceParts,scheduleNormalized,scheduleEntries,nativeTickets,ticketEntry,activeTicketMode,masterEntries,profileEntry,configRuleEntries,targetedConfigRules,masterIntegrityMode,deepRelationsMode,storeConfigEntries,printLedgerMode,printEntry,streamedArchiveMode,bookingEntry}=parseManifest(manifest,{revision,ledgerSourceRevision,ledgerFormat,ledgerOmittedDays});
    const partial=normalized&&omitExternalHistory===true;
    const bookingPartial=Boolean(bookingEntry&&partial&&omitBookingHistory),bookingData=bookingEntry?decodeBookingLedger(bookingEntry,bookingRows,{omit:bookingPartial}):[];
    if(!bookingEntry&&bookingRows.length)invalidState();
    const printPartial=Boolean(printEntry&&partial&&omitPrintHistory),printData=printEntry?decodePrintLedger(printEntry,printRows,{omit:printPartial}):[];
    if(!printEntry&&printRows.length)invalidState();
    const configPartial=Boolean(partial&&targetedConfigRules&&omitConfigRules&&configRuleBytes(configRuleEntries)>=configRuleOmissionThreshold);
    const configData=decodeConfigRules(configRuleEntries,configRuleRows,{targeted:targetedConfigRules,omit:configPartial});
    const profilePartial=Boolean(profileEntry&&partial&&omitProfiles&&customerProfileBytes(profileEntry)>=profileOmissionThreshold);
    const profileData=profileEntry?decodeProfiles(profileEntry,profileRows,{omit:profilePartial,mediaRows,omitMedia:omitCustomerMedia}):null;
    if(!profileEntry&&profileRows.length)invalidState();
    const masterPartial=Boolean(masterEntries.length&&partial&&omitMasterArchive&&masterArchivedBytes(masterEntries)>=masterOmissionThreshold);
    const masterDetailPartial=Boolean(partial&&masterIntegrityMode&&omitMasterDetails&&masterDetailsShouldOmit(masterEntries)),storeConfigPartial=Boolean(partial&&masterIntegrityMode&&omitStoreConfig&&storeConfigShouldOmit(storeConfigEntries));
    const settingData=decodeStoreConfigs(storeConfigEntries,storeConfigRows,{omit:storeConfigPartial,deepRelationsMode});
    const catalogData=masterEntries.length?decodeMasterCatalog(masterEntries,masterRows,{omitArchive:masterPartial,omitDetails:masterDetailPartial,integrity:masterIntegrityMode,deepRelationsMode}):{};
    if(!masterEntries.length&&masterRows.length)invalidState();
    const schedulePartial=scheduleNormalized&&partial&&omitSchedule&&scheduleBytes(scheduleEntries)>=scheduleOmissionThreshold;
    if(!scheduleNormalized&&scheduleRows.length)invalidState();
    const scheduleData=scheduleNormalized?decodeScheduleSections(scheduleEntries,scheduleRows,{omitted:schedulePartial}):null;
    const ticketPartial=nativeTickets&&partial&&omitTickets&&ticketEntry.dayStatus==='closed'&&ticketEntry.bytes>=closedTicketOmissionThreshold;
    const targetedTicketPartial=Boolean(ticketEntry?.targeted&&partial&&omitTargetedTickets&&ticketEntry.dayStatus==='open'&&activeTicketBytes(ticketEntry)>=targetedTicketThreshold);
    const activeTicketPartial=activeTicketMode&&partial&&omitActiveTickets&&ticketEntry.dayStatus==='open'&&ticketEntry.bytes>=activeTicketOmissionThreshold&&ticketEntry.ticketCount>ticketEntry.active.ticketCount;
    if(!nativeTickets&&ticketRows.length)invalidState();
    const ticketData=nativeTickets?decodeNativeTickets(ticketEntry,ticketRows,{omitted:ticketPartial,activeOnly:activeTicketPartial,targetedOmitted:targetedTicketPartial}):null;
    const payrollOmittedParts=relationalNormalized&&partial&&omitPayrollRecords&&payrollPartBytes(payrollParts)>=payrollOmissionThreshold?payrollParts:[];
    const attendanceOmittedParts=attendanceNormalized&&partial&&omitAttendanceRecords&&attendancePartBytes(attendanceParts)>=attendanceOmissionThreshold?attendanceParts:[];
    const omittedParts=[...payrollOmittedParts,...attendanceOmittedParts];
    if(omittedParts.length&&operationalRows.some(row=>omittedParts.some(part=>row.section===part.section)))invalidState();
    const cashPartial=Boolean(cashEntry&&omitCashHistory===true);
    if(cashPartial&&!partial||!cashEntry&&cashRows.length||!typedNormalized&&operationalRows.length)invalidState();
    const refundRelations=streamedArchiveMode&&entries.some(entry=>entry.name==='partialRefunds'&&entry.reversed);
    const cancellationRelations=streamedArchiveMode&&entries.some(entry=>entry.name==='cancelledSettlements'&&entry.reversed);
    const cancellationFragments=cancellationRelations&&entries.some(entry=>entry.name==='cancelledSettlements'&&entry.cancellationFragments===1);
    if(typedNormalized){
      if(operationalRows.some(row=>row.payload.startsWith('["V8",')!==relationalNormalized))invalidState();
      sectionRows=mergeOperationalFields(sectionRows,operationalRows,typedCount-omittedParts.reduce((sum,part)=>sum+part.count,0),relationalNormalized,refundRelations,cancellationRelations,cancellationFragments);
    }
    const mediaPartial=Boolean(mediaEntry&&omitCustomerMedia===true);
    const inventoryPartial=Boolean(inventoryEntry&&omitInventory===true);
    if(mediaPartial&&!partial||(!mediaEntry||mediaPartial)&&mediaRows.length)invalidState();
    if((!inventoryEntry||inventoryPartial)&&inventoryRows.length)invalidState();
    if(!partial&&totalBytes>maxFullStateBytes){
      // Only the independent Node restore command opts in. Production HTTP
      // requests never allocate a >24MiB complete compatibility state.
      // Omitting the external inventory ledger shrinks the assembled state by
      // exactly its manifest bytes, so it may lawfully come back under.
      if(inventoryPartial&&totalBytes-inventoryEntry.bytes<=maxFullStateBytes){/* assembled state fits without the ledger */}
      else if(!normalized||allowLargeRestore!==true||inventoryPartial)throw new ApiError(413,'full-state-size','店舗データの全量表示上限を超えています。履歴は個別に確認してください。');
      else limits(totalBytes,externalEntry.bytes,true,true,mediaEntry,Boolean(entities),inventoryEntry?.bytes??0,cashEntry?.bytes??0,typedNormalized,payrollPartBytes(payrollParts),relationalNormalized,attendancePartBytes(attendanceParts),attendanceNormalized,scheduleBytes(scheduleEntries),scheduleNormalized,ticketEntry?.bytes??0,nativeTickets,masterBytes(masterEntries),masterEntries.length>0,customerProfileBytes(profileEntry),Boolean(profileEntry),configRuleBytes(configRuleEntries),profileEntry?configRuleLimit(targetedConfigRules):0,storeConfigBytes(storeConfigEntries),masterIntegrityMode,deepRelationsMode,printEntry?.bytes??0,printLedgerMode,bookingEntry?.bytes??0,streamedArchiveMode);
    }
    if((partial||!normalized)&&historyRows.length)invalidState();
    const grouped = new Map();
    for (const row of sectionRows) {
      if (typeof row.section !== 'string') invalidState();
      if (!grouped.has(row.section)) grouped.set(row.section,[]);
      grouped.get(row.section).push(row);
    }
    if (!entities&&grouped.size !== entries.length-(normalized?entries.filter(entry=>entry.external).length:0)) invalidState();
    const fields = new Map(),compareFields=new Map();
    const consumed=new Set();
    const archived=normalized&&!partial?reconstructClosedHistory(historyRows,externalEntry.dates):null;
    const values = [];let media;
    for (const entry of entries) {
      if(entry.external){
        if(grouped.has(entry.name))invalidState();
        if(entry.name==='floorBookings'){values.push([entry.name,bookingData.map(row=>row.value)]);continue;}
        if(entry.name==='printDocuments'){values.push([entry.name,printData.map(row=>row.value)]);continue;}
        if(entry.name==='cashMovements'){values.push([entry.name,null]);continue;}
        if(['store-settings-ledger','role-policy-ledger'].includes(entry.external)){values.push([entry.name,settingData[entry.name].value]);continue;}
        if(entry.external==='config-rule-ledger'){values.push([entry.name,configRuleValue(entry.name,configData[entry.name])]);continue;}
        if(entry.external==='customer-profiles'){values.push([entry.name,profileData.values]);media=profileData.media;continue;}
        if(entry.external==='master-catalog'){values.push([entry.name,catalogData[entry.name].map(row=>row.value)]);continue;}
        if(entry.external==='live-ticket-ledger'){values.push(['tickets',ticketData.map(row=>row.value)]);continue;}
        if(entry.external==='work-schedule'){values.push([entry.name,scheduleData[entry.name].map(row=>row.value)]);continue;}
        if(entry.name==='movements'){
          if(inventoryPartial){values.push([entry.name,[]]);continue;}
          // Ledger payloads arrive oldest-first (ordinal order); the state
          // array is newest-first. Byte and count checks pin the exact array.
          const payloads=inventoryRows.map(row=>{if(typeof row?.payload!=='string')invalidState();return row.payload;});
          if(payloads.length!==entry.movementCount)invalidState();
          const json=arrayJson(payloads);
          if(bytes(json)!==entry.bytes)invalidState();
          values.push([entry.name,payloads.map(parseRecord).reverse()]);
          compareFields.set(entry.name,chunks(json));continue;
        }
        if(partial){values.push([entry.name,[]]);continue;}
        const json=JSON.stringify([...archived.closedDays].reverse());
        if(bytes(json)!==entry.bytes)invalidState();
        // The validated reconstruction is already the desired array. Avoid
        // parsing a second copy of the complete normalized history.
        values.push([entry.name,archived.closedDays]);compareFields.set(entry.name,chunks(json));continue;
      }
      const topAttendance=attendanceOmittedParts.find(part=>part.section===entry.name);
      if(topAttendance){
        if(entry.name!=='castAttendance'||grouped.has(entry.name)||entry.count!==topAttendance.count||entry.entityCount!==topAttendance.count||entry.bytes!==topAttendance.bytes||entry.rowsVersion!==1||entry.reversed)invalidState();
        values.push([entry.name,[]]);continue;
      }
      if(!grouped.has(entry.name))invalidState();
      consumed.add(entry.name);
      const pieces=contiguous(grouped.get(entry.name));
      if (pieces.length !== entry.count) invalidState();
      let decoded=entry.rowsVersion===1?(entry.name==='tickets'?decodeTicketRows(pieces,entry,grouped,fields,consumed):decodeEntityRows(pieces,entry.entityCount)):null;
      if(entry.objectRowsVersion===1){
        const container=decodeContainer(unframeRecords(pieces,1)[0],(_header,key)=>objectChildSection(entry.name,key),grouped,fields,consumed,omittedParts);
        if(container.childCount!==entry.childCount||!Object.values(container.header).some(Array.isArray))invalidState();
        decoded={parsed:container.header,json:JSON.stringify(container.header),omittedBytes:container.omittedBytes};
      }
      const json = decoded?decoded.json:pieces.join('');
      if (bytes(json)+(decoded?.omittedBytes??0) !== (entry===mediaEntry?entry.storedBytes:entry.bytes)) invalidState();
      const parsed=decoded?decoded.parsed:JSON.parse(json);
      if (entry.reversed&&!Array.isArray(parsed)||entities&&!decoded&&(Array.isArray(parsed)||isObject(parsed)&&Object.values(parsed).some(Array.isArray))) invalidState();
      if(entry===mediaEntry){
        media=decodeCustomerMedia(parsed,mediaRows,{omit:mediaPartial,maxBytes:mediaLimit(Boolean(entities))});
        if(media.fullBytes!==entry.bytes||media.storedBytes!==entry.storedBytes||media.mediaCount!==entry.mediaCount||media.mediaBytes!==entry.mediaBytes)invalidState();
        values.push([entry.name,media.projected]);
      }else values.push([entry.name,entry.reversed ? parsed.reverse() : parsed]);
      fields.set(entry.name,pieces);
      compareFields.set(entry.name,cancellationRelations&&entry.name==='cancelledSettlements'?chunks(JSON.stringify(parsed)):decoded?chunks(json):pieces);
    }
    if(consumed.size!==grouped.size)invalidState();
    const state = Object.fromEntries(values);
    if(configPartial)verifyProjectedConfigState(state);
    if(nativeTickets&&(ticketEntry.businessDate!==state.day?.date||ticketEntry.dayStatus!==state.day?.status))invalidState();
    let typed=null;
    if(typedNormalized){
      const typedFields=operationalRowsFromFields(fields,relationalNormalized,refundRelations,cancellationRelations,cancellationFragments);
      if([...typedFields.values()].reduce((sum,rows)=>sum+rows.length,0)+omittedParts.reduce((sum,part)=>sum+part.count,0)!==typedCount)invalidState();
      typed={typedNormalized:true,...(streamedArchiveMode&&{streamedArchiveMode:true,...(bookingEntry&&{bookingEntry,bookingLoadedRows:bookingData,...(bookingPartial&&{bookingsOmitted:true})})}),...(printLedgerMode&&{printLedgerMode:true,...(printEntry&&{printEntry,printLoadedRows:printData,...(printPartial&&{printOmitted:true})})}),typedRowCount:typedCount,typedFields,...(refundRelations&&{refundRelations})};
      if(relationalNormalized){
        const stats=validateRelationalFields(typedFields);stats.relationCellCount+=omittedParts.reduce((sum,p)=>sum+p.cells,0);stats.relationRecordBytes+=omittedParts.reduce((sum,p)=>sum+p.recordBytes,0);
        if(stats.relationCellCount!==relationCellCount||stats.relationRecordBytes!==relationRecordBytes||!payrollPartsMatch([...payrollPartsFromFields(typedFields),...payrollOmittedParts],payrollParts)||attendanceNormalized&&!payrollPartsMatch([...attendancePartsFromFields(typedFields),...attendanceOmittedParts],attendanceParts))invalidState();
        Object.assign(typed,{relationalNormalized:true,...stats,payrollParts,...(payrollOmittedParts.length&&{payrollOmittedParts}),...(attendanceNormalized&&{attendanceNormalized:true,attendanceParts,...(attendanceOmittedParts.length&&{attendanceOmittedParts})})});
      }
      if(profileEntry)Object.assign(typed,{configRuleEntries,configRuleRows:configData,targetedConfigRules,...(configPartial&&{configRulesOmitted:true}),profileEntry,profileRows:profileData.rows,...(profilePartial&&{profilesOmitted:true})});
      if(masterEntries.length)Object.assign(typed,{masterEntries,masterRows:catalogData,...(masterPartial&&{mastersOmitted:true})});
      if(masterIntegrityMode)Object.assign(typed,{masterIntegrityMode,deepRelationsMode,storeConfigEntries,storeConfigRows:settingData,...(masterDetailPartial&&{masterDetailsOmitted:true}),...(storeConfigPartial&&{storeConfigOmitted:true})});
      if(nativeTickets)Object.assign(typed,{nativeTickets:true,ticketEntry,ticketRows:ticketData,...(activeTicketMode&&{activeTicketMode:true}),...(ticketPartial&&{ticketsOmitted:true}),...((activeTicketPartial||targetedTicketPartial)&&{activeTicketsOmitted:true}),...(targetedTicketPartial&&{targetedTicketsOmitted:true})});
      if(scheduleNormalized)Object.assign(typed,{scheduleNormalized:true,scheduleEntries,scheduleRows:scheduleData,...(schedulePartial&&{scheduleOmitted:true})});
      if(cashEntry){
        const cash=decodeCashJournal(cashEntry,cashRows,{dates:cashPartial?[state.day.date]:null});
        state.cashMovements=cash.values;
        Object.assign(typed,{cashNormalized:true,cashEntry,cashBytes:cashEntry.bytes,cashCount:cashEntry.cashCount,cashLoadedRows:cash.rows,...(cashPartial&&{cashOmitted:true})});
      }
    }
    if (!state?.day || !Array.isArray(state?.tickets)||normalized&&!partial&&!closedHistoryCancellationsMatch(state,archived.cancellations)) invalidState();
    return {state,storage:normalized?normalizedStorage(manifest,fields,totalBytes,compareFields,externalEntry,partial,media,entities,inventoryEntry?{entry:inventoryEntry,omitted:inventoryPartial}:null,typed):{format:2,manifest,fields,totalBytes}};
  } catch (error) {
    if (error instanceof ApiError) throw error;
    invalidState();
  }
}

export function storeStorageUsage(storage) {
  if (!storage) return null;
  const normalized=storage.format===3;
  const historyBytes=normalized?storage.normalizedHistoryBytes:0;
  const mediaBytes=storage.mediaNormalized?storage.mediaBytes:0;
  const inventoryBytes=storage.inventoryNormalized?storage.inventoryBytes:0;
  const cashBytes=storage.cashNormalized?storage.cashBytes:0;
  const payrollBytes=storage.relationalNormalized?payrollPartBytes(storage.payrollParts):0;
  const attendanceBytes=storage.attendanceNormalized?attendancePartBytes(storage.attendanceParts):0;
  const dailyWork=storage.scheduleEntries?.find(p=>p.name==='attendances'),shiftJournal=storage.scheduleEntries?.find(p=>p.name==='shifts');
  const workScheduleBytes=storage.scheduleNormalized?scheduleBytes(storage.scheduleEntries):0;
  const ticketBytes=storage.nativeTickets?storage.ticketEntry.bytes:0;
  const catalogBytes=masterBytes(storage.masterEntries),profileBytes=customerProfileBytes(storage.profileEntry),ruleBytes=configRuleBytes(storage.configRuleEntries),settingBytes=storeConfigBytes(storage.storeConfigEntries);
  const printBytes=storage.printEntry?.bytes??0,bookingBytes=storage.bookingEntry?.bytes??0;
  const liveBytes=storage.totalBytes-historyBytes-mediaBytes-inventoryBytes-cashBytes-payrollBytes-attendanceBytes-workScheduleBytes-ticketBytes-catalogBytes-profileBytes-ruleBytes-settingBytes-printBytes-bookingBytes;
  return {bytes:storage.totalBytes,maxBytes:normalized?storeLimit(storage.entityNormalized,storage.mediaNormalized,storage.deepRelationsMode)+(storage.inventoryNormalized?maxInventoryLedgerBytes:0)+(storage.typedNormalized?maxCashLedgerBytes:0)+(storage.relationalNormalized?maxPayrollRecordBytes:0)+(storage.attendanceNormalized?maxAttendanceRecordBytes:0)+(storage.scheduleNormalized?maxDailyWorkBytes+maxShiftJournalBytes:0)+(storage.nativeTickets?maxNativeTicketBytes:0)+(storage.masterEntries?.length?maxMasterBytes:0)+(storage.profileEntry?maxProfileBytes+configRuleLimit(storage.targetedConfigRules):0)+(storage.masterIntegrityMode?maxStoreConfigBytes:0)+(storage.printLedgerMode?maxPrintLedgerBytes:0)+(storage.streamedArchiveMode?bookingMaxBytes:0):maxStoreSnapshotBytes,
    warning:normalized?(storage.entityNormalized?(liveBytes>=warningBytes||historyBytes>=maxEntityNormalizedHistoryBytes*0.75||mediaBytes>=maxEntityCustomerMediaBytes*0.75||inventoryBytes>=maxInventoryLedgerBytes*0.75||cashBytes>=maxCashLedgerBytes*0.75||payrollBytes>=maxPayrollRecordBytes*0.75||attendanceBytes>=maxAttendanceRecordBytes*0.75||(dailyWork?.bytes??0)>=maxDailyWorkBytes*0.75||(shiftJournal?.bytes??0)>=maxShiftJournalBytes*0.75||ticketBytes>=maxNativeTicketBytes*0.75||settingBytes>=maxStoreConfigBytes*0.75||printBytes>=maxPrintLedgerBytes*0.75||bookingBytes>=bookingMaxBytes*0.75||ruleBytes>=configRuleLimit(storage.targetedConfigRules)*0.75||profileBytes>=maxProfileBytes*0.75||catalogBytes>=maxMasterBytes*0.75||masterActiveWorkspaceBytes(storage.masterEntries)>=maxMasterActiveBytes*0.75||(storage.nativeTickets&&storage.ticketEntry.dayStatus==='open'&&activeTicketBytes(storage.ticketEntry)>=(storage.ticketEntry.targeted?maxNativeTicketBytes:maxActiveTicketBytes)*0.75)):(liveBytes>=warningBytes||historyBytes>=warningBytes||mediaBytes>=warningBytes||storage.totalBytes>=maxFullStateBytes*0.75)):storage.totalBytes>=warningBytes,
    ...(normalized&&{normalizedHistory:true,normalizedHistoryBytes:historyBytes,liveBytes,liveMaxBytes:liveWorkspaceLimit(storage.deepRelationsMode),historyMaxBytes:historyLimit(storage.entityNormalized),
      fullStateMaxBytes:maxFullStateBytes,fullStateAvailable:storage.totalBytes<=maxFullStateBytes&&printBytes<printOmissionThreshold&&bookingBytes<bookingOmissionThreshold&&(!storage.relationalNormalized||payrollBytes<payrollOmissionThreshold)&&(!storage.attendanceNormalized||attendanceBytes<attendanceOmissionThreshold)&&(!storage.scheduleNormalized||workScheduleBytes<scheduleOmissionThreshold)&&(!storage.nativeTickets||storage.ticketEntry.dayStatus!=='closed'||ticketBytes<closedTicketOmissionThreshold)&&(!storage.activeTicketMode||storage.ticketEntry.dayStatus!=='open'||ticketBytes<activeTicketOmissionThreshold||storage.ticketEntry.ticketCount===storage.ticketEntry.active.ticketCount)&&(!storage.ticketEntry?.targeted||storage.ticketEntry.dayStatus!=='open'||activeTicketBytes(storage.ticketEntry)<targetedTicketThreshold)&&masterArchivedBytes(storage.masterEntries)<masterOmissionThreshold&&profileBytes<profileOmissionThreshold&&(!storage.targetedConfigRules||ruleBytes<configRuleOmissionThreshold)&&(!storage.masterIntegrityMode||!masterDetailsShouldOmit(storage.masterEntries)&&!storeConfigShouldOmit(storage.storeConfigEntries))}),
    ...(storage.streamedArchiveMode&&{streamedArchiveMode:true,bookingBytes,bookingCount:storage.bookingEntry?.recordCount??0,bookingActiveCount:storage.bookingEntry?.activeCount??0,bookingMaxBytes}),
    ...(storage.printLedgerMode&&{printLedgerMode:true,printBytes,printMaxBytes:maxPrintLedgerBytes,printCount:storage.printEntry?.recordCount??0}),
    ...(storage.profileEntry&&{customerProfileMode:true,customerProfileBytes:profileBytes,customerProfileMaxBytes:maxProfileBytes,customerProfileCount:storage.profileEntry.recordCount,configRuleMode:true,configRuleBytes:ruleBytes,configRuleMaxBytes:configRuleLimit(storage.targetedConfigRules),...(storage.targetedConfigRules&&{targetedConfigRules:true}),configRuleCount:storage.configRuleEntries.reduce((s,e)=>s+e.bookCount,0),configRuleVersionCount:storage.configRuleEntries.reduce((s,e)=>s+e.versionCount,0)}),
    ...(storage.masterIntegrityMode&&{masterIntegrityMode:true,...(storage.deepRelationsMode&&{deepRelationsMode:true,inventoryMovementRelations:true,compositeSettingRelations:true}),masterExtensionBytes:masterExtensionBytes(storage.masterEntries),masterActiveWorkspaceBytes:masterActiveWorkspaceBytes(storage.masterEntries),masterActiveWorkspaceMaxBytes:masterWorkspaceLimit(storage.deepRelationsMode),stockValueCount:(storage.masterEntries??[]).reduce((n,e)=>n+(e.stockValueCount??0),0),storeConfigBytes:settingBytes,storeConfigMaxBytes:maxStoreConfigBytes,storeConfigWorkspaceBytes:storeConfigWorkspaceBytes(storage.storeConfigEntries),storeConfigWorkspaceMaxBytes:storeConfigWorkspaceLimit(storage.deepRelationsMode),storeConfigCount:storage.storeConfigEntries.length,rolePolicyCount:storage.storeConfigEntries.find(e=>e.name==='rolePolicy')?.roleCount??0,rolePermissionCount:storage.storeConfigEntries.find(e=>e.name==='rolePolicy')?.permissionCount??0}),
    ...(storage.masterEntries?.length&&{masterCatalog:true,masterBytes:catalogBytes,masterMaxBytes:maxMasterBytes,masterActiveBytes:masterActiveBytes(storage.masterEntries),masterActiveMaxBytes:storage.masterIntegrityMode?maxMasterBytes:maxMasterActiveBytes,masterCount:storage.masterEntries.reduce((sum,row)=>sum+row.recordCount,0)}),
    ...(storage.nativeTickets&&{nativeTickets:true,ticketBytes,ticketCount:storage.ticketEntry.ticketCount,lineCount:storage.ticketEntry.lineCount,paymentCount:storage.ticketEntry.paymentCount,depositCount:storage.ticketEntry.depositCount,ticketFieldCount:storage.ticketEntry.fieldCount,ticketMaxBytes:maxNativeTicketBytes,activeTicketMaxBytes:storage.ticketEntry.targeted?maxNativeTicketBytes:maxActiveTicketBytes,...(storage.ticketEntry.targeted&&{targetedTicketMode:true,focusedTicketMaxBytes:focusedTicketLimit(storage.deepRelationsMode,storage.printLedgerMode)}),...(storage.activeTicketMode&&{activeTicketMode:true,activeTicketBytes:activeTicketBytes(storage.ticketEntry),activeTicketCount:storage.ticketEntry.active.ticketCount})}),
    ...(storage.mediaNormalized&&{mediaNormalized:true,mediaBytes,mediaCount:storage.mediaCount,mediaMaxBytes:mediaLimit(storage.entityNormalized)}),
    ...(storage.entityNormalized&&{entityNormalized:true,entityRowsCount:storage.entityRowsCount}),
    ...(storage.inventoryNormalized&&{inventoryNormalized:true,inventoryBytes,inventoryCount:storage.inventoryCount,inventoryMaxBytes:maxInventoryLedgerBytes}),
    ...(storage.typedNormalized&&{typedNormalized:true,typedRowCount:storage.typedRowCount,cashBytes,cashCount:storage.cashCount??0,cashMaxBytes:maxCashLedgerBytes,cashNormalized:storage.cashNormalized===true,...(storage.relationalNormalized&&{relationalNormalized:true,relationCellCount:storage.relationCellCount,relationRecordBytes:storage.relationRecordBytes,payrollBytes,payrollCount:storage.payrollParts.reduce((sum,p)=>sum+p.count,0),payrollMaxBytes:maxPayrollRecordBytes,...(storage.attendanceNormalized&&{attendanceNormalized:true,attendanceBytes,attendanceCount:storage.attendanceParts.reduce((sum,p)=>sum+p.count,0),attendanceMaxBytes:maxAttendanceRecordBytes}),...(storage.scheduleNormalized&&{scheduleNormalized:true,dailyWorkBytes:dailyWork?.bytes??0,dailyWorkCount:dailyWork?.recordCount??0,dailyWorkMaxBytes:maxDailyWorkBytes,shiftJournalBytes:shiftJournal?.bytes??0,shiftJournalCount:shiftJournal?.recordCount??0,shiftJournalMaxBytes:maxShiftJournalBytes})})})};
}
