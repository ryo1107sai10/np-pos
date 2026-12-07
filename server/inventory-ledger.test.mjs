import {localInventorySummary,verifyInventorySummary,formatInventoryMicros} from '../docs/inventory-range-summary.mjs';
import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFileSync} from 'node:fs';
import {databaseAdapter} from './restore-drill.mjs';import {createStore,migrateState,applyCommand,readState,inviteMember,listStores} from './database.mjs';
import {inventoryMicros,normalizeInventoryLedger,readInventoryLedger,readInventoryRangeSummary,rebuildInventoryLedger,inventoryLedgerTables} from './inventory-ledger.mjs';import {apply,createDemo,quote} from '../docs/engine.mjs';
const schema=readFileSync(new URL('./schema.sql',import.meta.url),'utf8'),owner={uid:'inventory-admin',email:'admin@example.test'},manager={uid:'inventory-manager',email:'manager@example.test'},outside={uid:'inventory-other',email:'other@example.test'};
const at=Date.now(),actor={id:'test-admin',label:'検証管理者',role:'admin'};
function fixture(n=35){let state=apply(createDemo('closed',at),{type:'open',openingCash:20000},at,actor);for(let i=0;i<n;i++)state=apply(state,{type:'stockAdjust',stockId:'soda',quantity:0.25,reason:'合成入庫'},at+i,actor);state=apply(state,{type:'seat',tableIds:['a1'],guests:1,setId:'set60'},at+n,actor);return state;}
function storedRows(sqlite,storeId,key){const table=inventoryLedgerTables[key];return sqlite.prepare(`SELECT ${table.columns.join(',')} FROM ${table.name} WHERE store_id=? ORDER BY ${key==='items'?'archived,ordinal':'ordinal'}`).all(storeId).map(row=>table.columns.map(column=>row[column]));}
test('decimal units are exact, inventory groups preserve fractional values and reject unsupported orphans',()=>{assert.equal(inventoryMicros(0.123456),'123456');assert.equal(inventoryMicros(-1.25),'-1250000');assert.equal(inventoryMicros(1e-7),null);assert.equal(inventoryMicros(9_000_000_000),'9000000000000000');const s=fixture(3),projection=normalizeInventoryLedger(s);assert.equal(projection.movements.length,3);assert.equal(projection.movements[0][6],250000);const bad=structuredClone(s);bad.movements[0].stockId='missing';assert.equal(normalizeInventoryLedger(bad),null);});
test('authorized normalized inventory keyset pages, incremental order and stock change, version fence and exact reconstruction',async t=>{
 const sql=new DatabaseSync(':memory:');t.after(()=>sql.close());sql.exec(schema);const db=databaseAdapter(sql),{store:{id}}=await createStore(db,owner,'合成在庫店');await inviteMember(db,owner,id,manager.email,'manager');await listStores(db,manager);
 let saved=await migrateState(db,owner,id,{operationId:'inventory-fixture-migrate',snapshot:fixture()});
 let normalized=normalizeInventoryLedger(saved.state);assert.deepEqual(storedRows(sql,id,'items'),normalized.items);assert.deepEqual(storedRows(sql,id,'movements'),normalized.movements);
 const first=await readInventoryLedger(db,owner,id,{limit:30}),second=await readInventoryLedger(db,owner,id,{before:first.nextBefore,revision:first.revision,limit:30});assert.equal(first.records.length,30);assert.equal(second.records.length,5);assert.deepEqual([...first.records,...second.records].map(row=>row.movement),saved.state.movements);
 await assert.rejects(readInventoryLedger(db,manager,id),{code:'forbidden'});await assert.rejects(readInventoryLedger(db,outside,id),{code:'store-access'});
 const ticketId=saved.state.tickets[0].id,command={type:'order',ticketId,items:[{menuId:'highball',quantity:1,castIds:[]}]};saved=await applyCommand(db,owner,id,{command,operationId:'inventory-fixture-order',expectedRevision:saved.revision});normalized=normalizeInventoryLedger(saved.state);assert.deepEqual(storedRows(sql,id,'items'),normalized.items);assert.deepEqual(storedRows(sql,id,'movements'),normalized.movements);await assert.rejects(readInventoryLedger(db,owner,id,{before:first.nextBefore,revision:first.revision}),{code:'inventory-ledger-updated'});
 const marker=sql.prepare('SELECT * FROM np_inventory_projection WHERE store_id=?').get(id);assert.equal(marker.source_revision,saved.revision);const soda=await readInventoryLedger(db,owner,id,{stockId:'soda',limit:30});assert.ok(soda.records.every(row=>row.movement.stockId==='soda'));
 // A business operation unrelated to inventory preserves the paging revision.
 saved=await applyCommand(db,owner,id,{command:{type:'saveTicketNote',ticketId,note:'合成メモ'},operationId:'inventory-fixture-note',expectedRevision:saved.revision});const unchanged=sql.prepare('SELECT * FROM np_inventory_projection WHERE store_id=?').get(id);assert.equal(unchanged.source_revision,saved.revision);assert.equal(unchanged.ledger_revision,marker.ledger_revision);
 const fresh=new DatabaseSync(':memory:');try{fresh.exec(schema);fresh.prepare('INSERT INTO np_stores (id,name,owner_uid,created_at,revision) VALUES (?,?,?,?,?)').run(id,'合成',owner.uid,at,saved.revision);rebuildInventoryLedger(fresh,id,saved.state,saved.revision);assert.deepEqual(storedRows(fresh,id,'movements'),normalized.movements);}finally{fresh.close();}
 // Missing projection rows are never represented as an empty successful page.
 sql.prepare('DELETE FROM np_inventory_movements WHERE store_id=? AND ordinal=?').run(id,normalized.movements.length-1);await assert.rejects(readInventoryLedger(db,owner,id),{code:'inventory-ledger-incomplete'});assert.deepEqual((await readState(db,owner,id)).state.movements,saved.state.movements);
});

test('actual local D1 reads exact paged inventory records after an atomic order',{skip:process.env.NP_POS_TEST_INVENTORY_D1!=='1'},async t=>{
 const {getPlatformProxy}=await import('wrangler'),{fileURLToPath}=await import('node:url');const proxy=await getPlatformProxy({configPath:fileURLToPath(new URL('../wrangler.jsonc',import.meta.url)),persist:false,remoteBindings:false});t.after(()=>proxy.dispose());const db=proxy.env.DB,parser=new DatabaseSync(':memory:');
 try{parser.exec(schema);await db.batch(parser.prepare('SELECT sql FROM sqlite_schema WHERE sql IS NOT NULL ORDER BY rowid').all().map(({sql})=>db.prepare(sql)));}finally{parser.close();}
 const {store:{id}}=await createStore(db,owner,'隔離D1在庫台帳');let saved=await migrateState(db,owner,id,{operationId:'actual-d1-inventory-migrate',snapshot:fixture(72)});saved=await applyCommand(db,owner,id,{operationId:'actual-d1-inventory-order',expectedRevision:saved.revision,command:{type:'order',ticketId:saved.state.tickets[0].id,items:[{menuId:'highball',quantity:1,castIds:[]}]}});let before=null,revision=null,records=[];do{const page=await readInventoryLedger(db,owner,id,{before,revision,limit:30});assert.equal(page.source,'indexed');revision=page.revision;records.push(...page.records.map(row=>row.movement));before=page.nextBefore;}while(before!==null);assert.deepEqual(records,saved.state.movements);const marker=await db.prepare('SELECT source_revision,movement_count FROM np_inventory_projection WHERE store_id=?').bind(id).first();assert.equal(marker.source_revision,saved.revision);assert.equal(marker.movement_count,records.length);
});

test('bounded inventory period costs match exact full-state calculations, filter and reject stale or unauthorized reads',async t=>{
 const sqlite=new DatabaseSync(':memory:');t.after(()=>sqlite.close());sqlite.exec(schema);const db=databaseAdapter(sqlite),id=(await createStore(db,owner,'在庫原価集計')).store.id;
 let source=fixture(3);const ticketId=source.tickets[0].id;
 source=apply(source,{type:'order',ticketId,items:[{menuId:'highball',quantity:2,castIds:[]}]},at+100,actor);
 source=apply(source,{type:'recordStockOperation',stockId:'soda',kind:'loss',quantity:0.125,reason:'合成廃棄'},at+110,actor);
 source=apply(source,{type:'recordStockOperation',stockId:'soda',kind:'purchase',quantity:1,unitCost:80.123456,reason:'合成仕入'},at+120,actor);
 const saved=await migrateState(db,owner,id,{operationId:crypto.randomUUID(),snapshot:source});
 await inviteMember(db,owner,id,manager.email,'manager');await listStores(db,manager);
 const first=await readInventoryLedger(db,owner,id),range={start:source.day.date,end:source.day.date,stockId:null};
 for(const stockId of [null,'soda','whisky']){
  const selected={...range,stockId},actual=await readInventoryRangeSummary(db,owner,id,selected,first.revision);
  assert.deepEqual(actual,localInventorySummary(saved.state.movements,selected,'indexed',first.revision));
  assert.deepEqual(verifyInventorySummary(actual,selected,first.revision),actual);
 }
 const total=await readInventoryRangeSummary(db,owner,id,range,first.revision);
 assert.ok(BigInt(total.amounts.consumptionMicros)>0n);assert.equal(total.amounts.purchaseMicros,'80123456');assert.equal(formatInventoryMicros('80123456'),'¥80.123456');
 await assert.rejects(readInventoryRangeSummary(db,manager,id,range,first.revision),{code:'forbidden'});
 await assert.rejects(readInventoryRangeSummary(db,owner,id,{...range,start:'2020-01-01'},first.revision),{code:'invalid-inventory-summary'});
 await applyCommand(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:saved.revision,command:{type:'stockAdjust',stockId:'soda',quantity:0.25,reason:'新しい履歴'}});
 await assert.rejects(readInventoryRangeSummary(db,owner,id,range,first.revision),{code:'inventory-ledger-updated'});
});

test('period cost aggregation preserves sums beyond signed 64-bit micros and discloses undated and unknown original cost',async t=>{
 const sqlite=new DatabaseSync(':memory:');t.after(()=>sqlite.close());sqlite.exec(schema);const db=databaseAdapter(sqlite),id=(await createStore(db,owner,'高精度在庫試験')).store.id;
 const source=fixture(4),saved=await migrateState(db,owner,id,{operationId:crypto.randomUUID(),snapshot:source});
 const entry=source.movements[0];const movements=Array.from({length:4},(_,i)=>({...entry,id:'synthetic-high-value-'+i,kind:'order',cost:9000000000000,...(i===3&&{date:undefined})}));
 // Synthetic values exercise an exact sum larger than signed 64-bit SQL
 // integer capacity; no real accounting transaction is executed.
 sqlite.prepare('DELETE FROM np_inventory_movements WHERE store_id=?').run(id);sqlite.prepare('DELETE FROM np_inventory_items WHERE store_id=?').run(id);sqlite.prepare('DELETE FROM np_inventory_projection WHERE store_id=?').run(id);
 rebuildInventoryLedger(sqlite,id,{...source,movements},saved.revision);
 const range={start:source.day.date,end:source.day.date},result=await readInventoryRangeSummary(db,owner,id,range,saved.revision);
 assert.equal(result.amounts.consumptionMicros,'27000000000000000000');assert.equal(result.undatedCount,1);
 sqlite.prepare("UPDATE np_inventory_movements SET cost_micros=NULL WHERE store_id=? AND movement_id='synthetic-high-value-0'").run(id);
 const unknown=await readInventoryRangeSummary(db,owner,id,range,saved.revision);
 assert.equal(unknown.invalidCostCount,1);assert.equal(unknown.amounts,null);
});
