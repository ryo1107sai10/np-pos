// Partial refunds are separate money movements, not edits to the original tender receipt.
import { depositGrossAmount } from './card-fee.mjs';
import { roundCalculationRate } from './calculation-settings.mjs';
const methods = ['cash','card','qr'];
const money = value => Number.isSafeInteger(value) && value >= 0;
export const originalFeeRefundPolicy='original-proportional';
export const originalTenderFeeRefundPolicy='original-tender-fees';
const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value;
const assert = (value,message) => { if (!value) throw new Error(message); };
export const partialRefundsFor = (state,ticketId) => (state.partialRefunds ?? []).filter(row=>row.ticketId===ticketId);

// A mixed refund must explicitly specify every physical tender, in integer yen.
// Old single-method commands remain readable without the allocation field.
export function validMixedRefundAllocation(value,amount,minMethods=2){
  return !!value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===methods.length
    &&methods.every(method=>Object.hasOwn(value,method)&&money(value[method]))
    &&methods.filter(method=>value[method]>0).length>=minMethods&&money(amount)
    &&methods.reduce((sum,method)=>sum+value[method],0)===amount;
}
export function validRefundTenderSelection(action){
  if(action?.method==='tenderRows')return action.refundPayments===undefined&&action.refundRows===undefined&&action.refundDepositId===undefined&&action.feePolicy===originalTenderFeeRefundPolicy
    &&validTenderRefundRequest(action.refundTenderRows,action.expectedBaseAmount)&&money(action.expectedFeeAmount)&&money(action.expectedAmount)&&action.expectedAmount===action.expectedBaseAmount+action.expectedFeeAmount;
  if(action?.refundTenderRows!==undefined)return false;
  if(action?.method==='advance')return validPaymentId(action.refundDepositId)&&money(action.expectedAmount)&&action.expectedAmount>0&&
    ['refundPayments','refundRows','feePolicy','expectedBaseAmount','expectedFeeAmount'].every(key=>action[key]===undefined);
  if(action?.refundDepositId!==undefined)return false;
  if(action?.method==='rows')return action.refundPayments===undefined&&action.feePolicy===originalFeeRefundPolicy
    &&validRowRefundRequest(action.refundRows,action.expectedBaseAmount)&&money(action.expectedFeeAmount)
    &&money(action.expectedAmount)&&action.expectedAmount===action.expectedBaseAmount+action.expectedFeeAmount;
  if(action?.refundRows!==undefined||action?.feePolicy!==undefined||action?.expectedBaseAmount!==undefined||action?.expectedFeeAmount!==undefined)return false;
  return action?.method==='mixed'?validMixedRefundAllocation(action.refundPayments,action.expectedAmount):
    methods.includes(action?.method)&&action.refundPayments===undefined;
}
export function refundTenderAllocation(method,amount,mixed){
  if(method==='advance'){method='cash';assert(mixed===undefined||validMixedRefundAllocation(mixed,amount,1)&&mixed.cash===amount,'現金前受金の返金額を確認してください。');}
  assert(['mixed','rows','tenderRows'].includes(method)?validMixedRefundAllocation(mixed,amount,method==='mixed'?2:1):methods.includes(method)&&money(amount)&&amount>0,
    '元の決済方法と部分返金額を確認してください。');
  return Object.fromEntries(methods.map(name=>[name,['mixed','rows','tenderRows'].includes(method)?mixed[name]:name===method?amount:0]));
}
const validPaymentId=value=>typeof value==='string'&&value.length>0&&value.length<=128;
export const paymentPrincipal=row=>row.baseAmount??row.amount;
export function validRowRefundRequest(rows,amount){
  return Array.isArray(rows)&&rows.length>0&&rows.length<=10&&money(amount)&&amount>0
    &&rows.every(row=>row&&typeof row==='object'&&!Array.isArray(row)&&Object.keys(row).length===2&&validPaymentId(row.paymentId)&&money(row.baseAmount)&&row.baseAmount>0)
    &&new Set(rows.map(row=>row.paymentId)).size===rows.length&&rows.reduce((sum,row)=>sum+row.baseAmount,0)===amount;
}
export const orderedRefundRows=rows=>rows.map(({paymentId,baseAmount})=>({paymentId,baseAmount})).sort((a,b)=>a.paymentId<b.paymentId?-1:a.paymentId>b.paymentId?1:0);
export function validTenderRefundRequest(rows,amount){
  return Array.isArray(rows)&&rows.length>0&&rows.length<=100&&money(amount)&&amount>0
    &&rows.every(row=>row&&typeof row==='object'&&!Array.isArray(row)&&Object.keys(row).length===3&&['payment','deposit'].includes(row.kind)&&validPaymentId(row.id)&&money(row.baseAmount)&&row.baseAmount>0)
    &&new Set(rows.map(row=>JSON.stringify([row.kind,row.id]))).size===rows.length&&rows.reduce((sum,row)=>sum+row.baseAmount,0)===amount;
}
export const orderedTenderRefundRows=rows=>rows.map(({kind,id,baseAmount})=>({kind,id,baseAmount})).sort((a,b)=>a.kind<b.kind?-1:a.kind>b.kind?1:a.id<b.id?-1:a.id>b.id?1:0);
export function validRefundDepositRows(deposits){
  return Array.isArray(deposits)&&new Set(deposits.map(row=>row?.id)).size===deposits.length&&deposits.every(row=>{
    if(!row||!validPaymentId(row.id)||!methods.includes(row.method)||!money(row.amount)||!row.amount||row.baseAmount!==undefined)return false;
    if(row.cardFee===undefined)return row.cardFeeRateBps===undefined;
    return ['card','qr'].includes(row.method)&&(row.method!=='qr'||typeof row.brandId==='string')&&!row.feeWaived
      &&money(row.cardFee)&&Number.isSafeInteger(row.cardFeeRateBps)&&row.cardFeeRateBps>0&&row.cardFeeRateBps<=10000
      &&row.cardFee===roundCalculationRate(row.amount,row.cardFeeRateBps,'round')&&money(depositGrossAmount(row));
  });
}
// Deposit rows retain the frozen rate and original rounding rule; a fee of zero
// can legitimately remain on a low-value, fee-bearing deposit. Each refund is
// the exact before/after difference, so repeated refunds reconcile to the same
// amount as a single combined refund without re-reading current fee settings.
export function planDepositRefundRows(deposits,rows){
  assert(validRefundDepositRows(deposits)&&Array.isArray(rows)&&rows.length<=100&&rows.every(row=>validPaymentId(row.depositId)&&money(row.baseAmount)&&row.baseAmount>0)
    &&new Set(rows.map(row=>row.depositId)).size===rows.length&&rows.every(row=>deposits.some(old=>old.id===row.depositId)), '元の前受金明細と返金元本を確認してください。');
  const requested=new Map(rows.map(row=>[row.depositId,row.baseAmount])),reductions=[];
  const after=deposits.flatMap(row=>{
    const baseAmount=requested.get(row.id)??0;
    if(!baseAmount)return [structuredClone(row)];
    assert(baseAmount<=row.amount,'前受金の残元本を超えて返金できません。');
    const principal=row.amount-baseAmount,retained=principal?{...structuredClone(row),amount:principal,...(row.cardFee!==undefined&&{cardFee:roundCalculationRate(principal,row.cardFeeRateBps,'round')})}:null;
    const feeAmount=(row.cardFee??0)-(retained?.cardFee??0),amount=baseAmount+feeAmount;
    assert(money(feeAmount)&&money(amount)&&depositGrossAmount(row)-(retained?depositGrossAmount(retained):0)===amount,'前受金の加算返金額を確認してください。');
    reductions.push({depositId:row.id,method:row.method,amount,baseAmount,feeAmount});
    return retained?[retained]:[];
  });
  return {before:structuredClone(deposits),after,reductions};
}
export function planTenderPartialRefund(state,ticket,paymentBasis,rows){
  const baseAmount=Array.isArray(rows)?rows.reduce((sum,row)=>sum+(row?.baseAmount??NaN),0):NaN;
  assert(validTenderRefundRequest(rows,baseAmount)&&validRefundPaymentRows(ticket.payments)&&validRefundDepositRows(ticket.deposits),'元の支払・前受金明細と返金額を確認してください。');
  const paymentRows=rows.filter(row=>row.kind==='payment').map(row=>({paymentId:row.id,baseAmount:row.baseAmount}));
  const depositRows=rows.filter(row=>row.kind==='deposit').map(row=>({depositId:row.id,baseAmount:row.baseAmount}));
  const paymentChange=paymentRows.length?attachRefundTerminalEvidence(state,ticket,paymentBasis,planRowPartialRefundPayments(ticket.payments,paymentBasis,paymentRows))
    :{before:structuredClone(ticket.payments),after:structuredClone(ticket.payments),reductions:[],allocation:{feePolicy:originalFeeRefundPolicy,rows:[],baseAmount:0,feeAmount:0}};
  const depositChange=planDepositRefundRows(ticket.deposits,depositRows);
  const reductions=[...paymentChange.reductions,...depositChange.reductions],feeAmount=reductions.reduce((sum,row)=>sum+row.feeAmount,0);
  assert(money(feeAmount)&&money(baseAmount+feeAmount),'返金元本と加算額を確認してください。');
  return {paymentChange,depositChange,tenderAllocation:{feePolicy:originalTenderFeeRefundPolicy,rows:orderedTenderRefundRows(rows),baseAmount,feeAmount},refundPayments:reductionTenderTotals(reductions)};
}
export function validRefundPaymentRows(payments){
  return Array.isArray(payments)&&payments.length<=10&&new Set(payments.map(row=>row?.id)).size===payments.length
    &&payments.every(row=>{
      if(!row||!validPaymentId(row.id)||!methods.includes(row.method)||!money(row.amount)||row.amount===0)return false;
      if(row.cardFee===undefined)return row.baseAmount===undefined&&row.cardFeeRateBps===undefined;
      return ['card','qr'].includes(row.method)&&(row.method!=='qr'||typeof row.brandId==='string')&&!row.feeWaived
        &&money(row.baseAmount)&&row.baseAmount>0&&money(row.cardFee)&&row.cardFee>0&&row.cardFee<=row.baseAmount
        &&Number.isSafeInteger(row.cardFeeRateBps)&&row.cardFeeRateBps>0&&row.cardFeeRateBps<=10000&&row.amount===row.baseAmount+row.cardFee;
    });
}
export function originalRefundPaymentRows(state,ticket){
  const history=[...(state.partialRefunds??[])].reverse().find(row=>row.ticketId===ticket.id&&row.paymentChange);
  return history?.paymentChange.before??ticket.payments;
}
// The original charged amount (including grouped rounding at checkout) is the
// basis, not today's rate. For each row, the cumulative returned surcharge is
// floor(original charged fee * cumulative refunded principal / original principal).
// This is an explicit operator-selected policy, not an instruction to a processor.
function remainingPayment(original,principal){
  if(principal===0)return null;
  const originalPrincipal=paymentPrincipal(original),fee=original.cardFee??0;
  assert(money(principal)&&principal>0&&principal<=originalPrincipal,'元決済の残元本を確認してください。');
  if(!fee)return {...structuredClone(original),amount:principal};
  const remainingFee=fee-Number(BigInt(fee)*BigInt(originalPrincipal-principal)/BigInt(originalPrincipal));
  return {...structuredClone(original),amount:principal+remainingFee,baseAmount:principal,cardFee:remainingFee};
}
export function planRowPartialRefundPayments(payments,basis,rows){
  const baseAmount=Array.isArray(rows)?rows.reduce((sum,row)=>sum+(row?.baseAmount??NaN),0):NaN;
  assert(validRefundPaymentRows(payments)&&validRefundPaymentRows(basis)&&validRowRefundRequest(rows,baseAmount),
    '元決済明細と返金元本を確認してください。');
  const original=new Map(basis.map(row=>[row.id,row])),requested=new Map(rows.map(row=>[row.paymentId,row.baseAmount])),reductions=[];
  assert(payments.every(row=>original.has(row.id)&&same(row,remainingPayment(original.get(row.id),paymentPrincipal(row))))
    &&rows.every(row=>payments.some(payment=>payment.id===row.paymentId)),'元決済の参照・残高・加算額を確認してください。');
  const after=payments.flatMap(row=>{
    const reduction=requested.get(row.id)??0,currentPrincipal=paymentPrincipal(row);
    if(!reduction)return [structuredClone(row)];
    assert(reduction<=currentPrincipal,'元決済明細の残元本を超えて返金できません。');
    const retained=remainingPayment(original.get(row.id),currentPrincipal-reduction);
    const feeAmount=(row.cardFee??0)-(retained?.cardFee??0),amount=reduction+feeAmount;
    assert(money(feeAmount)&&money(amount)&&amount===row.amount-(retained?.amount??0),'返金加算額を確認してください。');
    reductions.push({paymentId:row.id,method:row.method,amount,baseAmount:reduction,feeAmount});
    return retained?[retained]:[];
  });
  const feeAmount=reductions.reduce((sum,row)=>sum+row.feeAmount,0);
  assert(money(feeAmount)&&money(baseAmount+feeAmount),'返金額を確認してください。');
  return {before:structuredClone(payments),after,reductions,allocation:{feePolicy:originalFeeRefundPolicy,rows:orderedRefundRows(rows),baseAmount,feeAmount}};
}
export function reductionTenderTotals(reductions){
  return Object.fromEntries(methods.map(method=>[method,reductions.filter(row=>row.method===method).reduce((sum,row)=>sum+row.amount,0)]));
}
// The consumed terminal plan has its original row order and immutable local
// external references. Link payment IDs only when that order/amount/brand
// exactly matches the complete original payment basis; never infer a match
// for duplicate terminal rows from a partially lost historical receipt.
export function refundTerminalEvidence(state,ticket,basis,paymentIds){
  if(!ticket.terminalPlanId)return [];
  const plan=(state.terminalPaymentPlans??[]).find(row=>row.id===ticket.terminalPlanId&&row.ticketId===ticket.id&&row.status==='consumed');
  assert(plan&&plan.rows.length===basis.length&&plan.rows.every((row,index)=>row.payment.method===basis[index].method
    &&row.payment.brandId===basis[index].brandId&&row.payment.amount===paymentPrincipal(basis[index])&&row.fee===(basis[index].cardFee??0)),
    '元の決済端末明細と決済IDを照合できません。この決済明細の返金は記録できません。');
  return basis.flatMap((payment,index)=>{
    if(!paymentIds.includes(payment.id)||payment.method==='cash')return [];
    const attempt=plan.attempts.findLast(row=>row.rowIndex===index);
    assert(attempt?.status==='confirmed'&&typeof attempt.reference==='string'&&attempt.reference,
      '元の決済端末の確認番号を照合してください。');
    return [{paymentId:payment.id,planId:plan.id,rowIndex:index,attemptId:attempt.id,reference:attempt.reference}];
  });
}
export function attachRefundTerminalEvidence(state,ticket,basis,change){
  const evidence=refundTerminalEvidence(state,ticket,basis,change.reductions.map(row=>row.paymentId));
  return evidence.length?{...change,terminalEvidence:evidence}:change;
}

// A card or QR tender must identify a single outstanding original payment row.
// Multiple rows of the same external tender would need a row-specific terminal
// reference selection, which this method-level dialog deliberately does not infer.
export function planPartialRefundPayments(payments,allocation){
  assert(Array.isArray(payments)&&payments.length>0&&payments.length<=10
    &&payments.every(row=>row&&typeof row.id==='string'&&row.id&&methods.includes(row.method)&&money(row.amount)&&row.amount>0
      &&row.cardFee===undefined&&row.baseAmount===undefined&&row.cardFeeRateBps===undefined)
    &&new Set(payments.map(row=>row.id)).size===payments.length,'元決済の明細を確認してください。');
  const outstanding={...allocation},reductions=[];
  assert(methods.every(method=>money(outstanding[method])&&
    (!outstanding[method]||method==='cash'||payments.filter(row=>row.method===method).length===1)),
    '同じ決済方法に複数の取引があります。元の決済明細を確認してください。');
  const after=payments.flatMap(row=>{
    const reduction=Math.min(row.amount,outstanding[row.method]);
    if(!reduction)return [structuredClone(row)];
    outstanding[row.method]-=reduction;
    reductions.push({paymentId:row.id,method:row.method,amount:reduction});
    return row.amount===reduction?[]:[{...structuredClone(row),amount:row.amount-reduction}];
  });
  assert(methods.every(method=>outstanding[method]===0),'元決済の返金額を確認してください。');
  return {before:structuredClone(payments),after,reductions};
}

// A line may be partly refunded repeatedly. Freeze the original line's quantity,
// fixed line discount and actual stock before the first refund; all later
// calculations derive from that basis rather than accumulating rounding errors.
const quantityScale=1_000_000;
const validQty=value=>Number.isSafeInteger(value)&&value>0&&value<=100;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function stockUnits(value){
  const units=Math.round(value*quantityScale);
  assert(Number.isFinite(value)&&Number.isSafeInteger(units)&&units>=0&&Math.abs(units/quantityScale-value)<1e-8,'在庫数量の精度を確認してください。');
  return BigInt(units);
}
function validLineFields(fields){
  return fields&&validQty(fields.quantity)&&money(fields.total)&&(fields.cancelledAt===null||money(fields.cancelledAt))
    &&(fields.lineDiscount===null||fields.lineDiscount&&['amount','percent'].includes(fields.lineDiscount.kind)&&money(fields.lineDiscount.value)&&fields.lineDiscount.value>0
      &&(fields.lineDiscount.kind==='amount'?fields.lineDiscount.value<=fields.total:fields.lineDiscount.value<=10_000))
    &&Array.isArray(fields.stockUses)&&new Set(fields.stockUses.map(use=>use.stockId)).size===fields.stockUses.length
    &&fields.stockUses.every(use=>typeof use.stockId==='string'&&use.stockId&&stockUnits(use.quantity)>0n&&Number.isFinite(use.unitCost)&&use.unitCost>=0);
}
export function refundLineFields(line){
  return {quantity:line.quantity,total:line.total,lineDiscount:line.lineDiscount?structuredClone(line.lineDiscount):null,
    stockUses:(line.stockUses??[]).map(({stockId,quantity,unitCost})=>({stockId,quantity,unitCost})),cancelledAt:line.cancelledAt};
}
export function lineWithRefundFields(line,fields){
  const next={...line,quantity:fields.quantity,total:fields.total,stockUses:structuredClone(fields.stockUses),cancelledAt:fields.cancelledAt};
  if(fields.lineDiscount)next.lineDiscount=structuredClone(fields.lineDiscount);else delete next.lineDiscount;
  return next;
}
export function originalRefundLineFields(state,ticketId,line){
  const first=[...(state.partialRefunds??[])].reverse().find(row=>row.ticketId===ticketId&&row.lineId===line.id);
  if(first){assert(first.quantityChange,'全量返金済みの明細は再度返金できません。');return first.quantityChange.before;}
  return refundLineFields(line);
}
// A fixed-yen line discount is allocated cumulatively (floor of discount * refunded / original quantity).
// Remaining tax/service/commission is then recomputed from the frozen settlement inputs. This gives
// telescoping exact integer-yen deltas irrespective of refund slicing. Inventory quantities use the
// same cumulative proportion at the six-decimal scale; prepared/served consumption is not reversed.
export function planRefundLineQuantity(line,original,quantity,at,reusable){
  const before=refundLineFields(line);
  assert(validLineFields(before)&&validLineFields(original)&&before.cancelledAt===null&&original.cancelledAt===null
    &&before.quantity<=original.quantity&&before.total===line.price*before.quantity&&original.total===line.price*original.quantity
    &&validQty(quantity)&&quantity<=before.quantity&&money(at),'返金数量または元の明細を確認してください。');
  const remainingQuantity=before.quantity-quantity;
  const retained=remainingQuantity===0?null:lineWithRefundFields(line,before);
  const returns=[];let stockUses=before.stockUses;
  if(reusable){
    const basis=new Map(original.stockUses.map(use=>[use.stockId,use]));
    const current=new Map(before.stockUses.map(use=>[use.stockId,use]));
    assert([...current].every(([id,use])=>basis.has(id)&&basis.get(id).unitCost===use.unitCost),'返金前の在庫原価が元の明細と一致しません。');
    stockUses=[];
    for(const use of original.stockUses){
      const units=stockUnits(use.quantity),refunded=units*BigInt(original.quantity-remainingQuantity)/BigInt(original.quantity),target=units-refunded;
      const present=current.has(use.stockId)?stockUnits(current.get(use.stockId).quantity):0n;
      assert(present>=target&&present<=units,'返金対象の在庫数量を確認してください。');
      if(present>target)returns.push({stockId:use.stockId,quantity:Number(present-target)/quantityScale,unitCost:use.unitCost});
      if(target>0n)stockUses.push({stockId:use.stockId,quantity:Number(target)/quantityScale,unitCost:use.unitCost});
    }
  }
  if(remainingQuantity===0){
    // Keep the cancelled row as historical evidence; all billed quantity is zero via cancelledAt.
    return {before,after:{...structuredClone(before),cancelledAt:at},refundQuantity:quantity,remainingQuantity,reusable,returns};
  }
  retained.quantity=remainingQuantity;retained.total=line.price*remainingQuantity;retained.stockUses=stockUses;
  assert(money(retained.total),'返金後の明細金額を確認してください。');
  if(original.lineDiscount?.kind==='amount'){
    const amount=original.lineDiscount.value-Number(BigInt(original.lineDiscount.value)*BigInt(original.quantity-remainingQuantity)/BigInt(original.quantity));
    if(amount)retained.lineDiscount={kind:'amount',value:amount};else delete retained.lineDiscount;
  }else if(original.lineDiscount)retained.lineDiscount=structuredClone(original.lineDiscount);else delete retained.lineDiscount;
  const after=refundLineFields(retained);assert(validLineFields(after),'返金後の明細を確認してください。');
  return {before,after,refundQuantity:quantity,remainingQuantity,reusable,returns};
}

export function partialFinancialReceipt(ticket) {
  const {total,taxBreakdown,cardFee,cardFeeTax,baseTotal,cardFeeRateBps,brandedFee} = ticket.settlement ?? {};
  const payments = methods.map(method=>({method,amount:(ticket.payments ?? []).filter(row=>row.method===method)
    .reduce((sum,row)=>sum+row.amount,0)})).filter(({amount})=>amount>0);
  return {id:ticket.id,number:ticket.number,deposits:structuredClone(ticket.deposits??[]),payments,settlement:{total,taxBreakdown:structuredClone(taxBreakdown),
    ...(cardFee>0&&{baseTotal,cardFee,cardFeeTax,cardFeeRateBps,...(brandedFee===true&&{brandedFee:true})})}};
}

// Ordinary refunds retain deposit receipts exactly. The explicitly selected
// advance-only mode below supports a single original cash deposit, without fees.
export function validRetainedRefundDeposits(deposits){
  return Array.isArray(deposits)&&deposits.every(row=>row&&typeof row.id==='string'&&row.id&&methods.includes(row.method)
    &&money(row.amount)&&row.amount>0&&row.cardFee===undefined&&row.cardFeeRateBps===undefined&&row.baseAmount===undefined)
    &&new Set(deposits.map(row=>row.id)).size===deposits.length;
}
export function planAdvancePartialRefund(deposits,depositId,amount){
  assert(validRetainedRefundDeposits(deposits)&&deposits.length===1&&deposits[0].method==='cash'&&deposits[0].id===depositId&&money(amount)&&amount>0&&amount<deposits[0].amount,
    '単一の現金前受金の残高と返金額を確認してください。');
  return {before:structuredClone(deposits),after:[{...structuredClone(deposits[0]),amount:deposits[0].amount-amount}],reduction:{depositId,amount}};
}
function validFinancialReceipt(row) {
  return row && typeof row.id==='string' && Number.isSafeInteger(row.number) && row.number>0
    && validRefundDepositRows(row.deposits) && Array.isArray(row.payments)
    && row.payments.every(p=>methods.includes(p.method)&&money(p.amount)&&p.amount>0)
    && new Set(row.payments.map(p=>p.method)).size===row.payments.length
    && money(row.settlement?.total) && row.payments.reduce((sum,p)=>sum+p.amount,0)+row.deposits.reduce((sum,p)=>sum+depositGrossAmount(p),0)===row.settlement.total
    && (row.settlement.cardFee===undefined?['baseTotal','cardFeeTax','cardFeeRateBps','brandedFee'].every(key=>row.settlement[key]===undefined):
      money(row.settlement.cardFee)&&row.settlement.cardFee>0&&money(row.settlement.baseTotal)
      &&row.settlement.baseTotal+row.settlement.cardFee===row.settlement.total&&money(row.settlement.cardFeeTax)&&row.settlement.cardFeeTax<=row.settlement.cardFee
      &&Number.isSafeInteger(row.settlement.cardFeeRateBps)&&row.settlement.cardFeeRateBps>0&&row.settlement.cardFeeRateBps<=10000
      &&(row.settlement.brandedFee===undefined||row.settlement.brandedFee===true))
    && Array.isArray(row.settlement.taxBreakdown) && row.settlement.taxBreakdown.every(g=>Number.isSafeInteger(g.rate)
      && g.rate>=0 && money(g.base) && money(g.tax) && (g.rate!==0 || g.tax===0))
    && new Set(row.settlement.taxBreakdown.map(g=>g.rate)).size===row.settlement.taxBreakdown.length
    && row.settlement.taxBreakdown.reduce((sum,g)=>sum+g.base+g.tax,0)===row.settlement.total;
}

export function depositRefundAmounts(original,result){
  return Object.fromEntries(methods.map(method=>[method,(original.deposits??[]).filter(row=>row.method===method).reduce((sum,row)=>sum+depositGrossAmount(row),0)
    -(result.deposits??[]).filter(row=>row.method===method).reduce((sum,row)=>sum+depositGrossAmount(row),0)]));
}

export function partialRefundDelta(original,result,method,mixed) {
  assert(validFinancialReceipt(original)&&validFinancialReceipt(result)
    && original.id===result.id&&original.number===result.number&&(['advance','tenderRows'].includes(method)||same(original.deposits,result.deposits)),'部分返金の税率別内訳・決済額・前受金を確認してください。');
  const amount = original.settlement.total-result.settlement.total;
  assert(money(amount)&&amount>0&&result.settlement.total>0,'部分返金後も会計額を残してください。');
  const feeDifference=(original.settlement.cardFee??0)-(result.settlement.cardFee??0);
  assert(money(feeDifference)&&feeDifference<=amount&&(['rows','tenderRows'].includes(method)||!original.settlement.cardFee&&!result.settlement.cardFee),
    '決済加算は元の決済明細ごとに確認してください。');
  if(method==='advance')assert(!original.payments.length&&!result.payments.length&&!original.settlement.cardFee&&!result.settlement.cardFee&&
    same(planAdvancePartialRefund(original.deposits,original.deposits[0]?.id,amount).after,result.deposits),'現金前受金の返金根拠を確認してください。');
  const depositRefunds=depositRefundAmounts(original,result);
  const refundPayments=Object.fromEntries(methods.map(name=>[name,(original.payments.find(p=>p.method===name)?.amount??0)
    -(result.payments.find(p=>p.method===name)?.amount??0)+depositRefunds[name]]));
  assert(methods.every(name=>money(depositRefunds[name])&&money((original.payments.find(p=>p.method===name)?.amount??0)-(result.payments.find(p=>p.method===name)?.amount??0))), '元の支払と前受金の残高を確認してください。');
  const expected=refundTenderAllocation(method,amount,mixed);
  assert(methods.every(name=>refundPayments[name]===expected[name]), '元の決済方法と部分返金額を確認してください。');
  const prior=new Map(original.settlement.taxBreakdown.map(g=>[g.rate,g]));
  const after=new Map(result.settlement.taxBreakdown.map(g=>[g.rate,g]));
  const taxBreakdown=[...new Set([...prior.keys(),...after.keys()])].map(rate=>({rate,
    base:(prior.get(rate)?.base??0)-(after.get(rate)?.base??0),tax:(prior.get(rate)?.tax??0)-(after.get(rate)?.tax??0)}));
  // A negative difference in a different tax group can arise when a fixed discount is redistributed.
  // Do not silently book a refund that would need another adjustment entry.
  assert(taxBreakdown.every(g=>money(g.base)&&money(g.tax))&&taxBreakdown.reduce((sum,g)=>sum+g.base+g.tax,0)===amount,
    '税率別の返金差額を正しく計上できないため、この明細の部分返金は記録できません。');
  return {refundPayments, receipt:{id:original.id,number:original.number,deposits:[],payments:methods.filter(method=>refundPayments[method]>0).map(method=>({method,amount:refundPayments[method]})),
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
    ...partialRefundDelta(row.original,row.result,row.method,row.refundPayments),mode:'partialRefund'}));
}

export function validPartialRefundLedger(state,recalculate) {
  try {
    const records=state.partialRefunds ?? [];
    if(!Array.isArray(records))return false;
    const dates=new Set([state.day.date,...state.closedDays.map(d=>d.date)]);
    const tickets=new Map(state.closedDays.flatMap(day=>(day.ticketSnapshots??[]).map(ticket=>[ticket.id,{ticket,date:day.date}])));
    for(const ticket of state.tickets)tickets.set(ticket.id,{ticket,date:state.day.date});
    const ids=new Set(),initialLines=new Map(),latest=new Map(),bases=new Map(),returnMovementIds=new Set(),paymentHistory=new Map(),paymentBases=new Map();
    const movements=new Map((state.movements??[]).map(row=>[row.id,row]));
    const cashMovements=new Map((state.cashMovements??[]).map(row=>[row.id,row]));
    // Undo the history from the retained ticket, reconstructing the precise line inputs at its
    // original payment. Legacy full-line returns have no quantityChange and remain readable.
    for(const row of records){
      if(!row||typeof row.id!=='string'||!row.id||ids.has(row.id)||typeof row.reason!=='string'||!row.reason.trim()||row.reason.length>120
        ||!validDate(row.date)||!validDate(row.refundDate)||!dates.has(row.date)||!dates.has(row.refundDate)||row.refundDate<row.date
        ||!money(row.at)||typeof row.lineId!=='string'||!row.lineId)return false;
      ids.add(row.id);
      const entry=tickets.get(row.ticketId);
      if(!entry||entry.date!==row.date||!['paid','departed'].includes(entry.ticket.status)||(money(entry.ticket.settledAt)&&row.at<entry.ticket.settledAt)
        ||row.ticketNumber!==entry.ticket.number||row.original?.id!==row.ticketId||row.original?.number!==row.ticketNumber)return false;
      const lines=initialLines.get(row.ticketId)??entry.ticket.lines;
      const line=lines.find(l=>l.id===row.lineId);
      if(!line||['セット','延長'].includes(line.category)||line.menuId==='nominationExtra'||line.extensionGroupId)return false;
      const change=row.quantityChange;
      if(change!==undefined){
        if(!change||!validLineFields(change.before)||!validLineFields(change.after)||change.before.cancelledAt!==null||!same(refundLineFields(line),change.after)
          ||!validQty(change.refundQuantity)||change.refundQuantity>change.before.quantity||change.remainingQuantity!==change.before.quantity-change.refundQuantity
          ||typeof change.reusable!=='boolean'||!Array.isArray(change.returns)||!Array.isArray(change.stockMovementIds))return false;
        initialLines.set(row.ticketId,lines.map(l=>l.id===row.lineId?lineWithRefundFields(l,change.before):l));
      }else{
        if(line.cancelledAt!==row.at)return false;
        initialLines.set(row.ticketId,lines.map(l=>l.id===row.lineId?{...l,cancelledAt:null}:l));
      }
    }
    // Replay every refund in chronological order from the reconstructed original. The first
    // retained quantity/discount/stock snapshot per line is the rounding basis for every slice.
    for(const row of [...records].reverse()){
      const entry=tickets.get(row.ticketId),prior=latest.get(row.ticketId);
      if(prior&&(prior.at>row.at||!same(prior.result,row.original)))return false;
      const before=initialLines.get(row.ticketId),line=before.find(l=>l.id===row.lineId);
      if(line?.cancelledAt!==null)return false;
      if(['rows','tenderRows'].includes(row.method)&&!row.paymentChange?.allocation)return false;
      const originalPayments=['rows','tenderRows'].includes(row.method)?row.paymentChange.before:row.original.payments;
      const resultPayments=['rows','tenderRows'].includes(row.method)?row.paymentChange.after:row.result.payments;
      if(recalculate&&!same(recalculate(entry.ticket,originalPayments,before,row.original.deposits),row.original))return false;
      let after;
      const change=row.quantityChange;
      if(change!==undefined){
        const key=JSON.stringify([row.ticketId,row.lineId]);
        const basis=bases.get(key)??refundLineFields(line);bases.set(key,basis);
        const actualTimes=[line.providedAt,line.kitchenStartedAt].filter(time=>time!=null);
        // Equal timestamps are ambiguous on fast consecutive operations. Earlier preparation
        // forbids restock; a later timestamp alone cannot be used to claim served consumption.
        if(change.reusable&&actualTimes.some(time=>time<row.at)||!change.reusable&&actualTimes.every(time=>time>row.at))return false;
        const plan=planRefundLineQuantity(line,basis,change.refundQuantity,row.at,change.reusable);
        const {stockMovementIds,...savedPlan}=change;
        if(!same(plan,savedPlan)||stockMovementIds.length!==plan.returns.length)return false;
        for(let index=0;index<stockMovementIds.length;index++){
          const id=stockMovementIds[index],use=plan.returns[index],movement=movements.get(id);
          if(typeof id!=='string'||returnMovementIds.has(id)||!movement||movement.kind!=='return'||movement.stockId!==use.stockId
            ||movement.quantity!==use.quantity||movement.unitCost!==use.unitCost||movement.sourceLineId!==row.lineId||movement.ticketId!==row.ticketId
            ||movement.date!==row.refundDate||movement.at!==row.at)return false;
          returnMovementIds.add(id);
        }
        after=before.map(l=>l.id===row.lineId?lineWithRefundFields(l,plan.after):l);
      }else after=before.map(l=>l.id===row.lineId?{...l,cancelledAt:row.at}:l);
      if(recalculate&&!same(recalculate(entry.ticket,resultPayments,after,row.result.deposits),row.result))return false;
      initialLines.set(row.ticketId,after);
      const {refundPayments}=partialRefundDelta(row.original,row.result,row.method,row.refundPayments);
      if(!same(refundPayments,row.refundPayments))return false;
      if(row.method==='tenderRows'){
        const paymentChange=row.paymentChange,depositChange=row.depositChange,allocation=row.tenderAllocation;
        const basis=paymentBases.get(row.ticketId)??paymentChange.before,previous=paymentHistory.get(row.ticketId);
        const plan=planTenderPartialRefund(state,{...entry.ticket,payments:paymentChange.before,deposits:row.original.deposits},basis,allocation?.rows);
        if(!same(plan.paymentChange,paymentChange)||!same(plan.depositChange,depositChange)||!same(plan.tenderAllocation,allocation)||!same(plan.refundPayments,refundPayments)
          ||!same(depositChange.after,row.result.deposits)||allocation.baseAmount!==(row.original.settlement.baseTotal??row.original.settlement.total)-(row.result.settlement.baseTotal??row.result.settlement.total)
          ||allocation.feeAmount!==(row.original.settlement.cardFee??0)-(row.result.settlement.cardFee??0)||previous&&!same(previous,paymentChange.before)
          ||!same(partialFinancialReceipt({...entry.ticket,payments:paymentChange.before,deposits:row.original.deposits,settlement:row.original.settlement}),row.original)
          ||!same(partialFinancialReceipt({...entry.ticket,payments:paymentChange.after,deposits:row.result.deposits,settlement:row.result.settlement}),row.result))return false;
        paymentBases.set(row.ticketId,basis);paymentHistory.set(row.ticketId,paymentChange.after);
      }else {
        if(row.tenderAllocation!==undefined)return false;
      if(row.method==='advance'){
        if(row.paymentChange!==undefined||!row.depositChange||!same(row.depositChange,planAdvancePartialRefund(row.original.deposits,row.depositChange.reduction?.depositId,refundPayments.cash))||
          !same(row.depositChange.after,row.result.deposits)||paymentHistory.has(row.ticketId))return false;
      }else if(row.depositChange!==undefined)return false;
      if(row.paymentChange!==undefined){
        const change=row.paymentChange,previous=paymentHistory.get(row.ticketId);
        if(!change)return false;
        const basis=paymentBases.get(row.ticketId)??change.before;
        paymentBases.set(row.ticketId,basis);
        const plan=row.method==='rows'?attachRefundTerminalEvidence(state,entry.ticket,basis,planRowPartialRefundPayments(change.before,basis,change.allocation.rows)):planPartialRefundPayments(change.before,refundPayments);
        if(!same(plan,change)||!same(reductionTenderTotals(plan.reductions),refundPayments)
          ||(row.method==='rows'&&(plan.allocation.baseAmount!==(row.original.settlement.baseTotal??row.original.settlement.total)-(row.result.settlement.baseTotal??row.result.settlement.total)
            ||plan.allocation.feeAmount!==(row.original.settlement.cardFee??0)-(row.result.settlement.cardFee??0)))
          ||previous&&!same(previous,change.before)
          ||!same(partialFinancialReceipt({...entry.ticket,payments:change.before,deposits:row.original.deposits,settlement:row.original.settlement}),row.original)
          ||!same(partialFinancialReceipt({...entry.ticket,payments:change.after,deposits:row.result.deposits,settlement:row.result.settlement}),row.result))return false;
        paymentHistory.set(row.ticketId,change.after);
      }else if(row.method==='mixed'||row.method==='rows'||paymentHistory.has(row.ticketId))return false;
      }
      if(refundPayments.cash>0){
        if(typeof row.cashMovementId!=='string'||!row.cashMovementId)return false;
        const cash=cashMovements.get(row.cashMovementId);
        const matches=cash=>cash&&cash.id===row.cashMovementId&&cash.settlementRefundId===row.id&&cash.amount===refundPayments.cash&&cash.kind==='withdrawal'
          &&cash.date===row.refundDate&&cash.at===row.at&&cash.voidedAt===undefined;
        if(!matches(cash))return false;
        const close=state.closedDays.find(day=>day.date===row.refundDate);
        if(close&&!close.cashMovements?.some(matches))return false;
      }else if(row.cashMovementId!==undefined)return false;
      latest.set(row.ticketId,row);
    }
    return [...latest].every(([id,row])=>{
      const ticket=tickets.get(id).ticket,closed=state.closedDays.find(day=>day.date===row.date)?.ticketSnapshots?.find(ticket=>ticket.id===id);
      return validRefundDepositRows(ticket.deposits)&&!ticket.settlement.receivable
        && same(partialFinancialReceipt(ticket),row.result)
        && (!closed||same(partialFinancialReceipt(closed),row.result))
        && (!paymentHistory.has(id)||same(ticket.payments,paymentHistory.get(id))&&(!closed||same(closed.payments,paymentHistory.get(id))))
        && same(initialLines.get(id).map(refundLineFields),ticket.lines.map(refundLineFields))
        && (!closed||same(closed.lines.map(refundLineFields),ticket.lines.map(refundLineFields)));
    });
  }catch{return false;}
}
