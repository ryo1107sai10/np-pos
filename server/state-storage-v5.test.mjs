import assert from 'node:assert/strict';
import test from 'node:test';
import {apply,businessDate,createDemo,quote,summary} from '../docs/engine.mjs';
import {normalizeClosedLedgerDay} from './closed-ledger.mjs';
import {customerMediaRowKind,maxCustomerMediaBytes,maxEntityCustomerMediaBytes} from './customer-media.mjs';
import {
  decodeStoreSections,encodeStoreSections,entitySectionManifestPrefix,isEntityNormalizedManifest,isMediaNormalizedManifest,
  maxEntityNormalizedStoreBytes,maxEntityNormalizedHistoryBytes,maxNormalizedHistoryBytes,maxFullStateBytes,maxStoreSnapshotBytes,
  objectEntitySectionPrefix,ticketEntitySectionPrefix,stateChunkLength,storeStorageUsage,storageUsageFromManifest,
} from './state-storage.mjs';

const at=Date.parse('2026-11-29T23:00:00+09:00');
const meta=revision=>({revision,ledgerSourceRevision:revision,ledgerFormat:1,ledgerOmittedDays:0});
const marker=storage=>[{position:0,payload:storage.manifest}];
const sections=storage=>[...storage.fields].flatMap(([section,parts])=>parts.map((payload,position)=>({section,position,payload}))).sort((a,b)=>a.section.localeCompare(b.section)||a.position-b.position);
const media=storage=>[...storage.mediaRows.values()].map(value=>({row_kind:customerMediaRowKind,payload:JSON.stringify(value)}));
const child=(prefix,id,field)=>prefix+JSON.stringify([id,field]);
const parseMarker=storage=>JSON.parse(storage.manifest.slice(entitySectionManifestPrefix.length));
const encodeMarker=manifest=>entitySectionManifestPrefix+JSON.stringify(manifest);
const omitClosed=({closedDays,...rest})=>rest;
const fixture=()=>{
  let state=createDemo('closed',at);
  const doIt=(action,offset=0)=>{state=apply(state,action,at+offset);};
  doIt({type:'open',date:businessDate(at),openingCash:1000});
  doIt({type:'seat',tableIds:['a1'],guests:2,setId:'set60'},100);
  const ticketId=state.tickets.at(-1).id;
  doIt({type:'order',ticketId,items:[{menuId:'highball',quantity:2}]},150);
  doIt({type:'settle',ticketId,payments:[{method:'cash',amount:quote(state,ticketId).remaining}]},200);
  doIt({type:'depart',ticketId},300);
  doIt({type:'close',actualCash:summary(state).expectedCash},400);
  delete state.auditLog;
  state.customers=[{id:'synthetic',name:'顧客-😀',photo:'data:image/png;base64,'+'AAAA'.repeat(220)}];
  state.staffLabor={people:[{id:'person',name:'スタッフ'}],rates:[{personId:'person',hourlyRate:1500}],attendance:[{personId:'person',date:businessDate(at),minutes:90}]};
  state.payroll={rates:[{castId:'a',hourlyRate:2000}],records:[{month:'2026-11',castId:'a',note:'給与'}],settings:{version:1}};
  state.staffPayroll={records:[{personId:'person',month:'2026-11'}],links:[]};
  // Exercise non-ASCII data and continuation rows, including a long record
  // which spans multiple storage chunks.
  state.syntheticLarge=[{id:'large',detail:'😀'.repeat(stateChunkLength+1)},null,'^',-12,[]];
  return state;
};
const history=state=>state.closedDays.flatMap(day=>{
  const normalized=normalizeClosedLedgerDay({day,cancellations:(state.cancelledSettlements??[]).filter(row=>row.date===day.date)});
  assert.ok(normalized);
  return Object.entries(normalized).flatMap(([row_kind,rows])=>rows.map(value=>({row_kind,payload:JSON.stringify(value)})));
});
function fixtureV5(){
  const state=fixture();
  const v3=encodeStoreSections(state,{compact:true}),v4=encodeStoreSections(state,{previousStorage:v3,normalizeMedia:true});
  const v5=encodeStoreSections(state,{previousStorage:v4,normalizeEntities:true});
  return {state,v3,v4,v5};
}

test('V4→V5 stores separate ticket child and labor/payroll records and preserves exact JSON, ordinal and comparison fields',()=>{
  const {state,v3,v4,v5}=fixtureV5();
  assert.equal(isEntityNormalizedManifest(v4.manifest),false);
  assert.equal(isEntityNormalizedManifest(v5.manifest),true);
  assert.equal(isMediaNormalizedManifest(v5.manifest),true);
  assert.equal(v5.format,3);
  assert.equal(v5.entityNormalized,true);
  assert.equal(v5.totalBytes,Buffer.byteLength(JSON.stringify(state)));
  const ticket=state.tickets[0],lineKey=child(ticketEntitySectionPrefix,ticket.id,'lines');
  assert.ok(ticket.lines.length>0);
  assert.deepEqual(v5.fields.get(lineKey).map(JSON.parse),ticket.lines);
  assert.equal(v5.fields.get('tickets').every(row=>row.startsWith('!')),true);
  assert.deepEqual(v5.fields.get('movements').map(JSON.parse),[...state.movements].reverse());
  assert.deepEqual(v5.compareFields.get('movements'),v4.compareFields.get('movements'));
  assert.deepEqual(v5.compareFields.get('tickets'),v4.compareFields.get('tickets'));
  for(const [name,field] of [['staffLabor','attendance'],['payroll','records'],['staffPayroll','records']]){
    assert.deepEqual(v5.fields.get(child(objectEntitySectionPrefix,name,field)).map(JSON.parse),state[name][field]);
  }
  assert.ok(v5.fields.get('syntheticLarge')[0].startsWith('~'));
  const restored=decodeStoreSections(marker(v5),sections(v5),3,{...meta(3),historyRows:history(state),mediaRows:media(v5)});
  assert.deepEqual(restored.state,state);
  assert.equal(JSON.stringify(omitClosed(restored.state)),JSON.stringify(omitClosed(state)));
  for(const [name,pieces] of v4.compareFields)if(name!=='closedDays')assert.deepEqual(restored.storage.compareFields.get(name),pieces);
  const usage=storeStorageUsage(v5);
  assert.equal(usage.maxBytes,maxEntityNormalizedStoreBytes);
  assert.equal(usage.historyMaxBytes,maxEntityNormalizedHistoryBytes);
  assert.equal(usage.mediaMaxBytes,maxEntityCustomerMediaBytes);
  assert.equal(usage.liveMaxBytes,maxStoreSnapshotBytes);
  assert.equal(usage.fullStateMaxBytes,maxFullStateBytes);
  assert.ok(usage.entityRowsCount>state.tickets.length);
  assert.deepEqual(storageUsageFromManifest(v5.manifest,meta(3)),usage);
  assert.equal(storeStorageUsage(v4).historyMaxBytes,maxNormalizedHistoryBytes);
  assert.equal(storeStorageUsage(v4).mediaMaxBytes,maxCustomerMediaBytes);
  assert.throws(()=>encodeStoreSections(state,{previousStorage:v3,normalizeEntities:true}),{code:'entity-compaction-unavailable'});
  assert.throws(()=>encodeStoreSections(state,{previousStorage:v5,normalizeEntities:true}),{code:'entity-compaction-unavailable'});
});

test('V5 omitted history/media migration retains all untouched rows; one ticket line only alters its child stream and header',()=>{
  const {state,v4}=fixtureV5();
  const partial=decodeStoreSections(marker(v4),sections(v4),2,{...meta(2),omitExternalHistory:true,omitCustomerMedia:true});
  const opts={previousStorage:partial.storage,preserveExternalHistory:true,preserveCustomerMedia:true,allowLargeHistory:true};
  const migrated=encodeStoreSections(partial.state,{...opts,normalizeEntities:true});
  const before=decodeStoreSections(marker(migrated),sections(migrated),3,{...meta(3),omitExternalHistory:true,omitCustomerMedia:true});
  const changed=structuredClone(before.state),ticket=changed.tickets[0];
  ticket.lines.push({...ticket.lines[0],id:'extra-line'});
  // A payroll row or inventory item elsewhere must not be rewritten.
  const saved=encodeStoreSections(changed,{...opts,previousStorage:before.storage});
  const updatedSections=[...saved.fields].filter(([key,pieces])=>JSON.stringify(pieces)!==JSON.stringify(migrated.fields.get(key))).map(([key])=>key).sort();
  assert.deepEqual(updatedSections,[child(ticketEntitySectionPrefix,ticket.id,'lines'),'tickets'].sort());
  assert.equal(saved.entityRowsCount,migrated.entityRowsCount+1);
  assert.deepEqual(saved.fields.get(child(ticketEntitySectionPrefix,ticket.id,'lines')).slice(0,-1),migrated.fields.get(child(ticketEntitySectionPrefix,ticket.id,'lines')));
  const expected=structuredClone(state);expected.tickets[0].lines.push({...expected.tickets[0].lines[0],id:'extra-line'});
  const restored=decodeStoreSections(marker(saved),sections(saved),4,{...meta(4),historyRows:history(state),mediaRows:media(v4)});
  assert.deepEqual(restored.state,expected);
  assert.equal(JSON.stringify(omitClosed(restored.state)),JSON.stringify(omitClosed(expected)));
});

test('V5 fails closed for missing/extra rows, broken child descriptors, duplicate IDs and dangling fragments',()=>{
  const {state,v4,v5}=fixtureV5();
  const rows=sections(v5),ticket=state.tickets[0],lineKey=child(ticketEntitySectionPrefix,ticket.id,'lines');
  const decode=(sectionRows,manifest=v5.manifest)=>decodeStoreSections([{position:0,payload:manifest}],sectionRows,3,{...meta(3),historyRows:history(state),mediaRows:media(v5)});
  const bad=[rows.filter(row=>row.section!==lineKey),[...rows,{section:'unexpected',position:0,payload:'{}'}],
    rows.filter(row=>!(row.section==='syntheticLarge'&&row.position===1)),
    rows.map(row=>row.section===lineKey&&row.position===0?{...row,payload:row.payload+' '}:row)];
  for(const altered of bad)assert.throws(()=>decode(altered),{code:'state-incomplete'});
  const wrongCount=parseMarker(v5);wrongCount.entries.find(entry=>entry.name==='tickets').childCount++;
  assert.throws(()=>decode(rows,encodeMarker(wrongCount)),{code:'state-incomplete'});
  const badHeader=rows.map(row=>{
    if(row.section!=='tickets'||row.position!==0)return row;
    const envelope=JSON.parse(row.payload.slice(1));envelope[1][0][1]++;
    return {...row,payload:'!'+JSON.stringify(envelope)};
  });
  assert.throws(()=>decode(badHeader),{code:'state-incomplete'});
  const duplicate=structuredClone(state);duplicate.tickets.push(duplicate.tickets[0]);
  assert.throws(()=>encodeStoreSections(duplicate,{previousStorage:v4,normalizeEntities:true}),{code:'entity-compaction-unavailable'});
  assert.throws(()=>encodeStoreSections({...state,[lineKey]:[]},{previousStorage:v4,normalizeEntities:true}),{code:'entity-compaction-unavailable'});
});

test('V5 capacity no longer shares the V4 closed-history quota; still rejects over-capacity scoped saves and full oversized HTTP state',()=>{
  const {v5}=fixtureV5();
  const inflated=parseMarker(v5),history=inflated.entries.find(entry=>entry.external),extra=maxNormalizedHistoryBytes+1-history.bytes;
  history.bytes+=extra;inflated.totalBytes+=extra;
  const diagnostic=storageUsageFromManifest(encodeMarker(inflated),meta(3));
  assert.equal(diagnostic.fullStateAvailable,false);
  assert.ok(diagnostic.normalizedHistoryBytes<=diagnostic.historyMaxBytes);
  assert.throws(()=>decodeStoreSections([{position:0,payload:encodeMarker(inflated)}],sections(v5),3,meta(3)),{code:'full-state-size'});
  const partial=decodeStoreSections([{position:0,payload:encodeMarker(inflated)}],sections(v5),3,{...meta(3),omitExternalHistory:true,omitCustomerMedia:true});
  const opts={previousStorage:partial.storage,preserveExternalHistory:true,preserveCustomerMedia:true,allowLargeHistory:true};
  assert.equal(encodeStoreSections(partial.state,opts).totalBytes,inflated.totalBytes);
  const over=maxEntityNormalizedHistoryBytes+1-history.bytes;history.bytes+=over;inflated.totalBytes+=over;
  const overLimit=decodeStoreSections([{position:0,payload:encodeMarker(inflated)}],sections(v5),3,{...meta(3),omitExternalHistory:true,omitCustomerMedia:true});
  assert.throws(()=>encodeStoreSections(overLimit.state,{...opts,previousStorage:overLimit.storage}),{code:'store-size'});
});
