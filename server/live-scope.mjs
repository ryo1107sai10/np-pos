import {bookingMaxBytes,validBookingEntry} from './booking-ledger.mjs';
import {isActiveBooking,getFloorBooking,isFloorBookingCommand} from '../docs/floor-queue.mjs';
import {maxPrintLedgerBytes,validPrintEntry} from './print-ledger.mjs';
import {storeConfigBytes,maxStoreConfigBytes,validStoreConfigEntries} from './store-config-ledger.mjs';
import {configRuleBytes,configRuleLimit,configRuleMutationTypes,validConfigRuleEntries} from './config-rule-ledger.mjs';
import {customerProfileBytes,maxProfileBytes,validProfileEntry} from './customer-profiles.mjs';
import {masterBytes,maxMasterBytes,validMasterEntries} from './master-catalog.mjs';
import {targetedVisitCommands} from './targeted-visit-scope.mjs';
import {maxNativeTicketBytes,maxActiveTicketBytes,activeTicketBytes,validNativeTicketEntry} from './live-ticket-ledger.mjs';
import {maxDailyWorkBytes,maxShiftJournalBytes,scheduleBytes,validScheduleEntry} from './work-schedule.mjs';
import {maxPayrollRecordBytes,payrollPartBytes,validPayrollParts,maxAttendanceRecordBytes,attendancePartBytes,validAttendanceParts} from './operational-relations.mjs';
import {maxCashLedgerBytes,cashCoverageSql,verifyCashCoverage} from './operational-ledger.mjs';
import {inventoryScopeFenceMatches,inventoryCoverageSql,verifyInventoryScopeCoverage} from './inventory-ledger.mjs';
import {scopedCastPayrollCommands,validScopedCastPayrollCommand} from '../docs/scoped-cast-payroll.mjs';
import {scopedStaffPayrollCommands} from '../docs/scoped-staff-payroll.mjs';
import {archivedTenderCommand,validArchivedTenderCommand,archivedTenderDateAllowed} from '../docs/scoped-tender.mjs';
import {archivedCashCommands,validArchivedCashCommand} from '../docs/archived-cash.mjs';
import {scopedSettlementCommands,scopedSettlementAllowed,targetedPaidReceiptCommands} from '../docs/scoped-settlement.mjs';
import {ApiError,requireCondition} from './policy.mjs';
import {readRows} from './db-queries.mjs';
import {summary} from '../docs/engine.mjs';
import {isReportDate} from '../docs/report-period.mjs';
import {cashEntryMaximum,isRegisterCashAmount} from '../docs/register-cash.mjs';
import {getRegisterSettings} from '../docs/register-config.mjs';
import {closedPeriodFields,periodFieldValue,projectClosedPeriodDay} from '../docs/closed-period.mjs';
import {roleAllowsCommand,roleGroupAllowed} from '../docs/role-policy.mjs';
import {maxNormalizedStoreBytes,maxMediaNormalizedStoreBytes,maxNormalizedHistoryBytes,maxStoreSnapshotBytes,liveWorkspaceLimit,maxEntityNormalizedStoreBytes,maxEntityNormalizedHistoryBytes,maxInventoryLedgerBytes} from './state-storage.mjs';
import {maxCustomerMediaBytes,maxEntityCustomerMediaBytes} from './customer-media.mjs';

// Explicit online-only subset. Commands here must never inspect or amend a
// previous date's ticket, customer visit history, payroll or historic cash.
export const scopedCommands=Object.freeze(['open','close','seat','move','order','extend','extendOverdue','deposit','settle','depart','syncAutoExtensions','pauseVisitAutoExtension','resumeVisitAutoExtension','setTableAutoExtension','saveTicketNote','setCheckoutRequest','serve','kitchenStage','recordCashMovement','editCashMovement','voidCashMovement','issuePrintDocument','recordPrintResult','stockAdjust','recordStockOperation','setMenuSoldOut','discount','approveDiscount','rejectDiscount','adjustTicketEnd','adjustTicketGuests','editTicketLine','cancelTicketExtension','cancelLine','void','editDeposit','cancelDeposit','splitTicket','mergeTicket','partialSettleTicket','setTicketCustomer','setTicketCompanion','correctRegisterCount','saveRolePolicy','saveControls','saveCalculationSettings','saveMenuPrice','cancelMenuPrice','saveCastRateSchedule','cancelCastRateSchedule','saveCustomer','saveLayout','saveAutoExtensionSettings','saveCardFeeSettings','savePrintSettings',...archivedCashCommands,...scopedSettlementCommands,...scopedStaffPayrollCommands,...scopedCastPayrollCommands,'saveManagedAttendance','reviewCastAttendance','saveShift','removeShift','saveFloorBooking','markFloorBookingArrival','closeFloorBooking']);
export const liveScopeThreshold=22*1024*1024;
const unavailable=()=>new ApiError(409,'live-scope-unavailable','過去履歴を分割保存した営業モードを利用できません。店舗管理者に確認してください。');
export const scopedRoles=new Set(['admin','manager','staff']);
const reportOperations=new Set(['open','close','recordCashMovement','editCashMovement','voidCashMovement']);
const managerOperations=new Set(['recordCashMovement','editCashMovement','voidCashMovement','stockAdjust','recordStockOperation','setMenuSoldOut','discount','adjustTicketEnd','adjustTicketGuests','editTicketLine','cancelTicketExtension','cancelLine','void','editDeposit','cancelDeposit','splitTicket','mergeTicket','partialSettleTicket']);
// Only workflows proven independent of omitted monthly payroll documents,
// plus the selected-person draft/finalization paths. Corrections and help
// operations that require full frozen payroll evidence must not run blind.
const omittedPayrollCommands=new Set(['open','close','seat','move','order','extend','extendOverdue','deposit','settle','depart','syncAutoExtensions','pauseVisitAutoExtension','resumeVisitAutoExtension','setTableAutoExtension','saveTicketNote','setCheckoutRequest','serve','kitchenStage','recordCashMovement','editCashMovement','voidCashMovement','issuePrintDocument','recordPrintResult','stockAdjust','recordStockOperation','setMenuSoldOut','savePayrollDraft','finalizePayroll','savePayrollRate','assignPayrollTemplate',...scopedStaffPayrollCommands,'saveManagedAttendance','reviewCastAttendance','saveShift','removeShift','saveFloorBooking','markFloorBookingArrival','closeFloorBooking']);
const adminOperations=new Set(['approveDiscount','rejectDiscount','correctRegisterCount','saveRolePolicy','saveControls','saveCalculationSettings','saveMenuPrice','cancelMenuPrice','saveCastRateSchedule','cancelCastRateSchedule','saveLayout','saveAutoExtensionSettings','saveCardFeeSettings','savePrintSettings',...archivedCashCommands,...scopedSettlementCommands,...scopedStaffPayrollCommands,...scopedCastPayrollCommands,'saveManagedAttendance','reviewCastAttendance','saveShift','removeShift']);
// Operations that use only occupying/open/paid visits and the verified financial
// projection. Corrections to omitted completed receipts remain ID-level reads.
const activeTicketCommands=new Set(['open','close','seat','move','order','extend','extendOverdue','deposit','settle','depart','syncAutoExtensions','pauseVisitAutoExtension','resumeVisitAutoExtension','setTableAutoExtension','saveTicketNote','setCheckoutRequest','serve','kitchenStage','recordCashMovement','editCashMovement','voidCashMovement','issuePrintDocument','recordPrintResult','stockAdjust','recordStockOperation','setMenuSoldOut','discount','approveDiscount','rejectDiscount','adjustTicketEnd','adjustTicketGuests','editTicketLine','cancelTicketExtension','cancelLine','void','editDeposit','cancelDeposit','setTicketCustomer','setTicketCompanion','saveFloorBooking','markFloorBookingArrival','closeFloorBooking']);
export function scopedCommandsFor(current){
 const {state,role,profileId,storage}=current;
 const isLiveTicketCommand=type=>activeTicketCommands.has(type)||(
  storage?.streamedArchiveMode&&state.day.status==='open'&&!storage?.mastersOmitted&&targetedPaidReceiptCommands.includes(type)
 );
 return scopedCommands.filter(type=>(!isFloorBookingCommand(type)||current.storage?.streamedArchiveMode)&&(!['saveRolePolicy','saveControls'].includes(type)||current.storage?.masterIntegrityMode)&&(!current.storage?.masterDetailsOmitted||type!=='saveLayout')&&(!storage?.configRulesOmitted||(isLiveTicketCommand(type)&&!['editTicketLine','correctSettledContents'].includes(type))||['saveCustomer','saveLayout','saveAutoExtensionSettings','saveCardFeeSettings','savePrintSettings',...configRuleMutationTypes].includes(type)||current.storage?.masterIntegrityMode&&['saveRolePolicy','saveControls'].includes(type))&&(!current.storage?.mastersOmitted||activeTicketCommands.has(type)&&type!=='editTicketLine'||type==='saveCustomer'&&current.storage?.profileEntry)&&(!storage?.targetedTicketsOmitted||targetedVisitCommands.has(type)&&(!targetedPaidReceiptCommands.includes(type)||isLiveTicketCommand(type)))&&(!current.storage?.ticketsOmitted||type==='open'||current.storage?.streamedArchiveMode&&isFloorBookingCommand(type))&&(!storage?.activeTicketsOmitted||isLiveTicketCommand(type)||type==='saveCustomer'&&current.storage?.profileEntry)&&(!current.storage?.payrollOmittedParts?.length&&!current.storage?.attendanceOmittedParts?.length&&!current.storage?.scheduleOmitted||omittedPayrollCommands.has(type))&&(!['saveManagedAttendance','reviewCastAttendance'].includes(type)||current.storage?.attendanceNormalized===true)&&(!['saveShift','removeShift'].includes(type)||current.storage?.scheduleNormalized===true)&&(type!=='saveCustomer'||current.storage?.mediaNormalized===true&&role!=='staff'&&roleGroupAllowed(state,role,'customers',profileId))&&(!reportOperations.has(type)||role!=='staff'&&roleGroupAllowed(state,role,'reports',profileId))&&
   (!managerOperations.has(type)||role!=='staff')&&(!adminOperations.has(type)||role==='admin')&&roleAllowsCommand(state,role,{type},profileId));
}
export function canUseLiveScope(current){
 const {state,storage,revision,role,profileId,historyRevision}=current??{};
 return Boolean(state&&storage?.format===3&&storage.historyOmitted===true&&scopedRoles.has(role)&&!profileId&&
   Number.isSafeInteger(storage.totalBytes)&&storage.totalBytes<=(storage.entityNormalized?maxEntityNormalizedStoreBytes:storage.mediaNormalized?maxMediaNormalizedStoreBytes:maxNormalizedStoreBytes)+liveWorkspaceLimit(storage.deepRelationsMode)-maxStoreSnapshotBytes+(storage.inventoryNormalized?maxInventoryLedgerBytes:0)+(storage.typedNormalized?maxCashLedgerBytes:0)+(storage.relationalNormalized?maxPayrollRecordBytes:0)+(storage.attendanceNormalized?maxAttendanceRecordBytes:0)+(storage.scheduleNormalized?maxDailyWorkBytes+maxShiftJournalBytes:0)+(storage.nativeTickets?maxNativeTicketBytes:0)+(storage.masterEntries?.length?maxMasterBytes:0)+(storage.profileEntry?maxProfileBytes+configRuleLimit(storage.targetedConfigRules):0)+(storage.masterIntegrityMode?maxStoreConfigBytes:0)+(storage.printLedgerMode?maxPrintLedgerBytes:0)+(storage.streamedArchiveMode?bookingMaxBytes:0)&&storage.normalizedHistoryBytes<=(storage.entityNormalized?maxEntityNormalizedHistoryBytes:maxNormalizedHistoryBytes)&&
   (!storage.mediaNormalized||Number.isSafeInteger(storage.mediaBytes)&&storage.mediaBytes>=0&&storage.mediaBytes<=(storage.entityNormalized?maxEntityCustomerMediaBytes:maxCustomerMediaBytes))&&
   (!storage.inventoryNormalized||(storage.entityNormalized&&Number.isSafeInteger(storage.inventoryBytes)&&storage.inventoryBytes>=2&&storage.inventoryBytes<=maxInventoryLedgerBytes&&inventoryScopeFenceMatches(storage,revision,state)))&&
   storage.totalBytes-storage.normalizedHistoryBytes-(storage.mediaBytes??0)-(storage.inventoryBytes??0)-(storage.cashBytes??0)-(storage.relationalNormalized?payrollPartBytes(storage.payrollParts):0)-(storage.attendanceNormalized?attendancePartBytes(storage.attendanceParts):0)-(storage.scheduleNormalized?scheduleBytes(storage.scheduleEntries):0)-(storage.nativeTickets?storage.ticketEntry.bytes:0)-masterBytes(storage.masterEntries)-customerProfileBytes(storage.profileEntry)-configRuleBytes(storage.configRuleEntries)-storeConfigBytes(storage.storeConfigEntries)-(storage.printEntry?.bytes??0)-(storage.bookingEntry?.bytes??0)<=liveWorkspaceLimit(storage.deepRelationsMode)&&(!storage.printEntry||validPrintEntry(storage.printEntry))&&(!storage.bookingEntry||validBookingEntry(storage.bookingEntry))&&(!storage.profileEntry||validConfigRuleEntries(storage.configRuleEntries,storage.targetedConfigRules))&&(!storage.profileEntry||validProfileEntry(storage.profileEntry))&&(!storage.masterEntries?.length||validMasterEntries(storage.masterEntries,storage.masterIntegrityMode,storage.deepRelationsMode))&&(!storage.masterIntegrityMode||validStoreConfigEntries(storage.storeConfigEntries,storage.deepRelationsMode))&&
   (!storage.relationalNormalized||validPayrollParts(storage.payrollParts))&&(!storage.attendanceNormalized||validAttendanceParts(storage.attendanceParts))&&
   (!storage.scheduleNormalized||Array.isArray(storage.scheduleEntries)&&storage.scheduleEntries.every(validScheduleEntry))&&
   (!storage.nativeTickets||validNativeTicketEntry(storage.ticketEntry)&&(storage.ticketEntry.targeted||storage.ticketEntry.dayStatus==='closed'||activeTicketBytes(storage.ticketEntry)<=maxActiveTicketBytes))&&
   (!storage.cashNormalized||storage.typedNormalized&&Number.isSafeInteger(storage.cashBytes)&&storage.cashBytes>=2&&storage.cashBytes<=maxCashLedgerBytes)&&
   Array.isArray(storage.externalEntry?.dates)&&isReportDate(state.day?.date)&&
   (state.day.status==='open'?!storage.externalEntry.dates.some(date=>date>=state.day.date):state.day.status==='closed'&&storage.externalEntry.dates.includes(state.day.date)&&!storage.externalEntry.dates.some(date=>date>state.day.date))&&
   Number.isSafeInteger(historyRevision)&&storage.ledgerRevision===historyRevision&&storage.ledgerSourceRevision===revision&&storage.ledgerFormat===1&&storage.ledgerOmittedDays===0&&storage.archiveSourceRevision===revision&&Number.isSafeInteger(storage.archiveRevision)&&
   !(!state.helpCompensation&&state.tickets.some(ticket=>ticket.castRotation?.some(row=>row.assignmentKind==='help'&&row.startedAt!==null)))&&
   !state.guestOrders?.sessions?.some(row=>!row.revokedAt)&&!state.terminalPaymentPlans?.some(row=>row.status==='open'));
}
export function verifyScopedCommand(current,command,historyRevision){
 if(!canUseLiveScope(current)||current.historyRevision!==historyRevision)throw unavailable();
 requireCondition(scopedCommandsFor(current).includes(command?.type),409,'live-scope-command','この操作は過去履歴の全体確認が必要です。分割営業モードでは利用できません。');
 const today=current.state.day.date,open=current.state.day.status==='open';
 if(current.storage.payrollOmittedParts?.length&&command.type==='seat')requireCondition(!command.castRotation?.length,409,'payroll-history-scope','給与確定履歴の確認が必要なヘルプ割当は大容量モードで利用できません。');
 if(scopedCastPayrollCommands.includes(command.type))requireCondition(current.role==='admin'&&validScopedCastPayrollCommand(command,current.state,current.revision),409,'cast-payroll-stale','給与月・キャストと最新試算の保存版を確認してください。');
 if(scopedSettlementCommands.includes(command.type))requireCondition(archivedTenderCommand(command)?current.role==='admin'&&validArchivedTenderCommand(command)&&archivedTenderDateAllowed(current.state,command.archiveDate)&&current.storage.externalEntry.dates.includes(command.archiveDate):(
  scopedSettlementAllowed(current.state,command,{
    activeOnly:current.storage.activeTicketsOmitted,
    legacyOmitted:current.storage.ticketRows?.some(row=>row.projectedLegacy)
  })
 ),409,'live-scope-settlement','営業中の本日伝票のみ訂正・返金できます。外部決済や過去履歴を確認する伝票は対象外です。');
 if(command.type==='saveCustomer')requireCondition(command.customer&&typeof command.customer==='object'&&!Array.isArray(command.customer)&&!Object.hasOwn(command.customer,'creditEnabled')&&!Object.hasOwn(command.customer,'creditLimit'),400,'invalid-command','顧客の登録内容を確認してください。');
 const todayOnly=new Set(['recordCashMovement','editCashMovement','voidCashMovement','stockAdjust','recordStockOperation','setMenuSoldOut','discount','approveDiscount','rejectDiscount','adjustTicketEnd','adjustTicketGuests','editTicketLine','cancelTicketExtension','cancelLine','void','editDeposit','cancelDeposit','splitTicket','mergeTicket','partialSettleTicket','setTicketCustomer','setTicketCompanion']);
 requireCondition(!todayOnly.has(command.type)||open,409,'live-scope-day','営業中の現在の営業日に限り操作できます。');
 // Vault balances may rely on cash movements only retained in old archives.
 // Until their independent ledger is authoritative, do not infer a balance.
 const allowedCashAccount=id=>id==null||id===''||current.state.cashAccounts?.some(row=>row.id===id&&row.kind==='payee');
 if(['recordCashMovement','editCashMovement','voidCashMovement'].includes(command.type)){
   requireCondition(command.category!=='safe'&&allowedCashAccount(command.cashAccountId),409,'live-scope-cash','金庫の残高を確認する操作は分割営業モードでは利用できません。');
   if(command.type!=='recordCashMovement'){const movement=current.state.cashMovements?.find(row=>row.id===command.movementId);
     requireCondition(movement?.date===today&&movement.cashAccountKind!=='vault',409,'live-scope-day','現在の営業日の入出金を選択してください。');}
 }
 if(command.type==='recordStockOperation')requireCondition(command.kind!=='purchaseCancellation'&&(!command.cashPayment||allowedCashAccount(command.cashPayment.cashAccountId)),409,'live-scope-stock','過去の仕入れ取消・金庫連携は履歴全体の確認が必要です。');
 if(['issuePrintDocument','recordPrintResult'].includes(command.type))requireCondition(command.date===today&&(command.type==='issuePrintDocument'?current.state.tickets.some(row=>row.id===command.ticketId):(current.state.printDocuments??[]).some(row=>row.id===command.documentId&&row.date===today)),409,'live-scope-print','現在の営業日の伝票・発行記録を選択してください。');
 if(archivedCashCommands.includes(command.type))requireCondition(current.role==='admin'&&validArchivedCashCommand(command)&&current.storage.externalEntry.dates.includes(command.archiveDate),409,'live-scope-day','締め済み入出金と営業日を確認してください。');
 if(command.type==='correctRegisterCount')requireCondition(current.role==='admin'&&isReportDate(command.date)&&current.storage.externalEntry.dates.includes(command.date),409,'live-scope-day','締め済み営業日を選択してください。');
 if(command.type==='partialSettleTicket')requireCondition(!current.state.terminalPaymentControl?.enabled||!command.nonCashPayments?.length,409,'live-scope-command','外部端末の決済照合は分割営業モードでは利用できません。');
 if(command.type==='settle')requireCondition(!command.payments?.some(row=>row.method==='receivable')&&!command.terminalPlanId,409,'live-scope-command','分割営業モードでは端末決済の連携・売掛は利用できません。');
 if(command.type==='open'){
   const latest=current.storage.externalEntry.dates.reduce((a,b)=>a>b?a:b,'');
   requireCondition(isReportDate(command.date)&&command.date>latest&&current.state.day.status==='closed'&&current.state.day.date===latest,409,'live-scope-open-date','前回の締め済み営業日より後の日を指定してください。');
 }
 if(command.type==='close')requireCondition(!current.storage.externalEntry.dates.includes(current.state.day.date),409,'live-scope-close-date','この営業日は既に締め済みです。');
}
// Omit photos from this limited response; authorized customer editors fetch a
// single target independently. Canonical rows and backups keep every image.
export const scopedOmissions=Object.freeze(['closedDays','customers.photo','customers.bottleKeeps.photo']);
export function projectScopedState(source,floorMonthSales){
 const state={...source,floorMonthSales};delete state.auditLog;delete state.npActiveTicketRollup;delete state.npTargetedRollup;
 if(Array.isArray(source.customers))state.customers=source.customers.map(({photo,...customer})=>{
   if(customer.bottleKeeps)customer.bottleKeeps=customer.bottleKeeps.map(({photo,...bottle})=>bottle);
   return customer;
 });
 return state;
}
// No historical detail transfer: one authorized, version-fenced query for
// monthly scalar values and the latest valid cash header. The separate row
// count is compared against the trusted V3 marker before presenting values.
export async function scopeFacts(db,actor,storeId,current,{month=current.state.day.date.slice(0,7)}={}){
 if(!canUseLiveScope(current))throw unavailable();
 const {revision,historyRevision,storage,state}=current,dates=storage.externalEntry.dates;
 const todayFields=Object.entries(closedPeriodFields).map(([field,path])=>`'${field}',CASE WHEN json_valid(d.day_payload) AND json_type(d.day_payload,'$.${path}')='integer' THEN json_extract(d.day_payload,'$.${path}') ELSE NULL END`).join(',');
 const rows=await readRows(db,`WITH access AS (
   SELECT s.id,s.revision,l.ledger_revision FROM np_stores s JOIN np_store_access m ON m.store_id=s.id AND m.uid=? AND m.role=?
   LEFT JOIN np_member_role_profiles p ON p.store_id=m.store_id AND p.uid=m.uid
   JOIN np_closed_ledger_projection l ON l.store_id=s.id AND l.source_revision=s.revision AND l.format_version=1 AND l.omitted_days=0
   JOIN np_archive_projection a ON a.store_id=s.id AND a.source_revision=s.revision AND a.archive_revision=? AND a.unindexed_days=0
   WHERE s.id=? AND s.revision=? AND l.ledger_revision=? AND p.profile_id IS NULL
 ), facts AS (
   SELECT a.id AS id,'count' AS kind,NULL AS date,${storage.inventoryNormalized?`json_array(COUNT(d.business_date),${inventoryCoverageSql('a.id')}${storage.cashNormalized?','+cashCoverageSql('a.id'):''})`:'COUNT(d.business_date)'} AS value FROM access a LEFT JOIN np_closed_ledger_days d ON d.store_id=a.id GROUP BY a.id
   UNION ALL SELECT a.id,'month',d.business_date,CASE WHEN json_valid(d.day_payload) AND json_type(d.day_payload,'$.sales')='integer' THEN json_extract(d.day_payload,'$.sales') ELSE NULL END FROM access a JOIN np_closed_ledger_days d ON d.store_id=a.id AND d.business_date>=? AND d.business_date<=?
   UNION ALL SELECT a.id,'cash',d.business_date,CASE WHEN json_valid(d.day_payload) THEN json_extract(d.day_payload,'$.actualCash') ELSE NULL END FROM access a JOIN np_closed_ledger_days d ON d.store_id=a.id AND d.business_date=(SELECT MAX(k.business_date) FROM np_closed_ledger_days k WHERE k.store_id=a.id AND json_valid(k.day_payload) AND json_type(k.day_payload,'$.actualCash')='integer' AND json_extract(k.day_payload,'$.actualCash')>=0 AND json_extract(k.day_payload,'$.actualCash')<=${cashEntryMaximum})
   UNION ALL SELECT a.id,'today',d.business_date,json_object(${todayFields},'cashMovementCount',CASE WHEN json_valid(d.day_payload) AND json_type(d.day_payload,'$.cashMovements')='array' THEN json_array_length(d.day_payload,'$.cashMovements') ELSE NULL END) FROM access a JOIN np_closed_ledger_days d ON d.store_id=a.id AND d.business_date=?
   ${storage.mediaNormalized?`UNION ALL SELECT a.id,'media',NULL,json_array(COUNT(h.slot),COALESCE(SUM(h.byte_count),0)) FROM access a LEFT JOIN np_customer_media h ON h.store_id=a.id GROUP BY a.id`:''}
 ) SELECT kind,date,value FROM facts`,actor.uid,current.role,storage.archiveRevision,storeId,revision,historyRevision,`${month}-01`,`${month}-31`,state.day.date);
 let dateCount=rows.find(row=>row.kind==='count')?.value,packed;
 if(storage.inventoryNormalized){try{packed=JSON.parse(dateCount);}catch{}dateCount=packed?.[0];}
 requireCondition(dateCount===dates.length,409,'live-scope-stale','営業データまたは履歴が更新されました。再取得してください。');
 if(storage.inventoryNormalized)verifyInventoryScopeCoverage(storage,revision,state,typeof packed?.[1]==='string'?packed[1]:JSON.stringify(packed?.[1]));
 if(storage.cashNormalized)verifyCashCoverage(storage,typeof packed?.[2]==='string'?packed[2]:JSON.stringify(packed?.[2]));
 if(storage.mediaNormalized){let media;try{media=JSON.parse(rows.find(row=>row.kind==='media')?.value);}catch{}requireCondition(Array.isArray(media)&&media.length===2&&media[0]===storage.mediaCount&&media[1]===storage.mediaBytes,503,'customer-media-incomplete','顧客画像の保存件数または容量が一致しません。管理者に連絡してください。');}
 const monthly=rows.filter(row=>row.kind==='month'),expected=dates.filter(date=>date.startsWith(month));
 const complete=monthly.length===expected.length&&monthly.every(row=>expected.includes(row.date)&&Number.isSafeInteger(row.value)&&row.value>=0);
 let sales=complete?monthly.reduce((sum,row)=>sum+row.value,0):null;
 const openTotals=state.day.status==='open'?summary(state):null;
 const currentSales=openTotals?.sales??monthly.find(row=>row.date===state.day.date)?.value??null;
 if(sales!==null&&state.day.date.startsWith(month)&&!dates.includes(state.day.date))sales+=currentSales;
 const dailySales=Number.isSafeInteger(currentSales)&&currentSales>=0?currentSales:null;
 if(!Number.isSafeInteger(sales)||sales<0)sales=null;
 const cash=rows.find(row=>row.kind==='cash');
 const openingCashHints=cash&&dates.includes(cash.date)&&isRegisterCashAmount(cash.value)?[{date:cash.date,actualCash:cash.value}]:[];
 const currentClosed=rows.find(row=>row.kind==='today');
 let today;
 if(openTotals)today={...projectClosedPeriodDay({...openTotals,date:state.day.date,openingCash:state.day.openingCash}),cashMovementCount:openTotals.cashMovements.length};
 else {let raw={};try{if(currentClosed?.date===state.day.date)raw=JSON.parse(currentClosed.value);}catch{}
   today={date:state.day.date,...Object.fromEntries(Object.keys(closedPeriodFields).map(field=>[field,periodFieldValue(field,raw[field])])),cashMovementCount:periodFieldValue('cashMovementCount',raw.cashMovementCount)};}
 const todayReport=roleGroupAllowed(state,current.role,'reports')?{...today,status:state.day.status}:null;
 if(todayReport&&current.role==='staff')for(const key of [...Object.keys(closedPeriodFields),'cashMovementCount'])if(!['sales','guests','tickets'].includes(key))todayReport[key]=null;
 return {floorMonthSales:sales,openingCashHints,dailySales,todayReport};
}
// doOpen historically preserves void tickets left by older builds. Prove that
// the prior finalized day already contains those IDs; give the engine only a
// synthetic read context, then verify it remains unchanged and never persist it.
export async function scopedOpenContext(db,actor,storeId,current,command){
 const facts=await scopeFacts(db,actor,storeId,current),date=current.state.day.date;
 const voidIds=current.state.tickets.filter(row=>row.status==='void').map(row=>row.id);
 const rows=await readRows(db,`WITH access AS (SELECT s.id FROM np_stores s JOIN np_store_access m ON m.store_id=s.id AND m.uid=? AND m.role=?
 JOIN np_closed_ledger_projection l ON l.store_id=s.id AND l.source_revision=s.revision AND l.ledger_revision=? AND l.omitted_days=0
 JOIN np_closed_ledger_days d ON d.store_id=s.id AND d.business_date=? AND d.snapshot_present=1 WHERE s.id=? AND s.revision=?)
 SELECT a.id,t.ticket_id FROM access a LEFT JOIN np_closed_ledger_tickets t ON t.store_id=a.id AND t.business_date=? AND t.record_kind='visit' AND t.status='void'`,actor.uid,current.role,current.historyRevision,date,storeId,current.revision,date);
 requireCondition(rows.length&&voidIds.every(id=>rows.some(row=>row.ticket_id===id)),409,'live-scope-open-incomplete','直前営業日の伝票記録を確認できません。履歴の整合性を確認してください。');
 const hint=facts.openingCashHints[0],prior={date,ticketSnapshots:voidIds.map(id=>({id,status:'void'}))};
 if(hint?.date===date)prior.actualCash=hint.actualCash;
 const stub=[prior,...(hint&&hint.date!==date?[hint]:[])];
 // A previous-cash store can only use a complete, exact latest-cash hint or
 // its configured starting cash (no valid previous cash exists).
 if(getRegisterSettings(current.state).openingMode!=='fixed'&&hint)requireCondition(hint.date<command.date,409,'live-scope-open-date','前回レジ残高の営業日を確認してください。');
 return stub;
}
