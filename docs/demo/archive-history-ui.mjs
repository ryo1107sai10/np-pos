const statuses={paid:'会計済み',departed:'退店済み',void:'伝票取消',cancelled:'会計取消（履歴）'};
const clock=new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const tenderLabels={cash:'現金',card:'カード',qr:'QR決済'};
const sections={lines:'注文明細',payments:'支払内訳',deposits:'前受金'};
const fields=['lines','payments','deposits'];

// The demo uses the same day→record→child page shape and a frozen history
// snapshot. Only the rendered financial fields below are shown to the operator.
export function demoClosedLedgerPage(state,{date,kind='day',record,after=null,revision=0,limit=30}){
  if(revision!==0||!Number.isInteger(limit)||limit<1||limit>30)throw new Error('履歴の表示位置を確認してください。');
  const days=(state?.closedDays??[]).filter(day=>day?.date===date);
  if(days.length!==1)throw new Error('締め済み営業日の元記録を確認してください。');
  const day=days[0],visits=day.ticketSnapshots??[],cancellations=(state.cancelledSettlements??[]).filter(row=>row.date===date);
  if(!Array.isArray(visits)||[...visits,...cancellations.map(row=>row.receipt)].some(ticket=>!ticket?.id))throw new Error('元の伝票明細が不足しています。');
  const common={source:'demo',date,kind,revision:0};
  if(kind==='day'){const header={...day};delete header.ticketSnapshots;return {...common,day:header,ticketSnapshotsPresent:Array.isArray(day.ticketSnapshots),visitCount:visits.length,cancellationCount:cancellations.length};}
  const inputs=[...visits.map(ticket=>({ticket,kind:'visit',recordId:ticket.id})),...cancellations.map(cancellation=>({ticket:cancellation.receipt,kind:'cancellation',recordId:cancellation.id,cancellation}))];
  let rows;
  if(kind==='tickets')rows=inputs.map((entry,ordinal)=>{
    const {ticket,recordId}=entry,header={...ticket};
    for(const field of fields)delete header[field];
    return {ordinal,kind:entry.kind,recordId,ticketId:ticket.id,number:ticket.number,status:ticket.status,totalYen:ticket.settlement?.total??null,
      arrays:Object.fromEntries(fields.map(field=>[field,Array.isArray(ticket[field])])),counts:Object.fromEntries(fields.map(field=>[field,ticket[field]?.length??0])),ticket:header};
  });
  else{
    const selected=inputs[record];if(!selected||!fields.includes(kind))throw new Error('締め済み伝票が見つかりません。');
    rows=(selected.ticket[kind]??[]).map((value,ordinal)=>kind==='lines'?{ordinal,lineId:value.id,quantity:value.quantity,unitPriceYen:value.price,totalYen:value.total,cancelledAt:value.cancelledAt,line:value}
      :{ordinal,tenderId:value.id??null,method:value.method,amountYen:value.amount,cardFeeYen:value.cardFee??null,tender:value});
  }
  const page=rows.filter(row=>after===null||row.ordinal>after).slice(0,limit+1),records=page.slice(0,limit);
  return {...common,records,nextAfter:page.length>limit?records.at(-1).ordinal:null};
}

function renderLedger(modal,{escape,yen,button}){
  const ledger=modal.ledger,result=ledger.result,header=ledger.header,selected=ledger.selected;
  const money=value=>value==null?'—':yen(value),count=value=>value==null?'—':escape(value);
  const table=(headers,rows)=>`<table class="np-history-table"><thead><tr>${headers.map(label=>`<th scope="col">${label}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map((value,index)=>`<td data-label="${headers[index]}">${value}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  const intro=`<p class="form-copy">締め済み伝票の詳細　<strong>${escape(ledger.date)}</strong>。会計番号・商品・表示対象の決済だけを確認できます。</p>`;
  if(modal.loading)return intro+'<p class="notice" role="status">取得しています…</p>';
  const failed=modal.failed?`<p class="notice" role="alert">${escape(modal.failed)}</p>`:'';
  const source=result?.source==='indexed'?'サーバー明細分割取得':result?.source==='canonical-fallback'?'元の営業データから参照':result?.source==='demo'?'デモデータから表示（取得時点）':'';
  const info=source?`<p class="form-hint" role="status">${source}</p>`:'';
  const more=result?.nextAfter==null?'':button('次の30件','archive-ledger-more',{tone:'primary'});
  const back=button('伝票概要へ','archive-ledger-back',{tone:'quiet'});
  const reload=modal.failed?button('履歴を再取得','archive-ledger-reload',{tone:'primary'}):'';
  if(ledger.kind==='tickets'){
    const rows=(result?.records??[]).map(record=>[count(record.number),escape(record.kind==='cancellation'?statuses.cancelled:statuses[record.status]??'不明'),money(record.totalYen),button('明細を確認','archive-ledger-detail',{id:record.ordinal,tone:'quiet'})]);
    return `${intro}${info}${failed}${header&&!header.ticketSnapshotsPresent?'<p class="notice">旧日報には元伝票配列がありません。</p>':''}${rows.length?table(['伝票番号','状態','確定金額','詳細'],rows):modal.failed?'':'<p class="notice">取得できる伝票明細はありません。</p>'}
      <div class="actions">${back}${reload}${more}</div>`;
  }
  const tabs=Object.entries(sections).map(([kind,label])=>button(label,'archive-ledger-section',{id:kind,tone:ledger.kind===kind?'primary':'quiet'})).join('');
  const rows=ledger.kind==='lines'?(result?.records??[]).map(row=>[escape(typeof row.line?.name==='string'?row.line.name:'商品'),count(row.quantity),money(row.unitPriceYen),money(row.totalYen),row.cancelledAt==null?'有効':'取消'])
    :(result?.records??[]).filter(row=>Object.hasOwn(tenderLabels,row.method)).map(row=>[tenderLabels[row.method],money(row.amountYen),money(row.cardFeeYen)]);
  const detail=rows.length?table(ledger.kind==='lines'?['商品','数量','単価','金額','状態']:['決済方法','金額','決済加算'],rows):modal.failed?'':'<p class="notice">表示できる明細はありません。</p>';
  return `${intro}${info}${failed}<p><strong>伝票 No. ${count(selected?.number)}　${escape(sections[ledger.kind]??'明細')}</strong></p><div class="actions">${tabs}</div>${detail}
    <div class="actions">${button('詳細伝票一覧へ','archive-ledger-list',{tone:'quiet'})}${back}${reload}${more}</div>`;
}

export function demoArchiveCapacity(state){
  const closedDays=state?.closedDays??[];
  return {demo:true,closedDays:closedDays.length,historyBytes:new TextEncoder().encode(JSON.stringify(closedDays)).byteLength,
    aggregateBytes:new TextEncoder().encode(JSON.stringify(state)).byteLength,reason:'demo-estimate'};
}
function renderCapacity(modal,{escape,button}){
  const capacity=modal.capacity;
  const size=value=>Number.isSafeInteger(value)&&value>=0?`${(value/1048576).toFixed(2)} MiB`:'—';
  const reasons={'already-normalized':'正規化台帳を締め済み履歴の保存元として使用しています。','owner-required':'保存方式の変更は店舗作成者に限定されます。','no-history':'締め済み営業日がありません。','store-open':'営業を閉店してから適合検査を実行してください。','unsupported':'分割保存に適合しない旧履歴または容量超過があります。元データは保持されています。','eligible':'分割保存に必要な形式の検査に合格しました。実際の切替はバックアップと隔離検証後に管理者が実施します。','demo-estimate':'これは端末内のデモデータの概算です。実際のクラウド保存方式の適合検査・切替は行いません。'};
  return `<div class="panel" style="margin-top:12px"><h3>締め済み履歴の保存方式</h3><p class="form-hint">履歴の重複保存を分離できるかを確認します。データは変更しません。</p><div class="actions">${button('保存方式の事前確認','archive-storage-check',{tone:'quiet'})}</div>${modal.capacityError?`<p class="notice" role="alert">${escape(modal.capacityError)}</p>`:''}${capacity?`<p role="status">締め済み営業日 ${escape(capacity.closedDays)}日 ／ 履歴 ${size(capacity.historyBytes)} ／ 全データ ${size(capacity.aggregateBytes)}</p><p class="form-hint">${escape(reasons[capacity.reason]??'最新の保存状態を確認してください。')}</p><p class="form-hint">全状態の取得には引き続き容量制限があります。データの削除は不要です。</p>`:''}</div>`;
}

export function renderArchiveHistory(modal,{escape,yen,button}){
  if(modal.ledger)return renderLedger(modal,{escape,yen,button});
  const result=modal.result;
  const money=value=>value==null?'—':yen(value);
  const count=value=>value==null?'—':escape(value);
  const table=(headers,rows)=>`<table class="np-history-table"><thead><tr>${headers.map(label=>`<th scope="col">${label}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map((value,index)=>`<td data-label="${headers[index]}">${value}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  const failed=modal.failed?`<p class="notice" role="alert">${escape(modal.failed)}</p>`:'';
  const busy=modal.loading===true;
  const intro='<p class="form-copy">締め済み営業日と伝票の金額概要を30件ずつ確認できます。個人情報・注文詳細・支払内訳は含まれません。正式な帳票は従来の伝票履歴と日報で確認してください。</p>';
  const source=result?.source==='indexed'?'サーバー分割取得':result?.source==='canonical-fallback'?'分割索引の準備前（全状態から参照）':result?.source==='demo'?'デモデータから表示（取得時点）':'';
  const info=source?`<p class="form-hint" role="status">${source}</p>`:'';
  if(busy)return `${intro}<p class="notice" role="status">取得しています…</p>`;
  if(result?.day){
    const day=result.day;
    const rows=result.tickets.map(ticket=>[count(ticket.number),ticket.at==null||!Number.isFinite(new Date(ticket.at).getTime())?'—':escape(clock.format(ticket.at)),
      escape(statuses[ticket.status]??'不明'),count(ticket.guests),money(ticket.total)]);
    return `${intro}${info}${failed}<p><strong>${escape(day.date)}</strong> 確定売上 ${money(day.sales)}（${count(day.ticketCount)}組）</p>
      ${day.detailsComplete?'':'<p class="notice">旧履歴に伝票明細の不足があります。金額不明の伝票は「—」で表示します。</p>'}
      <p class="form-hint">会計取消行は履歴のため、確定売上には加算しません。</p>
      ${rows.length?table(['伝票番号','時刻','状態','人数','税込金額'],rows):'<p class="notice">取得できる伝票概要はありません。</p>'}
      <div class="actions">${button('営業日の一覧へ','archive-back',{tone:'quiet'})}${button('会計・注文明細を確認','archive-ledger-open',{tone:'primary'})}${result.nextAfter==null?'':button('次の30件','archive-more',{tone:'primary'})}</div>`;
  }
  const rows=(result?.days??[]).map(day=>[button(escape(day.date),'archive-day',{id:day.date,tone:'quiet'}),count(day.ticketCount),count(day.guests),day.detailsComplete?'明細あり':'明細不足',money(day.sales)]);
  return `${intro}<div class="form-grid"><label class="field"><span>開始営業日（任意）</span><input type="date" name="archiveStart" value="${escape(modal.start??'')}"></label><label class="field"><span>終了営業日（任意）</span><input type="date" name="archiveEnd" value="${escape(modal.end??'')}"></label></div>
    <div class="actions">${button('絞り込み・再取得','archive-search',{tone:'primary'})}</div>${info}${failed}
    ${result?.unindexedDays?`<p class="notice">旧履歴 ${count(result.unindexedDays)}件は日付が不明・重複のため概要取得の対象外です。元データは削除していません。</p>`:''}
    ${rows.length?table(['営業日','組数','人数','詳細','税込売上'],rows):modal.failed?'':'<p class="notice">条件に一致する締め済み営業日はありません。営業が締め済みであることを確認してください。</p>'}
    <div class="actions">${result?.nextBefore==null?'':button('次の30件','archive-more',{tone:'primary'})}</div>${renderCapacity(modal,{escape,button})}`;
}
