import {validClosedPeriodRange} from './closed-period.mjs';
import {isReportDate} from './report-period.mjs';
import {buildFreeeCsv,freeeJournalColumns} from './freee-export.mjs';
import {actualPartialRefunds,originalPartialReceipts,partialFinancialReceipt,partialRefundDelta} from './partial-refund.mjs';
import {depositGrossAmount} from './card-fee.mjs';
import {cashMovementCategoryLabel,cashMovementKinds,isValidCashMovement,totalCashMovements} from './cash-ledger.mjs';
import {encodeCsv} from './csv-file.mjs';

const formats={daily:'freee 日次仕訳CSV',tickets:'freee 伝票別仕訳CSV',cash:'入出金・経費明細CSV'};
const cashColumns=['営業日','店舗名','保存版（取得時点）','記録ID','記録日時（ISO）','区分','理由区分','金額','状態','理由','相手先','担当','取消理由'];
const natural=value=>Number.isSafeInteger(value)&&value>=0;
const integer=Number.isSafeInteger;
const eligible=ticket=>['paid','departed'].includes(ticket.status);
const hiddenCredit=ticket=>ticket?.payments?.some(row=>row.method==='receivable'&&row.amount>0)||ticket?.settlement?.receivable>0;
const unsupported=()=>new Error('非表示の決済区分を含むため、正確な会計仕訳を出力できません。対象営業日を確認してください。');
const incomplete=date=>new Error(`${date} の締め済み金額と明細が一致しません。元の営業データを確認してください。`);
const methods=['cash','card','qr'];
const emptyMethods=()=>({cash:0,card:0,qr:0});
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function receiptMethods(ticket,date){
 const tender=emptyMethods(),deposit=emptyMethods();
 if(!Array.isArray(ticket?.payments)||!Array.isArray(ticket?.deposits))throw incomplete(date);
 for(const [rows,totals,amount] of [[ticket.payments,tender,row=>row.amount],[ticket.deposits,deposit,depositGrossAmount]]){
   for(const row of rows){
     const n=amount(row);if(!methods.includes(row.method)||!natural(row.amount)||!natural(n))throw incomplete(date);
     totals[row.method]+=n;if(!natural(totals[row.method]))throw incomplete(date);
   }
 }
 return {tender,deposit};
}
function validateFullRefund(record,date){
 const {tender,deposit}=receiptMethods(record.receipt,date);
 if(!methods.every(method=>natural(record.refundPayments?.[method])&&record.refundPayments[method]===tender[method]+deposit[method]))throw incomplete(date);
}
function reconcileReceiptEvidence(day,settled,partialOriginalReceipts,refundedReceipts,refundRecords){
 const byId=new Map(settled.map(ticket=>[ticket.id,ticket])),chains=new Map();
 for(const entry of [...refundRecords].reverse()){
   if(entry.date!==day.date)continue;
   const prior=chains.get(entry.ticketId);
   if(!byId.has(entry.ticketId)||prior&&!same(prior.result,entry.original))throw incomplete(day.date);
   partialRefundDelta(entry.original,entry.result,entry.method,entry.refundPayments);
   chains.set(entry.ticketId,entry);
 }
 for(const [id,record] of chains)if(!same(record.result,partialFinancialReceipt(byId.get(id))))throw incomplete(day.date);
 for(const record of refundedReceipts)validateFullRefund(record,day.date);
 const tender=emptyMethods(),deposits=emptyMethods();
 for(const receipt of [...settled.map(ticket=>partialOriginalReceipts.get(ticket.id)??ticket),...refundedReceipts.map(row=>row.receipt)]){
   const amounts=receiptMethods(receipt,day.date);
   for(const method of methods){tender[method]+=amounts.tender[method];deposits[method]+=amounts.deposit[method];}
 }
 if(!methods.every(method=>natural(tender[method])&&natural(deposits[method])&&day.tenderPayments?.[method]===tender[method]&&
   day.depositsReceived?.[method]===deposits[method]&&day.payments?.[method]===tender[method]+deposits[method])||
   day.depositsApplied!==methods.reduce((sum,method)=>sum+deposits[method],0))throw incomplete(day.date);
}
export const maxScopedAccountingCsvBytes=2*1024*1024;
const bytes=value=>new TextEncoder().encode(value).byteLength;
export function validAccountingRange({start,end,format}={}){
  return validClosedPeriodRange(start,end)&&Object.hasOwn(formats,format);
}
export function buildScopedAccounting(state,range,{source='demo',revision=0,historyRevision=null,storeName='店舗',storeId=storeName}={}){
 if(!validAccountingRange(range))throw new Error('366日以内の期間と会計出力形式を指定してください。');
 const {start,end,format}=range,days=(state.closedDays??[]).filter(day=>day.date>=start&&day.date<=end).sort((a,b)=>a.date.localeCompare(b.date));
 if(new Set(days.map(day=>day.date)).size!==days.length)throw incomplete('指定期間');
 let closedSales=0,journalSales=null,cashTotals=null,recordCount=0,csv;
 const totals={cashIn:0,cashOut:0,expenses:0};
 const seen=new Set(),reportDays=[],rows=[cashColumns],copiesById=new Map(),copiesByDate=new Map(),refundsByDate=new Map();
 if(format==='cash')for(const entry of [...(state.cancelledSettlements??[]).filter(row=>row.mode==='actualRefund'),...(state.partialRefunds??[])]){
   const list=refundsByDate.get(entry.refundDate)??[];list.push(entry);refundsByDate.set(entry.refundDate,list);
 }
 if(format==='cash')for(const row of state.cashMovements??[]){
   const sameId=copiesById.get(row.id)??[];sameId.push(row);copiesById.set(row.id,sameId);
   const sameDate=copiesByDate.get(row.date)??[];sameDate.push(row.id);copiesByDate.set(row.date,sameDate);
 }
 for(const day of days){
   if(!natural(day.sales))throw incomplete(day.date);
   closedSales+=day.sales;if(!natural(closedSales))throw incomplete(day.date);
   if(format==='cash'){
     const evidence=day.cashMovements;
     if(!Array.isArray(evidence)||evidence.some(row=>!isValidCashMovement(row)||row.date!==day.date))throw incomplete(day.date);
     const refunds=refundsByDate.get(day.date)??[],refundById=new Map(refunds.map(row=>[row.id,row]));
     const evidenceById=new Map(evidence.map(row=>[row.id,row]));
     if(refundById.size!==refunds.length)throw incomplete(day.date);
     for(const refund of refunds){
       const amount=refund.refundPayments?.cash;
       if(!natural(amount))throw incomplete(day.date);
       if(amount){const row=evidenceById.get(refund.cashMovementId);if(!row||row.settlementRefundId!==refund.id||row.amount!==amount||row.kind!=='withdrawal'||row.voidedAt!=null)throw incomplete(day.date);}
     }
     for(const row of evidence)if(row.settlementRefundId){
       const refund=refundById.get(row.settlementRefundId);if(!refund||refund.cashMovementId!==row.id||refund.refundPayments.cash!==row.amount)throw incomplete(day.date);
     }
     const movementTotals=totalCashMovements(evidence);
     for(const key of Object.keys(totals)){
       if(!natural(day[key])||movementTotals[key]!==day[key])throw incomplete(day.date);
       totals[key]+=day[key];if(!natural(totals[key]))throw incomplete(day.date);
     }
     for(const row of [...evidence].sort((a,b)=>a.at-b.at||a.id.localeCompare(b.id))){
       if(seen.has(row.id))throw incomplete(day.date);seen.add(row.id);
       const copies=copiesById.get(row.id)??[];
       if(copies.length>1||copies.length&&JSON.stringify(copies[0])!==JSON.stringify(row))throw incomplete(day.date);
       rows.push([day.date,storeName,revision,row.id,new Date(row.at).toISOString(),cashMovementKinds[row.kind],cashMovementCategoryLabel(row),row.amount,
         row.voidedAt==null?'計上済み':'取消済み',row.reason,row.destination,row.actor?.label??'',row.voidReason??'']);
     }
     if((copiesByDate.get(day.date)??[]).some(id=>!seen.has(id)))throw incomplete(day.date);
   }else{
     const visits=day.ticketSnapshots;
     if(!Array.isArray(visits))throw incomplete(day.date);
     const settled=visits.filter(eligible);
     if(settled.length!==day.tickets||settled.some(ticket=>!natural(ticket.settlement?.total)||!Array.isArray(ticket.payments)||!Array.isArray(ticket.deposits)||typeof ticket.id!=='string'||!ticket.id||seen.has(ticket.id)))throw incomplete(day.date);
     for(const ticket of settled)seen.add(ticket.id);
     if(settled.reduce((sum,ticket)=>sum+ticket.settlement.total,0)!==day.sales)throw incomplete(day.date);
     const partialOriginalReceipts=originalPartialReceipts(state,day.date);
     const settledIds=new Set(settled.map(ticket=>ticket.id));if([...partialOriginalReceipts.keys()].some(id=>!settledIds.has(id)))throw incomplete(day.date);
     const refundedReceipts=(state.cancelledSettlements??[]).filter(row=>row.mode==='actualRefund'&&row.date===day.date);
     const actualRefunds=[...(state.cancelledSettlements??[]).filter(row=>row.mode==='actualRefund'&&row.refundDate===day.date),...actualPartialRefunds(state,day.date)];
     if(day.receivableSales>0||settled.some(hiddenCredit)||[...partialOriginalReceipts.values()].some(hiddenCredit)||[...refundedReceipts,...actualRefunds].some(row=>hiddenCredit(row.receipt)))throw unsupported();
     reconcileReceiptEvidence(day,settled,partialOriginalReceipts,refundedReceipts,state.partialRefunds??[]);
     for(const record of actualRefunds)if(record.mode==='actualRefund')validateFullRefund(record,day.date);
     reportDays.push({date:day.date,current:{sales:day.sales},ticketDataComplete:true,settledTickets:settled,partialOriginalReceipts,actualRefunds,refundedReceipts});
   }
 }
 if(format==='cash'){csv=encodeCsv(rows);recordCount=rows.length-1;cashTotals=totals;}
 else {const result=buildFreeeCsv({valid:true,days:reportDays},{mode:format,storeName,storeId});csv=result.csv;journalSales=result.salesTotal;recordCount=result.journalCount;}
 return verifyScopedAccounting({source,revision,historyRevision,start,end,format,dayCount:days.length,recordCount,closedSales,journalSales,cashTotals,csv},range);
}

// Validate the exact returned file, not just its envelope. Accept the
// encoder's CRLF/quoted cells (including multiline reasons); never parse CSV
// by splitting lines, which would miscount quoted records.
function accountingCsvRows(csv){
 const rows=[];let row=[],cell='',quoted=false,endedQuote=false;
 const field=()=>{row.push(cell);cell='';endedQuote=false;};
 for(let i=1;i<csv.length;i++){
   const ch=csv[i];
   if(quoted){if(ch==='"'){if(csv[i+1]==='"'){cell+='"';i++;}else{quoted=false;endedQuote=true;}}else cell+=ch;continue;}
   if(ch===','){field();continue;}
   if(ch==='\r'&&csv[i+1]==='\n'){i++;field();rows.push(row);row=[];continue;}
   if(endedQuote||ch==='\n'||ch==='\r')throw new Error();
   if(ch==='"'){if(cell.length)throw new Error();quoted=true;continue;}
   cell+=ch;
 }
 if(quoted||row.length||cell.length||endedQuote)throw new Error();
 return rows;
}
function verifyCsvTotals(csv,format,recordCount,range,revision,journalSales,cashTotals){
 const parsed=accountingCsvRows(csv),header=parsed.shift(),expected=format==='cash'?cashColumns:freeeJournalColumns;
 if(JSON.stringify(header)!==JSON.stringify(expected))throw new Error();
 const money=value=>{if(!/^\d+$/.test(value)||!natural(Number(value)))throw new Error();return Number(value);};
 const validDate=value=>isReportDate(value)&&value>=range.start&&value<=range.end;
 if(format==='cash'){
   const ids=new Set(),totals={cashIn:0,cashOut:0,expenses:0};
   for(const row of parsed){
     if(row.length!==expected.length||!validDate(row[0])||row[2]!==String(revision)||!row[3]||ids.has(row[3])||
       !Object.values(cashMovementKinds).includes(row[5])||!['計上済み','取消済み'].includes(row[8]))throw new Error();
     ids.add(row[3]);const amount=money(row[7]);if(!amount)throw new Error();
     if(row[8]!=='計上済み'||row[6]==='日払い（金庫）')continue;
     if(row[5]===cashMovementKinds.deposit)totals.cashIn+=amount;
     else totals.cashOut+=amount;
     if(row[5]===cashMovementKinds.expense)totals.expenses+=amount;
   }
   if(parsed.length!==recordCount||Object.keys(totals).some(key=>!natural(totals[key])||totals[key]!==cashTotals[key]))throw new Error();
 }else{
   const journals=new Map();let sales=0;
   for(const row of parsed){
     if(row.length!==expected.length||row[0]!=='[明細行]'||!validDate(row[1].replaceAll('/','-'))||!/^\d{15}$/.test(row[2])||row[4]==='売掛金'||row[10]==='売掛金')throw new Error();
     const debit=row[7]===''?0:money(row[7]),credit=row[12]===''?0:money(row[12]);
     if(debit&&!row[4]||credit&&!row[10]||!debit&&!credit)throw new Error();
     const journal=journals.get(row[2])??{date:row[1],debit:0,credit:0};
     if(journal.date!==row[1])throw new Error();
     journal.debit+=debit;journal.credit+=credit;journals.set(row[2],journal);
     if(row[10]==='売上高')sales+=credit;if(row[4]==='売上高')sales-=debit;
   }
   if(journals.size!==recordCount||[...journals.values()].some(row=>!natural(row.debit)||row.debit!==row.credit)||!integer(sales)||sales!==journalSales)throw new Error();
 }
}

export function verifyScopedAccounting(result,range={}){
 const {source,revision,historyRevision,start,end,format,dayCount,recordCount,closedSales,journalSales,cashTotals,csv}=result??{};
 const invalid=()=>{throw new Error('締め済み会計CSVの取得結果が一致しません。対象期間を短くするか再取得してください。');};
 if(!validAccountingRange({start,end,format})||range.start&&range.start!==start||range.end&&range.end!==end||range.format&&range.format!==format
  ||!['demo','stored','indexed'].includes(source)||!natural(revision)||(source==='indexed'?!natural(historyRevision)||historyRevision>revision:historyRevision!==null)
  ||!natural(dayCount)||dayCount>366||dayCount>Math.round((Date.parse(end)-Date.parse(start))/86400000)+1||!natural(recordCount)||!natural(closedSales)
  ||typeof csv!=='string'||bytes(csv)>maxScopedAccountingCsvBytes||!csv.startsWith(encodeCsv([format==='cash'?cashColumns:freeeJournalColumns]))
  ||(!dayCount&&(recordCount!==0||closedSales!==0)))invalid();
 if(format==='cash'){
   if(journalSales!==null||!cashTotals||!['cashIn','cashOut','expenses'].every(key=>natural(cashTotals[key]))||cashTotals.expenses>cashTotals.cashOut)invalid();
 }else if(!integer(journalSales)||cashTotals!==null)invalid();
 try{verifyCsvTotals(csv,format,recordCount,{start,end},revision,journalSales,cashTotals);}catch{invalid();}
 return {source,revision,historyRevision,start,end,format,dayCount,recordCount,closedSales,journalSales,cashTotals,csv};
}

export function renderScopedAccounting(modal,{escape,button,yen}){
 const {range,result,loading,error}=modal;
 return `<p class="form-copy">締め済み営業日だけを対象に、対象の会計・現金証跡を取得します。実際の取込・仕訳登録は行いません。旧データに必要な内訳がない場合は、推測で出力せず停止します。</p>
 <div class="form-grid"><label class="field"><span>開始営業日</span><input type="date" name="archiveAccountingStart" value="${escape(range.start)}" ${loading?'disabled':''}></label><label class="field"><span>終了営業日</span><input type="date" name="archiveAccountingEnd" value="${escape(range.end)}" ${loading?'disabled':''}></label>
 <label class="field"><span>出力形式</span><select name="archiveAccountingFormat" ${loading?'disabled':''}>${Object.entries(formats).map(([value,label])=>`<option value="${value}"${range.format===value?' selected':''}>${label}</option>`).join('')}</select></label></div>
 <div class="actions">${button(loading?'集計中…':'対象期間を照合','archive-accounting-search',{tone:'primary',disabled:loading})}</div>
 ${error?`<p class="notice" role="alert">${escape(error)}</p>`:''}
 ${result?`<section class="np-cloud-card"><h3>照合結果</h3><p>${escape(result.start)} 〜 ${escape(result.end)} ／ 締め済み ${result.dayCount}日 ／ ${result.recordCount}件 ／ 保存版 ${escape(result.revision)}</p>
 <dl class="lr-money-list"><div><dt>日報確定売上</dt><dd>${yen(result.closedSales)}</dd></div>${result.cashTotals?`<div><dt>現金入金</dt><dd>${yen(result.cashTotals.cashIn)}</dd></div><div><dt>現金出金</dt><dd>${yen(result.cashTotals.cashOut)}</dd></div><div><dt>経費</dt><dd>${yen(result.cashTotals.expenses)}</dd></div>`:`<div><dt>仕訳売上差引額</dt><dd>${yen(result.journalSales)}</dd></div>`}</dl>
 ${result.format!=='cash'?'<p class="field-help">実返金は実際の返金営業日に仕訳するため、日報確定売上と仕訳売上差引額は期間によって異なります。重複取り込みを避け、会計担当者が内容を照合してください。</p>':'<p class="field-help">取消済みの現金明細も証跡として含みます。集計は有効な明細のみです。</p>'}
 ${button('照合済みCSVを書き出す','archive-accounting-download',{glyph:'download',tone:'primary',disabled:!result.recordCount})}</section>`:''}`;
}
