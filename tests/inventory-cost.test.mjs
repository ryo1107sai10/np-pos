import assert from 'node:assert/strict';
import test from 'node:test';
import { apply, createDemo, summary, yen } from '../docs/engine.mjs';
import { renderReport } from '../docs/reports.mjs';
import { getStoreSettings } from '../docs/store-settings.mjs';
import { getInventoryCostSummary, stockMovementValuation, stockUsesCostYen } from '../docs/inventory-operations.mjs';

const now = Date.parse('2026-11-16T14:41:00Z');
const soda = (state) => state.stock.find((item) => item.id === 'soda');

test('stock movements and their audit use the store cutoff when closed and the assigned business day when open', () => {
  const instant = Date.parse('2026-11-17T03:01:00+09:00');
  const stockAction = {type:'stockAdjust',stockId:'soda',quantity:1,reason:'営業前に補充'};
  const legacy = createDemo('closed',instant);
  assert.equal(apply(legacy,stockAction,instant).movements[0].date,'2026-11-16');
  const configured = apply(legacy,{type:'saveControls',managerDiscountRateBps:1000,
    register:{cutoff:'03:00',hoursStart:'20:00',hoursEnd:'05:00',openingMode:'fixed',openingCash:20000}},instant);
  const adjusted = apply(configured,stockAction,instant);
  assert.equal(adjusted.movements[0].date,'2026-11-17');
  assert.equal(adjusted.auditLog[0].businessDate,'2026-11-17');
  const opened = apply(configured,{type:'open',date:'2026-11-16',openingCash:20000},instant);
  assert.equal(apply(opened,stockAction,instant).movements[0].date,'2026-11-16');
});

function adjust(state, quantity) {
  return apply(state, { type: 'stockAdjust', stockId: 'soda', quantity, reason: '数量調整' }, now);
}

function editSoda(state, fields) {
  const settings = getStoreSettings(state);
  Object.assign(soda(settings), fields);
  return apply(state, { type: 'saveStoreSettings', settings }, now);
}

test('quantity increases use the configured acquisition cost and withdrawals use weighted stock cost', () => {
  const legacy = createDemo('closed', now);
  assert.equal(adjust(legacy, 1).movements[0].unitCost, 125);

  const configured = editSoda(legacy, { defaultUnitCost: 245 });
  assert.equal(soda(configured).unitCost, 125);
  assert.equal(soda(configured).value, 3000);
  assert.deepEqual(configured.movements, legacy.movements);

  const restocked = adjust(configured, 6);
  assert.deepEqual([soda(restocked).quantity, soda(restocked).value, soda(restocked).unitCost], [30, 4470, 149]);
  assert.deepEqual([restocked.movements[0].unitCost, restocked.movements[0].cost], [245, 1470]);

  const withdrawn = adjust(restocked, -4);
  assert.deepEqual([soda(withdrawn).quantity, soda(withdrawn).value, soda(withdrawn).unitCost], [26, 3874, 149]);
  assert.deepEqual([withdrawn.movements[0].unitCost, withdrawn.movements[0].cost], [149, 596]);

  const comped = adjust(editSoda(withdrawn, { defaultUnitCost: 0 }), 1);
  assert.equal(comped.movements[0].unitCost, 0);
  assert.equal(soda(comped).value, 3874);
  assert.equal(soda(adjust(comped, -27)).value, 0);
});

test('orders and returns retain historical costs while the inventory report preserves recorded names and units', () => {
  let state = apply(createDemo('closed', now), { type: 'open', openingCash: 0 }, now);
  state = apply(state, { type: 'seat', tableIds: ['a1'], guests: 1, setId: 'set60' }, now);
  const { id: ticketId } = state.tickets[0];
  state = apply(state, { type: 'order', ticketId, items: [{ menuId: 'castDrink', quantity: 1, castIds: ['cast1'] }] }, now);
  const line = state.tickets[0].lines.at(-1);
  const originalMovement = state.movements[0];
  assert.equal(line.stockUses[0].unitCost, 125);

  state = editSoda(state, { name: 'ソーダ新名称', unit: '袋', minimum: 0.000001, defaultUnitCost: 245 });
  assert.deepEqual(state.movements[0], originalMovement);
  state = adjust(state, 1.25);
  assert.equal(soda(state).unitCost, 131);
  state = apply(state, { type: 'cancelLine', ticketId, lineId: line.id, returnStock: true, reason: '注文の変更' }, now);
  assert.equal(soda(state).quantity, 25.25);
  assert.equal(soda(state).value, 3306.25);
  assert.equal(state.movements[0].unitCost, 125);
  assert.deepEqual(state.movements.at(-1), originalMovement);

  const html = renderReport('stock', state, { summary, yen, escape: String, icon: () => '' });
  assert.match(html, /仕入原価<\/span>¥245/);
  assert.match(html, /0\.000001 袋/);
  assert.match(html, /ソーダ新名称<\/strong>/);
  assert.match(html, /クラブソーダ<\/strong><\/td>\s*<td>注文出庫[\s\S]*?−0\.25<span class="lr-unit"> 本/);
});

const inventoryManager = { id: 'manager', label: '在庫担当', role: 'manager' };
function inventoryOperation(state, fields, actor = inventoryManager) {
  return apply(state, { type: 'recordStockOperation', stockId: 'soda', reason: '棚の現物を確認', ...fields }, now, actor);
}

test('six-place inventory valuation and purchase reversal preserve the exact recorded value change', () => {
  const initial = createDemo('closed',now);
  // 0.123456 + 0.000003 * 2.5 = 0.1234635 exactly; the previous
  // floating-point expression rounded this half-microyen down.
  Object.assign(soda(initial),{quantity:1,value:0.123456,unitCost:0.123456});
  const purchase = inventoryOperation(initial,{kind:'purchase',quantity:0.000003,unitCost:2.5});
  assert.equal(soda(purchase).quantity,1.000003);
  assert.equal(soda(purchase).value,0.123464);
  assert.equal(purchase.movements[0].cost,0.000008);
  assert.equal(purchase.movements[0].valueChange,0.000008);
  const reversed = inventoryOperation(purchase,{kind:'purchaseCancellation',purchaseId:purchase.movements[0].id});
  assert.equal(soda(reversed).quantity,1);
  assert.equal(soda(reversed).value,0.123456);
  assert.equal(soda(reversed).unitCost,0.123456);
  assert.equal(reversed.movements[0].valueChange,-0.000008);
  assert.equal(purchase.movements[0].valueChange,0.000008);
  assert.equal(soda(initial).value,0.123456);
});

test('inventory cost summaries sum six-place values and line costs round half-yen exactly', () => {
  assert.equal(stockUsesCostYen([{quantity:0.29,unitCost:50}]),15);
  assert.equal(stockUsesCostYen([{quantity:0.29,unitCost:25},{quantity:0.29,unitCost:25}]),15);
  const movements = [
    {kind:'order',cost:0.1,date:'2026-11-16'},
    {kind:'usage',cost:0.2,date:'2026-11-16'},
    {kind:'return',cost:0.1,date:'2026-11-16'},
    {kind:'loss',cost:0.123456,date:'2026-11-16'},
    {kind:'loss',cost:0.000001,date:'2026-11-16'},
  ];
  assert.deepEqual(getInventoryCostSummary(movements,'2026-11',String),{consumption:0.2,losses:0.123457});
  assert.throws(() => stockMovementValuation({name:'原価試験',quantity:999999,value:100000000000000,unitCost:100000000},0.000001,1),/精度/);
});

test('receipts use actual purchase cost and loss and consumption preserve distinct movement types', () => {
  const initial = createDemo('closed', now);
  const purchased = inventoryOperation(initial, { kind: 'purchase', quantity: 6, unitCost: 245 });
  assert.deepEqual([soda(purchased).quantity, soda(purchased).unitCost, soda(purchased).value], [30, 149, 4470]);
  assert.equal(soda(purchased).defaultUnitCost, 125);
  assert.equal(purchased.auditLog[0].after.unitCost, 245);
  const discarded = inventoryOperation(purchased, { kind: 'loss', quantity: 1.5 });
  const consumed = inventoryOperation(discarded, { kind: 'usage', quantity: 0.5 });
  assert.equal(soda(consumed).quantity, 28);
  assert.equal(soda(consumed).value, 4172);
  assert.deepEqual(consumed.movements.map(({ kind, quantity }) => [kind, quantity]), [['usage', -0.5], ['loss', -1.5], ['purchase', 6]]);
  assert.throws(() => inventoryOperation(initial, { kind: 'loss', quantity: 25 }), /不足/);
  assert.throws(() => inventoryOperation(initial, { kind: 'usage', quantity: -1 }), /正の数/);
  assert.throws(() => inventoryOperation(initial, { kind: 'purchase', quantity: 1, unitCost: -1 }), /仕入単価/);
  assert.equal(soda(initial).quantity, 24);
});

test('recording stock and its cash expense together keeps receipt valuation separate from the register amount', () => {
  const unopened = createDemo('closed',now);
  const action = {kind:'purchase',quantity:3,unitCost:245,cashPayment:{amount:850,destination:'飲料卸'}};
  assert.throws(() => inventoryOperation(unopened,action), /営業中/);
  const initial = apply(unopened,{type:'open',openingCash:20_000},now);
  assert.throws(() => inventoryOperation(initial,{...action,cashPayment:{amount:1.5}}), /円単位/);
  assert.equal(soda(initial).quantity,24);
  assert.deepEqual(initial.movements,[]);
  assert.equal(summary(initial).expectedCash,20_000);

  const purchased = inventoryOperation(initial,action);
  const [receipt] = purchased.movements;
  const [expense] = purchased.cashMovements;
  assert.equal(receipt.cost,735);
  assert.equal(receipt.cashMovementId,expense.id);
  assert.equal(expense.stockPurchaseId,receipt.id);
  assert.equal(expense.date,receipt.date);
  assert.deepEqual([expense.kind,expense.category,expense.amount,expense.destination],['expense','purchase',850,'飲料卸']);
  assert.equal(summary(purchased).expectedCash,19_150);
  assert.equal(summary(purchased).expenses,850);
  assert.equal(purchased.auditLog[0].after.cashPayment.amount,850);
  const api = {summary,yen,escape:String,icon:() => ''};
  assert.match(renderReport('stock',purchased,api), /レジ現金支払 ¥850/);
  assert.match(renderReport('cash',purchased,api), /在庫の入庫と同時に記録/);

  const edited = apply(purchased,{type:'editCashMovement',movementId:expense.id,kind:'expense',category:'purchase',amount:900,
    destination:'飲料卸',reason:'伝票金額を訂正',correctionReason:'税込の支払額に訂正'},now,inventoryManager);
  assert.equal(edited.cashMovements[0].stockPurchaseId,receipt.id);
  assert.equal(edited.movements[0].cost,735);
  assert.equal(summary(edited).expectedCash,19_100);
  const cancellation = {kind:'purchaseCancellation',purchaseId:receipt.id};
  const stockOnly = inventoryOperation(edited,cancellation);
  assert.equal(soda(stockOnly).quantity,24);
  assert.equal(summary(stockOnly).expectedCash,19_100);
  assert.throws(() => inventoryOperation(edited,{...cancellation,voidPurchaseCash:{id:expense.id,amount:850}}), /記録が更新/);
  const both = inventoryOperation(edited,{...cancellation,voidPurchaseCash:{id:expense.id,amount:900}});
  assert.equal(soda(both).quantity,24);
  assert.equal(summary(both).expenses,0);
  assert.equal(summary(both).expectedCash,20_000);
  assert.equal(both.auditLog[0].before.cashPayment.amount,900);
  assert.equal(both.auditLog[0].after.cashPayment.voidedAt,now);
  assert.match(renderReport('stock',both,api), /レジ現金支払 ¥900 ／ 取消済み/);
});

test('stocktake records the book quantity and actual count even with no difference, and rejects stale or unauthorized counts', () => {
  const initial = createDemo('closed', now);
  const corrected = inventoryOperation(initial, { kind: 'stocktake', bookQuantity: 24, actualQuantity: 23.75 });
  const { bookQuantity, actualQuantity, quantity, kind } = corrected.movements[0];
  assert.deepEqual({ bookQuantity, actualQuantity, quantity, kind }, { bookQuantity: 24, actualQuantity: 23.75, quantity: -0.25, kind: 'stocktake' });
  assert.throws(() => inventoryOperation(corrected, { kind: 'stocktake', bookQuantity: 24, actualQuantity: 23.75 }), /帳簿在庫が更新/);
  assert.throws(() => inventoryOperation(corrected, { kind: 'stocktake', bookQuantity: 23.75, actualQuantity: -1 }), /0以上/);
  assert.throws(() => inventoryOperation(corrected, { kind: 'stocktake', bookQuantity: 23.75, actualQuantity: 23.75 },
    { ...inventoryManager, role: 'staff' }), /権限/);
  const verified = inventoryOperation(corrected, { kind: 'stocktake', bookQuantity: 23.75, actualQuantity: 23.75 });
  assert.deepEqual(soda(verified), soda(corrected));
  assert.deepEqual(verified.movements.map((row) => row.quantity), [0, -0.25]);
  assert.equal(verified.auditLog[0].after.kind, 'stocktake');
  assert.deepEqual(verified.auditLog[0].actor, inventoryManager);
  const api = { summary, yen, escape: String, icon: () => '' };
  const html = renderReport('stock', verified, api);
  assert.match(html, /data-action="stocktake"/);
  assert.match(html, /帳簿 24 本 → 実数 23\.75 本/);
  assert.doesNotMatch(renderReport('stock', verified, { ...api, canAdjustStock: false }), /data-action="stock(?:take|-adjust)"/);
});
