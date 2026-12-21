import { encodeCsv } from './csv-file.mjs';
import { isAssignedCustomer } from './customers.mjs';
import { getTableLabel, getTicketTableLabels, quote } from './engine.mjs';
import { getReportDay, getReportPeriod, isReportDate } from './report-period.mjs';

const methods = { cash:'現金', card:'カード', qr:'QR決済' };
const statuses = { paid:'会計済み', departed:'退店済み', cancelled:'会計取消', void:'伝票取消' };
const time = new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const pageSize = 30;
let remembered;

function defaults(state, {workspaceId,role,scoped}) {
  if (remembered?.workspaceId === workspaceId && remembered?.role === role && remembered?.date === state.day.date
    && remembered?.scoped === scoped) return remembered.filters;
  return { start:state.day.date,end:state.day.date,payment:[],status:'',query:'',tableId:'' };
}

export function selectTicketHistoryTable(state, {workspaceId,role}, tableId) {
  const {date} = state.day;
  remembered = {workspaceId,role,date,scoped:false,filters:{start:`${date.slice(0,7)}-01`,end:date,payment:[],status:'',query:'',tableId}};
}

function normalize(value) {
  return String(value).normalize('NFKC').toLowerCase().replace(/\s/gu,'').replace(/[‐‑–−]/gu,'-');
}

function paymentKinds(ticket) {
  const kinds = new Set([...(ticket.payments ?? []),...(ticket.deposits ?? [])].map(({method}) => method));
  return Object.keys(methods).filter((method) => kinds.has(method));
}

function makeRow(state, date, ticket, canViewCustomer, tableId, cancelled) {
  const status = cancelled ? 'cancelled' : ticket.status;
  let at = cancelled?.at ?? ticket.voidedAt ?? ticket.settledAt ?? ticket.createdAt;
  let tableLabels = getTicketTableLabels(state,ticket);
  const visitedTables = new Set([...(ticket.tableHistory ?? []).map(({tableId}) => tableId), ...ticket.tableIds]);
  if (tableId) {
    const assignments = ticket.tableHistory ?? [];
    if (!visitedTables.has(tableId)) return null;
    const firstUse = assignments.find((entry) => entry.tableId === tableId && Number.isFinite(entry.attachedAt));
    at = firstUse?.attachedAt ?? ticket.createdAt;
    tableLabels = [...visitedTables].map((id) => getTableLabel(state,id));
  }
  return {
    id:cancelled?.id ?? ticket.id, number:ticket.number, date, at,
    time:Number.isFinite(at) ? time.format(at) : '', status, mergedInto:ticket.mergedInto,
    room:tableLabels.join('・'), tableSearch:[...visitedTables].map((id) => getTableLabel(state,id)), customer:canViewCustomer(ticket) && typeof ticket.customer === 'string' ? ticket.customer : '',
    guests:ticket.admittedGuests ?? ticket.guests,
    methods:paymentKinds(ticket),
    total:status === 'void' ? null : ticket.settlement?.total ?? quote({...state,tickets:[ticket]},ticket.id).total,
  };
}

export function getTicketHistory(state, filters, { role, workspaceId, scoped = false, todayTickets } = {}) {
  const {start,end} = filters;
  const empty = {rows:[],total:0,count:0,guests:0};
  if (!isReportDate(start) || !isReportDate(end) || start > end)
    return {...empty,error:'開始日と終了日を、日付の順に指定してください。'};
  if (scoped && (start !== state.day.date || end !== state.day.date || !todayTickets)) return {...empty,unavailable:true};
  const days = scoped ? [{date:start,settledTickets:todayTickets,tickets:[]}]
    : start === end ? [getReportDay(state,start)].filter(Boolean) : getReportPeriod(state,{start,end,mode:'range'}).days;
  const demoManager = !workspaceId && role === 'manager';
  const assigned = demoManager ? new Set((state.customers ?? [])
    .filter((customer) => isAssignedCustomer(state,customer,'demo-manager')).map(({id}) => id)) : null;
  const canViewCustomer = (ticket) => !assigned || assigned.has(ticket.customerId) || ticket.seatedByUid === 'demo-manager';
  const rows = days.flatMap(({date,settledTickets,tickets}) => [
    ...settledTickets.map((ticket) => makeRow(state,date,ticket,canViewCustomer,filters.tableId)),
    ...tickets.filter(({status}) => status === 'void').map((ticket) => makeRow(state,date,ticket,canViewCustomer,filters.tableId)),
  ]);
  for (const cancellation of scoped ? [] : state.cancelledSettlements ?? []) {
    if (cancellation.date >= start && cancellation.date <= end && cancellation.receipt) {
      rows.push(makeRow(state,cancellation.date,cancellation.receipt,canViewCustomer,filters.tableId,cancellation));
    }
  }
  const query = normalize(filters.query ?? '');
  const numberQuery = /^(?:no\.?|#)0*(\d+)$/u.exec(query)?.[1];
  const payments = Array.isArray(filters.payment) ? filters.payment : filters.payment ? [filters.payment] : [];
  const filtered = rows.filter((row) => row && (!filters.status || row.status === filters.status)
    && (!payments.length || row.methods.some((method) => payments.includes(method)))
    && (!query || (numberQuery ? String(row.number) === numberQuery
      : [row.customer,row.room,`No.${row.number}`,...row.tableSearch].some((value) => normalize(value).includes(query)))));
  filtered.sort((a,b) => b.date.localeCompare(a.date) || (b.at ?? 0) - (a.at ?? 0) || b.number - a.number);
  const settled = filtered.filter(({status}) => status === 'paid' || status === 'departed');
  const total = settled.reduce((sum,row) => sum + row.total,0);
  const guests = settled.reduce((sum,row) => sum + (row.guests ?? 0),0);
  return {rows:filtered,total,guests,averageSpend:guests ? Math.round(total/guests) : null,
    count:settled.length,tableId:filters.tableId,error:''};
}

function options(dictionary, selected, allLabel) {
  return `<option value="">${allLabel}</option>${Object.entries(dictionary).map(([value,label]) =>
    `<option value="${value}"${selected === value ? ' selected' : ''}>${label}</option>`).join('')}`;
}

function renderRows(result, filters, state, api, page = 0) {
  const {escape, icon, yen, scoped, button} = api;
  if (result.error) return `<p class="np-history-message" role="alert">${escape(result.error)}</p>`;
  const isToday = filters.start === state.day.date && filters.end === state.day.date;
  const range = filters.start === filters.end ? escape(filters.start) : `${escape(filters.start)} 〜 ${escape(filters.end)}`;
  const title = `<div class="np-history-summary"><h2>${isToday ? '今日の伝票' : '検索結果'}</h2><span>${range}</span></div>`;
  if (result.unavailable) return title + `<div class="np-history-message">
    <p>${isToday ? '本営業日の伝票一覧を取得できません。' : '過去の営業日は締め済み台帳をご確認ください。'}</p>
    ${isToday && api.completedArchive ? button?.('本日完了伝票の明細','archive-open-completed',{glyph:'ticket',tone:'secondary'}) ?? '' : ''}</div>`;
  const rows = result.rows.slice(page * pageSize, (page + 1) * pageSize).map((row) => {
    const {status,id,number,date,time:clock,room,customer,guests,methods:kinds,total} = row;
    const action = status === 'cancelled' ? 'cancelled-receipt' : scoped ? 'scope-today-receipt' : 'history-receipt';
    const label = status === 'void' ? '取消済みの伝票' : status === 'cancelled' ? '会計取消' : '会計内容';
    const context = [customer,Number.isFinite(guests) ? `${guests}名` : '',kinds.map((method) => methods[method]).join('・')].filter(Boolean);
    return `<li><button type="button" class="np-history-row" data-action="${action}" data-id="${escape(id)}" data-date="${escape(date)}"
      aria-label="${label} No. ${escape(number)}${status === 'void' ? '' : ` ${escape(date)}`}">
      <span class="np-history-row-main"><strong>${escape(room || '卓未設定')}</strong><span>No. ${escape(number)} · ${isToday ? '' : `${escape(date)} `}${escape(clock)}</span>
        ${context.length ? `<span>${escape(context.join(' · '))}</span>` : ''}</span>
      <span class="np-history-row-end"><span class="np-history-status${status === 'cancelled' || status === 'void' ? ' np-history-status-cancelled' : ''}">${row.mergedInto?'統合済み':statuses[status]}</span>
        <strong class="np-history-amount">${total == null ? '—' : yen(total)}</strong></span>
      ${icon('chevron-right',16)}</button></li>`;
  });
  const pageCount = Math.ceil(result.rows.length / pageSize);
  return `${title}<p class="np-history-totals" role="status"><strong>${result.rows.length}件</strong>${result.rows.length ? `<span>確定売上 ${yen(result.total)}（${result.count}組・${result.guests}名）</span>
    <span>客単価 ${result.averageSpend == null ? '—' : yen(result.averageSpend)}</span>` : ''}</p>
    ${result.tableId && rows.length ? '<p class="np-history-note">金額と人数は伝票全体の値です。卓移動・連結で同じ伝票が別の卓の履歴にも表示されます。</p>' : ''}
    ${rows.length ? `<ul class="np-history-list">${rows.join('')}</ul>` : '<p class="np-history-message">条件に一致する伝票がありません。</p>'}
    ${pageCount > 1 ? `<div class="np-history-pagination" aria-label="伝票のページ">
      <button type="button" class="btn" data-history-page="${page - 1}"${page === 0 ? ' disabled' : ''}>前の30件</button>
      <span>${page + 1} / ${pageCount}</span>
      <button type="button" class="btn" data-history-page="${page + 1}"${page + 1 === pageCount ? ' disabled' : ''}>次の30件</button></div>` : ''}`;
}

export function renderTicketHistory(state, api) {
  const filters = defaults(state,api);
  const { escape,icon,button,scoped } = api;
  const tableOptions = [...state.tables, ...(state.archivedTables ?? [])].map((table,index) => {
    const details = [table.area,index >= state.tables.length ? '削除済み' : ''].filter(Boolean).join('・');
    return `<option value="${escape(table.id)}"${filters.tableId === table.id ? ' selected' : ''}>${escape(table.name + (details ? `（${details}）` : ''))}</option>`;
  }).join('');
  const result = getTicketHistory(state,filters,api);
  const isToday = filters.start === state.day.date && filters.end === state.day.date;
  const archive = button?.('締め済み履歴を分割表示','archive-open',{glyph:'calendar'}) ?? '';
  const printHistory = button?.('印刷結果管理','print-history',{glyph:'printer'}) ?? '';
  return `<section class="np-history" aria-label="伝票履歴">
    <form class="np-history-form" aria-label="伝票履歴を絞り込む">
      <div class="np-history-search">
        <label class="field"><span class="sr-only">卓名・伝票番号・顧客名</span><input type="search" name="query" maxlength="100"
          value="${escape(filters.query)}" placeholder="卓名・伝票番号・顧客名" autocomplete="off"></label>
        <button type="submit" class="btn btn-primary">検索</button>
      </div>
      <div class="np-history-date">
        <label class="field"><span>営業日</span><input type="date" name="start" value="${escape(filters.start)}" required${scoped ? ` max="${escape(state.day.date)}"` : ''}></label>
        <button type="button" class="btn btn-secondary" data-history-today aria-pressed="${isToday}">今日</button>
        <details class="np-history-options"${filters.end !== filters.start || filters.tableId || filters.status || filters.payment.length ? ' open' : ''}>
          <summary>絞り込み${icon('chevron-down',16)}</summary>
          <div class="np-history-options-body">
            ${scoped ? '' : `<label class="field"><span>終了日（期間指定）</span><input type="date" name="end" value="${filters.end === filters.start ? '' : escape(filters.end)}"></label>`}
            <label class="field"><span>卓</span><select name="tableId"><option value="">すべての卓</option>${tableOptions}</select></label>
            <label class="field"><span>状態</span><select name="status">${options(scoped ? {paid:statuses.paid,departed:statuses.departed} : statuses,filters.status,'すべて')}</select></label>
            <fieldset class="choices"><legend>支払方法（複数可）</legend><div class="payment-filter">
              ${Object.entries(methods).map(([method,label])=>`<label class="inline-check"><input type="checkbox" name="payment"
                value="${method}"${filters.payment.includes(method) ? ' checked' : ''}>${label}</label>`).join('')}</div></fieldset>
            <div class="np-history-tools"><button type="button" class="btn btn-secondary" data-history-export${result.rows.length ? '' : ' disabled'}>CSVを出力</button>
              ${printHistory}</div>
          </div>
        </details>
      </div>
    </form>
    <section class="np-history-results" aria-label="伝票の一覧" tabindex="-1">${renderRows(result,filters,state,api)}</section>
    ${archive ? `<div class="np-history-tools">${archive}</div>` : ''}
  </section>`;
}

export function buildTicketHistoryCsv(result) {
  return encodeCsv([['営業日',result.tableId ? '使用開始時刻' : '時刻','伝票番号','卓','人数','顧客','支払方法','状態','税込金額'],
    ...result.rows.map((row) => [row.date,row.time,row.number,row.room,row.guests,row.customer,
      row.methods.map((method) => methods[method]).join('・'),statuses[row.status],row.total])]);
}

export function bindTicketHistory(root, state, api) {
  const history = root.querySelector('.np-history');
  if (!history) return;
  const form = history.querySelector('form');
  const results = history.querySelector('.np-history-results');
  const today = form.querySelector('[data-history-today]');
  const exportButton = form.querySelector('[data-history-export]');
  let filters = defaults(state,api);
  let result;
  function search() {
    const data = new FormData(form);
    filters = {...Object.fromEntries(data),end:data.get('end') || data.get('start'),payment:data.getAll('payment')};
    remembered = {workspaceId:api.workspaceId,role:api.role,date:state.day.date,scoped:api.scoped,filters};
    result = getTicketHistory(state,filters,api);
    results.innerHTML = renderRows(result,filters,state,api);
    today.setAttribute('aria-pressed',String(filters.start === state.day.date && filters.end === state.day.date));
    exportButton.disabled = !result.rows.length;
  }
  form.addEventListener('submit',(event) => {event.preventDefault();search();});
  form.addEventListener('change',(event) => {
    if (event.target.name && event.target.name !== 'query' && form.checkValidity()) search();
  });
  history.addEventListener('click',(event) => {
    if (event.target.closest('[data-history-today]')) {
      form.elements.start.value = state.day.date;
      if (form.elements.end) form.elements.end.value = '';
      search();
      return;
    }
    const page = event.target.closest('[data-history-page]');
    if (page && !page.disabled) {
      result ??= getTicketHistory(state,filters,api);
      results.innerHTML = renderRows(result,filters,state,api,Number(page.dataset.historyPage));
      results.focus();
      results.scrollIntoView({block:'start'});
      return;
    }
    if (!event.target.closest('[data-history-export]')) return;
    result ??= getTicketHistory(state,filters,api);
    if (!result.rows.length) return;
    const url = URL.createObjectURL(new Blob([buildTicketHistoryCsv(result)],{type:'text/csv;charset=utf-8'}));
    const link = document.createElement('a');
    link.href = url;
    link.download = `np-pos-伝票履歴-${filters.start}_${filters.end}.csv`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url),10_000);
  });
}
