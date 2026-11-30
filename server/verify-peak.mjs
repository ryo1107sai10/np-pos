import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getPlatformProxy } from 'wrangler';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { apply,businessDate,createDemo,quote,summary } from '../docs/engine.mjs';
import { applyCommand,compactClosedHistory, createStore, inviteMember, listStores, migrateState, readState } from './database.mjs';

const tableCount=Number(process.env.NP_POS_PEAK_TABLES??30),terminalCount=Number(process.env.NP_POS_PEAK_TERMINALS??5);
assert(Number.isInteger(tableCount)&&tableCount>=10&&tableCount<=60&&Number.isInteger(terminalCount)&&terminalCount>=2&&terminalCount<=10&&tableCount%terminalCount===0,'Choose 10–60 tables and 2–10 terminals, with an even number of rounds.');
const historyDays=Number(process.env.NP_POS_PEAK_HISTORY_DAYS??0);
assert(Number.isInteger(historyDays)&&historyDays>=0&&historyDays<=365,'Choose 0–365 synthetic closed days.');
const historyLines=Number(process.env.NP_POS_PEAK_HISTORY_LINES??0);
assert(Number.isInteger(historyLines)&&historyLines>=0&&historyLines<=100,'Choose 0–100 extra synthetic archived order lines per day.');
const hotOrder=historyDays>0&&process.env.NP_POS_PEAK_HOT_ORDER!=='0';
const configPath = fileURLToPath(new URL('../wrangler.jsonc',import.meta.url));
// Optional HTTP mode runs *independent* workerd request contexts, testing the
// advisory lane as well as D1 contention. The inline fixture is never part of
// the application Worker or any deployed route. Only synthetic users are used.
// Build the isolated archive before starting the local Worker. Retain only the
// previous closed day during synthetic fixture generation to avoid quadratic
// setup work; each actual day is still produced by the ordinary engine.
const time=Date.now(),archive=[];
let historyFixture=createDemo('closed',time-historyDays*86_400_000);
for(let day=historyDays;day>0;day--){
  const at=time-day*86_400_000,step=command=>{historyFixture=apply(historyFixture,command,at);};
  step({type:'open',date:businessDate(at),openingCash:20000});step({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});
  const ticketId=historyFixture.tickets.at(-1).id;
  if(historyLines)step({type:'order',ticketId,items:Array.from({length:historyLines},()=>({menuId:'nomination',quantity:1,castIds:['cast1']}))});
  step({type:'settle',ticketId,payments:[{method:'cash',amount:quote(historyFixture,ticketId).remaining}]});step({type:'depart',ticketId});step({type:'close',actualCash:summary(historyFixture).expectedCash});delete historyFixture.auditLog;
  archive.push(historyFixture.closedDays[0]);historyFixture.closedDays=[historyFixture.closedDays[0]];
}
if(historyDays)historyFixture.closedDays=archive.reverse();
const httpMode=process.env.NP_POS_PEAK_WORKER==='1';
let proxy,db,sendOrder;
if(httpMode){
  const {Miniflare}=await import('miniflare');
  const {build}=await import('esbuild');
  const {outputFiles}=await build({stdin:{contents:`
    import {applyCommand} from ${JSON.stringify(fileURLToPath(new URL('./database.mjs',import.meta.url)))};
    export default {async fetch(request,env){
      const {actor,storeId,payload}=await request.json();
      try{return Response.json(await applyCommand(env.DB,actor,storeId,payload));}
      catch(error){return Response.json({name:error.name,code:error.code,message:error.message},{status:500});}
    }};
  `,resolveDir:fileURLToPath(new URL('.',import.meta.url)),sourcefile:'peak-local-fixture.mjs'},
    bundle:true,format:'esm',platform:'browser',target:'es2022',write:false});
  proxy=new Miniflare({host:'127.0.0.1',workers:[{config:{name:'np-pos-peak-synthetic',compatibilityDate:'2026-11-16',
    manifest:{mainModule:'fixture.mjs',modulesRoot:fileURLToPath(new URL('.',import.meta.url)),
      modules:{'fixture.mjs':{type:'esm',contents:outputFiles[0].text}}},
    env:{DB:{type:'d1',id:'np-pos-peak-synthetic',dev:{remote:false}}}}}]});
  db=await proxy.getD1Database('DB');
  sendOrder=async(actor,storeId,payload)=>{
    const response=await proxy.dispatchFetch('http://localhost/',{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({actor,storeId,payload})});
    const result=await response.json();
    assert.equal(response.ok,true,JSON.stringify(result));
    return result;
  };
}else{
  proxy=await getPlatformProxy({configPath,persist:false,remoteBindings:false});
  db=proxy.env.DB;
  sendOrder=(actor,storeId,payload)=>applyCommand(db,actor,storeId,payload);
}

try {
  const schema = readFileSync(new URL('./schema.sql',import.meta.url),'utf8');
  const parser = new DatabaseSync(':memory:');
  let statements;
  try {
    parser.exec(schema);
    statements = parser.prepare('SELECT sql FROM sqlite_schema WHERE sql IS NOT NULL ORDER BY rowid').all();
  } finally { parser.close(); }
  await db.batch(statements.map(({sql}) => db.prepare(sql)));

  const operators = Array.from({length:terminalCount},(_,index) => ({uid:`peak-${index}`,email:`peak-${index}@example.test`}));
  const [owner,...staff] = operators;
  const {store:{id:storeId}} = await createStore(db,owner,'NP POS 負荷試験');
  for (const actor of staff) {
    await inviteMember(db,owner,storeId,actor.email,'staff');
    await listStores(db,actor);
  }
  let state=historyFixture;
  const oldTables=state.tables;
  state.layoutAreas = Array.from({length:Math.ceil(tableCount/10)},(_,i)=>`フロア${i+1}`);
  state.tables = Array.from({length:tableCount},(_,index) => ({id:`table-${crypto.randomUUID()}`,name:`卓${index + 1}`,
    area:state.layoutAreas[Math.floor(index / 10)],capacity:4,x:index % 10 % 4 * 3,y:Math.floor(index % 10 / 4) * 2}));
  let start,historyRevision;
  if(historyDays){
    state.archivedTables=[...(state.archivedTables??[]),...oldTables];
    const original=state.closedDays;
    const migrated=await migrateState(db,owner,storeId,{operationId:'peak-migration-fixture',snapshot:state});
    let result=await compactClosedHistory(db,owner,storeId,{operationId:'peak-compact-fixture',expectedRevision:migrated.revision,reason:'隔離負荷試験'});
    assert.equal(result.storage.normalizedHistory,true);assert.equal(result.state.closedDays.length,historyDays);assert.deepEqual(result.state.closedDays,migrated.state.closedDays);
    const next=async command=>{result=await applyCommand(db,owner,storeId,{operationId:crypto.randomUUID(),expectedRevision:result.revision,command});};
    await next({type:'open',date:businessDate(time),openingCash:0});for(const table of state.tables)await next({type:'seat',tableIds:[table.id],guests:1,setId:'set60'});
    state=result.state;start=result.revision;historyRevision=result.historyRevision;assert.equal(original.length,state.closedDays.length);if(hotOrder)assert.ok(Number.isSafeInteger(historyRevision));
  }else{
    state=apply(state,{type:'open',openingCash:0},time);
    for (const table of state.tables) state = apply(state,{type:'seat',tableIds:[table.id],guests:1,setId:'set60'},time);
    const migrated = await migrateState(db,owner,storeId,{operationId:'peak-migration-fixture',snapshot:state});start=migrated.revision;
  }

  const durations = [];
  const rounds = tableCount / terminalCount;
  const orderCount = rounds * operators.length;
  for (let round = 0; round < rounds; round++) {
    const expectedRevision = start + round * operators.length;
    const ticketId = state.tickets[round === 0 ? 0 : round * terminalCount].id;
    const results = await Promise.all(operators.map(async (actor,index) => {
      const began = performance.now();
      const currentTicket = round === 0 ? ticketId : state.tickets[round * terminalCount + index].id;
      const result = await sendOrder(actor,storeId,{operationId:`peak-round-${round}-actor-${index}`,
        expectedRevision,allowConcurrentOrder:true,...(hotOrder&&{liveOrderPatch:true,historyRevision}),command:{type:'order',ticketId:currentTicket,items:[{menuId:'highball',quantity:1,castIds:[]}]}});
      durations.push(performance.now() - began);
      if(hotOrder){assert.ok(result.liveOrderPatch);assert.equal(result.liveOrderPatch.baseRevision,expectedRevision);assert.equal(result.historyRevision,historyRevision);assert.equal(result.state,undefined);}
      return result.revision;
    }));
    assert.equal(new Set(results).size,operators.length);
  }
  const {revision,state:saved} = await readState(db,owner,storeId);
  assert.equal(revision,start + orderCount);
  assert.equal(saved.tickets.length,tableCount);
  if(historyDays)assert.deepEqual(saved.closedDays,state.closedDays);
  const lines = saved.tickets.flatMap(({lines}) => lines).filter(({menuId}) => menuId === 'highball');
  assert.equal(lines.length,orderCount);
  assert.equal(new Set(lines.map(({id}) => id)).size,orderCount);
  for (const {stockId,quantity} of state.menu.find(({id}) => id === 'highball').recipe) {
    assert.equal(saved.stock.find(({id}) => id === stockId).quantity,state.stock.find(({id}) => id === stockId).quantity - quantity * orderCount);
  }
  const {results:orderAudits}=await db.prepare(`SELECT o.operation_id,o.actor_uid,o.revision,a.payload FROM np_operations o
    JOIN np_audit_events a ON a.store_id=o.store_id AND a.revision=o.revision AND a.operation_id=o.operation_id
    WHERE o.store_id=? AND o.operation='order' ORDER BY o.revision`).bind(storeId).all();
  assert.equal(orderAudits.length,orderCount);
  for(const [index,row] of orderAudits.entries()){
    assert.equal(row.revision,start+index+1);
    const audit=JSON.parse(row.payload);
    assert.equal(audit.id,row.operation_id);assert.equal(audit.actor.id,row.actor_uid);assert.equal(audit.action,'order');
    assert.ok(operators.some(actor=>actor.uid===row.actor_uid));
  }
  durations.sort((a,b) => a-b);
  console.log(JSON.stringify({environment:httpMode?'local workerd HTTP + D1':'local workerd D1',tables:saved.tickets.length,terminals:operators.length,historyDays,historyLines,normalizedHistory:Boolean(historyDays),hotOrder,aggregateBytes:Buffer.byteLength(JSON.stringify(state)),
    committedOrders:lines.length,duplicateOrders:0,auditEvents:orderAudits.length,p50Ms:Math.round(durations[Math.ceil(durations.length * 0.5)-1]),
    p95Ms:Math.round(durations[Math.ceil(durations.length * 0.95)-1]),maxMs:Math.round(durations.at(-1))}));
} finally {
  await proxy.dispose();
}
