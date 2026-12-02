import assert from 'node:assert/strict';
import test from 'node:test';
import {apply,businessDate,createDemo,quote,summary} from '../docs/engine.mjs';
import {normalizeClosedLedgerDay} from './closed-ledger.mjs';
import {normalizeCashLedger} from './cash-movement-ledger.mjs';
import {customerMediaRowKind} from './customer-media.mjs';
import {
  decodeStoreSections,encodeStoreSections,entitySectionManifestPrefix,
  maxCashLedgerBytes,storeStorageUsage,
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
  doIt({type:'recordCashMovement',kind:'deposit',category:'float',amount:5000,reason:'釣銭を補充'},100);
  doIt({type:'recordCashMovement',kind:'expense',category:'transport',amount:500,reason:'交通費'},110);
  doIt({type:'recordCashMovement',kind:'withdrawal',category:'bank',amount:1000,reason:'銀行へ移動'},120);
  doIt({type:'seat',tableIds:['a1'],guests:2,setId:'set60'},200);
  const ticketId=state.tickets.at(-1).id;
  doIt({type:'order',ticketId,items:[{menuId:'highball',quantity:2}]},250);
  doIt({type:'settle',ticketId,payments:[{method:'cash',amount:quote(state,ticketId).remaining}]},300);
  doIt({type:'depart',ticketId},400);
  doIt({type:'close',actualCash:summary(state).expectedCash},500);
  delete state.auditLog;
  state.customers=[{id:'synthetic',name:'顧客-😀',photo:'data:image/png;base64,'+'AAAA'.repeat(220)}];
  return state;
};
const history=state=>state.closedDays.flatMap(day=>{
  const normalized=normalizeClosedLedgerDay({day,cancellations:(state.cancelledSettlements??[]).filter(row=>row.date===day.date)});
  assert.ok(normalized);
  return Object.entries(normalized).flatMap(([row_kind,rows])=>rows.map(value=>({row_kind,payload:JSON.stringify(value)})));
});
// Ledger rows are oldest-first; the payload column is the last column.
const cashRows=state=>normalizeCashLedger(state).movements.map(row=>({payload:row.at(-1)}));
function fixtureV7(){
  const state=fixture();
  assert.equal(state.cashMovements.length,3);
  const v3=encodeStoreSections(state,{compact:true});
  const v4=encodeStoreSections(state,{previousStorage:v3,normalizeMedia:true});
  const v5=encodeStoreSections(state,{previousStorage:v4,normalizeEntities:true});
  const v7=encodeStoreSections(state,{previousStorage:v5,normalizeCash:true});
  return {state,v5,v7};
}

test('V5→V7 externalizes cashMovements into a cash-ledger manifest entry without changing total bytes',()=>{
  const {state,v5,v7}=fixtureV7();
  assert.equal(v7.cashNormalized,true);
  assert.equal(v7.fields.has('cashMovements'),false);
  const entry=parseMarker(v7).entries.find(({name})=>name==='cashMovements');
  assert.equal(entry.external,'cash-ledger');
  assert.equal(entry.count,0);
  assert.equal(entry.reversed,false);
  assert.equal(entry.movementCount,state.cashMovements.length);
  assert.equal(entry.bytes,Buffer.byteLength(JSON.stringify(state.cashMovements)));
  assert.equal(v7.cashBytes,entry.bytes);
  assert.equal(v7.cashCount,state.cashMovements.length);
  assert.equal(v7.totalBytes,v5.totalBytes);
});

test('V7 round-trips the exact state from ledger payloads',()=>{
  const {state,v7}=fixtureV7();
  const restored=decodeStoreSections(marker(v7),sections(v7),6,{...meta(6),historyRows:history(state),mediaRows:media(v7),cashRows:cashRows(state)});
  assert.deepEqual(restored.state,state);
  assert.equal(restored.storage.cashNormalized,true);
  assert.deepEqual(restored.storage.compareFields.get('cashMovements'),v7.compareFields.get('cashMovements'));
});

test('V7 saves stay externalized and round-trip appends and in-place corrections',()=>{
  const {state,v7}=fixtureV7();
  const restored=decodeStoreSections(marker(v7),sections(v7),6,{...meta(6),historyRows:history(state),mediaRows:media(v7),cashRows:cashRows(state)});
  const appended={...restored.state,cashMovements:[...restored.state.cashMovements,
    {id:'cash-append-1',date:businessDate(at),at:at+600,kind:'deposit',category:'other',amount:300,reason:'手動入金',destination:'',actor:{id:'owner',label:'店舗管理者',role:'admin'}}]};
  const savedAppend=encodeStoreSections(appended,{previousStorage:restored.storage});
  assert.equal(savedAppend.cashNormalized,true);
  assert.equal(savedAppend.cashCount,4);
  const restoredAppend=decodeStoreSections(marker(savedAppend),sections(savedAppend),7,{...meta(7),historyRows:history(state),mediaRows:media(savedAppend),cashRows:cashRows(appended)});
  assert.deepEqual(restoredAppend.state,appended);
  const corrected={...restoredAppend.state,cashMovements:restoredAppend.state.cashMovements.map((row,index)=>index===0?{...row,voidedAt:at+700,voidReason:'二重記録の取消'}:row)};
  const savedCorrection=encodeStoreSections(corrected,{previousStorage:restoredAppend.storage});
  assert.equal(savedCorrection.cashCount,4);
  assert.equal(savedCorrection.cashBytes,Buffer.byteLength(JSON.stringify(corrected.cashMovements)));
  const restoredCorrection=decodeStoreSections(marker(savedCorrection),sections(savedCorrection),8,{...meta(8),historyRows:history(state),mediaRows:media(savedCorrection),cashRows:cashRows(corrected)});
  assert.deepEqual(restoredCorrection.state,corrected);
});

test('V7 rejects migration before V5 and invalid cash records',()=>{
  const {state,v5}=fixtureV7();
  const v4=encodeStoreSections(state,{previousStorage:encodeStoreSections(state,{compact:true}),normalizeMedia:true});
  assert.throws(
    ()=>encodeStoreSections(state,{previousStorage:v4,normalizeCash:true}),
    error=>error.code==='cash-compaction-unavailable');
  assert.equal(v5.cashNormalized,undefined);
  const duplicated={...state,cashMovements:[...state.cashMovements,state.cashMovements[0]]};
  assert.throws(
    ()=>encodeStoreSections(duplicated,{previousStorage:v5,normalizeCash:true}),
    error=>error.code==='cash-compaction-unavailable');
  const invalid={...state,cashMovements:state.cashMovements.map((row,index)=>index===0?{...row,amount:0}:row)};
  assert.throws(
    ()=>encodeStoreSections(invalid,{previousStorage:v5,normalizeCash:true}),
    error=>error.code==='cash-compaction-unavailable');
});

test('V7 decode rejects missing, extra and tampered ledger payloads',()=>{
  const {state,v7}=fixtureV7();
  const rows=cashRows(state);
  const base={...meta(6),historyRows:history(state),mediaRows:media(v7)};
  assert.throws(()=>decodeStoreSections(marker(v7),sections(v7),6,{...base,cashRows:rows.slice(1)}));
  assert.throws(()=>decodeStoreSections(marker(v7),sections(v7),6,{...base,cashRows:[...rows,{payload:'{"id":"extra"}'}]}));
  const tampered=rows.map((row,index)=>index===0?{payload:row.payload+' '}:row);
  assert.throws(()=>decodeStoreSections(marker(v7),sections(v7),6,{...base,cashRows:tampered}));
  assert.throws(()=>decodeStoreSections(marker(v7),sections(v7),6,{...base,cashRows:[]}));
});

test('V7 usage reporting moves ledger bytes out of the live allowance',()=>{
  const {v5,v7}=fixtureV7();
  const usage=storeStorageUsage(v7),before=storeStorageUsage(v5);
  assert.equal(usage.cashNormalized,true);
  assert.equal(usage.cashMaxBytes,maxCashLedgerBytes);
  assert.equal(usage.liveBytes+usage.cashBytes,before.liveBytes);
  assert.equal(usage.maxBytes,before.maxBytes+maxCashLedgerBytes);
});
