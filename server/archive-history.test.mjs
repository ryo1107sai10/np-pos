import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { apply, businessDate, createDemo, quote, summary } from '../docs/engine.mjs';
import { buildArchiveProjection,archivePage } from '../docs/archive-history.mjs';
import { applyCommand, createStore, inviteMember, listStores, listArchiveHistory,migrateState,readState } from './database.mjs';
import { databaseAdapter } from './restore-drill.mjs';

const schema=readFileSync(new URL('./schema.sql',import.meta.url),'utf8');
const migration=readFileSync(new URL('./migrations/20261130-archive-index.sql',import.meta.url),'utf8');
const owner={uid:'archive-owner',email:'archive-owner@example.test'};
const manager={uid:'archive-manager',email:'archive-manager@example.test'};
const stranger={uid:'archive-stranger',email:'archive-stranger@example.test'};
const minute=60_000;
const now=Date.now()-86_400_000;

function fixture(count=103){
  let state=createDemo('closed',now),at=now;
  const step=command=>{state=apply(state,command,at);at+=10;};
  step({type:'open',date:businessDate(now),openingCash:20000});
  step({type:'saveCustomer',customer:{name:'合成顧客・未公開',phone:'00000000000',memo:'合成メモ'}});
  const customerId=state.customers.at(-1).id;
  for(let i=0;i<count;i++){
    step({type:'seat',tableIds:['a1'],guests:1,setId:'set60',customerId});
    const ticketId=state.tickets.at(-1).id;
    step({type:'settle',ticketId,payments:[{method:'cash',amount:quote(state,ticketId).remaining}]});
    step({type:'depart',ticketId});
  }
  step({type:'close',actualCash:summary(state).expectedCash});
  delete state.auditLog;
  return state;
}

async function database(t,state){
  const sqlite=new DatabaseSync(':memory:');t.after(()=>sqlite.close());sqlite.exec(schema);
  const db=databaseAdapter(sqlite);
  const storeId=(await createStore(db,owner,'履歴検証店')).store.id;
  const migrated=await migrateState(db,owner,storeId,{operationId:crypto.randomUUID(),snapshot:state});
  return {sqlite,db,storeId,migrated};
}
const command=(db,storeId,revision,command)=>applyCommand(db,owner,storeId,{operationId:crypto.randomUUID(),expectedRevision:revision,command});

test('authorized closed-day/ticket keyset pages are bounded, private and reconcile with canonical receipts',async(t)=>{
  const initial=fixture();
  const {sqlite,db,storeId,migrated}=await database(t,initial);
  const archive=await listArchiveHistory(db,owner,storeId,{limit:1});
  assert.equal(archive.source,'indexed');assert.equal(archive.days.length,1);
  assert.equal(archive.days[0].sales,migrated.state.closedDays[0].sales);
  assert.equal(archive.days[0].detailsComplete,true);
  const {date}=archive.days[0];
  const first=await listArchiveHistory(db,owner,storeId,{date,limit:100,revision:archive.revision});
  assert.equal(first.tickets.length,100);
  const second=await listArchiveHistory(db,owner,storeId,{date,limit:100,after:first.nextAfter,revision:first.revision});
  assert.equal(second.tickets.length,3);assert.equal(second.nextAfter,null);
  assert.equal(new Set([...first.tickets,...second.tickets].map(({ordinal})=>ordinal)).size,103);
  assert.equal([...first.tickets,...second.tickets].reduce((total,{total:amount})=>total+amount,0),archive.days[0].sales);
  assert.deepEqual(first.day,archive.days[0]);
  const result=JSON.stringify(first);
  for(const field of ['合成顧客・未公開','合成メモ','00000000000','customer','receivable','castNames','commission']) assert.equal(result.includes(field),false);
  await inviteMember(db,owner,storeId,manager.email,'manager');await listStores(db,manager);
  await assert.rejects(listArchiveHistory(db,manager,storeId),{code:'forbidden'});
  await assert.rejects(listArchiveHistory(db,stranger,storeId,{date}),{code:'store-access'});
  const otherStoreId=(await createStore(db,stranger,'別の店舗')).store.id;
  await assert.rejects(listArchiveHistory(db,owner,otherStoreId),{code:'store-access'});
  for(const filters of [{limit:101},{limit:0},{date:'2026-02-29'},{after:1},{before:date},{date,after:0},{date,start:date}])
    await assert.rejects(listArchiveHistory(db,owner,storeId,filters),{code:'invalid-archive-query'});
  await assert.rejects(listArchiveHistory(db,owner,storeId,{date:'2000-01-01'}),{code:'archive-day-not-found'});
  assert.deepEqual((await listArchiveHistory(db,owner,storeId,{start:date,end:date})).days,archive.days);
  // A malformed derived row is reported as incomplete, never serialized as
  // an arbitrary private object and never used to modify canonical receipts.
  sqlite.prepare('UPDATE np_archive_days SET summary=? WHERE store_id=? AND business_date=?').run(JSON.stringify({...archive.days[0],unexpected:'synthetic'}),storeId,date);
  await assert.rejects(listArchiveHistory(db,owner,storeId),{code:'archive-incomplete'});
  assert.deepEqual((await readState(db,owner,storeId)).state,migrated.state);
});

test('corrections refresh archive cursors atomically, and rollback preserves the prior revision',async(t)=>{
  const {sqlite,db,storeId,migrated}=await database(t,fixture(2));
  const archive=await listArchiveHistory(db,owner,storeId);
  const day=archive.days[0];const ticket=migrated.state.closedDays[0].ticketSnapshots[0];
  const correction={type:'cancelSettlement',ticketId:ticket.id,reason:'合成履歴確認',mode:'accountingCorrection'};
  sqlite.exec(`CREATE TRIGGER fail_archive_insert BEFORE INSERT ON np_archive_tickets BEGIN SELECT RAISE(ABORT,'Synthetic archive write failure'); END;`);
  await assert.rejects(command(db,storeId,migrated.revision,correction),/Synthetic archive write failure/);
  const intact=await readState(db,owner,storeId);
  assert.equal(intact.revision,migrated.revision);assert.deepEqual(intact.state,migrated.state);
  assert.deepEqual(await listArchiveHistory(db,owner,storeId),archive);
  sqlite.exec('DROP TRIGGER fail_archive_insert');
  const corrected=await command(db,storeId,migrated.revision,correction);
  await assert.rejects(listArchiveHistory(db,owner,storeId,{date:day.date,revision:archive.revision}),{code:'archive-updated'});
  const refreshed=await listArchiveHistory(db,owner,storeId,{date:day.date});
  assert.equal(refreshed.day.sales,day.sales-ticket.settlement.total);
  assert.equal(refreshed.day.ticketCount,1);assert.equal(refreshed.day.detailsComplete,true);
  assert.equal(refreshed.tickets.length,2);assert.ok(refreshed.tickets.some(row=>row.status==='cancelled'&&row.total===ticket.settlement.total));
  assert.equal(refreshed.revision,corrected.revision);
});

test('additive migration is repeatable; old/stale projection falls back without changing data and rebuilds at next save',async(t)=>{
  const {sqlite,db,storeId,migrated}=await database(t,fixture(1));
  const baseline=await listArchiveHistory(db,owner,storeId);
  // A restored older-format database has only canonical state; apply the migration twice.
  sqlite.exec('DROP TABLE np_archive_tickets; DROP TABLE np_archive_days; DROP TABLE np_archive_projection;');
  sqlite.exec(migration);sqlite.exec(migration);
  const fallback=await listArchiveHistory(db,owner,storeId);
  assert.equal(fallback.source,'canonical-fallback');assert.deepEqual(fallback.days,baseline.days);
  assert.equal((await readState(db,owner,storeId)).revision,migrated.revision);
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM np_archive_projection').get().n,0);
  const reopened=await command(db,storeId,migrated.revision,{type:'open',date:businessDate(),openingCash:20000});
  assert.equal((await listArchiveHistory(db,owner,storeId)).source,'indexed');
  assert.equal(reopened.revision,migrated.revision+1);
  // Old engines can update canonical storage without updating the derived marker.
  // The read must fall back when this revision mismatch is detected.
  sqlite.prepare('UPDATE np_archive_projection SET source_revision=?,archive_revision=? WHERE store_id=?').run(migrated.revision,migrated.revision,storeId);
  const stale=await listArchiveHistory(db,owner,storeId);
  assert.equal(stale.source,'canonical-fallback');assert.deepEqual(stale.days,baseline.days);
});

test('legacy missing details and ambiguous dates are explicit, not invented totals',()=>{
  const state=fixture(1);const [day]=state.closedDays;
  const legacy={...state,closedDays:[{...day,date:'2020-02-01',ticketSnapshots:undefined},{...day,date:'not-a-date'},
    {...day,date:'2020-02-02'},{...day,date:'2020-02-02'}]};
  const projection=buildArchiveProjection(legacy);
  const page=archivePage(projection,{limit:1});
  assert.equal(page.unindexedDays,3);
  assert.equal(page.days[0].detailsComplete,false);
  assert.equal(page.days[0].sales,day.sales);
  assert.deepEqual(archivePage(projection,{date:'2020-02-01'}).tickets,[]);
});
