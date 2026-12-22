import {ApiError,requireCondition} from './policy.mjs';
import {prepared,readRows} from './db-queries.mjs';
import {nativeActiveStatus,readFocusedNativeTicket,verifyNativeTicketCoverage,focusedTicketLimit,maxNativeTicketBytes,targetedTicketThreshold} from './live-ticket-ledger.mjs';
import {getTicketAutoExtensionAt} from '../docs/auto-extension.mjs';
import {archivedTenderCommand} from '../docs/scoped-tender.mjs';
import {scopedSettlementIntent,targetedPaidReceiptCommands} from '../docs/scoped-settlement.mjs';
import {quote,summary} from '../docs/engine.mjs';

export const targetedVisitTables=[
 {name:'np_live_visit_scope',columns:['ticket_id','native_bytes','table_count','total_yen','remaining_yen','resumed_at','paused_at','pause_source','discount_pending','sales','guests','tickets','receivable_sales','deposits_applied','cash_tender','card_tender','qr_tender','cash_deposit','card_deposit','qr_deposit']},
 {name:'np_live_visit_active_tables',columns:['ticket_id','table_id','ordinal']}
];
export const targetedVisitBackupCondition="EXISTS(SELECT 1 FROM np_state_chunks marker WHERE marker.store_id=? AND marker.position=0 AND substr(marker.payload,1,19) IN ('NP-POS-SECTIONS-VD'||char(10),'NP-POS-SECTIONS-VE'||char(10),'NP-POS-SECTIONS-VF'||char(10),'NP-POS-SECTIONS-VG'||char(10),'NP-POS-SECTIONS-VH'||char(10),'NP-POS-SECTIONS-VI'||char(10),'NP-POS-SECTIONS-VJ'||char(10)))";
const methods=['cash','card','qr'],numeric=x=>Number.isSafeInteger(x)&&x>=0;
const fail=()=>new ApiError(503,'targeted-visit-incomplete','利用中の卓・伝票一覧の整合性を確認できません。元データは保持されています。');
const check=x=>{if(!x)throw fail();};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const isId=x=>typeof x==='string'&&x.length>0&&x.length<=256;
function scopeRows(state,row,deepRelationsMode=false,printLedgerMode=false){
 const ticket=row.value;if(!nativeActiveStatus(ticket))return [null,[]];
 requireCondition(row.logicalBytes<=(printLedgerMode?maxNativeTicketBytes:focusedTicketLimit(deepRelationsMode)),413,'native-ticket-query-size','個別伝票の保存上限を超えています。元の伝票は変更しません。');
 check(isId(ticket.id)&&Array.isArray(ticket.tableIds)&&ticket.tableIds.length>0&&ticket.tableIds.every(isId)&&new Set(ticket.tableIds).size===ticket.tableIds.length);
 const isolated={...state,tickets:[ticket],cashMovements:[],movements:[],cancelledSettlements:[],partialRefunds:[],recoveryTotalsForDay:{cash:0,card:0,qr:0},recoveryRowsForDay:[]};
 delete isolated.npActiveTicketRollup;delete isolated.npTargetedRollup;
 const q=quote(isolated,ticket.id),s=summary(isolated);
 const facts=[ticket.id,row.logicalBytes,ticket.tableIds.length,q.total,q.remaining,ticket.autoExtensionResumedAt??null,
 ticket.autoExtensionPausedAt??null,ticket.autoExtensionPauseSource??null,ticket.discountRequest?1:0,s.sales,s.guests,s.tickets,s.receivableSales,s.depositsApplied,
 ...methods.map(m=>s.tenderPayments[m]),...methods.map(m=>s.depositsReceived[m])];
 check(facts.slice(1,5).every(numeric)&&facts.slice(8).every(numeric)&&[facts[5],facts[6]].every(x=>x===null||numeric(x))&&(facts[7]===null||typeof facts[7]==='string'));
 return [facts,ticket.tableIds.map((id,i)=>[ticket.id,id,i])];
}
function batchInsert(db,storeId,table,rows,condition,args){
 const out=[];for(let i=0;i<rows.length;i+=100){
  const chunk=rows.slice(i,i+100);
  out.push(prepared(db,`INSERT INTO ${table.name}(store_id,${table.columns.join(',')}) SELECT ?,${table.columns.map((_,n)=>`json_extract(value,'$[${n}]')`).join(',')} FROM json_each(?) WHERE ${condition}`,storeId,JSON.stringify(chunk),...args));
 }return out;
}
export function writeTargetedVisitRows(db,storeId,state,storage,condition,args){
 if(!storage.ticketEntry?.targeted)return [];
 if(storage.ticketReset||state.day.status==='closed')return [prepared(db,`DELETE FROM np_live_visit_scope WHERE store_id=? AND ${condition}`,storeId,...args)];
 const ids=new Set([...(storage.ticketRemoved??[]),...(storage.ticketChanges??[]).map(change=>(change.after??change.before).ticketId)]);
 const out=[],all=[...ids];
 for(let i=0;i<all.length;i+=300)out.push(prepared(db,`DELETE FROM np_live_visit_scope WHERE store_id=? AND ticket_id IN(SELECT value FROM json_each(?)) AND ${condition}`,storeId,JSON.stringify(all.slice(i,i+300)),...args));
 const facts=[],tables=[];
 for(const row of storage.ticketRows??[])if(ids.has(row.id)&&nativeActiveStatus(row.value)){
  const [fact,relations]=scopeRows(state,row,storage.deepRelationsMode,storage.printLedgerMode);facts.push(fact);tables.push(...relations);
 }
 return [...out,...batchInsert(db,storeId,targetedVisitTables[0],facts,condition,args),...batchInsert(db,storeId,targetedVisitTables[1],tables,condition,args)];
}
function access(actor,current){return actor?`SELECT s.id FROM np_stores s JOIN np_store_access m ON m.store_id=s.id AND m.uid=? AND m.role=? LEFT JOIN np_member_role_profiles p ON p.store_id=s.id AND p.uid=m.uid WHERE s.id=? AND s.revision=? AND p.profile_id IS ?`:'SELECT id FROM np_stores WHERE id=? AND revision=?';}
function accessArgs(actor,storeId,current){return actor?[actor.uid,current.role,storeId,current.revision,current.profileId??null]:[storeId,current.revision];}
const zero=()=>({cash:0,card:0,qr:0});
export function updateTargetedRollup(current){
 const roll={sales:0,guests:0,tickets:0,receivableSales:0,depositsApplied:0,tenderPayments:zero(),depositsReceived:zero(),commission:[]};
 for(const ticket of current.state.tickets)if(ticket.npTargetStub===true){
  const row=current.storage.targetedFacts.get(ticket.id);check(row);
  const [sales,guests,tickets,receivableSales,depositsApplied,cashTender,cardTender,qrTender,cashDeposit,cardDeposit,qrDeposit]=row.slice(9);
  for(const [k,n] of Object.entries({sales,guests,tickets,receivableSales,depositsApplied}))roll[k]+=n;
  for(const [k,n] of Object.entries({cash:cashTender,card:cardTender,qr:qrTender}))roll.tenderPayments[k]+=n;
  for(const [k,n] of Object.entries({cash:cashDeposit,card:cardDeposit,qr:qrDeposit}))roll.depositsReceived[k]+=n;
 }
 current.state.npTargetedRollup=roll;return current;
}
export async function prepareTargetedVisitScope(db,actor,storeId,current){
 if(!current.storage?.targetedTicketsOmitted)return current;
 const entry=current.storage.ticketEntry;await verifyNativeTicketCoverage(db,storeId,current.revision,entry);
 const rows=await readRows(db,`WITH access AS (${access(actor,current)}),
 tender AS (SELECT t.ticket_id,
 SUM(CASE WHEN t.tender_kind='payment' AND t.method='cash' THEN t.amount_yen ELSE 0 END) ct,
 SUM(CASE WHEN t.tender_kind='payment' AND t.method='card' THEN t.amount_yen ELSE 0 END) dt,
 SUM(CASE WHEN t.tender_kind='payment' AND t.method='qr' THEN t.amount_yen ELSE 0 END) qt,
 SUM(CASE WHEN t.tender_kind='deposit' AND t.method='cash' THEN t.amount_yen+COALESCE(t.card_fee_yen,0) ELSE 0 END) cd,
 SUM(CASE WHEN t.tender_kind='deposit' AND t.method='card' THEN t.amount_yen+COALESCE(t.card_fee_yen,0) ELSE 0 END) dd,
 SUM(CASE WHEN t.tender_kind='deposit' AND t.method='qr' THEN t.amount_yen+COALESCE(t.card_fee_yen,0) ELSE 0 END) qd,
 SUM(CASE WHEN t.tender_kind='deposit' THEN t.amount_yen+COALESCE(t.card_fee_yen,0) ELSE 0 END) deposits
 FROM access a JOIN np_live_visits h ON h.store_id=a.id AND h.status IN ('open','paid')
 JOIN np_live_visit_tenders t ON t.store_id=h.store_id AND t.ticket_id=h.ticket_id GROUP BY t.ticket_id),
 active AS (
 SELECT h.*,s.native_bytes,s.table_count,s.total_yen,s.remaining_yen,s.resumed_at,s.paused_at,s.pause_source,s.discount_pending,s.sales,s.guests AS settled_guests,s.tickets,s.receivable_sales,s.deposits_applied,s.cash_tender,s.card_tender,s.qr_tender,s.cash_deposit,s.card_deposit,s.qr_deposit
 FROM access a JOIN np_live_visits h ON h.store_id=a.id JOIN np_live_visit_scope s ON s.store_id=h.store_id AND s.ticket_id=h.ticket_id LEFT JOIN tender t ON t.ticket_id=h.ticket_id
 WHERE h.status IN ('open','paid') AND h.logical_bytes=s.native_bytes AND (h.status='open' OR h.settlement_total_yen=s.total_yen)
 AND s.cash_tender=COALESCE(t.ct,0) AND s.card_tender=COALESCE(t.dt,0) AND s.qr_tender=COALESCE(t.qt,0)
 AND s.cash_deposit=COALESCE(t.cd,0) AND s.card_deposit=COALESCE(t.dd,0) AND s.qr_deposit=COALESCE(t.qd,0)
 AND s.deposits_applied=CASE WHEN h.status='paid' THEN COALESCE(t.deposits,0) ELSE 0 END),
 checks AS (SELECT
 (SELECT COUNT(*) FROM np_live_visit_scope s WHERE s.store_id=a.id) factCount,
 (SELECT COUNT(*) FROM np_live_visit_active_tables t WHERE t.store_id=a.id) tableCount,
 (SELECT COUNT(*) FROM np_live_visits h JOIN np_live_visit_fields f ON f.store_id=h.store_id AND f.ticket_id=h.ticket_id AND f.record_kind='ticket' AND f.record_key=h.ticket_id AND f.field_name='tableIds' AND f.value_kind='array' AND f.parent_ordinal=0
 JOIN np_live_visit_fields c ON c.store_id=f.store_id AND c.ticket_id=f.ticket_id AND c.record_kind='ticket' AND c.record_key=h.ticket_id AND c.parent_ordinal=f.ordinal AND c.value_kind='string'
 WHERE h.store_id=a.id AND h.status IN ('open','paid')) nativeTables,
 (SELECT COUNT(*) FROM np_live_visit_active_tables t JOIN np_live_visit_fields f ON f.store_id=t.store_id AND f.ticket_id=t.ticket_id AND f.record_kind='ticket' AND f.record_key=t.ticket_id AND f.field_name='tableIds' AND f.value_kind='array' AND f.parent_ordinal=0
 WHERE t.store_id=a.id AND EXISTS(SELECT 1 FROM np_live_visit_fields c WHERE c.store_id=t.store_id AND c.ticket_id=t.ticket_id AND c.record_kind='ticket' AND c.record_key=t.ticket_id AND c.parent_ordinal=f.ordinal AND c.value_kind='string' AND c.value_text=t.table_id)) matchedTables
 FROM access a)
 SELECT 'meta' kind,json_array(factCount,tableCount,matchedTables,nativeTables) payload,0 seq FROM checks
 UNION ALL SELECT 'visit',json_array(h.ticket_id,h.ordinal,h.ticket_number,h.status,h.guests,h.created_at,h.ends_at,h.settled_at,h.native_bytes,h.table_count,h.total_yen,h.remaining_yen,h.resumed_at,h.paused_at,h.pause_source,h.discount_pending,h.sales,h.settled_guests,h.tickets,h.receivable_sales,h.deposits_applied,h.cash_tender,h.card_tender,h.qr_tender,h.cash_deposit,h.card_deposit,h.qr_deposit,
 json(COALESCE((SELECT json_group_array(table_id) FROM (SELECT table_id FROM np_live_visit_active_tables t WHERE t.store_id=h.store_id AND t.ticket_id=h.ticket_id ORDER BY ordinal)),'[]')),
 json((SELECT json_group_array(json_array(f.value_kind,f.value_text)) FROM np_live_visit_fields f
 WHERE f.store_id=h.store_id AND f.ticket_id=h.ticket_id AND f.record_kind='ticket' AND f.record_key=h.ticket_id AND f.parent_ordinal=0 AND f.field_name='checkoutRequestedAt'))),h.ordinal+1 FROM active h ORDER BY seq`,...accessArgs(actor,storeId,current));
 const meta=rows.find(row=>row.kind==='meta');requireCondition(meta,409,'targeted-visit-stale','営業データの保存版が更新されました。');
 const [n,tableCount,matched,nativeTables]=JSON.parse(meta.payload),visits=rows.filter(row=>row.kind==='visit');
 check(n===entry.active.ticketCount&&visits.length===n&&matched===tableCount&&nativeTables===tableCount&&n<=10000);
 const tableIds=new Set(current.state.tables.map(row=>row.id)),used=new Set(),facts=new Map(),stubs=[];let totalBytes=0,actualTables=0;
 for(const row of visits){
  const [id,ordinal,number,status,guests,createdAt,endsAt,settledAt,nativeBytes,count,total,remaining,resumedAt,pausedAt,pauseSource,pending,sales,settledGuests,tickets,receivable,depositsApplied,ct,dt,qt,cd,dd,qd,tables,requests]=JSON.parse(row.payload);
  check(isId(id)&&!facts.has(id)&&['open','paid'].includes(status)&&[ordinal,number,guests,createdAt,endsAt,nativeBytes,count,total,remaining,pending,sales,settledGuests,tickets,receivable,depositsApplied,ct,dt,qt,cd,dd,qd].every(numeric)&&nativeBytes<=(current.storage.printLedgerMode?maxNativeTicketBytes:focusedTicketLimit(current.storage.deepRelationsMode))&&Array.isArray(tables)&&tables.length===count&&tables.every(x=>tableIds.has(x)&&!used.has(x)));
  check(status==='paid'?tickets===1&&sales===total&&remaining===0&&numeric(settledAt):tickets===0&&sales===0);
  const requestedAt=requests.length===1?Number(requests[0][1]):undefined;
  check(requests.length===0||requests.length===1&&status==='open'&&requests[0][0]==='number'&&numeric(requestedAt)&&String(requestedAt)===requests[0][1]);
  for(const x of tables)used.add(x);check(used.size===actualTables+count);actualTables+=count;totalBytes+=nativeBytes;
  facts.set(id,[id,nativeBytes,count,total,remaining,resumedAt,pausedAt,pauseSource,pending,sales,settledGuests,tickets,receivable,depositsApplied,ct,dt,qt,cd,dd,qd]);
  stubs.push({id,number,status,guests,createdAt,endsAt,settledAt,tableIds:tables,lines:[],payments:[],deposits:[],settlement:status==='paid'?{total,commission:[],commissionDetails:[]}:null,npTargetStub:true,npFloorQuote:{total,remaining},...(resumedAt!==null&&{autoExtensionResumedAt:resumedAt}),...(pausedAt!==null&&{autoExtensionPausedAt:pausedAt,autoExtensionPauseSource:pauseSource}),...(pending&&{discountRequest:{id:'pending'}}),...(requestedAt!==undefined&&{checkoutRequestedAt:requestedAt})});
 }
 check(totalBytes===entry.active.recordBytes&&actualTables===tableCount);
 current.storage.targetedFacts=facts;current.storage.targetedStubs=stubs;current.state={...current.state,tickets:stubs};return updateTargetedRollup(current);
}
export const targetedVisitCommands=new Set([...targetedPaidReceiptCommands,'open','close','seat','move','order','extend','extendOverdue','deposit','settle','depart','syncAutoExtensions','pauseVisitAutoExtension','resumeVisitAutoExtension','setTableAutoExtension','saveTicketNote','setCheckoutRequest','serve','kitchenStage','recordCashMovement','editCashMovement','voidCashMovement','issuePrintDocument','recordPrintResult','stockAdjust','recordStockOperation','setMenuSoldOut','discount','approveDiscount','rejectDiscount','adjustTicketEnd','adjustTicketGuests','editTicketLine','cancelTicketExtension','cancelLine','void','editDeposit','cancelDeposit','setTicketCustomer','setTicketCompanion','saveCustomer','saveFloorBooking','markFloorBookingArrival','closeFloorBooking']);
export async function focusTargetedVisit(db,actor,storeId,current,id,{required=false,projectLegacy=true}={}){
 if(!current.storage?.targetedTicketsOmitted)return current;
 const stub=current.storage.targetedStubs.find(row=>row.id===id);
 if(!stub){if(required)throw new ApiError(409,'native-ticket-focus','利用中の伝票を選択してください。');return current;}
 const row=await readFocusedNativeTicket(db,actor,storeId,current,current.storage.ticketEntry,id,{projectLegacy:projectLegacy&&current.storage.targetedFacts.get(id)?.[1]>=targetedTicketThreshold});
 const [fact,relations]=scopeRows(current.state,row,current.storage.deepRelationsMode,current.storage.printLedgerMode);
 check(same(fact,current.storage.targetedFacts.get(id))&&same(relations.map(v=>v[1]),stub.tableIds));
 const loaded=new Map((current.storage.ticketRows??[]).map(row=>[row.id,row]));loaded.set(id,row);
 current.storage.ticketRows=[...loaded.values()].sort((a,b)=>a.ordinal-b.ordinal);
 current.state={...current.state,tickets:current.state.tickets.map(ticket=>ticket.id===id?row.value:ticket)};
 return updateTargetedRollup(current);
}
export async function prepareTargetedCommand(db,actor,storeId,current,command,now=Date.now()){
 if(!current.storage?.targetedTicketsOmitted)return current;
 requireCondition(targetedVisitCommands.has(command.type),409,'targeted-visit-command','利用中の伝票が大容量のため、この操作は個別処理の対応範囲外です。');
 // Each command receives one full selected record. Non-target references are
 // read-only floor stubs, verified on return before any writes.
 current.storage.ticketRows=[];current.state={...current.state,tickets:current.storage.targetedStubs};
 updateTargetedRollup(current);
 const intent=scopedSettlementIntent(current.state,command);
 let id=archivedTenderCommand(command)?null:intent?.ticketId??command.ticketId??null;
 if(command.type==='setTableAutoExtension')id=current.state.tickets.find(row=>row.tableIds.includes(command.tableId))?.id??null;
 if(command.type==='syncAutoExtensions')id=current.state.tickets.find(row=>{const at=getTicketAutoExtensionAt(current.state,row);return at!==null&&at<=now;})?.id??null;
 const projectLegacy=new Set(['order','extend','extendOverdue','syncAutoExtensions','deposit','settle','move','pauseVisitAutoExtension','resumeVisitAutoExtension','setTableAutoExtension','saveTicketNote','setCheckoutRequest','discount','approveDiscount','rejectDiscount','adjustTicketEnd','setTicketCustomer','setTicketCompanion','issuePrintDocument']);
 if(current.storage.streamedArchiveMode)for(const type of [...targetedPaidReceiptCommands,'depart','serve','kitchenStage','cancelLine','editTicketLine','cancelTicketExtension','adjustTicketGuests','void','editDeposit','cancelDeposit'])projectLegacy.add(type);
 if(id!==null)await focusTargetedVisit(db,actor,storeId,current,id,{required:true,projectLegacy:projectLegacy.has(command.type)});
 return current;
}
export function finalizeTargetedCommand(current,next){
 if(!current.storage?.targetedTicketsOmitted)return next;
 const before=current.state.tickets.filter(row=>row.npTargetStub===true);
 const after=next.tickets.filter(row=>row.npTargetStub===true);
 check(same(before,after));
 const result={...next,tickets:next.tickets.filter(row=>row.npTargetStub!==true)};
 delete result.npTargetedRollup;return result;
}

export function validateTargetedVisitRestore(sqlite,storeId,state,storage){
 const expected=[[],[]];
 if(storage?.ticketEntry?.targeted&&state.day.status==='open')for(const row of storage.ticketRows??[])if(nativeActiveStatus(row.value)){
  const [fact,tables]=scopeRows(state,row,storage.deepRelationsMode,storage.printLedgerMode);expected[0].push(fact);expected[1].push(...tables);
 }
 for(const [i,table] of targetedVisitTables.entries()){
  const actual=sqlite.prepare(`SELECT ${table.columns.join(',')} FROM ${table.name} WHERE store_id=?`).all(storeId).map(row=>table.columns.map(c=>row[c]));
  const canonical=rows=>rows.map(JSON.stringify).sort();check(same(canonical(actual),canonical(expected[i])));
 }
}
