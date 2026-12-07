import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {databaseAdapter} from './restore-drill.mjs';
import {apply,businessDate,createDemo,quote,summary} from '../docs/engine.mjs';
import {applyCommand,compactClosedHistory,compactCustomerMedia,compactStateEntities,compactInventoryLedger,compactOperationalLedger,inspectClosedHistory,createStore,migrateState,readState,listStores,inviteMember,readScopedCastPayrollMonth} from './database.mjs';
import {runDailyBackup} from './daily-backup.mjs';
import {restoreArchives} from './restore-backup.mjs';
import {backupPrefix} from './backup-format.mjs';
import {operationalTable,cashTable,typedSqliteRows} from './operational-ledger.mjs';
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
