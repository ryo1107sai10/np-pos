import { businessDate, registerCutoff } from './register-config.mjs';

const minute = 60_000;
const maxRows = 20_000;
const maxAdvance = 366 * 24 * 60 * minute;
const activeStatuses = new Set(['reserved','waiting']);
const finalStatuses = new Set(['seated','cancelled','noShow','left']);
const commands = new Set(['saveFloorBooking','markFloorBookingArrival','closeFloorBooking']);
export const floorQueueStatusLabels = Object.freeze({reserved:'予約済み',waiting:'待機中',seated:'ご案内済み',cancelled:'予約取消',noShow:'来店なし',left:'待機終了'});
export const floorQueueVisitLabels = Object.freeze({standard:'通常',vip:'VIP'});
const id = (v) => typeof v === 'string' && v.length > 0 && v.length <= 128 && v.trim() === v && !/[\p{Cc}\u2028\u2029]/u.test(v);
const time = (v) => Number.isSafeInteger(v) && v >= 0 && v <= 253402300799999;
const text = (v,n,required = false) => typeof v === 'string' && v.length <= n && v === v.trim() && (!required || v.length > 0) && !/[\p{Cc}\u2028\u2029]/u.test(v);
const normalizedText = (v) => typeof v === 'string' ? v.trim().normalize('NFC') : v;
const date = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0,10) === v;
const party = (v) => Number.isInteger(v) && v >= 1 && v <= 100;
const tableIds = (v) => Array.isArray(v) && v.length <= 100 && v.every(id) && new Set(v).size === v.length;
const interval = (a,b) => time(a) && time(b) && b > a && b - a <= 24 * 60 * minute;
const visit = (v) => Object.hasOwn(floorQueueVisitLabels,v);
const overlap = (a,b,c,d) => a < d && c < b;
const check = (condition,message) => { if (!condition) throw new Error(message); };

export function isFloorBookingCommand(type) { return commands.has(type); }
export function getFloorBooking(state,bookingId) { return (state.floorBookings ?? []).find(({id}) => id === bookingId); }
export function isActiveBooking(row) { return activeStatuses.has(row?.status); }

export function isValidFloorBookingCommand(action) {
  if (!action || !commands.has(action.type)) return false;
  if (action.type === 'saveFloorBooking') {
    const {bookingId,kind,alias,guests,visitType,note,tableIds:tables,startAt,endAt} = action;
    return (bookingId === undefined || id(bookingId)) && ['reservation','walkIn'].includes(kind)
      && text(normalizedText(alias),60,true) && party(guests) && visit(visitType) && text(normalizedText(note ?? ''),160)
      && tableIds(tables) && (kind === 'reservation' ? interval(startAt,endAt) : startAt === undefined && endAt === undefined && tables.length === 0);
  }
  return id(action.bookingId) && (action.type === 'markFloorBookingArrival' ||
    ['cancelled','noShow','left'].includes(action.status) && text(normalizedText(action.reason),120,true));
}

function validateTables(tables, booking) {
  const linked = booking.tableIds.map((tableId) => tables.find((table) => table.id === tableId));
  check(linked.every(Boolean),'予約の指定卓が見つかりません。');
  check(!linked.length || linked.reduce((sum,t) => sum + t.capacity,0) >= booking.guests,'予約人数が指定卓の合計定員を超えています。');
}

function claims(row) { return isActiveBooking(row) && row.kind === 'reservation' && row.tableIds.length > 0; }
export function assertReservationAvailability(state,ids,startAt,endAt,ignoreBookingId) {
  const conflicting = (state.floorBookings ?? []).find(row => claims(row) && row.id !== ignoreBookingId
    && overlap(startAt,endAt,row.startAt,row.endAt) && row.tableIds.some(id => ids.includes(id)));
  check(!conflicting,'指定卓に時間の重なる予約があります。先に予約の卓変更・取消を行うか、別の卓を選択してください。');
}

export function assertBookingLayout(state, tables) {
  for (const row of state.floorBookings ?? []) if (claims(row)) validateTables(tables,row);
}

export function applyFloorBooking(state,action,now,actor,allocateId) {
  check(['admin','manager','staff'].includes(actor.role),'予約・待機を操作する権限がありません。');
  check(isValidFloorBookingCommand(action),'予約・待機の入力内容を確認してください。');
  const rows = state.floorBookings ??= [];
  const old = action.bookingId && getFloorBooking(state,action.bookingId);
  if (action.bookingId) check(isActiveBooking(old),'処理済みの予約・待機は変更できません。最新の状態をご確認ください。');
  if (action.type === 'saveFloorBooking') {
    const {kind,guests,visitType,startAt,endAt} = action;
    check(!old || old.kind === kind,'予約・待機の種別は変更できません。');
    if (kind === 'walkIn') check(state.day.status === 'open' && (!old || old.date === state.day.date),'現在の営業日で待機受付を行ってください。');
    if (kind === 'reservation') {
      check((old?.startAt === startAt || startAt >= now - 24 * 60 * minute) && startAt <= now + maxAdvance,'予約日時は過去24時間から1年以内を選択してください。');
      check(!old || old.status !== 'waiting' || old.startAt === startAt && old.endAt === endAt,'来店済みの予約日時は変更できません。');
    }
    const row = {id:old?.id ?? allocateId('booking'),kind,status:old?.status ?? (kind === 'walkIn' ? 'waiting' : 'reserved'),
      date:kind === 'reservation' ? (old?.startAt === startAt ? old.date : businessDate(startAt,registerCutoff(state))) : state.day.date,
      alias:normalizedText(action.alias),guests,visitType,note:normalizedText(action.note ?? ''),tableIds:[...action.tableIds],
      ...(kind === 'reservation' && {startAt,endAt}),createdAt:old?.createdAt ?? now,updatedAt:Math.max(old?.updatedAt ?? now,now),
      ...(kind === 'walkIn' ? {arrivedAt:old?.arrivedAt ?? now} : old?.arrivedAt !== undefined ? {arrivedAt:old.arrivedAt} : {})};
    validateTables(state.tables,row);
    if (kind === 'reservation') assertReservationAvailability(state,row.tableIds,startAt,endAt,row.id);
    if (old) rows[rows.indexOf(old)] = row;
    else {
      check(rows.length < maxRows,'予約履歴の保存件数上限に達しました。管理者に連絡してください。');
      check(!rows.some(entry=>entry.id===row.id),'予約番号を発行できませんでした。管理者に連絡してください。');
      rows.push(row);
    }
    return;
  }
  if (action.type === 'markFloorBookingArrival') {
    check(old.status === 'reserved' && state.day.status === 'open' && old.date === state.day.date,'現在の営業日の未受付予約を選択してください。');
    old.status = 'waiting'; old.arrivedAt = Math.max(now,old.updatedAt); old.updatedAt = old.arrivedAt;
    return;
  }
  const eligible = old.status === 'reserved' ? (action.status === 'cancelled' || action.status === 'noShow' && now >= old.endAt)
    : action.status === 'left';
  check(eligible,'予約・待機の状態に合う終了区分を選択してください。来店なしは予約終了時刻後に記録できます。');
  old.status = action.status;
  old.closedReason = normalizedText(action.reason);
  old.closedAt = Math.max(now,old.updatedAt);
  old.updatedAt = old.closedAt;
}

export function prepareBookingSeat(state,action,actor) {
  if (action.floorBookingId === undefined) return null;
  check(['admin','manager','staff'].includes(actor?.role),'予約・待機を案内する権限がありません。');
  const booking = getFloorBooking(state,action.floorBookingId);
  check(isActiveBooking(booking) && booking.date === state.day.date,'現在の営業日の未案内の予約・待機を選択してください。');
  check(action.guests === booking.guests,'予約・待機の人数と異なります。先に予約・待機の人数を訂正してください。');
  return booking;
}

export function completeBookingSeat(booking,ticket,now) {
  if (!booking) return;
  booking.status = 'seated';
  const at=Math.max(now,booking.updatedAt);
  booking.arrivedAt ??= at;
  booking.seatedAt = at;
  booking.ticketId = ticket.id;
  booking.ticketNumber = ticket.number;
  booking.seatedTableIds = [...ticket.tableIds];
  booking.updatedAt = at;
  ticket.floorBookingId = booking.id;
}

export function expireDayWaitlist(state,now) {
  for (const row of state.floorBookings ?? []) {
    if (row.status !== 'waiting' || row.date !== state.day.date) continue;
    row.status = 'left'; row.closedReason = '閉店時に未案内の待機を終了';
    row.closedAt = Math.max(now,row.updatedAt); row.updatedAt = row.closedAt;
  }
}

export function bookingForTable(state,tableId,now = Date.now()) {
  return (state.floorBookings ?? []).filter(row => claims(row) && row.tableIds.includes(tableId) && row.endAt > now)
    .sort((a,b) => a.startAt - b.startAt)[0] ?? null;
}

export function bookedTableConflict(state,booking,now = Date.now()) {
  return booking.tableIds.some(tableId => state.tickets.some(t => ['open','paid'].includes(t.status) && t.tableIds.includes(tableId)
    && (t.status === 'paid' || Math.max(t.endsAt,now + minute) > booking.startAt)));
}

export function isValidFloorBookingsSnapshot(state,tickets) {
  const rows = state.floorBookings ?? [];
  if (!Array.isArray(rows) || rows.length > maxRows) return false;
  const ids = new Set(), ticketIds = new Set();
  const historicTables = new Set([...state.tables,...(state.archivedTables ?? [])].map(t=>t.id));
  try {
    for (const row of rows) {
      const common = row && id(row.id) && !ids.has(row.id) && ['reservation','walkIn'].includes(row.kind) && date(row.date)
        && text(row.alias,60,true) && party(row.guests) && visit(row.visitType) && text(row.note,160) && tableIds(row.tableIds)
        && time(row.createdAt) && time(row.updatedAt) && row.updatedAt >= row.createdAt;
      if (!common || !row.tableIds.every(id=>historicTables.has(id)) || !Object.hasOwn(floorQueueStatusLabels,row.status)) return false;
      const baseFields = ['id','kind','status','date','alias','guests','visitType','note','tableIds','createdAt','updatedAt'];
      if (row.kind === 'reservation') {
        if (!interval(row.startAt,row.endAt)) return false;
        baseFields.push('startAt','endAt');
      } else if (row.status === 'reserved' || row.status === 'cancelled' || row.status === 'noShow' || row.tableIds.length) return false;
      if (row.arrivedAt !== undefined) {
        if (!time(row.arrivedAt) || row.arrivedAt < row.createdAt || row.arrivedAt > row.updatedAt) return false;
        baseFields.push('arrivedAt');
      }
      if (['waiting','seated','left'].includes(row.status) !== (row.arrivedAt !== undefined)) return false;
      if (claims(row)) validateTables(state.tables,row);
      if (row.status === 'seated') {
        if (!time(row.seatedAt) || row.seatedAt < row.arrivedAt || row.seatedAt > row.updatedAt || !id(row.ticketId)
          || ticketIds.has(row.ticketId) || !Number.isSafeInteger(row.ticketNumber) || row.ticketNumber < 1 || !tableIds(row.seatedTableIds)
          || !row.seatedTableIds.length || !row.seatedTableIds.every(id=>historicTables.has(id))
          || !tickets.some(t=>t.id===row.ticketId && t.number===row.ticketNumber && t.floorBookingId===row.id)) return false;
        ticketIds.add(row.ticketId); baseFields.push('seatedAt','ticketId','ticketNumber','seatedTableIds');
      } else if (finalStatuses.has(row.status)) {
        if (!time(row.closedAt) || row.closedAt < row.createdAt || row.closedAt > row.updatedAt || !text(row.closedReason,120,true)) return false;
        baseFields.push('closedAt','closedReason');
      }
      if (Object.keys(row).some(key=>!baseFields.includes(key))) return false;
      ids.add(row.id);
    }
    const byId = new Map(rows.map(row=>[row.id,row]));
    if (!tickets.every(t=>t.floorBookingId === undefined || byId.get(t.floorBookingId)?.ticketId === t.id)) return false;
    // Validate every active table claim without an O(total history²) scan.
    const windows = new Map();
    for (const row of rows.filter(claims)) for (const tableId of row.tableIds) {
      const list = windows.get(tableId) ?? []; list.push(row); windows.set(tableId,list);
    }
    for (const list of windows.values()) {
      list.sort((a,b)=>a.startAt-b.startAt); let end=-1;
      for (const row of list) { if (row.startAt < end) return false; end=row.endAt; }
    }
    return true;
  } catch { return false; }
}
