import {renderActiveLineView} from './active-line-view.mjs';
import {writeRelationalExport,demoExportText} from './relational-export.mjs';
import {operationalLookupQuery,demoOperationalLookup,operationalLookupResponse,renderOperationalLookup} from './operational-record-ui.mjs';
import {validInventorySummaryRange,localInventorySummary} from './inventory-range-summary.mjs';
import {scopedCastPayrollAvailable,scopedCastPayrollActions,scopedCastPayrollReads} from './scoped-cast-payroll.mjs';
import {scopedStaffPayrollAvailable,scopedStaffPayrollActions,scopedStaffPayrollReadActions} from './scoped-staff-payroll.mjs';
import {archivedTenderView} from './scoped-tender.mjs';
import {archivedCashCommands,archivedCashView} from './archived-cash.mjs';
import {buildScopedAccounting,validAccountingRange,renderScopedAccounting} from './scoped-accounting.mjs';
import {scopedSettlementAllowed,scopedSettlementIntent} from './scoped-settlement.mjs';
import {localInventoryPage,renderInventoryLedger,validInventoryHistoryFilters} from './inventory-ledger-ui.mjs';
import {parseMerchantCsv,reconcileMerchant,merchantTemplate,syntheticMerchantCsv,merchantResultCsv} from './merchant-reconciliation.mjs';
import {renderMerchantReconciliation} from './merchant-reconciliation-ui.mjs';
import {createProtectedDraftVault,openProtectedDraftCache} from './protected-order-drafts.mjs';
import {orderDraftIdentity,orderDraftLifetime} from './order-drafts.mjs';
import {createOrderDraftStore,orderDraftScope,orderDraftVisit,captureOrderForm,restoreOrderForm,demoOrderDraftKey} from './order-drafts.mjs';
import {nextTableAction,tableMatchesFilter,visitAmount,visitCountdown} from './visit-workflow.mjs';
import {findOrderProducts,renderOrderFilters,renderOrderQuantity,renderOrderReviewButton} from './order-workspace.mjs';
import {stocktakeBasis,stocktakeApprovalEnabled,stocktakeEntries,stocktakeRequestFresh} from './stocktake-approval.mjs';
import {renderStocktakeApprovals} from './stocktake-approval-ui.mjs';
import {individualCheckoutLimit,individualEqualShares,normalizeIndividualCheckout} from './individual-checkout.mjs';
import {renderIndividualCheckoutControls,renderPersonSelector,readIndividualShares,individualDraftRequest,renderIndividualPreview,renderIndividualReceipt} from './individual-checkout-ui.mjs';
import {paymentDifference,renderCheckoutBreakdown,renderCheckoutTotal,renderCheckoutMethodPicker,renderCheckoutCash,renderExtensionTotals} from './checkout-ui.mjs';
import {terminalPaymentEnabled,openTerminalPlan,getTerminalPlan,terminalPlanReady,planPayments} from './terminal-payments.mjs';
import {renderTerminalPlan,renderTerminalResult,renderTerminalSettings,renderTerminalReceipt} from './terminal-payment-ui.mjs';
import {refundApprovalEnabled,refundApprovalEntry,approvalStatus,refundApprovalLabel} from './refund-approval.mjs';
import {previewRefundAuthorization} from './engine.mjs';
import {renderRefundApprovalPage,renderRefundApprovalForm,buildRefundApprovalCsv} from './refund-approval-ui.mjs';
import { buildCouponCsv,getCoupon } from './coupons.mjs';
import { renderCoupons,renderCouponNew,renderCouponApply,renderCouponReason,renderCouponHistory,renderCouponTicket } from './coupons-ui.mjs';
import { renderHelpRateForm,renderHelpReviewForm } from './help-compensation-ui.mjs';
import {createGuestCredentials,guestStoreKey,guestSessionIsActive,getGuestSession} from './guest-orders.mjs';
import {renderGuestOrderDialog,pendingGuestRequests} from './guest-order-ui.mjs';
import {renderBundleOrder} from './menu-bundles-ui.mjs';
import {isBundleUnavailable} from './menu-bundles.mjs';
import { renderAlertThresholds,readAlertThresholds } from './operational-alerts-ui.mjs';
import { renderSalesForecast } from './sales-forecast.mjs';
import {renderOrderOptions,readOrderOptions,cartOptionName} from './menu-options-ui.mjs';
import { buildProfitCsv, getProfitAnalysis, isProfitMonth } from './profit-analysis.mjs';
import { renderProfitAnalysis, renderProfitInputs, readProfitInputs } from './profit-analysis-ui.mjs';
import {buildSettlementFacts} from './settlement-facts.mjs';
import {isMenuSoldOut} from './menu-availability.mjs';
import {renderSoldOutMenu,renderSoldOutChange} from './menu-availability-ui.mjs';
import {productImageMarkup,readProductImageInput} from './menu-image-ui.mjs';
import {renderOperationalAlerts} from './operational-alerts-ui.mjs';
import {getOperationalAlerts} from './operational-alerts.mjs';
import {buildAdvancedAnalyticsCsv} from './advanced-analytics.mjs';
import {procurementDialog,readProcurementForm,renderPurchaseLine,updatePurchaseLineDefault} from './procurement-ui.mjs';
import { renderTicketTransfer, readTicketTransferAction, renderTicketTransferPreview, renderEqualSplitHint } from './ticket-transfer-ui.mjs';
import { previewTicketTransfer } from './engine.mjs';
import {renderKitchenBoard,kitchenFilters,kitchenListLimit} from './kitchen-ui.mjs';
import {canAdvanceKitchenLine,stockReusable} from './kitchen.mjs';
import { renderSecurityAudit } from './security-audit-ui.mjs';
import { bookingForTable, getFloorBooking, isActiveBooking } from './floor-queue.mjs';
import { bookingTimeLabel,renderFloorBookingClose,renderFloorBookingEditor,renderFloorQueue,renderFloorQueueResults } from './floor-queue-ui.mjs';
import { renderCommissionCampaigns,renderCommissionCampaignEditor,renderCommissionCampaignCancel } from './commission-campaign-ui.mjs';
import { apply, businessDate, createDemo, createFloorLookup, discountReasonCodes, exportStoreConfiguration, floorSalesTotals, getItemCommission, getLayoutAreas, getLayoutTables, getManagerDiscountLimit, getOverdueExtensionCount, getTableLabel, getTicketForTable, getTicketTableLabels, maxOverdueExtensionCount, parseStoreConfiguration, quote, summary, tableStatus, yen } from './engine.mjs';
import { icon } from './icons.mjs';
import { getCancellationRefundPayments, orderTaxOverrideRates, previewSettledContents, previewPartialRefund } from './engine.mjs';
import { partialRefundsFor,validMixedRefundAllocation,validRowRefundRequest,validTenderRefundRequest,originalFeeRefundPolicy,originalTenderFeeRefundPolicy } from './partial-refund.mjs';
import { readSettledContents, renderSettledContents } from './settled-edit-ui.mjs';
import { commissionPageSize, renderCashReportPrint, renderDailyReportPrint, renderReport } from './reports.mjs';
import { buildCommissionCsv, getCommissionReport } from './commission-report.mjs';
import { getAutoExtensionNotices, getAutoExtensionPlans, getAutoExtensionSettings, getAutomaticExtensionPlan,
  getNextAutoExtensionAt, getTableAutoExtensionEnabled, getTicketAutoExtensionAt, isVisitAutoExtensionPaused } from './auto-extension.mjs';
import { formatAutoExtensionCountdown, renderAutoExtensionBadge, renderTableAutoExtensionControl,
  renderTableAutoExtensionSettings, renderVisitAutoExtensionPaused } from './auto-extension-ui.mjs';
import { getVisitEndNotices, recordVisitEndAnnouncements, visitEndNoticesKey } from './visit-end-notices.mjs';
import { floorAttention, renderFloorAttention } from './floor-attention.mjs';
import { canWaivePaymentFee, depositGrossAmount, getCardFee, getCardFeeSettings, getDepositPaymentTerms } from './card-fee.mjs';
import { getSettlementPaymentFees } from './engine.mjs';
import { getMonthlyReportSales, getReportDates, getReportPeriod, isReportDate } from './report-period.mjs';
import { auditQueryLimit, matchesAuditFilters } from './audit-filters.mjs';
import { encodeCsv } from './csv-file.mjs';
import { buildDailyReportCsv, buildRegisterCloseCsv } from './report-export.mjs';
import { buildFreeeCsv, buildFreeeExpenseCsv, getFreeeExpenses, readFreeeExpenseFields, renderFreeeExpenseFields } from './freee-export.mjs';
import { accountingCsvColumns, accountingCsvEditor, accountingCsvPreview, buildCustomAccountingCsv, readAccountingCsvEditor } from './accounting-csv.mjs';
import { bindLayoutEditor, commitLayoutFields, floorLayoutStage, handleLayoutEditorAction, layoutAreaTabs, newLayoutDraft, renderLayoutEditor } from './floor-layout.mjs';
import { renderLayoutTransfer } from './layout-transfer.mjs';
import { catalogDeletionBlocker, getOrderCategories, getStoreSettings, stockDeletionBlocker } from './store-settings.mjs';
import {menuPriceBook,effectiveMenuPriceVersions,pendingMenuPriceVersions,menuPriceVersionAt} from './menu-price-history.mjs';
import {castRateBook,pendingCastRateVersions,castRateVersionAt} from './cast-rate-history.mjs';
import {castRateFields,castRateLabel,renderCastRateSettings} from './cast-rate-ui.mjs';
import { commitStoreSettingsEditor, createStoreSettingsEditor, handleStoreSettingsEditorAction, renderStoreSettingsEditor, updateStoreProductControl } from './store-settings-editor.mjs';
import { openBarcodeScanner } from './barcode-scanner.mjs';
import { cloudConfig } from './cloud-config.mjs';
import { createCloudClient } from './cloud-client.mjs';
import { createDeviceLock, deviceLockStorageKey, memoryLockStorage } from './device-lock.mjs';
import { renderDeviceLockScreen, renderDeviceLockSettings, updateDeviceLockScreen } from './device-lock-ui.mjs';
import { renderCloudBanner, renderCloudEntry, renderCloudMigration, renderCloudPanel, renderCloudRestricted, renderStoreOverview } from './cloud-ui.mjs';
import { createLineDemoSettings, readLineSettings, renderLineSettings } from './line-notification-ui.mjs';
import { createStoreGroupDemo } from './store-group-demo.mjs';
import { renderStoreGroups } from './store-group-ui.mjs';
import { bottleKeepFacts, bottleKeepLimit, customerAnniversaryLimit, findCustomer, findSettledCustomerTicket, getReturningCustomerCastSuggestions, isAssignedCustomer, parseCustomersCsv } from './customers.mjs';
import { bottleCustomerChoices, bottleListLimit, renderBottleCustomerPicker, renderBottleEditor, renderBottleProfile, renderBottleWorkspace } from './bottle-keep-ui.mjs';
import { ticketHasReceivable } from './receivables.mjs';
import { cashMovementCategories, cashMovementKinds, editableCashMovement, getCashMovement } from './cash-ledger.mjs';
import { cashAccountOptions, readCashAccounts, renderCashAccountRow, renderCashAccounts, vaultBalance } from './cash-accounts.mjs';
import { buildCashMovementCsv, filterCashLedger, getCashReport } from './cash-report.mjs';
import { cashDisclosure, cashListLimit } from './cash-workspace.mjs';
import { purchaseCancellationBlocker } from './inventory-operations.mjs';
import { renderPrintHistory,renderPrintResult,printHistoryPageSize } from './print-history-ui.mjs';
import { findPrintableTicket, getPrintAutoKind, getPrintDocuments, printVersion, getPrintSettings, getPrintTenderReceived, individualReceiptKind, individualPaymentReceiptBasis, canIssueIndividualPaymentReceipt,canRecordPrintResult } from './print-domain.mjs';
import { printDocumentTitles, printSettingsDocumentKinds, renderDailyPayReceipt, renderExtensionQuote, renderPrintOptions, renderPrintPreview, renderPrintSettings, renderPrintTest } from './print-ui.mjs';
import { eposReceiptDocuments, epsonAssistantLink, makeEposReceipt, readReceiptPrinter, receiptPrinterFromForm,
  renderReceiptPrinterFields, saveReceiptPrinter, sendEposLan } from './receipt-printer.mjs';
import { createPayrollCarryDemo,createHelpCompensationDemo, createCustomerInsightsDemo, createOperationalReviewDemo, createAuditDemo, createBillingDemo, createFloorAttentionDemo, createBookingDemo, createBottleKeepDemo, createCashDemo, createCastDutyDemo, createCustomerNoticeDemo, createLaborDemo, createPayrollDemo, createPhaseTwoDemo, createPeriodReportDemo, createRotationDemo, createShiftDemo, createVisitAnalyticsDemo, createVisitWorkflowDemo } from './phase-two-demo.mjs';
import * as customerUI from './customer-ui.mjs';
import { buildCustomerCohortCsv, customerRankLabels, getCustomerInsights } from './customer-insights.mjs';
import { renderCustomerInsights, renderCustomerRankSettings, readCustomerRankSettings } from './customer-insights-ui.mjs';
import { auditCsvHeaders, auditCsvRows, operationReason, renderAuditLog, renderDiscountForm, renderPersonalSalesAdjustment, visibleAuditEntries } from './operations-ui.mjs';
import { getAdjustablePersonalSalesPeople, personalSalesDiscountModes } from './personal-sales.mjs';
import { getOperationsGuideTopic, getPracticeStatus, renderGuideResults, renderPracticeProgress } from './practice-guide.mjs';
import { paymentCorrectionModel, readPaymentCorrection, renderPaymentCorrection, updatePaymentCorrection } from './payment-correction-ui.mjs';
import { calculateCashTender, cashDenominations, cashEntryMaximum, getCashCountTotal, getCashPaymentAmount } from './register-cash.mjs';
import { attendanceTimeUnits, getAttendanceTimeUnit, getRegisterSettings, operationBusinessDate, registerCutoff } from './register-config.mjs';
import { filterPayrollNames, workOptions } from './work-pay-ui.mjs';
import { getAttendanceBatchRows, readAttendanceBatch, readAttendanceTime, renderAttendanceBatchRows } from './attendance-batch-ui.mjs';
import { renderCloseReview } from './close-review.mjs';
import { registerAmount, registerBlockers, registerDifferenceStatus, registerHistoryLimit, renderRegisterBalances, renderRegisterHistoryRow, renderRegisterWorkspace } from './register-workspace.mjs';
import { renderWorkspaceMenu } from './workspace-menu.mjs';
import { renderSettingsWorkspace, storeSettingEntries } from './settings-workspace.mjs';
import { canEditStoreMember, renderRoleMembers, renderRoleMemberForm, renderRolePermissionPreview } from './role-members.mjs';
import { createStoreMembersDemo, demoMemberOwner, demoMemberProfile } from './store-members-demo.mjs';
import { canDelegatePayroll, getCustomRole, orderWorkspaceActions, readRolePolicy, renderRolePolicy, roleAllowsAction, roleAllowsCommand, roleAllowsPage, roleGroupAllowed, roleLabel } from './role-policy.mjs';
import { renderAnalytics, buildAnalyticsCsv } from './analytics.mjs';
import { getDailyPayLimit, getPayrollDailyPays, getPayrollDraft, getPayrollRangeStatements, getPayrollTemplates, isPayrollMonth, MissingPayrollRateError,
  previewPayroll, previewPayrollRange } from './payroll.mjs';
import * as payrollUI from './payroll-ui.mjs';
import { getPayrollVariables } from './payroll-formula.mjs';
import { renderTicketHistory, bindTicketHistory, selectTicketHistoryTable } from './ticket-history.mjs';
import { archivePage,buildArchiveProjection } from './archive-history.mjs';
import {demoBusinessManifest,demoBusinessPage,validBusinessManifest,validBusinessPage,renderBusinessDataView} from './business-data-view.mjs';
import { renderArchiveHistory,demoClosedLedgerPage,demoArchiveCapacity } from './archive-history-ui.mjs';
import { demoClosedPeriod,validClosedPeriodRange,buildClosedPeriodCsv,closedPeriodSelection } from './closed-period.mjs';
import {buildScopedPayrollRange,renderScopedPayrollRange,buildScopedPayrollRangeCsv,validPayrollRangeRequest} from './scoped-payroll-range.mjs';
import {scopedOpeningCash,scopedRegisterRecord,scopedEditableCash} from './live-scope.mjs';
import {renderScopedTodayReport,renderScopedInventory,scopedTodayReportCsv,scopedTodayCashCsv,scopedTodayCashRows,scopedTodayReceipts} from './scoped-today-report.mjs';
import { readShiftBatch, readShiftForm, renderShiftBatch, renderShiftEditor, renderShiftReview, renderShifts } from './shifts-ui.mjs';
import { castDutyModes, getAssignableCast, getCastDutyMode } from './cast-duty.mjs';
import { activeCastAssignments, splitCastRotation } from './cast-rotation.mjs';
import { renderCastRotationBoard, renderCastRotationHistory, renderCastRotationTicket, renderRotationAssignmentFields, rotationPageSize } from './cast-rotation-ui.mjs';
import { buildTeamPerformanceCsv, renderTeamPerformance } from './team-performance.mjs';
import { getStaffLabor, isLaborDate } from './labor-workspace.mjs';
import { getStaffOwnPayroll, getStaffPayrollDelegation, getStaffPayrollDraft, previewStaffPayroll, previewStaffPayrollRange, staffPayrollMemberRoles } from './staff-payroll.mjs';
import { findManagedPayrollRecord, getManagedPayrollOptions, readStaffPayrollAdjustments, renderManagedStaffPayroll, renderOwnStaffPayroll,
  renderStaffPayrollAdjustment, renderStaffPayrollBatch, renderStaffPayrollDraft, renderStaffPayrollFinal,
  renderStaffPayrollRange, renderStaffPayrollRangePrint, renderStaffPayrollTemplates, staffPayrollPrintRecord } from './staff-payroll-ui.mjs';
import { buildLaborCsv, getLaborReport } from './labor-report.mjs';
import { renderLaborHighlights, renderLaborReport, renderStaffAttendance, renderStaffAttendanceForm,
  renderStaffPersonForm, renderStaffRateForm,renderStaffRoster } from './labor-ui.mjs';
import { getAvailableInitialSets, initialSetForSeat } from './set-schedule.mjs';
import { requiredSeatSet, freeTimeCutoff, nextFreeTimeEnd, seatQuote } from './seat-pricing.mjs';
import { getCastWorkspace, listCastAttendance } from './cast-self.mjs';
import { readManagedAttendance, renderCastAttendance, renderCastShiftRequest, renderCastWorkspace, renderManagedAttendance, renderManagedBreakRow } from './cast-self-ui.mjs';
import { canApplyOrderLineDiscount, canExcludeOrderService, canOverrideOrderTax, castAllocationUnits, defaultItemTaxRateBps, getCalculationSettings, calculationRuleMinimumDate,calculationRuleAt, serviceRoundingUnits } from './calculation-settings.mjs';
import { getOrderLineDiscountAmount, getTicketDiscountableSubtotal } from './order-line-discount.mjs';
import { handleInitialSetScheduleClick, readInitialSetSchedule, readSeatPricing, renderInitialSetSchedule } from './set-schedule-ui.mjs';

const app = document.querySelector('#app');
const dialog = document.querySelector('#dialog');
const workspaceMenu = document.querySelector('#workspace-menu');
const notifications = document.querySelector('#notifications');
const autoExtensionLive = document.querySelector('#auto-extension-live');
const visitEndLive = document.querySelector('#visit-end-live');
const printOutput = document.querySelector('#print-output');
const deviceLockScreen = document.querySelector('#device-lock-screen');
const storageKey = 'np-pos-preview.demo.v1';
const legacyStorageKey = 'np-pos-preview.legacy-demo.v1';
const floorViewStorageKey = 'np-pos-preview.floor-view.v1';
const cloudWorkspaceKey = 'np-pos-preview.cloud-workspace.v1';
const pages = {
  'cast-workspace': {title:'マイページ',icon:'user',group:'スタッフ管理',roles:['cast'],help:'打刻、勤務希望、日払い、自分の支給明細'},
  floor: { title: 'ホール', icon: 'grid', group:'営業', help: '席を選んで、来店・注文・延長・会計を操作できます。' },
  commission: { title: '歩合・成績', icon: 'users', group:'スタッフ管理' },
  stock: { title: '在庫', icon: 'box', group:'営業', help: 'メニューの注文に連動した在庫と、品目の増減履歴。' },
  register: {title:'レジ締め',icon:'wallet',group:'顧客・資金'},
  reports: { title: '日報', icon: 'chart', group:'分析・レポート', help: '営業日ごとの売上、入出金、レジ締めを確認できます。' },
  tickets: { title: '伝票履歴', icon: 'ticket', group:'分析・レポート', help: '決済方法や期間で会計済み伝票・取消履歴を確認できます。' },
  analytics: { title: '経営分析', icon: 'trend', group:'分析・レポート', help: '期間ごとの売上、来店、決済、歩合を確認できます。' },
  'refund-approvals':{title:'返金・取消承認',icon:'history',group:'分析・レポート',roles:['admin'],help:'会計取消と部分返金の二者承認・記録・履歴を管理します。'},
  coupons:{title:'クーポン管理',icon:'ticket',group:'営業',roles:['admin'],help:'1回限りの割引クーポンを発行し、利用状況と履歴を管理できます。'},
  'customer-insights':{title:'顧客分析・ランク',icon:'chart',group:'分析・レポート',roles:['admin'],help:'記録上の来店日数・売上で自動ランクを判定し、継続来店や売上寄与を分析します。'},
  profit:{title:'月次損益',icon:'trend',group:'分析・レポート',roles:['admin'],help:'経費・人件費・原価を含む月次損益と損益分岐点を確認できます。'},
  'operational-alerts':{title:'営業確認・異常候補',icon:'alert',group:'分析・レポート',roles:['admin'],help:'会計・値引き・現金差額の確認候補と対応履歴を確認できます。'},
  kitchen:{title:'厨房・提供管理',icon:'box',group:'営業',roles:['admin','manager','staff']},
  rotation:{title:'付け回し',icon:'users',group:'営業',roles:['admin','manager','staff']},
  'product-sales': { title: '商品別売上', icon: 'box', group:'分析・レポート', help: '商品ごとの販売数量と売上を確認できます。' },
  payroll: { title: '給与・支給明細', icon: 'wallet', group:'スタッフ管理', roles:['admin'], help: '出勤、手当・控除、支給明細を管理できます。' },
  'staff-payroll': {title:'従業員の給与・時給',icon:'wallet',group:'スタッフ管理',roles:['admin','manager'],help:'勤務者の給与、確定明細、時給履歴'},
  'staff-payroll-own': {title:'自分の勤怠・給与明細',icon:'user',group:'スタッフ管理',roles:['manager','staff'],help:'本人の出退勤と確定済みの支給明細'},
  shifts: { title: 'シフト', icon: 'calendar', group:'スタッフ管理', help: '勤務希望と確定シフトを日・週・月で確認できます。' },
  attendance: {title:'勤怠',icon:'clock',group:'スタッフ管理',help:'役職別の出退勤を記録し、キャストの打刻を確認します。'},
  labor: {title:'勤怠・人件費',icon:'users',group:'分析・レポート',roles:['admin'],help:'役職・勤務者ごとに出勤者数、勤務時間、人件費を集計できます。'},
  'team-performance': { title: 'スタッフ成績', icon: 'users', group:'分析・レポート', roles:['admin'], help: 'マネージャーとスタッフが確定した会計を確認できます。' },
  cash: { title: '入出金管理', icon: 'cash', group:'顧客・資金' },
  customers: { title: '顧客管理', icon: 'users', group:'顧客・資金', help: '登録情報と来店・指名履歴を確認できます。' },
  bottles: { title: 'ボトルキープ管理', icon: 'box', group:'顧客・資金' },
  settings: { title: '店舗設定', icon: 'settings', group: '店舗設定' },
};
const quickPages = ['floor','commission','stock','reports','cast-workspace'];
const mobilePages = ['floor','tickets','reports','cast-workspace'];
const statuses = {
  available: '空席', active: '利用中', soon: '終了間近', overtime: '時間超過', paid: '会計済',
};
const tenderMethods = { cash: '現金', card: 'カード', qr: 'QR決済' };
const orderCatalogPageSize = 24;
const dateTime = new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
const prettyDate = new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo', month: 'long', day: 'numeric', weekday: 'short' });
const number = new Intl.NumberFormat('ja-JP', { maximumFractionDigits: 6 });
const ownerActions = new Set(['coupon-new','coupon-apply','coupon-revoke','coupon-remove','coupon-history','coupon-csv','alert-thresholds','profit-inputs','profit-csv','settlement-facts-export','store-settings', 'stock-settings','menu-price-settings','menu-price-cancel','menu-price-history-more','cast-rate-settings','cast-rate-cancel','cast-rate-history-more', 'edit-layout', 'layout-transfer', 'layout-export',
  'discount-review', 'discount-reject', 'cancel-settlement', 'partial-refund', 'partial-refund-line', 'reopen-ticket', 'ops-settings', 'print-settings', 'billing-settings', 'billing-settings-tab', 'calculation-settings', 'customer-merge', 'customer-link', 'customer-import', 'settled-ticket-customer', 'settled-ticket-payment', 'set-schedule',
  'accounting-settings', 'accounting-add-column', 'accounting-remove-column','correct-register-count','role-policy-editor',
  'cash-accounts','cash-account-add','cash-account-remove-new','settled-ticket-companions','demo-backup','demo-backup-download']);
const managerActions = new Set(['ticket-split','ticket-merge','ticket-partial-settle','open', 'close', 'stock-adjust', 'stocktake', 'stock-cancel-purchase', 'discount', 'cancel-line', 'cancel-deposit', 'customer-detail', 'customer-new', 'customer-edit', 'customer-visit',
  'record-cash', 'report-mode', 'report-day', 'report-export', 'cash-export', 'ticket-end', 'ticket-set-time', 'ticket-guests',
  'edit-ticket-line', 'cancel-ticket-extension', 'ops-notices','edit-cash-movement','void-cash-movement','edit-deposit','personal-sales-adjustment']);
const cloudLabels = { admin: '店舗管理者', manager: 'マネージャー', staff: 'スタッフ', cast: 'キャスト', trainee: '体入' };
let demoProfileId;
let demoLineSettings = createLineDemoSettings();
let demoStoreMembers = createStoreMembersDemo();

let cloudState;
let demoRole = 'admin';
let demoRefundReviewer=false;
let demoPractice = null;
const castNoticesSeen = new Map();
let state = loadState();
let stockSearch = '';
let stockCategory = '';
let stockBarcodeExact = false;
let activeBarcodeScan;
let stockLowOnly = false;
let stockHistoryId = '';
let stockHistoryLimit=50;
let page = readPage();
let selected = state.tables.find((table) => getTicketForTable(state, table.id))?.id ?? null;
let visitAnchor=null;
let visitFeedback=null;
let attentionReturn=null;
let area = null;
let { view: floorView, area: planArea } = loadFloorView();
let filter = 'all';
let showHiddenStock = false;
let reportDate = '';
let reportInterval = {mode:'day'};
let scopedReportPages={reports:0,cash:0,stock:0};
let cashReportInterval = {mode:'day'};
let cashFilters = {};
let cashHistoryLimit = cashListLimit;
let registerHistoryDate = '';
let registerHistoryCount = registerHistoryLimit;
let analyticsRange = {};
let profitMonth = '';
let couponSearch='',couponFilter='all';
let payrollMonth = '';
let payrollNameQueries = {};
let payrollCastId = '';
let scopedCastPayrollRequest=null,scopedCastPayrollResult=null,scopedCastPayrollError='';
let staffPayrollMonth = '';
let staffPayrollPersonKey = '';
let scopedStaffPages={roster:0,attendance:0};
let teamRange = {};
let laborRange = {};
let teamRole = 'all';
let shiftDate = '';
let shiftMode = 'week';
let shiftSearch = '';
let storeSettingSearch = '';
let kitchenSearch = '';
let kitchenFilter = 'all';
let kitchenLimits = {};
let kitchenPendingLine = null;
let rotationSearch = '';
let rotationLimit = rotationPageSize;
let rotationPending = false;
let shiftRequestsOnly = false;
let shiftListPage = 0;
let reportExportError = '';
let commissionCast = '';
let commissionPeriod = {mode:'day'};
let commissionSearch = '';
let commissionLimits = {};
let customersQuery = '';
let bottleSearch = '';
let bottleLimits = {};
let customerFilters = {};
let customerListPage=0;
let customerInsightView = {rank:'',page:0};
let mobileDetails = false;
let workspaceMenuContent = '';
let workspaceMenuQuery = '';
let workspaceMenuOpener = '';
let modal = null;
let priorFocus = null;
let lastStatuses = '';
let lastAutoExtensionNotices = '';
let lastVisitEndNotices = '';
let pendingVisitAutoExtensionTicket = null;
const announcedAutoExtensions = new Map();
const announcedVisitEnds = new Map();
let announcedVisitEndDate = '';
let lastMinute = '';
let saveAvailable = true;
let pendingStorage = false;
let committing = false;
let visitCommitRender;
let syncingLocalExtensions = false;
let cloudBusy = false;
let cloudMessage = '';
let cloudActionError = '';
let offlineVerifiedUid;
let offlineRestartError = '';
let restoringOffline;
const cloud = createCloudClient(cloudConfig, { onChange: cloudUpdated, pollMs: 6000,
  offlineKeyFor: (uid) => persistentDeviceLock.getOfflineDataKey(uid),
  offlineAccessAllowed: (uid, storeId) => {
    const lock = persistentDeviceLock.snapshot;
    const hint = rememberedCloudStore();
    return lock.enabled && lock.uid === uid && hint?.uid === uid && hint.id === storeId;
  },
});
cloudState = cloud.snapshot;
let visibleDeviceLock;
let deviceLockBusy = false;
let deviceLockMessage = '';
const deviceLockChanged = () => queueMicrotask(syncDeviceLockScreen);
let deviceStorage;
try { deviceStorage = window.localStorage; } catch { /* Device storage is unavailable. */ }
const persistentDeviceLock = createDeviceLock({storage:deviceStorage,onChange:deviceLockChanged,
  exclusive:(action)=>navigator.locks?.request(deviceLockStorageKey,action) ?? action()});
const sampleDeviceLock = createDeviceLock({storage:memoryLockStorage(),onChange:deviceLockChanged});
let orderSessionStorage;try{orderSessionStorage=window.sessionStorage;}catch{/* Drafts remain in memory when browser storage is disabled. */}
const orderDraftStore=createOrderDraftStore({demoStorage:deviceStorage,cloudStorage:orderSessionStorage});
const protectedDraftCache=openProtectedDraftCache(globalThis.indexedDB);
const protectedDraftVault=createProtectedDraftVault({cache:protectedDraftCache,storage:deviceStorage,
  exclusive:action=>navigator.locks?.request(deviceLockStorageKey,action)??action(),
  validateKey:info=>{try{const record=JSON.parse(deviceStorage.getItem(deviceLockStorageKey));return record?.uid===info.uid&&record.salt===info.generation&&!record.locked;}catch{return false;}}});
let protectedDraftSession=null,hydratingDrafts=null,protectedHydrationEpoch=0;
function protectedKey(uid){return persistentDeviceLock.getProtectedDraftKey(uid);}
function draftKeyFor(active){const uid=active?.orderDraftScope?.mode==='cloud'&&active.orderDraftScope.uid,key=uid&&protectedKey(uid);return key&&protectedDraftSession?.uid===uid&&protectedDraftSession.generation===key.generation?key:null;}
function suspendProtectedDrafts(){protectedHydrationEpoch++;hydratingDrafts=null;protectedDraftSession=null;try{orderDraftStore.suspendProtectedCloud();}catch{/* Memory is cleared before any storage failure. */}}
function draftRecordsWithIds(records){return records.map(row=>({...row,data:{...row.data,draftId:row.data.draftId??crypto.randomUUID()}}));}
function mergeProtectedDraftRecords(primary,secondary){const found=new Map(primary.map(row=>[orderDraftIdentity(row.scope,row.visit),row]));for(const row of secondary){const id=orderDraftIdentity(row.scope,row.visit);if(!found.has(id))found.set(id,row);}return [...found.values()];}
async function activateProtectedDrafts(uid){
  const key=protectedKey(uid);if(!key)throw new Error('端末PINを解除してから保護された注文下書きを確認してください。');
  if(protectedDraftSession?.uid===uid&&protectedDraftSession.generation===key.generation&&orderDraftStore.cloudProtected)return true;
  if(hydratingDrafts?.uid===uid&&hydratingDrafts.generation===key.generation)return hydratingDrafts.promise;
  if(cloudState.user?.uid&&cloudState.user.uid!==uid)throw new Error('保護された下書きのアカウントが異なります。');
  const hydration={uid,generation:key.generation,epoch:protectedHydrationEpoch};
  const assertCurrent=()=>{if(hydration.epoch!==protectedHydrationEpoch||protectedKey(uid)?.generation!==key.generation||cloudState.user?.uid&&cloudState.user.uid!==uid)throw new Error('端末PINまたはアカウントの状態が変わりました。');};
  hydration.promise=(async()=>{
    const previous=draftRecordsWithIds(orderDraftStore.cloudRecords(uid));
    const encrypted=await protectedDraftVault.list(uid,key);assertCurrent();
    const existing=new Set(encrypted.map(row=>orderDraftIdentity(row.scope,row.visit)));
    const additions=previous.filter(row=>!existing.has(orderDraftIdentity(row.scope,row.visit)));
    for(const row of additions){assertCurrent();if(row.data.operationId)await protectedDraftVault.intent(row,key,row.data.operationId);else await protectedDraftVault.save(row,key);}
    assertCurrent();
    orderDraftStore.activateProtectedCloud(uid,mergeProtectedDraftRecords(encrypted,additions));
    protectedDraftSession={uid,generation:key.generation};return true;
  })();hydratingDrafts=hydration;
  try{return await hydration.promise;}finally{if(hydratingDrafts===hydration)hydratingDrafts=null;}
}
async function clearProtectedDraftUser(uid){
  if(!uid)return;
  if(protectedDraftSession?.uid===uid||hydratingDrafts?.uid===uid)suspendProtectedDrafts();
  if(protectedDraftVault.marked(uid))await protectedDraftVault.clear(uid);
}


function activeDeviceLock() {
  return cloudState.userVerified || persistentDeviceLock.snapshot.enabled ? persistentDeviceLock : sampleDeviceLock;
}

function isDeviceLocked() {
  return activeDeviceLock().snapshot.locked;
}

function syncDeviceLockScreen() {
  const controller = activeDeviceLock();
  const status = controller.snapshot;
  if (status.locked) {
    if (visibleDeviceLock !== controller) {
      visibleDeviceLock = controller;
      if(controller===persistentDeviceLock)suspendProtectedDrafts();
      offlineVerifiedUid = undefined;
      deviceLockMessage = '';
      void cloud.setWorkspaceLocked(true);
      activeBarcodeScan?.close();
      if (dialog.open) dialog.close();
      if (workspaceMenu.open) workspaceMenu.close();
      modal = null;
      priorFocus = null;
      workspaceMenuContent = '';
      for (const root of [app,dialog,workspaceMenu,notifications,autoExtensionLive,visitEndLive]) root?.replaceChildren();
      clearPrintOutput();
      document.body.classList.add('device-screen-locked');
      deviceLockScreen.innerHTML = renderDeviceLockScreen({sample:controller === sampleDeviceLock,providers:cloudConfig.providers});
      deviceLockScreen.hidden = false;
      deviceLockScreen.querySelector('[name=pin]').focus({preventScroll:true});
    }
    if(!deviceLockScreen.querySelector('[data-lock-wait]'))return; // lock transition can synchronously erase an MFA view
    updateDeviceLockScreen(deviceLockScreen,status,deviceLockBusy,deviceLockMessage || status.error);
    syncDeviceMfaChallenge();
    return;
  }
  if (!visibleDeviceLock || deviceLockBusy) return;
  visibleDeviceLock = undefined;
  deviceLockMessage = '';
  deviceLockScreen.hidden = true;
  deviceLockScreen.replaceChildren();
  document.body.classList.remove('device-screen-locked');
  if (!cloudState.store && !demoPractice) state = loadState();
  syncFloorSelection();
  render();
  app.querySelector('#workspace')?.focus({preventScroll:true});
  void cloud.setWorkspaceLocked(false).then(restoreCloud).catch(()=>{});
}

function checkDeviceActivity(event) {
  const active = activeDeviceLock();
  if (event.isTrusted) active.activity();
  const status = active.check();
  if (status.locked) {
    if (!deviceLockScreen.contains(event.target)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }
}

async function unlockDeviceScreen(form, method) {
  if (!visibleDeviceLock || deviceLockBusy) return;
  const controller = visibleDeviceLock;
  const {uid} = controller.snapshot;
  const values = new FormData(form ?? undefined);
  deviceLockBusy = true;
  deviceLockMessage = '';
  syncDeviceLockScreen();
  try {
    if (method) {
      const verifiedUid = method==='mfa'?await cloud.resolveDeviceMfa({factorId:String(values.get('factor')??''),code:String(values.get('code')??'')})
        :await cloud.verifyDeviceLockAccount(uid,{method,email:String(values.get('email') ?? ''),password:String(values.get('password') ?? '')});
      if(!verifiedUid)return; // Firebase first-factor success alone never resets the PIN.
      if(controller===persistentDeviceLock){await clearProtectedDraftUser(uid).catch(()=>{});orderDraftStore.deactivateProtectedCloud(uid,[]);}
      controller.resetAfterIdentityCheck(verifiedUid);
      if (controller === persistentDeviceLock) await cloud.clearOfflineSnapshot().catch(() => {});
    } else {
      await controller.unlock(String(values.get('pin') ?? ''));
      if (controller === persistentDeviceLock) {offlineVerifiedUid = uid;await activateProtectedDrafts(uid);}
    }
  } catch (error) {
    deviceLockMessage = error.message;
    const input = form?.querySelector(method==='mfa'?'[name=code]':method ? '[name=password]' : '[name=pin]');
    if (input) { input.value = ''; input.focus(); }
  } finally {
    deviceLockBusy = false;
    syncDeviceLockScreen();
  }
}
function syncDeviceMfaChallenge(){
  const recovery=deviceLockScreen.querySelector('.device-lock-recovery');if(!recovery)return;
  const challenge=cloudState.mfaChallenge?.mode==='device'?cloudState.mfaChallenge:null,existing=recovery.querySelector('[data-device-mfa]');
  for(const control of recovery.querySelectorAll('#device-recovery-form,[data-device-google]'))control.hidden=Boolean(challenge);
  if(!challenge){existing?.remove();return;}
  if(existing?.dataset.deviceMfa!==String(challenge.id)){
    existing?.remove();recovery.open=true;
    const container=document.createElement('div');container.dataset.deviceMfa=challenge.id;
    container.innerHTML=`<p>二段階認証を完了するとPINをリセットできます。</p><form id="device-mfa-form"><label class="field"><span>認証方法</span><select name="factor">${challenge.hints.map(hint=>`<option value="${escape(hint.id)}">${escape(hint.label)}</option>`).join('')}</select></label><label class="field"><span>確認コード（6桁）</span><input name="code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}" required></label><button class="btn btn-primary" type="submit">確認してPINをリセット</button><button class="btn btn-secondary" type="button" data-device-mfa-cancel>本人確認を取り消す</button></form>`;
    recovery.append(container);container.querySelector('[name=code]').focus();
  }
  for(const control of recovery.querySelectorAll('#device-mfa-form input,#device-mfa-form select,#device-mfa-form button'))control.disabled=deviceLockBusy;
}

async function saveDeviceLockSettings(form) {
  const active = modal;
  const controller = activeDeviceLock();
  const sample = controller === sampleDeviceLock;
  const values = new FormData(form);
  const enabled = values.get('deviceLockEnabled') === 'on';
  const pin = String(values.get('deviceNewPin') ?? '');
  const submit = form.querySelector('#submit-dialog');
  submit.disabled = true;
  try {
    if (enabled && pin !== String(values.get('deviceConfirmPin') ?? '')) throw new Error('確認用PINが一致していません。');
    const uid=sample?'demo':cloudState.user?.uid,oldKey=!sample&&protectedKey(uid);
    if(!sample&&protectedDraftVault.marked(uid)&&!oldKey)throw new Error('保存済みの下書きを新しいPINへ移行するため、端末ロックを一度解除してください。');
    let preserved=!sample?draftRecordsWithIds(orderDraftStore.cloudRecords(uid)):[];
    if(oldKey){await protectedDraftVault.flush();preserved=mergeProtectedDraftRecords(await protectedDraftVault.list(uid,oldKey),preserved);}
    // PIN metadata and IndexedDB are separate durability domains. Do not
    // rotate/disable a key while any protected orders would require migration.
    if(oldKey&&(!enabled||pin)&&preserved.length)throw new Error('PINの変更・解除前に、保存した注文下書きと送信結果を確認し、確定または破棄してください。');
    await controller.configure({uid,enabled,pin,
      minutes:Number(values.get('deviceLockMinutes')),currentPin:String(values.get('deviceCurrentPin') ?? ''),
      beforeChange:sample?undefined:async latest=>{
        if(!latest)return;
        const rows=await protectedDraftCache.list(uid);
        if(rows.some(row=>row.generation===latest.salt&&row.status!=='discarded'&&row.savedAt+orderDraftLifetime>Date.now()))
          throw new Error('別のタブに未処理の注文下書きがあります。確定または破棄してからPINを変更・解除してください。');
      }});
    if (!sample) {
      if (enabled) {
        const key=protectedKey(uid);if(!key)throw new Error('端末保護の保存鍵を確認してください。');
        // First enable imports existing session drafts; rotation is only
        // allowed when the protected draft set is empty.
        if(!oldKey||oldKey.generation!==key.generation){await protectedDraftVault.replace(uid,preserved,key);orderDraftStore.activateProtectedCloud(uid,preserved);protectedDraftSession={uid,generation:key.generation};}
        else await activateProtectedDrafts(uid);
        await cloud.saveOfflineSnapshot({force:true}).catch(() => {});
      }else{
        await clearProtectedDraftUser(uid);orderDraftStore.deactivateProtectedCloud(uid,preserved);await cloud.clearOfflineSnapshot().catch(() => {});
      }
    }
    if (modal === active && dialog.open) {
      dialog.close();
      render();
      toast('画面ロックの設定を保存しました。');
    }
  } catch (error) {
    if (modal === active && dialog.open) showError(error.message);
  } finally {
    if (submit.isConnected) submit.disabled = false;
  }
}

function escape(value = '') {
  return String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

function readSavedState() {
  if (demoPractice) return null;
  return localStorage.getItem(storageKey) ?? localStorage.getItem(legacyStorageKey);
}

function loadState() {
  return loadLocalData() ?? createPhaseTwoDemo();
}

function loadLocalData() {
  try {
    const stored = JSON.parse(readSavedState());
    if (stored?.day && Array.isArray(stored.tables) && Array.isArray(stored.tickets) && Array.isArray(stored.menu)) return stored;
  } catch { /* A fresh sample is available when storage is blocked. */ }
  return null;
}

function saveState(next) {
  state = next;
  if (demoPractice) return;
  try { localStorage.setItem(storageKey, JSON.stringify(state)); }
  catch { saveAvailable = false; }
}

function defaultFloorView(){
  return matchMedia('(min-width: 768px) and (max-width: 1050px), (min-width: 768px) and (pointer: coarse)').matches?'plan':'list';
}

function floorDetailIsOverlay(){return matchMedia('(max-width: 767px)').matches;}

function loadFloorView() {
  const areas = getLayoutAreas(state);
  try {
    const preference = JSON.parse(localStorage.getItem(floorViewStorageKey));
    if (['plan','list'].includes(preference?.view)) {
      return { view: preference.view, area: areas.includes(preference.area) ? preference.area : (areas[0] ?? null) };
    }
  } catch { /* The list is available when storage is blocked. */ }
  return { view: defaultFloorView(), area: areas[0] ?? null };
}

function setFloorView(view, nextArea = planArea) {
  floorView = view;
  planArea = nextArea;
  if (cloudState?.store || demoPractice) return;
  try { localStorage.setItem(floorViewStorageKey, JSON.stringify({ view, area: planArea })); }
  catch { /* The current view remains available in memory. */ }
}

function revealTable(id) {
  selected = id;
  const table = state.tables.find((entry) => entry.id === id);
  if (floorView === 'plan' && table && table.area!==planArea) setFloorView('plan', table.area);
}

function visitWorkspaceKey() {
  return JSON.stringify([cloudState?.store?.id??null,cloudState?.user?.uid??null,currentRole(),currentProfileId()??null,state.day.date,Boolean(demoPractice)]);
}

function visitOrigin(ticketId,preferred=selected) {
  const ticket=state.tickets.find(row=>row.id===ticketId&&['open','paid'].includes(row.status));
  if(!ticket)return null;
  const tableId=ticket.tableIds.includes(preferred)?preferred:ticket.tableIds[0];
  return {ticketId,tableId,scope:visitWorkspaceKey()};
}

function revealVisitTable(tableId,ticket,{detail=false}={}) {
  const table=state.tables.find(row=>row.id===tableId);
  if(!table)return false;
  revealTable(tableId);
  if(area!==null&&area!==table.area)area=table.area;
  if(!tableMatchesFilter(tableStatus(state,tableId),filter,Number.isSafeInteger(ticket?.checkoutRequestedAt)))filter='all';
  mobileDetails=detail;
  visitAnchor={tableId,ticketId:ticket?.id??null,scope:visitWorkspaceKey()};
  return true;
}

function restoreVisit(origin) {
  if(!origin||page!=='floor'||origin.scope!==visitWorkspaceKey())return false;
  const current=visitOrigin(origin.ticketId,origin.tableId);
  if(!current)return false;
  const ticket=getTicketForTable(state,current.tableId);
  if(ticket?.id!==current.ticketId)return false;
  return revealVisitTable(current.tableId,ticket,{detail:true});
}

function floorTableButton(tableId) {
  return [...app.querySelectorAll('.floor-content [data-action=table]')].find(button=>button.dataset.id===tableId);
}

function focusFloorTable(tableId,{scroll=true}={}) {
  const seat=floorTableButton(tableId);
  if(!seat)return;
  if(scroll)seat.scrollIntoView({block:'nearest',inline:'nearest'});
  (seat.disabled?app.querySelector('#floor-title'):seat)?.focus({preventScroll:true});
}

function focusAttention(origin,{scroll=true}={}){
  if(!origin||origin.scope!==visitWorkspaceKey()||page!=='floor')return false;
  const entry=[...app.querySelectorAll('[data-action=floor-attention][data-id]')].find(el=>el.dataset.id===origin.ticketId);
  const details=entry?.closest('details');
  if(details)details.open=true;
  const control=entry??app.querySelector('#floor-attention-title');
  if(!control)return false;
  control.focus({preventScroll:!scroll});
  return true;
}

function captureFloorPosition(){
  if(page!=='floor')return null;
  const plan=app.querySelector('.floor-content .layout-stage-scroll');
  return {tableId:selected,scope:visitWorkspaceKey(),view:floorView,area:floorView==='plan'?planArea:area,
    x:window.scrollX,y:window.scrollY,planX:plan?.scrollLeft,planY:plan?.scrollTop};
}

function restoreFloorPosition(position){
  if(!position||page!=='floor'||position.scope!==visitWorkspaceKey()||position.tableId!==selected
    ||position.view!==floorView||position.area!==(floorView==='plan'?planArea:area))return;
  const plan=app.querySelector('.floor-content .layout-stage-scroll');
  if(plan&&position.planX!==undefined)plan.scrollTo(position.planX,position.planY);
  window.scrollTo(position.x,position.y);
}

function closeFloorDetail(){
  const origin=attentionReturn;
  const position=captureFloorPosition();
  attentionReturn=null;mobileDetails=false;
  render();
  if(floorDetailIsOverlay()&&!focusAttention(origin,{scroll:false}))focusFloorTable(selected,{scroll:false});
  restoreFloorPosition(position);
}

function visitHeader(origin,ticket) {
  if(!origin)return '';
  const table=ticket?.tableIds.includes(origin.tableId)?origin.tableId:ticket?.tableIds[0]??origin.tableId;
  return `<div class="np-visit-header"><strong>${escape(tableName(table))}</strong>
    ${ticket?`<span>No. ${escape(ticket.number)} · ${ticket.guests}名${ticket.tableIds.length>1?` · ${ticket.tableIds.length}卓共有`:''}</span>`:''}</div>`;
}

function visitResultFor(command,next,active,queued) {
  if(page!=='floor'||!['seat','order','extend','extendOverdue','settle','depart'].includes(command.type))return null;
  const source=active?.visitReturn;
  if(command.type!=='seat'&&(!source||source.scope!==visitWorkspaceKey()))return null;
  const ticket=command.type==='seat'?getTicketForTable(next,command.tableIds[0]):next.tickets.find(row=>row.id===command.ticketId);
  const departed=command.type==='depart'&&!queued;
  if(!ticket&&!departed)return null;
  const tableId=command.type==='seat'?command.tableIds[0]
    :ticket?.tableIds.includes(source.tableId)?source.tableId:ticket?.tableIds[0]??source.tableId;
  if(!tableId)return null;
  const message=queued?'送信待ちです。':{seat:'来店を登録しました。',order:'注文を確定しました。',extend:'延長を確定しました。',
    extendOverdue:'延長を確定しました。',settle:'会計を確定しました。',depart:'退店を確定しました。'}[command.type];
  if(departed){
    if(getTicketForTable(next,tableId))return null;
    if(!revealVisitTable(tableId,null))return null;
  }else if(!revealVisitTable(tableId,ticket,{detail:true}))return null;
  visitFeedback={...visitAnchor,kind:command.type,status:queued?'pending':'saved',message,
    ...(command.type==='order'&&!queued&&{note:`${command.items.reduce((sum,row)=>sum+row.quantity,0)}点`}),
    ...(command.type==='settle'&&!queued&&Number.isSafeInteger(ticket.settlement?.paid)&&{note:`今回のお支払い ${yen(ticket.settlement.paid)}`})};
  return visitFeedback;
}

function activeVisitFeedback(ticketId) {
  const result=visitFeedback;
  if(!result||result.scope!==visitWorkspaceKey()||result.ticketId!==ticketId)return null;
  if(result.status==='pending'&&!cloudState.pending&&!cloudState.pendingVolatile)return null;
  const ticket=ticketId&&state.tickets.find(row=>row.id===ticketId);
  if(ticketId&&(!ticket||!['open','paid'].includes(ticket.status)||result.kind==='settle'&&result.status==='saved'&&ticket.status!=='paid'))return null;
  if(ticketId===null&&getTicketForTable(state,result.tableId))return null;
  return result;
}

function renderVisitFeedback(result) {
  return result?`<div class="np-visit-result" data-visit-result="${result.kind}" data-visit-save="${result.status}">
    ${icon(result.status==='pending'?'clock':'check',16)}<span>${escape(result.message)}</span>${result.note?`<strong>${escape(result.note)}</strong>`:''}</div>`:'';
}

function renderFloorReturn(lookup) {
  const anchor=visitAnchor;
  if(mobileDetails||!anchor||anchor.scope!==visitWorkspaceKey())return '';
  const ticket=anchor.ticketId?visitOrigin(anchor.ticketId,anchor.tableId):null;
  const tableId=ticket?.tableId??anchor.tableId;
  const holder=lookup.ticket(tableId);
  const free=anchor.ticketId===null&&!holder;
  if(!state.tables.some(row=>row.id===tableId)||!free&&holder?.id!==anchor.ticketId)return '';
  const status=lookup.status(tableId);
  const label=free?'空席':status==='paid'?'退店待ち':statuses[status];
  const result=activeVisitFeedback(anchor.ticketId);
  return `<section class="np-floor-return" aria-label="直前に操作した卓">
    <div><strong>${escape(tableName(tableId))}</strong><span>${label}</span>${renderVisitFeedback(result)}</div>
    ${button(free?'卓を表示':'伝票を開く','floor-return-visit',{id:tableId,tone:'secondary',glyph:'chevron-right'})}</section>`;
}

function selectVisibleTicket() {
  if (!state.tables.some((table) => table.id === selected && table.area === planArea)) {
    selected = state.tables.find((table) => table.area === planArea && getTicketForTable(state,table.id))?.id ?? null;
  }
}

function syncFloorSelection() {
  const areas = getLayoutAreas(state);
  if (area !== null && !areas.includes(area)) area = null;
  if (!areas.includes(planArea)) {
    const selectedTable = state.tables.find((table) => table.id === selected);
    const fallback = selectedTable?.area ?? areas[0] ?? null;
    if (planArea !== fallback) setFloorView(floorView, fallback);
  }
  if (floorView === 'plan') selectVisibleTicket();
  else if (selected && !state.tables.some((table) => table.id === selected)) selected = null;
}

function readPage() {
  const key = window.location.hash.slice(1);
  return canOpenPage(key) ? key : defaultPage();
}

function defaultPage() { return currentRole() === 'cast' ? 'cast-workspace' : 'floor'; }

function go(key,{settingsQuery}={}) {
  if (!canOpenPage(key)) return;
  if (key==='settings' && (settingsQuery!==undefined||page!==key)) storeSettingSearch=settingsQuery??'';
  page = key;
  if (window.location.hash !== `#${key}`) history.replaceState(null, '', `#${key}`);
  window.scrollTo(0, 0);
  render();
}

function canOpenPage(key) {
  const role = currentRole();
  if(cloudState?.historyReadOnly)return false;
  if(cloudState?.coldOffline && key !== 'floor' && !(key==='rotation'&&state.offlineRotation)) return false;
  if(key==='settings')return ['admin','manager','staff'].includes(role);
  if(cloudState?.liveScope){
    if(!['admin','manager','staff'].includes(role))return false;
    if(key==='floor')return true;
    if(key==='tickets')return role!=='staff'&&Boolean(cloudState.liveScope.todayReport)&&roleAllowsPage(state,role,key,currentProfileId());
    if(key==='kitchen')return roleGroupAllowed(state,role,'orders')&&roleAllowsPage(state,role,key,currentProfileId());
    if(key==='stock')return roleGroupAllowed(state,role,'inventory')&&roleAllowsPage(state,role,key);
    if(key==='payroll')return !cloudState.liveScope.omittedFields?.includes('work-schedule.history')&&!cloudState.liveScope.omittedFields?.includes('attendance.history')&&!cloudState.liveScope.omittedFields?.includes('payroll.records.history')&&role==='admin'&&scopedCastPayrollAvailable(cloudState.liveScope)&&roleAllowsPage(state,role,key);
    if(key==='attendance')return !cloudState.liveScope.omittedFields?.includes('attendance.history')&&role==='admin'&&scopedStaffPayrollAvailable(cloudState.liveScope)&&roleAllowsPage(state,role,key);
    if(key==='staff-payroll')return !cloudState.liveScope.omittedFields?.includes('attendance.history')&&!cloudState.liveScope.omittedFields?.includes('payroll.records.history')&&role==='admin'&&scopedStaffPayrollAvailable(cloudState.liveScope)&&roleAllowsPage(state,role,key);
    if(key==='shifts')return role!=='staff'&&!cloudState.liveScope.omittedFields?.includes('work-schedule.history')
      && Array.isArray(state.shifts)&&roleAllowsPage(state,role,key,currentProfileId());
    if(key==='refund-approvals')return role==='admin'&&cloudState.liveScope.commands.includes('reviewRefundApproval');
    if(key==='customers'||key==='bottles')return cloudState.liveScope.commands.includes('saveCustomer')&&['admin','manager'].includes(role)&&roleGroupAllowed(state,role,'customers')&&roleAllowsPage(state,role,key,currentProfileId());
    if(key==='register')return role!=='staff'&&Boolean(cloudState.liveScope.todayReport)&&roleAllowsPage(state,role,key,currentProfileId());
    return (key==='reports'||key==='cash'&&role!=='staff')&&Boolean(cloudState.liveScope.todayReport)&&roleGroupAllowed(state,role,'reports');
  }
  if (key === 'staff-payroll' && !Object.values(staffPayrollGrants()).some(Boolean)) return false;
  return Object.hasOwn(pages,key) && roleAllowsPage(state,role,key,currentProfileId())
    && (key === 'floor' ? role !== 'cast' : (pages[key].roles ?? ['admin','manager']).includes(role));
}

function currentRole() {
  return cloudState?.store?.role ?? demoRole;
}

function currentProfileId() {
  if (cloudState?.store) return cloudState.store.profileId;
  return !demoPractice && getCustomRole(state,demoProfileId)?.base === demoRole ? demoProfileId : undefined;
}

function staffPayrollGrants() {
  const allows = (permission) => canDelegatePayroll(state,currentRole(),currentProfileId(),permission);
  return {viewPayslips:allows('viewPayslips'),viewRates:allows('viewHourlyRates'),editRates:allows('editHourlyRates')};
}

function ownStaffPayroll() {
  return cloudState.store ? state.staffPayrollSelf ?? null : getStaffOwnPayroll(state,demoActor().id,currentRole());
}

function managedStaffPayroll() {
  const admin = currentRole() === 'admin';
  const model = admin || !cloudState.store ? getStaffPayrollDelegation(state,currentRole(),currentProfileId(),{staffOnly:Boolean(cloudState.liveScope)}) : state.staffPayrollDelegation;
  const options = getManagedPayrollOptions(model,admin);
  const person = options.find(({key}) => key === staffPayrollPersonKey) ?? options.find(({enabled}) => enabled) ?? options[0];
  return {model,admin,person,month:staffPayrollMonth || state.day.date.slice(0,7),...staffPayrollGrants()};
}

function currentRoleLabel() {
  return roleLabel(state,currentRole(),currentProfileId());
}

function currentRoleAllows(group) {
  if(cloudState?.liveScope&&group==='customers'&&!cloudState.liveScope.commands.includes('setTicketCustomer'))return false;
  if (cloudState?.coldOffline && (['reports','staffing','inventory'].includes(group)
    || group === 'customers' && !state.offlineCustomerSearch)) return false;
  return roleGroupAllowed(state,currentRole(),group,currentProfileId());
}

function demoActor() {
  const profileId = currentProfileId();
  if(demoRole==='admin'&&demoRefundReviewer)return {id:'demo-refund-admin-b',label:'デモ店舗管理者B',role:'admin'};
  return { id: `demo-${profileId ?? demoRole}`, label: `デモの${currentRoleLabel()}`, role: demoRole, ...(profileId && {profileId}) };
}

const offlineWorkspaceActions = new Set([
  'dismiss','navigate','open-workspace-menu','close-workspace-menu','floor-view','layout-view-area','table','filter','floor-return-visit','hide-detail','open','seat','order',
  'move','extend','settle','depart','serve','receipt','payment-equal-split','individual-custom','individual-clear','checkout-method','checkout-cash-exact','checkout-split-methods','checkout-simple','checkout-return','category','product','order-line-stage','order-line-edit',
  'order-line-remove','order-line-reset','order-draft-confirm','order-draft-discard','add-payment','remove-payment','cloud-sync-review','cloud-sync-retry',
  'cloud-sync-discard','cloud-sync-close','floor-attention','close','open-ticket','seat-guest-primary','seat-guest-remove',
  'rotation-board','rotation-ticket','rotation-change','rotation-transfer','rotation-edit','rotation-remove','rotation-next','rotation-more',
  ...orderWorkspaceActions,
]);

const scopedOfflineOrderActions=new Set(['order','category','product','order-line-stage','order-line-edit','order-line-remove','order-line-reset','order-draft-confirm','order-draft-discard',...orderWorkspaceActions]);
const scopedViewActions=new Set(['dismiss','navigate','open-workspace-menu','close-workspace-menu','floor-view','layout-view-area','table','filter','floor-return-visit','hide-detail','open-ticket','floor-attention','receipt','device-lock-now','receipt-printer-browser']);
const scopedCloudActions=new Set(['cloud-open','cloud-refresh','cloud-select-store','cloud-sign-out','cloud-demo','cloud-sync-review','cloud-sync-retry','cloud-sync-close','cloud-sync-discard']);
const scopedActionCommand=Object.freeze({
  ...Object.fromEntries(orderWorkspaceActions.map(action=>[action,'order'])),
  open:'open',seat:'seat',move:'move',order:'order',category:'order',product:'order','order-line-stage':'order','order-line-edit':'order','order-line-remove':'order','order-line-reset':'order','order-draft-confirm':'order','order-draft-discard':'order',
  extend:'extend','extend-overdue':'extendOverdue',deposit:'deposit',settle:'settle','payment-equal-split':'settle','individual-custom':'settle','individual-clear':'settle','add-payment':'settle','remove-payment':'settle',
  'checkout-method':'settle','checkout-cash-exact':'settle','checkout-split-methods':'settle','checkout-simple':'settle','checkout-return':'settle',
  depart:'depart',close:'close','auto-extension-pause':'pauseVisitAutoExtension','auto-extension-checkout':'pauseVisitAutoExtension','auto-extension-resume':'resumeVisitAutoExtension','table-auto-extension':'setTableAutoExtension','ticket-note':'saveTicketNote','ticket-checkout-request':'setCheckoutRequest',serve:'serve','kitchen-stage':'kitchenStage',
  'record-cash':'recordCashMovement','edit-cash-movement':'editCashMovement','void-cash-movement':'voidCashMovement','print-document':'issuePrintDocument','print-history-result':'recordPrintResult',
  'edit-ticket-line':'editTicketLine','cancel-line':'cancelLine','cancel-ticket-extension':'cancelTicketExtension','ticket-end':'adjustTicketEnd','ticket-set-time':'adjustTicketEnd','ticket-guests':'adjustTicketGuests',
  discount:'discount','discount-review':'approveDiscount','discount-reject':'rejectDiscount',void:'void','edit-deposit':'editDeposit','cancel-deposit':'cancelDeposit',
  'ticket-split':'splitTicket','ticket-merge':'mergeTicket','ticket-partial-settle':'partialSettleTicket','menu-sold-out':'setMenuSoldOut','menu-sold-out-change':'setMenuSoldOut',
  'shift-new':'saveShift','shift-edit':'saveShift','shift-approve':'saveShift','shift-remove':'removeShift',
  'stock-adjust':'recordStockOperation','correct-register-count':'correctRegisterCount',
  'role-policy-editor':'saveRolePolicy','role-custom-add':'saveRolePolicy','role-custom-remove':'saveRolePolicy','ops-settings':'saveControls','calculation-settings':'saveCalculationSettings','menu-price-settings':'saveMenuPrice','menu-price-cancel':'cancelMenuPrice','menu-price-history-more':'saveMenuPrice','cast-rate-settings':'saveCastRateSchedule','cast-rate-cancel':'cancelCastRateSchedule','cast-rate-history-more':'saveCastRateSchedule',
  'customer-new':'saveCustomer','customer-edit':'saveCustomer','customer-detail':'saveCustomer','customer-anniversary-add':'saveCustomer','customer-anniversary-remove':'saveCustomer',
  'bottle-profile':'saveCustomer','bottle-register':'saveCustomer','bottle-update':'saveCustomer','bottle-correct':'saveCustomer','bottle-discard':'saveCustomer',
  'ticket-customer':'setTicketCustomer','seat-customer-clear':'setTicketCustomer','ticket-companions':'setTicketCompanion','save-ticket-companion':'setTicketCompanion','seat-guest-primary':'seat','seat-guest-remove':'seat',
  'settled-ticket-customer':'correctSettledTicketCustomer','settled-ticket-companions':'correctSettledTicketCompanion','settled-ticket-payment':'correctSettledTicketPayments',
  'settled-ticket-contents':'correctSettledContents','cancel-settlement':'cancelSettlement','partial-refund':'refundSettledLine','partial-refund-line':'refundSettledLine','reopen-ticket':'reopenTicket',
});

function refundActor(){return cloudState.store?{id:cloudState.user?.uid,label:cloudState.user?.email??'店舗管理者',role:currentRole()}:demoActor();}
function scopedApprovalAvailable(entry,allowTargetStub=false){
  const scope=cloudState.liveScope,command={type:'executeRefundApproval',approvalId:entry.id};
  const ticketId=scopedSettlementIntent(state,command)?.ticketId;
  return scope.commands.includes(command.type)&&scopedSettlementAllowed(state,command,{
    activeOnly:scope.omittedFields?.includes('tickets.completed-history'),
    allowTargetStub,
    legacyOmitted:scope.omittedFields?.includes('tickets.legacy-details')&&state.tickets.some(row=>row.id===ticketId&&row.npTargetStub!==true)
  });
}
async function openRefundApproval(action,approvalId,decision){
  if(cloudState.liveScope&&(action==='refund-approval-execute'||decision==='approve')){
    const entry=refundApprovalEntry(state,approvalId),ticketId=entry?.command.ticketId;
    const storeId=cloudState.store?.id;
    if(ticketId&&state.tickets.some(row=>row.id===ticketId&&row.npTargetStub===true)){
      try{await cloud.focusTicket(ticketId);}
      catch(error){toast(error.message,{error:true});return;}
      if(cloudState.store?.id!==storeId||page!=='refund-approvals'||dialog.open)return;
    }
    if(!entry||!permittedAction(action)||!scopedApprovalAvailable(entry)){
      toast('対象の伝票と承認内容を最新の状態で確認してください。',{error:true});return;
    }
  }
  openDialog(action,{approvalId,decision});
}
function approvalPage(){page='refund-approvals';history.replaceState(null,'','#refund-approvals');window.scrollTo(0,0);}
function permittedAction(action) {
  if (isDeviceLocked()) return false;
  if(action==='role-policy'||action.startsWith('role-members-'))return canManageStoreMembers();
  if(action==='role-policy-editor'&&!canManageStoreMembers())return false;
  if(['audit-log','audit-more','audit-today','audit-export'].includes(action))return currentRole()==='admin'
    &&(!cloudState.store||cloudState.store.hasState&&cloudState.status==='synced'&&!cloudState.pending&&!cloudState.coldOffline&&!cloudState.historyReadOnly);
  if(['register-history-clear','register-history-more','archive-register-open'].includes(action))return page==='register'&&canOpenPage(page)
    &&(action!=='archive-register-open'||Boolean(cloudState.liveScope)&&permittedAction('archive-search'));
  if(action==='cash-more')return page==='cash'&&canOpenPage(page);
  if(action==='archive-cash-open-day')return page==='cash'&&Boolean(cloudState.liveScope?.closedDates.length)
    && permittedAction('archive-cash-page');
  if (action.startsWith('bottle-') && (!canOpenPage('bottles')||cloudState.store&&action!=='bottle-more'&&(cloudState.status!=='synced'||cloudState.pending))) return false;
  if (action==='bottle-more') return page==='bottles'&&canOpenPage(page);
  if (action==='commission-adjustment') return page==='commission'&&canOpenPage(page)&&state.day.status==='open'
    && (!cloudState.store||cloudState.status==='synced'&&!cloudState.pending)&&permittedAction('personal-sales-adjustment');
  if (action.startsWith('rotation-') && !canOpenPage('rotation')) return false;
  if (['kitchen-filter','kitchen-more'].includes(action)) return page==='kitchen'&&canOpenPage(page);
  if (['floor-queue-today','floor-queue-retry'].includes(action)) return modal?.type==='floor-queue'&&permittedAction('floor-queue');
  if (['shift-today','shift-period','shift-navigate','shift-requests','shift-page'].includes(action)) return page==='shifts'&&canOpenPage(page);
  if (['floor-more','ticket-more','line-more'].includes(action)) return page === 'floor' && hasWorkspace() && !cloudState.historyReadOnly;
  if(action.startsWith('active-record-'))return currentRole()==='admin'&&!currentProfileId()&&!cloudState.coldOffline&&(!cloudState.store||cloudState.liveScope?.streamedArchiveMode===true&&cloudState.status==='synced'&&!cloudState.pending&&!cloudState.restricted);
  if(action.startsWith('stock-ledger-'))return currentRole()==='admin'&&!cloudState.coldOffline&&(!cloudState.store||(cloudState.status==='synced'||(cloudState.historyReadOnly||cloudState.liveScope)&&cloudState.status==='conflict')&&cloudState.store.hasState);
  if(['archive-cash-edit','archive-cash-void','archive-cash-page'].includes(action))return currentRole()==='admin'&&!cloudState.coldOffline&&!cloudState.historyReadOnly&&!cloudState.pending&&(!cloudState.store||
    cloudState.status==='synced'&&cloudState.store.hasState===true&&(!cloudState.liveScope||archivedCashCommands.every(type=>cloudState.liveScope.commands.includes(type))));
  if(action==='archive-tender-correct')return currentRole()==='admin'&&!cloudState.coldOffline&&!cloudState.historyReadOnly&&(!cloudState.store||cloudState.liveScope?.commands.includes('correctSettledTicketPayments')&&cloudState.status==='synced'&&!cloudState.pending&&cloudState.store?.hasState===true);
  if(action==='archive-register-correct')return currentRole()==='admin'&&cloudState.liveScope?.commands.includes('correctRegisterCount')&&cloudState.status==='synced'&&!cloudState.pending&&!cloudState.coldOffline&&!cloudState.historyReadOnly&&cloudState.store?.hasState===true;
  if(action.startsWith('archive-accounting-'))return currentRole()==='admin'&&!cloudState.coldOffline&&!cloudState.historyReadOnly&&(!cloudState.store||cloudState.status==='synced'&&!cloudState.pending&&cloudState.store.hasState);
  if(action.startsWith('archive-payroll-range'))return currentRole()==='admin'&&!cloudState.coldOffline&&!cloudState.historyReadOnly&&(!cloudState.store||cloudState.status==='synced'&&cloudState.store.hasState);
  if(action.startsWith('archive-'))return currentRole()==='admin'&&!cloudState.coldOffline&&(!cloudState.store||(cloudState.status==='synced'||(cloudState.historyReadOnly||cloudState.liveScope)&&cloudState.status==='conflict')&&cloudState.store.hasState);
  if(cloudState.historyReadOnly)return action==='dismiss'||action.startsWith('cloud-');
  if(cloudState.liveScope){
    if(action==='focus-ticket')return cloudState.status==='synced'&&!cloudState.pending&&!cloudState.coldOffline;
    if(action==='device-lock-now')return activeDeviceLock().snapshot.enabled;
    if(action==='device-lock-settings')return cloudState.status==='synced'&&!cloudState.coldOffline&&activeDeviceLock().snapshot.available
      && cloudState.userVerified&&(!persistentDeviceLock.snapshot.enabled||persistentDeviceLock.snapshot.uid===cloudState.user?.uid);
    if(['scope-customers-prev','scope-customers-next'].includes(action))return page==='customers'&&cloudState.status==='synced'&&canOpenPage(page);
    if(cloudState.coldOffline||cloudState.status==='offline'){
      if(scopedViewActions.has(action)||scopedCloudActions.has(action))return true;
      return navigator.onLine===false&&cloudState.scopedOfflineReady&&cloudState.liveScope.commands.includes('order')
        && scopedOfflineOrderActions.has(action)&&roleAllowsAction(state,currentRole(),action,currentProfileId());
    }
    if(action==='edit-layout'||action.startsWith('layout-editor-'))return currentRole()==='admin'&&cloudState.status==='synced'&&!cloudState.pending&&cloudState.liveScope.commands.includes('saveLayout')&&roleAllowsAction(state,currentRole(),action,currentProfileId());
    if(['billing-settings','billing-settings-tab','payment-brand-add','payment-brand-remove'].includes(action))return currentRole()==='admin'&&cloudState.status==='synced'&&!cloudState.pending&&['saveAutoExtensionSettings','saveCardFeeSettings'].every(type=>cloudState.liveScope.commands.includes(type))&&roleAllowsAction(state,currentRole(),action,currentProfileId());
    if(['print-settings','print-test','receipt-printer-test'].includes(action))return currentRole()==='admin'&&cloudState.status==='synced'&&!cloudState.pending&&cloudState.liveScope.commands.includes('savePrintSettings')&&currentRoleAllows('printing');
    if(Object.hasOwn(scopedCastPayrollActions,action)||scopedCastPayrollReads.includes(action)){
      return page==='payroll'&&currentRole()==='admin'&&scopedCastPayrollAvailable(cloudState.liveScope)&&cloudState.status==='synced'&&!cloudState.pending
        &&roleAllowsAction(state,currentRole(),action,currentProfileId())
        &&(!Object.hasOwn(scopedCastPayrollActions,action)||cloudState.liveScope.commands.includes(scopedCastPayrollActions[action]));
    }
    if(Object.hasOwn(scopedStaffPayrollActions,action)||scopedStaffPayrollReadActions.includes(action)){
      return currentRole()==='admin'&&scopedStaffPayrollAvailable(cloudState.liveScope)&&cloudState.status==='synced'&&!cloudState.pending
        &&['staff-payroll','attendance'].includes(page)&&roleAllowsAction(state,currentRole(),action,currentProfileId())
        &&(!Object.hasOwn(scopedStaffPayrollActions,action)||cloudState.liveScope.commands.includes(scopedStaffPayrollActions[action]));
    }
    if(['cancelled-receipt','scope-cancelled-page'].includes(action))return currentRole()==='admin'&&cloudState.status==='synced'&&Boolean(cloudState.liveScope.todayReport);
    if(action.startsWith('refund-approval-')){
      const command={'refund-approval-enable':'enableRefundApproval','refund-approval-disable':'requestRefundApproval','refund-approval-review':'reviewRefundApproval','refund-approval-execute':'executeRefundApproval','refund-approval-export':'reviewRefundApproval'}[action];
      return currentRole()==='admin'&&cloudState.status==='synced'&&!cloudState.pending&&cloudState.liveScope.commands.includes(command);
    }
    if(['scope-today-receipt','scope-today-csv','scope-cash-csv'].includes(action))return cloudState.status==='synced'&&Boolean(cloudState.liveScope.todayReport)&&currentRoleAllows('reports')&&(action!=='scope-cash-csv'||currentRole()!=='staff');
    if(['scope-report-prev','scope-report-next'].includes(action))return ['reports','cash','stock'].includes(page)&&canOpenPage(page);
    if(['print-history','print-history-filter','print-history-more'].includes(action))return roleAllowsAction(state,currentRole(),action,currentProfileId())&&currentRoleAllows('printing');
    if(action==='floor-queue'||action==='floor-wait-new'||action.startsWith('floor-booking-')){
      const scope=cloudState.liveScope,command=action==='floor-booking-seat'?'seat':action==='floor-booking-arrive'?'markFloorBookingArrival':action==='floor-booking-close'?'closeFloorBooking':'saveFloorBooking';
      return scope.streamedArchiveMode===true&&cloudState.status==='synced'&&!cloudState.pending&&currentRoleAllows('seatGuests')&&roleAllowsAction(state,currentRole(),action==='floor-booking-more'?'floor-queue':action,currentProfileId())&&(['floor-queue','floor-booking-more'].includes(action)||scope.commands.includes(command));
    }
    if(scopedViewActions.has(action)||scopedCloudActions.has(action))return true;
    if(cloudState.status!=='synced'||cloudState.pending)return false;
    const command=action==='save-ticket-companion'&&modal?.type==='settled-ticket-companions'?'correctSettledTicketCompanion':scopedActionCommand[action];
    if(!cloudState.liveScope.commands.includes(command)||!roleAllowsAction(state,currentRole(),action,currentProfileId()))return false;
    if(action==='stock-adjust'&&(!cloudState.liveScope.commands.includes('stockAdjust')||state.day.status!=='open'||currentRole()==='staff'))return false;
    if(['settle','auto-extension-checkout','ticket-partial-settle'].includes(action)&&(!cloudState.liveScope.commands.includes('settle')||terminalPaymentEnabled(state)))return false;
    if(['record-cash','edit-cash-movement','void-cash-movement'].includes(action)&&(!cloudState.liveScope.todayReport||state.day.status!=='open'||currentRole()==='staff'))return false;
    return true;
  }
  if(action.startsWith('merchant-'))return currentRole()==='admin'&&!cloudState.coldOffline&&(!cloudState.store||cloudState.status==='synced'&&cloudState.store.hasState);
  if ((action === 'floor-queue' || action.startsWith('floor-booking-') || action === 'floor-wait-new')
    && (cloudState.coldOffline || cloudState.store && cloudState.status === 'offline')) return false;
  if (action === 'floor-ticket-history' && !canOpenPage('tickets')) return false;
  if(action.startsWith('guest-')&&(demoPractice||cloudState.coldOffline||cloudState.store&&cloudState.status==='offline'))return false;
  if (action === 'device-lock-now') return activeDeviceLock().snapshot.enabled;
  if (action === 'device-lock-settings') return activeDeviceLock().snapshot.available
    && !cloudState.coldOffline
    && (activeDeviceLock() === sampleDeviceLock || cloudState.userVerified && (!persistentDeviceLock.snapshot.enabled
      || persistentDeviceLock.snapshot.uid === cloudState.user?.uid));
  if (cloudState.coldOffline && !offlineWorkspaceActions.has(action)) return false;
  if(terminalPaymentEnabled(state)&&cloudState.store&&(cloudState.coldOffline||cloudState.status==='offline')&&(action==='settle'||action.startsWith('terminal-')))return false;
  if (cloudState.coldOffline && (action === 'close' && !state.offlineCloseSummary
    || action.startsWith('rotation-') && !state.offlineRotation)) return false;
  const store = cloudState.store;
  if(action==='print-history-result'&&store&&cloudState.status!=='synced')return false;
  if (action.startsWith('practice-')) return !store;
  if (demoPractice && (action.startsWith('cloud-') || action.startsWith('demo-'))) return false;
  if (store && (!cloudState.state || !store.hasState)) return action === 'dismiss' || action.startsWith('cloud-');
  const role = currentRole();
  if (!roleAllowsAction(state,role,action,currentProfileId())) return false;
  if(['stocktake-settings','stocktake-demo-user'].includes(action))return role==='admin'&&(!store||cloudState.status==='synced')&&(action!=='stocktake-demo-user'||(!store&&!demoPractice));
  if(action==='stocktake-review')return ['admin','manager'].includes(role)&&(!store||cloudState.status==='synced');
  if(action.startsWith('refund-approval-'))return role==='admin'&&(!cloudState.store||cloudState.status!=='offline')&&(action!=='refund-approval-demo-user'||(!cloudState.store&&!demoPractice));
  if (role === 'cast') return ['dismiss','navigate','ops-guide','ops-guide-explain'].includes(action) || action.startsWith('cast-') || action.startsWith('cloud-')
    || (!store && ['demo','demo-role'].includes(action));
  if (action.startsWith('cast-rate-')) return role==='admin'&&ownerActions.has(action);
  if (action.startsWith('cast-')) return false;
  if(action.startsWith('menu-sold-out'))return ['admin','manager'].includes(role);
  if (action.startsWith('procurement')) return ['procurement-supplier','procurement-approve','procurement-cancel','procurement-reverse'].includes(action)
    ? role==='admin' : ['admin','manager'].includes(role);
  if (action.startsWith('staff-payroll-own-')) return canOpenPage('staff-payroll-own');
  if (action === 'staff-payroll-rate') return canOpenPage('staff-payroll') && staffPayrollGrants().editRates;
  if (action.startsWith('staff-payroll-managed-')) return canOpenPage('staff-payroll') && staffPayrollGrants().viewPayslips;
  if (action.startsWith('staff-payroll-')) return role === 'admin';
  if (action.startsWith('attendance-')) return canOpenPage('attendance');
  if (store && action.startsWith('demo')) return false;
  if(action==='review-operational-alert')return role==='admin';
  if (action.startsWith('payroll-')) return role === 'admin';
  if (action.startsWith('labor-')) return role === 'admin';
  if (action.startsWith('shift-')) return canOpenPage('shifts');
  if (ownerActions.has(action) || action.startsWith('commission-campaign') || action.startsWith('line-notifications') || action.startsWith('role-custom-') || action.startsWith('store-editor-') || action.startsWith('layout-editor-')
    || action.startsWith('payment-brand-')) return role === 'admin';
  if (managerActions.has(action)) return role === 'admin' || role === 'manager';
  if (['table-auto-extension','auto-extension-pause','auto-extension-checkout','auto-extension-resume','ticket-customer','ticket-note','extend-overdue'].includes(action)) {
    return ['admin','manager','staff'].includes(role);
  }
  return true;
}

function button(text, action, { glyph, tone = '', cls = '', id, data = '', disabled = false } = {}) {
  if (!permittedAction(action)) return '';
  return `<button type="button" class="btn ${tone ? `btn-${tone}` : ''} ${cls}" data-action="${action}"${id === undefined ? '' : ` data-id="${escape(id)}"`} ${data}${disabled ? ' disabled' : ''}>${glyph ? icon(glyph, 16) : ''}${text}</button>`;
}

function pill(status, label = statuses[status]) {
  return `<span class="pill pill-${status}"><span class="dot"></span>${label}</span>`;
}

function tableName(id) {
  return getTableLabel(state, id);
}

function staffName(id) {
  return state.cast.find((person) => person.id === id)?.name
    ?? state.archivedCast?.find((person) => person.id === id)?.name ?? id;
}

function lineStaffNames(line) {
  return (line.castIds ?? []).map((id, index) => line.castNames?.[index] ?? staffName(id)).map(escape).join('・');
}

function tokyoDateTimeValue(at) {
  return new Date(at + 9 * 60 * 60_000).toISOString().slice(0,16);
}

function parseTokyoDateTime(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return NaN;
  const at = Date.parse(`${value}:00+09:00`);
  return Number.isFinite(at) && tokyoDateTimeValue(at) === value ? at : NaN;
}

function ticketAuditButton(ticket, date) {
  return currentRole() === 'admin' ? button('操作履歴','audit-log',{glyph:'history',tone:'quiet',id:ticket.id,
    data:`data-ticket-audit="true" data-date="${escape(date)}"`}) : '';
}

function ticketLineActions(ticket, line) {
  if (ticket.status !== 'open' || line.cancelledAt != null) return '';
  const data = `data-ticket="${escape(ticket.id)}"`;
  if (line.category === '延長') return line.menuId === 'nominationExtra' ? '' : button('延長を取り消す','cancel-ticket-extension',{id:line.id,data});
  return button('明細を訂正','edit-ticket-line',{id:line.id,data})
    + (line.category !== 'セット' ? button('明細を取り消す','cancel-line',{id:line.id,data,tone:'danger'}) : '');
}

function renderTicketLineControls(ticket, line) {
  return ticketLineActions(ticket,line) ? `<button type="button" class="icon-btn ticket-line-more" data-action="line-more" data-ticket="${escape(ticket.id)}" data-id="${escape(line.id)}" aria-label="${escape(line.name)}のその他" aria-haspopup="dialog">${icon('more',18)}</button>` : '';
}

function extensionPlans(source = state) {
  return source.menu.filter((item) => item.enabled !== false && item.category === '延長' && item.duration);
}

function titles(ticket) {
  return ticket.tableIds.map(tableName).join('・');
}

function renderSide() {
  const store = cloudState.store;
  const workspaceName = store?.name ?? '銀座店';
  const role = currentRoleLabel();
  return `<aside class="sidebar">
    <div class="brand" aria-label="NP POS"><img src="np-pos.svg" alt="" width="38" height="38"><span class="brand-word">NP <small>POS</small></span></div>
    <div class="store"><span class="store-icon">${icon('store', 16)}</span><span class="store-name">${escape(workspaceName)}<small>${store ? 'クラウド店舗' : 'デモ店舗'}</small></span></div>
    <nav class="side-nav" aria-label="メインメニュー">
      ${hasWorkspace() ? quickPages.filter(canOpenPage).map((key) => `<button type="button" class="nav-link" data-action="navigate" data-id="${key}" ${page === key ? 'aria-current="page"' : ''}>${icon(pages[key].icon, 18)}<span>${pages[key].title}</span></button>`).join('') : ''}
    </nav>
    <nav class="mobile-primary-nav" aria-label="下部メニュー">
      ${hasWorkspace() ? mobilePages.filter(canOpenPage).map((key) => `<button type="button" class="nav-link" data-action="navigate" data-id="${key}" ${page === key ? 'aria-current="page"' : ''}>${icon(pages[key].icon,20)}<span>${pages[key].title}</span></button>`).join('') : ''}
      ${renderWorkspaceMenuTrigger(true)}
    </nav>
    <div class="side-bottom">
      ${store ? '' : `<button type="button" class="demo-button" data-action="demo" aria-label="サンプル操作" title="サンプル操作">${icon('refresh', 16)}<span>サンプル操作</span>${icon('chevron-right', 14)}</button>`}
      <div class="operator"><span class="avatar">店</span><div><strong>${escape(role)}</strong><small>${store ? 'クラウドモード' : 'デモモード'}</small></div></div>
    </div>
  </aside>`;
}

function hasWorkspace() {
  return !cloudState.store || Boolean(cloudState.store.hasState && cloudState.state);
}

function renderWorkspaceMenuTrigger(mobile = false) {
  return `<button id="${mobile ? 'mobile-menu-toggle' : 'workspace-menu-toggle'}" type="button"
    class="${mobile ? 'nav-link' : 'workspace-menu-trigger'}" data-action="open-workspace-menu" aria-label="メニューを開く"
    aria-expanded="${workspaceMenu.open}" aria-haspopup="dialog" aria-controls="workspace-menu">${icon('menu',20)}<span class="workspace-menu-trigger-label">メニュー</span></button>`;
}

function focusWorkspaceMenuTrigger() {
  const trigger = document.getElementById(workspaceMenuOpener);
  if (trigger?.getClientRects().length) trigger.focus({preventScroll:true});
  else [...app.querySelectorAll('[aria-controls="workspace-menu"]')].find((el)=>el.getClientRects().length)?.focus({preventScroll:true});
}

function refreshWorkspaceMenu() {
  const focused=workspaceMenu.contains(document.activeElement)?document.activeElement:null;
  const active=focused?.dataset??{};
  const searchFocus=focused?.name==='workspaceMenuSearch'?{start:focused.selectionStart,end:focused.selectionEnd}:null;
  app.querySelectorAll('[aria-controls="workspace-menu"]').forEach(control=>control.setAttribute('aria-expanded',String(workspaceMenu.open)));
  const content = renderWorkspaceMenu({pages,page,ready:hasWorkspace(),isOpen:state.day.status==='open',hasTables:state.tables.length>0,
    storeName:cloudState.store?.name ?? '銀座店',role:currentRoleLabel(),cloud:Boolean(cloudState.store),
    showOverview:cloudState.userVerified && cloudState.stores.some(({role})=>role==='admin'),query:workspaceMenuQuery},
    {escape,icon,canOpenPage,permittedAction});
  if (workspaceMenuContent === content) return;
  const scroll = workspaceMenu.querySelector('.workspace-menu-nav')?.scrollTop ?? 0;
  const wasSearching = Boolean(workspaceMenu.querySelector('.workspace-search-count'));
  const groups = [...workspaceMenu.querySelectorAll('[data-menu-group]')];
  const expanded = new Map(groups.map(group=>[group.dataset.menuGroup,group.open]));
  workspaceMenuContent = content;
  workspaceMenu.innerHTML = content;
  if (!wasSearching && !workspaceMenuQuery.trim()) {
    for (const group of workspaceMenu.querySelectorAll('[data-menu-group]')) group.open = expanded.get(group.dataset.menuGroup) ?? false;
  }
  workspaceMenu.querySelector('.workspace-menu-nav').scrollTop = scroll;
  if(searchFocus){
    const input=workspaceMenu.querySelector('[name=workspaceMenuSearch]');
    input?.focus({preventScroll:true});if(input&&searchFocus.start!==null)input.setSelectionRange(searchFocus.start,searchFocus.end);
  }else if (active.action) {
    const equivalent = [...workspaceMenu.querySelectorAll('[data-action]')].find((el) => el.dataset.action===active.action && el.dataset.id===active.id);
    (equivalent ?? workspaceMenu.querySelector('.workspace-menu-close')).focus({preventScroll:true});
  }
}

function renderTop() {
  const isOpen = state.day.status === 'open';
  const date = prettyDate.format(new Date(`${state.day.date}T12:00:00+09:00`));
  return `<div class="workspace-top"><div class="workspace-top-leading">${renderWorkspaceMenuTrigger()}<div class="open-meta"><span class="workspace-store">${icon('store',15)}<span class="store-label">${escape(cloudState.store?.name ?? '銀座店')}</span><span class="mobile-wordmark"><img src="np-pos.svg" width="20" height="20" alt="">NP POS</span></span><span class="meta-sep"></span><span class="business-date">${icon('calendar',15)}<span>${date} 営業日</span></span></div></div><div class="workspace-time"><span class="live ${isOpen ? '' : 'closed'}"><span class="dot"></span>${isOpen ? '営業中' : '営業時間外'}</span><span class="meta-sep"></span><time id="workspace-time">${dateTime.format(Date.now())}</time><span>JST</span></div></div>
    <header class="page-head"><div><h1>${pages[page].title}</h1>${pages[page].help?`<p>${pages[page].help}</p>`:''}</div>${['reports','cash','register','tickets','stock','customers','bottles','attendance','payroll','staff-payroll','staff-payroll-own','shifts','settings','kitchen','rotation','commission'].includes(page) ? '' : `<div class="actions">
    ${page === 'floor' ? renderFloorActions(isOpen) : ''}
    ${demoPractice || page==='floor' ? '' : renderCloudEntry(cloudModel(), {escape, icon})}</div>`}</header>`;
}

function renderFloorActions(isOpen) {
  const bookings=(state.floorBookings??[]).filter(row=>row.date===state.day.date&&isActiveBooking(row)).length;
  return (isOpen
    ? button('来店登録','seat',{glyph:'plus',tone:'primary',disabled:!state.tables.length})
    : button('開店する','open',{glyph:'power',tone:'primary'}))
    + button('予約・待機'+(bookings?` · ${bookings}組`:''),'floor-queue',{glyph:'users'})
    + button('その他','floor-more',{glyph:'more',data:'aria-label="ホールのその他" aria-haspopup="dialog"'});
}

function renderMetrics(lookup) {
  const totals = cloudState.liveScope?{paidTickets:state.tickets.filter(row=>row.status==='paid').length}:floorSalesTotals(state);
  const month = state.day.date.slice(0,7);
  const monthlySales = cloudState.liveScope ? state.floorMonthSales : state.floorMonthSales ?? getMonthlyReportSales(state,month,totals);
  const [year,monthNumber] = month.split('-').map(Number);
  const soon = state.tables.filter((table) => ['soon','overtime'].includes(lookup.status(table.id))).length;
  const active = new Set(state.tickets.filter((ticket) => ticket.status === 'open').map((ticket) => ticket.id)).size;
  const figures = [
    ...(currentRoleAllows('reports') ? [
      ['calendar', '月間売上', monthlySales==null?'取得不可':yen(monthlySales), `${year}年${monthNumber}月 · 確定売上`, 'blue'],
      ['trend','営業売上',cloudState.liveScope?(cloudState.liveScope.todayReport?.sales==null?'取得不可':yen(cloudState.liveScope.todayReport.sales)):yen(totals.sales), `会計済み ${cloudState.liveScope?(cloudState.liveScope.todayReport?.tickets??'—'):totals.tickets}組`, 'green'],
    ] : []),
    ['clock','終了間近・超過', `${soon} <small>卓</small>`, '残り10分以下を表示', 'amber'],
    ['ticket','未会計の伝票', `${active} <small>件</small>`, `退店待ち ${totals.paidTickets ?? 0}組`, 'blue'],
  ];
  return `<section aria-label="営業状況" class="metrics">${figures.map(([glyph,label,value,hint,tone]) => `<article class="metric"><span class="metric-icon ${tone}">${icon(glyph, 19)}</span><div><div class="metric-title">${label}</div><div class="metric-value numeric">${value}</div><div class="metric-hint">${hint}</div></div></article>`).join('')}</section>`;
}

function autoNoticesKey(notices) {
  return notices.map(({ticketId,deadline}) => `${ticketId}:${deadline}`).join('|');
}

function announceAutoExtensionNotices(notices, now) {
  if (!autoExtensionLive) return;
  for (const [key,deadline] of announcedAutoExtensions) {
    if (deadline <= now) announcedAutoExtensions.delete(key);
  }
  const newLabels = [];
  for (const {ticketId,tableIds,deadline} of notices) {
    const key = `${ticketId}:${deadline}`;
    if (announcedAutoExtensions.has(key)) continue;
    announcedAutoExtensions.set(key,deadline);
    newLabels.push(tableIds.map(tableName).join('・'));
  }
  if (newLabels.length) autoExtensionLive.textContent = `${newLabels.join('、')}は1分以内に自動延長されます。`;
  else if (!notices.length) autoExtensionLive.textContent = '';
}

function announceVisitEndNotices(notices) {
  if (!visitEndLive) return;
  if (announcedVisitEndDate !== state.day.date) {
    announcedVisitEnds.clear();
    announcedVisitEndDate = state.day.date;
  }
  const labels = recordVisitEndAnnouncements(notices,announcedVisitEnds,tableName);
  if (labels.length) visitEndLive.textContent = `${labels.join('、')}は終了まで10分以内です。`;
  else if (!notices.length) visitEndLive.textContent = '';
}

function visitBalance(ticket,quote,terminal) {
  if(ticket.status==='paid')return {label:quote.deposit>0?'会計確定額（前受金込み）':'会計確定額',amount:quote.total};
  if(terminal)return {label:'決済確認額',amount:terminal.due+terminal.fee};
  return {label:'お支払い予定額',amount:quote.remaining};
}

function renderTable(table,warning,lookup,now,controls) {
  const ticket=lookup.ticket(table.id);
  const status=lookup.status(table.id);
  const isSelected=table.id===selected;
  const name=escape(table.name);
  const paused=ticket?.status==='open'&&isVisitAutoExtensionPaused(ticket);
  const autoMode=paused?'paused':!getTableAutoExtensionEnabled(state,table.id)?'off':warning?'soon':null;
  const autoLabel={paused:'今回の自動延長は停止中',off:'自動延長オフ',soon:'まもなく自動延長'}[autoMode];
  const reservation=controls.canShowBooking?bookingForTable(state,table.id):null;
  const due=reservation?.date===state.day.date?reservation:null;
  const reservationDue=Boolean(due&&due.startAt<=now);
  const terminal=ticket?.status==='open'?openTerminalPlan(state,ticket.id):null;
  const next=nextTableAction({...controls,ticket,status,reservationDue,terminalPending:Boolean(terminal)});
  const statusLabel=!ticket&&due?'予約あり':ticket?.status==='open'&&Number.isSafeInteger(ticket.checkoutRequestedAt)?'会計依頼':statuses[status];
  const canOpen=Boolean(ticket||controls.canSeat||reservationDue&&controls.open);
  const guestCount=ticket&&controls.canShowGuestOrders?pendingGuestRequests(state,ticket.id).length:0;
  const balance=ticket?visitBalance(ticket,lookup.quote(ticket.id),terminal):null;
  const linked=ticket?.tableIds.length>1;
  const clockId='table-clock-'+encodeURIComponent(table.id);
  const context=[name,statusLabel,linked?'複数卓':'',`定員${table.capacity}名`,escape(table.area),autoLabel,
    canOpen?next:'',balance?`${balance.label} ${yen(balance.amount)}`:''].filter(Boolean).join(' ');
  return `<button type="button" class="seat seat-${status}${isSelected?' is-selected':''}" data-action="table" data-id="${escape(table.id)}"
    aria-pressed="${isSelected}" aria-label="${context}"${ticket&&status!=='paid'?` aria-describedby="${clockId}"`:''}${canOpen?'':' disabled'}>
    <div class="seat-top"><span class="seat-name" title="${name}">${name}</span>${pill(status,statusLabel)}</div>
    <span class="seat-area" title="${escape(table.area)}">${escape(table.area)}${linked?` <span class="seat-linked">· ${ticket.tableIds.length}卓共有</span>`:''}</span>
    <div class="np-seat-info">${ticket
      ? status==='paid'?'<span class="np-seat-timing">退店待ち</span>'
        :`<time id="${clockId}" class="np-seat-timing" data-ends="${ticket.endsAt}">${visitCountdown(ticket.endsAt,now)}</time>`
      :`<span class="np-seat-timing">${due?`予約 ${bookingTimeLabel(due.startAt)}`:`定員 ${table.capacity}名`}</span>`}
    ${balance?`<span class="seat-price money" data-seat-balance title="${balance.label}">${yen(balance.amount)}</span>`:''}</div>
    ${(autoMode&&ticket)||guestCount?`<div class="np-seat-markers">
      ${autoMode&&ticket?renderAutoExtensionBadge(autoMode,{icon}):''}${guestCount?`<span class="guest-pending-badge">QR注文 ${guestCount}件</span>`:''}</div>`:''}
    <div class="np-seat-next">${ticket?`<span class="seat-guests">${ticket.guests}名</span>`:''}
      <span${canOpen?' data-seat-next':''}>${canOpen?next:ticket?'伝票を確認':controls.open?'':'営業時間外'}${canOpen?icon('chevron-right',13):''}</span></div>
  </button>`;
}

function floorAttentionAction(ticket,kind,automatic){
  if(kind==='depart'&&permittedAction('depart'))return ['depart','退店へ'];
  if(kind==='checkout'&&!ticket.discountRequest&&permittedAction('settle')){
    return automatic&&permittedAction('auto-extension-checkout')?['auto-extension-checkout','会計へ進む']:['settle','会計へ進む'];
  }
  if(kind==='extend'){
    if(automatic)return ['detail','延長を確認'];
    if(permittedAction('extend')&&extensionPlans().length)return ['extend','延長へ'];
  }
  return ['detail',ticket.discountRequest?'値引き承認を確認':'伝票を確認'];
}

function attentionAutomaticActions(ticket,kind){
  const disabled=pendingVisitAutoExtensionTicket===ticket.id;
  const controls=(permittedAction('auto-extension-pause')?button('今回の来店だけ自動延長を止める','floor-attention',{id:ticket.id,tone:'quiet',disabled,
    data:'data-attention-auto="pause"'}):'')
    + (kind==='extend'&&!ticket.discountRequest&&permittedAction('auto-extension-checkout')&&permittedAction('settle')
      ? button('会計へ進む','floor-attention',{id:ticket.id,tone:'secondary',disabled,data:'data-attention-auto="checkout"'}) : '');
  return controls?`<div class="np-attention-auto">${controls}</div>`:'';
}

function renderFloor(notices, visitEndNotices, now, lookup, amountBreakdownOpen, attentionExpanded) {
  const warnedTables = new Set(notices.flatMap(({tableIds}) => tableIds));
  const isOpen = state.day.status === 'open';
  const attention=floorAttention(state,notices,visitEndNotices);
  const areaByTable=new Map(state.tables.map(({id,area})=>[id,area]));
  const controls={open:isOpen,canSeat:isOpen&&permittedAction('seat'),canOrder:permittedAction('order'),
    canExtend:permittedAction('extend')&&extensionPlans().length>0,
    canCheckout:permittedAction('settle'),canDepart:permittedAction('depart'),
    canShowBooking:permittedAction('floor-queue'),canShowGuestOrders:permittedAction('guest-orders')};
  const renderSeat=table=>renderTable(table,warnedTables.has(table.id),lookup,now,controls);
  const showingPlan = floorView === 'plan';
  const areas = getLayoutAreas(state);
  const activeArea = showingPlan ? planArea : area;
  const range = (showingPlan ? getLayoutTables(state) : state.tables)
    .filter((table) => activeArea === null || activeArea === table.area);
  const counts = { all: range.length, used: 0, available: 0, urgent: 0 };
  const visible = range.filter((table) => {
    const status = lookup.status(table.id);
    counts[status === 'available' ? 'available' : 'used']++;
    const checkoutRequested=Number.isSafeInteger(lookup.ticket(table.id)?.checkoutRequestedAt);
    const needsAttention = tableMatchesFilter(status,'urgent',checkoutRequested);
    if (needsAttention) counts.urgent++;
    return tableMatchesFilter(status,filter,checkoutRequested);
  });
  const viewSwitch = `<div class="floor-view-switch" role="group" aria-label="ホールの表示形式">
    <button type="button" data-action="floor-view" data-id="list" aria-pressed="${!showingPlan}">一覧</button>
    <button type="button" data-action="floor-view" data-id="plan" aria-pressed="${showingPlan}">レイアウト</button></div>`;
  const areaPicker = areas.length === 0 ? '' : showingPlan ? layoutAreaTabs(planArea, 'layout-view-area', escape, areas)
    : `<label class="area-filter" title="エリア">${icon('filter', 16)}<select id="area-filter" aria-label="エリアで絞り込む"><option value="">全エリア</option>${areas.map((name) => `<option value="${escape(name)}" ${area === name ? 'selected' : ''}>${escape(name)}</option>`).join('')}</select></label>`;
  const emptyFloor = areas.length === 0 ? '「レイアウト編集」からフロア・エリアを追加できます。'
    : state.tables.length === 0 ? '「レイアウト編集」から卓を追加できます。' : '該当する卓はありません。';
  const emptyState = `<p class="empty-grid">${emptyFloor}</p>`;
  const planHint = visible.length ? `<p class="hall-plan-hint">${icon('move', 14)}図面を左右にスワイプできます</p>` : '';
  const floorContent = areas.length === 0 ? emptyState
    : showingPlan ? planHint + floorLayoutStage(visible, planArea, { renderSeat, escape })
    : `<div class="table-grid">${visible.length ? visible.map(renderSeat).join('') : emptyState}</div>`;
  return `<div class="floor-layout">
    <div class="np-floor-main">
    ${!isOpen ? `<div class="notice"><span>${icon('info',17)}開店すると、空席から来店を登録できます。</span></div>`
    :renderFloorAttention(attention,now,{escape,icon,tableName,areaName:id=>areaByTable.get(id),expanded:attentionExpanded,
      actionLabel:(...args)=>floorAttentionAction(...args)[1],automaticActions:attentionAutomaticActions})}${renderMetrics(lookup)}
    ${isOpen && getCastDutyMode(state) !== 'all' && (permittedAction('order') || permittedAction('edit-ticket-line'))
      ? `<div class="notice" data-floor-duty>${renderFloorCastDuty(getAssignableCast(state,now))}</div>` : ''}
      <section class="floor" aria-labelledby="floor-title"><div class="floor-heading">
      <div class="floor-heading-main"><h2 id="floor-title" tabindex="-1">${icon('grid',17)}${showingPlan ? '店内レイアウト' : '座席一覧'}</h2>
        <div class="np-floor-view-controls">${!showingPlan?areaPicker:''}${viewSwitch}</div></div>
      </div>
      ${renderFloorReturn(lookup)}
      ${areas.length ? `<div class="seating-toolbar glass${showingPlan ? ' seating-plan-toolbar' : ''}"><div class="seg" role="group" aria-label="卓の状態で絞り込む">${[['all','すべて'],['used','使用中'],['available','空席'],['urgent','要対応卓']].map(([key,text])=>`<button type="button" data-action="filter" data-id="${key}" aria-pressed="${key===filter}">${text}<small>${counts[key]}</small></button>`).join('')}</div>${showingPlan?areaPicker:''}</div>` : ''}
      <div class="floor-content">${floorContent}</div>
      </section>
    </div>
      ${mobileDetails ? `<button type="button" class="detail-shade" data-action="hide-detail" aria-hidden="true" tabindex="-1"></button>` : ''}${renderDetail(notices,now,lookup,amountBreakdownOpen)}
    </div>`;
}

function renderFloorCastDuty(people) {
  return `<span>${icon('users',17)}<strong>現在注文に選べるキャスト ${people.length}名</strong>
    ${people.length ? escape(people.map(({name}) => name).join('、')) : '勤務条件を満たすキャストがいません。'}</span>`;
}

function totalRows(q, { settlement = false, large = false, balanceLabel='未収額' } = {}) {
  const tax = q.priceMode === 'serviceInclusive' ? 'うち消費税（サービス料に含む）' : q.priceMode === 'inclusive' ? 'うち消費税' : '消費税';
  const taxLabel = q.cardFee ? `${tax}（加算前）` : q.taxBreakdown.length === 1 ? `${tax}（${q.taxBreakdown[0].rate / 100}%）` : tax;
  const settlementFee = (q.cardFee ?? 0) - (q.depositFee ?? 0);
  return `<dl class="totals ${large ? 'totals-large' : ''}">
    <div><dt>小計</dt><dd class="money">${yen(q.subtotal)}</dd></div>
    ${q.lineDiscount ? `<div><dt>明細値引き</dt><dd class="money">−${yen(q.lineDiscount)}</dd></div>` : ''}
    ${q.discount > (q.lineDiscount ?? 0) ? `<div><dt>${q.lineDiscount ? '伝票全体の値引き' : '値引き'}</dt><dd class="money">−${yen(q.discount - (q.lineDiscount ?? 0))}</dd></div>` : ''}
    <div><dt>サービス料</dt><dd class="money">${yen(q.service)}</dd></div>
    <div><dt>${taxLabel}</dt><dd class="money">${yen(q.tax - (q.cardFeeTax ?? 0))}</dd></div>
    ${q.depositFee ? `<div><dt>前受金の決済加算（税込）</dt><dd class="money">${yen(q.depositFee)}</dd></div>` : ''}
    ${settlementFee ? `<div><dt>${q.brandedFee ? '決済加算（税込）' : 'カード会計加算（税込）'}</dt><dd class="money">${yen(settlementFee)}</dd></div>` : ''}
    ${large && q.taxBreakdown.length > 1 ? q.taxBreakdown.map((tax) => `<div><dt>税率 ${tax.rate / 100}%</dt><dd>${yen(tax.tax)}</dd></div>`).join('') : ''}
    <div class="total"><dt>${settlement ? '合計' : '合計（税込）'}</dt><dd class="money">${yen(q.total)}</dd></div>
    ${q.deposit ? `<div><dt>${q.depositFee ? '受領済みの前受金' : '前受金'}</dt><dd class="money">−${yen(q.deposit)}</dd></div>` : ''}
    ${settlement && q.paid ? `<div><dt>会計時のお支払い</dt><dd class="money">${yen(q.paid)}</dd></div>` : ''}
    ${(!settlement && (large || q.deposit)) ? `<div class="balance"><dt>${balanceLabel}</dt><dd class="money">${yen(q.remaining)}</dd></div>` : ''}
  </dl>`;
}

function receiptBody(ticket, totals) {
  const lines = ticket.lines.filter((line) => line.cancelledAt == null);
  const payments = [...ticket.deposits.map((deposit) => ({...deposit,amount:depositGrossAmount(deposit),isDeposit:true})),
    ...ticket.payments].filter(({method}) => Object.hasOwn(tenderMethods,method));
  const customer = canOpenPage('customers') && findCustomer(customerWorkspaceState(),ticket.customerId);
  const customerLink = customer && !customer.restricted
    ? `<div class="ops-actions">${button('顧客詳細','customer-detail',{id:customer.id,glyph:'users'})}</div>` : '';
  return `${ticket.sameTableCheckout?`<p class="ops-highlight">同卓先行会計 · 元伝票 No. ${escape(ticket.splitFrom.ticketNumber)} ／ 独立会計・退店済み</p>`:''}${customerLink}${ticket.note && currentRole() === 'admin' ? `<p class="ticket-operation-note"><strong>伝票メモ</strong><br>${escape(ticket.note)}</p>` : ''}<section aria-labelledby="receipt-lines-title">
    <h3 id="receipt-lines-title">注文明細</h3>
    <ul class="ticket-lines">${lines.map((line) => {
      const cast = lineStaffNames(line);
      return `<li class="ticket-line"><span class="line-desc">${escape(line.name)} <em>${yen(line.price)} × ${line.quantity}</em>${cast ? `<small>${cast}</small>` : ''}</span><span class="money">${yen(line.total)}</span></li>`;
    }).join('')}</ul></section>
    ${totalRows(totals, { settlement: true, large: true })}
    ${payments.length ? `<ul class="deposit-list">${payments.map((entry) => `<li><span>${entry.isDeposit ? '前受金・' : ''}${escape(entry.brandName || tenderMethods[entry.method])}</span><strong>${yen(entry.amount)}</strong></li>`).join('')}</ul>` : ''}
    ${ticket.cashTender ? `<dl class="cash-close-breakdown"><div><dt>現金お預かり</dt><dd>${yen(ticket.cashTender.received)}</dd></div>
      <div><dt>お釣り</dt><dd>${yen(ticket.cashTender.change)}</dd></div></dl>` : ''}
    ${renderIndividualReceipt(ticket,{yen,escape})}${permittedAction('rotation-board') ? renderCastRotationHistory(ticket,{escape}) : ''}`;
}

function printButton(ticket, date, kind, label, options = {}) {
  return button(label,'print-document',{id:ticket.id,glyph:'printer',...options,
    data:`data-print-kind="${kind}" data-date="${escape(date)}"${options.personIndex===undefined?'':` data-person-index="${options.personIndex}"`}`});
}

function individualReceiptActions(ticket,date) {
  if(!ticket.individualCheckout||!permittedAction('print-document'))return '';
  const rows=ticket.individualCheckout.shares.map((_,personIndex)=>{
    const basis=individualPaymentReceiptBasis(ticket,personIndex);if(!basis)return '';
    const records=getPrintDocuments(state,ticket,date,individualReceiptKind,personIndex);
    const enabled=canIssueIndividualPaymentReceipt(ticket,personIndex),label=`お客様 ${personIndex+1} · ${yen(basis.amount)}`;
    return `<div class="np-cloud-card"><strong>${label}</strong><p class="field-help">受領書発行 ${records.length} 回</p>${enabled?printButton(ticket,date,individualReceiptKind,`お客様 ${personIndex+1} の個別支払受領書`,{personIndex,tone:'secondary'}):''}</div>`;
  }).join('');
  return rows?`<section class="individual-checkout-panel"><h3>個別支払受領書</h3><p class="field-help">${ticket.individualCheckout.shares.some((_,i)=>canIssueIndividualPaymentReceipt(ticket,i))?'各人の受取額を印刷できます。伝票単位の前受金は含めず、個別の適格請求書は発行しません。':'訂正・返金後は元会計の個別受領書を追加発行できません。発行履歴のみ保持します。'}</p>${rows}</section>`:'';
}

function settledCorrectionActions(ticket) {
  if(cloudState.liveScope&&(state.day.status!=='open'||ticket.terminalPlanId||ticketHasReceivable(state,ticket)||!state.tickets.some(row=>row.id===ticket.id)))return '';
  const customer = button('顧客を訂正','settled-ticket-customer',{id:ticket.id,glyph:'users',tone:'quiet'});
  const alreadyRefunded=partialRefundsFor(state,ticket.id).length>0;
  const payment = !ticket.terminalPlanId && !alreadyRefunded && paymentCorrectionModel(ticket).total > 0
    ? button('支払方法を訂正','settled-ticket-payment',{id:ticket.id,glyph:'wallet',tone:'quiet'}) : '';
  const contents = !ticket.terminalPlanId && !alreadyRefunded && currentRole() === 'admin' && !ticketHasReceivable(state,ticket)
    ? button('注文・値引きを訂正','settled-ticket-contents',{id:ticket.id,glyph:'ticket',tone:'quiet'}) : '';
  const companions = currentRole() === 'admin' && ticket.customerId && (ticket.guests > 1 || ticket.companionCustomerIds?.length)
    ? button('同席者を訂正','settled-ticket-companions',{id:ticket.id,glyph:'users',tone:'quiet'}) : '';
  return customer + companions + payment + contents;
}

function historyReceiptOptions(actions) {
  return page === 'tickets' && actions ? `<details class="report-options receipt-options">
    <summary>その他${icon('chevron-down',16)}</summary><div class="report-options-body">${actions}</div></details>` : actions;
}

function receiptActions(ticket, date) {
  if (!['paid','departed'].includes(ticket.status)) return '';
  const historyView = page === 'tickets';
  const hasTender = getPrintTenderReceived(ticket) > 0;
  const printLabel = (kind,name) => historyView && getPrintDocuments(state,ticket,date,kind).length
    ? `${name}を再印刷` : `${name}を印刷`;
  const prints = printButton(ticket,date,'receipt',printLabel('receipt','レシート'),{tone:'secondary'})
    + printButton(ticket,date,'invoice',printLabel('invoice','領収書'),{disabled:!hasTender});
  const individual = individualReceiptActions(ticket,date);
  const corrections = settledCorrectionActions(ticket);
  const audit = ticketAuditButton(ticket,date);
  const terminal = currentRole()==='admin'&&ticket.terminalPlanId ? renderTerminalReceipt(getTerminalPlan(state,ticket.terminalPlanId),{escape,yen}) : '';
  const printHint = prints && !hasTender ? '<p class="field-help">領収書は、この会計で受け取った金額がある場合に発行できます。</p>' : '';
  const controls = (refunds = '') => historyView ? historyReceiptOptions(
    otherActionGroup('印刷',prints) + printHint + individual + otherActionGroup('訂正',corrections)
    + otherActionGroup('返金・取消',refunds) + otherActionGroup('履歴',audit)
  ) : `<div class="ops-actions">${prints}${corrections}</div>${printHint}${individual}${terminal}
    ${refunds ? `<div class="ops-actions">${refunds}</div>` : ''}${audit}`;
  const includeTerminal = historyView ? terminal : '';
  if (currentRole() !== 'admin'||cloudState.liveScope&&(state.day.status!=='open'||ticket.terminalPlanId||ticketHasReceivable(state,ticket)||!state.tickets.some(row=>row.id===ticket.id))) return controls() + includeTerminal;
  if (state.receivables?.some((entry) => entry.ticketId === ticket.id && entry.cancelledAt == null && entry.collections.length)) {
    return controls() + includeTerminal;
  }
  const refunds=partialRefundsFor(state,ticket.id);
  const history=refunds.map(row=>`<p class="field-help">${escape(row.refundDate)} 部分返金${row.quantityChange?` ${row.quantityChange.refundQuantity}点（残り ${row.quantityChange.remainingQuantity}点）`:''} ${Object.entries(row.refundPayments).filter(([,amount])=>amount>0).map(([method,amount])=>`${escape(tenderMethods[method])} ${yen(amount)}`).join('・')} ・ ${escape(row.reason)}</p>`+
    (row.depositChange?.reduction?`<details class="field-help"><summary>元の現金前受金・返金明細</summary><p>${yen(row.depositChange.before[0].amount)} → ${yen(row.depositChange.after[0].amount)}（返金 ${yen(row.depositChange.reduction.amount)}）<br>前受金ID ${escape(row.depositChange.reduction.depositId)}</p></details>`:'')+
    (row.depositChange?.reductions?.length?`<details class="field-help"><summary>元の前受金・返金明細</summary><ul>${row.depositChange.reductions.map(reduction=>{const before=row.depositChange.before.find(item=>item.id===reduction.depositId);return `<li>${escape(tenderMethods[reduction.method])}${before?.brandName?` ${escape(before.brandName)}`:''}：元本 ${yen(reduction.baseAmount)} ・ 加算 ${yen(reduction.feeAmount)}（返金 ${yen(reduction.amount)}）<br>前受金ID ${escape(reduction.depositId)}</li>`;}).join('')}</ul></details>`:'')+
    (row.paymentChange?.reductions?.length?`<details class="field-help"><summary>元決済・返金明細</summary><ul>${row.paymentChange.reductions.map(reduction=>{const before=row.paymentChange.before.find(payment=>payment.id===reduction.paymentId);return `<li>${escape(tenderMethods[reduction.method])}${before?.brandName?` ${escape(before.brandName)}`:''} ${yen(before?.amount??0)} → ${yen((before?.amount??0)-reduction.amount)}（返金 ${yen(reduction.amount)}${reduction.baseAmount!==undefined?`：元本 ${yen(reduction.baseAmount)}・加算 ${yen(reduction.feeAmount)}`:''}）<br>決済ID ${escape(reduction.paymentId)}${row.paymentChange.terminalEvidence?.find(item=>item.paymentId===reduction.paymentId)?.reference?` / 端末確認 ${escape(row.paymentChange.terminalEvidence.find(item=>item.paymentId===reduction.paymentId).reference)}`:''}</li>`;}).join('')}</ul></details>`:'')).join('');
  const partial=state.day.status==='open' ? button('部分返金','partial-refund',{id:ticket.id,glyph:'wallet',tone:'quiet'}) : '';
  const projectedReceipt=cloudState.liveScope?.omittedFields?.includes('tickets.legacy-details')&&state.tickets.some(row=>row.id===ticket.id&&row.npTargetStub!==true);
  const cancel = refunds.length||projectedReceipt ? '' : button('会計を取り消す','cancel-settlement',{id:ticket.id,glyph:'x',tone:'danger'});
  return controls(partial+cancel) + includeTerminal + `${history}
    ${refunds.length ? '<p class="field-help">部分返金済み：全額取消や帳簿上の金額・支払方法の訂正はできません。</p>' : ''}`;
}

function tableAutoExtensionModel(tableId) {
  const ticket = getTicketForTable(state,tableId);
  const blockedBy = (ticket?.status === 'open' ? ticket.tableIds : [])
    .filter((id) => id !== tableId && !getTableAutoExtensionEnabled(state,id));
  return {tableId, enabled:getTableAutoExtensionEnabled(state,tableId),
    storeEnabled:getAutoExtensionSettings(state).enabled, available:Boolean(getAutomaticExtensionPlan(state)), blockedBy};
}

const partialRefundTenderOptions=choice=>[...choice.options,...(choice.mixed?['mixed']:[]),...(choice.rowChoice?['rows']:[]),...(choice.advanceChoice?['advance']:[]),...(choice.tenderChoice&&!choice.advanceChoice?['tenderRows']:[])];
function partialRefundMethodChoices(choice){
  return `<option value="">選択してください</option>${partialRefundTenderOptions(choice).map(method=>`<option value="${method}">${method==='mixed'?'複数の決済方法（内訳を指定）':method==='rows'?'元の決済明細ごとに指定':method==='advance'?'元の現金前受金から返金':method==='tenderRows'?'元の前受金・会計決済明細ごとに指定':escape(tenderMethods[method])}</option>`).join('')}`;
}
function renderPartialRefundMix(choice){
  return `<div class="ops-highlight" data-refund-allocation hidden><p class="field-help">元の決済方法ごとの返金上限まで、実際に返金する円単位の金額を入力してください。合計は返金額に一致し、2つ以上の方法を使用する必要があります。</p>
    ${['cash','card','qr'].map(method=>label(`${tenderMethods[method]}（上限 ${yen(choice.caps[method])}）`,`<input type="number" inputmode="numeric" name="partialRefund_${method}" min="0" max="${choice.caps[method]}" step="1" value="0" disabled required>`)).join('')}
    <div class="result-bar"><span>内訳の合計</span><strong data-refund-allocation-total>${yen(0)}</strong></div><p class="field-help" data-refund-allocation-status role="status"></p></div>`;
}
function syncPartialRefundMix(choice,reset=false){
  const wrapper=dialog.querySelector('[data-refund-allocation]');
  if(!wrapper||!choice)return;
  wrapper.hidden=dialog.querySelector('[name=partialRefundMethod]')?.value!=='mixed';
  const allocation={};
  for(const method of ['cash','card','qr']){
    const input=wrapper.querySelector(`[name="partialRefund_${method}"]`);
    if(reset)input.value='0';
    input.disabled=wrapper.hidden||choice.caps[method]===0;
    allocation[method]=input.disabled?0:input.value===''?NaN:input.valueAsNumber;
  }
  const total=Object.values(allocation).reduce((sum,amount)=>sum+amount,0);
  wrapper.querySelector('[data-refund-allocation-total]').textContent=Number.isFinite(total)?yen(total):'未入力';
  const valid=validMixedRefundAllocation(allocation,choice.amount)&&Object.entries(allocation).every(([method,amount])=>amount<=choice.caps[method]);
  wrapper.querySelector('[data-refund-allocation-status]').textContent=valid?'返金額と内訳が一致しています。':`内訳を2種類以上、合計 ${yen(choice.amount)} にしてください。`;
}
function renderPartialRefundRows(choice){
  return `<section class="ops-highlight" data-refund-row-allocation hidden><p class="field-help">元決済のID・確認番号を照合し、返金する元本を明細ごとに指定してください。複数取引が同じ方法でも個別に選べます。</p>
    ${choice.rowCaps.map(row=>label(`${tenderMethods[row.method]}${row.brandName?' '+escape(row.brandName):''}（元本残 ${yen(row.principal)} / 加算残 ${yen(row.fee)}）`,
      `<p class="field-help">決済ID ${escape(row.paymentId)}${row.reference?` ・ 端末確認番号 ${escape(row.reference)}`:''}</p><input type="number" inputmode="numeric" name="partialRefundRow" data-refund-payment-id="${escape(row.paymentId)}" min="0" max="${row.cap}" step="1" value="0" required disabled>`)).join('')}
    <div class="result-bar"><span>指定した元本合計</span><strong data-refund-row-base>${yen(0)}</strong></div>
    <div class="result-bar"><span>返金する決済加算</span><strong data-refund-row-fee>—</strong></div>
    <div class="result-bar"><span>実返金額（加算込み）</span><strong data-refund-row-gross>—</strong></div>
    <div class="result-bar"><span>訂正後の会計額（加算込み）</span><strong data-refund-row-total>—</strong></div>
    ${choice.requiresRows?'<p class="field-help">元の決済明細に実際に付いた加算額を、累計返金元本の割合で円未満切捨てして返金します。元本全額返金時は加算全額を返金します。決済代行者の条件が異なる場合、記録しないでください。</p><label class="inline-check"><input type="checkbox" name="partialRefundFeePolicy" required disabled>この元本比例の加算返金方式と表示された金額が、実際の返金条件に合うことを確認しました</label>':''}
    <p class="field-help" data-refund-row-status role="status"></p></section>`;
}
function readPartialRefundRows(wrapper){
  const inputs=[...wrapper.querySelectorAll('[name=partialRefundRow]')].filter(input=>!input.disabled);
  if(inputs.some(input=>!Number.isSafeInteger(input.valueAsNumber)||input.valueAsNumber<0||input.valueAsNumber>Number(input.max)))throw new Error('各決済明細の元本残高を確認してください。');
  return inputs.filter(input=>input.valueAsNumber>0).map(input=>({paymentId:input.dataset.refundPaymentId,baseAmount:input.valueAsNumber}));
}
function syncPartialRefundRows(choice,reset=false){
  const wrapper=dialog.querySelector('[data-refund-row-allocation]');
  if(!wrapper||!choice)return;
  wrapper.hidden=dialog.querySelector('[name=partialRefundMethod]')?.value!=='rows';
  for(const input of wrapper.querySelectorAll('[name=partialRefundRow]')){
    if(reset)input.value='0';input.disabled=wrapper.hidden||Number(input.max)===0;
  }
  const consent=wrapper.querySelector('[name=partialRefundFeePolicy]');
  if(consent){consent.disabled=wrapper.hidden;if(reset)consent.checked=false;}
  if(wrapper.hidden){modal.partialRefundPlanned=null;return;}
  const status=wrapper.querySelector('[data-refund-row-status]');
  const display=(selector,value)=>wrapper.querySelector(selector).textContent=value;
  modal.partialRefundPlanned=null;
  for(const selector of ['[data-refund-row-fee]','[data-refund-row-gross]','[data-refund-row-total]'])display(selector,'—');
  try{
    const rows=readPartialRefundRows(wrapper),total=rows.reduce((sum,row)=>sum+row.baseAmount,0);
    display('[data-refund-row-base]',yen(total));
    if(!validRowRefundRequest(rows,choice.amount))throw new Error(`元本の合計を ${yen(choice.amount)} にしてください。`);
    const plan=choice.makeRowResult(rows);modal.partialRefundPlanned={plan,rows};
    display('[data-refund-row-fee]',yen(plan.feeAmount));display('[data-refund-row-gross]',yen(plan.amount));display('[data-refund-row-total]',yen(plan.totals.total));
    status.textContent='元決済明細・返金額・加算額が一致しています。';
  }catch(error){status.textContent=error.message;}
}
function renderPartialTenderRows(choice){
  return `<section class="ops-highlight" data-refund-tender-allocation hidden><p class="field-help">元の前受金・会計決済のIDを照合し、返金する元本を個別に指定してください。前受金と会計決済を組み合わせることもできます。元取引番号がない外部決済は実際の決済記録と手動で照合してください。</p>
    ${choice.tenderCaps.map(row=>label(`${row.kind==='deposit'?'前受金':'会計決済'} ｜ ${tenderMethods[row.method]}${row.brandName?' '+escape(row.brandName):''}（元本残 ${yen(row.principal)} / 加算残 ${yen(row.fee)}）`,
      `<p class="field-help">${row.kind==='deposit'?'前受金':'決済'}ID ${escape(row.id)}${row.reference?` ・ 端末確認番号 ${escape(row.reference)}`:''}</p><input type="number" inputmode="numeric" name="partialRefundTenderRow" data-refund-tender-kind="${row.kind}" data-refund-tender-id="${escape(row.id)}" min="0" max="${row.cap}" step="1" value="0" required disabled>`)).join('')}
    <div class="result-bar"><span>指定した元本合計</span><strong data-refund-tender-base>${yen(0)}</strong></div>
    <div class="result-bar"><span>返金する加算合計</span><strong data-refund-tender-fee>—</strong></div>
    <div class="result-bar"><span>実返金額（加算込み）</span><strong data-refund-tender-gross>—</strong></div>
    <div class="result-bar"><span>訂正後の会計額（加算込み）</span><strong data-refund-tender-total>—</strong></div>
    <p class="field-help">会計決済の加算返金は元の加算額を累計返金元本の比率で切り捨て、前受金は元の加算率と円単位の四捨五入で算出した残額との差を返します。全元本返金では加算も全額返金します。実際の決済代行者の条件と異なる場合は記録しないでください。</p>
    <label class="inline-check"><input type="checkbox" name="partialRefundTenderFeePolicy" required disabled>選んだ元明細・加算返金方式・表示金額が実際の返金条件と一致することを確認しました</label>
    <p class="field-help" data-refund-tender-status role="status"></p></section>`;
}
function readPartialTenderRows(wrapper){
  const inputs=[...wrapper.querySelectorAll('[name=partialRefundTenderRow]')].filter(input=>!input.disabled);
  if(inputs.some(input=>!Number.isSafeInteger(input.valueAsNumber)||input.valueAsNumber<0||input.valueAsNumber>Number(input.max)))throw new Error('各前受金・決済明細の残元本を確認してください。');
  return inputs.filter(input=>input.valueAsNumber>0).map(input=>({kind:input.dataset.refundTenderKind,id:input.dataset.refundTenderId,baseAmount:input.valueAsNumber}));
}
function syncPartialTenderRows(choice,reset=false){
  const wrapper=dialog.querySelector('[data-refund-tender-allocation]');if(!wrapper||!choice)return;
  wrapper.hidden=dialog.querySelector('[name=partialRefundMethod]')?.value!=='tenderRows';
  for(const input of wrapper.querySelectorAll('[name=partialRefundTenderRow]')){if(reset)input.value='0';input.disabled=wrapper.hidden||Number(input.max)===0;}
  const consent=wrapper.querySelector('[name=partialRefundTenderFeePolicy]');consent.disabled=wrapper.hidden;if(reset)consent.checked=false;
  modal.partialTenderPlanned=null;if(wrapper.hidden)return;
  const status=wrapper.querySelector('[data-refund-tender-status]'),display=(selector,value)=>wrapper.querySelector(selector).textContent=value;
  for(const selector of ['[data-refund-tender-fee]','[data-refund-tender-gross]','[data-refund-tender-total]'])display(selector,'—');
  try{
    const rows=readPartialTenderRows(wrapper),total=rows.reduce((sum,row)=>sum+row.baseAmount,0);display('[data-refund-tender-base]',yen(total));
    if(!validTenderRefundRequest(rows,choice.amount))throw new Error(`元本の合計を ${yen(choice.amount)} にしてください。`);
    const plan=choice.makeTenderResult(rows);modal.partialTenderPlanned={plan,rows};
    display('[data-refund-tender-fee]',yen(plan.feeAmount));display('[data-refund-tender-gross]',yen(plan.amount));display('[data-refund-tender-total]',yen(plan.totals.total));
    status.textContent='元の前受金・決済明細・返金額・加算額が一致しています。';
  }catch(error){status.textContent=error.message;}
}
function ticketCustomerAlias(ticket) {
  if (!currentRoleAllows('customers')) return null;
  if (ticket.activeCustomerLink) return ticket.activeCustomerLink;
  const customer = findCustomer(state,ticket.customerId);
  if (customer) return {id:customer.id,name:customer.name};
  return ticket.customer ? {name:ticket.customer} : null;
}

function openSettledCustomerEditor(ticketId, options = {}) {
  const entry = findSettledCustomerTicket(state,ticketId);
  if (!entry || !permittedAction('settled-ticket-customer')) return;
  openDialog('settled-ticket-customer',{ticketId,ticketCustomerAlias:ticketCustomerAlias(entry.ticket),
    canDetach:!ticketHasReceivable(state,entry.ticket),...options});
}

function settledTicketContext({ticket,date}) {
  const tables = getTicketTableLabels(state,ticket).join('・');
  return `<div class="modal-context">${icon('ticket',16)}<strong>伝票 No. ${escape(ticket.number)}</strong><span>${escape(date)}${tables ? ` · ${escape(tables)}` : ''}</span></div>`;
}

function renderDetail(notices, now, lookup, amountBreakdownOpen) {
  const ticket = selected && lookup.ticket(selected);
  const detailClose = `<button type="button" class="icon-btn detail-mobile-close" data-action="hide-detail" aria-label="伝票詳細を閉じる">${icon('x',18)}</button>`;
  if (!ticket) return `<aside class="detail ${mobileDetails ? 'mobile-visible' : ''}" aria-label="伝票詳細"><div class="detail-head"><h2>${icon('ticket',17)}伝票詳細</h2>${detailClose}</div><div class="detail-empty"><span class="metric-icon">${icon('table',23)}</span><h3>${state.day.status === 'open' ? '卓を選択' : '営業時間外'}</h3><p>${state.day.status === 'open' ? '卓を選ぶと、伝票を表示します。' : '開店後に来店を登録できます。'}</p></div></aside>`;
  if(ticket.npTargetStub===true)return `<aside class="detail ${mobileDetails?'mobile-visible':''}" aria-label="伝票詳細"><div class="detail-head"><h2>${icon('ticket',17)}伝票詳細</h2><span class="detail-number">No. ${escape(ticket.number)}</span>${detailClose}</div><div class="detail-empty"><span class="metric-icon">${icon('table',23)}</span><h3>${escape(tableName(selected))}</h3>
    <p>${ticket.status==='paid'?'退店待ち':`<time data-ends="${ticket.endsAt}">${visitCountdown(ticket.endsAt,now)}</time>`}</p>
    <p>対象伝票の最新明細を取得します。取得するまで注文・会計はできません。</p>${button('伝票詳細を取得','focus-ticket',{id:ticket.id,tone:'primary'})}${button('明細を分割閲覧','active-record-open',{id:ticket.id,glyph:'ticket'})}</div></aside>`;
  const q = lookup.quote(ticket.id);
  const warning = notices.find(({ticketId}) => ticketId === ticket.id);
  const nextAutoExtension = getTicketAutoExtensionAt(state,ticket);
  const status = lookup.status(selected);
  const settled = ticket.status === 'paid';
  const checkoutRequested=!settled&&Number.isSafeInteger(ticket.checkoutRequestedAt);
  const canSetCustomer = ticket.status === 'open' && state.day.status === 'open';
  const customerName = currentRoleAllows('customers') ? ticket.customer || (canSetCustomer ? ticket.activeCustomerLink?.name : '') : '';
  const lines = ticket.lines.filter((line)=>!line.cancelledAt);
  const requested = ticket.discountRequest;
  const pending = requested ? `<div class="ops-highlight" role="status">値引き承認待ち
    ${requested.amount != null && currentRole() !== 'staff' ? ` · ${yen(requested.amount)}` : ''}
    ${button('値引きの承認','discount-review',{ id:ticket.id, tone:'secondary' })}</div>` : '';
  const guestRequests = permittedAction('guest-orders') && !settled ? pendingGuestRequests(state,ticket.id).length : 0;
  const checkoutAction = warning && permittedAction('auto-extension-checkout') ? 'auto-extension-checkout' : 'settle';
  const primaryActions = settled
    ? button('退店・卓を解放','depart',{glyph:'checkout',tone:'primary',id:ticket.id,cls:'btn-block'})
    : button('注文','order',{glyph:'plus',tone:'secondary',id:ticket.id})
      + (extensionPlans().length ? button('延長','extend',{glyph:'clock',id:ticket.id}) : '')
      + button(openTerminalPlan(state,ticket.id)?'端末決済結果を確認':'会計へ進む',checkoutAction,{glyph:'arrow-right',tone:'primary',id:ticket.id,cls:'btn-block',disabled:Boolean(requested)||checkoutAction==='auto-extension-checkout'&&pendingVisitAutoExtensionTicket===ticket.id});
  const balance=visitBalance(ticket,q,settled?null:openTerminalPlan(state,ticket.id));
  const detailDock = `<div class="detail-dock" role="group" aria-label="${primaryActions?'主要操作':'伝票の金額'}">
    <div class="detail-dock-total">${visitAmount(balance.label,balance.amount,yen,{attr:'data-visit-detail-amount'})}</div>
    ${primaryActions?`<div class="detail-actions">${primaryActions}</div>`:''}</div>`;
  return `<aside class="detail ${mobileDetails ? 'mobile-visible' : ''}" aria-label="伝票詳細" data-ticket="${escape(ticket.id)}" tabindex="-1">
    <div class="detail-head"><h2>${icon('ticket',17)}伝票詳細</h2><span class="detail-number">No. ${ticket.number}</span>
      ${button('その他','ticket-more',{glyph:'more',tone:'quiet',cls:'ticket-more-trigger',id:ticket.id,data:'aria-label="伝票のその他" aria-haspopup="dialog"'})}${detailClose}</div>
    <div class="np-ticket-fixed"><div class="detail-title"><h3>${escape(tableName(selected))}</h3>${pill(status,checkoutRequested?'会計依頼':statuses[status])}</div>
    <div class="detail-meta"><span>${icon('users',13)}${ticket.guests}名${customerName ? ` · ${escape(customerName)}` : ''}</span><span>${settled ? `${icon('check',13)}退店待ち` : `${icon('clock',13)}<time data-ends="${ticket.endsAt}">${visitCountdown(ticket.endsAt,now)}</time>`}</span>
    ${checkoutRequested?`<span>${icon('bell',13)}受付 ${dateTime.format(ticket.checkoutRequestedAt)}</span>`:''}</div></div>
    <div class="detail-inner">
    ${renderVisitFeedback(activeVisitFeedback(ticket.id))}
    ${ticket.note ? `<p class="ticket-operation-note">${escape(ticket.note)}</p>` : ''}
    ${ticket.tableIds.length > 1 ? `<div class="detail-links" aria-label="同じ伝票の卓">${ticket.tableIds.map(id=>`<span class="detail-link">${escape(tableName(id))}</span>`).join('')}</div>` : ''}
    ${warning ? `<div class="auto-extension-detail-warning" role="group" aria-label="自動延長まで1分以内">${renderAutoExtensionBadge('soon',{icon})}
      <strong data-auto-extension-deadline="${warning.deadline}">${formatAutoExtensionCountdown(warning.deadline,now)}</strong>
      ${button('今回だけ停止','auto-extension-pause',{tone:'quiet',id:ticket.id,disabled:pendingVisitAutoExtensionTicket===ticket.id})}</div>` : ''}
    ${!warning && nextAutoExtension > ticket.endsAt ? `<p class="next-auto-extension">次の自動延長予定 <strong>${dateTime.format(nextAutoExtension)}</strong></p>` : ''}
    ${status === 'overtime' && state.bulkExtensionEnabled !== false && extensionPlans().length && permittedAction('extend-overdue')
      ? `<div class="ops-actions">${button('超過分を一括延長','extend-overdue',{id:ticket.id,glyph:'clock',tone:'secondary'})}</div>` : ''}
    ${!settled && isVisitAutoExtensionPaused(ticket) ? `<div class="visit-auto-extension-controls">
      ${renderVisitAutoExtensionPaused({icon})}
      ${button('自動延長を再開','auto-extension-resume',{id:ticket.id,glyph:'refresh',tone:'secondary',
        disabled:pendingVisitAutoExtensionTicket === ticket.id})}
    </div>` : ''}
    ${guestRequests ? `<div class="ops-highlight">${button(`QR注文 ${guestRequests}件待ち`,'guest-orders',{glyph:'plus',tone:'secondary',id:ticket.id})}</div>` : ''}
    <div class="detail-aux"><h3>注文明細 <small>${lines.length}</small></h3>${settled?button('会計内訳','receipt',{glyph:'ticket',id:ticket.id,tone:'quiet'}):''}</div>
    <ul class="ticket-lines">${lines.length ? lines.map((line) => `<li class="ticket-line"><span class="line-desc">${escape(line.name)} <em>×${line.quantity}</em>${line.castIds.length ? `<small>${lineStaffNames(line)}</small>` : ''}${line.autoExtension ? '<small>自動延長</small>' : ''}${line.seatPricing?.requiredSetId?`<small>来店時エリア料金：${escape(line.seatPricing.areas.join('・'))}</small>`:''}${line.seatPricing?.freeTimeEnd?`<small>フリータイム：${escape(line.seatPricing.freeTimeEnd)}まで</small>`:''}${orderLineAdjustments(line)}</span><span class="money">${yen(line.total - getOrderLineDiscountAmount(line))}</span>${renderTicketLineControls(ticket,line)}</li>`).join('') : '<li class="lines-empty">注文明細はありません。</li>'}</ul>
    <details class="detail-totals"${amountBreakdownOpen ? ' open' : ''}><summary>金額の内訳</summary>${totalRows(q,{settlement:settled})}</details>
    ${pending}${!settled&&savedOrderDraft(ticket)?'<p class="field-help">この端末に未確定の注文下書きがあります。「注文」から確認できます。</p>':''}${!settled&&openTerminalPlan(state,ticket.id)?'<p class="ops-highlight">端末決済の結果確認中です。会計画面から照合してください。</p>':''}
    </div>${detailDock}</aside>`;
}

function customerUIApi() {
  const today = operationBusinessDate(state);
  return {escape,icon,yen,role:currentRole(),liveOnly:Boolean(cloudState.liveScope),
    canEdit:permittedAction('customer-edit'),canCreate:permittedAction('customer-new'),canVisit:permittedAction('customer-visit'),
    canLink:permittedAction('customer-link'),canMerge:permittedAction('customer-merge'),
    canImport:permittedAction('customer-import'),canAnalyze:canOpenPage('customer-insights'),
    canViewBottles:permittedAction('bottle-profile'),canEditBottles:permittedAction('bottle-correct'),
    businessDate:state.day.status === 'closed' && today > state.day.date ? today : state.day.date};
}

function bottleCustomers(profile=null) {
  return (customerWorkspaceState(profile).customers??[]).filter(customer=>!customer.restricted);
}

function bottleUIApi() {
  return {escape,button,icon,today:operationBusinessDate(state),operationReason};
}

function customerWorkspaceState(profile=null) {
  if(cloudState.liveScope&&profile)return {...state,customers:state.customers.map(row=>row.id===profile.id?profile:row)};
  if (cloudState.store || currentRole() === 'admin') return state;
  const actor = demoActor();
  const customers = (state.customers ?? []).map((customer) =>
    actor.role === 'manager' && isAssignedCustomer(state, customer, actor.id) ? customer
      : {id:customer.id,name:customer.name,kana:customer.kana,restricted:true});
  return {...state,customers};
}

function renderOperationalNotices() {
  const stock = state.stock.filter(({hidden,quantity,minimum}) => !hidden && quantity <= minimum);
  const items = stock.map((entry) => `<li><strong>${escape(entry.name)}</strong><span>${number.format(entry.quantity)} ${escape(entry.unit)}</span></li>`);
  const customers = permittedAction('customer-detail') ? `<section class="ops-notice-section"><h3>誕生日・記念日・ボトル期限</h3>
    ${customerUI.renderCustomerNotices(customerWorkspaceState(),customerUIApi())}</section>` : '';
  return `<section class="ops-notice-section"><h3>下限に達した在庫</h3>${items.length
    ? `<ul class="ops-notices-list">${items.join('')}</ul>` : '<p class="field-help">該当するお知らせはありません。</p>'}</section>${customers}`;
}

function operationLinks() {
  return ['cash','customers','kitchen'].filter(canOpenPage).map((key) =>
    button(pages[key].title,'navigate',{id:key,glyph:pages[key].icon,tone:page === key ? 'secondary' : '',
      data:page === key ? 'aria-current="page"' : ''})).join('');
}

function syncStockAdjustment() {
  const kind=dialog.querySelector('[name=stockAdjustmentMode]').value;
  const purchase=kind === 'purchase';
  const adjust=kind === 'adjust';
  const quantity=dialog.querySelector('[name=quantity]');
  quantity.min=adjust ? '-1000000' : '0.000001';
  quantity.closest('label').querySelector('span').textContent=`${adjust ? '数量の増減' : purchase ? '入庫数量' : '出庫数量'}（${quantity.dataset.stockUnit}）`;
  dialog.querySelector('[data-stock-purchase]').hidden=!purchase;
  dialog.querySelector('[name=purchaseUnitCost]').disabled=!purchase;
  const payment=dialog.querySelector('[name=stockCashPayment]');
  if (payment) {
    payment.disabled=!purchase;
    const fields=dialog.querySelector('#stock-cash-fields');
    fields.hidden=fields.disabled=payment.disabled || !payment.checked;
  }
}

function inventoryUI(previousWorkspace) {
  const management=button('在庫履歴を分割表示','stock-ledger-open',{glyph:'history'})
    + button('発注・仕入先','procurement',{glyph:'box'})
    + button('品目設定','stock-settings',{glyph:'settings'});
  const approvals=cloudState.liveScope ? '' : renderStocktakeApprovals(state,{escape,button,actor:refundActor(),
    demo:!cloudState.store&&!demoPractice,canReview:permittedAction('stocktake-review'),
    canSettings:permittedAction('stocktake-settings')});
  return {escape,icon,yen,button,stockSearch,stockCategory,stockBarcodeExact,stockLowOnly,stockHistoryId,stockHistoryLimit,showHiddenStock,
    canAdjustStock:permittedAction('stock-adjust'),canStocktake:permittedAction('stocktake'),listPage:scopedReportPages.stock,
    stockOptionsOpen:previousWorkspace?.querySelector('[data-stock-options]')?.open,
    openStockItems:new Set([...previousWorkspace?.querySelectorAll('[data-stock-item-options][open]') ?? []].map((row)=>row.dataset.stockItemOptions)),
    stockExtras:(management ? `<div class="ops-tools">${management}</div>` : '')+approvals};
}

function ticketHistoryUI() {
  const scope = cloudState.liveScope;
  return {escape,icon,yen,button,role:currentRole(),workspaceId:cloudState.store?.id,scoped:Boolean(scope),
    todayTickets:scope ? scopedTodayReceipts(state,scope.todayReport) : undefined,
    completedArchive:scope?.omittedFields?.includes('tickets.completed-history')};
}

function renderAttendanceWorkspace(now,openOptions) {
  const scoped=Boolean(cloudState.liveScope);
  const staffDate=businessDate(now,registerCutoff(state));
  const castDate=operationBusinessDate(state,now);
  const {people,attendance}=getStaffLabor(state);
  const castRows=scoped ? [] : listCastAttendance(state);
  const staffCurrent=(row)=>row.voidedAt===undefined && (row.date===staffDate || row.clockOutAt===null);
  const castCurrent=(row)=>row.date===castDate || ['open','pending'].includes(row.status);
  const staffToday=attendance.filter(staffCurrent);
  const castToday=castRows.filter(castCurrent);
  const presentStaff=new Set(staffToday.filter(row=>row.clockOutAt===null).map(row=>row.personId));
  const presentCast=new Set(castToday.filter(row=>row.status==='open').map(row=>row.castId));
  const leftStaff=new Set(staffToday.filter(row=>row.date===staffDate && row.clockOutAt!==null && !presentStaff.has(row.personId)).map(row=>row.personId));
  const leftCast=new Set(castToday.filter(row=>row.date===castDate && row.clockOutAt!=null && row.status!=='rejected' && !presentCast.has(row.castId)).map(row=>row.castId));
  const canEditStaff=permittedAction('attendance-staff-editor');
  const canEditCast=permittedAction('attendance-editor');
  const own=canOpenPage('staff-payroll-own') && ownStaffPayroll() ? button('自分の打刻','navigate',{id:'staff-payroll-own',glyph:'clock'}) : '';
  const staffRecord=canEditStaff && people.some(({enabled})=>enabled) ? button('勤務を記録','attendance-staff-editor',{glyph:'clock',tone:'primary'}) : '';
  const castRecord=!scoped && canEditCast && state.cast.some(row=>row.enabled!==false) ? button('勤怠を代理登録','attendance-editor',{glyph:'plus'}) : '';
  const sample=!cloudState.store && !demoPractice && !staffRecord ? button('勤怠のサンプルを試す','demo-labor',{glyph:'users'}) : '';
  const staffPayroll=canOpenPage('staff-payroll') ? button('従業員の給与・時給','navigate',{id:'staff-payroll',glyph:'wallet'}) : '';
  const castPayroll=canOpenPage('payroll') ? button('給与・支給明細','navigate',{id:'payroll',glyph:'wallet'}) : '';
  const links=staffPayroll+castPayroll;
  const date=staffDate===castDate || scoped ? `営業日 ${escape(staffDate)}` : `従業員 ${escape(staffDate)} ／ キャスト ${escape(castDate)}`;
  const overview=`<section class="lr-panel work-attendance-today" aria-label="今日の出勤状況">
    <div class="lr-panel-head"><h2>今日の出勤状況</h2><span>${date}</span></div>
    <dl><div><dt>勤務中</dt><dd>${presentStaff.size+presentCast.size}名</dd></div>
      <div><dt>退勤済み</dt><dd>${leftStaff.size+leftCast.size}名</dd></div>
      ${scoped ? '' : `<div><dt>確認待ち</dt><dd>${castToday.filter(row=>row.status==='pending' && row.date===castDate).length}件</dd></div>`}</dl>
    ${own || staffRecord || castRecord || sample ? `<div class="ops-actions">${own}${staffRecord}${castRecord}${sample}</div>` : ''}</section>`;
  const batch=!scoped ? button('勤怠を一括登録・訂正','attendance-batch',{glyph:'calendar'}) : '';
  const options=workOptions(batch ? `<div class="ops-actions">${batch}</div>` : '',{icon,openOptions},'attendance','勤怠のその他');
  const api={escape,icon,yen,button,openOptions};
  const pastStaff=attendance.filter(row=>!staffCurrent(row));
  const pastCast=castRows.filter(row=>!castCurrent(row));
  const current=renderStaffAttendance(state,{...api,requestedRows:staffToday,canEdit:canEditStaff,title:'従業員の勤務状況'})
    +(scoped ? '' : renderCastAttendance(state,castToday,{...api,canEdit:canEditCast,title:'キャストの勤務状況'}));
  const history=pastStaff.length || pastCast.length ? `<details class="report-options work-attendance-history" data-work-options="attendance-history"${openOptions.has('attendance-history') ? ' open' : ''}>
    <summary>過去・取消済みの勤怠${icon('chevron-down',16)}</summary><div class="report-options-body">
      ${pastStaff.length ? renderStaffAttendance(state,{...api,requestedRows:pastStaff,canEdit:canEditStaff,page:scopedStaffPages.attendance}) : ''}
      ${pastCast.length ? renderCastAttendance(state,pastCast,{...api,canEdit:canEditCast}) : ''}</div></details>` : '';
  return `<div class="lr-view work-attendance">${overview}${links ? `<div class="ops-actions">${links}</div>` : ''}${options}
    ${scoped ? '<p class="form-hint">管理者・マネージャー・スタッフ・体入の勤怠専用です。</p>' : ''}
    <div class="lr-split">${current}</div>${history}</div>`;
}

function cashWorkspaceApi(openOptions) {
  const cashTools=(canOpenPage('register')?button('レジ締めを開く','navigate',{id:'register',glyph:'wallet'}):'')
    +(!cloudState.liveScope?button('締め済み期間集計','archive-open-period',{glyph:'calendar'}):'')
    +button('決済明細照合','merchant-open',{glyph:'wallet'});
  const archive=permittedAction('archive-cash-open-day')?cloudState.liveScope.closedDates:'';
  const cashDateTools=archive?`<label class="lr-period-field"><span>締め済みの営業日</span><input name="cashArchiveDate" type="date"
    min="${escape(archive[0])}" max="${escape(archive.at(-1))}" value="${escape(archive.at(-1))}"></label>
    ${button('日付の明細を確認','archive-cash-open-day',{glyph:'calendar',tone:'secondary'})}`:'';
  return {escape,icon,yen,button,openOptions,cashFilters,cashLimit:cashHistoryLimit,cashTools,cashDateTools,cashReportInterval,
    canCorrectRegister:permittedAction('correct-register-count'),canAuditRegister:permittedAction('audit-log'),
    canRecordCash:permittedAction('record-cash'),
    canEditCash:row=>Boolean(permittedAction('edit-cash-movement')&&(cloudState.liveScope?scopedEditableCash(state,row.id)
      :editableCashMovement(state,row.id)&&(currentRole()==='admin'||state.day.status==='open'&&state.day.date===row.date)))};
}

function renderRegisterPage(openOptions) {
  const scope = cloudState.liveScope;
  const date = state.day.date;
  const open = state.day.status === 'open';
  const record = scope?.todayReport ?? (open ? state.offlineCloseSummary ?? summary(state) : state.closedDays.find(row=>row.date===date));
  const today = {date,status:state.day.status,
    expectedCash:record?.expectedCash,actualCash:open?null:record?.actualCash,discrepancy:open?null:record?.discrepancy};
  const historyAvailable = !scope || permittedAction('archive-search');
  return renderRegisterWorkspace({today,closedDays:state.closedDays,archiveDates:scope?.closedDates,
    date:registerHistoryDate,limit:registerHistoryCount},{escape,yen,button,icon,openOptions,historyAvailable,
    canClose:permittedAction('close'),blockers:registerBlockers(state.tickets),canOpenReports:canOpenPage('reports'),
    canCorrect:permittedAction('correct-register-count'),canAudit:permittedAction('audit-log'),
    historyNotice:currentRole()==='admin'?'店舗の同期後に締め履歴を確認できます。':'過去の締め履歴は店舗管理者が確認できます。'});
}

function resetCashView() {
  cashReportInterval={mode:'day'};
  cashFilters={};
  cashHistoryLimit=cashListLimit;
}

function renderCommissionManagement() {
  const actions=button('個人売上を調整','commission-adjustment',{glyph:'users'})
    +button('キャスト歩合設定','store-settings',{glyph:'settings',id:'cast'})
    +button('適用日別のキャスト歩合','cast-rate-settings',{glyph:'calendar'})
    +button('期間別歩合','commission-campaigns',{glyph:'settings'});
  return actions?`<div class="np-commission-management">${actions}</div>`:'';
}

function resetCommissionView() {
  commissionCast='';
  commissionPeriod={mode:'day'};
  commissionSearch='';
  commissionLimits={};
}

function otherActionGroup(title, actions) {
  return actions ? `<section class="other-actions-group"><h3>${title}</h3><div class="other-actions-list">${actions}</div></section>` : '';
}

function renderFloorMore() {
  const open = state.day.status === 'open';
  return otherActionGroup('営業',operationLinks()+(open
    ? button('入出金を記録','record-cash',{glyph:'cash'})
      + button('付け回し一覧','rotation-board',{glyph:'users'})
      + button('本日の売切設定','menu-sold-out',{glyph:'box'})
      + button('閉店処理','close',{glyph:'checkout'}) : ''))
    + otherActionGroup('履歴・印刷',button('卓別の履歴','floor-ticket-history',{glyph:'history'})
      + button('印刷結果管理','print-history',{glyph:'printer'}))
    + otherActionGroup('店舗設定',button('レイアウト編集','edit-layout',{glyph:'move'})
      + button('卓別の自動延長','table-auto-extension',{glyph:'clock',disabled:!state.tables.length})
      + (canOpenPage('settings') ? button('店舗設定','navigate',{id:'settings',glyph:'settings'}) : ''))
    + (!demoPractice && permittedAction('cloud-open') ? otherActionGroup('アカウント',renderCloudEntry(cloudModel(),{escape,icon})) : '');
}

function renderTicketMore(ticket, tableId) {
  const id = ticket.id;
  const common = button('分割閲覧','active-record-open',{id,glyph:'ticket'})
    + ticketAuditButton(ticket,state.day.date) + button('印刷状況','print-history',{glyph:'printer'});
  if (ticket.status === 'paid') return otherActionGroup('会計・印刷',button('会計内訳','receipt',{glyph:'ticket',id}) + settledCorrectionActions(ticket) + common);
  const table = state.tables.find(row=>row.id===tableId);
  const companions = ticket.customerId || ticket.activeCustomerLink?.id;
  const tableOptions = table && ticket.tableIds.includes(table.id) && permittedAction('table-auto-extension')
    ? renderTableAutoExtensionControl(table,tableAutoExtensionModel(table.id),{escape,icon,tableName}) : '';
  const visit = button('卓移動・連結','move',{id,glyph:'move'})
    + button('人数を変更','ticket-guests',{id,glyph:'users'})
    + button('顧客を設定','ticket-customer',{id,glyph:'users'})
    + (companions ? button('同席者','ticket-companions',{id,glyph:'users'}) : '')
    + button('伝票メモ','ticket-note',{id,glyph:'ticket'})
    + button('終了時刻を調整','ticket-end',{id,glyph:'clock'})
    + (permittedAction('rotation-board') ? button('付け回し','rotation-ticket',{id,glyph:'users'}) : '')
    + button('QR注文','guest-orders',{glyph:'plus',id}) + tableOptions;
  const billing = button(Number.isSafeInteger(ticket.checkoutRequestedAt)?'会計依頼を取り消す':'会計依頼を記録','ticket-checkout-request',{glyph:'bell',id})
    + button('前受金','deposit',{glyph:'wallet',id})
    + (ticket.coupon ? '' : button('値引き','discount',{glyph:'minus',id}))
    + renderCouponTicket(state,ticket,{escape,button,yen})
    + button('伝票分割','ticket-split',{id,glyph:'ticket'})
    + button('伝票統合','ticket-merge',{id,glyph:'ticket'})
    + (ticket.guests>1 ? button('同卓先行会計','ticket-partial-settle',{id,glyph:'wallet'}) : '')
    + state.tickets.filter(row=>row.sameTableCheckout&&row.splitFrom?.ticketId===id&&row.status==='departed')
      .map(row=>button(`先行会計 No. ${row.number} · ${row.guests}名 ／ ${yen(row.settlement.total)}`,'receipt',{id:row.id,glyph:'ticket'})).join('')
    + button('個人売上を調整','personal-sales-adjustment',{glyph:'users',id});
  return otherActionGroup('来店・卓',visit)
    + otherActionGroup('会計',billing)
    + otherActionGroup('履歴・印刷',printButton(ticket,state.day.date,'check','確認伝票を印刷')+button('卓履歴','seat-history',{glyph:'history',id})+common)
    + otherActionGroup('取消',button('未会計伝票を取消','void',{glyph:'x',tone:'danger',id}));
}

function fitDetailViewport(){
  const panel=app.querySelector('.detail[data-ticket]');
  if(!panel)return;
  if(floorDetailIsOverlay()){panel.style.removeProperty('--detail-visible-height');return;}
  const naturalTop=panel.parentElement.getBoundingClientRect().top;
  const height=Math.max(300,Math.min(745,Math.floor(window.innerHeight-Math.max(12,naturalTop)-14)));
  panel.style.setProperty('--detail-visible-height',height+'px');
}

function render({ preserveFocus = false } = {}) {
  if (isDeviceLocked()) return;
  const mainWasFocused=document.activeElement?.id==='workspace';
  const previousWorkspace=app.querySelector('#workspace');
  const previousTicket=previousWorkspace?.querySelector('.detail[data-ticket]')?.dataset.ticket;
  const openWorkOptions=new Set([...previousWorkspace?.querySelectorAll('[data-work-options][open]') ?? []].map((el)=>el.dataset.workOptions));
  const scrollState=previousWorkspace?.dataset.page===page
    ? ['.page-head .actions','.operation-strip','.detail-inner','.ticket-lines','.layout-stage-scroll'].map(selector=>{
      const el=previousWorkspace.querySelector(selector);
      return {selector,top:el?.scrollTop??0,left:el?.scrollLeft??0,area:selector==='.layout-stage-scroll'?el?.getAttribute('aria-label'):null};
    }):[];
  const focused = preserveFocus ? document.activeElement : null;
  const focusAction = focused?.dataset.action;
  const focusId = focused?.dataset.id;
  const focusAttentionAction=focused?.dataset.attentionAuto;
  const focusProduct=focused?.dataset.product;
  const focusDock=Boolean(focused?.closest('.detail-dock'));
  const searchFocus = ['customerSearch','bottleSearch','cashSearch','stockSearch','shiftSearch','storeSettingSearch','kitchenSearch','rotationSearch','commissionSearch'].includes(focused?.name)
    ? { name:focused.name, start:focused.selectionStart, end:focused.selectionEnd } : null;
  const now=Date.now();
  const floorLookup=page==='floor'?createFloorLookup(state,now):null;
  lastStatuses=floorLookup?state.tables.map(table=>floorLookup.status(table.id)).join('|'):'';
  lastMinute = dateTime.format(now);
  const model = cloudModel();
  const storage=cloudState.storage;
  const size=value=>`${(value/1_048_576).toFixed(1)} MiB`;
  const splitUsage=storage?.normalizedHistory&&Number.isSafeInteger(storage.liveBytes);
  const capacityBanner = cloudState.store && storage?.warning === true
    ? `<p class="notice" role="status">保存容量が上限に近づいています（全データ ${size(storage.bytes)} / ${size(storage.maxBytes)}${splitUsage?`、営業・設定 ${size(storage.liveBytes)} / ${size(storage.liveMaxBytes)}、締め済み履歴 ${size(storage.normalizedHistoryBytes)} / ${size(storage.historyMaxBytes)} ${storage.mediaNormalized?`、顧客写真 ${size(storage.mediaBytes)} / ${size(storage.mediaMaxBytes)}`:''}${storage.inventoryNormalized?`、在庫履歴 ${size(storage.inventoryBytes)} / ${size(storage.inventoryMaxBytes)}`:''}${storage.typedNormalized?`、入出金履歴 ${size(storage.cashBytes)} / ${size(storage.cashMaxBytes)}`:''}`:''}）。営業データを消さずに管理者へご相談ください。</p>` : '';
  const scopeBanner=cloudState.liveScope?`<section class="panel" aria-label="営業限定モード"><h3>営業限定モード（履歴は分割取得）</h3><p>営業に必要な最新データを取得しています。対応操作はオンラインで確定できます。締め済み履歴は保持されています。${cloudState.liveScope.omittedFields?.includes('masters.active-extra')?' 有効マスターの追加詳細はID別に取得します。':''}${cloudState.liveScope.omittedFields?.includes('settings.legacy-details')?' 共通設定の旧拡張項目は個別閲覧から確認できます。':''}${cloudState.liveScope.omittedFields?.includes('settings.rule-history')?' 料金・歩合は適用中の設定だけを取得します。以前の版と予約の取消は、料金・歩合設定の個別閲覧をご利用ください。':''}${cloudState.liveScope.omittedFields?.includes('movements')?' 入出庫履歴も独立台帳に保存し、必要なページだけ取得します。':''}${cloudState.liveScope.omittedFields?.includes('cashMovements.history')?' 入出金履歴は営業日単位で取得しています。':''}${cloudState.liveScope.omittedFields?.includes('attendance.history')?' 勤怠は直近・未退勤・確認待ちのみ表示し、履歴の検索と訂正・対象月の給与試算は業務台帳の個別閲覧から行います。':''}${cloudState.liveScope.omittedFields?.includes('masters.archived-details')?' 退役マスターの詳細は対象IDごとに取得します。':''}${cloudState.liveScope.omittedFields?.includes('tickets.active-details')?' 利用中の卓一覧は要約表示し、選択した伝票の明細だけ取得します。':''}${cloudState.liveScope.omittedFields?.includes('tickets.completed-history')?' 退店済み伝票は全件取得せず、売上・決済・レジ残高を独立集計しています。管理者は業務台帳の「本日完了伝票一覧」から明細を選択できます。':''}${cloudState.liveScope.omittedFields?.includes('tickets.closed-cache')?' 締め済みの大容量伝票を別保存しています。履歴から個別に確認でき、開店すると通常営業を再開できます。閉店伝票の一括取得が必要な変更は制限しています。':''}${cloudState.liveScope.omittedFields?.includes('work-schedule.history')?' 日別勤務集計と過去・将来のシフトは業務台帳で対象日を指定して取得できます。':''}${cloudState.liveScope.omittedFields?.includes('payroll.records.history')?' 給与履歴は全件取得せず、締め済み履歴の「業務台帳の個別閲覧」から対象者・月の閲覧と下書き・確定ができます。一部の履歴全量を必要とする操作は制限されます。':''}</p>
    ${cloudState.status==='synced'?'<p class="form-hint">端末PINを設定すると、通信断の際に通常注文を送信待ちとして保持できます。</p>':`<p class="notice" role="status">表示は最後に取得した保存版です。${cloudState.scopedOfflineReady&&navigator.onLine===false?'通常注文のみ送信待ちに保存できます。売上・在庫・会計の確定は再接続後です。':'同期が完了するまで営業操作はできません。'}</p>`}
    ${cloudState.coldOffline?'':`<div class="actions">${page==='floor'&&canOpenPage('reports')?button('本営業日の日報','navigate',{id:'reports',glyph:'chart',tone:'primary'}):''}${button('締め済み履歴を分割表示','archive-open',{glyph:'history'})}${page==='floor'?button('締め済み期間集計','archive-open-period',{glyph:'calendar',tone:'primary'}):''}${currentRole()==='admin'&&cloudState.status==='synced'&&!cloudState.liveScope?.omittedFields?.includes('payroll.records.history')?button('日付指定の給与集計','archive-payroll-range-open',{glyph:'calendar'}):''}${button('在庫履歴を分割表示','stock-ledger-open',{glyph:'history'})}</div>`}</section>`:'';
  const banner = renderCloudBanner(model, {escape, icon}) + capacityBanner + (['reports','cash','register','tickets','stock','customers','bottles','shifts','settings','kitchen'].includes(page) ? '' : scopeBanner) + offlineRestartNotice();
  let floorNotices = [];
  let visitEndNotices = [];
  const historyUI = page === 'tickets' && hasWorkspace() ? ticketHistoryUI() : null;
  let content;
  if(cloudState.store&&cloudState.historyReadOnly){
    content=`<header class="page-head"><div><h1>締め済み履歴の分割閲覧</h1><p>過去の履歴と営業データの保護</p></div><div class="actions">${renderWorkspaceMenuTrigger()}${renderCloudEntry(model,{escape,icon})}</div></header>${banner}<section class="panel"><h2>履歴の閲覧専用</h2><p class="notice">営業データの全体を取得できません。通常の売上集計・注文・会計を表示・確定しません。履歴は削除せず、店舗管理者へご確認ください。</p>${currentRole()==='admin'?`<p>締め済みの営業日・伝票・明細をサーバーから分割して確認できます。</p><div class="actions">${button('締め済み履歴を分割表示','archive-open',{glyph:'calendar',tone:'primary'})}${button('締め済み期間集計','archive-open-period',{glyph:'calendar'})}${button('在庫履歴を分割表示','stock-ledger-open',{glyph:'history',tone:'secondary'})}${button('再取得','cloud-sync-retry',{glyph:'refresh',tone:'quiet'})}</div>`:'<p>店舗管理者は締め済みの履歴を確認できます。</p>'}</section>`;
  } else if (currentRole() === 'cast') {
    const workspace = currentCastWorkspace();
    content = `<header class="page-head"><div><h1>マイページ</h1><p>勤怠・シフト・支給明細</p></div>
      <div class="actions">${renderWorkspaceMenuTrigger()}${renderCloudEntry(model,{escape,icon})}</div></header>${banner}
      ${cloudState.store && cloudState.status === 'connecting' ? '<p class="notice" role="status">店舗に接続しています。</p>'
        : renderCastWorkspace(workspace,{escape,icon,yen,button},{seenPayrollMonths:seenPayrollNotices(castPayrollNoticeKey(workspace))})}`;
  } else if (cloudState.store && (!cloudState.state || !cloudState.store.hasState)) {
    content = `<header class="page-head"><h1>クラウド店舗</h1><div class="actions">${renderWorkspaceMenuTrigger()}${renderCloudEntry(model,{escape,icon})}</div></header>${banner}
      ${cloudState.restricted ? renderCloudRestricted(model,{escape,icon}) : '<p class="notice">店舗・アカウントから営業データを準備してください。</p>'}`;
  } else {
    const reportExtras = page === 'reports' ? [
      !cloudState.liveScope && button('締め済み期間集計','archive-open-period',{glyph:'calendar'}),
      button('決済明細照合','merchant-open',{glyph:'wallet'}),
      button('印刷結果管理','print-history',{glyph:'printer'}),
      button('監査ログ','audit-log',{glyph:'history'}),
      !cloudState.liveScope && button('運用設定','ops-settings',{glyph:'settings'}),
      button('印刷設定','print-settings',{glyph:'printer'}),
      !cloudState.liveScope && button('会計CSV設定','accounting-settings',{glyph:'download'}),
    ].filter(Boolean).join('') : '';
    const reportUI = {button,icon,escape,yen,canOpenCash:canOpenPage('cash'),canOpenRegister:canOpenPage('register'),openOptions:openWorkOptions,
      canClose:page==='reports'&&permittedAction('close'),blockers:page==='reports'?registerBlockers(state.tickets):[],
      reportOptionsOpen:app.querySelector('[data-report-options]')?.open,
      reportExtras:reportExtras ? `<div class="ops-tools">${reportExtras}</div>` : ''};
    const stockUI = page === 'stock' ? inventoryUI(previousWorkspace) : null;
    let view;
    const laborReport = page === 'analytics' && currentRole() === 'admin' ? getLaborReport(state,analyticsRange) : null;
    if (page === 'floor') {
      if (!cloudState.coldOffline) floorNotices = getAutoExtensionNotices(state,now);
      visitEndNotices = getVisitEndNotices(state,now,floorNotices);
      const amountBreakdownOpen=previousTicket===floorLookup.ticket(selected)?.id
        && previousWorkspace?.querySelector('.detail-totals')?.open;
      view = renderFloor(floorNotices,visitEndNotices,now,floorLookup,amountBreakdownOpen,openWorkOptions.has('floor-attention'));
    }
    else if(cloudState.liveScope&&page==='reports')view=renderScopedTodayReport(page,state,cloudState.liveScope,cloudState.revision,
      {...reportUI,reportContext:scopeBanner,listPage:scopedReportPages.reports,cancelledPage:scopedReportPages.cancelled});
    else if(page==='register')view=renderRegisterPage(openWorkOptions);
    else if(page==='cash'){
      const api=cashWorkspaceApi(openWorkOptions);
      view=cloudState.liveScope?renderScopedTodayReport(page,state,cloudState.liveScope,cloudState.revision,api):renderReport(page,state,api);
    }
    else if(cloudState.liveScope&&page==='stock')view=renderScopedInventory(state,cloudState.liveScope,cloudState.revision,stockUI);
    else if (page === 'customers') {
      const api={...customerUIApi(),query:customersQuery,filter:customerFilters,listPage:customerListPage,
        customerOptionsOpen:previousWorkspace?.querySelector('[data-customer-options]')?.open};
      view=(cloudState.liveScope ? customerUI.renderScopedCustomers : customerUI.renderCustomers)(customerWorkspaceState(),api);
    }
    else if(page==='refund-approvals')view=renderRefundApprovalPage(state,refundActor().id,{escape,yen,button,demo:!cloudState.store&&!demoPractice,identityLabel:demoRefundReviewer?'管理者B':'管理者A',canFinalize:cloudState.liveScope?entry=>scopedApprovalAvailable(entry,true):undefined},now);
    else if(page==='coupons')view=renderCoupons(state,{escape,yen,button,search:couponSearch,filter:couponFilter});
    else if(page==='customer-insights')view=renderCustomerInsights(state,customerInsightView,{escape,yen,button,role:currentRole()});
    else if(page==='profit')view=renderProfitAnalysis(state,profitMonth||state.day.date.slice(0,7),{escape,yen,button});
    else if(page==='operational-alerts')view=renderOperationalAlerts(state,{escape,button});
    else if (page === 'kitchen') {
      const tickets=new Map(state.tickets.map(ticket=>[ticket.id,ticket]));
      const running=state.day.status==='open';
      const canManage=running&&['edit-ticket-line','cancel-line'].some(permittedAction);
      view=renderKitchenBoard(state,{escape,icon,button,canEdit:running&&permittedAction('kitchen-stage'),now,
        query:kitchenSearch,filter:kitchenFilter,limits:kitchenLimits,busy:kitchenPendingLine,openOptions:openWorkOptions,
        lineActions:row=>{
          const ticket=canManage?tickets.get(row.ticketId):null;
          const line=ticket?.status==='open'?ticket.lines.find(item=>item.id===row.lineId):null;
          return line?ticketLineActions(ticket,line):'';
        }});
    }
    else if (page === 'rotation') view=renderCastRotationBoard(state,{escape,button,icon,ticketLabel:titles,now,
      query:rotationSearch,limit:rotationLimit,openOptions:openWorkOptions,busy:rotationPending,sample:!cloudState.store});
    else if (page === 'bottles') view=renderBottleWorkspace(bottleCustomers(),{...bottleUIApi(),query:bottleSearch,limits:bottleLimits,
      openOptions:openWorkOptions,sample:!cloudState.store&&!demoPractice});
    else if (page === 'commission') view=renderReport(page,state,{escape,icon,yen,openOptions:openWorkOptions,
      commissionCast,commissionPeriod,commissionSearch,commissionLimits,canViewCommissionCost:currentRoleAllows('inventory'),
      commissionManagement:renderCommissionManagement()});
    else if (page === 'tickets') view = renderTicketHistory(state,historyUI);
    else if (page === 'settings') {
      const entries=storeSettingEntries({hasTables:state.tables.length>0,cloud:Boolean(cloudState.store)},permittedAction);
      const wasSearching=previousWorkspace?.querySelector('[data-settings-searching="true"]');
      view=renderSettingsWorkspace(entries,{escape,icon,query:storeSettingSearch,
        openOptions:wasSearching&&!storeSettingSearch.trim()?undefined:openWorkOptions});
    }
    else if (page === 'analytics' || page === 'product-sales') view = renderAnalytics(page,state,{escape,icon,yen,range:analyticsRange,laborReport,
      canViewCost:currentRoleAllows('inventory'),includeCustomers:currentRole()==='admin'});
    else if (page === 'payroll') {
      const api={escape,icon,yen,button,month:payrollMonth,castId:payrollCastId,openOptions:openWorkOptions,nameQuery:payrollNameQueries.payroll};
      view=cloudState.liveScope?payrollUI.renderScopedCastPayroll(state,{...api,result:currentScopedCastPayrollResult(),loading:Boolean(scopedCastPayrollRequest),error:scopedCastPayrollError}):payrollUI.renderPayroll(state,api);
    }
    else if (page === 'staff-payroll') {
      const payroll = managedStaffPayroll();
      const extraOptions=cloudState.liveScope || payroll.admin ? renderStaffRoster(state,{escape,icon,yen,button,
        page:scopedStaffPages.roster,canEdit:permittedAction('labor-person')}) : '';
      const attendanceLink=canOpenPage('attendance') ? button('従業員の勤怠を確認','navigate',{id:'attendance',glyph:'calendar'}) : '';
      const context=(attendanceLink ? `<div class="ops-actions">${attendanceLink}</div>` : '')
        +(cloudState.liveScope ? '<p class="form-hint">分割営業モードの従業員専用給与です。キャスト給与・実際の支給・店舗アカウント連携はここでは行いません。</p>' : '');
      view=renderManagedStaffPayroll(state,payroll.model,payroll,{escape,yen,icon,button,openOptions:openWorkOptions,
        nameQuery:payrollNameQueries['staff-payroll'],extraOptions,context});
    }
    else if (page === 'staff-payroll-own') {
      const own = ownStaffPayroll();
      view = renderOwnStaffPayroll(own,{escape,icon,yen,button,date:businessDate(now,registerCutoff(state))},seenPayrollNotices(ownPayrollNoticeKey(own)));
    }
    else if (page === 'shifts') {
      const today=operationBusinessDate(state,now);
      view=renderShifts(state,{escape,icon,button,today,date:shiftDate || today,mode:shiftMode,query:shiftSearch,
        dateSelected:Boolean(shiftDate),requestsOnly:shiftRequestsOnly,listPage:shiftListPage,openOptions:openWorkOptions,
        demo:!cloudState.store&&!demoPractice});
    }
    else if (page === 'attendance') view=renderAttendanceWorkspace(now,openWorkOptions);
    else if (page === 'labor') view = renderLaborReport(state,laborRange,{escape,icon,yen});
    else if (page === 'team-performance') view = renderTeamPerformance(state,{escape,icon,yen,range:teamRange,role:teamRole});
    else view = renderReport(page,state,{...reportUI,...stockUI,summary,quote,
      canCorrectRegister:permittedAction('correct-register-count'),canAuditRegister:permittedAction('audit-log'),canRecordCash:permittedAction('record-cash'),
      reportDate,reportInterval:currentReportInterval(),reportExportError});
    if(page==='analytics'&&currentRole()==='admin')view+=renderSalesForecast(state,{escape,yen});
    if (!cloudState.liveScope&&currentRole() === 'admin' && (page === 'analytics' || page === 'reports')) {
      const filters = page === 'analytics' ? analyticsRange : getReportPeriod(state,currentReportInterval());
      if (page === 'analytics' || filters.valid) view += renderLaborHighlights(state,filters,{escape,icon,yen,report:laborReport});
    }
    const practice = demoPractice ? renderPracticeProgress(getPracticeStatus(state),{button,escape,icon}) : '';
    content = renderTop() + banner + practice + view + (['tickets','stock','customers','bottles','shifts','settings','kitchen','cash'].includes(page) ? scopeBanner : '');
  }
  app.innerHTML = `<div class="shell">${renderSide()}<main class="workspace" id="workspace" data-page="${escape(page)}" tabindex="-1">${content}</main></div>`;
  fitDetailViewport();
  if (page === 'payroll' || page === 'staff-payroll') filterPayrollNames(app.querySelector('[data-pay-selection]'),payrollNameQueries[page] ?? '');
  const newTicket=app.querySelector('.detail[data-ticket]')?.dataset.ticket;
  for(const {selector,top,left,area:scrollArea} of scrollState){
    if(!top&&!left)continue;
    if((selector==='.detail-inner'||selector==='.ticket-lines')&&previousTicket!==newTicket)continue;
    const el=app.querySelector(selector);
    if(el&&(selector!=='.layout-stage-scroll'||scrollArea===el.getAttribute('aria-label'))){el.scrollTop=top;el.scrollLeft=left;}
  }
  if (historyUI) bindTicketHistory(app,state,historyUI);
  if (workspaceMenu.open) refreshWorkspaceMenu();
  document.title = `NP POS | ${pages[page].title}`;
  lastAutoExtensionNotices = autoNoticesKey(floorNotices);
  lastVisitEndNotices = visitEndNoticesKey(visitEndNotices);
  announceAutoExtensionNotices(floorNotices,now);
  announceVisitEndNotices(visitEndNotices);
  if(mainWasFocused)app.querySelector('#workspace')?.focus({preventScroll:true});
  if (focusAction) {
    const controls = [...app.querySelectorAll('[data-action]')];
    const next = controls.find((el) => el.dataset.action === focusAction && el.dataset.id === focusId&&el.dataset.product===focusProduct
      &&el.dataset.attentionAuto===focusAttentionAction&&Boolean(el.closest('.detail-dock'))===focusDock)
      ?? (focusAction==='floor-attention'?app.querySelector('#floor-attention-title'):null);
    next?.focus({preventScroll:true});
  }
  if (focused?.matches('.detail-totals > summary') && previousTicket===newTicket) app.querySelector('.detail-totals > summary')?.focus({preventScroll:true});
  if (searchFocus) {
    const control = app.querySelector(`[name=${searchFocus.name}]`);
    control?.focus({preventScroll:true});
    if (searchFocus.start !== null) control?.setSelectionRange(searchFocus.start, searchFocus.end);
  }
}

function currentCastWorkspace() {
  return cloudState.store ? cloudState.state : getCastWorkspace(state,demoActor().id);
}

function castPayrollNoticeKey(model) {
  if (!model?.cast) return null;
  return `np-pos-preview.payroll-notice.v1:${JSON.stringify([cloudState.store?.id ?? 'demo',cloudState.user?.uid ?? 'demo-cast',model.cast.id])}`;
}

function ownPayrollNoticeKey(model) {
  if (!model?.person) return null;
  return `np-pos-preview.staff-payroll-notice.v1:${JSON.stringify([cloudState.store?.id ?? 'demo',cloudState.user?.uid ?? demoActor().id,model.person.id])}`;
}

function seenPayrollNotices(key) {
  if (!key) return new Set();
  let saved;
  try { saved = JSON.parse(localStorage.getItem(key)); } catch { /* Use the current session when storage is unavailable. */ }
  return new Set([...(Array.isArray(saved) ? saved : []),...(castNoticesSeen.get(key) ?? [])]);
}

function readPayrollNotice(key,month,statementId) {
  const seen = seenPayrollNotices(key);
  seen.add(month);
  castNoticesSeen.set(key,seen);
  try { localStorage.setItem(key,JSON.stringify([...seen])); } catch { /* The current session still remembers the notice. */ }
  render();
  const statement = document.getElementById(statementId);
  if (statement) {
    statement.open = true;
    statement.querySelector('summary').focus({preventScroll:true});
    statement.scrollIntoView({block:'nearest'});
  }
}

function cloudModel() {
  let hasLocalData = false;
  if (modal?.type === 'cloud') {
    try { hasLocalData = readSavedState() !== null; } catch { /* Storage can be disabled. */ }
  }
  const stores = cloudState.stores.map((store) => store.id === cloudState.store?.id ? cloudState.store : store);
  return {
    ...cloudState, stores, mode: cloudState.store ? 'cloud' : 'demo',
    castAccountChoices:cloudState.store?.role === 'admin' && cloudState.state ? state.cast.filter(({enabled})=>enabled!==false) : [],
    castAccounts:cloudState.store?.role === 'admin' && cloudState.state ? state.castAccounts ?? [] : [],
    staffPayrollPeople:cloudState.store?.role === 'admin' && cloudState.state ? getStaffLabor(state).people.filter(({enabled,role}) => enabled && staffPayrollMemberRoles.includes(role)) : [],
    staffPayrollLinks:cloudState.store?.role === 'admin' && cloudState.state ? state.staffPayroll?.links ?? [] : [],
    hasLocalData, providers: cloudConfig.providers, rolePolicy:state.rolePolicy,
    busy: cloudBusy, message: cloudMessage, actionError: cloudActionError || cloudState.error,
  };
}

function rememberStore(store) {
  try {
    if (store && cloudState.user) localStorage.setItem(cloudWorkspaceKey, JSON.stringify({ uid: cloudState.user.uid, id: store.id }));
    else localStorage.removeItem(cloudWorkspaceKey);
  } catch { /* The workspace selection can still be made for this session. */ }
  if (store && !cloudState.coldOffline) void cloud.saveOfflineSnapshot().catch(() => {});
}

function rememberedCloudStore() {
  try {
    const hint = JSON.parse(localStorage.getItem(cloudWorkspaceKey));
    return typeof hint?.uid === 'string' && typeof hint.id === 'string' ? hint : null;
  } catch { return null; }
}

function offlineRestartNotice() {
  if (navigator.onLine !== false || cloudState.store || !rememberedCloudStore()) return '';
  const message = offlineRestartError || (persistentDeviceLock.snapshot.enabled
    ? '通信が切断されています。端末PINで再開できる営業データを確認しています。'
    : 'クラウド店舗を再開するには接続が必要です。接続後に「この端末の画面ロック」を設定すると、次の通信断に備えられます。');
  return `<p class="notice" role="status"><span>${icon('info',17)}${escape(message)}</span></p>`;
}

function cloudUpdated(next) {
  const before = cloudState;
  cloudState = next;
  if (visibleDeviceLock) deviceLockChanged();
  if (next.store && demoPractice) {
    demoRole = demoPractice.role;
    demoPractice = null;
  }
  const contextChanged = before.store?.id !== next.store?.id || before.store?.role !== next.store?.role
    || before.store?.profileId !== next.store?.profileId;
  const scopeChanged=Boolean(before.liveScope)!==Boolean(next.liveScope);
  const accountChanged = before.user?.uid !== next.user?.uid || before.userVerified !== next.userVerified;
  if(accountChanged||contextChanged||scopeChanged||before.revision!==next.revision||next.status!=='synced'||next.pending){
    clearScopedCastPayroll();
    if(dialog.open&&modal?.type==='payroll-finalize'&&before.liveScope&&!committing)dialog.close();
  }

  if(dialog.open&&modal?.type==='role-members'&&(contextChanged||accountChanged||!canManageStoreMembers()))dialog.close();
  if(dialog.open&&modal?.scopedCustomer&&(!next.liveScope||contextChanged||accountChanged||next.coldOffline||next.restricted||!next.liveScope.commands.includes('saveCustomer')||!committing&&(next.status!=='synced'||next.revision!==modal.revision)))dialog.close();
  if(accountChanged&&before.user?.uid&&before.user.uid!==next.user?.uid){void clearProtectedDraftUser(before.user.uid).catch(()=>{});if(orderDraftStore.cloudProtected)orderDraftStore.deactivateProtectedCloud(next.user?.uid??'',[]);}
  if(accountChanged&&next.userVerified&&next.user?.uid)orderDraftStore.retainCloudUser(next.user.uid);
  else if(before.user?.uid&&next.user?.uid!==before.user.uid)orderDraftStore.retainCloudUser(next.user?.uid??null);
  if(next.store&&next.user?.uid&&contextChanged)orderDraftStore.discardCloudRole(next.user.uid,next.store.id,next.store.role,next.store.profileId??'');
  if((accountChanged||next.store&&!next.state)&&dialog.open&&modal?.type==='order')dialog.close();
  if(dialog.open&&modal?.type==='archive-tender-correct'&&(contextChanged||accountChanged||next.coldOffline||next.store&&(!next.liveScope||!next.state||next.restricted||!committing&&(next.status!=='synced'||next.pending||next.revision!==modal.revision))))dialog.close();
  if(dialog.open&&modal?.type==='active-records'&&(contextChanged||accountChanged||next.coldOffline||next.restricted||next.store&&(!next.state||next.status!=='synced'||next.pending||next.revision!==modal.revision)))dialog.close();
  if(dialog.open&&modal?.type==='archive-accounting'&&(contextChanged||accountChanged||next.coldOffline||next.store&&(!next.state||next.status!=='synced'||next.pending||before.revision!==next.revision)))dialog.close();
  if(dialog.open&&modal?.type==='archive-payroll-range'&&(contextChanged||accountChanged||next.coldOffline||!next.state&&next.store||next.store&&next.status!=='synced'))dialog.close();
  const ownPrintResult=committing&&modal?.type==='print-result'&&next.state&&next.store?.id===modal.storeId;
  if(dialog.open&&['business-data-view','archive-history','print-history','print-result','merchant-reconciliation','stock-ledger'].includes(modal?.type)&&(contextChanged||accountChanged||next.coldOffline||before.historyReadOnly!==next.historyReadOnly||next.store&&((!next.state&&!(['business-data-view','archive-history','stock-ledger'].includes(modal.type)&&next.historyReadOnly))||(next.status!=='synced'&&!ownPrintResult&&!(['business-data-view','archive-history','stock-ledger'].includes(modal.type)&&(next.historyReadOnly||next.liveScope)&&next.status==='conflict')))))dialog.close();
  if (next.store && next.state && next.store.role !== 'cast') state = next.state;
  else if (next.store && (contextChanged || (before.state && before.store?.role !== 'cast'))) state = createDemo('closed');
  else if (before.store && !next.store) state = loadState();
  if(scopeChanged){
    scopedReportPages={reports:0,cash:0,stock:0};
    if(next.liveScope&&!canOpenPage(page)){page='floor';history.replaceState(null,'','#floor');}
    if(dialog.open&&modal?.type!=='cloud'&&!committing)dialog.close();
    if(workspaceMenu.open)workspaceMenu.close();
  }
  if (!contextChanged && next.store && next.store.role !== 'admin'
      && JSON.stringify(before.state?.rolePolicy) !== JSON.stringify(next.state?.rolePolicy)) {
    if (!canOpenPage(page)) {
      page = defaultPage();
      history.replaceState(null,'',`#${page}`);
    }
    if (dialog.open && modal?.type !== 'cloud') dialog.close();
  }
  if(next.liveScope&&!canOpenPage(page)){page='floor';history.replaceState(null,'','#floor');}
  if (contextChanged) {
    scopedReportPages={reports:0,cash:0,stock:0};
    activeBarcodeScan?.close();
    stockSearch = ''; stockCategory = ''; stockBarcodeExact = false;stockLowOnly=false;stockHistoryId='';stockHistoryLimit=50;
    announcedAutoExtensions.clear();
    announcedVisitEnds.clear();
    visitAnchor=null;visitFeedback=null;
    customersQuery = '';
    bottleSearch=''; bottleLimits={};
    customerFilters = {};
    shiftDate = '';shiftMode='week';shiftSearch='';shiftRequestsOnly=false;shiftListPage=0;
    customerListPage=0;
    customerInsightView = {rank:'',page:0};
    if (!canOpenPage(page)) {
      page = defaultPage();
      history.replaceState(null,'',`#${page}`);
    }
    if (dialog.open && modal?.type !== 'cloud') dialog.close();
    pendingStorage = false;
    selected = null; mobileDetails = false; area = null; filter = 'all'; reportDate = ''; resetCommissionView();
    reportInterval = {mode:'day'}; resetCashView(); reportExportError = '';
    couponSearch='';couponFilter='all';
    analyticsRange = {}; payrollMonth = ''; payrollCastId = ''; payrollNameQueries = {}; staffPayrollMonth = ''; staffPayrollPersonKey = ''; scopedStaffPages={roster:0,attendance:0};
    laborRange = {};
    const view = next.store ? {view: 'list', area: null} : loadFloorView();
    floorView = view.view; planArea = view.area;
    if (before.store && !next.store && !before.coldOffline) rememberStore(null);
  }
  if (contextChanged || before.state !== next.state) syncFloorSelection();
  if(before.state?.day?.date!==next.state?.day?.date)scopedReportPages={reports:0,cash:0,stock:0};
  if ((contextChanged || accountChanged) && dialog.open && modal?.type === 'cloud') paintDialog();
  if(dialog.open&&modal?.type==='guest-orders'&&!committing&&before.state!==next.state){
    modal.revision=next.revision;paintDialog();
  }
  if (dialog.open && modal?.type === 'cloud-sync-review' && (before.pending !== next.pending || before.conflict !== next.conflict)) paintDialog();
  if(dialog.open&&modal?.type==='cloud'&&!cloudBusy&&(before.mfaChallenge!==next.mfaChallenge||before.mfaEnrollment!==next.mfaEnrollment||before.mfaRequirement!==next.mfaRequirement))paintDialog();
  if (accountChanged && dialog.open && modal?.type === 'cloud-groups' && !modal.demo) dialog.close();
  if (scopeChanged || contextChanged || before.state !== next.state || before.status !== next.status
    || before.pending !== next.pending || before.scopedOfflineReady!==next.scopedOfflineReady || before.mfaRequirement!==next.mfaRequirement || accountChanged) {
    // The order or checkout dialog is still active. Its completion paints the
    // floor once with the saved receipt. Authorization and recovery changes
    // must still replace the workspace immediately.
    const sameVisit=visitCommitRender&&dialog.open&&modal===visitCommitRender.modal&&page==='floor';
    if(sameVisit&&!scopeChanged&&!contextChanged&&!accountChanged&&next.state&&next.status==='synced'&&
      !next.restricted&&before.mfaRequirement===next.mfaRequirement&&!isDeviceLocked())visitCommitRender.pending=true;
    else render({preserveFocus:true});
  }
  if (before.status === 'offline' && next.status === 'ready' && !next.store && next.stores.length > 0) void restoreCloud();
}

function canManageStoreMembers() {
  return currentRole()==='admin'&&(!cloudState.store||cloudState.userVerified&&!cloudState.coldOffline
    &&!cloudState.restricted&&cloudState.status!=='offline');
}

function activeRoleMembers(active) {
  return active?.type==='role-members'&&modal===active&&dialog.open&&canManageStoreMembers()
    &&active.storeId===cloudState.store?.id&&active.uid===cloudState.user?.uid;
}

function roleMemberModel(active) {
  const cloud=cloudModel(),demo=!cloudState.store;
  return {...cloud,...active.roster,demo,
    rolePolicy:demo?state.rolePolicy:cloudState.state?.rolePolicy,
    user:demo?{uid:demoMemberOwner}:cloudState.user,
    failed:active.failed,message:active.message,loading:active.loading,busy:active.busy};
}

async function loadRoleMembers(active) {
  if(!activeRoleMembers(active)||active.loading)return;
  active.loading=true;active.failed='';
  paintDialog();
  try{
    const roster=cloudState.store?await cloud.listMembers():demoStoreMembers.listMembers();
    if(activeRoleMembers(active))active.roster=roster;
  }catch(error){active.failed=error.message;}
  finally{
    active.loading=false;
    if(activeRoleMembers(active))paintDialog();
  }
}

function openRoleMembers({query='',role='',openOptions}={}) {
  if(!permittedAction('role-policy'))return;
  openDialog('role-members',{uid:cloudState.user?.uid,mode:'list',query,role,openOptions});
  void loadRoleMembers(modal);
}

function updateRoleMemberSearch(event) {
  const active=modal,control=event.target;
  if(!activeRoleMembers(active)||active.mode!=='list'||event.isComposing)return false;
  const {name,value}=control;
  if(name!=='roleMemberSearch'&&name!=='roleMemberFilter')return false;
  if(name==='roleMemberSearch')active.query=value.slice(0,100);
  else active.role=value;
  const range=name==='roleMemberSearch'?[control.selectionStart,control.selectionEnd]:null;
  const scroll=dialog.querySelector('.modal-body').scrollTop;
  saveRoleMemberOptions(active);paintDialog();
  const replacement=dialog.querySelector(`[name=${name}]`);
  replacement?.focus({preventScroll:true});
  if(range?.[0]!=null)replacement?.setSelectionRange(...range);
  dialog.querySelector('.modal-body').scrollTop=scroll;
  return true;
}

function saveRoleMemberOptions(active) {
  active.openOptions=new Set([...dialog.querySelectorAll('[data-work-options][open]')].map(row=>row.dataset.workOptions));
}

function showRoleMemberList(active) {
  active.mode='list';active.member=null;active.failed='';active.email='';active.roleChoice='';
  paintDialog();
}

async function mutateRoleMembers(active,mode,{email,choice,linkId}={}) {
  if(!activeRoleMembers(active)||active.busy||active.loading)return;
  const model=roleMemberModel(active),uid=active.member?.uid;
  const target=model.members?.find(row=>row.uid===uid);
  if(['change','stop','link'].includes(mode)
    &&(!canEditStoreMember(target,model.user?.uid)||mode!=='stop'&&target.source==='group'))return;
  if(mode==='restore'&&(!model.canRestore||!model.blocks?.some(row=>row.uid===uid&&row.groupRole)))return;
  if(mode==='cancel-invite'&&!model.invites?.some(row=>row.id===active.inviteId))return;
  if(!Object.hasOwn({invite:true,change:true,stop:true,restore:true,'cancel-invite':true,link:true},mode))return;
  active.busy=true;active.failed='';active.message='';
  if(mode==='invite'||mode==='change'){active.email=email;active.roleChoice=choice;}
  paintDialog();
  const client=model.demo?demoStoreMembers:cloud;
  let message='';
  try{
    if(mode==='invite'){
      await client.inviteMember(...(model.demo?[state,email,choice]:[email,choice]));
      message='招待を登録しました。';
    }else if(mode==='change'){
      await client.updateMember(...(model.demo?[state,uid,choice]:[uid,choice]));
      message='役職を変更しました。';
    }else if(mode==='stop'){
      await client.removeMember(uid);message='この店舗へのアクセスを停止しました。';
    }else if(mode==='restore'){
      await client.restoreGroupMember(uid);message='グループ経由のアクセスを再開しました。';
    }else if(mode==='cancel-invite'){
      await client.cancelInvite(active.inviteId);message='招待を取り消しました。';
    }else if(mode==='link'&&!model.demo){
      const type=target.role==='cast'?'bindCastAccount':'bindStaffPayrollAccount';
      const field=target.role==='cast'?'castId':'personId';
      const result=await cloud.submit({type,memberUid:uid,[field]:linkId||null});
      message=result.queued?'ひもづけの保存結果を確認しています。':'ひもづけを保存しました。';
    }
  }catch(error){active.failed=error.message;}
  finally{active.busy=false;}
  if(!activeRoleMembers(active))return;
  if(message){
    active.message=message;
    showRoleMemberList(active);
    await loadRoleMembers(active);
  }else paintDialog();
}

async function restoreCloud() {
  const hint = rememberedCloudStore();
  if (!hint) return;
  if (navigator.onLine === false) {
    if (!offlineVerifiedUid && persistentDeviceLock.snapshot.uid === hint.uid) persistentDeviceLock.lock();
    if (isDeviceLocked() || cloudState.store || restoringOffline || hint.uid !== offlineVerifiedUid) return;
    restoringOffline = cloud.restoreOfflineStore({uid:hint.uid,storeId:hint.id});
    try { await restoringOffline; }
    catch (error) {
      offlineRestartError = error.message || 'この端末に保存した営業データを開けません。通信が戻ってから店舗を開いてください。';
      render();
    } finally { restoringOffline = undefined; }
    return;
  }
  if (isDeviceLocked()) { await cloud.start(); return; }
  if (cloudState.coldOffline) return;
  await cloud.start();
  if (isDeviceLocked()) return;
  if (hint.uid === cloudState.user?.uid && cloudState.stores.some(({id}) => id === hint.id)) {
    await cloud.enterStore(hint.id).catch(() => {});
  }
}

function initialCloudState() {
  const fresh = createDemo('closed');
  fresh.cast = [];
  fresh.stock = fresh.stock.map((item) => ({...item, quantity: 0, value: 0}));
  return fresh;
}

async function migrateBrowserData() {
  const active = modal;
  if (cloudBusy || active.storeId !== cloudState.store?.id) return;
  const submit = dialog.querySelector('#submit-dialog');
  submit.disabled = true;
  cloudBusy = true;
  try {
    const result = await cloud.migrate(active.snapshot);
    if (modal !== active) return;
    dialog.close();
    toast(result.queued ? '保存結果を確認しています。同期状況をご覧ください。'
      : active.initialize ? '営業データを準備しました。' : 'このブラウザーのデータを移行しました。');
  } catch (error) {
    if (modal === active) showError(error.message);
  } finally {
    cloudBusy = false;
    if (submit.isConnected) submit.disabled = false;
  }
}

async function storeGroupAction(action, target) {
  if (action === 'cloud-groups' || action === 'cloud-groups-demo') {
    const demo = action === 'cloud-groups-demo' || !cloudState.userVerified;
    const service = demo ? createStoreGroupDemo() : cloud;
    openDialog('cloud-groups', {demo, service, loading:true, uid:cloudState.user?.uid});
    const active = modal;
    try { active.model = await service.listStoreGroups(); }
    catch (error) { active.error = error.message; }
    if (modal === active && dialog.open && (demo || cloudState.user?.uid === active.uid)) {
      active.loading = false;
      paintDialog();
    }
    return;
  }
  const active = modal;
  if (active?.type !== 'cloud-groups' || active.loading || (!active.demo && cloudState.user?.uid !== active.uid)) return;
  const { service } = active;
  const values = new FormData(dialog.querySelector('#dialog-form'));
  const value = (name) => String(values.get(name) ?? '').trim();
  const group = active.model.groups.find(({id}) => id === active.selectedGroupId) ?? active.model.groups[0];
  const groupId = group?.id;
  const id = target.dataset.id;
  const memberRole = target.closest('.np-cloud-person')?.querySelector('[data-group-member-role]')?.value;
  cloudBusy = true;
  target.disabled = true;
  dialog.setAttribute('aria-busy','true');
  try {
    switch (action) {
      case 'cloud-group-create':
        active.selectedGroupId = (await service.createStoreGroup(value('group-create-name'))).group.id;
        break;
      case 'cloud-group-rename':
        await service.renameStoreGroup(groupId,value('group-name'));
        break;
      case 'cloud-group-store-add':
        if (!value('group-store')) throw new Error('追加する店舗を選択してください。');
        await service.setGroupStore(groupId,value('group-store'),true);
        break;
      case 'cloud-group-store-remove':
        if (!window.confirm('この店舗のグループ経由のアクセスを解除しますか？')) return;
        await service.setGroupStore(groupId,id,false);
        break;
      case 'cloud-group-invite':
        await service.inviteGroupMember(groupId,value('group-email'),value('group-role'));
        break;
      case 'cloud-group-member-save':
        await service.changeGroupMember(groupId,id,memberRole);
        break;
      case 'cloud-group-member-remove':
        if (!window.confirm('このメンバーのグループ経由のアクセスを解除しますか？')) return;
        await service.changeGroupMember(groupId,id);
        break;
      case 'cloud-group-invite-remove':
        await service.revokeGroupInvite(groupId,id);
        break;
      case 'cloud-group-demo-accept':
        if (!active.demo) return;
        service.acceptDemoInvite(groupId,id);
        break;
      case 'cloud-group-demo-preview':
      case 'cloud-group-demo-return':
        if (!active.demo) return;
        active.preview = action === 'cloud-group-demo-preview';
        service.preview(groupId,active.preview ? id : null);
        break;
      default: return;
    }
    active.model = await service.listStoreGroups();
    if (modal === active && dialog.open) {
      paintDialog();
      toast(active.preview ? 'グループ所属メンバーの表示です。' : 'グループの表示を更新しました。');
    }
  } catch (error) {
    if (modal === active && dialog.open) showError(error.message);
  } finally {
    cloudBusy = false;
    if (target.isConnected) target.disabled = false;
    dialog.removeAttribute('aria-busy');
  }
}

async function cloudAction(action, target) {
  if (cloudBusy) return;
  if (action.startsWith('cloud-group')) {
    await storeGroupAction(action,target);
    return;
  }
  if (action === 'cloud-overview'||action==='cloud-overview-compare') {
    if (!cloudState.userVerified || !cloudState.stores.some(({role})=>role==='admin')) return;
    const month=action==='cloud-overview-compare'?dialog.querySelector('[name=overviewMonth]')?.value:undefined;
    if(action==='cloud-overview-compare'&&!isProfitMonth(month)){showError('比較する営業月を指定してください。');return;}
    openDialog('cloud-overview',{loading:true,month});
    const active = modal;
    const uid = cloudState.user?.uid;
    try { active.overview = await cloud.storeOverview(month); }
    catch (error) { active.error = error.message; }
    if (modal === active && cloudState.user?.uid === uid && dialog.open) {
      active.loading = false;
      paintDialog();
    }
    return;
  }
  const id = target.dataset.id;
  if (action === 'cloud-migrate' || action === 'cloud-initialize') {
    if (cloudState.store?.role !== 'admin' || cloudState.store.hasState) return;
    const initialize = action === 'cloud-initialize';
    const snapshot = initialize ? initialCloudState() : loadLocalData();
    if (!snapshot) { showError('移行できるデータが見つかりません。'); return; }
    openDialog('cloud-migration', { snapshot, initialize });
    return;
  }

  if (action === 'cloud-open') {
    cloudMessage = ''; cloudActionError = '';
    cloudBusy = true;
    openDialog('cloud');
  }
  const active = modal;
  const values = new FormData(dialog.querySelector('#dialog-form') ?? undefined);
  const value = (key) => String(values.get(key) ?? '').trim();
  const email = value('cloud-email');
  const password = String(values.get('cloud-password') ?? '');
  cloudBusy = true;
  cloudMessage = ''; cloudActionError = '';
  try {
    switch (action) {
      case 'cloud-open':
        await cloud.start();
        if (cloudState.userVerified && !cloudState.store) await cloud.listStores();
        break;
      case 'cloud-google':
        await cloud.signInGoogle();
        break;
      case 'cloud-email-sign-in':
        await cloud.signInEmail(email, password);
        break;
      case 'cloud-mfa-resolve':
        await cloud.resolveMfaSignIn({factorId:value('cloud-mfa-factor'),code:value('cloud-mfa-code')});
        break;
      case 'cloud-mfa-stepup-email':
      case 'cloud-mfa-stepup-google':
        await cloud.beginMfaStepUp({method:action.endsWith('google')?'google':'email',password:String(values.get('cloud-mfa-stepup-password')??'')});break;
      case 'cloud-mfa-stepup-resolve':
        await cloud.resolveMfaStepUp({factorId:value('cloud-mfa-factor'),code:value('cloud-mfa-code')});
        cloudMessage='二段階本人確認が完了しました。元の操作内容を再確認してから実行してください。';break;
      case 'cloud-mfa-cancel':
        cloud.cancelMfa();break;
      case 'cloud-mfa-enroll-email':
      case 'cloud-mfa-enroll-google':
        await cloud.beginMfaEnrollment({method:action.endsWith('google')?'google':'email',password:String(values.get('cloud-mfa-password')??'')});break;
      case 'cloud-mfa-enroll-confirm':
        await cloud.completeMfaEnrollment(value('cloud-mfa-enroll-code'));cloudMessage='認証アプリを登録しました。次回のサインインでは確認コードが必要です。';break;
      case 'cloud-email-register':
        await cloud.registerEmail(email, password);
        cloudMessage = '確認メールを送信しました。メールのリンクを開き、ここで更新を押してください。';
        break;
      case 'cloud-email-reset':
        await cloud.resetPassword(email);
        cloudMessage = '再設定メールを送信しました。受信ボックスを確認してください。';
        break;
      case 'cloud-email-verify':
        await cloud.sendVerification();
        cloudMessage = '確認メールを再送しました。';
        break;
      case 'cloud-refresh':
        await cloud.refreshAuth();
        break;
      case 'cloud-select-store':
      case 'cloud-create-store': {
        const storeId = action === 'cloud-create-store' ? (await cloud.createStore(value('cloud-store-name'))).id : id;
        if (active?.type === 'cloud-groups') await cloud.listStores();
        await cloud.enterStore(storeId);
        rememberStore(cloudState.store);
        if (active?.type === 'cloud-groups' && !cloudState.store?.hasState) openDialog('cloud');
        if (cloudState.store?.hasState && dialog.open && modal === active) dialog.close();
        break;
      }
      case 'cloud-sign-out': {
        const uid=cloudState.user?.uid;await cloud.signOut();
        await clearProtectedDraftUser(uid).catch(()=>{});orderDraftStore.deactivateProtectedCloud('',[]);
        orderDraftStore.clearMode('cloud');
        rememberStore(null);
        if (dialog.open && modal === active) dialog.close();
        break;
      }
      case 'cloud-demo':
        await cloud.leaveStore();
        rememberStore(null);
        if (dialog.open && modal === active) dialog.close();
        break;
      case 'cloud-sync-retry':
        await cloud.retrySync();
        break;
      case 'cloud-sync-review':
        openDialog(action);
        break;
      case 'cloud-sync-discard':
        if (cloudState.conflict && window.confirm(`${cloudState.pending}件の送信待ちを取り消し、最新の営業データを読み込みますか？`)) {
          await cloud.clearQueue();
          await cloud.retrySync();
        }
        break;
    }
  } catch (error) {
    if (dialog.open && modal === active && ['cloud-overview','cloud-groups','cloud-sync-review'].includes(active?.type)) showError(error.message);
    else if (dialog.open && modal === active) cloudActionError = error.message;
    else toast(error.message);
  } finally {
    cloudBusy = false;
    if (dialog.open && modal === active && modal?.type === 'cloud') {
      paintDialog();
      const emailInput = dialog.querySelector('[name=cloud-email]');
      if (emailInput && email) emailInput.value = email;
    }
    render({preserveFocus: true});
  }
}

function toast(message, {error = false,pending = false} = {}) {
  if (isDeviceLocked()) return;
  const item = document.createElement('div');
  item.className = error ? 'toast toast-error' : pending?'toast toast-pending':'toast';
  // Repeated identical successful actions refresh one notification instead of
  // stacking duplicate screen-reader announcements and obstructing the UI.
  for(const previous of notifications.querySelectorAll('.toast'))if(previous.className===item.className&&previous.querySelector('span')?.textContent===String(message))previous.remove();
  item.innerHTML = `${icon(error?'alert':pending?'clock':'check',17)}<span>${escape(message)}</span>`;
  notifications.append(item);
  setTimeout(()=>item.remove(), 4300);
}

async function handleLineSettings(action,target) {
  if (action === 'line-notifications') {
    const demo = !cloudState.store;
    openDialog('line-notifications',{demo,loading:!demo,model:demo ? demoLineSettings : null,
      ...(!demo && {webhookUrl:new URL('/api/line/webhook',cloudConfig.apiBase).toString()})});
    if (demo) return;
  }
  const active = modal;
  if (active?.type !== 'line-notifications' || active.busy || currentRole() !== 'admin') return;
  const save = action === 'line-notifications-save';
  const test = action === 'line-notifications-test';
  const input = save ? readLineSettings(target) : null;
  active.busy = true;
  try {
    if (active.demo) {
      if (save) {
        demoLineSettings = {...demoLineSettings,...input};
      } else if (demoLineSettings.enabled && (test || action === 'line-notifications-preview')) {
        const kind = test ? 'test' : target.dataset.id;
        if (!(test || kind === 'extension' && demoLineSettings.extension || kind === 'low-stock' && demoLineSettings.lowStock)) return;
        const history = [{kind,status:'demo',createdAt:Date.now()},...demoLineSettings.history].slice(0,8);
        demoLineSettings = {...demoLineSettings,history};
      }
      active.model = demoLineSettings;
    } else if (action === 'line-notifications-pair-start') {
      active.pairing = await cloud.beginLinePairing();
    } else if (action === 'line-notifications-pair-copy') {
      if (active.pairing?.sendText) await navigator.clipboard.writeText(active.pairing.sendText);
      if (modal === active && dialog.open) toast('LINEに送るメッセージをコピーしました。');
    } else if (action === 'line-notifications-pair-check') {
      const {pairing} = await cloud.linePairing();
      active.pairing = pairing && {...(active.pairing?.id === pairing.id && active.pairing),...pairing};
      if (modal === active && dialog.open && !pairing?.label) toast(pairing ? 'LINEからの接続メッセージを待っています。' : '接続コードを発行してください。');
    } else if (action === 'line-notifications-pair-confirm') {
      const {id,label} = active.pairing ?? {};
      active.model = await cloud.confirmLinePairing({id,label});
      active.pairing = null;
      if (modal === active && dialog.open) toast('送信先を登録しました。通知を使う場合は有効にして保存してください。');
    } else {
      active.model = save ? await cloud.saveLineSettings(input) : test ? await cloud.queueLineTest() : await cloud.lineSettings();
    }
    active.failed = '';
    if (modal === active && dialog.open) {
      if (save) toast('LINE通知の設定を保存しました。');
      if (test) toast(active.demo ? 'テスト通知をデモで確認しました。' : 'テスト通知を送信待ちに追加しました。');
    }
  } catch (error) {
    if (modal === active && dialog.open) {
      if (active.loading || !active.model) active.failed = error.message;
      else { showError(error.message); return; }
    }
  } finally {
    active.busy = false;
    active.loading = false;
  }
  if (modal === active && dialog.open) paintDialog();
}

async function scanStockBarcode(action) {
  if (activeBarcodeScan) return;
  const register = action === 'stock-barcode-register';
  const field = register ? dialog.querySelector('[name=store-barcode]') : app.querySelector('[name=stockSearch]');
  if (!field || (register ? !modal?.editor || currentRole() !== 'admin' : page !== 'stock' || !canOpenPage('stock'))) return;
  const storeId = cloudState.store?.id;
  const scan = openBarcodeScanner();
  activeBarcodeScan = scan;
  try {
    const value = await scan.result;
    if (!value || storeId !== cloudState.store?.id) return;
    if (register) {
      if (field.isConnected && dialog.open && currentRole() === 'admin') {
        field.value = value;
        field.focus({preventScroll:true});
      }
    } else if (page === 'stock' && canOpenPage('stock')) {
      stockSearch = value;
      stockBarcodeExact = true;
      stockCategory = '';
      stockLowOnly = false;
      scopedReportPages.stock = 0;
      if (state.stock.some(({barcode,hidden}) => hidden && barcode?.toLowerCase() === value.toLowerCase())) showHiddenStock = true;
      render();
      app.querySelector('[name=stockSearch]')?.focus({preventScroll:true});
    }
  } finally {
    if (activeBarcodeScan === scan) activeBarcodeScan = undefined;
  }
}

function visibleOperationMessage(message) {
  return /売掛|与信/.test(message) ? 'この操作を完了できません。最新の会計記録を開き直してください。' : message;
}

function showError(message) {
  const box = dialog.querySelector('.modal-body > .form-error');
  if (!box) return;
  box.textContent = visibleOperationMessage(message);
  box.hidden = false;
  box.scrollIntoView({ block: 'nearest' });
}

async function commit(command, message, after, {fromWorkspace = null} = {}) {
  if (committing || isDeviceLocked()) return;
  committing = true;
  const activeModal = modal;
  const storeId = cloudState.store?.id;
  if(storeId&&activeModal?.visitReturn&&page==='floor'&&['order','settle'].includes(command.type))visitCommitRender={modal:activeModal,pending:false};
  const revision = fromWorkspace ? cloudState.revision : activeModal?.revision;
  const workspaceDate = state.day.date;
  const role = currentRole();
  const profileId = currentProfileId();
  const staysActive = () => !isDeviceLocked() && (fromWorkspace
    ? !dialog.open && page === fromWorkspace && cloudState.store?.id === storeId
      && currentRole() === role && currentProfileId() === profileId && state.day.date === workspaceDate
    : dialog.open && modal === activeModal);
  const submit = fromWorkspace ? null : dialog.querySelector('#submit-dialog');
  if (submit) submit.disabled = true;
  if(activeModal?.type==='order')updateOrderDraftBanner();
  const finish = (next, queued = false) => {
    if(command.type==='order'&&activeModal?.type==='order'&&!(queued&&activeModal.orderDraftProtected))finishOrderDraft(activeModal);
    if (!staysActive()) return;
    let result;
    if (!fromWorkspace) {
      if (!queued) after?.(next);
      if(command.type==='open'||command.type==='close'){visitAnchor=null;visitFeedback=null;}
      result=visitResultFor(command,next,activeModal,queued);
      if(activeModal)activeModal.visitResult=result;
      dialog.close();
    }
    if (!queued && demoPractice) mobileDetails = false;
    if(visitCommitRender)visitCommitRender.pending=false;
    render();
    if (fromWorkspace && !queued) after?.(next);
    const tablePrefix=result?`${tableName(result.tableId)} · `:'';
    if (queued) toast(tablePrefix+(cloudState.pendingVolatile?'送信待ちです。同期待ちの間はこの画面を開いてください。'
      :'送信待ちを端末に保存しました。接続が回復すると同期します。'),{pending:true});
    else if(result)toast(tablePrefix+result.message);
    else if(message)toast(message);
    return queued ? null : next;
  };
  try {
    if (storeId) {
      if (!fromWorkspace && activeModal.storeId !== storeId) throw new Error('店舗を開き直してから操作してください。');
      const onEnqueued=command.type==='order'&&activeModal?.type==='order'?operationId=>markOrderDraftQueued(activeModal,operationId):undefined;
      if(onEnqueued)await protectOrderSubmission(activeModal);
      const result = await cloud.submit(command,revision,onEnqueued?{onEnqueued,operationId:activeModal.orderDraftOperationId}:undefined);
      return finish(result.state ?? state,result.queued);
    }
    const update = () => {
      if (!staysActive()) return;
      let latest;
      try { latest = readSavedState(); } catch { /* Storage can be disabled. */ }
      const freshImport = command.type === 'importStoreConfiguration' && activeModal?.fresh;
      if (activeModal?.autoExtended) throw new Error('自動延長が反映されました。画面を開き直してご確認ください。');
      if (activeModal?.stale || (latest && (freshImport || latest !== JSON.stringify(state)))) {
        if (fromWorkspace) {
          state = loadState();
          syncFloorSelection();
          render();
          throw new Error('別のタブで伝票が更新されました。最新の表示を確認してください。');
        }
        activeModal.stale = true;
        pendingStorage = true;
        throw new Error('別のタブでデータが更新されました。画面を閉じ、最新状態を確認してください。');
      }
      const now = Date.now();
      const source = storeImportTarget(command.configuration,freshImport);
      const reconciled = role === 'cast' ? source : applyDueLocalExtensions(source,now);
      if (reconciled !== source) {
        saveState(reconciled);
        if (activeModal) activeModal.autoExtended = true;
        render();
        throw new Error(fromWorkspace ? '自動延長が反映されました。最新の伝票をご確認ください。'
          : '自動延長が反映されました。画面を開き直してご確認ください。');
      }
      const next = apply(source,command,now,demoActor());
      saveState(next);
      const result = finish(next);
      if (!saveAvailable) toast('ブラウザーの設定により操作内容を保存できません。');
      return result;
    };
    if (!demoPractice && navigator.locks?.request) return await navigator.locks.request(storageKey,update);
    return update();
  } catch (error) {
    if(command.type==='order'&&activeModal?.type==='order')await recoverOrderDraftAfterFailure(activeModal,error);
    if (staysActive()) {
      if (fromWorkspace) toast(error.message,{error:true});
      else showError(error.message);
    }
  } finally {
    committing = false;
    const repaint=visitCommitRender?.pending;
    visitCommitRender=undefined;
    if(repaint)render({preserveFocus:true});
    if (submit?.isConnected) {
      if (['settled-ticket-payment','archive-tender-correct'].includes(modal?.type)) refreshPaymentCorrection();
      else if(activeModal?.type==='settle')updatePaymentNote();
      else if (hasTicketCustomerEditor()) syncTicketCustomerSubmit();
      else if(activeModal?.type==='order')updateOrderDraftBanner();
      else submit.disabled = false;
    }
  }
}

async function commitReceiptCorrection(command, message) {
  const {returnToReceipt} = modal;
  const next = await commit(command,message);
  if (!next || !returnToReceipt || dialog.open) return;
  const entry = findSettledCustomerTicket(next,command.ticketId);
  if (entry) openDialog('history-receipt',{receipt:entry.ticket,date:entry.date});
}

async function commitCastRotation(command) {
  const workspace=page;
  const direct=!dialog.open;
  const returnToTicket=modal?.type==='rotation-ticket'||modal?.rotationReturnToTicket;
  const messages={enqueue:'待機に追加しました。',start:'接客開始を記録しました。',swap:'交代を記録しました。',
    finish:'接客終了を記録しました。',correct:'割当を訂正しました。',remove:'待機を取り消しました。',next:'待機の順番を変更しました。'};
  const next = await commit({type:'changeCastRotation',...command},messages[command.mode],undefined,direct?{fromWorkspace:'rotation'}:undefined);
  if (next && returnToTicket && !dialog.open && page === workspace && permittedAction('rotation-ticket')
    && next.tickets.some(({id,status}) => id === command.ticketId && status === 'open')) {
    openDialog('rotation-ticket',{ticketId:command.ticketId});
  }
}

function applyDueLocalExtensions(source, now) {
  const deadline = getNextAutoExtensionAt(source);
  return deadline != null && deadline <= now ? apply(source,{type:'syncAutoExtensions'},now,demoActor()) : source;
}

async function syncDueLocalExtensions(now) {
  const deadline = getNextAutoExtensionAt(state);
  if (isDeviceLocked() || cloudState.store || syncingLocalExtensions || committing || deadline == null || deadline > now) return;
  syncingLocalExtensions = true;
  const update = () => {
    if (isDeviceLocked() || cloudState.store || committing) return;
    const source = loadLocalData() ?? state;
    const next = applyDueLocalExtensions(source,Date.now());
    if (next === source) return;
    saveState(next);
    if (dialog.open && modal) {
      modal.autoExtended = true;
      showError('自動延長が反映されました。画面を開き直してご確認ください。');
    }
    render({preserveFocus:true});
  };
  try {
    if (!demoPractice && navigator.locks?.request) await navigator.locks.request(storageKey,update);
    else update();
  } finally {
    syncingLocalExtensions = false;
  }
}

function freshLayoutTarget() {
  if (cloudState.store) return false;
  try { return saveAvailable && readSavedState() === null; }
  catch { return false; }
}

function storeImportTarget(configuration, fresh) {
  if (!fresh) return state;
  const target = createDemo('closed');
  if (configuration.settings?.stock) {
    const importedIds = new Set(configuration.settings.stock.map(({ id }) => id));
    target.stock = target.stock.filter(({ id }) => importedIds.has(id));
  }
  return target;
}

function checkStockDeletion(id, menu) {
  return stockDeletionBlocker(state, id, menu);
}

function checkCatalogDeletion(kind, id, menu) {
  return catalogDeletionBlocker(state, kind, id, menu);
}

function downloadFile(filename, data, type) {
  if (isDeviceLocked()) return;
  const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], {type}));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url),30_000);
}

function exportStoreFile() {
  const text = `${JSON.stringify(exportStoreConfiguration(state),null,2)}\n`;
  downloadFile(`np-pos-settings-${operationBusinessDate(state)}.json`,text,'application/json');
  toast('店舗設定と卓レイアウトを書き出しました。');
}

async function exportDemoBackup(active) {
  if (currentRole() !== 'admin' || cloudState.store || demoPractice || active.loading) return;
  const source = state;
  active.loading = true;
  paintDialog();
  try {
    const {writeDemoBackup} = await import('./demo-backup.mjs');
    const text = await writeDemoBackup(source);
    if (modal !== active || !dialog.open) return;
    downloadFile(`np-pos-demo-backup-${source.day.date}.json`,text,'application/json');
    toast('デモデータをバックアップしました。');
  } catch (error) {
    if (modal === active && dialog.open) active.error = error.message;
  } finally {
    active.loading = false;
    if (modal === active && dialog.open) paintDialog();
  }
}

async function selectDemoBackup(file) {
  const active = modal;
  if (!file || active?.type !== 'demo-backup' || cloudState.store || active.loading) return;
  Object.assign(active,{loading:true,error:'',backup:null,fileName:file.name});
  paintDialog();
  try {
    const {demoBackupMaxBytes,readDemoBackup} = await import('./demo-backup.mjs');
    if (file.size > demoBackupMaxBytes) throw new Error('この端末に保存できる範囲のバックアップを選んでください。');
    active.backup = await readDemoBackup(await file.text());
  } catch (error) {
    active.error = error.message;
  } finally {
    active.loading = false;
    if (modal === active && dialog.open) paintDialog();
  }
}

async function restoreDemoBackup(active) {
  if (!active.backup || active.loading || currentRole() !== 'admin' || cloudState.store || demoPractice) return;
  const submit = dialog.querySelector('#submit-dialog');
  if (submit) submit.disabled = true;
  const replace = () => {
    if (modal !== active || !dialog.open || cloudState.store || demoPractice) return;
    if (readSavedState() !== active.localAtOpen) throw new Error('別の画面でデモデータが更新されました。開き直してから復元してください。');
    const next = active.backup.snapshot;
    try { localStorage.setItem(storageKey,JSON.stringify(next)); }
    catch { throw new Error('端末の保存領域に空きがあるか確認してください。'); }
    saveAvailable = true;
    orderDraftStore.clearMode('demo');
    state = next;
    selected = null;
    mobileDetails = false;
    reportDate = '';
    reportInterval = {mode:'day'};
    resetCashView();
    pendingStorage = false;
    dialog.close();
    syncFloorSelection();
    go(page==='settings'?'settings':'floor');
    toast('このブラウザーのデモデータを復元しました。');
  };
  try {
    if (navigator.locks?.request) await navigator.locks.request(storageKey,replace);
    else replace();
  } catch (error) {
    if (modal === active && dialog.open) showError(error.message);
  } finally {
    if (submit?.isConnected) submit.disabled = false;
  }
}

function currentReportInterval() {
  const month = state.day.date.slice(0,7);
  return {date:reportDate,month,start:`${month}-01`,end:state.day.date,...reportInterval};
}

async function exportReport(kind) {
  if (page !== 'reports' || !canOpenPage('reports') || !['report','register','xlsx','daily','tickets','expenses','custom-daily','custom-tickets','print'].includes(kind)) return;
  const period = getReportPeriod(state,currentReportInterval());
  if (!period.valid || !period.days.length) return;
  if (kind === 'register' && !period.days.some(({closed}) => closed)) return;
  const storeName = cloudState.store?.name ?? '銀座店';
  if (kind === 'print') {
    printWorkspace(renderDailyReportPrint(state,period,{yen,escape,icon,quote,storeName}));
    return;
  }
  const suffix = period.start === period.end ? period.start : `${period.start}_${period.end}`;
  let csv;
  let encoding = 'utf-8';
  try {
    if(kind==='xlsx'){const storeId=cloudState.store?.id,role=currentRole(),uid=cloudState.user?.uid;const {buildReportWorkbook,workbookMime}=await import('./report-workbook.mjs');const workbook=await buildReportWorkbook(period,storeName);if(isDeviceLocked()||cloudState.store?.id!==storeId||currentRole()!==role||cloudState.user?.uid!==uid||!canOpenPage('reports'))return;downloadFile(`np-pos-daily-report-${suffix}.xlsx`,workbook,workbookMime);toast('Excelを書き出しました。');return;}
    if (kind === 'expenses') {
      const expenses = getFreeeExpenses(period);
      if (expenses.length) openDialog('freee-expenses',{expenses,interval:currentReportInterval(),suffix});
      return;
    }
    if (kind.startsWith('custom-')) ({data:csv,encoding} = buildCustomAccountingCsv(state,period,kind.slice(7),storeName));
    else if (kind === 'register') csv = buildRegisterCloseCsv(period,storeName);
    else csv = kind === 'report' ? buildDailyReportCsv(period,storeName)
      : buildFreeeCsv(period,{mode:kind,storeName,storeId:cloudState.store?.id}).csv;
  } catch (error) {
    reportExportError = error.message;
    render({preserveFocus:true});
    app.querySelector('[data-report-export-error]')?.focus({preventScroll:true});
    return;
  }
  if (reportExportError) {
    reportExportError = '';
    render({preserveFocus:true});
  }
  const prefix = {report:'daily-report',register:'register-close'}[kind] ?? (kind.startsWith('custom-') ? kind : `freee-${kind}`);
  downloadFile(`np-pos-${prefix}-${suffix}.csv`,csv,`text/csv;charset=${encoding}`);
  toast('CSVを書き出しました。');
}

async function readStoreFile(input) {
  const file = input.files[0];
  if (modal?.type !== 'layout-transfer' || !file) return;
  const activeModal = modal;
  const request = Symbol('layout file');
  Object.assign(activeModal, { request, fileName: file.name, configuration: null, error: '', loading: true });
  paintDialog(input);
  try {
    const text = await file.text().catch(() => { throw new Error('ファイルを開けませんでした。もう一度選んでください。'); });
    if (modal !== activeModal || request !== activeModal.request || !dialog.open) return;
    const configuration = parseStoreConfiguration(text);
    apply(storeImportTarget(configuration, activeModal.fresh), { type: 'importStoreConfiguration', configuration });
    activeModal.configuration = configuration;
  } catch (error) {
    if (modal !== activeModal || request !== activeModal.request || !dialog.open) return;
    activeModal.error = error.message;
  }
  activeModal.loading = false;
  paintDialog(input);
  if (activeModal.configuration) dialog.querySelector('#submit-dialog')?.focus({ preventScroll: true });
}

function openDialog(type, data = {}) {
  if (isDeviceLocked()) return;
  if(dialog.open&&modal?.type==='order'&&!confirmOrderDeparture())return;
  if (!dialog.open) priorFocus = document.activeElement;
  const visitReturn=page==='floor'&&['order','settle','depart','extend','extend-overdue'].includes(type)?visitOrigin(data.ticketId)
    : type==='seat'&&page==='floor'&&data.tableId?{tableId:data.tableId,scope:visitWorkspaceKey()}:null;
  const floorPosition=(dialog.open&&data.ticketId&&modal?.ticketId===data.ticketId&&modal.floorPosition)
    || (visitReturn&&['order','settle'].includes(type)?captureFloorPosition():null);
  modal = {type,storeId:cloudState.store?.id,revision:cloudState.revision,...data,visitReturn,floorPosition};
  paintDialog();
  if (!dialog.open) dialog.showModal();
}

function activeLineViewCurrent(active){
  return Boolean(modal===active&&active?.type==='active-records'&&permittedAction('active-record-open')&&active.storeId===cloudState.store?.id&&
    (cloudState.store?active.revision===cloudState.revision:active.sourceState===state)&&state.tickets.some(row=>row.id===active.ticketId&&['open','paid'].includes(row.status)));
}
async function loadActiveLinePage(active,after=null,trail=[]){
  if(!activeLineViewCurrent(active)||active.loading)return;
  active.loading=true;active.error='';active.result=null;paintDialog();
  try{
    const query=operationalLookupQuery({kind:'line',target:active.ticketId,revision:cloudState.store?active.revision:0,after});
    const result=cloudState.store?operationalLookupResponse(await cloud.readOperationalRecords(query),query):demoOperationalLookup(active.sourceState,query);
    if(!activeLineViewCurrent(active)||!dialog.open)return;
    active.result=result;active.after=after;active.trail=trail;
  }catch(error){if(modal===active)active.error=error.message;}
  finally{active.loading=false;if(modal===active&&dialog.open)paintDialog();}
}
function openActiveLineView(ticketId){
  if(!permittedAction('active-record-open'))return;
  const ticket=state.tickets.find(row=>row.id===ticketId&&['open','paid'].includes(row.status));
  if(!ticket)return;
  openDialog('active-records',{ticketId,number:ticket.number,tableLabel:titles(ticket),sourceState:cloudState.store?null:state,after:null,trail:[]});
  if(modal?.type==='active-records'&&modal.ticketId===ticketId)void loadActiveLinePage(modal);
}

async function openScopedCustomerDialog(type,customerId,data={}){
  // Existing profiles are never initialized from the image-omitted state.
  // A failed or stale target request must not display a blank editable form.
  if(!permittedAction(type)||!state.customers.some(row=>row.id===customerId&&!row.restricted))return;
  openDialog(type,{customerId,scopedCustomer:true,customerLoading:true,...data});
  const active=modal;
  if(active?.type!==type||active.customerId!==customerId||!active.scopedCustomer)return;
  try{
    const profile=await cloud.readScopedCustomerProfile(customerId,active.revision);
    if(modal!==active||!dialog.open||!permittedAction(type)||active.revision!==cloudState.revision)return;
    active.customerProfile=profile;
  }catch(error){if(modal===active&&dialog.open)active.customerLoadError=error.message;}
  finally{active.customerLoading=false;if(modal===active&&dialog.open)paintDialog();}
}

function present(title, body, primary, { submit = true, style = '', footerLeading,headingContext, fixedSummary='' } = {}) {
  const returnToFloor=!demoPractice&&modal?.visitReturn&&['order','settle'].includes(modal.type)
    ? button('ホールに戻る','dismiss',{glyph:'grid',tone:'quiet',cls:'np-visit-floor-back',data:'data-return-floor',disabled:committing}) : '';
  const close=`<button type="button" class="icon-btn" data-action="dismiss" aria-label="閉じる">${icon('x',19)}</button>`;
  dialog.className = `modal ${style}`;
  dialog.innerHTML = `<form id="dialog-form"><header class="modal-head">${headingContext?`<div class="np-visit-modal-title"><h2 id="dialog-title">${title}</h2>${headingContext}</div>`:`<h2 id="dialog-title">${title}</h2>`}${returnToFloor?`<div class="np-modal-head-actions">${returnToFloor}${close}</div>`:close}</header>${fixedSummary?`<div class="np-visit-fixed-summary">${fixedSummary}</div>`:''}<div class="modal-body">${body}<p class="form-error" role="alert" hidden></p></div>${primary ? `<footer class="modal-foot">${footerLeading??button('キャンセル','dismiss',{tone:'quiet'})}${submit ? `<button type="submit" class="btn btn-primary" id="submit-dialog">${primary}</button>` : ''}</footer>` : ''}</form>`;
}

async function loadArchiveHistory(query={}, {trail=[]}={}){
  const active=modal;
  if(active?.type!=='archive-history'||active.loading||!permittedAction('archive-search'))return;
  active.ledger=null;active.period=null;active.periodDemoSource=null;active.periodLedger=false;active.periodError='';active.loading=true;active.failed='';paintDialog();
  try{
    if(query.start&&query.end&&query.start>query.end)throw new Error('開始日と終了日を確認してください。');
    if(!cloudState.store&&!active.localProjection)active.localProjection=buildArchiveProjection(state);
    const result=cloudState.store?await cloud.listArchiveHistory({limit:30,...query})
      :{...archivePage(active.localProjection,{limit:30,...query}),revision:0,source:'demo'};
    if(modal!==active||!dialog.open||!permittedAction('archive-search'))return;
    active.result=result;active.archiveQuery={...query,revision:result.revision};active.archiveTrail=trail;
  }catch(error){active.failed=error.message;active.result=null;active.archiveTrail=[];}
  finally{active.loading=false;if(modal===active&&dialog.open)paintDialog();}
}

async function loadScopedAccounting(range){
  const active=modal;
  if(active?.type!=='archive-accounting'||active.loading||!permittedAction('archive-accounting-search'))return;
  active.range=range;active.result=null;active.error='';active.sourceState=null;
  if(!validAccountingRange(range)){active.error='366日以内の期間と出力形式を指定してください。';paintDialog();return;}
  active.loading=true;paintDialog();
  try{
    const demo=cloudState.store?null:state;
    const result=demo?buildScopedAccounting(demo,range,{storeName:'NP POS デモ店舗',storeId:'np-pos-demo'}):await cloud.listScopedAccountingRange(range);
    if(modal===active&&dialog.open&&permittedAction('archive-accounting-search')){active.result=result;active.sourceState=demo;}
  }catch(error){if(modal===active&&dialog.open)active.error=error.message;}
  finally{active.loading=false;if(modal===active&&dialog.open)paintDialog();}
}
function scopedAccountingInput(){
 return {start:dialog.querySelector('[name=archiveAccountingStart]')?.value??'',end:dialog.querySelector('[name=archiveAccountingEnd]')?.value??'',format:dialog.querySelector('[name=archiveAccountingFormat]')?.value??''};
}
function clearScopedCastPayroll(){
  scopedCastPayrollRequest=null;scopedCastPayrollResult=null;scopedCastPayrollError='';
}
function currentScopedCastPayrollResult(){
  const selection=payrollUI.getPayrollPageSelection(state,payrollMonth,payrollCastId),result=scopedCastPayrollResult;
  return result&&result.month===selection.month&&result.castId===selection.castId&&result.revision===cloudState.revision&&result.historyRevision===cloudState.historyRevision?result:null;
}
async function loadScopedCastPayroll(){
  if(scopedCastPayrollRequest||!permittedAction('scope-cast-payroll-preview'))return;
  const {month,castId}=payrollUI.getPayrollPageSelection(state,payrollMonth,payrollCastId);
  if(!castId)return;
  clearScopedCastPayroll();
  const active={month,castId};scopedCastPayrollRequest=active;render({preserveFocus:true});
  try{
    const result=await cloud.readScopedCastPayrollMonth(active);
    if(scopedCastPayrollRequest===active&&permittedAction('scope-cast-payroll-preview'))scopedCastPayrollResult=result;
  }catch(error){if(scopedCastPayrollRequest===active)scopedCastPayrollError=error.message;}
  finally{if(scopedCastPayrollRequest===active){scopedCastPayrollRequest=null;if(page==='payroll')render({preserveFocus:true});}}
}
async function loadScopedPayrollRange(range){
  const active=modal;
  if(active?.type!=='archive-payroll-range'||active.loading||!permittedAction('archive-payroll-range-search'))return;
  active.range=range;active.page=0;active.result=null;active.error='';
  if(!validPayrollRangeRequest(range)){active.error='開始日から終了日まで、366日以内の期間を指定してください。';paintDialog();return;}
  active.loading=true;paintDialog();
  try{
    const result=cloudState.store?await cloud.listScopedPayrollRange(range):buildScopedPayrollRange(state,range);
    if(modal===active&&dialog.open&&permittedAction('archive-payroll-range-search'))active.result=result;
  }catch(error){if(modal===active&&dialog.open)active.error=error.message;}
  finally{active.loading=false;if(modal===active&&dialog.open)paintDialog();}
}
function scopedPayrollRangeInput(){
  return {start:dialog.querySelector('[name=archivePayrollStart]')?.value??'',end:dialog.querySelector('[name=archivePayrollEnd]')?.value??'',kind:dialog.querySelector('[name=archivePayrollKind]')?.value??''};
}
async function loadArchivePeriod(start,end){
  const active=modal;if(active?.type!=='archive-history'||active.loading||!permittedAction('archive-search'))return;
  active.period=null;active.periodDemoSource=null;active.periodLedger=false;active.periodError='';active.result=null;active.failed='';active.archiveQuery=null;active.archiveTrail=[];active.start=start||null;active.end=end||null;
  if(!validClosedPeriodRange(start,end)){active.periodError='開始営業日から終了営業日まで、366日以内で指定してください。';paintDialog();return;}
  active.loading=true;paintDialog();
  try{const demoSource=cloudState.store?null:state;const result=demoSource?demoClosedPeriod(demoSource,{start,end}):await cloud.listClosedPeriod({start,end});
    if(modal===active&&dialog.open&&permittedAction('archive-search')){active.period=result;active.periodDemoSource=demoSource;active.periodPage=0;}
  }catch(error){if(modal===active&&dialog.open)active.periodError=error.message;}
  finally{active.loading=false;if(modal===active&&dialog.open)paintDialog();}
}

async function inspectArchiveCapacity(){
  const active=modal;if(active?.type!=='archive-history'||active.loading||!permittedAction('archive-search'))return;
  active.loading=true;active.capacityError='';active.capacity=null;paintDialog();
  try{const capacity=cloudState.store?await cloud.inspectClosedHistory():demoArchiveCapacity(state);
    if(modal===active&&dialog.open&&permittedAction('archive-search'))active.capacity=capacity;
  }catch(error){if(modal===active&&dialog.open)active.capacityError=error.message;}
  finally{active.loading=false;if(modal===active&&dialog.open)paintDialog();}
}

const masterCatalogLabels={menu:'商品・料金',stock:'在庫品目',cast:'キャスト',tables:'卓',archivedCast:'退役キャスト',archivedStock:'退役在庫',archivedTables:'退役卓'};
function renderMasterCatalogLookup(active){
 if(cloudState.store&&!cloudState.storage?.masterCatalog&&!active.capacity?.masterCatalog)return '';
 const model=active.masterLookup??{},section=model.section??'menu';
 const options=Object.entries(masterCatalogLabels).map(([key,label])=>`<option value="${key}"${key===section?' selected':''}>${label}</option>`).join('');
 const candidates=(state?.[section]??[]).slice(0,300).map(row=>`<option value="${escape(row.id)}">${escape(row.name)}</option>`).join('');
 const value=model.value,result=value?`<p role="status">${escape(value.name)} ／ ID：${escape(value.id)}</p><pre style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:300px;overflow:auto;">${escape(JSON.stringify(value,null,2))}</pre>`:model.searched?'<p role="status">対象のマスターが見つかりません。</p>':'';
 return `<section class="panel" aria-label="店舗マスターの個別閲覧" style="margin-top:12px"><h3>店舗マスターの個別閲覧（V13）</h3><p class="form-hint">商品・在庫・キャスト・卓をIDで検索し、レシピなどの保存済み設定を確認できます。データは変更しません。</p><div class="form-grid"><label class="field"><span>種類</span><select name="masterSection">${options}</select></label><label class="field"><span>マスターID</span><input name="masterRecordId" list="masterCandidates" maxlength="256" value="${escape(model.recordId??'')}" placeholder="例：highball"><datalist id="masterCandidates">${candidates}</datalist></label></div><div class="actions">${button('マスターを検索','archive-master-search',{tone:'primary',disabled:active.loading})}</div>${model.error?`<p class="notice" role="alert">${escape(model.error)}</p>`:''}${result}</section>`;
}
async function loadMasterCatalogLookup(){
 const active=modal;if(active?.type!=='archive-history'||active.loading||!permittedAction('archive-search'))return;
 const section=dialog.querySelector('[name=masterSection]')?.value,recordId=dialog.querySelector('[name=masterRecordId]')?.value.trim();
 if(!Object.hasOwn(masterCatalogLabels,section)||!recordId){active.masterLookup={section,recordId,error:'種類とIDを入力してください。'};paintDialog();return;}
 active.loading=true;active.masterLookup={section,recordId};
 try{const value=cloudState.store?(await cloud.readMasterCatalog({section,recordId,revision:cloudState.revision})).value:(state[section]??[]).find(row=>row.id===recordId)??null;
 if(modal===active)active.masterLookup={section,recordId,value,searched:true};
 }catch(error){if(modal===active)active.masterLookup={section,recordId,error:error.message};}
 finally{active.loading=false;if(modal===active&&dialog.open)paintDialog();}
}
const configRuleLabels={menuPriceHistory:'商品料金履歴',castRateHistory:'キャスト歩合履歴',calculationRuleHistory:'会計計算ルール履歴',calculationSettings:'現行の会計計算ルール',commissionCampaigns:'歩合キャンペーン'};
const configHistorySections=['menuPriceHistory','castRateHistory','calculationRuleHistory'];
function renderConfigRuleLookup(active){
 if(cloudState.store&&!cloudState.storage?.configRuleMode&&!active.capacity?.configRuleMode)return '';
 const model=active.ruleLookup??{},section=model.section??'calculationSettings',options=Object.entries(configRuleLabels).map(([key,label])=>`<option value="${key}"${key===section?' selected':''}>${label}</option>`).join('');
 const value=model.value;
 const canCancel=type=>permittedAction(type==='menuPriceHistory'?'menu-price-cancel':'cast-rate-cancel');
 let result=value?`<p role="status">設定ID：${escape(model.recordId)}${model.versionId?' ／ 版ID：'+escape(model.versionId):''}${model.effectiveDate?' ／ 適用営業日：'+escape(model.effectiveDate):''}</p><pre style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:300px;overflow:auto;">${escape(JSON.stringify(value,null,2))}</pre>`:model.searched?'<p role="status">対象の設定が見つかりません。</p>':'';
 if(model.page&&value){
  const rows=value.versions??[],pending=rows.some(r=>r.pending)&&(section==='menuPriceHistory'||section==='castRateHistory')&&canCancel(section);
  result=`<p role="status">設定ID：${escape(model.recordId)} ／ ${rows.length}件を表示</p>${pending?`<label class="field"><span>予約取消理由（取消時必須）</span><input name="ruleCancelReason" maxlength="120" placeholder="例：予定変更"></label>`:''}${rows.map(r=>`<div class="payroll-edit-section" style="overflow-wrap:anywhere"><strong>${escape(r.effectiveFrom)} ｜ ${r.kind==='cancel'?'取消記録':r.pending?'未適用予約':'履歴'}</strong><p class="field-help">${escape(r.id)} ｜ ${escape(r.reason??'')}</p><div class="actions">${button('版の詳細','archive-rule-version',{id:r.id,tone:'quiet'})}${pending&&r.pending?button('予約を取り消す','archive-rule-cancel',{id:r.id,tone:'quiet'}):''}</div></div>`).join('')||'<p class="notice">対象期間の履歴がありません。</p>'}${value.nextBefore!==null?button('次の20件','archive-rule-next',{tone:'quiet'}):''}`;
 }
 return `<section class="panel" aria-label="料金・歩合設定の個別閲覧" style="margin-top:12px"><h3>料金・歩合設定の個別閲覧（V15）</h3><p class="form-hint">商品ID・キャストID・キャンペーンIDで指定します。会計計算ルールは store を指定してください。版IDまたは適用営業日を指定すると、該当する設定だけを読み込みます。</p><div class="form-grid"><label class="field"><span>設定の種類</span><select name="ruleSection">${options}</select></label><label class="field"><span>設定ID</span><input name="ruleRecordId" maxlength="256" value="${escape(model.recordId??'store')}" placeholder="例：store または highball"></label><label class="field"><span>版ID（任意）</span><input name="ruleVersionId" maxlength="256" value="${escape(model.versionId??'')}"></label><label class="field"><span>適用営業日（任意）</span><input type="date" name="ruleEffectiveDate" value="${escape(model.effectiveDate??'')}"></label></div><div class="actions">${button('設定を検索','archive-rule-search',{tone:'primary',disabled:active.loading})}</div><div class="form-grid"><label class="field"><span>履歴開始日（任意）</span><input type="date" name="ruleStart" value="${escape(model.start??'')}"></label><label class="field"><span>履歴終了日（任意）</span><input type="date" name="ruleEnd" value="${escape(model.end??'')}"></label></div><div class="actions">${button('設定履歴を一覧','archive-rule-page',{tone:'quiet',disabled:active.loading})}</div>${model.error?`<p class="notice" role="alert">${escape(model.error)}</p>`:''}${result}</section>`;
}
async function loadConfigRuleLookup({page=false,next=false,versionOverride=null}={}){
 const active=modal;if(active?.type!=='archive-history'||active.loading||!permittedAction('archive-search'))return;
 const prev=active.ruleLookup??{},get=name=>dialog.querySelector('[name='+name+']')?.value.trim()||null;
 const section=next||versionOverride?prev.section:get('ruleSection'),recordId=next||versionOverride?prev.recordId:get('ruleRecordId');
 const versionId=page?null:versionOverride??get('ruleVersionId'),effectiveDate=page||versionOverride?null:get('ruleEffectiveDate');
 const start=page?(next?prev.start:get('ruleStart')):null,end=page?(next?prev.end:get('ruleEnd')):null;
 const before=next?prev.value?.nextBefore??null:null,query={section,recordId,versionId,effectiveDate,page,start,end,before};
 if(!Object.hasOwn(configRuleLabels,section)||!recordId||versionId&&effectiveDate||(page||effectiveDate)&&!configHistorySections.includes(section)||effectiveDate&&!isReportDate(effectiveDate)||start&&!isReportDate(start)||end&&!isReportDate(end)||start&&end&&start>end){
  active.ruleLookup={...query,error:'設定の種類・ID・期間を確認してください。版IDと適用日はどちらか一方を指定します。'};paintDialog();return;
 }
 active.loading=true;active.ruleLookup=query;
 try{
  let value;
  const revision=cloudState.revision;
  if(cloudState.store)value=(await cloud.readConfigRule({...query,revision})).value;
  else{
   const book=section==='calculationSettings'?recordId==='store'?getCalculationSettings(state):null:section==='calculationRuleHistory'?recordId==='store'?state[section]:null:(state[section]??[]).find(row=>(row.menuId??row.castId??row.id)===recordId);
   if(page){
    const pending=new Set((section==='menuPriceHistory'?pendingMenuPriceVersions(book):section==='castRateHistory'?pendingCastRateVersions(book):[]).map(r=>r.id));
    const rows=(book?.versions??[]).map((r,ordinal)=>({id:r.id,ordinal,kind:r.kind??'calculation',effectiveFrom:r.effectiveFrom,at:r.at,name:r.name,reason:r.reason,pending:pending.has(r.id)})).filter(r=>(!start||r.effectiveFrom>=start)&&(!end||r.effectiveFrom<=end)&&(before===null||r.ordinal<before)).reverse();
    const versions=rows.slice(0,20);value={versions,nextBefore:rows.length>20?versions.at(-1).ordinal:null,start,end,before};
   }else if(effectiveDate&&book){
    const version=section==='menuPriceHistory'?menuPriceVersionAt(book,effectiveDate):section==='castRateHistory'?castRateVersionAt(book,effectiveDate):calculationRuleAt(book,effectiveDate);
    const effectiveValue=version?(section==='menuPriceHistory'?version.price:section==='castRateHistory'?version.override:version.settings):(section==='menuPriceHistory'?book.baselinePrice:book.baseline);
    value={effectiveDate,source:version?'version':'baseline',versionId:version?.id??null,effectiveValue,version:version??null};
   }else value=versionId?book?.versions?.find(row=>row.id===versionId)??null:book??null;
  }
  if(modal===active)active.ruleLookup={...query,value,searched:true,revision};
 }catch(error){if(modal===active)active.ruleLookup={...query,error:error.message};}
 finally{active.loading=false;if(modal===active&&dialog.open)paintDialog();}
}
async function cancelConfigRuleFromPage(versionId){
 const active=modal,model=active?.ruleLookup;
 if(active?.type!=='archive-history'||!model?.page||!model.value?.versions?.some(r=>r.id===versionId&&r.pending)||active.loading||!['menuPriceHistory','castRateHistory'].includes(model.section)||cloudState.store&&model.revision!==cloudState.revision)return;
 const menu=model.section==='menuPriceHistory';
 if(!permittedAction(menu?'menu-price-cancel':'cast-rate-cancel'))return;
 const reason=dialog.querySelector('[name=ruleCancelReason]')?.value.trim();
 if(!reason||reason.length>120){model.error='取消理由を120文字以内で入力してください。';paintDialog();return;}
 if(!window.confirm('この未適用予約を取り消しますか？ 過去の伝票・歩合は変更しません。'))return;
 await commit(menu?{type:'cancelMenuPrice',menuId:model.recordId,versionId,reason}:{type:'cancelCastRateSchedule',castId:model.recordId,versionId,reason},'設定の予約を取り消しました。');
}
const storeConfigLabels={layoutAreas:'フロア・エリア',customMenuCategories:'商品カテゴリ',rolePolicy:'役職・権限',controls:'営業・レジ設定',printSettings:'印刷設定',autoExtensionSettings:'自動延長',cardFeeSettings:'決済加算',terminalPaymentControl:'決済端末',initialSetSchedule:'時間帯セット',seatPricing:'席別料金',cashAccounts:'入出金科目',accountingCsv:'会計CSV',alertThresholds:'通知しきい値',customerRankSettings:'顧客ランク',tableAutoExtension:'卓別自動延長',bulkExtensionEnabled:'一括延長',payrollCarryEnabled:'給与繰越'};
function renderStoreConfigLookup(active){
 if(cloudState.store&&!cloudState.storage?.masterIntegrityMode&&!active.capacity?.masterIntegrityMode)return '';
 const model=active.storeConfigLookup??{},section=model.section??'layoutAreas',options=Object.entries(storeConfigLabels).map(([key,label])=>`<option value="${key}"${key===section?' selected':''}>${label}</option>`).join('');
 const result=model.searched?model.value===null?'<p role="status">対象の設定が見つかりません。</p>':`<p role="status">設定：${escape(storeConfigLabels[section])}${model.field?' ／ 項目：'+escape(model.field):''}</p><pre style="white-space:pre-wrap;overflow-wrap:anywhere;max-height:300px;overflow:auto;">${escape(JSON.stringify(model.value,null,2))}</pre>`:'';
 return `<section class="panel" aria-label="共通店舗設定の個別閲覧" style="margin-top:12px"><h3>共通店舗設定の個別閲覧（V16）</h3><p class="form-hint">店舗設定・役職を種類と項目名で検索できます。大きな設定は項目名、役職・権限は役職ID、配列は0からの番号を指定してください。設定は変更しません。</p><div class="form-grid"><label class="field"><span>設定の種類</span><select name="storeConfigSection">${options}</select></label><label class="field"><span>項目名／役職ID（任意）</span><input name="storeConfigField" maxlength="256" value="${escape(model.field??'')}" placeholder="例：manager / 0"></label></div><div class="actions">${button('店舗設定を検索','archive-store-config-search',{tone:'primary',disabled:active.loading})}</div>${model.error?`<p class="notice" role="alert">${escape(model.error)}</p>`:''}${result}</section>`;
}
async function loadStoreConfigLookup(){
 const active=modal;if(active?.type!=='archive-history'||active.loading||!permittedAction('archive-search'))return;
 const section=dialog.querySelector('[name=storeConfigSection]')?.value,field=dialog.querySelector('[name=storeConfigField]')?.value.trim()||null;
 if(!Object.hasOwn(storeConfigLabels,section)){active.storeConfigLookup={section,field,error:'設定の種類を選んでください。'};paintDialog();return;}
 active.loading=true;active.storeConfigLookup={section,field};
 try{
  let value;
  if(cloudState.store)value=(await cloud.readStoreConfig({section,field,revision:cloudState.revision})).value;
  else{
   const record=section==='layoutAreas'?getLayoutAreas(state):section==='rolePolicy'?(state.rolePolicy??{}):state[section];
   value=field===null?record??null:record?.[field]??(section==='rolePolicy'?record?.custom?.[field]:null)??null;
  }
  if(modal===active)active.storeConfigLookup={section,field,value,searched:true};
 }catch(error){if(modal===active)active.storeConfigLookup={section,field,error:error.message};}
 finally{active.loading=false;if(modal===active&&dialog.open)paintDialog();}
}
async function openBusinessDataView(){
 if(!permittedAction('archive-data-view')||cloudState.store&&(cloudState.status!=='synced'||cloudState.pending))return;
 if(cloudState.store&&modal?.type==='archive-history'&&!modal.capacity?.owner)return;
 const revision=cloudState.store?cloudState.revision:0;
 openDialog('business-data-view',{demo:!cloudState.store,revision,loading:true});
 const active=modal;
 if(active?.type!=='business-data-view')return;
 try{
  const manifest=active.demo?demoBusinessManifest(state):await cloud.readRelationalExportManifest(revision);
  if(modal!==active||!dialog.open)return;
  if(!validBusinessManifest(manifest))throw new Error('営業データの分類を確認できません。');
  active.manifest=manifest;active.loading=false;
  const spec=manifest.tables.find(t=>t.table==='demo:tickets'||t.table==='np_floor_booking_records'&&t.count>0)??manifest.tables.find(t=>t.count>0)??manifest.tables[0];
  if(spec)await loadBusinessDataPage(active,spec);else paintDialog();
 }catch(error){if(modal===active&&dialog.open){active.error=error.message;active.loading=false;paintDialog();}}
}
async function loadBusinessDataPage(active,spec,after=null,stack=[],start=0){
 if(modal!==active||active.loading||!permittedAction('archive-data-view'))return;
 active.loading=true;active.spec=spec;active.error=null;active.page=null;paintDialog();
 try{
  const result=active.demo?demoBusinessPage(state,spec.table,after):await cloud.readRelationalExportPage({table:spec.table,revision:active.revision,after,limit:20});
  if(modal!==active||!dialog.open)return;
  if(!validBusinessPage(result,spec,after))throw new Error('営業データのページ内容を確認できません。');
  Object.assign(active,{page:result,after,stack,start});
 }catch(error){if(modal===active&&dialog.open)active.error=error.message;}
 finally{active.loading=false;if(modal===active&&dialog.open)paintDialog();}
}
async function exportRelationalBusiness(){
 const active=modal;if(active?.type!=='archive-history'||active.exporting||!permittedAction('archive-search'))return;
 if(!cloudState.store){downloadFile('np-pos-demo-split-'+state.day.date+'.ndjson',demoExportText(state),'application/x-ndjson');toast('サンプルデータを書き出しました。');return;}
 if(!active.capacity?.printLedgerMode||!active.capacity.owner||cloudState.status!=='synced'||cloudState.pending)return;
 const revision=cloudState.revision,storeId=cloudState.store.id,uid=cloudState.user?.uid,profileId=currentProfileId();
 if(!window.confirm('顧客・従業員・営業履歴を含むデータを端末に保存します。安全な保管先を選び、保存が完了するまで店舗データの変更を避けてください。'))return;
 let stream=null;const chunks=[];
 active.exporting=true;active.exportProgress='書き出し準備中…';paintDialog();
 const ensure=()=>{if(modal!==active||isDeviceLocked()||cloudState.store?.id!==storeId||cloudState.user?.uid!==uid||currentRole()!=='admin'||currentProfileId()!==profileId||cloudState.revision!==revision||cloudState.status!=='synced')throw new Error('保存版または店舗が変更されました。書き出しを最初から実行してください。');};
 try{
  const filename='np-pos-business-'+state.day.date+'-r'+revision+'.ndjson';
  if(typeof window.showSaveFilePicker==='function'){
   try{const handle=await window.showSaveFilePicker({suggestedName:filename,types:[{description:'NP POS 営業台帳',accept:{'application/x-ndjson':['.ndjson']}}]});stream=await handle.createWritable();}
   catch(error){if(error.name==='AbortError')throw error;/* mobile/unsupported picker falls back to complete download */}
  }
  ensure();const manifest=await cloud.readRelationalExportManifest(revision);
  const result=await writeRelationalExport(manifest,query=>cloud.readRelationalExportPage(query),async line=>{if(stream)await stream.write(line);else chunks.push(line);},{ensure,progress:({completed,total})=>{if(modal===active){active.exportProgress=`${completed.toLocaleString()} / ${total.toLocaleString()} 行を取得中…`;if(completed===total||completed%1000<500)paintDialog();}}});
  ensure();if(stream)await stream.close();else downloadFile(filename,new Blob(chunks,{type:'application/x-ndjson'}),'application/x-ndjson');
  active.exportProgress=`書き出し完了：${result.rows.toLocaleString()} 行`;toast('営業データを書き出しました。');
 }catch(error){if(stream)try{await stream.abort();}catch{}if(modal===active)active.exportProgress=error.name==='AbortError'?'書き出しを中止しました。':error.message;}
 finally{active.exporting=false;if(modal===active&&dialog.open)paintDialog();}
}
async function compactStorageFromArchive(kind){
  const media=kind==='media',entities=kind==='entities',inventory=kind==='inventory',operational=kind==='operational',relations=kind==='relations',attendance=kind==='attendance',schedule=kind==='schedule',tickets=kind==='tickets',activeTickets=kind==='active-tickets',targetedTickets=kind==='targeted-tickets',profileRules=kind==='profile-rules',configScope=kind==='config-rule-scope',masterIntegrity=kind==='master-integrity',deepRelations=kind==='deep-relations',printLedger=kind==='print-ledger',streamedArchive=kind==='streamed-archive';
  const active=modal;if(active?.type!=='archive-history'||active.loading||!cloudState.store||cloudState.status!=='synced'||cloudState.pending||!(streamedArchive?active.capacity?.streamedArchiveEligible:printLedger?active.capacity?.printLedgerEligible:deepRelations?active.capacity?.deepRelationsEligible:masterIntegrity?active.capacity?.masterIntegrityEligible:configScope?active.capacity?.configRuleScopeEligible:profileRules?active.capacity?.profileRuleEligible:targetedTickets?active.capacity?.targetedTicketEligible:activeTickets?active.capacity?.activeTicketEligible:tickets?active.capacity?.ticketEligible:schedule?active.capacity?.scheduleEligible:attendance?active.capacity?.attendanceEligible:relations?active.capacity?.relationsEligible:operational?active.capacity?.typedEligible:entities?active.capacity?.entityEligible:media?active.capacity?.mediaEligible:inventory?active.capacity?.inventoryEligible:active.capacity?.eligible)||!permittedAction('archive-search'))return;
  const reason=dialog.querySelector(streamedArchive?'[name=streamedArchiveReason]':printLedger?'[name=printLedgerReason]':deepRelations?'[name=deepRelationsReason]':masterIntegrity?'[name=masterIntegrityReason]':configScope?'[name=configRuleScopeReason]':profileRules?'[name=profileRuleCompactionReason]':targetedTickets?'[name=targetedTicketCompactionReason]':activeTickets?'[name=activeTicketCompactionReason]':tickets?'[name=ticketCompactionReason]':schedule?'[name=scheduleCompactionReason]':attendance?'[name=attendanceCompactionReason]':relations?'[name=relationsCompactionReason]':operational?'[name=operationalCompactionReason]':entities?'[name=entityCompactionReason]':media?'[name=mediaCompactionReason]':inventory?'[name=inventoryCompactionReason]':'[name=historyCompactionReason]')?.value.trim()??'';
  if(!reason||reason.length>300){active.capacityError='切替理由を300文字以内で入力してください。';paintDialog();return;}
  const revision=active.capacity.revision;
  if(revision!==cloudState.revision){active.capacityError='保存番号が更新されました。保存方式の事前確認を再実行してください。';paintDialog();return;}
  const title=streamedArchive?'V19伝票・予約履歴台帳':printLedger?'V18印刷履歴・対象別営業台帳':deepRelations?'V17入出庫・複合設定の独立台帳':masterIntegrity?'V16有効マスターと店舗設定台帳':configScope?'V15料金・歩合の適用日別台帳':profileRules?'V14顧客・商品設定台帳':targetedTickets?'V13利用中の対象伝票台帳':activeTickets?'V12対象伝票台帳':tickets?'V11営業伝票専用台帳':schedule?'V10日別勤務・シフト台帳':attendance?'V9勤怠台帳':relations?'V8関連レコード':operational?'業務台帳':entities?'個別レコード':media?'顧客写真':inventory?'在庫台帳':'締め済み履歴';
  if(!window.confirm(`全端末を最新版に更新し、独立バックアップを確認しましたか？ ${title}の保存方式を切り替えます。`))return;
  const attempt=active.mediaAttempt?.kind===kind&&active.mediaAttempt.revision===revision&&active.mediaAttempt.reason===reason?active.mediaAttempt:{kind,revision,reason,operationId:crypto.randomUUID()};
  active.mediaAttempt=attempt;active.loading=true;active.capacityError='';paintDialog();
  try{await (streamedArchive?cloud.compactStreamedArchive:printLedger?cloud.compactPrintLedger:deepRelations?cloud.compactDeepRelations:masterIntegrity?cloud.compactMasterIntegrity:configScope?cloud.compactConfigRuleScope:profileRules?cloud.compactProfileRules:targetedTickets?cloud.compactTargetedTicketScope:activeTickets?cloud.compactActiveTicketScope:tickets?cloud.compactNativeTickets:schedule?cloud.compactWorkSchedule:attendance?cloud.compactAttendanceLedger:relations?cloud.compactOperationalRelations:operational?cloud.compactOperationalLedger:entities?cloud.compactStateEntities:media?cloud.compactCustomerMedia:inventory?cloud.compactInventoryLedger:cloud.compactClosedHistory)({expectedRevision:revision,reason,operationId:attempt.operationId});
    if(modal===active&&dialog.open){active.capacity=await cloud.inspectClosedHistory();active.mediaAttempt=null;toast(`${title}の保存方式を切り替えました。`);}}
  catch(error){if(modal===active&&dialog.open)active.capacityError=`${error.message}　保存方式の事前確認から現在の状態を確認してください。`;}
  finally{active.loading=false;if(modal===active&&dialog.open)paintDialog();}
}

async function loadOperationalLookup(next=false,example=null){
  const active=modal;if(active?.type!=='archive-history'||active.loading||!permittedAction('archive-search'))return;
  const get=name=>dialog.querySelector('[name='+name+']')?.value??'';
  const model=next?active.operational:{kind:get('operationalKind'),target:(example??get('operationalTarget')).trim(),recordId:example?'':get('operationalRecordId').trim(),start:get('operationalStart'),end:get('operationalEnd')};
  if(example){active.operational={...model,result:null,error:'',preview:null};paintDialog();return;}
  active.operational={...model,error:'',preview:null,attendanceEdit:null,shiftEdit:null};active.loading=true;
  let query;
  try{
    query=operationalLookupQuery({...model,revision:cloudState.store?cloudState.revision:0,after:next?model.result?.next??null:null});
    if(next&&cloudState.store&&model.result?.revision!==query.revision)throw new Error('保存版が更新されました。検索をやり直してください。');
    const result=cloudState.store?operationalLookupResponse(await cloud.readOperationalRecords(query),query):demoOperationalLookup(state,query);
    if(modal===active&&dialog.open&&permittedAction('archive-search'))active.operational={...model,result,after:query.after,error:'',preview:null,attendanceEdit:null,shiftEdit:null};
  }catch(error){if(modal===active&&dialog.open)active.operational={...model,result:null,error:error.message};}
  finally{active.loading=false;if(modal===active&&dialog.open)paintDialog();}
}

async function manageOperationalAttendance(action,id){
  const active=modal,model=active?.operational,staff=model?.kind==='staffLabor:attendance';
  if(active?.type!=='archive-history'||active.loading||!permittedAction('archive-search')||!['cast-attendance','staffLabor:attendance'].includes(model?.kind)||!model.result||cloudState.historyReadOnly)return;
  const revision=cloudState.store?cloudState.revision:0;
  if(cloudState.store&&(!cloudState.storage?.attendanceNormalized||cloudState.status!=='synced'||cloudState.pending||model.result.revision!==revision||active.revision!==revision)){showError('最新の保存番号で業務記録を検索し直してください。');return;}
  const record=model.result.rows.find(({value})=>value.id===(id??model.attendanceEdit))?.value;
  if(action==='archive-attendance-new'){
    if(!model.target||model.start!==model.end||model.after!=null)return;
    active.operational={...model,attendanceEdit:'new',error:''};paintDialog();return;
  }
  if(action==='archive-attendance-edit'){
    if(!record||record.voidedAt)return;
    active.operational={...model,attendanceEdit:record.id,error:''};paintDialog();return;
  }
  const newRecord=model.attendanceEdit==='new';
  const row=newRecord?null:model.result.rows.find(({value})=>value.id===model.attendanceEdit)?.value;
  if(!newRecord&&!row)return;
  const person=staff?row?.personId??model.target:row?.castId??model.target;
  try{
    const get=name=>dialog.querySelector('[name='+name+']')?.value??'';
    const reason=get('operationalAttendanceReason').trim();if(!reason||reason.length>120)throw new Error('勤怠の登録・訂正理由を120文字以内で入力してください。');
    if(action==='archive-attendance-void'){
      if(!staff||!row||row.voidedAt)return;
      if(!window.confirm('この勤務記録を取り消しますか？ 履歴は残ります。'))return;
      await commit({type:'voidStaffAttendance',attendanceId:row.id,reason},'勤務記録を取り消しました。');return;
    }
    if(action==='archive-attendance-approve'||action==='archive-attendance-reject'){
      if(staff||!row)return;
      await commit({type:'reviewCastAttendance',attendanceId:row.id,decision:action==='archive-attendance-approve'?'approve':'reject',reason},'勤怠の確認結果を保存しました。');return;
    }
    const date=get('operationalAttendanceDate'),classification=get('operationalAttendanceClass')||'worked',absent=!staff&&['absent','no-show'].includes(classification);
    const clockIn=get('operationalAttendanceIn'),clockOut=get('operationalAttendanceOut');
    // Preserve original seconds/milliseconds when an unchanged minute field is submitted.
    const time=(input,old)=>input===''?null:Number.isFinite(old)&&tokyoDateTimeValue(old)===input?old:parseTokyoDateTime(input);
    const clockInAt=absent?null:time(clockIn,row?.clockInAt),clockOutAt=absent?null:time(clockOut,row?.clockOutAt);
    const breakMinutes=Number(get('operationalAttendanceBreak')||'0');
    if(!absent&&(!Number.isFinite(clockInAt)||clockOutAt!==null&&!Number.isFinite(clockOutAt))||!Number.isSafeInteger(breakMinutes)||breakMinutes<0)throw new Error('営業日・出退勤時刻・休憩分数を確認してください。');
    const command={type:staff?'saveStaffAttendance':'saveManagedAttendance',...(row&&{attendanceId:row.id}),...(staff?{personId:person}:{castId:person,classification,breaks:row?.breaks??[],itemIds:(row?.items??[]).map(item=>item.id)}),date,clockInAt,clockOutAt,breakMinutes,reason};
    await commit(command,'対象の勤怠記録を保存しました。');
  }catch(error){if(modal===active&&dialog.open){active.operational={...model,error:error.message};paintDialog();}}
}

async function manageOperationalShift(action,id){
  const active=modal,model=active?.operational,revision=cloudState.store?cloudState.revision:0;
  if(active?.type!=='archive-history'||active.loading||!permittedAction('archive-search')||model?.kind!=='shift'||!model.result||cloudState.historyReadOnly)return;
  if(cloudState.store&&(!cloudState.storage?.scheduleNormalized||cloudState.status!=='synced'||cloudState.pending||model.result.revision!==revision||active.revision!==revision)){showError('最新の保存番号でシフトを検索し直してください。');return;}
  if(action==='archive-shift-new'){
    if(!model.target||model.start!==model.end||model.after!=null)return;
    active.operational={...model,shiftEdit:'new',error:''};paintDialog();return;
  }
  if(action==='archive-shift-edit'){
    if(!model.result.rows.some(({value})=>value.id===id))return;
    active.operational={...model,shiftEdit:id,error:''};paintDialog();return;
  }
  const isNew=model.shiftEdit==='new',row=isNew?null:model.result.rows.find(({value})=>value.id===model.shiftEdit)?.value;
  if(!isNew&&!row||isNew&&(!model.target||model.start!==model.end||model.after!=null))return;
  try{
    if(action==='archive-shift-remove'){
      if(!row||!window.confirm('このシフトを削除しますか？'))return;
      await commit({type:'removeShift',shiftId:row.id},'対象シフトを削除しました。');return;
    }
    const get=name=>dialog.querySelector('[name='+name+']')?.value??'';
    const parse=input=>{const m=/^(\d{1,2}):([0-5]\d)$/.exec(input.trim());return m?Number(m[1])*60+Number(m[2]):NaN;};
    const startMinute=parse(get('operationalShiftIn')),endMinute=parse(get('operationalShiftOut'));
    if(!Number.isInteger(startMinute)||!Number.isInteger(endMinute)||startMinute>=1440||endMinute<=startMinute||endMinute-startMinute>1440)throw new Error('開始・終了時刻を確認してください。翌日02:00は26:00と入力します。');
    await commit({type:'saveShift',...(row&&{shiftId:row.id}),castId:row?.castId??model.target,date:get('operationalShiftDate'),startMinute,endMinute,status:get('operationalShiftStatus'),note:get('operationalShiftNote')},'対象シフトを保存しました。');
  }catch(error){if(modal===active&&dialog.open){active.operational={...model,error:error.message};paintDialog();}}
}

async function manageOperationalPayroll(action){
  const active=modal,model=active?.operational,staff=model?.kind==='staffPayroll:records',record=model?.result?.rows?.[0]?.value;
  if(active?.type!=='archive-history'||active.loading||!permittedAction('archive-search')||!['staffPayroll:records','payroll:records'].includes(model?.kind)||!model.target||!model.start?.endsWith('-01')||model.start.slice(0,7)!==model.end?.slice(0,7)||!model.result||model.after!=null||model.result.rows.length>1||record?.status==='final'||cloudState.historyReadOnly)return;
  const month=model.start.slice(0,7),selection=staff?{personId:model.target,month}:{castId:model.target,month};
  const revision=cloudState.store?cloudState.revision:0;
  const draftType=staff?'saveStaffPayrollDraft':'savePayrollDraft',finalType=staff?'finalizeStaffPayroll':'finalizePayroll';
  if(cloudState.store&&(cloudState.status!=='synced'||cloudState.pending||!cloudState.storage?.relationalNormalized||model.result.revision!==revision||active.revision!==revision||cloudState.liveScope&&!cloudState.liveScope.commands.includes(action==='archive-operational-finalize'?finalType:draftType))){showError('最新の保存番号で業務記録を検索し直してください。');return;}
  try{
    if(action==='archive-operational-draft'){
      const items=key=>{const labels=[...dialog.querySelectorAll('[name=operational'+key+'Label]')],amounts=[...dialog.querySelectorAll('[name=operational'+key+'Amount]')];
        return labels.map((input,i)=>({label:input.value.trim(),raw:amounts[i]?.value??''})).filter(row=>row.label||row.raw!=='').map(row=>{const amount=Number(row.raw);if(!row.label||!row.raw||!Number.isSafeInteger(amount)||amount<0)throw new Error('手当・控除の名称と整数の金額を確認してください。');return {label:row.label,amount};});};
      const allowance=items('Allowance'),deduction=items('Deduction');
      const manualAdvance=Number(dialog.querySelector('[name=operationalManualAdvance]')?.value??0);
      if(!staff&&(!Number.isSafeInteger(manualAdvance)||manualAdvance<0))throw new Error('手動前払い額を確認してください。');
      await commit({type:draftType,...selection,allowances:allowance,deductions:deduction,...(!staff&&{work:record?.work??[],manualAdvance})},'対象月の給与下書きを保存しました。');return;
    }
    if(record?.status!=='draft')throw new Error('下書きを保存して検索し直してください。');
    if(action==='archive-operational-preview'){
      active.loading=true;try{
        const result=cloudState.store?staff?await cloud.readScopedStaffPayrollMonth(selection):await cloud.readScopedCastPayrollMonth(selection):{revision:0,status:'draft',pay:staff?previewStaffPayroll(state,record):previewPayroll(state,record)};
        if(result.status!=='draft'||!Number.isSafeInteger(result.pay?.net))throw new Error('保存済み下書きの試算ができません。');
        if(modal===active&&dialog.open)active.operational={...model,preview:result,error:''};
      }finally{active.loading=false;if(modal===active&&dialog.open)paintDialog();}return;
    }
    if(action==='archive-operational-finalize'){
      const preview=model.preview;if(preview?.status!=='draft'||preview.revision!==revision||!Number.isSafeInteger(preview.pay?.net)||preview.pay.net<0)throw new Error('最新の下書きで試算してください。');
      if(!window.confirm('保存済みの支給額 '+yen(preview.pay.net)+' で対象月の給与を確定しますか？ 確定後は変更できません。'))return;
      await commit({type:finalType,...selection,expectedNet:preview.pay.net,...(!staff&&cloudState.store&&{expectedPayrollRevision:revision})},'対象月の給与を確定しました。');
    }
  }catch(error){if(modal===active&&dialog.open){active.operational={...model,error:error.message};paintDialog();}}
}

function captureDemoLedger(date,source=state){return structuredClone({closedDays:(source.closedDays??[]).filter(day=>day?.date===date),
  cancelledSettlements:(source.cancelledSettlements??[]).filter(row=>row?.date===date)});}

async function loadArchiveLedger({date,kind='tickets',selected=null,after=null,reset=false,trail=[],ticketPosition,pinnedRevision}={}){
  const active=modal;
  if(active?.type!=='archive-history'||active.loading||!permittedAction('archive-search'))return;
  const previous=active.ledger;
  const context={...(reset?{}:previous),date:date??previous?.date,kind,selected:kind==='tickets'?null:selected??previous?.selected,result:null,after,trail,...(ticketPosition&&{ticketPosition}),...(pinnedRevision!=null&&{revision:pinnedRevision})};
  if(reset&&!cloudState.store)active.localLedger=captureDemoLedger(context.date,active.periodLedger?active.periodDemoSource:state);
  active.ledger=context;active.loading=true;active.failed='';paintDialog();
  const valid=()=>modal===active&&dialog.open&&permittedAction('archive-search')&&active.ledger===context;
  const get=query=>cloudState.store?cloud.listClosedLedger({date:context.date,limit:30,...query}):demoClosedLedgerPage(active.localLedger,{date:context.date,limit:30,...query});
  try{
    if(!context.header){context.header=await get({kind:'day',...(context.revision!=null&&{revision:context.revision})});if(!valid())return;if(context.revision!=null&&context.header.revision!==context.revision)throw new Error('集計後に履歴が更新されました。期間集計から再取得してください。');context.revision=context.header.revision;}
    if(active.cashOnly)return;
    if(active.registerOnly){
      if(context.header?.kind!=='day'||context.header.date!==context.date||context.header.day?.date!==context.date)throw new Error('指定した営業日の締め記録を取得できません。');
      return;
    }
    const result=await get({kind,revision:context.revision,after,...(kind!=='tickets'&&{record:context.selected?.ordinal})});
    if(!valid())return;
    if(result.revision!==context.revision||result.date!==context.date||result.kind!==kind||!Array.isArray(result.records))throw new Error('履歴が更新されました。再取得してください。');
    context.result=result;
  }catch(error){if(valid())active.failed=error.message;}
  finally{active.loading=false;if(valid())paintDialog();}
}

async function loadInventoryPage({before=null,reset=false}={}){
  const active=modal;if(active?.type!=='stock-ledger'||active.loading||!permittedAction('stock-ledger-search'))return;
  if(reset){active.result=null;active.local=null;active.before=null;active.summary=null;active.summaryError='';}
  const filters={...active.filters,before,limit:30};if(!validInventoryHistoryFilters(filters)){active.failed='開始営業日と終了営業日を確認してください。';paintDialog();return;}
  active.loading=true;active.failed='';paintDialog();
  const valid=()=>modal===active&&dialog.open&&permittedAction('stock-ledger-search');
  try{
    let result;
    if(active.local)result=localInventoryPage(active.local,filters,active.localSource,active.localRevision);
    else if(cloudState.store){
      result=await cloud.listInventoryLedger({...filters,revision:before!=null?active.result?.revision:undefined});
      if(!valid())return;
      if(result.source==='unavailable'){
        if(!cloudState.state||cloudState.historyReadOnly||cloudState.liveScope?.omittedFields?.includes('movements'))throw new Error('在庫履歴の分割保存が準備されていません。');
        if(before!=null)throw new Error('在庫履歴が変更されました。最初から確認してください。');
        active.local=state.movements??[];active.localSource='canonical-fallback';active.localRevision=cloudState.revision;result=localInventoryPage(active.local,filters,active.localSource,active.localRevision);
      }
    }else{active.local=state.movements??[];active.localSource='demo';active.localRevision=0;result=localInventoryPage(active.local,filters,'demo',0);}
    if(!valid())return;active.result=result;active.before=before;
    if(before===null&&filters.start&&filters.end){
      active.summary=null;active.summaryError='';
      if(!validInventorySummaryRange(filters))active.summaryError='原価集計は366日以内の範囲を指定してください。';
      else try{
        const summary=active.local?localInventorySummary(active.local,filters,active.localSource,active.localRevision):await cloud.readInventoryRangeSummary(filters,result.revision);
        if(valid())active.summary=summary;
      }catch(error){if(valid())active.summaryError=error.message;}
    }
  }catch(error){if(valid()){active.result=null;active.failed=error.message;}}
  finally{active.loading=false;if(valid())paintDialog();}
}

async function loadSecurityAuditPage() {
  const active=modal;
  if (active?.type!=='security-audit'||active.loading) return;
  active.loading=true; active.failed=''; paintDialog();
  try {
    const result=await cloud.listSecurityAudit({groupId:active.groupId,before:active.before});
    if (modal!==active || !dialog.open || cloudState.user?.uid!==active.uid) return;
    active.entries.push(...result.events); active.before=result.nextBefore; active.more=Boolean(result.nextBefore);
    if(result.integrity){const ranks={verified:0,pending:1,unavailable:2,mismatch:3};if(!active.integrity||ranks[result.integrity.status]>=ranks[active.integrity.status])active.integrity=result.integrity;}
  } catch (error) { active.failed=error.message; }
  finally { active.loading=false; if (modal===active&&dialog.open) paintDialog(); }
}

const auditPageSize=30;

function openAuditLog({ticketAuditId,registerAuditDate,filters}={}) {
  if(!permittedAction('audit-log'))return;
  const today=businessDate(Date.now(),0);
  openDialog('audit-log',{entries:[],more:false,today,ticketAuditId,registerAuditDate,uid:cloudState.user?.uid,
    filters:ticketAuditId||registerAuditDate?undefined:filters??{date:today}});
  void loadAuditPage();
}

function canReadAudit(active) {
  return active.storeId===cloudState.store?.id&&active.uid===cloudState.user?.uid&&permittedAction('audit-log');
}

function activeAudit(active) {
  return active?.type==='audit-log'&&modal===active&&dialog.open&&canReadAudit(active);
}

function refreshAuditDialog(active) {
  if(!activeAudit(active))return;
  const body=dialog.querySelector('.modal-body'),scroll=body?.scrollTop;
  const fields=[...dialog.querySelectorAll('[name=auditDate],[name=auditActor],[name=auditAction]')];
  const focus=document.activeElement;
  const focusedName=fields.includes(focus)?focus.name:null;
  const focusedAction=dialog.contains(focus)?focus.dataset.action:null;
  const selection=focusedName?[focus.selectionStart,focus.selectionEnd]:null;
  const rows=[...dialog.querySelectorAll('[data-audit-entry]')];
  active.openRows=rows.length?new Set(rows.filter(row=>row.open).map(row=>row.dataset.auditEntry)):undefined;
  active.openOptions=new Set([...dialog.querySelectorAll('[data-work-options][open]')].map(row=>row.dataset.workOptions));
  paintDialog();
  for(const field of fields) {
    const replacement=dialog.querySelector(`[name=${field.name}]`);
    if(!replacement)continue;
    replacement.value=field.value;
    if(field.name===focusedName){
      replacement.focus({preventScroll:true});
      if(selection[0]!==null)replacement.setSelectionRange(...selection);
    }
  }
  if(focusedAction)dialog.querySelector(`[data-action=${focusedAction}]`)?.focus({preventScroll:true});
  if(body)dialog.querySelector('.modal-body').scrollTop=scroll;
}

async function readAuditPage(active,before=active.before) {
  const filters={...active.filters,ticketId:active.ticketAuditId,registerDate:active.registerAuditDate};
  const select=entries=>visibleAuditEntries(entries).filter(entry=>matchesAuditFilters(entry,filters));
  if(cloudState.store) {
    const result=await cloud.listAudit({...filters,before,limit:auditPageSize});
    return {...result,events:select(result.events)};
  }
  const entries=active.localEntries??=select(state.auditLog??[]).sort((a,b)=>b.at-a.at);
  const start=before??0,end=start+auditPageSize;
  return {events:entries.slice(start,end),nextBefore:end<entries.length?end:null};
}

async function loadAuditPage() {
  const active=modal;
  if(!activeAudit(active)||active.loading)return;
  active.loading=true;
  active.failed='';
  refreshAuditDialog(active);
  try{
    // Old API releases ignore the new query fields. Keep looking through
    // pages until the selected day and filters return visible records.
    do {
      const {events,nextBefore,integrity}=await readAuditPage(active);
      if(!activeAudit(active))return;
      active.entries.push(...events);
      active.before=nextBefore;
      active.more=nextBefore!==null;
      if(integrity&&active.integrity?.status!=='mismatch')active.integrity=integrity;
      if(events.length)break;
    } while(active.more);
  }catch(error){active.failed=error.message;}
  finally{active.loading=false;refreshAuditDialog(active);}
}

async function exportAuditLog() {
  const active=modal;
  if(!activeAudit(active)||!permittedAction('audit-export')||active.loading||active.exporting||!active.entries.length)return;
  active.exporting=true;
  active.exportProgress='CSVを作成しています…';
  refreshAuditDialog(active);
  try{
    const chunks=[encodeCsv([auditCsvHeaders,...auditCsvRows(active.entries)])];
    let cursor=active.more?active.before:null;
    while(cursor!==null){
      const {events,nextBefore}=await readAuditPage(active,cursor);
      if(!activeAudit(active)||!permittedAction('audit-export'))return;
      if(events.length)chunks.push(encodeCsv(auditCsvRows(events)).slice(1));
      cursor=nextBefore;
    }
    if(!activeAudit(active)||!permittedAction('audit-export'))return;
    const date=active.filters?.date??active.registerAuditDate??active.today;
    downloadFile(`np-pos-audit-${date}.csv`,new Blob(chunks,{type:'text/csv;charset=utf-8'}));
    active.exportProgress='CSVを書き出しました。';
  }catch(error){active.exportProgress=error.message;}
  finally{active.exporting=false;refreshAuditDialog(active);}
}

function label(title, control, help = '') {
  return `<label class="field"><span>${title}</span>${control}${help ? `<small>${help}</small>` : ''}</label>`;
}

function methodSelect(name, method = 'cash') {
  return `<select name="${name}" aria-label="支払方法">${Object.entries(tenderMethods).map(([key,text])=>`<option value="${key}" ${key===method?'selected':''}>${text}</option>`).join('')}</select>`;
}

function seatPicker(selectedIds,{ticketId,primary=null}={}) {
  return `<fieldset class="choices"><legend>使用する卓</legend><div class="choice-grid">${state.tables.map((table) => {
    const holder = getTicketForTable(state,table.id);
    const disabled = (!!holder && holder.id!==ticketId);
    const checked = selectedIds.includes(table.id);
    return `<label class="choice"><input type="checkbox" name="tableIds" value="${escape(table.id)}" ${checked || primary===table.id?'checked':''} ${disabled||primary===table.id?'disabled':''}><span><strong>${escape(table.name)}</strong><small>${escape(table.area)} · ${disabled?'使用中':`${table.capacity}名`}</small></span></label>`;
  }).join('')}</div></fieldset>`;
}

function canShowGuideTopic(topic) {
  return topic && (!topic.adminOnly || currentRole() === 'admin')
    && (topic.page ? canOpenPage(topic.page) : currentRole() !== 'cast');
}

function guideList(query) {
  return renderGuideResults(query,escape,{
    allows:canShowGuideTopic,
    actions:(topic) => `<div class="ops-actions">${topic.page ? button(`${pages[topic.page].title}を開く`,'navigate',{id:topic.page,tone:'quiet'})
      : button('店舗グループを開く',topic.action,{tone:'quiet'})}${modal.guideEnabled
        ? button('AIで手順を見る','ops-guide-explain',{id:topic.id,tone:'quiet'}) : ''}</div>`,
  });
}

async function openOperationsGuide() {
  openDialog('ops-guide');
  const current = modal;
  if (!cloudState.store) return;
  const {enabled} = await cloud.operationsGuide().catch(()=>({enabled:false}));
  if (modal !== current || !dialog.open || !enabled) return;
  current.guideEnabled = true;
  const search = dialog.querySelector('[name=guideSearch]');
  dialog.querySelector('[data-guide-results]').innerHTML = guideList(search.value);
}

async function explainGuideTopic(id,target) {
  const current = modal;
  const topic = getOperationsGuideTopic(id);
  if (current?.type !== 'ops-guide' || !current.guideEnabled || !canShowGuideTopic(topic) || current.guidePending) return;
  current.guidePending = true;
  target.disabled = true;
  const result = dialog.querySelector('[data-guide-answer]');
  result.hidden = false;
  result.querySelector('strong').textContent = topic.title;
  const status = result.querySelector('p');
  status.textContent = '手順をまとめています…';
  try {
    const {answer} = await cloud.operationsGuide(id);
    if (modal === current && dialog.open) status.textContent = answer;
  } catch (error) {
    if (modal === current && dialog.open) status.textContent = error.message;
  } finally {
    current.guidePending = false;
    if (target.isConnected) target.disabled = false;
  }
}

function currentArchivedCashView(header){
  if(!permittedAction('archive-cash-edit'))return null;
  return archivedCashView(state,header,cloudState.liveScope,header?.source==='canonical-fallback'?cloudState.revision:cloudState.historyRevision,{demo:!cloudState.store});
}
function paintDialog(layoutFileInput) {
  if (isDeviceLocked() || !modal) return;
  if(modal.type==='active-records'){
    const body=activeLineViewCurrent(modal)?renderActiveLineView(modal,{escape,button,yen}):'<p class="notice">保存版が変更されました。明細の分割閲覧を開き直してください。</p>';
    present('注文明細の分割閲覧',body,null,{style:'ops-modal modal-wide'});return;
  }
  if(modal.type==='archive-accounting'){
    if(!permittedAction('archive-accounting-open')){present('締め済み会計CSV','<p class="notice">店舗管理者の権限と同期が必要です。</p>',null);return;}
    present('締め済み会計CSV',renderScopedAccounting(modal,{escape,button,yen}),null,{style:'ops-modal modal-wide'});return;
  }
  if(modal.type==='archive-payroll-range'){
    if(!permittedAction('archive-payroll-range-open')){present('日付指定の給与集計','<p class="notice">店舗管理者の権限と同期が必要です。</p>',null);return;}
    present('日付指定の給与集計',renderScopedPayrollRange(modal,{escape,button,yen}),null,{style:'ops-modal modal-wide'});return;
  }
  if(modal.type==='business-data-view'){
    if(!permittedAction('archive-data-view')||cloudState.store&&modal.revision!==cloudState.revision){present('全営業データの分割閲覧','<p class="notice">保存版が変更されました。最新の状態で開き直してください。</p>'+button('最新の保存版で開き直す','archive-data-reload',{tone:'secondary'}),null);return;}
    present('全営業データの分割閲覧',renderBusinessDataView(modal,{escape,button}),null,{style:'ops-modal modal-wide'});return;
  }
  if(modal.type==='archive-history'){
    if(currentRole()!=='admin'){present('締め済み営業日・伝票概要','<p class="notice">店舗管理者の権限が必要です。</p>',null);return;}
    const registerCorrection=permittedAction('archive-register-correct')?scopedRegisterRecord(cloudState.liveScope,state,modal.ledger?.header,cloudState.historyRevision):null;
    if(modal.registerOnly){
      const header=modal.ledger?.header;
      const record=header?.revision===cloudState.historyRevision?header?.day:null;
      const body=modal.loading?'<p class="notice" role="status">締め履歴を取得しています…</p>'
        :modal.failed||!record?`<p class="notice" role="alert">${escape(modal.failed||'締め履歴が更新されました。再取得してください。')}</p>`
          +button('締め履歴を再取得','archive-ledger-reload',{tone:'secondary'})
        :renderRegisterHistoryRow(record,{escape,yen,button,icon,canCorrect:Boolean(registerCorrection),canAudit:permittedAction('audit-log')},{archived:true});
      present('締め済み日のレジ残高',body,null,{style:'ops-modal'});return;
    }
    const cashCorrection=currentArchivedCashView(modal.ledger?.header);
    present(modal.cashOnly?'締め済み日の入出金':'締め済み営業日・伝票概要',renderArchiveHistory(modal,{escape,icon,yen,button,registerCorrection,cashCorrection,receiptOptions:historyReceiptOptions,paymentCorrection:permittedAction('archive-tender-correct')&&!modal.failed?archivedTenderView(state,modal.ledger,cloudState.liveScope,cloudState.historyRevision):null})+(!modal.ledger&&!modal.result?.day?renderOperationalLookup(modal,cloudState.historyReadOnly?null:state,{escape,yen,button,cloud:Boolean(cloudState.store),canShiftWrite:!cloudState.store||(!cloudState.liveScope||cloudState.liveScope.commands.includes('saveShift'))&&cloudState.storage?.scheduleNormalized===true&&!cloudState.historyReadOnly&&cloudState.status==='synced'&&!cloudState.pending,canAttendanceWrite:!cloudState.store||(!cloudState.liveScope||cloudState.liveScope.commands.includes('saveManagedAttendance')||cloudState.liveScope.commands.includes('saveStaffAttendance'))&&cloudState.storage?.attendanceNormalized===true&&!cloudState.historyReadOnly&&cloudState.status==='synced'&&!cloudState.pending,canWrite:!cloudState.store||(!cloudState.liveScope||cloudState.liveScope.commands.includes('savePayrollDraft')||cloudState.liveScope.commands.includes('saveStaffPayrollDraft'))&&cloudState.storage?.relationalNormalized===true&&!cloudState.historyReadOnly&&cloudState.status==='synced'&&!cloudState.pending}):'')+(!modal.ledger&&!modal.result?.day?renderMasterCatalogLookup(modal)+renderConfigRuleLookup(modal)+renderStoreConfigLookup(modal):''),null,{style:'ops-modal'});return;
  }
  const ticket = modal.ticketId ? state.tickets.find((item)=>item.id===modal.ticketId) : null;
  const id = modal.ticketId;
  const q = ticket ? quote(state,id) : null;
  const customerName = currentRoleAllows('customers') ? ticket?.customer : '';
  const headline = ticket ? `<div class="modal-context">${icon('table',16)}<strong>${escape(titles(ticket))}</strong><span>${ticket.guests}名${customerName ? ` · ${escape(customerName)}` : ''}</span></div>` : '';
  if(modal.type==='guest-orders'){
    if(ticket?.status!=='open'){present('QR注文','<p class="notice">この伝票は利用中ではありません。</p>',null);return;}
    present('QR注文',headline+renderGuestOrderDialog(state,ticket.id,modal.guestLink,modal.guestLinkSession,{escape,button,yen,cloud:Boolean(cloudState.store)}),null,{style:'ops-modal'});
    return;
  }
  if(modal.type==='menu-sold-out'){present('本日の売切設定',renderSoldOutMenu(state,{escape,button,yen}),null,{style:'ops-modal'});return;}
  if(modal.type==='menu-sold-out-change'){const view=renderSoldOutChange(state,modal.menuId,{escape});present('売切・販売再開',view.body,view.primary,{style:'ops-modal'});return;}
  if(modal.type.startsWith('procurement')) {
    const view=procurementDialog(state,modal,{escape,button,yen});
    if(view)present(view.title,view.body,view.primary??null,{style:'ops-modal'});
    return;
  }
  switch (modal.type) {
    case 'bottle-profile':
    case 'bottle-register':
    case 'bottle-update':
    case 'bottle-correct':
    case 'bottle-discard': {
      const kind=modal.type.slice(7);
      const titles={profile:'キープボトル',register:'ボトルを登録',update:'残量を更新',correct:'ボトルを訂正',discard:'ボトルを廃棄'};
      const title=titles[kind];
      const options={style:'ops-modal np-bottle-dialog'};
      if(!permittedAction(modal.type)){
        present(title,'<p class="notice">店舗の権限と接続状態を確認してください。</p>',null,options);return;
      }
      if(kind==='register'&&!modal.customerId){
        present(title,renderBottleCustomerPicker(bottleCustomers(),bottleUIApi()),null,options);return;
      }
      if(modal.scopedCustomer&&!modal.customerProfile){
        present(title,`<p class="notice" role="status">${escape(modal.customerLoadError||'キープボトルを取得しています…')}</p>`,null,options);return;
      }
      const customer=bottleCustomers(modal.customerProfile).find(row=>row.id===modal.customerId&&!row.npCustomerStub);
      const bottle=customer?.bottleKeeps?.[modal.bottleSlot];
      if(!customer||!['profile','register'].includes(kind)&&!bottle){
        present(title,'<p class="notice">対象の顧客またはボトルを開き直してください。</p>',null,options);return;
      }
      if(kind==='profile'){present(title,renderBottleProfile(customer,bottleUIApi()),null,options);return;}
      if(kind==='register'&&(customer.bottleKeeps?.length??0)>=bottleKeepLimit){
        present(title,'<p class="notice">この顧客のボトルは30件登録されています。</p>',null,options);return;
      }
      modal.bottleExpected??=bottleKeepFacts(bottle);
      const confirmation={register:'登録する',update:'残量を保存',correct:'訂正を保存',discard:'廃棄を確定'};
      present(title,renderBottleEditor(customer,bottle,kind,bottleUIApi()),confirmation[kind],options);
      return;
    }
    case 'commission-adjustment': {
      const available=permittedAction('commission-adjustment')?state.tickets.filter(row=>row.status==='open'):[];
      const choices=available.map(row=>`<option value="${escape(row.id)}">${escape(titles(row))} · No. ${escape(row.number)}</option>`).join('');
      present('個人売上を調整',choices?label('会計前の伝票',`<select name="commissionAdjustmentTicket" required>
        <option value="">選択してください</option>${choices}</select>`):'<p class="form-copy">調整できる会計前の伝票はありません。</p>',
        choices?'伝票を選ぶ':null,{style:'ops-modal'});
      return;
    }
    case 'floor-more':
      present('ホールのその他',renderFloorMore() || '<p>利用できる操作はありません。</p>',null,{style:'ops-modal other-actions-modal'});return;
    case 'ticket-more': {
      const actions=ticket && ['open','paid'].includes(ticket.status) && !ticket.npTargetStub ? renderTicketMore(ticket,modal.tableId) : '';
      present('伝票のその他',headline+(actions||'<p>利用できる操作はありません。</p>'),null,{style:'ops-modal other-actions-modal'});return;
    }
    case 'line-more': {
      const line=ticket?.lines.find(row=>row.id===modal.lineId);
      const actions=line ? ticketLineActions(ticket,line) : '';
      present(line ? escape(line.name) : '明細のその他',headline+(actions ? otherActionGroup('明細操作',actions) : '<p>利用できる操作はありません。</p>'),null,{style:'ops-modal other-actions-modal'});return;
    }
    case 'customer-rank-settings':
      present('顧客ランクの判定基準',renderCustomerRankSettings(state,{escape}),'保存する');break;
    case 'alert-thresholds':
      present('営業確認の基準設定',renderAlertThresholds(state,{escape}),'保存する');break;
    case 'refund-approval-enable':case 'refund-approval-disable':case 'refund-approval-review':case 'refund-approval-execute': {
      const entry=refundApprovalEntry(state,modal.approvalId);
      let stale='';
      if(entry&&(modal.type==='refund-approval-execute'||modal.decision==='approve'))try{
        if(!['pending','approved'].includes(approvalStatus(entry)))throw new Error('承認依頼の有効期限・最新の状態を確認してください。');
        if(JSON.stringify(previewRefundAuthorization(state,entry.command,Date.now(),refundActor()))!==JSON.stringify(entry.snapshot))throw new Error('会計、返金、在庫または営業日が変更されました。資金移動を行わず、依頼を取り下げて最新内容を申請してください。');
      }catch(error){stale=error.message;}
      const view=renderRefundApprovalForm(entry,modal.type,modal.decision,{escape,yen},operationReason({title:'操作理由'}),stale);
      present(view.title,view.body,view.primary,{style:'ops-modal'});return;
    }
    case 'coupon-new':
      present('クーポンを発行',renderCouponNew(state,modal.code,{escape}),'発行する');break;
    case 'coupon-apply':
      if(ticket)present('クーポンを適用',renderCouponApply(state,ticket,{escape,yen}),'適用する');break;
    case 'coupon-revoke':case 'coupon-remove':
      present(modal.type==='coupon-revoke'?'クーポンを無効化':'クーポンを解除',renderCouponReason(getCoupon(state,modal.couponId),modal.type,{escape,yen}),'確定する');break;
    case 'coupon-history':
      present('クーポン利用履歴',renderCouponHistory(getCoupon(state,modal.couponId),{escape,yen}),null);break;
    case 'profit-inputs':
      present('月次費用の設定',renderProfitInputs(state,modal.month,{escape,yen}),'保存する');
      break;
    case 'settlement-facts-export': {
      const start=modal.start??`${state.day.date.slice(0,7)}-01`,end=modal.end??state.day.date;
      present('NIGHT pallet 実績連携ファイル',`<p class="form-copy">会計確定済み売上とキャストごとの歩合の根拠を、伝票・明細ID、営業日、保存版とともにJSONで出力します。給与の支給額は計算しません。連携先への自動送信は行いません。</p>
        <div class="form-grid">${label('開始営業日',`<input type="date" name="factsStart" value="${escape(start)}" required>`)}${label('終了営業日',`<input type="date" name="factsEnd" value="${escape(end)}" required>`)}</div>
        <p class="field-help">会計訂正・取消を反映した最新のスナップショットです。受入側は収録済み営業日を置換し、加算しないでください。顧客情報、支払明細、勤怠、給与口座情報は含みません。</p>
        ${cloudState.store?'<p class="field-help">クラウドの同期済み保存版から読み取ります。</p>':'<p class="ops-highlight">デモデータは本番取込不可のサンプルとして出力します。</p>'}`, '確定実績を出力',{style:'ops-modal'});
      return;
    }
    case 'commission-campaigns':
      present('期間別歩合・キャンペーン',renderCommissionCampaigns(state,{escape,button,yen}),null,{style:'ops-modal'});return;
    case 'commission-campaign-add':
      present('期間別歩合の登録',renderCommissionCampaignEditor(state,{escape,button}),'登録する',{style:'ops-modal'});return;
    case 'commission-campaign-cancel': {
      const row=(state.commissionCampaigns??[]).find(row=>row.id===modal.ruleId&&row.cancelledAt===undefined);
      if(!row){present('期間別歩合','<p class="form-copy">設定はすでに取り消されています。</p>',null);return;}
      present('期間別歩合の取消',renderCommissionCampaignCancel(row,{escape}),'取消を確定',{style:'ops-modal'});return;
    }
    case 'floor-queue':
      present('予約・待機一覧',renderFloorQueue(state,modal.queueDate,floorQueueApi(modal)),null,{style:'ops-modal np-booking-dialog'});
      return;
    case 'floor-booking-editor': {
      const booking=modal.bookingId?getFloorBooking(state,modal.bookingId):null;
      if (modal.bookingId && !isActiveBooking(booking)) {
        present('予約・待機の編集','<p class="form-copy">すでに処理済みです。一覧を開き直してください。</p>',null); return;
      }
      const title=booking?(modal.kind==='reservation'?'予約の変更':'待機受付の変更')
        :(modal.kind==='reservation'?'予約を登録':'待機客を受付');
      present(title,renderFloorBookingEditor(state,{booking,kind:modal.kind,selectedDate:modal.queueDate},{escape,button,tableName}),
        '保存する',{style:'ops-modal'});
      return;
    }
    case 'floor-booking-arrive':
    case 'floor-booking-close': {
      const booking=getFloorBooking(state,modal.bookingId);
      if (!isActiveBooking(booking)) { present('予約・待機','<p class="form-copy">すでに処理済みです。一覧を開き直してください。</p>',null);return; }
      if (modal.type==='floor-booking-arrive') {
        present('予約来店の受付',`<p class="form-copy">${escape(booking.alias)} ・ ${booking.guests}名を来店待ちに追加します。</p>`
          +button('予約・待機一覧へ戻る','floor-queue',{tone:'quiet'}),'来店を受付',{style:'ops-modal'});
      } else present(booking.status==='reserved'?'予約のキャンセル':'待機の終了',
        renderFloorBookingClose(booking,{escape,button,tableName}),'終了を確定',{style:'ops-modal'});
      return;
    }
    case 'rotation-ticket': {
      if (ticket?.status !== 'open') {
        present('付け回し','<p class="form-copy">会計前の伝票を開き直してください。</p>',null);
        return;
      }
      const rotation = renderCastRotationTicket(state,ticket,{escape,button,icon,ticketLabel:titles,canAdd:permittedAction('rotation-change')});
      const board = button('付け回し一覧','rotation-board',{glyph:'arrow-left',tone:'quiet'});
      present('付け回し',`${headline}<div class="ops-actions">${board}</div>${rotation.body}`,rotation.canAdd ? '待機に追加' : null,{style:'ops-modal'});
      return;
    }
    case 'rotation-transfer': {
      const waiting = ticket && splitCastRotation(ticket).waiting.find(({id:rowId})=>rowId === modal.rotationAssignmentId);
      const source = waiting && activeCastAssignments(state).get(waiting.castId);
      const back = modal.rotationReturnToTicket?button('卓の割当に戻る','rotation-ticket',{id,glyph:'arrow-left',tone:'quiet'}):'';
      if (!source || source.entry.id !== modal.rotationSourceId) {
        present('接客先を移動',`<p class="form-copy">移動元の接客が変更されました。最新の付け回しを確認してください。</p>${back}`,null);
        return;
      }
      present('接客先を移動',`${headline}<p class="form-copy">${escape(waiting.castName)}の${escape(titles(source.ticket))}での接客を終了し、この伝票で接客を開始します。</p>${back}`,
        '移動して接客を開始',{style:'ops-modal'});
      return;
    }
    case 'rotation-edit':
    case 'rotation-remove': {
      const waiting=ticket?.status==='open'&&splitCastRotation(ticket).waiting.find(row=>row.id===modal.rotationAssignmentId);
      const edit=modal.type==='rotation-edit';
      const title=edit?'割当を訂正':'待機を取り消す';
      if (!waiting || !permittedAction(modal.type)) {
        present(title,'<p class="form-copy">最新の待機状況を確認してください。</p>',null);
        return;
      }
      present(title,headline+(edit?renderRotationAssignmentFields(state,ticket,{escape},waiting)
        :`<p class="form-copy">${escape(waiting.castName)}の待機を終了し、取消の記録を残します。</p>`),
        edit?'訂正を保存':'待機取消を確定',{style:'ops-modal'});
      return;
    }
    case 'device-lock-settings': {
      const controller = activeDeviceLock();
      present('この端末の画面ロック',renderDeviceLockSettings(controller.snapshot,controller === sampleDeviceLock),'設定を保存',{style:'ops-modal'});
      return;
    }
    case 'line-notifications':
      present('LINE通知',renderLineSettings(modal,{escape,button}),
        modal.model?.configured ? '設定を保存' : null,{style:'cloud-dialog'});
      return;
    case 'cloud-groups': {
      const sections = new Map([...dialog.querySelectorAll('[data-group-section]')].map((section) => [section.dataset.groupSection,section.open]));
      present('店舗グループ',renderStoreGroups(modal,{escape,button}),null,{style:'cloud-dialog'});
      for (const section of dialog.querySelectorAll('[data-group-section]')) {
        if (sections.has(section.dataset.groupSection)) section.open = sections.get(section.dataset.groupSection);
      }
      return;
    }
    case 'cloud-sync-review': {
      const labels = {open:'開店',seat:'来店',order:'注文',extend:'延長',move:'卓移動',settle:'会計',depart:'退店',serve:'提供済み',migrate:'データ移行'};
      const waiting = cloudState.waiting ?? [];
      const entries = waiting.map(({type,ticketId,tableIds,createdAt}) => {
        const visit = (state.tickets ?? []).find(({id}) => ticketId === id);
        const tables = tableIds?.map(tableName).join('・');
        const target = visit ? ` ／ 伝票 No. ${visit.number}` : tables ? ` ／ ${tables}` : '';
        return `<li><span>${escape((labels[type] ?? '営業操作') + target)}</span><span>${dateTime.format(createdAt)}</span></li>`;
      });
      const status = cloudState.conflict ? `<p class="ops-highlight" role="status">${escape(visibleOperationMessage(cloudState.conflict))}</p>`
        : cloudState.pendingVolatile ? '<p class="ops-highlight" role="status">この操作は画面を開いている間、接続の回復を待ちます。</p>'
          : '<p class="field-help">接続が回復すると上から順に送信し、店舗の営業データに反映します。</p>';
      present('送信待ちの操作',waiting.length ? status + `<ul class="compact-history">${entries.join('')}</ul>` +
        (cloudState.conflict ? `<div class="ops-actions">${button('送信待ちを取り消す','cloud-sync-discard',{tone:'danger'})}</div>` : '')
        : '<p class="form-copy" role="status">送信待ちの操作はありません。</p>',null,{style:'ops-modal'});
      return;
    }
    case 'cloud-overview':
      present('複数店舗の営業状況',renderStoreOverview(modal,{escape,icon,yen}),null,{style:'cloud-dialog modal-wide'});
      return;
    case 'cloud': {
      const sections = new Map([...dialog.querySelectorAll('[data-cloud-section]')].map((section) => [section.dataset.cloudSection, section.open]));
      present('店舗・アカウント', renderCloudPanel(cloudModel(), {escape, icon}), null, { style: 'cloud-dialog' });
      for (const section of dialog.querySelectorAll('[data-cloud-section]')) {
        if (sections.has(section.dataset.cloudSection)) section.open = sections.get(section.dataset.cloudSection);
      }
      return;
    }
    case 'cloud-migration': {
      const snapshot = modal.snapshot;
      const details = {
        storeName: cloudState.store?.name, date: snapshot.day.date, tableCount: snapshot.tables.length,
        ticketCount: snapshot.tickets.length, closedDayCount: snapshot.closedDays.length, movementCount: snapshot.movements.length,
      };
      const body = modal.initialize ? '<p class="form-copy">ひな形の卓とメニューを使い、在庫数と営業履歴が空の状態から始めます。</p>'
        : renderCloudMigration(details, {escape, icon});
      present(modal.initialize ? '営業データを準備' : 'このブラウザーのデータを移行', body,
        modal.initialize ? '営業データを準備する' : '店舗に移行する', {style: 'cloud-dialog'});
      return;
    }
    case 'demo-backup': {
      const {backup,loading,error,fileName} = modal;
      const dateLabel = backup && new Intl.DateTimeFormat('ja-JP',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Tokyo'})
        .format(new Date(backup.savedAt));
      const review = backup ? `<div class="modal-context"><strong>${escape(backup.snapshot.day.date)} 営業日</strong>
        <span>保存日時 ${escape(dateLabel)}</span></div><p class="form-copy">現在のデモデータを置き換えます。利用中の伝票は復元後の営業設定に従って処理されます。</p>` : '';
      present('デモデータのバックアップ',`<p class="form-copy">このブラウザーのデモの設定、伝票、在庫、給与、監査履歴をJSONで保存・復元します。</p>
        <div class="ops-actions">${button('バックアップを書き出す','demo-backup-download',{glyph:'download',tone:'secondary',disabled:loading})}</div>
        ${label('復元するファイル','<input type="file" name="demo-backup-file" accept=".json,application/json"'+(loading ? ' disabled' : '')+'>')}
        ${fileName ? `<p class="field-help">${escape(fileName)}</p>` : ''}${loading ? '<p class="field-help" role="status">確認しています…</p>' : ''}
        ${error ? `<p class="form-error" role="alert">${escape(error)}</p>` : ''}${review}`,backup ? 'デモデータを復元' : null,{style:'ops-modal'});
      return;
    }
    case 'layout-transfer': {
      const fileFocused = document.activeElement === layoutFileInput;
      const confirm = modal.configuration?.settings ? 'この設定を読み込む' : 'このレイアウトを読み込む';
      present('設定の書き出し・読み込み', renderLayoutTransfer(modal, { escape, icon }),
        modal.configuration ? confirm : null, { style: 'layout-transfer-dialog' });
      if (layoutFileInput) {
        const replacement = dialog.querySelector('#layout-transfer-file');
        layoutFileInput.setAttribute('aria-describedby', replacement.getAttribute('aria-describedby'));
        if (modal.error) layoutFileInput.setAttribute('aria-invalid', 'true');
        else layoutFileInput.removeAttribute('aria-invalid');
        replacement.replaceWith(layoutFileInput);
        if (fileFocused) layoutFileInput.focus({ preventScroll: true });
      }
      return;
    }
    case 'store-settings': {
      const {directProduct} = modal.editor;
      present(directProduct ? '新規商品を登録' : '店舗設定', renderStoreSettingsEditor(modal.editor, { escape, icon, yen, priceMode:getCalculationSettings(state).priceMode,
        stockDeletionBlocker: checkStockDeletion, catalogDeletionBlocker: checkCatalogDeletion }),
        directProduct ? 'メニューに登録' : '店舗設定を保存', { style: directProduct ? 'store-settings-dialog store-product-create-dialog' : 'store-settings-dialog' });
      dialog.querySelector('#submit-dialog').formNoValidate = true;
      return;
    }
    case 'edit-layout':
      present('ホールのレイアウト編集', renderLayoutEditor(modal.layout, escape), 'レイアウトを保存', { style: 'modal-layout' });
      return;
    case 'ticket-customer':
      present('伝票の顧客を設定',headline + customerUI.renderTicketCustomerEditor(customerWorkspaceState(),{
        currentAlias:modal.ticketCustomerAlias,query:modal.seatCustomerQuery ?? '',selected:modal.seatCustomerId,
      },customerUIApi()),'顧客の設定を保存',{style:'modal-wide customer-dialog'});
      syncTicketCustomerSubmit();
      return;
    case 'settled-ticket-companions':
    case 'ticket-companions': {
      const isCorrection = modal.type === 'settled-ticket-companions';
      const entry = isCorrection ? findSettledCustomerTicket(state,id) : {ticket};
      const visit = entry?.ticket;
      const primary = visit && ticketCustomerAlias(visit);
      if (!primary?.id) {present('同席者','<p class="form-copy">会計を代表するお客様を選択してください。</p>',null);return;}
      const reason = isCorrection ? settledTicketContext(entry) + operationReason({title:'訂正理由'}) : '';
      present(isCorrection ? '会計済み伝票の同席者を訂正' : '同席者',reason
        + customerUI.renderCompanionEditor(customerWorkspaceState(),visit,primary,customerUIApi()),null,{style:'ops-modal'});
      return;
    }
    case 'ticket-note':
      present('伝票メモ',headline + label('営業メモ',`<textarea name="ticketNote" maxlength="400" rows="4">${escape(ticket.note ?? '')}</textarea>`,
        '同じ店舗の営業担当者が確認できます。空欄で保存するとメモが消えます。'),'メモを保存',{style:'ops-modal'});
      return;
    case 'ticket-end':
      present('終了時刻を調整',`${headline}<p class="form-copy">現在の終了時刻 ${dateTime.format(ticket.endsAt)}。注文や料金はそのままです。</p>`
        + label('調整する時間（分）','<input name="timeAdjustment" type="number" min="-180" max="180" step="1" inputmode="numeric" required>',
          '延ばす場合は正の数、短くする場合は負の数を入力します。') + operationReason({title:'調整理由'})
          + `<div class="ops-actions">${button('開始・終了を日時で指定','ticket-set-time',{id,glyph:'clock',tone:'quiet'})}</div>`,
        '終了時刻を保存',{style:'ops-modal'});
      return;
    case 'ticket-set-time':
      present('セットの開始・終了時刻',headline + `<div class="form-grid">
        ${label('開始日時（日本時間）',`<input type="datetime-local" name="startsAt" value="${tokyoDateTimeValue(ticket.setStartedAt ?? ticket.createdAt)}" required>`)}
        ${label('終了日時（日本時間）',`<input type="datetime-local" name="endsAt" value="${tokyoDateTimeValue(ticket.endsAt)}" required>`)}
        </div>` + operationReason({title:'調整理由'}),'セット時間を保存',{style:'ops-modal'});
      return;
    case 'ticket-guests': {
      const capacity = state.tables.filter(({id:tableId}) => ticket.tableIds.includes(tableId))
        .reduce((sum, table) => sum + table.capacity, 0);
      present('利用人数を変更',`${headline}<p class="form-copy">使用卓の定員は合計 ${capacity} 名です。次回の延長から新しい人数で計算します。登録済みのセットや注文の料金はそのままです。</p>`
        + label('変更方法', `<select name="guestChangeMode">
          <option value="correct">人数の訂正</option>
          <option value="join"${ticket.guests >= Math.min(capacity, 100) ? ' disabled' : ''}>途中合流</option>
          <option value="leave"${ticket.guests <= 1 ? ' disabled' : ''}>一部退店</option>
        </select>`)
        + label('人数（名）', '<input name="guestChangeCount" type="number" min="1" max="100" step="1" inputmode="numeric" required>',
          '訂正は変更後の人数、合流・一部退店は増減した人数を入力します。')
        + operationReason({title:'変更理由'}), '人数を保存',{style:'ops-modal'});
      return;
    }
    case 'settled-ticket-customer': {
      const entry = findSettledCustomerTicket(state,id);
      if (!entry) {
        present('会計済み伝票の顧客を訂正','<p class="form-copy">伝票を開き直して現在の会計状態を確認してください。</p>',null);
        return;
      }
      present('会計済み伝票の顧客を訂正',settledTicketContext(entry) + customerUI.renderTicketCustomerEditor(customerWorkspaceState(),{
        currentAlias:modal.ticketCustomerAlias,query:modal.seatCustomerQuery ?? '',selected:modal.seatCustomerId,
        settled:true,reason:modal.customerCorrectionReason ?? '',canDetach:modal.canDetach,
        customerConstraint:modal.canDetach ? '' : '過去の会計記録との整合性を保つため、別の顧客を選んでください。',
      },customerUIApi()),'顧客の訂正を保存',{style:'modal-wide customer-dialog'});
      syncTicketCustomerSubmit();
      return;
    }
    case 'archive-tender-correct': {
      const record=permittedAction(modal.type)&&archivedTenderView(state,modal.archiveTenderLedger,cloudState.liveScope,cloudState.historyRevision);
      if(!record||cloudState.store&&modal.revision!==cloudState.revision){
        present('締め済み伝票の支払方法を訂正','<p class="notice">締め済み伝票が更新されました。履歴を取得し直してください。</p>',null);return;
      }
      const model=modal.paymentCorrection=paymentCorrectionModel(record.ticket);
      present('締め済み伝票の支払方法を訂正',`<p class="form-copy"><strong>${escape(record.date)} 伝票 No. ${escape(record.ticket.number)}</strong>。帳簿上の支払内訳だけを変更します。元の会計額、前受金、当日の実残高、在庫、歩合は変わりません。資金移動は行いません。</p>`+renderPaymentCorrection(model,{escape,yen}),'支払方法の訂正を保存',{style:'ops-modal'});
      refreshPaymentCorrection();return;
    }
    case 'settled-ticket-payment': {
      const entry = findSettledCustomerTicket(state,id);
      if (!entry || !paymentCorrectionModel(entry.ticket).total) {
        present('会計済み伝票の支払方法を訂正','<p class="form-copy">伝票を開き直して支払内訳を確認してください。</p>',null);
        return;
      }
      const model = modal.paymentCorrection = paymentCorrectionModel(entry.ticket);
      present('会計済み伝票の支払方法を訂正',settledTicketContext(entry) + renderPaymentCorrection(model,{escape,yen}),
        '支払方法の訂正を保存',{style:'ops-modal'});
      refreshPaymentCorrection();
      return;
    }
    case 'settled-ticket-contents': {
      const entry = findSettledCustomerTicket(state,id);
      if (!entry) { present('会計内容を訂正','<p>対象の伝票は見つかりません。</p>',null); return; }
      present('会計内容を訂正',settledTicketContext(entry) + renderSettledContents(entry.ticket,modal,state,{escape,methodSelect}),
        '訂正を確定',{style:'ops-modal modal-wide'});
      updateSettledContentsPreview(dialog.querySelector('form'));
      return;
    }
    case 'customer-detail':
      if(modal.scopedCustomer&&!modal.customerProfile){
        present('顧客詳細',`<p class="notice" role="status">${escape(modal.customerLoadError||'顧客情報・写真を取得しています…')}</p>`,null,{style:'modal-wide customer-dialog'});return;
      }
      present('顧客詳細', customerUI.renderCustomerDetail(customerWorkspaceState(modal.customerProfile),modal.customerId,{...customerUIApi(),customerView:modal.customerView}), null, {style:'modal-wide customer-dialog'});
      return;
    case 'customer-new':
    case 'customer-edit':
      if(modal.scopedCustomer&&!modal.customerProfile){
        present('顧客情報を編集',`<p class="notice" role="status">${escape(modal.customerLoadError||'顧客情報・写真を取得しています…')}</p>`,null,{style:'modal-wide customer-dialog'});return;
      }
      present(modal.type === 'customer-new' ? '顧客を登録' : '顧客情報を編集',
        customerUI.renderCustomerForm(customerWorkspaceState(modal.customerProfile),modal.customerId,customerUIApi()), '顧客情報を保存', {style:'modal-wide customer-dialog'});
      return;
    case 'customer-merge':
      present('顧客の重複を統合', customerUI.renderCustomerMerge(customerWorkspaceState(),modal.customerId,customerUIApi()), '統合を確定', {style:'customer-dialog'});
      return;
    case 'customer-link':
      present('過去の来店をひもづける', customerUI.renderCustomerLink(customerWorkspaceState(),modal.customerId,customerUIApi()), '来店をひもづける', {style:'customer-dialog'});
      return;
    case 'customer-import':
      present('顧客のCSV読み込み', customerUI.renderCustomerImport(customerUIApi()), '顧客をまとめて登録', {style:'modal-wide customer-dialog'});
      return;
    case 'table-auto-extension':
      present('卓別の自動延長',renderTableAutoExtensionSettings(state,tableAutoExtensionModel(modal.autoTableId),
        {escape,icon,tableName}),'卓の設定を保存',{style:'ops-modal table-auto-extension-dialog'});
      return;
    case 'billing-settings':
      present('延長・カード設定',renderBillingSettings(modal.billingTab),'設定を保存',{style:'ops-modal billing-dialog'});
      return;
    case 'stock-ledger':
      present('在庫履歴を分割表示',renderInventoryLedger(modal,{escape,button}),null,{style:'ops-modal modal-wide'});return;
    case 'merchant-reconciliation':
      present('決済明細照合',renderMerchantReconciliation(modal,{escape,button,yen},!cloudState.store),null,{style:'ops-modal modal-wide'});return;
    case 'print-history':
      present('印刷結果管理',renderPrintHistory(state,modal.history,refundActor(),canBrowsePrintPast(),{escape,button}),null,{style:'ops-modal'});return;
    case 'print-result': {
      const row=modal.printRecord??(state.printDocuments??[]).find(item=>item.id===modal.printDocumentId);
      if(!row||!canRecordPrintResult(row,refundActor(),state.day.date)){present('印刷結果の記録','<p class="notice">印刷結果を記録できません。</p>',null);return;}
      present('印刷結果の記録',renderPrintResult(row,{escape}),'結果を記録',{style:'ops-modal'});return;
    }
    case 'print-settings':
      present('印刷設定',renderPrintSettings(getPrintSettings(state),{escape})
        + renderReceiptPrinterFields(localReceiptPrinter(),{escape}),'印刷設定を保存',{style:'ops-modal np-print-dialog'});
      return;
    case 'receipt-printer-handoff':
      present('Epson TM Print Assistantで印刷',receiptPrinterHandoff(modal.link)
        + button('ブラウザーから印刷','receipt-printer-browser',{glyph:'printer',tone:'secondary'}),null,{style:'ops-modal'});
      return;
    case 'accounting-settings':
      present('会計CSV設定',accountingCsvEditor(state,modal.csvMode ?? 'daily',{escape,icon}),
        'この出力区分を保存',{style:'ops-modal modal-wide'});
      return;
    case 'freee-expenses':
      present('freee向け経費仕訳',renderFreeeExpenseFields(modal.expenses,{escape,yen}),'経費仕訳CSVを保存',{style:'ops-modal modal-wide'});
      return;
    case 'role-members': {
      if(!canManageStoreMembers()||modal.storeId!==cloudState.store?.id||modal.uid!==cloudState.user?.uid)return;
      const model=roleMemberModel(modal),api={escape,button,icon};
      if(modal.mode==='list'){
        present('役職・権限',renderRoleMembers(model,modal,api),null,{style:'ops-modal np-member-dialog'});
        return;
      }
      const headings={invite:'スタッフを招待',change:'役職を変更',stop:'アクセスを停止',restore:'アクセスを再開'};
      const confirm={invite:'招待を登録',change:'役職を保存',stop:'アクセスを停止',restore:'アクセスを再開'};
      present(headings[modal.mode],renderRoleMemberForm(model,modal,api),confirm[modal.mode],{style:'ops-modal np-member-dialog',
        footerLeading:button('スタッフ一覧へ戻る','role-members-back',{tone:'quiet',disabled:modal.busy})});
      if(modal.busy)dialog.querySelector('#submit-dialog').disabled=true;
      return;
    }
    case 'role-policy':
      present('独自役職・細かな権限設定',renderRolePolicy(state,{escape},modal.rolePolicyDraft),'権限を保存',{style:'ops-modal modal-wide',
        footerLeading:modal.roleMembersReturn?button('スタッフ一覧へ戻る','role-members-back',{tone:'quiet'}):undefined});
      return;
    case 'cash-accounts':
      present('金庫・出金先',renderCashAccounts(state,{escape,icon,yen}),'金庫と出金先を保存',{style:'ops-modal modal-wide'});
      return;
    case 'print-document':
      present(`${printDocumentTitles[modal.printKind]}を印刷`,
        renderPrintOptions({kind:modal.printKind,width:modal.printWidth,recipient:modal.printRecipient,purpose:modal.printPurpose},{escape})
          + `<p class="field-help">印刷画面でも、プリンターの用紙幅を合わせてください。</p><div id="print-preview" class="np-print-preview-frame" aria-label="印刷プレビュー">${renderPendingPrint(modal)}</div>`,
        '印刷する',{style:'ops-modal np-print-dialog'});
      return;
    case 'extension-quote': {
      const estimate = (modal.estimate ??= buildExtensionQuote(modal));
      present('延長見積書を印刷',renderPrintOptions({kind:'extension-quote',width:modal.printWidth},{escape})
        + renderExtensionQuoteOptions(modal)
        + `<div id="print-preview" class="np-print-preview-frame" aria-label="印刷プレビュー">${renderExtensionQuote(estimate,{escape,yen})}</div>
          <div class="ops-actions">${button('延長に戻る','extension-quote-back',{glyph:'clock',tone:'quiet'})}</div>`,
        '印刷する',{style:'ops-modal np-print-dialog'});
      return;
    }
    case 'security-audit':
      present('権限変更履歴',renderSecurityAudit(modal,{escape,button}),null,{style:'ops-modal'}); return;
    case 'review-operational-alert': {const alert=getOperationalAlerts(state).alerts.find(row=>row.id===modal.alertId);present('確認した内容を記録',`<p class="form-copy">${escape(alert?.title??'確認候補')} · ${escape(alert?.detail??'')}</p>${operationReason({title:'確認結果・対応内容'})}`,'確認を記録');return;}
    case 'audit-log': {
      const title=modal.registerAuditDate?'レジ締めの操作履歴':modal.ticketAuditId?'伝票の操作履歴':'監査ログ';
      const securityTools=cloudState.store&&modal.filters?button('権限変更履歴','security-audit',{tone:'quiet'}):'';
      const options={...modal,canExport:permittedAction('audit-export')};
      const body=canReadAudit(modal)
        ? (modal.registerAuditDate?`<p class="form-copy">対象の営業日 ${escape(modal.registerAuditDate)}</p>`:'')
          +renderAuditLog(options,{escape,icon,button,securityTools})
        :'<p class="notice">監査ログを表示するには店舗管理者の権限が必要です。</p>';
      present(title,body,null,{style:'ops-modal np-audit-dialog'});return;
    }
    case 'ops-settings': {
      const register = getRegisterSettings(state);
      present('運用設定',`<p class="form-copy">マネージャーが承認なしで適用できる、小計に対する値引きの上限です。</p>
        ${label('マネージャーの値引き上限（%）',`<input name="managerDiscountLimit" type="number" min="0" max="100" step="0.01" inputmode="decimal" value="${getManagerDiscountLimit(state) / 100}" required>`)}
        <div class="form-grid">${label('営業日が切り替わる時刻',`<input name="registerCutoff" type="time" value="${register.cutoff}" required>`)}
        ${label('営業時間の開始',`<input name="hoursStart" type="time" value="${register.hoursStart}" required>`)}
        ${label('営業時間の終了',`<input name="hoursEnd" type="time" value="${register.hoursEnd}" required>`)}
        ${label('勤怠の時間単位',`<select name="attendanceTimeUnit">${attendanceTimeUnits.map((unit) =>
          `<option value="${unit}"${unit === getAttendanceTimeUnit(state) ? ' selected' : ''}>${unit === 1 ? '実際の勤務分数' : `${unit}分単位`}</option>`).join('')}</select>`,
          '新しい記録に適用します。単位を指定すると出勤は切り上げ、退勤は切り捨てて集計します。実際の時刻も保存します。')}
        ${label('釣銭準備金の初期値',`<select name="openingMode"><option value="fixed">固定額</option><option value="previous"${register.openingMode === 'previous' ? ' selected' : ''}>前回の実残高</option></select>`)}
        ${label('固定額・前回がない場合（円）',`<input name="openingDefault" type="number" min="0" max="${cashEntryMaximum}" value="${register.openingCash}" required>`)}</div>
        ${label('注文の担当キャストの候補',`<select name="castDutyMode">${Object.entries(castDutyModes).map(([mode,text]) =>
          `<option value="${mode}"${mode === getCastDutyMode(state) ? ' selected' : ''}>${text}</option>`).join('')}</select>`,
        '確定シフトでは、勤務時間内で欠勤の記録がない人が候補になります。勤怠では、出勤済みで退勤前の人が候補になります。')}`,
      '運用設定を保存',{style:'ops-modal'});
      return;
    }
    case 'menu-price-settings':
      modal.priceMenuId=state.menu.some(row=>row.id===modal.priceMenuId)||menuPriceBook(state,modal.priceMenuId)?modal.priceMenuId:state.menu[0]?.id;
      present('適用日別のメニュー料金',renderMenuPriceSettings(),state.menu.some(row=>row.id===modal.priceMenuId)?'料金の適用日を保存':null,{style:'ops-modal'});return;
    case 'menu-price-cancel': {
      const item=state.menu.find(row=>row.id===modal.priceMenuId),book=menuPriceBook(state,modal.priceMenuId),row=pendingMenuPriceVersions(book).find(row=>row.id===modal.priceVersionId);
      if(!item||!row){present('料金変更の予約取消','<p class="form-copy">対象の未適用予約が更新されています。</p>',null);return;}
      present('料金変更の予約取消',`<p class="ops-highlight">${escape(item.name)} ｜ ${escape(row.effectiveFrom)} ｜ ${yen(row.price)}</p><p class="form-copy">未適用の予約を取り消し、取消の履歴を保存します。同じ日の差替前の版は復活しません。実施済み伝票や料金履歴は変更しません。</p>${operationReason({title:'予約取消理由'})}`,'予約を取り消す',{style:'ops-modal'});return;
    }
    case 'cast-rate-settings':
      modal.rateCastId=state.cast.some(row=>row.id===modal.rateCastId)||castRateBook(state,modal.rateCastId)?modal.rateCastId:state.cast[0]?.id??state.castRateHistory?.[0]?.castId;
      present('適用日別のキャスト歩合',renderCastRateSettings(state,modal,{escape,label,button,operationReason,permittedAction,historyOmitted:cloudState.liveScope?.omittedFields?.includes('settings.rule-history')}),state.cast.some(row=>row.id===modal.rateCastId)?'個人歩合の適用日を保存':null,{style:'ops-modal'});return;
    case 'cast-rate-cancel': {
      const person=state.cast.find(row=>row.id===modal.rateCastId),row=pendingCastRateVersions(castRateBook(state,modal.rateCastId)).find(row=>row.id===modal.rateVersionId);
      if(!person||!row){present('個人歩合の予約取消','<p class="form-copy">対象の未適用予約が更新されています。</p>',null);return;}
      present('個人歩合の予約取消',`<p class="ops-highlight">${escape(person.name)} ｜ ${escape(row.effectiveFrom)}<br>${escape(castRateLabel(row.override))}</p><p class="form-copy">予約の取消記録を保存します。実施済みの注文・確定歩合は変更しません。</p>${operationReason({title:'予約取消理由'})}`,'予約を取り消す',{style:'ops-modal'});return;
    }
    case 'calculation-settings':
      present('税とサービス料の計算設定',renderCalculationSettings(),'計算設定を保存',{style:'ops-modal'});
      return;
    case 'ops-notices':
      present('営業のお知らせ',renderOperationalNotices(),null,{style:'ops-modal'});
      return;
    case 'set-schedule':
      present('セット料金・フリータイム',renderInitialSetSchedule(state,{escape,yen}),'セット料金設定を保存',{style:'ops-modal modal-wide'});
      return;
    case 'ops-guide':
      present('操作ガイド',`${label('操作を検索','<input type="search" name="guideSearch" placeholder="例　レシートを印刷したい" autocomplete="off" maxlength="80">')}
        ${!cloudState.store && !demoPractice ? renderPracticeEntry() : ''}
        <section class="ops-guide-answer" data-guide-answer aria-live="polite" hidden><strong></strong><p></p></section>
        <div data-guide-results aria-live="polite">${guideList('')}</div>`,null,{style:'ops-modal'});
      return;
    case 'cast-clock-in':
      present('出勤を打刻','<p class="form-copy">現在の時刻を出勤時刻として記録します。</p>','出勤を確定',{style:'ops-modal'});
      return;
    case 'cast-clock-out':
      present('退勤を打刻',`<p class="form-copy">現在の時刻を退勤時刻として記録します。</p>
        ${label('休憩時間（分）','<input type="number" name="castBreakMinutes" min="0" max="1440" step="1" inputmode="numeric" value="0" required>')}`,
        '退勤を確定',{style:'ops-modal'});
      return;
    case 'cast-request-shift':
      present('勤務希望を送る',renderCastShiftRequest(modal.date,{escape}),'勤務希望を送信',{style:'ops-modal'});
      return;
    case 'cast-request-pay':
      present('日払いを申請',`${modal.dailyPayLimit ? `<p class="form-copy">申請目安 ${yen(modal.dailyPayLimit.limit)}</p>` : ''}
        ${label('申請額（円）','<input type="number" name="dailyPayAmount" min="1" max="100000000" step="1" required inputmode="numeric">')}
        ${operationReason({title:'申請メモ（任意）',required:false})}`,'日払い申請を送信',{style:'ops-modal'});
      return;
    case 'attendance-review': {
      const entry = listCastAttendance(state).find(({id})=>id === modal.attendanceId);
      const person = [...state.cast,...(state.archivedCast ?? [])].find(({id})=>id === entry.castId);
      present('勤怠を確認',`<div class="modal-context">${icon('clock',16)}<strong>${escape(person?.name ?? entry.castId)}</strong>
        <span>${escape(entry.date)}${entry.minutes != null ? ` ／ 実働 ${entry.minutes}分` : ' ／ 勤務中'}</span></div>
        ${label('確認結果',`<select name="attendanceDecision">${entry.status === 'pending' ? '<option value="approve">承認</option>' : ''}<option value="reject">却下</option></select>`)}
        ${operationReason({title:'確認理由（却下時は必須）',required:false})}`,'確認結果を保存',{style:'ops-modal'});
      return;
    }
    case 'attendance-editor': {
      const entry = listCastAttendance(state).find(({id})=>id===modal.attendanceId);
      present(entry ? '勤怠を訂正' : '勤怠を代理登録',renderManagedAttendance(state,entry,{escape,icon,date:operationBusinessDate(state)}),
        '勤怠を保存',{style:'ops-modal modal-wide'});
      return;
    }
    case 'attendance-batch': {
      if (modal.batchRows) {
        const body = modal.batchRows.length ? renderAttendanceBatchRows(modal.batchDate,modal.batchRows,{escape})
          : '<p class="form-copy">この営業日に記録できる勤務者がいません。店舗管理者が勤務者を登録してください。</p>';
        present('勤怠の一括登録・訂正',`${button('営業日を変更','attendance-batch-back',{glyph:'arrow-left',tone:'quiet'})}${body}`,
          modal.batchRows.length ? '選択した勤怠を保存' : null,{style:'ops-modal modal-wide'});
      } else present('勤怠の一括登録・訂正',label('営業日',`<input type="date" name="batchDate" value="${escape(modal.batchDate)}"
        max="${operationBusinessDate(state)}" required>`),'勤務者を表示',{style:'ops-modal'});
      return;
    }
    case 'attendance-staff-editor': {
      const entry = getStaffLabor(state).attendance.find(({id})=>id === modal.staffAttendanceId);
      present(entry ? '勤務を訂正' : '勤務を記録',renderStaffAttendanceForm(state,entry,{escape,date:businessDate(Date.now(),registerCutoff(state))}),'勤務を保存',{style:'ops-modal'});
      return;
    }
    case 'attendance-staff-void': {
      const entry = getStaffLabor(state).attendance.find(({id})=>id === modal.staffAttendanceId);
      present('勤務を取り消す',`<p class="form-copy">${escape(entry.date)}の${escape(entry.personName)}の勤務を取り消します。</p>
        ${operationReason({title:'取消理由'})}`,'勤務を取り消す',{style:'ops-modal'});
      return;
    }
    case 'labor-person': {
      const person = getStaffLabor(state).people.find(({id})=>id === modal.staffPersonId);
      present(person ? '勤務者を編集' : '勤務者を登録',renderStaffPersonForm(state,person,{escape}),'勤務者を保存',{style:'ops-modal'});
      return;
    }
    case 'labor-rate': {
      const person = getStaffLabor(state).people.find(({id})=>id === modal.staffPersonId);
      present('勤務者の時給を登録',renderStaffRateForm(state,person,{escape}),'時給を保存',{style:'ops-modal'});
      return;
    }
    case 'staff-payroll-own-clock-in':
    case 'staff-payroll-own-clock-out': {
      const title = modal.type.endsWith('-in') ? '出勤' : '退勤';
      present(`${title}を記録`,`<p class="form-copy">現在の時刻を${title}として記録します。</p>`,`${title}する`,{style:'ops-modal'});
      return;
    }
    case 'staff-payroll-draft': {
      const {person,month} = modal.staffPayrollSelection;
      const draft = getStaffPayrollDraft(state,person.id,month);
      present(`${escape(month)}の給与下書き`,renderStaffPayrollDraft(draft,{escape,icon,button}),'下書きを保存',{style:'ops-modal modal-wide'});
      return;
    }
    case 'staff-payroll-finalize':
      present('従業員の給与を確定',renderStaffPayrollFinal(modal.staffPayrollPreview,{escape,yen}),'確定する',{style:'ops-modal'});
      return;
    case 'staff-payroll-templates':
      present('従業員の計算テンプレート',renderStaffPayrollTemplates(state,modal.staffPayrollSelection.person,{escape,button}),
        '割り当てを保存',{style:'ops-modal modal-wide'});
      return;
    case 'staff-payroll-managed-batch':
      present('従業員の確定明細を一括出力',renderStaffPayrollBatch(modal.staffPayrollSelection,{escape}),'ZIPを保存する',{style:'ops-modal'});
      return;
    case 'staff-payroll-range':
      present('従業員の給与を日付指定で集計',renderStaffPayrollRange({...modal.staffPayrollSelection,range:modal.range,result:modal.result},
        {escape,yen,button}),'集計する',{style:'ops-modal'});
      return;
    case 'staff-payroll-rate': {
      const {person,month} = modal.staffPayrollSelection;
      present('従業員の時給',`<p class="form-copy">${escape(person.name)}の時給を、指定した営業日から適用します。</p><div class="form-grid">
        ${label('適用開始日',`<input type="date" name="staffRateDate" value="${escape(month)}-01" required>`)}
        ${label('時給（円）','<input type="number" name="staffHourlyRate" min="0" max="100000000" step="1" inputmode="numeric" required>')}</div>`,
      '時給を保存',{style:'ops-modal'});
      return;
    }
    case 'payroll-employee':
      present('従業員台帳',payrollUI.renderEmployeeProfile(state,modal.selection.castId,{escape}),'台帳を保存',{style:'ops-modal modal-wide'});
      return;
    case 'payroll-attendance-items':
      present('勤怠項目',payrollUI.renderAttendanceItems(state,{escape,icon}),'勤怠項目を保存',{style:'ops-modal modal-wide'});
      return;
    case 'payroll-carry-setting':
      present('確定給与の繰越設定',`<p class="form-copy">過去月の確定給与に影響する会計訂正を、元月の確定明細を保存したまま、現在以降の最初の未確定給与月の調整として記録します。元月の計算式・変数・勤怠を保存し、商品別実績や個人売上の訂正差額にも対応します。元伝票と確定時実績を照合できない場合や同月訂正は対象外です。</p><label class="field"><input type="checkbox" name="carryEnabled" ${state.payrollCarryEnabled?'checked':''}>前月以前の給与差額を自動繰越する</label><label class="field"><span>変更理由</span><textarea name="reason" required maxlength="120"></textarea></label>`,'保存する');break;
    case 'payroll-settings':
      present('給与設定',payrollUI.renderPayrollSettings(state,{escape,icon}),'給与設定を保存',{style:'ops-modal modal-wide'});
      return;
    case 'payroll-variables':
      present('給与の個人別変数',payrollUI.renderPayrollVariables(state,modal.selection.castId,{escape,icon}),
        '変数を保存',{style:'ops-modal modal-wide'});
      return;
    case 'payroll-batch':
      present('確定明細を一括出力',payrollUI.renderPayrollBatch(state,modal.selection,{escape}),'出力する',{style:'ops-modal'});
      return;
    case 'payroll-range':
      present('日付指定の給与集計',payrollUI.renderPayrollRange(state,modal,{escape,icon,yen}),'集計する',{style:'ops-modal modal-wide'});
      return;
    case 'payroll-templates':
      present('給与の計算テンプレート',payrollUI.renderPayrollTemplates(state,modal.selection,{escape,icon}),
        modal.selection.castId ? '割り当てを保存' : '',{style:'ops-modal modal-wide'});
      return;
    case 'payroll-template-editor': {
      const template = getPayrollTemplates(state).find(({id}) => id === modal.templateId);
      present(template ? 'テンプレートを編集' : 'テンプレートを追加',payrollUI.renderPayrollTemplateEditor(template,{escape,icon,state,variables:getPayrollVariables(state)}),
        'テンプレートを保存',{style:'ops-modal modal-wide'});
      return;
    }
    case 'payroll-template-remove': {
      const template = getPayrollTemplates(state).find(({id}) => id === modal.templateId);
      present('テンプレートを削除',`<p class="form-copy">「${escape(template.name)}」を削除します。</p>`,'削除する',{style:'ops-modal'});
      return;
    }
    case 'shift-approve':
      present('勤務希望を確認・承認',renderShiftReview(state,modal.shiftRequest,{escape}),'勤務希望を承認',{style:'ops-modal'});
      return;
    case 'shift-batch':
      present('シフトを一括登録',renderShiftBatch(state,{date:modal.shiftDate,escape}),'まとめて登録',{style:'modal-wide'});
      return;
    case 'shift-editor':
      present(modal.shiftId ? 'シフトを編集' : 'シフトを登録',renderShiftEditor(state,{shiftId:modal.shiftId,date:modal.shiftDate,escape}),
        'シフトを保存',{style:'ops-modal'});
      return;
    case 'shift-remove':
      present('シフトを削除','<p class="form-copy">選択したシフトを予定表から削除します。</p>','削除する',{style:'ops-modal'});
      return;
    case 'payroll-help-rate':
      present('ヘルプ手当の時給版を登録',renderHelpRateForm(state,{escape}),'時給版を保存',{style:'ops-modal'});return;
    case 'payroll-help-review': {
      const view=renderHelpReviewForm(state,modal.assignmentId,{escape,yen});
      if(!view){present('ヘルプ接客の確認','<p class="form-copy">終了済みで未確定の接客を選択してください。</p>',null,{style:'ops-modal'});return;}
      modal.expectedRevision??=view.revision;present('ヘルプ接客の確認・審査',view.body,'審査結果を保存',{style:'ops-modal'});return;
    }
    case 'scope-cast-payroll-template':
      present('既存テンプレートを割り当て',payrollUI.renderScopedCastPayrollTemplate(state,modal.selection,{escape}),'割り当てを保存',{style:'ops-modal'});
      return;
    case 'payroll-rate':
      present('時給を登録',payrollUI.renderPayrollRate(state,modal.selection,{escape}),'時給を保存',{style:'ops-modal'});
      return;
    case 'payroll-draft': {
      const {month,castId} = modal.selection;
      const draft = getPayrollDraft(state,month,castId) ?? {month,work:[{}],allowances:[],deductions:[],manualAdvance:0};
      present('給与の下書き',payrollUI.renderPayrollDraft(draft,{escape,icon}),'下書きを保存',{style:'ops-modal modal-wide'});
      return;
    }
    case 'payroll-finalize': {
      const {month,castId} = modal.selection;
      const draft = getPayrollDraft(state,month,castId);
      let pay;
      try {
        if(cloudState.liveScope){
          const checked=currentScopedCastPayrollResult();
          if(checked?.status!=='draft'||!checked.pay||checked.pay.helpCompensation?.pendingCount||checked.pay.net<0){
            present('給与を確定','<p class="form-copy">最新の給与試算をもう一度取得してください。</p>',null,{style:'ops-modal'});return;
          }
          pay=checked.pay;modal.expectedPayrollRevision=checked.revision;
        }else pay = previewPayroll(state,draft);
      } catch (error) {
        if (!(error instanceof MissingPayrollRateError)) throw error;
        present('給与を確定',`<p class="form-copy">${escape(error.message)}</p>
          ${button('時給を登録','payroll-rate',{glyph:'wallet'})}`,null,{style:'ops-modal'});
        return;
      }
      modal.expectedNet = pay.net;
      present('給与を確定',`<div class="result-bar"><span>${escape(month)} ／ ${escape(pay.castName)}</span><strong>${yen(pay.net)}</strong></div>
        <p class="form-copy">確定時点の金額を支給明細として保存します。訂正が必要な場合は、翌月の手当または控除で調整してください。</p>`,
        '確定して明細を保存',{style:'ops-modal'});
      return;
    }
    case 'payroll-request-pay':
      present('日払いを申請登録',payrollUI.renderDailyPayRequest(state,modal.selection,{yen}),'申請を保存',{style:'ops-modal'});
      return;
    case 'payroll-review-pay': {
      const entry = getPayrollDailyPays(state).find(({id}) => id === modal.dailyPayId);
      const {limit,committed} = getDailyPayLimit(state,entry.month,entry.castId);
      present('日払い申請を確認',`<div class="result-bar"><span>${escape(entry.castName)}</span><strong>${yen(entry.amount)}</strong></div>
        ${committed > limit ? `<p class="ops-highlight">日払いの目安 ${yen(limit)} を超えています。理由を記録してください。</p>` : ''}
        ${label('審査結果',`<select name="dailyPayDecision">${entry.status === 'requested' ? '<option value="approve">承認</option>' : ''}<option value="reject">却下</option></select>`)}
        ${operationReason({title:'審査理由',required:false})}`,'審査結果を保存',{style:'ops-modal'});
      return;
    }
    case 'payroll-pay': {
      const entry = getPayrollDailyPays(state).find(({id}) => id === modal.dailyPayId);
      const vaultOptions = cashAccountOptions(state,'vault').map((vault) => `<option value="${escape(vault.id)}">
        金庫 ${escape(vault.name)} ／ ${yen(vaultBalance(state,vault))}</option>`).join('');
      present('日払いの支給を記録',`<div class="result-bar"><span>${escape(entry.castName)}</span><strong>${yen(entry.amount)}</strong></div>
        ${label('支給元',`<select name="dailyPayMethod"><option value="cash">レジ現金</option>${vaultOptions}<option value="bank">振込</option></select>`,
          '実際に支払った金額を、選択した支給元から記録します。')}
        <label class="inline-check"><input type="checkbox" name="printDailyPayReceipt">確定後に受領書を印刷する</label>`,
        '支給を確定',{style:'ops-modal'});
      return;
    }
    case 'demo':
      if (demoPractice) {
        present('体験クエスト','<p class="form-copy">体験クエストの練習中です。</p>' + button('練習を終了','practice-stop'),null,{style:'ops-modal'});
        return;
      }
      present('サンプル操作',`${renderPracticeEntry()}<p class="form-copy">開店から試すと、現在の卓配置と店舗設定で営業をやり直せます。ほかのサンプルを選ぶと、店舗設定・卓配置・操作履歴がサンプルの初期状態に戻ります。</p><div class="demo-options">${button('30卓の要対応ホールを試す','demo-floor-attention',{glyph:'bell',tone:'primary'})}${button('来店から退店まで試す','demo-visit',{glyph:'table',tone:'primary'})}${button('日報からレジ締めまで試す','demo-report-close',{glyph:'wallet',tone:'primary'})}${button('開店から試す','demo-start',{glyph:'power'})}${button('営業中のサンプルを読み込む','demo-live',{glyph:'refresh'})}${button('入出金と日報を試す','demo-cash',{glyph:'cash'})}${button('レジ締めを試す','demo-register',{glyph:'wallet'})}${button('監査ログを試す','demo-audit',{glyph:'history'})}${button('役職・権限を試す','demo-roles',{glyph:'users'})}${button('期間集計とCSVを試す','demo-reports',{glyph:'download'})}${button('歩合・成績を試す','demo-commission',{glyph:'users'})}${button('滞在・指名分析を試す','demo-analytics',{glyph:'chart'})}${button('営業確認・異常候補を試す','demo-alerts',{glyph:'alert'})}${button('自動延長とカード会計を試す','demo-billing',{glyph:'clock'})}${button('給与・日払いを試す','demo-payroll',{glyph:'wallet'})}${button('ヘルプ接客手当を試す','demo-help-pay',{glyph:'wallet'})}${button('確定給与の繰越調整を試す','demo-payroll-carry',{glyph:'wallet'})}${button('実績・計算式連動の給与訂正を試す','demo-payroll-carry-advanced',{glyph:'wallet'})}${button('勤怠・人件費を試す','demo-labor',{glyph:'users'})}${button('シフトを試す','demo-shifts',{glyph:'calendar'})}${button('予約・来店待ちを試す','demo-bookings',{glyph:'calendar'})}${button('付け回しを試す','demo-rotation',{glyph:'users'})}${button('勤務中キャストで注文を試す','demo-cast-duty',{glyph:'users'})}${button('顧客のお知らせを試す','demo-customer-notices',{glyph:'bell'})}${button('ボトルキープを試す','demo-bottles',{glyph:'box'})}${button('顧客分析・ランクを試す','demo-customer-insights',{glyph:'chart'})}</div>
        <section aria-labelledby="demo-role-label"><h3 id="demo-role-label">デモの権限</h3><p class="form-copy">現在の権限は${escape(currentRoleLabel())}です。同じデモデータで役割を切り替えて確認できます。</p><div class="ops-actions">${['admin','manager','staff','cast'].map((role) =>
          button(`${cloudLabels[role]}で試す`,'demo-role',{id:role,tone:!currentProfileId()&&role===demoRole?'primary':'secondary'})).join('')}
          ${Object.entries(state.rolePolicy?.custom ?? {}).map(([id,{label}]) => button(`${escape(label)}で試す`,'demo-role',
            {id,tone:currentProfileId()===id?'primary':'secondary'})).join('')}</div></section>`,null,{style:'ops-modal'});
      return;
    case 'open': {
      const current = businessDate(Date.now(),registerCutoff(state));
      const latest = cloudState.liveScope?.closedDates.at(-1) ?? state.closedDays[0]?.date;
      const suggested = latest && current <= latest ? new Date(Date.parse(latest)+86400000).toISOString().slice(0,10) : current;
      const register = getRegisterSettings(state);
      present('開店処理',`<p class="form-copy">営業時間 ${register.hoursStart}〜${register.hoursEnd}</p><div class="form-grid">
        ${label('営業日',`<input name="date" type="date" required value="${suggested}">`,`営業日の切替は${register.cutoff}です。`)}
        ${label('釣銭準備金（円）',`<input name="openingCash" type="number" min="0" step="1" required value="${scopedOpeningCash(state,cloudState.liveScope,suggested)}" inputmode="numeric">`)}</div>${cloudState.liveScope?'<p class="form-hint">分割営業では前回の締め済み営業日より後の日付を指定してください。</p>':''}`,'開店を確定');
      return;
    }
    case 'seat': {
      const booking=modal.floorBookingId?getFloorBooking(state,modal.floorBookingId):null;
      if (modal.floorBookingId && (!isActiveBooking(booking)||booking.date!==state.day.date)) {
        present('来店登録','<p class="form-copy">予約・待機の状態が変更されました。一覧を開き直してください。</p>',null);return;
      }
      const first = modal.tableId ? [modal.tableId] : booking?.tableIds.filter(id=>state.tables.some(t=>t.id===id)&&!getTicketForTable(state,id)) ?? [];
      const {id:initialSetId} = initialSetForSeat(state,modal.tableId);
      const options = getAvailableInitialSets(state).map((item)=>{
        const cutoff=freeTimeCutoff(state,item.id);
        return `<option value="${escape(item.id)}" ${item.id===initialSetId?'selected':''}>${escape(item.name)}${cutoff?` · フリータイム ${cutoff}まで`:item.name.includes(`${item.duration}分`)?'':` · ${item.duration}分`} · ${yen(item.price)}/人</option>`;
      }).join('');
      const customerChoice = currentRoleAllows('customers') ? customerUI.renderSeatCustomer(
        customerWorkspaceState(),customerUIApi(),{query:modal.seatCustomerQuery ?? '',selected:modal.seatGuestIds ?? []})
        + (cloudState.coldOffline ? '<p class="field-help">端末に保存した顧客を表示します。表示名・ふりがなで検索できます。</p>' : '') : '';
      const tablePicker=seatPicker(first,{primary:modal.tableId});
      const visitContext=visitHeader(modal.visitReturn);
      present('来店登録',`${booking?`<p class="form-copy">${escape(booking.alias)} ・ ${booking.guests}名${booking.visitType==='vip'?' · VIP希望（初回セットで料金を確認）':''}</p>`:''}<div class="form-grid">${label('来店人数',`<input name="guests" type="number" min="1" max="100" step="1" value="${booking?.guests??2}" required inputmode="numeric"${booking?' readonly':''}>`)}${label('初回セット',`<select name="setId" aria-describedby="seat-set-hint" required>${options}</select>`,'<span id="seat-set-hint" role="status"></span>')}</div>${booking?tablePicker:''}${customerChoice}
        <details class="arrival-time-detail"><summary>来店時刻を指定</summary>${label('実際の来店日時（日本時間）',
          '<input type="datetime-local" name="arrivedAt">','未入力の場合は、登録した時刻を使います。')}</details>
        ${booking?button('予約・待機一覧へ戻る','floor-queue',{tone:'quiet'}):tablePicker}
        <p class="field-help">同じグループで複数卓を使う場合は、追加の卓も選択します。伝票・残り時間・会計は全卓で共有します。</p>`,'来店を確定',{style:'modal-wide',headingContext:visitContext});
      refreshSeatSet();
      return;
    }
    case 'ticket-split':
    case 'ticket-merge':
    case 'ticket-partial-settle': {
      const mode=modal.type==='ticket-partial-settle'?'partial':modal.type==='ticket-split'?'split':'merge';
      const result=renderTicketTransfer(state,ticket,mode,{escape,yen,label,reason:operationReason({title:'操作理由'})});
      present(mode==='partial'?'同卓先行会計':mode==='split'?'伝票を分割':'伝票を統合',headline+result.body+checkoutReturnButton(),
        result.available?(mode==='partial'?'先行会計・退店を確定':mode==='split'?'分割を確定':'統合を確定'):null,{style:'modal-wide individual-checkout-dialog'});
      refreshTicketTransfer();
      return;
    }
    case 'move':
      present('卓移動・連結',`${headline}<p class="form-copy">移動先または追加する卓を選択してください。チェックを外した卓は、確定時に空席になります。</p>${seatPicker(ticket.tableIds,{ticketId:id})}`,'卓の変更を確定',{style:'modal-wide'});
      return;
    case 'order': {
      const context=visitHeader(modal.visitReturn,ticket);
      present('注文を追加',`<div class="np-order-context">${context?button('伝票に戻る','dismiss',{glyph:'arrow-left',tone:'quiet'}):headline}${renderOrderOther(ticket)}</div>
        <div class="np-order-main" data-order-view="${modal.orderView}">
          <div class="np-order-catalog">${renderOrderFilters(getOrderCategories(state),modal.category,modal.search,{escape,button,icon})}
            <div id="order-products">${renderProducts()}</div>
            <div data-order-resume${modal.product?'':' hidden'}>${button('編集中の商品を開く','order-editor',{tone:'secondary'})}</div></div>
          <div class="np-order-editor">${button('商品一覧に戻る','order-catalog',{glyph:'arrow-left',tone:'quiet'})}
            <div id="order-selection">${renderProductDetails()}</div></div>
          <section class="np-order-review" id="order-review" aria-label="注文内容">
            ${button('商品を選ぶ','order-catalog',{glyph:'arrow-left',tone:'quiet'})}
            <div id="order-cart">${renderOrderCart()}</div><div data-order-pending></div>
            <p class="field-help" data-order-empty>商品を選ぶと、ここで注文内容を確認できます。</p></section>
        </div>
        <div id="order-draft-status" aria-live="polite"></div><div id="order-service-preview" role="status"></div>`,'注文を確定',
      {style:'modal-wide np-order-dialog',headingContext:context,footerLeading:renderOrderReviewButton({button})});
      dialog.querySelector('#submit-dialog').formNoValidate=true;
      if(modal.orderDraftRaw){modal.orderDraftAdjusted=restoreOrderForm(dialog.querySelector('form'),modal.orderDraftRaw)||(!dialog.querySelector('[name=quantity]')&&Boolean(modal.product));}
      modal.orderInitialRaw=captureOrderForm(dialog.querySelector('form'));
      showOrderView(modal.orderView,{focus:false});
      updateOrderServicePreview();
      updateOrderDraftBanner();
      return;
    }
    case 'extend':
    case 'extend-overdue': {
      const overdue=modal.type==='extend-overdue',now=Date.now();
      const context=visitHeader(modal.visitReturn??visitOrigin(ticket.id),ticket);
      const options=extensionPlans().flatMap(plan=>{
        const count=overdue?getOverdueExtensionCount(ticket,plan,now):1;
        if(count<1||count>maxOverdueExtensionCount)return [];
        const command={type:overdue?'extendOverdue':'extend',ticketId:id,menuId:plan.id,...(overdue&&{expectedCount:count})};
        try{
          const preview=apply(state,command,now);
          return [{plan,count,endsAt:preview.tickets.find(row=>row.id===id).endsAt,total:quote(preview,id).total}];
        }catch{return [];}
      });
      const planId=options.some(({plan})=>plan.id===modal.extensionId)?modal.extensionId:options[0]?.plan.id;
      modal.extensionBeforeTotal=q.total;
      modal.extensionTotalsByPlan=new Map(options.map(({plan,total})=>[plan.id,total]));
      if(overdue)modal.overdueExtensionCounts=new Map(options.map(({plan,count})=>[plan.id,count]));
      const choices=options.map(({plan,count,endsAt,total})=>
        `<label class="extend-option"><input type="radio" name="extensionId" value="${escape(plan.id)}"${plan.id===planId?' checked':''}>
          <span><strong>${escape(plan.name)}</strong><small>${plan.duration}分${overdue?` × ${count}回`:''} · 終了予定 ${dateTime.format(endsAt)}</small></span>
          <span><strong class="money">${paymentDifference(total-q.total,yen)}</strong><small>延長後 ${yen(total)}</small></span></label>`).join('');
      const hint=overdue?`終了予定 ${dateTime.format(ticket.endsAt)} からの超過分を、プランの時間単位で切り上げます。`
        :'追加額には人数分の料金、指名料、サービス料・税が含まれます。';
      const body=choices?`<fieldset class="choices extend-choices"><legend class="sr-only">延長プラン</legend>${choices}</fieldset>
        <p class="form-copy">${hint}</p><div id="extension-mix">${renderExtensionMix(ticket,planId,modal.extensionMix)}</div>
        ${overdue?'':`<div class="ops-actions">${button('延長見積書','extension-quote',{glyph:'printer'})}</div>`}`
        :'<p class="form-copy">現在適用できる延長プランがありません。伝票や終了時刻を確認してください。</p>';
      present(overdue?'超過分を一括延長':'セットを延長',body,planId?(overdue?'一括延長を確定':'延長を確定'):null,
        {style:'np-extension-dialog',headingContext:context,fixedSummary:renderExtensionTotals(q.total,yen),
          footerLeading:modal.visitReturn?button('伝票に戻る','dismiss',{glyph:'arrow-left',tone:'quiet'}):undefined});
      updateExtensionMixPreview();
      return;
    }
    case 'seat-history': {
      const history = ticket.tableHistory ?? [];
      present('使用卓の履歴', `${headline}${history.length ? `<ol class="seat-history">${history.map((entry) => `<li><span class="metric-icon">${icon('table',17)}</span><div><strong>${escape(tableName(entry.tableId))}</strong><p>${dateTime.format(entry.attachedAt)} 〜 ${entry.releasedAt ? dateTime.format(entry.releasedAt) : '使用中'} · JST</p></div></li>`).join('')}</ol>` : '<p class="form-copy">この伝票の使用卓履歴はありません。</p>'}`, null);
      return;
    }
    case 'deposit':
    case 'edit-deposit': {
      const entry = currentDeposit();
      if (modal.type === 'edit-deposit' && !entry) {
        present('前受金を訂正','<p class="form-copy">前受金が見つかりません。伝票を開き直してください。</p>',null);
        return;
      }
      present(entry ? '前受金を訂正' : '前受金を登録',`${headline}<p class="form-copy">残りのお支払いは <strong>${yen(q.remaining)}</strong> です。</p>
        <div class="form-grid">${label('支払方法',methodSelect('depositMethod',entry?.method))}
        ${label('会計に充当する額（円）',`<input name="depositAmount" type="number" min="1" max="${q.remaining + (entry?.amount ?? 0)}" value="${entry?.amount ?? ''}" required inputmode="numeric" placeholder="3000">`)}</div>
        <div class="payment-brand-fields" data-deposit-brand-fields>${renderPaymentBrandFields({method:entry?.method ?? 'cash',brandId:savedDepositPaymentTerms},entry,'deposit')}</div>
        <div class="card-fee-preview" data-deposit-fee-preview aria-live="polite" hidden></div>
        ${label('前受金メモ（任意）',`<input name="depositMemo" maxlength="120" value="${escape(entry?.memo ?? '')}">`)}
        ${entry ? operationReason({title:'訂正理由'}) : ticket.deposits.length ? `<ul class="deposit-list">${ticket.deposits.map((row)=>
          `<li><span>${escape(row.brandName || tenderMethods[row.method])} · ${yen(depositGrossAmount(row))}${row.cardFee ? `（加算 ${yen(row.cardFee)}）` : ''}${row.memo ? ' ／ ' + escape(row.memo) : ''}</span>
            <div class="ops-actions">${button('訂正','edit-deposit',{id:row.id})}${button('取消','cancel-deposit',{id:row.id,tone:'danger'})}</div></li>`).join('')}</ul>` : ''}`,
        entry ? '訂正を保存' : '前受金を確定');
      updateDepositPreview();
      return;
    }
    case 'personal-sales-adjustment': {
      if(ticket?.status!=='open'||state.day.status!=='open'||!permittedAction('personal-sales-adjustment')){
        present('個人売上を調整','<p class="form-copy">調整できる会計前の伝票を選択してください。</p>',null);
        return;
      }
      const people = getAdjustablePersonalSalesPeople(state,ticket);
      present('個人売上を調整',headline + renderPersonalSalesAdjustment(ticket,people,q.commission,{escape,yen,selectedCast:modal.commissionCast}),
        people.length ? '調整を記録' : null,{style:'ops-modal'});
      return;
    }
    case 'discount':
      present('値引きを設定',headline + renderDiscountForm({ticket,subtotal:getTicketDiscountableSubtotal(q),priceMode:q.priceMode,
        limit:getManagerDiscountLimit(state),role:currentRole(),reasonCodes:discountReasonCodes,
        defaultPersonalMode:getCalculationSettings(state).personalSalesDiscountMode},{escape,yen}) + checkoutReturnButton(),
      currentRole() === 'manager' ? '値引きを保存・申請' : '値引きを確定',{style:'ops-modal'});
      return;
    case 'discount-review':
    case 'discount-reject': {
      const request = ticket.discountRequest;
      if (!request || request.id !== modal.requestId) { present('値引き申請','<p class="form-copy">この申請は更新されています。伝票から開き直してください。</p>',null); return; }
      const rejecting = modal.type === 'discount-reject';
      const sameSubtotal = getTicketDiscountableSubtotal(q) === request.subtotal;
      const body = `${headline}<div class="result-bar"><span>申請額</span><strong>${yen(request.amount)}</strong></div>
        <p class="form-copy">${escape(discountReasonCodes[request.reasonCode])} · ${escape(request.reason)}</p>
        <p class="field-help">申請者 ${escape(request.actor?.label)} · 申請時の小計 ${yen(request.subtotal)}</p>
        <p class="field-help">${personalSalesDiscountModes[request.personalSalesMode] ?? personalSalesDiscountModes.reflect}</p>
        ${!rejecting && !sameSubtotal ? '<p class="ops-highlight">明細の小計が変わりました。却下してから、現在の小計で申請し直せます。</p>' : ''}
        ${operationReason({title:rejecting?'却下理由':'承認メモ（任意）',required:rejecting})}
        ${rejecting ? '' : button('却下する','discount-reject',{id,tone:'danger'})}`;
      present(rejecting?'値引き申請を却下':'値引き申請の確認',body,
        rejecting?'却下を確定':sameSubtotal ? '値引きを承認' : null,{style:'ops-modal'});
      return;
    }
    case 'terminal-settings':
      present('端末決済の結果確認設定',renderTerminalSettings(state,{escape,yen}),'設定を保存');return;
    case 'terminal-result':case 'terminal-reverse': {
      const plan=getTerminalPlan(state,modal.planId),attempt=plan?.attempts.find(row=>row.id===modal.attemptId);
      if(!plan||!attempt){present('端末決済照合','<p>確認記録が変更されました。</p>',null);return;}
      present(modal.type==='terminal-reverse'?'外部決済の取消照合':'端末決済の結果照合',renderTerminalResult(plan,attempt,{escape,yen,reverse:modal.type==='terminal-reverse'}),'照合結果を記録',{style:'ops-modal'});return;
    }
    case 'terminal-abandon':
      present('端末決済の確認を解除','<p class="form-copy">確認中・成功済みの外部取引がない場合のみ解除できます。未確定の会計内訳を編集可能にします。</p>'+operationReason({title:'解除理由'}),'確認を解除する');return;
    case 'settle': {
      if(ticket?.status!=='open'||ticket.discountRequest){
        present('お会計','<p class="form-copy">伝票が更新されました。会計を開き直してください。</p>',null,{style:'np-checkout-dialog'});return;
      }
      const headingContext=visitHeader(modal.visitReturn??visitOrigin(ticket.id),ticket);
      const back=modal.visitReturn?button('伝票に戻る','dismiss',{glyph:'arrow-left',tone:'quiet'}):undefined;
      const plan=openTerminalPlan(state,id);
      if(plan){
        const ready=terminalPlanReady(plan);
        present('お会計・端末決済確認',(ready&&getCashPaymentAmount(planPayments(plan))>0?renderCheckoutCash(modal.cashReceived,{escape,button}):'')
          +renderTerminalPlan(plan,{escape,yen,button,isAdmin:currentRole()==='admin'}),
        ready?'会計を確定':null,{style:'individual-checkout-dialog np-checkout-dialog',headingContext,footerLeading:back,
          fixedSummary:renderCheckoutTotal({due:plan.due,fee:plan.fee,deposit:q.deposit},yen)});
        updatePaymentNote();
        return;
      }
      const split=modal.splitPayments||modal.individualCheckout;
      const paymentRows=q.remaining>0?`${split?`<section class="np-checkout-split" aria-label="支払内訳">
        ${modal.individualCheckout?renderIndividualCheckoutControls(ticket,q.remaining,modal.individualCheckout,{yen,button}):''}
        <div id="payment-rows">${modal.payments.map((entry,index)=>renderPayment(entry,index)).join('')}</div>
        <div class="ops-actions">${button('支払方法を追加','add-payment',{glyph:'plus',tone:'secondary'})}
          ${modal.individualCheckout?'':button('支払いを1件に戻す','checkout-simple',{tone:'quiet'})}</div></section>`
        :renderCheckoutMethodPicker(modal.payments[0].method,{button})
          +`<div id="payment-rows">${renderPayment(modal.payments[0],0,true)}</div>`}
        <div id="card-fee-preview" class="card-fee-preview" aria-live="polite" hidden></div>
        <div id="payment-note" class="result-bar" aria-live="polite" hidden></div>
        ${renderCheckoutCash(modal.cashReceived,{escape,button})}
        <p class="np-checkout-helper" data-checkout-terminal-note hidden></p>`
        :'<p class="np-checkout-helper">追加のお支払いはありません。会計を確定できます。</p>';
      present('お会計',paymentRows
        +`<details class="np-checkout-details"><summary>金額の内訳${icon('chevron-down',16)}</summary>${totalRows(q,{large:true,balanceLabel:'今回のお支払い額（加算前）'})}</details>`
        +(isVisitAutoExtensionPaused(ticket)?renderVisitAutoExtensionPaused({icon}):'')+renderCheckoutOther(ticket,q),
      '会計を確定',{style:'individual-checkout-dialog np-checkout-dialog',headingContext,footerLeading:back,
        fixedSummary:renderCheckoutTotal({due:q.remaining,deposit:q.deposit},yen)});
      updatePaymentNote();
      return;
    }
    case 'depart': {
      const context=visitHeader(modal.visitReturn,ticket);
      present('退店を確定',`${context?'':headline}<p class="form-copy">${escape(titles(ticket))}を空席に戻します。会計済みの伝票は伝票履歴から確認できます。</p>`,'退店・卓を解放',
        {style:'np-visit-confirm',headingContext:context,footerLeading:context?button('伝票に戻る','dismiss',{glyph:'arrow-left',tone:'quiet'}):undefined});
      return;
    }
    case 'ticket-checkout-request': {
      const title=modal.requested?'会計依頼を記録':'会計依頼を取り消す';
      const info=modal.requested?'ホールの「要対応」にこの卓を表示します。':'この卓の会計依頼を「要対応」から取り下げます。';
      present(title,headline+`<p class="form-copy">${info}</p>`,modal.requested?'会計依頼を記録する':'取消を確定');
      return;
    }
    case 'receipt':
      present(`会計内訳 No. ${ticket.number}`, headline + receiptBody(ticket, q) + receiptActions(ticket,state.day.date), null,{style:'individual-checkout-dialog'});
      return;
    case 'history-receipt': {
      const archived = modal.receipt;
      const labels = getTicketTableLabels(state, archived).join('・');
      const info = [labels, `${archived.admittedGuests ?? archived.guests}名`, archived.customer].filter(Boolean).map(escape).join(' · ');
      const header = `<div class="modal-context">${icon('calendar',16)}<strong>${escape(modal.date)}</strong><span>${info}</span></div>`;
      const totals = archived.settlement ?? quote({ ...state, tickets: [archived] }, archived.id);
      if (archived.status === 'void' && archived.mergedInto) {
        present(`統合済みの伝票 No. ${archived.number}`,header+`<p class="ops-highlight">No. ${archived.mergedInto.ticketNumber} へ統合されました。元伝票には会計額を計上しません。</p>` + historyReceiptOptions(ticketAuditButton(archived,modal.date)),null); return;
      }
      if (archived.status === 'void') {
        present(`取消済みの伝票 No. ${archived.number}`,header + '<p class="ops-highlight">未会計のまま取消済み。以下は取消時の注文内容で、確定売上には含まれません。</p>'
          + (archived.voidReason ? `<p class="form-copy">取消理由：${escape(archived.voidReason)}</p>` : '')
          + receiptBody(archived,totals) + historyReceiptOptions(
            (page === 'tickets' && modal.date === state.day.date && state.day.status === 'open'
              ? button('伝票を再オープン','reopen-ticket',{id:archived.id,glyph:'refresh'}) : '')
            + ticketAuditButton(archived,modal.date)),null);
        return;
      }
      present(`会計内訳 No. ${archived.number}`, header + receiptBody(archived, totals) + receiptActions(archived,modal.date), null,{style:'individual-checkout-dialog'});
      return;
    }
    case 'partial-refund': {
      const entry=findSettledCustomerTicket(state,id);
      if(!entry || currentRole()!=='admin'){present('部分返金','<p class="form-copy">会計済みの伝票を選んでください。</p>',null);return;}
      const ticket=entry.ticket;
      const lines=ticket.lines.filter(row=>row.cancelledAt===null&&!['セット','延長'].includes(row.category)&&row.menuId!=='nominationExtra'&&!row.extensionGroupId);
      const options=lines.map(line=>{
        try {
          const {amount,requiresRows}=previewPartialRefund(state,ticket,line.id);
          return `<div class="result-bar"><span>${escape(line.name)} ・ 残り${line.quantity}点 / 全量${requiresRows?'の元本':''} ${yen(amount)}</span>${button('選択','partial-refund-line',{id:line.id,data:`data-ticket="${escape(ticket.id)}"`})}</div>`;
        } catch(error){
          const eligible=Array.from({length:Math.max(0,Math.min(100,line.quantity-1))},(_,i)=>i+1).reverse().some(quantity=>{try{previewPartialRefund(state,ticket,line.id,Date.now(),quantity);return true;}catch{return false;}});
          return eligible?`<div class="result-bar"><span>${escape(line.name)} ・ 残り${line.quantity}点 / 一部のみ返金可</span>${button('選択','partial-refund-line',{id:line.id,data:`data-ticket="${escape(ticket.id)}"`})}</div>`:`<p class="field-help">${escape(line.name)}：${escape(error.message)}</p>`;
        }
      }).join('');
      present('部分返金する明細',settledTicketContext(entry)+`<p class="form-copy">通常注文の明細を選び、返金する数量を指定します。元の会計日で売上と歩合を訂正し、返金日は本日です。会計時決済と前受金を元明細ごとに指定でき、複数取引からの部分返金や決済加算にも対応します。実際の返金条件を照合してください。初回セット・延長は対象外です。</p>${options||'<p class="field-help">返金できる通常注文がありません。</p>'}`,null,{style:'ops-modal'});return;
    }
    case 'partial-refund-line': {
      const entry=findSettledCustomerTicket(state,id);
      if(!entry||currentRole()!=='admin'){present('部分返金','<p class="form-copy">会計済みの伝票を選んでください。</p>',null);return;}
      try {
        const line=entry.ticket.lines.find(row=>row.id===modal.lineId);
        if(!line||!Number.isInteger(line.quantity)||line.quantity<1||line.quantity>100)throw new Error('返金する注文の数量を確認してください。');
        if(!modal.partialRefundChoices){
          const choices=[];let lastError;const now=Date.now();
          for(let quantity=1;quantity<=line.quantity;quantity++){
            try{
              const {amount,totals,options,mixed,caps,quantityPlan,rowChoice,rowCaps,requiresRows,makeRowResult,advanceChoice,advanceDepositId,tenderChoice,tenderCaps,makeTenderResult}=previewPartialRefund(state,entry.ticket,line.id,now,quantity);
              choices.push({quantity,amount,total:totals.total,options,mixed,caps,rowChoice,rowCaps,requiresRows,makeRowResult,advanceChoice,advanceDepositId,tenderChoice,tenderCaps,makeTenderResult,remaining:quantityPlan.remainingQuantity,expected:{expectedAmount:amount,expectedTotal:totals.total,expectedRevision:entry.ticket.settlementRevision??0,expectedPaymentsCorrectedAt:entry.ticket.paymentsCorrectedAt??0,refundQuantity:quantity,expectedQuantity:line.quantity}});
            }catch(error){lastError=error;}
          }
          if(!choices.length)throw lastError??new Error('返金可能な数量がありません。');
          modal.partialRefundChoices=choices;
          modal.partialRefundExpected=choices[0].expected;
        }
        const choices=modal.partialRefundChoices,choice=choices.find(row=>row.quantity===modal.partialRefundExpected.refundQuantity);
        if(choice.expected.expectedRevision!==(entry.ticket.settlementRevision??0)||choice.expected.expectedPaymentsCorrectedAt!==(entry.ticket.paymentsCorrectedAt??0)||choice.expected.expectedQuantity!==line.quantity)throw new Error('会計が更新されました。返金対象を開き直してください。');
        present('部分返金を確定',settledTicketContext(entry)+`<p class="ops-highlight">${escape(line.name)} ・ 返金前の数量 ${line.quantity}点</p>
          ${label('返金する数量',`<select name="partialRefundQuantity" required>${choices.map(row=>`<option value="${row.quantity}"${row.quantity===choice.quantity?' selected':''}>${row.quantity}点 ・ ${row.requiresRows?'元本 ':''}${yen(row.amount)}</option>`).join('')}</select>`)}
          <div class="result-bar"><span>返金後の数量</span><strong data-refund-remaining>${choice.remaining}点</strong></div>
          <div class="result-bar"><span>返金${choice.requiresRows?'元本（加算を除く）':'額'}</span><strong data-refund-amount>${yen(choice.amount)}</strong></div>
          <div class="result-bar"><span>訂正後の会計額${choice.requiresRows?'（加算を除く）':''}</span><strong data-refund-total>${yen(choice.total)}</strong></div>
          ${entry.ticket.deposits.length?`<div class="result-bar"><span>${choice.advanceChoice?'元の現金前受金（返金前）':choice.tenderChoice?'元の前受金（返金前）':'全額維持する前受金（返金対象外）'}</span><strong>${yen(entry.ticket.settlement.deposit??0)}</strong></div>`:''}
          ${label(refundApprovalEnabled(state)?'返金予定の決済方法':'返金した決済方法',`<select name="partialRefundMethod" required>${partialRefundMethodChoices(choice)}</select>`)}
          ${renderPartialRefundMix(choice)}
          ${renderPartialRefundRows(choice)}
          ${renderPartialTenderRows(choice)}
          <p class="form-copy">${refundApprovalEnabled(state)?'まだ外部で返金を行わず、先に承認依頼を作成してください。別の管理者の承認後、実返金を確認して記録します。':'実際に返金を済ませた場合だけ記録してください。'}カード・QRの返金処理はこの操作では実行しません。準備開始前の商品のみ在庫を戻します。本日（${escape(state.day.date)}）に記録し、過去のレジ残高は変えません。</p>
          ${operationReason({title:'部分返金の理由'})}`,refundApprovalEnabled(state)?'承認依頼を作成':'部分返金を記録',{style:'ops-modal'});
      } catch(error){present('部分返金',`<p class="form-copy">${escape(error.message)}</p>`,null);}
      return;
    }
    case 'cancel-settlement': {
      const entry = findSettledCustomerTicket(state,id);
      if (!entry) { present('会計を取り消す','<p class="form-copy">最新の会計伝票を開き直してください。</p>',null); return; }
      const expectedRevision = entry.ticket.settlementRevision ?? 0;
      modal.cancelSettlementDate = entry.date;
      modal.cancelSettlementRevision ??= expectedRevision;
      modal.cancelPaymentRevision ??= entry.ticket.paymentsCorrectedAt ?? 0;
      const total = entry.ticket.settlement?.total ?? quote({...state,tickets:[entry.ticket]},id).total;
      const refund = getCancellationRefundPayments(entry.ticket);
      const refundMethods = ['cash','card','qr'].filter(method => refund[method] > 0)
        .map(method => `${tenderMethods[method]} ${yen(refund[method])}`).join('・');
      present('会計を取り消す',`${settledTicketContext(entry)}<div class="result-bar"><span>取消対象の会計</span><strong>${yen(total)}</strong></div>
        ${label('取消区分',`<select name="cancellationMode" required><option value="">選択してください</option>
          <option value="accountingCorrection"${entry.ticket.terminalPlanId||entry.ticket.sameTableCheckout?' disabled':''}>帳簿上の誤記訂正（実際の資金移動なし）</option>
          <option value="actualRefund"${state.day.status !== 'open' || !refundMethods ? ' disabled' : ''}>${refundApprovalEnabled(state)?'実際に全額返金予定（本日の資金移動）':'実際に全額返金した（本日の資金移動）'}</option></select>`)}
        <p class="form-copy">${entry.ticket.sameTableCheckout?'同卓の先行会計は元の伝票へ自動統合できません。必要な場合は実返金を記録してください。':''}誤記訂正は元の営業日の受取額も訂正します。実返金では元の受取額を保持し、今日（${escape(state.day.date)}）の返金を記録します。返金額：${escape(refundMethods || '受取済みの返金額なし')}。</p>
        <p class="form-copy">売上と確定歩合は元の営業日で取り消します。準備開始前の明細だけ在庫を戻し、準備中・提供済みの商品の消費は保持します。${refundApprovalEnabled(state)?'実返金は先に承認依頼を作成し、別の管理者の承認を受けてください。まだ外部で資金移動を行わないでください。':'実返金は元の決済方法で全額処理済みの場合に選んでください。'}カード・QR決済の返金はこの操作で実行されません。</p>
        ${state.day.status !== 'open' ? '<p class="field-help">返金営業日を開店してから実返金を記録してください。</p>' : ''}
        ${operationReason({title:'会計の取消理由'})}`,refundApprovalEnabled(state)?'承認依頼を作成':'会計取消を確定',{style:'ops-modal'});
      return;
    }
    case 'void': {
      if (!ticket || ticket.status !== 'open' || state.day.status !== 'open') {
        present('未会計伝票を取り消す','<p class="form-copy">使用中の未会計伝票を選択してください。</p>',null); return;
      }
      if (ticket.deposits.some(({amount})=>amount > 0)) {
        present('未会計伝票を取り消す','<p class="form-copy">前受金を処理した後に伝票を取り消してください。</p>',null); return;
      }
      present('未会計伝票を取り消す',`${headline}<p class="form-copy">卓を空席に戻し、注文・取消理由は履歴に残します。準備開始済み・提供済みの商品は在庫に戻りません。</p>
        <label class="inline-check"><input name="returnStock" type="checkbox" checked>準備開始前の在庫を戻す</label>
        ${operationReason({title:'伝票の取消理由'})}`,'伝票取消を確定',{style:'ops-modal'});
      return;
    }
    case 'cancelled-receipt': {
      const record = state.cancelledSettlements?.find(({id}) => id === modal.record.id) ?? modal.record;
      const receipt = record.receipt;
      const current = state.tickets.find((item) => item.id === record.ticketId);
      const latest = state.cancelledSettlements?.find(({ticketId}) => ticketId === record.ticketId);
      const reopen = receipt.sameTableCheckout ? '<p class="field-help">先行会計の取消伝票を元の卓に戻すことはできません。必要な場合は新規来店を登録してください。</p>' : currentRole() === 'admin' && !record.reopenedTicketId && latest?.id === record.id
        && (record.date !== state.day.date || current?.status === 'cancelled')
        ? state.day.status === 'open' ? button('伝票を再オープン','reopen-ticket',{id:record.ticketId,glyph:'refresh',tone:'primary',
          data:`data-cancellation-id="${escape(record.id)}"`}) : '<p class="field-help">営業中に伝票を再オープンできます。</p>' : '';
      const refundInfo = record.mode === 'actualRefund' ? `実返金日：${escape(record.refundDate)} ／ ${['cash','card','qr']
        .filter(method => record.refundPayments[method] > 0).map(method => `${tenderMethods[method]} ${yen(record.refundPayments[method])}`).join('・') || '返金受取額なし'}`
        : '帳簿上の訂正';
      present(`取消済みの会計 No. ${record.ticketNumber}`,`<p class="ops-highlight">取消済み · ${escape(record.date)}<br>${refundInfo}<br>${escape(record.reason)}</p>
        ${receiptBody(receipt,receipt.settlement)}${record.reopenedTicketId ? '<p class="field-help">この会計は再オープン済みです。</p>' : ''}
        ${historyReceiptOptions(reopen+ticketAuditButton(receipt,record.date))}`,null,{style:'ops-modal'});
      return;
    }
    case 'reopen-ticket': {
      const record = state.cancelledSettlements?.find(({id:recordId,ticketId}) =>
        id === ticketId && (!modal.cancellationId || recordId === modal.cancellationId));
      const source = ticket ?? record?.receipt;
      if(source?.sameTableCheckout){present('伝票を再オープン','<p class="ops-highlight">同卓先行会計の取消伝票は再オープンできません。必要な場合は新規来店を登録してください。</p>',null);return;}
      if (!source || state.day.status !== 'open') {
        present('伝票を再オープン','<p class="form-copy">営業中に取消済みの伝票を開き直してください。</p>',null);
        return;
      }
      const historical = record && (record.date !== state.day.date || record.mode === 'actualRefund');
      const previous = source.tableIds.filter((tableId) => state.tables.some((row) => row.id === tableId) && !getTicketForTable(state,tableId));
      const instructions = historical ? '今日の空席を選ぶと、元の注文を引き継いだ未会計の伝票を今日の伝票番号で開きます。自動延長は停止した状態で始まります。'
        : '空席を選ぶと元の注文を引き継ぎ、取消時に戻した在庫を引き直して未会計の伝票に戻します。';
      present('伝票を再オープン',`${historical ? settledTicketContext({ticket:source,date:record.date}) : headline}<p class="form-copy">${instructions}</p>
        ${seatPicker(previous,{ticketId:id})}${operationReason({title:'再オープンの理由'})}`,'再オープンを確定',{style:'ops-modal'});
      return;
    }
    case 'cancel-line': {
      const line = ticket.lines.find((item)=>item.id===modal.lineId);
      present('注文を取り消す',`${headline}<p class="form-copy">${escape(line.name)} ×${line.quantity}（${yen(line.total)}）を取り消します。</p>${line.stockUses.length ? `<label class="inline-check"><input type="checkbox" name="returnStock" ${!stockReusable(line) ? 'disabled' : 'checked'}>準備前で再利用できる在庫を戻す</label>` : ''}${operationReason({title:'注文の取消理由'})}`,'注文を取り消す');
      return;
    }
    case 'edit-ticket-line': {
      const line = ticket?.lines.find((entry)=>entry.id === modal.lineId && entry.cancelledAt === null);
      if (!line) { present('注文を訂正','<p class="form-copy">最新の伝票を開き直してください。</p>',null); return; }
      const menu = state.menu.find(({id})=>id === line.menuId);
      const people = getAssignableCast(state,Date.now(),line.castIds);
      const options = line.category === 'セット' ? '' : renderDutyPicker(people,renderEditedCastChoices(people,line.castIds));
      const serviceControl = line.serviceEligible === true && canExcludeOrderService(state,currentRole())
        ? orderServiceChoice(line.serviceExcluded === true) : '';
      const priceControls = orderPriceControls(line.originalTaxRate ?? line.taxRate ?? defaultItemTaxRateBps,{
        taxRateOverride:line.originalTaxRate !== undefined ? line.taxRate : undefined,lineDiscount:line.lineDiscount,
      },true);
      present('注文を訂正',`${headline}<p class="form-copy">${escape(line.name)}${(line.stockUses.length || menu?.recipe?.length) && line.providedAt
        ? '。提供済みの在庫は、請求数量を減らしても戻りません。' : ''}</p><div class="form-grid">
        ${label('数量',`<input type="number" name="quantity" min="1" max="100" required inputmode="numeric" value="${line.quantity}">`)}
        ${label('単価（円）',`<input type="number" name="linePrice" min="0" max="100000000" required inputmode="numeric" value="${line.price}"${line.optionSnapshot||line.bundleSnapshot||line.seatPricing?' readonly':''}>`)}
        </div>${options}${serviceControl}${priceControls}${serviceControl || priceControls ? '<div id="order-service-preview" role="status"></div>' : ''}
        ${operationReason({title:'注文の訂正理由'})}`,'注文の訂正を保存',{style:'ops-modal'});
      updateOrderServicePreview();
      return;
    }
    case 'cancel-ticket-extension': {
      const line = ticket?.lines.find((entry)=>entry.id === modal.lineId && entry.cancelledAt === null);
      if (!line) { present('延長を取り消す','<p class="form-copy">最新の伝票を開き直してください。</p>',null); return; }
      present('延長を取り消す',`${headline}<p class="form-copy">${escape(line.name)} ×${line.quantity}と同時に登録した延長指名料を取り消します。</p>
        ${operationReason({title:'延長の取消理由'})}`,'延長を取り消す',{style:'ops-modal'});
      return;
    }
    case 'close': {
      const outstanding = registerBlockers(state.tickets);
      const today=cloudState.liveScope?.todayReport,baseTotals=state.offlineCloseSummary ?? summary(state);
      const totals=today?{...baseTotals,sales:today.sales,tickets:today.tickets,guests:today.guests,expectedCash:today.expectedCash,openingCash:today.openingCash, cashIn:today.cashIn,cashOut:today.cashOut,expenses:today.expenses,payments:{...baseTotals.payments,cash:today.cash}}:baseTotals;
      const offline = cloudState.store && cloudState.status === 'offline';
      const offlineNote = offline ? '<p class="field-help">接続回復後に締めを確定します。同期待ちの操作がある場合は、同期後に締めてください。</p>' : '';
      if (state.day.status !== 'open') {
        present('閉店処理','<p class="form-copy">この営業日は締め済みです。</p>',null,{style:'ops-modal'});
        return;
      }
      if(!Number.isSafeInteger(totals.expectedCash)||today&&['sales','tickets','guests','openingCash','cashIn','cashOut','expenses','cash'].some(key=>today[key]===null)){
        present('閉店処理','<p class="notice">本営業日の金額の取得を確認できません。店舗の同期を確認してから閉店してください。</p>',null,{style:'ops-modal'});return;
      }
      const canViewAttendance = canOpenPage('attendance') && currentRoleAllows('staffing');
      if (outstanding.length) {
        present('未完了の伝票',`<p class="form-copy">レジを締める前に、各卓の会計と退店を完了してください。</p><ul class="outstanding">${outstanding.map((row)=>`<li>${button(`${escape(titles(row))} · ${row.status==='paid'?'退店待ち':'未会計'}`,'open-ticket',{glyph:'chevron-right',id:row.id,cls:'btn-block'})}</li>`).join('')}</ul>`,null,{style:'ops-modal'});
        return;
      }
      const attendanceButton = button('勤怠を開く','navigate',{id:'attendance',glyph:'clock',tone:'secondary'});
      const review = renderCloseReview(state,totals,{escape,yen,icon,attendanceVisible:canViewAttendance,attendanceButton});
      modal.expectedCash = totals.expectedCash;
      const date=escape(state.day.date);
      present('レジ締め',renderRegisterClose(totals) + offlineNote + review,offline ? '閉店の送信待ちを保存' : '閉店を確定',
        {style:'ops-modal cash-dialog np-register-dialog np-register-close-dialog',
          headingContext:`<div class="np-visit-header"><span>営業日 <time datetime="${date}">${date}</time></span></div>`,
          fixedSummary:renderRegisterBalances({expectedCash:totals.expectedCash},{yen},{live:true}),
          footerLeading:page==='reports'?button('日報に戻る','dismiss',{tone:'quiet',glyph:'arrow-left'}):undefined});
      updateCashCloseDifference(dialog.querySelector('[name=actualCash]'));
      return;
    }
    case 'record-cash':
      if (state.day.status !== 'open') { present('入出金を記録','<p class="form-copy">開店後に入出金を記録できます。</p>',null); return; }
      present(modal.cashKind?`${cashMovementKinds[modal.cashKind]}を記録`:'入出金を記録',
        renderCashMovementForm(undefined,false,modal.cashKind),'入出金を保存',{style:'ops-modal cash-dialog'});
      return;
    case 'archive-cash-edit':
    case 'archive-cash-void': {
      const view=currentArchivedCashView(modal.archivedCashHeader),entry=view?.editable.includes(modal.movementId)?view.rows.find(row=>row.id===modal.movementId):null;
      const editing=modal.type==='archive-cash-edit';
      if(!entry||modal.revision!==cloudState.revision){present('締め済み入出金の訂正・取消','<p class="notice">締め済み入出金の情報が更新されたか、変更できない記録です。履歴を再取得してください。</p>',null,{style:'ops-modal cash-dialog'});return;}
      const note='<p class="form-hint">過去の帳簿記録を訂正します。本日のレジ残高は変更しません。元の締め証跡と変更前後の監査履歴を保持します。</p>';
      present(editing?'締め済み入出金を訂正':'締め済み入出金を取り消す',note+(editing?renderCashMovementForm(entry,true):`<p class="form-copy">${escape(entry.date)}の入出金 ${yen(entry.amount)} を取り消します。</p>`)
        +label('訂正理由','<textarea name="cashCorrectionReason" maxlength="120" rows="2" required></textarea>'),editing?'訂正を保存':'取消を確定',{style:'ops-modal cash-dialog'});return;
    }
    case 'edit-cash-movement':
    case 'void-cash-movement': {
      const entry = editableCashMovement(state,modal.movementId);
      if(!entry||cloudState.liveScope&&!scopedEditableCash(state,modal.movementId)){present('入出金の訂正・取消','<p class="notice">この入出金は訂正・取消できません。</p>',null,{style:'ops-modal'});return;}
      const editing = modal.type === 'edit-cash-movement';
      present(editing ? '入出金を訂正' : '入出金を取り消す',
        (editing ? renderCashMovementForm(entry) : `<p class="form-copy">${escape(entry.date)}の入出金 ${yen(entry.amount)} を取り消します。</p>
          ${entry.stockPurchaseId ? '<p class="field-help">入庫の訂正は在庫画面から行えます。</p>' : ''}`)
        + label('訂正理由','<textarea name="cashCorrectionReason" maxlength="120" rows="2" required></textarea>'),
        editing ? '訂正を保存' : '取消を確定',{style:'ops-modal cash-dialog'});
      return;
    }
    case 'correct-register-count': {
      const record=modal.scopedCloseHeader?permittedAction('archive-register-correct')&&scopedRegisterRecord(cloudState.liveScope,state,modal.scopedCloseHeader,cloudState.historyRevision):state.closedDays.find(({date})=>date===modal.closeDate);
      if(!record||record.date!==modal.closeDate||modal.scopedCloseHeader&&modal.scopedCloseHistoryRevision!==cloudState.historyRevision){present('閉店時の実残高を訂正','<p class="notice">締め済みレジの情報が更新されています。履歴を開き直してください。</p>',null,{style:'ops-modal cash-dialog'});return;}
      modal.expectedCash = record.expectedCash;
      const date=escape(record.date);
      present('閉店時の実残高を訂正',renderRegisterClose({expectedCash:record.expectedCash},record),'訂正を保存',
        {style:'ops-modal cash-dialog np-register-dialog',
          headingContext:`<div class="np-visit-header"><span>営業日 <time datetime="${date}">${date}</time></span></div>`,
          fixedSummary:renderRegisterBalances(record,{yen},{live:true})});
      if (record.cashDenominations) {
        dialog.querySelector('[name=countByDenomination]').checked = true;
        updateCashDenominations();
      }else updateCashCloseDifference(dialog.querySelector('[name=actualCash]'));
      return;
    }
    case 'stock-adjust': {
      const stock = state.stock.find(({id}) => id === modal.stockId);
      const unit = escape(stock.unit);
      const cost = stock.defaultUnitCost ?? stock.unitCost;
      const cashFields = permittedAction('record-cash') && state.day.status === 'open' ? `
        <label class="inline-check"><input type="checkbox" name="stockCashPayment" aria-controls="stock-cash-fields">レジから支払った現金も記録する</label>
        <fieldset id="stock-cash-fields" class="choices" hidden disabled><legend>仕入れの現金支払</legend>
          ${label('実際に支払った額（円）','<input name="stockCashAmount" type="number" min="1" max="100000000" step="1" inputmode="numeric" required>',
            '入力した額を仕入経費としてレジ残高と日報に反映します。')}
          ${cashAccountSelect('expense','purchase')}
          ${label('支払先（任意）','<input name="stockCashDestination" maxlength="80" placeholder="例　仕入先の名称">')}
        </fieldset>` : '';
      present('在庫の入出庫',`<p class="form-copy">${escape(stock.name)} · 現在庫 <strong>${number.format(stock.quantity)} ${unit}</strong></p>
        <div class="form-grid">${label('入出庫の種類', `<select name="stockAdjustmentMode">
          <option value="purchase">仕入れ・入庫</option><option value="loss">廃棄・破損（ロス）</option>
          <option value="usage"${modal.stockMode === 'usage' ? ' selected' : ''}>店舗消費</option><option value="adjust">その他の数量調整</option></select>`)}
        ${label(`入庫数量（${unit}）`, `<input name="quantity" type="number" min="0.000001" max="1000000" step="0.000001" inputmode="decimal" data-stock-unit="${unit}" required>`)}
        </div><div data-stock-purchase>${label(`今回の仕入単価（円 / ${unit}）`,
          `<input name="purchaseUnitCost" type="number" min="0" max="100000000" step="0.000001" inputmode="decimal" value="${cost}" required>`,
          'この単価で入庫し、在庫の平均原価を更新します。')}
          <label class="inline-check"><input type="checkbox" name="adoptStockUnitCost">この単価を次回の参考単価にする</label>${cashFields}</div>
        ${operationReason()}`,'入出庫を記録',{style:'ops-modal'});
      syncStockAdjustment();
      return;
    }
    case 'stocktake-settings':
      present('棚卸の二者承認設定',`<p class="form-copy">承認を有効にすると、棚卸の実数を申請し、別の店舗管理者による再確認後に在庫へ反映します。営業中のみ申請・承認できます。</p><label class="inline-check"><input type="checkbox" name="stocktakeApprovalEnabled" ${stocktakeApprovalEnabled(state)?'checked':''}>棚卸に二者承認を使用する</label>${operationReason({title:'設定理由'})}`,'設定を保存',{style:'ops-modal'});return;
    case 'stocktake-review': {
      const row=stocktakeEntries(state).find(row=>row.id===modal.stocktakeRequestId);
      if(!row||row.status!=='pending'){present('棚卸の確認','<p class="form-copy">申請が見つかりません。</p>',null);return;}
      const approving=modal.stocktakeDecision==='approve';const fresh=!approving||stocktakeRequestFresh(state,row,Date.now());
      present('棚卸申請の確認',`<p class="form-copy">${escape(row.basis.name)} · 帳簿 ${number.format(row.basis.quantity)} → 申請 ${number.format(row.actualQuantity)} ${escape(row.basis.unit)}</p><p class="field-help">申請者：${escape(row.requestedBy.label)} · ${escape(row.reason)}</p>${approving?label('もう一度数えた在庫（同じ実数を入力）','<input name="confirmedActualQuantity" type="number" min="0" max="1000000" step="0.000001" inputmode="decimal" required>','実物の在庫を再確認してください。申請値と不一致の場合は反映されません。'):''}${fresh?'':'<p class="ops-highlight">申請内容が古いため再申請してください。</p>'}${operationReason({title:'確認理由'})}`,fresh?(approving?'承認して在庫へ反映':modal.stocktakeDecision==='reject'?'却下を記録':'取り下げを記録'):null,{style:'ops-modal'});return;
    }
    case 'stocktake': {
      const stock = state.stock.find(({id}) => id === modal.stockId);
      const unit = escape(stock.unit),approval=stocktakeApprovalEnabled(state);
      present(approval?'棚卸を申請':'棚卸を記録',`<p class="form-copy">${escape(stock.name)} · 帳簿在庫 <strong>${number.format(modal.bookQuantity)} ${unit}</strong></p>
        ${label(`実際に数えた在庫（${unit}）`, '<input name="actualQuantity" type="number" min="0" max="1000000" step="0.000001" inputmode="decimal" required>',
          approval?'在庫はまだ変更されません。別の管理者が再確認して承認した後に反映します。':'数えた数量で在庫を更新し、差がない場合も棚卸履歴に記録します。')}
        ${operationReason({title:'棚卸メモ'})}`,approval?'承認を申請':'棚卸を確定',{style:'ops-modal'});
      return;
    }
    case 'stock-cancel-purchase': {
      const entry = state.movements.find(({id}) => id === modal.purchaseId);
      const blocker = purchaseCancellationBlocker(state,entry);
      const payment = getCashMovement(state,entry?.cashMovementId);
      const canVoidPayment = payment && payment.voidedAt == null && permittedAction('void-cash-movement')
        && state.day.status === 'open' && payment.date === state.day.date;
      modal.purchaseCashToVoid = canVoidPayment ? {id:payment.id,amount:payment.amount} : null;
      const cashOption = canVoidPayment ? `<p class="field-help">この入庫には現金支払 ${yen(payment.amount)} が紐づいています。支払の記録に誤りがあった場合は、同時に取り消せます。</p>
          <label class="inline-check"><input type="checkbox" name="voidStockPurchaseCash">レジの支払記録も取り消す</label>`
        : payment && payment.voidedAt == null ? '<p class="field-help">支払記録は入出金管理で確認できます。</p>' : '';
      present('入庫を取り消す',blocker ? `<p class="form-copy">${escape(blocker)}</p>`
        : `<p class="form-copy">${escape(entry.stockName)}の入庫 ${number.format(entry.quantity)}${escape(entry.unit)} を取り消し、平均原価を再計算します。</p>
          ${cashOption}${operationReason({title:'取消理由'})}`,blocker ? null : '入庫取消を確定',{style:'ops-modal'});
      return;
    }
  }
}

function printData(source, ticket, options, issued) {
  const {printKind:kind, printDate:date, printWidth:width, printRecipient:recipient, printPurpose:purpose,printPersonIndex:personIndex} = options;
  const records = options.printLedgerRemote?(options.printLatest?[options.printLatest]:[]):getPrintDocuments(source,ticket,date,kind,personIndex);
  return {
    ticket, kind, date, recipient, purpose,personIndex,
    tables:getTicketTableLabels(source,ticket),
    totals:kind === 'check' || !ticket.settlement ? quote({...source,tickets:[ticket]},ticket.id) : ticket.settlement,
    settings:{...(options.printSettings ?? getPrintSettings(source)),width},
    storeName:cloudState.store?.name ?? '銀座店',
    issueNumber:issued?.number ?? (records.at(-1)?.number ?? 0) + 1,
    issuedAt:(kind === 'check' || kind===individualReceiptKind ? issued?.at : options.printFirstAt??records[0]?.at) ?? Date.now(),
  };
}

function renderPendingPrint(options) {
  const ticket = findPrintableTicket(state,options.printTicketId,options.printDate);
  return ticket ? renderPrintPreview(printData(state,ticket,options),{escape,yen}) : '';
}

function renderExtensionMix(ticket, menuId, preset) {
  const primary = extensionPlans().find(({id}) => id === menuId);
  const plans = extensionPlans().filter(({duration}) => duration === primary?.duration);
  if (!ticket || ticket.guests < 2 || plans.length < 2 || plans.length > 24) return '';
  const value = (id) => preset?.find(({menuId:planId}) => id === planId)?.quantity ?? (preset ? 0 : id === menuId ? ticket.guests : 0);
  return `<label class="inline-check"><input type="checkbox" name="splitExtension"${preset ? ' checked' : ''}>同じ時間のプランを人数別に組み合わせる</label>
    <fieldset class="choices" data-extension-allocations${preset ? '' : ' hidden disabled'}><legend>プラン別の人数（合計 ${ticket.guests}名）</legend>
      <div class="form-grid">${plans.map(({id,name,price}) => label(escape(name),
        `<input name="extensionPlanQuantity" data-plan-id="${escape(id)}" value="${value(id)}" type="number" min="0" max="${ticket.guests}" step="1" inputmode="numeric">`,
        `${yen(price)} / 人`)).join('')}</div>
      <p class="field-help" data-extension-mix-preview aria-live="polite" hidden></p>
    </fieldset>`;
}

function readExtensionMix(form) {
  if (!form.querySelector('[name=splitExtension]')?.checked) return undefined;
  const fields = [...form.querySelectorAll('[name=extensionPlanQuantity]')];
  if (fields.some((field) => !field.validity.valid)) throw new Error('プラン別の人数は0名以上の整数を入力してください。');
  return fields.filter(({value}) => Number(value) > 0).map(({dataset,value}) => ({menuId:dataset.planId,quantity:Number(value)}));
}

function extensionCommand(form) {
  const menuId = form.querySelector('[name=extensionId]:checked')?.value;
  const plans = readExtensionMix(form);
  if (!menuId) throw new Error('延長プランを選択してください。');
  const overdue = modal.type === 'extend-overdue';
  const expectedCount = modal.overdueExtensionCounts?.get(menuId);
  return {type:overdue ? 'extendOverdue' : 'extend',ticketId:modal.ticketId,
    ...(plans !== undefined ? {plans} : {menuId}),...(overdue && {expectedCount})};
}

function updateExtensionMixPreview() {
  const totalOutput=dialog.querySelector('[data-extension-after]');
  if(!totalOutput)return;
  const difference=dialog.querySelector('[data-extension-difference]');
  const option=dialog.querySelector('[name=extensionId]:checked');
  const fields = dialog.querySelector('[data-extension-allocations]');
  const enabled=Boolean(dialog.querySelector('[name=splitExtension]')?.checked);
  const error=fields?.querySelector('[data-extension-mix-preview]');
  if(fields)fields.disabled=fields.hidden=!enabled;
  if(error)error.hidden=true;
  modal.expectedMixTotal = undefined;
  let total=modal.extensionTotalsByPlan.get(option?.value);
  if(enabled){
    try{
      const preview=apply(state,extensionCommand(dialog.querySelector('form')),Date.now());
      total=modal.expectedMixTotal=quote(preview,modal.ticketId).total;
    }catch(err){
      total=undefined;
      error.textContent=err.message;
      error.hidden=false;
    }
  }
  totalOutput.textContent=total===undefined?'—':yen(total);
  difference.textContent=total===undefined?'—':paymentDifference(total-modal.extensionBeforeTotal,yen);
}

function renderExtensionQuoteOptions(options) {
  return `<fieldset class="choices"><legend>印刷するプラン</legend>
    <div class="form-grid">${options.quotePlanLabels.map(({id,name}) => `<label class="inline-check">
      <input type="checkbox" name="quoteExtensionId" value="${escape(id)}"${options.quotePlanIds.includes(id) ? ' checked' : ''}>${escape(name)}</label>`).join('')}</div>
    </fieldset><label class="inline-check"><input type="checkbox" name="deductAdvance"${options.deductAdvance ? ' checked' : ''}>前受金を差し引いた金額を表示</label>`;
}

function buildExtensionQuote({ticketId, quotePlanIds, extensionMix, printWidth, deductAdvance}) {
  const source = !cloudState.store && pendingStorage ? loadLocalData() ?? state : state;
  const ticket = source.tickets.find(({id,status}) => id === ticketId && status === 'open');
  if (!ticket) throw new Error('利用中の伝票を選択してください。');
  const at = Date.now();
  const entries = quotePlanIds.map((id) => {
    const mix = id === '@mixed' ? extensionMix : null;
    const plans = extensionPlans(source);
    const plan = mix ? plans.find(({id}) => id === mix[0]?.menuId) : plans.find((item) => item.id === id);
    if (!plan) throw new Error('選択した延長プランが変わりました。延長画面から開き直してください。');
    const command = {type:'extend',ticketId,...(mix ? {plans:mix} : {menuId:plan.id})};
    const next = apply(source,command,at);
    const printName = (option) => option.printName || option.name;
    const name = mix ? mix.map(({menuId,quantity}) => `${printName(plans.find(({id}) => id === menuId))} ${quantity}名`).join(' ＋ ') : printName(plan);
    return {name,duration:plan.duration,endsAt:next.tickets.find(({id}) => id === ticketId).endsAt,after:quote(next,ticketId)};
  });
  return {ticket,entries,at,deductAdvance,tables:getTicketTableLabels(source,ticket),date:source.day.date,before:quote(source,ticketId),
    settings:{...getPrintSettings(source),width:printWidth},storeName:cloudState.store?.name ?? '銀座店'};
}

function scopedPrintLedger(){return cloudState.liveScope?.omittedFields?.includes('printDocuments.history')===true;}
function canBrowsePrintPast(){return (!cloudState.liveScope||scopedPrintLedger())&&currentRole()!=='staff'&&currentRoleAllows('reports');}
function openPrintHistory(history={date:state.day.date,status:'all',limit:printHistoryPageSize}){
 openDialog('print-history',{history:scopedPrintLedger()?{date:history.date,status:history.status,remote:true,records:[],total:0,nextAfter:null}:history});
 if(scopedPrintLedger())void loadPrintHistoryPage();
}
async function loadPrintHistoryPage(more=false){
 const active=modal;if(active?.type!=='print-history'||active.history.loading||!scopedPrintLedger())return;
 const model=active.history,revision=cloudState.revision,after=more?model.nextAfter:0;
 if(after===null)return;model.loading=true;model.error='';paintDialog();
 try{const result=await cloud.readPrintHistory({revision,date:model.date,status:model.status,after,limit:30});if(modal===active&&cloudState.revision===revision){model.records=more?[...model.records,...result.records]:result.records;model.total=result.total;model.nextAfter=result.nextAfter;}}
 catch(error){if(modal===active)model.error=error.message;}
 finally{model.loading=false;if(modal===active&&dialog.open)paintDialog();}
}
async function openPrintDocument(id, date, kind, personIndex) {
  if(!permittedAction('print-document')||cloudState.liveScope&&(date!==state.day.date||!state.tickets.some(row=>row.id===id)))return;
  if (!Object.hasOwn(printDocumentTitles,kind)) return;
  if (currentRole() === 'staff' && date !== state.day.date) return;
  const ticket = findPrintableTicket(state,id,date);
  if (!ticket || (kind === 'check' ? ticket.status !== 'open' : !['paid','departed'].includes(ticket.status))) return;
  if (kind === 'invoice' && getPrintTenderReceived(ticket) === 0) return;
  if(kind===individualReceiptKind&&!canIssueIndividualPaymentReceipt(ticket,personIndex))return;
  const individual=kind===individualReceiptKind?individualPaymentReceiptBasis(ticket,personIndex):null;
  let last=getPrintDocuments(state,ticket,date,kind,personIndex).at(-1),firstAt=null;
  const remote=scopedPrintLedger();
  if(remote){
    const source=modal,revision=cloudState.revision;
    try{const result=await cloud.readPrintHistory({latest:true,revision,date,ticketId:id,kind,version:printVersion(ticket,kind),personIndex:personIndex??-1});if(modal!==source||cloudState.revision!==revision||isDeviceLocked())return;last=result.record;firstAt=result.firstAt;}
    catch(error){toast(error.message,{error:true});return;}
  }
  const recipient = kind === 'invoice' && currentRoleAllows('customers')
    ? findCustomer(customerWorkspaceState(),ticket.customerId)?.receiptRecipient : '';
  const printSettings = getPrintSettings(state);
  openDialog('print-document',{printTicketId:id,printDate:date,printKind:kind,printWidth:printSettings.width,printSettings,
    ...(individual&&{printPersonIndex:personIndex,printIndividualAmount:individual.amount,printIndividualRevision:ticket.individualCheckout.settlementRevision}),
    ...(remote&&{printLedgerRemote:true,printLatest:last,printFirstAt:firstAt,printRevision:cloudState.revision}),
    printRecipient:last?.recipient || recipient || '',
    printPurpose:last?.purpose || (kind === 'invoice' ? printSettings.invoicePurpose || 'ご飲食代' : kind===individualReceiptKind?'ご飲食代（分割支払分）':'')});
}

function updatePrintPreview(control) {
  if (modal?.type === 'extension-quote') {
    if (!['printWidth','quoteExtensionId','deductAdvance'].includes(control.name)) return;
    modal.printWidth = Number(dialog.querySelector('[name=printWidth]').value);
    modal.quotePlanIds = [...dialog.querySelectorAll('[name=quoteExtensionId]:checked')].map(({value}) => value);
    modal.deductAdvance = dialog.querySelector('[name=deductAdvance]').checked;
    const frame = dialog.querySelector('#print-preview');
    const button = dialog.querySelector('#submit-dialog');
    try {
      if (!modal.quotePlanIds.length) throw new Error('印刷する延長プランを1つ以上選択してください。');
      modal.estimate = buildExtensionQuote(modal);
      frame.innerHTML = renderExtensionQuote(modal.estimate,{escape,yen});
      button.disabled = false;
    } catch (error) {
      frame.textContent = error.message;
      button.disabled = true;
    }
    return;
  }
  if (modal?.type !== 'print-document') return;
  if (control.name === 'printWidth') modal.printWidth = Number(control.value);
  else if (control.name === 'printRecipient') modal.printRecipient = control.value;
  else if (control.name === 'printPurpose') modal.printPurpose = control.value;
  else return;
  dialog.querySelector('#print-preview').innerHTML = renderPendingPrint(modal);
}

function clearPrintOutput() {
  document.body.classList.remove('np-print-active');
  printOutput.replaceChildren();
}

function printWorkspace(html) {
  printMarkup(`<article class="np-print-a4">${html}</article>`);
}

async function outputStaffPayroll(record,pdf) {
  const printable = staffPayrollPrintRecord(record);
  const storeName = cloudState.store?.name ?? '銀座店';
  if (!pdf) {
    printWorkspace(payrollUI.renderPayrollPrint(printable,{escape,yen,storeName}));
    return;
  }
  const origin = {page,storeId:cloudState.store?.id,uid:cloudState.user?.uid,role:currentRole(),profileId:currentProfileId(),
    viewRates:staffPayrollGrants().viewRates};
  try {
    const {createPayrollPdf} = await import('./payroll-pdf.mjs');
    const file = await createPayrollPdf(printable,storeName);
    if (isDeviceLocked() || page !== origin.page || cloudState.store?.id !== origin.storeId || cloudState.user?.uid !== origin.uid
      || currentRole() !== origin.role || currentProfileId() !== origin.profileId) return;
    if (page === 'staff-payroll-own' && !ownStaffPayroll()?.records.some(({month,personId}) => month === record.month && personId === record.personId)) return;
    if (page === 'staff-payroll' && (!staffPayrollGrants().viewPayslips || origin.viewRates && !staffPayrollGrants().viewRates)) return;
    downloadFile(`支給明細_${record.month}.pdf`,file,'application/pdf');
  } catch (error) { toast(error.message,{error:true}); }
}

async function outputStaffPayrollReport(type,source,selection) {
  const origin = {modal,storeId:cloudState.store?.id,uid:cloudState.user?.uid,role:currentRole(),profileId:currentProfileId()};
  const storeName = cloudState.store?.name ?? '銀座店';
  try {
    const pdf = await import('./payroll-pdf.mjs');
    const batch = type === 'batch';
    const file = batch ? await pdf.createPayrollZip(source.map(staffPayrollPrintRecord),storeName)
      : await pdf.createStaffPayrollRangePdf(source,storeName);
    if (isDeviceLocked() || modal !== origin.modal || !dialog.open || page !== 'staff-payroll' || cloudState.store?.id !== origin.storeId
      || cloudState.user?.uid !== origin.uid || currentRole() !== origin.role || currentProfileId() !== origin.profileId
      || !staffPayrollGrants().viewPayslips || (selection.viewRates && !staffPayrollGrants().viewRates)) return;
    if (batch) downloadFile('従業員の支給明細.zip',file,'application/zip');
    else downloadFile(`従業員の給与参考明細_${source.start}_${source.end}.pdf`,file,'application/pdf');
    dialog.close();
  } catch (error) { showError(error.message); }
}

function printDailyPayReceipt(source, record) {
  const settings = getPrintSettings(source);
  const html = renderDailyPayReceipt(record,settings,{escape,yen,storeName:cloudState.store?.name ?? '銀座店'});
  void printThermalReceipt(html,settings.width);
}

function receiptPrinterScope() { return cloudState.store?.id ?? 'demo'; }

function localReceiptPrinter() { return readReceiptPrinter(localStorage,receiptPrinterScope()); }

function receiptPrinterHandoff(link) {
  return `<p class="field-help">プリンターの登録と印刷結果はEpson TM Print Assistantで確認できます。</p>
    <a class="btn btn-primary" href="${escape(link)}">Epson TM Print Assistantを開く</a>`;
}

async function printThermalReceipt(html,width,settings = localReceiptPrinter(),{test = false,tracked=false} = {}) {
  if (isDeviceLocked()) return;
  if (settings.mode === 'browser') { printMarkup(html); if(tracked)toast('用紙を確認し、印刷結果管理から結果を記録してください。');return; }
  const scope = receiptPrinterScope();
  const active = modal;
  try {
    const template = document.createElement('template');
    template.innerHTML = html;
    const data = makeEposReceipt(eposReceiptDocuments(template.content),width);
    if (settings.mode === 'epson-assistant') {
      const link = epsonAssistantLink(data);
      if (test && dialog.open && modal === active) {
        dialog.querySelector('[data-receipt-printer-test-link]')?.remove();
        dialog.querySelector('[data-action=receipt-printer-test]')?.insertAdjacentHTML('afterend',
          `<div data-receipt-printer-test-link>${receiptPrinterHandoff(link)}</div>`);
        dialog.querySelector('[data-receipt-printer-test-link] a')?.focus();
      } else {
        await Promise.resolve();
        if (scope === receiptPrinterScope() && !isDeviceLocked()) openDialog('receipt-printer-handoff',{link,html});
      }
      return;
    }
    await sendEposLan(settings,data);
    if (scope === receiptPrinterScope() && !isDeviceLocked()) toast(tracked?'プリンターの応答がありました。用紙を確認し、印刷結果管理に記録してください。':'プリンターから印刷完了の応答がありました。');
  } catch (error) {
    if (scope !== receiptPrinterScope() || isDeviceLocked()) return;
    if (test && dialog.open && modal === active) showError(error.message);
    else toast(error.message,{error:true});
  }
}

function printMarkup(html) {
  if (isDeviceLocked()) return;
  printOutput.innerHTML = html;
  document.body.classList.add('np-print-active');
  try { window.print(); }
  catch {
    clearPrintOutput();
    toast('印刷画面を開けませんでした。ブラウザーの印刷機能を確認してください。');
  }
}

async function issuePrintDocument(options) {
  const context={storeId:cloudState.store?.id,uid:cloudState.user?.uid,role:currentRole(),profileId:currentProfileId()},transport=localReceiptPrinter();
  const sameScope=()=>!isDeviceLocked()&&context.storeId===cloudState.store?.id&&context.uid===cloudState.user?.uid&&context.role===currentRole()&&context.profileId===currentProfileId();
  const {printTicketId:ticketId, printDate:date, printKind:kind,
    printRecipient:recipient, printPurpose:purpose,printPersonIndex:personIndex,printIndividualAmount:expectedIndividualAmount,printIndividualRevision:expectedIndividualRevision} = options;
  if(options.printLedgerRemote&&options.printRevision!==cloudState.revision){toast('保存版が更新されました。印刷画面を開き直してください。',{error:true});return;}
  const oldTicket=findPrintableTicket(state,ticketId,date),previousPrint=options.printLedgerRemote?options.printLatest:oldTicket&&getPrintDocuments(state,oldTicket,date,kind,personIndex).at(-1);
  const expectedNumber=(previousPrint?.number??0)+1;
  const next = await commit({type:'issuePrintDocument',ticketId,date,kind,recipient,purpose,transport:transport.mode,paperWidth:Number(options.printWidth),...(kind===individualReceiptKind&&{personIndex,expectedIndividualAmount,expectedIndividualRevision})});
  if (!next||!sameScope()) return;
  const ticket = findPrintableTicket(next,ticketId,date);
  let entry=ticket&&getPrintDocuments(next,ticket,date,kind,personIndex).at(-1),firstAt=options.printFirstAt;
  if(ticket&&scopedPrintLedger()){try{const result=await cloud.readPrintHistory({latest:true,revision:cloudState.revision,date,ticketId,kind,version:printVersion(ticket,kind),personIndex:personIndex??-1});if(!sameScope())return;entry=result.record;firstAt=result.firstAt;if(!entry||entry.number!==expectedNumber){toast('発行番号が更新されました。用紙を確認してから再発行してください。',{error:true});return;}}catch(error){toast('発行記録の確認が必要です。再発行前に印刷履歴を確認してください。',{error:true});return;}}

  if (!entry) return;
  const issuedOptions = {...options,printFirstAt:firstAt,printRecipient:entry.recipient ?? recipient,printPurpose:entry.purpose ?? purpose};
  const document = printData(next,ticket,issuedOptions,entry);
  void printThermalReceipt(renderPrintPreview(document,{escape,yen}),document.settings.width,transport,{tracked:true});
}

async function settleAndPrint(command) {
  const next = await commit(command,'会計を確定し、歩合を実績に計上しました。');
  if (!next) return;
  const kind = getPrintAutoKind(getPrintSettings(next));
  if (kind === 'none') return;
  await openPrintDocument(command.ticketId,next.day.date,kind);
  if (kind === 'receipt' && modal?.type === 'print-document' && dialog.open) await issuePrintDocument(modal);
}

window.addEventListener('afterprint',clearPrintOutput);

function availableCashCategories(kind) {
  return Object.entries(cashMovementCategories[kind]??{}).filter(([value])=>!(cloudState.liveScope||modal?.type==='archive-cash-edit')||value!=='safe');
}

const defaultCashCategory = {deposit:'float',withdrawal:'other',expense:'supplies'};

function cashCategoryOptions(kind, selected) {
  return availableCashCategories(kind).map(([value,text]) =>
    `<option value="${value}"${value === selected ? ' selected' : ''}>${text}</option>`).join('');
}

function cashAccountSelect(kind, category, selected, editing) {
  const choices = !cloudState.liveScope&&!editing && category === 'safe' ? cashAccountOptions(state,'vault')
    : ['expense','withdrawal'].includes(kind) ? cashAccountOptions(state,'payee') : [];
  if (!choices.length) return '';
  return label(category === 'safe' && !editing ? '移動する金庫' : '登録済みの出金先',
    `<select name="cashAccountId"><option value="">指定なし</option>${choices.map((entry)=>
      `<option value="${escape(entry.id)}"${entry.id === selected ? ' selected' : ''}>${escape(entry.name)}
      ${entry.kind === 'vault' ? ' ／ ' + yen(vaultBalance(state,entry)) : ''}</option>`).join('')}</select>`);
}

function renderCashMovementForm(entry,archived=false,initialKind='expense') {
  const kind = entry?.kind ?? initialKind;
  const category=entry?.category??defaultCashCategory[kind];
  const counterparty = cashAccountSelect(kind,category,entry?.cashAccountId,Boolean(entry));
  const kinds = Object.entries(cashMovementKinds).map(([value,text]) =>
    `<option value="${value}"${value === kind ? ' selected' : ''}>${text}</option>`).join('');
  const categories = entry?.stockPurchaseId ? `<p class="form-copy">経費・仕入れ（在庫の入庫と連動）</p>
    <input type="hidden" name="cashKind" value="expense"><input type="hidden" name="cashCategory" value="purchase">`
    : `${label('入出金の種類',`<select name="cashKind">${kinds}</select>`)}
    ${label('理由区分',`<select name="cashCategory">${cashCategoryOptions(kind,category)}</select>`)}`;
  return `<div class="modal-context">${icon('calendar',16)}<strong>${escape(entry?.date ?? state.day.date)}</strong><span>営業日</span></div>
    <div class="form-grid">${categories}
    ${label('金額（円）',`<input name="cashAmount" type="number" min="1" max="100000000" step="1" value="${entry?.amount ?? ''}" inputmode="numeric" required>`)}
    <div data-cash-counterparty${counterparty ? '' : ' hidden'}>${counterparty}</div>
    ${label('相手先・移動先（任意）',`<input name="cashDestination" type="text" maxlength="80" value="${escape(entry?.destination ?? '')}" placeholder="例　金庫、仕入先">`)}
    </div>${label('具体的な理由',`<textarea name="reason" maxlength="120" rows="2" required>${escape(entry?.reason ?? '')}</textarea>`)}
    <p class="field-help">${archived?'締め済み日の誤記を訂正します。実際の現金は移動しません。':'レジで実際に出し入れした現金を記録します。'}${cloudState.liveScope?'営業限定モードでは金庫との移動は記録できません。':''}</p>`;
}

function renderRegisterClose(totals, archived) {
  const rows = archived ? [] : cloudState.liveScope?.todayReport ? [
    ['釣銭準備金',totals.openingCash],['現金受取（前受金含む）',totals.payments.cash],['現金入金',totals.cashIn],['出金・経費',-totals.cashOut],
  ]:[
    ['釣銭準備金',totals.openingCash ?? state.day.openingCash], ['会計・前受金の現金入金',totals.payments.cash],
    ['その他の現金入金',totals.cashIn + totals.recoveries.cash],
    ['出金・経費',-totals.cashOut],
  ];
  const breakdown = rows.length ? cashDisclosure('register-breakdown','理論残高の内訳',
    `<dl class="cash-close-breakdown">${rows.map(([name,amount]) => `<div><dt>${name}</dt><dd>${registerAmount(amount,yen)}</dd></div>`).join('')}</dl>`,{icon}) : '';
  return `<div class="np-register-cash-entry">${label('実際のレジ残高（円）',`<input name="actualCash" type="number" min="0" max="${cashEntryMaximum}" step="1" value="${archived?.actualCash ?? ''}" required inputmode="numeric" autocomplete="off" placeholder="数えた現金を入力"${archived?'':' autofocus'}>`)}</div>
    <label class="inline-check np-register-denomination-choice"><input name="countByDenomination" type="checkbox" aria-controls="cash-denominations">金種別に数える</label>
    <div id="cash-denominations" class="cash-denominations" hidden>${cashDenominations.map((denomination) =>
      label(`${yen(denomination)}の枚数`,`<input data-cash-denomination="${denomination}" type="number" min="0" max="${Math.floor(cashEntryMaximum / denomination)}" step="1" inputmode="numeric" value="${archived?.cashDenominations?.[denomination] ?? ''}" placeholder="0" disabled>`)).join('')}</div>
    <details class="np-cash-options" data-register-reason${archived?' open data-required':''}>
      <summary>締めメモ（任意）${icon('chevron-down',15)}</summary>
      <div class="np-cash-options-body">${operationReason({title:archived?'実残高を訂正する理由':'締めメモ',required:Boolean(archived)})}</div>
    </details>
    ${archived?'<p class="field-help">当初の締め記録を保持し、今回の訂正を履歴に追加します。</p>':''}
    ${breakdown}`;
}

function readCashDenominations() {
  const inputs = [...dialog.querySelectorAll('[data-cash-denomination]')];
  return Object.fromEntries(inputs.filter((input) => !input.validity.valid || input.value !== '')
    .map((input) => [input.dataset.cashDenomination,input.validity.valid ? input.valueAsNumber : NaN]));
}

function updateCashDenominations() {
  const enabled = dialog.querySelector('[name=countByDenomination]').checked;
  const counts = dialog.querySelector('#cash-denominations');
  const actual = dialog.querySelector('[name=actualCash]');
  counts.hidden = !enabled;
  for (const input of counts.querySelectorAll('input')) input.disabled = !enabled;
  if (enabled && !actual.readOnly) modal.manualActualCash = actual.value;
  if (!enabled && actual.readOnly) actual.value = modal.manualActualCash ?? '';
  actual.readOnly = enabled;
  if (enabled) actual.value = getCashCountTotal(readCashDenominations()) ?? '';
  updateCashCloseDifference(actual);
}

function updateCashCloseDifference(input) {
  const variance = dialog.querySelector('#cash-close-difference');
  if (!variance) return;
  const actual = input.valueAsNumber;
  const valid = input.validity.valid && Number.isSafeInteger(actual) && actual>=0 && actual<=cashEntryMaximum;
  const difference = valid && Number.isSafeInteger(modal.expectedCash) ? actual-modal.expectedCash : null;
  dialog.querySelector('[data-register-actual]').textContent = registerAmount(valid?actual:null,yen);
  variance.querySelector('dd').textContent = registerAmount(difference,yen,{signed:true});
  const hasVariance = difference !== null && difference !== 0;
  variance.classList.toggle('np-register-variance',hasVariance);
  variance.classList.toggle('np-register-match',difference===0);
  const differenceLabel=variance.querySelector('[data-register-variance-label]');
  const {label:status}=registerDifferenceStatus(difference);
  if(differenceLabel.textContent!==status)differenceLabel.textContent=status;
  const reason = dialog.querySelector('[data-register-reason]');
  const requiresReason = modal.type === 'correct-register-count' || hasVariance;
  const wasRequired=reason.hasAttribute('data-required');
  reason.toggleAttribute('data-required',requiresReason);
  if (requiresReason) reason.open = true;
  const field = reason.querySelector('[name=reason]');
  field.required = requiresReason;
  if (modal.type === 'close') reason.querySelector('.field > span').textContent = hasVariance?'差額の理由（必須）':'締めメモ';
  if (wasRequired && !requiresReason && !field.value.trim()) reason.open = false;
}

function renderProducts() {
  const options=findOrderProducts(state.menu,modal.category,modal.search);
  if (!options.length) return '<p class="form-copy" role="status">該当する商品はありません。</p>'
    +(modal.category&&!modal.search?button('すべての商品を見る','category',{id:'',tone:'secondary'}):'');
  const limit=modal.orderProductLimit??orderCatalogPageSize;
  return `<p class="np-order-results-note" role="status">${escape(modal.category||'すべて')} · ${options.length}件</p>
    <div class="product-grid">${options.slice(0,limit).map(item=>{
      const sold=isMenuSoldOut(state,item.id)||isBundleUnavailable(state,item);
      return `<button type="button" class="product" data-action="product" data-id="${escape(item.id)}" aria-pressed="${item.id===modal.product}" ${sold?'disabled':''}>
        ${productImageMarkup(item,escape)}<span>${escape(item.name)}</span><strong>${item.optionGroups?.length?'基本 ':''}${yen(item.price)}</strong>
        ${item.optionGroups?.length?'<small>オプション</small>':item.bundleComponents?.length?'<small>固定セット</small>':''}${sold?'<span class="menu-soldout-label">本日売切</span>':''}</button>`;
    }).join('')}</div>
    ${options.length>limit?button('さらに商品を表示','order-more-products',{tone:'secondary'}):''}`;
}

function renderOrderOther(ticket) {
  if(!ticket||!['edit-ticket-line','cancel-line'].some(permittedAction))return '';
  const rows=ticket.lines.filter(line=>line.cancelledAt==null&&!['セット','延長'].includes(line.category)).reverse();
  if(!rows.length)return '';
  return `<details class="np-order-other"><summary aria-label="注文のその他">その他${icon('chevron-down',14)}</summary>
    <div>${label('確定済みの注文明細',`<select name="orderCorrectionLine">${rows.map(line=>
      `<option value="${escape(line.id)}">${escape(line.name)} ×${line.quantity}</option>`).join('')}</select>`)}
      <div class="ops-actions" data-order-line-actions>${ticketLineActions(ticket,rows[0])}</div></div></details>`;
}

function commissionLabel({ fixed, rate, points }) {
  return [fixed && `${yen(fixed)}/点`, rate && `${rate}%`, points && `${points} Pt/点`].filter(Boolean).join(' · ');
}

function orderServiceChoice(checked) {
  return `<label class="inline-check"><input type="checkbox" name="orderServiceExcluded"${checked ? ' checked' : ''}>この明細にサービス料をかけない</label>`;
}

function orderPriceControls(baseTaxRate, {taxRateOverride, taxOverrideReason, lineDiscount} = {}, editing = false) {
  const canTax = canOverrideOrderTax(state,currentRole());
  const canDiscount = canApplyOrderLineDiscount(state,currentRole());
  if (!canTax && !canDiscount) return '';
  const taxLabel = (rate) => rate === 0 ? '0%（税額なし）' : `${rate / 100}%`;
  const discountMode = lineDiscount?.kind ?? '';
  const discountValue = lineDiscount ? lineDiscount.value / (discountMode === 'percent' ? 100 : 1) : '';
  const taxChoices = orderTaxOverrideRates.filter((rate) => rate !== baseTaxRate).map((rate) =>
    `<option value="${rate}"${rate === taxRateOverride ? ' selected' : ''}>${taxLabel(rate)}</option>`).join('');
  return `<details class="store-editor-advanced order-price-adjustments"${taxRateOverride !== undefined || discountMode ? ' open' : ''}>
    <summary>明細の税率・値引き</summary><div class="store-editor-advanced-body">
    ${canTax ? label('この明細の消費税率',`<select name="orderTaxRate"><option value="">商品設定の税率（${taxLabel(baseTaxRate)}）</option>${taxChoices}</select>`) : ''}
    ${canTax && !editing ? `<div id="order-tax-reason"${taxRateOverride === undefined ? ' hidden' : ''}>
      ${label('税率を変更する理由',`<textarea name="orderTaxReason" maxlength="120"${taxRateOverride === undefined ? '' : ' required'}>${escape(taxOverrideReason ?? '')}</textarea>`)}</div>` : ''}
    ${canDiscount ? `<div class="form-grid">
      ${label('この明細の値引き',`<select name="orderDiscountMode"><option value="">なし</option>
        <option value="amount"${discountMode === 'amount' ? ' selected' : ''}>金額（円）</option>
        <option value="percent"${discountMode === 'percent' ? ' selected' : ''}>割合（%）</option></select>`)}
      <div id="order-discount-value"${discountMode ? '' : ' hidden'}>
        ${label('値引き額・割合',`<input type="number" name="orderDiscountValue" value="${discountValue}" inputmode="decimal" min="${discountMode === 'percent' ? '0.01' : '1'}" max="${discountMode === 'percent' ? '100' : '100000000'}" step="${discountMode === 'percent' ? '0.01' : '1'}"${discountMode ? ' required' : ' disabled'}>`)}</div></div>
      ${editing ? '' : `<div id="order-discount-reason"${discountMode ? '' : ' hidden'}>
        ${label('明細を値引きする理由',`<textarea name="orderDiscountReason" maxlength="120"${discountMode ? ' required' : ''}>${escape(lineDiscount?.reason ?? '')}</textarea>`)}</div>`}` : ''}
    </div></details>`;
}

function readOrderLineDiscount(data, preview, editing = false) {
  const kind = data.get('orderDiscountMode');
  if (!kind) return null;
  const percent = kind === 'percent';
  const value = Number(data.get('orderDiscountValue')) * (percent ? 100 : 1);
  const integer = Math.round(value);
  if (!Number.isSafeInteger(integer) || Math.abs(integer - value) > 1e-7 || integer < 1 || integer > (percent ? 10_000 : 100_000_000)) {
    throw new Error(percent ? '明細値引き率は0.01〜100%で入力してください。' : '明細の値引き額を1円単位で入力してください。');
  }
  const reason = preview ? 'プレビュー' : String(data.get(editing ? 'reason' : 'orderDiscountReason') ?? '').trim();
  if (!editing && (!reason || reason.length > 120)) throw new Error('明細を値引きする理由を120文字以内で入力してください。');
  return {kind,value:integer,reason};
}

function orderLineAdjustments(line) {
  const discount = getOrderLineDiscountAmount(line);
  const rate = line.taxRateOverride ?? (line.originalTaxRate !== undefined ? line.taxRate : undefined);
  return `${line.serviceExcluded === true ? '<small>サービス料対象外</small>' : ''}
    ${rate !== undefined ? `<small>消費税率 ${rate / 100}%</small>` : ''}
    ${discount ? `<small>明細値引き −${yen(discount)}</small>` : ''}`;
}

function renderOrderCastChoices(item, pickedIds, people) {
  const selected = new Set(pickedIds);
  const ticket = item.category === '指名' && canOpenPage('customers') ? state.tickets.find(({id}) => id === modal.ticketId) : null;
  const suggestions = ticket?.customerId ? getReturningCustomerCastSuggestions(customerWorkspaceState(),ticket.customerId,
    {before:ticket.createdAt,people}) : [];
  const priority = new Map(suggestions.map((entry,index) => [entry.id,{...entry,index}]));
  const rank = (id) => priority.get(id)?.index ?? suggestions.length;
  const availableCast = suggestions.length ? [...people].sort((first,second) => rank(first.id) - rank(second.id)) : people;
  const baseCommission = commissionLabel(getItemCommission(item,undefined,state));
  const usesOverrides = availableCast.some((person) => person.commissionOverride) || (state.commissionCampaigns??[]).some(row=>row.menuId===item.id&&row.cancelledAt===undefined);
  const showChoices = item.requiresCast || item.acceptsCast || Boolean(baseCommission)
    || state.cast.some((person) => person.enabled !== false && commissionLabel(getItemCommission(item, person,state)));
  if (!showChoices) return '';
  if (!availableCast.length) return getCastDutyMode(state) !== 'all'
    ? '<p class="field-help">今は勤務条件を満たすキャストがいません。</p>'
    : item.requiresCast ? '<p class="field-help">店舗設定で注文に使うキャストを有効にしてください。</p>' : '';
  const choices = availableCast.map((person) => {
    const rule = usesOverrides ? commissionLabel(getItemCommission(item, person,state)) || '歩合なし' : '';
    const suggestion = priority.get(person.id);
    const relationship = [suggestion?.assigned && '担当キャスト', suggestion?.nominated && '前回の指名'].filter(Boolean).join('・');
    return `<label class="choice"><input name="castIds" type="checkbox" value="${escape(person.id)}"${selected.has(person.id) ? ' checked' : ''}><span><strong>${escape(person.name)}</strong>${relationship ? `<small>${relationship}</small>` : ''}${rule ? `<small>${rule}</small>` : ''}</span></label>`;
  }).join('');
  return `<fieldset class="choices cast-choices"><legend>担当キャスト${item.requiresCast ? '（必須）' : '（任意）'}</legend><div class="choice-grid">${choices}</div>${usesOverrides
    ? '<p class="field-help">複数のキャストを選ぶと、売上・固定額・ポイントを按分します。</p>'
    : baseCommission ? `<p class="field-help">${icon('users',14)} ${baseCommission}</p>` : ''}</fieldset>`;
}

function renderEditedCastChoices(availableCast, pickedIds) {
  const selected = new Set(pickedIds);
  return `<fieldset class="choices"><legend>歩合を付けるキャスト</legend>${availableCast.length ? `<div class="choice-grid">
    ${availableCast.map(({id,name}) => `<label class="choice"><input type="checkbox" name="castIds" value="${escape(id)}"${selected.has(id) ? ' checked' : ''}><span>${escape(name)}</span></label>`).join('')}</div>`
    : '<p class="field-help">追加できる担当キャストがいません。</p>'}</fieldset>`;
}

function castChoicesKey(people) {
  return JSON.stringify(people.map(({id,name}) => [id,name]));
}

function renderDutyPicker(people, content) {
  return `<div data-duty-picker data-people="${escape(castChoicesKey(people))}">${content}</div>`;
}

function renderProductDetails() {
  const item = state.menu.find((product)=>product.id === modal.product && product.enabled !== false);
  if (!item) return '<p class="form-copy order-tip">追加するメニューを選択してください。</p>';
  if(isMenuSoldOut(state,item.id)||isBundleUnavailable(state,item))return '<p class="form-copy order-tip">この商品または構成商品は販売停止・売切です。</p>';
  const draft = modal.editingOrderIndex !== undefined ? modal.orderItems[modal.editingOrderIndex] : null;
  const people = getAssignableCast(state);
  const stockInfo = item.recipe?.map((need)=> {
    const stock = state.stock.find((goods)=>goods.id===need.stockId);
    return stock ? `${escape(stock.name)} ${number.format(need.quantity)}${escape(stock.unit)}` : '';
  }).join('・');
  const excluded = draft?.serviceExcluded === true;
  const serviceControl = item.serviceEligible !== false && canExcludeOrderService(state,currentRole())
    ? `${orderServiceChoice(excluded)}<div id="order-service-reason"${excluded ? '' : ' hidden'}>
      ${label('サービス料の除外理由',`<textarea name="orderServiceReason" maxlength="120"${excluded ? ' required' : ''}>${escape(draft?.serviceExclusionReason ?? '')}</textarea>`)}</div>` : '';
  return `<section class="order-selection"><div class="order-selected"><div><h3 tabindex="-1">${escape(item.name)}</h3><p data-order-option-price>${yen(item.price)}${item.optionGroups?.length?'（選択前）':''} / 点</p></div>
    ${renderOrderQuantity(draft?.quantity??1,{button})}</div>
    ${renderOrderOptions(item,draft,escape,yen)}${renderDutyPicker(people,renderOrderCastChoices(item,draft?.castIds ?? [],people))}
    ${renderBundleOrder(item,state,escape)}
    ${stockInfo && !item.optionGroups?.length&&!item.bundleComponents?.length ? `<p class="field-help">${icon('box',14)} 在庫引き落とし / 点　${stockInfo}</p>` : ''}
    ${item.optionGroups?.length||item.bundleComponents?.length?'<p class="field-help" data-order-option-stock></p>':''}
    ${serviceControl}${orderPriceControls(item.taxRate ?? defaultItemTaxRateBps,draft ?? {})}
    <div class="ops-actions">${button(draft ? '明細の変更を反映' : '注文リストに追加','order-line-stage',{tone:'secondary',glyph:'plus'})}
      ${draft ? button('変更をやめる','order-line-reset',{tone:'quiet'}) : ''}</div></section>`;
}

function refreshDutyPanels(now) {
  const display = app.querySelector('[data-floor-duty]');
  if (display) {
    const people = getAssignableCast(state,now);
    const key = castChoicesKey(people);
    if (display.dataset.people !== key) {
      display.dataset.people = key;
      display.innerHTML = renderFloorCastDuty(people);
    }
  }
  const picker = dialog.querySelector('[data-duty-picker]');
  if (!dialog.open || !picker || getCastDutyMode(state) === 'all' || committing || modal.stale) return;
  const line = modal.type === 'edit-ticket-line'
    ? state.tickets.find(({id}) => id === modal.ticketId)?.lines.find(({id}) => id === modal.lineId) : null;
  const people = getAssignableCast(state,now,line?.castIds);
  const key = castChoicesKey(people);
  if (picker.dataset.people === key) return;
  picker.dataset.people = key;
  const picked = [...picker.querySelectorAll('input:checked')].map(({value}) => value);
  const focus = picker.contains(document.activeElement) ? document.activeElement.value : undefined;
  const item = modal.type === 'order' ? state.menu.find(({id}) => id === modal.product) : null;
  if (!line && !item) return;
  picker.innerHTML = item ? renderOrderCastChoices(item,picked,people) : renderEditedCastChoices(people,picked);
  if (focus) [...picker.querySelectorAll('input')].find(({value}) => value === focus)?.focus({preventScroll:true});
  if(modal.type==='order'&&picked.some(id=>![...picker.querySelectorAll('input:checked')].some(field=>field.value===id))){modal.orderDraftNeedsReview=true;modal.orderDraftAdjusted=true;persistOrderDraft();}
  updateOrderServicePreview();
}

// A draft belongs to exactly one authenticated account, store, role and visit.
// It never writes to the sales, stock, commission or pending-operation ledgers.
function activeOrderDraftScope(){
  const role=currentRole(),profileId=currentProfileId()??'';
  if(!['admin','manager','staff'].includes(role)||isDeviceLocked()||!roleAllowsCommand(state,role,{type:'order'},currentProfileId()))return null;
  if(cloudState.store){const uid=cloudState.user?.uid;
    if(!uid||(!cloudState.userVerified&&!(cloudState.coldOffline&&offlineVerifiedUid===uid)))return null;
    return orderDraftScope({mode:'cloud',uid,storeId:cloudState.store.id,role,profileId});
  }
  return orderDraftScope({mode:demoPractice?'practice':'demo',uid:demoPractice?.orderDraftId??demoActor().id,role,profileId});
}
function savedOrderDraft(ticket){
  if(!permittedAction('order'))return null;
  return orderDraftStore.get(activeOrderDraftScope(),orderDraftVisit(state,ticket));
}
function hasOrderDraftContent(active){return !!(active?.product||active?.orderItems?.length);}
function orderDraftPayload(active,form){
  return {items:structuredClone(active.orderItems),product:active.product??'',category:active.category??'よく使う',search:(active.search??'').slice(0,200),
    editingIndex:active.editingOrderIndex??null,draftId:active.orderDraftId,raw:active.product?(captureOrderForm(form)??active.orderDraftRaw??{fields:{},castIds:[],options:[],priceOpen:false}):null,
    ...(active.orderDraftOperationId&&{operationId:active.orderDraftOperationId})};
}
function updateOrderDraftBanner(){
  const active=modal;if(active?.type!=='order')return;
  const status=dialog.querySelector('#order-draft-status'),submit=dialog.querySelector('#submit-dialog');
  if(!status)return;
  if(submit)submit.disabled=committing||!hasOrderDraftContent(active)||!!(active.orderDraftNeedsReview||active.orderDraftOperationId);
  const formLocked=committing||!!active.orderDraftOperationId;
  for(const section of dialog.querySelectorAll('.order-tools,#order-products,#order-selection,#order-cart,.np-order-other'))section.inert=formLocked;
  status.dataset.attention=String(Boolean(active.orderDraftNeedsReview||active.orderDraftOperationId||active.orderDraftSaved===false));
  if(!hasOrderDraftContent(active)){delete status.dataset.signature;if(status.innerHTML)status.innerHTML='';return;}
  const awaiting=!!active.orderDraftOperationId,review=!!active.orderDraftNeedsReview;
  const scope=active.orderDraftScope?.mode;
  const locality=active.orderDraftProtected?(active.orderDraftEncryptionPending?'PIN保護保存中':'PINで暗号化した端末内（ブラウザー終了後も復元可）'):scope==='cloud'?'このブラウザーのタブ内（再読み込み対応）':scope==='practice'?'練習中の画面内':'このブラウザー内';
  const message=awaiting?'送信した注文の結果を確認してください。この控えは再送できません。伝票と送信待ちを確認した後、控えを破棄してください。'
    :review?'注文下書きを復元しました。最新の料金・在庫・担当を確認してから確定してください。'+(active.orderDraftAdjusted?' 選択できなくなった商品・担当・項目があるため再選択してください。':'')
    :active.orderDraftSaved===false?'端末に保存できません。入力はこの画面を閉じるか再読み込みすると失われる可能性があります。':active.orderDraftEncryptionPending?'未確定の注文下書きをPINで暗号化して保存中です。':`未確定の注文下書き · ${locality}に保存`;
  const signature=JSON.stringify([message,review,awaiting,committing]);
  if(status.dataset.signature===signature)return;
  status.dataset.signature=signature;
  status.innerHTML=`<section class="ops-highlight" aria-label="注文の下書き"><p>${escape(message)}</p><div class="ops-actions">${review&&!awaiting?button('下書き内容を確認済み','order-draft-confirm',{tone:'secondary',glyph:'check'}):''}${button(awaiting?'送信済み候補の控えを破棄':'下書きを破棄','order-draft-discard',{tone:'quiet',disabled:committing})}</div></section>`;
}
function persistOrderDraft(){
  const active=modal;if(active?.type!=='order'||active.orderDraftFinished)return false;
  if(active.orderDraftOperationId)return active.orderDraftSaved!==false;
  if(!hasOrderDraftContent(active)){
    if(active.orderDraftScope&&active.orderDraftVisit)orderDraftStore.discard(active.orderDraftScope,active.orderDraftVisit);
    const key=draftKeyFor(active);if(key&&active.orderDraftId&&active.orderDraftHadContent){void protectedDraftVault.discard(active.orderDraftScope,active.orderDraftVisit,active.orderDraftId,key).catch(()=>{});active.orderDraftId=crypto.randomUUID();active.orderDraftHadContent=false;}
    updateOrderDraftBanner();return true;
  }
  const payload=orderDraftPayload(active,dialog.querySelector('form'));
  if(active.orderDraftSaved!==false&&JSON.stringify(active.lastOrderDraftData)===JSON.stringify(payload)){updateOrderDraftBanner();return active.orderDraftSaved!==false;}
  active.lastOrderDraftData=payload;active.orderDraftHadContent=true;
  active.orderDraftSaved=!!(active.orderDraftScope&&active.orderDraftVisit&&orderDraftStore.save(active.orderDraftScope,active.orderDraftVisit,payload));
  const key=draftKeyFor(active);if(active.orderDraftProtected&&!key)active.orderDraftSaved=false;
  if(active.orderDraftSaved&&key){
    const record=orderDraftStore.get(active.orderDraftScope,active.orderDraftVisit),serial=(active.orderDraftWriteSerial??0)+1;
    active.orderDraftWriteSerial=serial;active.orderDraftProtected=true;active.orderDraftEncryptionPending=true;
    active.orderDraftWrite=protectedDraftVault.save(record,key).then(()=>true).catch(()=>false).then(ok=>{
      if(active.orderDraftWriteSerial===serial){active.orderDraftEncryptionPending=false;active.orderDraftSaved=ok;if(modal===active&&dialog.open)updateOrderDraftBanner();}return ok;
    });
  }
  updateOrderDraftBanner();return active.orderDraftSaved;
}
async function protectOrderSubmission(active){
  const key=draftKeyFor(active);if(active.orderDraftProtected&&!key)throw new Error('端末PINの状態をもう一度確認してください。');if(!key)return;
  if(!active.lastOrderDraftData||!active.orderDraftId)throw new Error('保護された注文下書きの内容を確認してください。');
  const attempt=crypto.randomUUID(),base={...active.lastOrderDraftData,operationId:attempt};
  active.orderDraftAttempt=attempt;active.orderDraftOperationId=attempt;active.lastOrderDraftData=base;
  orderDraftStore.save(active.orderDraftScope,active.orderDraftVisit,base);
  try{await protectedDraftVault.intent(orderDraftStore.get(active.orderDraftScope,active.orderDraftVisit),key,attempt);active.orderDraftSaved=true;active.orderDraftIntentSaved=true;}
  catch(error){delete active.orderDraftAttempt;delete active.orderDraftOperationId;delete active.lastOrderDraftData.operationId;orderDraftStore.save(active.orderDraftScope,active.orderDraftVisit,active.lastOrderDraftData);active.orderDraftSaved=false;throw error;}
  if(modal===active)updateOrderDraftBanner();
}
function finishOrderDraft(active){
  if(active.orderDraftScope&&active.orderDraftVisit)orderDraftStore.discard(active.orderDraftScope,active.orderDraftVisit);
  active.orderDraftFinished=true;
  const key=draftKeyFor(active);if(key&&active.orderDraftId)return protectedDraftVault.discard(active.orderDraftScope,active.orderDraftVisit,active.orderDraftId,key,active.orderDraftOperationId).catch(()=>false);
  return Promise.resolve(!active.orderDraftProtected);
}
function markOrderDraftQueued(active,operationId){
  if(!active.lastOrderDraftData)return;
  active.orderDraftOperationId=operationId;
  active.lastOrderDraftData={...active.lastOrderDraftData,operationId};
  active.orderDraftEnqueued=true;
  if(active.orderDraftScope&&active.orderDraftVisit&&JSON.stringify(activeOrderDraftScope())===JSON.stringify(active.orderDraftScope))active.orderDraftSaved=orderDraftStore.save(active.orderDraftScope,active.orderDraftVisit,active.lastOrderDraftData);
  const key=draftKeyFor(active);if(key&&active.orderDraftAttempt){const record=orderDraftStore.get(active.orderDraftScope,active.orderDraftVisit);if(record)void protectedDraftVault.queued(record,key,active.orderDraftAttempt).catch(()=>{});}
  if(modal===active)updateOrderDraftBanner();
}
async function recoverOrderDraftAfterFailure(active,error){
  if(!active.orderDraftOperationId)return;
  const stillPending=cloudState.waiting.some(row=>row.operationId===active.orderDraftOperationId);
  const sameScope=cloudState.store?.id===active.storeId&&cloudState.user?.uid===active.orderDraftScope?.uid;
  // Only a definite rejection with the queue entry removed (or a durable
  // pre-enqueue intent that never reached the queue) can be edited again.
  const release=(!active.orderDraftEnqueued&&active.orderDraftIntentSaved)||(!stillPending&&sameScope&&[400,409,422].includes(error.status));
  if(release&&sameScope&&active.lastOrderDraftData){
    const operationId=active.orderDraftOperationId,next={...active.lastOrderDraftData};delete next.operationId;
    const key=draftKeyFor(active);if(active.orderDraftProtected&&!key)return;
    if(key&&active.orderDraftAttempt){
      const record={scope:active.orderDraftScope,visit:active.orderDraftVisit,savedAt:Date.now(),data:next};
      try{await protectedDraftVault.release(record,key,active.orderDraftAttempt);}catch{return;}
    }
    if(active.orderDraftOperationId!==operationId)return;
    delete active.orderDraftOperationId;delete active.orderDraftAttempt;delete active.orderDraftIntentSaved;delete active.orderDraftEnqueued;active.lastOrderDraftData=next;
    active.orderDraftSaved=orderDraftStore.save(active.orderDraftScope,active.orderDraftVisit,next);
  }
}

function confirmOrderDeparture(){
  if(modal?.type!=='order'||modal.orderDraftFinished||!hasOrderDraftContent(modal))return true;
  if(committing){toast('注文の送信結果を確認しています。しばらくお待ちください。');return false;}
  const saved=persistOrderDraft();
  return window.confirm(saved?'未確定の注文を下書きとして保持して閉じますか？':'下書きを端末に保存できません。入力が復元できない可能性があります。閉じますか？');
}
function confirmOrderSelectionChange(){
  if(modal?.type!=='order')return true;
  if(modal.orderDraftOperationId||committing)return false;
  if(!modal.product)return true;
  const raw=captureOrderForm(dialog.querySelector('form'));
  return JSON.stringify(raw)===JSON.stringify(modal.orderInitialRaw)||window.confirm('編集中の明細の変更を注文リストへ反映せず、別の商品を選びますか？');
}
async function openOrderDraft(ticketId,product=''){
  const ticket=state.tickets.find(row=>row.id===ticketId&&row.status==='open');if(!ticket)return;
  const scope=activeOrderDraftScope(),visit=orderDraftVisit(state,ticket);
  if(scope?.mode==='cloud'&&persistentDeviceLock.snapshot.enabled&&persistentDeviceLock.snapshot.uid===scope.uid){
    if(!protectedKey(scope.uid)){persistentDeviceLock.lock();syncDeviceLockScreen();return;}
    try{
      await activateProtectedDrafts(scope.uid);
      // A different tab may have edited or quarantined a draft since this tab
      // loaded it. Re-read the encrypted truth before each new editor opens.
      const key=protectedKey(scope.uid),rows=await protectedDraftVault.list(scope.uid,key);
      if(!key||JSON.stringify(activeOrderDraftScope())!==JSON.stringify(scope)||isDeviceLocked())return;
      orderDraftStore.activateProtectedCloud(scope.uid,rows);
    }catch(error){toast(error.message||'保護された注文下書きを復元できませんでした。',{error:true});return;}
  }
  // A freshly generated demo needs a stable visit identity across the first refresh.
  if(scope?.mode==='demo')try{if(readSavedState()===null)saveState(state);}catch{/* Memory-only fallback. */}
  if(scope)orderDraftStore.prune(scope,state);
  const saved=orderDraftStore.get(scope,visit),data=saved?.data;
  const selectedProduct=data?data.product:product;
  openDialog('order',{ticketId,product:selectedProduct,orderView:selectedProduct?'editor':'catalog',
    category:data?.category??'よく使う',search:data?.search??'',orderItems:data?.items??[],
    ...(data?.editingIndex!==null&&data?.editingIndex!==undefined&&{editingOrderIndex:data.editingIndex}),orderDraftScope:scope,orderDraftVisit:visit,
    orderDraftRaw:data?.raw??null,orderDraftId:data?.draftId??crypto.randomUUID(),orderDraftProtected:!!(scope?.mode==='cloud'&&protectedDraftSession?.uid===scope.uid),orderDraftHadContent:!!data,orderDraftNeedsReview:!!data,orderDraftRestored:!!data,orderDraftOperationId:data?.operationId,orderDraftSaved:!!data,lastOrderDraftData:data});
  if(modal?.type==='order'&&modal.ticketId===ticketId&&!saved)persistOrderDraft();
}

function renderOrderCart() {
  const lines=modal.orderItems.map((draft,index)=>({draft,index})).filter(({index})=>index!==modal.editingOrderIndex);
  if (!lines.length) return '';
  return `<section class="order-cart"><h3>追加済み <small>${lines.length}件</small></h3>
    <ul>${lines.map(({draft,index}) => {
      const {menuId,quantity,castIds} = draft;
      const item = state.menu.find(({id})=>id === menuId);
      const name = cartOptionName(item,draft,state);
      const line = {...draft,total:(draft.expectedUnitPrice ?? item?.price ?? 0) * quantity};
      return `<li><span><strong>${escape(name)} ×${quantity}</strong>${castIds.length ? `<small>${castIds.map(staffName).map(escape).join('・')}</small>` : ''}${orderLineAdjustments(line)}</span>
        <span class="money">${item ? yen(line.total - getOrderLineDiscountAmount(line)) : '—'}</span><div class="ops-actions">
        ${button('編集','order-line-edit',{id:index,tone:'quiet',data:`aria-label="${escape(name)}の明細を編集"`})}
        ${button('除外','order-line-remove',{id:index,tone:'quiet',data:`aria-label="${escape(name)}を注文リストから除外"`})}</div></li>`;
    }).join('')}</ul></section>`;
}

function updateOrderReview(form) {
  const summary=dialog.querySelector('[data-order-summary]');
  if(!summary)return;
  const lines=modal.orderItems.filter((_,index)=>index!==modal.editingOrderIndex);
  const pending=dialog.querySelector('[data-order-pending]');
  const openProduct=modal.product&&state.menu.find(item=>item.id===modal.product);
  let message='',selected;
  if(modal.product){
    try{selected=currentOrderLine(form);lines.push(selected);}
    catch(error){message=error.message;}
  }
  const quantity=lines.reduce((sum,line)=>sum+line.quantity,0);
  const prices=new Map(state.menu.filter(item=>item.enabled!==false).map(item=>[item.id,item.price]));
  const subtotal=lines.reduce((sum,line)=>{
    if(!prices.has(line.menuId))return sum;
    const total=(line.expectedUnitPrice??prices.get(line.menuId))*line.quantity;
    return sum+total-getOrderLineDiscountAmount({...line,total});
  },0);
  const count=summary.querySelector('[data-order-count]'),value=summary.querySelector('[data-order-value]');
  const subtotalLabel=`${quantity}点 · 小計${message?' · 入力未完了':''}`;
  if(count.textContent!==subtotalLabel)count.textContent=subtotalLabel;
  if(value.textContent!==yen(subtotal))value.textContent=yen(subtotal);
  if(modal.product){
    const name=selected?cartOptionName(openProduct,selected,state):openProduct?.name??'選択中の商品';
    const total=selected?(selected.expectedUnitPrice??openProduct.price)*selected.quantity:0;
    pending.innerHTML=`<div class="np-order-draft-line"><small>${modal.editingOrderIndex===undefined?'入力中':'変更中'}</small>
      <p class="np-order-review-item"><strong>${escape(name)}${selected?` ×${selected.quantity}`:''}</strong>
        ${selected?`<span class="money">${yen(total-getOrderLineDiscountAmount({...selected,total}))}</span>`:''}</p>
      ${selected?.castIds.length?`<p class="field-help">${selected.castIds.map(staffName).map(escape).join('・')}</p>`:''}
      ${message?`<p class="field-help">${escape(message)}</p>`:''}${button('入力内容を編集','order-editor',{tone:'quiet'})}</div>`;
  }else pending.replaceChildren();
  dialog.querySelector('[data-order-empty]').hidden=Boolean(modal.product||lines.length);
  const field=dialog.querySelector('[name=quantity]');
  if(field){
    for(const control of dialog.querySelectorAll('[data-action=order-quantity]')){
      control.disabled=control.dataset.id==='-1'?field.valueAsNumber<=1:field.valueAsNumber>=100;
    }
  }
}

function showOrderView(view,{focus=true}={}) {
  const workspace=dialog.querySelector('.np-order-main');
  if(!workspace)return;
  modal.orderView=view;
  workspace.dataset.orderView=view;
  dialog.querySelector('[data-action=order-review]')?.setAttribute('aria-expanded',String(view==='review'));
  dialog.querySelector('[data-order-resume]').hidden=!modal.product;
  if(!focus)return;
  dialog.querySelector('.modal-body').scrollTop=0;
  const focusTarget=view==='editor'?'#order-selection h3':view==='review'?'#order-review [data-action=order-catalog]':'[data-action=category][aria-pressed=true]';
  workspace.querySelector(focusTarget)?.focus({preventScroll:true});
}

function currentOrderLine(form, preview = false) {
  const item = state.menu.find(({id,enabled})=>id === modal.product && enabled !== false);
  if (!item) throw new Error('追加するメニューを選択してください。');
  if(isMenuSoldOut(state,item.id)||isBundleUnavailable(state,item))throw new Error('この商品または構成商品は販売停止・売切です。');
  const data = new FormData(form);
  const quantity = Number(data.get('quantity'));
  const castIds = data.getAll('castIds');
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) throw new Error('数量は1〜100の整数で入力してください。');
  if (item.requiresCast && !castIds.length) throw new Error('担当キャストを選択してください。');
  const serviceExcluded = data.has('orderServiceExcluded');
  const reason = String(data.get('orderServiceReason') ?? '').trim();
  if (serviceExcluded && !preview && (!reason || reason.length > 120)) {
    throw new Error('サービス料の除外理由を120文字以内で入力してください。');
  }
  const taxRate = data.get('orderTaxRate');
  const taxOverrideReason = preview ? 'プレビュー' : String(data.get('orderTaxReason') ?? '').trim();
  if (taxRate && (!taxOverrideReason || taxOverrideReason.length > 120)) throw new Error('税率を変更する理由を120文字以内で入力してください。');
  const {effective,optionSelections,expectedUnitPrice,expectedBundleSignature}=readOrderOptions(form,item,state);
  const lineDiscount = readOrderLineDiscount(data,preview);
  if (lineDiscount?.kind === 'amount' && lineDiscount.value > effective.price * quantity) throw new Error('値引き額はこの明細の小計以下にしてください。');
  return {menuId:item.id,quantity,castIds,expectedUnitPrice,
    ...(optionSelections.length&&{optionSelections}),...(expectedBundleSignature!==undefined&&{expectedBundleSignature}),
    ...(serviceExcluded && {serviceExcluded,serviceExclusionReason:preview ? 'プレビュー' : reason}),
    ...(taxRate && {taxRateOverride:Number(taxRate),taxOverrideReason}), ...(lineDiscount && {lineDiscount})};
}

function orderItemsFromForm(form, preview = false) {
  const items = [...modal.orderItems];
  if (modal.product) {
    const line = currentOrderLine(form,preview);
    if (modal.editingOrderIndex !== undefined) items[modal.editingOrderIndex] = line;
    else items.push(line);
  }
  return items;
}

function editTicketLineCommand(form, preview = false) {
  const data = new FormData(form);
  const line = state.tickets.find(({id}) => id === modal.ticketId)?.lines.find(({id}) => id === modal.lineId);
  const serviceExcluded = data.has('orderServiceExcluded');
  const changeService = form.elements.orderServiceExcluded && serviceExcluded !== (line?.serviceExcluded === true);
  const taxRate = data.get('orderTaxRate');
  const taxRateOverride = taxRate ? Number(taxRate) : null;
  const changeTax = taxRate !== null && taxRateOverride !== (line?.originalTaxRate !== undefined ? line?.taxRate : null);
  const lineDiscount = data.has('orderDiscountMode') ? readOrderLineDiscount(data,preview,true) : null;
  const changeDiscount = data.has('orderDiscountMode') && (lineDiscount?.kind !== line?.lineDiscount?.kind || lineDiscount?.value !== line?.lineDiscount?.value);
  return {type:'editTicketLine',ticketId:modal.ticketId,lineId:modal.lineId,quantity:Number(data.get('quantity')),
    price:Number(data.get('linePrice')),castIds:data.getAll('castIds'),reason:preview ? 'プレビュー' : data.get('reason'),
    ...(changeService && {serviceExcluded}), ...(changeTax && {taxRateOverride}), ...(changeDiscount && {lineDiscount})};
}

function updateOrderServicePreview() {
  const output = dialog.querySelector('#order-service-preview');
  if (!output) return;
  const form = output.closest('form');
  if(modal.type==='order')updateOrderReview(form);
  const selectedItem=modal.type==='order'&&state.menu.find(({id})=>id===modal.product);
  if (selectedItem?.optionGroups?.length||selectedItem?.bundleComponents?.length) {
    const price=form.querySelector('[data-order-option-price]');
    const stock=form.querySelector('[data-order-option-stock]');
    try {
      const {effective}=readOrderOptions(form,selectedItem,state);
      if(price)price.textContent=`${yen(effective.price)} / 点`;
      if(stock){const description=(effective.recipe??[]).map(need=>{const item=state.stock.find(row=>row.id===need.stockId);return item?`${item.name} ${number.format(need.quantity)}${item.unit}`:'';}).filter(Boolean).join('・');stock.textContent=description?`在庫引き落とし / 点　${description}`:'';}
    } catch {if(price)price.textContent='オプションを選択してください';if(stock)stock.textContent='';}
  }
  if (modal.type === 'order' && !selectedItem?.optionGroups?.length && !selectedItem?.bundleComponents?.length && !modal.orderItems.some(row=>row.optionSelections?.length||row.expectedBundleSignature) && !form.elements.orderServiceExcluded && !form.elements.orderTaxRate && !form.elements.orderDiscountMode
    && !modal.orderItems.some(({serviceExcluded,taxRateOverride,lineDiscount}) => serviceExcluded === true || taxRateOverride !== undefined || lineDiscount)) {
    output.textContent = '';
    return;
  }
  try {
    const command = modal.type === 'order'
      ? {type:'order',ticketId:modal.ticketId,items:orderItemsFromForm(form,true)}
      : editTicketLineCommand(form,true);
    const next = apply(state,command,Date.now(),{role:currentRole(),profileId:currentProfileId()});
    const {service,total,tax,lineDiscount} = quote(next,modal.ticketId);
    output.innerHTML = `<p class="field-help">伝票見込額 <strong>${yen(total)}</strong>（サービス料 ${yen(service)}・消費税 ${yen(tax)}${lineDiscount ? `・明細値引き ${yen(lineDiscount)}` : ''}）</p>`;
  } catch {
    output.innerHTML = '<p class="field-help">数量・担当・在庫などの明細を確認すると、伝票見込額を表示します。</p>';
  }
}

function refreshOrderSelection() {
  for (const control of dialog.querySelectorAll('[data-action=product]')) {
    control.setAttribute('aria-pressed',String(control.dataset.id === modal.product));
  }
  dialog.querySelector('#order-selection').innerHTML = renderProductDetails();
  dialog.querySelector('#order-cart').innerHTML = renderOrderCart();
  modal.orderDraftRaw=null;
  modal.orderInitialRaw=captureOrderForm(dialog.querySelector('form'));
  updateOrderServicePreview();persistOrderDraft();
}

function renderBillingSettings(tab) {
  const tabs = [['auto','自動延長'],['card','カード会計加算']];
  const nav = `<div class="seg billing-tabs" role="group" aria-label="設定の種類">${tabs.map(([id,title]) =>
    `<button type="button" data-action="billing-settings-tab" data-id="${id}" aria-pressed="${tab === id}">${title}</button>`).join('')}</div>`;
  if (tab === 'card') {
    const fee = getCardFeeSettings(state);
    return nav + `<label class="billing-switch"><span>ブランド未指定のカードに加算する</span>
      <input type="checkbox" role="switch" name="cardFeeEnabled"${fee.enabled ? ' checked' : ''}></label>
      ${label('加算率（%）',`<input type="number" name="cardFeeRate" min="0" max="100" step="0.01"
        inputmode="decimal" value="${fee.rateBps / 100}" required>`)}
      <p class="field-help">ブランドを選ばなかったカード支払分の税込加算率です。前受金と現金には加算しません。</p>
      <section class="payroll-edit-section"><h3>決済ブランド</h3>
        <p class="field-help">ブランドを選ぶと、ブランドごとの率を使います。決済契約で認められた率を登録してください。</p>
        <div data-payment-brand-settings>${(fee.brands ?? []).map(renderPaymentBrandSetting).join('')}</div>
        ${button('決済ブランドを追加','payment-brand-add',{glyph:'plus'})}
      </section>`;
  }
  const auto = getAutoExtensionSettings(state);
  const plans = getAutoExtensionPlans(state);
  const configured = plans.some(({id}) => id === auto.menuId);
  const selectedPlan = configured ? auto.menuId : plans[0]?.id;
  const planOptions = plans.map((plan) => `<option value="${escape(plan.id)}"${plan.id === selectedPlan ? ' selected' : ''}>
    ${escape(plan.name)} · ${plan.duration}分 · ${yen(plan.price)}/人</option>`).join('');
  return nav + `<label class="billing-switch"><span>自動延長を適用する</span>
    <input type="checkbox" role="switch" name="autoExtensionEnabled"${auto.enabled && configured ? ' checked' : ''}${plans.length ? '' : ' disabled'}></label>
    ${label('延長プラン',`<select name="autoExtensionPlan"${plans.length ? '' : ' disabled'}>
      ${planOptions || '<option value="">有効なプランがありません</option>'}</select>`)}
    ${auto.enabled && !configured ? '<p class="ops-highlight">設定中のプランは自動延長に使えません。選び直して保存してください。</p>' : ''}
    <p class="field-help">${plans.length ? '利用中の伝票が終了時刻を迎えると、選んだプランで延長を追加します。すでに時間を超過している卓では、設定後に選んだプランの時間が経過してから追加します。' : '在庫に連動しない延長プランを有効にすると、自動延長を設定できます。'}</p>
    <label class="billing-switch"><span>超過分の手動一括延長を許可する</span>
      <input type="checkbox" role="switch" name="bulkExtensionEnabled"${state.bulkExtensionEnabled !== false ? ' checked' : ''}></label>
    <p class="field-help">時間を過ぎた伝票に複数回分の延長を登録できます。</p>`;
}

function renderMenuPriceSettings(){
  const item=state.menu.find(row=>row.id===modal.priceMenuId),minimumDate=calculationRuleMinimumDate(state,operationBusinessDate(state));
  const book=menuPriceBook(state,modal.priceMenuId),selectable=[...state.menu,...(state.menuPriceHistory??[]).filter(book=>!state.menu.some(item=>item.id===book.menuId)).map(book=>({id:book.menuId,name:book.versions.at(-1)?.name??book.menuId,category:'削除済み',archived:true}))];
  if(!item&&!book)return '<p class="notice">メニューを先に登録してください。</p>';
  const effective=effectiveMenuPriceVersions(book),pending=new Set(pendingMenuPriceVersions(book).map(row=>row.id)),latest=new Set(effective.map(row=>row.id)),cancelled=new Set((book?.versions??[]).filter(row=>row.kind==='cancel').map(row=>row.targetId));
  const limit=modal.priceHistoryLimit??50,versions=[...(book?.versions??[])].reverse(),rows=versions.slice(0,limit).map(row=>{
    const status=row.kind==='cancel'?'取消記録':cancelled.has(row.id)?'予約取消済':!latest.has(row.id)?'同日差替済':pending.has(row.id)?'将来適用予定':row.id===book.activeVersionId?'現在の適用版':'過去の適用版';
    return `<details class="payroll-edit-section"><summary>${escape(row.effectiveFrom)} ｜ ${escape(status)}${row.kind==='price'?' ｜ '+yen(row.price):''}</summary><p class="field-help">${escape(row.name)} ・ ${escape(row.actor.label)} ・ ${escape(new Date(row.at).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'}))}<br>理由：${escape(row.reason)}<br>記録ID ${escape(row.id)}</p>${pending.has(row.id)&&permittedAction('menu-price-cancel')?button('予約を取り消す','menu-price-cancel',{id:row.id,data:`data-menu-id="${escape(modal.priceMenuId)}"`,tone:'quiet'}):''}</details>`;
  }).join('');
  return `<p class="form-copy">商品・セット・延長の基準料金を営業日ごとに変更できます。現在営業日の新しい注文には保存後から適用し、将来日はその日以降の開店時から適用します。既存の伝票明細、オプションの価格差、在庫レシピ・時間・歩合は変えません。</p>
    ${label('料金を設定・履歴を確認するメニュー',`<select name="priceScheduleMenu" required>${selectable.map(row=>`<option value="${escape(row.id)}"${row.id===modal.priceMenuId?' selected':''}>${escape(row.category)} ｜ ${escape(row.name)}${row.enabled===false?'（非表示）':''}</option>`).join('')}</select>`)}
    ${item?`<p class="ops-highlight">現在の基準料金 ${yen(item.price)}${book?.activeVersionId?' ｜ 適用版 '+escape(book.activeVersionId):''}</p>
    ${label('適用開始営業日',`<input type="date" name="priceScheduleDate" min="${escape(minimumDate)}" value="${escape(modal.priceDraft?.date??minimumDate)}" required>`)}
    ${label('新しい基準料金（円）',`<input type="number" name="priceScheduleAmount" min="0" max="100000000" step="1" inputmode="numeric" value="${escape(modal.priceDraft?.price??item.price)}" required>`)}
    ${operationReason({title:'料金変更・予約理由'})}`:'<p class="ops-highlight">削除済みメニューの履歴です。新たな料金変更は登録できません。</p>'}
    <section class="payroll-edit-section"><h3>このメニューの料金変更履歴</h3>${cloudState.liveScope?.omittedFields?.includes('settings.rule-history')?'<p class="notice">ここには現在の適用版のみ表示します。過去の版・予約は「締め済み履歴を分割表示」の料金・歩合設定の個別閲覧から確認できます。</p>':''}<p class="field-help">同日の版は新しいものが有効になります。未適用の予約は取り消せます。同日差替前の版は復活しません。正の料金を適用した商品はレシートに印字されます。</p>${book?`<p class="field-help">記録開始時の基準料金：${yen(book.baselinePrice)}</p>`:''}${rows||'<p class="field-help">まだ料金の変更履歴はありません。</p>'}${versions.length>limit?button('さらに履歴を表示','menu-price-history-more',{tone:'quiet'}):''}</section>`;
}
function renderCalculationSettings() {
  const settings = getCalculationSettings(state),minimumDate=calculationRuleMinimumDate(state,operationBusinessDate(state)),history=state.calculationRuleHistory;
  const active=calculationRuleAt(history,history?.appliedDate??minimumDate),latestByDate=new Map();
  for(const row of history?.versions??[])latestByDate.set(row.effectiveFrom,row.id);
  const dateLabels={exclusive:'税抜価格',inclusive:'税込価格',serviceInclusive:'消費税をサービス料に含める'},roundLabels={floor:'切り捨て',round:'四捨五入',ceil:'切り上げ'};
  const historyRows=[...(history?.versions??[])].reverse().map(row=>{
    const superseded=latestByDate.get(row.effectiveFrom)!==row.id,status=superseded?'同日差替済':row.id===active?.id?'現在の適用版':row.effectiveFrom>(history?.appliedDate??minimumDate)?'将来適用予定':'過去適用版',rule=row.settings;
    const allocation=Object.entries(rule.castAllocation??{}).map(([key,value])=>`${({amount:'歩合額',points:'ポイント',quantity:'担当数量',sales:'個人売上',cost:'個人原価'})[key]}：${value.unit} / ${roundLabels[value.mode]}`).join('・');
    return `<details class="payroll-edit-section"><summary>${escape(row.effectiveFrom)} ｜ ${escape(status)} ｜ サービス ${rule.serviceRateBps/100}%</summary><p class="field-help">${escape(dateLabels[rule.priceMode])} ・ ${rule.serviceBase==='beforeDiscount'?'値引き前':'値引き後'} ・ サービス丸め ${escape(roundLabels[rule.serviceRounding])} / ${rule.serviceRoundingUnit??1}円 ・ 税丸め ${escape(roundLabels[rule.taxRounding])}</p><p class="field-help">個人売上値引き：${escape(personalSalesDiscountModes[rule.personalSalesDiscountMode??'reflect'])} ｜ 個別サービス除外 ${rule.allowOrderServiceExclusion?'許可':'不可'} ／ 税率変更 ${rule.allowOrderTaxOverride?'許可':'不可'} ／ 明細値引き ${rule.allowOrderLineDiscount?'許可':'不可'}</p>${allocation?`<p class="field-help">キャスト配分：${escape(allocation)}</p>`:''}<p class="field-help">${escape(row.actor.label)} ・ ${escape(new Date(row.at).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'}))}<br>理由：${escape(row.reason)}</p></details>`;
  }).join('');
  const choices = (name,values,selected = settings[name]) => `<select name="${name}">${Object.entries(values).map(([key,label])=>
    `<option value="${key}"${String(selected)===key ? ' selected' : ''}>${label}</option>`).join('')}</select>`;
  const rounding = {floor:'切り捨て',round:'四捨五入',ceil:'切り上げ'};
  const shareNames = {amount:'歩合額',points:'歩合ポイント',quantity:'担当数量',sales:'個人売上',cost:'個人原価'};
  const shareRules = Object.entries(castAllocationUnits).map(([metric,units]) => {
    const rule = settings.castAllocation?.[metric];
    const unitLabels = {...Object.fromEntries(units.map((unit) => [unit,
      metric === 'points' ? `${unit / 1000}pt` : metric === 'quantity' ? `${unit / 10_000}単位` : `${unit}円`]))};
    return `<div class="form-grid payroll-edit-section"><strong>${shareNames[metric]}</strong>
      ${label('丸め単位',choices(`allocationUnit-${metric}`,{'':'配分の端数を順に配る',...unitLabels},rule?.unit ?? ''))}
      ${label('丸め方法',choices(`allocationMode-${metric}`,rounding,rule?.mode ?? 'round'))}</div>`;
  }).join('');
  const toggle = (key,title) => `<label class="billing-switch"><span>${title}</span>
    <input type="checkbox" role="switch" name="${key}"${settings[key] ? ' checked' : ''}></label>`;
  return `<p class="ops-highlight">現在の適用版：${active?escape(active.effectiveFrom)+'営業日から':'初期設定'} ｜ ${settings.serviceRateBps/100}%</p>
    ${label('適用開始営業日',`<input type="date" name="calculationEffectiveFrom" min="${escape(minimumDate)}" value="${escape(minimumDate)}" required>`)}
    <p class="field-help">本営業日を指定すると、保存後の新規来店から適用。将来日を指定するとその営業日の開店時から自動適用します。すでに作成済みの伝票は元の設定で会計します。同じ適用日を改めて登録すると最新の版に差し替わり、前の版は履歴に残ります。</p><div class="form-grid">
    ${label('サービス料率（%）',`<input type="number" name="serviceRate" min="0" max="100" step="0.01" value="${settings.serviceRateBps / 100}" required inputmode="decimal">`)}
    ${label('メニュー価格と消費税',choices('priceMode',{exclusive:'税抜価格',inclusive:'税込価格',serviceInclusive:'消費税をサービス料に含める'}))}
    ${label('サービス料の計算基準',choices('serviceBase',{afterDiscount:'値引き後の小計',beforeDiscount:'値引き前の小計'}))}
    ${label('サービス料の端数',choices('serviceRounding',rounding))}
    ${label('サービス料の丸め単位',choices('serviceRoundingUnit',Object.fromEntries(serviceRoundingUnits.map((unit) => [unit,`${unit}円`])),settings.serviceRoundingUnit ?? 1))}
    ${label('消費税の端数',choices('taxRounding',rounding))}
    ${label('値引きの個人売上への既定の反映',choices('personalSalesDiscountMode',personalSalesDiscountModes,settings.personalSalesDiscountMode ?? 'reflect'))}
    </div><p class="field-help">税・サービス料の計算は新規来店に適用します。「消費税をサービス料に含める」では小計とサービス料の合計から消費税を内訳として計算します。</p>
    ${toggle('allowOrderServiceExclusion','注文明細ごとのサービス料除外を許可する')}
    ${toggle('allowOrderTaxOverride','注文明細ごとの消費税率変更を許可する')}
    ${toggle('allowOrderLineDiscount','注文明細ごとの値引きを許可する')}
    <p class="field-help">明細ごとの調整は、管理者が理由を入力して新規注文や会計前の明細に適用します。</p>
    <details class="payroll-edit-section"><summary>複数キャストに分ける場合の端数設定</summary>
      <p class="field-help">丸めはキャストごとの成績に適用します。お客様の会計額と商品の入出庫数は変わりません。</p>${shareRules}</details>
      ${operationReason({title:'計算設定の変更・予約理由'})}<section class="payroll-edit-section"><h3>適用日と変更履歴</h3><p class="field-help">初期値は記録開始時の設定です。過去の伝票はそれぞれ保存した元の計算条件を使います。予約を変更するには同じ適用日で新たに設定を保存します。</p>${cloudState.liveScope?.omittedFields?.includes('settings.rule-history')?'<p class="notice">適用中の版のみ表示しています。過去と予約は料金・歩合設定の個別閲覧で確認できます。</p>':''}${historyRows||'<p class="field-help">まだ適用日付きの記録がありません。</p>'}</section>`;
}

function checkoutReturnButton(){
  return modal.checkoutReturn?button('お会計に戻る','checkout-return',{id:modal.ticketId,tone:'quiet'}):'';
}

function renderCheckoutOther(ticket,q){
  const ticketActions=(ticket.coupon?'':button('値引き','discount',{id:ticket.id,tone:'secondary'}))
    +button('伝票分割','ticket-split',{id:ticket.id,tone:'secondary'})
    +(ticket.guests>1?button('同卓先行会計','ticket-partial-settle',{id:ticket.id,tone:'secondary'}):'');
  const mixed=!modal.splitPayments&&!modal.individualCheckout&&q.remaining>0
    ? button('複数の方法で支払う','checkout-split-methods',{tone:'secondary'}):'';
  const individual=!modal.individualCheckout&&permittedAction('payment-equal-split')&&q.remaining>0
    ? renderEqualSplitHint(q.remaining,ticket.guests,{yen,button})+renderIndividualCheckoutControls(ticket,q.remaining,null,{yen,button}):'';
  return ticketActions||mixed||individual?`<details class="np-checkout-extra"><summary>その他${icon('chevron-down',16)}</summary><div>
    ${ticketActions||mixed?`<div class="ops-actions">${ticketActions}${mixed}</div>`:''}${individual}</div></details>`:'';
}

function renderPayment(entry,index,simple=false) {
  const fields=`<div class="payment-brand-fields" data-payment-brand-fields>${renderPaymentBrandFields(entry)}</div>`;
  if(simple)return `<div class="payment-row np-checkout-one-payment">
    <input type="hidden" name="paymentMethod" value="${escape(entry.method)}"><input type="hidden" name="paymentAmount" value="${entry.amount}">${fields}</div>`;
  return `<div class="payment-row">${label('支払方法',methodSelect('paymentMethod',entry.method))}
    ${label('会計に充当する額（円）',`<input type="number" name="paymentAmount" min="0" step="1" value="${entry.amount}" inputmode="numeric" required>`)}
    ${modal.payments.length>1?button('','remove-payment',{id:index,glyph:'x',cls:'icon-btn',data:'aria-label="支払い行を削除"'}):''}
    ${renderPersonSelector(modal.individualCheckout,entry)}${fields}</div>`;
}

function currentPayments() {
  return [...dialog.querySelectorAll('.payment-row')].map((row)=>{
    const brandId = row.querySelector('[name=paymentBrand]')?.value;
    const waiveFee = row.querySelector('[name=paymentWaiveFee]')?.checked;
    const selectedPerson=row.querySelector('[name=paymentPerson]')?.value;
    return {method:row.querySelector('[name=paymentMethod]').value,amount:Number(row.querySelector('[name=paymentAmount]').value),
      ...(brandId && {brandId}),...(waiveFee && {waiveFee}),...(selectedPerson!==undefined&&selectedPerson!==''&&{personIndex:Number(selectedPerson)})};
  });
}

const savedDepositPaymentTerms = '!saved';

function renderPaymentBrandFields(entry, saved = null, prefix = 'payment') {
  const settings = getCardFeeSettings(state);
  const brands = (settings.brands ?? []).filter(({enabled,method}) => enabled && method === entry.method);
  const showSaved = saved?.method === entry.method && ['card','qr'].includes(entry.method);
  const keepingSaved = showSaved && entry.brandId === savedDepositPaymentTerms;
  const savedLabel = saved?.brandName || (saved?.method && tenderMethods[saved.method]);
  const savedOption = showSaved ? `<option value="${savedDepositPaymentTerms}"${keepingSaved ? ' selected' : ''}>登録時の設定（${escape(savedLabel)}）</option>` : '';
  const chosen = brands.find(({id})=>id === entry.brandId);
  const rate = chosen?.rateBps ?? (entry.method === 'card' && settings.enabled ? settings.rateBps : 0);
  const options = brands.map(({id,name,rateBps}) =>
    `<option value="${escape(id)}"${entry.brandId === id ? ' selected' : ''}>${escape(name)}（+${rateBps / 100}%）</option>`).join('');
  const brand = brands.length || showSaved ? label('決済ブランド',`<select name="${prefix}Brand">${savedOption}<option value=""${showSaved && !keepingSaved && !chosen ? ' selected' : ''}>指定しない</option>${options}</select>`) : '';
  const waive = !keepingSaved && rate > 0 && canWaivePaymentFee(currentRole()) ? `<label class="inline-check">
    <input type="checkbox" name="${prefix}WaiveFee"${entry.waiveFee ? ' checked' : ''}>この支払いの加算を免除</label>` : '';
  return brand + waive;
}

function currentDeposit() {
  return state.tickets.find(({id}) => id === modal.ticketId)?.deposits.find(({id}) => id === modal.depositId);
}

function readDepositPayment() {
  const method = dialog.querySelector('[name=depositMethod]').value;
  const amount = Number(dialog.querySelector('[name=depositAmount]').value);
  const brand = dialog.querySelector('[name=depositBrand]')?.value;
  const waiveFee = dialog.querySelector('[name=depositWaiveFee]')?.checked;
  return {method,amount,...(brand === savedDepositPaymentTerms ? {preservePaymentTerms:true} : brand ? {brandId:brand} : {}),
    ...(waiveFee && {waiveFee:true})};
}

function updateDepositPreview() {
  const panel = dialog.querySelector('[data-deposit-fee-preview]');
  if (!panel) return;
  const payment = readDepositPayment();
  modal.expectedDepositFee = undefined;
  panel.hidden = !['card','qr'].includes(payment.method);
  if (panel.hidden) { modal.expectedDepositFee = 0; return; }
  panel.hidden = !Number.isSafeInteger(payment.amount) || payment.amount <= 0;
  if (panel.hidden) return;
  try {
    const terms = getDepositPaymentTerms(state,payment,currentDeposit());
    modal.expectedDepositFee = terms.cardFee ?? 0;
    panel.innerHTML = `<dl><div><dt>会計に充当する額</dt><dd>${yen(payment.amount)}</dd></div>
      <div><dt>決済加算（税込）</dt><dd>${yen(terms.cardFee ?? 0)}</dd></div>
      <div><dt>${escape(terms.brandName || tenderMethods[payment.method])}端末の決済額</dt><dd>${yen(depositGrossAmount({...payment,...terms}))}</dd></div></dl>`;
  } catch (error) { panel.textContent = error.message; }
}

function renderPaymentBrandSetting(brand) {
  return `<div class="form-grid payment-brand-setting" data-payment-brand-setting data-id="${escape(brand.id)}">
    ${label('ブランド名',`<input name="brandName" maxlength="40" value="${escape(brand.name)}" required>`)}
    ${label('決済種別',`<select name="brandMethod"><option value="card">カード</option><option value="qr"${brand.method === 'qr' ? ' selected' : ''}>QR決済</option></select>`)}
    ${label('ブランド別加算率（%）',`<input type="number" name="brandFeeRate" min="0" max="100" step="0.01" value="${brand.rateBps / 100}" required inputmode="decimal">`)}
    <div class="ops-actions"><label class="inline-check"><input type="checkbox" name="brandEnabled"${brand.enabled ? ' checked' : ''}>会計で選択する</label>
    ${button('削除','payment-brand-remove',{glyph:'x',tone:'quiet'})}</div>
  </div>`;
}

function currentPaymentBrands(form) {
  return [...form.querySelectorAll('[data-payment-brand-setting]')].map((row)=>({
    id:row.dataset.id,name:row.querySelector('[name=brandName]').value,method:row.querySelector('[name=brandMethod]').value,
    rateBps:Math.round(Number(row.querySelector('[name=brandFeeRate]').value) * 100),enabled:row.querySelector('[name=brandEnabled]').checked,
  }));
}

function updateSettledContentsPreview(form) {
  const display = form?.querySelector('[data-settled-preview]');
  if (!display) return;
  try {
    const {ticket} = findSettledCustomerTicket(state,modal.ticketId);
    const {totals,change} = previewSettledContents(state,ticket,{...readSettledContents(form,modal),at:Date.now()});
    modal.previewSettledTotal = totals.total;
    display.textContent = `訂正後 ${yen(totals.total)} ／ 差額 ${change > 0 ? '+' : ''}${yen(change)}`;
  } catch (error) { modal.previewSettledTotal = null; display.textContent = error.message; }
}

function updateCheckoutCash(amount){
  const panel=dialog.querySelector('#cash-tender');
  if(!panel)return true;
  const input=panel.querySelector('[name=cashReceived]'),output=panel.querySelector('#cash-tender-change');
  panel.hidden=amount<=0;
  input.disabled=panel.hidden;
  if(panel.hidden){input.value='';return true;}
  panel.dataset.cashAmount=String(amount);
  const exact=panel.querySelector('[data-action=checkout-cash-exact]');
  if(exact)exact.disabled=amount>cashEntryMaximum;
  panel.querySelector('[data-checkout-cash-due]').textContent=yen(amount);
  input.placeholder=String(amount);
  const empty=input.value===''&&!input.validity.badInput;
  const received=empty?amount:input.valueAsNumber;
  const valid=Number.isSafeInteger(received)&&received>0&&(empty||received<=cashEntryMaximum);
  const shortage=valid&&received<amount;
  output.querySelector('span').textContent=shortage?'現金の不足額':'お釣り';
  output.querySelector('strong').textContent=valid?yen(Math.abs(received-amount)):'—';
  output.classList.toggle('result-warn',shortage||!valid);
  return empty||valid&&!shortage;
}

function updateCheckoutAlternatives(payment,due){
  const controls=dialog.querySelectorAll('[data-action=checkout-method]');
  if(!controls.length)return;
  const terms=modal.methodTerms??={};
  const {method,brandId,waiveFee}=payment;
  terms[method]={brandId,waiveFee};
  modal.payments=[payment];
  for(const control of controls){
    const choice=control.dataset.id;
    const amount=control.querySelector('[data-method-total]'),difference=control.querySelector('[data-method-difference]');
    const description=dialog.querySelector(`[data-method-description="${choice}"]`);
    control.setAttribute('aria-pressed',String(choice===method));
    try{
      const fee=getSettlementPaymentFees(state,[{method:choice,amount:due,...terms[choice]}]).total;
      const text=yen(due+fee);
      const delta=paymentDifference(fee,yen);
      const accessibleText=`お支払い ${text}、現金との差額 ${delta}`;
      if(amount.textContent!==text)amount.textContent=text;
      difference.textContent=choice==='cash'?'基準':delta;
      if(description.textContent!==accessibleText)description.textContent=accessibleText;
    }catch{
      amount.textContent='—';
      difference.textContent='—';
      description.textContent='決済条件を確認してください。';
    }
  }
}

function updatePaymentNote() {
  if(modal?.type!=='settle')return;
  const checkoutButton=dialog.querySelector('#submit-dialog');
  if(!checkoutButton)return;
  const plan=openTerminalPlan(state,modal.ticketId);
  const note=dialog.querySelector('#payment-note');
  if(!note){
    const validCash=plan?updateCheckoutCash(getCashPaymentAmount(planPayments(plan))):true;
    checkoutButton.disabled=committing||!validCash;
    return;
  }
  const payments=currentPayments(),due=quote(state,modal.ticketId).remaining;
  const left=due-payments.reduce((sum,entry)=>sum+entry.amount,0);
  const cashApplied=getCashPaymentAmount(payments);
  const external=payments.filter(row=>['card','qr'].includes(row.method)&&row.amount>0);
  const useTerminal=terminalPaymentEnabled(state)&&external.length>0;
  checkoutButton.textContent=useTerminal?'端末決済の確認へ':'会計を確定';
  const validCash=updateCheckoutCash(useTerminal?0:cashApplied);
  note.hidden=left===0;
  note.innerHTML=left===0?'':`<span>${left>0?'未充当の金額':'超過した金額'}</span><strong>${yen(Math.abs(left))}</strong>`;
  note.classList.toggle('result-warn',left!==0);
  const terminalNote=dialog.querySelector('[data-checkout-terminal-note]');
  terminalNote.hidden=external.length===0;
  terminalNote.textContent=useTerminal?'外部端末を操作する前に、決済結果の確認へ進みます。':'外部端末での決済を確認してから会計を確定してください。';
  updateCheckoutAlternatives(payments[0],due);
  const cardPreview=dialog.querySelector('#card-fee-preview');
  const total=dialog.querySelector('[data-checkout-total]'),feeLabel=dialog.querySelector('[data-checkout-fee]');
  let breakdown;
  try{breakdown=getSettlementPaymentFees(state,payments);}
  catch(error){
    cardPreview.hidden=false;
    cardPreview.textContent=error.message;
    total.textContent=yen(due);
    feeLabel.hidden=true;
    checkoutButton.disabled=true;
    return;
  }
  const {fees,total:fee}=breakdown;
  const totalLabel=yen(due+fee);
  if(total.textContent!==totalLabel)total.textContent=totalLabel;
  feeLabel.hidden=fee<=0;
  feeLabel.textContent=`決済加算 ${yen(fee)} 込み`;
  cardPreview.hidden=false;
  const breakdownHtml=renderCheckoutBreakdown(due,payments,breakdown,{escape,yen},{single:!modal.splitPayments&&!modal.individualCheckout});
  if(!cardPreview.firstElementChild||modal.checkoutBreakdown!==breakdownHtml){
    cardPreview.innerHTML=breakdownHtml;
    modal.checkoutBreakdown=breakdownHtml;
  }
  const individualPreview=dialog.querySelector('[data-individual-preview]');
  let validIndividual=true;
  if(individualPreview&&modal.individualCheckout){
    const positive=payments.filter(row=>row.amount>0);
    const request=individualDraftRequest(dialog,modal.individualCheckout,positive);
    const ticket=state.tickets.find(row=>row.id===modal.ticketId);
    const positiveFees=fees.filter((_,index)=>payments[index].amount>0);
    individualPreview.innerHTML=renderIndividualPreview(request,positive,due,ticket.guests,positiveFees,{escape,yen});
    try{normalizeIndividualCheckout(request,positive,due,ticket.guests);}catch{validIndividual=false;}
  }
  const invalidRows=Boolean(dialog.querySelector('#payment-rows input:invalid'));
  checkoutButton.disabled=committing||left!==0||!validCash||!validIndividual||invalidRows;
}

function reviseProduct() {
  dialog.querySelector('#order-products').innerHTML = renderProducts();
}

function updateOrderSearch(event){
  if(modal?.type!=='order'||event.target.id!=='menu-search'||event.isComposing)return;
  const search=event.target.value;
  if(search===modal.search)return;
  if(!modal.search.trim()&&search.trim()&&modal.category==='よく使う'){
    modal.restoreOrderFavorites=true;
    modal.category='';
  }else if(!search.trim()&&modal.restoreOrderFavorites){
    modal.restoreOrderFavorites=false;
    modal.category='よく使う';
  }
  modal.search=search;
  modal.orderProductLimit=orderCatalogPageSize;
  refreshOrderCatalog();
}

function refreshOrderCatalog(){
  for(const control of dialog.querySelectorAll('.order-seg [data-action=category]')){
    control.setAttribute('aria-pressed',String(control.dataset.id===modal.category));
  }
  reviseProduct();
  persistOrderDraft();
}

async function focusActiveTicket(id){
  if(!state.tickets.find(t=>t.id===id)?.npTargetStub)return;
  try{await cloud.focusTicket(id);}catch(error){toast(error.message,{error:true});}
}

async function openFloorAttention(target){
  if(page!=='floor'||dialog.open||committing)return;
  const now=Date.now(),notices=cloudState.coldOffline?[]:getAutoExtensionNotices(state,now);
  const row=floorAttention(state,notices,getVisitEndNotices(state,now,notices)).find(({ticket})=>ticket.id===target.dataset.id);
  if(!row)return;
  const {ticket,kind,automaticNotice}=row;
  const ids=new Set(ticket.tableIds);
  const localTable=floorView==='plan'?state.tables.find(table=>table.area===planArea&&ids.has(table.id)):null;
  const tableId=ids.has(selected)?selected:localTable?.id??ticket.tableIds[0];
  if(!revealVisitTable(tableId,ticket,{detail:true}))return;
  const origin={ticketId:ticket.id,tableId,scope:visitWorkspaceKey()};
  attentionReturn=origin;
  render({preserveFocus:true});
  const focusDetail=()=>app.querySelector(floorDetailIsOverlay()?'.detail-mobile-close':'.detail[data-ticket]')?.focus({preventScroll:true});
  focusDetail();
  if(ticket.npTargetStub)await focusActiveTicket(ticket.id);
  if(attentionReturn!==origin||page!=='floor'||selected!==tableId||!mobileDetails||dialog.open||origin.scope!==visitWorkspaceKey())return;
  const current=getTicketForTable(state,tableId);
  if(!current||current.id!==ticket.id||current.status!==ticket.status||current.npTargetStub)return;
  const currentNotice=automaticNotice&&getAutoExtensionNotices(state,Date.now()).find(notice=>notice.ticketId===current.id);
  const automatic=target.dataset.attentionAuto;
  if(automatic){
    if(!currentNotice)return;
    if(automatic==='pause'&&permittedAction('auto-extension-pause'))await changeVisitAutoExtension(current.id,'manual');
    if(automatic==='checkout'&&permittedAction('auto-extension-checkout')&&permittedAction('settle'))await changeVisitAutoExtension(current.id,'checkout');
    return;
  }
  if(kind==='checkout'&&!Number.isSafeInteger(current.checkoutRequestedAt)||kind==='extend'&&current.endsAt!==ticket.endsAt)return;
  const [action]=floorAttentionAction(current,kind,currentNotice);
  if(action==='auto-extension-checkout')await changeVisitAutoExtension(current.id,'checkout');
  else if(action==='settle')await openSettlement(current.id);
  else if(action!=='detail')openDialog(action,{ticketId:current.id});
  else focusDetail();
}

function openTicket(id) {
  const ticket = state.tickets.find(item=>item.id===id);
  if (!ticket) return;
  if (['departed','void'].includes(ticket.status)) { openDialog('receipt',{ticketId:id}); return; }
  if (dialog.open) dialog.close();
  attentionReturn=null;
  const preferred=ticket.tableIds.includes(selected)?selected:ticket.tableIds[0];
  revealVisitTable(preferred,ticket,{detail:true});
  go('floor');
  if(ticket.npTargetStub)void focusActiveTicket(id);
}

function refreshTicketTransfer(event) {
  if(!['ticket-split','ticket-merge','ticket-partial-settle'].includes(modal?.type))return;
  const output=dialog.querySelector('#ticket-transfer-preview'),submit=dialog.querySelector('#submit-dialog');
  if(!output||!submit)return;
  const confirmation=dialog.querySelector('[name=partialCheckoutExternalConfirmed]');
  const confirmationLabel=confirmation?.closest('[data-partial-external-confirm]');
  if(confirmation&&event?.target?.name&&event.target.name!=='partialCheckoutExternalConfirmed'&&event.target.name!=='reason')confirmation.checked=false;
  try {
    const mode=modal.type==='ticket-partial-settle'?'partial':modal.type==='ticket-split'?'split':'merge';
    const command=readTicketTransferAction(dialog.querySelector('#dialog-form'),mode,modal.ticketId,{preview:true});
    const next=previewTicketTransfer(state,command,Date.now(),{...demoActor(),role:currentRole()});
    modal.transferPreview=next;
    output.innerHTML=renderTicketTransferPreview(next,mode,{yen,escape});
    const requiresConfirmation=mode==='partial'&&command.nonCashPayments?.length>0;
    if(confirmationLabel)confirmationLabel.hidden=!requiresConfirmation;
    submit.disabled=requiresConfirmation&&!command.externalTenderConfirmed;
  } catch(error){
    modal.transferPreview=null;
    output.innerHTML=`<p class="ops-highlight" role="alert">${escape(error.message)}</p>`;
    if(confirmationLabel)confirmationLabel.hidden=true;
    submit.disabled=true;
  }
}

async function finalizeSameTableCheckout(command,preview){
  const ids=new Set(state.tickets.map(row=>row.id));
  const next=await commit({...command,expectedSourceTotal:preview.sourceQuote.total,expectedTargetTotal:preview.targetQuote.total,
    expectedSourceDue:preview.sourceQuote.remaining,expectedTargetDue:preview.targetQuote.remaining,expectedSourceGuests:preview.source.guests+preview.target.guests,
    expectedCardFee:preview.paymentPlan.cardFee,expectedPaymentFees:preview.paymentPlan.fees},
    '先行会計と退店を確定しました。残りのお客様は同じ卓に滞在中です。',(updated)=>{
      const source=updated.tickets.find(row=>row.id===command.ticketId&&row.status==='open');
      if(source){revealTable(source.tableIds[0]);area=null;filter='all';mobileDetails=true;}
    });
  if(next){const child=next.tickets.find(row=>row.sameTableCheckout&&row.splitFrom?.ticketId===command.ticketId&&!ids.has(row.id));
    if(child)openDialog('receipt',{ticketId:child.id});}
}

async function confirmDraftBeforeCheckout(ticketId){
  const ticket=state.tickets.find(row=>row.id===ticketId&&row.status==='open'),scope=activeOrderDraftScope(),visit=orderDraftVisit(state,ticket);
  if(scope?.mode==='cloud'&&persistentDeviceLock.snapshot.enabled&&persistentDeviceLock.snapshot.uid===scope.uid){
    if(!protectedKey(scope.uid)){persistentDeviceLock.lock();syncDeviceLockScreen();return false;}
    try{await activateProtectedDrafts(scope.uid);const rows=await protectedDraftVault.list(scope.uid,protectedKey(scope.uid));if(JSON.stringify(activeOrderDraftScope())!==JSON.stringify(scope)||isDeviceLocked())return false;orderDraftStore.activateProtectedCloud(scope.uid,rows);}
    catch(error){toast(error.message||'保護された注文下書きを確認できません。',{error:true});return false;}
  }
  const saved=orderDraftStore.get(scope,visit);if(!saved)return true;
  if(saved.data.operationId){toast('この伝票には送信結果が未確認の注文があります。同期状況と伝票を確認してください。',{error:true});return false;}
  if(!window.confirm('この端末に未確定の注文下書きがあります。注文には含めず、下書きを破棄して会計へ進みますか？'))return false;
  const key=scope?.mode==='cloud'&&protectedKey(scope.uid);
  if(key&&saved.data.draftId)try{await protectedDraftVault.discard(scope,visit,saved.data.draftId,key);}catch(error){toast(error.message,{error:true});return false;}
  if(!orderDraftStore.discard(scope,visit)){toast('端末の下書きの保存状態を確認できません。先に注文画面で下書きを確認してください。',{error:true});return false;}
  return true;
}
async function openSettlement(ticketId,method='cash') {
  const storeId=cloudState.store?.id;
  const entry=dialog.open?modal:null;
  if(!permittedAction('settle')||!await confirmDraftBeforeCheckout(ticketId)||!permittedAction('settle')||cloudState.store?.id!==storeId
    ||(entry?modal!==entry||!dialog.open:dialog.open)
    ||!state.tickets.some(row=>row.id===ticketId&&row.status==='open'&&!row.discountRequest))return;
  openDialog('settle',{ticketId,payments:[{method,amount:quote(state,ticketId).remaining}]});
}

async function commitTerminalPayment(command,message,ticketId){
  const storeId=cloudState.store?.id;const next=await commit(command,message);
  if(next&&ticketId&&!isDeviceLocked()&&cloudState.store?.id===storeId)openSettlement(ticketId);
}

async function changeVisitAutoExtension(ticketId, source) {
  if (page !== 'floor' || dialog.open || committing || pendingVisitAutoExtensionTicket) return;
  const ticket = state.tickets.find((entry) => entry.id === ticketId && entry.status === 'open');
  const resuming = source === 'resume';
  if (!ticket || (resuming && !isVisitAutoExtensionPaused(ticket))) return;
  const checkout = source === 'checkout';
  const command = resuming ? {type:'resumeVisitAutoExtension',ticketId} : {type:'pauseVisitAutoExtension',ticketId,source};
  if (checkout && ticket.discountRequest) {
    toast('値引きの承認後に会計できます。',{error:true});
    return;
  }
  const scope=JSON.stringify(activeOrderDraftScope());
  if(checkout&&(!await confirmDraftBeforeCheckout(ticketId)||isDeviceLocked()||scope!==JSON.stringify(activeOrderDraftScope())||dialog.open||committing))return;
  pendingVisitAutoExtensionTicket = ticketId;
  render({preserveFocus:true});
  try {
    await commit(command,checkout || resuming ? null : '今回の来店の自動延長を止めました。', (next) => {
        const current = next.tickets.find((entry) => entry.id === ticketId && entry.status === 'open');
        if (!current) return;
        if (resuming) {
          const deadline = getTicketAutoExtensionAt(next,current);
          toast(deadline == null ? '今回の停止を解除しました。店舗と卓の設定に従います。'
            : `自動延長を再開しました。次の自動延長は${dateTime.format(deadline)}です。`);
          app.querySelector('.detail-dock button:not(:disabled)')?.focus({preventScroll:true});
        } else if (checkout && !current.discountRequest) {
          const preferred=current.tableIds.includes(selected)?selected:current.tableIds[0];
          revealVisitTable(preferred,current,{detail:true});
          openSettlement(ticketId);
        } else {
          const table = [...app.querySelectorAll('[data-action=table]')]
            .find((entry) => current.tableIds.includes(entry.dataset.id));
          const resume = app.querySelector('.detail.mobile-visible [data-action=auto-extension-resume]');
          (resume ?? table ?? app.querySelector('#workspace'))?.focus({preventScroll:true});
          if (checkout) toast('値引きの承認後に会計できます。',{error:true});
        }
      },{fromWorkspace:'floor'});
  } finally {
    pendingVisitAutoExtensionTicket = null;
    render({preserveFocus:true});
  }
}

function modalFromAction(target) {
  const {action,id} = target.dataset;
  const checkoutReturn=modal?.type==='settle'&&modal.ticketId===id?{method:currentPayments()[0]?.method??'cash'}:null;
  if(cloudState.liveScope&&['customer-detail','customer-edit'].includes(action)){void openScopedCustomerDialog(action,id);return;}
  if (['customer-new','customer-import'].includes(action)) openDialog(action);
  if (['customer-detail','customer-edit','customer-merge','customer-link'].includes(action)) openDialog(action,{customerId:id});
  if (action === 'ticket-partial-settle') {
    const scope = JSON.stringify(activeOrderDraftScope());
    const menu = ['ticket-more','settle'].includes(modal?.type)&&modal.ticketId===id?modal:null;
    void confirmDraftBeforeCheckout(id).then(ok=>{
      const sameEntry = menu ? dialog.open && modal===menu : !dialog.open;
      if (ok && sameEntry && !committing && !isDeviceLocked() && permittedAction(action) &&
          scope===JSON.stringify(activeOrderDraftScope()) && state.tickets.some(row=>row.id===id&&row.status==='open')) {
        openDialog(action,{ticketId:id,checkoutReturn});
      }
    });
    return;
  }
  if (['move','extend','deposit','discount','depart','receipt','seat-history','cancel-settlement','personal-sales-adjustment','ticket-split','ticket-merge'].includes(action)) openDialog(action,{ticketId:id,checkoutReturn});
  if (action === 'reopen-ticket') openDialog(action,{ticketId:id,cancellationId:target.dataset.cancellationId});
  if (action === 'extend-overdue' && state.bulkExtensionEnabled !== false && state.tickets.some((ticket) => ticket.id === id && ticket.status === 'open')) {
    openDialog(action,{ticketId:id});
  }
  if (action === 'discount-review' || action === 'discount-reject') {
    const request = state.tickets.find((ticket) => ticket.id === id)?.discountRequest;
    if (request) openDialog(action,{ticketId:id,requestId:request.id});
  }
  if (action === 'order') openOrderDraft(id,target.dataset.product??'');
  if (action === 'settle') openSettlement(id);
  if (action === 'stock-adjust' || action === 'stocktake') {
    const stock = state.stock.find((item) => item.id === id);
    if (stock) openDialog(action,{stockId:id,stockMode:target.dataset.stockMode,bookQuantity:stock.quantity,...(action==='stocktake'&&stocktakeApprovalEnabled(state)&&{stocktakeBasis:stocktakeBasis(state,id)})});
  }
  if (action === 'cancel-line') openDialog(action,{ticketId:target.dataset.ticket,lineId:id});
}

function renderPracticeEntry() {
  return `<div class="ops-actions">${button('体験クエストを始める','practice-start',{glyph:'check',tone:'secondary'})}</div>
    <p class="field-help">このタブの練習用データで、開店から閉店まで操作できます。終了すると元のデモに戻ります。</p>`;
}

function resetPracticeView() {
  visitAnchor=null;visitFeedback=null;
  announcedAutoExtensions.clear();
  announcedVisitEnds.clear();
  selected = null;
  mobileDetails = false;
  area = null;
  filter = 'all';
  reportDate = '';
  reportInterval = {mode:'day'};
  resetCashView();
  pendingStorage = false;
  syncFloorSelection();
}

function updatePractice(action) {
  if (cloudState.store || committing) return;
  if (action === 'practice-start' && !demoPractice) {
    orderDraftStore.clearMode('practice');
    demoPractice = {state,role:demoRole,page,floorView,planArea,orderDraftId:crypto.randomUUID()};
    state = createDemo('closed');
    demoRole = 'admin';
    floorView = 'list';
    planArea = getLayoutAreas(state)[0] ?? null;
    resetPracticeView();
    if (dialog.open) dialog.close();
    go('floor');
    return;
  }
  if (!demoPractice) return;
  if (action === 'practice-stop') {
    const previous = demoPractice;
    orderDraftStore.clearMode('practice');
    demoPractice = null;
    state = loadLocalData() ?? previous.state;
    demoRole = previous.role;
    floorView = previous.floorView;
    planArea = previous.planArea;
    resetPracticeView();
    if (dialog.open) dialog.close();
    go(canOpenPage(previous.page) ? previous.page : defaultPage());
    return;
  }
  if (action === 'practice-report') { go('reports'); return; }
  const {nextStep,open,paid} = getPracticeStatus(state);
  const free = state.tables.find(({id}) => !getTicketForTable(state,id));
  mobileDetails = false;
  go('floor');
  if (nextStep === 0) openDialog('open');
  else if (nextStep === 1 && free) openDialog('seat',{tableId:free.id});
  else if (nextStep === 2 && open) {
    revealTable(open.tableIds[0]);
    modalFromAction({dataset:{action:'order',id:open.id}});
  } else if (nextStep === 3 && open) {
    revealTable(open.tableIds[0]);
    openSettlement(open.id);
  } else if (nextStep === 4 && paid) {
    revealTable(paid.tableIds[0]);
    openDialog('depart',{ticketId:paid.id});
  } else if ((nextStep === 2 || nextStep === 3) && free && state.day.status === 'open') {
    openDialog('seat',{tableId:free.id});
  } else if (nextStep === 5) openDialog('close');
}

async function issueGuestLink(ticketId){
  const active=modal,storeId=cloudState.store?.id,uid=cloudState.user?.uid;
  try{
    if(!storeId&&(!saveAvailable||!navigator.locks?.request))throw new Error('安全に注文を保存できるブラウザーでデモをお試しください。');
    const credentials=await createGuestCredentials();
    if(modal!==active||committing||isDeviceLocked()||cloudState.store?.id!==storeId)return;
    const result=await commit({type:'issueGuestOrderSession',ticketId,sessionId:credentials.sessionId,tokenHash:credentials.tokenHash},'QR注文リンクを発行しました。');
    if(!result||isDeviceLocked()||cloudState.store?.id!==storeId||cloudState.user?.uid!==uid)return;
    const session=getGuestSession(result,credentials.sessionId);
    if(!guestSessionIsActive(result,session))throw new Error('注文リンクを発行できませんでした。');
    if(!storeId){
      const tokens=JSON.parse(localStorage.getItem(guestStoreKey)??'{}');
      for(const [id,row] of Object.entries(tokens))if(row.expiresAt<=Date.now()||!guestSessionIsActive(result,getGuestSession(result,id)))delete tokens[id];
      tokens[session.id]={hash:credentials.tokenHash,expiresAt:session.expiresAt};
      localStorage.setItem(guestStoreKey,JSON.stringify(tokens));
    }
    const link=new URL('guest-order.html',location.href);
    link.hash=new URLSearchParams({session:credentials.sessionId,token:credentials.token,...(storeId?{store:storeId}:{demo:'1'})}).toString();
    openDialog('guest-orders',{ticketId,guestLink:link.href,guestLinkSession:session.id});
  }catch(error){if(dialog.open)showError(error.message);else toast(error.message,{error:true});}
}
async function reviewGuestAction(command,message){
  const previous=modal,storeId=cloudState.store?.id;
  const result=await commit(command,message);
  if(result&&!isDeviceLocked()&&cloudState.store?.id===storeId)openDialog('guest-orders',{ticketId:command.ticketId,guestLink:previous.guestLink,guestLinkSession:previous.guestLinkSession});
}
async function recordKitchenStage(target){
  if(dialog.open||committing||kitchenPendingLine||state.day.status!=='open')return;
  const {ticket:ticketId,id:lineId,stage}=target.dataset;
  const ticket=state.tickets.find(row=>row.id===ticketId&&['open','paid'].includes(row.status));
  const line=ticket?.lines.find(row=>row.id===lineId);
  if(!canAdvanceKitchenLine(line,stage))return;
  const restoreFocus=document.activeElement===target;
  const messages={preparing:'調理開始を記録しました。',ready:'提供待ちを記録しました。',served:'提供済みを記録しました。'};
  kitchenPendingLine=lineId;
  target.disabled=true;
  target.closest('[data-kitchen-line]')?.setAttribute('aria-busy','true');
  try{
    await commit({type:'kitchenStage',ticketId,lineId,stage},messages[stage],undefined,{fromWorkspace:'kitchen'});
  }finally{
    kitchenPendingLine=null;
    if(page==='kitchen'&&!isDeviceLocked()){
      render({preserveFocus:true});
      if(restoreFocus&&document.activeElement===document.body){
        const card=[...app.querySelectorAll('[data-kitchen-line]')].find(node=>node.dataset.kitchenLine===lineId);
        const next=card?.querySelector('.np-kitchen-actions > [data-action="kitchen-stage"]:not(:disabled)');
        (next?.getClientRects().length?next:app.querySelector('[name=kitchenSearch]'))?.focus({preventScroll:true});
      }
    }
  }
}

async function recordRotationChange(target,command){
  if(committing||rotationPending)return;
  if(dialog.open){await commitCastRotation(command);return;}
  rotationPending=true;
  const restoreFocus=document.activeElement===target;
  target.disabled=true;
  try{await commitCastRotation(command);}
  finally{
    rotationPending=false;
    if(page==='rotation'&&!isDeviceLocked()){
      render({preserveFocus:true});
      if(restoreFocus&&document.activeElement===document.body){
        const row=[...app.querySelectorAll('[data-rotation-row]')].find(node=>node.dataset.rotationRow===(command.nextId??command.assignmentId));
        (row?.querySelector('.rotation-actions > button:not(:disabled)')??app.querySelector('[name=rotationSearch]'))?.focus({preventScroll:true});
      }
    }
  }
}

function clickAction(target) {
  const {action,id} = target.dataset;
  if (!permittedAction(action)) return;
  if(action==='floor-attention'){void openFloorAttention(target).catch(error=>toast(error.message,{error:true}));return;}
  if(action==='cash-more'){cashHistoryLimit+=cashListLimit;render({preserveFocus:true});return;}
  if(action==='bottle-more'){
    if(!['alert','regular','empty'].includes(id))return;
    bottleLimits[id]=(bottleLimits[id]??bottleListLimit)+bottleListLimit;
    render({preserveFocus:true});return;
  }
  if(['bottle-profile','bottle-register','bottle-update','bottle-correct','bottle-discard'].includes(action)){
    const data=target.dataset.bottleSlot===undefined?{}:{bottleSlot:Number(target.dataset.bottleSlot)};
    if(!id){if(action==='bottle-register')openDialog(action);return;}
    if(!bottleCustomers().some(row=>row.id===id))return;
    if(cloudState.liveScope)void openScopedCustomerDialog(action,id,data);
    else openDialog(action,{customerId:id,...data});
    return;
  }
  if(action==='floor-more'){openDialog(action);return;}
  if(action==='ticket-more'){openDialog(action,{ticketId:id,tableId:selected});return;}
  if(action==='line-more'){openDialog(action,{ticketId:target.dataset.ticket,lineId:id});return;}
  if(action==='kitchen-filter'){
    if(!Object.hasOwn(kitchenFilters,id)||id===kitchenFilter)return;
    kitchenFilter=id;
    delete kitchenLimits.active;
    render({preserveFocus:true});return;
  }
  if(action==='kitchen-more'){
    if(!['active','review','history'].includes(id))return;
    kitchenLimits[id]=(kitchenLimits[id]??kitchenListLimit)+kitchenListLimit;
    render({preserveFocus:true});return;
  }
  if(action==='active-record-open'){openActiveLineView(id);return;}
  if(action==='active-record-next'||action==='active-record-prev'){
    const active=modal;if(!activeLineViewCurrent(active)||active.loading||!active.result)return;
    if(action==='active-record-next'&&active.result.next!==null)void loadActiveLinePage(active,active.result.next,[...active.trail,active.after]);
    if(action==='active-record-prev'&&active.trail.length)void loadActiveLinePage(active,active.trail.at(-1),active.trail.slice(0,-1));
    return;
  }
  if(action==='scope-report-prev'||action==='scope-report-next'){const index=Number(id);if(Number.isSafeInteger(index)&&index>=0)scopedReportPages[page]=index;render({preserveFocus:true});return;}
  if(action==='scope-cancelled-page'){scopedReportPages.cancelled=Math.max(0,Number(id)||0);render({preserveFocus:true});return;}
  if(action==='scope-today-receipt'){
    const ticket=scopedTodayReceipts(state,cloudState.liveScope?.todayReport)?.find(row=>row.id===id);
    if(ticket)openDialog('receipt',{ticketId:ticket.id});return;
  }
  if(action==='scope-today-csv'||action==='scope-cash-csv'){
    const report=cloudState.liveScope?.todayReport,storeName=cloudState.store?.name??'';
    if(!report||(action==='scope-today-csv'?page!=='reports':page!=='cash'))return;
    try{
      const data=action==='scope-today-csv'?scopedTodayReportCsv(report,storeName,cloudState.revision,currentRole()):scopedTodayCashCsv(scopedTodayCashRows(state,report),report,storeName,cloudState.revision,cashFilters);
      downloadFile(`np-pos-${action==='scope-today-csv'?'current-day':'current-cash'}-${report.date}.csv`,data,'text/csv;charset=utf-8');toast('本営業日のCSVを書き出しました。');
    }catch(error){toast(error.message,{error:true});}return;
  }
  if(action==='archive-accounting-open'){
    if(permittedAction(action)){const range=closedPeriodSelection({mode:'month'},state.day.date);openDialog('archive-accounting',{range:{start:range.start,end:range.end,format:'daily'}});}
    return;
  }
  if(action.startsWith('archive-accounting-')&&modal?.type==='archive-accounting'&&!modal.loading&&permittedAction(action)){
    if(action==='archive-accounting-search'){void loadScopedAccounting(scopedAccountingInput());return;}
    if(action==='archive-accounting-download'&&modal.result){
      const r=modal.result,input=scopedAccountingInput();
      if(input.start!==r.start||input.end!==r.end||input.format!==r.format||cloudState.store&&r.revision!==cloudState.revision||!cloudState.store&&modal.sourceState!==state){
        modal.range=input;modal.result=null;modal.error='期間または営業データが変更されました。再度照合してください。';paintDialog();return;
      }
      if(r.recordCount)downloadFile(`np-pos-accounting-${r.format}-${r.start}-${r.end}.csv`,r.csv,'text/csv;charset=utf-8');
    }
    return;
  }
  if(action==='archive-payroll-range-open'){
    if(permittedAction(action)){const range=closedPeriodSelection({mode:'month'},state.day.date);openDialog('archive-payroll-range',{range:{start:range.start,end:range.end,kind:'all'},page:0});}
    return;
  }
  if(action.startsWith('archive-payroll-range-')&&modal?.type==='archive-payroll-range'&&!modal.loading&&permittedAction(action)){
    if(action==='archive-payroll-range-search'){void loadScopedPayrollRange(scopedPayrollRangeInput());return;}
    if(!modal.result)return;
    const range=scopedPayrollRangeInput();
    if(range.start!==modal.range.start||range.end!==modal.range.end||range.kind!==modal.range.kind){toast('集計条件を変更した後に給与期間を集計してください。',{error:true});return;}
    if(action==='archive-payroll-range-csv'){
      try{downloadFile(`np-pos-payroll-range-${range.start}_${range.end}.csv`,buildScopedPayrollRangeCsv(modal.result,cloudState.store?.name??'銀座店'),'text/csv;charset=utf-8');toast('給与期間の参考額CSVを書き出しました。');}
      catch(error){toast(error.message,{error:true});}return;
    }
    if(action==='archive-payroll-range-prev'&&modal.page>0)modal.page--;
    if(action==='archive-payroll-range-next'&&(modal.page+1)*25<modal.result.rows.length)modal.page++;
    paintDialog();return;
  }
  if(action==='archive-register-open'){
    if(!isReportDate(id)||!cloudState.liveScope?.closedDates.includes(id))return;
    openDialog('archive-history',{registerOnly:true,liveScope:true});
    void loadArchiveLedger({date:id,reset:true});
    return;
  }
  if(action==='register-history-clear'||action==='register-history-more'){
    if(action==='register-history-clear'){registerHistoryDate='';registerHistoryCount=registerHistoryLimit;}
    else registerHistoryCount+=registerHistoryLimit;
    render({preserveFocus:true});
    if(action==='register-history-clear')app.querySelector('[name=registerHistoryDate]')?.focus();
    return;
  }
  if(action==='archive-cash-open-day'){
    const date=app.querySelector('[name=cashArchiveDate]')?.value;
    if(!isReportDate(date)||!cloudState.liveScope?.closedDates.includes(date)){
      toast('締め済みの営業日を指定してください。',{error:true});return;
    }
    openDialog('archive-history',{cashOnly:true,cashArchiveFilters:{...cashFilters},liveScope:true});
    void loadArchiveLedger({date,reset:true});
    return;
  }
  if(['archive-open','archive-open-period','archive-open-completed'].includes(action)){
    const direct=action==='archive-open-period',completed=action==='archive-open-completed',latest=cloudState.historyReadOnly?null:state.day.date;
    const interval=direct?(cloudState.liveScope?{mode:'month'}:page==='cash'?cashReportInterval:page==='reports'?currentReportInterval():{mode:'month'}):null;
    const range=direct?closedPeriodSelection(interval,latest):{start:null,end:null};
    openDialog('archive-history',{start:range.start,end:range.end,localProjection:null,localLedger:null,historyReadOnly:cloudState.historyReadOnly===true,liveScope:cloudState.liveScope!=null,...(completed&&{operational:{kind:'completed-ticket',target:''}})});
    if(completed){void loadOperationalLookup(false);return;}
    if(direct){if(range.valid)void loadArchivePeriod(range.start,range.end);return;}
    void loadArchiveHistory();return;
  }
  if(['archive-data-view','archive-data-reload'].includes(action)){void openBusinessDataView();return;}
  if(modal?.type==='business-data-view'&&['archive-data-next','archive-data-prev'].includes(action)){const m=modal;if(!m.loading&&m.page){if(action==='archive-data-next'&&m.page.nextAfter!==null)void loadBusinessDataPage(m,m.spec,m.page.nextAfter,[...m.stack,{after:m.after,start:m.start}],m.start+m.page.rows.length);else if(action==='archive-data-prev'&&m.stack.length){const last=m.stack.at(-1);void loadBusinessDataPage(m,m.spec,last.after,m.stack.slice(0,-1),last.start);}}return;}
  if(action.startsWith('archive-')&&modal?.type==='archive-history'&&!modal.loading){
    if(action==='archive-store-config-search'){void loadStoreConfigLookup();return;}
    if(action==='archive-rule-search'){void loadConfigRuleLookup();return;}
    if(action==='archive-rule-page'||action==='archive-rule-next'){void loadConfigRuleLookup({page:true,next:action==='archive-rule-next'});return;}
    if(action==='archive-rule-version'){void loadConfigRuleLookup({versionOverride:id});return;}
    if(action==='archive-rule-cancel'){void cancelConfigRuleFromPage(id);return;}
    if(action==='archive-master-search'){void loadMasterCatalogLookup();return;}
    const result=modal.result;
    if(action==='archive-relational-export'){void exportRelationalBusiness();return;}
    if(action==='archive-storage-check'){void inspectArchiveCapacity();return;}
    if(['archive-shift-new','archive-shift-edit','archive-shift-save','archive-shift-remove'].includes(action)){void manageOperationalShift(action,id||null);return;}
    if(['archive-attendance-new','archive-attendance-edit','archive-attendance-save','archive-attendance-void','archive-attendance-approve','archive-attendance-reject'].includes(action)){void manageOperationalAttendance(action,id||null);return;}
    if(['archive-operational-draft','archive-operational-preview','archive-operational-finalize'].includes(action)){void manageOperationalPayroll(action);return;}
    if(['archive-completed-lines','archive-completed-payments'].includes(action)){
      const model=modal?.operational;if(model?.kind!=='completed-ticket'||!model.result?.rows.some(row=>row.value.id===id))return;
      modal.operational={...model,kind:action==='archive-completed-lines'?'line':'payment',target:id,recordId:'',after:null,result:null,error:''};paintDialog();void loadOperationalLookup(false);return;
    }
    if(action==='archive-operational-search'||action==='archive-operational-next'||action==='archive-operational-example'){void loadOperationalLookup(action==='archive-operational-next',action==='archive-operational-example'?id:null);return;}
    if(['archive-streamed-archive-compact','archive-print-ledger-compact','archive-deep-relations-compact','archive-master-integrity-compact','archive-config-rule-scope-compact','archive-profile-rules-compact','archive-targeted-tickets-compact','archive-media-compact','archive-history-compact','archive-entities-compact','archive-inventory-compact','archive-operational-compact','archive-relations-compact','archive-attendance-compact','archive-schedule-compact','archive-tickets-compact','archive-active-tickets-compact'].includes(action)){void compactStorageFromArchive(action==='archive-streamed-archive-compact'?'streamed-archive':action==='archive-print-ledger-compact'?'print-ledger':action==='archive-deep-relations-compact'?'deep-relations':action==='archive-master-integrity-compact'?'master-integrity':action==='archive-config-rule-scope-compact'?'config-rule-scope':action==='archive-profile-rules-compact'?'profile-rules':action==='archive-targeted-tickets-compact'?'targeted-tickets':action==='archive-active-tickets-compact'?'active-tickets':action==='archive-tickets-compact'?'tickets':action==='archive-schedule-compact'?'schedule':action==='archive-attendance-compact'?'attendance':action==='archive-relations-compact'?'relations':action==='archive-operational-compact'?'operational':action==='archive-entities-compact'?'entities':action==='archive-media-compact'?'media':action==='archive-inventory-compact'?'inventory':'history');return;}
    if(action==='archive-period'){
      const start=dialog.querySelector('[name="archiveStart"]')?.value||'',end=dialog.querySelector('[name="archiveEnd"]')?.value||'';
      void loadArchivePeriod(start,end);return;
    }
    if(action==='archive-period-csv'&&modal.period?.days){
      try{const period=modal.period;downloadFile(`np-pos-closed-period-${period.start}_${period.end}.csv`,buildClosedPeriodCsv(period,cloudState.store?.name??'銀座店'),'text/csv;charset=utf-8');toast('締め済み日別CSVを書き出しました。');}
      catch(error){toast(error.message,{error:true});}return;
    }
    if(action==='archive-period-detail'&&modal.period?.rows.some(row=>row.date===id)){
      modal.periodLedger=true;void loadArchiveLedger({date:id,reset:true,pinnedRevision:modal.period.revision});return;
    }
    if(action==='archive-period-prev'&&modal.periodPage>0){modal.periodPage--;paintDialog();return;}
    if(action==='archive-period-next'&&modal.period&&(modal.periodPage+1)*30<modal.period.rows.length){modal.periodPage++;paintDialog();return;}

    if(action==='archive-cash-page'&&modal.ledger?.kind==='tickets'){
      const value=Number(id);if(Number.isSafeInteger(value)&&value>=0){modal.cashArchivePage=value;paintDialog();}return;
    }
    if(['archive-cash-edit','archive-cash-void'].includes(action)){
      const header=modal.ledger?.header,view=permittedAction(action)&&currentArchivedCashView(header);
      if(!view||modal.failed||modal.ledger.kind!=='tickets'||!view.editable.includes(id)){toast('締め済み入出金を再取得してご確認ください。',{error:true});return;}
      openDialog(action,{movementId:id,archivedCashHeader:structuredClone(header),
        cashOnly:modal.cashOnly,cashArchiveFilters:modal.cashArchiveFilters});return;
    }
    if(action==='archive-tender-correct'){
      const record=permittedAction(action)&&!modal.failed&&archivedTenderView(state,modal.ledger,cloudState.liveScope,cloudState.historyRevision);
      if(!record||record.ticket.id!==id){toast('締め済み伝票が更新されています。履歴を再取得してください。',{error:true});return;}
      openDialog(action,{archiveTenderLedger:structuredClone(modal.ledger)});return;
    }
    if(action==='archive-register-correct'){
      const header=modal.ledger?.header,record=permittedAction(action)&&scopedRegisterRecord(cloudState.liveScope,state,header,cloudState.historyRevision);
      if(!record||modal.failed||modal.ledger.kind!=='tickets'||record.date!==id){toast('締め済みレジの情報が更新されています。履歴を再取得してください。',{error:true});return;}
      openDialog('correct-register-count',{closeDate:record.date,scopedCloseHeader:structuredClone(header),scopedCloseHistoryRevision:cloudState.historyRevision,registerOnly:modal.registerOnly});return;
    }
    if(action==='archive-ledger-open'&&result?.day){void loadArchiveLedger({date:result.day.date,reset:true});return;}
    if(action.startsWith('archive-ledger-')&&modal.ledger){
      const ledger=modal.ledger;
      if(action==='archive-ledger-back'){modal.ledger=null;modal.periodLedger=false;modal.failed='';paintDialog();return;}
      if(action==='archive-ledger-reload'&&!modal.periodLedger){void loadArchiveLedger({date:ledger.date,reset:true});return;}
      if(action==='archive-ledger-detail'){
        const selected=ledger.result?.records.find(row=>String(row.ordinal)===id);
        if(selected)void loadArchiveLedger({kind:'lines',selected,ticketPosition:{after:ledger.after,trail:ledger.trail??[]}});return;
      }
      if(action==='archive-ledger-section'&&['lines','payments','deposits'].includes(id)&&ledger.selected){void loadArchiveLedger({kind:id});return;}
      if(action==='archive-ledger-list'){void loadArchiveLedger({kind:'tickets',...(ledger.ticketPosition??{})});return;}
      if(action==='archive-ledger-more'&&ledger.result?.nextAfter!=null){void loadArchiveLedger({kind:ledger.kind,after:ledger.result.nextAfter,trail:[...(ledger.trail??[]),ledger.after??null]});return;}
      if(action==='archive-ledger-prev'&&ledger.trail?.length){void loadArchiveLedger({kind:ledger.kind,after:ledger.trail.at(-1),trail:ledger.trail.slice(0,-1)});return;}
      return;
    }
    if(action==='archive-search'){
      modal.start=dialog.querySelector('[name=archiveStart]')?.value||null;
      modal.end=dialog.querySelector('[name=archiveEnd]')?.value||null;
      if(!cloudState.store){modal.localProjection=buildArchiveProjection(state);modal.localLedger=null;}
      modal.archiveReturn=null;void loadArchiveHistory({start:modal.start,end:modal.end});return;
    }
    if(action==='archive-back'){const position=modal.archiveReturn;modal.archiveReturn=null;void loadArchiveHistory(position?.query??{start:modal.start,end:modal.end},{trail:position?.trail??[]});return;}
    if(action==='archive-day'&&result&&!result.day){modal.archiveReturn={query:modal.archiveQuery,trail:modal.archiveTrail??[]};void loadArchiveHistory({date:id,revision:result.revision});return;}
    if(action==='archive-more'&&result&&modal.archiveQuery){
      const query=result.day&&result.nextAfter!=null?{date:result.day.date,after:result.nextAfter,revision:result.revision}:!result.day&&result.nextBefore!=null?{before:result.nextBefore,revision:result.revision,start:modal.start,end:modal.end}:null;
      if(query)void loadArchiveHistory(query,{trail:[...(modal.archiveTrail??[]),modal.archiveQuery]});return;
    }
    if(action==='archive-prev'&&modal.archiveTrail?.length){void loadArchiveHistory(modal.archiveTrail.at(-1),{trail:modal.archiveTrail.slice(0,-1)});return;}
  }
  if(action==='guest-orders'){openDialog(action,{ticketId:id});return;}
  if(action.startsWith('guest-')&&modal?.type==='guest-orders'){
    if(action==='guest-issue'){void issueGuestLink(id);return;}
    if(action==='guest-copy'){if(modal.guestLink)void navigator.clipboard.writeText(modal.guestLink).then(()=>toast('注文リンクをコピーしました。')).catch(()=>showError('リンクのコピーができません。表示されたリンクを選択してください。'));return;}
    if(action==='guest-refresh'){
      if(!cloudState.store){state=loadState();pendingStorage=false;syncFloorSelection();render();}
      modal.revision=cloudState.revision;paintDialog();return;
    }
    if(action==='guest-revoke'){void reviewGuestAction({type:'revokeGuestOrderSession',ticketId:modal.ticketId,sessionId:id},'注文リンクを無効にしました。');return;}
    if(action==='guest-approve'||action==='guest-reject'){
      void reviewGuestAction({type:'reviewGuestOrderRequest',ticketId:modal.ticketId,requestId:id,decision:action==='guest-approve'?'approve':'reject'},action==='guest-approve'?'注文を承認しました。':'注文依頼をお断りしました。');return;
    }
  }

  if(action==='commission-adjustment'||action==='commission-campaigns'||action==='commission-campaign-add'){openDialog(action);return;}
  if(action==='commission-campaign-cancel'&&(state.commissionCampaigns??[]).some(row=>row.id===id&&row.cancelledAt===undefined)) {
    openDialog(action,{ruleId:id});return;
  }
  if(action==='settlement-facts-export'){openDialog(action);return;}
  if (action==='floor-queue') { openFloorQueue(target.dataset.queueDate??modal?.queueDate,modal?.queueSearch); return; }
  if (action==='floor-queue-today') { selectFloorQueueDate(operationBusinessDate(state)); return; }
  if (action==='floor-queue-retry') { void loadFloorBookingHistory(modal); return; }
  if(action==='floor-booking-more'){void loadFloorBookingHistory(modal,true);return;}
  if (['floor-booking-new','floor-wait-new'].includes(action)) {
    const {queueDate=operationBusinessDate(state),queueSearch}=modal??{};
    const wait=action==='floor-wait-new';
    if (wait&&state.day.status!=='open') return;
    openDialog('floor-booking-editor',{queueDate:wait?state.day.date:queueDate,queueSearch,kind:wait?'walkIn':'reservation'}); return;
  }
  if (['floor-booking-edit','floor-booking-arrive','floor-booking-close','floor-booking-seat'].includes(action)) {
    const booking=getFloorBooking(state,id);
    if (!isActiveBooking(booking)) return;
    const {queueDate=booking.date,queueSearch}=modal??{};
    if (action==='floor-booking-edit') openDialog('floor-booking-editor',{queueDate,queueSearch,bookingId:id,kind:booking.kind});
    else if (action==='floor-booking-close') openDialog(action,{queueDate,queueSearch,bookingId:id});
    else if (state.day.status==='open' && booking.date===state.day.date) {
      if (action==='floor-booking-arrive' && booking.status==='reserved') openDialog(action,{queueDate,queueSearch,bookingId:id});
      if (action==='floor-booking-seat') openDialog('seat',{floorBookingId:id,queueDate,queueSearch});
    }
    return;
  }
  if(action==='menu-sold-out'){openDialog(action);return;}
  if(action==='menu-sold-out-change'){openDialog(action,{menuId:id,soldOut:!isMenuSoldOut(state,id)});return;}
  if (action === 'procurement-add-line' && modal?.type==='procurement-request') {
    const lines=dialog.querySelector('[data-procurement-lines]');
    if(lines.children.length<30){lines.insertAdjacentHTML('beforeend',renderPurchaseLine(state,{escape}));lines.lastElementChild.querySelector('select').focus();}
    return;
  }
  if(action.startsWith('procurement')) {openDialog(action,{procurementId:id,receiptId:target.dataset.receipt});return;}

  if(action==='review-operational-alert'&&page==='operational-alerts'){if(getOperationalAlerts(state).alerts.some(row=>row.id===id&&!row.review))openDialog('review-operational-alert',{alertId:id});return;}
  if(action==='kitchen-stage'&&page==='kitchen'){void recordKitchenStage(target);return;}
  if (action === 'rotation-board') {
    if(dialog.open)dialog.close();
    go('rotation');
    return;
  }
  if (action === 'rotation-more' && page === 'rotation') {
    rotationLimit+=rotationPageSize;
    render({preserveFocus:true});
    return;
  }
  if (action === 'rotation-ticket' && ['floor','rotation'].includes(page) && state.tickets.some((ticket) => ticket.id === id && ticket.status === 'open')) {
    openDialog(action,{ticketId:id});
    return;
  }
  if (['rotation-change','rotation-transfer','rotation-edit','rotation-remove','rotation-next'].includes(action)) {
    const fromTicket=dialog.open&&modal?.type==='rotation-ticket';
    if (state.day.status!=='open'||(!fromTicket&&(dialog.open||page!=='rotation'))) return;
    const {rotationMode:mode,rotationNext:nextId,rotationSource:sourceId,rotationTicket:ticketId} = target.dataset;
    const ticket=state.tickets.find(row=>row.id===ticketId&&row.status==='open');
    if (!ticket||fromTicket&&modal.ticketId!==ticket.id) return;
    if (action==='rotation-change'&&['start','swap','finish'].includes(mode)) {
      void recordRotationChange(target,{ticketId,mode,assignmentId:id,...(nextId&&{nextId})});
    } else if (splitCastRotation(ticket).waiting.some(row=>row.id===id)) {
      if(action==='rotation-next')void recordRotationChange(target,{ticketId,mode:'next',assignmentId:id});
      else if(action!=='rotation-change')openDialog(action,{ticketId,rotationAssignmentId:id,rotationSourceId:sourceId,rotationReturnToTicket:fromTicket});
    }
    return;
  }
  if (action === 'floor-ticket-history') {
    const activeArea = floorView === 'plan' ? planArea : area;
    const tableId = selected ?? state.tables.find((table) => !activeArea || table.area === activeArea)?.id ?? '';
    selectTicketHistoryTable(state,{role:currentRole(),workspaceId:cloudState.store?.id},tableId);
    if(dialog.open)dialog.close();
    go('tickets');
    return;
  }
  if (action === 'device-lock-now') { activeDeviceLock().lock(); return; }
  if (action === 'device-lock-settings') { openDialog(action); return; }
  if (['customer-anniversary-add','customer-anniversary-remove'].includes(action)
    && ['customer-new','customer-edit'].includes(modal?.type) && permittedAction('customer-edit')) {
    if (action === 'customer-anniversary-remove') {
      target.closest('[data-anniversary-row]')?.remove();
      dialog.querySelector('[data-action=customer-anniversary-add]')?.focus();
    } else {
      const rows = dialog.querySelector('[data-anniversary-rows]');
      if (rows.children.length >= customerAnniversaryLimit) { showError('記念日は10件まで登録できます。'); return; }
      rows.insertAdjacentHTML('beforeend',customerUI.renderAnniversaryRow({},customerUIApi()));
      rows.lastElementChild.querySelector('input').focus();
    }
    return;
  }
  if (action.startsWith('practice-')) { updatePractice(action); return; }
  if (action.startsWith('cloud-')) { void cloudAction(action, target); return; }
  if(action==='customer-rank-settings'){if(currentRole()==='admin')openDialog(action);return;}
  if(action==='customer-cohort-csv'&&page==='customer-insights'&&canOpenPage(page)){const model=getCustomerInsights(state,{role:currentRole()});if(model)downloadFile('np-pos-customer-cohorts.csv',buildCustomerCohortCsv(model),'text/csv;charset=utf-8');return;}
  if(['customer-insights-prev','customer-insights-next'].includes(action)&&page==='customer-insights'&&canOpenPage(page)){customerInsightView.page=Math.max(0,customerInsightView.page+(action==='customer-insights-next'?1:-1));render();return;}
  if(action==='alert-thresholds'){openDialog(action);return;}
  if(action==='stocktake-demo-user'){if(!cloudState.store&&currentRole()==='admin'&&!dialog.open){demoRefundReviewer=!demoRefundReviewer;render();}return;}
  if(action==='stocktake-settings'){openDialog(action);return;}
  if(action==='stocktake-review'){openDialog(action,{stocktakeRequestId:id,stocktakeDecision:target.dataset.decision});return;}
  if(action==='refund-approval-demo-user'){if(!cloudState.store&&currentRole()==='admin'&&!dialog.open){demoRefundReviewer=!demoRefundReviewer;render();}return;}
  if(action==='refund-approval-export'){downloadFile(`np-pos-refund-approvals-${state.day.date}.csv`,buildRefundApprovalCsv(state),'text/csv;charset=utf-8');return;}
  if(['refund-approval-enable','refund-approval-disable','refund-approval-review','refund-approval-execute'].includes(action)){void openRefundApproval(action,id,target.dataset.decision);return;}
  if(action==='coupon-new'){openDialog(action,{code:'C-'+crypto.randomUUID().slice(0,8).toUpperCase()});return;}
  if(action==='coupon-apply'){openDialog(action,{ticketId:id});return;}
  if(action==='coupon-remove'){const ticket=state.tickets.find(row=>row.id===id);if(ticket?.coupon)openDialog(action,{ticketId:id,couponId:ticket.coupon.couponId});return;}
  if(action==='coupon-revoke'||action==='coupon-history'){openDialog(action,{couponId:id});return;}
  if(action==='coupon-csv'){downloadFile(`np-pos-coupons-${state.day.date}.csv`,buildCouponCsv(state),'text/csv;charset=utf-8');return;}
  if(action==='profit-inputs'){openDialog(action,{month:profitMonth||state.day.date.slice(0,7)});return;}
  if(action==='profit-csv'){const month=profitMonth||state.day.date.slice(0,7);downloadFile(`np-pos-profit-${month}.csv`,buildProfitCsv(getProfitAnalysis(state,month)),'text/csv;charset=utf-8');return;}
  if (action === 'security-audit' || action === 'security-audit-group') {
    const groupId=action==='security-audit-group'?id:undefined;
    if (!cloudState.userVerified || (!groupId && (!cloudState.store || currentRole()!=='admin'))) return;
    if (groupId && (modal?.type!=='cloud-groups'||modal.demo||!modal.model?.groups.some(g=>g.id===groupId&&g.role==='owner'))) return;
    openDialog('security-audit',{groupId,uid:cloudState.user?.uid,entries:[],more:false});
    void loadSecurityAuditPage(); return;
  }
  if (action === 'security-audit-more') { void loadSecurityAuditPage(); return; }
  if (action === 'audit-log') {
    const registerAuditDate = target.dataset.registerAudit ? id : undefined;
    if(registerAuditDate&&!state.closedDays.some(({date})=>date===registerAuditDate)
      &&!cloudState.liveScope?.closedDates.includes(registerAuditDate))return;
    openAuditLog({ticketAuditId:target.dataset.ticketAudit?id:undefined,registerAuditDate});
    return;
  }
  if (action === 'audit-more') { void loadAuditPage(); return; }
  if (action === 'audit-today' && activeAudit(modal) && modal.filters) {openAuditLog();return;}
  if (action === 'audit-export') {void exportAuditLog();return;}
  if (action === 'ops-guide') { void openOperationsGuide(); return; }
  if (action === 'ops-guide-explain') { void explainGuideTopic(id,target); return; }
  if (action.startsWith('line-notifications')) { void handleLineSettings(action,target); return; }
  if(action==='menu-price-settings'){openDialog(action);return;}
  if(action==='menu-price-cancel'){openDialog(action,{priceMenuId:target.dataset.menuId,priceVersionId:id});return;}
  if(action==='menu-price-history-more'&&modal?.type==='menu-price-settings'){
    modal.priceDraft={date:dialog.querySelector('[name=priceScheduleDate]')?.value,price:dialog.querySelector('[name=priceScheduleAmount]')?.value};
    const reason=dialog.querySelector('[name=reason]')?.value;modal.priceHistoryLimit=(modal.priceHistoryLimit??50)+50;paintDialog();if(reason)dialog.querySelector('[name=reason]').value=reason;return;
  }
  if(action==='cast-rate-settings'){openDialog(action);return;}
  if(action==='cast-rate-cancel'){openDialog(action,{rateCastId:target.dataset.castId,rateVersionId:id});return;}
  if(action==='cast-rate-history-more'&&modal?.type==='cast-rate-settings'){
    modal.rateDraft={date:dialog.querySelector('[name=rateScheduleDate]')?.value,...Object.fromEntries(castRateFields.map(({key})=>[key,dialog.querySelector(`[name=rateSchedule-${key}]`)?.value]))};
    const reason=dialog.querySelector('[name=reason]')?.value;modal.rateHistoryLimit=(modal.rateHistoryLimit??50)+50;paintDialog();if(reason)dialog.querySelector('[name=reason]').value=reason;return;
  }
  if(action==='role-policy'){openRoleMembers();return;}
  if(action==='role-members-back'&&modal?.type==='role-policy'&&modal.roleMembersReturn){openRoleMembers(modal.roleMembersReturn);return;}
  if(action.startsWith('role-members-')||action==='role-policy-editor'){
    const active=modal;
    if(!activeRoleMembers(active)||active.loading||active.busy)return;
    if(action==='role-members-back'){showRoleMemberList(active);return;}
    if(active.mode!=='list')return;
    saveRoleMemberOptions(active);
    if(action==='role-members-retry'){void loadRoleMembers(active);return;}
    if(action==='role-policy-editor'){
      const roleMembersReturn={query:active.query,role:active.role,openOptions:active.openOptions};
      openDialog('role-policy',{roleMembersReturn});return;
    }
    const model=roleMemberModel(active);
    const member=model.members?.find(row=>row.uid===id);
    if(action==='role-members-link'){
      if(!member)return;
      const control=target.closest('[data-role-member]')?.querySelector('[data-role-members-link]');
      if(!control)return;
      active.member=member;void mutateRoleMembers(active,'link',{linkId:control.value});return;
    }
    if(action==='role-members-invite-revoke'){
      active.inviteId=id;void mutateRoleMembers(active,'cancel-invite');return;
    }
    const mode=action.slice('role-members-'.length);
    if(mode==='restore'){
      const blocked=model.blocks?.find(row=>row.uid===id&&row.groupRole);
      if(!blocked||!model.canRestore)return;
      active.member={...blocked,role:blocked.groupRole};
    }else if(mode!=='invite'){
      if(!['stop','change'].includes(mode)||!canEditStoreMember(member,model.user?.uid)||mode==='change'&&member.source==='group')return;
      active.member=member;
    }
    active.mode=mode;active.failed='';active.email='';active.roleChoice='';
    paintDialog();
    return;
  }
  if (['ops-settings','print-settings','ops-notices','set-schedule','calculation-settings'].includes(action)) { openDialog(action); return; }
  if(action==='stock-history-more'&&page==='stock'){stockHistoryLimit+=50;render({preserveFocus:true});return;}
  if(action==='stock-ledger-open'){
    openDialog('stock-ledger',{filters:{stockId:null,start:null,end:null},stockOptions:cloudState.historyReadOnly?[]:[...(state.stock??[]).map(row=>({id:row.id,name:row.name})),...(state.archivedStock??[]).map(row=>({id:row.id,name:row.name,archived:true}))],historyReadOnly:cloudState.historyReadOnly===true});void loadInventoryPage({reset:true});return;
  }
  if(modal?.type==='stock-ledger'&&!modal.loading){
    if(action==='stock-ledger-search'){modal.filters={stockId:dialog.querySelector('[name=inventoryLedgerStock]')?.value||null,start:dialog.querySelector('[name=inventoryLedgerStart]')?.value||null,end:dialog.querySelector('[name=inventoryLedgerEnd]')?.value||null};void loadInventoryPage({reset:true});return;}
    if(action==='stock-ledger-first'){void loadInventoryPage({reset:true});return;}
    if(action==='stock-ledger-more'&&modal.result?.nextBefore!=null){void loadInventoryPage({before:modal.result.nextBefore});return;}
  }
  if(action==='merchant-open'){openDialog('merchant-reconciliation',{period:{start:state.day.date,end:state.day.date},csv:'',limit:30});return;}
  if(action.startsWith('merchant-')&&modal?.type==='merchant-reconciliation'){
    const active=modal,period={start:dialog.querySelector('[name=merchantStart]')?.value,end:dialog.querySelector('[name=merchantEnd]')?.value};
    if(action==='merchant-template'){downloadFile('NP-POS_決済明細照合_ひな型.csv','\uFEFF'+merchantTemplate(),'text/csv;charset=utf-8');return;}
    if(action==='merchant-sample'&&!cloudState.store){try{active.csv=syntheticMerchantCsv(state,period);active.period=period;active.result=null;paintDialog();}catch(error){showError(error.message);}return;}
    if(action==='merchant-more'&&active.result){active.limit+=30;paintDialog();return;}
    if(action==='merchant-export'&&active.result){
      if(!cloudState.store&&pendingStorage||active.source!==state||active.period.start!==period.start||active.period.end!==period.end||active.csv!==dialog.querySelector('[name=merchantCsv]')?.value||dialog.querySelector('[name=merchantFile]')?.files?.length){showError('営業データまたは入力が変わりました。再照合してからCSVを保存してください。');return;}
      downloadFile(`NP-POS_決済照合_${period.start}_${period.end}.csv`,merchantResultCsv(active.result),'text/csv;charset=utf-8');return;
    }
    if(action==='merchant-compare'&&!active.loading){
      const source=state,context={storeId:cloudState.store?.id,uid:cloudState.user?.uid,revision:cloudState.revision};
      const input=dialog.querySelector('[name=merchantCsv]')?.value??'',file=dialog.querySelector('[name=merchantFile]')?.files?.[0];
      active.loading=true;target.disabled=true;
      void (async()=>{try{
        if(file&&file.size>1_000_000)throw new Error('決済CSVは1MB以内にしてください。');
        const csv=file?await file.text():input;
        if(modal!==active||!dialog.open||!permittedAction('merchant-compare'))return;
        if(!cloudState.store&&pendingStorage||source!==state||context.storeId!==cloudState.store?.id||context.uid!==cloudState.user?.uid||context.revision!==cloudState.revision)throw new Error('営業データが更新されました。再照合してください。');
        active.result=reconcileMerchant(source,period,parseMerchantCsv(csv));active.source=source;active.period=period;active.csv=csv.replace(/\r\n?/g,'\n');active.limit=30;paintDialog();
      }catch(error){if(modal===active&&dialog.open){active.result=null;active.period=period;active.csv=file?'':input;paintDialog();showError(error.message);}}finally{active.loading=false;if(target.isConnected)target.disabled=false;}})();return;
    }
  }
  if(action==='print-history'){openPrintHistory();return;}
  if(modal?.type==='print-history'){
    if(action==='print-history-filter'){
      const date=canBrowsePrintPast()?(dialog.querySelector('[name=printHistoryDate]')?.value||state.day.date):state.day.date;
      const status=dialog.querySelector('[name=printHistoryStatus]')?.value||'all';modal.history={date,status,limit:printHistoryPageSize,...(scopedPrintLedger()&&{remote:true,records:[],total:0,nextAfter:null})};paintDialog();if(scopedPrintLedger())void loadPrintHistoryPage();return;
    }
    if(action==='print-history-more'){if(scopedPrintLedger())void loadPrintHistoryPage(true);else{modal.history.limit+=printHistoryPageSize;paintDialog();}return;}
    if(action==='print-history-result'){
      const row=(modal.history.remote?modal.history.records:state.printDocuments??[]).find(item=>item.id===id);
      if(row&&canRecordPrintResult(row,refundActor(),state.day.date)&&(row.date===state.day.date||!cloudState.liveScope&&currentRoleAllows('reports')))openDialog('print-result',{printDocumentId:id,history:modal.history,...(scopedPrintLedger()&&{printRecord:row,printRevision:cloudState.revision})});return;
    }
  }
  if (action === 'print-test' && modal?.type === 'print-settings' && permittedAction('print-settings')) {
    printMarkup(renderPrintTest(dialog.querySelector('[name=printWidth]').value));
    return;
  }
  if (action === 'receipt-printer-test' && modal?.type === 'print-settings' && permittedAction('print-settings')) {
    try {
      const data = new FormData(dialog.querySelector('form'));
      const width = Number(data.get('printWidth'));
      target.disabled = true;
      void printThermalReceipt(renderPrintTest(width),width,receiptPrinterFromForm(data),{test:true})
        .finally(() => { target.disabled = false; });
    } catch (error) { target.disabled = false; showError(error.message); }
    return;
  }
  if (action === 'receipt-printer-browser' && modal?.type === 'receipt-printer-handoff') {
    printMarkup(modal.html);
    return;
  }
  if (modal?.type === 'role-policy' && ['role-custom-add','role-custom-remove'].includes(action)) {
    const draft = readRolePolicy(dialog.querySelector('#dialog-form'));
    let added;
    if (action === 'role-custom-remove') delete draft.custom[id];
    else if (['manager','staff'].includes(id)) {
      if (Object.keys(draft.custom).length >= 24) { showError('カスタム役職は24件まで登録できます。'); return; }
      const names = new Set(Object.values(draft.custom).map(({label}) => label));
      let suffix = 1;
      while (names.has(`新しい役職 ${suffix}`)) suffix++;
      added=`role-${crypto.randomUUID()}`;
      draft.custom[added] = {label:`新しい役職 ${suffix}`,base:id,allowed:[]};
    }
    modal.rolePolicyDraft = draft;
    paintDialog();
    if(added){
      const section=dialog.querySelector(`[data-custom-role="${added}"]`);
      section.open=true;
      section.querySelector('input[name^=roleName]')?.focus();
    }
    return;
  }
  if (action === 'cash-accounts') { openDialog(action); return; }
  if (action === 'cash-account-add' && modal?.type === 'cash-accounts' && ['vault','payee'].includes(id)) {
    const list = dialog.querySelector(`[data-cash-accounts="${id}"]`);
    if (dialog.querySelectorAll('[data-cash-account-row]').length >= 40) return;
    list.insertAdjacentHTML('beforeend',renderCashAccountRow({id:'cash-account-' + crypto.randomUUID(),kind:id},{escape,yen}));
    list.lastElementChild.querySelector('[name=cashAccountName]').focus();
    return;
  }
  if (action === 'cash-account-remove-new' && modal?.type === 'cash-accounts') {
    target.closest('[data-cash-account-row]')?.remove();
    return;
  }
  if (action === 'accounting-settings') { openDialog(action,{csvMode:'daily'}); return; }
  if (action === 'stock-cancel-purchase') {
    if (permittedAction('stock-adjust')) openDialog(action,{purchaseId:id});
    return;
  }
  if (['edit-cash-movement','void-cash-movement'].includes(action)) {
    const item = editableCashMovement(state,id);
    if (item && (currentRole() === 'admin' || (state.day.status === 'open' && state.day.date === item.date))) {
      openDialog(action,{movementId:id});
    }
    return;
  }
  if (action === 'correct-register-count' && state.closedDays.some(({date}) => date === id)) {
    openDialog(action,{closeDate:id});
    return;
  }
  if (['accounting-add-column','accounting-remove-column'].includes(action) && modal?.type === 'accounting-settings') {
    const form = dialog.querySelector('form');
    const {columns} = readAccountingCsvEditor(form);
    if (action === 'accounting-remove-column' && columns.length > 1) columns.splice(Number(id),1);
    if (action === 'accounting-add-column' && columns.length < 32) columns.push({});
    form.querySelector('[data-accounting-columns]').innerHTML = accountingCsvColumns(columns,{escape,icon});
    if (action === 'accounting-add-column') Array.from(form.querySelectorAll('[name=csvColumn]')).at(-1)?.focus();
    return;
  }
  if (action === 'ticket-customer') {
    const ticket = state.tickets.find((entry) => entry.id === id && entry.status === 'open');
    if (ticket && state.day.status === 'open') openDialog(action,{ticketId:id,ticketCustomerAlias:ticketCustomerAlias(ticket)});
    return;
  }
  if (action === 'ticket-companions') {
    const ticket = state.tickets.find((entry) => entry.id === id && entry.status === 'open');
    if (ticket && state.day.status === 'open' && ticketCustomerAlias(ticket)?.id) openDialog(action,{ticketId:id});
    return;
  }
  if (action === 'settled-ticket-companions') {
    const entry = findSettledCustomerTicket(state,id);
    if (entry?.ticket.customerId) openDialog(action,{ticketId:id,primaryCustomerId:entry.ticket.customerId,
      returnToReceipt:['receipt','history-receipt'].includes(modal?.type)});
    return;
  }
  if (action === 'save-ticket-companion' && modal?.type === 'settled-ticket-companions') {
    const reason = dialog.querySelector('[name=reason]').value.trim();
    if (!reason) {
      showError('同席者を訂正する理由を入力してください。');
      dialog.querySelector('[name=reason]').focus();
      return;
    }
    const mode = target.dataset.mode === 'remove' ? 'remove' : 'add';
    void commitReceiptCorrection({type:'correctSettledTicketCompanion',ticketId:modal.ticketId,
      customerId:id,primaryCustomerId:modal.primaryCustomerId,mode,reason},'同席者を訂正しました。');
    return;
  }
  if (action === 'save-ticket-companion' && modal?.type === 'ticket-companions') {
    const mode = target.dataset.mode === 'remove' ? 'remove' : 'add';
    void commit({type:'setTicketCompanion',ticketId:modal.ticketId,customerId:id,mode},
      mode === 'add' ? '同席者を追加しました。' : '同席者を解除しました。');
    return;
  }
  if(action==='ticket-checkout-request'){
    const ticket=state.tickets.find(row=>row.id===id&&row.status==='open'&&!row.npTargetStub);
    if(ticket&&state.day.status==='open')openDialog(action,{ticketId:id,requested:!Number.isSafeInteger(ticket.checkoutRequestedAt)});
    return;
  }
  if (['ticket-note','ticket-end','ticket-set-time','ticket-guests'].includes(action)) {
    if (state.day.status === 'open' && state.tickets.some((entry) => entry.id === id && entry.status === 'open')) {
      openDialog(action,{ticketId:id});
    }
    return;
  }
  if (action === 'void') {
    if (state.day.status === 'open' && state.tickets.some((entry)=>entry.id === id && entry.status === 'open')) {
      openDialog(action,{ticketId:id});
    }
    return;
  }
  if (action === 'edit-ticket-line' || action === 'cancel-ticket-extension') {
    const ticket = state.tickets.find(({id,status})=>id === target.dataset.ticket && status === 'open');
    if (ticket?.lines.some((line)=>line.id === id && line.cancelledAt === null)) openDialog(action,{ticketId:ticket.id,lineId:id});
    return;
  }
  if (action === 'settled-ticket-customer') {
    openSettledCustomerEditor(id,{returnToReceipt:['receipt','history-receipt'].includes(modal?.type)});
    return;
  }
  if(action==='partial-refund') {
    if(currentRole()==='admin'&&findSettledCustomerTicket(state,id)) openDialog(action,{ticketId:id});
    return;
  }
  if(action==='partial-refund-line') {
    if(currentRole()==='admin'&&findSettledCustomerTicket(state,target.dataset.ticket))
      openDialog(action,{ticketId:target.dataset.ticket,lineId:id,returnToReceipt:true});
    return;
  }
  if (action === 'settled-ticket-payment') {
    const entry = findSettledCustomerTicket(state,id);
    if (entry && paymentCorrectionModel(entry.ticket).total > 0) {
      openDialog(action,{ticketId:id,returnToReceipt:['receipt','history-receipt'].includes(modal?.type)});
    }
    return;
  }
  if (action === 'settled-ticket-contents') {
    const entry = findSettledCustomerTicket(state,id);
    if (currentRole() === 'admin' && entry && !ticketHasReceivable(state,entry.ticket)) {
      openDialog(action,{ticketId:id,returnToReceipt:['receipt','history-receipt'].includes(modal?.type)});
    }
    return;
  }
  if (action === 'table-auto-extension') {
    const tableId = id ?? selected ?? state.tables[0]?.id;
    if (state.tables.some((table) => table.id === tableId)) openDialog(action,{autoTableId:tableId});
    return;
  }
  if (['auto-extension-pause','auto-extension-checkout','auto-extension-resume'].includes(action)) {
    const source = action === 'auto-extension-resume' ? 'resume' : action === 'auto-extension-checkout' ? 'checkout' : 'manual';
    void changeVisitAutoExtension(id,source);
    return;
  }
  if (action === 'seat-customer-clear' && hasCustomerPicker()) {
    if (modal.canDetach === false) return;
    modal.seatCustomerId = null;
    renderSeatCustomerMatches();
    renderSeatCustomerSelection();
    dialog.querySelector('[name=customerQuery]')?.focus({preventScroll:true});
    return;
  }
  if (modal?.type === 'seat' && ['seat-guest-primary','seat-guest-remove'].includes(action) && currentRoleAllows('customers')) {
    const previous = modal.seatGuestIds ?? [];
    if (!previous.includes(id)) return;
    const rest = previous.filter((selected) => selected !== id);
    modal.seatGuestIds = action === 'seat-guest-primary' ? [id,...rest] : rest;
    renderSeatCustomerMatches();
    renderSeatCustomerSelection();
    dialog.querySelector('[name=customerQuery]')?.focus({preventScroll:true});
    return;
  }
  if(action==='terminal-settings'){openDialog(action);return;}
  if(['terminal-attempt','terminal-result','terminal-reverse','terminal-abandon'].includes(action)&&modal?.type==='settle'){
    const ticketId=modal.ticketId,plan=openTerminalPlan(state,ticketId);if(!plan)return;
    if(action==='terminal-attempt'){void commitTerminalPayment({type:'beginTerminalAttempt',planId:plan.id,rowIndex:Number(id)},'端末処理前の記録を作成しました。端末で結果を確認してください。',ticketId);return;}
    openDialog(action,{ticketId,planId:plan.id,attemptId:id});return;
  }
  if (action === 'billing-settings') { openDialog(action,{billingTab:id==='card'?'card':'auto'}); return; }
  if (action === 'billing-settings-tab' && modal?.type === 'billing-settings' && ['auto','card'].includes(id)) {
    if (modal.billingTab !== id) {
      modal.billingTab = id;
      paintDialog();
      dialog.querySelector(`[data-action=billing-settings-tab][data-id=${id}]`)?.focus();
    }
    return;
  }
  if (modal?.type === 'billing-settings' && modal.billingTab === 'card' && action === 'payment-brand-add') {
    const container = dialog.querySelector('[data-payment-brand-settings]');
    if (container.children.length >= 20) { showError('決済ブランドは20件まで登録できます。'); return; }
    container.insertAdjacentHTML('beforeend',renderPaymentBrandSetting({id:crypto.randomUUID(),name:'',method:'card',rateBps:0,enabled:true}));
    container.lastElementChild.querySelector('[name=brandName]').focus();
    return;
  }
  if (modal?.type === 'billing-settings' && modal.billingTab === 'card' && action === 'payment-brand-remove') {
    target.closest('[data-payment-brand-setting]')?.remove();
    dialog.querySelector('[data-action=payment-brand-add]')?.focus();
    return;
  }
  if (action === 'print-document') { void openPrintDocument(id,target.dataset.date,target.dataset.printKind,target.dataset.personIndex===undefined?undefined:Number(target.dataset.personIndex)); return; }
  if (action === 'extension-quote' && modal?.type === 'extend') {
    const extensionId = dialog.querySelector('[name=extensionId]:checked')?.value;
    if (!extensionId) return;
    try {
      const extensionMix = readExtensionMix(dialog.querySelector('form'));
      if (extensionMix !== undefined && modal.expectedMixTotal === undefined) {
        throw new Error('見積もりを開く前にプラン別の人数を確認してください。');
      }
      const quotePlanLabels = extensionPlans().map(({id,name}) => ({id,name}));
      if (extensionMix) quotePlanLabels.unshift({id:'@mixed',name:'選択中のプラン組み合わせ'});
      const options = {ticketId:modal.ticketId,extensionId,extensionMix,deductAdvance:true,quotePlanLabels,
        quotePlanIds:[extensionMix ? '@mixed' : extensionId],printWidth:getPrintSettings(state).width};
      options.estimate = buildExtensionQuote(options);
      openDialog('extension-quote',options);
    } catch (error) {
      showError(error.message);
    }
    return;
  }
  if (action === 'extension-quote-back' && modal?.type === 'extension-quote') {
    if (state.tickets.some(({id,status}) => id === modal.ticketId && status === 'open')) {
      openDialog('extend',{ticketId:modal.ticketId,extensionId:modal.extensionId,extensionMix:modal.extensionMix});
    } else dialog.close();
    return;
  }
  if (action === 'demo-role' && !cloudState.store && (['admin','manager','staff','cast'].includes(id) || getCustomRole(state,id))) {
    const profile = getCustomRole(state,id);
    if (id === 'cast' && !getCastWorkspace(state,'demo-cast')) {
      const occupiedCastIds = new Set((state.castAccounts ?? []).map(({castId})=>castId));
      const person = state.cast.find((entry)=>entry.enabled!==false && !occupiedCastIds.has(entry.id));
      if (person) saveState(apply(state,{type:'bindCastAccount',memberUid:'demo-cast',castId:person.id},Date.now(),
        {id:'demo-admin',role:'admin',label:'デモの店舗管理者'}));
    }
    demoRole = profile?.base ?? id;
    demoProfileId = profile ? id : undefined;
    payrollNameQueries = {};
    dialog.close();
    if (!canOpenPage(page)) go(defaultPage()); else render();
    return;
  }
  if(['scope-staff-roster-prev','scope-staff-roster-next','scope-staff-attendance-prev','scope-staff-attendance-next'].includes(action)){
    const key=action.includes('roster')?'roster':'attendance';const next=Number(id);
    if(Number.isSafeInteger(next)&&next>=0){scopedStaffPages[key]=next;render({preserveFocus:true});}
    return;
  }
  if (action.startsWith('staff-payroll-')) {
    if (modal?.type === 'staff-payroll-draft' && ['staff-payroll-add-adjustment','staff-payroll-remove-adjustment'].includes(action)) {
      if (action === 'staff-payroll-remove-adjustment') target.closest('[data-staff-payroll-adjustment]')?.remove();
      else if (['allowance','deduction'].includes(id)) {
        const group = dialog.querySelector(`[data-staff-adjustments="${id}"]`);
        if (group.children.length >= 20) { showError('項目は20件まで登録できます。'); return; }
        group.insertAdjacentHTML('beforeend',renderStaffPayrollAdjustment(id,{},{escape,icon}));
        group.lastElementChild.querySelector('input')?.focus();
      }
      return;
    }
    if (page === 'staff-payroll-own') {
      const own = ownStaffPayroll();
      if (!own) return;
      if (['staff-payroll-own-clock-in','staff-payroll-own-clock-out'].includes(action)) openDialog(action);
      else {
        const record = own.records.find(({month}) => month === id);
        if (record && action === 'staff-payroll-own-notice') readPayrollNotice(ownPayrollNoticeKey(own),id,`staff-payslip-${id}`);
        else if (record) void outputStaffPayroll(record,action.endsWith('-pdf'));
      }
      return;
    }
    if (page === 'staff-payroll') {
      const selection = managedStaffPayroll();
      if (action === 'staff-payroll-managed-batch') {
        if (selection.model) openDialog(action,{staffPayrollSelection:selection});
        return;
      }
      if (!selection.person) return;
      if (['staff-payroll-templates','staff-payroll-range'].includes(action)) {
        openDialog(action,{staffPayrollSelection:selection});
        return;
      }
      if (action === 'staff-payroll-template-editor' && modal?.type === 'staff-payroll-templates'
        && (!id || getPayrollTemplates(state).some((template) => template.id === id))) {
        openDialog('payroll-template-editor',{templateId:id || undefined});
        return;
      }
      if (['staff-payroll-range-print','staff-payroll-range-pdf'].includes(action) && modal?.type === 'staff-payroll-range' && modal.result) {
        try {
          const data = new FormData(dialog.querySelector('form'));
          const {start,end} = modal.result;
          if (data.get('staffPayrollStart') !== start || data.get('staffPayrollEnd') !== end) throw new Error('日付を変更した後に集計してください。');
          const result = previewStaffPayrollRange(state,modal.range);
          if (action.endsWith('-print')) printWorkspace(renderStaffPayrollRangePrint(result,{escape,yen,storeName:cloudState.store?.name ?? '銀座店'}));
          else void outputStaffPayrollReport('range',result,selection);
        } catch (error) { showError(error.message); }
        return;
      }
      const record = findManagedPayrollRecord(state,selection.model,selection.person,selection.month,selection.admin);
      if (['staff-payroll-managed-print','staff-payroll-managed-pdf'].includes(action) && record?.status !== 'draft' && record?.snapshot) {
        void outputStaffPayroll(record,action.endsWith('-pdf'));
      } else if (action === 'staff-payroll-draft' && record?.status !== 'final' || action === 'staff-payroll-rate') {
        openDialog(action,{staffPayrollSelection:selection});
      } else if (action === 'staff-payroll-finalize' && record?.status === 'draft') {
        try { openDialog(action,{staffPayrollSelection:selection,staffPayrollPreview:previewStaffPayroll(state,record)}); }
        catch (error) { toast(error.message,{error:true}); }
      }
    }
    return;
  }
  if (action.startsWith('cast-') && page === 'cast-workspace') {
    const model = currentCastWorkspace();
    if (!model) return;
    if (action === 'cast-payroll-notice' && model.payroll.finals.some(({month})=>month === id)) {
      readPayrollNotice(castPayrollNoticeKey(model),id,`cast-payslip-${id}`);
    } else if (action === 'cast-payslip-print') {
      const snapshot = model.payroll.finals.find(({month})=>month === id);
      if (snapshot) printWorkspace(payrollUI.renderPayrollPrint({month:id,snapshot},{escape,yen,storeName:cloudState.store?.name ?? '銀座店'}));
    } else if (['cast-clock-in','cast-clock-out','cast-request-shift','cast-request-pay'].includes(action)) {
      openDialog(action,{date:model.date,month:model.payroll.month,dailyPayLimit:model.dailyPayLimit});
    }
    return;
  }
  if (action === 'attendance-review' && page === 'attendance' && listCastAttendance(state).some((row)=>row.id===id)) {
    openDialog(action,{attendanceId:id});
    return;
  }
  if (action === 'attendance-batch' && page === 'attendance') {
    openDialog(action,{batchDate:operationBusinessDate(state)});
    return;
  }
  if (action === 'attendance-batch-back' && modal?.type === 'attendance-batch') {
    delete modal.batchRows;
    paintDialog();
    dialog.querySelector('[name=batchDate]')?.focus();
    return;
  }
  if (page === 'attendance' && ['attendance-staff-editor','attendance-staff-void'].includes(action)) {
    const entry = getStaffLabor(state).attendance.find((row)=>row.id === id && row.voidedAt === undefined);
    if (entry || (!id && action === 'attendance-staff-editor')) openDialog(action,{staffAttendanceId:entry?.id ?? null});
    return;
  }
  if (action === 'attendance-editor' && page === 'attendance' && (!id || listCastAttendance(state).some((row)=>row.id===id))) {
    openDialog(action,{attendanceId:id});
    return;
  }
  if (modal?.type === 'attendance-editor' && ['attendance-break-add','attendance-break-remove'].includes(action)) {
    const list = dialog.querySelector('[data-attendance-breaks]');
    if (action === 'attendance-break-add' && list.children.length < 12) {
      list.insertAdjacentHTML('beforeend',renderManagedBreakRow({}, {escape,icon}));
      list.lastElementChild.querySelector('input').focus();
    }
    if (action === 'attendance-break-remove') target.closest('[data-attendance-break]')?.remove();
    return;
  }
  if (action === 'navigate') { if(dialog.open&&!confirmOrderDeparture())return; if (dialog.open) dialog.close(); mobileDetails = false; go(id,{settingsQuery:target.dataset.settingsQuery}); return; }
  if (action === 'report-mode' && ['reports','cash'].includes(page) && ['day','month','range'].includes(id)) {
    const interval = page === 'cash' ? cashReportInterval : reportInterval;
    interval.mode = id;
    if(page==='cash')cashHistoryLimit=cashListLimit;
    reportExportError = '';
    render({preserveFocus:true});
    return;
  }
  if (action === 'report-day' && ['reports','cash'].includes(page) && getReportDates(state).includes(id)) {
    const date = id === state.day.date ? '' : id;
    if (page === 'cash') {cashReportInterval = {...cashReportInterval,mode:'day',date};cashHistoryLimit=cashListLimit;}
    else { reportDate = date; reportInterval.mode = 'day'; }
    reportExportError = '';
    go(page);
    return;
  }
  if (action === 'cash-export' && page === 'cash' && canOpenPage(page)) {
    const report = getCashReport(state,cashReportInterval);
    if (!report.period.valid || !report.period.days.length) return;
    report.ledger=filterCashLedger(report.ledger,cashFilters);
    const storeName = cloudState.store?.name ?? '銀座店';
    if (id === 'print') printWorkspace(renderCashReportPrint(report,{escape,icon,yen,storeName,filtered:Boolean(cashFilters.kind||cashFilters.query?.trim())}));
    else if (id === 'csv' && report.ledger.length) {
      const {start,end} = report.period;
      const date = start === end ? start : `${start}_${end}`;
      downloadFile(`np-pos-cash-movements-${date}.csv`,buildCashMovementCsv(report,storeName),'text/csv;charset=utf-8');
      toast('入出金明細CSVを書き出しました。');
    }
    return;
  }
  if (action === 'report-export') { exportReport(id); return; }
  if(action==='analytics-breakdown-csv'&&page==='analytics'&&canOpenPage(page)){const csv=buildAdvancedAnalyticsCsv(state,analyticsRange,currentRole()==='admin');if(csv)downloadFile('np-pos-breakdown.csv',csv,'text/csv;charset=utf-8');return;}
  if (action === 'analytics-csv' && ['analytics','product-sales'].includes(page) && canOpenPage(page)) {
    const csv = buildAnalyticsCsv(page,state,analyticsRange);
    if (csv) downloadFile(`np-pos-${page}-${analyticsRange.end || state.day.date}.csv`,csv,'text/csv;charset=utf-8');
    return;
  }
  if (action === 'analytics-print' && ['analytics','product-sales'].includes(page) && canOpenPage(page)) {
    const laborReport = page === 'analytics' && currentRole() === 'admin' ? getLaborReport(state,analyticsRange) : null;
    printWorkspace(renderAnalytics(page,state,{escape,icon,yen,range:analyticsRange,print:true,laborReport,canViewCost:currentRoleAllows('inventory'),includeCustomers:currentRole()==='admin'}));
    return;
  }
  if (['team-performance-csv','team-performance-tsv'].includes(action) && page === 'team-performance' && canOpenPage(page)) {
    const format = action.slice(-3);
    const data = buildTeamPerformanceCsv(state,teamRange,teamRole,{format});
    const mime = format === 'tsv' ? 'text/tab-separated-values' : 'text/csv';
    if (data) downloadFile(`np-pos-staff-${teamRange.end || state.day.date}.${format}`,data,`${mime};charset=utf-8`);
    return;
  }
  if (action === 'team-performance-print' && page === 'team-performance' && canOpenPage(page)) {
    const html = renderTeamPerformance(state,{escape,yen,range:teamRange,role:teamRole,print:true,storeName:cloudState.store?.name ?? '銀座店'});
    if (html) printWorkspace(html);
    return;
  }
  if (action === 'labor-open') {
    laborRange = {start:target.dataset.start,end:target.dataset.end};
    go('labor');
    return;
  }
  if (action.startsWith('labor-') && (page === 'labor'||page==='staff-payroll'&&['labor-person','labor-rate'].includes(action))) {
    if (action === 'labor-print' && canOpenPage(page)) {
      const html = renderLaborReport(state,laborRange,{escape,yen,print:true,storeName:cloudState.store?.name ?? '銀座店'});
      if (html) printWorkspace(html);
    } else if (action === 'labor-export' && ['summary','daily'].includes(id)) {
      const report = getLaborReport(state,laborRange);
      const csv = buildLaborCsv(report,id);
      if (csv) downloadFile(`np-pos-${id === 'daily' ? 'attendance' : 'labor'}-${report.start}-${report.end}.csv`,csv,'text/csv;charset=utf-8');
    } else if (['labor-person','labor-rate'].includes(action)) {
      const person = getStaffLabor(state).people.find((row)=>row.id === id);
      if (person || (!id && action === 'labor-person')) openDialog(action,{staffPersonId:person?.id ?? null});
    }
    return;
  }
  if (action.startsWith('shift-') && page === 'shifts') {
    if (action === 'shift-period' && ['day','week','month'].includes(id)) {
      shiftMode=id;shiftListPage=0;render({preserveFocus:true});
    } else if (action === 'shift-today') {
      shiftDate='';shiftMode='week';shiftRequestsOnly=false;shiftListPage=0;render({preserveFocus:true});
    } else if (action === 'shift-navigate' && isReportDate(target.dataset.date)) {
      shiftDate=target.dataset.date;shiftListPage=0;render({preserveFocus:true});
    } else if (action === 'shift-requests') {
      shiftRequestsOnly=!shiftRequestsOnly;shiftListPage=0;render({preserveFocus:true});
    } else if (action === 'shift-page' && Number.isSafeInteger(Number(id))) {
      shiftListPage=Math.max(0,Number(id));render({preserveFocus:true});
    } else if (action === 'shift-new') {
      openDialog('shift-editor',{shiftDate:target.dataset.date});
    } else if (action === 'shift-batch') {
      openDialog(action,{shiftDate:target.dataset.date});
    } else {
      const shift=state.shifts?.find(row=>row.id===id);
      if (action === 'shift-approve' && shift?.status==='requested') openDialog(action,{shiftRequest:{...shift}});
      if (shift && ['shift-edit','shift-remove'].includes(action)) openDialog(action==='shift-edit'?'shift-editor':action,{shiftId:id});
    }
    return;
  }
  if (['payroll-layout-up','payroll-layout-down'].includes(action)) {
    if (['payroll-settings','payroll-template-editor'].includes(modal?.type)) payrollUI.movePayrollStatementSection(target);
    return;
  }
  if (action === 'payroll-add-row' || action === 'payroll-remove-row') {
    if (modal?.type !== 'payroll-draft') return;
    const kind = target.dataset.kind;
    if (!['work','allowance','deduction'].includes(kind)) return;
    const form = dialog.querySelector('#dialog-form');
    const values = payrollUI.readPayrollRows(form,kind);
    if (action === 'payroll-remove-row') values.splice(Number(id),1);
    else if (values.length < (kind === 'work' ? 31 : 20)) values.push({});
    const group = form.querySelector(`[data-payroll-rows="${kind}"]`);
    const addButton = group.parentElement.querySelector('[data-action=payroll-add-row]');
    group.innerHTML = payrollUI.renderPayrollRows(kind,values,{escape,icon},modal.selection.month);
    (action === 'payroll-add-row' ? group.lastElementChild?.querySelector('input') : addButton)?.focus();
    return;
  }
  if (action === 'payroll-add-rule' || action === 'payroll-remove-rule') {
    if (!['payroll-settings','payroll-template-editor'].includes(modal?.type)) return;
    const form = dialog.querySelector('#dialog-form');
    const rules = payrollUI.readPayrollTemplateRows(form);
    if (action === 'payroll-remove-rule') rules.splice(Number(id),1);
    else if (rules.length < 20) rules.push({});
    const group = form.querySelector('[data-payroll-rules]');
    group.innerHTML = payrollUI.renderPayrollTemplateRows(rules,{escape,icon,state,variables:getPayrollVariables(state)});
    (action === 'payroll-add-rule' ? group.lastElementChild?.querySelector('input') : form.querySelector('[data-action=payroll-add-rule]'))?.focus();
    return;
  }
  if (['payroll-variable-add','payroll-variable-remove'].includes(action) && modal?.type === 'payroll-variables') {
    const form = dialog.querySelector('form');
    const rows = payrollUI.readPayrollVariables(form);
    if (action === 'payroll-variable-remove') rows.splice(Number(id),1);
    else if (rows.length < 30) rows.push({});
    form.querySelector('[data-payroll-variables]').innerHTML = payrollUI.payrollVariableRows(rows,{escape,icon},modal.selection.castId);
    if (action === 'payroll-variable-add') Array.from(form.querySelectorAll('[name=variableName]')).at(-1)?.focus();
    return;
  }
  if (modal?.type === 'payroll-attendance-items' && ['payroll-attendance-item-add','payroll-attendance-item-remove'].includes(action)) {
    const list = dialog.querySelector('[data-payroll-attendance-items]');
    if (action === 'payroll-attendance-item-add' && list.children.length < 50) {
      list.insertAdjacentHTML('beforeend',payrollUI.renderAttendanceItemRow({}, {escape,icon}));
      list.lastElementChild.querySelector('input:not([type=hidden])').focus();
    }
    if (action === 'payroll-attendance-item-remove') target.closest('[data-payroll-attendance-item]')?.remove();
    return;
  }
  if (modal?.type === 'payroll-range' && ['payroll-range-export','payroll-range-select-all','payroll-range-select-none'].includes(action)) {
    const form = target.form;
    if (action === 'payroll-range-export') {
      try {
        if (!form.reportValidity()) return;
        const data = new FormData(form);
        const range = payrollUI.readPayrollRange(data);
        if (!modal.result || Object.keys(range).some((key) => range[key] !== modal.range[key])) {
          throw new Error('集計条件を変更しました。もう一度「集計する」を押してください。');
        }
        const records = getPayrollRangeStatements(state,range,data.getAll('rangeExportCast'));
        void downloadPayrollZip({records,storeName:cloudState.store?.name ?? '銀座店',start:range.start,end:range.end,
          control:target,periodReference:true});
      } catch (error) { showError(error.message); }
    } else {
      for (const checkbox of form.querySelectorAll('[name="rangeExportCast"]:enabled')) {
        checkbox.checked = action === 'payroll-range-select-all';
      }
    }
    return;
  }
  if(action==='scope-cast-payroll-preview'){void loadScopedCastPayroll();return;}
  if(action==='scope-cast-payroll-template'&&page==='payroll'){
    const {month,castId}=payrollUI.getPayrollPageSelection(state,payrollMonth,payrollCastId);
    if(castId)openDialog(action,{selection:{month,castId}});
    return;
  }
  if (action.startsWith('payroll-') && page === 'payroll') {
    const {month,castId} = payrollUI.getPayrollPageSelection(state,payrollMonth,payrollCastId);
    const selection = {month,castId};
    const record = getPayrollDraft(state,month,castId);
    if (action === 'payroll-pay-receipt') {
      const paid = getPayrollDailyPays(state,selection).find((row) => row.id === id && row.status === 'paid');
      if (paid) printDailyPayReceipt(state,paid);
    } else if (action === 'payroll-print' && record?.status === 'final') {
      printWorkspace(payrollUI.renderPayrollPrint(record,{escape,yen,storeName:cloudState.store?.name ?? '銀座店'}));
    } else if(action==='payroll-help-rate'||action==='payroll-help-review'){
      openDialog(action,{selection,assignmentId:id});
    } else if (action === 'payroll-range') {
      openDialog(action,{range:payrollUI.payrollRangeDefaults(month)});
    } else if (['payroll-settings','payroll-carry-setting','payroll-templates','payroll-attendance-items','payroll-variables','payroll-batch'].includes(action)
      || (castId && ['payroll-rate','payroll-draft','payroll-request-pay','payroll-employee'].includes(action))
      || (action === 'payroll-finalize' && record?.status === 'draft')) {
      openDialog(action,{selection});
    } else if (action === 'payroll-template-editor' && (!id || getPayrollTemplates(state).some((row) => row.id === id))
      || action === 'payroll-template-remove' && getPayrollTemplates(state).some((row) => row.id === id)) {
      openDialog(action,{selection,templateId:id || null});
    } else if (['payroll-review-pay','payroll-pay'].includes(action) && getPayrollDailyPays(state,selection).some((entry) => entry.id === id)) {
      openDialog(action,{dailyPayId:id});
    }
    return;
  }
  if (action === 'customer-visit') {
    const date = target.dataset.date;
    const ticket = date === state.day.date ? state.tickets.find((entry) => entry.id === id)
      : state.closedDays.find((day) => day.date === date)?.ticketSnapshots?.find((entry) => entry.id === id);
    if (ticket && ['paid','departed'].includes(ticket.status)) openDialog('history-receipt',{receipt:ticket,date});
    else if (ticket?.status === 'open' && date === state.day.date) openTicket(id);
    else {
      const record = state.cancelledSettlements?.find((entry) => entry.ticketId === id && entry.date === date);
      if (record) openDialog('cancelled-receipt',{record});
    }
    return;
  }
  if (action === 'customer-reset-filters') {
    customerFilters = {};
    customersQuery = '';
    customerListPage = 0;
    render({preserveFocus:true});
    app.querySelector('[name=customerSearch]')?.focus({preventScroll:true});
    return;
  }
  if(['scope-customers-prev','scope-customers-next'].includes(action)&&page==='customers'&&canOpenPage(page)){
    const index=Number(id);if(Number.isSafeInteger(index)&&index>=0)customerListPage=index;
    render({preserveFocus:true});return;
  }
  if (action === 'filter') { filter=id; render({preserveFocus:true}); return; }
  if (action === 'toggle-hidden-stock') {
    showHiddenStock = !showHiddenStock;
    scopedReportPages.stock = 0;
    render({ preserveFocus: true });
    return;
  }
  if (action === 'stock-barcode-register' || action === 'stock-barcode-search') {
    void scanStockBarcode(action);
    return;
  }
  if (action.startsWith('commission-') && page === 'commission' && canOpenPage(page)) {
    if (action === 'commission-cast') {
      commissionCast = id === commissionCast ? '' : id ?? '';
      delete commissionLimits.final;
      delete commissionLimits.pending;
    }
    if (action === 'commission-period' && ['day','month','range'].includes(id)) {
      commissionPeriod.mode = id;
      commissionLimits={};
    }
    if (action === 'commission-today') {
      commissionPeriod={mode:'day'};
      commissionLimits={};
    }
    if (action === 'commission-more' && ['roster','final','pending'].includes(id)) {
      commissionLimits[id]=(commissionLimits[id]??commissionPageSize)+commissionPageSize;
    }
    if (action === 'commission-export') {
      const result = getCommissionReport(state,{...commissionPeriod,query:commissionSearch},commissionCast);
      if (!result.period.valid || !result.period.days.length) return;
      if (id === 'print') printWorkspace(renderReport('commission',state,{escape,icon,yen,commissionCast,commissionPeriod,commissionSearch,print:true,
        canViewCommissionCost:currentRoleAllows('inventory'),storeName:cloudState.store?.name ?? '銀座店'}));
      else if (['summary','details','summary-tsv','details-tsv'].includes(id)) {
        const [kind,format = 'csv'] = id.split('-');
        const data = buildCommissionCsv(result,kind,{showCost:currentRoleAllows('inventory'),format});
        const mime = format === 'tsv' ? 'text/tab-separated-values' : 'text/csv';
        downloadFile(`np-pos-commission-${kind}-${result.period.start}_${result.period.end}.${format}`,data,`${mime};charset=utf-8`);
      }
      return;
    }
    render({preserveFocus:true});
    return;
  }
  if (action === 'floor-view') {
    const nextArea = area ?? planArea;
    setFloorView(id, nextArea);
    if (id === 'plan') selectVisibleTicket();
    render({preserveFocus:true});
    return;
  }
  if (action === 'layout-view-area') {
    if (!getLayoutAreas(state).includes(id)) return;
    setFloorView('plan', id);
    selectVisibleTicket();
    render({preserveFocus:true});
    return;
  }
  if (action === 'demo-backup') {
    let localAtOpen;
    try { localAtOpen = readSavedState(); } catch { /* Download still works in the current tab. */ }
    openDialog(action,{localAtOpen});
    return;
  }
  if (action === 'demo-backup-download' && modal?.type === 'demo-backup') {
    void exportDemoBackup(modal);
    return;
  }
  if (action === 'layout-transfer') {
    openDialog(action, { fileName: '', configuration: null, error: '', loading: false, fresh: freshLayoutTarget() });
    return;
  }
  if (action === 'layout-export') { exportStoreFile(); return; }
  if (action === 'store-settings' || action === 'stock-settings') {
    const tab = action === 'stock-settings' ? 'stock' : ['plans','cast'].includes(id) ? id : 'menu';
    const directProduct = action === 'store-settings' && id === 'new-product';
    const editor = createStoreSettingsEditor(getStoreSettings(state), tab, {directProduct});
    openDialog('store-settings', {editor});
    if (directProduct) dialog.querySelector('[name="store-name"]')?.focus({preventScroll:true});
    return;
  }
  if (action.startsWith('store-editor-') && modal?.editor) {
    if (handleStoreSettingsEditorAction(dialog, modal.editor, target, {
      stockDeletionBlocker: checkStockDeletion, catalogDeletionBlocker: checkCatalogDeletion,
    })) paintDialog();
    return;
  }
  if (action === 'edit-layout') {
    const preferredArea = floorView === 'plan' ? planArea : area;
    openDialog(action, { layout: newLayoutDraft(state, preferredArea, selected) });
    return;
  }
  if (action.startsWith('layout-editor-') && modal?.layout) {
    handleLayoutEditorAction(dialog, modal.layout, target, escape);
    return;
  }
  if(action==='floor-return-visit'){
    const anchor=visitAnchor;
    if(page!=='floor'||!anchor||anchor.scope!==visitWorkspaceKey())return;
    if(anchor.ticketId){
      if(!restoreVisit(anchor))return;
      render();
      app.querySelector('.detail-mobile-close')?.focus({preventScroll:true});
      const ticket=getTicketForTable(state,selected);
      if(ticket?.npTargetStub)void focusActiveTicket(ticket.id);
    }else if(anchor.tableId===id&&!getTicketForTable(state,id)&&revealVisitTable(id,null)){
      render();focusFloorTable(id);
    }
    return;
  }
  if (action === 'hide-detail') { closeFloorDetail(); return; }
  if (action === 'dismiss') {
    if(modal?.type==='cloud'&&cloudBusy&&cloudState.mfaEnrollment)return;
    const returnToFloor=target.hasAttribute('data-return-floor');
    if(returnToFloor&&committing||!confirmOrderDeparture())return;
    if(returnToFloor&&modal)modal.returnToFloor=true;
    dialog.close();
    return;
  }
  if (action === 'open-ticket') { openTicket(id); return; }
  if(action==='focus-ticket'){void focusActiveTicket(id);return;}
  if (action === 'history-receipt') {
    const date = target.dataset.date;
    const archived = state.closedDays.find((day) => day.date === date)?.ticketSnapshots?.find((entry) => entry.id === id);
    const receipt = archived ?? (date === state.day.date ? state.tickets.find((entry) => entry.id === id) : null);
    if (receipt && ['paid', 'departed','void'].includes(receipt.status)) openDialog(action, { receipt, date });
    return;
  }
  if (action === 'cancelled-receipt') {
    const record = state.cancelledSettlements?.find((item) => item.id === id);
    if (record) openDialog(action,{record});
    return;
  }
  if (action === 'table') {
    attentionReturn=null;
    if (state.day.status === 'closed') { openDialog('open'); return; }
    const ticket = getTicketForTable(state,id);
    if (!ticket) {
      const booking=permittedAction('floor-queue')?bookingForTable(state,id):null;
      if (booking?.date===state.day.date&&booking.startAt<=Date.now()) openFloorQueue(booking.date);
      else if (permittedAction('seat')) openDialog('seat',{tableId:id});
      return;
    }
    revealVisitTable(id,ticket,{detail:true});
    render({preserveFocus:true});
    if (floorDetailIsOverlay()) app.querySelector('.detail-mobile-close')?.focus({preventScroll:true});
    if(ticket.npTargetStub)void focusActiveTicket(ticket.id);
    return;
  }
  if (action==='record-cash'){
    const kind=target.dataset.cashKind;
    openDialog(action,{cashKind:Object.hasOwn(cashMovementKinds,kind)?kind:undefined});
    return;
  }
  if (['demo','open','seat','close'].includes(action)) {
    if(action==='close')target.focus({preventScroll:true});
    openDialog(action);
    return;
  }
  if (['demo-start','demo-live','demo-visit','demo-floor-attention','demo-cash','demo-register','demo-report-close','demo-audit','demo-roles','demo-reports','demo-commission','demo-analytics','demo-alerts','demo-billing','demo-payroll','demo-help-pay','demo-payroll-carry','demo-payroll-carry-advanced','demo-labor','demo-shifts','demo-bookings','demo-rotation','demo-cast-duty','demo-customer-notices','demo-bottles','demo-customer-insights'].includes(action)) {
    const fromOpening = action === 'demo-start';
    const visitSample=action==='demo-visit';
    const attentionSample=action==='demo-floor-attention';
    const roleSample = action === 'demo-roles';
    const auditSample = action === 'demo-audit';
    const registerSample = action === 'demo-register';
    const reportCloseSample = action === 'demo-report-close';
    const cashSample = action === 'demo-cash' || registerSample || reportCloseSample;
    const reportSample = action === 'demo-reports';
    const commissionSample = action === 'demo-commission';
    const analyticsSample = action === 'demo-analytics';
    const alertSample=action==='demo-alerts';
    const billingSample = action === 'demo-billing';
    const helpSample = action === 'demo-help-pay';
    const advancedCarrySample=action==='demo-payroll-carry-advanced';
    const carrySample=action==='demo-payroll-carry'||advancedCarrySample;
    const payrollSample = action === 'demo-payroll';
    const laborSample = action === 'demo-labor';
    const shiftSample = action === 'demo-shifts';
    const bookingSample = action === 'demo-bookings';
    const rotationSample = action === 'demo-rotation';
    const dutySample = action === 'demo-cast-duty';
    const customerNoticeSample = action === 'demo-customer-notices';
    const bottleSample = action === 'demo-bottles';
    const customerInsightsSample = action === 'demo-customer-insights';
    let sample = attentionSample?createFloorAttentionDemo():visitSample?createVisitWorkflowDemo():auditSample?createAuditDemo():carrySample?createPayrollCarryDemo(Date.now(),{advanced:advancedCarrySample}):customerInsightsSample?createCustomerInsightsDemo():helpSample?createHelpCompensationDemo():alertSample?createOperationalReviewDemo():analyticsSample ? createVisitAnalyticsDemo() : bottleSample ? createBottleKeepDemo() : customerNoticeSample ? createCustomerNoticeDemo() : laborSample ? createLaborDemo() : shiftSample ? createShiftDemo() : bookingSample ? createBookingDemo() : rotationSample ? createRotationDemo() : dutySample ? createCastDutyDemo() : payrollSample ? createPayrollDemo() : billingSample ? createBillingDemo() : reportSample || commissionSample ? createPeriodReportDemo(Date.now(),{commission:commissionSample})
      : cashSample ? createCashDemo(Date.now(),{fromReport:reportCloseSample}) : createPhaseTwoDemo(fromOpening ? 'closed' : 'live');
    if (attentionSample || visitSample || roleSample || auditSample || carrySample || helpSample || alertSample || cashSample || reportSample || commissionSample || analyticsSample || billingSample || payrollSample || laborSample || shiftSample || bookingSample || rotationSample || dutySample || customerNoticeSample || bottleSample || customerInsightsSample) demoRole = 'admin';
    if (fromOpening) {
      sample.tables = structuredClone(state.tables);
      sample.layoutAreas = getLayoutAreas(state);
      sample.archivedTables = structuredClone(state.archivedTables ?? []);
      if (state.controls) sample.controls = structuredClone(state.controls);
      if (state.autoExtensionSettings) sample.autoExtensionSettings = structuredClone(state.autoExtensionSettings);
      if (state.bulkExtensionEnabled !== undefined) sample.bulkExtensionEnabled = state.bulkExtensionEnabled;
      if (state.tableAutoExtension) sample.tableAutoExtension = structuredClone(state.tableAutoExtension);
      if (state.cardFeeSettings) sample.cardFeeSettings = structuredClone(state.cardFeeSettings);
      if (state.initialSetSchedule) sample.initialSetSchedule = structuredClone(state.initialSetSchedule);
      delete sample.seatPricing;
      if (state.calculationSettings) sample.calculationSettings = structuredClone(state.calculationSettings);
      if (state.customerRankSettings) sample.customerRankSettings=structuredClone(state.customerRankSettings);
      const retainedStock = new Set(state.stock.map(({ id }) => id));
      sample.stock = sample.stock.filter(({ id }) => retainedStock.has(id));
      sample = apply(sample, { type: 'saveStoreSettings', settings: getStoreSettings(state) });
      if(state.seatPricing)sample.seatPricing=structuredClone(state.seatPricing);
    }
    demoStoreMembers=createStoreMembersDemo();
    if(roleSample){
      const policy={custom:{[demoMemberProfile]:{label:'フロア担当',base:'staff',allowed:['seatGuests','addOrders','printing']}}};
      sample=apply(sample,{type:'saveRolePolicy',policy},Date.now(),demoActor());
      demoStoreMembers.updateMember(sample,'roles-demo-staff',demoMemberProfile);
    }
    orderDraftStore.clearMode('demo');
    saveState(sample);
    announcedAutoExtensions.clear();
    announcedVisitEnds.clear();
    visitAnchor=null;visitFeedback=null;attentionReturn=null;
    selected = fromOpening || attentionSample || visitSample || cashSample || reportSample || analyticsSample || customerInsightsSample ? null : 'a1';
    area=null; filter='all'; showHiddenStock=false; mobileDetails=false; rotationSearch=''; rotationLimit=rotationPageSize;
    reportDate = ''; resetCashView(); resetCommissionView(); registerHistoryDate=''; registerHistoryCount=registerHistoryLimit; customersQuery = ''; bottleSearch=''; bottleLimits={}; customerFilters = {}; customerListPage = 0; customerInsightView = {rank:'',page:0};
    analyticsRange = analyticsSample ? {start:getReportDates(sample)[0],end:sample.day.date} : {};
    payrollMonth = ''; payrollCastId = ''; payrollNameQueries = {}; staffPayrollMonth = ''; staffPayrollPersonKey = ''; scopedStaffPages={roster:0,attendance:0};
    teamRange = {}; teamRole = 'all'; shiftDate = ''; shiftMode = 'week';shiftSearch='';shiftRequestsOnly=false;shiftListPage=0;
    laborRange = laborSample ? {start:getStaffLabor(sample).attendance[0].date,end:sample.day.date} : {};
    reportInterval = reportSample ? {mode:'range',start:getReportDates(sample)[0],end:sample.day.date} : {mode:'day'};
    reportExportError = '';
    if (!fromOpening) setFloorView(attentionSample?defaultFloorView():'list',getLayoutAreas(state)[0]);
    if(attentionSample&&floorView==='plan')selectVisibleTicket();
    if(carrySample){payrollMonth=sample.day.date.slice(0,7);payrollCastId='cast2';}
    const laborPage=page==='attendance' ? 'attendance' : 'labor';
    go(roleSample?'settings':bottleSample?'bottles':commissionSample?'commission':rotationSample?'rotation':carrySample?'payroll':customerInsightsSample?'customer-insights':alertSample?'operational-alerts':analyticsSample ? 'analytics' : customerNoticeSample ? 'customers' : laborSample ? laborPage : shiftSample ? 'shifts' : helpSample || payrollSample ? 'payroll' : reportSample || reportCloseSample || auditSample ? 'reports' : registerSample ? 'register' : cashSample ? 'cash' : 'floor');
    if (fromOpening) openDialog('open');
    else if(auditSample)openAuditLog();
    else if(roleSample)openRoleMembers();
    else if (bookingSample) {
      openFloorQueue();
      toast('予約と来店待ちのサンプルを読み込みました。');
    } else {
      dialog.close();
      toast(bottleSample?'ボトルキープのサンプルを読み込みました。':rotationSample?'付け回しのサンプルを読み込みました。A-01ではお客様側・キャスト側のNG対象が候補から除外されます。':carrySample?'前月の返金と給与繰越調整のサンプルを読み込みました。':customerInsightsSample?'顧客分析・ランクのサンプルを読み込みました。':helpSample?'ヘルプ接客30分の承認待ちサンプルを読み込みました。':alertSample?'営業確認のサンプルを読み込みました。':analyticsSample ? '滞在・指名分析のサンプルを読み込みました。' : customerNoticeSample ? '顧客のお知らせのサンプルを読み込みました。' : laborSample ? '役職別の勤怠と人件費のサンプルを読み込みました。' : shiftSample ? '確定シフトと勤務希望のサンプルを読み込みました。' : dutySample ? 'A-01の注文では、勤務中の美月を担当に選べます。' : payrollSample ? '給与と日払いのサンプルを読み込みました。' : billingSample ? 'A-01は約30秒後に自動延長。A-02の自動延長はオフです。'
        : commissionSample ? '歩合のサンプルを読み込みました。'
        : reportSample ? '期間集計のサンプルを読み込みました。'
        : attentionSample ? '30卓の営業サンプルを読み込みました。'
        : reportCloseSample ? '日報とレジ締めのサンプルを読み込みました。'
        : visitSample ? '来店・注文・会計・退店のサンプルを読み込みました。' : registerSample ? 'レジ締めのサンプルを読み込みました。' : cashSample ? '入出金と日報のサンプルを読み込みました。' : '営業中のサンプルを読み込みました。');
    }
    return;
  }
  if(action==='order-draft-confirm'&&modal?.type==='order'){
    if(modal.orderDraftOperationId||committing)return;
    modal.orderDraftNeedsReview=false;modal.orderDraftAdjusted=false;modal.orderDraftRestored=false;persistOrderDraft();return;
  }
  if(action==='order-draft-discard'&&modal?.type==='order'){
    if(committing||!window.confirm(modal.orderDraftOperationId?'送信した注文の結果を伝票と同期状況で確認してください。下書きの控えを破棄しますか？':'この未確定の注文下書きを破棄しますか？'))return;
    const active=modal;void finishOrderDraft(active).then(ok=>{
      if(modal!==active||!dialog.open)return;
      if(!ok){delete active.orderDraftFinished;showError('保護された下書きの破棄を確認できませんでした。画面を開き直してください。');return;}
      delete active.orderDraftFinished;delete active.orderDraftOperationId;delete active.orderDraftNeedsReview;delete active.orderDraftRestored;delete active.orderDraftAdjusted;delete active.orderDraftAttempt;delete active.orderDraftEnqueued;delete active.orderDraftIntentSaved;
      active.orderDraftHadContent=false;active.orderDraftId=crypto.randomUUID();active.orderItems=[];active.product='';active.orderDraftRaw=null;delete active.editingOrderIndex;
      refreshOrderSelection();showOrderView('catalog');render({preserveFocus:true});
    });return;
  }
  if (action==='category') {
    if (modal?.type !== 'order') return;
    if(id!==''&&id!=='よく使う'&&!getOrderCategories(state).includes(id))return;
    modal.category=id;
    modal.restoreOrderFavorites=false;
    modal.orderProductLimit=orderCatalogPageSize;
    refreshOrderCatalog();
    return;
  }
  if(orderWorkspaceActions.includes(action)&&modal?.type==='order'){
    if(action==='order-review'){
      if(modal.orderView==='review')showOrderView(modal.orderViewBeforeReview??'catalog');
      else{modal.orderViewBeforeReview=modal.orderView;showOrderView('review');}
    }else if(action==='order-catalog')showOrderView('catalog');
    else if(action==='order-editor'&&modal.product)showOrderView('editor');
    else if(action==='order-more-products'){
      if(committing||modal.orderDraftOperationId)return;
      const limit=modal.orderProductLimit??orderCatalogPageSize;
      modal.orderProductLimit=limit+orderCatalogPageSize;
      reviseProduct();
      const added=[...dialog.querySelectorAll('#order-products .product')].slice(limit).find(item=>!item.disabled);
      (added??dialog.querySelector('#menu-search'))?.focus();
    }else if(action==='order-quantity'&&!committing&&!modal.orderDraftOperationId){
      const quantity=dialog.querySelector('#order-selection [name=quantity]');
      if(!quantity||!['-1','1'].includes(id))return;
      const current=quantity.valueAsNumber;
      quantity.value=String(Number.isInteger(current)?Math.min(100,Math.max(1,current+Number(id))):1);
      updateOrderServicePreview();
      persistOrderDraft();
    }
    return;
  }
  if (action==='product') {
    if (modal?.type !== 'order') return;
    if (modal.product===id) {showOrderView('editor');return;}
    if(!confirmOrderSelectionChange())return;
    modal.product=id;
    delete modal.editingOrderIndex;
    refreshOrderSelection();
    showOrderView('editor');
    return;
  }
  if (['order-line-edit','order-line-remove','order-line-stage','order-line-reset'].includes(action) && modal?.type === 'order') {
    if(committing||modal.orderDraftOperationId)return;
    const index = Number(id);
    if (action === 'order-line-edit') {
      if (!modal.orderItems[index]) return;
      if(!confirmOrderSelectionChange())return;
      modal.editingOrderIndex = index;
      modal.product = modal.orderItems[index].menuId;
      refreshOrderSelection();
      showOrderView('editor');
      return;
    }
    if (action === 'order-line-remove') {
      if (!modal.orderItems[index]) return;
      modal.orderItems.splice(index,1);
      if (modal.editingOrderIndex !== undefined && modal.editingOrderIndex !== index) {
        if (modal.editingOrderIndex > index) modal.editingOrderIndex--;
        dialog.querySelector('#order-cart').innerHTML = renderOrderCart();
        updateOrderServicePreview();persistOrderDraft();
        return;
      }
      if (modal.editingOrderIndex === undefined) {
        dialog.querySelector('#order-cart').innerHTML = renderOrderCart();
        updateOrderServicePreview();persistOrderDraft();
        return;
      }
    }
    if (action === 'order-line-stage') {
      const line = currentOrderLine(dialog.querySelector('#dialog-form'));
      if (modal.editingOrderIndex !== undefined) modal.orderItems[modal.editingOrderIndex] = line;
      else {
        if (modal.orderItems.length >= 100) throw new Error('一度に登録できる明細は100件までです。');
        modal.orderItems.push(line);
      }
    }
    delete modal.editingOrderIndex;
    modal.product = '';
    refreshOrderSelection();
    showOrderView('catalog');
    return;
  }
  if(action==='checkout-return'&&modal?.checkoutReturn){
    void openSettlement(modal.ticketId,modal.checkoutReturn.method);return;
  }
  if(action==='checkout-cash-exact'&&modal?.type==='settle'){
    const panel=dialog.querySelector('#cash-tender');
    if(!panel||panel.hidden)return;
    const input=panel.querySelector('[name=cashReceived]');
    const amount=Number(panel.dataset.cashAmount);
    if(Number.isSafeInteger(amount)&&amount>0&&amount<=cashEntryMaximum)input.value=String(amount);
    updatePaymentNote();return;
  }
  if(action==='checkout-method'&&modal?.type==='settle'&&!modal.splitPayments&&!modal.individualCheckout&&Object.hasOwn(tenderMethods,id)){
    const row=dialog.querySelector('.np-checkout-one-payment');
    if(!row||row.querySelector('[name=paymentMethod]').value===id)return;
    const payment={method:id,amount:quote(state,modal.ticketId).remaining,...modal.methodTerms?.[id]};
    modal.payments=[payment];
    row.outerHTML=renderPayment(payment,0,true);
    updatePaymentNote();return;
  }
  if(['checkout-split-methods','checkout-simple','payment-equal-split','individual-custom','individual-clear'].includes(action)
    &&modal?.type==='settle'&&!openTerminalPlan(state,modal.ticketId)){
    const ticket=state.tickets.find(row=>row.id===modal.ticketId&&row.status==='open');
    if(!ticket)return;
    const due=quote(state,ticket.id).remaining;
    if(due<=0)return;
    modal.payments=currentPayments();
    modal.cashReceived=dialog.querySelector('[name=cashReceived]')?.value;
    if(action==='checkout-split-methods'){
      const method=modal.payments[0]?.method==='cash'?'card':'cash';
      modal.splitPayments=true;
      modal.payments.push({method,amount:0});
    }else if(action==='checkout-simple'||action==='individual-clear'){
      modal.splitPayments=false;
      delete modal.individualCheckout;
      delete modal.cashReceived;
      modal.payments=[{method:action==='individual-clear'?'cash':modal.payments[0]?.method??'cash',amount:due}];
    }else{
      if(ticket.guests<2||ticket.guests>individualCheckoutLimit)return;
      modal.splitPayments=true;
      if(action==='individual-custom'&&modal.individualCheckout)modal.individualCheckout={mode:'custom',shares:readIndividualShares(dialog,modal.individualCheckout)};
      else{
        const shares=individualEqualShares(due,ticket.guests);
        modal.individualCheckout={mode:action==='individual-custom'?'custom':'equal',shares};
        modal.payments=shares.map((amount,personIndex)=>({method:'cash',amount,personIndex})).filter(row=>row.amount>0);
        delete modal.cashReceived;
      }
    }
    paintDialog();
    dialog.querySelector(modal.individualCheckout?.mode==='custom'?'[name=individualShare]'
      :modal.splitPayments?'[name=paymentAmount]':'[data-action=checkout-method][aria-pressed=true]')?.focus();
    return;
  }
  if (['add-payment','remove-payment'].includes(action)&&modal?.type==='settle'&&modal.splitPayments&&!openTerminalPlan(state,modal.ticketId)) {
    modal.payments=currentPayments();
    if (action==='add-payment') {
      if (modal.payments.length>=10) {showError('一度に登録できる支払行は10件までです。');return;}
      const due=quote(state,modal.ticketId).remaining;
      const rest=due-modal.payments.reduce((sum,entry)=>sum+entry.amount,0);
      const method=Object.keys(tenderMethods).find(key=>!modal.payments.some(entry=>entry.method===key)) ?? 'cash';
      if(modal.individualCheckout){
        const shares=readIndividualShares(dialog,modal.individualCheckout),personIndex=shares.findIndex((share,index)=>Number.isSafeInteger(share)&&share>modal.payments.filter(row=>row.personIndex===index).reduce((sum,row)=>sum+row.amount,0));
        const assigned=personIndex>=0?modal.payments.filter(row=>row.personIndex===personIndex).reduce((sum,row)=>sum+row.amount,0):0;
        modal.payments.push({method,amount:Math.max(0,personIndex>=0?Math.min(rest,shares[personIndex]-assigned):0),...(personIndex>=0&&{personIndex})});
      }else modal.payments.push({method,amount:Math.max(0,rest)});
    } else if(modal.payments.length>1&&Number.isInteger(Number(id))&&Number(id)>=0&&Number(id)<modal.payments.length)modal.payments.splice(Number(id),1);
    dialog.querySelector('#payment-rows').innerHTML=modal.payments.map((entry,index)=>renderPayment(entry,index)).join('');
    updatePaymentNote();
    if (action==='add-payment') dialog.querySelector('.payment-row:last-child [name=paymentAmount]')?.focus();
    return;
  }
  if (action === 'edit-deposit' && modal?.type === 'deposit') {
    openDialog(action,{ticketId:modal.ticketId,depositId:id});
    return;
  }
  if (action==='cancel-deposit') {
    const ticketId=modal.ticketId;
    const entry=state.tickets.find(item=>item.id===ticketId).deposits.find(item=>item.id===id);
    modal={...modal,type:'cancel-deposit',ticketId,depositId:id};
    present('前受金を取り消す',`<p class="form-copy">${escape(entry.brandName || tenderMethods[entry.method])}で記録した受取額 ${yen(depositGrossAmount(entry))} を取り消します。</p>`,'前受金を取り消す');
    return;
  }
  modalFromAction(target);
}

async function downloadPayrollZip({records,storeName,start,end,control,periodReference = false}) {
  const active = modal;
  if (active.zipInProgress) return;
  active.zipInProgress = true;
  const source = active.result;
  const label = control.innerHTML;
  const title = periodReference ? '給与期間参考明細' : '支給明細';
  control.disabled = true;
  control.textContent = 'PDFを作成中…';
  try {
    const {createPayrollZip,createPayrollRangeZip} = await import('./payroll-pdf.mjs');
    const archive = await (periodReference ? createPayrollRangeZip : createPayrollZip)(records,storeName);
    if (modal === active && active.result === source && dialog.open && currentRole() === 'admin') {
      downloadFile(`NP-POS_${title}_${start}${start === end ? '' : `_${end}`}.zip`,archive);
      toast('個別PDFのZIPを保存しました。');
    }
  } catch (error) {
    if (modal === active && active.result === source && dialog.open) showError(error.message);
  } finally {
    active.zipInProgress = false;
    control.disabled = false;
    control.innerHTML = label;
  }
}

function floorQueueApi(active){
 return {escape,button,tableName,query:active.queueSearch,history:active.queueHistory,demo:!cloudState.store&&!demoPractice};
}
function refreshFloorQueueResults(active){
 const results=dialog.querySelector('[data-booking-results]');
 if (modal===active&&results) results.innerHTML=renderFloorQueueResults(state,active.queueDate,floorQueueApi(active));
}
function selectFloorQueueDate(date){
 if(modal?.type!=='floor-queue'||!isReportDate(date)||date===modal.queueDate)return;
 const focus=document.activeElement;
 modal.queueDate=date;
 modal.queueHistory=null;
 paintDialog();
 if(focus?.name==='floorQueueDate')dialog.querySelector('[name=floorQueueDate]')?.focus({preventScroll:true});
 else dialog.querySelector('[data-action="floor-queue-today"]')?.focus({preventScroll:true});
 void loadFloorBookingHistory(modal);
}
function updateFloorQueueSearch(event){
 if(modal?.type!=='floor-queue'||event.target.name!=='floorQueueSearch'||event.isComposing)return;
 const query=event.target.value;
 if(query===modal.queueSearch)return;
 modal.queueSearch=query;
 refreshFloorQueueResults(modal);
}
function openFloorQueue(date=operationBusinessDate(state),query=''){
 if(!permittedAction('floor-queue'))return;
 openDialog('floor-queue',{queueDate:date,queueSearch:query});
 void loadFloorBookingHistory(modal);
}
async function loadFloorBookingHistory(active,more=false){
 if(active?.type!=='floor-queue'||modal!==active||!cloudState.liveScope?.omittedFields?.includes('floorBookings.history')
   ||currentProfileId()||!permittedAction('floor-queue')||active.queueHistory?.loading)return;
 const date=active.queueDate,revision=cloudState.revision,previous=more?active.queueHistory:null;
 if(more&&previous?.nextAfter==null)return;
 const history={records:previous?.records??[],nextAfter:previous?.nextAfter??null,loading:true};
 active.queueHistory=history;
 refreshFloorQueueResults(active);
 try{const result=await cloud.readBookingHistory({revision,date,after:history.nextAfter});
  if(modal!==active||active.queueHistory!==history||!dialog.open||active.queueDate!==date||cloudState.revision!==revision)return;
  history.records=[...history.records,...result.records];history.nextAfter=result.nextAfter;
 }catch(error){history.error=error.message;}
 finally{
  history.loading=false;
  if(modal===active&&active.queueHistory===history&&dialog.open)refreshFloorQueueResults(active);
 }
}
async function commitFloorBooking(command,message) {
  let date=modal?.queueDate??operationBusinessDate(state);
  const query=command.type==='saveFloorBooking'&&!command.bookingId?'':modal?.queueSearch;
  const next=await commit(command,message);
  if (next && command.type==='saveFloorBooking') {
    const saved=command.bookingId?getFloorBooking(next,command.bookingId):next.floorBookings?.at(-1);
    date=saved?.date??date;
  }
  if (next && !dialog.open) openFloorQueue(date,query);
}

async function exportSettlementFacts(range) {
  if(!permittedAction('settlement-facts-export'))return;
  const active=modal,storeId=cloudState.store?.id;
  const confirm=dialog.querySelector('#submit-dialog');
  if(confirm)confirm.disabled=true;
  try{
    const facts=storeId?await cloud.settlementFacts(range):buildSettlementFacts(state,{...range,role:currentRole()});
    if(modal!==active||!dialog.open||cloudState.store?.id!==storeId||!permittedAction('settlement-facts-export'))return;
    downloadFile(`np-pos-settlement-facts-${facts.period.start}_${facts.period.end}.json`,JSON.stringify(facts,null,2),'application/json');
    dialog.close();toast(`確定実績 ${facts.totals.ticketCount}件を出力しました。`);
  }catch(error){if(modal===active&&dialog.open)showError(error.message);}
  finally{if(confirm?.isConnected)confirm.disabled=false;}
}

async function commitCommissionCampaign(command,message) {
  const next=await commit(command,message);
  if(next&&!dialog.open&&permittedAction('commission-campaigns'))openDialog('commission-campaigns');
}

function submitDialog(form) {
  if (isDeviceLocked() || !modal) return;
  const data = new FormData(form);
  const value = (key) => data.get(key);
  const numeric = (key) => Number(value(key));
  const id = modal.ticketId;
  if(modal.type==='menu-sold-out-change'){if(permittedAction(modal.type))commit({type:'setMenuSoldOut',menuId:modal.menuId,soldOut:modal.soldOut,reason:value('reason')},'本日の販売設定を変更しました。');return;}
  if(modal.type.startsWith('procurement')) {
    if(!permittedAction(modal.type))return;
    const command=readProcurementForm(state,modal,data);
    if(command)commit(command,'発注・入庫情報を保存しました。');
    return;
  }
  switch(modal.type) {
    case 'audit-log': {
      if(!activeAudit(modal)||!modal.filters)return;
      const date=value('auditDate')||modal.today;
      if(!isReportDate(date)||date>businessDate(Date.now(),0))throw new Error('操作日を確認してください。');
      openAuditLog({filters:{date,actorQuery:(value('auditActor')??'').trim().slice(0,auditQueryLimit),
        actionQuery:(value('auditAction')??'').trim().slice(0,auditQueryLimit)}});
      break;
    }
    case 'commission-campaign-add':
      if(permittedAction(modal.type)) void commitCommissionCampaign({type:'addCommissionCampaign',rule:{
        name:value('campaignName'),menuId:value('campaignMenuId'),castId:value('campaignCastId')||null,
        startDate:value('campaignStart'),endDate:value('campaignEnd'),fixed:numeric('campaignFixed'),rate:numeric('campaignRate'),points:numeric('campaignPoints'),
      }},'期間別歩合を登録しました。');
      break;
    case 'commission-campaign-cancel':
      if(permittedAction(modal.type))void commitCommissionCampaign({type:'cancelCommissionCampaign',ruleId:modal.ruleId,reason:value('campaignReason')},'期間別歩合を取り消しました。');
      break;
    case 'customer-rank-settings':
      if(permittedAction(modal.type))void commit(readCustomerRankSettings(data),'顧客ランク基準を保存しました。');break;
    case 'alert-thresholds':
      if(permittedAction(modal.type))void commit(readAlertThresholds(data),'営業確認基準を保存しました。');break;
    case 'refund-approval-enable':
      void commit({type:'enableRefundApproval',reason:value('reason')},'二者承認を有効にしました。');break;
    case 'refund-approval-disable':
      void commit({type:'requestRefundApproval',refundAction:{type:'disableRefundApproval',reason:value('reason')}},'無効化を申請しました。');break;
    case 'refund-approval-review':
      void commit({type:'reviewRefundApproval',approvalId:modal.approvalId,decision:modal.decision,reason:value('reason')},'承認依頼の審査を記録しました。');break;
    case 'refund-approval-execute':
      void commit({type:'executeRefundApproval',approvalId:modal.approvalId,reason:value('reason'),confirmExternal:data.has('confirmExternal')},'承認済みの操作を記録しました。');break;
    case 'coupon-new':
      if(permittedAction(modal.type))void commit({type:'issueCoupon',code:String(value('couponCode')),label:String(value('couponLabel')),amount:numeric('couponAmount'),validFrom:String(value('couponFrom')),validThrough:String(value('couponThrough')),reason:String(value('reason'))},'クーポンを発行しました。');break;
    case 'coupon-apply':
      if(permittedAction(modal.type))void commit({type:'applyCoupon',ticketId:id,code:String(value('couponCode')),reason:String(value('reason'))},'クーポンを適用しました。');break;
    case 'coupon-revoke':case 'coupon-remove':
      if(permittedAction(modal.type))void commit({type:modal.type==='coupon-revoke'?'revokeCoupon':'removeCoupon',couponId:modal.couponId,...(id&&{ticketId:id}),reason:String(value('reason'))},modal.type==='coupon-revoke'?'クーポンを無効化しました。':'クーポンを解除しました。');break;
    case 'profit-inputs':
      if(permittedAction(modal.type))void commit(readProfitInputs(modal.month,data),'月次費用を保存しました。');
      break;
    case 'settlement-facts-export':
      void exportSettlementFacts({start:String(value('factsStart')),end:String(value('factsEnd'))});
      break;
    case 'floor-booking-editor': {
      const action=modal.bookingId?'floor-booking-edit':modal.kind==='reservation'?'floor-booking-new':'floor-wait-new';
      if (!permittedAction(action)) break;
      const isReservation=modal.kind==='reservation';
      const existing=modal.bookingId?getFloorBooking(state,modal.bookingId):null;
      void commitFloorBooking({type:'saveFloorBooking',kind:modal.kind,...(modal.bookingId&&{bookingId:modal.bookingId}),
        alias:value('bookingAlias'),guests:numeric('bookingGuests'),visitType:value('bookingVisitType'),note:value('bookingNote')??'',
        tableIds:isReservation?data.getAll('bookingTableIds'):[],
        ...(isReservation&&{startAt:existing?.status==='waiting'?existing.startAt:parseTokyoDateTime(value('bookingStart')),
          endAt:existing?.status==='waiting'?existing.endAt:parseTokyoDateTime(value('bookingEnd'))})},
      '予約・待機を保存しました。');
      break;
    }
    case 'floor-booking-arrive':
      if (permittedAction('floor-booking-arrive')) void commitFloorBooking({type:'markFloorBookingArrival',bookingId:modal.bookingId},'予約来店を受付しました。');
      break;
    case 'floor-booking-close':
      if (permittedAction('floor-booking-close')) void commitFloorBooking({type:'closeFloorBooking',bookingId:modal.bookingId,
        status:value('bookingStatus'),reason:value('bookingReason')},'予約・待機を終了しました。');
      break;
    case 'rotation-ticket':
      if (permittedAction('rotation-change')) void commitCastRotation({ticketId:id,mode:'enqueue',castId:value('rotationCastId'),
        assignmentKind:value('rotationAssignmentKind')??'main'});
      break;
    case 'rotation-transfer':
      if (permittedAction('rotation-transfer')) void commitCastRotation({ticketId:id,mode:'start',assignmentId:modal.rotationAssignmentId,sourceId:modal.rotationSourceId});
      break;
    case 'rotation-edit':
      if (permittedAction('rotation-edit')) void commitCastRotation({ticketId:id,mode:'correct',assignmentId:modal.rotationAssignmentId,
        castId:value('rotationCastId'),assignmentKind:value('rotationAssignmentKind')});
      break;
    case 'rotation-remove':
      if (permittedAction('rotation-remove')) void commitCastRotation({ticketId:id,mode:'remove',assignmentId:modal.rotationAssignmentId});
      break;
    case 'device-lock-settings':
      if (permittedAction('device-lock-settings')) void saveDeviceLockSettings(form);
      break;
    case 'cast-clock-in':
      commit({type:'castClockIn'},'出勤を記録しました。');
      break;
    case 'cast-clock-out':
      commit({type:'castClockOut',breakMinutes:numeric('castBreakMinutes')},'退勤を記録しました。');
      break;
    case 'cast-request-shift': {
      const {date,startMinute,endMinute,note} = readShiftForm(data);
      commit({type:'castRequestShift',date,startMinute,endMinute,note},'勤務希望を送信しました。');
      break;
    }
    case 'cast-request-pay':
      commit({type:'castRequestDailyPay',month:modal.month,amount:numeric('dailyPayAmount'),reason:value('reason')},'日払いの申請を送信しました。');
      break;
    case 'attendance-review':
      commit({type:'reviewCastAttendance',attendanceId:modal.attendanceId,decision:value('attendanceDecision'),reason:value('reason')},'勤怠の確認結果を保存しました。');
      break;
    case 'attendance-editor':
      commit({type:'saveManagedAttendance',attendanceId:modal.attendanceId,...readManagedAttendance(data)},'勤怠を保存しました。');
      break;
    case 'attendance-batch':
      if (!permittedAction('attendance-batch')) break;
      if (!modal.batchRows) {
        const date = value('batchDate');
        if (!isLaborDate(date) || date > operationBusinessDate(state)) throw new Error('勤怠を記録する営業日を確認してください。');
        modal.batchDate = date;
        modal.batchRows = getAttendanceBatchRows(state,date);
        paintDialog();
        dialog.querySelector('[name=attendanceRow]')?.focus();
      } else commit(readAttendanceBatch(data,modal.batchDate,modal.batchRows),'選択した勤怠を保存しました。');
      break;
    case 'attendance-staff-editor':
      commit({type:'saveStaffAttendance',attendanceId:modal.staffAttendanceId,personId:value('staffAttendancePerson'),
        date:value('staffAttendanceDate'),clockInAt:readAttendanceTime(value('staffClockIn')),clockOutAt:readAttendanceTime(value('staffClockOut')),
        breakMinutes:numeric('staffBreak'),reason:value('staffAttendanceReason')},'勤務を保存しました。');
      break;
    case 'attendance-staff-void':
      commit({type:'voidStaffAttendance',attendanceId:modal.staffAttendanceId,reason:value('reason')},'勤務を取り消しました。');
      break;
    case 'labor-person': {
      const [role,profileId] = String(value('staffRole')).split('/');
      commit({type:'saveStaffPerson',personId:modal.staffPersonId,name:value('staffName'),role,profileId,enabled:data.has('staffEnabled')},
        '勤務者を保存しました。');
      break;
    }
    case 'labor-rate':
      commit({type:'saveStaffRate',personId:modal.staffPersonId,effectiveDate:value('staffRateDate'),hourlyRate:numeric('staffHourlyRate')},
        '時給を保存しました。');
      break;
    case 'staff-payroll-own-clock-in':
      commit({type:'staffClockIn'},'出勤を記録しました。');
      break;
    case 'staff-payroll-own-clock-out':
      commit({type:'staffClockOut'},'退勤を記録しました。');
      break;
    case 'staff-payroll-draft': {
      const {person,month} = modal.staffPayrollSelection;
      commit({type:'saveStaffPayrollDraft',personId:person.id,month,allowances:readStaffPayrollAdjustments(data,'allowance'),
        deductions:readStaffPayrollAdjustments(data,'deduction')},'従業員給与の下書きを保存しました。');
      break;
    }
    case 'staff-payroll-finalize': {
      const {personId,month,net:expectedNet} = modal.staffPayrollPreview;
      commit({type:'finalizeStaffPayroll',personId,month,expectedNet},'従業員給与を確定し、支給明細を保存しました。');
      break;
    }
    case 'staff-payroll-templates': {
      const {person} = modal.staffPayrollSelection;
      commit({type:'assignStaffPayrollTemplate',personId:person.id,templateId:value('staffPayrollTemplate') || null},
        '従業員の計算テンプレートを更新しました。');
      break;
    }
    case 'staff-payroll-range': {
      const {person} = modal.staffPayrollSelection;
      const range = {personId:person.id,start:value('staffPayrollStart'),end:value('staffPayrollEnd')};
      const result = previewStaffPayrollRange(state,range);
      Object.assign(modal,{range,result});
      paintDialog();
      break;
    }
    case 'staff-payroll-managed-batch': {
      const selection = managedStaffPayroll();
      const start = value('staffPayrollStart'), end = value('staffPayrollEnd'), personId = value('staffPayrollPerson');
      if (!isPayrollMonth(start) || !isPayrollMonth(end) || start > end) throw new Error('出力する期間を確認してください。');
      const records = selection.model?.records.filter((row) => row.month >= start && row.month <= end && (!personId || row.personId === personId)) ?? [];
      if (!records.length) throw new Error('指定した期間に確定済みの支給明細がありません。');
      if (records.length > 60) throw new Error('一度に60件まで出力できます。期間や勤務者を絞り込んでください。');
      void outputStaffPayrollReport('batch',records,selection);
      break;
    }
    case 'staff-payroll-rate': {
      const {person} = modal.staffPayrollSelection;
      const details = person.kind === 'cast' ? {type:'savePayrollRate',castId:person.id} : {type:'saveStaffRate',personId:person.id};
      commit({...details,effectiveDate:value('staffRateDate'),hourlyRate:numeric('staffHourlyRate')},'時給を保存しました。');
      break;
    }
    case 'payroll-employee':
      commit({type:'saveEmployeeProfile',castId:modal.selection.castId,profile:payrollUI.readEmployeeProfile(data)},'従業員台帳を保存しました。');
      break;
    case 'payroll-attendance-items':
      commit({type:'saveAttendanceItems',items:payrollUI.readAttendanceItems(data)},'勤怠項目を保存しました。');
      break;
    case 'set-schedule':
      commit({type:'saveInitialSetSchedule',rules:readInitialSetSchedule(data),seatPricing:readSeatPricing(data)},'セット料金設定を保存しました。');
      break;
    case 'shift-approve': {
      const request=modal.shiftRequest;
      const current=state.shifts?.find(row=>row.id===request.id);
      if (!permittedAction('shift-approve') || current?.status!=='requested' || JSON.stringify(current)!==JSON.stringify(request))
        throw new Error('勤務希望が更新されました。画面から開き直してください。');
      const {id:shiftId,castId,date,startMinute,endMinute,note}=request;
      commit({type:'saveShift',shiftId,castId,date,startMinute,endMinute,note,status:'confirmed'},'勤務希望を承認しました。');
      break;
    }
    case 'shift-batch': {
      if (!permittedAction('shift-batch')) break;
      const command=readShiftBatch(data);
      commit(command,'シフトをまとめて登録しました。',()=>{shiftDate=command.date;shiftRequestsOnly=false;shiftListPage=0;});
      break;
    }
    case 'shift-editor': {
      const fields = readShiftForm(data);
      commit({type:'saveShift',shiftId:modal.shiftId,...fields},'シフトを保存しました。',() => {shiftDate = fields.date;shiftListPage=0;});
      break;
    }
    case 'shift-remove':
      commit({type:'removeShift',shiftId:modal.shiftId},'シフトを削除しました。');
      break;
    case 'payroll-carry-setting':
      if(permittedAction(modal.type))void commit({type:'savePayrollCarrySetting',enabled:data.has('carryEnabled'),reason:String(value('reason')??'')},'繰越設定を保存しました。');break;
    case 'payroll-settings':
      commit({type:'savePayrollSettings',settings:{pointRate:numeric('payrollPointRate'),commissionRounding:value('payrollRounding'),
        commissionUnit:numeric('payrollUnit'),dailyPayLimitBps:Math.round(numeric('dailyPayLimit') * 100),
        statementRules:payrollUI.readPayrollTemplateRows(form),statementLayout:payrollUI.readPayrollStatementLayout(data)}},'給与設定を保存しました。');
      break;
    case 'payroll-variables':
      commit({type:'savePayrollVariables',castId:modal.selection.castId || null,variables:payrollUI.readPayrollVariables(form)},
        '給与の個人別変数を保存しました。');
      break;
    case 'payroll-templates':
      commit({type:'assignPayrollTemplate',castId:modal.selection.castId,templateId:value('payrollTemplateId') || null},'給与の計算テンプレートを割り当てました。');
      break;
    case 'payroll-template-editor':
      commit({type:'savePayrollTemplate',templateId:modal.templateId,name:value('payrollTemplateName'),
        columns:numeric('payrollTemplateColumns'),isDefault:data.has('payrollTemplateDefault'),
        rules:payrollUI.readPayrollTemplateRows(form),statementLayout:payrollUI.readPayrollStatementLayout(data)},'給与の計算テンプレートを保存しました。');
      break;
    case 'payroll-range': {
      const range = payrollUI.readPayrollRange(data);
      const result = previewPayrollRange(state,range);
      Object.assign(modal,{range,result});
      paintDialog();
      dialog.querySelector('#submit-dialog')?.focus();
      break;
    }
    case 'payroll-batch': {
      const start = value('batchStart');
      const end = value('batchEnd');
      const castId = value('batchCast');
      if (!isPayrollMonth(start) || !isPayrollMonth(end) || start > end) throw new Error('出力する期間を確認してください。');
      const records = (state.payroll?.records ?? []).filter((row)=>row.status === 'final'
        && row.month >= start && row.month <= end && (!castId || row.castId === castId))
        .sort((a,b)=>a.month.localeCompare(b.month) || a.snapshot.castName.localeCompare(b.snapshot.castName,'ja'));
      if (!records.length) throw new Error('この期間の確定明細はありません。');
      const api = {escape,yen,storeName:cloudState.store?.name ?? '銀座店'};
      if (value('batchOutput') === 'zip') {
        const control = form.querySelector('#submit-dialog');
        if (!control.disabled) void downloadPayrollZip({records,storeName:api.storeName,start,end,control});
      } else printWorkspace(records.map((record)=>`<section class="payroll-print-page">${payrollUI.renderPayrollPrint(record,api)}</section>`).join(''));
      break;
    }
    case 'payroll-template-remove':
      commit({type:'removePayrollTemplate',templateId:modal.templateId},'給与の計算テンプレートを削除しました。');
      break;
    case 'payroll-help-rate':
      commit({type:'saveHelpRate',effectiveDate:value('helpRateDate'),hourlyRate:numeric('helpHourlyRate'),reason:value('reason')},'ヘルプ時給の版を登録しました。');break;
    case 'payroll-help-review':
      commit({type:'reviewHelpInterval',assignmentId:modal.assignmentId,expectedRevision:modal.expectedRevision,decision:value('helpDecision'),rateId:value('helpDecision')==='approve'?value('helpRateId'):null,reason:value('reason')},'ヘルプ手当の審査を保存しました。');break;
    case 'scope-cast-payroll-template':
      commit({type:'assignPayrollTemplate',castId:modal.selection.castId,templateId:value('payrollTemplateId')||null},'給与の計算テンプレートを割り当てました。');
      break;
    case 'payroll-rate':
      commit({type:'savePayrollRate',castId:modal.selection.castId,effectiveDate:value('payrollRateDate'),hourlyRate:numeric('payrollHourlyRate')},'時給を保存しました。');
      break;
    case 'payroll-draft':
      commit({type:'savePayrollDraft',...payrollUI.readPayrollDraft(form,modal.selection)},'給与の下書きを保存しました。');
      break;
    case 'payroll-finalize':
      if(cloudState.liveScope&&modal.expectedPayrollRevision!==cloudState.revision)throw new Error('営業データが更新されました。最新の給与試算を確認してください。');
      commit({type:'finalizePayroll',...modal.selection,expectedNet:modal.expectedNet,...(cloudState.liveScope&&{expectedPayrollRevision:modal.expectedPayrollRevision})},'給与を確定しました。');
      break;
    case 'payroll-request-pay':
      commit({type:'requestDailyPay',...modal.selection,amount:numeric('dailyPayAmount'),reason:value('reason')},'日払い申請を保存しました。');
      break;
    case 'payroll-review-pay':
      commit({type:'reviewDailyPay',dailyPayId:modal.dailyPayId,decision:value('dailyPayDecision'),reason:value('reason')},'日払い申請の審査結果を保存しました。');
      break;
    case 'payroll-pay': {
      const source = value('dailyPayMethod');
      const dailyPayId = modal.dailyPayId;
      const vault = source.startsWith('cash-account-');
      commit({type:'payDailyPay',dailyPayId,method:vault ? 'vault' : source,...(vault && {vaultId:source})},'日払いの支給を記録しました。',
        data.has('printDailyPayReceipt') ? (next) => {
          const paid = getPayrollDailyPays(next).find(({id}) => id === dailyPayId);
          if (paid?.status === 'paid') printDailyPayReceipt(next,paid);
        } : undefined);
      break;
    }
    case 'cloud-migration':
      void migrateBrowserData();
      break;
    case 'demo-backup':
      void restoreDemoBackup(modal);
      break;
    case 'layout-transfer': {
      if (!modal.configuration) return;
      const message = modal.configuration.settings ? '店舗設定と卓レイアウトを読み込みました。' : '卓レイアウトを読み込みました。';
      commit({ type: 'importStoreConfiguration', configuration: modal.configuration }, message, (next) => {
        setFloorView('plan', getLayoutAreas(next)[0] ?? null);
        area = null; filter = 'all'; showHiddenStock = false; mobileDetails = false; syncFloorSelection();
      });
      break;
    }
    case 'store-settings': {
      if (!commitStoreSettingsEditor(dialog, modal.editor)) return;
      const removeStockIds = [...(modal.editor.removeStockIds ?? [])];
      const removeMenuIds = [...(modal.editor.removeMenuIds ?? [])];
      const removeCastIds = [...(modal.editor.removeCastIds ?? [])];
      const settings = structuredClone(modal.editor.settings);
      const message = modal.editor.directProduct ? '新規商品をメニューに登録しました。' : '店舗設定を保存しました。';
      commit({ type: 'saveStoreSettings', settings, removeStockIds, removeMenuIds, removeCastIds }, message, () => {
        showHiddenStock = false;
      });
      break;
    }
    case 'edit-layout': {
      const layout = modal.layout;
      if (!commitLayoutFields(dialog, layout, escape).ok) return;
      commit({type:'saveLayout',areas:layout.areas,tables:layout.tables},'卓のレイアウトを保存しました。',()=>{
        setFloorView('plan', layout.area);
        filter='all'; mobileDetails=false; syncFloorSelection();
      });
      break;
    }
    case 'review-operational-alert':
      commit({type:'reviewOperationalAlert',alertId:modal.alertId,reason:value('reason')},'確認結果を記録しました。');break;
    case 'open':
      commit({type:'open',date:value('date'),openingCash:numeric('openingCash')},'開店しました。空席から来店を登録できます。');
      break;
    case 'customer-new':
    case 'customer-edit': {
      if(modal.type==='customer-edit'&&cloudState.liveScope&&(!modal.customerProfile||modal.revision!==cloudState.revision))throw new Error('顧客情報を開き直してください。');
      const customer = customerUI.readCustomerForm(form,data);
      commit({type:'saveCustomer',customerId:modal.customerId,customer},'顧客情報を保存しました。');
      break;
    }
    case 'bottle-register':
    case 'bottle-update':
    case 'bottle-correct':
    case 'bottle-discard': {
      if(!permittedAction(modal.type)||!modal.customerId)return;
      if(cloudState.liveScope&&(!modal.customerProfile||modal.revision!==cloudState.revision)){
        showError('最新のキープボトルを開き直してください。');return;
      }
      const kind=modal.type.slice(7);
      const bottleOperation={kind};
      if(kind!=='register')Object.assign(bottleOperation,{slot:modal.bottleSlot,expected:modal.bottleExpected});
      if(kind==='register'||kind==='correct'){
        bottleOperation.bottle={name:value('bottleBrand'),unit:value('bottleMeasure'),expiresAt:value('bottleExpiry'),
          ...(kind==='register'&&{quantity:numeric('bottleRemaining')})};
      }
      if(kind==='update')bottleOperation.quantity=numeric('bottleRemaining');
      if(kind==='correct'||kind==='discard')bottleOperation.reason=value('reason');
      const messages={register:'キープボトルを登録しました。',update:'ボトルの残量を更新しました。',correct:'キープボトルを訂正しました。',discard:'キープボトルを廃棄しました。'};
      const customerId=modal.customerId;
      const returnToCustomer=page!=='bottles'||Boolean(findCustomer(state,customerId)?.npCustomerStub);
      void commit({type:'saveCustomer',customerId,customer:{},bottleOperation},messages[kind]).then(next=>{
        if(!next||dialog.open||!returnToCustomer||!permittedAction('bottle-profile'))return;
        if(cloudState.liveScope)void openScopedCustomerDialog('bottle-profile',customerId);
        else openDialog('bottle-profile',{customerId});
      });
      break;
    }
    case 'ticket-customer':
      if (!hasTicketCustomerChange()) break;
      commit({type:'setTicketCustomer',ticketId:id,customerId:modal.seatCustomerId},
        modal.seatCustomerId ? '伝票に顧客をひもづけました。' : '伝票の顧客のひもづけを解除しました。');
      break;
    case 'ticket-note':
      commit({type:'saveTicketNote',ticketId:id,note:value('ticketNote')},'伝票メモを保存しました。');
      break;
    case 'ticket-checkout-request':
      if(permittedAction(modal.type))void commit({type:'setCheckoutRequest',ticketId:id,requested:modal.requested},
        modal.requested?'会計依頼を記録しました。':'会計依頼を取り消しました。');
      break;
    case 'ticket-end':
      commit({type:'adjustTicketEnd',ticketId:id,minutes:numeric('timeAdjustment'),reason:value('reason')},'終了時刻を更新しました。');
      break;
    case 'ticket-set-time':
      commit({type:'adjustTicketEnd',ticketId:id,startsAt:parseTokyoDateTime(value('startsAt')),endsAt:parseTokyoDateTime(value('endsAt')),
        reason:value('reason')},'セット時間を更新しました。');
      break;
    case 'ticket-guests':
      commit({type:'adjustTicketGuests',ticketId:id,mode:value('guestChangeMode'),count:numeric('guestChangeCount'),reason:value('reason')},
        '利用人数を更新しました。');
      break;
    case 'settled-ticket-customer': {
      const reason = value('customerCorrectionReason')?.trim();
      if (!hasTicketCustomerChange() || !reason) break;
      void commitReceiptCorrection({type:'correctSettledTicketCustomer',ticketId:id,customerId:modal.seatCustomerId,reason},
        '会計済み伝票の顧客を訂正しました。');
      break;
    }
    case 'archive-tender-correct': {
      const record=permittedAction(modal.type)&&archivedTenderView(state,modal.archiveTenderLedger,cloudState.liveScope,cloudState.historyRevision);
      if(!record||cloudState.store&&modal.revision!==cloudState.revision)throw new Error('締め済み伝票が更新されました。履歴を再取得してください。');
      const {difference,changed,payments}=readPaymentCorrection(form,modal.paymentCorrection),reason=value('reason')?.trim();
      if(difference!==0||!changed||!reason)throw new Error('訂正後の支払内訳と理由を確認してください。');
      void commit({type:'correctSettledTicketPayments',ticketId:record.ticket.id,archiveDate:record.date,recordOrdinal:record.ordinal,payments,reason},'締め済み伝票の支払方法を訂正しました。');break;
    }
    case 'settled-ticket-payment': {
      const {difference,changed,payments} = readPaymentCorrection(form,modal.paymentCorrection);
      const reason = value('reason')?.trim();
      if (difference !== 0 || !changed || !reason) break;
      void commitReceiptCorrection({type:'correctSettledTicketPayments',ticketId:id,payments,reason},
        '会計済み伝票の支払方法を訂正しました。');
      break;
    }
    case 'settled-ticket-contents': {
      const {ticket} = findSettledCustomerTicket(state,id);
      const action = readSettledContents(form,modal);
      const {totals} = previewSettledContents(state,ticket,{...action,at:Date.now()});
      if (modal.previewSettledTotal !== totals.total) {
        updateSettledContentsPreview(form);
        throw new Error('金額が更新されました。訂正後の金額を確認してください。');
      }
      void commitReceiptCorrection({type:'correctSettledContents',...action,expectedTotal:totals.total},'注文・値引きを訂正しました。');
      break;
    }
    case 'customer-merge':
      commit({type:'mergeCustomers',sourceId:value('sourceId'),targetId:modal.customerId,reason:value('reason')},'顧客と履歴を統合しました。');
      break;
    case 'customer-link': {
      const ticketId = value('ticketId');
      if (findSettledCustomerTicket(state,ticketId)) openSettledCustomerEditor(ticketId,{seatCustomerId:modal.customerId});
      else commit({type:'linkCustomer',ticketId,customerId:modal.customerId},'来店をひもづけました。');
      break;
    }
    case 'customer-import':
      commit({type:'importCustomers',customers:parseCustomersCsv(value('csv'),state.cast)},'顧客を読み込みました。');
      break;
    case 'seat': {
      const selectedIds=data.getAll('tableIds');
      const tableIds=modal.tableId ? [modal.tableId,...selectedIds] : selectedIds;
      const [customerId,...companionCustomerIds] = currentRoleAllows('customers') ? modal.seatGuestIds ?? [] : [];
      const guests = numeric('guests');
      if (customerId && companionCustomerIds.length >= guests) throw new Error('選択したお客様の人数に合わせて来店人数を変更してください。');
      const arrangedTime = value('arrivedAt');
      const arrivedAt = arrangedTime ? parseTokyoDateTime(arrangedTime) : undefined;
      if (arrangedTime && !Number.isFinite(arrivedAt)) throw new Error('日本時間の来店日時を確認してください。');
      commit({type:'seat',tableIds,guests,customerId,setId:value('setId'),expectedSeatPricing:modal.expectedSeatPricing,...(modal.floorBookingId&&{floorBookingId:modal.floorBookingId}),
        ...(companionCustomerIds.length && {companionCustomerIds}),...(arrangedTime && {arrivedAt})},
        '来店を登録しました。',()=>{revealTable(tableIds[0]); area=null;filter='all';mobileDetails=true;});
      break;
    }
    case 'ticket-split':
    case 'ticket-merge':
    case 'ticket-partial-settle': {
      const mode=modal.type==='ticket-partial-settle'?'partial':modal.type==='ticket-split'?'split':'merge';
      const command=readTicketTransferAction(form,mode,id);
      const preview=previewTicketTransfer(state,command,Date.now(),{...demoActor(),role:currentRole()});
      if(!modal.transferPreview || preview.sourceQuote.total!==modal.transferPreview.sourceQuote.total
        || preview.targetQuote.total!==modal.transferPreview.targetQuote.total) throw new Error('金額が更新されました。確認画面を開き直してください。');
      if(mode==='partial'){
        if(preview.sourceQuote.remaining!==modal.transferPreview.sourceQuote.remaining||preview.targetQuote.remaining!==modal.transferPreview.targetQuote.remaining
          ||preview.source.guests!==modal.transferPreview.source.guests||preview.target.guests!==modal.transferPreview.target.guests
          ||JSON.stringify(preview.paymentPlan)!==JSON.stringify(modal.transferPreview.paymentPlan))throw new Error('人数・未収額・決済内訳が更新されました。画面を開き直してください。');
        if(command.nonCashPayments.length&&!command.externalTenderConfirmed)throw new Error('外部端末で受け取った金額を確認してください。');
        void finalizeSameTableCheckout(command,preview);break;
      }
      commit({...command,expectedSourceTotal:preview.sourceQuote.total,expectedTargetTotal:preview.targetQuote.total},
        mode==='split'?'伝票を分割しました。':'伝票を統合しました。',(next)=>{
        const target=mode==='split'?next.tickets.find(row=>row.splitFrom?.ticketId===id&&row.tableIds.includes(command.targetTableId)&&row.status==='open')
          :next.tickets.find(row=>row.id===command.targetTicketId);
        if(target){revealTable(target.tableIds[0]);area=null;filter='all';mobileDetails=true;}
      });
      break;
    }
    case 'move': {
      const tableIds=data.getAll('tableIds');
      commit({type:'move',ticketId:id,tableIds},'使用卓を変更しました。',()=>{if (!tableIds.includes(selected)) revealTable(tableIds[0]); area=null;filter='all';});
      break;
    }
    case 'order': {
      if(modal.orderDraftOperationId)throw new Error('送信した注文の結果を確認してから下書きを破棄してください。');
      if(modal.orderDraftNeedsReview)throw new Error('復元した注文内容を確認してから確定してください。');
      persistOrderDraft();
      let items;
      try{items=orderItemsFromForm(form);}
      catch(error){if(modal.product)showOrderView('editor');throw error;}
      if (!items.length || items.length > 100) throw new Error('1〜100件の明細を注文リストに追加してください。');
      commit({type:'order',ticketId:id,items},'注文を確定しました。在庫と歩合見込を更新しました。');
      break;
    }
    case 'edit-ticket-line':
      commit(editTicketLineCommand(form),'注文明細を訂正しました。');
      break;
    case 'cancel-ticket-extension':
      commit({type:'cancelTicketExtension',ticketId:id,lineId:modal.lineId,reason:value('reason')},'延長を取り消しました。');
      break;
    case 'extend':
    case 'extend-overdue': {
      const command = extensionCommand(form);
      if (command.plans !== undefined) {
        if (modal.expectedMixTotal === undefined) throw new Error('プラン別の人数を確認してください。');
        command.expectedTotal = modal.expectedMixTotal;
      }
      if (command.type === 'extendOverdue' && command.expectedCount === undefined) break;
      const message = command.type === 'extendOverdue'
        ? `${command.expectedCount}回分の延長を登録しました。`
        : `${extensionPlans().find(({id}) => id === value('extensionId')).duration}分延長しました。`;
      commit(command,message);
      break;
    }
    case 'deposit':
    case 'edit-deposit': {
      const previous = currentDeposit();
      if (modal.type === 'edit-deposit' && !previous) throw new Error('前受金が見つかりません。伝票を開き直してください。');
      const payment = readDepositPayment();
      if (modal.expectedDepositFee === undefined) throw new Error('前受金の決済額を確認してください。');
      commit({type:previous?'editDeposit':'deposit',ticketId:id,...payment,expectedCardFee:modal.expectedDepositFee,memo:value('depositMemo'),
        ...(previous && {depositId:previous.id,reason:value('reason')})},previous?'前受金を訂正しました。':'前受金を記録しました。');
      break;
    }
    case 'cancel-deposit':
      commit({type:'cancelDeposit',ticketId:id,depositId:modal.depositId},'前受金を取り消しました。');
      break;
    case 'ops-settings':
      commit({type:'saveControls',managerDiscountRateBps:Math.round(numeric('managerDiscountLimit')*100),
        castDutyMode:value('castDutyMode'),
        register:{cutoff:value('registerCutoff'),hoursStart:value('hoursStart'),hoursEnd:value('hoursEnd'),
          openingMode:value('openingMode'),openingCash:numeric('openingDefault'),attendanceTimeUnit:numeric('attendanceTimeUnit')}},'運用設定を保存しました。');
      break;
    case 'menu-price-settings':
      commit({type:'saveMenuPrice',menuId:modal.priceMenuId,price:numeric('priceScheduleAmount'),effectiveFrom:value('priceScheduleDate'),reason:value('reason')},'適用日とメニュー料金を保存しました。');break;
    case 'menu-price-cancel':
      commit({type:'cancelMenuPrice',menuId:modal.priceMenuId,versionId:modal.priceVersionId,reason:value('reason')},'未適用の料金予約を取り消しました。');break;
    case 'cast-rate-settings': {
      const override=Object.fromEntries(castRateFields.filter(({key})=>value('rateSchedule-'+key)!=='').map(({key})=>[key,numeric('rateSchedule-'+key)]));
      commit({type:'saveCastRateSchedule',castId:modal.rateCastId,override:Object.keys(override).length?override:null,effectiveFrom:value('rateScheduleDate'),reason:value('reason')},'個人歩合と適用日を保存しました。');break;
    }
    case 'cast-rate-cancel':
      commit({type:'cancelCastRateSchedule',castId:modal.rateCastId,versionId:modal.rateVersionId,reason:value('reason')},'未適用の個人歩合予約を取り消しました。');break;
    case 'calculation-settings': {
      const castAllocation = Object.fromEntries(Object.keys(castAllocationUnits).flatMap((key) => {
        const unit = Number(value(`allocationUnit-${key}`));
        return unit ? [[key,{unit,mode:value(`allocationMode-${key}`)}]] : [];
      }));
      commit({type:'saveCalculationSettings',effectiveFrom:value('calculationEffectiveFrom'),reason:value('reason'),settings:{serviceRateBps:Math.round(numeric('serviceRate')*100),priceMode:value('priceMode'),
        personalSalesDiscountMode:value('personalSalesDiscountMode'),
        serviceBase:value('serviceBase'),serviceRounding:value('serviceRounding'),taxRounding:value('taxRounding'),
        serviceRoundingUnit:Number(value('serviceRoundingUnit')),castAllocation,
        allowOrderServiceExclusion:data.has('allowOrderServiceExclusion'),allowOrderTaxOverride:data.has('allowOrderTaxOverride'),
        allowOrderLineDiscount:data.has('allowOrderLineDiscount')}},'適用開始日と計算設定を保存しました。');
      break;
    }
    case 'discount': {
      const checkout=modal.checkoutReturn,storeId=cloudState.store?.id;
      commit({type:'discount',ticketId:id,mode:value('discountMode'),value:numeric('discountValue'),
        reasonCode:value('reasonCode'),reason:value('reason'),personalSalesMode:value('personalSalesMode')},'値引きの入力を保存しました。')
        .then(next=>{
          if(checkout&&next&&!dialog.open&&storeId===cloudState.store?.id
            &&next.tickets.some(row=>row.id===id&&!row.discountRequest))void openSettlement(id,checkout.method);
        });
      break;
    }
    case 'commission-adjustment': {
      const ticketId=value('commissionAdjustmentTicket');
      if(permittedAction('commission-adjustment')&&state.tickets.some(row=>row.id===ticketId&&row.status==='open')){
        openDialog('personal-sales-adjustment',{ticketId,commissionCast});
      }
      break;
    }
    case 'personal-sales-adjustment':
      if(!permittedAction('personal-sales-adjustment'))break;
      commit({type:'adjustPersonalSales',ticketId:id,castId:value('personalSalesCast'),
        amount:numeric('personalSalesAmount') * (value('personalSalesDirection') === 'subtract' ? -1 : 1),reason:value('reason')},
      '個人売上の調整を記録しました。');
      break;
    case 'discount-review':
    case 'discount-reject':
      commit({type:modal.type==='discount-review'?'approveDiscount':'rejectDiscount',ticketId:id,
        requestId:modal.requestId,reason:value('reason')},modal.type==='discount-review'?'値引きを承認しました。':'値引き申請を却下しました。');
      break;
    case 'table-auto-extension':
      commit({type:'setTableAutoExtension',tableId:modal.autoTableId,enabled:data.has('tableAutoExtensionEnabled')},
        '卓の自動延長設定を保存しました。');
      break;
    case 'billing-settings':
      if (modal.billingTab === 'card') {
        const brands = currentPaymentBrands(form);
        const settings = {enabled:data.has('cardFeeEnabled'),rateBps:Math.round(numeric('cardFeeRate') * 100)};
        if (brands.length || getCardFeeSettings(state).brands) settings.brands = brands;
        commit({type:'saveCardFeeSettings',settings},'決済の加算設定を保存しました。');
      } else {
        commit({type:'saveAutoExtensionSettings',enabled:data.has('autoExtensionEnabled'),menuId:value('autoExtensionPlan') ?? '',
          bulkExtensionEnabled:data.has('bulkExtensionEnabled')},'延長の設定を保存しました。');
      }
      break;
    case 'print-settings': {
      const printer = receiptPrinterFromForm(data);
      const scope = receiptPrinterScope();
      const autoPrintKind = value('printAutoKind');
      const documents = Object.fromEntries(printSettingsDocumentKinds.map((kind)=>[kind,{
        grouping:value(`printGrouping-${kind}`),items:value(`printItems-${kind}`),
        showTender:data.has(`printTender-${kind}`),storeCopy:data.has(`printCopy-${kind}`),
      }]));
      commit({type:'savePrintSettings',settings:{width:numeric('printWidth'),storeName:value('printStoreName'),
        address:value('printAddress'),phone:value('printPhone'),registrationNumber:value('printRegistrationNumber'),
        showItems:data.has('printShowItems'),autoReceipt:autoPrintKind === 'receipt',autoPrintKind,
        invoiceDate:value('printInvoiceDate'),invoicePurpose:value('printInvoicePurpose'),documents}},'印刷設定を保存しました。')
        .then((saved) => {
          if (!saved || scope !== receiptPrinterScope()) return;
          try { saveReceiptPrinter(localStorage,scope,printer); }
          catch { toast('この端末にプリンターの接続先を保存できませんでした。',{error:true}); }
        });
      break;
    }
    case 'accounting-settings':
      commit({type:'saveAccountingCsv',mode:modal.csvMode,settings:readAccountingCsvEditor(form)},'会計CSVの設定を保存しました。');
      break;
    case 'freee-expenses': {
      if (page !== 'reports' || !canOpenPage('reports')) break;
      const period = getReportPeriod(state,modal.interval);
      const choices = readFreeeExpenseFields(modal.expenses,data);
      const {csv,journalCount} = buildFreeeExpenseCsv(period,choices,{storeName:cloudState.store?.name ?? '銀座店',storeId:cloudState.store?.id});
      downloadFile(`np-pos-freee-expenses-${modal.suffix}.csv`,csv,'text/csv;charset=utf-8');
      dialog.close();
      toast(`経費仕訳${journalCount}件を保存しました。`);
      break;
    }
    case 'line-notifications':
      void handleLineSettings('line-notifications-save',form);
      break;
    case 'role-members': {
      if(!activeRoleMembers(modal)||!['invite','change','stop','restore'].includes(modal.mode))return;
      void mutateRoleMembers(modal,modal.mode,{email:value('roleInviteEmail')??'',choice:value('roleMemberChoice')});
      break;
    }
    case 'role-policy': {
      if(!permittedAction('role-policy-editor'))return;
      const policy=readRolePolicy(form);
      if(!cloudState.store){
        const {members,invites}=demoStoreMembers.listMembers();
        if([...members,...invites].some(row=>row.profileId&&!policy.custom[row.profileId])){
          throw new Error('割り当て中または招待中の独自役職は削除できません。');
        }
      }
      const target=modal.roleMembersReturn,storeId=modal.storeId;
      void commit({type:'saveRolePolicy',policy},'役職と権限を保存しました。').then(next=>{
        if(next&&target&&!dialog.open&&storeId===cloudState.store?.id)openRoleMembers(target);
      });
      break;
    }
    case 'cash-accounts':
      commit({type:'saveCashAccounts',accounts:readCashAccounts(form)},'金庫と出金先を保存しました。');
      break;
    case 'print-result': {
      const row=modal.printRecord??(state.printDocuments??[]).find(item=>item.id===modal.printDocumentId),history={...modal.history};
      if(modal.printRecord&&modal.printRevision!==cloudState.revision){showError('保存版が更新されました。印刷履歴を開き直してください。');break;}
      if(!permittedAction('print-history-result')||!row||!canRecordPrintResult(row,refundActor(),state.day.date)||row.date!==state.day.date&&!currentRoleAllows('reports')){showError('印刷結果を記録できません。');break;}
      const context={storeId:cloudState.store?.id,uid:cloudState.user?.uid,role:currentRole(),profileId:currentProfileId()};
      void commit({type:'recordPrintResult',documentId:row.id,date:row.date,status:value('printResultStatus'),reason:value('printResultReason')},'印刷結果を記録しました。').then(next=>{
        if(next&&!isDeviceLocked()&&!dialog.open&&context.storeId===cloudState.store?.id&&context.uid===cloudState.user?.uid&&context.role===currentRole()&&context.profileId===currentProfileId())openPrintHistory(history);
      });break;
    }
    case 'print-document':
      void issuePrintDocument({...modal,printWidth:numeric('printWidth'),
        printRecipient:value('printRecipient') ?? '',printPurpose:value('printPurpose') ?? ''});
      break;
    case 'extension-quote': {
      if (!modal.quotePlanIds.length) throw new Error('印刷する延長プランを1つ以上選択してください。');
      const estimate = buildExtensionQuote(modal);
      const preview = renderExtensionQuote(modal.estimate,{escape,yen});
      if (renderExtensionQuote({...estimate,at:modal.estimate.at},{escape,yen}) !== preview) {
        modal.estimate = estimate;
        paintDialog();
        showError('伝票の内容が更新されました。最新の見積もりを確認してから印刷してください。');
        break;
      }
      void printThermalReceipt(preview,modal.printWidth);
      break;
    }
    case 'terminal-settings':
      void commit({type:'saveTerminalPaymentControl',enabled:data.has('terminalEnabled'),reason:value('reason')},'端末決済確認設定を保存しました。');break;
    case 'terminal-result':case 'terminal-reverse':
      void commitTerminalPayment({type:modal.type==='terminal-result'?'resolveTerminalAttempt':'reverseTerminalAttempt',planId:modal.planId,attemptId:modal.attemptId,...(modal.type==='terminal-result'?{result:value('terminalResult')}:{}),reference:String(value('terminalReference')??'').trim(),reason:value('reason')},'照合結果を記録しました。',id);break;
    case 'terminal-abandon':
      void commit({type:'abandonTerminalPlan',planId:modal.planId,reason:value('reason')},'決済確認を解除しました。');break;
    case 'settle': {
      if(!permittedAction('settle')||!state.tickets.some(row=>row.id===id&&row.status==='open'&&!row.discountRequest))break;
      const plan=openTerminalPlan(state,id),draftPayments=plan?planPayments(plan):currentPayments().filter(({amount}) => amount > 0);
      const payments=draftPayments.map(({personIndex,...payment})=>payment),individual=plan?plan.individualCheckout:normalizeIndividualCheckout(individualDraftRequest(dialog,modal.individualCheckout,draftPayments),payments,quote(state,id).remaining,state.tickets.find(row=>row.id===id).guests);
      if(!plan&&terminalPaymentEnabled(state)&&payments.some(row=>['card','qr'].includes(row.method))){
        void commitTerminalPayment({type:'beginTerminalPlan',ticketId:id,payments,expectedCardFee:getCardFee(state,payments),expectedDue:quote(state,id).remaining,...(individual&&{individualCheckout:individual})},'会計内訳を固定しました。端末結果を照合してください。',id);break;
      }
      const cashReceived = value('cashReceived') ? numeric('cashReceived') : undefined;
      calculateCashTender(payments,cashReceived);
      void settleAndPrint({type:'settle',ticketId:id,payments,expectedCardFee:getCardFee(state,payments),...(individual&&{individualCheckout:individual}),...(plan&&{terminalPlanId:plan.id}),
        ...(cashReceived === undefined ? {} : {cashReceived})});
      break;
    }
    case 'depart':
      commit({type:'depart',ticketId:id},'退店を記録し、使用卓を解放しました。',()=>{selected=null;mobileDetails=false;});
      break;
    case 'partial-refund-line': {
      const method=value('partialRefundMethod');
      const choice=modal.partialRefundChoices?.find(row=>row.quantity===modal.partialRefundExpected?.refundQuantity);
      if(!choice||!partialRefundTenderOptions(choice).includes(method)) throw new Error('返金した決済方法を選択してください。');
      if(Number(value('partialRefundQuantity'))!==modal.partialRefundExpected?.refundQuantity)throw new Error('返金する数量を選び直してください。');
      const refundPayments=method==='mixed'?Object.fromEntries(['cash','card','qr'].map(name=>[name,choice.caps[name]===0?0:form.elements.namedItem(`partialRefund_${name}`).valueAsNumber])):null;
      if(refundPayments&&(!validMixedRefundAllocation(refundPayments,choice.amount)||Object.entries(refundPayments).some(([name,amount])=>amount>choice.caps[name])))throw new Error('元決済の返金上限と返金額合計を確認してください。');
      let rowTerms=null;
      if(method==='rows'){
        if(choice.requiresRows&&!data.has('partialRefundFeePolicy'))throw new Error('決済加算の返金方式と金額を確認してください。');
        const rows=readPartialRefundRows(dialog.querySelector('[data-refund-row-allocation]')),plan=choice.makeRowResult(rows);
        if(JSON.stringify(modal.partialRefundPlanned?.plan)!==JSON.stringify(plan))throw new Error('返金する決済明細と表示金額を再確認してください。');
        rowTerms={refundRows:rows,feePolicy:originalFeeRefundPolicy,expectedBaseAmount:plan.baseAmount,expectedFeeAmount:plan.feeAmount,expectedAmount:plan.amount,expectedTotal:plan.totals.total};
      }
      if(method==='tenderRows'){
        if(!data.has('partialRefundTenderFeePolicy'))throw new Error('元明細と加算返金方式・金額を確認してください。');
        const rows=readPartialTenderRows(dialog.querySelector('[data-refund-tender-allocation]')),plan=choice.makeTenderResult(rows);
        if(JSON.stringify(modal.partialTenderPlanned?.plan)!==JSON.stringify(plan))throw new Error('返金する前受金・決済明細と表示金額を再確認してください。');
        rowTerms={refundTenderRows:rows,feePolicy:originalTenderFeeRefundPolicy,expectedBaseAmount:plan.baseAmount,expectedFeeAmount:plan.feeAmount,expectedAmount:plan.amount,expectedTotal:plan.totals.total};
      }
      const refundAction={type:'refundSettledLine',ticketId:id,lineId:modal.lineId,method,reason:value('reason'),...(method==='advance'&&{refundDepositId:choice.advanceDepositId}),...modal.partialRefundExpected,...(refundPayments&&{refundPayments}),...rowTerms};
      if(refundApprovalEnabled(state))void commit({type:'requestRefundApproval',refundAction},'承認依頼を作成しました。',approvalPage);
      else void commitReceiptCorrection(refundAction,'部分返金を記録しました。');
      break;
    }
    case 'cancel-settlement': {
      const originalDate = modal.cancelSettlementDate;
      const mode = value('cancellationMode');
      if (!['accountingCorrection','actualRefund'].includes(mode)) throw new Error('取消区分を選択してください。');
      const refundAction={type:'cancelSettlement',ticketId:id,expectedRevision:modal.cancelSettlementRevision,
        expectedPaymentsCorrectedAt:modal.cancelPaymentRevision,mode,reason:value('reason')};
      if(refundApprovalEnabled(state)){void commit({type:'requestRefundApproval',refundAction},'承認依頼を作成しました。',approvalPage);break;}
      commit(refundAction,'会計を取り消しました。',()=>{
        selected = null; mobileDetails = false; reportDate = mode === 'actualRefund' ? state.day.date : originalDate ?? ''; page = 'reports';
        reportInterval.mode = 'day'; reportExportError = '';
        history.replaceState(null,'','#reports'); window.scrollTo(0,0);
      });
      break;
    }
    case 'reopen-ticket': {
      const tableIds = data.getAll('tableIds');
      commit({type:'reopenTicket',ticketId:id,tableIds,cancellationId:modal.cancellationId,reason:value('reason')},'伝票を再オープンしました。',()=>{
        page = 'floor'; history.replaceState(null,'','#floor'); revealTable(tableIds[0]);
        area = null; filter = 'all'; mobileDetails = true; window.scrollTo(0,0);
      });
      break;
    }
    case 'cancel-line':
      commit({type:'cancelLine',ticketId:id,lineId:modal.lineId,returnStock:data.has('returnStock'),reason:value('reason')},'注文を取り消しました。');
      break;
    case 'void':
      commit({type:'void',ticketId:id,returnStock:data.has('returnStock'),reason:value('reason')},
        '未会計伝票を取り消し、履歴に保存しました。',()=>{selected=null;mobileDetails=false;});
      break;
    case 'record-cash':
      if(!permittedAction('record-cash'))break;
      commit({type:'recordCashMovement',kind:value('cashKind'),category:value('cashCategory'),
        amount:numeric('cashAmount'),destination:value('cashDestination'),reason:value('reason'),cashAccountId:value('cashAccountId')},
        '入出金を記録し、レジの理論残高を更新しました。');
      break;
    case 'archive-cash-edit':
    case 'archive-cash-void': {
      const view=currentArchivedCashView(modal.archivedCashHeader);
      if(!view?.editable.includes(modal.movementId)||!permittedAction(modal.type)||modal.revision!==cloudState.revision)throw new Error('締め済み入出金が更新されました。履歴を再取得してください。');
      const editing=modal.type==='archive-cash-edit';
      const {cashOnly,cashArchiveFilters}=modal;
      void commit({type:editing?'editArchivedCashMovement':'voidArchivedCashMovement',archiveDate:view.date,movementId:modal.movementId,correctionReason:value('cashCorrectionReason'),
        ...(editing&&{kind:value('cashKind'),category:value('cashCategory'),amount:numeric('cashAmount'),destination:value('cashDestination'),reason:value('reason'),cashAccountId:value('cashAccountId')})},
        editing?'締め済み入出金を訂正しました。':'締め済み入出金を取り消しました。').then(next=>{
        if(!next||!cashOnly||dialog.open||!permittedAction('archive-cash-open-day'))return;
        openDialog('archive-history',{cashOnly,cashArchiveFilters,liveScope:true});
        void loadArchiveLedger({date:view.date,reset:true});
      });break;
    }
    case 'edit-cash-movement':
      if(!permittedAction('edit-cash-movement'))break;
      commit({type:'editCashMovement',movementId:modal.movementId,kind:value('cashKind'),category:value('cashCategory'),
        amount:numeric('cashAmount'),destination:value('cashDestination'),reason:value('reason'),correctionReason:value('cashCorrectionReason'),
        cashAccountId:value('cashAccountId')},
      '入出金を訂正しました。');
      break;
    case 'void-cash-movement':
      if(!permittedAction('void-cash-movement'))break;
      commit({type:'voidCashMovement',movementId:modal.movementId,correctionReason:value('cashCorrectionReason')},'入出金を取り消しました。');
      break;
    case 'correct-register-count': {
      if(modal.scopedCloseHeader&&(!permittedAction('archive-register-correct')||modal.revision!==cloudState.revision||modal.scopedCloseHistoryRevision!==cloudState.historyRevision||!scopedRegisterRecord(cloudState.liveScope,state,modal.scopedCloseHeader,cloudState.historyRevision)))throw new Error('締め済みレジの情報が更新されています。履歴を再取得してください。');
      const counts = data.has('countByDenomination') ? readCashDenominations() : undefined;
      const actualCash = counts ? getCashCountTotal(counts) : numeric('actualCash');
      if (actualCash === null) throw new Error('金種別の合計金額を確認してください。');
      const {registerOnly,closeDate}=modal;
      void commit({type:'correctRegisterCount',date:closeDate,actualCash,reason:value('reason'),
        ...(counts && {cashDenominations:counts})},'日報の実残高を訂正しました。').then(next=>{
        if(!next||!registerOnly||dialog.open||!permittedAction('archive-register-open'))return;
        openDialog('archive-history',{registerOnly:true,liveScope:true});
        void loadArchiveLedger({date:closeDate,reset:true});
      });
      break;
    }
    case 'close': {
      const cashDenominations = data.has('countByDenomination') ? readCashDenominations() : undefined;
      const actualCash = cashDenominations ? getCashCountTotal(cashDenominations) : numeric('actualCash');
      if (actualCash === null) throw new Error('金種別の枚数と合計金額を確認してください。');
      void commit({type:'close',actualCash,reason:value('reason'),...(cashDenominations ? {cashDenominations} : {})},
        'レジ締めを確定し、日報に保存しました。',()=>{
        modal.registerClosed = true;
        selected = null; mobileDetails = false; reportDate = ''; resetCommissionView();
        reportInterval.mode = 'day'; reportExportError = '';
        if(page==='register'){registerHistoryDate='';registerHistoryCount=registerHistoryLimit;}
        page = page==='register'&&canOpenPage('register')?'register':canOpenPage('reports')?'reports':'floor';
        history.replaceState(null,'',`#${page}`);
        window.scrollTo(0,0);
      });
      break;
    }
    case 'stock-adjust': {
      const kind = value('stockAdjustmentMode');
      const operation = {stockId:modal.stockId,quantity:numeric('quantity'),reason:value('reason')};
      const cashPayment = kind === 'purchase' && data.has('stockCashPayment')
        ? {amount:numeric('stockCashAmount'),destination:value('stockCashDestination'),cashAccountId:value('cashAccountId')} : null;
      const command = kind === 'adjust' ? {type:'stockAdjust',...operation} : {type:'recordStockOperation',kind,...operation,
        ...(kind === 'purchase' && {unitCost:numeric('purchaseUnitCost'),adoptUnitCost:data.has('adoptStockUnitCost')}),
        ...(cashPayment && {cashPayment})};
      commit(command,cashPayment ? '入庫と仕入れの現金支払を記録しました。' : '在庫の入出庫を記録しました。');
      break;
    }
    case 'stocktake-settings':
      void commit({type:'saveStocktakeApprovalSetting',enabled:data.has('stocktakeApprovalEnabled'),reason:value('reason')},'棚卸承認設定を保存しました。');break;
    case 'stocktake-review':
      void commit({type:'reviewStocktake',requestId:modal.stocktakeRequestId,decision:modal.stocktakeDecision,reason:value('reason'),...(modal.stocktakeDecision==='approve'&&{confirmedActualQuantity:numeric('confirmedActualQuantity')})},'棚卸申請の確認を記録しました。');break;
    case 'stocktake':
      if(stocktakeApprovalEnabled(state))void commit({type:'requestStocktake',stockId:modal.stockId,basis:modal.stocktakeBasis,actualQuantity:numeric('actualQuantity'),reason:value('reason')},'棚卸の承認を申請しました。');
      else commit({type:'recordStockOperation',stockId:modal.stockId,kind:'stocktake',bookQuantity:modal.bookQuantity,
        actualQuantity:numeric('actualQuantity'),reason:value('reason')},'棚卸を記録しました。');
      break;
    case 'stock-cancel-purchase': {
      const entry = state.movements.find(({id}) => id === modal.purchaseId);
      if (!entry) throw new Error('入庫記録が見つかりません。');
      const voidPurchaseCash = data.has('voidStockPurchaseCash') ? modal.purchaseCashToVoid : null;
      commit({type:'recordStockOperation',kind:'purchaseCancellation',stockId:entry.stockId,purchaseId:entry.id,reason:value('reason'),
        ...(voidPurchaseCash && {voidPurchaseCash})},voidPurchaseCash ? '入庫と仕入れの現金支払を取り消しました。' : '入庫を取り消し、平均原価を再計算しました。');
      break;
    }
  }
}

bindLayoutEditor(dialog, () => modal?.layout, escape);

document.addEventListener('click',(event)=> {
  if (isDeviceLocked()) return;
  if(event.target.closest?.('.skip-link')){event.preventDefault();app.querySelector('#workspace')?.focus();return;}
  if (modal?.type === 'set-schedule' && handleInitialSetScheduleClick(event)) return;
  if (event.target === workspaceMenu) { workspaceMenu.close(); return; }
  const target=event.target.closest?.('[data-action]');
  if (!target) return;
  const action = target.dataset.action;
  if (action === 'open-workspace-menu') {
    if (workspaceMenu.open) return;
    workspaceMenuOpener=target.id;workspaceMenuQuery='';
    workspaceMenu.showModal();refreshWorkspaceMenu();
    workspaceMenu.querySelector('.workspace-menu-close')?.focus({preventScroll:true});
    return;
  }
  if (action === 'close-workspace-menu') { workspaceMenu.close(); return; }
  const fromMenu = workspaceMenu.contains(target);
  if (fromMenu) {
    workspaceMenu.close();
    focusWorkspaceMenuTrigger();
  }
  try {
    clickAction(target);
    if (fromMenu && action === 'navigate') app.querySelector('#workspace')?.focus({preventScroll:true});
  }
  catch (error) { if (!dialog.open) openDialog('demo'); showError(error.message); }
});
function filterWorkspaceMenu(event){
  if(event.isComposing||event.target.name!=='workspaceMenuSearch')return;
  workspaceMenuQuery=event.target.value.slice(0,80);refreshWorkspaceMenu();
  const results=workspaceMenu.querySelector('.workspace-menu-nav');if(results)results.scrollTop=0;
}
workspaceMenu.addEventListener('input',filterWorkspaceMenu);
workspaceMenu.addEventListener('compositionend',filterWorkspaceMenu);
workspaceMenu.addEventListener('keydown',(event)=>{
  if (event.key === 'Escape' && event.target.name === 'workspaceMenuSearch' && !event.isComposing) {
    event.preventDefault();
    workspaceMenu.close();
  }
});
workspaceMenu.addEventListener('close',()=> {
  if (workspaceMenu.open) return;
  app.querySelectorAll('[aria-controls="workspace-menu"]').forEach(control=>control.setAttribute('aria-expanded','false'));
  if (!dialog.open && (document.activeElement === document.body || workspaceMenu.contains(document.activeElement))) {
    focusWorkspaceMenuTrigger();
  }
  workspaceMenu.replaceChildren(); workspaceMenuContent = '';
});
function updateWorkspaceSearch(event) {
  if (event.isComposing) return;
  const {name,value} = event.target;
  if (name === 'payrollNameSearch' && (page === 'payroll' || page === 'staff-payroll')) {
    payrollNameQueries[page]=value;
    filterPayrollNames(event.target.closest('[data-pay-selection]'),value);
    return;
  }
  if (name === 'customerSearch' && customersQuery !== value) {customersQuery = value;customerListPage=0;}
  else if (page==='cash'&&name==='cashSearch'&&cashFilters.query!==value) {cashFilters.query=value;cashHistoryLimit=cashListLimit;}
  else if (page==='bottles'&&name==='bottleSearch'&&bottleSearch!==value) {bottleSearch=value;bottleLimits={};}
  else if (page==='settings' && name==='storeSettingSearch' && storeSettingSearch!==value) storeSettingSearch=value;
  else if (page==='kitchen' && name==='kitchenSearch' && kitchenSearch!==value) {kitchenSearch=value;kitchenLimits={};}
  else if (page==='rotation' && name==='rotationSearch' && rotationSearch!==value) {rotationSearch=value;rotationLimit=rotationPageSize;}
  else if (page==='commission' && name==='commissionSearch' && commissionSearch!==value) {
    commissionSearch=value;commissionCast='';commissionLimits={};
  }
  else if (page === 'shifts' && name === 'shiftSearch' && shiftSearch !== value) {shiftSearch=value;shiftListPage=0;}
  else if (page === 'stock' && name === 'stockSearch' && (stockSearch !== value || stockBarcodeExact)) {
    stockSearch = value;stockBarcodeExact=false;scopedReportPages.stock=0;
  } else return;
  render({preserveFocus:true});
}

app.addEventListener('input',updateWorkspaceSearch);
app.addEventListener('compositionend',updateWorkspaceSearch);
app.addEventListener('change',(event)=> {
  if(page==='register'&&event.target.name==='registerHistoryDate'){
    registerHistoryDate=isReportDate(event.target.value)?event.target.value:'';
    registerHistoryCount=registerHistoryLimit;
    render();app.querySelector('[name=registerHistoryDate]')?.focus({preventScroll:true});return;
  }
  if(page==='cash'&&event.target.name==='cashFilterKind'){
    const value=event.target.value;
    cashFilters.kind=Object.hasOwn(cashMovementKinds,value)?value:'';
    cashHistoryLimit=cashListLimit;
    render();app.querySelector('[name=cashFilterKind]')?.focus({preventScroll:true});return;
  }
  if(page==='payroll'&&event.target.matches('[data-payroll-month],[data-payroll-cast]')){
    const field=event.target.matches('[data-payroll-month]')?'month':'cast';
    if(field==='month'&&isPayrollMonth(event.target.value))payrollMonth=event.target.value;
    else if(field==='cast')payrollCastId=event.target.value;
    clearScopedCastPayroll();render();app.querySelector(`[data-payroll-${field}]`)?.focus({preventScroll:true});return;
  }

  if (page === 'staff-payroll' && event.target.matches('[data-staff-payroll-month],[data-staff-payroll-person]')) {
    const field = event.target.matches('[data-staff-payroll-month]') ? 'month' : 'person';
    if (field === 'month') staffPayrollMonth = event.target.value;
    else staffPayrollPersonKey = event.target.value;
    render();
    app.querySelector(`[data-staff-payroll-${field}]`)?.focus({preventScroll:true});
    return;
  }
  if (page === 'stock' && ['stockCategory','stockLowOnly','stockHistoryId'].includes(event.target.name)) {
    if(event.target.name !== 'stockHistoryId')scopedReportPages.stock=0;
    const {name,value,checked} = event.target;
    if (name === 'stockCategory') stockCategory = value;
    if (name === 'stockLowOnly') stockLowOnly = checked;
    if (name === 'stockHistoryId'){stockHistoryId=value;stockHistoryLimit=50;}
    render();
    app.querySelector(`[name=${name}]`)?.focus({preventScroll:true});
    return;
  }
  if(page==='coupons'&&event.target.matches('[data-coupon-search],[data-coupon-filter]')){if(event.target.matches('[data-coupon-search]'))couponSearch=event.target.value;else couponFilter=event.target.value;render();return;}
  if(page==='profit'&&event.target.matches('[data-profit-month]')){if(isProfitMonth(event.target.value))profitMonth=event.target.value;render();return;}
  if(page==='customer-insights'&&event.target.matches('[data-customer-insight-rank]')){const rank=event.target.value;customerInsightView={rank:Object.hasOwn(customerRankLabels,rank)?rank:'',page:0};render();app.querySelector('[data-customer-insight-rank]')?.focus({preventScroll:true});return;}
  const customerFilter = event.target.dataset.customerFilter;
  if (page === 'customers' && customerFilter) {
    customerFilters[customerFilter] = event.target.value;
    customerListPage = 0;
    render();
    const filterInput = app.querySelector(`[data-customer-filter="${customerFilter}"]`);
    filterInput.closest('details').open = true;
    filterInput.focus({preventScroll:true});
    return;
  }
  if (page === 'shifts' && event.target.matches('[data-shift-date]') && isReportDate(event.target.value)) {
    shiftDate = event.target.value;shiftMode='day';shiftListPage=0;
    render(); app.querySelector('[data-shift-date]')?.focus({preventScroll:true});
    return;
  }
  if (page === 'team-performance') {
    const teamField = [['start','[data-team-start]'],['end','[data-team-end]'],['role','[data-team-role]']]
      .find(([,selector]) => event.target.matches(selector));
    if (teamField) {
      const [key,selector] = teamField;
      if (key === 'role') teamRole = event.target.value;
      else teamRange[key] = event.target.value;
      render(); app.querySelector(selector)?.focus({preventScroll:true});
      return;
    }
  }
  const laborField = event.target.dataset.laborFilter;
  if (page === 'labor' && ['start','end','role'].includes(laborField)) {
    laborRange[laborField] = event.target.value;
    render();
    app.querySelector(`[data-labor-filter="${laborField}"]`)?.focus({preventScroll:true});
    return;
  }
  const analyticsFields = [['start','[data-analytics-start]'],['end','[data-analytics-end]'],['comparison','[data-analytics-comparison]']];
  const analyticsField = analyticsFields.find(([,selector]) => event.target.matches(selector));
  if (analyticsField && ['analytics','product-sales'].includes(page)) {
    const [key,selector] = analyticsField;
    analyticsRange[key] = event.target.value;
    render(); app.querySelector(selector)?.focus({preventScroll:true});
    return;
  }
  const intervalFields = [['month','[data-report-month]'],['start','[data-report-start]'],['end','[data-report-end]']];
  const interval = intervalFields.find(([,selector]) => event.target.matches(selector));
  if (interval && ['reports','cash'].includes(page)) {
    const [key,selector] = interval;
    const selectedInterval = page === 'cash' ? cashReportInterval : reportInterval;
    selectedInterval[key] = event.target.value;
    if(page==='cash')cashHistoryLimit=cashListLimit;
    reportExportError = '';
    render();
    app.querySelector(selector)?.focus({preventScroll:true});
    return;
  }
  if (event.target.id==='area-filter') { area=event.target.value || null;render();app.querySelector('#area-filter')?.focus(); }
  const commissionField = event.target.dataset.commissionField;
  if (page === 'commission' && ['date','month','start','end'].includes(commissionField)) {
    commissionPeriod[commissionField] = event.target.value;
    commissionLimits={};
    render(); app.querySelector(`[data-commission-field="${commissionField}"]`)?.focus({preventScroll:true});
    return;
  }
  if (event.target.matches('[data-report-date]')) {
    if (page === 'cash') {cashReportInterval.date=event.target.value;cashHistoryLimit=cashListLimit;}
    else reportDate = event.target.value;
    reportExportError = '';
    render();
    app.querySelector('[data-report-date]')?.focus({ preventScroll: true });
  }
});
dialog.addEventListener('invalid', (event) => {
  const adjustments = event.target.closest('.order-price-adjustments');
  if (adjustments) adjustments.open = true;
}, true);
dialog.addEventListener('change', (event) => {
  if (modal?.type === 'store-settings' && event.target.name === 'store-product-category') updateStoreProductControl(dialog, modal.editor, event);
  if(event.target.name==='roleMemberFilter'&&updateRoleMemberSearch(event))return;
  if(event.target.name==='roleMemberChoice'&&activeRoleMembers(modal)){
    const preview=dialog.querySelector('[data-role-preview]');
    if(preview)preview.innerHTML=renderRolePermissionPreview(roleMemberModel(modal),event.target.value,escape);
    return;
  }
  if(event.target.name==='archivedCashFilterKind'){updateArchivedCashFilters(event);return;}
  if(modal?.type==='menu-price-settings'&&event.target.name==='priceScheduleMenu'){modal.priceMenuId=event.target.value;modal.priceHistoryLimit=50;delete modal.priceDraft;paintDialog();return;}
  if(modal?.type==='cast-rate-settings'&&event.target.name==='rateScheduleCast'){modal.rateCastId=event.target.value;modal.rateHistoryLimit=50;delete modal.rateDraft;paintDialog();return;}
  if(modal?.type==='order')queueMicrotask(()=>{if(modal?.type==='order'&&dialog.open)persistOrderDraft();});
  if(modal?.type==='partial-refund-line'&&event.target.name==='partialRefundQuantity'){
    const choice=modal.partialRefundChoices?.find(row=>row.quantity===Number(event.target.value));
    if(!choice)return;
    modal.partialRefundExpected=choice.expected;
    dialog.querySelector('[data-refund-remaining]').textContent=`${choice.remaining}点`;
    dialog.querySelector('[data-refund-amount]').textContent=yen(choice.amount);
    dialog.querySelector('[data-refund-total]').textContent=yen(choice.total);
    const method=dialog.querySelector('[name="partialRefundMethod"]'),previous=method.value;
    method.innerHTML=partialRefundMethodChoices(choice);
    if(partialRefundTenderOptions(choice).includes(previous))method.value=previous;
    dialog.querySelector('[data-refund-allocation]').outerHTML=renderPartialRefundMix(choice);
    dialog.querySelector('[data-refund-row-allocation]').outerHTML=renderPartialRefundRows(choice);
    dialog.querySelector('[data-refund-tender-allocation]').outerHTML=renderPartialTenderRows(choice);
    syncPartialRefundMix(choice,true);
    syncPartialRefundRows(choice,true);syncPartialTenderRows(choice,true);
    return;
  }
  if(modal?.type==='partial-refund-line'&&event.target.name==='partialRefundMethod'){
    const choice=modal.partialRefundChoices?.find(row=>row.quantity===modal.partialRefundExpected?.refundQuantity);
    syncPartialRefundMix(choice,true);syncPartialRefundRows(choice,true);syncPartialTenderRows(choice,true);
    return;
  }
  if(modal?.type==='store-settings'&&event.target.hasAttribute('data-menu-image-file')){void readProductImageInput(event.target);return;}
  if(modal?.type==='procurement-request'&&event.target.name==='poStockId'){updatePurchaseLineDefault(state,event.target.closest('[data-procurement-line]'));return;}
  if(['ticket-split','ticket-merge','ticket-partial-settle'].includes(modal?.type))refreshTicketTransfer(event);
  const {name,value,checked} = event.target;
  if(modal?.type==='order'&&name==='orderCorrectionLine'){
    const ticket=state.tickets.find(item=>item.id===modal.ticketId);
    const line=ticket?.lines.find(item=>item.id===value&&!['セット','延長'].includes(item.category));
    dialog.querySelector('[data-order-line-actions]').innerHTML=line?ticketLineActions(ticket,line):'';
    return;
  }
  if(modal?.type==='business-data-view'&&name==='businessDataTable'){const spec=modal.manifest?.tables.find(t=>t.table===value);if(spec&&!modal.loading)void loadBusinessDataPage(modal,spec);return;}
  if (modal?.type==='floor-queue'&&name==='floorQueueDate') {
    selectFloorQueueDate(value);return;
  }
  if (modal?.type === 'attendance-batch' && name === 'attendanceRow') {
    const fields = event.target.closest('[data-attendance-batch-row]')?.querySelector('[data-attendance-batch-fields]');
    if (fields) fields.disabled = !checked;
  }
  if (modal?.type === 'seat' && name === 'setId') {
    modal.manualSeatSet = value;
    refreshSeatSet();
  }
  if (modal?.type === 'seat' && ['arrivedAt','tableIds'].includes(name)) refreshSeatSet();
  if (modal?.type === 'seat' && name === 'seatGuestChoice' && currentRoleAllows('customers')) {
    const previous = modal.seatGuestIds ?? [];
    if (!checked) modal.seatGuestIds = previous.filter((id) => id !== value);
    else if (!previous.includes(value) && findCustomer(customerWorkspaceState(),value)) {
      const guests = dialog.querySelector('[name=guests]').valueAsNumber;
      if (!Number.isInteger(guests) || previous.length >= Math.min(21,guests)) {
        event.target.checked = false;
        showError('選択するお客様の人数に合わせて来店人数を変更してください。');
        return;
      }
      modal.seatGuestIds = [...previous,value];
    }
    renderSeatCustomerSelection();
  }
  if (name==='orderOptionChoice') updateOrderServicePreview();
  if (['orderServiceExcluded','orderTaxRate','orderDiscountMode'].includes(name)) {
    const reasonId = {orderServiceExcluded:'order-service-reason',orderTaxRate:'order-tax-reason',orderDiscountMode:'order-discount-reason'}[name];
    const reason = dialog.querySelector(`#${reasonId}`);
    const enabled = name === 'orderServiceExcluded' ? checked : Boolean(value);
    if (reason) {
      reason.hidden = !enabled;
      reason.querySelector('textarea').required = enabled;
    }
    if (name === 'orderDiscountMode') {
      const holder = dialog.querySelector('#order-discount-value');
      const control = holder.querySelector('input');
      const percent = value === 'percent';
      holder.hidden = !enabled;
      control.required = enabled;
      control.disabled = !enabled;
      control.min = percent ? '0.01' : '1';
      control.max = percent ? '100' : '100000000';
      control.step = percent ? '0.01' : '1';
    }
    updateOrderServicePreview();
  }
  if (modal?.type === 'cloud-groups' && event.target.name === 'group-select') {
    modal.selectedGroupId = event.target.value;
    paintDialog();
    dialog.querySelector('[name=group-select]')?.focus({preventScroll:true});
    return;
  }
  if (modal?.type === 'open' && event.target.name === 'date' && event.target.value) {
    dialog.querySelector('[name=openingCash]').value = scopedOpeningCash(state,cloudState.liveScope,event.target.value);
  }
  if (modal?.type === 'settled-ticket-contents' && event.target.name === 'settledContentLine') {
    const {discount,reason,adjustmentMethod} = readSettledContents(event.target.form,modal);
    Object.assign(modal,{lineId:event.target.value,discount,reason,adjustmentMethod});
    paintDialog();
    dialog.querySelector('[name=settledContentLine]')?.focus();
    return;
  }
  if (['extend','extend-overdue'].includes(modal?.type) && event.target.name === 'extensionId') {
    const ticket = state.tickets.find(({id}) => id === modal.ticketId);
    dialog.querySelector('#extension-mix').innerHTML = renderExtensionMix(ticket,event.target.value);
    updateExtensionMixPreview();
  }
  if (['extend','extend-overdue'].includes(modal?.type) && event.target.name === 'splitExtension') updateExtensionMixPreview();
  if (modal?.type === 'attendance-editor' && event.target.name === 'attendanceClass') {
    dialog.querySelector('[data-attendance-clock]').hidden = ['absent','no-show'].includes(event.target.value);
  }
  if (event.target.matches('[data-customer-photo]')) {
    void customerUI.updateCustomerPhoto(event.target);
    return;
  }
  if (modal?.type === 'accounting-settings' && event.target.name === 'csvMode') {
    modal.csvMode = event.target.value;
    paintDialog();
    dialog.querySelector('[name=csvMode]')?.focus();
    return;
  }
  if (modal?.type === 'stock-adjust' && ['stockAdjustmentMode','stockCashPayment'].includes(event.target.name)) syncStockAdjustment();
  if (['payroll-settings','payroll-template-editor'].includes(modal?.type) && event.target.name === 'payrollRuleBasis') {
    const group = dialog.querySelector('[data-payroll-rules]');
    const index = [...group.querySelectorAll('[name=payrollRuleBasis]')].indexOf(event.target);
    const rules = payrollUI.readPayrollTemplateRows(dialog.querySelector('form'));
    rules[index].value = null;
    group.innerHTML = payrollUI.renderPayrollTemplateRows(rules,{escape,icon,state,variables:getPayrollVariables(state)});
    group.querySelectorAll('[name=payrollRuleBasis]')[index]?.focus();
  }
  if (event.target.name === 'autoTableId' && modal?.type === 'table-auto-extension') {
    if (!state.tables.some(({id}) => id === event.target.value)) return;
    modal.autoTableId = event.target.value;
    paintDialog();
    dialog.querySelector('[name=autoTableId]')?.focus({preventScroll:true});
    return;
  }
  updatePrintPreview(event.target);
  if (['cashKind','cashCategory'].includes(event.target.name)) {
    const kind = dialog.querySelector('[name=cashKind]').value;
    const category = dialog.querySelector('[name=cashCategory]');
    if (event.target.name === 'cashKind') category.innerHTML = cashCategoryOptions(kind,defaultCashCategory[kind]);
    const field = dialog.querySelector('[data-cash-counterparty]');
    field.innerHTML = cashAccountSelect(kind,category.value,null,['edit-cash-movement','archive-cash-edit'].includes(modal?.type));
    field.hidden = !field.firstElementChild;
  }
  if(modal?.type==='settle'&&event.target.name==='paymentPerson')updatePaymentNote();
  if (modal?.type === 'settle' && ['paymentMethod','paymentBrand','paymentWaiveFee'].includes(event.target.name)) {
    const row = event.target.closest('.payment-row');
    if (event.target.name !== 'paymentWaiveFee') {
      const method = row.querySelector('[name=paymentMethod]').value;
      const brandId = event.target.name === 'paymentBrand' ? event.target.value : undefined;
      row.querySelector('[data-payment-brand-fields]').innerHTML = renderPaymentBrandFields({method,brandId});
      if (event.target.name === 'paymentBrand') row.querySelector('[name=paymentBrand]')?.focus();
    }
    updatePaymentNote();
  }
  if (['deposit','edit-deposit'].includes(modal?.type) && ['depositMethod','depositBrand','depositWaiveFee'].includes(event.target.name)) {
    if (event.target.name !== 'depositWaiveFee') {
      const method = dialog.querySelector('[name=depositMethod]').value;
      const brandId = event.target.name === 'depositBrand' ? event.target.value : undefined;
      dialog.querySelector('[data-deposit-brand-fields]').innerHTML = renderPaymentBrandFields({method,brandId},currentDeposit(),'deposit');
      if (event.target.name === 'depositBrand') dialog.querySelector('[name=depositBrand]')?.focus();
    }
    updateDepositPreview();
  }
  if (event.target.name === 'countByDenomination') updateCashDenominations();
  if (event.target.name === 'customerId' && hasCustomerPicker()) {
    modal.seatCustomerId = event.target.value;
    renderSeatCustomerSelection();
  }
  if (event.target.name === 'layout-file') readStoreFile(event.target);
  if (event.target.name === 'demo-backup-file') void selectDemoBackup(event.target.files[0]);
  if (event.target.name === 'discountMode') {
    const rate = event.target.value === 'percent';
    const input = dialog.querySelector('[name=discountValue]');
    input.value = '';
    input.step = rate ? '0.01' : '1';
    input.max = rate ? '100' : String(getTicketDiscountableSubtotal(quote(state,modal.ticketId)));
    input.closest('label').querySelector('span').textContent = rate ? '値引き率（%）' : '値引き額（円）';
  }
});
function hasCustomerPicker() {
  return modal?.type === 'seat' || hasTicketCustomerEditor();
}

function hasTicketCustomerEditor() {
  return ['ticket-customer','settled-ticket-customer'].includes(modal?.type);
}

function hasTicketCustomerChange() {
  if (modal.seatCustomerId === undefined || (modal.canDetach === false && modal.seatCustomerId === null)) return false;
  const current = modal.ticketCustomerAlias;
  return modal.seatCustomerId !== (current?.id ?? null) || (!current?.id && Boolean(current?.name));
}

function syncTicketCustomerSubmit() {
  const save = dialog.querySelector('#submit-dialog');
  if (hasTicketCustomerEditor() && save) {
    const missingReason = modal.type === 'settled-ticket-customer' && !modal.customerCorrectionReason?.trim();
    save.disabled = committing || !hasTicketCustomerChange() || missingReason;
  }
}

function renderSeatCustomerMatches() {
  const results = dialog.querySelector('#seat-customer-results');
  const selected = modal.type === 'seat' ? modal.seatGuestIds ?? []
    : modal.seatCustomerId === undefined ? modal.ticketCustomerAlias?.id : modal.seatCustomerId;
  if (results) results.innerHTML = customerUI.renderSeatCustomerResults(customerWorkspaceState(),
    modal.seatCustomerQuery ?? '',selected,customerUIApi());
}

function renderSeatCustomerSelection() {
  const selection = dialog.querySelector('#seat-customer-selection');
  if (!selection) return;
  const workspace = customerWorkspaceState();
  if (hasTicketCustomerEditor()) {
    selection.innerHTML = customerUI.renderTicketCustomerSelection(workspace,modal.seatCustomerId,customerUIApi(),modal.ticketCustomerAlias,
      {canDetach:modal.canDetach});
    syncTicketCustomerSubmit();
  } else {
    selection.innerHTML = customerUI.renderSeatGuestSelection(workspace,modal.seatGuestIds ?? [],customerUIApi());
  }
}

function refreshSeatSet() {
  if (modal?.type !== 'seat') return;
  const arrivedAt=dialog.querySelector('[name=arrivedAt]').value;
  const at=arrivedAt?parseTokyoDateTime(arrivedAt):Date.now();
  const select=dialog.querySelector('[name=setId]');
  const hint=dialog.querySelector('#seat-set-hint');
  const tableIds=[...dialog.querySelectorAll('[name=tableIds]:checked')].map(row=>row.value);
  let required;
  select.setCustomValidity('');
  delete modal.expectedSeatPricing;
  for(const option of select.options)option.disabled=false;
  try{required=requiredSeatSet(state,tableIds);}
  catch(error){select.setCustomValidity(error.message);hint.textContent=error.message;return;}
  if(required){
    select.value=required;
    for(const option of select.options)option.disabled=option.value!==required;
    hint.textContent='このエリアの専用料金が適用されます。';
    if(select.value!==required){select.setCustomValidity('このエリアの専用セットを設定し直してください。');return;}
  }else if(modal.manualSeatSet&&[...select.options].some(option=>option.value===modal.manualSeatSet)){
    select.value=modal.manualSeatSet;
    hint.textContent='手動で選択したセットを使います。';
  }else if(Number.isFinite(at)){
    const recommendation=initialSetForSeat(state,modal.tableId??tableIds[0],at);
    if(recommendation.id)select.value=recommendation.id;
    hint.textContent=recommendation.suggested?(arrivedAt?'指定した来店時刻に合うセットです。':'現在の時間帯に合うセットです。'):'';
  }
  const chosen=getAvailableInitialSets(state).find(row=>row.id===select.value);
  if(chosen&&Number.isFinite(at))modal.expectedSeatPricing=seatQuote(state,tableIds,chosen,at);
  const cutoff=freeTimeCutoff(state,select.value);
  if(cutoff&&Number.isFinite(at)){
    const end=new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(nextFreeTimeEnd(at,cutoff));
    hint.textContent=(hint.textContent+' フリータイム終了：'+end+'（日本時間）').trim();
  }
}

function updateSeatCustomerSearch(event) {
  if (!hasCustomerPicker() || event.target.name !== 'customerQuery' || event.isComposing
    || modal.seatCustomerQuery === event.target.value) return;
  modal.seatCustomerQuery = event.target.value;
  renderSeatCustomerMatches();
}

function refreshPaymentCorrection() {
  if (modal?.paymentCorrection && !committing) {
    updatePaymentCorrection(dialog.querySelector('#dialog-form'),modal.paymentCorrection,yen);
  }
}

dialog.addEventListener('keydown',(event) => {
  const searchField = modal?.type === 'order' && event.target.id === 'menu-search'
    || modal?.type === 'store-settings' && event.target.name === 'store-product-query';
  if(searchField&&event.key==='Enter'&&!event.isComposing){
    event.preventDefault();return;
  }
  if (event.key !== 'Enter' || event.target.name !== 'customerQuery' || event.isComposing) return;
  event.preventDefault();
  dialog.querySelector('#seat-customer-results input')?.focus();
});
function updateGuideSearch(event) {
  if (modal?.type === 'ops-guide' && event.target.name === 'guideSearch' && !event.isComposing) {
    dialog.querySelector('[data-guide-results]').innerHTML = guideList(event.target.value);
  }
}

function updateCompanionSearch(event) {
  if (!['ticket-companions','settled-ticket-companions'].includes(modal?.type) || event.target.name !== 'companionQuery') return;
  const ticket = modal.type === 'settled-ticket-companions' ? findSettledCustomerTicket(state,modal.ticketId)?.ticket
    : state.tickets.find(({id})=>id === modal.ticketId);
  const primary = ticket && ticketCustomerAlias(ticket);
  if (primary?.id) dialog.querySelector('#companion-results').innerHTML = customerUI.renderCompanionResults(
    customerWorkspaceState(),ticket,primary,event.target.value,customerUIApi());
}

function updateArchivedCashFilters(event) {
  if(event.isComposing||modal?.type!=='archive-history'||!modal.ledger)return;
  const {name,value,selectionStart,selectionEnd}=event.target;
  const query=name==='archivedCashSearch';
  if(!query&&name!=='archivedCashFilterKind')return;
  modal.cashArchiveFilters={...modal.cashArchiveFilters,[query?'query':'kind']:value};
  modal.cashArchivePage=0;
  paintDialog();
  const field=dialog.querySelector(`[name="${name}"]`);
  field?.focus({preventScroll:true});
  if(query&&selectionStart!==null)field?.setSelectionRange(selectionStart,selectionEnd);
}

function updateBottleCustomerSearch(event) {
  if(event.isComposing||modal?.type!=='bottle-register'||modal.customerId||event.target.name!=='bottleCustomerSearch')return;
  dialog.querySelector('[data-bottle-customer-results]').innerHTML=bottleCustomerChoices(bottleCustomers(),event.target.value,bottleUIApi());
}

dialog.addEventListener('compositionend',(event)=> {
  if (modal?.type === 'store-settings') updateStoreProductControl(dialog, modal.editor, event);
  if(event.target.name==='roleMemberSearch'&&updateRoleMemberSearch(event))return;
  updateOrderSearch(event);
  if(modal?.type==='order')persistOrderDraft();
  updateSeatCustomerSearch(event);
  updateGuideSearch(event);
  updateCompanionSearch(event);
  updateFloorQueueSearch(event);
  updateBottleCustomerSearch(event);
  updateArchivedCashFilters(event);
});
dialog.addEventListener('click',(event)=>{
  const view=event.target.closest('[data-customer-view]');
  if (!view || modal?.type !== 'customer-detail') return;
  modal.customerView=view.dataset.customerView;
  for (const button of dialog.querySelectorAll('[data-customer-view]')) button.setAttribute('aria-pressed',String(button===view));
  for (const panel of dialog.querySelectorAll('[data-customer-panel]')) panel.hidden=panel.dataset.customerPanel!==modal.customerView;
});
dialog.addEventListener('input',(event)=> {
  if (modal?.type === 'store-settings') updateStoreProductControl(dialog, modal.editor, event);
  if(event.target.name==='roleMemberSearch'&&updateRoleMemberSearch(event))return;
  if(event.target.name==='archivedCashSearch'){updateArchivedCashFilters(event);return;}
  if(event.target.name==='bottleCustomerSearch'){updateBottleCustomerSearch(event);return;}
  if(event.target.name==='floorQueueSearch'){updateFloorQueueSearch(event);return;}
  if(modal?.type==='order'&&!event.isComposing)queueMicrotask(()=>{if(modal?.type==='order'&&dialog.open)persistOrderDraft();});
  if(modal?.type==='partial-refund-line'&&event.target.name?.startsWith('partialRefund_'))syncPartialRefundMix(modal.partialRefundChoices?.find(row=>row.quantity===modal.partialRefundExpected?.refundQuantity));
  if(modal?.type==='partial-refund-line'&&event.target.name==='partialRefundRow')syncPartialRefundRows(modal.partialRefundChoices?.find(row=>row.quantity===modal.partialRefundExpected?.refundQuantity));
  if(modal?.type==='partial-refund-line'&&event.target.name==='partialRefundTenderRow')syncPartialTenderRows(modal.partialRefundChoices?.find(row=>row.quantity===modal.partialRefundExpected?.refundQuantity));
  if(['ticket-split','ticket-merge','ticket-partial-settle'].includes(modal?.type))refreshTicketTransfer(event);
  if (modal?.type === 'seat' && event.target.name === 'arrivedAt') refreshSeatSet();
  if (!event.isComposing) updateCompanionSearch(event);
  updateGuideSearch(event);
  if (modal?.type === 'settled-ticket-contents') updateSettledContentsPreview(event.target.form);
  if (['order','edit-ticket-line'].includes(modal?.type)
    && ['quantity','linePrice','castIds','orderDiscountValue','orderServiceReason','orderTaxReason','orderDiscountReason'].includes(event.target.name)) updateOrderServicePreview();
  if (['extend','extend-overdue'].includes(modal?.type) && event.target.name === 'extensionPlanQuantity') updateExtensionMixPreview();
  if (modal?.type === 'accounting-settings' && event.target.name === 'csvValue') {
    event.target.closest('label').querySelector('[data-accounting-preview]').textContent = '例 ' + accountingCsvPreview(event.target.value);
  }
  updatePrintPreview(event.target);
  updateSeatCustomerSearch(event);
  refreshPaymentCorrection();
  if (modal?.type === 'settled-ticket-customer' && event.target.name === 'customerCorrectionReason') {
    modal.customerCorrectionReason = event.target.value;
    syncTicketCustomerSubmit();
  }
  updateOrderSearch(event);
  if (['paymentAmount','cashReceived','individualShare'].includes(event.target.name)) updatePaymentNote();
  if (event.target.name === 'depositAmount') updateDepositPreview();
  if (event.target.matches('[data-cash-denomination]')) updateCashDenominations();
  if (event.target.name==='actualCash') updateCashCloseDifference(event.target);
  for (const error of dialog.querySelectorAll('.form-error')) error.hidden = true;
});
dialog.addEventListener('submit',(event)=> {
  event.preventDefault();
  try {submitDialog(event.target);}
  catch (error) {showError(error.message);}
});
dialog.addEventListener('cancel',event=>{if(modal?.type==='order'&&!confirmOrderDeparture()||modal?.type==='cloud'&&cloudBusy&&cloudState.mfaEnrollment)event.preventDefault();});
window.addEventListener('beforeunload',event=>{
  const unsafe=modal?.type==='order'&&!modal.orderDraftFinished&&!committing&&hasOrderDraftContent(modal)&&!persistOrderDraft();
  if(unsafe||protectedDraftVault.pending>0){event.preventDefault();event.returnValue='';}
});
dialog.addEventListener('close',()=> {
  if (!dialog.open) {
    if(modal?.type==='cloud'&&!visibleDeviceLock){cloud.cancelMfa();dialog.replaceChildren();}
    if(['merchant-reconciliation','active-records','audit-log','role-members'].includes(modal?.type))dialog.replaceChildren();
    if(modal?.scopedCustomer)dialog.replaceChildren();
    activeBarcodeScan?.close();
    const wasOrder=modal?.type==='order';
    const wasCheckout=modal?.type==='settle';
    const registerClosed=modal?.registerClosed;
    const visitReturn=modal?.visitReturn,result=modal?.visitResult,floorPosition=modal?.floorPosition;
    const returnToFloor=modal?.returnToFloor;
    modal=null;
    const restored=!result&&!demoPractice&&visitReturn?.ticketId&&restoreVisit(visitReturn);
    const returnedToFloor=returnToFloor&&restored;
    const attentionOrigin=attentionReturn;
    if(returnedToFloor){mobileDetails=false;attentionReturn=null;}
    if((wasOrder||restored)&&!isDeviceLocked())render({preserveFocus:true});
    if (pendingStorage) {
      pendingStorage = false;
      if (!cloudState.store) { state = loadState(); syncFloorSelection(); render(); }
    }
    // Native dialog closure is asynchronous. If the operator has already
    // moved within the receipt panel, don't steal focus back to the opener.
    if(registerClosed){
      (app.querySelector('[data-register-result]')||app.querySelector('#workspace'))?.focus({preventScroll:true});
    }else if(result?.kind==='depart'&&result.status==='saved'&&page==='floor'&&result.scope===visitWorkspaceKey()){
      if(!focusAttention(attentionReturn))focusFloorTable(result.tableId);
      attentionReturn=null;
    }else if(returnedToFloor){
      if(!focusAttention(attentionOrigin,{scroll:false}))focusFloorTable(selected,{scroll:false});
    }else if(wasCheckout&&result?.status==='saved'&&mobileDetails){
      app.querySelector('.detail-dock [data-action="depart"]')?.focus({preventScroll:true});
    }else if(mobileDetails&&floorDetailIsOverlay()&&app.querySelector('.detail.mobile-visible')?.contains(document.activeElement)){/* keep the operator's current control */}
    else if (priorFocus?.isConnected) priorFocus.focus({preventScroll:true});
    else if(mobileDetails&&floorDetailIsOverlay()){
      const panel=app.querySelector('.detail.mobile-visible'),action=priorFocus?.dataset?.action,id=priorFocus?.dataset?.id;
      const scope=priorFocus?.closest('.detail-dock')?panel?.querySelector('.detail-dock'):panel;
      const equivalent=action&&[...(scope?.querySelectorAll('[data-action]')??[])].find(el=>el.dataset.action===action&&el.dataset.id===id&&el.dataset.product===priorFocus?.dataset?.product&&!el.disabled);
      const depart = wasCheckout && panel?.querySelector('.detail-dock [data-action="depart"]');
      (equivalent||depart||panel?.querySelector('.detail-mobile-close')||app.querySelector('#workspace'))?.focus({preventScroll:true});
    }else app.querySelector('#workspace')?.focus({preventScroll:true});
    restoreFloorPosition(floorPosition);
    priorFocus=null;
  }
});
document.addEventListener('keydown', (event) => {
  if(event.key==='Tab'&&!dialog.open&&!workspaceMenu.open&&mobileDetails&&floorDetailIsOverlay()){
    const panel=app.querySelector('.detail.mobile-visible');
    const controls=panel?[...panel.querySelectorAll('button:not(:disabled),summary,a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex="0"]')].filter(el=>el.getClientRects().length):[];
    if(controls.length){
      const first=controls[0],last=controls.at(-1),active=document.activeElement;
      if(!panel.contains(active)||event.shiftKey&&active===first||!event.shiftKey&&active===last){
        event.preventDefault();(event.shiftKey?last:first).focus({preventScroll:true});return;
      }
    }
  }
  if (event.key === 'Escape' && !workspaceMenu.open && !dialog.open && mobileDetails && floorDetailIsOverlay()) {
    closeFloorDetail();
  }
});
window.addEventListener('resize',fitDetailViewport,{passive:true});
window.addEventListener('hashchange',()=>{if(dialog.open&&modal?.type==='order'&&readPage()!==page){if(!confirmOrderDeparture()){history.replaceState(null,'',`#${page}`);return;}dialog.close();}page=readPage(); render();});
window.addEventListener('online',()=> { offlineRestartError = ''; void restoreCloud(); });
window.addEventListener('storage',(event)=>{
  if(event.key===demoOrderDraftKey&&!cloudState.store&&!demoPractice&&!dialog.open){render({preserveFocus:true});return;}
  if (event.key===deviceLockStorageKey || event.key===null) {
    persistentDeviceLock.check({shared:true});
    syncDeviceLockScreen();
  }
  if (event.key===cloudWorkspaceKey || event.key===deviceLockStorageKey || event.key===null) cloud.checkOfflineAccess();
  if (event.key!==storageKey && event.key!==legacyStorageKey) return;
  if (cloudState.store || demoPractice) return;
  if(dialog.open&&modal?.type==='guest-orders'&&!committing){state=loadState();pendingStorage=false;syncFloorSelection();render();paintDialog();return;}
  if (dialog.open) { pendingStorage = true; return; }
  state=loadState(); syncFloorSelection(); render({preserveFocus:true});
});

for (const name of ['pointerdown','keydown','wheel','click','submit']) {
  document.addEventListener(name,checkDeviceActivity,{capture:true,passive:false});
}
const checkDeviceReturn = () => {
  activeDeviceLock().check({shared:true});
  syncDeviceLockScreen();
};
document.addEventListener('visibilitychange',checkDeviceReturn);
window.addEventListener('pageshow',checkDeviceReturn);
window.addEventListener('beforeprint',()=>{ if (isDeviceLocked()) clearPrintOutput(); });
deviceLockScreen.addEventListener('submit',(event)=> {
  event.preventDefault();
  void unlockDeviceScreen(event.target,event.target.id==='device-mfa-form'?'mfa':event.target.id === 'device-recovery-form' ? 'email' : undefined);
});
deviceLockScreen.addEventListener('click',(event)=> {
  if(event.target.closest?.('[data-device-mfa-cancel]')){cloud.cancelMfa('device');deviceLockMessage='';syncDeviceLockScreen();return;}
  if (event.target.closest?.('[data-device-google]')) void unlockDeviceScreen(undefined,'google');
});
if (persistentDeviceLock.snapshot.enabled&&rememberedCloudStore()?.uid===persistentDeviceLock.snapshot.uid
  &&(navigator.onLine===false||protectedDraftVault.marked(persistentDeviceLock.snapshot.uid))) {
  persistentDeviceLock.lock();
}
checkDeviceReturn();
syncFloorSelection();
render();
void restoreCloud();
setInterval(()=> {
  if (activeDeviceLock().check().locked) { syncDeviceLockScreen(); return; }
  if (document.hidden) return;
  const now=Date.now();
  refreshDutyPanels(now);
  if (!cloudState.store && currentRole() !== 'cast') void syncDueLocalExtensions(now).catch((error) => {
    if (dialog.open) showError(error.message);
  });
  const minute=dateTime.format(now);
  if (minute!==lastMinute) {
    const clock=document.querySelector('#workspace-time');
    if (clock) clock.textContent=minute;
    lastMinute=minute;
    if((page==='kitchen'&&!kitchenPendingLine||page==='rotation'&&!rotationPending)&&hasWorkspace()&&!dialog.open)render({preserveFocus:true});
  }
  if (page==='floor' && hasWorkspace()) {
    const autoNotices = cloudState.coldOffline ? [] : getAutoExtensionNotices(state,now);
    const visitEndNotices = getVisitEndNotices(state,now,autoNotices);
    const noticesChanged = autoNoticesKey(autoNotices) !== lastAutoExtensionNotices
      || visitEndNoticesKey(visitEndNotices) !== lastVisitEndNotices;
    if (noticesChanged || (!dialog.open && (()=>{const lookup=createFloorLookup(state,now);return state.tables.map(table=>lookup.status(table.id)).join('|');})()!==lastStatuses)) {
      render({preserveFocus:true});
      return;
    }
    for (const time of app.querySelectorAll('[data-ends]')) time.textContent=visitCountdown(Number(time.dataset.ends),now);
    for (const countdown of app.querySelectorAll('[data-auto-extension-deadline]')) {
      countdown.textContent = formatAutoExtensionCountdown(Number(countdown.dataset.autoExtensionDeadline),now);
    }
  }
},1000);
