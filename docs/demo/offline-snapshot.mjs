import {redactBundleSnapshot} from './menu-bundles.mjs';
import {redactMenuOptionSnapshot} from './menu-options.mjs';
import { getCastDutyProjection } from './cast-duty.mjs';
import { getCloseAttendanceReview } from './close-review.mjs';
import { summary } from './engine.mjs';
import { roleAllowsCommand, roleGroupAllowed } from './role-policy.mjs';
import {verifiedLiveScope} from './live-scope.mjs';

const databaseName = 'np-pos-preview.offline-workspace.v1';
const bucket = 'workspaces';
export const offlineWorkspaceLifetime = 8 * 60 * 60 * 1_000;
const operationalRoles = new Set(['admin', 'manager', 'staff']);
const emptyCommission = { fixed: 0, rate: 0, points: 0 };

function pick(value, fields) {
  return Object.fromEntries(fields.filter((field) => value?.[field] !== undefined).map((field) => [field, value[field]]));
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function workspaceIdentity(record) {
  return encoder.encode(JSON.stringify(['np-pos:offline:v1',record.uid,record.store.id,record.store.role,
    record.store.profileId ?? null,record.revision,record.savedAt]));
}

function operationalExtras(state,store,now) {
  const {role,profileId} = store;
  const can = (type) => roleAllowsCommand(state,role,{type},profileId);
  const extra = {};
  if (can('seat') && roleGroupAllowed(state,role,'customers',profileId)) {
    extra.customers = (state.customers ?? []).filter(({mergedInto,archived})=>!mergedInto && !archived).slice(-100)
      .map(({id,name,kana})=>({id,name,kana,restricted:true}));
  }
  if (can('changeCastRotation')) {
    const openTickets=state.tickets.filter(({status})=>status === 'open');
    const customerIds=new Set(openTickets.flatMap(ticket=>[ticket.customerId,...(ticket.companionCustomerIds??[])].filter(Boolean)));
    extra.rotation = openTickets.map(({id,castRotation})=>[id,
      (castRotation ?? []).filter(({endedAt})=>endedAt === null)]);
    extra.rotationCustomers=(state.customers??[]).filter(({id})=>customerIds.has(id)).map(({id,name})=>({id,name,restricted:true}));
    extra.rotationNgs=(state.rotationNgs??[]).filter(row=>customerIds.has(row.customerId));
    extra.duty = state.castRotationDutyProjection ?? state.castDutyProjection ?? getCastDutyProjection(state,now);
  }
  if (can('close') && role !== 'staff' && state.day.status === 'open') {
    const totals = summary(state);
    extra.close = {...pick(totals,['sales','tickets','guests','expectedCash','cashIn','cashOut']),openingCash:state.day.openingCash,
      payments:{cash:totals.payments.cash},recoveries:{cash:totals.recoveries.cash}};
    if (roleGroupAllowed(state,role,'staffing',profileId)) {
      const {castCount,staffCount,open,pending} = getCloseAttendanceReview(state);
      extra.close.attendance = {castCount,staffCount,openCount:open.length,pending};
    }
  }
  return extra;
}

export async function sealOfflineExtras(record,state,key) {
  if (!key) return record;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = encoder.encode(JSON.stringify(operationalExtras(state,record.store,record.savedAt)));
  const ciphertext = await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:workspaceIdentity(record)},key,data);
  return {...record,extras:{iv,ciphertext}};
}

export async function restoreOfflineExtras(record,key) {
  if (!key || !record.extras) return record.state;
  try {
    const {iv,ciphertext} = record.extras;
    const clear = await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:workspaceIdentity(record)},key,ciphertext);
    const extra = JSON.parse(decoder.decode(clear));
    const state = {...record.state};
    if (extra.customers) Object.assign(state,{customers:extra.customers,offlineCustomerSearch:true});
    if (extra.close) state.offlineCloseSummary = extra.close;
    if (extra.rotation) {
      const rotation = new Map(extra.rotation);
      state.tickets = state.tickets.map((ticket)=>rotation.has(ticket.id) ? {...ticket,castRotation:rotation.get(ticket.id)} : ticket);
      const customers=new Map((state.customers??[]).map(row=>[row.id,row]));
      for(const customer of extra.rotationCustomers??[])if(!customers.has(customer.id))customers.set(customer.id,customer);
      state.customers=[...customers.values()];
      state.rotationNgs=extra.rotationNgs??[];
      state.offlineRotation = true;
      if (extra.duty) state.castRotationDutyProjection = extra.duty;
    }
    return state;
  } catch { return record.state; }
}

function projectPayment(payment) {
  return pick(payment, ['id', 'method', 'amount', 'at', 'brandId', 'brandName', 'baseAmount', 'cardFee',
    'cardFeeRateBps', 'feeWaived', 'waivedFeeRate', 'feeCutover']);
}

function projectLine(line) {
  return {
    ...pick(line, ['id', 'menuId', 'name', 'category', 'quantity', 'price', 'total', 'castIds', 'castNames', 'createdAt',
      'cancelledAt', 'providedAt', 'taxRate', 'originalTaxRate', 'serviceEligible', 'serviceExcluded', 'requiresCast',
      'autoExtension', 'extensionGroupId', 'lineDiscount', 'hideReceiptLine', 'printName','seatPricing']),
    ...(line.optionSnapshot && {optionSnapshot:redactMenuOptionSnapshot(line.optionSnapshot)}),
    ...(line.bundleSnapshot && {bundleSnapshot:redactBundleSnapshot(line.bundleSnapshot)}),
    stockUses: [], commission: emptyCommission,
  };
}

function projectTicket(ticket) {
  const settlement = ticket.settlement;
  return {
    ...pick(ticket, ['id', 'number', 'tableIds', 'tableLabels', 'guests', 'admittedGuests', 'createdAt', 'status',
      'endsAt', 'departedAt', 'settledAt', 'serviceRate', 'calculationSettings', 'discount', 'settlementRevision',
      'autoExtensionResumedAt', 'autoExtensionPausedAt', 'autoExtensionPauseSource', 'checkoutRequestedAt']),
    customer: '',
    tableHistory: (ticket.tableHistory ?? []).map((row) => pick(row,['tableId','attachedAt','releasedAt'])),
    ...(ticket.discountRequest && { discountRequest: { id: ticket.discountRequest.id } }),
    lines: ticket.lines.map(projectLine),
    deposits: ticket.deposits.map(projectPayment),
    payments: ticket.payments.filter(({method}) => method !== 'receivable').map(projectPayment),
    settlement: !settlement ? null : {
      ...pick(settlement, ['subtotal', 'discount', 'lineDiscount', 'ticketDiscount', 'service', 'tax', 'total', 'deposit',
        'paid', 'remaining', 'cardFee', 'cardFeeTax', 'cardFeeRateBps', 'baseTotal', 'taxBreakdown', 'priceMode', 'depositFee', 'brandedFee']),
      commission: [], commissionDetails: [],
    },
  };
}

export function createOfflineWorkspace({ uid, store, revision, state, savedAt }) {
  if (!operationalRoles.has(store?.role) || !state?.day || !Array.isArray(state.tickets)
    || !Array.isArray(state.tables) || !Array.isArray(state.menu) || !Array.isArray(state.cast)
    || !Array.isArray(state.stock) || !Number.isSafeInteger(revision) || revision < 1) return null;
  const visiblePerson = (person) => pick(person, ['id', 'name', 'initials', 'color', 'enabled']);
  const visibleMenu = (item) => ({
    ...pick(item, ['id', 'name', 'category', 'subgroup', 'price', 'duration', 'popular', 'enabled', 'requiresCast',
      'barcode', 'taxRate', 'serviceEligible', 'printName', 'hideReceiptLine', 'acceptsCast']),
    ...(Array.isArray(item.recipe) && {recipe:item.recipe.map((row)=>pick(row,['stockId','quantity']))}),
    ...(item.optionGroups && {optionGroups:structuredClone(item.optionGroups)}),
    ...(item.bundleComponents&&{bundleComponents:structuredClone(item.bundleComponents)}),
    acceptsCast: item.acceptsCast || item.requiresCast || Object.values(item.commission ?? {}).some(Boolean)
      || state.cast.some((person) => person.enabled !== false && Object.values(person.commissionOverride ?? {}).some(Boolean)),
  });
  const table = (item) => pick(item, ['id', 'name', 'area', 'capacity', 'x', 'y']);
  return {
    uid, store: { ...pick(store, ['id', 'name', 'role', 'profileId']), hasState: true }, revision, savedAt,
    state: {
      ...pick(state, ['layoutAreas', 'nextId', 'nextTicket', 'calculationSettings', 'cardFeeSettings', 'registerSettings',
        'autoExtensionSettings', 'tableAutoExtension', 'initialSetSchedule','seatPricing', 'bulkExtensionEnabled', 'rolePolicy','menuSoldOut','terminalPaymentControl']),
      controls: pick(state.controls, ['castDutyMode']),
      day: { ...pick(state.day, ['status', 'date', 'openedAt', 'closedAt']), openingCash: 0, closingCash: null },
      tables: state.tables.map(table),
      archivedTables: (state.archivedTables ?? []).map(table),
      menu: state.menu.map(visibleMenu),
      cast: state.cast.map(visiblePerson),
      archivedCast: (state.archivedCast ?? []).map(visiblePerson),
      stock: state.stock.map((item) => ({
        ...pick(item, ['id', 'name', 'category', 'quantity', 'unit', 'minimum', 'hidden']),
        unitCost: 0, defaultUnitCost: 0, value: 0,
      })),
      tickets: state.tickets.filter(({status}) => status === 'open' || status === 'paid').map(projectTicket),
      closedDays: [], customers: [], movements: [],
    },
  };
}

// A split-history workspace may never be reopened as a complete ordinary
// state. Encrypt the whole minimal projection and its scope cursor. Do not
// persist reports, drawer hints, customer names, or a full master snapshot.
function scopedIdentity(record) {
  return encoder.encode(JSON.stringify(['np-pos:offline:scope:v1',record.uid,record.store.id,record.store.role,
    record.store.profileId ?? null,record.revision,record.savedAt]));
}
export async function sealScopedOfflineWorkspace(record,liveScope,historyRevision,key) {
  if (!key || !record || record.store.profileId != null || !liveScope?.commands.includes('order')
    || !Number.isSafeInteger(historyRevision) || historyRevision < 0 || historyRevision > record.revision) return null;
  const {state,...identity}=record;
  const scope={commands:['order'],closedDates:[],openingCashHints:[],omittedFields:['closedDays','customers.photo','customers.bottleKeeps.photo']};
  if(!verifiedLiveScope({state,role:record.store.role,revision:record.revision,historyRevision,liveScope:scope}))return null;
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:scopedIdentity(identity)},key,
    encoder.encode(JSON.stringify({state,scope,historyRevision})));
  return {...identity,scopeVersion:1,sealedScope:{iv,ciphertext}};
}
export async function restoreScopedOfflineWorkspace(record,key) {
  if(record?.scopeVersion!==1||!key||!record.sealedScope||record.state!==undefined)return null;
  try{
    const {iv,ciphertext}=record.sealedScope;
    const clear=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:scopedIdentity(record)},key,ciphertext);
    const {state,scope,historyRevision}=JSON.parse(decoder.decode(clear));
    const liveScope=verifiedLiveScope({state,role:record.store.role,revision:record.revision,historyRevision,liveScope:scope});
    if(!liveScope||liveScope.commands.length!==1||liveScope.commands[0]!=='order'||liveScope.todayReport||liveScope.closedDates.length||liveScope.openingCashHints.length)return null;
    return {state,liveScope,historyRevision};
  }catch{return null;}
}

export function usableOfflineWorkspace(record, { uid, storeId, now }) {
  return record?.uid === uid && record.store?.id === storeId && operationalRoles.has(record.store.role)
    && Number.isSafeInteger(record.revision) && record.revision > 0 && Number.isSafeInteger(record.savedAt)
    && record.savedAt <= now && now < record.savedAt + offlineWorkspaceLifetime
    && (record.scopeVersion!==undefined ? record.scopeVersion===1&&record.state===undefined&&!!record.sealedScope
      : record.state?.day && ['tickets','tables','menu','cast','stock','movements','closedDays'].every((key) => Array.isArray(record.state[key])));
}

export function openOfflineWorkspaceCache(indexedDB) {
  let opening;

  function database() {
    if (!opening) {
      opening = new Promise((resolve,reject) => {
        if (!indexedDB) { reject(new Error('IndexedDB unavailable')); return; }
        const request = indexedDB.open(databaseName,1);
        request.onupgradeneeded = () => request.result.createObjectStore(bucket);
        request.onsuccess = () => {
          const connection = request.result;
          connection.onversionchange = () => { connection.close(); opening = undefined; };
          resolve(connection);
        };
        request.onerror = () => reject(request.error);
      }).catch((error) => { opening = undefined; throw error; });
    }
    return opening;
  }

  async function transact(key, write, value) {
    const db = await database();
    return new Promise((resolve,reject) => {
      const transaction = db.transaction(bucket,write ? 'readwrite' : 'readonly');
      const store = transaction.objectStore(bucket);
      const request = write ? (value ? store.put(value,key) : store.delete(key)) : store.get(key);
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error ?? new Error('Offline snapshot unavailable'));
    });
  }

  return {
    read: (key) => transact(key,false),
    write: (key,value) => transact(key,true,value),
  };
}
