import {renderCloseEvidence} from './close-evidence-ui.mjs';
import { getCashMovement } from './cash-ledger.mjs';
import { cashAccounts, vaultBalance } from './cash-accounts.mjs';
import { filterCashLedger, getCashReport } from './cash-report.mjs';
import { cashDisclosure, renderCashWorkspace } from './cash-workspace.mjs';
import { cashDenominations } from './register-cash.mjs';
import { registerAmount, registerStatus, renderRegisterBalances, renderRegisterEntry } from './register-workspace.mjs';
import { businessDate, getTicketTableLabels } from './engine.mjs';
import { getCommissionReport } from './commission-report.mjs';
import { operationBusinessDate, registerCutoff } from './register-config.mjs';
import { getInventoryCostSummary, purchaseCancellationBlocker } from './inventory-operations.mjs';
import { getReportDay, getReportPeriod } from './report-period.mjs';
import { renderInventory, stockNumber, stockValuation } from './inventory-view.mjs';

const formatDay = new Intl.DateTimeFormat('ja-JP', {
  month: 'short', day: 'numeric', weekday: 'short', timeZone: 'Asia/Tokyo',
});
const formatTime = new Intl.DateTimeFormat('ja-JP', {
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Tokyo',
});
const movementTime = new Intl.DateTimeFormat('ja-JP', {
  month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Tokyo',
});
const number = new Intl.NumberFormat('ja-JP', {maximumFractionDigits: 3});
const commissionQuantity = new Intl.NumberFormat('ja-JP', {maximumFractionDigits: 4});
const asNumber = (value) => Number(value) || 0;
const byId = (items) => new Map(items.map((item) => [item.id, item]));
const total = (items, field) => items.reduce((sum, item) => sum + asNumber(item[field]), 0);
const cashMethods = [ ['cash', '現金'], ['card', 'カード'], ['qr', 'QR決済'] ];

function dateLabel(value) {
  if (!value) return '—';
  const date = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T00:00:00+09:00`) : new Date(value);
  return Number.isNaN(date.valueOf()) ? '—' : formatDay.format(date);
}

function timeLabel(value) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? '—' : formatTime.format(date);
}

function signedQuantity(value) {
  const quantity = asNumber(value);
  return `${quantity > 0 ? '+' : quantity < 0 ? '−' : ''}${stockNumber.format(Math.abs(quantity))}`;
}

function stat({icon}, glyph, label, value, tone = '') {
  return `<article class="lr-stat${tone ? ' lr-stat-' + tone : ''}"><span class="lr-stat-icon" aria-hidden="true">${icon(glyph, 18)}</span>
    <span class="lr-stat-label">${label}</span><strong>${value}</strong></article>`;
}

function panel(label, body, control = '') {
  return `<section class="lr-panel"><div class="lr-panel-head"><h2>${label}</h2>${control}</div>${body}</section>`;
}

function panelCount(count, suffix) {
  return `<span class="lr-count">${number.format(count)}${suffix}</span>`;
}

function empty({icon, escape}, glyph, label, detail = '') {
  const esc = typeof escape === 'function' ? escape : (value = '') => String(value ?? '');
  return `<div class="lr-empty"><span aria-hidden="true">${icon(glyph, 23)}</span><strong>${esc(label)}</strong>${detail ? `<p>${esc(detail)}</p>` : ''}</div>`;
}

function table({escape}, headers, rows, variant = '') {
  return `<div class="lr-scroll"><table class="lr-table${variant ? ' ' + variant : ''}"><thead><tr>${headers.map((heading) =>
    `<th scope="col">${escape(heading)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
}

function ticketLink(ticket, {escape, icon}) {
  if (!ticket) return '—';
  return `<button class="lr-link" type="button" data-action="open-ticket" data-id="${escape(ticket.id)}">${escape(ticket.number || ticket.id)}${icon('chevron-right', 14)}</button>`;
}

function dayPicker(state, date, {escape, icon}) {
  const past = state.closedDays.filter((entry) => entry.date !== state.day.date);
  return `<div class="lr-day-picker"><label for="report-day">${icon('calendar', 17)}営業日</label>
    <select id="report-day" data-report-date>
      <option value=""${date === state.day.date ? ' selected' : ''}>${escape(state.day.date)}（最新）</option>
      ${past.map((entry) => `<option value="${escape(entry.date)}"${date === entry.date ? ' selected' : ''}>${escape(entry.date)}</option>`).join('')}
    </select></div>`;
}

function receiptLink(ticket, date, {escape, icon}) {
  return `<button class="lr-link" type="button" data-action="history-receipt" data-id="${escape(ticket.id)}" data-date="${escape(date)}"
    aria-label="会計内容 No. ${escape(ticket.number || ticket.id)}">${escape(ticket.number || ticket.id)}${icon('chevron-right', 14)}</button>`;
}

export const commissionPageSize = 12;

function commissionDisclosure(id, label, body, {icon,openOptions}, note = '') {
  return `<details class="np-commission-options" data-work-options="${id}"${openOptions?.has(id)?' open':''}>
    <summary>${label}${note ? `<span>${note}</span>` : ''}${icon('chevron-down',15)}</summary>
    <div class="np-commission-options-body">${body}</div></details>`;
}

function commissionControls(state, filters, report, api, periodLabel) {
  const {escape,icon} = api;
  const {period,details,roster} = report;
  const month = state.day.date.slice(0,7);
  const field = (key,label,type,defaultValue) => `<label class="lr-period-field"><span>${label}</span>
    <input type="${type}" data-commission-field="${key}" value="${escape(filters[key] ?? defaultValue)}"></label>`;
  const fields = period.mode === 'day' ? field('date','営業日','date',period.start) : period.mode === 'month'
    ? field('month','対象月','month',month)
    : field('start','開始日','date',`${month}-01`) + field('end','終了日','date',state.day.date);
  const modes = `<div class="lr-period-modes" role="group" aria-label="歩合の集計期間">
    ${[['day','日別'],['month','月別'],['range','任意期間']].map(([id,label])=>
      `<button type="button" data-action="commission-period" data-id="${id}" aria-pressed="${period.mode===id}">${label}</button>`).join('')}</div>`;
  const outputs = [
    ['summary','成績CSV','download',roster.length],['details','明細CSV','download',details.length],
    ['summary-tsv','成績TSV','download',roster.length],['details-tsv','明細TSV','download',details.length],
    ['print','A4で印刷','printer',roster.length],
  ].map(([id,label,glyph,enabled])=>`<button type="button" class="btn btn-secondary" data-action="commission-export"
    data-id="${id}"${enabled?'':' disabled'}>${icon(glyph,16)}${label}</button>`).join('');
  return {
    period:commissionDisclosure('commission-period','集計期間',`${modes}<div class="lr-period-dates">${fields}</div>
      <button type="button" class="btn btn-secondary" data-action="commission-today">今日に戻る</button>`,api,periodLabel),
    export:commissionDisclosure('commission-output','出力・印刷',`<div class="lr-period-exports">${outputs}</div>`,api),
  };
}

function commissionDetailPanels(report, api) {
  const {period,details,includesOpenDay} = report;
  const {yen,escape,print,canViewCommissionCost=true,commissionLimits={}} = api;
  const groups = [
    ['final','確定歩合の明細',false,'会計を確定した注文・指名の明細が表示されます。'],
    ['pending','見込み歩合の明細',true,'会計前の注文・指名に割り当てられた歩合が表示されます。'],
  ];
  return groups.filter(([, ,pending])=>!pending||includesOpenDay).map(([key,title,pending,hint])=>{
    const matching=details.filter(row=>row.isPending===pending);
    const limit=commissionLimits[key]??commissionPageSize;
    const rows=(print?matching:matching.slice(0,limit)).map(({date,ticket,entry,at,name})=>`<tr>
      <td>${print ? escape(ticket.number ?? ticket.id) : pending ? ticketLink(ticket,api) : receiptLink(ticket,date,api)}</td>
      <td><strong>${escape(entry.name)}</strong>${entry.campaignLabel ? `<span class="lr-row-note">歩合施策：${escape(entry.campaignLabel)}</span>` : ''}
        ${entry.adjustmentReason ? `<span class="lr-row-note">${escape(entry.adjustmentReason)}</span>` : ''}
        ${Number.isFinite(entry.quantity) ? `<span class="lr-row-note">担当数量 ${commissionQuantity.format(entry.quantity)}${canViewCommissionCost && entry.cost > 0 ? ` ／ 個人原価 ${yen(entry.cost)}` : ''}</span>` : ''}</td>
      <td>${escape(name)}</td><td class="lr-muted">${period.mode==='day'?'':escape(date)+' '}${timeLabel(at)}</td>
      <td class="lr-numeric">${print ? '' : '<span class="lr-mobile-label" aria-hidden="true">個人売上</span>'}${yen(entry.sales)}</td>
      <td class="lr-numeric">${print ? '' : '<span class="lr-mobile-label" aria-hidden="true">歩合</span>'}<strong class="${pending?'lr-estimate':'lr-positive'}">${yen(entry.amount)}</strong>
        <span class="lr-unit"> · ${number.format(entry.points)} pt</span></td></tr>`);
    const list=rows.length?table(api,['伝票','注文明細','キャスト',period.mode!=='day'?'営業日・時刻':pending?'注文時刻':'会計時刻','個人売上','歩合'],
      rows,print?'':'lr-payment-table lr-commission-detail'):empty(api,'ticket','該当する明細はありません',hint);
    const more=!print&&matching.length>limit?`<button type="button" class="btn btn-secondary" data-action="commission-more" data-id="${key}">さらに表示</button>`:'';
    return panel(title,list+more,panelCount(matching.length,'件'));
  }).join('');
}

function commissionCard(row, report, api, detailPanels) {
  const {yen,escape,icon}=api;
  const {id,name,final={},estimate={}}=row;
  const expanded=id===report.selected;
  const value=(label,amount)=>`<div><dt>${label}</dt><dd>${yen(asNumber(amount))}</dd></div>`;
  return `<article class="np-commission-card${expanded?' is-expanded':''}" data-commission-card="${escape(id)}">
    <div class="np-commission-card-main"><header><h3>${escape(name)}</h3><span>確定 ${number.format(asNumber(final.points))} pt</span></header>
    <dl>${value('確定個人売上',final.sales)}${value('確定歩合',final.amount)}
       ${report.includesOpenDay?value('見込み個人売上',estimate.sales)+value('見込み歩合',estimate.amount):''}</dl>
    <button type="button" class="btn btn-secondary" data-action="commission-cast" data-id="${escape(id)}"
      aria-label="${escape(name)}の明細" aria-expanded="${expanded}">${expanded?'内訳を閉じる':'注文・指名の内訳'}${icon(expanded?'chevron-up':'chevron-down',15)}</button></div>
    ${expanded?`<section class="np-commission-details" aria-label="${escape(name)}の明細">${detailPanels}</section>`:''}</article>`;
}

function renderCommission(state, api) {
  const {yen,escape,icon,print=false,commissionSearch='',commissionLimits={},commissionManagement=''}=api;
  const filters = api.commissionPeriod ?? {mode:'day',date:api.reportDate};
  const report = getCommissionReport(state,{...filters,query:commissionSearch},api.commissionCast);
  const {period,roster,earned,pending,selected,selectedName,hasMissingDetails}=report;
  const {start,end}=period;
  const periodLabel = start === end ? escape(start) : `${escape(start)} 〜 ${escape(end)}`;
  const missing=hasMissingDetails?'<p class="notice">会計明細が保存されていない営業日を含みます。保存済み歩合はキャスト別成績で確認できます。</p>':'';
  const status=!period.valid||!period.days.length?period.error||'この期間の営業データはありません。'
    :!roster.length?commissionSearch.trim()?'該当するキャストはいません。':'この期間に歩合の対象となるキャストはいません。':'';
  if (print) {
    const castRows=roster.filter(({id})=>!selected||id===selected).map(({name,final={},estimate={}})=>`<tr><td>${escape(name)}</td>
      <td>${yen(asNumber(final.sales))}</td><td>${yen(asNumber(final.amount))}</td><td>${yen(asNumber(estimate.amount))}</td>
      <td>${number.format(asNumber(final.points))} pt</td></tr>`);
    return `<div class="lr-view lr-commission report-print"><header class="workspace-print-heading"><h1>歩合・成績</h1>
      <p>${api.storeName ? `${escape(api.storeName)} ／ ` : ''}営業日 ${periodLabel}${selectedName ? ` ／ ${escape(selectedName)}` : ''}</p></header>
      ${status?`<p>${escape(status)}</p>`:`${selected?'':`<p>確定歩合 ${yen(total(earned,'amount'))} · 見込み歩合 ${yen(total(pending,'amount'))}</p>`}
        ${missing}${panel('キャスト別成績',table(api,['キャスト','個人売上','確定歩合','見込み歩合','確定ポイント'],castRows))}
        ${commissionDetailPanels(report,api)}`}</div>`;
  }
  const title=period.mode==='day' && start===operationBusinessDate(state) ? '今日のキャスト別成績' : 'キャスト別成績';
  const limit=commissionLimits.roster??commissionPageSize;
  const visibleRoster=[...roster].sort((a,b)=>Number(Boolean(b.final||b.estimate))-Number(Boolean(a.final||a.estimate))).slice(0,limit);
  const controls=commissionControls(state,filters,report,api,periodLabel);
  const management=commissionManagement?commissionDisclosure('commission-other','その他',commissionManagement,api):'';
  const details=status?'':commissionDetailPanels(report,api);
  return `<div class="lr-view lr-commission np-commission">
    <section class="np-commission-roster" aria-label="${title}">
      <header><h2>${title}</h2><span role="status">${number.format(roster.length)}名</span></header>
      <label class="field np-commission-search"><span class="sr-only">キャスト名で検索</span>${icon('search',17)}
        <input type="search" name="commissionSearch" maxlength="80" value="${escape(commissionSearch)}" autocomplete="off" placeholder="キャスト名で検索"></label>
      <div class="np-commission-tools">${controls.period}${management}</div>${missing}
      ${status ? `<p class="np-commission-empty" role="status">${escape(status)}</p>` :
        `<div class="np-commission-grid">${visibleRoster.map(row=>commissionCard(row,report,api,details)).join('')}</div>
        ${roster.length>limit?'<button type="button" class="btn btn-secondary" data-action="commission-more" data-id="roster">さらに表示</button>':''}`}
    </section>
    ${!selected&&details?commissionDisclosure('commission-details','全キャストの内訳',details,api):''}
    ${controls.export}
  </div>`;
}

function renderStock(state, api) {
  const {yen, escape, canAdjustStock = true} = api;
  const names = byId([...(state.archivedStock ?? []), ...state.stock]);
  const tickets = byId(state.tickets);
  const movements = (state.movements || []).filter(({stockId}) => !api.stockHistoryId || api.stockHistoryId === stockId)
    .sort((a, b) => asNumber(b.at) - asNumber(a.at));
  const visibleMovements=movements.slice(0,api.stockHistoryLimit??50),wanted=new Set(visibleMovements.map(row=>row.ticketId).filter(Boolean));
  const archivedTickets=new Map();
  if(wanted.size)for(const day of state.closedDays){for(const ticket of day.ticketSnapshots??[])if(wanted.has(ticket.id)&&!archivedTickets.has(ticket.id))archivedTickets.set(ticket.id,{date:day.date,ticket});if(archivedTickets.size===wanted.size)break;}
  const movementRows=visibleMovements.map((entry)=>{
    const item = names.get(entry.stockId);
    const labels = {order: '注文出庫', return: '戻し入れ', adjust: '在庫調整', purchase: '仕入れ・入庫',
      loss: '廃棄・破損（ロス）', usage: '店舗消費', stocktake: '棚卸',purchaseCancellation:'入庫取消'};
    const unit = escape(entry.unit ?? item?.unit ?? '');
    const detail = entry.kind === 'stocktake' && Number.isFinite(entry.bookQuantity) && Number.isFinite(entry.actualQuantity)
      ? `<span class="lr-row-note">帳簿 ${stockNumber.format(entry.bookQuantity)} ${unit} → 実数 ${stockNumber.format(entry.actualQuantity)} ${unit}</span>`
      : entry.kind === 'purchase' && Number.isFinite(entry.unitCost) ? `<span class="lr-row-note">仕入単価 ¥${stockNumber.format(entry.unitCost)} / ${unit}</span>` : '';
    const date = new Date(entry.at);
    const time = entry.at && Number.isFinite(date.valueOf()) ? movementTime.format(date) : '—';
    const archive = archivedTickets.get(entry.ticketId);
    const linked = tickets.get(entry.ticketId);
    const receipt = archive ? `<button type="button" class="lr-link" data-action="history-receipt" data-id="${escape(archive.ticket.id)}" data-date="${escape(archive.date)}">No. ${escape(archive.ticket.number)}</button>`
      : ticketLink(linked,api);
    const payment = getCashMovement(state,entry.cashMovementId);
    return `<tr><td class="lr-muted lr-numeric">${time}${entry.actorLabel ? `<small class="lr-row-note">${escape(entry.actorLabel)}</small>` : ''}</td><td><strong>${escape(entry.stockName ?? item?.name ?? entry.stockId)}</strong></td>
      <td>${escape(labels[entry.kind] || '入出庫')}${detail}${entry.reason ? `<span class="lr-row-note">${escape(entry.reason)}</span>` : ''}
        ${payment ? `<span class="lr-row-note">レジ現金支払 ${yen(payment.amount)}${payment.voidedAt != null ? ' ／ 取消済み' : ''}</span>` : ''}</td>
      <td class="lr-numeric ${entry.quantity > 0 ? 'lr-positive' : ''}">${signedQuantity(entry.quantity)}<span class="lr-unit"> ${unit}</span></td>
      <td>${receipt}${canAdjustStock && entry.kind === 'purchase' && !purchaseCancellationBlocker(state,entry)
        ? `<button type="button" class="lr-link" data-action="stock-cancel-purchase" data-id="${escape(entry.id)}">入庫を取消</button>` : ''}</td></tr>`;
  });
  const historyPicker = `<label class="field"><span>品目別の履歴</span><select name="stockHistoryId"><option value="">すべて</option>
    ${[...names.values()].map(({id,name}) => `<option value="${escape(id)}"${id === api.stockHistoryId ? ' selected' : ''}>${escape(name)}</option>`).join('')}</select></label>`;
  const cutoff = registerCutoff(state);
  const costs = getInventoryCostSummary(state.movements,operationBusinessDate(state).slice(0,7),(at)=>businessDate(at,cutoff));
  const stockValue = state.stock.reduce((sum,item)=>sum+stockValuation(item),0);
  const metrics = `<div class="lr-stats">
    ${stat(api, 'wallet', '現在庫評価額', yen(Math.round(stockValue)), 'accent')}
    ${stat(api,'box','今月の消費原価',yen(Math.round(costs.consumption)))}
    ${stat(api,'alert','今月のロス原価',yen(Math.round(costs.losses)))}
    </div>`;
  return `<div class="lr-view">${renderInventory(state.stock,{...api,stockExtras:(api.stockExtras ?? '') + metrics})}
    ${panel('在庫の入出庫履歴', movementRows.length ? table(api, ['時刻', '品目', '種別', '増減', '伝票'], movementRows, 'lr-stock-history')+(movementRows.length<movements.length?'<div class="actions"><button type="button" class="btn btn-secondary" data-action="stock-history-more">さらに50件表示</button></div>':'')
      : empty(api, 'history', '入出庫の記録はまだありません', '在庫連動のメニューを注文すると、出庫がここに表示されます。'), historyPicker + panelCount(movements.length, '件'))}</div>`;
}

function signedYen(amount, yen, showPlus = false) {
  const prefix = amount < 0 ? '−' : showPlus && amount > 0 ? '+' : '';
  return prefix + yen(Math.abs(amount));
}

function moneyRows(values, {yen}) {
  return `<dl class="lr-money-list">${values.map(([label, amount]) =>
    `<div><dt>${label}</dt><dd>${amount == null ? '—' : signedYen(asNumber(amount),yen)}</dd></div>`).join('')}</dl>`;
}

function registerAuditButton(date, api) {
  return api.canAuditRegister ? `<button type="button" class="btn" data-action="audit-log" data-register-audit="true"
    data-id="${api.escape(date)}">締めの操作履歴</button>` : '';
}

export function renderReportOverview(today, api) {
  const {escape,icon,yen,button,canViewCash=true,canOpenCash=false,canOpenRegister=false}=api;
  const money = value=>registerAmount(value,yen);
  const average = today.guests > 0 && Number.isFinite(today.sales) ? Math.round(today.sales / today.guests) : null;
  const tenders = canViewCash?`<div class="report-tender-summary">
    <div><h3 id="report-tender-heading">決済別の受取額</h3><span>前受金を含む</span></div>
    <dl aria-labelledby="report-tender-heading">${cashMethods.map(([method,name])=>`<div><dt>${name}</dt><dd>${money(today.payments?.[method])}</dd></div>`).join('')}</dl>
  </div>`:'';
  const register = canViewCash?`<section class="report-overview-card report-overview-register" aria-labelledby="report-register-heading">
    <header><h2 id="report-register-heading" tabindex="-1" data-register-result>${icon('wallet',18)}レジ締め</h2>${registerStatus(today)}</header>
    ${renderRegisterBalances(today,api)}
    <div class="report-register-actions">${renderRegisterEntry(today,api)}
      ${canOpenRegister?button('締め履歴','navigate',{id:'register',glyph:'chevron-right',tone:'quiet'}):''}</div>
    </section>`:'';
  const movements = canViewCash?`<section class="report-overview-card report-overview-movements"><header><h2>${icon('cash',18)}入出金</h2>
    ${canOpenCash?button('入出金管理','navigate',{id:'cash',glyph:'chevron-right',tone:'quiet'}):''}</header>
    <dl><div><dt>入金</dt><dd>${money(today.cashIn)}</dd></div><div><dt>出金（経費含む）</dt><dd>${money(today.cashOut)}</dd></div></dl>
    </section>`:'';
  return `<section class="report-overview" aria-label="本営業日のサマリー">
    <div class="report-overview-date">営業日 <time datetime="${escape(today.date)}">${escape(today.date)}</time></div>
    <div class="report-overview-grid">
      <section class="report-overview-card report-overview-sales"><h2>${icon('chart',18)}今日の売上</h2>
        <strong class="money" data-report-sales>${money(today.sales)}</strong>
        <p>会計済み ${today.tickets ?? '—'}組 / ${today.guests ?? '—'}名${average==null?'':` <span>客単価 ${money(average)}</span>`}</p>
        ${tenders}</section>
      ${register}${movements}
    </div></section>`;
}

export function renderReportOptions(content, api) {
  return `<details class="report-options" data-report-options${api.reportOptionsOpen ? ' open' : ''}>
    <summary>その他<span>${api.scoped ? '期間集計・CSV' : '期間指定・印刷・CSV'}</span>${api.icon('chevron-down',16)}</summary>
    <div class="report-options-body">${content}</div></details>`;
}

function describeClosing(period, current, api, {compact=false}={}) {
  const {icon, yen, escape} = api;
  const close = period.closed;
  const discrepancy = close?.discrepancy;
  const correction = close && api.canCorrectRegister && Number.isSafeInteger(close.expectedCash)
    ? `<button type="button" class="btn" data-action="correct-register-count" data-id="${escape(close.date)}">実残高を訂正</button>` : '';
  const actions = correction + (close ? registerAuditButton(close.date,api) : '');
  const status = close ? '<span class="lr-badge lr-badge-active">締め済み</span>' : '';
  const variance = discrepancy == null ? '—' : signedYen(discrepancy,yen,true);
  const countDetails = close?.cashDenominations;
  if(compact&&!close?.reason&&!countDetails&&!actions)return '';
  const countRows = countDetails && cashDenominations.filter((denomination) => countDetails[denomination] > 0)
    .map((denomination) => `<div><dt>${yen(denomination)}</dt><dd>${number.format(countDetails[denomination])}枚</dd></div>`).join('');
  return `<section class="lr-panel lr-register" aria-label="レジ照合"><div class="lr-panel-head">
    <h2>${icon('wallet',18)} ${compact?'締めの詳細':'レジ照合'}</h2>${compact?'':status}</div>
    ${compact?'':`<dl class="lr-register-values">
      <div><dt>理論残高</dt><dd>${yen(asNumber(current.expectedCash))}</dd></div>
      <div><dt>実残高</dt><dd>${close?.actualCash == null ? '—' : yen(asNumber(close.actualCash))}</dd></div>
      <div${discrepancy ? ' class="lr-variance"' : ''}><dt>差額</dt><dd>${variance}</dd></div>
    </dl>`}${close?.reason ? `<p class="lr-report-note"><strong>${discrepancy?'差額理由':'締めメモ'}</strong> ${escape(close.reason)}</p>` : ''}
    ${countDetails ? `<details class="lr-cash-count"${api.print ? ' open' : ''}><summary>金種別の内訳</summary>${countRows
      ? `<dl class="lr-money-list">${countRows}</dl>` : '<p>現金なし</p>'}</details>` : ''}
    ${cashDisclosure('report-register-'+close?.date,'その他',actions?`<div class="ops-actions">${actions}</div>`:'',api)}</section>`;
}

function registerBreakdown(state, period, current, api) {
  const recorded = period.closed ?? state.day;
  return panel('レジの内訳', moneyRows([
    ['釣銭準備金', period.closed?.openingCash ?? state.day.openingCash],
    ['会計・前受金の現金受取', current.payments?.cash ?? 0],
    ['その他の入金', asNumber(current.cashIn) + asNumber(current.recoveries?.cash)],
    ['出金・経費', -asNumber(current.cashOut)],
  ], api) + (recorded.openingExpected === undefined ? '' : moneyRows([
    ['開店時の想定残高',recorded.openingExpected],['開店時の現金過不足',recorded.openingDifference],
  ],api)));
}

function tenderBreakdown(current, api, multiple = false) {
  const {yen} = api;
  const combinedOnly = current.hasCombinedOnlyPayments || !current.tenderPayments || !current.depositsReceived;
  const rows = cashMethods.map(([method,label]) => `<tr><th scope="row">${label}</th>
    <td>${yen(asNumber((combinedOnly ? current.payments : current.tenderPayments)?.[method]))}</td>
    ${combinedOnly ? '' : `<td>${yen(asNumber(current.depositsReceived?.[method]))}</td>`}</tr>`);
  const columns = combinedOnly ? ['方法','受取合計'] : ['方法','会計時の受取','前受金の受取'];
  const breakdown = table(api,columns,rows,'lr-tender-table');
  const applied = combinedOnly ? '' : moneyRows([['会計に充当した前受金', current.depositsApplied ?? 0]], api);
  const note = `${multiple ? 'この期間には' : 'この営業日には'}、会計と前受金を合算した受取額が含まれます。`;
  const refunds = current.refunds ?? {};
  const refundRows = cashMethods.map(([method,label]) => [`${label}返金`,asNumber(refunds[method])]);
  const hasRefund = refundRows.some(([,amount])=>amount > 0);
  return panel('支払方法別の入金', `${breakdown}${applied}
    ${hasRefund ? moneyRows(refundRows,api) + '<p class="lr-report-note">実返金は返金日に集計します。現金返金は入出金の出金にも含みます。売上の取消は元の会計日に反映します。</p>' : ''}
    <p class="lr-report-note">${combinedOnly ? note : '前受金は、決済加算がある場合は加算を含む受取額で集計します。'}</p>`);
}

function cashTotals(current, api) {
  const dailyCash = asNumber(current.dailyPayTotals?.cash);
  return panel('入出金と日払い', moneyRows([
    ['入金', current.cashIn ?? 0],
    ['その他の出金', asNumber(current.cashOut) - asNumber(current.expenses) - dailyCash],
    ['経費', current.expenses ?? 0],
    ['日払い支給（現金）', dailyCash],
    ['日払い支給（振込）', asNumber(current.dailyPayTotals?.bank)],
    ['日払い支給（金庫）', asNumber(current.dailyPayTotals?.vault)],
  ], api));
}

function cashReportDays(period, api, print = false) {
  const {escape, icon, yen} = api;
  const headings = ['営業日','入金','その他の出金','経費','日払い（レジ）','日払い（金庫）','理論残高','実残高','差額'];
  const rows = period.days.slice().reverse().map(({date,current,closed}) => {
    const dailyCash = asNumber(current.dailyPayTotals?.cash);
    const amounts = [current.cashIn,current.cashOut - current.expenses - dailyCash,current.expenses,dailyCash,current.dailyPayTotals?.vault ?? 0,
      current.expectedCash,closed?.actualCash,closed?.discrepancy];
    const day = `<time datetime="${escape(date)}">${escape(date)}</time>`;
    return `<tr><td>${print ? day : `<button type="button" class="lr-link" data-action="report-day" data-id="${escape(date)}"
      aria-label="${escape(date)}の入出金を表示">${day}${icon('chevron-right',14)}</button>`}</td>
      ${amounts.map((value,index) => `<td class="lr-numeric"><span class="lr-mobile-label" aria-hidden="true">${headings[index + 1]}</span>
        <strong>${value == null ? '—' : signedYen(value,yen,index === 7)}</strong></td>`).join('')}</tr>`;
  });
  return panel('営業日別の入出金・レジ照合',table(api,headings,rows,print ? 'lr-cash-period-print-table' : 'lr-period-table'),panelCount(rows.length,'営業日'));
}

function renderCash(state, api) {
  const {escape,icon,yen,cashFilters={},cashTools=''} = api;
  const button=api.button??((label,action,{id,data='',tone='',glyph,disabled}={})=>
    `<button type="button" class="btn btn-${tone||'secondary'}" data-action="${action}"${id===undefined?'':` data-id="${escape(id)}"`}
      ${data}${disabled?' disabled':''}>${glyph?icon(glyph,16):''}${label}</button>`);
  const report=getCashReport(state,api.cashReportInterval??{date:api.reportDate});
  const {period,interval,ledger}=report;
  const day=period.mode==='day'?period.days[0]:null;
  const current=period.days.find(({date})=>date===state.day.date)??getReportDay(state);
  const today={...current?.current,date:state.day.date,status:state.day.status,
    actualCash:current?.closed?.actualCash,discrepancy:current?.closed?.discrepancy};
  const periodLabel=period.valid?(period.start===period.end?escape(period.start):`${escape(period.start)} 〜 ${escape(period.end)}`):'日付を確認';
  const periodControls=`<div class="lr-period-modes" role="group" aria-label="集計単位">
    ${reportModes.map(([id,label])=>`<button type="button" data-action="report-mode" data-id="${id}"
      aria-pressed="${period.mode===id}">${label}</button>`).join('')}</div>
    ${reportDateFields(state,interval,period,api)}
    ${period.mode!=='day'||period.start!==state.day.date?button('本営業日へ戻る','report-day',{id:state.day.date,tone:'secondary'}):''}
    ${period.valid?'':`<p class="notice" role="status">${escape(period.error)}</p>`}`;
  const matching=filterCashLedger(ledger,cashFilters);
  const extras=`<div class="np-cash-actions">
    ${button('入出金明細CSV','cash-export',{id:'csv',glyph:'download',disabled:!matching.length})}
    ${button('A4で印刷','cash-export',{id:'print',glyph:'printer',disabled:!period.days.length})}${cashTools}</div>`;
  const vaults=cashAccounts(state,'vault');
  const balances=vaults.length?panel('金庫の現在残高',
    `<dl class="lr-money-list">${vaults.map(vault=>`<div><dt>${escape(vault.name)}${vault.enabled?'':'（停止中）'}</dt>
      <dd>${yen(vaultBalance(state,vault))}</dd></div>`).join('')}</dl>`):'';
  const selectedDetails=!period.days.length?'':day?
    `${describeClosing(day,day.current,api)}<div class="lr-split">${registerBreakdown(state,day,day.current,api)}${cashTotals(day.current,api)}</div>${balances}`
    :cashTotals(period.totals,api)+cashReportDays(period,api);
  return renderCashWorkspace({today,ledger,periodLabel,periodControls,extras,selectedDetails},
    {...api,button,canRecordCash:api.canRecordCash!==false&&period.mode==='day'&&day?.date===state.day.date});
}

export function renderCashReportPrint(report, api) {
  const {escape,yen,storeName} = api;
  const {period,ledger} = report;
  const rows = ledger.map(({date,item,signedAmount,voided,categoryLabel,typeLabel,timestamp,voidedTime}) =>
    `<tr><td>${escape(date)}<br>${escape(timestamp || '当日合計')}</td><td>${escape(typeLabel)}<br>${escape(categoryLabel)}</td>
      <td class="lr-numeric">${signedYen(signedAmount,yen,true)}</td><td>${voided ? '取消済み' : '計上済み'}</td>
      <td>${[item.reason,item.destination && `相手先 ${item.destination}`,item.actor?.label && `担当 ${item.actor.label}`,
        item.stockPurchaseId && '仕入れ入庫',voided && [voidedTime,item.voidReason].filter(Boolean).join(' · ')].filter(Boolean).map(escape).join('<br>')}</td></tr>`);
  return `<div class="lr-view lr-cash-print"><header><h1>入出金明細</h1><p>${escape(storeName)} · ${escape(period.start)}${period.start === period.end ? ''
    : ` 〜 ${escape(period.end)}`} · 日本時間</p>${api.filtered?'<p>入出金明細は検索条件に一致する記録を掲載しています。</p>':''}</header>${cashTotals(period.totals,api)}${cashReportDays(period,api,true)}
    ${panel('入出金履歴',rows.length ? table(api,['営業日・時刻','区分','記録額','状態','詳細'],rows,'lr-cash-print-table')
      : '<p class="lr-report-note">入出金の記録はありません。</p>',panelCount(rows.length,'件'))}</div>`;
}

function renderDaily(state, api, period, current, controls) {
  const {yen, icon, escape, print = false} = api;
  const settled = period.settledTickets;
  const cancelled = (state.cancelledSettlements ?? []).filter((entry) => entry.date === period.date);
  const history = print ? '' : [...state.closedDays].reverse().map((entry) =>
    `<details class="lr-day"><summary><span class="lr-day-icon" aria-hidden="true">${icon('calendar', 18)}</span>
       <strong>${dateLabel(entry.date)}</strong><span class="lr-muted lr-day-time">${timeLabel(entry.openedAt)} – ${timeLabel(entry.closedAt)}</span>
       <strong class="lr-day-sales">${yen(entry.sales)}</strong><span class="lr-day-chevron" aria-hidden="true">${icon('chevron-down', 17)}</span></summary>
       <div class="lr-day-details">${moneyRows([['釣銭準備金', entry.openingCash], ['理論残高', entry.expectedCash], ['実残高', entry.actualCash], ['差額', entry.discrepancy]], api)}
       ${entry.reason ? `<p class="lr-day-note">差額理由　${escape(entry.reason)}</p>` : ''}
       <div class="ops-actions"><button type="button" class="btn" data-action="report-day" data-id="${escape(entry.date)}"
         aria-label="${escape(entry.date)}の日報を表示">日報を表示</button>${registerAuditButton(entry.date,api)}</div></div></details>`).join('');
  const receiptRows = settled.slice().sort((a, b) => asNumber(b.settledAt) - asNumber(a.settledAt)).map((ticket) => {
    const amount = typeof api.quote === 'function' ? api.quote(period.state, ticket.id).total : 0;
    const seats = getTicketTableLabels(state, ticket).join('・');
    const number = print ? escape(ticket.number || ticket.id) : receiptLink(ticket, period.date, api);
    return `<tr><td>${number}</td><td>${escape(seats)}</td><td class="lr-muted">${timeLabel(ticket.settledAt)}</td>
      <td class="lr-numeric"><strong>${yen(amount)}</strong></td></tr>`;
  });
  const cancelledRows = cancelled.map((entry) => {
    const number = escape(entry.ticketNumber);
    const receipt = print ? number : `<button class="lr-link" type="button" data-action="cancelled-receipt"
      data-id="${escape(entry.id)}" aria-label="取消済みの会計 No. ${number}">${number}${icon('chevron-right',14)}</button>`;
    return `<tr><td>${receipt}</td><td class="lr-muted">${timeLabel(entry.at)}</td>
      <td class="lr-numeric">${yen(entry.receipt.settlement.total)}</td><td>${entry.mode === 'actualRefund'
        ? '実返金日 ' + escape(entry.refundDate) + ' ／ ' : '帳簿上の訂正 ／ '}${escape(entry.reason)}</td></tr>`;
  });
  const refundDetailRows = (period.actualRefunds ?? []).map((entry) => {
    const number = entry.mode === 'partialRefund' ? `No. ${escape(entry.ticketNumber)} · 部分返金`
      : print ? escape(entry.ticketNumber) : `<button class="lr-link" type="button" data-action="cancelled-receipt"
      data-id="${escape(entry.id)}">No. ${escape(entry.ticketNumber)}${icon('chevron-right',14)}</button>`;
    return `<tr><td>${number}</td><td>${escape(entry.date)}</td>
      ${cashMethods.map(([method])=>`<td class="lr-numeric">${yen(entry.refundPayments[method])}</td>`).join('')}
      <td>${escape(entry.reason)}</td></tr>`;
  });
  const guests = asNumber(current.guests);
  return `<div class="lr-view">
    ${controls}
    ${print || period.date !== state.day.date ? `<div class="lr-stats lr-stats-daily">
    ${stat(api, 'chart', '確定売上', yen(asNumber(current.sales)), 'accent')}
    ${stat(api, 'ticket', '会計済みの組数', `${asNumber(current.tickets)}<small> 組</small>`)}
    ${stat(api, 'users', '会計済みの客数', `${guests}<small> 名</small>`)}
    ${stat(api, 'wallet', '客単価', guests ? yen(Math.round(asNumber(current.sales) / guests)) : '—')}</div>` : ''}
    ${describeClosing(period, current, api,{compact:!print&&period.date===state.day.date})}
    ${!print&&api.canCorrectRegister===true&&period.closed?renderCloseEvidence(period.closed,state,api):''}
    ${tenderBreakdown(current, api)}
    <div class="lr-split">${registerBreakdown(state, period, current, api)}${cashTotals(current, api)}</div>
    ${panel('会計履歴', receiptRows.length ? table(api, ['伝票', '卓', '会計時刻', '税込金額'], receiptRows, 'lr-payment-table')
      : empty(api, 'ticket', period.legacy ? '集計の保存がある営業日です' : '会計履歴はまだありません',
        period.legacy ? 'この営業日の会計件数と売上を上の集計で確認できます。' : '会計を確定した伝票がここに表示されます。'), panelCount(receiptRows.length, '件'))}
    ${cancelledRows.length ? panel('会計取消の履歴', table(api,['取消済み伝票','取消時刻','元の会計額','取消理由'],cancelledRows,'ops-cancelled'),panelCount(cancelledRows.length,'件')) : ''}
    ${refundDetailRows.length ? panel('本日の実返金履歴',table(api,['伝票','元の営業日','現金','カード','QR決済','返金理由'],
      refundDetailRows,'ops-cancelled'),panelCount(refundDetailRows.length,'件')) : ''}
    ${print ? '' : panel('締め履歴', history || empty(api, 'history', '締め履歴はまだありません', '閉店を確定すると、その営業日の実残高と売上を確認できます。'), panelCount(state.closedDays.length, '件'))}</div>`;
}

const reportModes = [
  ['day', '日別'],
  ['month', '月別'],
  ['range', '任意期間'],
];

function reportDateFields(state, interval, period, api) {
  const {escape} = api;
  if (period.mode === 'day') return dayPicker(state, period.start ?? state.day.date, api);
  if (period.mode === 'month') {
    const month = interval.month ?? state.day.date.slice(0,7);
    return `<label class="lr-period-field"><span>対象月</span>
      <input type="month" data-report-month value="${escape(month)}" placeholder="YYYY-MM"></label>`;
  }
  const start = interval.start ?? `${state.day.date.slice(0,7)}-01`;
  const end = interval.end ?? state.day.date;
  return `<div class="lr-period-dates">
    <label class="lr-period-field"><span>開始日</span><input type="date" data-report-start value="${escape(start)}"></label>
    <label class="lr-period-field"><span>終了日</span><input type="date" data-report-end value="${escape(end)}"></label>
  </div>`;
}

function renderReportControls(state, interval, period, api) {
  const {escape, icon} = api;
  const salesDays = period.days.filter(({current,actualRefunds,refundedReceipts}) =>
    asNumber(current.sales) > 0 || actualRefunds?.length || refundedReceipts?.length);
  const needsDetails = salesDays.some(({ticketDataComplete}) => !ticketDataComplete);
  const canExportSales = period.valid && salesDays.length > 0 && !needsDetails;
  const canExportExpenses = period.valid && period.days.some(({current}) => asNumber(current.expenses) > 0);
  const canExportReport = period.valid && period.days.length > 0;
  const canExportRegister = period.valid && period.days.some(({closed}) => closed);
  const exportButton = (id, label, enabled, glyph = 'download') => `<button type="button" class="btn btn-secondary" data-action="report-export"
    data-id="${id}"${enabled ? '' : ' disabled'}>${icon(glyph,16)}${label}</button>`;
  return `<section class="lr-period-tools" aria-label="日報の期間・印刷・CSV出力">
    <div class="lr-period-controls">
      <div class="lr-period-modes" role="group" aria-label="集計単位">
        ${reportModes.map(([id,label]) => `<button type="button" data-action="report-mode" data-report-mode="${id}"
          data-id="${id}" aria-pressed="${period.mode === id}">${label}</button>`).join('')}
      </div>
      ${reportDateFields(state, interval, period, api)}
    </div>
    <div class="lr-period-exports">
      <div class="lr-period-freee" role="group" aria-label="日報と閉店のCSV">
        ${exportButton('report','日報CSV',canExportReport)}
        ${exportButton('xlsx','日報・レジ締めExcel',canExportReport)}
        ${exportButton('register','レジ締めCSV',canExportRegister)}
      </div>
      ${exportButton('print','A4で印刷',canExportReport,'printer')}
      <div class="lr-period-freee" role="group" aria-label="freee向けCSV">
        <span>freee向け</span>
        ${exportButton('daily','日次集計CSV',canExportSales)}
        ${exportButton('tickets','伝票別CSV',canExportSales)}
        ${exportButton('expenses','経費仕訳CSV',canExportExpenses)}
      </div>
      <div class="lr-period-freee" role="group" aria-label="設定した会計CSV">
        <span>カスタム会計CSV</span>
        ${exportButton('custom-daily','日次CSV',canExportSales)}
        ${exportButton('custom-tickets','伝票CSV',canExportSales)}
      </div>
    </div>
    ${api.reportExportError ? `<p class="lr-period-note lr-period-error" data-report-export-error role="alert"
      tabindex="-1">${escape(api.reportExportError)}</p>` : ''}
    ${!period.valid ? `<p class="lr-period-note lr-period-error" role="status">${escape(period.error || '集計期間を確認してください。')}</p>`
      : needsDetails ? '<p class="lr-period-note lr-period-error">会計明細が保存されていない営業日が含まれるため、freee向けCSVを出力できません。</p>'
      : canExportSales ? `<p class="lr-period-note">同じ期間の売上をfreeeに取り込む際は、日次集計と伝票別のどちらか一方を使います。
        実返金がある場合、会計CSVは元の売上日と実返金日に分けて記録します（実返金日には逆仕訳）。
        <a href="https://support.freee.co.jp/hc/ja/articles/204847430" target="_blank" rel="noopener noreferrer">freeeの取込手順</a></p>`
      : canExportReport ? '<p class="lr-period-note">freee向けCSVは、会計確定済みの売上がある期間に出力できます。</p>' : ''}
  </section>`;
}

function totalMethods(amounts) {
  return Object.values(amounts ?? {}).reduce((value, amount) => value + asNumber(amount), 0);
}

function renderPeriodDays(period, api) {
  const {yen, escape, icon, print = false} = api;
  const headings = ['営業日', '確定売上', '決済入金', '経費', '日払い支給'];
  const rows = period.days.slice().reverse().map(({date, current}) => {
    const amounts = [current.sales,totalMethods(current.payments),current.expenses,totalMethods(current.dailyPayTotals)];
    const when = `<time datetime="${escape(date)}">${escape(date)}</time>`;
    const day = print ? when : `<button type="button" class="lr-link" data-action="report-day" data-id="${escape(date)}"
        aria-label="${escape(date)}の日報を表示">${when}${icon('chevron-right',14)}</button>`;
    return `<tr>
      <td>${day}</td>
      ${amounts.map((amount,index) => `<td class="lr-numeric">${print ? '' : `<span class="lr-mobile-label" aria-hidden="true">${headings[index+1]}</span>`}
        <strong>${yen(asNumber(amount))}</strong></td>`).join('')}
    </tr>`;
  });
  return panel('営業日別の明細',table(api,headings,rows,'lr-period-table'),panelCount(rows.length,'営業日'));
}

function renderMultipleDays(period, api, controls) {
  const {yen, escape, print = false} = api;
  const {totals} = period;
  if (!period.valid || !period.days.length) {
    return `<div class="lr-view">${controls}${period.valid ? panel('期間の集計', empty(api,'calendar',
      'この期間の営業データはありません','別の月または期間を選ぶと、該当する営業日を確認できます。')) : ''}</div>`;
  }
  return `<div class="lr-view">${controls}
    ${print ? '' : `<p class="lr-period-caption"><time datetime="${escape(period.start)}">${escape(period.start)}</time>
      〜 <time datetime="${escape(period.end)}">${escape(period.end)}</time></p>`}
    <div class="lr-stats lr-stats-daily">
      ${stat(api, 'chart', '確定売上', yen(asNumber(totals.sales)), 'accent')}
      ${stat(api, 'wallet', '決済入金', yen(totalMethods(totals.payments)))}
      ${stat(api, 'ticket', '経費', yen(asNumber(totals.expenses)))}
    </div>
    <div class="lr-split">${tenderBreakdown(totals, api, true)}${cashTotals(totals,api)}</div>
    ${renderPeriodDays(period,api)}
  </div>`;
}

export function renderDailyReportPrint(state, period, {yen, escape, icon, quote, storeName}) {
  if (!period.valid || !period.days.length) return '';
  const day = period.mode === 'day' ? period.days[0] : null;
  const mode = reportModes.find(([value]) => value === period.mode)?.[1];
  const dates = period.start === period.end ? escape(period.start) : `${escape(period.start)} 〜 ${escape(period.end)}`;
  const header = `<header class="workspace-print-heading"><h1>日報</h1>
    <p><strong>${escape(storeName)}</strong> ／ ${mode} ／ 営業日 ${dates}</p></header>`;
  const api = {yen, escape, icon, quote, print:true};
  const report = day ? renderDaily(state,api,day,day.current,header) : renderMultipleDays(period,api,header);
  return `<div class="np-daily-report-print">${report}</div>`;
}

export function renderReport(page, state, api) {
  if (page === 'stock') return renderStock(state, api);
  if (page === 'commission') return renderCommission(state,api);
  if (page === 'cash') return renderCash(state,api);
  const currentMonth = state.day.date.slice(0,7);
  const interval = {mode:'day',month:currentMonth,start:`${currentMonth}-01`,end:state.day.date,...api.reportInterval};
  const period = getReportPeriod(state,{...interval,date:api.reportDate});
  const day = period.mode === 'day' ? period.days[0] : null;
  const today = period.days.find(({date}) => date === state.day.date) ?? getReportDay(state);
  const overview = today ? renderReportOverview({...today.current,date:today.date,status:state.day.status,
    payments:today.closed&&!today.closed.payments&&!today.ticketDataComplete?null:today.current.payments,
    expectedCash:today.closed||state.day.status==='open'?today.current.expectedCash:null,
    actualCash:today.closed?.actualCash,discrepancy:today.closed?.discrepancy}, api) : '';
  const controls = renderReportOptions(renderReportControls(state,interval,period,api) + (api.reportExtras ?? ''), api);
  const filterActive = period.mode !== 'day' || period.start !== state.day.date;
  const filterNotice = filterActive ? `<div class="report-filter-active"><span>${period.valid
    ? `表示中の営業日 ${api.escape(period.start)}${period.end === period.start ? '' : ` 〜 ${api.escape(period.end)}`}`
    : '集計期間を確認してください'}</span>${api.button?.('本営業日へ戻る','report-day',{id:state.day.date,tone:'quiet'}) ?? ''}</div>` : '';
  const details = day ? renderDaily(state, api, day, day.current, '') : renderMultipleDays(period, api, '');
  return overview + controls + filterNotice + details;
}
