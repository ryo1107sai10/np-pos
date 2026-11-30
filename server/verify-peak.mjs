import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { getPlatformProxy } from 'wrangler';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { apply, createDemo } from '../docs/engine.mjs';
import { applyCommand, createStore, inviteMember, listStores, migrateState, readState } from './database.mjs';

const tableCount=Number(process.env.NP_POS_PEAK_TABLES??30),terminalCount=Number(process.env.NP_POS_PEAK_TERMINALS??5);
assert(Number.isInteger(tableCount)&&tableCount>=10&&tableCount<=60&&Number.isInteger(terminalCount)&&terminalCount>=2&&terminalCount<=10&&tableCount%terminalCount===0,'Choose 10–60 tables and 2–10 terminals, with an even number of rounds.');
const configPath = fileURLToPath(new URL('../wrangler.jsonc',import.meta.url));
const proxy = await getPlatformProxy({configPath,persist:false,remoteBindings:false});

try {
  const {DB:db} = proxy.env;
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
  const time = Date.now();
  let state = apply(createDemo('closed',time),{type:'open',openingCash:0},time);
  state.layoutAreas = Array.from({length:Math.ceil(tableCount/10)},(_,i)=>`フロア${i+1}`);
  state.tables = Array.from({length:tableCount},(_,index) => ({id:`table-${crypto.randomUUID()}`,name:`卓${index + 1}`,
    area:state.layoutAreas[Math.floor(index / 10)],capacity:4,x:index % 10 % 4 * 3,y:Math.floor(index % 10 / 4) * 2}));
  for (const table of state.tables) state = apply(state,{type:'seat',tableIds:[table.id],guests:1,setId:'set60'},time);
  const {revision:start} = await migrateState(db,owner,storeId,{operationId:'peak-migration-fixture',snapshot:state});

  const durations = [];
  const rounds = tableCount / terminalCount;
  const orderCount = rounds * operators.length;
  for (let round = 0; round < rounds; round++) {
    const expectedRevision = start + round * operators.length;
    const ticketId = state.tickets[round === 0 ? 0 : round * terminalCount].id;
    const results = await Promise.all(operators.map(async (actor,index) => {
      const began = performance.now();
      const currentTicket = round === 0 ? ticketId : state.tickets[round * terminalCount + index].id;
      const result = await applyCommand(db,actor,storeId,{operationId:`peak-round-${round}-actor-${index}`,
        expectedRevision,allowConcurrentOrder:true,command:{type:'order',ticketId:currentTicket,items:[{menuId:'highball',quantity:1,castIds:[]}]}});
      durations.push(performance.now() - began);
      return result.revision;
    }));
    assert.equal(new Set(results).size,operators.length);
  }
  const {revision,state:saved} = await readState(db,owner,storeId);
  assert.equal(revision,start + orderCount);
  assert.equal(saved.tickets.length,tableCount);
  const lines = saved.tickets.flatMap(({lines}) => lines).filter(({menuId}) => menuId === 'highball');
  assert.equal(lines.length,orderCount);
  assert.equal(new Set(lines.map(({id}) => id)).size,orderCount);
  for (const {stockId,quantity} of state.menu.find(({id}) => id === 'highball').recipe) {
    assert.equal(saved.stock.find(({id}) => id === stockId).quantity,state.stock.find(({id}) => id === stockId).quantity - quantity * orderCount);
  }
  durations.sort((a,b) => a-b);
  console.log(JSON.stringify({environment:'local workerd D1',tables:saved.tickets.length,terminals:operators.length,
    committedOrders:lines.length,duplicateOrders:0,p50Ms:Math.round(durations[Math.ceil(durations.length * 0.5)-1]),
    p95Ms:Math.round(durations[Math.ceil(durations.length * 0.95)-1]),maxMs:Math.round(durations.at(-1))}));
} finally {
  await proxy.dispose();
}
