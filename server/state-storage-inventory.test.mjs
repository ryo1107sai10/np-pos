import assert from 'node:assert/strict';
import test from 'node:test';
import {apply,businessDate,createDemo,quote,summary} from '../docs/engine.mjs';
import {normalizeClosedLedgerDay} from './closed-ledger.mjs';
import {normalizeInventoryLedger} from './inventory-ledger.mjs';
import {customerMediaRowKind} from './customer-media.mjs';
import {
  decodeStoreSections,encodeStoreSections,entitySectionManifestPrefix,
  maxInventoryLedgerBytes,storeStorageUsage,storageUsageFromManifest,
} from './state-storage.mjs';

const at=Date.parse('2026-11-29T23:00:00+09:00');
const meta=revision=>({revision,ledgerSourceRevision:revision,ledgerFormat:1,ledgerOmittedDays:0});
const marker=storage=>[{position:0,payload:storage.manifest}];
const sections=storage=>[...storage.fields].flatMap(([section,parts])=>parts.map((payload,position)=>({section,position,payload}))).sort((a,b)=>a.section.localeCompare(b.section)||a.position-b.position);
const media=storage=>[...storage.mediaRows.values()].map(value=>({row_kind:customerMediaRowKind,payload:JSON.stringify(value)}));
const parseMarker=storage=>JSON.parse(storage.manifest.slice(entitySectionManifestPrefix.length));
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
  return state;
};
const history=state=>state.closedDays.flatMap(day=>{
  const normalized=normalizeClosedLedgerDay({day,cancellations:(state.cancelledSettlements??[]).filter(row=>row.date===day.date)});
  assert.ok(normalized);
  return Object.entries(normalized).flatMap(([row_kind,rows])=>rows.map(value=>({row_kind,payload:JSON.stringify(value)})));
});
// Ledger rows arrive oldest-first; the payload column is the last column.
const inventoryRows=state=>normalizeInventoryLedger(state).movements.map(row=>({payload:row.at(-1)}));
function fixtureV6(){
  const state=fixture();
  assert.ok(state.movements.length>0);
  const v3=encodeStoreSections(state,{compact:true});
  const v4=encodeStoreSections(state,{previousStorage:v3,normalizeMedia:true});
  const v5=encodeStoreSections(state,{previousStorage:v4,normalizeEntities:true});
  const v6=encodeStoreSections(state,{previousStorage:v5,normalizeInventory:true});
  return {state,v5,v6};
}

test('V5→V6 externalizes movements into an inventory-ledger manifest entry without changing total bytes',()=>{
  const {state,v5,v6}=fixtureV6();
  assert.equal(v6.inventoryNormalized,true);
  assert.equal(v6.fields.has('movements'),false);
  const entry=parseMarker(v6).entries.find(({name})=>name==='movements');
  assert.equal(entry.external,'inventory-ledger');
  assert.equal(entry.count,0);
  assert.equal(entry.reversed,true);
  assert.equal(entry.movementCount,state.movements.length);
  assert.equal(entry.bytes,Buffer.byteLength(JSON.stringify(state.movements)));
  assert.equal(v6.inventoryBytes,entry.bytes);
  assert.equal(v6.inventoryCount,state.movements.length);
  assert.equal(v6.totalBytes,v5.totalBytes);
});

test('V6 round-trips the exact state from ledger payloads and keeps V5 comparison pieces',()=>{
  const {state,v5,v6}=fixtureV6();
  const restored=decodeStoreSections(marker(v6),sections(v6),6,{...meta(6),historyRows:history(state),mediaRows:media(v6),inventoryRows:inventoryRows(state)});
  assert.deepEqual(restored.state,state);
  assert.equal(restored.storage.inventoryNormalized,true);
  assert.equal(restored.storage.inventoryOmitted,undefined);
  assert.deepEqual(restored.storage.compareFields.get('movements'),v5.compareFields.get('movements'));
});

test('V6 omitted reads return an empty movements array and flag the storage',()=>{
  const {state,v6}=fixtureV6();
  const restored=decodeStoreSections(marker(v6),sections(v6),6,{...meta(6),historyRows:history(state),mediaRows:media(v6),omitInventory:true});
  assert.deepEqual(restored.state.movements,[]);
  assert.equal(restored.storage.inventoryOmitted,true);
  assert.equal(restored.storage.inventoryCount,state.movements.length);
  const {movements:_omit,...rest}=restored.state,{movements:_orig,...expected}=state;
  assert.deepEqual(rest,expected);
});

test('V6 append-only saves from an omitted snapshot grow the external entry by the exact delta',()=>{
  const {state,v6}=fixtureV6();
  const omitted=decodeStoreSections(marker(v6),sections(v6),6,{...meta(6),mediaRows:media(v6),omitExternalHistory:true,omitInventory:true});
  const record={id:'movement-append-1',stockId:state.stock[0].id,kind:'adjustment',quantity:1,at:at+500,date:businessDate(at)};
  const next={...omitted.state,movements:[record]};
  const saved=encodeStoreSections(next,{previousStorage:omitted.storage,preserveExternalHistory:true,allowLargeHistory:true,appendInventory:true});
  assert.equal(saved.inventoryCount,state.movements.length+1);
  assert.equal(saved.inventoryBytes,v6.inventoryBytes+Buffer.byteLength(JSON.stringify(record))+1);
  assert.equal(saved.appendedInventoryCount,1);
  const rows=[...inventoryRows(state),{payload:JSON.stringify(record)}];
  const restored=decodeStoreSections(marker(saved),sections(saved),7,{...meta(7),historyRows:history(state),mediaRows:media(saved),inventoryRows:rows});
  assert.deepEqual(restored.state.movements,[record,...state.movements]);
});

test('V6 rejects append saves without the append flag and migration before V5',()=>{
  const {state,v5,v6}=fixtureV6();
  const omitted=decodeStoreSections(marker(v6),sections(v6),6,{...meta(6),mediaRows:media(v6),omitExternalHistory:true,omitInventory:true});
  assert.throws(
    ()=>encodeStoreSections({...omitted.state,movements:[{id:'x1',stockId:'s1'}]},{previousStorage:omitted.storage,preserveExternalHistory:true,allowLargeHistory:true}),
    error=>error.code==='inventory-scope');
  const v4=encodeStoreSections(state,{previousStorage:encodeStoreSections(state,{compact:true}),normalizeMedia:true});
  assert.throws(
    ()=>encodeStoreSections(state,{previousStorage:v4,normalizeInventory:true}),
    error=>error.code==='inventory-compaction-unavailable');
  assert.equal(v5.inventoryNormalized,undefined);
});

test('V6 decode rejects missing, extra and tampered ledger payloads',()=>{
  const {state,v6}=fixtureV6();
  const rows=inventoryRows(state);
  const base={...meta(6),historyRows:history(state),mediaRows:media(v6)};
  assert.throws(()=>decodeStoreSections(marker(v6),sections(v6),6,{...base,inventoryRows:rows.slice(1)}));
  assert.throws(()=>decodeStoreSections(marker(v6),sections(v6),6,{...base,inventoryRows:[...rows,{payload:'{"id":"extra"}'}]}));
  const tampered=rows.map((row,index)=>index===0?{payload:row.payload+' '}:row);
  assert.throws(()=>decodeStoreSections(marker(v6),sections(v6),6,{...base,inventoryRows:tampered}));
  assert.throws(()=>decodeStoreSections(marker(v6),sections(v6),6,{...base,omitInventory:true,inventoryRows:rows}));
});

test('V6 usage reporting moves ledger bytes out of the live allowance',()=>{
  const {v5,v6}=fixtureV6();
  const usage=storeStorageUsage(v6),before=storeStorageUsage(v5);
  assert.equal(usage.inventoryNormalized,true);
  assert.equal(usage.inventoryMaxBytes,maxInventoryLedgerBytes);
  assert.equal(usage.liveBytes+usage.inventoryBytes,before.liveBytes);
  assert.equal(usage.maxBytes,before.maxBytes+maxInventoryLedgerBytes);
  const fromManifest=storageUsageFromManifest(v6.manifest,meta(6));
  assert.equal(fromManifest.inventoryNormalized,true);
  assert.equal(fromManifest.inventoryBytes,usage.inventoryBytes);
  assert.equal(fromManifest.inventoryCount,usage.inventoryCount);
});
