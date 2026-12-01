import { ApiError } from './policy.mjs';
import {isReportDate} from '../docs/report-period.mjs';
import {closedHistoryCancellationsMatch,closedLedgerTables,normalizableClosedHistory,normalizeClosedLedgerDay,reconstructClosedHistory} from './closed-ledger.mjs';
import {prepareScopedRegisterReplacement} from './scoped-register.mjs';
import {prepareScopedTenderReplacement} from './scoped-tender.mjs';
import {customerMediaManifestPrefix,decodeCustomerMedia,maxCustomerMediaBytes,preserveCustomerMedia as preserveMedia,splitCustomerMedia} from './customer-media.mjs';

// The legacy/full-live request limit remains unchanged. V3 keeps closed history
// in independently paginated rows, so its own allowance no longer comes out of
// the live section's allowance. The complete-state compatibility view still
// has a deliberately conservative ceiling until all workflows are paged.
export const maxStoreSnapshotBytes = 16 * 1024 * 1024;
export const maxNormalizedHistoryBytes = 32 * 1024 * 1024;
export const maxFullStateBytes = 24 * 1024 * 1024;
export const maxNormalizedStoreBytes = maxStoreSnapshotBytes + maxNormalizedHistoryBytes;
export const maxMediaNormalizedStoreBytes=maxNormalizedStoreBytes+maxCustomerMediaBytes;
const warningBytes = 12 * 1024 * 1024;
export const stateChunkLength = 200_000;
const encoder = new TextEncoder();
export const sectionManifestPrefix = 'NP-POS-SECTIONS-V2\n';
export const normalizedSectionManifestPrefix = 'NP-POS-SECTIONS-V3\n';
// Fixed source tables/columns only; these SQL clauses never interpolate a caller-supplied identifier.
export const normalizedMarkerMatchSql=payload=>`substr(${payload},1,${normalizedSectionManifestPrefix.length}) IN ('NP-POS-SECTIONS-V3'||char(10),'NP-POS-SECTIONS-V4'||char(10))`;
const normalizedMarkerSql = alias=>`EXISTS (SELECT 1 FROM np_state_chunks marker WHERE marker.store_id=${alias}.id AND marker.position=0 AND ${normalizedMarkerMatchSql('marker.payload')})`;
export function normalizedHistoryReadSql(columns,condition='1'){
  // D1 limits the number of terms in a compound SELECT. Keep the four
  // entity streams inside a bounded subquery, each scoped before selection.
  const entities=Object.entries(closedLedgerTables).map(([kind,{name,columns:fields}])=>`SELECT h.store_id,json_array(${fields.map(field=>`h.${field}`).join(',')}) AS payload,'${kind}' AS row_kind FROM access a JOIN ${name} h ON h.store_id=a.id AND (${condition}) WHERE ${normalizedMarkerSql('a')}`).join('\nUNION ALL ');
  return `UNION ALL SELECT ${columns},NULL AS section,NULL AS position,h.payload,h.row_kind FROM access a JOIN (${entities}) h ON h.store_id=a.id`;
}
export const normalizedHistoryBackupCondition = `EXISTS (SELECT 1 FROM np_state_chunks marker WHERE marker.store_id=? AND marker.position=0 AND ${normalizedMarkerMatchSql('marker.payload')})`;
export function normalizedHistorySqliteRows(sqlite,storeId){
  return Object.entries(closedLedgerTables).flatMap(([kind,{name,columns}])=>sqlite.prepare(`SELECT ${columns.join(',')} FROM ${name} WHERE store_id=?`).all(storeId).map(row=>({row_kind:kind,payload:JSON.stringify(columns.map(column=>row[column]))})));
}
export const isMediaNormalizedManifest=value=>typeof value==='string'&&value.startsWith(customerMediaManifestPrefix);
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
const sectionCost=(entry,index)=>bytes(JSON.stringify(entry.name))+1+entry.bytes+(index?1:0);
const sizeError=()=>new ApiError(413,'store-size','店舗データの保存容量を超えています。データを消さず、管理者に連絡してください。');
function limits(totalBytes,historyBytes,normalized,allowLargeHistory=false,media){
  if(!normalized){if(totalBytes>maxStoreSnapshotBytes)throw sizeError();return;}
  if(totalBytes>(allowLargeHistory?(media?maxMediaNormalizedStoreBytes:maxNormalizedStoreBytes):maxFullStateBytes)||totalBytes-historyBytes-(media?.mediaBytes??0)>maxStoreSnapshotBytes||historyBytes>maxNormalizedHistoryBytes||media&&media.mediaBytes>maxCustomerMediaBytes)throw sizeError();
}
function validExternalEntry(entry){
  return entry?.name==='closedDays'&&entry.external==='closed-ledger'&&entry.count===0&&entry.reversed===true&&
    Number.isSafeInteger(entry.bytes)&&entry.bytes>=2&&Array.isArray(entry.dates)&&entry.dates.length>0&&
    new Set(entry.dates).size===entry.dates.length&&entry.dates.every(isReportDate);
}
function normalizedStorage(manifest,fields,totalBytes,compareFields,externalEntry,historyOmitted=false,media){
  return {manifest,fields,totalBytes,format:3,compareFields,normalizedHistoryBytes:externalEntry.bytes,
    externalEntry:{...externalEntry,dates:[...externalEntry.dates]},...(historyOmitted&&{historyOmitted:true}),
    ...(media&&{mediaNormalized:true,mediaCount:media.mediaCount,mediaBytes:media.mediaBytes,mediaRefs:media.mediaRefs,mediaRows:media.mediaRows,...(media.mediaOmitted&&{mediaOmitted:true}),...(media.mediaEditCustomerId!==undefined&&{mediaEditCustomerId:media.mediaEditCustomerId})})};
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

export function encodeStoreSections(state,{previousStorage,compact=false,preserveExternalHistory=false,appendExternalDay=false,replaceExternalHeader=null,replaceExternalTender=null,allowLargeHistory=false,normalizeMedia=false,preserveCustomerMedia=false,editCustomerMediaId=null,scopedCancellation=null}={}) {
  const preserve=preserveExternalHistory===true;
  const append=appendExternalDay===true,replace=replaceExternalHeader!==null||replaceExternalTender!==null;
  if(replaceExternalHeader!==null&&replaceExternalTender!==null)throw new ApiError(409,'history-scope','訂正する履歴を確認してください。');
  const useMedia=normalizeMedia===true||previousStorage?.mediaNormalized===true;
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
  const fields = new Map();
  const entries = [];
  let media;
  let totalBytes = 2; // object braces
  for (const [name,value] of Object.entries(state)) {
    if(preserve&&name==='closedDays'){
      const entry={...previousStorage.externalEntry,dates:[...previousStorage.externalEntry.dates]};
      // The on-disk array is oldest first. A new day's JSON and exactly one
      // separator are appended, while the canonical date list is newest first.
      if(append){entry.bytes+=bytes(JSON.stringify(state.closedDays[0]))+1;entry.dates.unshift(state.closedDays[0].date);}
      if(replacement){entry.bytes+=replacement.byteDelta;if(!validExternalEntry(entry))invalidState();}
      totalBytes+=sectionCost(entry,entries.length);entries.push(entry);continue;
    }
    const reversed = newestFirst.has(name) && Array.isArray(value);
    if(useMedia&&name==='customers')media=keepMedia?preserveMedia(value,previousStorage,{editCustomerId:editCustomerMediaId}):splitCustomerMedia(value);
    const mediaEntry=useMedia&&name==='customers'?media:null;
    const json = mediaEntry?mediaEntry.json:JSON.stringify(reversed ? [...value].reverse() : value);
    if (json === undefined) continue;
    const sectionBytes = mediaEntry?mediaEntry.fullBytes:bytes(json);
    const entry={name,count:0,bytes:sectionBytes,reversed,...(mediaEntry&&{storedBytes:mediaEntry.storedBytes,mediaCount:mediaEntry.mediaCount,mediaBytes:mediaEntry.mediaBytes})};
    totalBytes += sectionCost(entry,entries.length);
    // Bound work even when a huge input will eventually fall back to V2.
    if (totalBytes > (allowLargeHistory&&preserve?(useMedia?maxMediaNormalizedStoreBytes:maxNormalizedStoreBytes):compact||previousStorage?.format===3?maxFullStateBytes:maxStoreSnapshotBytes)) throw sizeError();
    const pieces = chunks(json);entry.count=pieces.length;
    fields.set(name,pieces);entries.push(entry);
  }
  const wantsNormalized=compact||previousStorage?.format===3;
  const compareFields=new Map(fields);
  if(preserve&&!samePieces(compareFields.get('cancelledSettlements'),previousStorage.compareFields?.get('cancelledSettlements'))
    &&!validScopedCancellation(previousStorage.compareFields?.get('cancelledSettlements'),compareFields.get('cancelledSettlements'),scopedCancellation,previousStorage.externalEntry,state))
    throw new ApiError(409,'history-scope','締め履歴に関係する取消が変更されました。最新のデータを開き直してください。');
  const unchanged=previousStorage?.format===3&&['closedDays','cancelledSettlements'].every(name=>samePieces(compareFields.get(name),previousStorage.compareFields?.get(name)));
  const normalized=preserve||wantsNormalized&&(unchanged||normalizableClosedHistory(state));
  if(compact&&!normalized)throw new ApiError(422,'history-compaction-unavailable','分割保存できない旧営業日があるか、締め済み営業日がありません。元データは保持されています。');
  if(useMedia&&(!normalized||!media))throw new ApiError(422,'customer-media-unavailable','顧客画像を分割保存できません。元データは保持されています。');
  let externalEntry;
  if(normalized){
    externalEntry=entries.find(({name})=>name==='closedDays');
    if(!externalEntry)invalidState();
    if(!preserve){externalEntry.external='closed-ledger';externalEntry.count=0;externalEntry.dates=state.closedDays.map(({date})=>date);fields.delete('closedDays');}
  }
  limits(totalBytes,externalEntry?.bytes??0,normalized,allowLargeHistory&&preserve,media);
  const manifest = (useMedia?customerMediaManifestPrefix:normalized?normalizedSectionManifestPrefix:sectionManifestPrefix) + JSON.stringify({entries,totalBytes});
  // The table row limit is 2 MB; cap metadata independently even for unusual imported keys.
  if (bytes(manifest) > 600_000) throw new ApiError(413,'store-size','店舗データの項目数が保存容量を超えています。');
  return normalized?{...normalizedStorage(manifest,fields,totalBytes,compareFields,externalEntry,preserve,media),...(append&&{appendedExternalDate:state.closedDays[0].date}),...(replacement&&(replaceExternalTender?{replacedExternalTender:replacement}:{replacedExternalHeader:replacement}))}:{manifest,fields,totalBytes,format:2};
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
  if(!normalized&&!manifest.startsWith(sectionManifestPrefix))invalidState();
  const {entries,totalBytes}=JSON.parse(manifest.slice((normalized?normalizedSectionManifestPrefix:sectionManifestPrefix).length));
  if(!Array.isArray(entries)||!Number.isSafeInteger(totalBytes)||totalBytes<2)invalidState();
  const names=new Set();let measured=2;const external=[];let mediaEntry;
  for(const [index,entry] of entries.entries()){
    if(!entry||typeof entry.name!=='string'||names.has(entry.name)||!Number.isSafeInteger(entry.bytes)||entry.bytes<1||
      !Number.isSafeInteger(entry.count)||typeof entry.reversed!=='boolean'||(entry.reversed&&!newestFirst.has(entry.name)))invalidState();
    if(entry.external!==undefined){if(!validExternalEntry(entry))invalidState();external.push(entry);}
    else if(entry.count<1)invalidState();
    if(mediaNormalized&&entry.name==='customers'){
      if(entry.external||entry.reversed||!Number.isSafeInteger(entry.storedBytes)||entry.storedBytes<2||entry.storedBytes>entry.bytes||
        !Number.isSafeInteger(entry.mediaCount)||entry.mediaCount<0||!Number.isSafeInteger(entry.mediaBytes)||entry.mediaBytes<0||entry.mediaBytes>maxCustomerMediaBytes||
        entry.mediaCount*40>entry.mediaBytes||entry.mediaBytes>entry.mediaCount*12000||entry.bytes-entry.storedBytes>entry.mediaBytes||
        (entry.mediaCount===0&&entry.bytes!==entry.storedBytes))invalidState();
      mediaEntry=entry;
    }else if(entry.storedBytes!==undefined||entry.mediaCount!==undefined||entry.mediaBytes!==undefined)invalidState();
    names.add(entry.name);measured+=sectionCost(entry,index);
    if(!Number.isSafeInteger(measured))invalidState();
  }
  if(measured!==totalBytes||!names.has('day')||!names.has('tickets')||
    (normalized?(external.length!==1||!Number.isSafeInteger(revision)||revision<1||ledgerSourceRevision!==revision||ledgerFormat!==1||ledgerOmittedDays!==0):external.length!==0)||mediaNormalized&&!mediaEntry)invalidState();
  return {entries,totalBytes,normalized,externalEntry:external[0],mediaEntry};
}

// Read-only guard metadata from the manifest. It makes no assertion that the
// omitted live or history rows themselves are intact. Page and full reads
// continue validating their own payloads.
export function storageUsageFromManifest(manifest,metadata){
  try{
    const {totalBytes,normalized,externalEntry,mediaEntry}=parseManifest(manifest,metadata);
    return storeStorageUsage({totalBytes,format:normalized?3:2,normalizedHistoryBytes:externalEntry?.bytes,...(mediaEntry&&{mediaNormalized:true,mediaBytes:mediaEntry.mediaBytes,mediaCount:mediaEntry.mediaCount})});
  }catch(error){if(error instanceof ApiError)throw error;invalidState();}
}

// rows from both tables must originate in the same database snapshot. The legacy marker
// deliberately is NOT JSON: an older Worker fails closed rather than opening an empty demo.
export function decodeStoreSections(legacyRows,sectionRows,revision,{historyRows=[],mediaRows=[],ledgerSourceRevision,ledgerFormat,ledgerOmittedDays,omitExternalHistory=false,omitCustomerMedia=false,allowLargeRestore=false}={}) {
  try {
    const legacy = contiguous(legacyRows);
    if (!legacy.length && !sectionRows.length && revision === 0) return null;
    if (!legacy.length || revision <= 0) invalidState();
    const normalized=isNormalizedManifest(legacy[0]);
    if (!normalized&&!legacy[0].startsWith(sectionManifestPrefix)) {
      if (sectionRows.length||historyRows.length||mediaRows.length) invalidState();
      const json = legacy.join('');
      const state = JSON.parse(json);
      if (!state?.day || !Array.isArray(state?.tickets)) invalidState();
      return {state,storage:{format:1,legacy,totalBytes:bytes(json)}};
    }
    if (legacy.length !== 1) invalidState();
    const manifest = legacy[0];
    const {entries,totalBytes,externalEntry,mediaEntry}=parseManifest(manifest,{revision,ledgerSourceRevision,ledgerFormat,ledgerOmittedDays});
    const partial=normalized&&omitExternalHistory===true;
    const mediaPartial=Boolean(mediaEntry&&omitCustomerMedia===true);
    if(mediaPartial&&!partial||(!mediaEntry||mediaPartial)&&mediaRows.length)invalidState();
    if(!partial&&totalBytes>maxFullStateBytes){
      // Only the independent Node restore command opts in. Production HTTP
      // requests never allocate a >24MiB complete compatibility state.
      if(!normalized||allowLargeRestore!==true)throw new ApiError(413,'full-state-size','店舗データの全量表示上限を超えています。履歴は個別に確認してください。');
      limits(totalBytes,externalEntry.bytes,true,true,mediaEntry);
    }
    if((partial||!normalized)&&historyRows.length)invalidState();
    const grouped = new Map();
    for (const row of sectionRows) {
      if (typeof row.section !== 'string') invalidState();
      if (!grouped.has(row.section)) grouped.set(row.section,[]);
      grouped.get(row.section).push(row);
    }
    if (grouped.size !== entries.length-(normalized?1:0)) invalidState();
    const fields = new Map(),compareFields=new Map();
    const archived=normalized&&!partial?reconstructClosedHistory(historyRows,externalEntry.dates):null;
    const values = [];let media;
    for (const entry of entries) {
      if(entry.external){
        if(grouped.has(entry.name))invalidState();
        if(partial){values.push([entry.name,[]]);continue;}
        const json=JSON.stringify([...archived.closedDays].reverse());
        if(bytes(json)!==entry.bytes)invalidState();
        // The validated reconstruction is already the desired array. Avoid
        // parsing a second copy of the complete normalized history.
        values.push([entry.name,archived.closedDays]);compareFields.set(entry.name,chunks(json));continue;
      }
      if(!grouped.has(entry.name))invalidState();
      const pieces=contiguous(grouped.get(entry.name));
      if (pieces.length !== entry.count) invalidState();
      const json = pieces.join('');
      if (bytes(json) !== (entry===mediaEntry?entry.storedBytes:entry.bytes)) invalidState();
      const parsed=JSON.parse(json);
      if (entry.reversed && !Array.isArray(parsed)) invalidState();
      if(entry===mediaEntry){
        media=decodeCustomerMedia(parsed,mediaRows,{omit:mediaPartial});
        if(media.fullBytes!==entry.bytes||media.storedBytes!==entry.storedBytes||media.mediaCount!==entry.mediaCount||media.mediaBytes!==entry.mediaBytes)invalidState();
        values.push([entry.name,media.projected]);
      }else values.push([entry.name,entry.reversed ? parsed.reverse() : parsed]);
      fields.set(entry.name,pieces);compareFields.set(entry.name,pieces);
    }
    const state = Object.fromEntries(values);
    if (!state?.day || !Array.isArray(state?.tickets)||normalized&&!partial&&!closedHistoryCancellationsMatch(state,archived.cancellations)) invalidState();
    return {state,storage:normalized?normalizedStorage(manifest,fields,totalBytes,compareFields,externalEntry,partial,media):{format:2,manifest,fields,totalBytes}};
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
  const liveBytes=storage.totalBytes-historyBytes-mediaBytes;
  return {bytes:storage.totalBytes,maxBytes:normalized?(storage.mediaNormalized?maxMediaNormalizedStoreBytes:maxNormalizedStoreBytes):maxStoreSnapshotBytes,
    warning:normalized?(liveBytes>=warningBytes||historyBytes>=warningBytes||mediaBytes>=warningBytes||storage.totalBytes>=maxFullStateBytes*0.75):storage.totalBytes>=warningBytes,
    ...(normalized&&{normalizedHistory:true,normalizedHistoryBytes:historyBytes,liveBytes,liveMaxBytes:maxStoreSnapshotBytes,historyMaxBytes:maxNormalizedHistoryBytes,
      fullStateMaxBytes:maxFullStateBytes,fullStateAvailable:storage.totalBytes<=maxFullStateBytes}),
    ...(storage.mediaNormalized&&{mediaNormalized:true,mediaBytes,mediaCount:storage.mediaCount,mediaMaxBytes:maxCustomerMediaBytes})};
}
