import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { backupPath, backupPrefix } from './backup-format.mjs';
import { dailyBackupDay, runDailyBackup } from './daily-backup.mjs';
import { applyCommand, compactCashLedger, compactClosedHistory, compactCustomerMedia, compactInventoryLedger, compactStateEntities, createStore, migrateState, readState } from './database.mjs';
import {apply,businessDate,createDemo,quote,summary} from '../docs/engine.mjs';
import {entitySectionManifestPrefix} from './customer-media.mjs';
import { restoreArchives } from './restore-backup.mjs';
import { databaseAdapter, d1SeedSql, isolatedProject, seedRecoveryFixture, verifyRecovery } from './restore-drill.mjs';

const day = '2026-11-17';
const minute = 60_000;
const base = Date.parse(`${day}T06:15:00+09:00`);
const secret = '6a'.repeat(32);

function storage() {
  const objects = new Map();
  let byteVisits = 0;
  let loseAcknowledgementAfter = Infinity;
  return {
    objects,
    visits:() => byteVisits,
    loseNextAcknowledgement(after=1) { loseAcknowledgementAfter = after; },
    async put(path,bytes,options) {
      assert.equal(options.onlyIf.etagDoesNotMatch,'*');
      if (objects.has(path)) return null;
      objects.set(path,Uint8Array.from(bytes));
      if (--loseAcknowledgementAfter === 0) {
        loseAcknowledgementAfter = Infinity;
        throw new Error('Synthetic transport loss after durable object write');
      }
      return {};
    },
    async head(path) { byteVisits++; return objects.has(path) ? {} : null; },
    async get(path) {
      const bytes = objects.get(path);
      return bytes ? {arrayBuffer:async()=>bytes.slice().buffer} : null;
    },
    read(path) {
      assert.ok(objects.has(path),'Encrypted backup part is missing');
      return objects.get(path).slice();
    },
  };
}

async function verifyWithLocalD1(bucket,stores,expected) {
  const directory = await mkdtemp(join(tmpdir(),'np-pos-daily-restore-'));
  try {
    for (const [path,bytes] of bucket.objects) {
      const local = join(directory,path);
      await mkdir(dirname(local),{recursive:true});
      await writeFile(local,bytes,{mode:0o600});
    }
    const sql = join(directory,'verified.sql');
    execFileSync(process.execPath,[fileURLToPath(new URL('./restore-backup.mjs',import.meta.url)),
      '--day',day,'--store',stores[0],'--store',stores[1],'--directory',directory,'--out',sql],{
      env:{...process.env,NP_POS_BACKUP_KEY:secret},encoding:'utf8',timeout:20_000,
    });
    const d1 = isolatedProject(directory,'target');
    d1('execute','np-pos-recovery-demo',`--file=${sql}`);
    const exportFile = join(directory,'restored.sql');
    d1('export','np-pos-recovery-demo',`--output=${exportFile}`);
    const restored = new DatabaseSync(':memory:',{enableForeignKeyConstraints:false});
    try {
      restored.exec(await readFile(exportFile,'utf8'));
      await verifyRecovery(restored,expected);
    } finally { restored.close(); }
  } finally { await rm(directory,{recursive:true,force:true}); }
}

test('daily scheduler does not access storage before its JST window or without activation', async () => {
  const store = storage();
  const env = {NP_POS_BACKUPS:store,NP_POS_BACKUP_KEY:secret};
  assert.equal(dailyBackupDay(base-1),null);
  assert.equal(dailyBackupDay(base-1,'2026-11-16'),null);
  assert.equal(dailyBackupDay(base-1,day),day);
  assert.equal(dailyBackupDay(base),day);
  await runDailyBackup(env,{now:base});
  await runDailyBackup({...env,NP_POS_BACKUP_RUN:'1'},{now:base-1});
  assert.equal(store.visits(),0);
});

test('backup staging stays bounded during a vault outage and resumes all stores', async (t) => {
  const sqlite = new DatabaseSync(':memory:');
  t.after(()=>sqlite.close());
  sqlite.exec(await readFile(new URL('./schema.sql',import.meta.url),'utf8'));
  const db = databaseAdapter(sqlite);
  for (let index=0; index<6; index++) await createStore(db,{uid:'backup-qa-owner',email:'backup@example.test'},`合成店舗${index}`);
  const store = storage();
  let available = false;
  const put = (...args) => {
    if (!available) throw new Error('Synthetic vault outage');
    return store.put(...args);
  };
  const env = {DB:db,NP_POS_BACKUPS:{...store,put},NP_POS_BACKUP_KEY:secret,NP_POS_BACKUP_RUN:'1'};
  const active = sqlite.prepare('SELECT COUNT(DISTINCT store_id) AS total FROM np_backup_stage');
  for (let step=0; step<18; step++) {
    await runDailyBackup(env,{now:base+step*minute}).catch((error)=>assert.match(error.message,/Synthetic vault outage/));
    assert.ok(active.get().total <= 4);
  }
  assert.equal(active.get().total,4);
  available = true;
  const marker = `${backupPrefix}/${day}/complete.npb`;
  for (let step=18; step<50 && !store.objects.has(marker); step++) await runDailyBackup(env,{now:base+step*minute});
  assert.ok(store.objects.has(marker));
  assert.equal(active.get().total,0);
  assert.equal(sqlite.prepare("SELECT COUNT(*) AS total FROM np_backup_jobs WHERE phase = 'complete'").get().total,6);
});

test('encrypted daily backup fences audit by captured revision and restores business data and permissions', async (t) => {
  const {sqlite,expected} = await seedRecoveryFixture();
  const migration = await readFile(new URL('./migrations/20261117-daily-backups.sql',import.meta.url),'utf8');
  sqlite.exec(migration);
  sqlite.exec(migration);
  const target = new DatabaseSync(':memory:');
  const imported = new DatabaseSync(':memory:',{enableForeignKeyConstraints:false});
  t.after(()=>{sqlite.close(); target.close(); imported.close();});
  const db = databaseAdapter(sqlite);
  const bucket = storage();
  const env = {DB:db,NP_POS_BACKUPS:bucket,NP_POS_BACKUP_KEY:secret,NP_POS_BACKUP_RUN:'1'};
  const marker = `${backupPrefix}/${day}/complete.npb`;
  const firstJob = sqlite.prepare('SELECT snapshot_revision,phase FROM np_backup_jobs WHERE store_id = ?');
  let tick = 0;
  while (tick < 12 && firstJob.get(expected.storeId)?.phase !== 'snapshot') {
    await runDailyBackup(env,{now:base+tick++*minute});
  }
  const first = firstJob.get(expected.storeId);
  assert.equal(first.phase,'snapshot');
  assert.equal(first.snapshot_revision,expected.revision);
  await applyCommand(db,{uid:'recovery-demo-owner',email:'restore-owner@example.test'},expected.storeId,{
    operationId:crypto.randomUUID(),expectedRevision:expected.revision,
    command:{type:'saveCustomer',customer:{name:'バックアップ取得後の架空顧客'}},
  });
  bucket.loseNextAcknowledgement();
  await assert.rejects(runDailyBackup(env,{now:base+tick++*minute}),/Synthetic transport loss/);
  for (; tick<42 && !bucket.objects.has(marker); tick++) await runDailyBackup(env,{now:base+tick*minute});
  assert.ok(bucket.objects.has(marker));
  const copies = bucket.objects.size;
  await runDailyBackup(env,{now:base+60*minute});
  assert.equal(bucket.objects.size,copies);
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS total FROM np_backup_stage').get().total,0);
  assert.ok([...bucket.objects.values()].every((bytes)=>!Buffer.from(bytes).includes('合成顧客')));

  const stores = [expected.storeId,expected.otherStoreId];
  const manifests = await restoreArchives(target,secret,day,stores,bucket.read);
  assert.equal(manifests[0].revision,expected.revision);
  assert.ok(target.prepare('SELECT refund_approval_not_before AS fence FROM np_stores WHERE id=?').get(expected.storeId).fence>0);
  await verifyRecovery(target,expected);
  imported.exec(d1SeedSql(target));
  await verifyRecovery(imported,expected);
  if (process.env.NP_POS_TEST_D1_RESTORE === '1') await verifyWithLocalD1(bucket,stores,expected);

  const corrupted = new DatabaseSync(':memory:');
  t.after(()=>corrupted.close());
  const part = backupPath(day,expected.storeId,'part-1');
  const corruptRead = (path) => {
    const bytes = bucket.read(path);
    if (path === part) bytes[bytes.length-1] ^= 1;
    return bytes;
  };
  await assert.rejects(restoreArchives(corrupted,secret,day,stores,corruptRead));
  assert.equal(corrupted.prepare('SELECT COUNT(*) AS total FROM np_stores').get().total,0);
  await assert.rejects(restoreArchives(corrupted,'aa'.repeat(32),day,stores,bucket.read));
  await assert.rejects(restoreArchives(corrupted,secret,day,stores,(path) => {
    if (path === part) throw new Error('Encrypted part is missing');
    return bucket.read(path);
  }),/missing/);
});


test('V5 independent entity backup advances bounded durable cursors and restores exact rows after a mid-burst acknowledgement loss',async t=>{
  const source=new DatabaseSync(':memory:'),target=new DatabaseSync(':memory:');
  t.after(()=>{source.close();target.close();});
  source.exec(await readFile(new URL('./schema.sql',import.meta.url),'utf8'));
  const db=databaseAdapter(source),owner={uid:'entity-backup-owner',email:'entity@example.test'};
  const storeId=(await createStore(db,owner,'V5合成バックアップ')).store.id;
  const at=base-86400000;
  let original=createDemo('closed',at);
  original=apply(original,{type:'open',date:businessDate(at),openingCash:5000},at);
  original=apply(original,{type:'close',actualCash:summary(original).expectedCash},at+1000);
  original.customers=Array.from({length:2700},(_,i)=>({id:'entity-backup-customer-'+i,name:'合成顧客'+i,
    kana:'ごうせいこきゃく',memo:'個別行の復元試験',firstVisitDate:'',createdAt:0,updatedAt:0,createdByUid:owner.uid,
    ...(i===0&&{photo:'data:image/png;base64,'+'AAAA'.repeat(200),bottleKeeps:[{name:'合成ボトル',quantity:1,unit:'本',expiresAt:'2026-12-31',photo:'data:image/png;base64,'+'BBBB'.repeat(200)}]})}));
  delete original.auditLog;
  let current=await migrateState(db,owner,storeId,{operationId:crypto.randomUUID(),snapshot:original});
  for(const migrate of [compactClosedHistory,compactCustomerMedia,compactStateEntities]){
    current=await migrate(db,owner,storeId,{operationId:crypto.randomUUID(),expectedRevision:current.revision,reason:'合成環境の保存方式試験'});
  }
  const captured=await readState(db,owner,storeId);
  assert.ok(source.prepare('SELECT payload FROM np_state_chunks WHERE store_id=? AND position=0').get(storeId).payload.startsWith(entitySectionManifestPrefix));
  const selectRows=sqlite=>sqlite.prepare('SELECT section,position,payload FROM np_state_sections WHERE store_id=? ORDER BY section,position').all(storeId);
  const capturedRows=selectRows(source);
  assert.ok(capturedRows.length>=2700);
  const bucket=storage(),env={DB:db,NP_POS_BACKUPS:bucket,NP_POS_BACKUP_KEY:secret,NP_POS_BACKUP_RUN:'1'};
  const job=()=>source.prepare('SELECT * FROM np_backup_jobs WHERE store_id=? AND backup_day=?').get(storeId,day);
  await runDailyBackup(env,{now:base});
  assert.equal(job().phase,'snapshot');
  assert.equal(job().snapshot_revision,captured.revision);
  assert.equal(source.prepare("SELECT COUNT(*) AS count FROM np_backup_stage WHERE source_table='np_customer_media'").get().count,2);
  const changed=await applyCommand(db,owner,storeId,{operationId:crypto.randomUUID(),expectedRevision:captured.revision,
    command:{type:'saveCustomer',customer:{name:'取得後の合成顧客'}}});
  assert.equal(changed.revision,captured.revision+1);
  // The second encrypted part survives a synthetic transport loss. A fully
  // committed first cursor must not roll back, and part 2 must be reused.
  bucket.loseNextAcknowledgement(2);
  await assert.rejects(runDailyBackup(env,{now:base+minute}),/Synthetic transport loss/);
  assert.equal(job().part_count,1);
  const secondPath=backupPath(day,storeId,'part-2'),second=bucket.read(secondPath);
  assert.equal(job().lease_token,null);
  const marker=`${backupPrefix}/${day}/complete.npb`;
  await runDailyBackup(env,{now:base+6*minute});
  assert.ok(job().part_count>1&&job().part_count<=5,'bounded multi-page progress');
  assert.deepEqual(bucket.read(secondPath),second);
  for(let tick=7;tick<18&&!bucket.objects.has(marker);tick++)await runDailyBackup(env,{now:base+tick*minute});
  assert.ok(bucket.objects.has(marker));
  assert.equal(job().phase,'complete');
  const [manifest]=await restoreArchives(target,secret,day,[storeId],bucket.read);
  assert.equal(manifest.revision,captured.revision);
  assert.deepEqual(selectRows(target),capturedRows);
  assert.deepEqual((await readState(databaseAdapter(target),owner,storeId)).state,captured.state);
  const reopened=target.prepare('SELECT COUNT(*) AS count FROM np_customer_media WHERE store_id=?').get(storeId);
  assert.equal(reopened.count,2);
});

test('V6 externalized inventory ledger is captured in the daily backup and restored exactly',async t=>{
  const source=new DatabaseSync(':memory:'),target=new DatabaseSync(':memory:');
  t.after(()=>{source.close();target.close();});
  source.exec(await readFile(new URL('./schema.sql',import.meta.url),'utf8'));
  const db=databaseAdapter(source),owner={uid:'inventory-backup-owner',email:'inventory-backup@example.test'};
  const storeId=(await createStore(db,owner,'V6合成バックアップ')).store.id;
  const at=base-86400000;
  let original=createDemo('closed',at);
  original=apply(original,{type:'open',date:businessDate(at),openingCash:5000},at);
  original=apply(original,{type:'saveCustomer',customer:{name:'合成顧客'}},at);
  original=apply(original,{type:'seat',tableIds:['a1'],guests:1,setId:'set60'},at);
  const ticketId=original.tickets[0].id;
  original=apply(original,{type:'order',ticketId,items:[{menuId:'highball',quantity:2}]},at);
  original=apply(original,{type:'settle',ticketId,payments:[{method:'cash',amount:quote(original,ticketId).remaining}]},at);
  original=apply(original,{type:'depart',ticketId},at);
  original=apply(original,{type:'close',actualCash:summary(original).expectedCash},at+1000);
  let current=await migrateState(db,owner,storeId,{operationId:crypto.randomUUID(),snapshot:original});
  for(const migrate of [compactClosedHistory,compactCustomerMedia,compactStateEntities,compactInventoryLedger]){
    current=await migrate(db,owner,storeId,{operationId:crypto.randomUUID(),expectedRevision:current.revision,reason:'合成環境の保存方式試験'});
  }
  const captured=await readState(db,owner,storeId);
  assert.equal(captured.state.movements.length,2);
  assert.equal(captured.storage.inventoryNormalized,true);
  const ledgerRows=sqlite=>sqlite.prepare('SELECT movement_id,ordinal,payload FROM np_inventory_movements WHERE store_id=? ORDER BY ordinal').all(storeId);
  const capturedLedger=ledgerRows(source);
  assert.equal(capturedLedger.length,2);
  const bucket=storage(),env={DB:db,NP_POS_BACKUPS:bucket,NP_POS_BACKUP_KEY:secret,NP_POS_BACKUP_RUN:'1'};
  const marker=`${backupPrefix}/${day}/complete.npb`;
  for(let tick=0;tick<18&&!bucket.objects.has(marker);tick++)await runDailyBackup(env,{now:base+tick*minute});
  assert.ok(bucket.objects.has(marker));
  const [manifest]=await restoreArchives(target,secret,day,[storeId],bucket.read);
  assert.equal(manifest.revision,captured.revision);
  assert.deepEqual(ledgerRows(target),capturedLedger);
  assert.deepEqual((await readState(databaseAdapter(target),owner,storeId)).state,captured.state);
  const projection=target.prepare('SELECT * FROM np_inventory_projection WHERE store_id=?').get(storeId);
  assert.equal(projection.source_revision,captured.revision);
  assert.equal(projection.movement_count,2);
});

test('V7 externalized cash ledger is captured in the daily backup and restored exactly',async t=>{
  const source=new DatabaseSync(':memory:'),target=new DatabaseSync(':memory:');
  t.after(()=>{source.close();target.close();});
  source.exec(await readFile(new URL('./schema.sql',import.meta.url),'utf8'));
  const db=databaseAdapter(source),owner={uid:'cash-backup-owner',email:'cash-backup@example.test'};
  const storeId=(await createStore(db,owner,'V7合成バックアップ')).store.id;
  const at=base-86400000;
  let original=createDemo('closed',at);
  original=apply(original,{type:'open',date:businessDate(at),openingCash:5000},at);
  original=apply(original,{type:'saveCustomer',customer:{name:'合成顧客'}},at);
  original=apply(original,{type:'recordCashMovement',kind:'deposit',category:'float',amount:5000,reason:'釣銭を補充'},at);
  original=apply(original,{type:'recordCashMovement',kind:'expense',category:'transport',amount:500,reason:'交通費'},at);
  original=apply(original,{type:'recordCashMovement',kind:'withdrawal',category:'bank',amount:1000,reason:'銀行へ移動'},at);
  original=apply(original,{type:'close',actualCash:summary(original).expectedCash},at+1000);
  let current=await migrateState(db,owner,storeId,{operationId:crypto.randomUUID(),snapshot:original});
  for(const migrate of [compactClosedHistory,compactCustomerMedia,compactStateEntities,compactCashLedger]){
    current=await migrate(db,owner,storeId,{operationId:crypto.randomUUID(),expectedRevision:current.revision,reason:'合成環境の保存方式試験'});
  }
  const captured=await readState(db,owner,storeId);
  assert.equal(captured.state.cashMovements.length,3);
  assert.equal(captured.storage.cashNormalized,true);
  const ledgerRows=sqlite=>sqlite.prepare('SELECT movement_id,ordinal,payload FROM np_cash_movements WHERE store_id=? ORDER BY ordinal').all(storeId);
  const capturedLedger=ledgerRows(source);
  assert.equal(capturedLedger.length,3);
  const bucket=storage(),env={DB:db,NP_POS_BACKUPS:bucket,NP_POS_BACKUP_KEY:secret,NP_POS_BACKUP_RUN:'1'};
  const marker=`${backupPrefix}/${day}/complete.npb`;
  for(let tick=0;tick<18&&!bucket.objects.has(marker);tick++)await runDailyBackup(env,{now:base+tick*minute});
  assert.ok(bucket.objects.has(marker));
  const [manifest]=await restoreArchives(target,secret,day,[storeId],bucket.read);
  assert.equal(manifest.revision,captured.revision);
  assert.deepEqual(ledgerRows(target),capturedLedger);
  assert.deepEqual((await readState(databaseAdapter(target),owner,storeId)).state,captured.state);
  const projection=target.prepare('SELECT * FROM np_cash_projection WHERE store_id=?').get(storeId);
  assert.equal(projection.source_revision,captured.revision);
  assert.equal(projection.movement_count,3);
});
