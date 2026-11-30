// Partial refunds are separate money movements, not edits to the original tender receipt.
const methods = ['cash','card','qr'];
const money = value => Number.isSafeInteger(value) && value >= 0;
const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;
const assert = (value,message) => { if (!value) throw new Error(message); };
export const partialRefundsFor = (state,ticketId) => (state.partialRefunds ?? []).filter(row=>row.ticketId===ticketId);

export function partialFinancialReceipt(ticket) {
  const {total,taxBreakdown} = ticket.settlement ?? {};
  const payments = methods.map(method=>({method,amount:(ticket.payments ?? []).filter(row=>row.method===method)
    .reduce((sum,row)=>sum+row.amount,0)})).filter(({amount})=>amount>0);
  return {id:ticket.id,number:ticket.number,deposits:[],payments,settlement:{total,taxBreakdown:structuredClone(taxBreakdown)}};
}

function validFinancialReceipt(row) {
  return row && typeof row.id==='string' && Number.isSafeInteger(row.number) && row.number>0
    && Array.isArray(row.deposits) && row.deposits.length===0 && Array.isArray(row.payments)
    && row.payments.every(p=>methods.includes(p.method)&&money(p.amount)&&p.amount>0)
    && new Set(row.payments.map(p=>p.method)).size===row.payments.length
    && money(row.settlement?.total) && row.payments.reduce((sum,p)=>sum+p.amount,0)===row.settlement.total
    && Array.isArray(row.settlement.taxBreakdown) && row.settlement.taxBreakdown.every(g=>Number.isSafeInteger(g.rate)
      && g.rate>=0 && money(g.base) && money(g.tax) && (g.rate!==0 || g.tax===0))
    && new Set(row.settlement.taxBreakdown.map(g=>g.rate)).size===row.settlement.taxBreakdown.length
    && row.settlement.taxBreakdown.reduce((sum,g)=>sum+g.base+g.tax,0)===row.settlement.total;
}

export function partialRefundDelta(original,result,method) {
  assert(validFinancialReceipt(original)&&validFinancialReceipt(result)&&methods.includes(method)
    && original.id===result.id&&original.number===result.number,'部分返金の税率別内訳・決済額を確認してください。');
  const amount = original.settlement.total-result.settlement.total;
  assert(money(amount)&&amount>0&&result.settlement.total>0,'部分返金後も会計額を残してください。');
  const refundPayments=Object.fromEntries(methods.map(name=>[name,(original.payments.find(p=>p.method===name)?.amount??0)
    -(result.payments.find(p=>p.method===name)?.amount??0)]));
  assert(methods.every(name=>refundPayments[name]===(name===method?amount:0)), '元の決済方法と部分返金額を確認してください。');
  const prior=new Map(original.settlement.taxBreakdown.map(g=>[g.rate,g]));
  const after=new Map(result.settlement.taxBreakdown.map(g=>[g.rate,g]));
  const taxBreakdown=[...new Set([...prior.keys(),...after.keys()])].map(rate=>({rate,
    base:(prior.get(rate)?.base??0)-(after.get(rate)?.base??0),tax:(prior.get(rate)?.tax??0)-(after.get(rate)?.tax??0)}));
  // A negative difference in a different tax group can arise when a fixed discount is redistributed.
  // Do not silently book a refund that would need another adjustment entry.
  assert(taxBreakdown.every(g=>money(g.base)&&money(g.tax))&&taxBreakdown.reduce((sum,g)=>sum+g.base+g.tax,0)===amount,
    '税率別の返金差額を正しく計上できないため、この明細の部分返金は記録できません。');
  return {refundPayments, receipt:{id:original.id,number:original.number,deposits:[],payments:[{method,amount}],
    settlement:{total:amount,taxBreakdown:taxBreakdown.filter(g=>g.base+g.tax>0)}}};
}

// Export the original receipt once, and each real refund on its actual date.
export function originalPartialReceipts(state,date) {
  const originals=new Map();
  for(const row of [...(state.partialRefunds ?? [])].reverse()) if(row.date===date&&!originals.has(row.ticketId)) originals.set(row.ticketId,row.original);
  return originals;
}

export function actualPartialRefunds(state,date) {
  return (state.partialRefunds ?? []).filter(row=>row.refundDate===date).map(row=>({...row,
    ...partialRefundDelta(row.original,row.result,row.method),mode:'partialRefund'}));
}

export function validPartialRefundLedger(state,recalculate) {
  try {
    const records=state.partialRefunds ?? [];
    const dates=new Set([state.day.date,...state.closedDays.map(d=>d.date)]);
    const tickets=new Map(state.closedDays.flatMap(day=>(day.ticketSnapshots??[]).map(ticket=>[ticket.id,{ticket,date:day.date}])));
    for(const ticket of state.tickets) tickets.set(ticket.id,{ticket,date:state.day.date});
    if(!Array.isArray(records)) return false;
    const ids=new Set(), latest=new Map(), lines=new Set(), replayLines=new Map();
    const refundedLineKeys=new Set(records.map(row=>JSON.stringify([row?.ticketId,row?.lineId])));
    for(const row of [...records].reverse()) {
      if(!row || typeof row.id!=='string'||!row.id||ids.has(row.id)||typeof row.reason!=='string'||!row.reason.trim()||row.reason.length>120
        || !validDate(row.date)||!validDate(row.refundDate)||!dates.has(row.date)||!dates.has(row.refundDate)||row.refundDate<row.date
        || !money(row.at)||typeof row.lineId!=='string'||!row.lineId) return false;
      ids.add(row.id);
      const entry=tickets.get(row.ticketId), prior=latest.get(row.ticketId), lineKey=JSON.stringify([row.ticketId,row.lineId]);
      if(!entry || entry.date!==row.date || !['paid','departed'].includes(entry.ticket.status)||lines.has(lineKey)
        || (money(entry.ticket.settledAt)&&row.at<entry.ticket.settledAt)
        || row.ticketNumber!==entry.ticket.number||row.original?.id!==row.ticketId||row.original?.number!==row.ticketNumber
        || (prior && (prior.at>row.at || JSON.stringify(prior.result)!==JSON.stringify(row.original)))) return false;
      const line=entry.ticket.lines.find(l=>l.id===row.lineId);
      if(!line || line.cancelledAt!==row.at||['セット','延長'].includes(line.category)||line.menuId==='nominationExtra'||line.extensionGroupId) return false;
      lines.add(lineKey);
      if(recalculate) {
        const before=replayLines.get(row.ticketId)??entry.ticket.lines.map(line=>refundedLineKeys.has(JSON.stringify([row.ticketId,line.id]))
          ? {...line,cancelledAt:null}:line);
        if(JSON.stringify(recalculate(entry.ticket,row.original.payments,before))!==JSON.stringify(row.original)) return false;
        const after=before.map(line=>line.id===row.lineId?{...line,cancelledAt:row.at}:line);
        if(JSON.stringify(recalculate(entry.ticket,row.result.payments,after))!==JSON.stringify(row.result)) return false;
        replayLines.set(row.ticketId,after);
      }
      const {refundPayments}=partialRefundDelta(row.original,row.result,row.method);
      if(JSON.stringify(refundPayments)!==JSON.stringify(row.refundPayments)) return false;
      if(refundPayments.cash>0) {
        if(typeof row.cashMovementId!=='string'||!row.cashMovementId) return false;
        const cash=(state.cashMovements??[]).find(m=>m.id===row.cashMovementId);
        const matches=cash=>cash&&cash.id===row.cashMovementId&&cash.settlementRefundId===row.id&&cash.amount===refundPayments.cash&&cash.kind==='withdrawal'
          &&cash.date===row.refundDate&&cash.at===row.at&&cash.voidedAt===undefined;
        if(!matches(cash)) return false;
        const close=state.closedDays.find(day=>day.date===row.refundDate);
        if(close&&!close.cashMovements?.some(matches)) return false;
      } else if(row.cashMovementId!==undefined) return false;
      latest.set(row.ticketId,row);
    }
    return [...latest].every(([id,row])=>{
      const ticket=tickets.get(id).ticket;
      const closed=state.closedDays.find(day=>day.date===row.date)?.ticketSnapshots?.find(ticket=>ticket.id===id);
      return !ticket.deposits.length&&!ticket.settlement.cardFee&&!ticket.settlement.receivable
        && JSON.stringify(partialFinancialReceipt(ticket))===JSON.stringify(row.result)
        && (!closed||JSON.stringify(partialFinancialReceipt(closed))===JSON.stringify(row.result));
    });
  } catch {return false;}
}
