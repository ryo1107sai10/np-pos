import {bookingSqliteRows,bookingLedgerTables} from './booking-ledger.mjs';
import {printSqliteRows} from './print-ledger.mjs';
import {storeConfigSqliteRows} from './store-config-ledger.mjs';
import {configRuleSqliteRows} from './config-rule-ledger.mjs';
import {profileSqliteRows} from './customer-profiles.mjs';
import {masterSqliteRows} from './master-catalog.mjs';
import {validateTargetedVisitRestore} from './targeted-visit-scope.mjs';
import {validateActiveArchiveRestore} from './active-ticket-scope.mjs';
import {isNativeTicketManifest,nativeTicketSqliteRows} from './live-ticket-ledger.mjs';
import {isScheduleManifest,scheduleSqliteRows} from './work-schedule.mjs';
import {isRelationalManifest,relationalSqliteRows} from './operational-relations.mjs';
import {isOperationalManifest,operationalKeysTable,operationalTable,cashTable,typedSqliteRows,validateOperationalKeys} from './operational-ledger.mjs';
import assert from 'node:assert/strict';
import { execFile as exec } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { link, mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { parseArgs, promisify } from 'node:util';
import { backupColumns, backupPath, decryptBackupPart, importBackupKey, maxEncryptedBackupPartBytes } from './backup-format.mjs';
import { d1RestoreStatements } from './restore-drill.mjs';
import { decodeStoreSections,isNormalizedManifest,isMediaNormalizedManifest,isInventoryExternalizedManifest,normalizedHistorySqliteRows } from './state-storage.mjs';
import {customerMediaSqliteRows,customerMediaTable} from './customer-media.mjs';
import { rebuildArchiveIndex } from './archive-history.mjs';
import { rebuildClosedLedger } from './closed-ledger.mjs';
import {rebuildInventoryLedger,inventoryLedgerSqliteRows,validateRestoredInventoryLedger} from './inventory-ledger.mjs';

const schemaPath = new URL('./schema.sql',import.meta.url);
const groupTables = new Set(['np_groups','np_group_members','np_group_invites']);
const run = promisify(exec);
const recordNumber = (value) => Number.isSafeInteger(value) && value >= 0;

function requireManifest(data,day,storeId) {
  if (data?.day !== day || data.storeId !== storeId
    || !recordNumber(data.revision) || !recordNumber(data.capturedAt)
    || !Number.isSafeInteger(data.stageCount) || data.stageCount < 1
    || !Number.isSafeInteger(data.partCount) || data.partCount < 1 || data.partCount > data.stageCount + data.revision) {
    throw new Error('Invalid or incomplete backup manifest');
  }
}

function scopeRow(table,row,storeId,groupId,inviteIds) {
  if (table === 'np_security_events') return row[1] === 'store' ? row[2] === storeId : row[1] === 'group' && groupId !== null && row[2] === groupId;
  if (table === 'np_groups') return groupId === null && typeof row[0] === 'string';
  if (table === 'np_group_stores') return row[0] === storeId && groupId !== null && row[1] === groupId;
  if (table === 'np_group_members') return groupId !== null && row[0] === groupId;
  if (table === 'np_group_invites') return groupId !== null && row[1] === groupId;
  if (table === 'np_invite_role_profiles') return inviteIds.has(row[0]);
  if (table === 'np_invites') return row[1] === storeId;
  return row[0] === storeId;
}

async function restoreStore(sqlite,key,day,storeId,read,groups) {
  const load = async (file) => {
    const path = backupPath(day,storeId,file);
    return decryptBackupPart(key,path,new Uint8Array(await read(path)));
  };
  const manifest = await load('manifest');
  requireManifest(manifest,day,storeId);
  if (sqlite.prepare('SELECT id FROM np_stores WHERE id = ?').get(storeId)) throw new Error('A store may be restored only once per recovery set');
  const statements = new Map();
  const insert = (table,row) => {
    const columns = Object.hasOwn(backupColumns,table) ? backupColumns[table] : null;
    if (!columns || !Array.isArray(row) || row.length !== columns.length
      || row.some((value)=>value !== null && typeof value !== 'string' && !Number.isSafeInteger(value))) {
      throw new Error('The backup contains an invalid record');
    }
    if (!statements.has(table)) {
      statements.set(table,sqlite.prepare(`INSERT INTO ${table} (${columns.join(',')})
        VALUES (${columns.map(() => '?').join(',')})`));
    }
    statements.get(table).run(...row);
  };
  let snapshotRows = 0, normalizedRows = 0, mediaCount=0, inventoryBackupRows=0;
  let expectedRevision = 1;
  let ledgerStarted = false;
  let groupId = null;
  const groupRows = [];
  const inviteIds = new Set();
  for (let index = 1; index <= manifest.partCount; index++) {
    const part = await load(`part-${index}`);
    if (part?.day !== day || part.storeId !== storeId || part.revision !== manifest.revision || part.index !== index
      || !Array.isArray(part.rows) || !part.rows.length || !['snapshot','ledger'].includes(part.phase)) {
      throw new Error('Invalid backup part sequence');
    }
    for (const [first,second] of part.rows) {
      if (part.phase === 'snapshot') {
        if (ledgerStarted || !Array.isArray(second) || ['np_operations','np_audit_events'].includes(first)
          || !scopeRow(first,second,storeId,groupId,inviteIds)) throw new Error('Invalid store snapshot record');
        if (first === 'np_groups') groupId = second[0];
        if (first === 'np_invites') inviteIds.add(second[0]);
        if (groupTables.has(first) || (first === 'np_security_events' && second[1] === 'group')) {
          groupRows.push([first,second]);
          if (!groups.has(groupId)) insert(first,second);
        } else insert(first,second);
        snapshotRows++;if(first.startsWith('np_closed_ledger_'))normalizedRows++;if(first===customerMediaTable)mediaCount++;if(first.startsWith('np_inventory_'))inventoryBackupRows++;
      } else {
        ledgerStarted = true;
        if (!Array.isArray(first) || first[0] !== storeId || first[5] !== expectedRevision
          || expectedRevision > manifest.revision || (second !== null && typeof second !== 'string')) {
          throw new Error('Invalid backup ledger record');
        }
        insert('np_operations',first);
        if (second !== null) insert('np_audit_events',[storeId,first[1],expectedRevision,second]);
        expectedRevision++;
      }
    }
  }
  if (groupId !== null) {
    const fingerprint = JSON.stringify(groupRows);
    if (groups.has(groupId) && groups.get(groupId) !== fingerprint) throw new Error('Group permissions differ between backup cuts');
    groups.set(groupId,fingerprint);
  }
  const stored = sqlite.prepare('SELECT revision FROM np_stores WHERE id = ?').get(storeId);
  const chunks = sqlite.prepare('SELECT position,payload FROM np_state_chunks WHERE store_id = ? ORDER BY position').all(storeId);
  const sections = sqlite.prepare('SELECT section,position,payload FROM np_state_sections WHERE store_id = ? ORDER BY section,position').all(storeId);
  if (stored?.revision !== manifest.revision || snapshotRows !== manifest.stageCount || expectedRevision !== manifest.revision + 1
    || chunks.some(({position},index)=>position !== index) || (manifest.revision > 0 && chunks.length === 0)) {
    throw new Error('Backup contents do not match the completed manifest');
  }
  if (chunks.length || sections.length) {
    const normalized=isNormalizedManifest(chunks[0]?.payload);
    if(Boolean(normalizedRows)!==normalized)throw new Error('Backup closed-history format mismatch');
    const mediaNormalized=isMediaNormalizedManifest(chunks[0]?.payload);
    if(mediaCount&&!mediaNormalized)throw new Error('Backup customer-media format mismatch');
    const typed=isOperationalManifest(chunks[0]?.payload);
    const relational=isRelationalManifest(chunks[0]?.payload),oldRows=typedSqliteRows(sqlite,storeId,operationalTable),relationRows=relationalSqliteRows(sqlite,storeId);
    if(relational?oldRows.length:relationRows.length)throw new Error('Backup relational ledger format mismatch');
    const operationalRows=relational?relationRows:oldRows,cashRows=typedSqliteRows(sqlite,storeId,cashTable);
    if(!typed&&(operationalRows.length||cashRows.length||sqlite.prepare('SELECT COUNT(*) AS n FROM np_operational_ticket_keys WHERE store_id=?').get(storeId).n))throw new Error('Backup operational ledger format mismatch');
    const ticketRows=nativeTicketSqliteRows(sqlite,storeId);
    if(ticketRows.length&&!isNativeTicketManifest(chunks[0]?.payload))throw new Error('Backup native ticket format mismatch');
    const scheduleRows=scheduleSqliteRows(sqlite,storeId);
    if(scheduleRows.length&&!isScheduleManifest(chunks[0]?.payload))throw new Error('Backup work-schedule format mismatch');
    const inventoryExternalized=isInventoryExternalizedManifest(chunks[0]?.payload);
    if((inventoryBackupRows>0)!==inventoryExternalized)throw new Error('Backup inventory-ledger format mismatch');
    const ledger=normalized?sqlite.prepare('SELECT * FROM np_closed_ledger_projection WHERE store_id=?').get(storeId):null;
    const {state,storage:restoredStorage} = decodeStoreSections(chunks,sections,manifest.revision,normalized?{historyRows:normalizedHistorySqliteRows(sqlite,storeId),
      ...(mediaNormalized&&{mediaRows:customerMediaSqliteRows(sqlite,storeId)}),...(inventoryExternalized&&{inventoryRows:inventoryLedgerSqliteRows(sqlite,storeId)}),...(typed&&{operationalRows,cashRows}),scheduleRows,ticketRows,masterRows:masterSqliteRows(sqlite,storeId),profileRows:profileSqliteRows(sqlite,storeId),configRuleRows:configRuleSqliteRows(sqlite,storeId),storeConfigRows:storeConfigSqliteRows(sqlite,storeId),bookingRows:bookingSqliteRows(sqlite,storeId),printRows:printSqliteRows(sqlite,storeId),ledgerSourceRevision:ledger?.source_revision,ledgerFormat:ledger?.format_version,ledgerOmittedDays:ledger?.omitted_days,allowLargeRestore:true}:undefined);
    if (!state?.day?.date || !['tables','tickets','closedDays','stock'].every((key)=>Array.isArray(state[key]))) {
      throw new Error('The restored business snapshot is invalid');
    }
    if(typed)validateOperationalKeys(sqlite,storeId,state);
    validateActiveArchiveRestore(sqlite,storeId,state,restoredStorage);
    validateTargetedVisitRestore(sqlite,storeId,state,restoredStorage);
    rebuildArchiveIndex(sqlite,storeId,state,manifest.revision);
    // V3 normalized rows are part of the encrypted canonical snapshot, not a
    // rebuildable projection. They were validated and reassembled above.
    // Preserve the rows exactly and invalidate old history cursors on recovery.
    if(normalized)sqlite.prepare('UPDATE np_closed_ledger_projection SET ledger_revision=source_revision WHERE store_id=?').run(storeId);
    else rebuildClosedLedger(sqlite,storeId,state,manifest.revision);
    if(inventoryExternalized){
      // Verify the typed rows and current stock as well as the manifest bytes.
      validateRestoredInventoryLedger(sqlite,storeId,state,restoredStorage,manifest.revision);
    }else{
      sqlite.prepare('DELETE FROM np_inventory_movements WHERE store_id=?').run(storeId);
      sqlite.prepare('DELETE FROM np_inventory_items WHERE store_id=?').run(storeId);
      sqlite.prepare('DELETE FROM np_inventory_projection WHERE store_id=?').run(storeId);
      rebuildInventoryLedger(sqlite,storeId,state,manifest.revision);
    }
  }
  // Fence instructions captured before recovery without modifying canonical state, revision, or audit history.
  sqlite.prepare('UPDATE np_stores SET refund_approval_not_before=? WHERE id=?').run(Math.max(Date.now(),manifest.capturedAt),storeId);
  return manifest;
}

export async function restoreArchives(sqlite,secret,day,storeIds,read) {
  const key = await importBackupKey(secret);
  sqlite.exec(await readFile(schemaPath,'utf8'));
  const groups = new Map();
  const manifest = [];
  sqlite.exec('BEGIN');
  try {
    for (const storeId of storeIds) manifest.push(await restoreStore(sqlite,key,day,storeId,read,groups));
    assert.deepEqual(sqlite.prepare('PRAGMA integrity_check').all().map(({integrity_check})=>integrity_check),['ok']);
    assert.equal(sqlite.prepare('PRAGMA foreign_key_check').all().length,0);
    sqlite.exec('COMMIT');
  } catch (error) {
    sqlite.exec('ROLLBACK');
    throw error;
  }
  return manifest;
}

async function main() {
  const {values} = parseArgs({options:{
    day:{type:'string'},store:{type:'string',multiple:true},directory:{type:'string'},bucket:{type:'string'},out:{type:'string'},
  }});
  if (!values.day || !values.store?.length || !values.out || Boolean(values.bucket) === Boolean(values.directory)
    || (values.bucket && !/^[a-z0-9][a-z0-9-]{1,62}$/.test(values.bucket))) {
    throw new Error('Specify --day YYYY-MM-DD --store STORE_ID [--store STORE_ID] --directory LOCAL_DIRECTORY or --bucket R2_BUCKET, and --out PATH.sql');
  }
  const output = resolve(values.out);
  const temporary = await mkdtemp(join(dirname(output),'.np-pos-restore-'));
  try {
    const sqlite = new DatabaseSync(join(temporary,'verified.sqlite'));
    try {
      const readPart = async (file) => {
        if ((await stat(file)).size > maxEncryptedBackupPartBytes) throw new Error('Backup file exceeds the size limit');
        return readFile(file);
      };
      const read = values.directory ? (path) => readPart(join(values.directory,path)) : async (path) => {
        const file = join(temporary,'part.npb');
        await run(process.execPath,[fileURLToPath(new URL('./node_modules/wrangler/bin/wrangler.js',import.meta.url)),'r2','object','get',`${values.bucket}/${path}`,'--remote',`--file=${file}`],
          {cwd:fileURLToPath(new URL('../',import.meta.url)),timeout:60_000});
        return readPart(file);
      };
      const manifests = await restoreArchives(sqlite,process.env.NP_POS_BACKUP_KEY,values.day,values.store,read);
      const sql = join(temporary,'verified.sql');
      function* lines() {
        for (const statement of d1RestoreStatements(sqlite)) yield statement + '\n';
      }
      await pipeline(Readable.from(lines()),createWriteStream(sql,{flags:'wx',mode:0o600}));
      await link(sql,output);
      console.log(`Verified ${manifests.length} encrypted store backup(s). SQL is ready for import into an empty D1 database.`);
    } finally { sqlite.close(); }
  } finally { await rm(temporary,{recursive:true,force:true}); }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
