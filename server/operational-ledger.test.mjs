import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {databaseAdapter} from './restore-drill.mjs';
import {apply,businessDate,createDemo,quote,summary} from '../docs/engine.mjs';
import {applyCommand,compactClosedHistory,compactCustomerMedia,compactStateEntities,compactInventoryLedger,compactOperationalLedger,compactOperationalRelations,compactAttendanceLedger,compactWorkSchedule,compactNativeTickets,compactActiveTicketScope,readOperationalRecords,readScopedStaffPayrollMonth,inspectClosedHistory,createStore,migrateState,readState,listStores,inviteMember,readScopedCastPayrollMonth} from './database.mjs';
import {runDailyBackup} from './daily-backup.mjs';
import {restoreArchives} from './restore-backup.mjs';
import {backupPrefix} from './backup-format.mjs';
import {operationalTable,cashTable,typedSqliteRows} from './operational-ledger.mjs';
import {relationalSqliteRows,rootTable,cellTable} from './operational-relations.mjs';
import {maxOperationalNormalizedStoreBytes} from './state-storage.mjs';
const schema=readFileSync(new URL('./schema.sql',import.meta.url),'utf8');
const owner={uid:'v7-owner',email:'owner@example.test'},manager={uid:'v7-manager',email:'manager@example.test'};
const actor={id:owner.uid,label:owner.email,role:'admin'};
const args=(r,command)=>({operationId:crypto.randomUUID(),expectedRevision:r.revision,historyRevision:r.historyRevision,liveScope:true,command});
async function fixture(t){
 const sqlite=new DatabaseSync(':memory:');t.after(()=>sqlite.close());sqlite.exec(schema);
 const db=databaseAdapter(sqlite),id=(await createStore(db,owner,'隔離業務台帳')).store.id;
 let at=Date.now()-3*86400000,state=createDemo('closed',at);const step=c=>state=apply(state,c,at,actor);
 const oldDate=businessDate(at);step({type:'saveCustomer',customer:{name:'合成顧客'}});
 for(let i=0;i<2;i++){
  at=Date.now()-(3-i)*86400000;
  const date=businessDate(at);
  step({type:'open',date,openingCash:10000});
  step({type:'recordCashMovement',kind:'expense',category:'supplies',amount:500+i*100,reason:'合成経費'});
  step({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});const ticketId=state.tickets.at(-1).id;
  step({type:'order',ticketId,items:[{menuId:'castDrink',quantity:1,castIds:['cast1']}]});
  step({type:'deposit',ticketId,method:'cash',amount:1000});
  step({type:'settle',ticketId,payments:[{method:'cash',amount:quote(state,ticketId).remaining}]});step({type:'depart',ticketId});
  step({type:'close',actualCash:summary(state).expectedCash});
 }
 const month=oldDate.slice(0,7);
 step({type:'saveManagedAttendance',castId:'cast1',date:oldDate,classification:'worked',clockInAt:Date.parse(oldDate+'T18:00:00+09:00'),clockOutAt:Date.parse(oldDate+'T20:00:00+09:00'),breaks:[],reason:'合成キャスト勤務'});
 step({type:'savePayrollRate',castId:'cast1',effectiveDate:month+'-01',hourlyRate:2000});
 step({type:'savePayrollDraft',castId:'cast1',month,work:[{date:oldDate,minutes:120}],allowances:[],deductions:[],manualAdvance:0});
 step({type:'saveStaffPerson',name:'合成内勤',role:'staff',enabled:true});const personId=state.staffLabor.people.at(-1).id;
 step({type:'saveStaffRate',personId,effectiveDate:oldDate,hourlyRate:1500});
 step({type:'saveStaffAttendance',personId,date:oldDate,clockInAt:Date.parse(oldDate+'T18:00:00+09:00'),clockOutAt:Date.parse(oldDate+'T20:00:00+09:00'),breakMinutes:0,reason:'合成勤務'});
 step({type:'saveStaffPayrollDraft',personId,month,allowances:[],deductions:[]});
 let r=await migrateState(db,owner,id,{operationId:crypto.randomUUID(),snapshot:state});
 for(const compact of [compactClosedHistory,compactCustomerMedia,compactStateEntities,compactInventoryLedger])
  r=await compact(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:r.revision,reason:'隔離型式移行'});
 await inviteMember(db,owner,id,manager.email,'admin');await listStores(db,manager);
 return {sqlite,db,id,r,oldDate,month,personId};
}
test('V6 to V7 owner-only migration preserves exact live receipt, tender, cash, labor and payroll state',async t=>{
 const {sqlite,db,id,r}=await fixture(t);
 const before=await readState(db,owner,id),check=await inspectClosedHistory(db,owner,id);
 assert.equal(check.typedEligible,true);assert.ok(check.typedPreviewRows>0);
 const input={operationId:crypto.randomUUID(),expectedRevision:before.revision,reason:'型付き個別台帳へ移行'};
 await assert.rejects(compactOperationalLedger(db,manager,id,input),{code:'forbidden'});
 const next=await compactOperationalLedger(db,owner,id,input);
 assert.equal(next.storage.typedNormalized,true);assert.equal(next.storage.maxBytes,maxOperationalNormalizedStoreBytes);assert.ok(next.liveScope.omittedFields.includes('cashMovements.history'));
 assert.equal(next.state.cashMovements.length,1);assert.equal(next.storage.cashCount,2);
 const after=await readState(db,owner,id);assert.deepEqual(after.state,before.state);assert.equal(after.storage.bytes,before.storage.bytes);
 assert.equal((await compactOperationalLedger(db,owner,id,input)).revision,next.revision);
 const kinds=sqlite.prepare('SELECT record_kind,COUNT(*) AS n FROM np_operational_records WHERE store_id=? GROUP BY record_kind').all(id);
 for(const kind of ['ticket','line','payment','deposit','payroll:records','cast-attendance','staffLabor:attendance','staffPayroll:records'])assert.ok(kinds.some(row=>row.record_kind===kind),kind);
 assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM np_state_sections WHERE store_id=? AND section IN ('tickets','cashMovements')").get(id).n,0);
 const journal=sqlite.prepare('SELECT * FROM np_cash_journal WHERE store_id=? ORDER BY position').all(id);
 assert.deepEqual(journal.map(row=>JSON.parse(row.payload)),before.state.cashMovements);
 assert.match(sqlite.prepare('SELECT payload FROM np_state_chunks WHERE store_id=? AND position=0').get(id).payload,/^NP-POS-SECTIONS-V7\n/);
});

test('V7 scoped cash and receipts preserve old records, correct one archived day and freeze typed payroll',async t=>{
 const {sqlite,db,id,r:base,oldDate,month,personId}=await fixture(t);
 let r=await compactOperationalLedger(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:base.revision,reason:'V7隔離試験'});
 const before=await readState(db,owner,id),old=before.state.cashMovements[0],oldRows=sqlite.prepare('SELECT * FROM np_cash_journal WHERE store_id=? ORDER BY position').all(id);
 const send=async command=>{r=await applyCommand(db,owner,id,args(r,command));assert.ok(r.liveScope);assert.ok(r.liveScope.omittedFields.includes('cashMovements.history'));assert.ok(r.state.cashMovements.every(row=>row.date===r.state.day.date));};
 await send({type:'open',date:businessDate(),openingCash:20000});assert.deepEqual(r.state.cashMovements,[]);
 await send({type:'recordCashMovement',kind:'expense',category:'supplies',amount:300,reason:'本日備品'});
 const currentId=r.state.cashMovements[0].id;
 await send({type:'editCashMovement',movementId:currentId,kind:'expense',category:'supplies',amount:350,reason:'本日訂正',correctionReason:'領収書確認'});
 await send({type:'editArchivedCashMovement',archiveDate:oldDate,movementId:old.id,kind:'expense',category:'supplies',amount:800,reason:'過去経費訂正',correctionReason:'領収書再確認'});
 assert.equal(r.state.cashMovements[0].amount,350);
 const full=await readState(db,owner,id);
 assert.equal(full.state.cashMovements.find(row=>row.id===old.id).amount,800);assert.equal(full.state.closedDays.find(row=>row.date===oldDate).cashMovements[0].amount,800);
 assert.deepEqual(sqlite.prepare('SELECT * FROM np_cash_journal WHERE store_id=? AND position=1').get(id),oldRows[1]);
 await send({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});const ticketId=r.state.tickets[0].id;
 await send({type:'order',ticketId,items:[{menuId:'highball',quantity:2,castIds:[]}]});
 await send({type:'settle',ticketId,payments:[{method:'cash',amount:quote(r.state,ticketId).remaining}]});await send({type:'depart',ticketId});
 await send({type:'close',actualCash:r.liveScope.todayReport.expectedCash});
 const preview=await readScopedCastPayrollMonth(db,owner,id,{month,castId:'cast1'});
 assert.equal(preview.status,'draft');assert.ok(preview.pay.rawCommission>0);
 await send({type:'finalizePayroll',month,castId:'cast1',expectedNet:preview.pay.net,expectedPayrollRevision:r.revision});
 await send({type:'finalizeStaffPayroll',personId,month,expectedNet:3000});
 const final=await readState(db,owner,id);
 assert.equal(final.state.payroll.records.find(row=>row.month===month&&row.castId==='cast1').status,'final');
 assert.equal(final.state.staffPayroll.records.find(row=>row.month===month&&row.personId===personId).snapshot.net,3000);
 assert.equal(final.storage.cashCount,3);
 // Independently encrypted daily snapshot/restore. The typed canonical tables
 // are included in the archive; no reliance on the live SQLite database.
 const objects=new Map(),bucket={async head(key){return objects.has(key)?{}:null;},async put(key,value){if(objects.has(key))return null;objects.set(key,Uint8Array.from(value));return {};},async get(key){return objects.has(key)?{arrayBuffer:async()=>objects.get(key).slice().buffer}:null;}};
 const secret='53'.repeat(32),day='2026-12-01',start=Date.parse(day+'T06:15:00+09:00'),marker=`${backupPrefix}/${day}/complete.npb`;
 for(let i=0;i<160&&!objects.has(marker);i++)await runDailyBackup({DB:db,NP_POS_BACKUPS:bucket,NP_POS_BACKUP_KEY:secret,NP_POS_BACKUP_RUN:'1'},{now:start+i*60000});
 assert.ok(objects.has(marker));
 const restored=new DatabaseSync(':memory:');t.after(()=>restored.close());
 await restoreArchives(restored,secret,day,[id],key=>objects.get(key));
 assert.deepEqual((await readState(databaseAdapter(restored),owner,id)).state,final.state);
 for(const table of [operationalTable,cashTable])assert.deepEqual(typedSqliteRows(restored,id,table),typedSqliteRows(sqlite,id,table));
});

test('V7 blocks incomplete historical cash and typed record discrepancies, without committing any loss',async t=>{
 const {sqlite,db,id,r:base}=await fixture(t);
 const r=await compactOperationalLedger(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:base.revision,reason:'欠損検証'});
 // Typed values and the exact compatibility record are verified together.
 const tender=sqlite.prepare("SELECT section,position,amount_yen FROM np_operational_records WHERE store_id=? AND record_kind='payment' LIMIT 1").get(id);
 sqlite.prepare('UPDATE np_operational_records SET amount_yen=amount_yen+1 WHERE store_id=? AND section=? AND position=?').run(id,tender.section,tender.position);
 await assert.rejects(readState(db,owner,id),{code:'operational-ledger-incomplete'});
 sqlite.prepare('UPDATE np_operational_records SET amount_yen=? WHERE store_id=? AND section=? AND position=?').run(tender.amount_yen,id,tender.section,tender.position);
 sqlite.prepare('DELETE FROM np_cash_journal WHERE store_id=? AND position=0').run(id);
 await assert.rejects(applyCommand(db,owner,id,args(r,{type:'open',date:businessDate(),openingCash:10000})),{code:'operational-ledger-incomplete'});
 assert.equal(sqlite.prepare('SELECT revision FROM np_stores WHERE id=?').get(id).revision,r.revision);
});

test('V7 to V8 relational migration reconstructs exact business data and independent backup',async t=>{
 const {sqlite,db,id,r:base,oldDate,month,personId}=await fixture(t);
 let r=await compactOperationalLedger(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:base.revision,reason:'V7'});
 const before=await readState(db,owner,id);
 const check=await inspectClosedHistory(db,owner,id);assert.equal(check.relationsEligible,true);
 const cmd={operationId:crypto.randomUUID(),expectedRevision:r.revision,reason:'V8関連項目移行'};
 await assert.rejects(compactOperationalRelations(db,manager,id,cmd),{code:'forbidden'});
 r=await compactOperationalRelations(db,owner,id,cmd);
 assert.equal(r.storage.relationalNormalized,true);
 assert.equal((await compactOperationalRelations(db,owner,id,cmd)).revision,r.revision);
 const full=await readState(db,owner,id);assert.deepEqual(full.state,before.state);assert.equal(full.storage.bytes,before.storage.bytes);
 assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM np_operational_records WHERE store_id=?').get(id).n,0);
 assert.ok(sqlite.prepare("SELECT COUNT(*) n FROM np_operation_entities WHERE store_id=? AND record_kind='ticket:tableIds'").get(id).n>0);
 assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM np_state_sections WHERE store_id=? AND section IN ('payroll','staffPayroll','staffLabor')").get(id).n,0);
 const count=sqlite.prepare('SELECT COUNT(*) n FROM np_operation_cells WHERE store_id=?').get(id).n;assert.equal(count,r.storage.relationCellCount);assert.ok(count>100);
 const ticket=before.state.tickets[0];
 const payment=await readOperationalRecords(db,owner,id,{kind:'payment',parent:ticket.id,revision:r.revision});
 assert.equal(payment.rows.length,ticket.payments.length);assert.deepEqual(payment.rows.map(row=>JSON.parse(row.record.at(-1))),ticket.payments);
 const cast=await readOperationalRecords(db,owner,id,{kind:'cast-attendance',person:'cast1',start:oldDate,end:oldDate,revision:r.revision});
 assert.ok(cast.rows.length>0);
 const staffPreview=await readScopedStaffPayrollMonth(db,owner,id,{personId,month});assert.equal(staffPreview.status,'draft');assert.equal(staffPreview.pay.net,3000);
 const staff=await readOperationalRecords(db,owner,id,{kind:'staffPayroll:records',person:personId,start:month+'-01',end:month+'-28',revision:r.revision});
 assert.equal(staff.rows.length,1);
 await assert.rejects(readOperationalRecords(db,owner,id,{kind:'payment',parent:ticket.id,revision:r.revision-1}),{code:'operational-query-stale'});
 const other=await createStore(db,manager,'別店舗');await assert.rejects(readOperationalRecords(db,owner,other.store.id,{kind:'payment',parent:ticket.id,revision:r.revision}),);
 const send=async command=>{r=await applyCommand(db,owner,id,args(r,command));assert.ok(r.storage.relationalNormalized);};
 await send({type:'open',date:businessDate(),openingCash:10000});
 await send({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});const ticketId=r.state.tickets[0].id;
 await send({type:'order',ticketId,items:[{menuId:'highball',quantity:2,castIds:[]}]});
 await send({type:'deposit',ticketId,amount:500,method:'cash'});
 await send({type:'settle',ticketId,payments:[{method:'cash',amount:quote(r.state,ticketId).remaining}]});
 await send({type:'depart',ticketId});await send({type:'close',actualCash:r.liveScope.todayReport.expectedCash});
 const preview=await readScopedCastPayrollMonth(db,owner,id,{month,castId:'cast1'});
 await send({type:'finalizePayroll',month,castId:'cast1',expectedNet:preview.pay.net,expectedPayrollRevision:r.revision});
 await send({type:'finalizeStaffPayroll',personId,month,expectedNet:3000});
 const end=await readState(db,owner,id);
 assert.equal(end.state.staffPayroll.records.find(row=>row.personId===personId).snapshot.net,3000);
 const objects=new Map(),bucket={async head(key){return objects.has(key)?{}:null;},async put(key,value){if(objects.has(key))return null;objects.set(key,Uint8Array.from(value));return {};},async get(key){return objects.has(key)?{arrayBuffer:async()=>objects.get(key).slice().buffer}:null;}};
 const secret='93'.repeat(32),day='2026-12-01',start=Date.parse(day+'T06:15:00+09:00'),marker=`${backupPrefix}/${day}/complete.npb`;
 for(let i=0;i<180&&!objects.has(marker);i++)await runDailyBackup({DB:db,NP_POS_BACKUPS:bucket,NP_POS_BACKUP_KEY:secret,NP_POS_BACKUP_RUN:'1'},{now:start+i*60000});
 assert.ok(objects.has(marker));
 const restored=new DatabaseSync(':memory:');t.after(()=>restored.close());
 await restoreArchives(restored,secret,day,[id],key=>objects.get(key));
 assert.deepEqual((await readState(databaseAdapter(restored),owner,id)).state,end.state);
 assert.deepEqual(relationalSqliteRows(restored,id),relationalSqliteRows(sqlite,id));
});

test('V8 missing relational field or invalid index fails closed before writes',async t=>{
 const {sqlite,db,id,r:base}=await fixture(t);
 let r=await compactOperationalLedger(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:base.revision,reason:'V7'});
 r=await compactOperationalRelations(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:r.revision,reason:'V8'});
 const tender=sqlite.prepare("SELECT section,entity_key,amount_yen FROM np_operation_entities WHERE store_id=? AND record_kind='payment' LIMIT 1").get(id);
 sqlite.prepare('UPDATE np_operation_entities SET amount_yen=amount_yen+1 WHERE store_id=? AND section=? AND entity_key=?').run(id,tender.section,tender.entity_key);
 await assert.rejects(readState(db,owner,id),{code:'operational-ledger-incomplete'});
 sqlite.prepare('UPDATE np_operation_entities SET amount_yen=? WHERE store_id=? AND section=? AND entity_key=?').run(tender.amount_yen,id,tender.section,tender.entity_key);
 const row=sqlite.prepare('SELECT MAX(ordinal) AS ordinal FROM np_operation_cells WHERE store_id=? AND section=? AND entity_key=?').get(id,tender.section,tender.entity_key);
 sqlite.prepare('DELETE FROM np_operation_cells WHERE store_id=? AND section=? AND entity_key=? AND ordinal=?').run(id,tender.section,tender.entity_key,row.ordinal);
 await assert.rejects(applyCommand(db,owner,id,args(r,{type:'open',date:businessDate(),openingCash:10000})),{code:'operational-relations-incomplete'});
 assert.equal(sqlite.prepare('SELECT revision FROM np_stores WHERE id=?').get(id).revision,r.revision);
});

test('V8 to V9 exact attendance migration, owner-only and audited target edits',async t=>{
 const {sqlite,db,id,r:base,oldDate,month,personId}=await fixture(t);
 let r=await compactOperationalLedger(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:base.revision,reason:'V7'});
 r=await compactOperationalRelations(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:r.revision,reason:'V8'});
 const before=await readState(db,owner,id),check=await inspectClosedHistory(db,owner,id);assert.equal(check.attendanceEligible,true);
 const request={operationId:crypto.randomUUID(),expectedRevision:r.revision,reason:'勤怠履歴分離'};
 await assert.rejects(compactAttendanceLedger(db,manager,id,request),{code:'forbidden'});
 r=await compactAttendanceLedger(db,owner,id,request);
 assert.equal(r.storage.attendanceNormalized,true);assert.equal(r.storage.attendanceCount,2);
 assert.equal((await compactAttendanceLedger(db,owner,id,request)).revision,r.revision);
 assert.deepEqual((await readState(db,owner,id)).state,before.state);
 const start=Date.parse(oldDate+'T18:00:00+09:00'),end=Date.parse(oldDate+'T21:00:00+09:00');
 const staffId=before.state.staffLabor.attendance[0].id,castId=before.state.castAttendance[0].id;
 const send=async command=>{r=await applyCommand(db,owner,id,args(r,command));assert.ok(r.storage.attendanceNormalized);};
 await send({type:'saveStaffAttendance',attendanceId:staffId,personId,date:oldDate,clockInAt:start,clockOutAt:end,breakMinutes:0,reason:'勤怠の訂正'});
 await send({type:'saveManagedAttendance',attendanceId:castId,castId:'cast1',date:oldDate,classification:'worked',clockInAt:start,clockOutAt:end,breaks:[],reason:'勤務時間の訂正'});
 const final=await readState(db,owner,id);assert.equal(final.state.staffLabor.attendance[0].minutes,180);assert.equal(final.state.castAttendance[0].minutes,180);
 assert.equal((await readScopedStaffPayrollMonth(db,owner,id,{personId,month})).pay.net,4500);
 assert.match(sqlite.prepare('SELECT payload FROM np_state_chunks WHERE store_id=? AND position=0').get(id).payload,/^NP-POS-SECTIONS-V9\n/);
 const objects=new Map(),bucket={async head(key){return objects.has(key)?{}:null;},async put(key,value){if(objects.has(key))return null;objects.set(key,Uint8Array.from(value));return {};},async get(key){return objects.has(key)?{arrayBuffer:async()=>objects.get(key).slice().buffer}:null;}};
 const secret='d2'.repeat(32),day='2026-12-01',startAt=Date.parse(day+'T06:15:00+09:00'),marker=`${backupPrefix}/${day}/complete.npb`;
 for(let i=0;i<180&&!objects.has(marker);i++)await runDailyBackup({DB:db,NP_POS_BACKUPS:bucket,NP_POS_BACKUP_KEY:secret,NP_POS_BACKUP_RUN:'1'},{now:startAt+i*60000});
 assert.ok(objects.has(marker));const restored=new DatabaseSync(':memory:');t.after(()=>restored.close());
 await restoreArchives(restored,secret,day,[id],key=>objects.get(key));assert.deepEqual((await readState(databaseAdapter(restored),owner,id)).state,final.state);
});

test('V9 index migration repopulates existing V8 sections and maintains counters atomically',t=>{
 const sqlite=new DatabaseSync(':memory:');t.after(()=>sqlite.close());
 const marker='-- The V9 marker keeps the V8 canonical related-field records.';
 const cut=schema.indexOf(marker);assert.ok(cut>0);sqlite.exec(schema.slice(0,cut));
 sqlite.prepare('INSERT INTO np_stores(id,name,owner_uid,created_at) VALUES(?,?,?,?)').run('old-v8','旧店舗','owner',1);
 const insert=sqlite.prepare(`INSERT INTO np_operation_entities(store_id,section,entity_key,position,record_kind,envelope,cell_count,logical_bytes)
 VALUES('old-v8','castAttendance',?,?,'cast-attendance',0,?,?)`);
 insert.run('id:a',0,3,25);insert.run('id:b',1,5,40);
 sqlite.exec(readFileSync(new URL('./migrations/20261207-attendance-scope-v9.sql',import.meta.url),'utf8'));
 const read=()=>sqlite.prepare('SELECT record_count,cell_count,logical_bytes FROM np_operation_sections WHERE store_id=? AND section=?').get('old-v8','castAttendance');
 assert.deepEqual({...read()},{record_count:2,cell_count:8,logical_bytes:65});
 sqlite.prepare("UPDATE np_operation_entities SET logical_bytes=50,cell_count=6 WHERE store_id='old-v8' AND entity_key='id:b'").run();
 assert.deepEqual({...read()},{record_count:2,cell_count:9,logical_bytes:75});
 sqlite.prepare("DELETE FROM np_operation_entities WHERE store_id='old-v8' AND entity_key='id:a'").run();
 assert.deepEqual({...read()},{record_count:1,cell_count:6,logical_bytes:50});
 sqlite.exec(readFileSync(new URL('./migrations/20261207-attendance-scope-v9.sql',import.meta.url),'utf8'));
 assert.deepEqual({...read()},{record_count:1,cell_count:6,logical_bytes:50});
});

test('V10 native daily and shift tables preserve exact V9 state, direct lookup, writes and encrypted restore',async t=>{
 const {sqlite,db,id,r:base,oldDate,month}=await fixture(t);
 let r=base;
 for(const compact of [compactOperationalLedger,compactOperationalRelations,compactAttendanceLedger])
  r=await compact(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:r.revision,reason:'V10準備'});
 r=await applyCommand(db,owner,id,{...args(r,{type:'saveShift',castId:'cast1',date:oldDate,startMinute:1080,endMinute:1560,status:'confirmed',note:'夜間勤務'}),liveScope:false});
 let before=await readState(db,owner,id);
 assert.equal((await inspectClosedHistory(db,owner,id)).scheduleEligible,true);
 const input={operationId:crypto.randomUUID(),expectedRevision:before.revision,reason:'V10個別保存'};
 await assert.rejects(compactWorkSchedule(db,manager,id,input),{code:'forbidden'});
 r=await compactWorkSchedule(db,owner,id,input);
 assert.equal(r.storage.scheduleNormalized,true);assert.equal(r.storage.maxBytes,976*1024*1024);
 assert.deepEqual((await readState(db,owner,id)).state,before.state);
 assert.equal((await compactWorkSchedule(db,owner,id,input)).revision,r.revision);
 assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM np_operation_entities WHERE store_id=? AND section IN ('attendances','shifts')").get(id).n,0);
 const shift=before.state.shifts[0];
 const q={kind:'shift',person:'cast1',start:oldDate,end:oldDate,revision:r.revision};
 const result=await readOperationalRecords(db,owner,id,q);
 assert.deepEqual(JSON.parse(result.rows[0].record.at(-1)),shift);
 const send=async command=>{r=await applyCommand(db,owner,id,args(r,command));assert.equal(r.storage.scheduleNormalized,true);};
 await send({type:'saveShift',shiftId:shift.id,castId:'cast1',date:oldDate,startMinute:1140,endMinute:1560,status:'confirmed',note:'更新'});
 await assert.rejects(readOperationalRecords(db,owner,id,q),{code:'revision-conflict'});
 await assert.rejects(applyCommand(db,owner,id,args(r,{type:'saveShift',castId:'cast1',date:oldDate,startMinute:1200,endMinute:1380,status:'confirmed',note:''})),/重な/);
 await send({type:'removeShift',shiftId:shift.id});
 await send({type:'saveShift',castId:'cast1',date:oldDate,startMinute:1200,endMinute:1380,status:'confirmed',note:'再登録'});
 assert.equal(sqlite.prepare('SELECT ordinal FROM np_shift_journal WHERE store_id=?').get(id).ordinal,1);
 const final=await readState(db,owner,id);
 assert.equal(final.state.shifts[0].note,'再登録');
 const daily=await readOperationalRecords(db,owner,id,{kind:'cast-daily-attendance',person:'cast1',start:oldDate,end:oldDate,revision:r.revision});
 assert.deepEqual(JSON.parse(daily.rows[0].record.at(-1)),final.state.attendances[0]);
 const objects=new Map(),bucket={async head(key){return objects.has(key)?{}:null;},async put(key,value){if(objects.has(key))return null;objects.set(key,Uint8Array.from(value));return {};},async get(key){return objects.has(key)?{arrayBuffer:async()=>objects.get(key).slice().buffer}:null;}};
 const secret='d3'.repeat(32),day='2026-12-01',startAt=Date.parse(day+'T06:15:00+09:00'),marker=`${backupPrefix}/${day}/complete.npb`;
 for(let i=0;i<180&&!objects.has(marker);i++)await runDailyBackup({DB:db,NP_POS_BACKUPS:bucket,NP_POS_BACKUP_KEY:secret,NP_POS_BACKUP_RUN:'1'},{now:startAt+i*60000});
 assert.ok(objects.has(marker));const restored=new DatabaseSync(':memory:');t.after(()=>restored.close());
 await restoreArchives(restored,secret,day,[id],key=>objects.get(key));assert.deepEqual((await readState(databaseAdapter(restored),owner,id)).state,final.state);
 // A missing historical row must not silently become an empty result.
 sqlite.prepare('DELETE FROM np_shift_journal WHERE store_id=?').run(id);
 await assert.rejects(readOperationalRecords(db,owner,id,{...q,revision:r.revision}),{code:'work-schedule-incomplete'});
 await assert.rejects(readState(db,owner,id,undefined,{liveScope:true}),{code:'work-schedule-incomplete'});
});


test('V11 native visits preserve exact V10 data and independently indexed order, deposit and tender writes',async t=>{
 const {sqlite,db,id,r:base}=await fixture(t);let r=base;
 for(const compact of [compactOperationalLedger,compactOperationalRelations,compactAttendanceLedger,compactWorkSchedule])
  r=await compact(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:r.revision,reason:'V11準備'});
 const before=await readState(db,owner,id),ticket=before.state.tickets[0];
 assert.equal((await inspectClosedHistory(db,owner,id)).ticketEligible,true);
 const input={operationId:crypto.randomUUID(),expectedRevision:r.revision,reason:'V11隔離変換'};
 await assert.rejects(compactNativeTickets(db,manager,id,input),{code:'forbidden'});
 r=await compactNativeTickets(db,owner,id,input);
 assert.ok(r.storage.nativeTickets);assert.equal(r.storage.maxBytes,1104*1024*1024);
 assert.deepEqual((await readState(db,owner,id)).state,before.state);
 assert.equal((await compactNativeTickets(db,owner,id,input)).revision,r.revision);
 assert.equal(sqlite.prepare("SELECT COUNT(*) n FROM np_operation_entities WHERE store_id=? AND (section='tickets' OR section LIKE '@np-v5/ticket/%')").get(id).n,0);
 assert.equal(sqlite.prepare('SELECT ticket_number FROM np_live_visits WHERE store_id=? AND ticket_id=?').get(id,ticket.id).ticket_number,ticket.number);
 let page=await readOperationalRecords(db,owner,id,{kind:'ticket',id:ticket.id,revision:r.revision});
 assert.equal(JSON.parse(page.rows[0].record.at(-1).slice(1))[0].id,ticket.id);
 for(const [kind,key] of [['line','lines'],['payment','payments'],['deposit','deposits']]){
  page=await readOperationalRecords(db,owner,id,{kind,parent:ticket.id,revision:r.revision});
  assert.deepEqual(page.rows.map(row=>JSON.parse(row.record.at(-1))),ticket[key]);
 }
 const selectedLine=ticket.lines.at(-1);
 page=await readOperationalRecords(db,owner,id,{kind:'line',id:selectedLine.id,revision:r.revision});
 assert.deepEqual(page.rows.map(row=>JSON.parse(row.record.at(-1))),[selectedLine]);
 assert.equal(page.next,null);

 const send=async command=>{r=await applyCommand(db,owner,id,args(r,command));assert.ok(r.storage.nativeTickets);};
 await send({type:'open',date:businessDate(),openingCash:10000});
 assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM np_live_visits WHERE store_id=?').get(id).n,0);
 await send({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});const ticketId=r.state.tickets[0].id;
 await send({type:'order',ticketId,items:[{menuId:'castDrink',quantity:1,castIds:['cast1']}]});
 await send({type:'deposit',ticketId,method:'cash',amount:1000});
 await send({type:'settle',ticketId,payments:[{method:'cash',amount:quote(r.state,ticketId).remaining}]});
 const settledSale=summary(r.state).sales,settledCommission=summary(r.state).commission,stock=structuredClone(r.state.stock);
 assert.ok(settledSale>0&&settledCommission.some(row=>row.castId==='cast1'&&row.amount>0));
 await send({type:'cancelSettlement',ticketId,mode:'accountingCorrection',reason:'専用台帳会計取消'});
 assert.equal(summary(r.state).sales,0);assert.deepEqual(summary(r.state).commission,[]);assert.ok(r.state.stock.find(row=>row.id==='soda').quantity>stock.find(row=>row.id==='soda').quantity);
 const cancelled=structuredClone(r.state.cancelledSettlements[0]);
 await send({type:'reopenTicket',ticketId,cancellationId:cancelled.id,tableIds:['a1'],reason:'専用台帳再オープン'});
 assert.equal(r.state.tickets[0].status,'open');assert.deepEqual(r.state.cancelledSettlements[0].receipt,cancelled.receipt);
 await send({type:'deposit',ticketId,method:'cash',amount:1000});
 await send({type:'settle',ticketId,payments:[{method:'cash',amount:quote(r.state,ticketId).remaining}]});
 assert.equal(summary(r.state).sales,settledSale);assert.deepEqual(summary(r.state).commission,settledCommission);assert.deepEqual(r.state.stock,stock);
 await send({type:'depart',ticketId});
 await send({type:'close',actualCash:r.liveScope.todayReport.expectedCash});
 const final=await readState(db,owner,id);assert.equal(final.state.day.status,'closed');assert.equal(final.state.closedDays[0].ticketSnapshots[0].id,ticketId);
 assert.equal(final.state.tickets[0].payments.length,1);assert.equal(final.state.tickets[0].deposits.length,1);
 const objects=new Map(),bucket={async head(key){return objects.has(key)?{}:null;},async put(key,value){if(objects.has(key))return null;objects.set(key,Uint8Array.from(value));return {};},async get(key){return objects.has(key)?{arrayBuffer:async()=>objects.get(key).slice().buffer}:null;}};
 const secret='e3'.repeat(32),day='2026-12-01',startAt=Date.parse(day+'T06:15:00+09:00'),marker=`${backupPrefix}/${day}/complete.npb`;
 for(let i=0;i<180&&!objects.has(marker);i++)await runDailyBackup({DB:db,NP_POS_BACKUPS:bucket,NP_POS_BACKUP_KEY:secret,NP_POS_BACKUP_RUN:'1'},{now:startAt+i*60000});
 assert.ok(objects.has(marker));const restored=new DatabaseSync(':memory:');t.after(()=>restored.close());
 await restoreArchives(restored,secret,day,[id],key=>objects.get(key));assert.deepEqual((await readState(databaseAdapter(restored),owner,id)).state,final.state);
});


test('V12 closed owner migration stages each completed visit atomically and preserves exact open backup',async t=>{
 const {sqlite,db,id,r:base}=await fixture(t);let r=base;
 for(const compact of [compactOperationalLedger,compactOperationalRelations,compactAttendanceLedger,compactWorkSchedule,compactNativeTickets])
  r=await compact(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:r.revision,reason:'V12準備'});
 const before=await readState(db,owner,id),input={operationId:crypto.randomUUID(),expectedRevision:r.revision,reason:'営業中の対象別処理'};
 assert.ok((await inspectClosedHistory(db,owner,id)).activeTicketEligible);
 await assert.rejects(compactActiveTicketScope(db,manager,id,input),{code:'forbidden'});
 r=await compactActiveTicketScope(db,owner,id,input);assert.ok(r.storage.activeTicketMode);
 assert.deepEqual((await readState(db,owner,id)).state,before.state);
 assert.equal((await compactActiveTicketScope(db,owner,id,input)).revision,r.revision);
 const send=async command=>{r=await applyCommand(db,owner,id,args(r,command));assert.ok(r.storage.activeTicketMode);};
 await send({type:'open',date:businessDate(),openingCash:10000});
 await send({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});const ticketId=r.state.tickets[0].id;
 await send({type:'order',ticketId,items:[{menuId:'castDrink',quantity:1,castIds:['cast1']}]});
 await send({type:'deposit',ticketId,method:'cash',amount:1000});
 await send({type:'settle',ticketId,payments:[{method:'cash',amount:quote(r.state,ticketId).remaining}]});
 const totals=summary(r.state);
 await send({type:'depart',ticketId});
 assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM np_open_archive_tickets WHERE store_id=?').get(id).n,1);
 const fact=sqlite.prepare('SELECT sales,cash_tender,cash_deposit FROM np_open_archive_facts WHERE store_id=?').get(id);
 assert.deepEqual({...fact},{sales:totals.sales,cash_tender:totals.tenderPayments.cash,cash_deposit:1000});
 assert.ok(sqlite.prepare('SELECT COUNT(*) n FROM np_open_archive_commission WHERE store_id=?').get(id).n>0);
 const openState=await readState(db,owner,id);
 const objects=new Map(),bucket={async head(key){return objects.has(key)?{}:null;},async put(key,value){if(objects.has(key))return null;objects.set(key,Uint8Array.from(value));return {};},async get(key){return objects.has(key)?{arrayBuffer:async()=>objects.get(key).slice().buffer}:null;}};
 const secret='f3'.repeat(32),day='2026-12-01',startAt=Date.parse(day+'T06:15:00+09:00'),marker=`${backupPrefix}/${day}/complete.npb`;
 for(let i=0;i<180&&!objects.has(marker);i++)await runDailyBackup({DB:db,NP_POS_BACKUPS:bucket,NP_POS_BACKUP_KEY:secret,NP_POS_BACKUP_RUN:'1'},{now:startAt+i*60000});
 assert.ok(objects.has(marker));const restored=new DatabaseSync(':memory:');t.after(()=>restored.close());
 await restoreArchives(restored,secret,day,[id],key=>objects.get(key));assert.deepEqual((await readState(databaseAdapter(restored),owner,id)).state,openState.state);
 await send({type:'close',actualCash:r.liveScope.todayReport.expectedCash});assert.equal(r.state.day.status,'closed');
 assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM np_open_archive_tickets WHERE store_id=?').get(id).n,0);
 const final=await readState(db,owner,id);assert.equal(final.state.closedDays[0].ticketSnapshots[0].id,ticketId);
});
