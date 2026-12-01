import { isPersonalSalesDiscountMode } from './personal-sales.mjs';
import { stockUsesCostYen } from './inventory-operations.mjs';

const rateDivisor = 10_000;
export const defaultItemTaxRateBps = 1_000;
const roundingModes = new Set(['floor', 'round', 'ceil']);
const serviceBases = new Set(['afterDiscount', 'beforeDiscount']);
const priceModes = new Set(['exclusive', 'inclusive', 'serviceInclusive']);
export const castAllocationUnits = Object.freeze({
  amount:Object.freeze([1,10,100]), points:Object.freeze([1,10,100]),
  quantity:Object.freeze([10,100,1000]), sales:Object.freeze([1,10,100]), cost:Object.freeze([1,10,100]),
});
export const serviceRoundingUnits = Object.freeze([1,10,100]);
export const commissionQuantityScale = 10_000;
const defaults = Object.freeze({
  serviceRateBps: 2_000,
  serviceRounding: 'floor',
  taxRounding: 'floor',
  serviceBase: 'afterDiscount',
  priceMode: 'exclusive',
});

function projectSettings({ serviceRateBps, serviceRounding, serviceRoundingUnit, taxRounding, serviceBase, priceMode, personalSalesDiscountMode,
  allowOrderServiceExclusion, allowOrderTaxOverride, allowOrderLineDiscount, castAllocation }) {
  return { serviceRateBps, serviceRounding, taxRounding, serviceBase, priceMode,
    ...(serviceRoundingUnit !== undefined && {serviceRoundingUnit}),
    ...(personalSalesDiscountMode !== undefined && {personalSalesDiscountMode}),
    ...(castAllocation !== undefined && {castAllocation:Object.fromEntries(Object.entries(castAllocation)
      .map(([key,{unit,mode}]) => [key,{unit,mode}]))}),
    ...(allowOrderServiceExclusion !== undefined && {allowOrderServiceExclusion}),
    ...(allowOrderTaxOverride !== undefined && {allowOrderTaxOverride}),
    ...(allowOrderLineDiscount !== undefined && {allowOrderLineDiscount}) };
}

function validCastAllocation(value) {
  return value && typeof value === 'object' && !Array.isArray(value) && Object.entries(value).every(([key,rule]) =>
    Object.hasOwn(castAllocationUnits,key) && rule && typeof rule === 'object' && !Array.isArray(rule)
    && castAllocationUnits[key].includes(rule.unit) && roundingModes.has(rule.mode));
}

export function isValidCalculationSettings(settings) {
  return settings !== null && typeof settings === 'object' && !Array.isArray(settings)
    && Number.isSafeInteger(settings.serviceRateBps) && settings.serviceRateBps >= 0 && settings.serviceRateBps <= rateDivisor
    && roundingModes.has(settings.serviceRounding) && roundingModes.has(settings.taxRounding)
    && serviceBases.has(settings.serviceBase) && priceModes.has(settings.priceMode)
    && (settings.serviceRoundingUnit === undefined || serviceRoundingUnits.includes(settings.serviceRoundingUnit))
    && (settings.personalSalesDiscountMode === undefined || isPersonalSalesDiscountMode(settings.personalSalesDiscountMode))
    && (settings.castAllocation === undefined || validCastAllocation(settings.castAllocation))
    && ['allowOrderServiceExclusion','allowOrderTaxOverride','allowOrderLineDiscount']
      .every((key) => settings[key] === undefined || typeof settings[key] === 'boolean');
}

export function normalizeCalculationSettings(settings) {
  if (!isValidCalculationSettings(settings)) {
    throw new Error('サービス料率、税、値引きと端数処理の設定を確認してください。');
  }
  return projectSettings(settings);
}

export function getCalculationSettings(state) {
  return isValidCalculationSettings(state.calculationSettings) ? projectSettings(state.calculationSettings) : { ...defaults };
}

// Rules are selected using the explicitly opened business date, not the
// wall-clock date. Existing receipts keep their own frozen calculation model.
const ruleDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
const historyLimit=2000;
const ruleText=(value,max)=>typeof value==='string'&&value.trim().length>0&&value.length<=max;
const sameSettings=(a,b)=>JSON.stringify(normalizeCalculationSettings(a))===JSON.stringify(normalizeCalculationSettings(b));
export const validCalculationRuleDate=ruleDate;
export function calculationRuleAt(history,date){
  let selected=null;
  for(const row of history?.versions??[])if(row.effectiveFrom<=date&&(!selected||row.effectiveFrom>=selected.effectiveFrom))selected=row;
  return selected;
}
export function calculationRuleMinimumDate(state,businessDay){return state.day?.status==='open'?state.day.date:state.day?.date>businessDay?state.day.date:businessDay;}
export function activateCalculationRule(state,date){
  if(!state.calculationRuleHistory)return;
  const history=state.calculationRuleHistory;
  history.appliedDate=date;
  state.calculationSettings=normalizeCalculationSettings(calculationRuleAt(history,date)?.settings??history.baseline);
}
export function recordCalculationRule(state,{settings,effectiveFrom,reason,actor,at,id,minimumDate,source='manual'}){
  if(!ruleDate(effectiveFrom)||effectiveFrom<minimumDate||!ruleText(reason,120))throw new Error('計算設定の適用開始日と変更理由を確認してください。過去の営業日は変更できません。');
  if(!state.calculationRuleHistory)state.calculationRuleHistory={baseline:getCalculationSettings(state),appliedDate:minimumDate,versions:[]};
  const history=state.calculationRuleHistory;
  if(history.versions.length>=historyLimit)throw new Error('計算設定履歴の保存上限です。');
  if(history.versions.length&&at<history.versions.at(-1).at)throw new Error('設定変更の日時を確認してください。');
  history.versions.push({id,effectiveFrom,settings:normalizeCalculationSettings(settings),at,actor:{id:actor.id,label:actor.label,role:actor.role},reason:reason.trim(),source});
  // An immediate edit overrides the previous version for this day without
  // reopening it for any existing ticket; future dates are activated by open.
  if(effectiveFrom===minimumDate)activateCalculationRule(state,minimumDate);
  else if(state.calculationSettings===undefined)state.calculationSettings=normalizeCalculationSettings(history.baseline);
}
export function validCalculationRuleHistory(state){
  try{
    const history=state.calculationRuleHistory,tickets=[...(state.tickets??[]),...(state.closedDays??[]).flatMap(day=>day.ticketSnapshots??[]),...(state.cancelledSettlements??[]).map(row=>row.receipt)];
    if(history===undefined)return !tickets.some(ticket=>ticket?.calculationRuleId!==undefined);
    if(!history||typeof history!=='object'||Array.isArray(history)||!isValidCalculationSettings(history.baseline)||!ruleDate(history.appliedDate)||
      !Array.isArray(history.versions)||history.versions.length<1||history.versions.length>historyLimit||!isValidCalculationSettings(state.calculationSettings)||
      state.day?.status==='open'&&state.day.date!==history.appliedDate)return false;
    const ids=new Map();let lastAt=-1;
    for(const row of history.versions){
      if(!row||!ruleText(row.id,128)||ids.has(row.id)||!ruleDate(row.effectiveFrom)||!isValidCalculationSettings(row.settings)||!Number.isSafeInteger(row.at)||row.at<lastAt||row.at<0||
        !row.actor||row.actor.role!=='admin'||!ruleText(row.actor.id,256)||!ruleText(row.actor.label,320)||!ruleText(row.reason,120)||!['manual','configuration'].includes(row.source))return false;
      ids.set(row.id,row);lastAt=row.at;
    }
    return sameSettings(state.calculationSettings,calculationRuleAt(history,history.appliedDate)?.settings??history.baseline)
      &&tickets.every(ticket=>ticket?.calculationRuleId===undefined||ids.has(ticket.calculationRuleId)&&sameSettings(ticket.calculationSettings,ids.get(ticket.calculationRuleId).settings));
  }catch{return false;}
}
export function exportCalculationSchedule(state){
  const history=state.calculationRuleHistory;if(!history)return undefined;
  const latest=new Map();for(const row of history.versions)if(row.effectiveFrom>history.appliedDate)latest.set(row.effectiveFrom,row.settings);
  return [...latest].sort(([a],[b])=>a.localeCompare(b)).map(([effectiveFrom,settings])=>({effectiveFrom,settings:normalizeCalculationSettings(settings)}));
}
export function normalizeCalculationSchedule(value){
  if(!Array.isArray(value)||value.length>historyLimit||new Set(value.map(row=>row?.effectiveFrom)).size!==value.length||value.some(row=>!row||!ruleDate(row.effectiveFrom)||!isValidCalculationSettings(row.settings)))throw new Error('将来の計算設定の適用開始日を確認してください。');
  return value.map(({effectiveFrom,settings})=>({effectiveFrom,settings:normalizeCalculationSettings(settings)})).sort((a,b)=>a.effectiveFrom.localeCompare(b.effectiveFrom));
}
export function canExcludeOrderService(state, role) {
  return role === 'admin' && getCalculationSettings(state).allowOrderServiceExclusion === true;
}

export function canOverrideOrderTax(state, role) {
  return role === 'admin' && getCalculationSettings(state).allowOrderTaxOverride === true;
}

export function canApplyOrderLineDiscount(state, role) {
  return role === 'admin' && getCalculationSettings(state).allowOrderLineDiscount === true;
}

export function getTicketCalculationSettings(ticket) {
  if (isValidCalculationSettings(ticket.calculationSettings)) return projectSettings(ticket.calculationSettings);
  const serviceRateBps = Number.isSafeInteger(ticket.serviceRate) && ticket.serviceRate >= 0
    ? ticket.serviceRate : defaults.serviceRateBps;
  return { ...defaults, serviceRateBps };
}

export function roundCalculationRate(amount, rate, rounding = 'floor', divisor = rateDivisor, unit = 1) {
  return roundRational(BigInt(amount) * BigInt(rate),BigInt(divisor),rounding,unit);
}

function roundRational(numerator, divisor, rounding, unit) {
  const denominator = divisor * BigInt(unit);
  if (rounding === 'ceil') return Number((numerator + denominator - 1n) / denominator) * unit;
  if (rounding === 'round') return Number((numerator * 2n + denominator) / (denominator * 2n)) * unit;
  return Number(numerator / denominator) * unit;
}

export function roundedCastIncentive(fixed, base, rate, count, {mode,unit}) {
  const scale = BigInt(rateDivisor);
  const people = BigInt(count);
  return roundRational(BigInt(fixed) * scale + BigInt(base) * BigInt(rate) * people,scale * people,mode,unit);
}

export function castAllocationShare(total, count, index, rule) {
  return rule && count > 1 ? roundCalculationRate(total,1,rule.mode,count,rule.unit)
    : Math.floor(total / count) + Number(index < total % count);
}

export function castLineCost(line, index, rule) {
  if (!Array.isArray(line.stockUses)) return undefined;
  if (line.stockUses.some(({quantity,unitCost}) => !Number.isFinite(quantity) || !Number.isFinite(unitCost))) return undefined;
  const cost = stockUsesCostYen(line.stockUses);
  if (!Number.isSafeInteger(cost) || cost < 0) return undefined;
  return castAllocationShare(cost,line.castIds.length,index,rule);
}

export function calculationTaxGroup(amount, rate, { priceMode, taxRounding }) {
  const inclusive = priceMode === 'inclusive' || priceMode === 'serviceInclusive';
  const tax = roundCalculationRate(amount, rate, taxRounding, inclusive ? rateDivisor + rate : rateDivisor);
  const base = inclusive ? Number(BigInt(amount) - BigInt(tax)) : Number(amount);
  return { rate, base, tax };
}
