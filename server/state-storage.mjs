import { ApiError } from './policy.mjs';
import {closedHistoryCancellationsMatch,closedLedgerTables,normalizableClosedHistory,reconstructClosedHistory} from './closed-ledger.mjs';

// The public state contract is unchanged. Limit the amount assembled per request until
// historical queries and media have dedicated, paginated interfaces.
export const maxStoreSnapshotBytes = 16 * 1024 * 1024;
const warningBytes = 12 * 1024 * 1024;
export const stateChunkLength = 200_000;
const encoder = new TextEncoder();
export const sectionManifestPrefix = 'NP-POS-SECTIONS-V2\n';
export const normalizedSectionManifestPrefix = 'NP-POS-SECTIONS-V3\n';
// Fixed source tables/columns only; these SQL clauses never interpolate a caller-supplied identifier.
const normalizedMarkerSql = alias=>`EXISTS (SELECT 1 FROM np_state_chunks marker WHERE marker.store_id=${alias}.id AND marker.position=0 AND substr(marker.payload,1,${normalizedSectionManifestPrefix.length})='NP-POS-SECTIONS-V3'||char(10))`;
export function normalizedHistoryReadSql(columns,condition='1'){
  // D1 limits the number of terms in a compound SELECT. Keep the four
  // entity streams inside a bounded subquery, each scoped before selection.
  const entities=Object.entries(closedLedgerTables).map(([kind,{name,columns:fields}])=>`SELECT h.store_id,json_array(${fields.map(field=>`h.${field}`).join(',')}) AS payload,'${kind}' AS row_kind FROM access a JOIN ${name} h ON h.store_id=a.id AND (${condition}) WHERE ${normalizedMarkerSql('a')}`).join('\nUNION ALL ');
  return `UNION ALL SELECT ${columns},NULL AS section,NULL AS position,h.payload,h.row_kind FROM access a JOIN (${entities}) h ON h.store_id=a.id`;
}
export const normalizedHistoryBackupCondition = `EXISTS (SELECT 1 FROM np_state_chunks marker WHERE marker.store_id=? AND marker.position=0 AND substr(marker.payload,1,${normalizedSectionManifestPrefix.length})='NP-POS-SECTIONS-V3'||char(10))`;
export function normalizedHistorySqliteRows(sqlite,storeId){
  return Object.entries(closedLedgerTables).flatMap(([kind,{name,columns}])=>sqlite.prepare(`SELECT ${columns.join(',')} FROM ${name} WHERE store_id=?`).all(storeId).map(row=>({row_kind:kind,payload:JSON.stringify(columns.map(column=>row[column]))})));
}
export const isNormalizedManifest = value=>typeof value==='string'&&value.startsWith(normalizedSectionManifestPrefix);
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

export function encodeStoreSections(state,{previousStorage,compact=false}={}) {
  const fields = new Map();
  const entries = [];
  let totalBytes = 2; // object braces
  for (const [name,value] of Object.entries(state)) {
    const reversed = newestFirst.has(name) && Array.isArray(value);
    const json = JSON.stringify(reversed ? [...value].reverse() : value);
    if (json === undefined) continue;
    const sectionBytes = bytes(json);
    totalBytes += bytes(JSON.stringify(name)) + 1 + sectionBytes + (entries.length ? 1 : 0);
    if (totalBytes > maxStoreSnapshotBytes) throw new ApiError(413,'store-size',
      '店舗データの保存容量を超えています。データを消さず、管理者に連絡してください。');
    const pieces = chunks(json);
    fields.set(name,pieces);
    entries.push({name,count:pieces.length,bytes:sectionBytes,reversed});
  }
  const wantsNormalized=compact||previousStorage?.format===3;
  const compareFields=new Map(fields);
  const same=(left,right)=>left?.length===right?.length&&(left??[]).every((value,index)=>value===right?.[index]);
  const unchanged=previousStorage?.format===3&&['closedDays','cancelledSettlements'].every(name=>same(compareFields.get(name),previousStorage.compareFields?.get(name)));
  const normalized=wantsNormalized&&(unchanged||normalizableClosedHistory(state));
  if(compact&&!normalized)throw new ApiError(422,'history-compaction-unavailable','分割保存できない旧営業日があるか、締め済み営業日がありません。元データは保持されています。');
  if(normalized){
    const entry=entries.find(({name})=>name==='closedDays');
    entry.external='closed-ledger';entry.count=0;entry.dates=state.closedDays.map(({date})=>date);fields.delete('closedDays');
  }
  const manifest = (normalized?normalizedSectionManifestPrefix:sectionManifestPrefix) + JSON.stringify({entries,totalBytes});
  // The table row limit is 2 MB; cap metadata independently even for unusual imported keys.
  if (bytes(manifest) > 600_000) throw new ApiError(413,'store-size','店舗データの項目数が保存容量を超えています。');
  return {manifest,fields,totalBytes,format:normalized?3:2,...(normalized&&{compareFields,normalizedHistoryBytes:entries.find(({name})=>name==='closedDays').bytes})};
}

function invalidState() {
  throw new ApiError(503,'state-incomplete','店舗データの保存内容を確認できません。データの変更はせず、管理者に連絡してください。');
}

function contiguous(rows) {
  if (rows.some(({position,payload},index)=>position !== index || typeof payload !== 'string' || payload.length === 0)) invalidState();
  return rows.map(({payload})=>payload);
}

// rows from both tables must originate in the same database snapshot. The legacy marker
// deliberately is NOT JSON: an older Worker fails closed rather than opening an empty demo.
export function decodeStoreSections(legacyRows,sectionRows,revision,{historyRows=[],ledgerSourceRevision,ledgerFormat,ledgerOmittedDays}={}) {
  try {
    const legacy = contiguous(legacyRows);
    if (!legacy.length && !sectionRows.length && revision === 0) return null;
    if (!legacy.length || revision <= 0) invalidState();
    const normalized=isNormalizedManifest(legacy[0]);
    if (!normalized&&!legacy[0].startsWith(sectionManifestPrefix)) {
      if (sectionRows.length||historyRows.length) invalidState();
      const json = legacy.join('');
      const state = JSON.parse(json);
      if (!state?.day || !Array.isArray(state?.tickets)) invalidState();
      return {state,storage:{format:1,legacy,totalBytes:bytes(json)}};
    }
    if (legacy.length !== 1) invalidState();
    const manifest = legacy[0];
    const {entries,totalBytes} = JSON.parse(manifest.slice((normalized?normalizedSectionManifestPrefix:sectionManifestPrefix).length));
    if (!Array.isArray(entries) || !Number.isSafeInteger(totalBytes) || totalBytes < 2) invalidState();
    const grouped = new Map();
    for (const row of sectionRows) {
      if (typeof row.section !== 'string') invalidState();
      if (!grouped.has(row.section)) grouped.set(row.section,[]);
      grouped.get(row.section).push(row);
    }
    const external=entries.filter(entry=>entry?.external!==undefined);
    if(normalized&&(external.length!==1||external[0].external!=='closed-ledger'||external[0].name!=='closedDays'||external[0].count!==0
      ||ledgerSourceRevision!==revision||ledgerFormat!==1||ledgerOmittedDays!==0)||!normalized&&(external.length||historyRows.length))invalidState();
    if (grouped.size !== entries.length-external.length) invalidState();
    const fields = new Map(),compareFields=new Map();
    const archived=normalized?reconstructClosedHistory(historyRows,external[0].dates):null;
    const values = [];
    let measuredBytes = 2;
    for (const entry of entries) {
      if (!entry || typeof entry.name !== 'string' || compareFields.has(entry.name)
        || !Number.isSafeInteger(entry.bytes) || !Number.isSafeInteger(entry.count)
        || typeof entry.reversed !== 'boolean' || (entry.external?entry.count!==0||grouped.has(entry.name)||entry.reversed!==true:entry.count<1||!grouped.has(entry.name))) invalidState();
      const pieces = entry.external?chunks(JSON.stringify([...archived.closedDays].reverse())):contiguous(grouped.get(entry.name));
      if (!entry.external&&pieces.length !== entry.count) invalidState();
      const json = pieces.join('');
      if (bytes(json) !== entry.bytes) invalidState();
      const parsed = JSON.parse(json);
      if (entry.reversed && (!newestFirst.has(entry.name) || !Array.isArray(parsed))) invalidState();
      values.push([entry.name,entry.reversed ? parsed.reverse() : parsed]);
      measuredBytes += bytes(JSON.stringify(entry.name)) + 1 + entry.bytes + (values.length > 1 ? 1 : 0);
      if(!entry.external)fields.set(entry.name,pieces);
      compareFields.set(entry.name,pieces);
    }
    if (totalBytes !== measuredBytes) invalidState();
    const state = Object.fromEntries(values);
    if (!state?.day || !Array.isArray(state?.tickets)||normalized&&!closedHistoryCancellationsMatch(state,archived.cancellations)) invalidState();
    return {state,storage:{format:normalized?3:2,manifest,fields,totalBytes,...(normalized&&{compareFields,normalizedHistoryBytes:external[0].bytes})}};
  } catch (error) {
    if (error instanceof ApiError) throw error;
    invalidState();
  }
}

export function storeStorageUsage(storage) {
  if (!storage) return null;
  return {bytes:storage.totalBytes,maxBytes:maxStoreSnapshotBytes,warning:storage.totalBytes >= warningBytes,...(storage.format===3&&{normalizedHistory:true,normalizedHistoryBytes:storage.normalizedHistoryBytes})};
}
