import {openLineExtensions,closedLineExtensions,archiveLinePayloadSql,hydrateArchiveLinePayload,normalizeArchiveExtensions,writeProjectedArchiveExtensions,appendArchiveExtensions,verifyOpenExtensionCoverage} from './archive-line-extensions.mjs';
import {ApiError,requireCondition} from './policy.mjs';
import {prepared,readRows,resultRow} from './db-queries.mjs';
import {archiveTicketSnapshot,summary} from '../docs/engine.mjs';
import {buildArchiveProjection} from '../docs/archive-history.mjs';
import {closedLedgerTables,normalizeClosedLedgerDay} from './closed-ledger.mjs';

const bytes=value=>new TextEncoder().encode(value).byteLength;
const fail=()=>new ApiError(503,'active-archive-incomplete','営業中の完了伝票と集計台帳に不一致があります。元データは保持されています。');
const supported=condition=>{if(!condition)throw fail();};
const int=value=>Number.isSafeInteger(value);
const terminal=value=>['departed','void'].includes(value?.status);
const methods=['cash','card','qr'];
const zero=()=>Object.fromEntries(methods.map(k=>[k,0]));
export const openArchiveTables={
 tickets:{name:'np_open_archive_tickets',columns:closedLedgerTables.tickets.columns},
 lines:{name:'np_open_archive_lines',columns:closedLedgerTables.lines.columns},
 tenders:{name:'np_open_archive_tenders',columns:closedLedgerTables.tenders.columns},
 facts:{name:'np_open_archive_facts',columns:['business_date','ordinal','native_bytes','snapshot_bytes','sales','guests','tickets','receivable_sales','deposits_applied','cash_tender','card_tender','qr_tender','cash_deposit','card_deposit','qr_deposit','commission_count','summary']},
 commission:{name:'np_open_archive_commission',columns:['business_date','ordinal','cast_id','cast_position','sales','amount','points_units']},
};
const tables=openArchiveTables;
export const activeArchiveBackupCondition=`EXISTS (SELECT 1 FROM np_state_chunks marker WHERE marker.store_id=? AND marker.position=0 AND substr(marker.payload,1,19) IN ('NP-POS-SECTIONS-VC'||char(10),'NP-POS-SECTIONS-VD'||char(10),'NP-POS-SECTIONS-VE'||char(10),'NP-POS-SECTIONS-VF'||char(10),'NP-POS-SECTIONS-VG'||char(10),'NP-POS-SECTIONS-VH'||char(10),'NP-POS-SECTIONS-VI'||char(10),'NP-POS-SECTIONS-VJ'||char(10)))`;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function prepareReceipt(state,row){
 const ticket=row.value,date=state.day.date,ordinal=row.ordinal,snapshot=archiveTicketSnapshot(state,ticket);
 const isolated={...state,tickets:[ticket],cashMovements:[],movements:[],cancelledSettlements:[],partialRefunds:[],recoveryTotalsForDay:zero(),recoveryRowsForDay:[]};
 delete isolated.npActiveTicketRollup;delete isolated.npTargetedRollup;
 const totals=summary(isolated),normalized=normalizeClosedLedgerDay({day:{date,ticketSnapshots:[snapshot]},cancellations:[]});
 supported(normalized?.tickets.length===1&&['departed','void'].includes(ticket.status)&&totals.tickets===(ticket.status==='departed'?1:0));
 normalized.tickets[0][1]=ordinal;
 for(const key of ['lines','tenders'])for(const child of normalized[key])child[1]=ordinal;
 const projection=buildArchiveProjection({closedDays:[{date,ticketSnapshots:[snapshot],sales:totals.sales,tickets:totals.tickets,guests:totals.guests}],cancelledSettlements:[]}).entries.get(date);
 supported(projection?.tickets.length===1);
 const commission=totals.commission.map((v,pos)=>[date,ordinal,v.castId,pos,v.sales,v.amount,Math.round(v.points*1000)]);
 const omittedBytes=row.records?.reduce((n,r)=>n+(r.omittedBytes??0),0)??0;
 const fact=[date,ordinal,row.logicalBytes,bytes(JSON.stringify(snapshot))+omittedBytes,totals.sales,totals.guests,totals.tickets,totals.receivableSales,totals.depositsApplied,
 ...methods.map(m=>totals.tenderPayments[m]),...methods.map(m=>totals.depositsReceived[m]),commission.length,JSON.stringify({...projection.tickets[0],ordinal})];
 supported(fact.slice(1,-1).every(int)&&commission.every(row=>row.slice(3).every(int)));
 return {tickets:normalized.tickets,lines:normalized.lines,tenders:normalized.tenders,facts:[fact],commission,snapshot};
}
function batchInsert(db,storeId,table,rows,condition,args){
 const out=[];let pending=[],size=2;const flush=()=>{if(!pending.length)return;out.push(prepared(db,`INSERT INTO ${table.name}(store_id,${table.columns.join(',')}) SELECT ?,${table.columns.map((_,i)=>`json_extract(value,'$[${i}]')`).join(',')} FROM json_each(?) WHERE ${condition}`,storeId,'['+pending.join(',')+']',...args));pending=[];size=2;};
 for(const row of rows){const json=JSON.stringify(row),n=bytes(json)+1;if(n>179998)throw fail();if(pending.length&&(size+n>180000||pending.length>=400))flush();pending.push(json);size+=n;}flush();return out;
}
export function writeActiveArchiveRows(db,storeId,state,previousState,storage,previousStorage,condition,args){
 if(!storage.activeTicketMode)return [];
 if(state.day.status==='closed'||storage.ticketReset||previousState?.day?.date!==state.day.date)
  return [prepared(db,`DELETE FROM np_open_archive_tickets WHERE store_id=? AND ${condition}`,storeId,...args)];
 const ids=new Set([...(storage.ticketRemoved??[]),...(storage.ticketChanges??[]).map(change=>(change.after??change.before).ticketId)]);
 // In full-state compatibility mode old master labels can still change.
 // Refresh the staged snapshot then so close has identical receipt labels.
 if(!previousStorage?.activeTicketsOmitted&&(!same(previousState?.tables,state.tables)||!same(previousState?.cast,state.cast)||!same(previousState?.archivedCast,state.archivedCast)))
  for(const row of storage.ticketRows??[])if(terminal(row.value))ids.add(row.id);
 const out=[],all=[...ids];for(let i=0;i<all.length;i+=300)out.push(prepared(db,`DELETE FROM np_open_archive_tickets WHERE store_id=? AND ticket_id IN(SELECT value FROM json_each(?)) AND ${condition}`,storeId,JSON.stringify(all.slice(i,i+300)),...args));
 const groups=Object.fromEntries(Object.keys(tables).map(k=>[k,[]])),projected=[],terminalRows=[];
 for(const row of storage.ticketRows??[])if(ids.has(row.id)&&terminal(row.value)){
  const receipt=prepareReceipt(state,row);for(const key of Object.keys(tables))groups[key].push(...receipt[key]);terminalRows.push(row);if(row.projectedLegacy){supported(storage.streamedArchiveMode);projected.push({row,snapshot:receipt.snapshot});}
 }
 for(const [key,table] of Object.entries(tables))out.push(...batchInsert(db,storeId,table,groups[key],condition,args));
 if(storage.streamedArchiveMode&&terminalRows.length){
  for(const {row,snapshot} of projected)out.push(...writeProjectedArchiveExtensions(db,storeId,state.day.date,row,snapshot,condition,args));
  if(groups.lines.some(line=>Object.hasOwn(JSON.parse(line.at(-1)),'legacyExtension')))out.push(...normalizeArchiveExtensions(db,storeId,openLineExtensions,condition,args,{date:state.day.date}));
 }
 return out;
}
// Exact store membership/revision fence. Archived bodies are never returned to
// the live workspace; only independently indexed counts, sums and commission.
function accessSql(actor,current){return actor?`SELECT s.id FROM np_stores s JOIN np_store_access m ON m.store_id=s.id AND m.uid=? AND m.role=?
 LEFT JOIN np_member_role_profiles p ON p.store_id=s.id AND p.uid=m.uid WHERE s.id=? AND s.revision=? AND p.profile_id IS ?`:'SELECT id FROM np_stores WHERE id=? AND revision=?';}
function accessArgs(actor,storeId,current){return actor?[actor.uid,current.role,storeId,current.revision,current.profileId??null]:[storeId,current.revision];}
export async function readActiveArchiveRollup(db,actor,storeId,current){
 const date=current.state.day.date,entry=current.storage.ticketEntry,args=accessArgs(actor,storeId,current);
 if(current.storage.streamedArchiveMode)await verifyOpenExtensionCoverage(db,storeId,current.revision,date);
 requireCondition(current.storage.activeTicketMode&&current.storage.activeTicketsOmitted&&current.state.day.status==='open',409,'active-archive-scope','営業中の対象伝票を確認してください。');
 const rows=await readRows(db,`WITH access AS (${accessSql(actor,current)}), scope AS (SELECT id,? AS day FROM access),
 tenderTotals AS (SELECT t.record_ordinal,
 SUM(CASE WHEN t.tender_kind='deposit' THEN t.amount_yen+COALESCE(t.card_fee_yen,0) ELSE 0 END) depositsApplied,
 SUM(CASE WHEN t.tender_kind='payment' AND t.method='cash' THEN t.amount_yen ELSE 0 END) cashTender,
 SUM(CASE WHEN t.tender_kind='payment' AND t.method='card' THEN t.amount_yen ELSE 0 END) cardTender,
 SUM(CASE WHEN t.tender_kind='payment' AND t.method='qr' THEN t.amount_yen ELSE 0 END) qrTender,
 SUM(CASE WHEN t.tender_kind='deposit' AND t.method='cash' THEN t.amount_yen+COALESCE(t.card_fee_yen,0) ELSE 0 END) cashDeposit,
 SUM(CASE WHEN t.tender_kind='deposit' AND t.method='card' THEN t.amount_yen+COALESCE(t.card_fee_yen,0) ELSE 0 END) cardDeposit,
 SUM(CASE WHEN t.tender_kind='deposit' AND t.method='qr' THEN t.amount_yen+COALESCE(t.card_fee_yen,0) ELSE 0 END) qrDeposit
 FROM scope a JOIN np_open_archive_tenders t ON t.store_id=a.id AND t.business_date=a.day GROUP BY t.record_ordinal),
 meta AS (SELECT
 (SELECT COUNT(*) FROM np_live_visits h WHERE h.store_id=a.id AND h.status IN ('departed','void')) AS expected,
 (SELECT COUNT(*) FROM np_live_visits h WHERE h.store_id=a.id AND h.status NOT IN ('open','paid','departed','void','cancelled')) AS unexpected,
 (SELECT COUNT(*) FROM np_open_archive_tickets h WHERE h.store_id=a.id) AS stageCount,
 (SELECT COUNT(*) FROM np_open_archive_tickets h JOIN np_live_visits v ON v.store_id=h.store_id AND v.ticket_id=h.ticket_id AND v.ordinal=h.ordinal
 JOIN np_open_archive_facts f ON f.store_id=h.store_id AND f.business_date=h.business_date AND f.ordinal=h.ordinal
 LEFT JOIN tenderTotals t ON t.record_ordinal=h.ordinal
 WHERE h.store_id=a.id AND h.business_date=a.day AND h.record_kind='visit' AND v.status=h.status AND v.status IN ('departed','void') AND v.ticket_number=h.ticket_number AND v.settlement_total_yen IS h.total_yen AND v.line_count=h.line_count AND v.payment_count=h.payment_count AND v.deposit_count=h.deposit_count AND f.native_bytes=v.logical_bytes AND f.sales=CASE WHEN v.status='departed' THEN COALESCE(v.settlement_total_yen,0) ELSE 0 END AND f.tickets=CASE WHEN v.status='departed' THEN 1 ELSE 0 END
 AND f.guests=CASE WHEN v.status='departed' THEN COALESCE(json_extract(h.ticket_payload,'$.admittedGuests'),v.guests) ELSE 0 END
 AND f.receivable_sales=CASE WHEN v.status='departed' THEN COALESCE(json_extract(h.ticket_payload,'$.settlement.receivable'),0) ELSE 0 END
 AND f.deposits_applied=CASE WHEN v.status='departed' THEN COALESCE(t.depositsApplied,0) ELSE 0 END
 AND f.cash_tender=CASE WHEN v.status='departed' THEN COALESCE(t.cashTender,0) ELSE 0 END
 AND f.card_tender=CASE WHEN v.status='departed' THEN COALESCE(t.cardTender,0) ELSE 0 END
 AND f.qr_tender=CASE WHEN v.status='departed' THEN COALESCE(t.qrTender,0) ELSE 0 END
 AND f.cash_deposit=CASE WHEN v.status='departed' THEN COALESCE(t.cashDeposit,0) ELSE 0 END
 AND f.card_deposit=CASE WHEN v.status='departed' THEN COALESCE(t.cardDeposit,0) ELSE 0 END
 AND f.qr_deposit=CASE WHEN v.status='departed' THEN COALESCE(t.qrDeposit,0) ELSE 0 END
 AND f.commission_count=CASE WHEN v.status='departed' THEN COALESCE(json_array_length(h.ticket_payload,'$.settlement.commission'),0) ELSE 0 END) AS matched,
 (SELECT COUNT(*) FROM np_open_archive_lines h WHERE h.store_id=a.id) AS lines,
 (SELECT COALESCE(SUM(line_count),0) FROM np_open_archive_tickets h WHERE h.store_id=a.id) AS expectedLines,
 (SELECT COUNT(*) FROM np_open_archive_tenders h WHERE h.store_id=a.id) AS tenders,
 (SELECT COALESCE(SUM(payment_count+deposit_count),0) FROM np_open_archive_tickets h WHERE h.store_id=a.id) AS expectedTenders,
 (SELECT COUNT(*) FROM np_live_visit_lines l JOIN np_live_visits v ON v.store_id=l.store_id AND v.ticket_id=l.ticket_id
 WHERE v.store_id=a.id AND v.status IN ('departed','void') AND NOT EXISTS(SELECT 1 FROM np_open_archive_lines c WHERE c.store_id=a.id AND c.business_date=a.day AND c.record_ordinal=v.ordinal AND c.ordinal=l.ordinal AND c.line_id=l.line_id AND c.menu_id IS l.menu_id AND c.quantity IS l.quantity AND c.unit_price_yen IS l.unit_price_yen AND c.total_yen IS l.total_yen AND c.cancelled_at IS l.cancelled_at)) AS missingLines,
 (SELECT COUNT(*) FROM np_live_visit_tenders l JOIN np_live_visits v ON v.store_id=l.store_id AND v.ticket_id=l.ticket_id
 WHERE v.store_id=a.id AND v.status IN ('departed','void') AND NOT EXISTS(SELECT 1 FROM np_open_archive_tenders c WHERE c.store_id=a.id AND c.business_date=a.day AND c.record_ordinal=v.ordinal AND c.ordinal=l.ordinal AND c.tender_kind=l.tender_kind AND c.tender_id IS l.tender_id AND c.method IS l.method AND c.amount_yen IS l.amount_yen AND c.card_fee_yen IS l.card_fee_yen)) AS missingTenders,
 (SELECT COUNT(*) FROM np_open_archive_commission c JOIN np_open_archive_tickets h ON h.store_id=c.store_id AND h.business_date=c.business_date AND h.ordinal=c.ordinal
 WHERE c.store_id=a.id AND (h.status<>'departed' OR NOT EXISTS(SELECT 1 FROM json_each(h.ticket_payload,'$.settlement.commission') j WHERE CAST(j.key AS INTEGER)=c.cast_position AND json_extract(j.value,'$.castId')=c.cast_id AND json_extract(j.value,'$.sales')=c.sales AND json_extract(j.value,'$.amount')=c.amount AND ROUND(json_extract(j.value,'$.points')*1000)=c.points_units))) AS wrongCommission,
 (SELECT COUNT(*) FROM np_open_archive_commission h WHERE h.store_id=a.id) AS commissionRows,
 (SELECT COALESCE(SUM(commission_count),0) FROM np_open_archive_facts h WHERE h.store_id=a.id) AS expectedCommission
 FROM scope a), totals AS (SELECT COUNT(*) n,COALESCE(SUM(snapshot_bytes),0) snapshotBytes,
 COALESCE(SUM(sales),0) sales,COALESCE(SUM(guests),0) guests,COALESCE(SUM(tickets),0) tickets,COALESCE(SUM(receivable_sales),0) receivableSales,COALESCE(SUM(deposits_applied),0) depositsApplied,
 COALESCE(SUM(cash_tender),0) cashTender,COALESCE(SUM(card_tender),0) cardTender,COALESCE(SUM(qr_tender),0) qrTender,
 COALESCE(SUM(cash_deposit),0) cashDeposit,COALESCE(SUM(card_deposit),0) cardDeposit,COALESCE(SUM(qr_deposit),0) qrDeposit FROM scope a JOIN np_open_archive_facts f ON f.store_id=a.id AND f.business_date=a.day),
 commissions AS (SELECT c.cast_id,SUM(c.sales) sales,SUM(c.amount) amount,SUM(c.points_units) pointsUnits,MIN(c.ordinal*1000000+c.cast_position) firstAt FROM scope a JOIN np_open_archive_commission c ON c.store_id=a.id AND c.business_date=a.day GROUP BY c.cast_id)
 SELECT 'meta' kind,json_array(expected,unexpected,stageCount,matched,lines,expectedLines,tenders,expectedTenders,missingLines,missingTenders,wrongCommission,commissionRows,expectedCommission,n,snapshotBytes,sales,guests,tickets,receivableSales,depositsApplied,cashTender,cardTender,qrTender,cashDeposit,cardDeposit,qrDeposit) payload,0 seq FROM meta CROSS JOIN totals
 UNION ALL SELECT 'commission',json_array(cast_id,sales,amount,pointsUnits),firstAt+1 FROM commissions ORDER BY seq`,...args,date);
 const meta=rows.find(row=>row.kind==='meta');requireCondition(meta,409,'active-archive-stale','営業データの保存版が更新されました。');
 const v=JSON.parse(meta.payload);supported(v.length===26&&v.every(int));
 const [expected,unexpected,stageCount,matched,lines,expectedLines,tenders,expectedTenders,missingLines,missingTenders,wrongCommission,commissionRows,expectedCommission,n,snapshotBytes,sales,guests,tickets,receivableSales,depositsApplied,cashTender,cardTender,qrTender,cashDeposit,cardDeposit,qrDeposit]=v;
 supported(unexpected===0&&expected===stageCount&&expected===matched&&expected===n&&expected<=entry.ticketCount-entry.active.ticketCount&&lines===expectedLines&&tenders===expectedTenders&&missingLines===0&&missingTenders===0&&wrongCommission===0&&commissionRows===expectedCommission&&snapshotBytes>=0);
 const commission=rows.filter(row=>row.kind==='commission').map(row=>{const [castId,sales,amount,pointsUnits]=JSON.parse(row.payload);supported(typeof castId==='string'&&[sales,amount,pointsUnits].every(int));return {castId,sales,amount,pointsUnits};});
 return {visitCount:n,snapshotBytes,financial:{sales,guests,tickets,receivableSales,depositsApplied,tenderPayments:{cash:cashTender,card:cardTender,qr:qrTender},depositsReceived:{cash:cashDeposit,card:cardDeposit,qr:qrDeposit},commission}};
}
export async function prepareActiveArchive(db,actor,storeId,current){
 if(!current.storage?.activeTicketsOmitted)return current;
 const rollup=await readActiveArchiveRollup(db,actor,storeId,current);
 current.storage.activeArchiveRollup=rollup;current.state={...current.state,npActiveTicketRollup:rollup.financial};return current;
}
// all completed visits are copied by the database in a single revision CAS;
// the worker never serializes the entire day's receipt history.
export function appendActiveArchiveClose(db,storeId,next,storage,previous,revision,condition,args){
 const date=storage.appendedExternalDate,day=next.closedDays[0],plan=storage.activeArchiveClose;
 supported(plan&&date===next.day.date&&next.day.status==='closed'&&day.date===date&&Array.isArray(day.ticketSnapshots)&&day.ticketSnapshots.length===0&&day.sales===plan.financial.sales&&day.tickets===plan.financial.tickets&&day.guests===plan.financial.guests);
 const normalized=normalizeClosedLedgerDay({day,cancellations:(next.cancelledSettlements??[]).filter(row=>row.date===date)});supported(normalized?.days.length===1);
 normalized.days[0][3]=plan.visitCount;
 for(const row of normalized.tickets)row[1]+=plan.visitCount;
 for(const kind of ['lines','tenders'])for(const row of normalized[kind])row[1]+=plan.visitCount;
 const out=batchInsert(db,storeId,closedLedgerTables.days,normalized.days,condition,args);
 const ordered=`WITH ordered AS (SELECT ordinal oldOrdinal,ROW_NUMBER() OVER(ORDER BY ordinal)-1 newOrdinal FROM np_open_archive_tickets WHERE store_id=? AND business_date=?)`;
 for(const kind of ['tickets','lines','tenders']){
  const table=closedLedgerTables[kind],stage=tables[kind],ordinal=kind==='tickets'?'ordinal':'record_ordinal';
  out.push(prepared(db,`${ordered} INSERT INTO ${table.name}(store_id,${table.columns.join(',')})
   SELECT h.store_id,${table.columns.map(c=>c===ordinal?'o.newOrdinal':'h.'+c).join(',')} FROM ${stage.name} h JOIN ordered o ON o.oldOrdinal=h.${ordinal}
   WHERE h.store_id=? AND h.business_date=? AND ${condition}`,storeId,date,storeId,date,...args));
  out.push(...batchInsert(db,storeId,table,normalized[kind],condition,args));
 }
 if(storage.streamedArchiveMode){out.push(...appendArchiveExtensions(db,storeId,date,ordered,condition,args));if(normalized.lines.some(line=>Object.hasOwn(JSON.parse(line.at(-1)),'legacyExtension')))out.push(...normalizeArchiveExtensions(db,storeId,closedLineExtensions,condition,args,{date}));}
 const projection=buildArchiveProjection(next).entries.get(date);supported(projection);
 const archiveDay={...projection.day,archiveCount:plan.visitCount+projection.tickets.length,detailsComplete:day.tickets===plan.financial.tickets&&day.sales===plan.financial.sales};
 out.push(prepared(db,`INSERT INTO np_archive_days(store_id,business_date,summary) SELECT ?,?,? WHERE ${condition}`,storeId,date,JSON.stringify(archiveDay),...args));
 out.push(prepared(db,`${ordered} INSERT INTO np_archive_tickets(store_id,business_date,ordinal,summary)
 SELECT f.store_id,f.business_date,o.newOrdinal,json_set(f.summary,'$.ordinal',o.newOrdinal) FROM np_open_archive_facts f JOIN ordered o ON o.oldOrdinal=f.ordinal WHERE f.store_id=? AND f.business_date=? AND ${condition}`,storeId,date,storeId,date,...args));
 const archiveTable={name:'np_archive_tickets',columns:['business_date','ordinal','summary']};
 out.push(...batchInsert(db,storeId,archiveTable,projection.tickets.map(row=>[date,row.ordinal+plan.visitCount,JSON.stringify({...row,ordinal:row.ordinal+plan.visitCount})]),condition,args));
 out.push(prepared(db,`UPDATE np_archive_projection SET source_revision=?,archive_revision=? WHERE store_id=? AND ${condition}`,revision,revision,storeId,...args));
 out.push(prepared(db,`UPDATE np_closed_ledger_projection SET source_revision=?,ledger_revision=? WHERE store_id=? AND ${condition}`,revision,revision,storeId,...args));
 return out;
}

// The pre-close archive is a derived but durable transaction projection. Test
// its full content against the reconstructed native receipts during restore,
// including every child row and every aggregate rather than trusting a count.
export function validateActiveArchiveRestore(sqlite,storeId,state,storage){
 const actualCounts=Object.fromEntries(Object.entries(tables).map(([kind,{name}])=>[kind,sqlite.prepare(`SELECT COUNT(*) n FROM ${name} WHERE store_id=?`).get(storeId).n]));
 const expectedCounts=Object.fromEntries(Object.keys(tables).map(kind=>[kind,0]));
 if(storage?.activeTicketMode&&state.day.status==='open'){
  for(const row of storage.ticketRows??[])if(terminal(row.value)){
   const expected=prepareReceipt(state,row);
   for(const [kind,table] of Object.entries(tables)){
    const column=['lines','tenders'].includes(kind)?'record_ordinal':'ordinal';
    const found=sqlite.prepare(`SELECT ${table.columns.map(c=>kind==='lines'&&c==='line_payload'?`${archiveLinePayloadSql('h',openLineExtensions)} AS line_payload`:'h.'+c).join(',')} FROM ${table.name} h WHERE store_id=? AND business_date=? AND ${column}=?`).all(storeId,state.day.date,row.ordinal).map(r=>table.columns.map(c=>kind==='lines'&&c==='line_payload'?hydrateArchiveLinePayload(r[c]):r[c]));
    const canonical=list=>list.map(value=>JSON.stringify(value)).sort();
    supported(same(canonical(found),canonical(expected[kind])));expectedCounts[kind]+=expected[kind].length;
   }
  }
 }
 supported(Object.keys(tables).every(kind=>actualCounts[kind]===expectedCounts[kind]));
}
