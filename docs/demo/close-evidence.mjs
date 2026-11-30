// Original closing totals are evidence, not a new accounting source. Keep
// compact field-level before/after changes without duplicating receipts.
const keys=['sales','guests','tickets','commission','openingCash','openingExpected','openingDifference','expectedCash','actualCash','discrepancy','reason','cashDenominations','payments','tenderPayments','depositsReceived','depositsApplied','receivableSales','recoveries','cashIn','cashOut','expenses'];
const keySet=new Set(keys),maps=new Set(['payments','tenderPayments','depositsReceived','recoveries','cashDenominations']);
const signed=new Set(['openingDifference','expectedCash','discrepancy']);
const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const date=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
const integer=value=>Number.isSafeInteger(value);
const text=(v,max)=>typeof v==='string'&&v.length<=max;
const actorValid=row=>record(row)&&text(row.id,256)&&!!row.id&&text(row.label,320)&&!!row.label&&['admin','manager','staff'].includes(row.role);
const actorCopy=({id,label,role})=>({id,label,role});
function valueOf(key,raw){
  if(raw===undefined)return null; // distinguish missing optional field from 0
  if(key==='commission')return [...raw].map(({castId,sales,amount,points})=>({castId,sales,amount,points})).sort((a,b)=>a.castId.localeCompare(b.castId));
  if(maps.has(key))return Object.fromEntries(Object.keys(raw).sort().map(k=>[k,raw[k]]));
  return raw;
}
export function closeFinancialValues(day){return Object.fromEntries(keys.map(key=>[key,valueOf(key,day[key])]));}
const validValue=(key,value)=>{
  if(value===null)return true;
  if(key==='reason')return text(value,120);
  if(key==='commission')return Array.isArray(value)&&new Set(value.map(row=>row?.castId)).size===value.length&&value.every(row=>record(row)&&text(row.castId,128)&&row.castId&&integer(row.sales)&&integer(row.amount)&&typeof row.points==='number'&&Number.isFinite(row.points)&&Object.keys(row).length===4);
  if(maps.has(key))return record(value)&&Object.keys(value).every(k=>key==='cashDenominations'?/^(10000|5000|2000|1000|500|100|50|10|5|1)$/.test(k):['cash','card','qr','bank'].includes(k))&&Object.values(value).every(v=>integer(v)&&v>=0);
  return integer(value)&&(value>=0||signed.has(key));
};
const same=(key,a,b)=>JSON.stringify(valueOf(key,a===null?undefined:a))===JSON.stringify(valueOf(key,b===null?undefined:b));
const sameValues=(a,b)=>keys.every(key=>same(key,a[key],b[key]));
const validValues=v=>record(v)&&Object.keys(v).length===keys.length&&keys.every(key=>Object.hasOwn(v,key)&&validValue(key,v[key]));
export function validCloseEvidence(day){
  try{
    const evidence=day.closeEvidence;if(evidence===undefined)return true;
    if(!record(evidence)||evidence.version!==1||evidence.closedAt!==day.closedAt||!integer(evidence.closedAt)||evidence.closedAt<0||!actorValid(evidence.closedBy)||!validValues(evidence.original)||!Array.isArray(evidence.adjustments))return false;
    const current=structuredClone(evidence.original);let lastAt=evidence.closedAt;
    for(const row of evidence.adjustments){
      if(!record(row)||!integer(row.at)||row.at<lastAt||!date(row.businessDate)||!actorValid(row.actor)||!text(row.action,80)||!row.action||!text(row.reason,120)
        ||row.auditId!==undefined&&!text(row.auditId,128)||!Array.isArray(row.changes)||!row.changes.length||new Set(row.changes.map(change=>change?.field)).size!==row.changes.length)return false;
      for(const change of row.changes){const {field,before,after}=change??{};if(!keySet.has(field)||!validValue(field,before)||!validValue(field,after)||!same(field,current[field],before)||same(field,before,after))return false;current[field]=after;}
      lastAt=row.at;
    }
    return sameValues(current,closeFinancialValues(day));
  }catch{return false;}
}
export function validCloseEvidenceSnapshot(state){return Array.isArray(state?.closedDays)&&state.closedDays.every(validCloseEvidence);}
// These commands only operate on the current live day's tickets and cannot
// modify any saved closing aggregate. All other commands use the default scan
// so new financial corrections remain covered automatically.
const currentDayOnly=new Set(['order','seat','extend','extendOverdue','syncAutoExtensions','deposit','editDeposit','cancelDeposit','settle','depart','kitchenStage','adjustTicketEnd','adjustTicketGuests','editTicketLine','cancelTicketExtension','cancelLine','saveTicketNote','move','splitTicket','mergeTicket','partialSettleTicket']);
export function preserveCloseEvidence(before,after,command,at,actor,businessDate,audit){
  if(currentDayOnly.has(command.type))return;
  const previous=new Map(before.closedDays.map(day=>[day.date,day]));
  for(const day of after.closedDays){
    const old=previous.get(day.date);
    if(!old){if(command.type==='close'){
      day.closeEvidence={version:1,closedAt:day.closedAt,closedBy:actorCopy(actor),original:closeFinancialValues(day),adjustments:[]};
      if(!validCloseEvidence(day))throw new Error('当初の締め証跡を確認してください。');
    }continue;}
    // Old records without evidence stay explicitly unknown, never backfilled.
    if(!old.closeEvidence)continue;
    const first=closeFinancialValues(old),last=closeFinancialValues(day);
    const changes=keys.filter(field=>!same(field,first[field],last[field])).map(field=>({field,before:first[field],after:last[field]}));
    if(!changes.length)continue;
    if(!validCloseEvidence(old))throw new Error('元の締め証跡と訂正履歴が一致しません。管理者に確認してください。');
    const reason=String(audit?.reason||command.correctionReason||command.reason||'操作による日報集計の変更').slice(0,120);
    day.closeEvidence.adjustments.push({at,businessDate,actor:actorCopy(actor),action:command.type,reason,...(audit?.id&&{auditId:audit.id}),changes});
    if(!validCloseEvidence(day))throw new Error('締め後の訂正履歴を確認してください。');
  }
}
// Imported browser actors are not authenticated cloud actors. Record that
// provenance explicitly and do not invent a corresponding cloud audit ID.
export function sanitizeImportedCloseEvidence(state){for(const day of state.closedDays??[]){const e=day.closeEvidence;if(!e)continue;const imported={id:'imported-browser',label:'ブラウザー移行記録',role:'admin'};e.closedBy={...imported};for(const row of e.adjustments){row.actor={...imported};delete row.auditId;}}}
