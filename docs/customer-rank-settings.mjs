const defaults = Object.freeze({enabled:true,lookbackDays:90,regularMinVisits:2,regularMinSales:20000,vipMinVisits:4,vipMinSales:60000});
const integer = (value,min,max) => Number.isSafeInteger(value) && value>=min && value<=max;
export function normalizeCustomerRankSettings(settings) {
  if (!settings || typeof settings!=='object' || Array.isArray(settings) || Object.keys(settings).length!==Object.keys(defaults).length
    || !Object.keys(defaults).every(key=>Object.hasOwn(settings,key))
    || typeof settings.enabled!=='boolean' || !integer(settings.lookbackDays,30,730)
    || !integer(settings.regularMinVisits,1,settings.lookbackDays) || !integer(settings.vipMinVisits,settings.regularMinVisits,settings.lookbackDays)
    || !integer(settings.regularMinSales,0,1000000000) || !integer(settings.vipMinSales,settings.regularMinSales,1000000000)
    || (settings.regularMinVisits===settings.vipMinVisits&&settings.regularMinSales===settings.vipMinSales)) {
    throw new Error('顧客ランクの集計日数・来店日数・売上基準を確認してください。VIPの基準は常連以上とし、少なくとも一方の条件を厳しくしてください。');
  }
  return Object.fromEntries(Object.keys(defaults).map(key=>[key,settings[key]]));
}
export const validCustomerRankSettings = settings => {
  if(settings===undefined)return true;
  try {normalizeCustomerRankSettings(settings);return true;}catch{return false;}
};
export const getCustomerRankSettings = state => state.customerRankSettings===undefined?{...defaults}:normalizeCustomerRankSettings(state.customerRankSettings);
export function saveCustomerRankSettings(state,action,actor) {
  if(actor?.role!=='admin')throw new Error('顧客ランク基準を変更できるのは店舗管理者のみです。');
  if(typeof action.reason!=='string'||!action.reason.trim()||action.reason.length>120)throw new Error('変更理由を120文字以内で入力してください。');
  state.customerRankSettings=normalizeCustomerRankSettings(action.settings);
}
