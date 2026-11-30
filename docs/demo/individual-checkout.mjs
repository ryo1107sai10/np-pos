// Per-person payment attribution for one complete ticket settlement.
// It never marks any part of a ticket settled before the full settlement succeeds.
const tenderMethods=new Set(['cash','card','qr']);
const assert=(ok,message)=>{if(!ok)throw new Error(message);};
const yen=value=>Number.isSafeInteger(value)&&value>=0&&value<=10_000_000_000;
const id=value=>typeof value==='string'&&value.length>0&&value.length<=128;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const sum=values=>values.reduce((a,b)=>a+b,0);
export const individualCheckoutLimit=10;
export function individualEqualShares(total,people){
  assert(yen(total)&&Number.isInteger(people)&&people>=2&&people<=individualCheckoutLimit,'個別支払の人数・金額を確認してください。');
  const unit=Math.floor(total/people),remainder=total%people;
  return Array.from({length:people},(_,index)=>unit+(index<remainder?1:0));
}
export function validIndividualCheckoutRequest(value){
  if(value===undefined)return true;
  return Boolean(value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).every(key=>['mode','shares','assignments'].includes(key))
    &&['equal','custom'].includes(value.mode)&&Array.isArray(value.shares)&&value.shares.length>=2&&value.shares.length<=individualCheckoutLimit&&value.shares.every(yen)
    &&Array.isArray(value.assignments)&&value.assignments.length>=1&&value.assignments.length<=individualCheckoutLimit
    &&value.assignments.every(index=>Number.isInteger(index)&&index>=0&&index<value.shares.length));
}
export function normalizeIndividualCheckout(value,payments,due,people){
  if(value===undefined)return undefined;
  assert(validIndividualCheckoutRequest(value),'個別支払の割当を確認してください。');
  assert(value.shares.length===people&&people<=individualCheckoutLimit,'個別支払人数は来店人数と一致させてください（最大10名）。');
  assert(yen(due)&&due>0&&sum(value.shares)===due,'各人の負担額の合計を未収額に一致させてください。');
  assert(Array.isArray(payments)&&payments.length===value.assignments.length&&payments.every(row=>tenderMethods.has(row.method)&&yen(row.amount)&&row.amount>0),
    '会計の支払行ごとに負担者を割り当ててください。');
  if(value.mode==='equal')assert(same(value.shares,individualEqualShares(due,people)),'均等割の端数配分が変わりました。会計画面で再計算してください。');
  const assigned=Array(people).fill(0);
  payments.forEach((row,index)=>{assigned[value.assignments[index]]+=row.amount;});
  assert(same(assigned,value.shares),'各人の支払行の合計を負担額に一致させてください。');
  return {mode:value.mode,shares:value.shares.slice(),assignments:value.assignments.slice()};
}
export function checkoutAllocationRequest(snapshot){
  if(!snapshot)return undefined;
  return {mode:snapshot.mode,shares:snapshot.shares.slice(),assignments:snapshot.rows.map(row=>row.personIndex)};
}
// The surcharge comes exclusively from the already computed per-row settlement fee.
// No separate per-person rounding is allowed.
export function checkoutPersonBreakdown(allocation,payments,fees){
  const persons=allocation.shares.map((share,personIndex)=>({personIndex,baseAmount:share,fee:0,grossAmount:share,rows:[]}));
  payments.forEach((payment,index)=>{
    const fee=fees[index],person=persons[allocation.assignments[index]];
    assert(person&&yen(fee)&&yen(payment.amount+fee),'個別支払の加算額を確認してください。');
    person.fee+=fee;person.grossAmount+=fee;
    person.rows.push({method:payment.method,baseAmount:payment.amount,fee,grossAmount:payment.amount+fee});
  });
  return persons;
}
export function individualCheckoutSnapshot(allocation,ticket,payments,terms,now){
  if(!allocation)return undefined;
  const rows=ticket.payments.map((payment,index)=>({personIndex:allocation.assignments[index],paymentId:payment.id,method:payment.method,
    baseAmount:payments[index].amount,fee:terms.fees[index],grossAmount:payment.amount,
    ...(payment.brandId!==undefined&&{brandId:payment.brandId}),...(payment.brandName!==undefined&&{brandName:payment.brandName})}));
  const snapshot={mode:allocation.mode,shares:allocation.shares.slice(),guestCount:ticket.guests,rows,at:now,
    settlementRevision:ticket.settlementRevision,due:sum(allocation.shares),fee:terms.total,
    depositCredit:ticket.settlement.deposit??0,settledTotal:ticket.settlement.total};
  assert(validIndividualCheckoutSnapshot({...ticket,individualCheckout:snapshot}),'個別支払の会計記録が一致しません。');
  return snapshot;
}
export function isCurrentIndividualCheckout(ticket){
  const value=ticket?.individualCheckout;
  return Boolean(value&&ticket.settlementRevision===value.settlementRevision&&ticket.paymentsCorrectedAt===undefined&&ticket.individualCheckoutRetiredAt===undefined);
}
export function individualReceiptBreakdown(snapshot){
  return checkoutPersonBreakdown(checkoutAllocationRequest(snapshot),snapshot.rows.map(row=>({method:row.method,amount:row.baseAmount})),snapshot.rows.map(row=>row.fee));
}
export function validIndividualCheckoutSnapshot(ticket){
  try{
    const value=ticket?.individualCheckout;
    if(value===undefined)return ticket?.individualCheckoutRetiredAt===undefined;
    if(!value||!['paid','departed'].includes(ticket.status)||!['equal','custom'].includes(value.mode)
      ||!Number.isInteger(value.guestCount)||value.guestCount<2||value.guestCount>individualCheckoutLimit
      ||!Number.isSafeInteger(value.at)||value.at!==ticket.settledAt||!Number.isSafeInteger(value.settlementRevision)||value.settlementRevision<1
      ||!Number.isSafeInteger(ticket.settlementRevision)||ticket.settlementRevision<value.settlementRevision
      ||!yen(value.due)||!yen(value.fee)||!yen(value.depositCredit)||!yen(value.settledTotal)||!Array.isArray(value.rows)||!Array.isArray(value.shares)
      ||value.rows.some(row=>!row||!id(row.paymentId)||!tenderMethods.has(row.method)||!yen(row.baseAmount)||row.baseAmount<=0||!yen(row.fee)
        ||!yen(row.grossAmount)||row.grossAmount!==row.baseAmount+row.fee||row.method==='cash'&&row.fee!==0
        ||row.brandId!==undefined&&!id(row.brandId)||row.brandName!==undefined&&(typeof row.brandName!=='string'||row.brandName.length>100)))return false;
    if(new Set(value.rows.map(row=>row.paymentId)).size!==value.rows.length)return false;
    normalizeIndividualCheckout(checkoutAllocationRequest(value),value.rows.map(row=>({method:row.method,amount:row.baseAmount})),value.due,value.guestCount);
    if(sum(value.rows.map(row=>row.fee))!==value.fee||value.settledTotal!==value.due+value.fee+value.depositCredit)return false;
    if(ticket.paymentsCorrectedAt!==undefined&&(!Number.isSafeInteger(ticket.paymentsCorrectedAt)||ticket.paymentsCorrectedAt<value.at))return false;
    if(ticket.individualCheckoutRetiredAt!==undefined&&(!Number.isSafeInteger(ticket.individualCheckoutRetiredAt)||ticket.individualCheckoutRetiredAt<value.at
      ||(ticket.settlementRevision===value.settlementRevision&&ticket.paymentsCorrectedAt===undefined)))return false;
    if(isCurrentIndividualCheckout(ticket)){
      if(ticket.guests!==value.guestCount||ticket.settlement?.total!==value.settledTotal||ticket.settlement?.deposit!==value.depositCredit||ticket.payments?.length!==value.rows.length)return false;
      for(const [index,row] of value.rows.entries()){
        const payment=ticket.payments[index];
        if(payment.id!==row.paymentId||payment.method!==row.method||payment.amount!==row.grossAmount||(payment.cardFee??0)!==row.fee
          ||(payment.baseAmount??payment.amount)!==row.baseAmount||payment.brandId!==row.brandId||payment.brandName!==row.brandName)return false;
      }
    }
    return true;
  }catch{return false;}
}
