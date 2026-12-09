import { bookedTableConflict, floorQueueStatusLabels, floorQueueVisitLabels, isActiveBooking } from './floor-queue.mjs';

const fmt = new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const clock = new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const jstValue = at => new Date(at + 9*3600_000).toISOString().slice(0,16);
const minute = 60_000;
export const bookingTimeLabel = at => clock.format(at);

function bookingLabel(booking,api) {
  const {escape,tableName} = api;
  const period = booking.kind === 'reservation' ? `${fmt.format(booking.startAt)} 〜 ${fmt.format(booking.endAt)}` : `受付 ${fmt.format(booking.arrivedAt)}`;
  const tables = booking.tableIds.map(tableName).join('・') || '卓未指定';
  return `<span><strong>${escape(booking.alias)} ・ ${booking.guests}名 ${booking.visitType==='vip'?' / VIP':''}</strong><small>${escape(period)} · ${escape(tables)} · ${floorQueueStatusLabels[booking.status]}</small>${booking.note?`<small>${escape(booking.note)}</small>`:''}</span>`;
}

export function renderFloorQueue(state,selectedDate,api,now=Date.now()) {
  const {escape,button,tableName}=api;
  const all=state.floorBookings ?? [];
  const selected=all.filter(row=>row.date===selectedDate);
  const waiting=selected.filter(row=>row.status==='waiting').sort((a,b)=>a.arrivedAt-b.arrivedAt||a.createdAt-b.createdAt||a.id.localeCompare(b.id));
  const booked=selected.filter(row=>row.status==='reserved').sort((a,b)=>a.startAt-b.startAt);
  const history=[...selected.filter(row=>!isActiveBooking(row)),...(api.history?.records??[]).filter(row=>!selected.some(s=>s.id===row.id))].sort((a,b)=>b.updatedAt-a.updatedAt);
  const older=all.filter(row=>row.date<state.day.date && row.status==='reserved' && row.date!==selectedDate).sort((a,b)=>b.startAt-a.startAt);
  const available=state.day.status==='open' && selectedDate===state.day.date;
  const hasVacancy=state.tables.some(table=>!state.tickets.some(t=>['open','paid'].includes(t.status)&&t.tableIds.includes(table.id)));
  const makeButton=(label,action,row,extra={})=>button(label,action,{id:row.id,tone:'secondary',...extra});
  const renderRow=(row,index=null)=>`<li>${index===null?'':`<span class="pill pill-available">待機 ${index+1}番</span>`}${bookingLabel(row,api)}
    ${row.status==='waiting'? `<small>待機 ${Math.max(0,Math.floor((now-row.arrivedAt)/minute))}分</small>`:''}
    ${row.status==='reserved'&&now>=row.endAt?'<span class="pill pill-overtime">予約時間経過</span>':''}
    ${bookedTableConflict(state,row,now)&&isActiveBooking(row)?'<span class="pill pill-overtime">指定卓と利用が重複</span>':''}
    ${row.status==='seated'?`<small>伝票 No. ${row.ticketNumber} · ${escape(row.seatedTableIds.map(tableName).join('・'))} · ${fmt.format(row.seatedAt)}</small>`:''}
    ${row.closedReason?`<small>終了理由：${escape(row.closedReason)}</small>`:''}
    ${isActiveBooking(row)?`<div class="ops-actions">
      ${row.status==='reserved'&&available&&row.date===state.day.date?makeButton('来店を受付','floor-booking-arrive',row):''}
      ${available&&row.date===state.day.date?makeButton('卓へご案内','floor-booking-seat',row,{disabled:!hasVacancy}):''}
      ${makeButton('編集','floor-booking-edit',row,{tone:'quiet'})}${makeButton('終了・取消','floor-booking-close',row,{tone:'quiet'})}</div>`:''}</li>`;
  const section=(heading,rows,waitingList=false)=>`<section class="rotation-section"><h3>${heading}（${rows.length}組）</h3>${rows.length?`<ul class="rotation-list">${rows.map((row,index)=>renderRow(row,waitingList?index:null)).join('')}</ul>`:'<p class="field-help">該当する記録はありません。</p>'}</section>`;
  return `<div class="form-grid"><label class="field"><span>営業日</span><input name="floorQueueDate" type="date" value="${escape(selectedDate)}" required></label></div>
    <p class="field-help">予約日時は日本時間で登録し、店舗の営業日切替時刻に基づいて表示します。待機は受付順です。予約の卓は確保予定のため、延長中の利用と重なる場合は卓変更してください。</p>
    <div class="ops-actions">${button('予約を登録','floor-booking-new',{glyph:'plus',tone:'secondary'})}${button('待機客を受付','floor-wait-new',{glyph:'users',tone:'secondary',disabled:!available})}</div>
    ${section('待機中',waiting,true)}${section('未受付の予約',booked)}${section('受付・終了履歴',history)}${api.history?.loading?'<p role="status">履歴を取得中…</p>':''}${api.history?.error?`<p role="alert">${escape(api.history.error)}</p>`:''}${api.history?.nextAfter!=null?button('さらに過去の履歴を取得','floor-booking-more',{tone:'secondary',disabled:api.history.loading}):''}
    ${older.length?`<details><summary>以前の営業日の未処理予約（${older.length}組）</summary>${section('未処理の予約',older)}</details>`:''}`;
}

export function renderFloorBookingEditor(state,{booking,kind,selectedDate},api,now=Date.now()) {
  const {escape,button}=api;
  const defaultStart=Math.max(Math.ceil((now+30*minute)/(5*minute))*5*minute,Date.parse(`${selectedDate}T20:00:00+09:00`)||0);
  const start=booking?.startAt ?? defaultStart;
  const end=booking?.endAt ?? start+60*minute;
  const isReservation=kind==='reservation';
  const timeLocked=booking?.status==='waiting';
  const reserved=booking?.tableIds ?? [];
  return `<p class="form-copy">${isReservation?'来店予定と滞在予定を記録します。卓を指定しなくても登録できます。':'来店したお客様を受付順に管理します。卓へご案内するまで初回料金は発生しません。'}</p>
    <div class="form-grid"><label class="field"><span>代表者・呼び名</span><input name="bookingAlias" maxlength="60" value="${escape(booking?.alias??'')}" placeholder="例：予約の代表者名" required></label>
    <label class="field"><span>人数</span><input name="bookingGuests" type="number" min="1" max="100" step="1" value="${booking?.guests??2}" required inputmode="numeric"></label></div>
    <label class="field"><span>利用区分</span><select name="bookingVisitType">${Object.entries(floorQueueVisitLabels).map(([key,label])=>`<option value="${key}"${key===(booking?.visitType??'standard')?' selected':''}>${label}</option>`).join('')}</select><small>VIPの希望を記録します。VIP料金は案内時に初回セットから選んでください。</small></label>
    ${isReservation?`<div class="form-grid"><label class="field"><span>予約開始（日本時間）</span><input name="bookingStart" type="datetime-local" required value="${jstValue(start)}"${timeLocked?' readonly':''}></label><label class="field"><span>予定終了（日本時間）</span><input name="bookingEnd" type="datetime-local" required value="${jstValue(end)}"${timeLocked?' readonly':''}></label></div>
      <fieldset class="choices"><legend>確保予定の卓（任意、複数可）</legend><div class="choice-grid">${state.tables.map(table=>`<label class="choice"><input type="checkbox" name="bookingTableIds" value="${escape(table.id)}"${reserved.includes(table.id)?' checked':''}><span><strong>${escape(table.name)}</strong><small>${escape(table.area)} · 定員${table.capacity}名</small></span></label>`).join('')}</div></fieldset>`:''}
    <label class="field"><span>受付メモ（任意）</span><input name="bookingNote" maxlength="160" value="${escape(booking?.note??'')}" placeholder="例：VIP席を希望"><small>連絡先などの個人情報は顧客管理に保存してください。</small></label>
    <div class="ops-actions">${button('予約・待機一覧へ戻る','floor-queue',{data:`data-queue-date="${escape(selectedDate)}"`,tone:'quiet'})}</div>`;
}

export function renderFloorBookingClose(booking,api,now=Date.now()) {
  return `<div class="rotation-list">${bookingLabel(booking,api)}</div><label class="field"><span>終了区分</span><select name="bookingStatus" required>${booking.status==='reserved'?`<option value="cancelled">予約取消</option>${now>=booking.endAt?'<option value="noShow">来店なし</option>':''}`:'<option value="left">案内せず待機終了</option>'}</select></label>
    <label class="field"><span>理由</span><input name="bookingReason" maxlength="120" required placeholder="終了・取消の理由"></label><p class="field-help">履歴と操作ログに残ります。取消した予約の卓は、予約による重複チェックの対象外になります。</p>`;
}
