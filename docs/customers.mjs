import { reassignSettledTicketReceivable } from './receivables.mjs';
import { roleAllowsAction } from './role-policy.mjs';
import { replaceCustomerRotationNgs, rotationNgConflictForCustomer, rotationNgConflictForTicket, rotationNgIdsForCustomer } from './rotation-ng.mjs';

const settled = new Set(['paid', 'departed']);
const editors = new Set(['admin', 'manager']);
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
export const customerWeekdays = ['月', '火', '水', '木', '金', '土', '日'];
export const customerPhotoMax = 12_000;
export const customerAnniversaryLimit = 10;
export const bottleKeepLimit = 30;
const oneDay = 86_400_000;

export function isCustomerPhoto(value) {
  return value === undefined || value === '' || (typeof value === 'string' && value.length <= customerPhotoMax
    && /^data:image\/(?:jpeg|webp|png);base64,(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(value)
    && value.length >= 40);
}

function check(condition, message) {
  if (!condition) throw new Error(message);
}

function record(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function profileText(value, max, label, required = false) {
  check(value == null || typeof value === 'string', `${label}を確認してください。`);
  const text = (value ?? '').trim();
  check(text.length <= max && (!required || text.length > 0), `${label}を${max}字以内で入力してください。`);
  return text;
}

function isCalendarDate(value) {
  if (typeof value !== 'string' || !datePattern.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function calendarDate(value, label) {
  const text = profileText(value, 10, label);
  check(!text || isCalendarDate(text), `${label}を確認してください。`);
  return text;
}

function anniversaryKey({monthDay,label}) {
  return `${monthDay}:${label}`;
}

export function isCustomerAnniversaries(value) {
  return value === undefined || (Array.isArray(value) && value.length <= customerAnniversaryLimit
    && value.every((entry) => record(entry) && typeof entry.monthDay === 'string' && isCalendarDate(`2000-${entry.monthDay}`)
      && typeof entry.label === 'string' && entry.label.length <= 50 && entry.label.trim() === entry.label && entry.label.length > 0)
    && new Set(value.map(anniversaryKey)).size === value.length);
}

export function getCustomerNotices(state, today) {
  if (!isCalendarDate(today)) return [];
  const day = 86_400_000;
  const start = Date.parse(today);
  const through = new Date(start + 7 * day).toISOString().slice(0,10);
  const years = new Set([today.slice(0,4),through.slice(0,4)]);
  const notices = [];
  for (const customer of state.customers ?? []) {
    if (customer.restricted) continue;
    const add = (kind, label, date) => notices.push({customerId:customer.id, customerName:customer.name,
      kind, label, date, daysUntil:(Date.parse(date) - start) / day});
    const annual = (kind, label, monthDay) => {
      for (const year of years) {
        const date = `${year}-${monthDay}`;
        if (date >= today && date <= through && isCalendarDate(date)) add(kind,label,date);
      }
    };
    if (isCalendarDate(customer.birthday)) annual('birthday','誕生日',customer.birthday.slice(5));
    for (const {label,monthDay} of customer.anniversaries ?? []) annual('anniversary',label,monthDay);
    for (const bottle of customer.bottleKeeps ?? []) {
      if (bottle.quantity > 0 && isCalendarDate(bottle.expiresAt) && bottle.expiresAt <= through) {
        add('bottle',bottle.name,bottle.expiresAt);
      }
    }
  }
  return notices.sort((a,b) => Number(a.daysUntil < 0) - Number(b.daysUntil < 0)
    || Math.abs(a.daysUntil) - Math.abs(b.daysUntil) || a.customerName.localeCompare(b.customerName,'ja'));
}

function bottleRecord(entry) {
  check(record(entry) && Number.isFinite(entry.quantity) && entry.quantity >= 0 && entry.quantity <= 1_000_000,
    'ボトルの残量を確認してください。');
  check(isCustomerPhoto(entry.photo), 'ボトルの画像を確認してください。');
  return {name:profileText(entry.name,60,'ボトル名',true),quantity:entry.quantity,
    unit:profileText(entry.unit,12,'残量の単位'),expiresAt:calendarDate(entry.expiresAt,'期限'),
    ...(entry.photo?{photo:entry.photo}:{})};
}

function bottleRecords(value) {
  const bottles = value ?? [];
  check(Array.isArray(bottles) && bottles.length <= bottleKeepLimit, 'ボトルキープは30件以内で登録できます。');
  return bottles.map(bottleRecord);
}

export function bottleKeepFacts(bottle) {
  return bottle?{name:bottle.name,quantity:bottle.quantity,unit:bottle.unit??'',expiresAt:bottle.expiresAt??''}:null;
}

function applyBottleOperation(state, customer, {bottleOperation:operation,customer:fields}, actor, now) {
  check(customer&&record(operation)&&record(fields)&&!Object.keys(fields).length,'対象の顧客とボトルを確認してください。');
  const {kind,slot,expected,reason}=operation;
  check(['register','update','correct','discard'].includes(kind)
    && roleAllowsAction(state,actor.role,'bottle-'+kind,actor.profileId),'ボトルを操作する権限がありません。');
  const rows=customer.bottleKeeps??=[];
  if(kind==='register'){
    check(rows.length<bottleKeepLimit,'ボトルキープは30件以内で登録できます。');
    const bottle=bottleRecord(operation.bottle);
    check(bottle.quantity>0,'登録する残量は0より大きくしてください。');
    customer.bottleKeeps=[...rows,bottle];
  }else{
    const current=Number.isSafeInteger(slot)&&slot>=0?rows[slot]:null;
    check(current&&record(expected)&&Object.entries(bottleKeepFacts(current)).every(([key,value])=>expected[key]===value),
      'ボトルの情報が更新されました。最新の一覧を開き直してください。');
    if(kind==='correct'||kind==='discard')profileText(reason,120,'訂正・廃棄の理由',true);
    if(kind==='discard')rows.splice(slot,1);
    else if(kind==='update'){
      const {quantity}=bottleRecord({...current,quantity:operation.quantity});
      check(quantity!==current.quantity,'変更後の残量を入力してください。');
      current.quantity=quantity;
    }else{
      const amended=bottleRecord({...current,...operation.bottle,photo:current.photo,quantity:current.quantity});
      check(['name','unit','expiresAt'].some(key=>amended[key]!==bottleKeepFacts(current)[key]),'変更する銘柄・単位・期限を入力してください。');
      Object.assign(current,amended);
    }
  }
  customer.updatedAt=now;
}

export function findCustomer(state, id) {
  return id ? (state.customers ?? []).find((entry) => entry.id === id) : undefined;
}

export function customerName(state, id) {
  return findCustomer(state, id)?.name ?? '';
}

function comparable(value) {
  const text = typeof value === 'string' ? value : '';
  return text.normalize('NFKC').toLowerCase().replace(/[ァ-ヶ]/g,
    (katakana) => String.fromCharCode(katakana.charCodeAt(0) - 0x60));
}

export function getBottleKeepRows(customers, today, query='') {
  const start=isCalendarDate(today)?Date.parse(today):NaN;
  const words=comparable(query).trim().split(/\s+/u).filter(Boolean);
  const rows=(customers??[]).filter(customer=>!customer.restricted&&!customer.npCustomerStub).flatMap(customer=>
    (customer.bottleKeeps??[]).flatMap((bottle,slot)=>{
      if(words.length){
        const key=[customer.name,customer.kana,bottle.name].map(comparable).join(' ');
        if(!words.every(word=>key.includes(word)))return [];
      }
      const until=isCalendarDate(bottle.expiresAt)?(Date.parse(bottle.expiresAt)-start)/oneDay:Infinity;
      const priority=bottle.quantity<=0?3:until<0?0:until<=7?1:2;
      return [{customer,bottle,slot,until,priority}];
    }));
  return rows.sort((a,b)=>a.priority-b.priority || Math.abs(a.until)-Math.abs(b.until)
    || a.customer.name.localeCompare(b.customer.name,'ja') || a.slot-b.slot);
}

export function searchCustomers(state, query = '') {
  const normalized = comparable(query).trim();
  const terms = normalized.split(/\s+/).filter(Boolean);
  const phoneDigits = (value) => value.replace(/\D/g, '');
  const phoneTerms = /^[+().\d\sー‐‑–—−-]+$/u;
  const number = phoneTerms.test(normalized) ? phoneDigits(normalized) : '';
  return (state.customers ?? []).filter((customer) => {
    const names = [customer.name, customer.kana, ...(customer.tags ?? []).map((tag) => `#${tag}`)]
      .map((name) => comparable(name).replace(/\s+/g, ''));
    const phone = phoneDigits(comparable(customer.phone));
    if (number) return phone.includes(number) || names.some((name) => name.includes(terms.join('')));
    return terms.every((term) => names.some((name) => name.includes(term))
      || (phoneTerms.test(term) && phoneDigits(term) && phone.includes(phoneDigits(term))));
  });
}

export function getCustomerDirectory(state, query, filters, today) {
  const customers = searchCustomers(state, query).filter(({restricted}) => !restricted);
  const rows = new Map(customers.map((customer) => [customer.id, {customer, visits:0, totalSales:0,
    lastVisit:'', casts:new Set(), bottleExpiry:'', lapsed:false}]));
  for (const {ticket,date} of ticketSnapshots(state)) {
    if (!date || !['open','paid','departed'].includes(ticket.status)) continue;
    for (const id of ticket.companionCustomerIds ?? []) {
      const companion = rows.get(id);
      if (!companion) continue;
      companion.visits++;
      if (date > companion.lastVisit) companion.lastVisit = date;
    }
    const row = rows.get(ticket.customerId);
    if (!row) continue;
    row.visits++;
    if (date > row.lastVisit) row.lastVisit = date;
    if (settled.has(ticket.status)) row.totalSales += ticket.settlement?.total ?? 0;
    for (const line of ticket.lines ?? []) {
      if (line.category !== '指名' || line.cancelledAt != null) continue;
      for (const id of line.castIds ?? []) row.casts.add(id);
    }
  }
  const day = today ? Date.parse(today) : NaN;
  const inSevenDays = Number.isFinite(day) ? new Date(day + 7 * 86400000).toISOString().slice(0,10) : '';
  for (const row of rows.values()) {
    row.lapsed = row.visits >= 2 && day - Date.parse(row.lastVisit) >= 30 * 86400000;
    row.bottleExpiry = (row.customer.bottleKeeps ?? []).filter(({quantity,expiresAt}) =>
      quantity > 0 && expiresAt && expiresAt <= inSevenDays).map(({expiresAt}) => expiresAt).sort()[0] ?? '';
  }
  const result = [...rows.values()].filter(({customer,lastVisit,casts,bottleExpiry,lapsed}) => (
    (!filters.birthdayMonth || customer.birthday?.slice(5,7) === filters.birthdayMonth)
    && (!filters.visitFrom || lastVisit >= filters.visitFrom)
    && (!filters.visitTo || (lastVisit && lastVisit <= filters.visitTo))
    && (!filters.nomination || casts.has(filters.nomination))
    && (!filters.dayOff || customer.daysOff?.includes(filters.dayOff))
    && (filters.status !== 'bottle' || bottleExpiry)
    && (filters.status !== 'inactive' || lapsed)
  ));
  if (filters.sort === 'sales') result.sort((a,b) => b.totalSales - a.totalSales);
  if (filters.sort === 'visits') result.sort((a,b) => b.visits - a.visits);
  return result;
}

function ticketSnapshots(state) {
  const snapshots = new Map();
  for (const ticket of state.tickets ?? []) snapshots.set(ticket.id, { ticket, date: state.day?.date });
  for (const day of state.closedDays ?? []) {
    for (const ticket of day.ticketSnapshots ?? []) {
      if (!snapshots.has(ticket.id)) snapshots.set(ticket.id, { ticket, date: day.date });
    }
  }
  for (const cancellation of state.cancelledSettlements ?? []) {
    if (cancellation.receipt && !snapshots.has(cancellation.ticketId)) {
      snapshots.set(cancellation.ticketId, {
        ticket: { ...cancellation.receipt, status: 'cancelled' }, date: cancellation.date,
      });
    }
  }
  return [...snapshots.values()].sort((a, b) => (b.ticket.createdAt ?? 0) - (a.ticket.createdAt ?? 0));
}

export function findSettledCustomerTicket(state, ticketId) {
  if (typeof ticketId !== 'string' || !ticketId) return undefined;
  const current = state.tickets.find(({ id }) => id === ticketId);
  if (current) return settled.has(current.status) ? { ticket: current, date: state.day.date } : undefined;
  for (const day of state.closedDays ?? []) {
    const ticket = day.ticketSnapshots?.find(({ id }) => id === ticketId);
    if (ticket) return settled.has(ticket.status) ? { ticket, date: day.date } : undefined;
  }
}

export function isAssignedCustomer(_state, customer, actorId) {
  return Boolean(actorId && customer?.createdByUid === actorId);
}

function visitRecord(state, { ticket, date }) {
  const labels = ticket.tableLabels ?? [...new Set(ticket.tableIds?.length ? ticket.tableIds :
    (ticket.tableHistory ?? []).map(({ tableId }) => tableId))].map((id) =>
    state.tables.find((table) => table.id === id)?.name ?? state.archivedTables?.find((table) => table.id === id)?.name ?? id);
  return { id: ticket.id, date, at: ticket.createdAt, number: ticket.number, tableLabels: labels,
    status: ticket.status, total: settled.has(ticket.status) ? ticket.settlement?.total ?? 0 : 0,
    customer: ticket.customer ?? '' };
}

export function listUnlinkedVisits(state) {
  return ticketSnapshots(state).filter(({ ticket }) => !ticket.customerId && ticket.status !== 'void' && ticket.customer?.trim())
    .map((entry) => visitRecord(state, entry));
}

export function getCustomerDetail(state, id) {
  const customer = findCustomer(state, id);
  if (!customer || customer.restricted) return null;
  const entries = ticketSnapshots(state).filter(({ ticket }) => ticket.status !== 'void'
    && (ticket.customerId === id || ticket.companionCustomerIds?.includes(id)));
  const visits = entries.map((entry) => {
    const visit = visitRecord(state,entry);
    return entry.ticket.customerId === id ? visit : {...visit,companion:true,total:0,customer:''};
  });
  const castById = new Map([...(state.archivedCast ?? []), ...(state.cast ?? [])].map(({id, name}) => [id, name]));
  const nominations = entries.filter(({ticket})=>ticket.customerId === id).flatMap(({ ticket, date }) => (ticket.lines ?? [])
    .filter((line) => line.category === '指名' && line.cancelledAt == null)
    .flatMap((line) => (line.castIds ?? []).map((castId, index) => ({ id: `${line.id}:${castId}`, ticketId: ticket.id,
      number: ticket.number, date, at: line.createdAt, name: line.name, castId,
      castName: line.castNames?.[index] ?? castById.get(castId) ?? castId })))).sort((a, b) => (b.at ?? 0) - (a.at ?? 0));
  const preferred = (state.cast ?? []).find((person) => person.id === customer.castId && person.enabled !== false);
  const preferredCast = preferred ? {id: preferred.id, name: preferred.name} : null;
  return { customer, visits, nominations, totalSales: visits.reduce((sum, visit) => sum + visit.total, 0),
    lastNomination: nominations[0] ?? null, preferredCast };
}

export function getReturningCustomerCastSuggestions(state, id, {
  before = Infinity, people = state.cast ?? [],
} = {}) {
  const customer = findCustomer(state, id);
  if (!customer || customer.restricted) return [];

  let previousIds = [];
  for (const {ticket} of ticketSnapshots(state)) {
    if (ticket.customerId !== id || !settled.has(ticket.status) || (ticket.settledAt ?? ticket.createdAt ?? 0) > before) continue;
    const lastNomination = ticket.lines?.findLast((line) => line.category === '指名' && line.cancelledAt == null
      && line.menuId !== 'nominationExtra' && !line.extensionGroupId && line.castIds?.length);
    if (!lastNomination) continue;
    previousIds = lastNomination.castIds;
    break;
  }

  const active = new Map(people.filter(({enabled}) => enabled !== false).map((person) => [person.id,person]));
  const suggestions = [customer.castId,...previousIds].filter((castId) => active.has(castId));
  return [...new Set(suggestions)].map((castId) => ({id:castId,name:active.get(castId).name,
    assigned:castId === customer.castId, nominated:previousIds.includes(castId)}));
}

function customerInput(state, incoming, previous) {
  check(record(incoming), '顧客情報を確認してください。');
  const fields = { ...previous, ...incoming };
  const phone = profileText(fields.phone, 32, '電話番号');
  check(!phone || /^[+()\d\p{Zs}ー－-]+$/u.test(phone.normalize('NFKC'))
    && /\d/.test(phone.normalize('NFKC')), '電話番号を確認してください。');
  const castId = profileText(fields.castId, 100, '担当キャスト');
  check(!castId || castId === previous?.castId || (state.cast ?? []).some((person) => person.id === castId && person.enabled !== false),
    '担当キャストを確認してください。');
  const creditLimit = fields.creditLimit ?? 0;
  check(Number.isSafeInteger(creditLimit) && creditLimit >= 0 && creditLimit <= 100_000_000, '売掛上限を円単位で入力してください。');
  check((fields.flagged === undefined || typeof fields.flagged === 'boolean')
    && (fields.creditEnabled === undefined || typeof fields.creditEnabled === 'boolean'), '顧客区分を確認してください。');
  const email = profileText(fields.email, 254, 'メールアドレス');
  check(!email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email), 'メールアドレスを確認してください。');
  const receiptRecipient = profileText(fields.receiptRecipient, 80, '領収書の宛名');
  const daysOff = fields.daysOff ?? [];
  check(Array.isArray(daysOff) && daysOff.every((day) => customerWeekdays.includes(day))
    && daysOff.length === new Set(daysOff).size, 'お休みの曜日を確認してください。');
  const tags = fields.tags ?? [];
  check(Array.isArray(tags) && tags.length <= 15, 'タグは15件以内で登録できます。');
  const cleanedTags = [...new Set(tags.map((tag) => profileText(tag, 27, 'タグ', true).replace(/^#+/, '')))].filter(Boolean);
  const castIds = new Set([...(state.cast ?? []),...(state.archivedCast ?? [])].map(({id})=>id));
  const ngIds = (value,label,fallback) => {
    const entries = value ?? fallback;
    check(Array.isArray(entries) && entries.length <= 200 && entries.every(id => typeof id === 'string' && castIds.has(id))
      && new Set(entries).size === entries.length, `${label}のキャストを確認してください。`);
    return [...entries];
  };
  const customerNgCastIds = ngIds(fields.customerNgCastIds,'お客様からのNG',previous ? rotationNgIdsForCustomer(state,previous.id,'customer') : []);
  const castNgCustomerIds = ngIds(fields.castNgCustomerIds,'キャストからのNG',previous ? rotationNgIdsForCustomer(state,previous.id,'cast') : []);
  check(isCustomerPhoto(fields.photo), '顧客写真を確認してください。');
  check(isCustomerAnniversaries(fields.anniversaries), '記念日は日付と50字以内の名前を、重複なしで10件まで登録できます。');
  return { name: profileText(fields.name, 60, '顧客名', true), kana: profileText(fields.kana, 60, 'ふりがな'), phone,
    birthday: calendarDate(fields.birthday, '誕生日'), castId, memo: profileText(fields.memo, 400, 'メモ'),
    flagged: fields.flagged === true, creditEnabled: fields.creditEnabled === true, creditLimit,
    bottleKeeps: bottleRecords(fields.bottleKeeps), ...(fields.anniversaries?.length && {anniversaries:fields.anniversaries.map(({monthDay,label})=>({monthDay,label}))}),
    ...(email && {email}), ...(receiptRecipient && {receiptRecipient}),
    ...(daysOff.length && {daysOff}), ...(cleanedTags.length && {tags:cleanedTags}), ...(fields.photo && {photo:fields.photo}),
    customerNgCastIds,castNgCustomerIds };
}

function writeCustomer(state, customer, previous, actor, now, allocateId) {
  const {customerNgCastIds,castNgCustomerIds,...profile} = customer;
  const row = { ...profile, id: previous?.id ?? allocateId(), createdByUid: previous ? previous.createdByUid ?? null : actor.id ?? null,
    createdAt: previous?.createdAt ?? now, updatedAt: now, firstVisitDate: previous?.firstVisitDate ?? '' };
  state.customers ??= [];
  if (previous) state.customers[state.customers.indexOf(previous)] = row;
  else state.customers.push(row);
  replaceCustomerRotationNgs(state,row.id,{customerNgCastIds,castNgCustomerIds},allocateId);
  return row;
}

function firstVisit(customer, date) {
  if (date && (!customer.firstVisitDate || customer.firstVisitDate > date)) customer.firstVisitDate = date;
}

export function isSeatCompanionSelection({customerId, companionCustomerIds: ids, guests}) {
  if (ids === undefined) return true;
  const validId = (id) => typeof id === 'string' && id.length > 0 && id.length <= 128;
  return Array.isArray(ids) && ids.length <= 20 && new Set(ids).size === ids.length
    && Array.from(ids).every((id) => validId(id) && id !== customerId)
    && (!ids.length || (validId(customerId) && Number.isInteger(guests) && guests > ids.length));
}

export function customerForSeat(state, action) {
  check(action.newCustomer == null, '新しいお客様は顧客管理から登録してください。');
  check(isSeatCompanionSelection(action), '代表のお客様と同席者を来店人数の範囲で選択してください。');
  if (!action.customerId) return {customer:String(action.customer ?? '').trim().slice(0, 60)};
  const customer = findCustomer(state, action.customerId);
  check(customer, '顧客が見つかりません。選び直してください。');
  const companions = (action.companionCustomerIds ?? []).map((id) => findCustomer(state,id));
  check(companions.every(Boolean), '同席者が見つかりません。選び直してください。');
  for (const person of [customer,...companions]) firstVisit(person,state.day.date);
  return { customer: customer.name, customerId: customer.id,
    ...(companions.length && {companionCustomerIds:companions.map(({id}) => id)}) };
}

function ticketCustomerTarget(state, customerId) {
  check(customerId === null || typeof customerId === 'string', '登録済みの顧客を選んでください。');
  const customer = findCustomer(state, customerId);
  check(customerId === null || customer, '顧客が見つかりません。選び直してください。');
  return customer;
}

function updateTicketCustomer(state, tickets, customer, date) {
  const previous = findCustomer(state, tickets[0].customerId);
  for (const ticket of tickets) {
    check(customer || !ticket.companionCustomerIds?.length, '代表のお客様を解除する前に同席者を解除してください。');
    ticket.customer = customer?.name ?? '';
    if (customer) {
      ticket.customerId = customer.id;
      if (ticket.companionCustomerIds) ticket.companionCustomerIds = ticket.companionCustomerIds.filter((id)=>id !== customer.id);
    }
    else delete ticket.customerId;
  }
  if (customer) firstVisit(customer, date);
  if (previous?.firstVisitDate === date) {
    previous.firstVisitDate = '';
    for (const { ticket: visit, date } of ticketSnapshots(state)) {
      if ((visit.customerId === previous.id || visit.companionCustomerIds?.includes(previous.id))
        && visit.status !== 'void') firstVisit(previous, date);
    }
  }
}

export function setTicketCompanion(state,ticket,action,actor) {
  check(['admin','manager','staff'].includes(actor.role),'同席者を変更する権限がありません。');
  updateTicketCompanion(state,[ticket],action,state.day.date);
}

function updateTicketCompanion(state,tickets,{customerId,mode},businessDate) {
  const [ticket] = tickets;
  check(ticket.customerId,'先に会計の代表となるお客様を選択してください。');
  const customer = ticketCustomerTarget(state,customerId);
  check(customer && customer.id !== ticket.customerId,'代表のお客様と異なる同席者を選択してください。');
  const ids = ticket.companionCustomerIds ?? [];
  if (mode === 'add') {
    check(!ids.includes(customer.id),'このお客様は同席者に登録済みです。');
    check(ids.length < Math.min(20,ticket.guests - 1),'参加人数に合わせて来店人数を変更してください。');
    const ngConflict = rotationNgConflictForTicket(state,ticket,[ticket.customerId,...ids,customer.id]);
    check(!ngConflict,ngConflict);
    for (const copy of tickets) copy.companionCustomerIds = [...ids,customer.id];
    firstVisit(customer,businessDate);
  } else {
    check(mode === 'remove' && ids.includes(customer.id),'登録済みの同席者を選択してください。');
    for (const copy of tickets) copy.companionCustomerIds = ids.filter((id)=>id !== customer.id);
    if (customer.firstVisitDate === businessDate) {
      customer.firstVisitDate = '';
      for (const {ticket:visit,date} of ticketSnapshots(state)) {
        if (visit.status !== 'void' && (visit.customerId === customer.id || visit.companionCustomerIds?.includes(customer.id))) {
          firstVisit(customer,date);
        }
      }
    }
  }
}

export function setTicketCustomer(state, ticket, { customerId }, actor) {
  check(['admin', 'manager', 'staff'].includes(actor.role), '伝票の顧客を変更する権限がありません。');
  const customer = ticketCustomerTarget(state, customerId);
  if (customer && ticket.customerId === customer.id) return;
  const ngConflict = rotationNgConflictForTicket(state,ticket,[customer?.id,...(ticket.companionCustomerIds ?? [])]);
  check(!ngConflict,ngConflict);
  updateTicketCustomer(state, [ticket], customer, state.day.date);
}

function settledTicketCopies(state,ticket,date) {
  const archive = state.closedDays?.find((day) => day.date === date)?.ticketSnapshots?.find(({ id }) => id === ticket.id);
  return archive && archive !== ticket ? [ticket, archive] : [ticket];
}

function correctSettledTicketCustomer(state, action) {
  profileText(action.reason, 120, '訂正理由', true);
  const entry = findSettledCustomerTicket(state, action.ticketId);
  check(entry, '会計済みの伝票を選んでください。');
  const { ticket, date } = entry;
  const customer = ticketCustomerTarget(state, action.customerId);
  if (customer ? ticket.customerId === customer.id : !ticket.customerId && !ticket.customer) return;

  reassignSettledTicketReceivable(state, ticket, date, action.customerId);
  updateTicketCustomer(state, settledTicketCopies(state,ticket,date), customer, date);
}

function rewriteTicketLinks(state, from, to) {
  const update = (ticket) => {
    if (ticket?.customerId === from) ticket.customerId = to;
    if (ticket?.companionCustomerIds) ticket.companionCustomerIds = [...new Set(ticket.companionCustomerIds
      .map((id)=>id === from ? to:id))].filter((id)=>id !== ticket.customerId);
  };
  (state.tickets ?? []).forEach(update);
  for (const day of state.closedDays ?? []) (day.ticketSnapshots ?? []).forEach(update);
  for (const cancellation of state.cancelledSettlements ?? []) update(cancellation.receipt);
  for (const loan of state.receivables ?? []) {
    if (loan.customerId === from) loan.customerId = to;
  }
}

function linkLegacyVisit(state, action, customer) {
  const entry = ticketSnapshots(state).find(({ticket}) => ticket.id === action.ticketId);
  check(entry && entry.ticket.status !== 'void' && !entry.ticket.customerId, '未登録の来店伝票を選んでください。');
  check(!settled.has(entry.ticket.status), '会計済みの伝票は訂正理由を入力して顧客を設定してください。');
  const attach = (ticket) => {
    if (ticket?.id === action.ticketId) ticket.customerId = customer.id;
  };
  (state.tickets ?? []).forEach(attach);
  for (const day of state.closedDays ?? []) (day.ticketSnapshots ?? []).forEach(attach);
  for (const cancellation of state.cancelledSettlements ?? []) attach(cancellation.receipt);
  firstVisit(customer, entry.date);
}

export function applyCustomerCommand(state, action, actor, now, allocateId) {
  if (action.type === 'saveCustomer') {
    check(editors.has(actor.role), '顧客情報を変更する権限がありません。');
    const previous = findCustomer(state, action.customerId);
    check(!action.customerId || previous, '顧客が見つかりません。');
    check(!previous || actor.role === 'admin' || isAssignedCustomer(state, previous, actor.id), '担当の顧客を選んでください。');
    if(action.bottleOperation!==undefined){
      applyBottleOperation(state,previous,action,actor,now);
      return;
    }
    const profile = customerInput(state, action.customer, previous);
    const ngConflict = previous && rotationNgConflictForCustomer(state,previous.id,profile);
    check(!ngConflict,ngConflict);
    if (previous && Object.hasOwn(action.customer,'bottleKeeps')
      && !roleAllowsAction(state,actor.role,'bottle-correct',actor.profileId)) {
      const saved=bottleRecords(previous.bottleKeeps);
      const metadata=({name,unit,expiresAt,photo})=>JSON.stringify([name,unit,expiresAt,photo]);
      check(saved.every((bottle,slot)=>profile.bottleKeeps[slot]&&metadata(bottle)===metadata(profile.bottleKeeps[slot])),
        'ボトルの訂正・廃棄には権限が必要です。');
    }
    check(actor.role === 'admin' || (profile.creditEnabled === (previous?.creditEnabled ?? false)
      && profile.creditLimit === (previous?.creditLimit ?? 0)), '売掛の可否と上限は店舗管理者が設定できます。');
    writeCustomer(state, profile, previous, actor, now, allocateId);
    return;
  }
  check(actor.role === 'admin', 'この操作には店舗管理者の権限が必要です。');
  if (action.type === 'correctSettledTicketCustomer') {
    correctSettledTicketCustomer(state, action);
    return;
  }
  if (action.type === 'correctSettledTicketCompanion') {
    profileText(action.reason, 120, '訂正理由', true);
    const entry = findSettledCustomerTicket(state, action.ticketId);
    check(entry, '会計済みの伝票を選んでください。');
    const {ticket,date} = entry;
    check(ticket.customerId === action.primaryCustomerId, '会計の代表者が変更されました。伝票を開き直してください。');
    updateTicketCompanion(state,settledTicketCopies(state,ticket,date),action,date);
    return;
  }
  if (action.type === 'importCustomers') {
    check(Array.isArray(action.customers) && action.customers.length > 0 && action.customers.length <= 500,
      '顧客CSVは1回に1〜500件まで登録できます。');
    const profiles = action.customers.map((incoming) => customerInput(state, incoming));
    for (const profile of profiles) writeCustomer(state, profile, null, actor, now, allocateId);
    return;
  }
  if (action.type === 'linkCustomer') {
    const customer = findCustomer(state, action.customerId);
    check(customer, '顧客が見つかりません。');
    linkLegacyVisit(state, action, customer);
    return;
  }
  check(action.type === 'mergeCustomers', '顧客操作を確認してください。');
  profileText(action.reason, 120, '統合の理由', true);
  const source = findCustomer(state, action.sourceId);
  const target = findCustomer(state, action.targetId);
  check(source && target && source.id !== target.id, '統合元と統合先には別の顧客を選んでください。');
  firstVisit(target, source.firstVisitDate);
  target.bottleKeeps = [...(target.bottleKeeps ?? []), ...(source.bottleKeeps ?? [])];
  check(target.bottleKeeps.length <= bottleKeepLimit, '統合後のボトルキープが30件を超えます。');
  const anniversaries = [...new Map([...(target.anniversaries ?? []), ...(source.anniversaries ?? [])]
    .map((entry) => [anniversaryKey(entry),entry])).values()];
  check(anniversaries.length <= customerAnniversaryLimit, '統合後の記念日が10件を超えます。');
  if (anniversaries.length) target.anniversaries = anniversaries;
  for (const key of ['email','receiptRecipient','photo']) if (!target[key] && source[key]) target[key] = source[key];
  const tags = [...new Set([...(target.tags ?? []), ...(source.tags ?? [])])];
  check(tags.length <= 15, '統合後のタグが15件を超えます。');
  if (tags.length) target.tags = tags;
  const daysOff = [...new Set([...(target.daysOff ?? []), ...(source.daysOff ?? [])])];
  if (daysOff.length) target.daysOff = daysOff;
  target.updatedAt = now;
  const customerNgCastIds = [...new Set([...rotationNgIdsForCustomer(state,target.id,'customer'),...rotationNgIdsForCustomer(state,source.id,'customer')])];
  const castNgCustomerIds = [...new Set([...rotationNgIdsForCustomer(state,target.id,'cast'),...rotationNgIdsForCustomer(state,source.id,'cast')])];
  rewriteTicketLinks(state, source.id, target.id);
  const ngConflict = rotationNgConflictForCustomer(state,target.id,{customerNgCastIds,castNgCustomerIds});
  check(!ngConflict,ngConflict);
  replaceCustomerRotationNgs(state,target.id,{customerNgCastIds,castNgCustomerIds},allocateId);
  state.rotationNgs = (state.rotationNgs ?? []).filter(row=>row.customerId!==source.id);
  state.customers = state.customers.filter(({id}) => id !== source.id);
}

function csvRows(input) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  let afterQuote = false;
  const endCell = () => { row.push(cell); cell = ''; afterQuote = false; };
  const endRow = () => { endCell(); if (row.some((value) => value.trim())) rows.push(row); row = []; };
  for (let index = 0; index < input.length; index++) {
    const char = input[index];
    if (quoted) {
      if (char === '"' && input[index + 1] === '"') { cell += '"'; index++; }
      else if (char === '"') { quoted = false; afterQuote = true; }
      else cell += char;
      continue;
    }
    if (char === ',') endCell();
    else if (char === '\n' || char === '\r') {
      if (char === '\r' && input[index + 1] === '\n') index++;
      endRow();
    } else {
      check(!afterQuote && (char !== '"' || !cell), 'CSVの引用符を確認してください。');
      if (char === '"') quoted = true;
      else cell += char;
    }
  }
  check(!quoted, 'CSVの引用符を確認してください。');
  endRow();
  return rows;
}

const csvColumns = {
  '表示名':'name', '顧客名':'name', '名前':'name', '氏名':'name', name:'name',
  'ふりがな':'kana', 'カナ':'kana', 'フリガナ':'kana', kana:'kana', '電話':'phone', '電話番号':'phone', phone:'phone',
  '誕生日':'birthday', birthday:'birthday', '担当':'castName', '担当キャスト':'castName', castId:'castId', 'メモ':'memo', memo:'memo',
  'メールアドレス':'email', email:'email', '領収書宛名':'receiptRecipient', receiptRecipient:'receiptRecipient',
};

export function parseCustomersCsv(text, people = []) {
  check(typeof text === 'string' && text.length <= 1_000_000, '顧客CSVのサイズを確認してください。');
  const rows = csvRows(text.replace(/^\uFEFF/, ''));
  const fields = rows.shift()?.map((heading) => {
    const key = heading.trim();
    return Object.hasOwn(csvColumns, key) ? csvColumns[key] : null;
  });
  check(fields?.includes('name') && fields.length === new Set(fields).size && fields.every(Boolean),
    'CSVの1行目に表示名と取り込む項目名を指定してください。');
  check(rows.length > 0 && rows.length <= 500, '顧客CSVは1回に1〜500件まで登録できます。');
  return rows.map((row, index) => {
    check(row.length === fields.length, `CSVの${index + 2}行目の列数を確認してください。`);
    const profile = Object.fromEntries(fields.map((field, column) => [field, row[column].trim()]));
    check(profile.name, `CSVの${index + 2}行目に表示名を入力してください。`);
    if (profile.castName) {
      const matches = people.filter((person) => person.name === profile.castName && person.enabled !== false);
      check(matches.length === 1, `CSVの${index + 2}行目の担当キャストを確認してください。`);
      profile.castId = matches[0].id;
    }
    delete profile.castName;
    return profile;
  });
}
