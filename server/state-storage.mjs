import { ApiError } from './policy.mjs';

// The public state contract is unchanged. Limit the amount assembled per request until
// historical queries and media have dedicated, paginated interfaces.
export const maxStoreSnapshotBytes = 16 * 1024 * 1024;
const warningBytes = 12 * 1024 * 1024;
export const stateChunkLength = 200_000;
const encoder = new TextEncoder();
export const sectionManifestPrefix = 'NP-POS-SECTIONS-V2\n';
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

export function encodeStoreSections(state) {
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
  const manifest = sectionManifestPrefix + JSON.stringify({entries,totalBytes});
  // The table row limit is 2 MB; cap metadata independently even for unusual imported keys.
  if (bytes(manifest) > 600_000) throw new ApiError(413,'store-size','店舗データの項目数が保存容量を超えています。');
  return {manifest,fields,totalBytes,format:2};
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
export function decodeStoreSections(legacyRows,sectionRows,revision) {
  try {
    const legacy = contiguous(legacyRows);
    if (!legacy.length && !sectionRows.length && revision === 0) return null;
    if (!legacy.length || revision <= 0) invalidState();
    if (!legacy[0].startsWith(sectionManifestPrefix)) {
      if (sectionRows.length) invalidState();
      const json = legacy.join('');
      const state = JSON.parse(json);
      if (!state?.day || !Array.isArray(state?.tickets)) invalidState();
      return {state,storage:{format:1,legacy,totalBytes:bytes(json)}};
    }
    if (legacy.length !== 1) invalidState();
    const manifest = legacy[0];
    const {entries,totalBytes} = JSON.parse(manifest.slice(sectionManifestPrefix.length));
    if (!Array.isArray(entries) || !Number.isSafeInteger(totalBytes) || totalBytes < 2) invalidState();
    const grouped = new Map();
    for (const row of sectionRows) {
      if (typeof row.section !== 'string') invalidState();
      if (!grouped.has(row.section)) grouped.set(row.section,[]);
      grouped.get(row.section).push(row);
    }
    if (grouped.size !== entries.length) invalidState();
    const fields = new Map();
    const values = [];
    let measuredBytes = 2;
    for (const entry of entries) {
      if (!entry || typeof entry.name !== 'string' || fields.has(entry.name)
        || !Number.isSafeInteger(entry.bytes) || !Number.isSafeInteger(entry.count) || entry.count < 1
        || typeof entry.reversed !== 'boolean' || !grouped.has(entry.name)) invalidState();
      const pieces = contiguous(grouped.get(entry.name));
      if (pieces.length !== entry.count) invalidState();
      const json = pieces.join('');
      if (bytes(json) !== entry.bytes) invalidState();
      const parsed = JSON.parse(json);
      if (entry.reversed && (!newestFirst.has(entry.name) || !Array.isArray(parsed))) invalidState();
      values.push([entry.name,entry.reversed ? parsed.reverse() : parsed]);
      measuredBytes += bytes(JSON.stringify(entry.name)) + 1 + entry.bytes + (values.length > 1 ? 1 : 0);
      fields.set(entry.name,pieces);
    }
    if (totalBytes !== measuredBytes) invalidState();
    const state = Object.fromEntries(values);
    if (!state?.day || !Array.isArray(state?.tickets)) invalidState();
    return {state,storage:{format:2,manifest,fields,totalBytes}};
  } catch (error) {
    if (error instanceof ApiError) throw error;
    invalidState();
  }
}

export function storeStorageUsage(storage) {
  if (!storage) return null;
  return {bytes:storage.totalBytes,maxBytes:maxStoreSnapshotBytes,warning:storage.totalBytes >= warningBytes};
}
