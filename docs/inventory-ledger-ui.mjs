import {isReportDate} from './report-period.mjs';
const labels={order:'注文出庫',return:'戻し入れ',adjust:'在庫調整',purchase:'仕入れ・入庫',loss:'廃棄・破損（ロス）',usage:'店舗消費',stocktake:'棚卸',purchaseCancellation:'入庫取消'};
const decimal=new Intl.NumberFormat('ja-JP',{maximumFractionDigits:6});
const time=new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export function validInventoryHistoryFilters({stockId,start,end}){return (stockId==null||typeof stockId==='string')&&(!start||isReportDate(start))&&(!end||isReportDate(end))&&(!start||!end||start<=end);}
export function localInventoryPage(movements,filters={},source='demo',revision=0){
 if(!validInventoryHistoryFilters(filters))throw new Error('開始営業日と終了営業日を確認してください。');
 const {stockId,start,end,before=null,limit=30}=filters,records=[];
 for(let index=0;index<movements.length;index++){
  const movement=movements[index],ordinal=movements.length-1-index;
  if(before!=null&&ordinal>=before||stockId&&movement.stockId!==stockId||start&&(!isReportDate(movement.date)||movement.date<start)||end&&(!isReportDate(movement.date)||movement.date>end))continue;
  records.push({ordinal,movement});if(records.length>limit)break;
 }
 const page=records.slice(0,limit);return {source,revision,records:page,nextBefore:records.length>limit?page.at(-1).ordinal:null,movementCount:movements.length};
}
function table(headers,rows){return `<table class="np-history-table"><thead><tr>${headers.map(header=>`<th scope="col">${header}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map((cell,i)=>`<td data-label="${headers[i]}">${cell}</td>`).join('')}</tr>`).join('')}</tbody></table>`;}
export function renderInventoryLedger(model,{escape,button}){
 const f=model.filters??{},result=model.result,selected=f.stockId??'',qty=value=>Number.isFinite(value)?(Number(value.toFixed(6))===value?decimal.format(value):String(value)):'—',money=value=>Number.isFinite(value)?`¥${qty(value)}`:'—';
 const sourceLabel=result?.source==='indexed'?'サーバーの在庫台帳から分割取得':result?.source==='canonical-fallback'?'分割台帳未準備：現在読み込んでいる元データから参照':result?.source==='demo'?'デモデータの取得時点':'';
 const fields=`<p class="form-copy">品目・営業日を指定して、入出庫の元の数量、原価、評価額の増減を30件ずつ確認します。古い記録で営業日が保存されていない場合、日付指定時には表示されません。${model.historyReadOnly?'全体取得ができない状態では品目一覧を省略し、営業日で絞り込めます。':''}</p><div class="form-grid"><label class="field"><span>品目</span><select name="inventoryLedgerStock"><option value="">すべて</option>${(model.stockOptions??[]).map(row=>`<option value="${escape(row.id)}"${selected===row.id?' selected':''}>${escape(row.name??row.id)}${row.archived?'（非表示・削除済み）':''}</option>`).join('')}</select></label><label class="field"><span>開始営業日（任意）</span><input name="inventoryLedgerStart" type="date" value="${escape(f.start??'')}"></label><label class="field"><span>終了営業日（任意）</span><input name="inventoryLedgerEnd" type="date" value="${escape(f.end??'')}"></label></div><div class="actions">${button('絞り込み・再取得','stock-ledger-search',{tone:'primary',disabled:model.loading})}</div>`;
 if(model.loading)return fields+'<p class="notice" role="status">在庫履歴を取得しています…</p>';
 if(model.failed)return fields+`<p class="notice" role="alert">${escape(model.failed)}</p>`;
 const rows=(result?.records??[]).map(({movement:m})=>[`${escape(isReportDate(m.date)?m.date:'営業日不明')}<br><small>${escape(Number.isFinite(m.at)&&Number.isFinite(new Date(m.at).getTime())?time.format(m.at):'—')}${m.actorLabel?' ／ '+escape(m.actorLabel):''}</small>`,escape(m.stockName??m.stockId),`${escape(labels[m.kind]??'入出庫')}${m.reason?`<br><small>${escape(m.reason)}</small>`:''}`,`${escape(qty(m.quantity))} ${escape(m.unit??'')}`,escape(money(m.unitCost)),escape(money(m.valueChange)),`${m.reversesId?'入庫取消：'+escape(m.reversesId):m.ticketId?'伝票 '+escape(m.ticketId):'—'}`]);
 return fields+(sourceLabel?`<p class="form-hint" role="status">${sourceLabel}</p>`:'')+(rows.length?table(['営業日・時刻','品目','区分・理由','増減数量','単位原価','評価額増減','元記録'],rows):'<p class="notice">該当する入出庫履歴はありません。</p>')+`<div class="actions">${model.before!=null?button('最新のページへ','stock-ledger-first',{tone:'quiet'}):''}${result?.nextBefore!=null?button('次の30件','stock-ledger-more',{tone:'secondary'}):''}</div>`;
}
