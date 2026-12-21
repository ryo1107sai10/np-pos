const searchableName = (text) => text.normalize('NFKC').toLocaleLowerCase('ja').replace(/\s+/gu,'');
const clockTime = new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});

export function workOptions(content,{icon,openOptions},key,label) {
  if (!content.trim()) return '';
  return `<details class="report-options work-options" data-work-options="${key}"${openOptions?.has(key) ? ' open' : ''}>
    <summary aria-label="${label}">その他${icon('chevron-down',16)}</summary><div class="report-options-body">${content}</div></details>`;
}

export function renderPunchCard({date,name,entry,status,control}, {escape}) {
  return `<section class="lr-panel work-punch" aria-label="今日の打刻">
    <div><h2>今日の打刻</h2><p>${escape(name)} · 営業日 ${escape(date)}</p><strong>${status}</strong>
      ${Number.isFinite(entry?.clockInAt) ? `<p>出勤 ${entry.date && entry.date !== date ? `${escape(entry.date)} ` : ''}${clockTime.format(entry.clockInAt)}${Number.isFinite(entry.clockOutAt) ? ` · 退勤 ${clockTime.format(entry.clockOutAt)}` : ''}</p>` : ''}
    </div>${control}</section>`;
}

export function renderPayrollSelection({month,selected,people,staff=false,maxMonth,periodAction=''}, {escape,nameQuery=''}) {
  const personAttr=staff ? 'data-staff-payroll-person' : 'data-payroll-cast';
  const monthAttr=staff ? 'data-staff-payroll-month' : 'data-payroll-month';
  const choices=people.map(({id,name,enabled})=>`<option value="${escape(id)}"${id===selected ? ' selected' : ''}>${escape(name)}${enabled===false ? (staff ? '（退職済み）' : '（非表示）') : ''}</option>`).join('');
  const empty='<option value="">担当者未登録</option>';
  return `<section class="lr-period-tools work-pay-selection" aria-label="給与の対象" data-pay-selection>
    <div class="work-pay-fields">
      <label class="field"><span>名前で絞り込む</span><input type="search" data-pay-name name="payrollNameSearch" maxlength="80"
        placeholder="${staff ? 'スタッフ名' : 'キャスト名'}" autocomplete="off" value="${escape(nameQuery)}"></label>
      <label class="field"><span>${staff ? '勤務者' : 'キャスト'}</span><select ${personAttr} data-pay-people data-selected="${escape(selected ?? '')}">${choices || empty}</select></label>
      <label class="field"><span>給与月</span><input type="month" ${monthAttr} value="${escape(month)}"${maxMonth ? ` max="${escape(maxMonth)}"` : ''} required></label>
      ${periodAction}
    </div>
    <template data-pay-choices>${choices || empty}</template>
    <p class="field-help" data-pay-name-status role="status" hidden></p></section>`;
}

export function filterPayrollNames(root,query) {
  const select=root?.querySelector('[data-pay-people]');
  if (!select) return;
  const selected=select.dataset.selected;
  const source=[...root.querySelector('[data-pay-choices]').content.querySelectorAll('option')];
  const name=searchableName(query);
  const matches=name ? source.filter(option=>option.value && searchableName(option.textContent).includes(name)) : source;
  const selection=source.find(option=>option.value===selected);
  const filtered=[...matches];
  if (selection && !matches.includes(selection)) filtered.unshift(selection);
  const options=filtered.map(option=>option.cloneNode(true));
  if (!options.length) {
    const empty=root.ownerDocument.createElement('option');
    empty.textContent='一致する名前がありません';
    empty.value='';
    options.push(empty);
  }
  select.replaceChildren(...options);
  select.value=selected;
  const status=root.querySelector('[data-pay-name-status]');
  status.hidden=!name;
  status.textContent=name ? `候補 ${matches.length}人${selection && !matches.includes(selection) ? ' · 現在の選択を表示中' : ''}` : '';
}
