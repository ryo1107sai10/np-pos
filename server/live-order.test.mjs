import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {databaseAdapter} from './restore-drill.mjs';
import {applyCommand,compactClosedHistory,createStore,inviteMember,listStores,migrateState,readState,listAudit,listClosedLedger,inspectClosedHistory} from './database.mjs';
import {apply,businessDate,createDemo,quote,summary} from '../docs/engine.mjs';
import {maxFullStateBytes,normalizedSectionManifestPrefix} from './state-storage.mjs';
const schema=readFileSync(new URL('./schema.sql',import.meta.url),'utf8');
const owner={uid:'hot-order-owner',email:'owner@example.test'},staff={uid:'hot-order-staff',email:'staff@example.test'},manager={uid:'hot-order-manager',email:'manager@example.test'},outside={uid:'hot-order-outside',email:'outside@example.test'};
const command=(db,actor,id,expectedRevision,command,flags={})=>applyCommand(db,actor,id,{operationId:crypto.randomUUID(),expectedRevision,command,...flags});
const historyRead=sql=>/JOIN np_closed_ledger_(?:days|tickets|lines|tenders)\b/.test(sql);
async function fixture(t){
 const sqlite=new DatabaseSync(':memory:');t.after(()=>sqlite.close());sqlite.exec(schema);const base=databaseAdapter(sqlite),queries=[];
 const db={...base,prepare(sql){queries.push(sql);return base.prepare(sql);}};
 const {store:{id}}=await createStore(db,owner,'同時注文隔離店');for(const [actor,role] of [[staff,'staff'],[manager,'manager']]){await inviteMember(db,owner,id,actor.email,role);await listStores(db,actor);}
 const at=Date.now()-86_400_000;let state=createDemo('closed',at);const step=value=>{state=apply(state,value,at);};step({type:'open',date:businessDate(at),openingCash:12000});step({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});const closedTicket=state.tickets[0].id;step({type:'settle',ticketId:closedTicket,payments:[{method:'cash',amount:quote(state,closedTicket).remaining}]});step({type:'depart',ticketId:closedTicket});step({type:'close',actualCash:summary(state).expectedCash});
 let current=await migrateState(db,owner,id,{operationId:crypto.randomUUID(),snapshot:state});current=await compactClosedHistory(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:current.revision,reason:'閉店後分割'});assert.ok(current.historyRevision>=1);
 current=await command(db,owner,id,current.revision,{type:'open',date:businessDate(),openingCash:12000});current=await command(db,owner,id,current.revision,{type:'seat',tableIds:['a1'],guests:1,setId:'set60'});
 const order={type:'order',ticketId:current.state.tickets[0].id,items:[{menuId:'highball',quantity:1,castIds:[]}]};
 return {sqlite,db,id,current,order,queries};
}
function merged(response,base){assert.equal(response.state,undefined);const patch=response.liveOrderPatch;assert.ok(patch);assert.equal(patch.baseRevision,base.revision);assert.equal(response.historyRevision,base.historyRevision);const state={...patch.state};for(const field of patch.omittedFields){assert.equal(Object.hasOwn(state,field),false);state[field]=base.state[field];}return state;}
const patchFlags=base=>({allowConcurrentOrder:true,liveOrderPatch:true,historyRevision:base.historyRevision});
const historicalRows=(sqlite,id)=>['days','tickets','lines','tenders'].map(name=>sqlite.prepare(`SELECT * FROM np_closed_ledger_${name} WHERE store_id=? ORDER BY 1,2,3`).all(id));

test('V3 hot order never joins closed rows; exact full-state projection, audit/inventory/revision fence for all built-in roles',async t=>{
 const {db,sqlite,id,current,order,queries}=await fixture(t),historical=historicalRows(sqlite,id),before=sqlite.prepare('SELECT * FROM np_closed_ledger_projection WHERE store_id=?').get(id);
 let revision=current.revision;
 for(const actor of [owner,staff,manager]){
  const base=await readState(db,actor,id);assert.equal(base.revision,revision);queries.length=0;
  const response=await command(db,actor,id,revision,order,patchFlags(base));assert.equal(response.revision,revision+1);revision=response.revision;
  assert.equal(queries.some(historyRead),false,'hot SQL must not query archive entity rows');
  const result=merged(response,base),fresh=await readState(db,actor,id);assert.deepEqual(result,fresh.state);
  assert.deepEqual(response.liveOrderPatch.omittedFields,actor===staff?['floorMonthSales']:['closedDays']);
 }
 assert.deepEqual(historicalRows(sqlite,id),historical);const after=sqlite.prepare('SELECT * FROM np_closed_ledger_projection WHERE store_id=?').get(id);assert.equal(after.source_revision,revision);assert.equal(after.ledger_revision,before.ledger_revision);
 const archive=sqlite.prepare('SELECT * FROM np_archive_projection WHERE store_id=?').get(id);assert.equal(archive.source_revision,revision);
 const saved=(await readState(db,owner,id)).state;assert.equal(saved.tickets[0].lines.filter(row=>row.menuId==='highball').length,3);
 const stockRecipe=saved.menu.find(row=>row.id==='highball').recipe;for(const {stockId,quantity} of stockRecipe)assert.equal(saved.stock.find(row=>row.id===stockId).quantity,current.state.stock.find(row=>row.id===stockId).quantity-quantity*3);
 assert.equal((await listAudit(db,owner,id,{limit:20})).events.filter(row=>row.action==='order').length,3);
});

test('GET catch-up and bounded concurrent rebase keep closedDays intact; unsupported scope falls back without a partial state',async t=>{
 const {db,id,current,order,queries}=await fixture(t);const base=current;const first=await command(db,owner,id,base.revision,order,patchFlags(base));assert.ok(first.liveOrderPatch);
 const second=await command(db,owner,id,base.revision,order,patchFlags(base));assert.ok(second.liveOrderPatch);assert.equal(second.revision,first.revision+1);
 queries.length=0;const patch=await readState(db,owner,id,base.revision,{liveOrderPatch:true,historyRevision:base.historyRevision});assert.ok(patch.liveOrderPatch);assert.equal(queries.some(historyRead),false);assert.deepEqual(merged(patch,base),(await readState(db,owner,id)).state);
 const legacy=await readState(db,owner,id,base.revision);assert.ok(legacy.state.closedDays.length);assert.equal(legacy.liveOrderPatch,undefined);
 const stale=await command(db,owner,id,second.revision,order,{...patchFlags(base),historyRevision:0});assert.ok(stale.state.closedDays.length);assert.equal(stale.liveOrderPatch,undefined);
 await assert.rejects(command(db,outside,id,stale.revision,order,patchFlags(base)),{code:'store-access'});
 // A non-order revision precludes incremental GET even if the historical ledger is unchanged.
 const extended=await command(db,manager,id,stale.revision,{type:'extend',ticketId:order.ticketId,menuId:'ext30'}).catch(async()=>command(db,owner,id,stale.revision,{type:'move',ticketId:order.ticketId,tableIds:['a2']}));
 const full=await readState(db,owner,id,stale.revision,{liveOrderPatch:true,historyRevision:base.historyRevision});assert.ok(full.state);assert.equal(full.revision,extended.revision);assert.equal(full.liveOrderPatch,undefined);
});

test('operation identity replay, stale archive projection and legacy client never overwrite the preserved history',async t=>{
 const {db,sqlite,id,current,order,queries}=await fixture(t);const history=historicalRows(sqlite,id),operationId=crypto.randomUUID();
 let first=await command(db,owner,id,current.revision,order,{...patchFlags(current),operationId});assert.ok(first.liveOrderPatch);
 const replay=await command(db,owner,id,current.revision,order,{...patchFlags(current),operationId});assert.ok(replay.state.closedDays.length);assert.equal(replay.revision,first.revision);assert.deepEqual(historicalRows(sqlite,id),history);
 sqlite.prepare('UPDATE np_archive_projection SET source_revision=source_revision-1 WHERE store_id=?').run(id);queries.length=0;
 const repaired=await command(db,owner,id,replay.revision,order,patchFlags(replay));assert.ok(repaired.state.closedDays.length);assert.equal(repaired.liveOrderPatch,undefined);assert.ok(queries.some(historyRead));assert.deepEqual(historicalRows(sqlite,id),history);
 const normal=await command(db,owner,id,repaired.revision,order);assert.ok(normal.state.closedDays.length);assert.equal(normal.liveOrderPatch,undefined);
});

test('oversized V3 marker returns explicit read-only metadata, not an empty or fully loaded state; commands blocked',async t=>{
 const {db,sqlite,id,current,order,queries}=await fixture(t);const old=sqlite.prepare('SELECT payload FROM np_state_chunks WHERE store_id=? AND position=0').get(id).payload;
 const data=JSON.parse(old.slice(normalizedSectionManifestPrefix.length));const history=data.entries.find(row=>row.name==='closedDays');const extra=maxFullStateBytes+1-data.totalBytes;history.bytes+=extra;data.totalBytes+=extra;
 sqlite.prepare('UPDATE np_state_chunks SET payload=? WHERE store_id=? AND position=0').run(normalizedSectionManifestPrefix+JSON.stringify(data),id);
 queries.length=0;const guarded=await readState(db,owner,id,current.revision,{liveOrderPatch:true,historyRevision:current.historyRevision});assert.equal(guarded.historyReadOnly,true);assert.equal(guarded.state,null);assert.equal(guarded.storage.fullStateAvailable,false);assert.equal(guarded.storage.bytes,maxFullStateBytes+1);
 // The ordinary full query includes a guarded UNION but the archive/section
 // clauses are gated by the same membership+manifest snapshot.
 const inspect=await inspectClosedHistory(db,owner,id);assert.equal(inspect.fullStateAvailable,false);assert.equal(inspect.eligible,false);assert.equal(inspect.aggregateBytes,maxFullStateBytes+1);
 await assert.rejects(command(db,owner,id,current.revision,order,patchFlags(current)),{code:'history-full-state-unavailable'});assert.equal(sqlite.prepare('SELECT revision FROM np_stores WHERE id=?').get(id).revision,current.revision);
 await assert.rejects(readState(db,outside,id),{code:'store-access'});
});


test('two operators can order and settle independent visits, while a stale checkout for the same visit stays fenced',async t=>{
 const {db,id,current,order}=await fixture(t);
 const base=await command(db,owner,id,current.revision,{type:'seat',tableIds:['a2'],guests:1,setId:'set60'});
 const nextTicket=base.state.tickets.find(ticket=>ticket.tableIds.includes('a2'));
 const payment={type:'settle',ticketId:nextTicket.id,payments:[{method:'cash',amount:quote(base.state,nextTicket.id).remaining}]};
 const [ordered,paid]=await Promise.all([
  command(db,staff,id,base.revision,order,{...patchFlags(base),allowIndependentVisit:true}),
  command(db,manager,id,base.revision,payment,{allowIndependentVisit:true}),
 ]);
 assert.equal(Math.max(ordered.revision,paid.revision),base.revision+2);
 const fresh=await readState(db,owner,id);
 assert.equal(fresh.state.tickets.find(ticket=>ticket.id===nextTicket.id).payments.length,1);
 assert.equal(fresh.state.tickets.find(ticket=>ticket.id===order.ticketId).lines.filter(line=>line.menuId==='highball').length,1);
 const staleCheckout={type:'settle',ticketId:order.ticketId,payments:[{method:'cash',amount:quote(fresh.state,order.ticketId).remaining}]};
 const changed=await command(db,staff,id,fresh.revision,order,{allowConcurrentOrder:true,allowIndependentVisit:true});
 await assert.rejects(command(db,manager,id,fresh.revision,staleCheckout,{allowIndependentVisit:true}),{code:'revision-conflict'});
 const confirmed=await readState(db,owner,id);
 assert.equal(confirmed.revision,changed.revision);
 assert.equal(confirmed.state.tickets.find(ticket=>ticket.id===order.ticketId).payments.length,0);
});

test('ordinary checkout can only rebase across complete audited operations on other visits',async t=>{
 const {db,sqlite,id,current,order}=await fixture(t);
 const base=await command(db,owner,id,current.revision,{type:'seat',tableIds:['a2'],guests:1,setId:'set60'});
 const ticket=base.state.tickets.find(row=>row.tableIds.includes('a2'));
 const settle={type:'settle',ticketId:ticket.id,payments:[{method:'cash',amount:quote(base.state,ticket.id).remaining}]};
 const changed=await command(db,staff,id,base.revision,order,{allowConcurrentOrder:true});
 await assert.rejects(command(db,manager,id,base.revision,settle),{code:'revision-conflict'});
 sqlite.prepare('DELETE FROM np_audit_events WHERE store_id=? AND revision=?').run(id,changed.revision);
 await assert.rejects(command(db,manager,id,base.revision,settle,{allowIndependentVisit:true}),{code:'revision-conflict'});
 assert.equal((await readState(db,owner,id)).revision,changed.revision);
});

test('a concurrent checkout and subsequent catch-up reuse closed history for managers',async t=>{
 const {db,id,current,order,queries}=await fixture(t);
 const ownerState=await command(db,owner,id,current.revision,{type:'seat',tableIds:['a2'],guests:1,setId:'set60'});
 const base=await readState(db,manager,id),staffBase=await readState(db,staff,id);
 const ticket=ownerState.state.tickets.find(row=>row.tableIds.includes('a2'));
 const checkout={type:'settle',ticketId:ticket.id,payments:[{method:'cash',amount:quote(ownerState.state,ticket.id).remaining}]};
 await command(db,owner,id,base.revision,order,{allowConcurrentOrder:true});
 queries.length=0;
 const paid=await command(db,manager,id,base.revision,checkout,{allowIndependentVisit:true,liveOrderPatch:true,historyRevision:base.historyRevision});
 assert.equal(queries.some(historyRead),false);
 const mergedCheckout=merged(paid,base);
 assert.deepEqual(mergedCheckout,(await readState(db,manager,id)).state);
 queries.length=0;
 const catchUp=await readState(db,manager,id,base.revision,{liveOrderPatch:true,historyRevision:base.historyRevision});
 assert.equal(queries.some(historyRead),false);
 assert.deepEqual(merged(catchUp,base),mergedCheckout);
 const staffCatchUp=await readState(db,staff,id,staffBase.revision,{liveOrderPatch:true,historyRevision:staffBase.historyRevision});
 assert.equal(staffCatchUp.liveOrderPatch,undefined);
 assert.ok(staffCatchUp.state.floorMonthSales>staffBase.state.floorMonthSales);
});

test('negotiated visit responses send only audited changed tickets and preserve the normal projection',async t=>{
 const {db,id,current,order}=await fixture(t);
 const base=await command(db,owner,id,current.revision,{type:'seat',tableIds:['a2'],guests:1,setId:'set60'});
 const isolated=base.state.tickets.find(ticket=>ticket.id!==order.ticketId);
 const {liveOrderBasis,mergeLiveOrderResponse}=await import('../docs/live-order-response.mjs');
 const client={store:{id,role:'admin'},user:{uid:owner.uid},state:base.state,revision:base.revision,historyRevision:base.historyRevision};
 const basis=liveOrderBasis(client);
 const ordered=await command(db,owner,id,base.revision,order,{...patchFlags(base),allowIndependentVisit:true,liveVisitDelta:true});
 assert.deepEqual(ordered.liveOrderPatch.ticketChanges.updates.map(row=>row.id),[order.ticketId]);
 assert.equal(ordered.liveOrderPatch.state.tickets,undefined);
 assert.deepEqual(mergeLiveOrderResponse(client,ordered,basis),(await readState(db,owner,id)).state);
 const damaged=structuredClone(ordered);
 damaged.liveOrderPatch.ticketChanges.updates[0].id='unknown-ticket';
 assert.equal(mergeLiveOrderResponse(client,damaged,basis),null);
 const payment={type:'settle',ticketId:isolated.id,payments:[{method:'cash',amount:quote(base.state,isolated.id).remaining}]};
 const checkout=await command(db,owner,id,base.revision,payment,{allowIndependentVisit:true,
   liveOrderPatch:true,liveVisitDelta:true,historyRevision:base.historyRevision});
 assert.deepEqual(new Set(checkout.liveOrderPatch.ticketChanges.updates.map(row=>row.id)),new Set([order.ticketId,isolated.id]));
 const caughtUp=await readState(db,owner,id,base.revision,{liveOrderPatch:true,liveVisitDelta:true,historyRevision:base.historyRevision});
 assert.deepEqual(mergeLiveOrderResponse(client,caughtUp,basis),(await readState(db,owner,id)).state);
});
