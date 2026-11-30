// Area pricing is required at admission. A free-time visit is charged once,
// at the initial-plan price, until the next configured Tokyo clock time.
// Existing extension/checkout rules take over from the frozen end time.
const clockTime=/^(?:[01]\d|2[0-3]):[0-5]\d$/;
const setIdPattern=/^[a-zA-Z0-9_-]{1,128}$/;
const minute=60_000, day=24*60*minute, tokyoOffset=9*60*minute;
const maxRules=100;
const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const areaName=value=>typeof value==='string'&&value.length>0&&value.length<=24&&value===value.trim()&&!/[\p{Cc}\u2028\u2029]/u.test(value);
function check(ok,message){if(!ok)throw new Error(message);}
const emptyPricing=()=>({areaRules:[],freeTimeRules:[]});

export function normalizeSeatPricing(value,{areas,menu}={}){
  check(record(value)&&Object.keys(value).every(key=>['areaRules','freeTimeRules'].includes(key))
    && Array.isArray(value.areaRules)&&value.areaRules.length<=maxRules
    && Array.isArray(value.freeTimeRules)&&value.freeTimeRules.length<=maxRules,
    'エリア別料金・フリータイムの設定を確認してください。');
  const enabled=menu&&new Set(menu.filter(row=>row.category==='セット'&&row.enabled!==false).map(row=>row.id));
  const allowedAreas=areas&&new Set(areas);
  const seenAreas=new Set(),seenSets=new Set();
  const validSet=id=>typeof id==='string'&&setIdPattern.test(id)&&(!enabled||enabled.has(id));
  const areaRules=Array.from(value.areaRules,row=>{
    check(record(row)&&Object.keys(row).every(key=>['area','setId'].includes(key))
      && areaName(row.area)&&(!allowedAreas||allowedAreas.has(row.area))&&!seenAreas.has(row.area)
      && validSet(row.setId),'エリアと利用できる初回セットを選択してください。');
    seenAreas.add(row.area);
    return {area:row.area,setId:row.setId};
  }).sort((a,b)=>a.area.localeCompare(b.area,'ja'));
  const freeTimeRules=Array.from(value.freeTimeRules,row=>{
    check(record(row)&&Object.keys(row).every(key=>['setId','end'].includes(key))
      && validSet(row.setId)&&!seenSets.has(row.setId)&&typeof row.end==='string'&&clockTime.test(row.end),
      'フリータイムの初回セットと終了時刻を確認してください。');
    seenSets.add(row.setId);
    return {setId:row.setId,end:row.end};
  }).sort((a,b)=>a.setId.localeCompare(b.setId));
  return {areaRules,freeTimeRules};
}

export function isValidSeatPricing(value,context){
  if(value===undefined)return true;
  try{normalizeSeatPricing(value,context);return true;}catch{return false;}
}
export function getSeatPricing(state){return state.seatPricing??emptyPricing();}
export function validateSeatPricingTargets(state,areas){
  if(state.seatPricing===undefined)return;
  try{normalizeSeatPricing(state.seatPricing,{areas:areas??state.layoutAreas??[...new Set(state.tables.map(table=>table.area))],menu:state.menu});}
  catch(error){throw new Error('エリア別料金・フリータイムで使用中のエリアまたは初回セットがあります。先に指定を解除してください。'+error.message);}
}
export function requiredSeatSet(state,tableIds){
  if(!tableIds.length)return null;
  const rules=new Map(getSeatPricing(state).areaRules.map(row=>[row.area,row.setId]));
  if(!rules.size)return null;
  const tables=new Map((state.tables??[]).map(row=>[row.id,row]));
  const setIds=new Set(tableIds.map(id=>rules.get(tables.get(id)?.area)??null));
  check(setIds.size===1,'料金設定が異なるエリアを同じ伝票で利用できません。伝票を分けて登録してください。');
  return [...setIds][0];
}
export function freeTimeCutoff(state,setId){
  return getSeatPricing(state).freeTimeRules.find(rule=>rule.setId===setId)?.end;
}
export function nextFreeTimeEnd(arrivedAt,end){
  check(Number.isSafeInteger(arrivedAt)&&typeof end==='string'&&clockTime.test(end),'来店時刻とフリータイムの終了時刻を確認してください。');
  const [hour,minutes]=end.split(':').map(Number);
  let result=Math.floor((arrivedAt+tokyoOffset)/day)*day+(hour*60+minutes)*minute-tokyoOffset;
  if(result<=arrivedAt)result+=day;
  check(Number.isSafeInteger(result),'終了時刻を確認してください。');
  return result;
}
export function validSeatQuote(value){
  if(value===undefined)return true;
  return record(value)&&Object.keys(value).every(key=>['unitPrice','requiredSetId','freeTimeEnd','initialEndsAt'].includes(key))
    &&Number.isSafeInteger(value.unitPrice)&&value.unitPrice>=0&&value.unitPrice<=100_000_000
    &&(value.requiredSetId===null||typeof value.requiredSetId==='string'&&setIdPattern.test(value.requiredSetId))
    &&(value.freeTimeEnd===null?value.initialEndsAt===undefined:
      typeof value.freeTimeEnd==='string'&&clockTime.test(value.freeTimeEnd)&&Number.isSafeInteger(value.initialEndsAt)&&value.initialEndsAt>=0);
}
export function seatQuote(state,tableIds,set,arrivedAt) {
  const requiredSetId=requiredSeatSet(state,tableIds),freeTimeEnd=freeTimeCutoff(state,set.id)??null;
  return {unitPrice:set.price,requiredSetId,freeTimeEnd,
    ...(freeTimeEnd&&{initialEndsAt:nextFreeTimeEnd(arrivedAt,freeTimeEnd)})};
}
export function resolveSeatPricing(state,tableIds,set,arrivedAt,expected){
  const quote=seatQuote(state,tableIds,set,arrivedAt);
  const {requiredSetId:required,freeTimeEnd:end}=quote;
  check(!required||set.id===required,'このエリアに指定された初回セットを選択してください。');
  check(expected===undefined||validSeatQuote(expected)&&Object.keys(quote).every(key=>quote[key]===expected[key]),
    '料金・フリータイム終了時刻が変わりました。来店登録を開き直してください。');
  const endsAt=end?quote.initialEndsAt:arrivedAt+set.duration*minute;
  if(!required&&!end)return {endsAt};
  const areas=[...new Set(tableIds.map(id=>state.tables.find(row=>row.id===id).area))].sort((a,b)=>a.localeCompare(b,'ja'));
  const pricing={areas,unitPrice:set.price,arrivedAt,initialEndsAt:endsAt,
    ...(required&&{requiredSetId:required}),...(end&&{freeTimeEnd:end}),...(!end&&{duration:set.duration})};
  return {endsAt,pricing};
}

export function validSeatPricingLine(line){
  const pricing=line?.seatPricing;
  if(pricing===undefined)return true;
  if(!record(pricing)||Object.keys(pricing).some(key=>!['areas','unitPrice','arrivedAt','initialEndsAt','requiredSetId','freeTimeEnd','duration'].includes(key))
    || line.category!=='セット'||!Array.isArray(pricing.areas)||pricing.areas.length<1||pricing.areas.length>maxRules
    || new Set(pricing.areas).size!==pricing.areas.length||!pricing.areas.every(areaName)||(!pricing.requiredSetId&&!pricing.freeTimeEnd)
    ||(pricing.requiredSetId!==undefined&&(typeof pricing.requiredSetId!=='string'||!setIdPattern.test(pricing.requiredSetId)||pricing.requiredSetId!==line.menuId))
    ||!Number.isSafeInteger(pricing.unitPrice)||pricing.unitPrice<0||pricing.unitPrice>100_000_000||pricing.unitPrice!==line.price
    ||!Number.isSafeInteger(pricing.arrivedAt)||pricing.arrivedAt<0||!Number.isSafeInteger(pricing.initialEndsAt))return false;
  if(pricing.freeTimeEnd!==undefined){
    try{return pricing.duration===undefined&&pricing.initialEndsAt===nextFreeTimeEnd(pricing.arrivedAt,pricing.freeTimeEnd);}catch{return false;}
  }
  return Number.isInteger(pricing.duration)&&pricing.duration>0&&pricing.duration<=1440
    &&pricing.initialEndsAt===pricing.arrivedAt+pricing.duration*minute;
}
