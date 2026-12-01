import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {databaseAdapter} from './restore-drill.mjs';
import {createStore,migrateState,compactClosedHistory,readState,applyCommand,inviteMember,listStores,runScheduledAutoExtensions,listClosedLedger} from './database.mjs';
import {createDemo,apply,businessDate,quote,summary} from '../docs/engine.mjs';
import {getMonthlyReportSales} from '../docs/report-period.mjs';
import {openingCashSuggestion} from '../docs/register-config.mjs';
const schema=readFileSync(new URL('./schema.sql',import.meta.url),'utf8');
const actor={uid:'scope-owner',email:'scope@example.test'},staff={uid:'scope-staff',email:'scope-staff@example.test'};
const nextDate=date=>new Date(Date.parse(date)+86400000).toISOString().slice(0,10);
const args=(r,value,extra={})=>({expectedRevision:r.revision,command:value,operationId:crypto.randomUUID(),liveScope:true,historyRevision:r.historyRevision,...extra});
async function fixture(t){
 const sqlite=new DatabaseSync(':memory:');t.after(()=>sqlite.close());sqlite.exec(schema);const db=databaseAdapter(sqlite),{store:{id}}=await createStore(db,actor,'分割営業試験');
 let state=createDemo('closed',Date.now()-86400000);const at=Date.now()-86400000;const step=command=>state=apply(state,command,at);
 step({type:'open',date:businessDate(at),openingCash:10000});step({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});let ticketId=state.tickets[0].id;
 step({type:'settle',ticketId,payments:[{method:'cash',amount:quote(state,ticketId).remaining}]});step({type:'depart',ticketId});step({type:'close',actualCash:summary(state).expectedCash});
 let r=await migrateState(db,actor,id,{operationId:crypto.randomUUID(),snapshot:state});r=await compactClosedHistory(db,actor,id,{operationId:crypto.randomUUID(),expectedRevision:r.revision,reason:'分割営業テスト'});
 await inviteMember(db,actor,id,staff.email,'staff');await listStores(db,staff);return {sqlite,db,id,r};
}
const compareScope=async(db,id,r)=>{const full=await readState(db,actor,id);assert.ok(r.liveScope);assert.equal(r.historyRevision,full.historyRevision);assert.deepEqual(r.state.closedDays,[]);assert.equal(r.state.floorMonthSales,getMonthlyReportSales(full.state));const {closedDays,floorMonthSales,...scoped}=r.state;const {closedDays:historic,...fullLive}=full.state;assert.deepEqual(scoped,fullLive);assert.deepEqual(r.liveScope.closedDates,historic.map(day=>day.date));return full;};
test('scoped open, seat, order, move, deposit, settle, depart, append close, replay and reopen preserve historical entities and exact live/full calculations',async t=>{
 const {sqlite,db,id,r:base}=await fixture(t);let r=base;const previousRows=sqlite.prepare('SELECT * FROM np_closed_ledger_days WHERE store_id=?').all(id);const step=async value=>{r=await applyCommand(db,actor,id,args(r,value));await compareScope(db,id,r);};
 const date=nextDate(base.state.day.date);const openingCash=openingCashSuggestion(base.state,date);
 await assert.rejects(applyCommand(db,actor,id,args(r,{type:'open',date:base.state.day.date,openingCash})),{code:'live-scope-open-date'});
 await assert.rejects(applyCommand(db,staff,id,args(r,{type:'open',date,openingCash})),{code:'forbidden'});
 await step({type:'open',date,openingCash});await step({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});const ticketId=r.state.tickets[0].id;
 await step({type:'order',ticketId,items:[{menuId:'highball',quantity:1,castIds:[]}]});await step({type:'move',ticketId,tableIds:['a2']});await step({type:'deposit',ticketId,method:'cash',amount:1000});
 await assert.rejects(applyCommand(db,actor,id,args(r,{type:'settle',ticketId,payments:[{method:'receivable',amount:quote(r.state,ticketId).remaining}]})),{code:'live-scope-command'});
 await step({type:'settle',ticketId,payments:[{method:'cash',amount:quote(r.state,ticketId).remaining}]});await step({type:'depart',ticketId});
 const close=args(r,{type:'close',actualCash:summary(r.state).expectedCash});r=await applyCommand(db,actor,id,close);let full=await compareScope(db,id,r);assert.equal(full.state.closedDays.length,2);assert.ok(full.state.closedDays[0].closeEvidence);assert.equal(r.liveScope.openingCashHints[0].date,date);
 assert.deepEqual(sqlite.prepare('SELECT * FROM np_closed_ledger_days WHERE store_id=? AND business_date=?').all(id,base.state.day.date),previousRows);
 const replay=await applyCommand(db,actor,id,close);assert.equal(replay.revision,r.revision);assert.deepEqual(replay.state,r.state);
 await step({type:'open',date:nextDate(date),openingCash:openingCashSuggestion(full.state,nextDate(date))});assert.equal(r.state.tickets.length,0);
 assert.equal((await listClosedLedger(db,actor,id,{date,kind:'day'})).date,date);
});
test('scope rejects stale revision, historical commands, role loss and inconsistent archive coverage without mutating',async t=>{
 const {sqlite,db,id,r}=await fixture(t),date=nextDate(r.state.day.date);const cmd={type:'open',date,openingCash:20000};
 await assert.rejects(applyCommand(db,actor,id,args(r,cmd,{historyRevision:0})),{code:'live-scope-unavailable'});
 await assert.rejects(applyCommand(db,actor,id,args(r,{type:'saveControls',managerDiscountRateBps:1000})),{code:'live-scope-command'});
 sqlite.prepare('UPDATE np_archive_projection SET unindexed_days=1 WHERE store_id=?').run(id);
 await assert.rejects(applyCommand(db,actor,id,args(r,cmd)),{code:'live-scope-stale'});
 assert.equal(sqlite.prepare('SELECT revision FROM np_stores WHERE id=?').get(id).revision,r.revision);
});
test('V3 scheduled extension preserves normalized history and can be read through scoped command responses',async t=>{
 const {db,id,r:base}=await fixture(t);let r=await applyCommand(db,actor,id,{operationId:crypto.randomUUID(),expectedRevision:base.revision,command:{type:'saveAutoExtensionSettings',enabled:true,menuId:'extend30'}});
 r=await applyCommand(db,actor,id,args(r,{type:'open',date:nextDate(r.state.day.date),openingCash:20000}));
 r=await applyCommand(db,actor,id,args(r,{type:'seat',tableIds:['a1'],guests:1,setId:'set60'}));const deadline=r.state.tickets[0].endsAt;
 await Promise.all([runScheduledAutoExtensions(db,{now:deadline+10}),runScheduledAutoExtensions(db,{now:deadline+10})]);
 const fresh=await readState(db,actor,id);assert.equal(fresh.revision,r.revision+1);assert.equal(fresh.state.tickets[0].lines.length,2);assert.deepEqual(fresh.state.closedDays,base.state.closedDays);
});
test('scoped media transport omits customer/bottle photos without mutating canonical state',async t=>{
 const {db,id,r:base}=await fixture(t);const image='data:image/png;base64,'+'AAAA'.repeat(25);
 let full=await applyCommand(db,actor,id,{operationId:crypto.randomUUID(),expectedRevision:base.revision,command:{type:'saveCustomer',customer:{name:'写真を保持する合成顧客',photo:image,bottleKeeps:[{name:'合成ボトル',quantity:1,expiresAt:'2026-12-31',photo:image}]}}});
 const scoped=await applyCommand(db,actor,id,args(full,{type:'open',date:nextDate(full.state.day.date),openingCash:10000}));assert.equal(scoped.state.customers[0].photo,undefined);assert.equal(scoped.state.customers[0].bottleKeeps[0].photo,undefined);assert.ok(scoped.liveScope.omittedFields.includes('customers.photo'));
 full=await readState(db,actor,id);assert.equal(full.state.customers[0].photo,image);assert.equal(full.state.customers[0].bottleKeeps[0].photo,image);
});
test('built-in staff and manager keep scoped floor access, exact totals, role isolation and concurrent order rebasing',async t=>{
 const {db,id,r:base}=await fixture(t);const manager={uid:'scope-manager',email:'scope-manager@example.test'};await inviteMember(db,actor,id,manager.email,'manager');await listStores(db,manager);
 let r=await applyCommand(db,manager,id,args(base,{type:'open',date:nextDate(base.state.day.date),openingCash:10000}));assert.equal(r.role,'manager');assert.ok(r.liveScope.commands.includes('close'));assert.equal(r.storage,undefined);assert.ok(r.liveScope.openingCashHints.length);
 r=await applyCommand(db,staff,id,args(r,{type:'seat',tableIds:['a1'],guests:1,setId:'set60'}));assert.equal(r.role,'staff');assert.equal(r.state.day.openingCash,0);assert.deepEqual(r.state.movements,[]);assert.equal(r.storage,undefined);assert.deepEqual(r.liveScope.openingCashHints,[]);assert.deepEqual(r.liveScope.closedDates,[]);assert.ok(!r.liveScope.commands.includes('close'));
 const ticketId=r.state.tickets[0].id,order={type:'order',ticketId,items:[{menuId:'highball',quantity:1,castIds:[]}]};
 const results=await Promise.all([actor,manager,staff].map(user=>applyCommand(db,user,id,args(r,order,{allowConcurrentOrder:true}))));assert.ok(results.every(response=>response.liveScope));
 const full=await readState(db,actor,id);assert.equal(full.revision,r.revision+3);assert.equal(full.state.tickets[0].lines.filter(line=>line.menuId==='highball').length,3);assert.deepEqual(full.state.closedDays,base.state.closedDays);
 const staffResult=results.find(item=>item.role==='staff');assert.equal(staffResult.state.floorMonthSales,getMonthlyReportSales(full.state));
 const disabled=await applyCommand(db,actor,id,{operationId:crypto.randomUUID(),expectedRevision:full.revision,command:{type:'saveRolePolicy',policy:{staff:{label:'スタッフ限定',disabled:['reports']},manager:{label:'責任者限定',disabled:['reports']}}}});
 const after=await applyCommand(db,staff,id,args(disabled,order));assert.equal(after.state.floorMonthSales,null);assert.deepEqual(after.liveScope.openingCashHints,[]);
 const managerAfter=await applyCommand(db,manager,id,args(after,order));assert.ok(!managerAfter.liveScope.commands.includes('open')&&!managerAfter.liveScope.commands.includes('close'));assert.equal(managerAfter.state.floorMonthSales,null);assert.deepEqual(managerAfter.liveScope.openingCashHints,[]);
});

test('scope supported current-day cash, stock, ticket edits and receipt operations match full accounting and fence old dates',async t=>{
 const {sqlite,db,id,r:base}=await fixture(t);let r=base;
 const date=nextDate(base.state.day.date),oldDate=base.state.day.date;
 const step=async value=>{r=await applyCommand(db,actor,id,args(r,value));const full=await compareScope(db,id,r);const totals=full.state.day.status==='open'?summary(full.state):full.state.closedDays.find(row=>row.date===full.state.day.date);const today=r.liveScope.todayReport;
   assert.equal(today.date,full.state.day.date);assert.equal(today.status,full.state.day.status);for(const key of ['sales','guests','tickets','cashIn','cashOut','expenses','expectedCash'])assert.equal(today[key],totals[key]);for(const method of ['cash','card','qr'])assert.equal(today[method],totals.payments[method]);assert.equal(today.openingCash,full.state.day.openingCash);assert.equal(today.actualCash,full.state.day.status==='closed'?totals.actualCash:null);return full;};
 await step({type:'open',date,openingCash:30000});
 await assert.rejects(applyCommand(db,actor,id,args(r,{type:'recordCashMovement',kind:'deposit',category:'safe',amount:500,reason:'金庫試験'})),{code:'live-scope-cash'});
 await step({type:'recordCashMovement',kind:'expense',category:'supplies',amount:1500,reason:'合成備品'});const movementId=r.state.cashMovements.at(-1).id;
 await step({type:'editCashMovement',movementId,kind:'expense',category:'supplies',amount:1100,reason:'合成備品',correctionReason:'合成金額訂正'});
 await step({type:'voidCashMovement',movementId,correctionReason:'二重記録'});
 await step({type:'recordStockOperation',kind:'purchase',stockId:'soda',quantity:2,unitCost:50,reason:'合成在庫',cashPayment:{amount:100,destination:'合成仕入先'}});
 const purchase=r.state.movements[0];await assert.rejects(applyCommand(db,actor,id,args(r,{type:'recordStockOperation',kind:'purchaseCancellation',stockId:'soda',purchaseId:purchase.id,reason:'対象外'})),{code:'live-scope-stock'});
 await step({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});const ticketId=r.state.tickets[0].id;await step({type:'order',ticketId,items:[{menuId:'highball',quantity:2,castIds:[]}]});
 const lineId=r.state.tickets[0].lines.at(-1).id;
 await step({type:'editTicketLine',ticketId,lineId,quantity:3,reason:'合成数量訂正'});
 await step({type:'discount',ticketId,mode:'amount',value:100,reasonCode:'service',reason:'合成割引'});
 await assert.rejects(applyCommand(db,actor,id,args(r,{type:'issuePrintDocument',ticketId,date:oldDate,kind:'check',transport:'browser',paperWidth:58})),{code:'live-scope-print'});
 await step({type:'issuePrintDocument',ticketId,date,kind:'check',transport:'browser',paperWidth:58});
 await step({type:'settle',ticketId,payments:[{method:'cash',amount:quote(r.state,ticketId).remaining}]});
 await step({type:'issuePrintDocument',ticketId,date,kind:'receipt',transport:'browser',paperWidth:80});const doc=r.state.printDocuments.at(-1);
 await step({type:'recordPrintResult',documentId:doc.id,date,status:'confirmed',reason:'合成用紙確認'});
 await step({type:'depart',ticketId});await step({type:'close',actualCash:summary(r.state).expectedCash});
 const old=sq=>sq.prepare('SELECT day_payload FROM np_closed_ledger_days WHERE store_id=? AND business_date=?').get(id,date).day_payload,closed=old(sqlite);
 await step({type:'open',date:nextDate(date),openingCash:30000});
 await assert.rejects(applyCommand(db,actor,id,args(r,{type:'editCashMovement',movementId:purchase.cashMovementId,kind:'expense',category:'purchase',amount:120,reason:'過去訂正',correctionReason:'試験'})),{code:'live-scope-day'});
 assert.equal(old(sqlite),closed);
});

test('historical register-count correction updates only one normalized day header, keeps exact receipts and original close evidence',async t=>{
 const {sqlite,db,id,r:base}=await fixture(t),date=base.state.day.date;
 const entityRows=()=>['tickets','lines','tenders'].map(table=>sqlite.prepare(`SELECT * FROM np_closed_ledger_${table} WHERE store_id=? ORDER BY 1,2,3`).all(id));
 const before=entityRows(),old=base.state.closedDays[0],expected=old.expectedCash,amount=old.actualCash+500;
 const command={type:'correctRegisterCount',date,actualCash:amount,reason:'実残高の再確認'};const request=args(base,command);
 await assert.rejects(applyCommand(db,staff,id,request),{code:'forbidden'});
 const r=await applyCommand(db,actor,id,request),full=await compareScope(db,id,r),adjusted=full.state.closedDays[0];
 assert.equal(adjusted.actualCash,amount);assert.equal(adjusted.discrepancy,amount-expected);assert.equal(full.state.day.closingCash,amount);assert.equal(r.liveScope.todayReport.actualCash,amount);assert.deepEqual(adjusted.ticketSnapshots,old.ticketSnapshots);assert.deepEqual(entityRows(),before);
 assert.deepEqual(adjusted.closeEvidence.original,old.closeEvidence.original);assert.equal(adjusted.closeEvidence.adjustments.length,old.closeEvidence.adjustments.length+1);assert.equal(adjusted.closeEvidence.adjustments.at(-1).actor.id,actor.uid);
 assert.ok(r.historyRevision>base.historyRevision);await assert.rejects(listClosedLedger(db,actor,id,{date,kind:'day',revision:base.historyRevision}),{code:'ledger-updated'});
 const read=await listClosedLedger(db,actor,id,{date,kind:'day'});assert.equal(read.day.actualCash,amount);
 const replay=await applyCommand(db,actor,id,request);assert.equal(replay.revision,r.revision);assert.deepEqual(entityRows(),before);
 let opened=await applyCommand(db,actor,id,args(r,{type:'open',date:nextDate(date),openingCash:amount}));
 opened=await applyCommand(db,actor,id,args(opened,{...command,actualCash:amount+700,reason:'過去日の再点検'}));const final=await compareScope(db,id,opened);assert.equal(final.state.day.openingCash,amount);assert.equal(final.state.closedDays[0].actualCash,amount+700);assert.deepEqual(entityRows(),before);
});

test('current scope permits versioned calculation and menu price updates without touching archived bills',async t=>{
 const {db,id,r:base}=await fixture(t),date=nextDate(base.state.day.date);let r=base;
 r=await applyCommand(db,actor,id,args(r,{type:'saveMenuPrice',menuId:'highball',price:1700,effectiveFrom:date,reason:'合成料金予約'}));
 r=await applyCommand(db,actor,id,args(r,{type:'open',date,openingCash:10000}));assert.equal(r.state.menu.find(x=>x.id==='highball').price,1700);
 r=await applyCommand(db,actor,id,args(r,{type:'seat',tableIds:['a1'],guests:1,setId:'set60'}));const ticketId=r.state.tickets[0].id;
 r=await applyCommand(db,actor,id,args(r,{type:'order',ticketId,items:[{menuId:'highball',quantity:1,castIds:[],expectedUnitPrice:1700}]}));
 r=await applyCommand(db,actor,id,args(r,{type:'saveMenuPrice',menuId:'highball',price:1900,effectiveFrom:date,reason:'合成当日料金'}));
 const full=await compareScope(db,id,r);assert.equal(full.state.tickets[0].lines.at(-1).price,1700);assert.equal(full.state.menu.find(x=>x.id==='highball').price,1900);assert.deepEqual(full.state.closedDays,base.state.closedDays);
});
