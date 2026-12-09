import {bookingLedgerTables,bookingBackupCondition} from './booking-ledger.mjs';
import {archiveExtensionTables,closedLineExtensions,openLineExtensions,archiveExtensionBackupCondition} from './archive-line-extensions.mjs';
import {printLedgerTables,printNodeTable,printLedgerBackupCondition} from './print-ledger.mjs';
import {settingNodeTable,settingNodeBackupCondition} from './store-setting-nodes.mjs';
import {movementAttributeTable,movementNodeTable,movementAttributeBackupCondition} from './inventory-movement-relations.mjs';
import {masterIntegrityTables,masterIntegrityBackupCondition} from './master-integrity.mjs';
import {storeConfigTables,storeConfigBackupCondition} from './store-config-ledger.mjs';
import {configRuleTables,configRuleBackupCondition} from './config-rule-ledger.mjs';
import {masterRuleTables,masterRuleBackupCondition} from './master-rule-relations.mjs';
import {profileTables,profileBackupCondition} from './customer-profiles.mjs';
import {masterTables,masterBackupCondition} from './master-catalog.mjs';
import {targetedVisitTables,targetedVisitBackupCondition} from './targeted-visit-scope.mjs';
import {openArchiveTables,activeArchiveBackupCondition} from './active-ticket-scope.mjs';
import {liveTicketTables,nativeTicketManifestPrefix,activeTicketManifestPrefix,nativeTicketBackupCondition} from './live-ticket-ledger.mjs';
import {dailyWorkTable,shiftJournalTable,scheduleBackupCondition,scheduleManifestPrefix} from './work-schedule.mjs';
import {rootTable,cellTable,relationalManifestPrefix,attendanceManifestPrefix,relationalBackupCondition} from './operational-relations.mjs';
import {operationalKeysTable,operationalTable,cashTable,operationalBackupCondition,operationalManifestPrefix} from './operational-ledger.mjs';
import { backupColumns, backupPath, backupPrefix, decryptBackupPart, encryptBackupPart, importBackupKey, maxEncryptedBackupPartBytes } from './backup-format.mjs';
import { prepared, readRows, resultRow } from './db-queries.mjs';
import {closedLedgerTables} from './closed-ledger.mjs';
import {normalizedHistoryBackupCondition} from './state-storage.mjs';
import {customerMediaBackupCondition,customerMediaTable,entitySectionManifestPrefix} from './customer-media.mjs';
import {inventoryLedgerBackupCondition,inventoryLedgerTables} from './inventory-ledger.mjs';

const minute = 60_000;
const startMinute = 6 * 60 + 15;
const backupPageBytes = 512 * 1024;
const backupPageRows = 160;
const maximumStagedStores = 4;
// V5 snapshots contain many small independent entity rows. Use a larger
// page and advance several durable cursors per minute so the daily window
// does not become shorter than the backup itself. V1–4 page boundaries
// MUST NOT change: their previously encrypted parts may have survived a
// lost acknowledgement immediately before an upgrade.
const legacyPageProfile={bytes:backupPageBytes,rows:backupPageRows,pagesPerInvocation:1};
const entityPageProfile={bytes:1024*1024,rows:600,pagesPerInvocation:4};
async function backupPageProfile(db,job) {
  if(!['snapshot','ledger'].includes(job.phase))return legacyPageProfile;
  const marker=await resultRow(db,`SELECT substr(payload,1,?) AS marker FROM np_backup_stage
    WHERE backup_day=? AND store_id=? AND source_table='np_state_chunks' AND ordinal=0
    ORDER BY sequence LIMIT 1`,entitySectionManifestPrefix.length,job.backup_day,job.store_id);
  // The marker is read from the *captured* stage, never the current live
  // store. A concurrent V4->V5 migration cannot affect part boundaries.
  return [entitySectionManifestPrefix,operationalManifestPrefix,relationalManifestPrefix,attendanceManifestPrefix,scheduleManifestPrefix,nativeTicketManifestPrefix,activeTicketManifestPrefix].includes(marker?.marker)?entityPageProfile:legacyPageProfile;
}
export const sourceScopes = {
  np_stores:'id = ?',
  np_groups:'id IN (SELECT group_id FROM np_group_stores WHERE store_id = ?)',
  np_group_stores:'store_id = ?',
  np_group_members:'group_id IN (SELECT group_id FROM np_group_stores WHERE store_id = ?)',
  np_group_invites:'group_id IN (SELECT group_id FROM np_group_stores WHERE store_id = ?)',
  np_store_access_blocks:'store_id = ?',
  np_members:'store_id = ?',
  np_invites:'store_id = ?',
  np_member_role_profiles:'store_id = ?',
  np_invite_role_profiles:'invite_id IN (SELECT id FROM np_invites WHERE store_id = ?)',
  np_security_events:`EXISTS (SELECT 1 FROM np_stores s LEFT JOIN np_group_stores gs ON gs.store_id=s.id WHERE s.id=?
    AND ((np_security_events.scope_kind='store' AND np_security_events.scope_id=s.id)
      OR (np_security_events.scope_kind='group' AND np_security_events.scope_id=gs.group_id)))`,
  np_state_chunks:'store_id = ?',
  np_state_sections:'store_id = ?',
  ...Object.fromEntries([...Object.values(closedLedgerTables).map(({name})=>name),'np_closed_ledger_projection'].map(name=>[name,`store_id = ? AND ${normalizedHistoryBackupCondition}`])),
  ...Object.fromEntries([closedLineExtensions.root,closedLineExtensions.nodes].map(({name})=>[name,`store_id = ? AND ${archiveExtensionBackupCondition}`])),
  ...Object.fromEntries([...Object.values(inventoryLedgerTables).map(({name})=>name),'np_inventory_projection'].map(name=>[name,`store_id = ? AND ${inventoryLedgerBackupCondition}`])),
  [customerMediaTable]:`store_id = ? AND ${customerMediaBackupCondition}`,
  [operationalKeysTable.name]:`store_id = ? AND ${operationalBackupCondition}`,
  [operationalTable.name]:`store_id = ? AND ${operationalBackupCondition}`,
  [rootTable.name]:`store_id = ? AND ${relationalBackupCondition}`,
  [cellTable.name]:`store_id = ? AND ${relationalBackupCondition}`,
  ...Object.fromEntries(Object.values(openArchiveTables).map(({name})=>[name,`store_id = ? AND ${activeArchiveBackupCondition}`])),
  ...Object.fromEntries([openLineExtensions.root,openLineExtensions.nodes].map(({name})=>[name,`store_id = ? AND ${archiveExtensionBackupCondition}`])),
  ...Object.fromEntries(liveTicketTables.map(({name})=>[name,`store_id = ? AND ${nativeTicketBackupCondition}`])),
  ...Object.fromEntries(targetedVisitTables.map(({name})=>[name,`store_id = ? AND ${targetedVisitBackupCondition}`])),
  ...Object.fromEntries(masterTables.map(({name})=>[name,`store_id = ? AND ${masterBackupCondition}`])),
  ...Object.fromEntries(masterIntegrityTables.map(({name})=>[name,`store_id = ? AND ${masterIntegrityBackupCondition}`])),
  [movementAttributeTable.name]:`store_id = ? AND ${movementAttributeBackupCondition}`,
  [movementNodeTable.name]:`store_id = ? AND ${movementAttributeBackupCondition}`,
  ...Object.fromEntries(storeConfigTables.map(({name})=>[name,`store_id = ? AND ${storeConfigBackupCondition}`])),
  [settingNodeTable.name]:`store_id = ? AND ${settingNodeBackupCondition}`,
  ...Object.fromEntries(masterRuleTables.map(({name})=>[name,`store_id = ? AND ${masterRuleBackupCondition}`])),
  ...Object.fromEntries(profileTables.map(({name})=>[name,`store_id = ? AND ${profileBackupCondition}`])),
  ...Object.fromEntries(configRuleTables.map(({name})=>[name,`store_id = ? AND ${configRuleBackupCondition}`])),
  [dailyWorkTable.name]:`store_id = ? AND ${scheduleBackupCondition}`,
  [shiftJournalTable.name]:`store_id = ? AND ${scheduleBackupCondition}`,
  [cashTable.name]:`store_id = ? AND ${operationalBackupCondition}`,
  ...Object.fromEntries(bookingLedgerTables.map(({name})=>[name,`store_id = ? AND ${bookingBackupCondition}`])),
  ...Object.fromEntries(printLedgerTables.map(({name})=>[name,`store_id = ? AND ${printLedgerBackupCondition}`])),
};

export function dailyBackupDay(now, bootstrapDay) {
  const local = new Date(now + 9 * 60 * minute);
  const day = local.toISOString().slice(0,10);
  return day === bootstrapDay || local.getUTCHours() * 60 + local.getUTCMinutes() >= startMinute ? day : null;
}

async function putArchiveObject(bucket,key,path,record) {
  const encrypted = await encryptBackupPart(key,path,record);
  const saved = await bucket.put(path,encrypted,{
    onlyIf:{etagDoesNotMatch:'*'},httpMetadata:{contentType:'application/octet-stream',cacheControl:'no-store'},
  });
  if (saved) return;
  const existing = await bucket.get(path);
  if (!existing) throw new Error('Backup object raced with removal');
  if (existing.size > maxEncryptedBackupPartBytes) throw new Error('Backup object exceeds the size limit');
  const restored = await decryptBackupPart(key,path,new Uint8Array(await existing.arrayBuffer()));
  if (JSON.stringify(restored) !== JSON.stringify(record)) throw new Error('Conflicting encrypted backup object');
}

function claimJob(db,day,now) {
  return resultRow(db,`UPDATE np_backup_jobs SET lease_token = ?, lease_until = ?, last_error = NULL
    WHERE (backup_day,store_id) = (
      SELECT backup_day,store_id FROM np_backup_jobs WHERE phase <> 'complete' AND retry_at <= ? AND lease_until <= ?
        AND (backup_day = ? OR phase <> 'capture')
        AND (phase <> 'capture' OR (
          SELECT COUNT(*) FROM np_backup_jobs
          WHERE phase IN ('snapshot','ledger','publish') OR (phase = 'capture' AND lease_until > ?)
        ) < ?)
      ORDER BY (phase = 'capture'),backup_day,retry_at,store_id LIMIT 1
    ) RETURNING *`,crypto.randomUUID(),now + 4 * minute,now,now,day,now,maximumStagedStores);
}

const jobScope = 'backup_day = ? AND store_id = ? AND lease_token = ?';
const jobArgs = (job) => [job.backup_day,job.store_id,job.lease_token];

async function captureSnapshot(db,job,now) {
  const ownsJob = `EXISTS (SELECT 1 FROM np_backup_jobs WHERE ${jobScope} AND phase = 'capture')`;
  const [day,storeId] = jobArgs(job);
  const stage = Object.entries(sourceScopes).map(([table,scope]) => {
    const hasPosition = table === 'np_state_chunks';
    const columns = backupColumns[table];
    const payload = hasPosition ? 'payload' : `json_array(${columns.join(',')})`;
    return prepared(db,`INSERT INTO np_backup_stage (backup_day,store_id,source_table,ordinal,payload)
      SELECT ?,?,?,${hasPosition ? 'position' : 'NULL'},${payload} FROM ${table}
      WHERE (${scope}) AND ${ownsJob} ORDER BY ${table===printNodeTable.name?'store_id,document_id,node_id':table===movementNodeTable.name?'store_id,movement_id,field_name,node_id':table===settingNodeTable.name?'store_id,section,field_ordinal,node_id':table===cellTable.name?'store_id,section,entity_key,ordinal':table===rootTable.name?'store_id,section,entity_key':columns.slice(0,2).join(',')}`,
    day,storeId,table,storeId,...(table.startsWith('np_closed_ledger_')||table.startsWith('np_inventory_')||table===customerMediaTable||table===operationalKeysTable.name||table===operationalTable.name||table===cashTable.name||table===rootTable.name||table===cellTable.name||table===dailyWorkTable.name||table===shiftJournalTable.name||liveTicketTables.some(row=>row.name===table)||Object.values(openArchiveTables).some(row=>row.name===table)||targetedVisitTables.some(row=>row.name===table)||masterTables.some(row=>row.name===table)||profileTables.some(row=>row.name===table)||masterRuleTables.some(row=>row.name===table)||configRuleTables.some(row=>row.name===table)||masterIntegrityTables.some(row=>row.name===table)||storeConfigTables.some(row=>row.name===table)||table===settingNodeTable.name||bookingLedgerTables.some(row=>row.name===table)||printLedgerTables.some(row=>row.name===table)||archiveExtensionTables.some(row=>row.name===table)?[storeId]:[]),...jobArgs(job));
  });
  await db.batch([
    ...stage,
    prepared(db,`UPDATE np_backup_jobs SET snapshot_revision = (SELECT revision FROM np_stores WHERE id = ?),
      stage_count = (SELECT COUNT(*) FROM np_backup_stage WHERE backup_day = ? AND store_id = ?),
      captured_at = ?, phase = 'snapshot', retry_at = ?, lease_token = NULL, lease_until = 0 WHERE ${jobScope}`,
    storeId,day,storeId,now,now,...jobArgs(job)),
  ]);
}

function snapshotPage(db,job,profile) {
  return readRows(db,`WITH candidates AS (
    SELECT sequence,LENGTH(CAST(payload AS BLOB)) + 128 AS bytes FROM np_backup_stage
    WHERE backup_day = ? AND store_id = ? AND sequence > ? ORDER BY sequence LIMIT ?
  ), sizes AS (
    SELECT sequence,SUM(bytes) OVER(ORDER BY sequence) AS total,ROW_NUMBER() OVER(ORDER BY sequence) AS rank FROM candidates
  )
  SELECT s.sequence,s.source_table,s.ordinal,s.payload,
    s.sequence = (SELECT MAX(sequence) FROM np_backup_stage WHERE backup_day = s.backup_day AND store_id = s.store_id) AS final_row
  FROM sizes JOIN np_backup_stage s ON s.sequence = sizes.sequence
  WHERE sizes.total <= ? OR sizes.rank = 1 ORDER BY s.sequence`,
  job.backup_day,job.store_id,job.stage_cursor,profile.rows,profile.bytes);
}

function ledgerPage(db,job,profile) {
  return readRows(db,`WITH candidates AS (
    SELECT o.revision,COALESCE(LENGTH(CAST(a.payload AS BLOB)),0) + 512 AS bytes FROM np_operations o
    LEFT JOIN np_audit_events a ON a.store_id = o.store_id AND a.revision = o.revision
    WHERE o.store_id = ? AND o.revision > ? AND o.revision <= ? ORDER BY o.revision LIMIT ?
  ), sizes AS (
    SELECT revision,SUM(bytes) OVER(ORDER BY revision) AS total,ROW_NUMBER() OVER(ORDER BY revision) AS rank FROM candidates
  )
  SELECT o.operation_id,o.actor_uid,o.operation,o.fingerprint,o.revision,o.recorded_at,a.payload AS audit,a.operation_id AS audit_operation_id
  FROM sizes JOIN np_operations o ON o.store_id = ? AND o.revision = sizes.revision
  LEFT JOIN np_audit_events a ON a.store_id = o.store_id AND a.revision = o.revision
  WHERE sizes.total <= ? OR sizes.rank = 1 ORDER BY o.revision`,
  job.store_id,job.ledger_cursor,job.snapshot_revision,profile.rows,job.store_id,profile.bytes);
}

async function writePage(db,bucket,key,job,now,profile,holdLease) {
  const {backup_day:day,store_id:storeId,snapshot_revision:revision} = job;
  const snapshot = job.phase === 'snapshot';
  const page = snapshot ? await snapshotPage(db,job,profile) : await ledgerPage(db,job,profile);
  const phase = snapshot ? 'ledger' : 'publish';
  if (!page.length) {
    if (!snapshot && job.ledger_cursor !== revision) throw new Error('Backup ledger revisions are incomplete');
    await resultRow(db,`UPDATE np_backup_jobs SET phase = ?, retry_at = ?, lease_token = NULL, lease_until = 0
      WHERE ${jobScope} RETURNING phase`,phase,now,...jobArgs(job));
    return;
  }
  if (!snapshot && page.some(({revision:actual},index) => actual !== job.ledger_cursor + index + 1)) {
    throw new Error('Backup ledger has an unexpected revision gap');
  }
  if (!snapshot && page.some(({audit,operation_id,audit_operation_id}) => audit !== null && audit_operation_id !== operation_id)) {
    throw new Error('Backup audit has an unexpected operation reference');
  }
  const index = job.part_count + 1;
  const rows = snapshot ? page.map(({source_table,ordinal,payload}) => source_table === 'np_state_chunks'
    ? [source_table,[storeId,ordinal,payload]] : [source_table,JSON.parse(payload)])
    : page.map(({operation_id,actor_uid,operation,fingerprint,revision:rowRevision,recorded_at,audit}) => [
      [storeId,operation_id,actor_uid,operation,fingerprint,rowRevision,recorded_at],audit,
    ]);
  await putArchiveObject(bucket,key,backupPath(day,storeId,`part-${index}`),
    {day,storeId,revision,index,phase:job.phase,rows});
  const cursor = snapshot ? 'stage_cursor' : 'ledger_cursor';
  const end = snapshot ? page.at(-1).sequence : page.at(-1).revision;
  const lastPage = snapshot ? Boolean(page.at(-1).final_row) : end === revision;
  const next = lastPage ? (snapshot && revision === 0 ? 'publish' : phase) : job.phase;
  // Every successful part acks its own CAS-fenced cursor before the next
  // part starts. A later interruption retries exactly the incomplete part.
  const continuing=holdLease&&next===job.phase;
  const updated=await resultRow(db,`UPDATE np_backup_jobs SET ${cursor} = ?, part_count = ?, phase = ?, retry_at = ?,
    lease_token=CASE WHEN ? THEN lease_token ELSE NULL END,
    lease_until=CASE WHEN ? THEN lease_until ELSE 0 END
    WHERE ${jobScope} RETURNING *`,end,index,next,now,Number(continuing),Number(continuing),...jobArgs(job));
  return continuing?updated:null;
}

async function publishBackup(db,bucket,key,job,now) {
  const {backup_day:day,store_id:storeId,snapshot_revision:revision,captured_at:capturedAt,part_count:partCount,stage_count:stageCount} = job;
  if (!Number.isSafeInteger(revision) || job.ledger_cursor !== revision || !partCount || !stageCount) {
    throw new Error('Backup is incomplete');
  }
  await putArchiveObject(bucket,key,backupPath(day,storeId,'manifest'),{day,storeId,revision,capturedAt,partCount,stageCount});
  await db.batch([
    prepared(db,`DELETE FROM np_backup_stage WHERE backup_day = ? AND store_id = ?
      AND EXISTS (SELECT 1 FROM np_backup_jobs WHERE ${jobScope})`,day,storeId,...jobArgs(job)),
    prepared(db,`UPDATE np_backup_jobs SET phase = 'complete', completed_at = ?, lease_token = NULL, lease_until = 0
      WHERE ${jobScope}`,now,...jobArgs(job)),
  ]);
}

async function publishDay(db,bucket,key,day,marker) {
  const totals = await resultRow(db,`SELECT COUNT(*) AS total,
    COALESCE(SUM(CASE WHEN phase = 'complete' THEN 1 ELSE 0 END),0) AS complete
    FROM np_backup_jobs WHERE backup_day = ?`,day);
  if (totals.complete === totals.total) {
    await putArchiveObject(bucket,key,marker,{day,storeCount:totals.complete});
  }
}

export async function runDailyBackup(env,{now=Date.now()}={}) {
  const bucket = env.NP_POS_BACKUPS;
  const day = dailyBackupDay(now,env.NP_POS_BACKUP_BOOTSTRAP_DAY);
  if (!day || env.NP_POS_BACKUP_RUN !== '1' || !bucket || !env.NP_POS_BACKUP_KEY) return;
  const marker = `${backupPrefix}/${day}/complete.npb`;
  if (await bucket.head(marker)) return;
  const key = await importBackupKey(env.NP_POS_BACKUP_KEY);
  const db = env.DB.withSession?.('first-primary') ?? env.DB;
  await prepared(db,`INSERT INTO np_backup_jobs (backup_day,store_id)
    SELECT ?,id FROM np_stores WHERE 1 ON CONFLICT DO NOTHING`,day).all();
  let job = await claimJob(db,day,now);
  if (!job) {
    await publishDay(db,bucket,key,day,marker);
    return;
  }
  try {
    if (job.phase === 'capture') await captureSnapshot(db,job,now);
    else if (job.phase === 'publish') await publishBackup(db,bucket,key,job,now);
    else {
      const profile=await backupPageProfile(db,job);
      for (let index=0;index<profile.pagesPerInvocation;index++) {
        const next=await writePage(db,bucket,key,job,now,profile,index+1<profile.pagesPerInvocation);
        if(!next)break;
        job=next;
      }
    }
  } catch (error) {
    await resultRow(db,`UPDATE np_backup_jobs SET retry_at = ?, last_error = ?, lease_token = NULL, lease_until = 0
      WHERE ${jobScope} RETURNING phase`,now + 5 * minute,job.phase,...jobArgs(job));
    throw error;
  }
}
