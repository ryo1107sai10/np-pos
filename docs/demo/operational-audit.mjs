import {menuPriceBook} from './menu-price-history.mjs';
import {castRateBook} from './cast-rate-history.mjs';
import {stocktakeApprovalCommands,stocktakeEntries,stocktakeApprovalEnabled} from './stocktake-approval.mjs';
import { terminalPaymentCommands,getTerminalPlan,openTerminalPlan } from './terminal-payments.mjs';
import { refundApprovalCommands,refundApprovalEntry,refundApprovalEnabled } from './refund-approval.mjs';
import { getCustomerRankSettings } from './customer-rank-settings.mjs';
import { couponActions, getCoupon, couponForCode, couponAuditValues } from './coupons.mjs';
import { isHelpCompensationCommand } from './help-compensation.mjs';
import {guestActions} from './guest-orders.mjs';
import {isMenuSoldOut} from './menu-availability.mjs';
import {isProcurementCommand,getProcurement,receivedQuantity} from './procurement.mjs';
import { getAutoExtensionSettings, getTableAutoExtensionEnabled, isVisitAutoExtensionPaused } from './auto-extension.mjs';
import { depositGrossAmount, getCardFeeSettings } from './card-fee.mjs';
import { bottleKeepFacts, findSettledCustomerTicket } from './customers.mjs';
import { rotationNgIdsForCustomer } from './rotation-ng.mjs';
import { getStoreSettings } from './store-settings.mjs';
import { getReceivableBalance, getReceivableStatus } from './receivables.mjs';
import { cashMovementCategories, cashMovementKinds, getCashMovement } from './cash-ledger.mjs';
import { getPrintSettings, printDocumentKinds,printDeliveryStatus,printDeliveryStatuses } from './print-domain.mjs';
import { getPayrollDraft, getPayrollRates, getPayrollSettings, getPayrollTemplateAssignment, getPayrollTemplates, isDailyPayCommand, isPayrollCommand } from './payroll.mjs';
import { getStaffLabor, isStaffLaborCommand } from './labor-workspace.mjs';
import { getStaffPayrollDraft, isStaffPayrollCommand } from './staff-payroll.mjs';
import { attendanceBatchSnapshot } from './attendance-batch.mjs';
import { isCastAttendanceReview, linkedCastForActor } from './cast-self.mjs';
import { getCalculationSettings,calculationRuleAt } from './calculation-settings.mjs';
import { getOrderLineDiscountAmount } from './order-line-discount.mjs';
import { getEmployeeProfile } from './payroll-records.mjs';
import { getCastDutyMode } from './cast-duty.mjs';
import { getFloorBooking, isFloorBookingCommand } from './floor-queue.mjs';
import { isCommissionCampaignCommand } from './commission-campaigns.mjs';

const ticketActions = new Set([
  'discount', 'approveDiscount', 'rejectDiscount', 'settle', 'cancelSettlement', 'reopenTicket',
  'cancelLine', 'void', 'deposit','editDeposit','cancelDeposit', 'extendOverdue',
  'seat', 'order', 'move', 'extend', 'serve', 'kitchenStage', 'depart', 'editTicketLine', 'cancelTicketExtension',
]);
const settingActions = new Set(['saveLayout', 'importLayout', 'saveStoreSettings', 'importStoreConfiguration']);
const customerActions = new Set(['saveCustomer', 'linkCustomer', 'mergeCustomers', 'importCustomers']);

const sameValue = (first, second) => JSON.stringify(first) === JSON.stringify(second);

function textReason(value) {
  return typeof value === 'string' ? value.trim().slice(0, 120) : '';
}

function target(kind, id, label) {
  return { kind, id, label };
}

function changedRecords(previous, latest) {
  const before = [];
  const after = [];
  const previousById = new Map(previous.map((row) => [row.id, row]));
  const latestById = new Map(latest.map((row) => [row.id, row]));
  for (const id of new Set([...previousById.keys(), ...latestById.keys()])) {
    const oldRow = previousById.get(id);
    const newRow = latestById.get(id);
    if (sameValue(oldRow, newRow)) continue;
    if (!oldRow || !newRow) {
      before.push(oldRow ?? { id, name: newRow.name, present: false });
      after.push(newRow ?? { id, name: oldRow.name, present: false });
      continue;
    }
    const oldChanges = { id, name: oldRow.name };
    const newChanges = { id, name: newRow.name };
    for (const field of new Set([...Object.keys(oldRow), ...Object.keys(newRow)])) {
      if (field === 'name' || sameValue(oldRow[field], newRow[field])) continue;
      oldChanges[field] = oldRow[field] ?? null;
      newChanges[field] = newRow[field] ?? null;
    }
    before.push(oldChanges);
    after.push(newChanges);
  }
  return { before, after };
}

function auditSettings(before, after, action) {
  const beforeInfo = {};
  const afterInfo = {};
  const oldSettings = getStoreSettings(before);
  const newSettings = getStoreSettings(after);
  for (const key of ['menu', 'cast', 'stock']) {
    const changes = changedRecords(oldSettings[key], newSettings[key]);
    if (changes.before.length) {
      // Photo audit records describe the change without copying base64 payloads.
      const describe=rows=>rows.map(row=>Object.hasOwn(row,'productImage')?{...row,productImage:row.productImage?`登録済み（${row.productImage.length}文字）`:'未登録'}:row);
      beforeInfo[key] = key==='menu'?describe(changes.before):changes.before;
      afterInfo[key] = key==='menu'?describe(changes.after):changes.after;
    }
  }
  const tableFields = ({ id, name, area, capacity, x, y }) => ({ id, name, area, capacity, x, y });
  const tableChanges = changedRecords(before.tables.map(tableFields), after.tables.map(tableFields));
  if (tableChanges.before.length) {
    beforeInfo.tables = tableChanges.before;
    afterInfo.tables = tableChanges.after;
  }
  if (!sameValue(before.layoutAreas, after.layoutAreas)) {
    beforeInfo.areas = before.layoutAreas ?? [...new Set(before.tables.map(({ area }) => area))];
    afterInfo.areas = after.layoutAreas ?? [...new Set(after.tables.map(({ area }) => area))];
  }
  const previousCalculation = getCalculationSettings(before);
  const nextCalculation = getCalculationSettings(after);
  if (!sameValue(previousCalculation,nextCalculation)) {
    beforeInfo.calculationSettings = previousCalculation;
    afterInfo.calculationSettings = nextCalculation;
  }
  const newCalculationRules=after.calculationRuleHistory?.versions?.slice(before.calculationRuleHistory?.versions?.length??0)??[];
  if(newCalculationRules.length){beforeInfo.calculationVersions=before.calculationRuleHistory?.versions?.length??0;afterInfo.calculationVersions={count:after.calculationRuleHistory.versions.length,added:newCalculationRules.map(({id,effectiveFrom})=>({id,effectiveFrom}))};}
  const addedPrices=(after.menuPriceHistory??[]).flatMap(book=>book.versions.slice(menuPriceBook(before,book.menuId)?.versions.length??0));
  if(addedPrices.length){beforeInfo.menuPriceVersions=[];afterInfo.menuPriceVersions=addedPrices.map(({id,menuId,effectiveFrom,price})=>({id,menuId,effectiveFrom,price}));}
  const addedRates=(after.castRateHistory??[]).flatMap(book=>book.versions.slice(castRateBook(before,book.castId)?.versions.length??0));
  if(addedRates.length){beforeInfo.castRateVersions=[];afterInfo.castRateVersions=addedRates.map(({id,castId,effectiveFrom,override})=>({id,castId,effectiveFrom,override}));}
  if ((before.bulkExtensionEnabled !== false) !== (after.bulkExtensionEnabled !== false)) {
    beforeInfo.bulkExtensionEnabled = before.bulkExtensionEnabled !== false;
    afterInfo.bulkExtensionEnabled = after.bulkExtensionEnabled !== false;
  }
  if (!sameValue(before.seatPricing,after.seatPricing)) { beforeInfo.seatPricing=before.seatPricing??null;afterInfo.seatPricing=after.seatPricing??null; }
  const campaigns=changedRecords(before.commissionCampaigns??[],after.commissionCampaigns??[]);
  if (campaigns.before.length) { beforeInfo.commissionCampaigns=campaigns.before;afterInfo.commissionCampaigns=campaigns.after; }
  if (!sameValue(before.customerRankSettings,after.customerRankSettings)) {
    beforeInfo.customerRankSettings=getCustomerRankSettings(before);afterInfo.customerRankSettings=getCustomerRankSettings(after);
  }
  if (!Object.keys(beforeInfo).length) return null;
  return {
    target: target('settings', null, '店舗設定'), before: beforeInfo, after: afterInfo,
    reason: textReason(action.reason) || (action.type.startsWith('import') ? '設定ファイルの読み込み' : '店舗設定を更新'),
  };
}

function auditPayments(rows = [], isDeposit = false) {
  return rows.map(({method,amount,brandName,feeWaived,waivedFeeRate,cardFee,cardFeeRateBps,memo}) => ({
    method,amount,...(brandName && {brandName}),...(feeWaived && {feeWaived,waivedFeeRate}),
    ...(cardFee && (brandName || isDeposit) && {cardFee,cardFeeRateBps}),
    ...(cardFee && isDeposit && {grossAmount:depositGrossAmount({amount,cardFee})}),...(memo && {memo}),
  }));
}

function ticketValues(ticket) {
  const result = {
    status: ticket.status, tableIds: ticket.tableIds, discount: ticket.discount,
    ...(ticket.coupon&&{coupon:ticket.coupon}),
    ...(ticket.terminalPlanId&&{terminalPlanId:ticket.terminalPlanId}),
    ...(ticket.individualCheckout&&{individualCheckout:ticket.individualCheckout}),
    deposits: auditPayments(ticket.deposits,true), payments: auditPayments(ticket.payments),
  };
  if (ticket.cashTender) result.cashTender = ticket.cashTender;
  if (ticket.settlement) {
    result.total = ticket.settlement.total;
    if (ticket.settlement.cardFee) {
      const {cardFee, cardFeeTax, cardFeeRateBps} = ticket.settlement;
      Object.assign(result,{cardFee,cardFeeTax,cardFeeRateBps});
    }
    result.commission = (ticket.settlement.commission ?? []).map(({ castId, amount, points }) => ({ castId, amount, points }));
  }
  return result;
}

function auditMovements(before, after) {
  const count = after.movements.length - before.movements.length;
  return after.movements.slice(0, count).map(({ stockId, stockName, quantity, unit, cost }) => ({
    stockId, name: stockName, quantity, unit, cost,
  }));
}

function auditPurchaseCash(state, id) {
  const payment = getCashMovement(state,id);
  if (!payment) return null;
  const {amount,destination,voidedAt} = payment;
  return {cashMovementId:payment.id,amount,destination,...(voidedAt != null && {voidedAt})};
}

function auditLine({id,name,quantity,price,total,castIds,castNames,cancelledAt,providedAt,kitchenStartedAt,kitchenReadyAt,serviceExcluded,taxRate,originalTaxRate,lineDiscount,commissionCampaign,seatPricing,menuPriceBasis,castRateVersionIds}) {
  return {id,name,quantity,price,amount:total,castNames:castNames ?? castIds,
    ...(cancelledAt && {cancelledAt}),...(providedAt && {providedAt}),...(kitchenStartedAt&&{kitchenStartedAt}),...(kitchenReadyAt&&{kitchenReadyAt}),
    ...(seatPricing&&{seatPricing}),
    ...(commissionCampaign&&{commissionCampaignIds:commissionCampaign.rows.map(row=>row.id)}),
    ...(menuPriceBasis&&{menuPriceBasis}),
    ...(castRateVersionIds&&{castRateVersionIds}),
    ...(originalTaxRate !== undefined && {taxRate,originalTaxRate}),
    ...(lineDiscount && {lineDiscount:{kind:lineDiscount.kind,amount:getOrderLineDiscountAmount({total,lineDiscount}),
      ...(lineDiscount.kind === 'percent' && {lineDiscountRateBps:lineDiscount.value})}}),
    ...(serviceExcluded === true && {serviceExcluded:true})};
}

function auditTicket(before, after, action) {
  if (action.type === 'seat') {
    const current = after.tickets.at(-1);
    return { target:target('ticket',current.id,`伝票 No. ${current.number}`),before:null,
      after:{guests:current.guests,tableIds:current.tableIds,arrivedAt:current.createdAt,endsAt:current.endsAt,
        ...(current.floorBookingId && {bookingId:current.floorBookingId,bookingStatus:'seated'}),
        ...(current.companionCustomerIds?.length && {companionCustomerIds:current.companionCustomerIds}),
        lines:current.lines.map(auditLine)},reason:current.floorBookingId?'予約・待機から来店を登録':'来店を登録' };
  }
  const previous = before.tickets.find(({ id }) => id === action.ticketId);
  const current = after.tickets.find(({ id }) => id === action.ticketId);
  if (!previous || !current) return null;
  const oldValues = ticketValues(previous);
  const newValues = ticketValues(current);
  if (['settle','void','depart'].includes(action.type)) {
    const assigned = (previous.castRotation ?? []).filter(({endedAt}) => endedAt === null);
    if (assigned.length) {
      const ids = new Set(assigned.map(({id}) => id));
      oldValues.castRotation = assigned;
      newValues.castRotation = current.castRotation.filter(({id}) => ids.has(id));
    }
  }
  let auditAction = action.type;
  let reason = textReason(action.reason);
  if (action.type === 'settle' || action.type === 'cancelSettlement') {
    const oldReceivable = before.receivables?.find(({ ticketId, cancelledAt }) => ticketId === current.id && cancelledAt == null);
    const receivable = action.type === 'settle'
      ? after.receivables?.find(({ ticketId, cancelledAt }) => ticketId === current.id && cancelledAt == null)
      : after.receivables?.find(({ id }) => id === oldReceivable?.id);
    if (receivable) {
      const { id, dueDate, amount, cancelledAt, creditOverride } = receivable;
      if (oldReceivable) oldValues.receivable = { id, dueDate, amount, cancelledAt: oldReceivable.cancelledAt };
      newValues.receivable = { id, dueDate, amount, cancelledAt };
      if (creditOverride) newValues.receivable.creditOverride = creditOverride;
      if (action.type === 'settle' && creditOverride) reason = creditOverride.reason;
    }
  }
  if (['discount', 'approveDiscount', 'rejectDiscount'].includes(action.type)) {
    oldValues.discountRequest = previous.discountRequest ?? null;
    newValues.discountRequest = current.discountRequest ?? null;
    oldValues.discountDetails = previous.discountDetails ?? null;
    newValues.discountDetails = current.discountDetails ?? null;
    if (action.type === 'discount' && current.discountRequest) auditAction = 'discountRequest';
    reason ||= previous.discountRequest?.reason ?? '';
  }
  if (action.type === 'cancelLine') {
    const line = previous.lines.find(({ id }) => id === action.lineId);
    oldValues.line = { id: line.id, name: line.name, quantity: line.quantity, amount: line.total };
    newValues.line = { ...oldValues.line, cancelled: true };
  }
  if (action.type === 'order' || action.type === 'extend') {
    newValues.lines = current.lines.slice(previous.lines.length).map((line,index) => ({
      ...auditLine(line),
      ...(action.type === 'order' && line.originalTaxRate !== undefined
        && {taxOverrideReason:textReason(action.items[index].taxOverrideReason)}),
      ...(action.type === 'order' && line.serviceExcluded === true
        && {serviceExclusionReason:textReason(action.items[index].serviceExclusionReason)}),
      ...(action.type === 'order' && line.lineDiscount
        && {lineDiscountReason:textReason(action.items[index].lineDiscount.reason)}),
    }));
    if (action.type === 'extend') {
      oldValues.endsAt = previous.endsAt;
      newValues.endsAt = current.endsAt;
    }
  }
  if (action.type === 'editTicketLine' || action.type === 'serve' || action.type === 'kitchenStage') {
    const oldLine = previous.lines.find(({id}) => id === action.lineId);
    const newLine = current.lines.find(({id}) => id === action.lineId);
    oldValues.line = auditLine(oldLine);
    newValues.line = auditLine(newLine);
    if (action.type === 'editTicketLine' && oldLine.taxRate !== newLine.taxRate) {
      oldValues.line.taxRate = oldLine.taxRate;
      newValues.line.taxRate = newLine.taxRate;
    }
    if (action.type === 'editTicketLine' && oldValues.line.serviceExcluded !== newValues.line.serviceExcluded) {
      oldValues.line.serviceExcluded = oldValues.line.serviceExcluded === true;
      newValues.line.serviceExcluded = newValues.line.serviceExcluded === true;
    }
    if (action.type === 'editTicketLine' && !sameValue(oldValues.line.lineDiscount,newValues.line.lineDiscount)) {
      oldValues.line.lineDiscount ??= null;
      newValues.line.lineDiscount ??= null;
      newValues.line.lineDiscountReason = textReason(action.lineDiscount?.reason ?? action.reason);
    }
  }
  if (action.type === 'cancelTicketExtension') {
    const reversed = current.lines.filter((line,index) => line.cancelledAt !== previous.lines[index].cancelledAt);
    const ids = new Set(reversed.map(({id})=>id));
    oldValues.lines = previous.lines.filter(({id})=>ids.has(id)).map(auditLine);
    newValues.lines = reversed.map(auditLine);
    oldValues.endsAt = previous.endsAt;
    newValues.endsAt = current.endsAt;
  }
  if (action.type === 'extendOverdue') {
    oldValues.endsAt = previous.endsAt;
    newValues.endsAt = current.endsAt;
    newValues.extensionCount = action.expectedCount;
    newValues.extensionPlan = current.lines[previous.lines.length].name;
    if (action.plans !== undefined) newValues.lines = current.lines.slice(previous.lines.length).map(auditLine);
    reason = '超過時間の延長を一括登録';
  }
  const stock = auditMovements(before, after);
  if (stock.length) newValues.stockMovements = stock;
  return {
    action: auditAction, target: target('ticket', current.id, `伝票 No. ${current.number}`),
    before: oldValues, after: newValues, reason: reason || {
      settle: '会計を確定', deposit: '前受金を登録', cancelDeposit: '前受金を取り消し', void: '伝票を取り消し',
      order:'注文を登録',move:'使用卓を変更',extend:'延長を登録',serve:'提供済みに変更',kitchenStage:'厨房の提供状況を変更',depart:'退店を登録',
    }[action.type] || '',
  };
}

function auditTicketDetails(before, after, action) {
  const previous = before.tickets.find(({ id }) => id === action.ticketId);
  const current = after.tickets.find(({ id }) => id === action.ticketId);
  if (!previous || !current) return null;
  if (action.type === 'adjustPersonalSales') {
    const { id, castName, salesBefore, salesAfter, amount, reason } = current.personalSalesAdjustments.at(-1);
    return { target:target('ticket',current.id,`伝票 No. ${current.number}`),
      before:{castName,personalSales:salesBefore},
      after:{castName,personalSales:salesAfter,adjustmentAmount:amount,adjustmentId:id}, reason };
  }
  if (action.type === 'adjustTicketGuests') {
    return { target:target('ticket',current.id,`伝票 No. ${current.number}`),
      before:{guests:previous.guests,admittedGuests:previous.admittedGuests ?? previous.guests},
      after:{guests:current.guests,admittedGuests:current.admittedGuests,guestChangeMode:action.mode}, reason:textReason(action.reason) };
  }
  if (action.type === 'adjustTicketEnd' && action.startsAt !== undefined) {
    const beforeTimes = {startsAt:previous.setStartedAt ?? previous.createdAt,endsAt:previous.endsAt};
    const afterTimes = {startsAt:current.setStartedAt ?? current.createdAt,endsAt:current.endsAt};
    return sameValue(beforeTimes,afterTimes) ? null : {target:target('ticket',current.id,`伝票 No. ${current.number}`),
      before:beforeTimes,after:afterTimes,reason:textReason(action.reason)};
  }
  const memo = action.type === 'saveTicketNote';
  const key = memo ? 'note' : action.type==='setCheckoutRequest' ? 'checkoutRequestedAt' : 'endsAt';
  const oldValue = previous[key] ?? null;
  const newValue = current[key] ?? null;
  if (oldValue === newValue) return null;
  return { target:target('ticket',current.id,`伝票 No. ${current.number}`), before:{[key]:oldValue}, after:{[key]:newValue},
    reason:memo ? (newValue ? '伝票メモを保存' : '伝票メモを解除')
      : action.type==='setCheckoutRequest' ? (action.requested?'会計依頼を記録':'会計依頼を取り消し') : textReason(action.reason) };
}

function auditCustomers(before, after, action) {
  const previous = before.customers ?? [];
  const latest = after.customers ?? [];
  if (action.type === 'importCustomers') {
    return { target: target('customers', null, '顧客台帳'), before: { count: previous.length },
      after: { count: latest.length }, reason: '顧客CSVを取り込み' };
  }
  if (action.type === 'mergeCustomers') {
    const source = previous.find(({ id }) => id === action.sourceId);
    const previousDestination = previous.find(({id})=>id===action.targetId);
    const destination = latest.find(({ id }) => id === action.targetId);
    return { target: target('customer', destination.id, destination.name),
      before: { sourceId: source.id, sourceName: source.name,
        customerNgCastIds:rotationNgIdsForCustomer(previous,source.id,'customer'),castNgCustomerIds:rotationNgIdsForCustomer(previous,source.id,'cast'),
        destinationCustomerNgCastIds:rotationNgIdsForCustomer(previous,previousDestination.id,'customer'),destinationCastNgCustomerIds:rotationNgIdsForCustomer(previous,previousDestination.id,'cast') },
      after: { destinationId: destination.id,customerNgCastIds:rotationNgIdsForCustomer(after,destination.id,'customer'),
        castNgCustomerIds:rotationNgIdsForCustomer(after,destination.id,'cast') },
      reason: textReason(action.reason) };
  }
  if (action.type === 'linkCustomer') {
    const customer = latest.find(({ id }) => id === action.customerId);
    return { target: target('customer', customer.id, customer.name), before: { ticketId: action.ticketId, customerId: null },
      after: { ticketId: action.ticketId, customerId: customer.id }, reason: '過去の伝票を顧客に紐づけ' };
  }
  const oldCustomer = previous.find(({ id }) => id === action.customerId);
  const newCustomer = oldCustomer ? latest.find(({ id }) => id === oldCustomer.id) : latest.at(-1);
  if(action.bottleOperation){
    const {kind,slot,reason}=action.bottleOperation;
    const label={register:'キープボトルを登録',update:'ボトルの残量を更新',correct:'キープボトルを訂正',discard:'キープボトルを廃棄'}[kind];
    const oldBottle=kind==='register'?null:oldCustomer.bottleKeeps[slot];
    const newBottle=kind==='register'?newCustomer.bottleKeeps.at(-1):kind==='discard'?null:newCustomer.bottleKeeps[slot];
    return {target:target('customer',newCustomer.id,newCustomer.name),
      before:{bottle:bottleKeepFacts(oldBottle)},after:{bottle:bottleKeepFacts(newBottle),bottleAction:label},
      reason:reason?textReason(reason):label};
  }
  const oldRotationNgs={customerNgCastIds:oldCustomer?rotationNgIdsForCustomer(before,oldCustomer.id,'customer'):[],
    castNgCustomerIds:oldCustomer?rotationNgIdsForCustomer(before,oldCustomer.id,'cast'):[]};
  const newRotationNgs={customerNgCastIds:rotationNgIdsForCustomer(after,newCustomer.id,'customer'),
    castNgCustomerIds:rotationNgIdsForCustomer(after,newCustomer.id,'cast')};
  const changedFields = ['name', 'kana', 'phone', 'birthday', 'castId', 'memo', 'flagged', 'creditEnabled',
    'creditLimit', 'bottleKeeps','email','receiptRecipient','daysOff','tags','photo','anniversaries','customerNgCastIds','castNgCustomerIds']
    .filter((key) => !sameValue(oldCustomer ? oldCustomer[key] ?? oldRotationNgs[key] : undefined,
      Object.hasOwn(newRotationNgs,key)?newRotationNgs[key]:newCustomer[key]));
  if (!changedFields.length) return null;
  const auditFields = ['name', 'castId', 'flagged', 'creditEnabled', 'creditLimit','customerNgCastIds','castNgCustomerIds'].filter((key) => changedFields.includes(key));
  const auditProfile = (customer,rotationNgs) => customer
    ? Object.fromEntries(auditFields.map((key) => [key, rotationNgs[key] ?? customer[key] ?? null])) : { present: false };
  return { action: 'saveCustomer', target: target('customer', newCustomer.id, newCustomer.name),
    before: auditProfile(oldCustomer,oldRotationNgs), after: { ...auditProfile(newCustomer,newRotationNgs), changedFields },
    reason: oldCustomer ? '顧客情報を更新' : '顧客を登録' };
}

function auditTicketCustomer(before, after, action) {
  const { ticketId } = action;
  const correction = action.type === 'correctSettledTicketCustomer';
  const findVisit = (state) => correction ? findSettledCustomerTicket(state, ticketId)
    : { ticket: state.tickets.find(({ id }) => id === ticketId) };
  const previous = findVisit(before)?.ticket;
  const { ticket: current, date } = findVisit(after) ?? {};
  if (!previous || !current) return null;
  const customerLink = (ticket) => ({
    customerId: ticket.customerId ?? null,
    customerName: typeof ticket.customer === 'string' ? ticket.customer || null : null,
  });
  const oldLink = customerLink(previous);
  const newLink = customerLink(current);
  if (sameValue(oldLink, newLink)) return null;
  const entry = { target: target('ticket', current.id, `伝票 No. ${current.number}`), before: oldLink, after: newLink };
  if (correction) {
    const loan = before.receivables?.find((row) => row.ticketId === ticketId && row.cancelledAt == null);
    const updatedLoan = loan && after.receivables.find(({ id }) => id === loan.id);
    if (updatedLoan && updatedLoan.customerId !== loan.customerId) {
      const receivableDetails = (row) => ({ id: row.id, customerId: row.customerId, balance: getReceivableBalance(row) });
      oldLink.receivable = receivableDetails(loan);
      newLink.receivable = receivableDetails(updatedLoan);
    }
    return { ...entry, businessDate: date, reason: textReason(action.reason) };
  }
  const reason = !newLink.customerId ? '顧客のひもづけを解除'
    : oldLink.customerId || oldLink.customerName ? '顧客のひもづけを変更' : '顧客をひもづけ';
  return { ...entry, reason };
}

function auditPaymentCorrection(before, after, action) {
  const { ticketId } = action;
  const original = findSettledCustomerTicket(before, ticketId);
  const corrected = findSettledCustomerTicket(after, ticketId);
  if (!original || !corrected) return null;
  const { ticket, date } = corrected;
  const activeReceivable = (state) => state.receivables?.find((row) => row.ticketId === ticketId && row.cancelledAt == null);
  const oldReceivable = activeReceivable(before);
  const newReceivable = activeReceivable(after) ?? (oldReceivable && after.receivables?.find(({ id }) => id === oldReceivable.id));
  const values = (state, visit, loan) => {
    const { total, cardFee } = visit.settlement ?? ticket.settlement;
    const result = { total, payments: auditPayments(visit.payments) };
    if (visit.cashTender) result.cashTender = visit.cashTender;
    if (cardFee) result.cardFee = cardFee;
    if (oldReceivable || newReceivable) {
      result.receivable = loan ? {
        amount: loan.amount, balance: getReceivableBalance(loan),
        collected: loan.collections.reduce((sum, row) => sum + row.amount, 0),
        dueDate: loan.dueDate, status: getReceivableStatus(loan, state.day.date),
        ...(loan.creditOverride ? { creditOverride: loan.creditOverride } : {}),
      } : null;
    }
    const report = state.closedDays.find((day) => day.date === date);
    if (report) {
      const { expectedCash, actualCash, discrepancy } = report;
      Object.assign(result, { expectedCash, actualCash, discrepancy });
    }
    return result;
  };
  const oldValues = values(before, original.ticket, oldReceivable);
  const newValues = values(after, ticket, newReceivable);
  if (sameValue(oldValues, newValues)) return null;
  return {
    businessDate: date, target: target('ticket', ticket.id, `伝票 No. ${ticket.number}`),
    before: oldValues, after: newValues, reason: textReason(action.reason),
  };
}

function auditPayroll(before, after, action) {
  if (action.type === 'savePayrollVariables') {
    const previous = before.payroll?.variables ?? [];
    const next = after.payroll.variables;
    return sameValue(previous,next) ? null : {target:target('payroll',action.castId,'給与の個人別変数'),
      before:previous,after:next,reason:'給与計算に使う個人別変数を更新'};
  }
  if (action.type === 'saveEmployeeProfile') {
    const previous = getEmployeeProfile(before,action.castId);
    const next = getEmployeeProfile(after,action.castId);
    const updatedFields = Object.keys(next).filter((key)=>key !== 'castId' && next[key] !== (previous?.[key] ?? ''));
    return updatedFields.length ? {target:target('employee',action.castId,'従業員台帳'),before:null,after:{updatedFields},
      reason:'従業員台帳を更新'} : null;
  }
  if (action.type === 'saveAttendanceItems') {
    const previous = before.attendanceItems ?? [];
    const next = after.attendanceItems ?? [];
    return sameValue(previous,next) ? null : {target:target('settings',null,'勤怠項目'),before:previous,after:next,reason:'勤怠項目を更新'};
  }
  if (isDailyPayCommand(action.type)) {
    const rows = after.payroll.dailyPays;
    const next = action.type === 'requestDailyPay' ? rows.at(-1) : rows.find(({id}) => id === action.dailyPayId);
    const previous = before.payroll?.dailyPays?.find(({id}) => id === next.id) ?? null;
    const labels = { requested:'日払いを申請', approved:'日払いを承認', rejected:'日払いを却下', paid:'日払いを支給' };
    return { target:target('daily-pay',next.id,`${next.month} ${next.castName}`), before:previous, after:next,
      reason:textReason(action.reason) || labels[next.status] };
  }
  if (action.type === 'savePayrollSettings') {
    const previous = getPayrollSettings(before);
    const next = getPayrollSettings(after);
    if (!sameValue(previous,next)) return { target:target('settings',null,'給与設定'), before:previous, after:next, reason:'給与設定を更新' };
    return null;
  }
  if (action.type === 'savePayrollTemplate' || action.type === 'removePayrollTemplate') {
    const templateId = action.templateId ?? getPayrollTemplates(after).at(-1)?.id;
    const previous = getPayrollTemplates(before).find(({id}) => id === templateId) ?? null;
    const next = getPayrollTemplates(after).find(({id}) => id === templateId) ?? null;
    return sameValue(previous,next) ? null : { target:target('settings',templateId,(next ?? previous).name),before:previous,after:next,
      reason:next ? '給与テンプレートを保存' : '給与テンプレートを削除' };
  }
  const person = [...after.cast, ...(after.archivedCast ?? [])].find(({id}) => id === action.castId);
  if (action.type === 'assignPayrollTemplate') {
    const view = (state) => {
      const templateId = getPayrollTemplateAssignment(state,action.castId);
      return { template:getPayrollTemplates(state).find(({id}) => id === templateId)?.name ?? '店舗共通' };
    };
    const previous = view(before);
    const next = view(after);
    return sameValue(previous,next) ? null : { target:target('payroll',action.castId,person.name),before:previous,after:next,
      reason:'給与テンプレートの割り当てを変更' };
  }
  if (action.type === 'savePayrollRate') {
    const rate = (state) => getPayrollRates(state,action.castId).find(({effectiveDate}) => effectiveDate === action.effectiveDate) ?? null;
    const previous = rate(before);
    const next = rate(after);
    if (!sameValue(previous,next)) return { target:target('payroll',action.castId,`${person.name}の時給`), before:previous, after:next, reason:'適用開始日付きの時給を保存' };
    return null;
  }
  const view = (state) => {
    const record = getPayrollDraft(state,action.month,action.castId);
    if (!record) return null;
    const { status, work, allowances, deductions, manualAdvance, snapshot } = record;
    return { status, work, allowances, deductions, manualAdvance, ...(snapshot ? { net:snapshot.net } : {}) };
  };
  const previous = view(before);
  const next = view(after);
  return sameValue(previous,next) ? null : { target:target('payroll',action.castId,`${action.month} ${person.name}`),
    before:previous, after:next, reason:action.type === 'finalizePayroll' ? '給与を確定' : '給与の下書きを保存' };
}

function auditStaffLabor(before,after,action) {
  const previous = getStaffLabor(before);
  const current = getStaffLabor(after);
  if (action.type === 'saveStaffPerson') {
    const old = previous.people.find(({id})=>id === action.personId);
    const next = current.people.find(({id})=>id === (action.personId ?? current.people.at(-1)?.id));
    return !sameValue(old,next) && {target:target('payroll',next.id,next.name),before:old ?? null,after:next,reason:'勤務者台帳を更新'};
  }
  if (action.type === 'saveStaffRate') {
    const rate = ({personId,effectiveDate})=>personId === action.personId && effectiveDate === action.effectiveDate;
    const old = previous.rates.find(rate);
    const next = current.rates.find(rate);
    const name = current.people.find(({id})=>id === action.personId).name;
    return !sameValue(old,next) && {businessDate:next.effectiveDate,target:target('payroll',next.personId,`${name}の時給`),
      before:old ?? null,after:next,reason:'適用開始日付きの時給を保存'};
  }
  const ownPunch = ['staffClockIn','staffClockOut'].includes(action.type);
  const next = !ownPunch && action.attendanceId ? current.attendance.find(({id})=>id === action.attendanceId) : current.attendance.at(-1);
  const old = previous.attendance.find(({id})=>id === next.id);
  const reason = ownPunch ? next.reason : textReason(action.reason);
  return !sameValue(old,next) && {businessDate:next.date,target:target('attendance',next.id,next.personName),
    before:old ?? null,after:next,reason};
}

export function buildOperationAudit(before, after, action, at, actor) {
  let details;
  const cancellation = action.type === 'cancelSettlement' ? after.cancelledSettlements?.[0] : null;
  const archivedReopening = action.type === 'reopenTicket' ? after.tickets.find(({reopenedFrom,id}) =>
    reopenedFrom?.ticketId === action.ticketId && !before.tickets.some((ticket) => ticket.id === id)) : null;
  if(refundApprovalCommands.includes(action.type)){
    const row=action.type==='requestRefundApproval'?after.refundApproval.entries[0]:refundApprovalEntry(after,action.approvalId);
    const old=refundApprovalEntry(before,action.approvalId);
    const original=row?.snapshot;
    details={target:row?.command.ticketId?target('ticket',row.command.ticketId,`伝票 No. ${original.ticketNumber} 返金承認`):target('settings','refund-approval','会計取消・返金の二者承認'),
      ...(original?.sourceDate&&{businessDate:original.sourceDate}),before:row?(old??null):{enabled:refundApprovalEnabled(before)},after:row??{enabled:refundApprovalEnabled(after)},reason:textReason(action.reason??row?.command.reason)};
  } else if(stocktakeApprovalCommands.includes(action.type)){
    if(action.type==='saveStocktakeApprovalSetting')details={target:target('settings','stocktake-approval','棚卸承認設定'),before:stocktakeApprovalEnabled(before),after:stocktakeApprovalEnabled(after),reason:textReason(action.reason)};
    else{const row=action.type==='requestStocktake'?stocktakeEntries(after)[0]:stocktakeEntries(after).find(row=>row.id===action.requestId);details={target:target('stock',row.stockId,row.basis.name),before:action.type==='requestStocktake'?null:stocktakeEntries(before).find(entry=>entry.id===row.id),after:row,reason:textReason(action.reason)};}
  } else if(action.type==='savePayrollCarrySetting')details={target:target('settings','payroll-carry','確定給与の繰越設定'),before:before.payrollCarryEnabled===true,after:after.payrollCarryEnabled===true,reason:textReason(action.reason)};
  else if(terminalPaymentCommands.includes(action.type)){
    if(action.type==='saveTerminalPaymentControl')details={target:target('settings','terminal-payment-control','端末決済結果の確認'),before:before.terminalPaymentControl??{enabled:false},after:after.terminalPaymentControl,reason:action.reason};
    else {const plan=action.planId?getTerminalPlan(after,action.planId):openTerminalPlan(after,action.ticketId);details={businessDate:plan.date,target:target('ticket',plan.ticketId,'端末決済確認 No.'+plan.ticketNumber),before:getTerminalPlan(before,plan.id)??null,after:plan,reason:action.reason??(action.type==='beginTerminalPlan'?'会計の支払内訳を確定':'端末の処理結果確認を開始')};}
  } else if(isHelpCompensationCommand(action.type)){
    const rate=action.type==='saveHelpRate',rows=rate?after.helpCompensation.rates:after.helpCompensation.reviews;
    const row=rows.at(-1),previous=rate?null:(before.helpCompensation?.reviews??[]).filter(r=>r.assignmentId===action.assignmentId).at(-1)??null;
    details={target:target('payroll',rate?row.id:row.assignmentId,rate?'ヘルプ手当の時給版':'ヘルプ手当の承認'),before:previous,after:row,reason:row.reason};
  } else if(couponActions.includes(action.type)){const row=action.couponId?getCoupon(after,action.couponId):couponForCode(after,action.code);details={target:target('settings',row.id,'クーポン '+row.label),before:couponAuditValues(getCoupon(before,row.id)),after:couponAuditValues(row),reason:textReason(action.reason)};}
  else if(action.type==='saveCustomerRankSettings')details={target:target('settings','customer-rank-settings','顧客ランク基準'),before:getCustomerRankSettings(before),after:getCustomerRankSettings(after),reason:textReason(action.reason)};
  else if(action.type==='saveAlertThresholds')details={target:target('settings','alert-thresholds','営業確認基準'),before:before.alertThresholds??null,after:after.alertThresholds,reason:textReason(action.reason)};
  else if(action.type==='saveProfitInputs'){const row=after.profitInputs.find(r=>r.month===action.month);details={target:target('settings',row.month,'月次費用'),before:(before.profitInputs??[]).find(r=>r.month===row.month)??null,after:row,reason:row.reason};}
  else if(guestActions.includes(action.type)){
    const key=action.type==='reviewGuestOrderRequest'?'requests':'sessions', id=action.requestId??action.sessionId;
    const prior=before.guestOrders?.[key]?.find(row=>row.id===id);
    const row=after.guestOrders?.[key]?.find(row=>row.id===id);
    const added=action.decision==='approve'?after.tickets.find(t=>t.id===row.ticketId)?.lines.filter(line=>!before.tickets.find(t=>t.id===row.ticketId)?.lines.some(old=>old.id===line.id)):null;
    details={businessDate:row.date,target:target('ticket',row.ticketId,'QR注文'),before:prior??null,after:{...row,...(added&&{addedLines:added,stockMovements:auditMovements(before,after)})},reason:action.type==='issueGuestOrderSession'?'ゲスト注文リンク発行':action.type==='revokeGuestOrderSession'?'ゲスト注文リンク無効化':action.decision==='approve'?'ゲスト注文を承認':'ゲスト注文をお断り'};
  }
  else if(action.type==='reviewOperationalAlert'){const row=after.operationalAlertReviews.at(-1);details={target:target('operational-alert',row.alertId,row.title),before:null,after:row,reason:row.reason};}
  else if (isCommissionCampaignCommand(action.type)) {
    const previous=action.ruleId?before.commissionCampaigns.find(row=>row.id===action.ruleId):null;
    const row=action.ruleId?after.commissionCampaigns.find(row=>row.id===action.ruleId):after.commissionCampaigns.at(-1);
    details={target:target('settings',row.id,'歩合キャンペーン'),before:previous,after:row,
      reason:action.type==='cancelCommissionCampaign'?textReason(action.reason):'歩合キャンペーンの新しい版を登録'};
  } else if (isFloorBookingCommand(action.type)) {
    const row = action.bookingId ? getFloorBooking(after,action.bookingId) : after.floorBookings.at(-1);
    const previous = action.bookingId ? getFloorBooking(before,action.bookingId) : null;
    details = {target:target('booking',row.id,'予約・待機'),
      before:previous ?? null,after:row,reason:textReason(action.reason) ||
        (action.type === 'markFloorBookingArrival' ? '予約来店を受付' : action.bookingId ? '予約・待機を訂正' : '予約・待機を登録')};
  } else if (cancellation && before.closedDays.some(({date}) => date === cancellation.date)) {
    const select = (state) => {
      const {sales,expectedCash,actualCash,discrepancy} = state.closedDays.find(({date}) => date === cancellation.date);
      return {sales,expectedCash,actualCash,discrepancy};
    };
    details = {businessDate:cancellation.date,target:target('ticket',action.ticketId,`伝票 No. ${cancellation.ticketNumber}`),
      before:{...ticketValues(cancellation.receipt),closing:select(before)},
      after:{status:'cancelled',closing:select(after),stockMovements:auditMovements(before,after)},reason:textReason(action.reason)};
  } else if (archivedReopening) {
    const {date,ticketId,cancellationId} = archivedReopening.reopenedFrom;
    const archived = after.cancelledSettlements.find(({id}) => id === cancellationId);
    details = {target:target('ticket',archivedReopening.id,`伝票 No. ${archivedReopening.number}`),
      before:{status:'cancelled',businessDate:date,ticketId,ticketNumber:archived.ticketNumber},
      after:{...ticketValues(archivedReopening),reopenedFrom:archivedReopening.reopenedFrom,
        stockMovements:auditMovements(before,after)},reason:textReason(action.reason)};
  } else if (['splitTicket','mergeTicket','partialSettleTicket'].includes(action.type)) {
    const old=before.tickets.find(({id})=>id===action.ticketId);
    const source=after.tickets.find(({id})=>id===action.ticketId);
    const oldTarget=before.tickets.find(({id})=>id===action.targetTicketId);
    const nextTarget=action.type==='mergeTicket' ? after.tickets.find(({id})=>id===action.targetTicketId)
      : after.tickets.find(({splitFrom,id})=>splitFrom?.ticketId===action.ticketId&&!before.tickets.some(row=>row.id===id));
    const values=ticket=>({...ticketValues(ticket),ticketId:ticket.id,ticketNumber:ticket.number,guests:ticket.guests,lines:ticket.lines.map(auditLine),
      ...(ticket.discountDetails&&{discountDetails:structuredClone(ticket.discountDetails)})});
    details={target:target('ticket',source.id,`伝票 No. ${source.number} → No. ${nextTarget.number}`),relatedTicketIds:[source.id,nextTarget.id],
      before:{tickets:[values(old),...(oldTarget?[values(oldTarget)]:[])]},
      after:{tickets:[values(source),values(nextTarget)],...(action.type==='partialSettleTicket'&&{sameTableCheckout:true})},reason:textReason(action.reason)};
  } else if (ticketActions.has(action.type)) {
    details = auditTicket(before, after, action);
  } else if (action.type === 'changeCastRotation' && action.mode === 'next') {
    const waiting = (state) => (state.tickets.find(({id}) => id === action.ticketId)?.castRotation ?? [])
      .filter(({startedAt,endedAt}) => startedAt === null && endedAt === null).map(({castName}) => castName);
    const ticket = after.tickets.find(({id}) => id === action.ticketId);
    details = {target:target('ticket',ticket.id,`伝票 No. ${ticket.number}`),before:{waitingOrder:waiting(before)},
      after:{waitingOrder:waiting(after)},reason:'交代待ちの順番を変更'};
  } else if (action.type === 'changeCastRotation') {
    const ticket = after.tickets.find(({id}) => id === action.ticketId);
    const previousById = new Map(before.tickets.flatMap((row) => (row.castRotation ?? []).map((entry) => [entry.id,entry])));
    const changes = after.tickets.flatMap((row) => (row.castRotation ?? []).flatMap((entry) => {
      const previous = previousById.get(entry.id);
      return sameValue(previous,entry) ? [] : [{ticketNumber:row.number,before:previous ?? null,after:entry}];
    }));
    const values = (key) => changes.map(({ticketNumber,[key]:row}) => ({ticketNumber,assignment:row}));
    const reasons = {enqueue:'待機に追加',start:action.sourceId ? '接客先を移動' : '接客を開始',swap:'次の待機と交代',finish:'接客を終了',remove:'待機を取消',correct:'待機の割当を訂正'};
    if (ticket && changes.length) details = {target:target('ticket',ticket.id,`伝票 No. ${ticket.number}`),
      before:values('before'),after:values('after'),reason:reasons[action.mode]};
  } else if (['setCheckoutRequest','saveTicketNote','adjustTicketEnd','adjustTicketGuests','adjustPersonalSales'].includes(action.type)) {
    details = auditTicketDetails(before, after, action);
  } else if (settingActions.has(action.type)) {
    details = auditSettings(before, after, action);
  } else if (customerActions.has(action.type)) {
    details = auditCustomers(before, after, action);
  } else if (action.type === 'setTicketCustomer' || action.type === 'correctSettledTicketCustomer') {
    details = auditTicketCustomer(before, after, action);
  } else if (action.type === 'setTicketCompanion' || action.type === 'correctSettledTicketCompanion') {
    const find = (state) => action.type === 'correctSettledTicketCompanion' ? findSettledCustomerTicket(state,action.ticketId)
      : {ticket:state.tickets.find(({id})=>id === action.ticketId),date:state.day.date};
    const {ticket:previous} = find(before);
    const {ticket:next,date} = find(after);
    const reason = action.type === 'correctSettledTicketCompanion' ? textReason(action.reason)
      : action.mode === 'add' ? '同席者を追加' : '同席者を解除';
    details = {businessDate:date,target:target('ticket',next.id,`伝票 No. ${next.number}`),reason,
      before:{companionCustomerIds:previous.companionCustomerIds ?? []},after:{companionCustomerIds:next.companionCustomerIds ?? []}};
  } else if (action.type === 'correctSettledTicketPayments') {
    details = auditPaymentCorrection(before, after, action);
  } else if (action.type === 'refundSettledLine') {
    const old=findSettledCustomerTicket(before,action.ticketId);
    const current=findSettledCustomerTicket(after,action.ticketId);
    const refund=after.partialRefunds[0];
    details={businessDate:refund.refundDate,target:target('ticket',action.ticketId,`伝票 No. ${refund.ticketNumber}`),
      before:{...ticketValues(old.ticket),line:auditLine(old.ticket.lines.find(row=>row.id===action.lineId))},
      after:{...ticketValues(current.ticket),line:auditLine(current.ticket.lines.find(row=>row.id===action.lineId)),
        refund:{id:refund.id,originalDate:refund.date,date:refund.refundDate,payments:refund.refundPayments,...(refund.depositChange?.reduction&&{depositReduction:refund.depositChange.reduction}),...(refund.tenderAllocation&&{tenderAllocation:refund.tenderAllocation,depositReductions:refund.depositChange.reductions}),...(refund.paymentChange&&{paymentReductions:refund.paymentChange.reductions,...(refund.paymentChange.allocation&&{paymentAllocation:refund.paymentChange.allocation}),...(refund.paymentChange.terminalEvidence&&{paymentTerminalEvidence:refund.paymentChange.terminalEvidence})}),...(refund.quantityChange&&{refundQuantity:refund.quantityChange.refundQuantity,remainingQuantity:refund.quantityChange.remainingQuantity,previousQuantity:refund.quantityChange.before.quantity}),...(refund.cashMovementId&&{cashMovementId:refund.cashMovementId})},
        stockMovements:auditMovements(before,after)},reason:textReason(action.reason)};
  } else if (action.type === 'correctSettledContents') {
    const old = findSettledCustomerTicket(before,action.ticketId);
    const current = findSettledCustomerTicket(after,action.ticketId);
    const oldLine = old.ticket.lines.find(({id})=>id === action.lineId);
    const newLine = current.ticket.lines.find(({id})=>id === action.lineId);
    const cancelled = current.ticket.lines.filter(({id,cancelledAt}) => cancelledAt != null
      && old.ticket.lines.some((line) => line.id === id && line.cancelledAt === null));
    const ids = new Set(cancelled.map(({id}) => id));
    details = {businessDate:old.date,target:target('ticket',action.ticketId,`伝票 No. ${old.ticket.number}`),
      before:{...ticketValues(old.ticket),...(oldLine && {line:auditLine(oldLine)}),...(ids.size > 1
        && {lines:old.ticket.lines.filter(({id}) => ids.has(id)).map(auditLine),endsAt:old.ticket.endsAt})},
      after:{...ticketValues(current.ticket),...(newLine && {line:auditLine(newLine)}),...(ids.size > 1
        && {lines:cancelled.map(auditLine),endsAt:current.ticket.endsAt}),stockMovements:auditMovements(before,after)},
      reason:textReason(action.reason)};
  } else if (isPayrollCommand(action.type) || action.type === 'castRequestDailyPay') {
    details = auditPayroll(before, after, action.type === 'castRequestDailyPay' ? {...action,type:'requestDailyPay'} : action);
  } else if (isStaffPayrollCommand(action.type)) {
    if (action.type === 'bindStaffPayrollAccount') {
      const linked = (state) => state.staffPayroll?.links?.find(({uid}) => uid === action.memberUid) ?? null;
      const old = linked(before);
      const current = linked(after);
      if (!sameValue(old,current)) details = {target:target('payroll',(current ?? old).personId,'従業員の支給明細アカウント'),
        before:old,after:current,reason:'本人アカウントの連携を更新'};
    } else if (action.type === 'assignStaffPayrollTemplate') {
      const assignment = (state) => state.staffPayroll?.templateAssignments?.find(({personId}) => personId === action.personId) ?? null;
      const old = assignment(before);
      const current = assignment(after);
      if (!sameValue(old,current)) details = {target:target('payroll',action.personId,'従業員の給与テンプレート'),
        before:old,after:current,reason:'従業員の給与テンプレートを更新'};
    } else {
      const old = getStaffPayrollDraft(before,action.personId,action.month);
      const current = getStaffPayrollDraft(after,action.personId,action.month);
      const person = getStaffLabor(after).people.find(({id}) => id === action.personId);
      if (!sameValue(old,current)) details = {target:target('payroll',action.personId,`${action.month} ${person.name}`),
        before:old,after:current,reason:action.type === 'finalizeStaffPayroll' ? '従業員給与を確定' : '従業員給与の下書きを保存'};
    }
  } else if (isStaffLaborCommand(action.type)) {
    details = auditStaffLabor(before,after,action);
  } else if (action.type === 'saveShiftBatch') {
    const previous = new Set((before.shifts ?? []).map(({id}) => id));
    const added = (after.shifts ?? []).filter(({id}) => !previous.has(id));
    details = {businessDate:action.date,target:target('shift',null,'シフトを一括登録'),
      before:null,after:{rows:added},reason:'確定シフトをまとめて登録'};
  } else if (action.type === 'saveShift' || action.type === 'removeShift' || action.type === 'castRequestShift') {
    const previous = before.shifts?.find(({id}) => id === action.shiftId);
    const current = after.shifts?.find(({id}) => previous ? id === previous.id : !before.shifts?.some((entry) => entry.id === id));
    const shift = current ?? previous;
    if (shift && !sameValue(previous,current)) {
      const person = [...after.cast,...(after.archivedCast ?? [])].find(({id}) => id === shift.castId);
      details = {businessDate:shift.date,target:target('shift',shift.id,person?.name ?? shift.castId),
        before:previous ?? null,after:current ?? null,reason:action.type === 'removeShift' ? 'シフトの削除'
          : previous?.status === 'requested' && current?.status === 'confirmed' ? '勤務希望を承認' : 'シフトの登録・更新'};
    }
  } else if (action.type === 'bindCastAccount') {
    const previous = before.castAccounts?.find(({uid}) => uid === action.memberUid) ?? null;
    const current = after.castAccounts?.find(({uid}) => uid === action.memberUid) ?? null;
    if (!sameValue(previous,current)) details = {target:target('cast-account',action.memberUid,'キャストアカウント'),
      before:previous,after:current,reason:current ? 'アカウントのひもづけ' : 'アカウントのひもづけ解除'};
  } else if (action.type === 'saveAttendanceBatch') {
    details = {businessDate:action.date,target:target('attendance',null,'勤怠の一括記録'),
      before:{rows:attendanceBatchSnapshot(before,action,false)},after:{rows:attendanceBatchSnapshot(after,action,true)},reason:textReason(action.reason)};
  } else if (action.type === 'saveManagedAttendance') {
    const previous = before.castAttendance?.find(({id})=>id === action.attendanceId) ?? null;
    const current = after.castAttendance.at(-1);
    const cast = [...after.cast,...(after.archivedCast ?? [])].find(({id})=>id===current.castId);
    details = {businessDate:current.date,target:target('attendance',current.id,cast?.name ?? current.castId),
      before:previous,after:current,reason:current.reviewReason};
  } else if (['castClockIn','castClockOut'].includes(action.type) || isCastAttendanceReview(action.type)) {
    const person = linkedCastForActor(before,actor.id);
    const previous = (before.castAttendance ?? []).find((row) => action.attendanceId ? row.id === action.attendanceId
      : row.castId === person?.id && row.status === 'open');
    const current = (after.castAttendance ?? []).find((row) => previous ? row.id === previous.id
      : row.castId === person?.id && row.status === 'open');
    if (current && !sameValue(previous,current)) {
      const cast = [...after.cast,...(after.archivedCast ?? [])].find(({id}) => id === current.castId);
      details = {businessDate:current.date,target:target('attendance',current.id,cast?.name ?? current.castId),
        before:previous ?? null,after:current,reason:textReason(action.reason) || ({open:'出勤打刻',pending:'退勤打刻',approved:'勤怠を承認'})[current.status]};
    }
  } else if (action.type === 'saveInitialSetSchedule') {
    const previous = before.initialSetSchedule ?? [];
    const current = after.initialSetSchedule ?? [];
    if (!sameValue(previous,current)||!sameValue(before.seatPricing,after.seatPricing)) details = {target:target('settings',null,'セット料金・フリータイム'),
      before:{initialSetSchedule:previous,seatPricing:before.seatPricing??null},
      after:{initialSetSchedule:current,seatPricing:after.seatPricing??null},reason:'初回セットの時間帯・エリア別料金・終了時刻設定を更新'};
  } else if (action.type === 'saveRolePolicy') {
    const previous = before.rolePolicy ?? {};
    const current = after.rolePolicy;
    if (!sameValue(previous,current)) details = {target:target('settings',null,'役職・権限'),
      before:previous,after:current,reason:'役職名と利用できる機能を更新'};
  } else if (action.type === 'saveCashAccounts') {
    const previous = before.cashAccounts ?? [];
    const current = after.cashAccounts;
    if (!sameValue(previous,current)) details = {target:target('settings',null,'金庫・出金先'),
      before:previous,after:current,reason:'金庫と出金先を更新'};
  } else if (action.type === 'saveAccountingCsv') {
    const previous = before.accountingCsv?.[action.mode] ?? null;
    const current = after.accountingCsv[action.mode];
    if (!sameValue(previous,current)) details = {target:target('settings',null,'会計CSV設定'),
      before:previous,after:current,reason:'会計CSVの列と文字コードを更新'};
  } else if(['saveMenuPrice','cancelMenuPrice'].includes(action.type)){
    const previous=before.menu.find(row=>row.id===action.menuId),current=after.menu.find(row=>row.id===action.menuId),rule=menuPriceBook(after,action.menuId)?.versions.at(-1);
    if(rule)details={target:target('settings',action.menuId,current.name),before:{price:previous.price},after:{price:current.price,menuPriceVersion:rule},reason:rule.reason};
  } else if(['saveCastRateSchedule','cancelCastRateSchedule'].includes(action.type)){
    const previous=before.cast.find(row=>row.id===action.castId),current=after.cast.find(row=>row.id===action.castId),rule=castRateBook(after,action.castId)?.versions.at(-1);
    if(rule)details={target:target('settings',action.castId,current.name),before:{commissionOverride:previous.commissionOverride??null},after:{commissionOverride:current.commissionOverride??null,castRateVersion:rule},reason:rule.reason};
  } else if (action.type === 'saveCalculationSettings') {
    const previous = getCalculationSettings(before),current=getCalculationSettings(after),rule=after.calculationRuleHistory?.versions?.at(-1);
    if(rule)details={target:target('settings',rule.id,'税とサービス料の適用版'),before:previous,after:{...current,rule},reason:rule.reason};
  } else if(action.type==='open'){
    const current=getCalculationSettings(after),previous=getCalculationSettings(before),rule=calculationRuleAt(after.calculationRuleHistory,after.day.date);
    const priceChanges=after.menu.flatMap(item=>{const old=before.menu.find(row=>row.id===item.id),book=menuPriceBook(after,item.id),prior=menuPriceBook(before,item.id);return book&&(book.activeVersionId!==prior?.activeVersionId||old?.price!==item.price)?[{id:item.id,name:item.name,before:old?.price,after:item.price,versionId:book.activeVersionId}]:[];});
    const castRateChanges=after.cast.flatMap(person=>{const old=before.cast.find(row=>row.id===person.id),book=castRateBook(after,person.id),prior=castRateBook(before,person.id);return book&&(book.activeVersionId!==prior?.activeVersionId||!sameValue(old?.commissionOverride,person.commissionOverride))?[{id:person.id,name:person.name,before:old?.commissionOverride??null,after:person.commissionOverride??null,versionId:book.activeVersionId}]:[];});
    if(!sameValue(previous,current)||priceChanges.length||castRateChanges.length)details={target:target('settings',rule?.id??null,'営業日指定の会計計算設定・料金'),before:{...previous,...(priceChanges.length&&{menuPrices:priceChanges.map(row=>({id:row.id,name:row.name,price:row.before}))}),...(castRateChanges.length&&{castRates:castRateChanges.map(({id,name,before})=>({id,name,commissionOverride:before}))})},after:{...current,effectiveFrom:rule?.effectiveFrom??null,...(priceChanges.length&&{menuPrices:priceChanges.map(row=>({id:row.id,name:row.name,price:row.after,versionId:row.versionId}))}),...(castRateChanges.length&&{castRates:castRateChanges.map(({id,name,after,versionId})=>({id,name,commissionOverride:after,versionId}))})},reason:'開店営業日の会計計算設定・料金・個人歩合を適用'};
  } else if (isProcurementCommand(action.type)) {
    const previous=getProcurement(before),latest=getProcurement(after);
    const suppliers=action.type==='saveSupplier';
    const oldRows=suppliers?previous.suppliers:previous.orders;
    const newRows=suppliers?latest.suppliers:latest.orders;
    const id=action.supplierId && suppliers?action.supplierId:action.orderId??newRows.find(row=>!oldRows.some(old=>old.id===row.id))?.id;
    const prior=oldRows.find(row=>row.id===id),current=newRows.find(row=>row.id===id);
    // Audit only the changed order summary and receipt, keeping event size bounded.
    const selectedReceipt=action.receiptId??current?.receipts?.at(-1)?.id;
    const snapshot=row=>!row?null:suppliers?row:{id:row.id,supplierName:row.supplierName,status:row.status,
      lines:row.lines.map(line=>({...line,received:receivedQuantity(row,line.id)})),
      ...(['receivePurchaseOrder','cancelPurchaseReceipt'].includes(action.type)&&{receipt:row.receipts.find(item=>item.id===selectedReceipt)??null})};
    if(current)details={target:target(suppliers?'supplier':'purchase-order',id,current.name??current.supplierName),
      before:snapshot(prior),after:{...snapshot(current),stockMovements:auditMovements(before,after)},reason:textReason(action.reason)};
  } else if (action.type === 'stockAdjust' || action.type === 'recordStockOperation') {
    const previous = before.stock.find(({ id }) => id === action.stockId);
    const current = after.stock.find(({ id }) => id === action.stockId);
    const paymentId = action.voidPurchaseCash?.id ?? after.movements[0]?.cashMovementId;
    const cashBefore = auditPurchaseCash(before,paymentId);
    const cashAfter = auditPurchaseCash(after,paymentId);
    details = {
      businessDate: after.movements[0]?.date ?? after.day.date,
      target: target('stock', current.id, current.name),
      before: { quantity: previous.quantity, value: previous.value, ...(cashBefore && {cashPayment:cashBefore}) },
      after: { quantity: current.quantity, value: current.value, stockMovements: auditMovements(before, after),
        ...(action.type === 'recordStockOperation' && { kind: action.kind }),
        ...(action.type === 'recordStockOperation' && action.kind === 'purchase' && { unitCost: action.unitCost }),
        ...(cashAfter && {cashPayment:cashAfter}) },
      reason: textReason(action.reason),
    };
  } else if (action.type === 'setMenuSoldOut') {
    const previous=isMenuSoldOut(before,action.menuId),current=isMenuSoldOut(after,action.menuId);
    if(previous!==current)details={target:target('menu',action.menuId,after.menu.find(row=>row.id===action.menuId)?.name??action.menuId),
      before:{soldOut:previous},after:{soldOut:current},reason:textReason(action.reason)};
  } else if (action.type === 'saveControls') {
    const previous = before.controls?.managerDiscountRateBps ?? 1_000;
    const current = after.controls.managerDiscountRateBps;
    const registerBefore = before.controls?.register ?? null;
    const registerAfter = after.controls?.register ?? null;
    const castDutyBefore = getCastDutyMode(before);
    const castDutyAfter = getCastDutyMode(after);
    const castDutyChanged = castDutyBefore !== castDutyAfter;
    if (previous !== current || !sameValue(registerBefore,registerAfter) || castDutyChanged) {
      details = {
        target: target('settings', null, '営業の運用設定'),
        before: { managerDiscountRateBps: previous,...(registerBefore && {register:registerBefore}),...(castDutyChanged && {castDutyMode:castDutyBefore}) },
        after: { managerDiscountRateBps: current,...(registerAfter && {register:registerAfter}),...(castDutyChanged && {castDutyMode:castDutyAfter}) },
        reason: '営業・レジ運用の設定を更新',
      };
    }
  } else if (action.type === 'saveAutoExtensionSettings' || action.type === 'saveCardFeeSettings') {
    const auto = action.type === 'saveAutoExtensionSettings';
    const settings = auto ? getAutoExtensionSettings : getCardFeeSettings;
    const previous = {...settings(before),...(auto && action.bulkExtensionEnabled !== undefined
      && {bulkExtensionEnabled:before.bulkExtensionEnabled !== false})};
    const current = {...settings(after),...(auto && action.bulkExtensionEnabled !== undefined
      && {bulkExtensionEnabled:after.bulkExtensionEnabled !== false})};
    const label = auto ? '自動延長設定' : 'カード会計加算設定';
    if (!sameValue(previous,current)) {
      details = { target:target('settings',null,label), before:previous, after:current, reason:`${label}を更新` };
    }
  } else if (action.type === 'setTableAutoExtension') {
    const previous = getTableAutoExtensionEnabled(before,action.tableId);
    const current = getTableAutoExtensionEnabled(after,action.tableId);
    if (previous !== current) {
      const table = after.tables.find(({id}) => id === action.tableId);
      details = { target:target('table',table.id,table.name), before:{enabled:previous}, after:{enabled:current},
        reason:'卓の自動延長設定を更新' };
    }
  } else if (action.type === 'pauseVisitAutoExtension') {
    const previous = before.tickets.find(({id}) => id === action.ticketId);
    const current = after.tickets.find(({id}) => id === action.ticketId);
    if (!isVisitAutoExtensionPaused(previous) && isVisitAutoExtensionPaused(current)) {
      const source = current.autoExtensionPauseSource;
      details = { target:target('ticket',current.id,`伝票 No. ${current.number}`), before:{paused:false}, after:{paused:true,source},
        reason:source === 'checkout' ? '会計へ進むため、今回の来店の自動延長を停止' : '今回の来店の自動延長を停止' };
    }
  } else if (action.type === 'resumeVisitAutoExtension') {
    const previous = before.tickets.find(({id}) => id === action.ticketId);
    const current = after.tickets.find(({id}) => id === action.ticketId);
    if (isVisitAutoExtensionPaused(previous) && !isVisitAutoExtensionPaused(current)) {
      details = { target:target('ticket',current.id,`伝票 No. ${current.number}`),
        before:{paused:true,source:previous.autoExtensionPauseSource},
        after:{paused:false}, reason:'今回の来店の自動延長を再開' };
    }
  } else if (action.type === 'syncAutoExtensions') {
    const previousById = new Map(before.tickets.map((ticket) => [ticket.id,ticket]));
    const changed = after.tickets.flatMap((ticket) => {
      const previous = previousById.get(ticket.id);
      if (!previous || previous.endsAt === ticket.endsAt) return [];
      const orders = ticket.lines.slice(previous.lines.length).filter((line) => line.autoExtension).map((line) =>
        ({name:line.name, amount:line.total, quantity:line.quantity}));
      return [{id:ticket.id, number:ticket.number, beforeEnd:previous.endsAt, afterEnd:ticket.endsAt, orders}];
    });
    if (changed.length) {
      details = { target:target('day',after.day.date,'自動延長'), before:null,
        after:{tickets:changed}, reason:'自動延長の期限に到達' };
    }
  } else if (action.type === 'savePrintSettings') {
    const previous = getPrintSettings(before);
    const current = getPrintSettings(after);
    if (!sameValue(previous, current)) {
      details = {
        target: target('settings', null, '印刷設定'),
        before: previous,
        after: current,
        reason: '印刷設定を更新',
      };
    }
  } else if (action.type === 'issuePrintDocument') {
    const {date, ticketId, ticketNumber, kind, number, individual,id,delivery} = after.printDocuments.at(-1);
    details = {
      businessDate: date,
      target: target('ticket', ticketId, `伝票 No. ${ticketNumber}`),
      before: null,
      after: {kind:printDocumentKinds[kind], issueNumber:number, ...(individual&&{individual}),...(delivery&&{documentId:id,deliveryMode:delivery.mode,width:delivery.width,status:printDeliveryStatuses.pending})},
      reason: number > 1 ? '再発行' : '発行',
    };
  } else if (action.type==='recordPrintResult') {
    const previous=before.printDocuments.find(row=>row.id===action.documentId),current=after.printDocuments.find(row=>row.id===action.documentId);
    if(previous&&current)details={businessDate:current.date,target:target('ticket',current.ticketId,`伝票 No. ${current.ticketNumber}`),
      before:{documentId:current.id,印刷結果:printDeliveryStatuses[printDeliveryStatus(previous)]},after:{documentId:current.id,印刷結果:printDeliveryStatuses[printDeliveryStatus(current)]},reason:action.reason};
  } else if (['editCashMovement','voidCashMovement'].includes(action.type)) {
    const row = (state) => state.cashMovements?.find(({id}) => id === action.movementId)
      ?? state.closedDays.flatMap((day) => day.cashMovements ?? []).find(({id}) => id === action.movementId);
    const previous = row(before);
    const current = row(after);
    if (!sameValue(previous,current)) details = {businessDate:previous.date,target:target('cashMovement',previous.id,'入出金'),
      before:previous,after:current,reason:textReason(action.correctionReason)};
  } else if (action.type === 'correctRegisterCount') {
    const row = (state) => {
      const {actualCash,discrepancy,cashDenominations} = state.closedDays.find(({date}) => date === action.date);
      return {actualCash,discrepancy,cashDenominations};
    };
    details = {businessDate:action.date,target:target('day',action.date,'閉店時のレジ照合'),before:row(before),after:row(after),reason:textReason(action.reason)};
  } else if (action.type === 'recordCashMovement') {
    const { id, kind, category, amount, reason, destination, cashAccountId } = after.cashMovements.at(-1);
    const label = cashMovementKinds[kind];
    details = {
      target: target('cashMovement', id, label),
      before: null,
      after: { kind: label, category: cashMovementCategories[kind][category], amount, destination, ...(cashAccountId && {cashAccountId}) },
      reason,
    };
  } else if (action.type === 'close') {
    const { date, expectedCash, actualCash, discrepancy, reason, cashDenominations } = after.closedDays[0];
    details = {
      target: target('day', date, date),
      before: null,
      after: { expectedCash, actualCash, discrepancy, ...(cashDenominations ? {cashDenominations} : {}),
        ...(before.floorBookings?.some(row=>row.status==='waiting'&&row.date===date) &&
          {endedWaitingIds:before.floorBookings.filter(row=>row.status==='waiting'&&row.date===date).map(row=>row.id)}) },
      reason,
    };
  } else if (action.type === 'recoverReceivable') {
    const previous = before.receivables.find(({ id }) => id === action.receivableId);
    const current = after.receivables.find(({ id }) => id === action.receivableId);
    details = {
      target: target('receivable', current.id, `売掛 No. ${current.ticketNumber}`),
      before: { balance: getReceivableBalance(previous) },
      after: { balance: getReceivableBalance(current), collection: current.collections.at(-1) },
      reason: '売掛を回収',
    };
  }
  if (!details) return null;
  const payrollCarry=(after.payrollCorrections??[]).slice(before.payrollCorrections?.length??0);
  if(payrollCarry.length&&details.after&&typeof details.after==='object')details.after={...details.after,payrollCarry};
  if (cancellation) {
    details.after.cancellationMode = cancellation.mode ?? 'accountingCorrection';
    if (cancellation.mode === 'actualRefund') {
      details.after.refund = {date:cancellation.refundDate,payments:cancellation.refundPayments,
        ...(cancellation.cashMovementId && {cashMovementId:cancellation.cashMovementId})};
    }
  }
  return structuredClone({
    id: globalThis.crypto.randomUUID(), at, actor, action: action.type, businessDate: after.day.date, ...details,
  });
}
