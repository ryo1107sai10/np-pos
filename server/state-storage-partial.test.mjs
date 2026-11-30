import assert from 'node:assert/strict';
import test from 'node:test';
import {apply,createDemo,quote,summary,businessDate} from '../docs/engine.mjs';
import {normalizeClosedLedgerDay} from './closed-ledger.mjs';
import {encodeStoreSections,decodeStoreSections,storeStorageUsage,storageUsageFromManifest,normalizedSectionManifestPrefix,maxStoreSnapshotBytes,maxFullStateBytes,maxNormalizedHistoryBytes} from './state-storage.mjs';

function fixture(){
  const at=Date.now()-86_400_000;
  let state=createDemo('closed',at);
  const step=(action,offset=0)=>{state=apply(state,action,at+offset);};
  step({type:'open',openingCash:1000,date:businessDate(at)});
  step({type:'seat',tableIds:['a1'],guests:1,setId:'set60'},100);
  const ticketId=state.tickets.at(-1).id;
  step({type:'settle',ticketId,payments:[{method:'cash',amount:quote(state,ticketId).remaining}]},200);
  step({type:'depart',ticketId},300);step({type:'close',actualCash:summary(state).expectedCash},400);
  delete state.auditLog;return state;
}
function archivedRows(state){
  return state.closedDays.flatMap(day=>{
    const normalized=normalizeClosedLedgerDay({day,cancellations:(state.cancelledSettlements??[]).filter(row=>row.date===day.date)});
    assert.ok(normalized);
    return Object.entries(normalized).flatMap(([row_kind,values])=>values.map(value=>({row_kind,payload:JSON.stringify(value)})));
  });
}
const sections=storage=>[...storage.fields].flatMap(([section,pieces])=>pieces.map((payload,position)=>({section,position,payload})));
const marker=storage=>[{position:0,payload:storage.manifest}];
const meta=revision=>({revision,ledgerSourceRevision:revision,ledgerFormat:1,ledgerOmittedDays:0});

test('V3 omitted archive is explicit, immutable, and full reconstitution is exact after a scoped live save',()=>{
  const state=fixture(),storage=encodeStoreSections(state,{compact:true}),historyRows=archivedRows(state);
  const revision=1,partial=decodeStoreSections(marker(storage),sections(storage),revision,{...meta(revision),omitExternalHistory:true});
  assert.equal(partial.storage.historyOmitted,true);
  assert.deepEqual(partial.state.closedDays,[]);
  assert.equal(partial.storage.compareFields.has('closedDays'),false);
  assert.equal(partial.storage.totalBytes,storage.totalBytes);
  assert.deepEqual(partial.storage.externalEntry,storage.externalEntry);
  assert.deepEqual(storageUsageFromManifest(storage.manifest,meta(revision)),storeStorageUsage(partial.storage));
  assert.deepEqual(decodeStoreSections(marker(storage),sections(storage),revision,{...meta(revision),historyRows}).state,state);
  assert.throws(()=>decodeStoreSections(marker(storage),sections(storage),revision,{...meta(revision),omitExternalHistory:true,historyRows}),{code:'state-incomplete'});
  assert.throws(()=>decodeStoreSections(marker(storage),sections(storage),revision,{...meta(0),omitExternalHistory:true}),{code:'state-incomplete'});
  assert.throws(()=>encodeStoreSections(partial.state,{previousStorage:partial.storage}),{code:'history-scope'});
  assert.throws(()=>encodeStoreSections(partial.state,{previousStorage:storage,preserveExternalHistory:true}),{code:'history-scope'});
  assert.throws(()=>encodeStoreSections({...partial.state,closedDays:state.closedDays},{previousStorage:partial.storage,preserveExternalHistory:true}),{code:'history-scope'});
  assert.throws(()=>encodeStoreSections({...partial.state,cancelledSettlements:[{date:state.day.date}]},{previousStorage:partial.storage,preserveExternalHistory:true}),{code:'history-scope'});
  const edited={...partial.state,serialCheck:'🪄局所変更'};
  const nextStorage=encodeStoreSections(edited,{previousStorage:partial.storage,preserveExternalHistory:true});
  assert.equal(nextStorage.fields.has('closedDays'),false);
  assert.deepEqual(nextStorage.externalEntry,storage.externalEntry);
  const expected={...state,serialCheck:edited.serialCheck};
  const restored=decodeStoreSections(marker(nextStorage),sections(nextStorage),revision+1,{...meta(revision+1),historyRows});
  assert.deepEqual(restored.state,expected);
  assert.equal(nextStorage.totalBytes,Buffer.byteLength(JSON.stringify(expected)));
  const v2=encodeStoreSections(state);
  const old=decodeStoreSections(marker(v2),sections(v2),revision,{omitExternalHistory:true});
  assert.notEqual(old.storage.historyOmitted,true);assert.deepEqual(old.state,state);
});

test('V3 full-compatibility ceiling, independent history/live quotas and marker bounds are explicit',()=>{
  const state=fixture(),original=encodeStoreSections(state,{compact:true});
  const partial=decodeStoreSections(marker(original),sections(original),1,{...meta(1),omitExternalHistory:true});
  const inflated={...state,syntheticCapacityProbe:'x'.repeat(maxStoreSnapshotBytes)};
  assert.throws(()=>encodeStoreSections(inflated),{code:'store-size'});
  assert.throws(()=>encodeStoreSections({...partial.state,syntheticCapacityProbe:inflated.syntheticCapacityProbe},{previousStorage:partial.storage,preserveExternalHistory:true}),{code:'store-size'});
  const usage=storeStorageUsage(original);
  assert.equal(usage.liveMaxBytes,maxStoreSnapshotBytes);assert.equal(usage.historyMaxBytes,maxNormalizedHistoryBytes);
  assert.equal(usage.maxBytes,maxFullStateBytes);assert.equal(usage.fullStateMaxBytes,maxFullStateBytes);assert.equal(usage.fullStateAvailable,true);
  assert.equal(usage.liveBytes+usage.normalizedHistoryBytes,usage.bytes);
  // Corrupt/forward-format total still permits a bounded diagnostic, but no
  // complete payload assembly or subsequent write behind the compatibility cap.
  const manifest=JSON.parse(original.manifest.slice(normalizedSectionManifestPrefix.length));
  const entry=manifest.entries.find(item=>item.external);
  const extra=maxFullStateBytes+1-manifest.totalBytes;
  manifest.totalBytes+=extra;entry.bytes+=extra;
  const oversized=normalizedSectionManifestPrefix+JSON.stringify(manifest);
  assert.equal(storageUsageFromManifest(oversized,meta(1)).fullStateAvailable,false);
  assert.throws(()=>decodeStoreSections([{position:0,payload:oversized}],sections(original),1,meta(1)),{code:'full-state-size'});
  const limited=decodeStoreSections([{position:0,payload:oversized}],sections(original),1,{...meta(1),omitExternalHistory:true});
  assert.throws(()=>encodeStoreSections(limited.state,{previousStorage:limited.storage,preserveExternalHistory:true}),{code:'store-size'});
  // An independently oversized archive is rejected even below aggregate max.
  const archiveExtra=maxNormalizedHistoryBytes+1-entry.bytes;
  entry.bytes+=archiveExtra;manifest.totalBytes+=archiveExtra;
  const archiveOversized=normalizedSectionManifestPrefix+JSON.stringify(manifest);
  assert.ok(manifest.totalBytes<maxFullStateBytes);
  const archivePartial=decodeStoreSections([{position:0,payload:archiveOversized}],sections(original),1,{...meta(1),omitExternalHistory:true});
  assert.throws(()=>encodeStoreSections(archivePartial.state,{previousStorage:archivePartial.storage,preserveExternalHistory:true}),{code:'store-size'});
  entry.dates.push(entry.dates[0]);
  assert.throws(()=>storageUsageFromManifest(normalizedSectionManifestPrefix+JSON.stringify(manifest),meta(1)),{code:'state-incomplete'});
});
