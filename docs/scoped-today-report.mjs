import {encodeCsv} from './csv-file.mjs';
import {renderReportOptions,renderReportOverview} from './reports.mjs';
import {cashMovementCategoryLabel,cashMovementKinds,getCashMovements,totalCashMovements} from './cash-ledger.mjs';

const salesFields=[['sales','確定売上'],['tickets','会計済み組数'],['guests','会計済み人数']];
const receiptFields=[['cash','現金受取'],['card','カード受取'],['qr','QR決済受取']];
const movementFields=[['cashIn','現金入金'],['cashOut','現金出金（経費含む）'],['expenses','経費']];
const registerFields=[['openingCash','釣銭準備金'],['expectedCash','レジ理論残高'],['actualCash','レジ実残高'],['discrepancy','現金差異']];
const restrictedFields=[...receiptFields,...movementFields,...registerFields];
const fields=[...salesFields,...restrictedFields];
const countFields=new Set(['guests','tickets']);
const signedFields=new Set(['expectedCash','discrepancy']);
const natural=value=>Number.isSafeInteger(value)&&value>=0;
const amount=(key,value)=>value===null||Number.isSafeInteger(value)&&(signedFields.has(key)||value>=0);

// The server supplies exact open-day scalar totals or the stored closing
// header. Do not calculate closed-day report values from a partial snapshot.
export function verifyScopedTodayReport(report,state,role,reports){
  if(!report||typeof report!=='object'||Array.isArray(report)||!reports||report.date!==state.day.date||report.status!==state.day.status)return null;
  if(fields.some(([key])=>!Object.hasOwn(report,key)||!amount(key,report[key])))return null;
  if(role==='staff'&&restrictedFields.some(([key])=>report[key]!==null))return null;
  if(report.status==='open'&&(report.actualCash!==null||report.discrepancy!==null))return null;
  if(report.cashMovementCount!=null&&(!natural(report.cashMovementCount)||role==='staff'))return null;
  const clean={date:report.date,status:report.status,...Object.fromEntries(fields.map(([key])=>[key,report[key]])),cashMovementCount:report.cashMovementCount??null};
  if(clean.actualCash!==null&&clean.expectedCash!==null&&clean.discrepancy!==null&&clean.actualCash-clean.expectedCash!==clean.discrepancy)clean.discrepancy=null;
  return clean;
}

export function scopedTodayCashRows(state,report){
  if(!report||state.cashMovements!=null&&!Array.isArray(state.cashMovements)||movementFields.some(([key])=>report[key]===null))return null;
  const rows=getCashMovements(state,report.date);
  // A closed day's aggregate can reconcile despite omitted old voided rows.
  // Require the server's exact historical movement count before exposing it.
  if(report.status==='closed'&&!natural(report.cashMovementCount)||natural(report.cashMovementCount)&&rows.length!==report.cashMovementCount)return null;
  if(new Set(rows.map(row=>row.id)).size!==rows.length||rows.some(row=>typeof row.id!=='string'||!Object.hasOwn(cashMovementKinds,row.kind)||!natural(row.amount)||!natural(row.at)))return null;
  const totals=totalCashMovements(rows);
  if(movementFields.some(([key])=>totals[key]!==report[key]))return null;
  return rows.slice().sort((a,b)=>b.at-a.at||a.id.localeCompare(b.id));
}

export function scopedTodayReceipts(state,report){
  if(!report||report.sales===null||report.tickets===null)return null;
  const rows=state.tickets.filter(row=>row.status==='paid'||row.status==='departed');
  if(rows.length!==report.tickets||new Set(rows.map(row=>row.id)).size!==rows.length||rows.some(row=>typeof row.id!=='string'||!natural(row.settlement?.total)||!natural(row.number)))return null;
  let sum=0;for(const row of rows){sum+=row.settlement.total;if(!natural(sum))return null;}
  if(sum!==report.sales)return null;
  return rows.slice().sort((a,b)=>(b.settledAt??0)-(a.settledAt??0)||b.number-a.number);
}

export function scopedTodayReportCsv(report,storeName,revision,role='admin'){
  if(!report||!natural(revision))throw new Error('営業日の集計を確認してください。');
  const columns=role==='staff'?salesFields:fields;
  return encodeCsv([['営業日','店舗名','営業状態','保存版（取得時点）',...columns.map(([,label])=>label)],
    [report.date,storeName,report.status==='open'?'営業中（取得時点）':'締め済み',revision,...columns.map(([key])=>report[key])]]);
}

export function scopedTodayCashCsv(rows,report,storeName,revision){
  if(!Array.isArray(rows)||!report||!natural(revision)||rows.some(row=>row.date!==report.date)||!scopedTodayCashRows({cashMovements:rows},report))throw new Error('入出金明細を確認してください。');
  return encodeCsv([['営業日','店舗名','保存版（取得時点）','区分','理由区分','金額','状態','理由','相手先','担当','取消理由'],
    ...rows.map(row=>[row.date,storeName,revision,cashMovementKinds[row.kind],cashMovementCategoryLabel(row),row.amount,row.voidedAt==null?'計上済み':'取消済み',row.reason??'',row.destination??'',row.actor?.label??'',row.voidReason??''])]);
}

function values(columns,report,{escape,yen}){
  return `<dl class="lr-money-list">${columns.map(([key,label])=>`<div><dt>${escape(label)}</dt><dd>${report[key]===null?'—':countFields.has(key)?escape(report[key]):yen(report[key])}</dd></div>`).join('')}</dl>`;
}
function panel(title,body){return `<section class="lr-panel"><div class="lr-panel-head"><h2>${title}</h2></div>${body}</section>`;}
function table(headers,rows,{escape}){return `<table class="np-history-table"><thead><tr>${headers.map(label=>`<th scope="col">${escape(label)}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map((cell,i)=>`<td data-label="${escape(headers[i])}">${cell}</td>`).join('')}</tr>`).join('')}</tbody></table>`;}
const clock=new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const time=value=>natural(value)&&Number.isFinite(new Date(value).getTime())?clock.format(value):'—';

export function renderScopedTodayReport(page,state,scope,revision,api){
  const {escape,yen,button,canEditCash=()=>false}=api,report=scope.todayReport;
  if(!report)return '<p class="notice">この営業日の集計を確認できません。</p>';
  const staff=scope.role==='staff',cashRows=page==='cash'&&!staff?scopedTodayCashRows(state,report):null,receipts=page==='reports'?scopedTodayReceipts(state,report):null;
  const paging=rows=>{const size=30,count=rows?.length??0,max=Math.max(0,Math.ceil(count/size)-1),index=Math.max(0,Math.min(max,api.listPage??0));return {rows:rows?.slice(index*size,(index+1)*size)??[],control:max?`<div class="actions"><span>${index+1} / ${max+1}ページ・${count}件</span>${index?button('前の30件','scope-report-prev',{tone:'quiet',id:index-1}):''}${index<max?button('次の30件','scope-report-next',{tone:'quiet',id:index+1}):''}</div>`:''};};
  const cashPage=paging(cashRows),receiptPage=paging(receipts);
  const today=`<section class="lr-panel"><div class="lr-panel-head"><h2>最新営業日のみ</h2><strong>${escape(report.date)}</strong></div><p class="form-copy">${report.status==='open'?'営業中・取得時点の確定額':'締め済み・保存された集計額'} ／ 保存版 ${escape(revision)}。他の営業日との合算は行いません。「—」は未記録・取得不可のため、0円とはみなしません。</p><div class="actions">${page==='reports'?button('本営業日サマリーCSV','scope-today-csv',{glyph:'download',tone:'primary'}):button('本営業日入出金CSV','scope-cash-csv',{glyph:'download',disabled:!cashRows?.length})}${button('締め済み期間集計','archive-open-period',{glyph:'calendar'})}${page==='cash'&&report.status==='open'?button('入出金を記録','record-cash',{glyph:'plus',tone:'primary'}):''}</div></section>`;
  const register=panel('本営業日のレジ残高',values(registerFields,report,api)+'<p class="form-hint">理論残高は保存時の全現金増減を含む値です。現金受取・入出金の内訳だけから再計算しません。</p>');
  const cash=panel('本営業日の入出金',values(movementFields,report,api));
  if(page==='cash'){
    const history=cashRows===null?'<p class="notice">保存済み金額・件数と照合できる明細が不足しているため、明細は表示・出力しません。</p>':cashRows.length?table(['時刻','区分','金額','記録','理由','操作'],cashPage.rows.map(row=>[escape(time(row.at)),`${escape(cashMovementKinds[row.kind])} ／ ${escape(cashMovementCategoryLabel(row))}`,yen(row.amount),row.voidedAt==null?'計上済み':`取消済み ${escape(time(row.voidedAt))}`,`${escape(row.reason??'')}${row.destination?`<br>${escape(row.destination)}`:''}${row.actor?.label?`<br>担当 ${escape(row.actor.label)}`:''}${row.voidReason?`<br>取消理由 ${escape(row.voidReason)}`:''}`,canEditCash(row)?button('訂正','edit-cash-movement',{id:row.id,tone:'quiet'})+button('取消','void-cash-movement',{id:row.id,tone:'quiet'}):'—']),api)+cashPage.control:'<p class="notice">この営業日の入出金記録はありません。</p>';
    return `<div class="lr-view">${today}<div class="lr-split">${register}${cash}</div>${panel('本営業日の入出金明細',history)}</div>`;
  }
  const history=receipts===null?(scope.omittedFields?.includes('tickets.completed-history')?'<p class="form-hint">退店済み伝票は独立台帳に保存されています。売上と決済別の集計はすべて反映されています。</p>'+(scope.role==='admin'?button('本日完了伝票の明細','archive-open-completed',{tone:'primary'}):''):'<p class="notice">保存済み件数・確定額と照合できる伝票が不足しているため、明細は表示しません。</p>'):receipts.length?table(['伝票番号','会計時刻','税込金額'],receiptPage.rows.map(row=>[api.button(`No. ${escape(row.number)}`,'scope-today-receipt',{id:row.id,tone:'quiet'})||`No. ${escape(row.number)}`,escape(time(row.settledAt)),yen(row.settlement.total)]),api)+receiptPage.control:'<p class="notice">会計済みの伝票はありません。</p>';
  const cancelled=scope.role==='admin'?(state.cancelledSettlements??[]).filter(row=>row.date===report.date):[];
  const voided=scope.role==='admin'?state.tickets.filter(row=>row.status==='void'):[];
  const cancellations=[...cancelled.map(row=>({key:row.id,number:row.ticketNumber,at:row.at,reason:row.reason,label:row.mode==='actualRefund'?'実返金':'帳簿訂正',action:button('取消の内容を確認','cancelled-receipt',{id:row.id,tone:'quiet'})})),
    ...voided.map(row=>({key:row.id,number:row.number,at:row.departedAt??row.createdAt,reason:'未会計伝票の取消',label:'未会計取消',action:report.status==='open'?button('伝票を再オープン','reopen-ticket',{id:row.id,tone:'quiet'}):''}))];
  const cancelledMax=Math.max(0,Math.ceil(cancellations.length/30)-1),cancelledIndex=Math.max(0,Math.min(cancelledMax,api.cancelledPage??0));
  const cancelledPanel=scope.role==='admin'?panel('本営業日の取消・返金済み伝票',cancellations.length?table(['伝票番号','時刻','区分','理由','操作'],cancellations.slice(cancelledIndex*30,(cancelledIndex+1)*30).map(row=>[escape(row.number),escape(time(row.at)),escape(row.label),escape(row.reason),row.action||'—']),api)+(cancelledMax?`<div class="actions"><span>${cancelledIndex+1} / ${cancelledMax+1}ページ</span>${cancelledIndex?button('前の取消30件','scope-cancelled-page',{id:cancelledIndex-1}):''}${cancelledIndex<cancelledMax?button('次の取消30件','scope-cancelled-page',{id:cancelledIndex+1}):''}</div>`:''):'<p class="notice">本営業日の取消記録はありません。</p>'):'';
  const overview = renderReportOverview(report,{...api,canViewCash:!staff});
  return `${overview}${api.reportContext ?? ''}${renderReportOptions(today+(api.reportExtras ?? ''),{...api,scoped:true})}
  <div class="lr-view">${staff?'':`<div class="lr-split">${panel('決済方法別の受取額',values(receiptFields,report,api)+'<p class="form-hint">保存された受取額（前受金を含む）です。返金後売上とは別の金額です。</p>')}${register}</div>${cash}`}${panel('本営業日の会計履歴',history)}${cancelledPanel}</div>`;
}

// Quantities and reorder thresholds are live master values. The scoped view
// deliberately omits lifetime purchase/cost aggregates and past movement rows.
export function renderScopedInventory(state,scope,revision,api){
  const {escape,button,yen,query='',lowOnly=false}=api;
  const format=new Intl.NumberFormat('ja-JP',{maximumFractionDigits:6});
  const search=query.trim().toLocaleLowerCase('ja-JP');
  const items=(state.stock??[]).filter(row=>!row.hidden&&typeof row.name==='string'&&(!search||[row.name,row.category,row.barcode].some(text=>typeof text==='string'&&text.toLocaleLowerCase('ja-JP').includes(search)))&&(!lowOnly||Number.isFinite(row.quantity)&&Number.isFinite(row.minimum)&&row.quantity<=row.minimum));
  const index=Math.max(0,Math.min(Math.max(0,Math.ceil(items.length/30)-1),api.listPage??0)),rows=items.slice(index*30,(index+1)*30);
  const money=value=>Number.isFinite(value)&&value>=0?yen(value):'—';
  const qty=value=>Number.isFinite(value)?escape(format.format(value)):'—';
  const cost=scope.role!=='staff';
  const intro=`<section class="lr-panel"><div class="lr-panel-head"><h2>現在の在庫残高</h2></div><p class="form-copy">保存版 ${escape(revision)} の在庫・下限値です。仕入れ累計、過去の入出庫履歴、品目設定はこの画面で集計しません。</p><div class="form-grid"><label class="field"><span>品目で絞り込み</span><input type="search" name="stockSearch" value="${escape(query)}"></label><label class="inline-check"><input type="checkbox" name="stockLowOnly"${lowOnly?' checked':''}>下限に達した品目のみ</label></div></section>`;
  const headers=['品目','現在庫','在庫下限',...(cost?['平均単価']:[]),'操作'];
  const body=rows.length?table(headers,rows.map(row=>[escape(row.name),`${qty(row.quantity)} ${escape(row.unit??'')}`,`${qty(row.minimum)} ${escape(row.unit??'')}`,...(cost?[money(row.unitCost)]:[]),button('入出庫','stock-adjust',{id:row.id,tone:'quiet'})||'—']),api):'<p class="notice">条件に一致する品目がありません。</p>';
  return `<div class="lr-view">${intro}${panel('在庫品目',body+`<p class="form-hint">${items.length}件</p><div class="actions">${index?button('前の30件','scope-report-prev',{tone:'quiet',id:index-1}):''}${(index+1)*30<items.length?button('次の30件','scope-report-next',{tone:'quiet',id:index+1}):''}</div>`)}</div>`;
}
