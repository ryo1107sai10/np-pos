import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {databaseAdapter} from './restore-drill.mjs';
import {apply,createDemo,quote,summary} from '../docs/engine.mjs';
import {getPayrollDraft,previewPayroll} from '../docs/payroll.mjs';
import {renderPayrollPrint} from '../docs/payroll-ui.mjs';
import {scopedCastPayrollCommands,verifyScopedCastPayrollPreview} from '../docs/scoped-cast-payroll.mjs';
import {verifyScopedCastPayrollMutation} from './scoped-cast-payroll.mjs';
import {applyCommand,compactClosedHistory,compactCustomerMedia,compactStateEntities,createStore,inviteMember,listStores,migrateState,readState,listAudit,readScopedCastPayrollMonth} from './database.mjs';
const schema=readFileSync(new URL('./schema.sql',import.meta.url),'utf8');
const owner={uid:'cast-payroll-owner',email:'owner@cast-payroll.example.test'};
const manager={uid:'cast-payroll-manager',email:'manager@cast-payroll.example.test'};
const staff={uid:'cast-payroll-staff',email:'staff@cast-payroll.example.test'};
const outsider={uid:'cast-payroll-outsider',email:'outsider@cast-payroll.example.test'};
const args=(r,command)=>({expectedRevision:r.revision,historyRevision:r.historyRevision,liveScope:true,operationId:crypto.randomUUID(),command});
const unchangedRows=(sqlite,id)=>['np_closed_ledger_days','np_closed_ledger_tickets','np_closed_ledger_lines','np_closed_ledger_tenders','np_customer_media'].map(name=>sqlite.prepare(`SELECT * FROM ${name} WHERE store_id=? ORDER BY 1,2,3`).all(id));
function fixture(){
  let state=createDemo('closed',Date.parse('2026-10-10T20:00:00+09:00')),at;
  const step=action=>{state=apply(state,action,at,{id:owner.uid,label:owner.email,role:'admin'});at+=10;};
  at=Date.parse('2026-10-10T20:00:00+09:00');
  step({type:'saveCustomer',customer:{name:'匿名合成顧客',photo:'data:image/png;base64,'+'AAAA'.repeat(500)}});
  step({type:'savePayrollTemplate',name:'商品数量手当',rules:[{label:'商品数量手当',kind:'allowance',basis:'formula',left:'menu:quantity:castDrink',operator:'*',right:'number',rightValue:500}]});
  const templateId=state.payroll.templates.at(-1).id;
  for(const date of ['2026-10-10','2026-10-11','2026-11-01']){
    at=Date.parse(date+'T20:00:00+09:00');step({type:'open',date,openingCash:10000});
    step({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});const ticketId=state.tickets.at(-1).id;
    step({type:'order',ticketId,items:[{menuId:'castDrink',quantity:2,castIds:['cast1']}]});
    step({type:'settle',ticketId,payments:[{method:'cash',amount:quote(state,ticketId).remaining}]});
    step({type:'depart',ticketId});step({type:'close',actualCash:summary(state).expectedCash});
  }
  delete state.auditLog;
  return {state,templateId,month:'2026-10',castId:'cast1'};
}
for(const version of [3,4,5])test(`V${version} month-scoped cast payroll uses original item and commission rows, immutable final statements and version guard`,async t=>{
  const sqlite=new DatabaseSync(':memory:');t.after(()=>sqlite.close());sqlite.exec(schema);
  const db=databaseAdapter(sqlite),{state,templateId,month,castId}=fixture(),selection={month,castId};
  const id=(await createStore(db,owner,'合成給与店舗')).store.id;
  let r=await migrateState(db,owner,id,{operationId:crypto.randomUUID(),snapshot:state});
  for(const [actor,role] of [[manager,'manager'],[staff,'staff']]){await inviteMember(db,owner,id,actor.email,role);await listStores(db,actor);}
  r=await compactClosedHistory(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:r.revision,reason:'分割保存'});
  if(version>=4)r=await compactCustomerMedia(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:r.revision,reason:'画像分割'});
  if(version===5)r=await compactStateEntities(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:r.revision,reason:'個別保存'});
  const rows=unchangedRows(sqlite,id),before=await readState(db,owner,id),historyRevision=r.historyRevision;
  const send=async command=>{r=await applyCommand(db,owner,id,args(r,command));assert.ok(r.liveScope);assert.equal(r.historyRevision,historyRevision);};
  const rate={type:'savePayrollRate',castId,effectiveDate:'2026-10-01',hourlyRate:3000};
  await assert.rejects(applyCommand(db,manager,id,args(r,rate)));
  await assert.rejects(applyCommand(db,staff,id,args(r,rate)));
  await assert.rejects(readScopedCastPayrollMonth(db,manager,id,selection),{status:403});
  await assert.rejects(readScopedCastPayrollMonth(db,outsider,id,selection),{status:403});
  await send(rate);assert.ok(scopedCastPayrollCommands.every(type=>r.liveScope.commands.includes(type)));await send({type:'assignPayrollTemplate',castId,templateId});
  const draft={type:'savePayrollDraft',...selection,work:['2026-10-10','2026-10-11'].map(date=>({date,minutes:120})),
    allowances:[{label:'その他手当',amount:1000}],deductions:[{label:'控除',amount:200}],manualAdvance:300};
  await send(draft);
  const statements=[],traced={...db,prepare(sql){statements.push(sql);return db.prepare(sql);}};
  const scoped=await readScopedCastPayrollMonth(traced,owner,id,selection);
  assert.equal(scoped.status,'draft');assert.equal(scoped.pay.hourlyPay,12000);assert.equal(scoped.pay.rawCommission,1200);
  assert.equal(scoped.pay.statementItems[0].amount,2000);assert.equal(scoped.pay.net,15700);
  const ordinary=await readState(db,owner,id);
  assert.deepEqual(scoped.pay,previewPayroll(ordinary.state,draft));
  assert.ok(statements.some(sql=>sql.includes('np_closed_ledger_lines')&&sql.includes('BETWEEN')));
  assert.ok(!statements.some(sql=>sql.includes('np_customer_media')&&sql.includes('h.payload')));
  assert.doesNotMatch(JSON.stringify(scoped),/ticketSnapshots|匿名合成顧客|customerId|receivable/);
  await assert.rejects(applyCommand(db,owner,id,args(r,{type:'finalizePayroll',...selection,expectedNet:scoped.pay.net,expectedPayrollRevision:r.revision-1})),{code:'cast-payroll-stale'});
  await assert.rejects(applyCommand(db,owner,id,args(r,{type:'finalizePayroll',...selection,expectedNet:scoped.pay.net-1,expectedPayrollRevision:r.revision})),{code:'rejected-command'});
  await send({type:'finalizePayroll',...selection,expectedNet:scoped.pay.net,expectedPayrollRevision:r.revision});
  const frozen=structuredClone(getPayrollDraft(r.state,month,castId));assert.equal(frozen.status,'final');assert.deepEqual(frozen.snapshot,scoped.pay);
  const html=renderPayrollPrint(frozen,{escape:String,yen:n=>n+'円',storeName:'合成給与店舗'});assert.match(html,/15700円/);
  await send({...rate,hourlyRate:4500});await send({type:'assignPayrollTemplate',castId,templateId:null});
  await assert.rejects(applyCommand(db,owner,id,args(r,draft)),{code:'rejected-command'});
  assert.deepEqual(getPayrollDraft(r.state,month,castId),frozen);
  statements.length=0;
  const final=await readScopedCastPayrollMonth(traced,owner,id,selection);assert.equal(final.status,'final');assert.deepEqual(final.pay,frozen.snapshot);
  assert.ok(!statements.some(sql=>sql.includes('np_closed_ledger_lines')&&sql.includes('BETWEEN')));
  const latest=await readState(db,owner,id);
  for(const field of ['closedDays','customers','stock','movements','cashMovements','tickets','staffPayroll'])assert.deepEqual(latest.state[field],before.state[field]);
  assert.deepEqual(unchangedRows(sqlite,id),rows);assert.equal(latest.historyRevision,historyRevision);
  const events=(await listAudit(db,owner,id,{limit:30})).events;assert.ok(events.some(row=>row.action==='finalizePayroll'&&row.actor.id===owner.uid));
});
test('scoped monthly payroll rejects missing evidence, races and excessive budgets; response validation rejects false totals',async t=>{
  const sqlite=new DatabaseSync(':memory:');t.after(()=>sqlite.close());sqlite.exec(schema);
  const db=databaseAdapter(sqlite),{state,month,castId}=fixture(),selection={month,castId};
  const id=(await createStore(db,owner,'合成給与店舗')).store.id;
  let r=await migrateState(db,owner,id,{operationId:crypto.randomUUID(),snapshot:state});
  r=await compactClosedHistory(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:r.revision,reason:'分割保存'});
  const result=await readScopedCastPayrollMonth(db,owner,id,selection);
  const latestMonth={month:'2026-11',castId};
  const latest=await readScopedCastPayrollMonth(db,owner,id,latestMonth),full=await readState(db,owner,id);
  assert.deepEqual(latest.pay,previewPayroll(full.state,latestMonth));assert.equal(latest.pay.rawCommission,600);
  assert.throws(()=>verifyScopedCastPayrollPreview({...result,pay:{...result.pay,net:0}},selection,result.revision,result.historyRevision));
  const raced={...db,prepare(sql){if(sql.includes('difference AS'))sqlite.prepare('UPDATE np_stores SET revision=revision+1 WHERE id=?').run(id);return db.prepare(sql);}};
  await assert.rejects(readScopedCastPayrollMonth(raced,owner,id,selection),{code:'ledger-payroll-stale'});
  sqlite.prepare('UPDATE np_stores SET revision=revision-1 WHERE id=?').run(id);
  const savedHeader=sqlite.prepare("SELECT day_payload FROM np_closed_ledger_days WHERE store_id=? AND business_date='2026-10-10'").get(id);
  sqlite.exec('PRAGMA ignore_check_constraints=ON');
  sqlite.prepare("UPDATE np_closed_ledger_days SET day_payload=json_set(day_payload,'$.padding',?) WHERE store_id=? AND business_date='2026-10-10'").run('X'.repeat(8*1024*1024),id);
  await assert.rejects(readScopedCastPayrollMonth(db,owner,id,selection),{code:'cast-payroll-month-size'});
  sqlite.prepare("UPDATE np_closed_ledger_days SET day_payload=? WHERE store_id=? AND business_date='2026-10-10'").run(savedHeader.day_payload,id);
  sqlite.prepare("DELETE FROM np_closed_ledger_lines WHERE store_id=? AND business_date='2026-10-10'").run(id);
  await assert.rejects(readScopedCastPayrollMonth(db,owner,id,selection),{code:'ledger-incomplete'});
});
test('cast payroll writer rejects changed frozen payroll, unrelated rates, receipts, other employees or shared settings',()=>{
  const before={payroll:{settings:{pointRate:100},rates:[],records:[{castId:'other',month:'2026-11',status:'final',snapshot:{net:123}}]},closedDays:[],tickets:[],cashMovements:[]};
  const command={type:'savePayrollRate',castId:'cast1',effectiveDate:'2026-11-01',hourlyRate:1000};
  const after=structuredClone(before);after.payroll.rates.push({castId:'cast1',effectiveDate:command.effectiveDate,hourlyRate:1000});
  assert.doesNotThrow(()=>verifyScopedCastPayrollMutation(before,after,command));
  for(const mutate of [s=>s.payroll.records[0].snapshot.net++,s=>s.payroll.rates.push({castId:'other'}),s=>s.payroll.settings.pointRate++,s=>s.closedDays.push({date:'2026-11-01'}),s=>s.tickets.push({id:'bad'}),s=>s.cashMovements.push({amount:1})]){
    const bad=structuredClone(after);mutate(bad);assert.throws(()=>verifyScopedCastPayrollMutation(before,bad,command),{code:'scoped-cast-payroll-integrity'});
  }
});
