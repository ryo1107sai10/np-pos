import assert from 'node:assert/strict';
import test from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {apply,businessDate,createDemo,quote,summary} from '../docs/engine.mjs';
import {applyCommand,compactClosedHistory,inspectClosedHistory,createStore,inviteMember,listStores,listClosedLedger,listAudit,migrateState,readState} from './database.mjs';
import {normalizeClosedLedgerDay} from './closed-ledger.mjs';
import {databaseAdapter,d1SeedSql,d1RestoreStatements} from './restore-drill.mjs';
import {runDailyBackup} from './daily-backup.mjs';
import {restoreArchives} from './restore-backup.mjs';
import {backupPrefix} from './backup-format.mjs';
import {normalizedSectionManifestPrefix} from './state-storage.mjs';

const schema=readFileSync(new URL('./schema.sql',import.meta.url),'utf8');
const migration=readFileSync(new URL('./migrations/20261130-closed-ledger.sql',import.meta.url),'utf8');
const owner={uid:'ledger-owner',email:'ledger-owner@example.test'},manager={uid:'ledger-manager',email:'ledger-manager@example.test'},other={uid:'ledger-other',email:'ledger-other@example.test'};
const oldTime=Date.now()-86_400_000;
const tableNames=['np_closed_ledger_days','np_closed_ledger_tickets','np_closed_ledger_lines','np_closed_ledger_tenders'];
const command=(db,storeId,revision,value)=>applyCommand(db,owner,storeId,{operationId:crypto.randomUUID(),expectedRevision:revision,command:value});

function fixture(count=33,{large=false}={}){
  let state=createDemo('closed',oldTime),at=oldTime;
  const step=value=>{state=apply(state,value,at);at+=10;};
  step({type:'open',date:businessDate(oldTime),openingCash:20000});
  for(let i=0;i<count;i++){
    step({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});const ticketId=state.tickets.at(-1).id;
    if(i===0){
      step({type:'order',ticketId,items:Array.from({length:35},()=>({menuId:'nomination',quantity:1,castIds:['cast1']}))});
      step({type:'deposit',ticketId,method:'cash',amount:1000});
      const remaining=quote(state,ticketId).remaining;
      step({type:'settle',ticketId,payments:[{method:'cash',amount:1000},{method:'card',amount:remaining-1000}]});
    }else step({type:'settle',ticketId,payments:[{method:'cash',amount:quote(state,ticketId).remaining}]});
    step({type:'depart',ticketId});
  }
  step({type:'close',actualCash:summary(state).expectedCash});
  // Unknown legacy record fields are retained exactly, including large
  // multibyte/quoted data that must be assembled during SQL export/import.
  if(large)state.closedDays[0].syntheticHistoricalNote="合成'😀".repeat(4500);
  delete state.auditLog;return state;
}

async function memory(t,state=fixture()){
  const sqlite=new DatabaseSync(':memory:');t.after(()=>sqlite.close());sqlite.exec(schema);
  const db=databaseAdapter(sqlite),storeId=(await createStore(db,owner,'正規化履歴検証')).store.id;
  const migrated=await migrateState(db,owner,storeId,{operationId:'ledger-import-fixture',snapshot:state});
  return {sqlite,db,storeId,migrated};
}

async function allPages(db,storeId,query,revision,limit=30){
  const records=[];let after=null,pages=0;
  do{
    const result=await listClosedLedger(db,owner,storeId,{...query,revision,limit,after});
    assert.equal(result.revision,revision);assert.ok(Buffer.byteLength(JSON.stringify(result))<520_000);
    records.push(...result.records);after=result.nextAfter;pages++;
    assert.ok(pages<100,'pagination must terminate');
  }while(after!==null);
  return {records,pages};
}

async function reconstruct(db,storeId,date){
  const header=await listClosedLedger(db,owner,storeId,{date});
  const {revision}=header,{records,pages}=await allPages(db,storeId,{date,kind:'tickets'},revision);
  const visits=[],cancellations=[];let linePages=0;
  for(const record of records){
    const ticket={...record.ticket};
    for(const [kind,value] of [['lines','line'],['payments','tender'],['deposits','tender']]){
      const page=await allPages(db,storeId,{date,kind,record:record.ordinal},revision);
      assert.equal(page.records.length,record.counts[kind]);
      if(kind==='lines')linePages=Math.max(linePages,page.pages);
      if(record.arrays[kind])ticket[kind]=page.records.map(row=>row[value]);
      else assert.equal(page.records.length,0);
    }
    if(record.kind==='visit')visits.push(ticket);else cancellations.push({...record.cancellation,receipt:ticket});
  }
  assert.equal(visits.length,header.visitCount);assert.equal(cancellations.length,header.cancellationCount);
  return {header,day:{...header.day,...(header.ticketSnapshotsPresent&&{ticketSnapshots:visits})},cancellations,pages,linePages};
}

function ledgerRows(sqlite,storeId){
  return Object.fromEntries(tableNames.map(table=>[table,sqlite.prepare(`SELECT * FROM ${table} WHERE store_id=?`).all(storeId)
    .map(row=>JSON.stringify(row)).sort()]));
}

test('normalized rows reconstruct exact day, ticket, line and mixed payment/deposit records within bounded admin pages',async t=>{
  const {db,sqlite,storeId,migrated}=await memory(t),day=migrated.state.closedDays[0],date=day.date;
  const sqls=[],original=db.prepare;db.prepare=sql=>{sqls.push(sql);return original(sql);};
  const result=await reconstruct(db,storeId,date);
  assert.equal(result.header.source,'indexed');assert.equal(result.pages,2);assert.equal(result.linePages,2);
  assert.deepEqual(result.day,day);assert.deepEqual(result.cancellations,[]);
  assert.ok(sqls.every(sql=>!sql.includes('np_state_sections')&&!sql.includes('np_state_chunks')));
  db.prepare=original;
  assert.equal(sqlite.prepare(`SELECT SUM(total_yen) AS sales FROM np_closed_ledger_tickets WHERE store_id=? AND business_date=? AND record_kind='visit' AND status IN ('paid','departed')`).get(storeId,date).sales,day.sales);
  assert.equal(sqlite.prepare(`SELECT COUNT(*) AS n FROM np_closed_ledger_lines WHERE store_id=? AND business_date=?`).get(storeId,date).n,day.ticketSnapshots.reduce((sum,ticket)=>sum+ticket.lines.length,0));
  assert.equal(sqlite.prepare('PRAGMA foreign_key_check').all().length,0);
  const record=sqlite.prepare('SELECT * FROM np_closed_ledger_lines WHERE store_id=? LIMIT 1').get(storeId);
  assert.throws(()=>sqlite.prepare(`INSERT INTO np_closed_ledger_lines SELECT store_id,business_date,999999,ordinal,line_id,menu_id,quantity,unit_price_yen,total_yen,cancelled_at,line_payload FROM np_closed_ledger_lines WHERE store_id=? LIMIT 1`).run(storeId),/FOREIGN KEY/);
  assert.throws(()=>sqlite.prepare(`INSERT INTO np_closed_ledger_lines SELECT store_id,business_date,record_ordinal,999999,line_id,menu_id,quantity,unit_price_yen,total_yen,cancelled_at,line_payload FROM np_closed_ledger_lines WHERE store_id=? AND record_ordinal=? AND ordinal=?`).run(storeId,record.record_ordinal,record.ordinal),/UNIQUE/);
  await inviteMember(db,owner,storeId,manager.email,'manager');await listStores(db,manager);
  await assert.rejects(listClosedLedger(db,manager,storeId,{date}),{code:'forbidden'});
  await assert.rejects(listClosedLedger(db,other,storeId,{date}),{code:'store-access'});
  await assert.rejects(listClosedLedger(db,owner,storeId,{date,kind:'lines',record:0}),{code:'invalid-ledger-query'});
  await assert.rejects(listClosedLedger(db,owner,storeId,{date,kind:'payments',record:9999,revision:result.header.revision}),{code:'ledger-ticket-not-found'});
  const bytes=Buffer.byteLength(JSON.stringify(await listClosedLedger(db,owner,storeId,{date,kind:'tickets',limit:3})));
  t.diagnostic(`3-ticket page ${bytes} bytes; whole canonical ${migrated.storage.bytes} bytes`);
  // Remove one derived child: the count/ordinal fence must fail closed.
  sqlite.prepare('DELETE FROM np_closed_ledger_lines WHERE store_id=? AND record_ordinal=? AND ordinal=?').run(storeId,record.record_ordinal,record.ordinal);
  await assert.rejects(listClosedLedger(db,owner,storeId,{date,kind:'lines',record:record.record_ordinal,revision:result.header.revision}),{code:'ledger-incomplete'});
  assert.deepEqual((await readState(db,owner,storeId)).state,migrated.state);
});

test('closed correction and exact cancellation rows are atomic, while live orders preserve the historical cursor and entity rows',async t=>{
  const {db,sqlite,storeId,migrated}=await memory(t,fixture(2)),date=migrated.state.closedDays[0].date;
  const historical=await reconstruct(db,storeId,date),before=ledgerRows(sqlite,storeId);
  const ticket=migrated.state.closedDays[0].ticketSnapshots.at(-1);
  const action={type:'cancelSettlement',ticketId:ticket.id,mode:'accountingCorrection',reason:'合成取消検証'};
  sqlite.exec(`CREATE TRIGGER ledger_fail_insert BEFORE INSERT ON np_closed_ledger_lines BEGIN SELECT RAISE(ABORT,'Synthetic ledger failure'); END;`);
  await assert.rejects(command(db,storeId,migrated.revision,action),/Synthetic ledger failure/);
  assert.deepEqual(ledgerRows(sqlite,storeId),before);assert.equal((await readState(db,owner,storeId)).revision,migrated.revision);
  sqlite.exec('DROP TRIGGER ledger_fail_insert');
  let current=await command(db,storeId,migrated.revision,action);
  await assert.rejects(listClosedLedger(db,owner,storeId,{date,revision:historical.header.revision}),{code:'ledger-updated'});
  const corrected=await reconstruct(db,storeId,date);
  assert.deepEqual(corrected.day,current.state.closedDays[0]);assert.deepEqual(corrected.cancellations,current.state.cancelledSettlements.filter(row=>row.date===date));
  assert.equal(corrected.cancellations.length,1);
  const rows=ledgerRows(sqlite,storeId),revision=corrected.header.revision;
  current=await command(db,storeId,current.revision,{type:'open',date:businessDate(),openingCash:0});
  current=await command(db,storeId,current.revision,{type:'seat',tableIds:['a1'],guests:1,setId:'set60'});
  current=await command(db,storeId,current.revision,{type:'order',ticketId:current.state.tickets[0].id,items:[{menuId:'nomination',quantity:1,castIds:['cast1']}]});
  assert.equal((await listClosedLedger(db,owner,storeId,{date,revision})).revision,revision);
  assert.deepEqual(ledgerRows(sqlite,storeId),rows);
  assert.equal(sqlite.prepare('SELECT source_revision FROM np_closed_ledger_projection WHERE store_id=?').get(storeId).source_revision,current.revision);
});

test('additive migration and stale marker fallback preserve exact canonical data; unsupported legacy days are explicit',async t=>{
  const {db,sqlite,storeId,migrated}=await memory(t,fixture(2)),date=migrated.state.closedDays[0].date;
  sqlite.exec('DROP TABLE np_closed_ledger_tenders; DROP TABLE np_closed_ledger_lines; DROP TABLE np_closed_ledger_tickets; DROP TABLE np_closed_ledger_days; DROP TABLE np_closed_ledger_projection;');
  sqlite.exec(migration);sqlite.exec(migration);
  const old=await reconstruct(db,storeId,date);assert.equal(old.header.source,'canonical-fallback');assert.deepEqual(old.day,migrated.state.closedDays[0]);
  assert.equal(sqlite.prepare('SELECT count(*) AS n FROM np_closed_ledger_projection').get().n,0);
  const opened=await command(db,storeId,migrated.revision,{type:'open',date:businessDate(),openingCash:0});
  assert.equal((await listClosedLedger(db,owner,storeId,{date})).source,'indexed');
  sqlite.prepare('UPDATE np_closed_ledger_projection SET source_revision=?,ledger_revision=? WHERE store_id=?').run(migrated.revision,migrated.revision,storeId);
  assert.deepEqual((await reconstruct(db,storeId,date)).day,opened.state.closedDays[0]);
  const ambiguous=structuredClone(migrated.state.closedDays[0]);ambiguous.ticketSnapshots.push(ambiguous.ticketSnapshots[0]);
  assert.equal(normalizeClosedLedgerDay({day:ambiguous,cancellations:[]}),null);
  const summaryOnly={...ambiguous};delete summaryOnly.ticketSnapshots;
  const legacy=normalizeClosedLedgerDay({day:summaryOnly,cancellations:[]});assert.ok(legacy);assert.equal(legacy.days[0][2],0);assert.equal(legacy.tickets.length,0);
});

function bucket(){const objects=new Map();return {objects,async head(key){return objects.has(key)?{}:null;},async put(key,value){if(objects.has(key))return null;objects.set(key,Uint8Array.from(value));return {};},async get(key){return objects.has(key)?{arrayBuffer:async()=>objects.get(key).slice().buffer}:null;},read:key=>objects.get(key)};}

test('encrypted daily backup reconstructs and exactly verifies ledger, including large JSON-constrained entity SQL export',async t=>{
  const {db,sqlite,storeId,migrated}=await memory(t,fixture(2,{large:true})),date=migrated.state.closedDays[0].date;
  const before=ledgerRows(sqlite,storeId),storage=bucket(),secret='48'.repeat(32),day='2026-11-30';
  const at=Date.parse(`${day}T06:15:00+09:00`),marker=`${backupPrefix}/${day}/complete.npb`;
  for(let step=0;step<100&&!storage.objects.has(marker);step++)await runDailyBackup({DB:db,NP_POS_BACKUPS:storage,NP_POS_BACKUP_KEY:secret,NP_POS_BACKUP_RUN:'1'},{now:at+step*60_000});
  assert.ok(storage.objects.has(marker));
  const restored=new DatabaseSync(':memory:');t.after(()=>restored.close());await restoreArchives(restored,secret,day,[storeId],storage.read);
  assert.deepEqual(ledgerRows(restored,storeId),before);assert.deepEqual((await reconstruct(databaseAdapter(restored),storeId,date)).day,migrated.state.closedDays[0]);
  const sql=d1SeedSql(restored);assert.ok(sql.includes('CREATE TABLE np_restore_checked_payload'));
  const exported=new DatabaseSync(':memory:');t.after(()=>exported.close());exported.exec('PRAGMA foreign_keys=ON');exported.exec(sql);
  assert.deepEqual(ledgerRows(exported,storeId),before);assert.equal(exported.prepare('PRAGMA foreign_key_check').all().length,0);
  assert.equal(exported.prepare("SELECT count(*) AS n FROM sqlite_schema WHERE name='np_restore_checked_payload'").get().n,0);
  assert.deepEqual((await reconstruct(databaseAdapter(exported),storeId,date)).day,migrated.state.closedDays[0]);
});

test('owner-controlled V3 compaction rebuilds corrupt V2 projection, removes duplicate sections and atomically persists historical corrections',async t=>{
  const {db,sqlite,storeId,migrated}=await memory(t,fixture(2,{large:true})),date=migrated.state.closedDays[0].date;
  const request={operationId:'owner-compact-history-20261130',expectedRevision:migrated.revision,reason:'隔離検証に基づく履歴分割'};
  await inviteMember(db,owner,storeId,manager.email,'admin');await listStores(db,manager);
  await assert.rejects(compactClosedHistory(db,manager,storeId,request),{code:'forbidden'});
  await assert.rejects(compactClosedHistory(db,owner,storeId,{...request,expectedRevision:99}),{code:'revision-conflict'});
  const preflight=await inspectClosedHistory(db,owner,storeId);assert.equal(preflight.eligible,true);assert.equal(preflight.revision,migrated.revision);
  assert.equal((await inspectClosedHistory(db,manager,storeId)).reason,'owner-required');
  const before=ledgerRows(sqlite,storeId);
  const chunkRows=()=>sqlite.prepare("SELECT * FROM np_state_sections WHERE store_id=? AND section='closedDays'").all(storeId);
  const oldChunks=chunkRows();assert.ok(oldChunks.length>0);
  sqlite.exec(`CREATE TRIGGER compact_fail_insert BEFORE INSERT ON np_closed_ledger_lines BEGIN SELECT RAISE(ABORT,'Synthetic compaction failure'); END;`);
  await assert.rejects(compactClosedHistory(db,owner,storeId,request),/Synthetic compaction failure/);
  assert.deepEqual(chunkRows(),oldChunks);assert.deepEqual(ledgerRows(sqlite,storeId),before);
  assert.equal((await readState(db,owner,storeId)).revision,migrated.revision);
  sqlite.exec('DROP TRIGGER compact_fail_insert');
  // The V2 projection is not trusted: conversion rebuilds it from checked V2 data.
  sqlite.prepare('DELETE FROM np_closed_ledger_lines WHERE store_id=? AND record_ordinal=0 AND ordinal=0').run(storeId);
  let compacted=await compactClosedHistory(db,owner,storeId,request);
  assert.equal(compacted.storage.normalizedHistory,true);assert.ok(compacted.storage.normalizedHistoryBytes>0);
  assert.equal((await inspectClosedHistory(db,owner,storeId)).reason,'already-normalized');
  assert.equal(chunkRows().length,0);assert.deepEqual(ledgerRows(sqlite,storeId),before);
  assert.ok(sqlite.prepare('SELECT payload FROM np_state_chunks WHERE store_id=?').get(storeId).payload.startsWith(normalizedSectionManifestPrefix));
  assert.deepEqual((await readState(db,owner,storeId)).state,migrated.state);
  assert.equal((await compactClosedHistory(db,owner,storeId,request)).revision,compacted.revision);
  assert.equal((await listAudit(db,owner,storeId)).events[0].action,'compactClosedHistory');
  const ticket=compacted.state.closedDays[0].ticketSnapshots.at(-1);
  compacted=await command(db,storeId,compacted.revision,{type:'cancelSettlement',ticketId:ticket.id,mode:'accountingCorrection',reason:'正本分割後の取消'});
  assert.deepEqual((await readState(db,owner,storeId)).state,compacted.state);
  assert.deepEqual((await reconstruct(db,storeId,date)).day,compacted.state.closedDays[0]);
  assert.equal((await reconstruct(db,storeId,date)).cancellations.length,1);
  assert.equal(chunkRows().length,0);
  const storage=bucket(),secret='49'.repeat(32),day='2026-11-30',at=Date.parse(`${day}T06:15:00+09:00`),marker=`${backupPrefix}/${day}/complete.npb`;
  for(let step=0;step<100&&!storage.objects.has(marker);step++)await runDailyBackup({DB:db,NP_POS_BACKUPS:storage,NP_POS_BACKUP_KEY:secret,NP_POS_BACKUP_RUN:'1'},{now:at+step*60_000});
  assert.ok(storage.objects.has(marker));
  const restored=new DatabaseSync(':memory:');t.after(()=>restored.close());await restoreArchives(restored,secret,day,[storeId],storage.read);
  assert.deepEqual(ledgerRows(restored,storeId),ledgerRows(sqlite,storeId));
  const restoredState=await readState(databaseAdapter(restored),owner,storeId),sourceState=await readState(db,owner,storeId);
  assert.equal(restoredState.historyRevision,restoredState.revision);
  assert.deepEqual({...restoredState,historyRevision:sourceState.historyRevision},sourceState);
  const oldRevision=compacted.revision;
  const child=sqlite.prepare('SELECT record_ordinal,ordinal FROM np_closed_ledger_lines WHERE store_id=? LIMIT 1').get(storeId);
  sqlite.prepare('DELETE FROM np_closed_ledger_lines WHERE store_id=? AND business_date=? AND record_ordinal=? AND ordinal=?').run(storeId,date,child.record_ordinal,child.ordinal);
  await assert.rejects(readState(db,owner,storeId),{code:'ledger-incomplete'});
  await assert.rejects(command(db,storeId,oldRevision,{type:'open',date:businessDate(),openingCash:0}),{code:'ledger-incomplete'});
  assert.equal(sqlite.prepare('SELECT revision FROM np_stores WHERE id=?').get(storeId).revision,oldRevision);
});

test('V3 compaction refuses unsupported days and active business, retaining the canonical V2 section',async t=>{
  const state=fixture(2);state.closedDays[0].syntheticHistoricalNote='あ'.repeat(60_000);
  const {db,sqlite,storeId,migrated}=await memory(t,state);
  const request={operationId:'cannot-compact-history',expectedRevision:migrated.revision,reason:'合成旧データ検査'};
  await assert.rejects(compactClosedHistory(db,owner,storeId,request),{code:'history-compaction-unavailable'});
  assert.deepEqual((await readState(db,owner,storeId)).state,migrated.state);
  assert.ok(sqlite.prepare("SELECT count(*) AS n FROM np_state_sections WHERE store_id=? AND section='closedDays'").get(storeId).n>0);
  const opened=await command(db,storeId,migrated.revision,{type:'open',date:businessDate(),openingCash:0});
  await assert.rejects(compactClosedHistory(db,owner,storeId,{...request,expectedRevision:opened.revision}),{code:'history-compaction-closed'});
});

test('real local D1 writes and paginates exact normalized closed records',{skip:process.env.NP_POS_TEST_LEDGER_D1!=='1'},async t=>{
  const {getPlatformProxy}=await import('wrangler'),{fileURLToPath}=await import('node:url');
  const proxy=await getPlatformProxy({configPath:fileURLToPath(new URL('../wrangler.jsonc',import.meta.url)),persist:false,remoteBindings:false});t.after(()=>proxy.dispose());
  const db=proxy.env.DB,parser=new DatabaseSync(':memory:');
  try{parser.exec(schema);await db.batch(parser.prepare('SELECT sql FROM sqlite_schema WHERE sql IS NOT NULL ORDER BY rowid').all().map(({sql})=>db.prepare(sql)));}finally{parser.close();}
  const storeId=(await createStore(db,owner,'合成D1台帳')).store.id;
  const migrated=await migrateState(db,owner,storeId,{operationId:'d1-ledger-import-fixture',snapshot:fixture(3,{large:true})});
  const date=migrated.state.closedDays[0].date,result=await reconstruct(db,storeId,date);
  assert.deepEqual(result.day,migrated.state.closedDays[0]);assert.equal(result.header.source,'indexed');assert.equal(result.linePages,2);
  assert.equal((await db.prepare('PRAGMA foreign_key_check').all()).results.length,0);
  // Test the same SQL export mechanism as isolated recovery into a *second*
  // ephemeral local D1, including a >24KB JSON-constrained entity. No real
  // database or backup-vault binding is accessed.
  const source=await memory(t,fixture(2,{large:true}));
  const target=await getPlatformProxy({configPath:fileURLToPath(new URL('../wrangler.jsonc',import.meta.url)),persist:false,remoteBindings:false});
  t.after(()=>target.dispose());
  const statements=[...d1RestoreStatements(source.sqlite)];
  assert.ok(statements.some(sql=>sql.startsWith('CREATE TABLE np_restore_checked_payload')));
  for(let index=0;index<statements.length;index+=25)await target.env.DB.batch(statements.slice(index,index+25).map(sql=>target.env.DB.prepare(sql)));
  const imported=await reconstruct(target.env.DB,source.storeId,source.migrated.state.closedDays[0].date);
  assert.deepEqual(imported.day,source.migrated.state.closedDays[0]);
  assert.equal((await target.env.DB.prepare("SELECT count(*) AS n FROM sqlite_schema WHERE name='np_restore_checked_payload'").first()).n,0);
});
