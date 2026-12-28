import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {databaseAdapter} from './restore-drill.mjs';
import {applyCommand,compactClosedHistory,createStore,inviteMember,listStores,migrateState,readSettlementFacts,readState} from './database.mjs';
import {createDemo,apply,quote,summary,businessDate} from '../docs/engine.mjs';
import {buildSettlementFacts} from '../docs/settlement-facts.mjs';
test('settlement facts API reads one authorized snapshot, enforces admin/tenant scope and changes no revision',async t=>{
  const sql=new DatabaseSync(':memory:');t.after(()=>sql.close());
  sql.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
  const db=databaseAdapter(sql);
  const owner={uid:'facts-owner',email:'owner@example.test'},manager={uid:'facts-manager',email:'manager@example.test'},outsider={uid:'facts-outsider',email:'outsider@example.test'};
  const {store:{id}}=await createStore(db,owner,'Synthetic facts');
  const now=Date.now(),date=createDemo('closed',now).day.date;
  let state=apply(createDemo('closed',now),{type:'open',date,openingCash:0},now);
  state=apply(state,{type:'seat',tableIds:['a1'],guests:1,setId:'set60'},now);
  const ticket=state.tickets[0];
  state=apply(state,{type:'settle',ticketId:ticket.id,payments:[{method:'cash',amount:quote(state,ticket.id).total}]},now);
  const imported=await migrateState(db,owner,id,{operationId:crypto.randomUUID(),snapshot:state});
  await inviteMember(db,owner,id,manager.email,'manager');await listStores(db,manager);
  const ledgerBefore=sql.prepare('SELECT COUNT(*) AS n FROM np_operations WHERE store_id=?').get(id).n;
  const first=await readSettlementFacts(db,owner,id,{start:date,end:date});
  const second=await readSettlementFacts(db,owner,id,{start:date,end:date});
  assert.deepEqual(first,second);
  assert.equal(first.source.storeId,id);assert.equal(first.source.storeRevision,imported.revision);
  assert.equal(first.totals.salesYen,6600);
  assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM np_operations WHERE store_id=?').get(id).n,ledgerBefore);
  assert.equal((await readState(db,owner,id)).revision,imported.revision);
  await assert.rejects(readSettlementFacts(db,manager,id,{start:date,end:date}),{code:'forbidden'});
  await assert.rejects(readSettlementFacts(db,outsider,id,{start:date,end:date}),{code:'store-access'});
  await assert.rejects(readSettlementFacts(db,owner,id,{start:'bad',end:date}),{code:'settlement-facts-incomplete'});
});

test('closed periods use batched ledger pages while a later day is open, including legacy commission details',async t=>{
  const sql=new DatabaseSync(':memory:');t.after(()=>sql.close());
  sql.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
  const db=databaseAdapter(sql),owner={uid:'facts-period-owner',email:'period@example.test'};
  const {store:{id}}=await createStore(db,owner,'期間取得の合成店舗');
  const now=Date.parse('2026-11-28T21:00:00+09:00'),date=businessDate(now),next=businessDate(now+86_400_000);
  let state=apply(createDemo('closed',now),{type:'open',date,openingCash:20000},now);
  for(let i=0;i<8;i++){
    state=apply(state,{type:'seat',tableIds:['a1'],guests:1,setId:'set60'},now);
    const ticketId=state.tickets.at(-1).id;
    state=apply(state,{type:'order',ticketId,items:[{menuId:'castDrink',quantity:1,castIds:['cast1']}]},now);
    if(i===0) state=apply(state,{type:'order',ticketId,items:Array.from({length:100},()=>({menuId:'nomination',quantity:1,castIds:['cast1']}))},now);
    state=apply(state,{type:'settle',ticketId,payments:[{method:'card',amount:quote(state,ticketId).remaining}]},now);
    state=apply(state,{type:'depart',ticketId},now);
  }
  state=apply(state,{type:'close',actualCash:summary(state).expectedCash},now);
  const cancelledId=state.closedDays[0].ticketSnapshots[1].id;
  delete state.closedDays[0].ticketSnapshots[0].settlement.commissionDetails;
  let imported=await migrateState(db,owner,id,{operationId:crypto.randomUUID(),snapshot:state});
  imported=await compactClosedHistory(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:imported.revision,reason:'合成台帳の切替'});
  const command=async value=>{imported=await applyCommand(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:imported.revision,command:value});};
  await command({type:'open',date:next,openingCash:20000});
  await command({type:'cancelSettlement',ticketId:cancelledId,mode:'actualRefund',reason:'合成取消'});
  const full=await readState(db,owner,id);
  const expected=buildSettlementFacts(full.state,{start:date,end:date,role:'admin',storeId:id,revision:imported.revision});
  const queries=[],prepare=db.prepare;db.prepare=statement=>{queries.push(statement);return prepare(statement);};
  const actual=await readSettlementFacts(db,owner,id,{start:date,end:date});
  assert.deepEqual(actual,expected);
  assert.equal(actual.totals.ticketCount,7);
  assert.equal(actual.cancellations[0].ticketId,cancelledId);
  const pageQueries=queries.filter(statement=>statement.includes('candidates AS (')).length;
  assert.ok(pageQueries>8&&pageQueries<20,'read multiple pages by period, without a query per ticket');
  sql.prepare(`DELETE FROM np_closed_ledger_lines WHERE store_id=? AND business_date=? AND record_ordinal=0 AND ordinal=0`).run(id,date);
  await assert.rejects(readSettlementFacts(db,owner,id,{start:date,end:date}),{code:'ledger-incomplete'});
});

test('scoped settlement pages work against isolated local D1',{skip:process.env.NP_POS_TEST_LEDGER_D1!=='1'},async t=>{
  const {getPlatformProxy}=await import('wrangler');
  const {fileURLToPath}=await import('node:url');
  const proxy=await getPlatformProxy({configPath:fileURLToPath(new URL('../wrangler.jsonc',import.meta.url)),persist:false,remoteBindings:false});
  t.after(()=>proxy.dispose());
  const db=proxy.env.DB,parser=new DatabaseSync(':memory:');
  try{
    parser.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
    await db.batch(parser.prepare('SELECT sql FROM sqlite_schema WHERE sql IS NOT NULL ORDER BY rowid').all().map(({sql})=>db.prepare(sql)));
  }finally{parser.close();}
  const owner={uid:'d1-facts-owner',email:'d1-facts@example.test'};
  const {store:{id}}=await createStore(db,owner,'D1 合成店舗');
  const now=Date.parse('2026-11-28T21:00:00+09:00'),date=businessDate(now);
  let state=apply(createDemo('closed',now),{type:'open',date,openingCash:20000},now);
  for(let i=0;i<3;i++){
    state=apply(state,{type:'seat',tableIds:['a1'],guests:1,setId:'set60'},now);
    const ticketId=state.tickets.at(-1).id;
    state=apply(state,{type:'order',ticketId,items:[{menuId:'castDrink',quantity:1,castIds:['cast1']}]},now);
    state=apply(state,{type:'settle',ticketId,payments:[{method:'card',amount:quote(state,ticketId).remaining}]},now);
    state=apply(state,{type:'depart',ticketId},now);
  }
  state=apply(state,{type:'close',actualCash:summary(state).expectedCash},now);
  let imported=await migrateState(db,owner,id,{operationId:crypto.randomUUID(),snapshot:state});
  imported=await compactClosedHistory(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:imported.revision,reason:'D1 合成台帳'});
  const full=await readState(db,owner,id);
  assert.deepEqual(await readSettlementFacts(db,owner,id,{start:date,end:date}),
    buildSettlementFacts(full.state,{start:date,end:date,role:'admin',storeId:id,revision:imported.revision}));
  assert.equal((await db.prepare('PRAGMA foreign_key_check').all()).results.length,0);
});

test('large closed receipt exports in bounded pages without exposing legacy extensions',async t=>{
  const sql=new DatabaseSync(':memory:');t.after(()=>sql.close());
  sql.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
  const db=databaseAdapter(sql),owner={uid:'large-facts-owner',email:'large-facts@example.test'};
  const {store:{id}}=await createStore(db,owner,'大容量合成店舗');
  const now=Date.parse('2026-11-28T21:00:00+09:00'),date=businessDate(now);
  let state=apply(createDemo('closed',now),{type:'open',date,openingCash:20000},now);
  state=apply(state,{type:'seat',tableIds:['a1'],guests:1,setId:'set60'},now);
  const ticketId=state.tickets[0].id;
  state=apply(state,{type:'order',ticketId,items:Array.from({length:80},()=>({menuId:'castDrink',quantity:1,castIds:['cast1']}))},now);
  state=apply(state,{type:'settle',ticketId,payments:[{method:'card',amount:quote(state,ticketId).remaining}]},now);
  state=apply(state,{type:'depart',ticketId},now);
  state=apply(state,{type:'close',actualCash:summary(state).expectedCash},now);
  for(const line of state.closedDays[0].ticketSnapshots[0].lines)line.legacyExtension='x'.repeat(70000);
  assert.ok(Buffer.byteLength(JSON.stringify(state))>5*1024*1024);
  let imported=await migrateState(db,owner,id,{operationId:crypto.randomUUID(),snapshot:state});
  imported=await compactClosedHistory(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:imported.revision,reason:'大容量合成台帳'});
  const queries=[],prepare=db.prepare;db.prepare=statement=>{queries.push(statement);return prepare(statement);};
  const facts=await readSettlementFacts(db,owner,id,{start:date,end:date});
  assert.equal(facts.days[0].tickets[0].lineItems.length,state.closedDays[0].ticketSnapshots[0].lines.filter(line=>line.cancelledAt===null).length);
  assert.equal(facts.totals.salesYen,quote({...state,tickets:state.closedDays[0].ticketSnapshots},ticketId).total);
  assert.equal(queries.filter(s=>s.includes('candidates AS (')).length,8,'legacy payload is filtered before applying the page byte budget');
  assert.ok(!JSON.stringify(facts).includes('legacyExtension'));
});
