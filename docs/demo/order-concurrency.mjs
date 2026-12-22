// A short reconciliation window keeps verification bounded at the store's write rate.
export const orderConcurrencyWindow = 24;

export function isConcurrentOrder(command) {
  // Item-level changes can include a preview of the entire bill, which becomes stale on another order.
  return command?.type === 'order' && Array.isArray(command.items) && command.items.length > 0
    && command.items.every((item) => item && item.serviceExcluded === undefined && item.taxRateOverride === undefined
      && item.lineDiscount === undefined);
}

export function isConcurrentSettlement(command) {
  if(command?.type!=='settle'||command.terminalPlanId!==undefined||command.individualCheckout!==undefined||
    !Array.isArray(command.payments)||command.payments.length!==1)return false;
  const payment=command.payments[0];
  return ['cash','card','qr'].includes(payment?.method)&&Number.isSafeInteger(payment.amount)&&payment.amount>0;
}
