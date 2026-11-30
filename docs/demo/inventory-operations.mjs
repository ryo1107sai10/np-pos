const precision = 1_000_000n;
const abs = (value) => value < 0n ? -value : value;

function round(numerator,denominator) {
  const amount = (2n * abs(numerator) + denominator) / (2n * denominator);
  return numerator < 0n ? -amount : amount;
}

// Inventory quantities, values and unit prices use the established six-place
// decimal scale. Read the JSON-compatible number as decimal text so the
// multiplication, addition and rounding are entirely integer operations.
function fixedUnits(value) {
  if (!Number.isFinite(value) || Math.abs(value) > Number.MAX_SAFE_INTEGER) throw new Error('在庫原価の計算範囲を超えています。');
  const [decimal,exponent = '0'] = Math.abs(value).toString().split('e');
  const [whole,fraction = ''] = decimal.split('.');
  const digits = BigInt(whole + fraction);
  const power = 6 + Number(exponent) - fraction.length;
  const scaled = power >= 0 ? digits * 10n ** BigInt(power) : round(digits,10n ** BigInt(-power));
  return value < 0 ? -scaled : scaled;
}

function fixedNumber(units) {
  const digits = abs(units);
  const value = Number(`${units < 0n ? '-' : ''}${digits / precision}.${String(digits % precision).padStart(6,'0')}`);
  // Don't silently write a large value whose last decimal places cannot be
  // represented by the existing numeric storage schema.
  if (fixedUnits(value) !== units) throw new Error('在庫原価の精度が保存できる範囲を超えています。');
  return value;
}

function nextValue(value,amount,price,quantity) {
  if (quantity === 0n) return 0n;
  const numerator = value * precision + amount * price;
  return numerator <= 0n ? 0n : round(numerator,precision);
}

function averagePrice(value,quantity) {
  return round(value * precision,quantity);
}

export function stockMovementValuation(stock,amount,unitCost) {
  if (amount === 0) return {quantity:stock.quantity,value:stock.value,unitCost:stock.unitCost,cost:0,valueChange:0};
  const change = fixedUnits(amount);
  const price = fixedUnits(unitCost);
  const quantity = fixedUnits(stock.quantity) + change;
  if (quantity < 0n) throw new Error(`${stock.name}の在庫が不足しています。`);
  const oldValue = fixedUnits(stock.value);
  const value = nextValue(oldValue,change,price,quantity);
  const valueChange = value - oldValue;
  return {quantity:fixedNumber(quantity),value:fixedNumber(value),
    unitCost:quantity > 0n ? fixedNumber(averagePrice(value,quantity)) : stock.unitCost,
    cost:fixedNumber(abs(valueChange)),valueChange:fixedNumber(valueChange)};
}

export function weightedStockUnitCost(currentUnits,currentPrice,addedUnits,addedPrice) {
  const current = BigInt(currentUnits), added = BigInt(addedUnits);
  return fixedNumber(round(current * fixedUnits(currentPrice) + added * fixedUnits(addedPrice),current + added));
}

export function sumInventoryCosts(costs) {
  return fixedNumber(costs.reduce((sum,cost) => sum + (Number.isFinite(cost) ? fixedUnits(cost) : 0n),0n));
}

export function stockUsesCostYen(uses) {
  const numerator = uses.reduce((sum,{quantity,unitCost}) => sum + fixedUnits(quantity) * fixedUnits(unitCost),0n);
  const amount = Number(round(numerator,precision * precision));
  if (!Number.isSafeInteger(amount)) throw new Error('在庫原価の計算範囲を超えています。');
  return amount;
}

export function purchaseCancellationBlocker(state, purchase, {procurementReceipt=false}={}) {
  if (purchase?.kind !== 'purchase') return '取り消す入庫記録を選んでください。';
  if (purchase.purchaseReceiptId && !procurementReceipt) return 'この入庫は発注書に紐づいています。発注・仕入先から入庫を取り消してください。';
  const stock = state.stock.find(({id}) => id === purchase.stockId);
  if (!stock) return '在庫品目が見つかりません。';
  const itemHistory = state.movements.filter(({stockId}) => stockId === purchase.stockId);
  if (itemHistory.some(({reversesId}) => reversesId === purchase.id)) return 'この入庫は取り消し済みです。';
  const lastStocktake = itemHistory.findIndex(({kind}) => kind === 'stocktake');
  if (lastStocktake >= 0 && lastStocktake < itemHistory.indexOf(purchase)) return '前回棚卸より前の入庫は取り消せません。';
  if (stock.quantity < purchase.quantity) return 'この入庫数を取り消せる在庫がありません。';
  return '';
}

export function replayPurchaseCancellation(state, stock, purchase, options) {
  const blocker = purchaseCancellationBlocker(state,purchase,options);
  if (blocker) throw new Error(blocker);
  const history = state.movements.filter(({stockId}) => stockId === stock.id);
  const checkpoint = history.findIndex(({kind}) => kind === 'stocktake');
  const entries = (checkpoint < 0 ? history : history.slice(0,checkpoint)).reverse();
  const cancelled = new Set(entries.map(({reversesId}) => reversesId).filter(Boolean));
  cancelled.add(purchase.id);
  const initialQuantity = fixedUnits(stock.quantity) - entries.reduce((sum,{quantity}) => sum + fixedUnits(quantity),0n);
  const initialValue = fixedUnits(stock.value) - entries.reduce((sum,{quantity,cost,valueChange}) =>
    sum + (Number.isFinite(valueChange) ? fixedUnits(valueChange) : BigInt(Math.sign(quantity)) * (Number.isFinite(cost) ? fixedUnits(cost) : 0n)),0n);

  let quantity = initialQuantity;
  let value = initialValue < 0n ? 0n : initialValue;
  let unitCost = quantity > 0n ? averagePrice(value,quantity) : fixedUnits(stock.defaultUnitCost ?? stock.unitCost);
  const deductions = new Map();
  for (const entry of entries) {
    if (cancelled.has(entry.id) || entry.kind === 'purchaseCancellation') continue;
    const amount = fixedUnits(entry.quantity);
    const currentPrice = amount < 0n ? unitCost
      : entry.kind === 'return' && deductions.has(entry.sourceLineId) ? deductions.get(entry.sourceLineId)
        : entry.unitCost == null ? unitCost : fixedUnits(entry.unitCost);
    if (entry.kind === 'order' && entry.sourceLineId) deductions.set(entry.sourceLineId,currentPrice);
    quantity += amount;
    if (quantity < 0n) throw new Error('取消後に在庫不足になるため、この入庫は取り消せません。');
    value = nextValue(value,amount,currentPrice,quantity);
    if (quantity > 0n) unitCost = averagePrice(value,quantity);
  }
  return {quantity:fixedNumber(quantity),value:fixedNumber(value),unitCost:fixedNumber(unitCost),valueChange:fixedNumber(value - fixedUnits(stock.value))};
}

export function getInventoryCostSummary(movements, month, toBusinessDate) {
  let consumption = 0n;
  let losses = 0n;
  for (const movement of movements) {
    const {kind,cost,date,at} = movement;
    const businessDate = date ?? (Number.isFinite(at) ? toBusinessDate(at) : '');
    if (!businessDate.startsWith(month)) continue;
    const amount = Number.isFinite(cost) ? fixedUnits(cost) : 0n;
    if (kind === 'order' || kind === 'usage') consumption += amount;
    if (kind === 'return') consumption -= amount;
    if (kind === 'loss') losses += amount;
  }
  return {consumption:fixedNumber(consumption),losses:fixedNumber(losses)};
}
