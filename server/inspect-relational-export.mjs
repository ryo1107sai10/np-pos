import {bookingSqliteRows,bookingLedgerTables} from './booking-ledger.mjs';
import {archiveExtensionTables} from './archive-line-extensions.mjs';
import {createReadStream,readFileSync} from 'node:fs';
import {writeFile} from 'node:fs/promises';
import {createInterface} from 'node:readline';
import {DatabaseSync} from 'node:sqlite';
import {pathToFileURL} from 'node:url';
import {relationalExportTables} from './relational-export.mjs';
import {decodeStoreSections,normalizedHistorySqliteRows} from './state-storage.mjs';
import {inventoryLedgerSqliteRows,validateRestoredInventoryLedger} from './inventory-ledger.mjs';
import {printSqliteRows} from './print-ledger.mjs';
import {customerMediaSqliteRows} from './customer-media.mjs';
import {typedSqliteRows,cashTable,validateOperationalKeys} from './operational-ledger.mjs';
import {relationalSqliteRows} from './operational-relations.mjs';
import {scheduleSqliteRows} from './work-schedule.mjs';
import {nativeTicketSqliteRows} from './live-ticket-ledger.mjs';
import {masterSqliteRows} from './master-catalog.mjs';
import {profileSqliteRows} from './customer-profiles.mjs';
import {configRuleSqliteRows} from './config-rule-ledger.mjs';
import {storeConfigSqliteRows} from './store-config-ledger.mjs';
import {validateActiveArchiveRestore} from './active-ticket-scope.mjs';
import {validateTargetedVisitRestore} from './targeted-visit-scope.mjs';

const schema=readFileSync(new URL('./schema.sql',import.meta.url),'utf8');
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const natural=v=>Number.isSafeInteger(v)&&v>=0;
const check=(value)=>{if(!value)throw new Error('Incomplete or invalid NP POS business export');};
// Read-only recovery/inspection of a business archive into an isolated
// temporary database. This is not account recovery and never connects to a
// live store. The footer, row counts, FKs and canonical state are checked.
export async function inspectRelationalExport(filename){
 const sqlite=new DatabaseSync(':memory:');let manifest=null,footer=null,total=0,tableIndex=0;const counts={},inserts=new Map();
 const stream=createInterface({input:createReadStream(filename,{encoding:'utf8'}),crlfDelay:Infinity});
 try{
  sqlite.exec(schema);sqlite.exec('BEGIN; PRAGMA defer_foreign_keys=ON;');
  for await(const line of stream){
   check(line.length>0&&line.length<=2000000&&!footer);
   const row=JSON.parse(line);
   if(!manifest){
    check(row.type==='manifest'&&row.format==='np-pos-relational-export-v1'&&typeof row.storeId==='string'&&typeof row.storeName==='string'&&natural(row.revision)&&row.revision>0&&Array.isArray(row.tables));
    const prior=relationalExportTables.filter(t=>![...archiveExtensionTables,...bookingLedgerTables].some(x=>x.name===t.table));
    const specs=row.tables.length===relationalExportTables.length?relationalExportTables:prior;
    check(row.tables.length===specs.length&&row.tables.every((t,i)=>same({table:t.table,columns:t.columns},specs[i])&&natural(t.count)));
    manifest=row;
    sqlite.prepare('INSERT INTO np_stores(id,name,owner_uid,revision,created_at) VALUES(?,?,?,?,?)').run(row.storeId,row.storeName,'offline-export-inspector',row.revision,0);
    for(const t of row.tables)counts[t.table]=0;
    continue;
   }
   if(row.type==='complete'){footer=row;continue;}
   check(row.type==='row');
   while(tableIndex<manifest.tables.length&&counts[manifest.tables[tableIndex].table]===manifest.tables[tableIndex].count)tableIndex++;
   const spec=manifest.tables[tableIndex];
   check(spec&&row.table===spec.table&&Array.isArray(row.values)&&row.values.length===spec.columns.length&&row.values[0]===manifest.storeId&&row.values.every(v=>v===null||typeof v==='string'||Number.isSafeInteger(v)));
   if(!inserts.has(spec.table))inserts.set(spec.table,sqlite.prepare(`INSERT INTO ${spec.table}(${spec.columns.join(',')}) VALUES(${spec.columns.map(()=>'?').join(',')})`));
   inserts.get(spec.table).run(...row.values);counts[spec.table]++;total++;
  }
  check(manifest&&footer&&footer.revision===manifest.revision&&footer.rows===total&&same(footer.counts,counts)&&manifest.tables.every(t=>counts[t.table]===t.count));
  check(sqlite.prepare('PRAGMA foreign_key_check').all().length===0);sqlite.exec('COMMIT');
  const id=manifest.storeId,chunks=sqlite.prepare('SELECT position,payload FROM np_state_chunks WHERE store_id=? ORDER BY position').all(id),sections=sqlite.prepare('SELECT section,position,payload FROM np_state_sections WHERE store_id=? ORDER BY section,position').all(id),ledger=sqlite.prepare('SELECT * FROM np_closed_ledger_projection WHERE store_id=?').get(id);
  check(['NP-POS-SECTIONS-VI\n','NP-POS-SECTIONS-VJ\n'].some(prefix=>chunks[0]?.payload?.startsWith(prefix))&&ledger);
  check(sqlite.prepare('SELECT COUNT(*) n FROM np_operations WHERE store_id=?').get(id).n===manifest.revision);
  const {state,storage}=decodeStoreSections(chunks,sections,manifest.revision,{historyRows:normalizedHistorySqliteRows(sqlite,id),mediaRows:customerMediaSqliteRows(sqlite,id),
   inventoryRows:inventoryLedgerSqliteRows(sqlite,id),operationalRows:relationalSqliteRows(sqlite,id),cashRows:typedSqliteRows(sqlite,id,cashTable),
   scheduleRows:scheduleSqliteRows(sqlite,id),ticketRows:nativeTicketSqliteRows(sqlite,id),masterRows:masterSqliteRows(sqlite,id),profileRows:profileSqliteRows(sqlite,id),
   configRuleRows:configRuleSqliteRows(sqlite,id),storeConfigRows:storeConfigSqliteRows(sqlite,id),bookingRows:bookingSqliteRows(sqlite,id),printRows:printSqliteRows(sqlite,id),
   ledgerSourceRevision:ledger.source_revision,ledgerFormat:ledger.format_version,ledgerOmittedDays:ledger.omitted_days,allowLargeRestore:true});
  validateOperationalKeys(sqlite,id,state);validateRestoredInventoryLedger(sqlite,id,state,storage,manifest.revision);
  validateActiveArchiveRestore(sqlite,id,state,storage);validateTargetedVisitRestore(sqlite,id,state,storage);
  return {manifest,state,storage,rows:total,logicalBytes:storage.totalBytes};
 }finally{stream.close();sqlite.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const input=process.argv[2],output=process.argv[3];
 if(!input){process.stderr.write('Usage: node server/inspect-relational-export.mjs INPUT.ndjson [OUTPUT.json]\n');process.exitCode=2;}
 else try{
  const result=await inspectRelationalExport(input);
  if(output)await writeFile(output,JSON.stringify(result.state),{encoding:'utf8',flag:'wx'});
  process.stdout.write(JSON.stringify({verified:true,revision:result.manifest.revision,rows:result.rows,logicalBytes:result.logicalBytes,output:output??null})+'\n');
 }catch(error){process.stderr.write('Business export verification failed: '+error.message+'\n');process.exitCode=1;}
}
