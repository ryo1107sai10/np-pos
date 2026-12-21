import {cashMovementKinds} from './cash-ledger.mjs';
import {filterCashLedger} from './cash-report.mjs';

export const cashListLimit=12;

export function cashDisclosure(key,label,body,{icon,openOptions},note=''){
  return body?`<details class="np-cash-options" data-work-options="${key}"${openOptions?.has(key)?' open':''}>
    <summary>${label}${note?`<span>${note}</span>`:''}${icon?.('chevron-down',15)??''}</summary>
    <div class="np-cash-options-body">${body}</div></details>`:'';
}

export function renderCashLedger(entries,{escape,icon,yen,button,openOptions,archived=false,canEditCash,limit=cashListLimit}){
  const controls=({item})=>{
    if(!canEditCash?.(item))return '';
    const actions=button('訂正',archived?'archive-cash-edit':'edit-cash-movement',{id:item.id,tone:'secondary'})
      +button('取消',archived?'archive-cash-void':'void-cash-movement',{id:item.id,tone:'danger'});
    return cashDisclosure('cash-row-'+escape(item.id),'その他',`<div class="np-cash-actions">${actions}</div>`,{icon,openOptions});
  };
  const rows=entries.slice(0,limit).map(row=>{
    const {date,item,typeLabel,categoryLabel,signedAmount,voided,timestamp}=row;
    const amount=(signedAmount<0?'−':'+')+yen(Math.abs(signedAmount));
    return `<li class="np-cash-row" data-cash-row="${escape(item.id)}">
      <header><div class="np-cash-row-meta"><span>${escape(typeLabel)} · ${escape(categoryLabel)}</span>
        <span>${escape(date)}${timestamp?' '+escape(timestamp.slice(11,16)):''}</span></div>
        <strong class="${item.kind==='deposit'&&!voided?'np-cash-positive':''}">${amount}</strong></header>
      ${item.reason?`<p class="np-cash-reason">${escape(item.reason)}</p>`:''}
      ${item.destination||item.actor?.label?`<p class="np-cash-secondary">${[item.destination,item.actor?.label].filter(Boolean).map(escape).join(' · ')}</p>`:''}
      ${voided?`<p class="np-cash-cancelled">取消済み ／ ${escape(item.voidReason??'')}</p>`:''}
      ${item.stockPurchaseId?'<p class="np-cash-secondary">在庫の入庫と同時に記録</p>':''}
      ${item.settlementRefundId?'<p class="np-cash-secondary">会計の実返金と連動</p>':''}
      ${controls(row)}</li>`;
  }).join('');
  return rows?`<ul class="np-cash-rows">${rows}</ul>`:'';
}

export function renderCashFilters(filters,{escape,icon},prefix='cash'){
  const {query='',kind=''}=filters??{};
  return `<div class="np-cash-filters">
    <label class="field np-cash-search"><span class="sr-only">理由や区分で検索</span>${icon?.('search',16)??''}
      <input type="search" name="${prefix}Search" maxlength="100" autocomplete="off" value="${escape(query)}" placeholder="理由・区分"></label>
    <label class="field np-cash-kind"><span class="sr-only">入出金の区分</span><select name="${prefix}FilterKind">
      <option value="">すべての区分</option>${Object.entries(cashMovementKinds).map(([id,label])=>`<option value="${id}"${id===kind?' selected':''}>${label}</option>`).join('')}</select></label>
  </div>`;
}

export function renderCashWorkspace({today,ledger,periodLabel,periodControls,extras,selectedDetails,scoped=false},api){
  const {escape,icon,yen,button,canRecordCash,openOptions,cashFilters={},cashLimit=cashListLimit}=api;
  const {date,cashIn,cashOut,expenses,expectedCash,actualCash,discrepancy,status}=today;
  const amount=value=>Number.isFinite(value)?yen(value):'—';
  const payouts=Number.isFinite(cashOut)&&Number.isFinite(expenses)?cashOut-expenses:null;
  const ready=status==='open'&&canRecordCash!==false;
  const launch=ready?Object.entries(cashMovementKinds).map(([id,label])=>
    button(label+'を記録','record-cash',{glyph:id==='deposit'?'plus':id==='withdrawal'?'minus':'cash',tone:id==='expense'?'primary':'secondary',data:`data-cash-kind="${id}"`})).join(''):'';
  const matches=ledger===null?null:filterCashLedger(ledger,cashFilters);
  const list=matches?.length?renderCashLedger(matches,{...api,limit:cashLimit}):`<p class="np-cash-empty" role="status">${matches===null
    ?'保存済みの金額・件数と照合できる明細が不足しています。'
    :cashFilters.query?.trim()||cashFilters.kind?'条件に一致する記録はありません。':'この期間の入出金の記録はありません。'}</p>`;
  return `<div class="lr-view np-cash-workspace">
    <section class="np-cash-overview" aria-label="今日の入出金"><header><h2>今日の入出金</h2>
      <span>${escape(date)} · ${status==='open'?'営業中':actualCash!=null?'締め済み':'営業時間外'}</span></header>
      <dl class="np-cash-totals"><div class="np-cash-balance"><dt>レジの理論残高</dt><dd>${amount(expectedCash)}</dd></div>
        <div><dt>入金</dt><dd>${amount(cashIn)}</dd></div><div><dt>出金</dt><dd>${amount(payouts)}</dd></div><div><dt>経費</dt><dd>${amount(expenses)}</dd></div></dl>
      ${actualCash!=null||discrepancy!=null?`<p class="np-cash-secondary">実残高 ${amount(actualCash)} · 差額 ${amount(discrepancy)}</p>`:''}
      ${launch?`<div class="np-cash-launch">${launch}</div>`:''}
    </section>
    <section class="np-cash-history" aria-label="入出金履歴"><header><h2>入出金履歴</h2><span aria-live="polite">${matches===null?'':matches.length+'件'}</span></header>
      ${renderCashFilters(cashFilters,api)}
      ${periodControls?cashDisclosure('cash-period','日付・期間',periodControls,{icon,openOptions},periodLabel)
        :`<p class="np-cash-secondary">${scoped?'最新営業日のみ · ':''}${periodLabel}</p>`}
      ${list}
      ${matches?.length>cashLimit?button('さらに表示','cash-more',{tone:'secondary'}):''}
    </section>
    ${cashDisclosure('cash-tools','集計・出力・その他',extras,{icon,openOptions})}
    ${cashDisclosure('cash-breakdown','レジ残高・集計の詳細',selectedDetails,{icon,openOptions})}
  </div>`;
}
