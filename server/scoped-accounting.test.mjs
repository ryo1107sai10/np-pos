import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {apply,businessDate,createDemo,quote,summary,previewPartialRefund} from '../docs/engine.mjs';
import {getReportPeriod} from '../docs/report-period.mjs';
import {buildFreeeCsv} from '../docs/freee-export.mjs';
import {buildScopedAccounting,verifyScopedAccounting} from '../docs/scoped-accounting.mjs';
import {databaseAdapter} from './restore-drill.mjs';
import {createStore,migrateState,compactClosedHistory,compactCustomerMedia,readScopedAccountingRange,readState,inviteMember,listStores} from './database.mjs';

const schema=readFileSync(new URL('./schema.sql',import.meta.url),'utf8');
const owner={uid:'accounting-owner',email:'accounting-owner@example.test'},staff={uid:'accounting-staff',email:'accounting-staff@example.test'};
const at=Date.now()-4*86_400_000,actor={id:owner.uid,label:'合成管理者',role:'admin'};
function fixture(){
 let state=createDemo('closed',at),when=at;
 const start=businessDate(at),end=businessDate(at+86_400_000);
 const step=action=>{state=apply(state,action,when++,actor);};
 step({type:'saveCustomer',customer:{name:'顧客写真は出力しない',photo:'data:image/png;base64,'+'AAAA'.repeat(200)}});
 step({type:'open',date:start,openingCash:20000});
 step({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});const first=state.tickets[0].id;
 step({type:'order',ticketId:first,items:[{menuId:'highball',quantity:2}]});
 step({type:'deposit',ticketId:first,method:'cash',amount:1000});
 step({type:'settle',ticketId:first,payments:[{method:'card',amount:quote(state,first).remaining}]});
 step({type:'depart',ticketId:first});
 step({type:'seat',tableIds:['a2'],guests:1,setId:'set60'});const other=state.tickets.at(-1).id;
 step({type:'order',ticketId:other,items:[{menuId:'highball',quantity:2}]});
 step({type:'settle',ticketId:other,payments:[{method:'cash',amount:quote(state,other).remaining}]});step({type:'depart',ticketId:other});
 step({type:'recordCashMovement',kind:'expense',category:'supplies',amount:300,reason:'=備品購入, "領収書"\n記録',destination:'仕入先'});
 step({type:'recordCashMovement',kind:'deposit',category:'other',amount:400,reason:'誤入力',destination:''});
 const cash=state.cashMovements.at(-1).id;step({type:'voidCashMovement',movementId:cash,correctionReason:'複製のため取消'});
 step({type:'close',actualCash:summary(state).expectedCash});
 when=at+86_400_000;step({type:'open',date:end,openingCash:30000});
 step({type:'cancelSettlement',ticketId:first,mode:'actualRefund',reason:'隔離全額返金済み'});
 const closedOther=state.closedDays.find(day=>day.date===start).ticketSnapshots.find(ticket=>ticket.id===other);
 const line=closedOther.lines.find(row=>row.menuId==='highball'),refund=previewPartialRefund(state,closedOther,line.id,when,1);
 step({type:'refundSettledLine',ticketId:other,lineId:line.id,method:'cash',refundQuantity:1,expectedQuantity:2,expectedRevision:closedOther.settlementRevision??0,
   expectedPaymentsCorrectedAt:closedOther.paymentsCorrectedAt??0,expectedAmount:refund.amount,expectedTotal:refund.totals.total,reason:'隔離部分返金済み'});
 step({type:'close',actualCash:summary(state).expectedCash});
 delete state.auditLog;
 return {state,start,end};
}

test('range export from normalized V4 proves exact frozen tax and tenders, cross-day full/partial refund and cash journal; no lines or images read',async t=>{
 const sqlite=new DatabaseSync(':memory:');t.after(()=>sqlite.close());sqlite.exec(schema);
 const raw=databaseAdapter(sqlite),trace=[],db={...raw,prepare(sql){trace.push(sql);return raw.prepare(sql);}};
 const {state,start,end}=fixture(),{store:{id}}=await createStore(db,owner,'会計CSV隔離店');
 let r=await migrateState(db,owner,id,{operationId:crypto.randomUUID(),snapshot:state});
 r=await compactClosedHistory(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:r.revision,reason:'隔離正規化'});
 r=await compactCustomerMedia(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:r.revision,reason:'隔離画像分離'});
 const revision=r.revision,storeName='会計CSV隔離店',migrated=(await readState(db,owner,id)).state;
 const authorized=async(format)=>{trace.length=0;return readScopedAccountingRange(db,owner,id,{start,end,format},revision);};
 for(const format of ['daily','tickets']){
   const result=await authorized(format);assert.equal(result.source,'indexed');assert.equal(result.revision,revision);assert.equal(result.dayCount,2);
   const expected=buildFreeeCsv(getReportPeriod(state,{mode:'range',start,end}),{mode:format,storeName,storeId:id});
   assert.equal(result.csv,expected.csv);assert.equal(result.journalSales,expected.salesTotal);assert.equal(result.recordCount,expected.journalCount);
   assert.ok(result.csv.includes('実返金'));assert.ok(!result.csv.includes('売掛'));assert.ok(!result.csv.includes('顧客写真'));
   assert.ok(trace.every(sql=>!sql.includes('np_closed_ledger_lines')&&!sql.includes('np_customer_media')));
 }
 const cash=await authorized('cash');
 assert.equal(cash.csv,buildScopedAccounting(migrated,{start,end,format:'cash'},{source:'stored',revision,storeName,storeId:id}).csv);
 assert.ok(cash.csv.includes('取消済み'));assert.ok(cash.csv.includes("'=備品購入"));assert.equal(cash.cashTotals.expenses,300);assert.ok(trace.every(sql=>!sql.includes('np_closed_ledger_tickets')&&!sql.includes('np_closed_ledger_tenders')&&!sql.includes('np_customer_media')));
 await assert.rejects(readScopedAccountingRange(db,owner,id,{start,end,format:'daily'},revision-1),{code:'revision-conflict'});
 await inviteMember(db,owner,id,staff.email,'staff');await listStores(db,staff);
 await assert.rejects(readScopedAccountingRange(db,staff,id,{start,end,format:'daily'},revision),{status:403});
 const raced={...raw,prepare(sql){if(sql.includes('budget AS'))sqlite.prepare('UPDATE np_stores SET revision=revision+1 WHERE id=?').run(id);return raw.prepare(sql);}};
 await assert.rejects(readScopedAccountingRange(raced,owner,id,{start,end,format:'daily'},revision),{code:'ledger-accounting-stale'});
 sqlite.prepare('UPDATE np_stores SET revision=revision-1 WHERE id=?').run(id);
 const row=sqlite.prepare('SELECT * FROM np_closed_ledger_tenders WHERE store_id=? LIMIT 1').get(id);
 sqlite.prepare('UPDATE np_closed_ledger_tenders SET amount_yen=amount_yen+1 WHERE store_id=? AND business_date=? AND record_ordinal=? AND tender_kind=? AND ordinal=?').run(id,row.business_date,row.record_ordinal,row.tender_kind,row.ordinal);
 await assert.rejects(authorized('tickets'),{code:'ledger-incomplete'});
 sqlite.prepare('UPDATE np_closed_ledger_tenders SET amount_yen=? WHERE store_id=? AND business_date=? AND record_ordinal=? AND tender_kind=? AND ordinal=?').run(row.amount_yen,id,row.business_date,row.record_ordinal,row.tender_kind,row.ordinal);
 sqlite.prepare("UPDATE np_closed_ledger_days SET day_payload=json_set(day_payload,'$.cashOut',10000000) WHERE store_id=? AND business_date=?").run(id,start);
 await assert.rejects(authorized('cash'),{code:'ledger-accounting-calculation'});
 // SQL rejects an abnormally large selected header set before transferring
 // its payloads. Restore the proper source row first, then corrupt only the
 // test database beyond the ordinary schema limits.
 sqlite.exec('PRAGMA ignore_check_constraints=ON');
 sqlite.prepare("UPDATE np_closed_ledger_days SET day_payload=json_set(day_payload,'$.padding',?) WHERE store_id=?").run('a'.repeat(2_200_000),id);
 await assert.rejects(authorized('cash'),{code:'ledger-accounting-range-size'});

});

test('closing-only exports refuse hidden tender totals, incomplete days, malformed or unbalanced client CSV',()=>{
 const {state,start,end}=fixture();
 const r=buildScopedAccounting(state,{start,end,format:'tickets'});
 assert.throws(()=>verifyScopedAccounting({...r,recordCount:r.recordCount+1}),/取得結果/);
 assert.throws(()=>verifyScopedAccounting({...r,journalSales:r.journalSales+1}),/取得結果/);
 const cash=buildScopedAccounting(state,{start,end,format:'cash'});
 assert.throws(()=>verifyScopedAccounting({...cash,cashTotals:{...cash.cashTotals,expenses:cash.cashTotals.expenses+1}}),/取得結果/);
 const byMethod=structuredClone(state),header=byMethod.closedDays.find(day=>day.date===start);
 header.payments.cash+=1;header.payments.card-=1;
 assert.throws(()=>buildScopedAccounting(byMethod,{start,end,format:'tickets'}),/一致しません/);
 const wrongRefund=structuredClone(state);wrongRefund.cancelledSettlements[0].refundPayments.cash+=1;wrongRefund.cancelledSettlements[0].refundPayments.card-=1;
 assert.throws(()=>buildScopedAccounting(wrongRefund,{start,end,format:'daily'}),/一致しません/);
 assert.throws(()=>buildScopedAccounting(wrongRefund,{start,end,format:'cash'}),/一致しません/);

 const edited=structuredClone(state);edited.closedDays.find(day=>day.date===start).receivableSales=1;
 assert.throws(()=>buildScopedAccounting(edited,{start,end,format:'daily'}),/非表示の決済区分/);
 delete edited.closedDays[0].ticketSnapshots;assert.throws(()=>buildScopedAccounting(edited,{start,end,format:'tickets'}));
 const next=businessDate(at+2*86_400_000),opened=apply(state,{type:'open',date:next,openingCash:20000},at+2*86_400_000,actor);
 assert.equal(buildScopedAccounting(opened,{start:next,end:next,format:'daily'}).dayCount,0);
});
