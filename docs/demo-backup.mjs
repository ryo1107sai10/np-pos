import {validMenuPriceHistory} from './menu-price-history.mjs';
import {validCalculationRuleHistory} from './calculation-settings.mjs';
import {validCloseEvidenceSnapshot} from './close-evidence.mjs';
import {validateStocktakeApprovalSnapshot} from './stocktake-approval.mjs';
import {validIndividualCheckoutSnapshot} from './individual-checkout.mjs';
import {validSameTableCheckoutSnapshot} from './ticket-transfer.mjs';
import {validIndividualReceiptHistory,isValidPrintDocument} from './print-domain.mjs';
import { validTerminalPaymentSnapshot } from './terminal-payments.mjs';
import { getSettlementPaymentFees } from './engine.mjs';
import { validatePayrollCarrySnapshot } from './payroll.mjs';
import {validRefundApprovalSnapshot} from './refund-approval.mjs';
import { validCouponsSnapshot } from './coupons.mjs';
import {validBundleSnapshot} from './menu-bundles.mjs';
import {validSeatPricingLine} from './seat-pricing.mjs';
import { validCustomerRankSettings } from './customer-rank-settings.mjs';
import { validAlertThresholds } from './operational-alerts.mjs';
import { validHelpCompensationSnapshot } from './help-compensation.mjs';
import { validProfitSnapshot } from './profit-analysis.mjs';
import {validMenuOptionSnapshot} from './menu-options.mjs';
import {validMenuSoldOutSnapshot} from './menu-availability.mjs';
import {validOperationalAlertReviews} from './operational-alerts.mjs';
import {validKitchenLine} from './kitchen.mjs';
import {validPartialRefundLedger} from './partial-refund.mjs';
import { recalculatedPartialReceipt } from './engine.mjs';
import {validateProcurementSnapshot} from './procurement.mjs';
import { exportStoreConfiguration, parseStoreConfiguration, quote, summary } from './engine.mjs';
import { normalizeAttendanceSnapshot, normalizePayrollSnapshot } from './payroll.mjs';
import { validateCastAttendanceSnapshot } from './cast-self.mjs';
import { validateShiftsSnapshot } from './shifts.mjs';
import { normalizeRolePolicy } from './role-policy.mjs';
import { normalizeStaffLabor } from './labor-workspace.mjs';
import { isCustomerAnniversaries } from './customers.mjs';
import { isValidOrderLineDiscountSnapshot } from './order-line-discount.mjs';
import { isValidFloorBookingsSnapshot } from './floor-queue.mjs';
import { validCommissionCampaignsSnapshot,validLineCampaignSnapshot,validCampaignLineSources } from './commission-campaigns.mjs';
import {validRotationNgSnapshot} from './rotation-ng.mjs';

const format = 'np-pos.demo-backup';
export const demoBackupMaxBytes = 12 * 1024 * 1024;
const invalid = 'NP POSデモのバックアップJSONを読み取れません。';
const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const identified = (rows) => Array.isArray(rows) && rows.every((row)=>record(row) && typeof row.id === 'string' && row.id)
  && new Set(rows.map(({id})=>id)).size === rows.length;
const date = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;

function validateDemoSnapshot(state) {
  if (!record(state) || !record(state.day) || !date(state.day.date) || !['open','closed'].includes(state.day.status)
    || !['tables','tickets','stock','menu','cast','movements'].every((key)=>identified(state[key]))
    || !Number.isSafeInteger(state.nextId) || state.nextId <= 0 || !Number.isSafeInteger(state.nextTicket) || state.nextTicket <= 0
    || !Array.isArray(state.closedDays) || !state.closedDays.every((row)=>record(row) && date(row.date)
      && (row.ticketSnapshots === undefined || identified(row.ticketSnapshots)))
    || !['customers','receivables','cashMovements','cancelledSettlements','auditLog','printDocuments'].every((key)=>
      state[key] === undefined || identified(state[key]))) throw new Error(invalid);
  try {
    if (new Set(state.closedDays.map(({date})=>date)).size !== state.closedDays.length) throw new Error(invalid);
    if(!validCloseEvidenceSnapshot(state)||!validCalculationRuleHistory(state)||!validMenuPriceHistory(state)||!validRotationNgSnapshot(state))throw new Error(invalid);
    if (state.customers?.some(({anniversaries})=>!isCustomerAnniversaries(anniversaries))) throw new Error(invalid);
    parseStoreConfiguration(JSON.stringify(exportStoreConfiguration(state)));
    if (state.rolePolicy !== undefined) normalizeRolePolicy(state.rolePolicy);
    if (state.staffLabor !== undefined) normalizeStaffLabor(state.staffLabor);
    validateShiftsSnapshot(state);
    validateProcurementSnapshot(state);
    validateStocktakeApprovalSnapshot(state);
    if(!validCouponsSnapshot(state)||!validProfitSnapshot(state)||!validAlertThresholds(state.alertThresholds)||!validCustomerRankSettings(state.customerRankSettings))throw new Error(invalid);
    if(!validMenuSoldOutSnapshot(state))throw new Error(invalid);
    validateCastAttendanceSnapshot(state);
    normalizeAttendanceSnapshot(state);
    if(!validHelpCompensationSnapshot(state))throw new Error(invalid);
    if(!validRefundApprovalSnapshot(state))throw new Error(invalid);
    validatePayrollCarrySnapshot(state);
    normalizePayrollSnapshot(state);
    if(!validTerminalPaymentSnapshot(state,{quote,fees:getSettlementPaymentFees}))throw new Error(invalid);
    const tickets = [...state.tickets,...state.closedDays.flatMap(({ticketSnapshots})=>ticketSnapshots ?? []),
      ...(state.cancelledSettlements ?? []).map(({receipt})=>receipt)];
    if(!tickets.every(validIndividualCheckoutSnapshot)||!validIndividualReceiptHistory(state)||!(state.printDocuments??[]).every(isValidPrintDocument)||!validSameTableCheckoutSnapshot(state))throw new Error(invalid);
    if(!validOperationalAlertReviews(state.operationalAlertReviews)||tickets.some(ticket=>(ticket.lines??[]).some(line=>!validKitchenLine(line))))throw new Error(invalid);
    if (!validPartialRefundLedger(state,recalculatedPartialReceipt)||!isValidFloorBookingsSnapshot(state,tickets)||!validCommissionCampaignsSnapshot(state)||!validCampaignLineSources(state,tickets)
      ||tickets.some(ticket=>(ticket?.lines??[]).some(line=>!validLineCampaignSnapshot(line)||!validMenuOptionSnapshot(line)||!validBundleSnapshot(line)||!validSeatPricingLine(line)))) throw new Error(invalid);
    if (tickets.some((ticket)=>(ticket?.lines ?? []).some((line)=>!isValidOrderLineDiscountSnapshot(line)))) {
      throw new Error(invalid);
    }
    for (const ticket of state.tickets) quote(state,ticket.id);
    summary(state);
  } catch { throw new Error(invalid); }
}

async function digest(payload) {
  const buffer = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(payload)));
  return [...new Uint8Array(buffer)].map((byte)=>byte.toString(16).padStart(2,'0')).join('');
}

export async function writeDemoBackup(state, now = Date.now()) {
  const snapshot = structuredClone(state);
  validateDemoSnapshot(snapshot);
  const payload = {format,version:1,savedAt:new Date(now).toISOString(),snapshot};
  return JSON.stringify({...payload,sha256:await digest(payload)});
}

export async function readDemoBackup(text) {
  let file;
  try { file = JSON.parse(text); }
  catch { throw new Error(invalid); }
  if (!record(file) || file.format !== format) throw new Error(invalid);
  if (file.version !== 1) throw new Error('このバックアップ形式には対応していません。');
  const {savedAt,snapshot,sha256} = file;
  if (typeof savedAt !== 'string' || !Number.isFinite(Date.parse(savedAt)) || new Date(savedAt).toISOString() !== savedAt
    || typeof sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(sha256)) throw new Error(invalid);
  if (sha256 !== await digest({format,version:1,savedAt,snapshot})) {
    throw new Error('バックアップが変更または破損しています。書き出したファイルを選んでください。');
  }
  validateDemoSnapshot(snapshot);
  return {savedAt,snapshot};
}
