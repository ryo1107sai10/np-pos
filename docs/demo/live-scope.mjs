import {scopedCastPayrollCommands,validScopedCastPayrollCommand} from './scoped-cast-payroll.mjs';
import {scopedStaffPayrollCommands} from './scoped-staff-payroll.mjs';
import {archivedTenderCommand,validArchivedTenderCommand,archivedTenderDateAllowed} from './scoped-tender.mjs';
import {archivedCashCommands,validArchivedCashCommand} from './archived-cash.mjs';
import {scopedSettlementCommands,scopedSettlementAllowed,targetedPaidReceiptCommands} from './scoped-settlement.mjs';
import {validCastRateCommand,castRateBook,pendingCastRateVersions} from './cast-rate-history.mjs';
import {isReportDate} from './report-period.mjs';
import {verifiedHistoryRevision} from './live-order-response.mjs';
import {openingCashSuggestion,operationBusinessDate} from './register-config.mjs';
import {calculationRuleMinimumDate,isValidCalculationSettings,validCalculationRuleDate} from './calculation-settings.mjs';
import {validMenuPriceCommand,menuPriceBook,pendingMenuPriceVersions} from './menu-price-history.mjs';
import {roleAllowsCommand,roleGroupAllowed} from './role-policy.mjs';
import {editableCashMovement} from './cash-ledger.mjs';
import {verifyScopedTodayReport} from './scoped-today-report.mjs';
import {isRegisterCashAmount,getCashCountTotal} from './register-cash.mjs';

// A deliberately narrow online-only workspace for large normalized stores.
// Historical records are not loaded into this view, so the set of commands is
// a strict intersection of the server's authorization and this client version.
const bookingCommands=new Set(['saveFloorBooking','markFloorBookingArrival','closeFloorBooking']);
export const liveScopeCommands=Object.freeze([
  'open','seat','move','order','extend','extendOverdue','deposit','settle','depart','close','syncAutoExtensions',
  'pauseVisitAutoExtension','resumeVisitAutoExtension','setTableAutoExtension','saveTicketNote','setCheckoutRequest','serve','kitchenStage',
  'recordCashMovement','editCashMovement','voidCashMovement','issuePrintDocument','recordPrintResult','stockAdjust','recordStockOperation','setMenuSoldOut',
  'discount','approveDiscount','rejectDiscount','adjustTicketEnd','adjustTicketGuests','editTicketLine','cancelTicketExtension','cancelLine','void',
  'editDeposit','cancelDeposit','splitTicket','mergeTicket','partialSettleTicket','setTicketCustomer','setTicketCompanion','correctRegisterCount','saveCalculationSettings','saveMenuPrice','cancelMenuPrice','saveCastRateSchedule','cancelCastRateSchedule',
  'saveCustomer','saveLayout','saveAutoExtensionSettings','saveCardFeeSettings','savePrintSettings',...archivedCashCommands,
  ...scopedSettlementCommands,...scopedStaffPayrollCommands,...scopedCastPayrollCommands,'saveManagedAttendance','reviewCastAttendance','saveShift','removeShift',
]);
const allowed=new Set([...liveScopeCommands,...bookingCommands,'saveRolePolicy','saveControls']);
const reportOperations=new Set(['open','close','recordCashMovement','editCashMovement','voidCashMovement']);
const managerOperations=new Set(['recordCashMovement','editCashMovement','voidCashMovement','stockAdjust','recordStockOperation','setMenuSoldOut','discount','adjustTicketEnd','adjustTicketGuests','editTicketLine','cancelTicketExtension','cancelLine','void','editDeposit','cancelDeposit','splitTicket','mergeTicket','partialSettleTicket']);
const adminOperations=new Set(['saveRolePolicy','saveControls','approveDiscount','rejectDiscount','correctRegisterCount','saveCalculationSettings','saveMenuPrice','cancelMenuPrice','saveCastRateSchedule','cancelCastRateSchedule','saveLayout','saveAutoExtensionSettings','saveCardFeeSettings','savePrintSettings',...archivedCashCommands,...scopedSettlementCommands,...scopedStaffPayrollCommands,...scopedCastPayrollCommands,'saveManagedAttendance','reviewCastAttendance','saveShift','removeShift']);
const todayOnly=new Set([...managerOperations,'approveDiscount','rejectDiscount','setTicketCustomer','setTicketCompanion']);
const allowedOmissions=new Set(['closedDays','customers.photo','customers.bottleKeeps.photo','movements','cashMovements.history','payroll.records.history','attendance.history','work-schedule.history','tickets.closed-cache','tickets.completed-history','tickets.active-details','masters.archived-details','customers.profile-details','settings.rule-history','masters.active-extra','settings.legacy-details','printDocuments.history','floorBookings.history','tickets.legacy-details']);
const natural=value=>Number.isSafeInteger(value)&&value>=0;
const activeTicketCommands=new Set([...bookingCommands,'open','close','seat','move','order','extend','extendOverdue','deposit','settle','depart','syncAutoExtensions','pauseVisitAutoExtension','resumeVisitAutoExtension','setTableAutoExtension','saveTicketNote','setCheckoutRequest','serve','kitchenStage','recordCashMovement','editCashMovement','voidCashMovement','issuePrintDocument','recordPrintResult','stockAdjust','recordStockOperation','setMenuSoldOut','discount','approveDiscount','rejectDiscount','adjustTicketEnd','adjustTicketGuests','editTicketLine','cancelTicketExtension','cancelLine','void','editDeposit','cancelDeposit','setTicketCustomer','setTicketCompanion']);
export function verifiedLiveScope(result){
  const scope=result?.liveScope,state=result?.state,role=result?.role;
  const isLiveTicketCommand=type=>activeTicketCommands.has(type)||scope?.streamedArchiveMode===true&&targetedPaidReceiptCommands.includes(type);
  if(!scope||typeof scope!=='object'||Array.isArray(scope)||!['admin','manager','staff'].includes(role)||result.profileId!=null||result.restricted||result.historyReadOnly||result.unchanged||result.liveOrderPatch
    ||verifiedHistoryRevision(result)===null||!state||typeof state!=='object'||Array.isArray(state)||!isReportDate(state.day?.date)||!['open','closed'].includes(state.day?.status)
    ||!['tables','tickets','stock','menu','cast','closedDays'].every(field=>Array.isArray(state[field]))||state.closedDays.length
    ||(state.floorMonthSales!=null&&!natural(state.floorMonthSales))||!Array.isArray(scope.commands)||!scope.commands.every(type=>allowed.has(type))||new Set(scope.commands).size!==scope.commands.length
    ||!Array.isArray(scope.closedDates)||scope.closedDates.some(date=>!isReportDate(date))||new Set(scope.closedDates).size!==scope.closedDates.length
    ||(scope.omittedFields!==undefined&&(!Array.isArray(scope.omittedFields)||scope.omittedFields.some(field=>!allowedOmissions.has(field))||new Set(scope.omittedFields).size!==scope.omittedFields.length))
    ||(scope.omittedFields?.includes('tickets.completed-history')&&(state.day.status!=='open'||state.tickets.some(ticket=>!['open','paid'].includes(ticket.status))||scope.commands.some(type=>!isLiveTicketCommand(type)&&!(type==='saveCustomer'&&(scope.customerProfileMode===true||scope.omittedFields.includes('customers.profile-details'))))||state.npActiveTicketRollup!==undefined))
    ||(scope.streamedArchiveMode!==undefined&&scope.streamedArchiveMode!==true)||((scope.commands.some(type=>bookingCommands.has(type))||scope.omittedFields?.includes('floorBookings.history'))&&scope.streamedArchiveMode!==true)
    ||(scope.omittedFields?.includes('floorBookings.history')&&state.floorBookings!==undefined&&(!Array.isArray(state.floorBookings)||state.floorBookings.some(b=>!['reserved','waiting'].includes(b.status))))
    ||state.npTargetedRollup!==undefined||(scope.omittedFields?.includes('tickets.active-details')&&(!scope.omittedFields.includes('tickets.completed-history')||state.tickets.filter(t=>t.npTargetStub!==true).length>1||state.tickets.some(t=>t.npTargetStub===true&&(!Array.isArray(t.tableIds)||!t.tableIds.length||!natural(t.npFloorQuote?.total)||!natural(t.npFloorQuote?.remaining)||!Array.isArray(t.lines)||t.lines.length||!Array.isArray(t.payments)||t.payments.length||!Array.isArray(t.deposits)||t.deposits.length))))
    ||(['archivedCast','archivedStock','archivedTables'].some(section=>state[section]?.some(row=>row.npMasterStub===true)&&!scope.omittedFields?.includes('masters.archived-details')))
    ||(scope.omittedFields?.includes('masters.archived-details')&&scope.commands.some(type=>(!activeTicketCommands.has(type)&&!(type==='saveCustomer'&&(scope.customerProfileMode===true||scope.omittedFields.includes('customers.profile-details'))))||type==='editTicketLine'))
    ||(scope.customerProfileMode!==undefined&&scope.customerProfileMode!==true)
    ||(scope.masterIntegrityMode!==undefined&&scope.masterIntegrityMode!==true)
    ||((scope.omittedFields?.includes('masters.active-extra')||scope.omittedFields?.includes('settings.legacy-details')||scope.commands.some(type=>['saveRolePolicy','saveControls'].includes(type)))&&scope.masterIntegrityMode!==true)
    ||(scope.omittedFields?.includes('masters.active-extra')&&scope.commands.includes('saveLayout'))
    || (scope.omittedFields?.includes('settings.rule-history')&&scope.commands.some(type=>!((isLiveTicketCommand(type)&&!['editTicketLine','correctSettledContents'].includes(type))||['saveCustomer','saveLayout','saveAutoExtensionSettings','saveCardFeeSettings','savePrintSettings','saveCalculationSettings','saveMenuPrice','cancelMenuPrice','saveCastRateSchedule','cancelCastRateSchedule'].includes(type)||scope.masterIntegrityMode===true&&['saveRolePolicy','saveControls'].includes(type))))
    ||(!scope.omittedFields?.includes('customers.profile-details')&&state.customers?.some(row=>row.npCustomerStub===true))
    ||(scope.omittedFields?.includes('customers.profile-details')&&(!Array.isArray(state.customers)||state.customers.some(row=>row.npCustomerStub===true&&(!row.id||typeof row.name!=='string'||Object.hasOwn(row,'memo')||Object.hasOwn(row,'photo')||Object.hasOwn(row,'bottleKeeps')))))
    ||(!scope.omittedFields?.includes('tickets.active-details')&&state.tickets.some(t=>Object.hasOwn(t,'npTargetStub')||Object.hasOwn(t,'npFloorQuote')))
    ||(scope.omittedFields?.includes('tickets.closed-cache')&&(state.day.status!=='closed'||state.tickets.length!==0||scope.commands.some(type=>type!=='open'&&!(scope.streamedArchiveMode===true&&bookingCommands.has(type)))))
    ||(scope.omittedFields?.includes('movements')&&(!Array.isArray(state.movements)||state.movements.length!==0))
    ||(scope.omittedFields?.includes('cashMovements.history')&&(!Array.isArray(state.cashMovements)||state.cashMovements.some(row=>row.date!==state.day.date)))
    ||(scope.omittedFields?.includes('printDocuments.history')&&state.printDocuments!==undefined&&(!Array.isArray(state.printDocuments)||state.printDocuments.length))
    ||!Array.isArray(scope.openingCashHints)||scope.openingCashHints.some(hint=>!isReportDate(hint?.date)||!natural(hint.actualCash)||!scope.closedDates.includes(hint.date))
    ||new Set(scope.openingCashHints.map(hint=>hint.date)).size!==scope.openingCashHints.length)return null;
  const reports=roleGroupAllowed(state,role,'reports');
  if(role!=='admin'&&result.storage!=null||!reports&&state.floorMonthSales!=null||scope.commands.some(type=>reportOperations.has(type)&&(role==='staff'||!reports)||managerOperations.has(type)&&role==='staff'||adminOperations.has(type)&&role!=='admin'||type==='saveCustomer'&&(role==='staff'||!roleGroupAllowed(state,role,'customers')))
    ||(!scope.commands.includes('open')||role==='staff')&&(scope.closedDates.length||scope.openingCashHints.length)
    ||scope.commands.some(type=>!roleAllowsCommand(state,role,{type},undefined)))return null;
  const todayReport=scope.todayReport==null?null:verifyScopedTodayReport(scope.todayReport,state,role,reports);
  if(scope.todayReport!=null&&!todayReport)return null;
  return {role,commands:[...scope.commands],closedDates:[...scope.closedDates].sort(),openingCashHints:scope.openingCashHints.map(({date,actualCash})=>({date,actualCash})),...(scope.omittedFields&&{omittedFields:[...scope.omittedFields]}),...(scope.streamedArchiveMode===true&&{streamedArchiveMode:true}),...(scope.customerProfileMode===true&&{customerProfileMode:true}),...(scope.masterIntegrityMode===true&&{masterIntegrityMode:true}),todayReport};
}

export function scopedOpeningCash(state,scope,date){
  return scope?openingCashSuggestion({...state,closedDays:scope.openingCashHints},date):openingCashSuggestion(state,date);
}

export function scopedCommandAllowed(scope,state,command){
  if(scope?.omittedFields?.includes('tickets.active-details')&&command?.ticketId&&state.tickets.some(t=>t.id===command.ticketId&&t.npTargetStub===true)&&!['pauseVisitAutoExtension','resumeVisitAutoExtension'].includes(command.type))return false;
  if(!scope?.commands.includes(command?.type)||!roleAllowsCommand(state,scope.role,command,undefined))return false;
  if(scopedCastPayrollCommands.includes(command.type)&&(scope.role!=='admin'||!validScopedCastPayrollCommand(command,state)))return false;
  if(command.type==='saveCustomer'&&(scope.role==='staff'||!command.customer||typeof command.customer!=='object'||Array.isArray(command.customer)||Object.hasOwn(command.customer,'creditEnabled')||Object.hasOwn(command.customer,'creditLimit')||command.customerId&&!state.customers?.some(row=>row.id===command.customerId&&!row.restricted)))return false;
  if(todayOnly.has(command.type)&&state.day.status!=='open')return false;
  if(scopedSettlementCommands.includes(command.type)&&!(archivedTenderCommand(command)?scope.role==='admin'&&validArchivedTenderCommand(command)&&archivedTenderDateAllowed(state,command.archiveDate)&&scope.closedDates.includes(command.archiveDate):(
    scopedSettlementAllowed(state,command,{
      activeOnly:scope.omittedFields?.includes('tickets.completed-history'),
      legacyOmitted:scope.omittedFields?.includes('tickets.legacy-details')
    })
  )))return false;
  // Historical opening dates need the complete close context. A scope supports
  // only the next business date; the server also validates canonical rows.
  if(command.type==='open'&&(!isReportDate(command.date)||scope.closedDates.length&&command.date<=scope.closedDates.at(-1)))return false;
  if(archivedCashCommands.includes(command.type)&&(scope.role!=='admin'||!validArchivedCashCommand(command)||!scope.closedDates.includes(command.archiveDate)))return false;
  if(command.type==='correctRegisterCount'&&(scope.role!=='admin'||!scope.closedDates.includes(command.date)||!isRegisterCashAmount(command.actualCash)||typeof command.reason!=='string'||!command.reason.trim()||command.reason.length>120||command.cashDenominations!==undefined&&getCashCountTotal(command.cashDenominations)!==command.actualCash))return false;
  if(command.type==='saveCalculationSettings'&&(scope.role!=='admin'||!isValidCalculationSettings(command.settings)||!validCalculationRuleDate(command.effectiveFrom)||command.effectiveFrom<calculationRuleMinimumDate(state,operationBusinessDate(state))||typeof command.reason!=='string'||!command.reason.trim()||command.reason.length>120))return false;
  if(['saveMenuPrice','cancelMenuPrice'].includes(command.type)){
    if(scope.role!=='admin'||!validMenuPriceCommand(command)||!state.menu.some(row=>row.id===command.menuId))return false;
    if(command.type==='saveMenuPrice'&&command.effectiveFrom<calculationRuleMinimumDate(state,operationBusinessDate(state)))return false;
    if(command.type==='cancelMenuPrice'&&!scope.omittedFields?.includes('settings.rule-history')&&!pendingMenuPriceVersions(menuPriceBook(state,command.menuId)).some(row=>row.id===command.versionId))return false;
  }
  if(['saveCastRateSchedule','cancelCastRateSchedule'].includes(command.type)){
    if(scope.role!=='admin'||!validCastRateCommand(command)||!state.cast.some(row=>row.id===command.castId))return false;
    if(command.type==='saveCastRateSchedule'&&command.effectiveFrom<calculationRuleMinimumDate(state,operationBusinessDate(state)))return false;
    if(command.type==='cancelCastRateSchedule'&&!scope.omittedFields?.includes('settings.rule-history')&&!pendingCastRateVersions(castRateBook(state,command.castId)).some(row=>row.id===command.versionId))return false;
  }
  // Hardware-confirmed multi-step settlement and names/notes for new customer
  // master records are outside this scoped mutation path.
  if(command.type==='settle'&&(state.terminalPaymentControl?.enabled||command.payments?.some(row=>row?.method==='receivable')))return false;
  if(command.type==='seat'&&(command.newCustomer!=null||command.floorBookingId!=null&&!(scope.streamedArchiveMode===true&&state.floorBookings?.some(b=>b.id===command.floorBookingId&&b.date===state.day.date&&['reserved','waiting'].includes(b.status)))))return false;
  if(['recordCashMovement','editCashMovement','voidCashMovement'].includes(command.type)){
    if(!scope.todayReport||scope.role==='staff'||state.day.status!=='open'||command.category==='safe'||!scopedPayee(state,command.cashAccountId))return false;
    if(command.type!=='recordCashMovement'&&!scopedEditableCash(state,command.movementId))return false;
  }
  if(command.type==='issuePrintDocument'&&(command.date!==state.day.date||!state.tickets.some(row=>row.id===command.ticketId)))return false;
  if(command.type==='recordPrintResult'&&(command.date!==state.day.date||!scope.omittedFields?.includes('printDocuments.history')&&!(state.printDocuments??[]).some(row=>row.id===command.documentId&&row.date===command.date)))return false;
  if(command.type==='recordStockOperation'&&(command.kind==='purchaseCancellation'||!scopedPayee(state,command.cashPayment?.cashAccountId)))return false;
  if(command.type==='partialSettleTicket'&&state.terminalPaymentControl?.enabled)return false;
  return true;
}

// Only a fresh, version-fenced day header from the normalized ledger may
// provide the historical register values omitted from the live workspace.
export function scopedRegisterRecord(scope,state,header,historyRevision){
  if(scope?.role!=='admin'||!scope.commands?.includes('correctRegisterCount')||!roleAllowsCommand(state,scope.role,{type:'correctRegisterCount'},undefined)||header?.source!=='indexed'||header.kind!=='day'||!natural(historyRevision)||header.revision!==historyRevision||!scope.closedDates?.includes(header.date)||header.day?.date!==header.date)return null;
  const day=header.day;
  if(!isReportDate(day.date)||!Number.isSafeInteger(day.expectedCash)||!isRegisterCashAmount(day.actualCash)||day.discrepancy!==day.actualCash-day.expectedCash||!Number.isSafeInteger(day.discrepancy)||day.cashDenominations!==undefined&&getCashCountTotal(day.cashDenominations)!==day.actualCash)return null;
  return {date:day.date,expectedCash:day.expectedCash,actualCash:day.actualCash,discrepancy:day.discrepancy,...(day.cashDenominations!==undefined&&{cashDenominations:structuredClone(day.cashDenominations)})};
}

function scopedPayee(state,id){return id==null||id===''||(state.cashAccounts??[]).some(account=>account.id===id&&account.kind==='payee'&&account.enabled!==false);}
export function scopedEditableCash(state,id){
  const row=editableCashMovement(state,id);
  return Boolean(row&&state.day.status==='open'&&row.date===state.day.date&&row.category!=='safe'&&row.cashAccountKind!=='vault'&&!row.stockPurchaseId);
}
