import test from 'node:test';import assert from 'node:assert/strict';
import {localInventoryPage,renderInventoryLedger} from '../docs/inventory-ledger-ui.mjs';
const date='2026-11-30';
test('inventory pages preserve order and unknown legacy dates are excluded only for explicit date filters',()=>{
 const movements=Array.from({length:65},(_,i)=>({id:'m'+i,stockId:i%2?'soda':'whisky',stockName:'在庫',date:i===0?undefined:date,quantity:0.125,unit:'本',unitCost:1.123456,valueChange:0.125,kind:'adjust',reason:'<script>not HTML</script>'}));
 const p=localInventoryPage(movements),second=localInventoryPage(movements,{before:p.nextBefore}),third=localInventoryPage(movements,{before:second.nextBefore});assert.deepEqual([...p.records,...second.records,...third.records].map(r=>r.movement),movements);assert.equal(third.nextBefore,null);
 const filtered=localInventoryPage(movements,{start:date,end:date,stockId:'whisky'});assert.ok(filtered.records.every(r=>r.movement.date===date&&r.movement.stockId==='whisky'));
 const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');const html=renderInventoryLedger({result:p,filters:{},stockOptions:[]},{escape,button:l=>`<button>${l}</button>`});assert.match(html,/1\.123456/);assert.match(html,/営業日不明/);assert.doesNotMatch(html,/<script>/);assert.throws(()=>localInventoryPage(movements,{start:'2026-12-01',end:date}));
});
