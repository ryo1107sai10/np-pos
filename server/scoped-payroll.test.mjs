import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {apply,businessDate,createDemo,quote,summary} from '../docs/engine.mjs';
import {databaseAdapter} from './restore-drill.mjs';
import {createStore,migrateState,compactClosedHistory,compactCustomerMedia,readScopedPayrollRange,inviteMember,listStores} from './database.mjs';
import {buildScopedPayrollRange,buildScopedPayrollRangeCsv,verifyScopedPayrollRange} from '../docs/scoped-payroll-range.mjs';

const schema=readFileSync(new URL('./schema.sql',import.meta.url),'utf8');
const owner={uid:'scoped-payroll-owner',email:'payroll-owner@example.test'},staff={uid:'scoped-payroll-staff',email:'payroll-staff@example.test'},outsider={uid:'other-store-owner',email:'other-payroll@example.test'};
const at=Date.now()-8*86_400_000;
function fixture(){
  let state=createDemo('closed',at);
  const start=businessDate(at),end=businessDate(at+2*86_400_000);
  let when=at;const step=action=>{state=apply(state,action,when);when+=10;};
  step({type:'saveCustomer',customer:{name:'匿名合成顧客',photo:'data:image/png;base64,'+'AAAA'.repeat(200)}});
  step({type:'savePayrollRate',castId:'cast1',effectiveDate:start,hourlyRate:3000});
  step({type:'saveStaffPerson',name:'従業員A',role:'staff',enabled:true});
  const personId=state.staffLabor.people.at(-1).id;
  step({type:'saveStaffRate',personId,effectiveDate:start,hourlyRate:1800});
  for(let i=0;i<3;i++){
    when=at+i*86_400_000;const date=businessDate(when);
    step({type:'open',date,openingCash:10000});
    step({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});
    const ticketId=state.tickets.at(-1).id;
    step({type:'order',ticketId,items:[{menuId:'castDrink',quantity:1,castIds:['cast1']}]});
    step({type:'settle',ticketId,payments:[{method:'cash',amount:quote(state,ticketId).remaining}]});
    step({type:'depart',ticketId});
    step({type:'close',actualCash:summary(state).expectedCash});
  }
  when=Date.now();
  const dates=state.closedDays.map(row=>row.date);
  for(const month of new Set(dates.map(date=>date.slice(0,7)))){
    step({type:'savePayrollDraft',month,castId:'cast1',work:dates.filter(date=>date.slice(0,7)===month).map(date=>({date,minutes:120}))});
  }
  step({type:'saveStaffAttendance',personId,date:start,clockInAt:Date.parse(start+'T20:00:00+09:00'),
    clockOutAt:Date.parse(start+'T22:00:00+09:00'),breakMinutes:0,reason:'合成勤怠'});
  delete state.auditLog;
  return {state,range:{start,end,kind:'all'},personId};
}

test('date-scoped V4 payroll reports match full-state cast and staff calculations, independent of photos/lines/tenders',async t=>{
  const sqlite=new DatabaseSync(':memory:');t.after(()=>sqlite.close());sqlite.exec(schema);
  const db=databaseAdapter(sqlite),{state,range}=fixture();
  const id=(await createStore(db,owner,'分割給与合成店舗')).store.id;
  let saved=await migrateState(db,owner,id,{operationId:'scoped-payroll-create',snapshot:state});
  const ordinary=await readScopedPayrollRange(db,owner,id,range);
  assert.equal(ordinary.source,'stored');assert.equal(ordinary.rows.length,2);
  assert.equal(ordinary.rows.find(row=>row.kind==='staff').hourlyPay,3600);
  assert.equal(ordinary.rows.find(row=>row.kind==='cast').hourlyPay,18000);
  assert.equal(ordinary.rows.find(row=>row.kind==='cast').commission,900);
  saved=await compactClosedHistory(db,owner,id,{operationId:'scoped-payroll-v3',expectedRevision:saved.revision,reason:'分割検証'});
  saved=await compactCustomerMedia(db,owner,id,{operationId:'scoped-payroll-v4',expectedRevision:saved.revision,reason:'画像分割検証'});
  const statements=[],traced={...db,prepare(sql){statements.push(sql);return db.prepare(sql);}};
  const scoped=await readScopedPayrollRange(traced,owner,id,range);
  assert.equal(scoped.source,'indexed');assert.deepEqual(scoped.rows,ordinary.rows);
  assert.equal(scoped.totals.cast.net,ordinary.totals.cast.net);
  assert.ok(statements.some(sql=>sql.includes('np_closed_ledger_tickets')&&sql.includes('BETWEEN')));
  assert.ok(statements.every(sql=>!sql.includes('np_closed_ledger_lines')&&!sql.includes('np_closed_ledger_tenders')&&!sql.includes('np_customer_media')));
  const previousOnly={start:range.start,end:range.start,kind:'cast'};
  const past=await readScopedPayrollRange(db,owner,id,previousOnly);
  assert.equal(past.rows[0].hourlyPay,6000);assert.equal(past.rows[0].commission,300);
  statements.length=0;
  assert.equal((await readScopedPayrollRange(traced,owner,id,{...range,kind:'staff'})).rows.length,1);
  assert.ok(statements.every(sql=>!sql.includes('np_closed_ledger_tickets')&&!sql.includes('np_closed_ledger_days')&&!sql.includes('np_customer_media')));
  assert.match(buildScopedPayrollRangeCsv(scoped,'合成店舗'),/期間参考額/);
  assert.doesNotMatch(JSON.stringify(scoped),/ticketSnapshots|会計伝票|receivable|顧客|cancelledSettlements/);
  await inviteMember(db,owner,id,staff.email,'staff');await listStores(db,staff);
  await assert.rejects(readScopedPayrollRange(db,staff,id,range),{status:403});
  await assert.rejects(readScopedPayrollRange(db,outsider,id,range),{status:403});
  await assert.rejects(readScopedPayrollRange(db,owner,id,{start:'2020-01-01',end:'2024-01-01'}),{status:400});
  // Changing the live revision between the partial snapshot and selected
  // normalized ledger read must reject, never combine different save versions.
  const raced={...db,prepare(sql){
    if(sql.includes('differences AS'))sqlite.prepare('UPDATE np_stores SET revision=revision+1 WHERE id=?').run(id);
    return db.prepare(sql);
  }};
  await assert.rejects(readScopedPayrollRange(raced,owner,id,range),{code:'ledger-payroll-stale'});
  sqlite.prepare('UPDATE np_stores SET revision=revision-1 WHERE id=?').run(id);
  // Missing visit or day cannot silently become zero.
  const storedTicket=sqlite.prepare('SELECT * FROM np_closed_ledger_tickets WHERE store_id=? AND business_date=?').get(id,range.start);
  sqlite.prepare("UPDATE np_closed_ledger_tickets SET ticket_payload=json_set(ticket_payload,'$.settlement.commission',json('[]')) WHERE store_id=? AND business_date=?").run(id,range.start);
  await assert.rejects(readScopedPayrollRange(db,owner,id,range),{code:'ledger-incomplete'});
  sqlite.prepare('UPDATE np_closed_ledger_tickets SET ticket_payload=? WHERE store_id=? AND business_date=?').run(storedTicket.ticket_payload,id,range.start);
  sqlite.prepare('DELETE FROM np_closed_ledger_tickets WHERE store_id=? AND business_date=?').run(id,range.start);
  await assert.rejects(readScopedPayrollRange(db,owner,id,range),{code:'ledger-incomplete'});
  // Even if result headers are malformed and abnormally large, the SQL gate
  // rejects before transferring more than the bounded 4MiB payload.
  sqlite.exec("PRAGMA ignore_check_constraints = ON"); // deliberate corruption beyond normal row limits
  sqlite.prepare("UPDATE np_closed_ledger_days SET day_payload=json_set(day_payload,'$.padding',?) WHERE store_id=?").run('a'.repeat(1_500_000),id);
  await assert.rejects(readScopedPayrollRange(db,owner,id,range),{code:'ledger-payroll-range-size'});
  assert.ok(storedTicket);
});

test('payroll range identifies unavailable salary facts instead of exporting a false zero',()=>{
  const {state,range}=fixture();
  state.attendances=[{castId:'cast4',date:range.start,minutes:30,status:'approved'}];
  const report=buildScopedPayrollRange(state,range);
  const incomplete=report.rows.find(row=>row.personId==='cast4');
  assert.equal(incomplete.net,null);assert.equal(incomplete.hourlyPay,null);
  assert.deepEqual(incomplete.status,['時給未登録']);
  assert.equal(report.totals.cast.net,null);
  assert.match(buildScopedPayrollRangeCsv(report,'=danger'),/'=danger/);
  assert.throws(()=>verifyScopedPayrollRange({...report,rows:[...report.rows,{...report.rows[0]}]}));
  assert.throws(()=>verifyScopedPayrollRange({...report,rows:report.rows.map(row=>({...row,net:0}))}));
  assert.throws(()=>verifyScopedPayrollRange(report,{...range,kind:'staff'}));
});
