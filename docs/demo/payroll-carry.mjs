// Final payroll records stay immutable. A separate signed adjustment is assigned to
// a later not-yet-finalized month; the original month's rounding/rates are used.
const monthPattern=/^(?!0000)\d{4}-(?:0[1-9]|1[0-2])$/;
const datePattern=/^(?!0000)\d{4}-\d{2}-\d{2}$/;
const validDate=value=>typeof value==='string'&&datePattern.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
const validMonth=value=>typeof value==='string'&&monthPattern.test(value);
const validText=(value,max)=>typeof value==='string'&&value.trim()!==''&&value.length<=max;
const safe=value=>Number.isSafeInteger(value);
const nonnegative=value=>safe(value)&&value>=0;
const operations=new Set(['correctSettledContents','refundSettledLine','cancelSettlement']);
const assert=(ok,message)=>{if(!ok)throw new Error(message);};
const maxRows=10000;
const unavailable='確定済み給与に影響するため処理できません。繰越調整の設定と確定月・給与ルールを確認してください。';
const getFinal=(state,month,castId)=>(state.payroll?.records??[]).find(row=>row.month===month&&row.castId===castId&&row.status==='final');
const rowsForSource=(state,sourceMonth,castId)=>(state.payrollCorrections??[]).filter(row=>row.sourceMonth===sourceMonth&&row.castId===castId);
export const carrySettingValid=value=>value===undefined||typeof value==='boolean';
export function saveCarrySetting(state,action,actor){assert(actor.role==='admin'&&typeof action.enabled==='boolean'&&validText(action.reason,120),'繰越調整の設定と変更理由を確認してください。');state.payrollCarryEnabled=action.enabled;}
export function nextPayrollMonth(month){const [year,m]=month.split('-').map(Number);return m===12?`${String(year+1).padStart(4,'0')}-01`:`${String(year).padStart(4,'0')}-${String(m+1).padStart(2,'0')}`;}
export function carrySummary(state,month,castId){
 const rows=(state.payrollCorrections??[]).filter(row=>row.targetMonth===month&&row.castId===castId).map(row=>({id:row.id,sourceMonth:row.sourceMonth,sourceDate:row.sourceDate,ticketNumber:row.ticketNumber,operation:row.operation,amount:row.amount}));
 const amount=rows.reduce((sum,row)=>sum+row.amount,0);assert(safe(amount),'繰越調整の金額範囲を確認してください。');return {rows,amount};
}
export function frozenCommissionTotals(snapshot){
 const attendanceUnits=(snapshot.attendanceItems??[]).filter(row=>row.kind==='points').reduce((sum,row)=>sum+row.amount*1000,0);
 const points=Math.round(snapshot.points*1000)-attendanceUnits;
 assert(nonnegative(snapshot.rawCommission)&&nonnegative(points),'確定済み給与の歩合・ポイント情報が不足しています。');
 return {raw:snapshot.rawCommission,points,...(snapshot.formulaContext?.actuals&&{actuals:snapshot.formulaContext.actuals})};
}
const storedBalance=(row,side)=>({raw:row[side+'Raw'],points:row[side+'Points'],...(row[side+'Actuals']!==undefined&&{actuals:row[side+'Actuals']})});
const equalActuals=(a,b)=>a===undefined&&b===undefined||a!=null&&b!=null&&typeof a==='object'&&typeof b==='object'&&!Array.isArray(a)&&!Array.isArray(b)&&Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(key=>Object.hasOwn(b,key)&&a[key]===b[key]);
const equalBalance=(a,b)=>a.raw===b.raw&&a.points===b.points&&equalActuals(a.actuals,b.actuals);
function currentSourceBalance(state,record){
 const last=rowsForSource(state,record.month,record.castId).at(-1);
 return last?storedBalance(last,'after'):frozenCommissionTotals(record.snapshot);
}

function targetMonth(state,sourceMonth,castId){
 let month=state.day.date.slice(0,7);
 if(month<=sourceMonth)month=nextPayrollMonth(sourceMonth);
 for(let i=0;i<240;i++,month=nextPayrollMonth(month))if(validMonth(month)&&!getFinal(state,month,castId))return month;
 throw new Error('調整先の未確定給与月が見つかりません。');
}
const commissionEntry=(rows,id)=>rows.find(row=>row.castId===id)??{amount:0,points:0,sales:0};
export function planPayrollCorrections(state,{sourceDate,before,after,change},{actualTotals,reprice}){
 const sourceMonth=sourceDate.slice(0,7),result=[];
 for(const record of state.payroll?.records??[]){
  if(record.status!=='final'||record.month!==sourceMonth)continue;
  const old=commissionEntry(before,record.castId),next=commissionEntry(after,record.castId);
  const commissionChanged=old.amount!==next.amount||old.points!==next.points||old.sales!==next.sales;
  const referencesActuals=!!record.snapshot?.formulaContext?.actuals;
  const possiblyAffected=referencesActuals&&[change?.beforeTicket,change?.afterTicket].some(ticket=>ticket?.lines?.some(line=>line.castIds?.includes(record.castId)));
  if(!commissionChanged&&!possiblyAffected)continue;
  // The projected totals use the replacement ticket only and the source month's
  // frozen template. Never use today's rates, variables, attendance, or labels.
  let projected;
  if(referencesActuals){
    assert(change?.beforeTicket,'元伝票と訂正後の明細が不足しています。');
    projected=actualTotals(state,sourceMonth,record.castId,record.snapshot,change);
    if(!commissionChanged&&equalBalance(actualTotals(state,sourceMonth,record.castId,record.snapshot),projected))continue;
  }
  assert(state.payrollCarryEnabled===true&&state.day.status==='open'&&sourceMonth<state.day.date.slice(0,7)&&record.snapshot&&state.closedDays.some(day=>day.date===sourceDate),unavailable);
  const original=frozenCommissionTotals(record.snapshot),originalNet=reprice(record.snapshot,original);
  assert(originalNet===record.snapshot.net,'元の確定給与を再現できないため、繰越調整できません。');
  const balance=currentSourceBalance(state,record),actual=actualTotals(state,sourceMonth,record.castId,record.snapshot);
  assert(equalBalance(actual,balance),'元給与月の確定歩合・実績と調整台帳が一致しません。先に履歴を確認してください。');
  const newRaw=balance.raw+next.amount-old.amount,newPoints=balance.points+Math.round(next.points*1000)-Math.round(old.points*1000);
  assert(nonnegative(newRaw)&&nonnegative(newPoints),'元給与月の歩合・ポイントがマイナスになります。');
  if(projected)assert(projected.raw===newRaw&&projected.points===newPoints,'訂正後の歩合・ポイントと実績が一致しません。');
  const newBalance={raw:newRaw,points:newPoints,...(projected?.actuals&&{actuals:projected.actuals})};
  const beforeNet=reprice(record.snapshot,balance),afterNet=reprice(record.snapshot,newBalance);
  const amount=afterNet-beforeNet;assert(safe(amount),'繰越調整の金額範囲を確認してください。');
  result.push({castId:record.castId,sourceMonth,targetMonth:targetMonth(state,sourceMonth,record.castId),sourceDate,
    beforeRaw:balance.raw,afterRaw:newRaw,beforePoints:balance.points,afterPoints:newPoints,...(referencesActuals&&{beforeActuals:balance.actuals,afterActuals:newBalance.actuals}),beforeNet,afterNet,amount});
 }
 assert((state.payrollCorrections??[]).length+result.length<=maxRows,'繰越調整台帳の保存上限に達しました。');
 return result;
}

export function recordPayrollCorrections(state,plans,{ticket,operation,at,actor,reason,allocateId}){
 if(!plans.length)return;
 assert(operations.has(operation)&&actor.role==='admin'&&validText(reason,120),'給与訂正の理由を確認してください。');
 const rows=state.payrollCorrections??=[];
 for(const plan of plans)rows.push({...plan,id:allocateId(),ticketId:ticket.id,ticketNumber:ticket.number,operation,at,postingDate:state.day.date,actor:{id:actor.id,label:actor.label,role:actor.role},reason:reason.trim()});
}
export function validateCarryLedger(state,{actualTotals,reprice}){
 assert(carrySettingValid(state.payrollCarryEnabled),'給与繰越調整設定を確認してください。');
 const rows=state.payrollCorrections===undefined?[]:state.payrollCorrections;
 assert(Array.isArray(rows)&&rows.length<=maxRows,'給与繰越調整台帳を確認してください。');
 const seen=new Set(),events=new Set(),balances=new Map();
 const tickets=[...state.tickets.map(ticket=>({date:state.day.date,ticket})),...state.closedDays.flatMap(day=>(day.ticketSnapshots??[]).map(ticket=>({date:day.date,ticket}))),...(state.cancelledSettlements??[]).map(row=>({date:row.date,ticket:row.receipt}))];
 for(const row of rows){
  assert(row&&validText(row.id,128)&&!seen.has(row.id)&&validText(row.castId,128)&&validText(row.ticketId,128)&&safe(row.ticketNumber)&&row.ticketNumber>0
    &&validMonth(row.sourceMonth)&&validMonth(row.targetMonth)&&row.sourceMonth<row.targetMonth&&validDate(row.sourceDate)&&row.sourceDate.slice(0,7)===row.sourceMonth
    &&validDate(row.postingDate)&&row.postingDate.slice(0,7)>row.sourceMonth&&row.targetMonth>=row.postingDate.slice(0,7)&&nonnegative(row.at)
    &&operations.has(row.operation)&&validText(row.reason,120)&&row.actor?.role==='admin'&&validText(row.actor.id,256)&&validText(row.actor.label,320)
    &&[row.beforeRaw,row.afterRaw,row.beforePoints,row.afterPoints].every(nonnegative)&&[row.beforeNet,row.afterNet,row.amount].every(safe),'給与繰越調整台帳を確認してください。');
  seen.add(row.id);const event=JSON.stringify([row.ticketId,row.castId,row.operation,row.at,row.beforeRaw,row.beforePoints,row.beforeActuals]);assert(!events.has(event),'給与繰越調整が重複しています。');events.add(event);
  const final=getFinal(state,row.sourceMonth,row.castId);
  assert(final?.snapshot&&final.finalizedAt<=row.at&&tickets.some(entry=>entry.date===row.sourceDate&&entry.ticket.id===row.ticketId&&entry.ticket.number===row.ticketNumber),'給与繰越調整の元明細を確認してください。');
  if(row.operation==='refundSettledLine')assert((state.partialRefunds??[]).some(record=>record.ticketId===row.ticketId&&record.date===row.sourceDate&&record.refundDate===row.postingDate&&record.at===row.at),'部分返金と給与調整の参照を確認してください。');
  if(row.operation==='cancelSettlement'){const cancellation=(state.cancelledSettlements??[]).find(record=>record.ticketId===row.ticketId&&record.date===row.sourceDate&&record.at===row.at);const delta=cancellation?.receipt?.settlement?.commission?.find(entry=>entry.castId===row.castId);assert(cancellation&&(delta||row.beforeActuals)&&row.beforeRaw-row.afterRaw===(delta?.amount??0)&&row.beforePoints-row.afterPoints===Math.round((delta?.points??0)*1000),'会計取消と給与調整の参照を確認してください。');}
  const key=JSON.stringify([row.sourceMonth,row.castId]),prior=balances.get(key),balance=prior?storedBalance(prior,'after'):frozenCommissionTotals(final.snapshot);
  assert((!prior||prior.at<=row.at)&&equalBalance(balance,storedBalance(row,'before'))
    &&(balance.actuals===undefined?row.afterActuals===undefined:row.afterActuals!==undefined)
    &&reprice(final.snapshot,balance)===row.beforeNet&&reprice(final.snapshot,storedBalance(row,'after'))===row.afterNet&&row.amount===row.afterNet-row.beforeNet,'給与繰越調整の計算結果を確認してください。');
  const target=getFinal(state,row.targetMonth,row.castId);assert(!target||target.finalizedAt>=row.at,'調整先の確定時刻を確認してください。');
  balances.set(key,row);
 }
 for(const row of balances.values()){
  const final=getFinal(state,row.sourceMonth,row.castId);
  const actual=actualTotals(state,row.sourceMonth,row.castId,final.snapshot);assert(equalBalance(actual,storedBalance(row,'after')),'元伝票と給与繰越調整台帳の残高が一致しません。');
 }
}
export function sanitizeImportedCarry(state){if(state.payrollCorrections)for(const row of state.payrollCorrections)row.actor={id:'imported-browser',label:'ブラウザー移行記録',role:'admin'};}
