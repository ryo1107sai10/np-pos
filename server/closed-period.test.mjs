import assert from 'node:assert/strict';import test from 'node:test';import {DatabaseSync} from 'node:sqlite';import {readFileSync} from 'node:fs';
import {apply,createDemo,businessDate,quote,summary} from '../docs/engine.mjs';
import {demoClosedPeriod} from '../docs/closed-period.mjs';
import {databaseAdapter} from './restore-drill.mjs';
import {createStore,migrateState,inviteMember,listStores} from './database.mjs';
import {readClosedPeriod} from './closed-period.mjs';
const owner={uid:'period-owner',email:'period-owner@example.test'},staff={uid:'period-staff',email:'period-staff@example.test'},outside={uid:'period-outside',email:'period-outside@example.test'};
const schema=readFileSync(new URL('./schema.sql',import.meta.url),'utf8');
function fixture(){const at=Date.now()-3*86_400_000;let state=createDemo('closed',at);for(let day=0;day<3;day++){let now=at+day*86_400_000;const step=action=>{state=apply(state,action,now);now+=20;};step({type:'open',date:businessDate(now),openingCash:1000});step({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});const ticketId=state.tickets.at(-1).id;step({type:'settle',ticketId,payments:[{method:day===0?'cash':day===1?'card':'qr',amount:quote(state,ticketId).remaining}]});step({type:'depart',ticketId});step({type:'close',actualCash:summary(state).expectedCash});delete state.auditLog;}return state;}
test('period aggregation uses only authorized scalar closed-day fields, exact sums, revision and independent date coverage',async t=>{
 const sqlite=new DatabaseSync(':memory:');t.after(()=>sqlite.close());sqlite.exec(schema);const db=databaseAdapter(sqlite);
 const storeId=(await createStore(db,owner,'期間検証')).store.id;let state=fixture();
 // Genuine historical record without a newer optional expense field.
 delete state.closedDays[1].closeEvidence;delete state.closedDays[1].expenses;
 const migrated=await migrateState(db,owner,storeId,{operationId:'period-import-fixture',snapshot:state});
 const start=migrated.state.closedDays.at(-1).date,end=migrated.state.closedDays[0].date,filters={start,end};
 const statements=[],traced={...db,prepare(sql){statements.push(sql);return db.prepare(sql);}};
 const result=await readClosedPeriod(traced,owner,storeId,filters),expected=demoClosedPeriod(migrated.state,filters);
 assert.deepEqual(result,{...expected,revision:result.revision,source:'indexed'});assert.equal(result.days,3);assert.equal(result.totals.sales,migrated.state.closedDays.reduce((sum,day)=>sum+day.sales,0));
 assert.equal(result.totals.openingCash,null);assert.equal(result.rows[0].openingCash,1000);assert.equal(result.totals.expenses,null);assert.equal(result.missing.expenses,1);assert.ok(result.totals.cash>0&&result.totals.card>0&&result.totals.qr>0);
 assert.ok(statements.every(sql=>!sql.includes('np_state_sections')&&!sql.includes('np_closed_ledger_tickets')&&!sql.includes('np_closed_ledger_lines')));
 await inviteMember(db,owner,storeId,staff.email,'staff');await listStores(db,staff);
 await assert.rejects(readClosedPeriod(db,staff,storeId,filters),{status:403});await assert.rejects(readClosedPeriod(db,outside,storeId,filters),{status:403});
 await assert.rejects(readClosedPeriod(db,owner,storeId,{...filters,revision:result.revision+1}),{status:409});
 await assert.rejects(readClosedPeriod(db,owner,storeId,{start:'2024-01-01',end:'2025-01-01'}),{status:400});
 const empty=await readClosedPeriod(db,owner,storeId,{start:'2024-01-01',end:'2024-01-02'});assert.equal(empty.days,0);assert.equal(empty.totals.sales,null);
 sqlite.prepare('UPDATE np_closed_ledger_projection SET omitted_days=1 WHERE store_id=?').run(storeId);await assert.rejects(readClosedPeriod(db,owner,storeId,filters),{code:'ledger-period-incomplete'});
 sqlite.prepare('UPDATE np_closed_ledger_projection SET omitted_days=0 WHERE store_id=?').run(storeId);
 sqlite.prepare('DELETE FROM np_closed_ledger_days WHERE store_id=? AND business_date=?').run(storeId,end);await assert.rejects(readClosedPeriod(db,owner,storeId,filters),{code:'ledger-period-incomplete'});
});
