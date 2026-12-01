import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {databaseAdapter} from './restore-drill.mjs';
import {createStore,migrateState,compactClosedHistory,readState,applyCommand,inviteMember,listStores,listClosedLedger,listAudit} from './database.mjs';
import {createDemo,apply,businessDate,quote,summary,previewPartialRefund} from '../docs/engine.mjs';
const schema=readFileSync(new URL('./schema.sql',import.meta.url),'utf8');
const actor={uid:'tender-owner',email:'tender@example.test'},staff={uid:'tender-staff',email:'tender-staff@example.test'};
const args=(r,command)=>({expectedRevision:r.revision,historyRevision:r.historyRevision,operationId:crypto.randomUUID(),liveScope:true,command});
async function fixture(t,{withDeposit=true,withRefund=false}={}){
 const sqlite=new DatabaseSync(':memory:');t.after(()=>sqlite.close());sqlite.exec(schema);
 const db=databaseAdapter(sqlite),{store:{id}}=await createStore(db,actor,'合成・締め済み支払');
 const at=Date.now()-86400000,date=businessDate(at);let state=createDemo('closed',at);
 const step=command=>state=apply(state,command,at);
 step({type:'open',date,openingCash:10000});
 for(const tableId of ['a1','a2']){
  step({type:'seat',tableIds:[tableId],guests:1,setId:'set60'});
  const ticketId=state.tickets.at(-1).id;
  step({type:'order',ticketId,items:[{menuId:'highball',quantity:2,castIds:[]}]});
  if(withDeposit&&tableId==='a2')step({type:'deposit',ticketId,method:'cash',amount:1000});
  step({type:'settle',ticketId,payments:[{method:'cash',amount:quote(state,ticketId).remaining}]});
  if(withRefund&&tableId==='a2'){
    const ticket=state.tickets.at(-1),line=ticket.lines.find(row=>row.menuId==='highball'),refund=previewPartialRefund(state,ticket,line.id,at,1);
    step({type:'refundSettledLine',ticketId,lineId:line.id,refundQuantity:1,expectedQuantity:2,expectedRevision:ticket.settlementRevision??0,expectedPaymentsCorrectedAt:ticket.paymentsCorrectedAt??0,method:'cash',expectedAmount:refund.amount,expectedTotal:refund.totals.total,reason:'返金の合成試験'});
  }
  step({type:'depart',ticketId});
 }
 step({type:'close',actualCash:summary(state).expectedCash});
 let r=await migrateState(db,actor,id,{operationId:crypto.randomUUID(),snapshot:state});
 r=await compactClosedHistory(db,actor,id,{operationId:crypto.randomUUID(),expectedRevision:r.revision,reason:'正規化試験'});
 await inviteMember(db,actor,id,staff.email,'staff');await listStores(db,staff);return {sqlite,db,id,r,date};
}
const command=(state,date,ordinal=1)=>({type:'correctSettledTicketPayments',archiveDate:date,recordOrdinal:ordinal,ticketId:state.closedDays.find(row=>row.date===date).ticketSnapshots[ordinal].id,payments:[{method:'card',amount:state.closedDays.find(row=>row.date===date).ticketSnapshots[ordinal].payments.reduce((sum,row)=>sum+row.amount,0)}],reason:'支払内訳の帳簿訂正'});
const allRows=(db,id,table)=>db.prepare(`SELECT * FROM ${table} WHERE store_id=? ORDER BY 2,3,4`).all(id);
test('historical tender correction updates one normalized visit and day, leaves deposits and lines exact, and preserves current-day till',async t=>{
 const {sqlite,db,id,r:base,date}=await fixture(t),original=base.state.closedDays[0],target=original.ticketSnapshots[1];
 let r=await applyCommand(db,actor,id,args(base,{type:'open',date:new Date(Date.parse(date)+86400000).toISOString().slice(0,10),openingCash:12345}));
 const beforeFull=await readState(db,actor,id),today=structuredClone(r.liveScope.todayReport);
 const lines=allRows(sqlite,id,'np_closed_ledger_lines'),others=allRows(sqlite,id,'np_closed_ledger_tickets').filter(row=>row.ordinal!==1),
   unaffected=allRows(sqlite,id,'np_closed_ledger_tenders').filter(row=>row.record_ordinal!==1||row.tender_kind!=='payment');
 const action=command(beforeFull.state,date),request=args(r,action),cash=action.payments[0].amount;
 await assert.rejects(applyCommand(db,staff,id,request),{code:'forbidden'});
 await assert.rejects(applyCommand(db,actor,id,args(r,{...action,recordOrdinal:0})),{code:'tender-history-incomplete'});
 await assert.rejects(applyCommand(db,actor,id,args(r,{...action,payments:[{method:'card',amount:cash-1}]})),{code:'rejected-command'});
 assert.equal((await readState(db,actor,id)).revision,r.revision);
 r=await applyCommand(db,actor,id,request);
 assert.deepEqual(r.liveScope.todayReport,today);
 assert.deepEqual(allRows(sqlite,id,'np_closed_ledger_lines'),lines);
 assert.deepEqual(allRows(sqlite,id,'np_closed_ledger_tickets').filter(row=>row.ordinal!==1),others);
 assert.deepEqual(allRows(sqlite,id,'np_closed_ledger_tenders').filter(row=>row.record_ordinal!==1||row.tender_kind!=='payment'),unaffected);
 const full=await readState(db,actor,id),adjusted=full.state.closedDays[0],receipt=adjusted.ticketSnapshots[1];
 assert.deepEqual(receipt.lines,target.lines);assert.deepEqual(receipt.deposits,target.deposits);assert.deepEqual(receipt.settlement,target.settlement);
 assert.equal(adjusted.expectedCash,original.expectedCash-cash);assert.equal(adjusted.actualCash,original.actualCash);
 assert.equal(adjusted.discrepancy,adjusted.actualCash-adjusted.expectedCash);
 assert.equal(adjusted.payments.cash,original.payments.cash-cash);assert.equal(adjusted.payments.card,original.payments.card+cash);
 assert.deepEqual(adjusted.closeEvidence.original,original.closeEvidence.original);assert.equal(adjusted.closeEvidence.adjustments.at(-1).action,'correctSettledTicketPayments');assert.equal(adjusted.closeEvidence.adjustments.at(-1).auditId,request.operationId);
 assert.deepEqual(full.state.tickets,beforeFull.state.tickets);assert.deepEqual(full.state.stock,beforeFull.state.stock);
 assert.equal(adjusted.sales,original.sales);assert.deepEqual(adjusted.commission,original.commission);
 assert.ok((await listAudit(db,actor,id,{ticketId:target.id})).events.some(row=>row.reason===action.reason&&row.businessDate===date&&row.actor.id===actor.uid));
 await assert.rejects(listClosedLedger(db,actor,id,{date,kind:'day',revision:base.historyRevision}),{code:'ledger-updated'});
 const replay=await applyCommand(db,actor,id,request);assert.equal(replay.revision,r.revision);
 assert.deepEqual((await readState(db,actor,id)).state,full.state);
});
test('latest closed day updates both live cached receipt and authoritative archive; malformed archive commands fail closed',async t=>{
 const {db,id,r,date}=await fixture(t),before=r.state,action=command(before,date);
 for(const malformed of [{...action,archiveDate:'2026-99-99'},{...action,recordOrdinal:null},{...action,payments:[{method:'receivable',amount:action.payments[0].amount}]},{...action,reason:''}])
   await assert.rejects(applyCommand(db,actor,id,args(r,malformed)),error=>['invalid-command','reason-required'].includes(error.code));
 const result=await applyCommand(db,actor,id,args(r,action)),full=await readState(db,actor,id);
 const archived=full.state.closedDays[0].ticketSnapshots[1],cached=full.state.tickets.find(row=>row.id===action.ticketId);
 assert.deepEqual(archived.payments,cached.payments);assert.equal(result.liveScope.todayReport.expectedCash,full.state.closedDays[0].expectedCash);
 assert.equal(full.state.day.closingCash,before.day.closingCash);assert.deepEqual(full.state.tickets[0],before.tickets[0]);
});

test('archived partial-refunded receipt remains unsupported and the full data is unchanged',async t=>{
 const {db,id,r,date}=await fixture(t,{withDeposit:false,withRefund:true}),before=await readState(db,actor,id);
 assert.equal(before.state.partialRefunds.length,1);
 await assert.rejects(applyCommand(db,actor,id,args(r,command(before.state,date))),{code:'tender-history-unsupported'});
 assert.deepEqual(await readState(db,actor,id),before);
});
