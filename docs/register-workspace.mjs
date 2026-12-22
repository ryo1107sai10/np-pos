import {isReportDate} from './report-period.mjs';
import {cashDisclosure} from './cash-workspace.mjs';

export const registerHistoryLimit = 12;

export function registerAmount(value,yen,{signed=false}={}) {
  if (!Number.isSafeInteger(value)) return '—';
  return (value < 0 ? '−' : signed && value > 0 ? '+' : '')+yen(Math.abs(value));
}

export function registerDifferenceStatus(difference) {
  if (!Number.isSafeInteger(difference)) return {label:'未照合',className:''};
  if (difference === 0) return {label:'一致',className:'np-register-match'};
  return {label:difference < 0 ? '不足' : '過剰',className:'np-register-variance'};
}

export function renderRegisterBalances(record,{yen},{live=false,compact=false}={}) {
  const {label,className} = registerDifferenceStatus(record.discrepancy);
  return `<dl class="np-register-balances">
    <div><dt>理論残高</dt><dd>${registerAmount(record.expectedCash,yen)}</dd></div>
    <div><dt>実残高</dt><dd${live?' data-register-actual':''}>${registerAmount(record.actualCash,yen)}</dd></div>
    <div${live?' id="cash-close-difference"':''} class="np-register-delta${className?' '+className:''}">
      <dt>差額</dt><dd${live?' role="status"':''}>${registerAmount(record.discrepancy,yen,{signed:true})}</dd>
      ${compact?'':`<small${live?' data-register-variance-label':''}>${label}</small>`}</div>
  </dl>`;
}

export function registerBlockers(tickets) {
  return tickets.filter(({status})=>status==='open'||status==='paid');
}

export function renderRegisterEntry(record,{button,canClose,blockers=[]}) {
  if(record.status!=='open'||!Number.isSafeInteger(record.expectedCash)||!canClose)return '';
  const counts = [['open','未会計'],['paid','退店待ち']].map(([status,label])=>{
    const count=blockers.filter(ticket=>ticket.status===status).length;
    return count?`${label} ${count}件`:'';
  }).filter(Boolean);
  return `<div class="np-register-entry">
    ${counts.length?`<p class="np-register-blockers">${counts.join(' ／ ')}</p>`:''}
    ${button(counts.length?'未完了の伝票を確認':'実残高を入力する','close',
      {glyph:'checkout',tone:'primary',data:'data-register-entry'})}</div>`;
}

export function registerStatus(record) {
  const closed = record.status!=='open'&&Number.isSafeInteger(record.actualCash);
  return `<span class="np-register-status"${closed?' data-closed':''}>${record.status==='open'?'締め前':closed?'締め済み':'締め記録なし'}</span>`;
}

export function renderRegisterHistoryRow(record,api,{archived=false,listItem=false}={}) {
  const {escape,button,canCorrect,canAudit,openOptions} = api;
  const date = escape(record.date);
  const actions = (canCorrect && Number.isSafeInteger(record.expectedCash) ? button('実残高を訂正',archived?'archive-register-correct':'correct-register-count',{id:record.date,tone:'secondary'}) : '')
    + (canAudit ? button('締めの操作履歴','audit-log',{id:record.date,data:'data-register-audit="true"',tone:'quiet'}) : '');
  const tag = listItem?'li':'section';
  return `<${tag} class="np-register-day" data-register-day="${date}">
    <header><time datetime="${date}">${date}</time><span>締め済み</span></header>
    ${renderRegisterBalances(record,api,{compact:true})}
    ${record.reason ? `<p class="np-register-note">${record.discrepancy?'差額理由':'締めメモ'}　${escape(record.reason)}</p>` : ''}
    ${cashDisclosure('register-row-'+date,'その他',actions?`<div class="np-cash-actions">${actions}</div>`:'',{...api,openOptions})}
  </${tag}>`;
}

export function renderRegisterWorkspace({today,closedDays,archiveDates,date,limit},api) {
  const {escape,button,icon,historyAvailable,historyNotice,canOpenReports} = api;
  const rows = archiveDates ? archiveDates.map(date=>({date})) : closedDays;
  const matches = rows.filter(row=>isReportDate(row.date) && (!date || row.date === date))
    .sort((a,b)=>b.date.localeCompare(a.date));
  const records = (historyAvailable?matches.slice(0,limit):[]).map(record=>archiveDates
    ? `<li class="np-register-day"><header><time datetime="${escape(record.date)}">${escape(record.date)}</time>
      ${button('締め結果を確認','archive-register-open',{id:record.date,tone:'secondary',glyph:'chevron-right',data:`aria-label="${escape(record.date)}の締め結果を確認"`})}</header></li>`
    : renderRegisterHistoryRow(record,api,{listItem:true})).join('');
  return `<div class="lr-view np-register-workspace">
    <section class="np-register-overview" aria-label="本営業日のレジ締め">
      <header><h2 tabindex="-1" data-register-result>${icon('wallet',18)}本営業日のレジ締め</h2>${registerStatus(today)}</header>
      <p class="np-register-note">営業日 <time datetime="${escape(today.date)}">${escape(today.date)}</time></p>
      ${renderRegisterBalances(today,api)}
      <div class="report-register-actions">${renderRegisterEntry(today,api)}
      ${canOpenReports ? button('日報へ戻る','navigate',{id:'reports',tone:'quiet',glyph:'arrow-left'}) : ''}</div>
    </section>
    <section class="np-register-history" aria-label="締め履歴">
      <header><h2>締め履歴</h2>${historyAvailable ? `<span role="status">${matches.length}件</span>` : ''}</header>
      ${historyAvailable ? `<div class="np-register-search">
        <label class="field"><span>営業日で絞り込む</span><input type="date" name="registerHistoryDate" value="${escape(date)}" max="${escape(today.date)}"></label>
        ${date ? button('絞り込みを解除','register-history-clear',{tone:'quiet'}) : ''}
      </div>
      ${records ? `<ul class="np-register-days">${records}</ul>` : `<p class="np-cash-empty" role="status">${date?'指定した営業日の締め履歴はありません。':'締め履歴はまだありません。'}</p>`}
      ${matches.length > limit ? button('さらに表示','register-history-more',{tone:'secondary'}) : ''}`
        : `<p class="np-cash-empty">${escape(historyNotice)}</p>`}
    </section>
  </div>`;
}
