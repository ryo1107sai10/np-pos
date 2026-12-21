import { bookedTableConflict, floorQueueStatusLabels, floorQueueVisitLabels, isActiveBooking } from './floor-queue.mjs';
import { businessDate, getRegisterSettings, operationBusinessDate, registerCutoff } from './register-config.mjs';

const fmt = new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const clock = new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const jstValue = at => new Date(at + 9*3600_000).toISOString().slice(0,16);
const minute = 60_000;
export const bookingTimeLabel = at => clock.format(at);
const bookingNameKey = value => value.normalize('NFKC').toLowerCase().replace(/\s+/gu,'');

function bookingLabel(booking,{escape,tableName}) {
  const period = booking.kind === 'reservation'
    ? fmt.formatRange(booking.startAt,booking.endAt)
    : `受付 ${clock.format(booking.arrivedAt)}`;
  const tables = booking.tableIds.map(tableName).join('・');
  return `<div class="np-booking-identity"><strong>${escape(booking.alias)} ・ ${booking.guests}名${booking.visitType==='vip'?' / VIP':''}</strong>
    <small>${escape(period)}${tables?` · ${escape(tables)}`:''}</small>${booking.note?`<small>${escape(booking.note)}</small>`:''}</div>`;
}

export function renderFloorQueueResults(state,selectedDate,api,now=Date.now()) {
  const {escape,button,tableName,query='',history}=api;
  const all=state.floorBookings ?? [];
  const selected=all.filter(row=>row.date===selectedDate);
  const waiting=selected.filter(row=>row.status==='waiting').sort((a,b)=>a.arrivedAt-b.arrivedAt||a.createdAt-b.createdAt||a.id.localeCompare(b.id));
  const booked=selected.filter(row=>row.status==='reserved').sort((a,b)=>a.startAt-b.startAt);
  const ids=new Set(selected.map(row=>row.id));
  const completed=[...selected.filter(row=>!isActiveBooking(row)),...(history?.records??[]).filter(row=>row.date===selectedDate&&!ids.has(row.id))]
    .sort((a,b)=>b.updatedAt-a.updatedAt);
  const nameKey=bookingNameKey(query);
  const matches=row=>!nameKey||bookingNameKey(row.alias).includes(nameKey);
  const today=selectedDate===operationBusinessDate(state,now);
  const older=today?all.filter(row=>row.date<selectedDate&&row.status==='reserved'&&matches(row))
    .sort((a,b)=>b.startAt-a.startAt):[];
  const available=state.day.status==='open'&&selectedDate===state.day.date;
  const occupied=new Set(state.tickets.filter(row=>['open','paid'].includes(row.status)).flatMap(row=>row.tableIds));
  const hasVacancy=state.tables.some(table=>!occupied.has(table.id));
  const renderRow=(row,position)=>{
    const active=isActiveBooking(row);
    const operational=available&&row.date===state.day.date;
    const arrive=operational&&row.status==='reserved'
      ? button('来店を受付','floor-booking-arrive',{id:row.id,tone:'primary'}) : '';
    const seat=operational&&active
      ? button('卓へご案内','floor-booking-seat',{id:row.id,tone:row.status==='waiting'?'primary':'secondary',disabled:!hasVacancy}) : '';
    const edit=active?button(row.kind==='reservation'?'予約を変更':'受付を変更','floor-booking-edit',{id:row.id,tone:'secondary'}):'';
    const close=active?button(row.status==='reserved'?'予約をキャンセル':'待機を終了','floor-booking-close',{id:row.id,tone:'secondary'}):'';
    return `<li class="np-booking-row" data-booking-row="${escape(row.id)}">
      <div class="np-booking-main">${bookingLabel(row,api)}
        <span class="np-booking-status" data-status="${row.status}">${position===undefined?floorQueueStatusLabels[row.status]:`待ち ${position}番`}</span></div>
      ${row.status==='waiting'? `<small class="np-booking-meta">待機 ${Math.max(0,Math.floor((now-row.arrivedAt)/minute))}分</small>`:''}
      ${row.status==='reserved'&&now>=row.endAt?'<p class="np-booking-alert">予約時間経過</p>':''}
      ${active&&bookedTableConflict(state,row,now)?'<p class="np-booking-alert">指定卓と利用が重複</p>':''}
      ${row.status==='seated'?`<small class="np-booking-meta">伝票 No. ${row.ticketNumber} · ${escape(row.seatedTableIds.map(tableName).join('・'))} · ${clock.format(row.seatedAt)}</small>`:''}
      ${row.closedReason?`<small class="np-booking-meta">終了理由　${escape(row.closedReason)}</small>`:''}
      ${arrive||seat?`<div class="np-booking-actions">${arrive}${seat}</div>`:''}
      ${edit||close?`<details class="np-booking-more"><summary aria-label="${escape(row.alias)}のその他">その他</summary><div class="np-booking-actions">${edit}${close}</div></details>`:''}
      </li>`;
  };
  const section=(heading,rows,empty,extra='')=>{
    const visible=rows.map((row,index)=>matches(row)?renderRow(row,row.status==='waiting'?index+1:undefined):'').filter(Boolean);
    return `<section class="np-booking-section" aria-label="${heading}"><header><h3>${heading}</h3><span>${visible.length}組</span></header>
      ${visible.length?`<ul class="np-booking-list">${visible.join('')}</ul>`:`<p class="np-booking-empty">${nameKey?'名前が一致する記録はありません。':empty}</p>`}${extra}</section>`;
  };
  const fetching=history?.loading?'<p class="np-booking-empty" role="status">履歴を取得中…</p>':'';
  const error=history?.error?`<p class="np-booking-empty" role="alert">${escape(history.error)}</p>`:'';
  const more=history?.nextAfter!=null?button('さらに過去の履歴を取得','floor-booking-more',{tone:'secondary',disabled:history.loading}):'';
  const retry=history?.error&&!more?button('履歴を再取得','floor-queue-retry',{tone:'secondary'}):'';
  return `<div class="np-booking-current">
    ${section(today?'今日の来店待ち':'指定日の来店待ち',waiting,'案内を待っているお客様はいません。')}
    ${section(today?'今日の予約':'指定日の予約',booked,'未受付の予約はありません。')}</div>
    ${available&&!hasVacancy&&selected.some(row=>isActiveBooking(row)&&matches(row))?'<p class="np-booking-empty">空席ができると卓へご案内できます。</p>':''}
    ${section('受付・終了履歴',completed,history?.loading?'履歴を読み込んでいます。':'案内済み・終了の記録はありません。',
      fetching+error+(more||retry?`<div class="np-booking-pagination">${nameKey&&more?'<span>取得済みの履歴を検索しています。</span>':''}${more||retry}</div>`:''))}
    ${older.length?`<details class="np-booking-older"><summary>以前の営業日の未処理予約（${older.length}組）</summary>${section('未処理の予約',older,'')}</details>`:''}`;
}

export function renderFloorQueue(state,selectedDate,api,now=Date.now()) {
  const {escape,button,query='',demo=false}=api;
  const today=operationBusinessDate(state,now);
  const currentDay=selectedDate===today;
  const available=state.day.status==='open';
  const sample=demo&&!(state.floorBookings??[]).length
    ? button('予約のサンプルを試す','demo-bookings',{tone:'quiet'}) : '';
  return `<div class="np-booking-board">
    <div class="np-booking-actions np-booking-primary">
      ${button('予約を登録','floor-booking-new',{glyph:'plus',tone:'primary'})}
      ${button('待機客を受付','floor-wait-new',{glyph:'users',tone:'secondary',disabled:!available})}
    </div>
    ${currentDay&&state.day.status!=='open'?'<p class="np-booking-empty">来店受付と卓への案内は開店後に操作できます。</p>':''}
    <div class="np-booking-filters">
      <label class="field"><span class="sr-only">顧客名で検索</span><input type="search" name="floorQueueSearch" value="${escape(query)}"
        maxlength="80" autocomplete="off" placeholder="顧客名で検索"></label>
      <div class="np-booking-date"><label class="field"><span>営業日</span><input name="floorQueueDate" type="date" value="${escape(selectedDate)}" required></label>
        ${button('今日','floor-queue-today',{tone:'secondary',data:`aria-pressed="${currentDay}"`})}</div>
    </div>
    ${sample}
    <div class="np-booking-results" data-booking-results>${renderFloorQueueResults(state,selectedDate,api,now)}</div></div>`;
}

export function renderFloorBookingEditor(state,{booking,kind,selectedDate},api,now=Date.now()) {
  const {escape,button}=api;
  const cutoff=registerCutoff(state);
  const opening=Date.parse(`${selectedDate}T${getRegisterSettings(state).hoursStart}:00+09:00`);
  const openingOnDate=businessDate(opening,cutoff)===selectedDate?opening:opening+24*60*minute;
  const upcoming=Math.ceil((now+30*minute)/(5*minute))*5*minute;
  const defaultStart=businessDate(upcoming,cutoff)===selectedDate?Math.max(upcoming,openingOnDate):openingOnDate;
  const start=booking?.startAt ?? defaultStart;
  const end=booking?.endAt ?? start+60*minute;
  const isReservation=kind==='reservation';
  const timeLocked=booking?.status==='waiting';
  const reserved=booking?.tableIds ?? [];
  return `<div class="np-booking-editor">
    <div class="form-grid"><label class="field"><span>代表者・呼び名</span><input name="bookingAlias" maxlength="60" value="${escape(booking?.alias??'')}" placeholder="例　予約の代表者名" required></label>
    <label class="field"><span>人数</span><input name="bookingGuests" type="number" min="1" max="100" step="1" value="${booking?.guests??2}" required inputmode="numeric"></label></div>
    ${isReservation?`<div class="form-grid"><label class="field"><span>予約開始（日本時間）</span><input name="bookingStart" type="datetime-local" required value="${jstValue(start)}"${timeLocked?' readonly':''}></label>
      <label class="field"><span>予定終了（日本時間）</span><input name="bookingEnd" type="datetime-local" required value="${jstValue(end)}"${timeLocked?' readonly':''}></label></div>`:''}
    <details class="np-booking-form-options"${booking?.visitType==='vip'||booking?.note||reserved.length?' open':''}><summary>利用区分・メモ${isReservation?'・指定卓':''}</summary>
      <label class="field"><span>利用区分</span><select name="bookingVisitType">${Object.entries(floorQueueVisitLabels).map(([key,label])=>`<option value="${key}"${key===(booking?.visitType??'standard')?' selected':''}>${label}</option>`).join('')}</select><small>VIP料金は案内時に初回セットから選べます。</small></label>
      ${isReservation?`<fieldset class="choices"><legend>確保予定の卓（任意、複数可）</legend><div class="choice-grid">${state.tables.map(table=>`<label class="choice"><input type="checkbox" name="bookingTableIds" value="${escape(table.id)}"${reserved.includes(table.id)?' checked':''}><span><strong>${escape(table.name)}</strong><small>${escape(table.area)} · 定員${table.capacity}名</small></span></label>`).join('')}</div></fieldset>`:''}
      <label class="field"><span>受付メモ（任意）</span><input name="bookingNote" maxlength="160" value="${escape(booking?.note??'')}" placeholder="例　VIP席を希望"></label>
    </details>
    ${button('予約・待機一覧へ戻る','floor-queue',{tone:'quiet'})}</div>`;
}

export function renderFloorBookingClose(booking,api,now=Date.now()) {
  return `<div class="np-booking-row">${bookingLabel(booking,api)}</div><label class="field"><span>終了区分</span><select name="bookingStatus" required>
    ${booking.status==='reserved'?`<option value="cancelled">予約取消</option>${now>=booking.endAt?'<option value="noShow">来店なし</option>':''}`:'<option value="left">案内せず待機終了</option>'}</select></label>
    <label class="field"><span>理由</span><input name="bookingReason" maxlength="120" required placeholder="終了・取消の理由"></label>
    <p class="field-help">理由は履歴と操作ログに残ります。</p>
    ${api.button('予約・待機一覧へ戻る','floor-queue',{tone:'quiet'})}`;
}
