import { isValidShiftBatch, listShifts, shiftBatchLimit, shiftPeriod } from './shifts.mjs';
import { workOptions } from './work-pay-ui.mjs';

const modes = { day:'日別',week:'週別',month:'月別' };
const statuses = { requested:'勤務希望',confirmed:'確定' };
const dayLabel = new Intl.DateTimeFormat('ja-JP',{timeZone:'UTC',month:'numeric',day:'numeric',weekday:'short'});

function timeValue(minute) {
  return `${String(Math.floor(minute / 60) % 24).padStart(2,'0')}:${String(minute % 60).padStart(2,'0')}`;
}

function peopleById(state) {
  return new Map([...(state.archivedCast ?? []),...state.cast].map((person) => [person.id,person.name]));
}

function shiftTime(shift) {
  return `${timeValue(shift.startMinute)}–${shift.endMinute >= 1_440 ? '翌 ' : ''}${timeValue(shift.endMinute)}`;
}

function shiftRows(rows,people,api) {
  const {escape,icon,button}=api;
  if (!rows.length) return '<p class="np-shift-empty">登録されたシフトはありません。</p>';
  return `<ul class="np-shift-list">${rows.map(shift=>{
    const name=escape(people.get(shift.castId) ?? shift.castId);
    const edit=button?.('シフトを編集','shift-edit',{id:shift.id,glyph:'edit'}) ?? '';
    const review=shift.status==='requested' ? button?.('確認・承認','shift-approve',{
      id:shift.id,tone:'primary',data:`aria-label="${name}の勤務希望を確認・承認"`
    }) ?? '' : '';
    return `<li class="np-shift-row" data-shift-id="${escape(shift.id)}">
      <div class="np-shift-person"><strong>${name}</strong><span class="np-shift-time">${shiftTime(shift)}</span>
        ${shift.note ? `<small>${escape(shift.note)}</small>` : ''}</div>
      <span class="np-shift-status${shift.status==='confirmed' ? ' np-shift-confirmed' : ''}">${statuses[shift.status]}</span>
      ${review ? `<div class="np-shift-review">${review}</div>` : ''}
      ${edit ? workOptions(`<div class="ops-actions">${edit}</div>`,api,`shift-${escape(shift.id)}`,`${name}のシフトのその他`) : ''}
    </li>`;
  }).join('')}</ul>`;
}

export function renderShifts(state,api) {
  const {today=state.day.date,date=today,mode='week',query='',requestsOnly=false,dateSelected=false,escape,icon,button,listPage=0}=api;
  const period=shiftPeriod(date,mode);
  const people=peopleById(state);
  const requests=(state.shifts ?? []).filter(({status})=>status==='requested');
  const candidates=requestsOnly && !dateSelected ? requests.slice().sort((a,b)=>
    Number(a.date<today)-Number(b.date<today) || a.date.localeCompare(b.date) || a.startMinute-b.startMinute) : listShifts(state,period);
  const words=query.normalize('NFKC').toLowerCase().trim().split(/\s+/u).filter(Boolean);
  const selected=candidates.filter(shift=>(!requestsOnly || shift.status==='requested') &&
    words.every(word=>String(people.get(shift.castId) ?? '').normalize('NFKC').toLowerCase().replace(/\s+/gu,'').includes(word)));
  const dashboard=!requestsOnly && mode==='week' && date===today;
  const ordered=dashboard ? [...selected.filter(shift=>shift.date===today),...selected.filter(shift=>shift.date!==today)] : selected;
  const limit=30,last=Math.max(0,Math.ceil(ordered.length/limit)-1),page=Math.min(last,Math.max(0,listPage));
  const visible=ordered.slice(page*limit,(page+1)*limit);
  const todayRows=dashboard ? visible.filter(shift=>shift.date===today) : [];
  const byDate=new Map();
  for (const record of visible) {
    if (dashboard && record.date===today) continue;
    const group=byDate.get(record.date) ?? [];
    group.push(record);
    byDate.set(record.date,group);
  }
  const groupList=[...byDate].map(([day,shifts])=>`<section class="np-shift-day"><header>
    <h3><time datetime="${escape(day)}">${dayLabel.format(new Date(day))}</time></h3></header>${shiftRows(shifts,people,api)}</section>`).join('');
  const range=period.start===period.end ? escape(period.start) : `${escape(period.start)} 〜 ${escape(period.end)}`;
  const title=requestsOnly ? '勤務希望の確認' : dashboard ? '今週のシフト' : '指定日のシフト';
  const writeOptions=(button?.('シフトを登録','shift-new',{glyph:'plus',data:`data-date="${escape(date)}"`}) ?? '')
    +(button?.('シフトを一括登録','shift-batch',{glyph:'calendar',data:`data-date="${escape(date)}"`}) ?? '');
  const sample=!state.shifts?.length && api.demo ? button?.('シフトのサンプルを試す','demo-shifts',{glyph:'calendar'}) ?? '' : '';
  const pager=last ? `<div class="np-shift-page">${page ? button?.('前の30件','shift-page',{id:page-1}) ?? '' : ''}
    <span>${page+1} / ${last+1}</span>${page<last ? button?.('次の30件','shift-page',{id:page+1}) ?? '' : ''}</div>` : '';
  return `<section class="np-shifts" aria-label="シフト管理">
    <div class="np-shift-toolbar">
      <label class="field np-shift-search"><span class="sr-only">スタッフ名で検索</span><input type="search" name="shiftSearch" maxlength="80" value="${escape(query)}"
        placeholder="スタッフ名で検索" autocomplete="off"></label>
      <div class="np-shift-date-tools">
        <label class="field"><span class="sr-only">表示の基準日</span><input type="date" data-shift-date value="${escape(date)}" required></label>
        ${button?.('今日・今週','shift-today',{tone:'secondary',data:`aria-pressed="${dashboard}"`}) ?? ''}
      </div>
      <div class="np-shift-quick">${button?.(`勤務希望 ${requests.length}件`,'shift-requests',
        {glyph:'calendar',tone:requests.length && !requestsOnly ? 'primary' : 'secondary',data:`aria-pressed="${requestsOnly}"`}) ?? ''}${sample}</div>
    </div>
    ${writeOptions ? workOptions(`<div class="ops-actions">${writeOptions}</div>`,api,'shift-board','シフト管理のその他') : ''}
    ${dashboard && (page===0 || todayRows.length) ? `<section class="np-shift-day np-shift-today" aria-label="今日のシフト"><header><h2>今日のシフト</h2>
      <time datetime="${escape(today)}">${dayLabel.format(new Date(today))}</time></header>${shiftRows(todayRows,people,api)}</section>` : ''}
    <section class="np-shift-overview" aria-label="${title}"><div class="np-shift-summary"><h2>${title}</h2>
      <p role="status">${requestsOnly && !dateSelected ? '' : `${range} · `}${selected.length}件${dashboard ? '（今日を含む）' : ''}</p></div>
      ${groupList ? `<div class="np-shift-days">${groupList}</div>` : `<p class="np-shift-empty">${dashboard && todayRows.length
        ? '今週のほかのシフトはありません。' : '条件に一致するシフトはありません。'}</p>`}${pager}</section>
    ${(!requestsOnly || dateSelected) ? `<div class="np-shift-period-tools">
      <div class="seg" role="group" aria-label="表示期間">${Object.entries(modes).map(([id,label])=>
        button?.(label,'shift-period',{id,data:`aria-pressed="${id===mode}"`}) ?? '').join('')}</div>
      ${button?.('前の期間','shift-navigate',{data:`data-date="${escape(period.previous)}"`}) ?? ''}
      ${button?.('次の期間','shift-navigate',{data:`data-date="${escape(period.next)}"`}) ?? ''}</div>` : ''}
  </section>`;
}

export function renderShiftReview(state,shift,{escape}) {
  if (!shift || shift.status!=='requested') return '<p class="form-copy">確認できる勤務希望がありません。</p>';
  const name=escape(peopleById(state).get(shift.castId) ?? shift.castId);
  return `<dl class="lr-money-list"><div><dt>キャスト</dt><dd>${name}</dd></div>
    <div><dt>営業日</dt><dd>${escape(shift.date)}</dd></div><div><dt>希望時刻</dt><dd>${shiftTime(shift)}</dd></div></dl>
    ${shift.note ? `<p class="form-copy">${escape(shift.note)}</p>` : ''}
    <p class="field-help">勤務希望の日時をそのまま確定します。</p>`;
}

export function renderShiftBatch(state,{date,escape}) {
  const people=state.cast.filter(person=>person.enabled!==false);
  return `<div class="np-shift-editor"><p class="form-copy">選択したキャストに同じ日時の確定シフトを登録します。</p>
    <div class="form-grid"><label class="field"><span>営業日</span><input type="date" name="shiftDate" value="${escape(date)}" required></label>
    <label class="field"><span>開始時刻</span><input type="time" name="shiftStart" value="20:00" required></label>
    <label class="field"><span>終了時刻</span><input type="time" name="shiftEnd" value="01:00" required></label></div>
    <label class="np-shift-overnight"><input type="checkbox" name="shiftOvernight" checked>終了は翌日</label>
    <fieldset class="choices"><legend>登録するキャスト（最大${shiftBatchLimit}人）</legend><div class="np-shift-people">
      ${people.map(({id,name})=>`<label class="inline-check"><input type="checkbox" name="batchShiftCast" value="${escape(id)}">${escape(name)}</label>`).join('')}</div></fieldset>
    <label class="field"><span>メモ（任意）</span><input type="text" name="shiftNote" maxlength="120"></label></div>`;
}

export function readShiftBatch(data) {
  const {date,startMinute,endMinute,note}=readShiftForm(data);
  const command={type:'saveShiftBatch',date,startMinute,endMinute,note,castIds:data.getAll('batchShiftCast')};
  if (!isValidShiftBatch(command)) throw new Error(`登録するキャストを1〜${shiftBatchLimit}人選択してください。`);
  return command;
}

export function renderShiftEditor(state,{shiftId,date = state.day.date,escape}) {
  const current = (state.shifts ?? []).find(({id}) => id === shiftId);
  const people = state.cast.filter(({enabled}) => enabled !== false);
  if (current && !people.some(({id}) => id === current.castId)) {
    const person = peopleById(state).get(current.castId);
    if (person) people.push({id:current.castId,name:person});
  }
  const options = people.map(({id,name}) =>
    `<option value="${escape(id)}"${current?.castId === id ? ' selected' : ''}>${escape(name)}</option>`).join('');
  return `<div class="np-shift-editor">
    <div class="form-grid">
      <label class="field"><span>キャスト</span><select name="shiftCastId" required>${options || '<option value="">キャストを登録してください</option>'}</select></label>
      <label class="field"><span>営業日</span><input type="date" name="shiftDate" value="${escape(current?.date ?? date)}" required></label>
      <label class="field"><span>開始時刻</span><input type="time" name="shiftStart" value="${timeValue(current?.startMinute ?? 1_200)}" required></label>
      <label class="field"><span>終了時刻</span><input type="time" name="shiftEnd" value="${timeValue(current?.endMinute ?? 1_500)}" required></label>
    </div>
    <label class="np-shift-overnight"><input type="checkbox" name="shiftOvernight"${(current?.endMinute ?? 1_500) >= 1_440 ? ' checked' : ''}>終了は翌日</label>
    <label class="field"><span>状態</span><select name="shiftStatus">${Object.entries(statuses).map(([key,label]) =>
      `<option value="${key}"${current?.status === key ? ' selected' : ''}>${label}</option>`).join('')}</select></label>
    <label class="field"><span>メモ（任意）</span><input type="text" name="shiftNote" maxlength="120" value="${escape(current?.note ?? '')}"></label>
    ${current ? `<button type="button" class="btn btn-danger" data-action="shift-remove" data-id="${escape(current.id)}">シフトを削除</button>` : ''}
  </div>`;
}

function parseTime(value) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value ?? '');
  if (!match) throw new Error('開始時刻と終了時刻を入力してください。');
  return (Number(match[1]) * 60) + Number(match[2]);
}

export function readShiftForm(form) {
  const fields = form instanceof FormData ? form : new FormData(form);
  const startMinute = parseTime(fields.get('shiftStart'));
  const endMinute = parseTime(fields.get('shiftEnd')) + (fields.has('shiftOvernight') ? 1_440 : 0);
  if (endMinute <= startMinute || endMinute - startMinute > 1_440) throw new Error('終了時刻が開始時刻より後になるように、時刻と翌日指定を確認してください。');
  return {castId:fields.get('shiftCastId'),date:fields.get('shiftDate'),startMinute,endMinute,status:fields.get('shiftStatus'),note:fields.get('shiftNote') ?? ''};
}
