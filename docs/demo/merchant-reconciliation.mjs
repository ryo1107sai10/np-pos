import {isReportDate} from './report-period.mjs';
import {depositGrossAmount} from './card-fee.mjs';
import {originalPartialReceipts} from './partial-refund.mjs';
const external=method=>['card','qr'].includes(method), validMoney=value=>Number.isSafeInteger(value)&&Math.abs(value)<=1_000_000_000_000;
const check=(ok,message)=>{if(!ok)throw new Error(message);};
const addMoney=(a,b)=>{const value=a+b;check(validMoney(value),'照合結果の金額上限を超えています。');return value;};
const reference=value=>typeof value==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,79}$/.test(value)&&!/(?:\d[- .]?){13,19}/.test(value);
const key=row=>JSON.stringify([row.date,row.reference,row.method,row.kind]);
export const merchantCsvHeaders=['営業日','明細ID','元取引参照','決済','区分','総額','手数料','入金額','入金日'];
const methods={card:'カード',qr:'QR'},kinds={capture:'売上',refund:'返金'};
const valueMap=(map,value)=>Object.keys(map).find(k=>map[k]===value);
const integer=value=>/^-?(?:0|[1-9]\d*)$/.test(value)&&validMoney(Number(value))?Number(value):NaN;
function csvCells(text){
 const rows=[];let row=[],cell='',quoted=false,ended=false;
 const push=()=>{row.push(cell);cell='';ended=false;};
 const line=()=>{push();if(row.some(v=>v.trim()))rows.push(row);row=[];};
 for(let i=0;i<text.length;i++){const c=text[i];if(quoted){if(c==='"'&&text[i+1]==='"'){cell+='"';i++;}else if(c==='"'){quoted=false;ended=true;}else cell+=c;continue;}
  if(c===',')push();else if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;line();}
  else{check(!ended&&(c!=='"'||!cell),'CSVの引用符を確認してください。');if(c==='"')quoted=true;else cell+=c;}
 }
 check(!quoted,'CSVの引用符を確認してください。');line();return rows;
}
// A provider-neutral, explicitly normalized statement. No cardholder/card or bank information.
export function parseMerchantCsv(text){
 check(typeof text==='string'&&new TextEncoder().encode(text).byteLength<=1_000_000,'決済CSVは1MB以内にしてください。');
 const rows=csvCells(text.replace(/^\uFEFF/,'')),header=rows.shift()?.map(s=>s.trim());
 check(JSON.stringify(header)===JSON.stringify(merchantCsvHeaders),'CSVの列名と順番を指定の形式に合わせてください。');
 check(rows.length>0&&rows.length<=2000,'決済CSVは1〜2,000明細まで照合できます。');
 const ids=new Set();return rows.map((raw,index)=>{
  const [date,id,ref,tender,type,gross,fee,net,payoutDate]=raw.map(v=>v.trim()),method=valueMap(methods,tender),kind=valueMap(kinds,type);
  const amount=integer(gross),charge=integer(fee),received=integer(net),label=`CSV ${index+2}行目`;
  check(raw.length===merchantCsvHeaders.length&&isReportDate(date)&&reference(id)&&reference(ref)&&!ids.has(id.toUpperCase())&&external(method)&&kind&&isReportDate(payoutDate),`${label}の識別情報・日付を確認してください。`);
  check(validMoney(amount)&&amount>0&&validMoney(charge)&&validMoney(received)&&received===(kind==='capture'?amount:-amount)-charge,`${label}の総額・手数料・入金額が一致していません。`);
  ids.add(id.toUpperCase());return {date,id,reference:ref.toUpperCase(),method,kind,amount,fee:charge,net:received,payoutDate};
 });
}
// Bounded reporting period and exact reference matching only. Unreferenced
// records are listed separately, never guessed by matching the same amount.
export function expectedMerchantRows(state,{start,end}){
 check(isReportDate(start)&&isReportDate(end)&&start<=end&&(Date.parse(end)-Date.parse(start))/86400000<=365,'開始・終了営業日を1年以内の範囲で指定してください。');
 const inRange=date=>date>=start&&date<=end,expected=[],unresolved=[];
 const add=(row,issue)=>{if(!inRange(row.date))return;if(row.amount===0)return;check(validMoney(row.amount)&&row.amount>0,'POSの決済金額を確認できません。');if(!reference(row.reference)||issue){unresolved.push({...row,reference:reference(row.reference)?row.reference.toUpperCase():null,issue:issue??'取引参照がないため手動照合'});return;}expected.push({...row,reference:row.reference.toUpperCase()});};
 const plans=new Map((state.terminalPaymentPlans??[]).map(plan=>[plan.id,plan]));
 for(const plan of plans.values()){
  for(const attempt of plan.attempts??[]){const item=plan.rows?.[attempt.rowIndex],method=item?.payment?.method;if(!external(method))continue;const amount=item.payment.amount+item.fee;
   if(['confirmed','reversed'].includes(attempt.status))add({date:plan.date,ticketId:plan.ticketId,number:plan.ticketNumber,method,kind:'capture',amount,reference:attempt.reference},plan.status==='open'?'端末決済成功・POS会計未確定':undefined);
   if(attempt.status==='reversed')add({date:plan.date,ticketId:plan.ticketId,number:plan.ticketNumber,method,kind:'refund',amount,reference:attempt.reference},!attempt.reversalReference?'端末の取消参照未確認':undefined);
   if(attempt.status==='pending')add({date:plan.date,ticketId:plan.ticketId,number:plan.ticketNumber,method,kind:'capture',amount,reference:null},'端末の結果不明');
  }
 }
 // Read original manual receipt values for actual partial refunds, without
 // pretending a store-side payment ID is a merchant transaction reference.
 const seen=new Set(),days=new Map((state.closedDays??[]).map(day=>[day.date,day.ticketSnapshots??[]]));
 for(const day of state.closedDays??[])if(inRange(day.date)&&!Array.isArray(day.ticketSnapshots))unresolved.push({date:day.date,number:null,method:null,kind:null,amount:null,issue:'旧日報の伝票明細が不足しています'});if(!days.has(state.day.date))days.set(state.day.date,state.tickets??[]);
 const captureManual=(ticket,date,original)=>{
  const identity=JSON.stringify([date,ticket.id,ticket.settlementRevision??0,ticket.settledAt??null]);if(seen.has(identity))return;seen.add(identity);
  const source=original??ticket,p=plans.get(ticket.terminalPlanId??source.terminalPlanId),hasPlan=p?.status==='consumed'&&p.ticketId===ticket.id;
  const payments=hasPlan?[]:(source.payments??[]);
  for(const payment of payments)if(external(payment.method))add({date,ticketId:ticket.id,number:ticket.number,method:payment.method,kind:'capture',amount:payment.amount,reference:null},ticket.paymentsCorrectedAt?'支払方法訂正後の記録・実取引は手動確認':undefined);
  for(const deposit of source.deposits??[])if(external(deposit.method))add({date,ticketId:ticket.id,number:ticket.number,method:deposit.method,kind:'capture',amount:depositGrossAmount(deposit),reference:null});
 };
 for(const [date,tickets] of days){if(!inRange(date))continue;const original=originalPartialReceipts(state,date);for(const ticket of tickets)if(['paid','departed'].includes(ticket.status))captureManual(ticket,date,original.get(ticket.id));}
 for(const ticket of state.tickets??[])if(ticket.status==='open')for(const deposit of ticket.deposits??[])if(external(deposit.method))add({date:state.day.date,ticketId:ticket.id,number:ticket.number,method:deposit.method,kind:'capture',amount:depositGrossAmount(deposit),reference:null},'未会計伝票の前受金・手動照合');
 for(const row of state.cancelledSettlements??[]){
  if(row.mode!=='actualRefund'){
   // Never interpret an accounting correction as a real provider reversal.
   for(const method of ['card','qr']){const amount=(row.receipt?.payments??[]).filter(p=>p.method===method).reduce((s,p)=>s+p.amount,0)+(row.receipt?.deposits??[]).filter(d=>d.method===method).reduce((s,d)=>s+depositGrossAmount(d),0);if(amount)add({date:row.date,ticketId:row.ticketId,number:row.ticketNumber,method,kind:'capture',amount,reference:null},'帳簿訂正・実際の外部決済は要確認');}continue;
  }
  captureManual(row.receipt,row.date);
  const plan=plans.get(row.receipt?.terminalPlanId),payments=row.receipt?.payments??[];
  const exact=plan?.status==='consumed'&&plan.rows.length===payments.length&&plan.rows.every((item,i)=>item.payment.method===payments[i].method&&item.payment.amount+item.fee===payments[i].amount&&item.payment.brandId===payments[i].brandId);
  for(const method of ['card','qr']){
   const amount=row.refundPayments?.[method]??0;if(!amount)continue;
   const items=exact?plan.rows.flatMap((item,i)=>item.payment.method===method?[{item,attempt:plan.attempts.findLast(a=>a.rowIndex===i)}]:[]):[];
   if(items.length&&items.every(x=>x.attempt?.status==='confirmed'&&reference(x.attempt.reference))&&items.reduce((s,x)=>s+x.item.payment.amount+x.item.fee,0)===amount){for(const x of items)add({date:row.refundDate,ticketId:row.ticketId,number:row.ticketNumber,method,kind:'refund',amount:x.item.payment.amount+x.item.fee,reference:x.attempt.reference});}
   else add({date:row.refundDate,ticketId:row.ticketId,number:row.ticketNumber,method,kind:'refund',amount,reference:null},'返金の元取引参照を照合できない');
  }
 }
 for(const row of state.partialRefunds??[]){
  for(const method of ['card','qr']){const amount=row.refundPayments?.[method]??0;if(!amount)continue;
   const linked=(row.paymentChange?.reductions??[]).filter(r=>r.method===method).map(r=>({reduction:r,evidence:row.paymentChange?.terminalEvidence?.find(e=>e.paymentId===r.paymentId)}));
   const deposits=(row.depositChange?.reductions??[]).filter(r=>r.method===method);
   if(linked.reduce((s,x)=>s+x.reduction.amount,0)+deposits.reduce((s,x)=>s+x.amount,0)===amount){
    // Local deposit IDs are immutable evidence in NP POS, not processor references.
    // Preserve valid terminal matches even when another refund row has no external reference.
    for(const x of deposits)add({date:row.refundDate,ticketId:row.ticketId,number:row.ticketNumber,method,kind:'refund',amount:x.amount,reference:null,depositId:x.depositId},'前受金の部分返金・元取引は手動照合');
    for(const x of linked){const p=plans.get(x.evidence?.planId),attempt=p?.attempts.find(a=>a.id===x.evidence?.attemptId&&a.rowIndex===x.evidence?.rowIndex);
      const proved=p?.status==='consumed'&&p.ticketId===row.ticketId&&p.rows[x.evidence.rowIndex]?.payment?.method===method&&attempt?.status==='confirmed'&&reference(x.evidence.reference)&&attempt.reference===x.evidence.reference;
      add({date:row.refundDate,ticketId:row.ticketId,number:row.ticketNumber,method,kind:'refund',amount:x.reduction.amount,reference:proved?x.evidence.reference:null},proved?undefined:'部分返金の元取引参照を照合できない');}
   }else add({date:row.refundDate,ticketId:row.ticketId,number:row.ticketNumber,method,kind:'refund',amount,reference:null},'部分返金の元取引参照を照合できない');
  }
 }
 check(expected.length+unresolved.length<=15000,'対象明細が多いため営業日範囲を短くしてください。');return {expected,unresolved};
}
export function reconcileMerchant(state,period,statement){
 const {expected,unresolved}=expectedMerchantRows(state,period),groups=new Map();
 const get=row=>{const id=key(row);if(!groups.has(id))groups.set(id,{date:row.date,reference:row.reference,method:row.method,kind:row.kind,expected:0,reported:0,fee:0,net:0,expectedCount:0,reportedCount:0});return groups.get(id);};
 for(const row of expected){const g=get(row);g.expected=addMoney(g.expected,row.amount);g.expectedCount++;}
 for(const row of statement){check(row.date>=period.start&&row.date<=period.end,'CSVに指定期間外の営業日があります。対象期間に合わせてください。');const g=get(row);g.reported=addMoney(g.reported,row.amount);g.fee=addMoney(g.fee,row.fee);g.net=addMoney(g.net,row.net);g.reportedCount++;}
 const rows=[...groups.values()].sort((a,b)=>a.date.localeCompare(b.date)||a.reference.localeCompare(b.reference)||a.kind.localeCompare(b.kind)).map(g=>({...g,status:!g.expectedCount?'providerOnly':!g.reportedCount?'posOnly':g.expected!==g.reported?'amountMismatch':g.expectedCount!==g.reportedCount||g.kind==='capture'&&g.expectedCount!==1?'countMismatch':'matched'}));
 const totals=rows.reduce((out,row)=>{out.expected=addMoney(out.expected,row.kind==='capture'?row.expected:-row.expected);out.reported=addMoney(out.reported,row.kind==='capture'?row.reported:-row.reported);out.fee=addMoney(out.fee,row.fee);out.net=addMoney(out.net,row.net);out[row.status]++;return out;},{expected:0,reported:0,fee:0,net:0,matched:0,providerOnly:0,posOnly:0,amountMismatch:0,countMismatch:0});
 const payoutMap=new Map();for(const row of statement){const total=payoutMap.get(row.payoutDate)??{date:row.payoutDate,gross:0,fee:0,net:0};total.gross=addMoney(total.gross,row.kind==='capture'?row.amount:-row.amount);total.fee=addMoney(total.fee,row.fee);total.net=addMoney(total.net,row.net);payoutMap.set(row.payoutDate,total);}
 const payouts=[...payoutMap.values()].sort((a,b)=>a.date.localeCompare(b.date));
 check(Object.values(totals).every(validMoney)&&payouts.every(row=>[row.gross,row.fee,row.net].every(validMoney)),'照合結果の金額上限を超えています。');const unresolvedTotals=unresolved.reduce((out,row)=>{if(row.amount==null)out.unknown++;else out[row.kind]=addMoney(out[row.kind],row.amount);return out;},{capture:0,refund:0,unknown:0});return {rows,unresolved,totals,unresolvedTotals,payouts,period};
}
const csvLine=values=>values.map(value=>'"'+String(value??'').replaceAll('"','""')+'"').join(',');
export const merchantTemplate=()=>merchantCsvHeaders.join(',')+'\r\n';
export function syntheticMerchantCsv(state,period){const {expected}=expectedMerchantRows(state,period);return merchantTemplate()+(expected.length?expected:[{date:period.start,reference:'DEMO-UNMATCHED',method:'card',kind:'capture',amount:5000}]).map((row,i)=>csvLine([row.date,'DEMO-'+(i+1),row.reference,methods[row.method],kinds[row.kind],row.amount,0,row.kind==='capture'?row.amount:-row.amount,row.date])).join('\r\n');}
export const merchantStatusLabels=Object.freeze({matched:'元参照・総額一致',providerOnly:'外部明細のみ',posOnly:'POSのみ',amountMismatch:'金額不一致',countMismatch:'取引件数不一致'});
export function merchantResultCsv(report){
 const header=['営業日','元取引参照','伝票番号','決済','区分','POS総額','外部総額','差額','手数料','入金額','照合結果'];
 return '\uFEFF'+[csvLine(header),...report.rows.map(row=>csvLine([row.date,row.reference,'',methods[row.method],kinds[row.kind],row.expected,row.reported,row.reported-row.expected,row.fee,row.net,merchantStatusLabels[row.status]])),...report.unresolved.map(row=>csvLine([row.date,row.reference??'',row.number,methods[row.method],kinds[row.kind],row.amount,'','','','',row.issue]))].join('\r\n');
}
