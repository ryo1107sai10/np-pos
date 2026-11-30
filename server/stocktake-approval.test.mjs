import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {DatabaseSync} from 'node:sqlite';
import {applyCommand,createStore,inviteMember,listStores,listAudit,readState} from './database.mjs';
import {stocktakeBasis} from '../docs/stocktake-approval.mjs';
const schema=readFileSync(new URL('./schema.sql',import.meta.url),'utf8');
function fixture(){const sqlite=new DatabaseSync(':memory:');sqlite.exec(schema);const query=(sql,params)=>{const results=sqlite.prepare(sql).all(...params);return {results,meta:sqlite.prepare('SELECT changes() AS changes').get()};};return {close:()=>sqlite.close(),prepare(sql){const bind=(...params)=>({query:()=>query(sql,params),all:async()=>query(sql,params),first:async()=>query(sql,params).results[0]??null});return {bind,...bind()};},async batch(statements){sqlite.exec('BEGIN');try{const rows=statements.map(s=>s.query());sqlite.exec('COMMIT');return rows;}catch(e){sqlite.exec('ROLLBACK');throw e;}}};}
const owner={uid:'owner',email:'owner@example.test'},manager={uid:'manager',email:'manager@example.test'},staff={uid:'staff',email:'staff@example.test'},outsider={uid:'outsider',email:'outsider@example.test'};
test('cloud stores apply stocktake approval under an independent admin in a single revision with audit and idempotency',async t=>{
 const db=fixture();t.after(()=>db.close());const {store:{id}}=await createStore(db,owner,'棚卸テスト');
 await inviteMember(db,owner,id,manager.email,'manager');await listStores(db,manager);await inviteMember(db,owner,id,staff.email,'staff');await listStores(db,staff);
 const execute=(actor,expectedRevision,operationId,command)=>applyCommand(db,actor,id,{expectedRevision,operationId:`stocktake-test-${operationId}`,command});
 let result=await execute(owner,0,'count-open',{type:'open',openingCash:0});result=await execute(owner,result.revision,'count-setting',{type:'saveStocktakeApprovalSetting',enabled:true,reason:'棚卸の二者確認'});
 const stockId='beer',basis=stocktakeBasis(result.state,stockId),request={type:'requestStocktake',stockId,basis,actualQuantity:basis.quantity-1,reason:'棚卸の実数'};
 await assert.rejects(execute(staff,result.revision,'count-denied',request),{code:'forbidden'});await assert.rejects(execute(outsider,result.revision,'count-outside',request));
 const pending=await execute(manager,result.revision,'count-request',request);const row=pending.state.stocktakeApproval.entries[0];assert.equal(pending.state.stock.find(x=>x.id===stockId).quantity,basis.quantity);
 const review={type:'reviewStocktake',requestId:row.id,decision:'approve',confirmedActualQuantity:request.actualQuantity,reason:'再確認した実数'};
 await assert.rejects(execute(manager,pending.revision,'count-same',review),{code:'forbidden'});
 const final=await execute(owner,pending.revision,'count-apply',review);assert.equal(final.revision,pending.revision+1);assert.equal(final.state.stock.find(x=>x.id===stockId).quantity,request.actualQuantity);assert.equal(final.state.stocktakeApproval.entries[0].status,'applied');
 const retry=await execute(owner,pending.revision,'count-apply',review);assert.equal(retry.revision,final.revision);assert.equal(retry.state.movements.filter(x=>x.kind==='stocktake').length,1);
 assert.equal((await readState(db,staff,id)).state.stocktakeApproval,undefined);
 const log=await listAudit(db,owner,id);assert.ok(log.events.some(row=>row.action==='requestStocktake'));assert.ok(log.events.some(row=>row.action==='reviewStocktake'));
});
