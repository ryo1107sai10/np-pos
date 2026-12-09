import { depositGrossAmount } from './card-fee.mjs';
import { individualReceiptBreakdown, isCurrentIndividualCheckout, validIndividualCheckoutSnapshot } from './individual-checkout.mjs';

export const individualReceiptKind = 'individualReceipt';
export const printSettingsDocumentKinds = Object.freeze(['check','receipt','invoice']);

export const printDocumentKinds = Object.freeze({
  check: '会計確認用伝票',
  receipt: 'レシート',
  invoice: '領収書',
  [individualReceiptKind]: '個別支払受領書',
});

const defaults = Object.freeze({
  width: 58, storeName: '', address: '', phone: '', registrationNumber: '', showItems: true, autoReceipt: false,
});
export const printGroupingOptions = Object.freeze({ line:'注文行ごと', product:'同じ商品をまとめる', cast:'担当者ごとにまとめる' });
export const printItemsOptions = Object.freeze({ default:'共通設定に従う', show:'印字する', hide:'印字しない' });
export const printAutoOptions = Object.freeze({ none:'開かない', receipt:'レシート', invoice:'領収書' });
export const printInvoiceDateOptions = Object.freeze({ issued:'発行日', business:'営業日' });
const operatorRoles = new Set(['admin', 'manager', 'staff']);
const receivedMethods = new Set(['cash', 'card', 'qr']);
const settledStatuses = new Set(['paid', 'departed']);
const unsafeLineCharacters = /[\u0000-\u001F\u007F]/;
const settingsTextLengths = { storeName: 80, address: 160, phone: 40, registrationNumber: 32 };
const settingsTextLabels = { storeName: '店名', address: '住所', phone: '電話番号', registrationNumber: '登録番号' };
const versionPattern = /^(?:draft|settled|legacy):(?:0|[1-9]\d*)$/;
export const printDeliveryModes=Object.freeze({browser:'ブラウザー印刷','epson-lan':'Epson LAN','epson-assistant':'Epson Print Assistant'});
export const printDeliveryStatuses=Object.freeze({pending:'結果未確認',unknown:'出力不明',failed:'未印刷を確認',confirmed:'印刷済みを確認',legacy:'旧発行記録（結果情報なし）'});
const resultStatuses=new Set(['unknown','failed','confirmed']);
export function printDeliveryStatus(record){return record?.delivery?record.delivery.events.at(-1)?.status??'pending':'legacy';}
export function canRecordPrintResult(record,actor,date){
  if(!record?.delivery||!operatorRoles.has(actor?.role)||actor.role==='staff'&&record.date!==date)return false;
  const events=record.delivery.events;
  if(events.length>=16)return false;
  if(actor.role==='staff'&&(record.actor?.id!==actor.id||['failed','confirmed'].includes(printDeliveryStatus(record))))return false;
  return true;
}
function validPrintActor(actor){return validText(actor?.id,256,true)&&validText(actor?.label,320,true)&&operatorRoles.has(actor?.role);}
export function validPrintDelivery(record){
  if(record.delivery===undefined)return true;
  const row=record.delivery;
  if(!row||typeof row!=='object'||Array.isArray(row)||!Object.keys(row).every(k=>['mode','width','events'].includes(k))||!Object.hasOwn(printDeliveryModes,row.mode)||![58,80].includes(row.width)||!Array.isArray(row.events)||row.events.length>16)return false;
  let previous=record.at,status='pending';
  for(const event of row.events){
    if(!event||!Object.keys(event).every(k=>['status','at','actor','reason'].includes(k))||!resultStatuses.has(event.status)||event.status===status||!Number.isSafeInteger(event.at)||event.at<previous||!validPrintActor(event.actor)||!validText(event.reason,160,true))return false;
    if(event.actor.role==='staff'&&(event.actor.id!==record.actor?.id||['confirmed','failed'].includes(status)))return false;
    previous=event.at;status=event.status;
  }
  return true;
}
export function isPrintResultCommand(action){return validText(action.documentId,128,true)&&validDate(action.date)&&resultStatuses.has(action.status)&&validText(action.reason,160,true);}


function assertPrint(condition, message) {
  if (!condition) throw new Error(message);
}

function validText(value, length, required = false) {
  return typeof value === 'string' && value.length <= length && !unsafeLineCharacters.test(value)
    && (!required || value.trim().length > 0);
}

function cleanText(value, label, length, required = false) {
  const text = typeof value === 'string' ? value.trim() : value;
  assertPrint(validText(text, length, required), `${label}を${length}文字以内で入力してください。`);
  return text;
}

function validDate(date) {
  return typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date))
    && new Date(date).toISOString().slice(0, 10) === date;
}

function positiveInteger(value) {
  return Number.isSafeInteger(value) && value > 0;
}

function settlementRevision(ticket) {
  return positiveInteger(ticket.settlementRevision) ? ticket.settlementRevision : 0;
}

export function printVersion(ticket, kind) {
  if (kind === individualReceiptKind && ticket.individualCheckout) return `settled:${ticket.individualCheckout.settlementRevision}`;
  const revision = settlementRevision(ticket);
  if (kind === 'check') return `draft:${revision}`;
  return revision ? `settled:${revision}` : `legacy:${Number.isSafeInteger(ticket.settledAt) && ticket.settledAt >= 0 ? ticket.settledAt : 0}`;
}

export function normalizePrintSettings(settings) {
  assertPrint(settings && typeof settings === 'object' && !Array.isArray(settings), '印刷設定を確認してください。');
  const { width, showItems, autoReceipt } = settings;
  assertPrint(width === 58 || width === 80, '用紙幅は58mmまたは80mmを選択してください。');
  assertPrint(typeof showItems === 'boolean' && typeof autoReceipt === 'boolean', '明細表示と自動印刷の設定を確認してください。');
  const fields = Object.keys(settingsTextLengths).map((key) =>
    [key, cleanText(settings[key] ?? '', settingsTextLabels[key], settingsTextLengths[key])]);
  const output = { width, ...Object.fromEntries(fields), showItems, autoReceipt };
  if (settings.documents !== undefined) {
    const {documents} = settings;
    assertPrint(documents && typeof documents === 'object' && !Array.isArray(documents)
      && Object.keys(documents).every((kind)=>printSettingsDocumentKinds.includes(kind)), '帳票の印字設定を確認してください。');
    output.documents = {};
    for (const [kind,rules] of Object.entries(documents)) {
      assertPrint(rules && Object.hasOwn(printGroupingOptions,rules.grouping) && Object.hasOwn(printItemsOptions,rules.items)
        && typeof rules.showTender === 'boolean' && typeof rules.storeCopy === 'boolean', '帳票の印字設定を確認してください。');
      output.documents[kind] = {grouping:rules.grouping,items:rules.items,showTender:rules.showTender,storeCopy:rules.storeCopy};
    }
  }
  if (settings.autoPrintKind !== undefined) {
    assertPrint(Object.hasOwn(printAutoOptions,settings.autoPrintKind),'会計後に開く帳票を選択してください。');
    output.autoPrintKind = settings.autoPrintKind;
  }
  if (settings.invoiceDate !== undefined) {
    assertPrint(Object.hasOwn(printInvoiceDateOptions,settings.invoiceDate),'領収書の日付の基準を選択してください。');
    output.invoiceDate = settings.invoiceDate;
  }
  if (settings.invoicePurpose !== undefined) output.invoicePurpose = cleanText(settings.invoicePurpose,'領収書の但し書き',120);
  return output;
}

export function getPrintSettings(state) {
  return state.printSettings ? { ...defaults, ...state.printSettings } : { ...defaults };
}

export function getPrintDocumentRules(settings, kind) {
  return {
    grouping:'line',items:'default',showTender:kind === 'receipt',storeCopy:false,...settings.documents?.[kind],
  };
}

export function getPrintAutoKind(settings) {
  return settings.autoPrintKind ?? (settings.autoReceipt ? 'receipt' : 'none');
}

export function findPrintableTicket(state, ticketId, date) {
  if (!validDate(date) || typeof ticketId !== 'string') return undefined;
  if (date === state.day.date) {
    const current = state.tickets.find(({id}) => id === ticketId);
    if (current) return current;
  }
  return state.closedDays.find((day) => day.date === date)?.ticketSnapshots?.find(({id}) => id === ticketId);
}

export function getPrintTenderReceived(ticket) {
  const deposits = (ticket.deposits ?? []).filter(({method}) => receivedMethods.has(method));
  const payments = (ticket.payments ?? []).filter(({method}) => receivedMethods.has(method));
  return deposits.reduce((total, deposit) => total + depositGrossAmount(deposit),0)
    + payments.reduce((total, {amount}) => total + amount,0);
}

export function individualPaymentReceiptBasis(ticket, personIndex) {
  if (!ticket || !Number.isInteger(personIndex) || personIndex<0 || !ticket.individualCheckout) return null;
  const person = individualReceiptBreakdown(ticket.individualCheckout)[personIndex];
  return person?.grossAmount>0 ? {personIndex,amount:person.grossAmount,baseAmount:person.baseAmount,fee:person.fee} : null;
}

export function canIssueIndividualPaymentReceipt(ticket, personIndex) {
  return Boolean(settledStatuses.has(ticket?.status) && isCurrentIndividualCheckout(ticket)
    && validIndividualCheckoutSnapshot(ticket) && individualPaymentReceiptBasis(ticket,personIndex));
}

export function getPrintDocuments(state, ticket, date, kind, personIndex) {
  if (!ticket || typeof kind !== 'string' || !Object.hasOwn(printDocumentKinds, kind)) return [];
  const version = printVersion(ticket, kind);
  return (state.printDocuments ?? []).filter((entry) =>
    entry.ticketId === ticket.id && entry.date === date && entry.kind === kind && entry.version === version
    && (kind !== individualReceiptKind || entry.individual?.personIndex === personIndex))
    .sort((first, second) => first.number - second.number);
}

export function isValidPrintDocument(record) {
  return record != null && validText(record.id, 128, true) && validText(record.ticketId, 128, true)
    && positiveInteger(record.ticketNumber) && validDate(record.date)
    && typeof record.kind === 'string' && Object.hasOwn(printDocumentKinds, record.kind)
    && typeof record.version === 'string' && record.version.length <= 30 && versionPattern.test(record.version)
    && (record.kind === 'check' ? record.version.startsWith('draft:') : !record.version.startsWith('draft:'))
    && positiveInteger(record.number) && Number.isSafeInteger(record.at) && record.at >= 0
    && (['invoice',individualReceiptKind].includes(record.kind) ? validText(record.recipient, 80, true) && validText(record.purpose, 120, true)
      : record.recipient === '' && record.purpose === '')
    && (record.kind === individualReceiptKind ? record.version.startsWith('settled:') && validIndividualReceiptBasis(record.individual) : record.individual === undefined)
    && validText(record.actor?.id, 256, true) && validText(record.actor?.label, 320, true)
    && operatorRoles.has(record.actor?.role) && validPrintDelivery(record);
}

function validIndividualReceiptBasis(value) {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).every(key=>['personIndex','amount','baseAmount','fee'].includes(key))
    && Number.isInteger(value.personIndex) && value.personIndex>=0 && value.personIndex<10
    && positiveInteger(value.amount) && positiveInteger(value.baseAmount) && Number.isSafeInteger(value.fee) && value.fee>=0
    && value.baseAmount+value.fee===value.amount);
}

// History is retained when the settlement is corrected or cancelled, but issuance is
// allowed only while the original payer attribution still matches the current receipt.
export function validIndividualReceiptHistory(state) {
  try {
    const records=(state.printDocuments??[]).filter(entry=>entry.kind===individualReceiptKind);
    if(!records.length)return true;
    const index=new Map(),earliestRefund=new Map();
    for(const row of state.partialRefunds??[]){const key=JSON.stringify([row.date,row.ticketId]);earliestRefund.set(key,Math.min(earliestRefund.get(key)??Infinity,row.at));}
    const add=(date,ticket,retiredAt)=>{
      if(!ticket?.individualCheckout||!settledStatuses.has(ticket.status))return;
      const key=JSON.stringify([date,ticket.id,ticket.number,printVersion(ticket,individualReceiptKind)]);
      if(!index.has(key))index.set(key,{ticket,retiredAt:Math.min(retiredAt??Infinity,ticket.individualCheckoutRetiredAt??Infinity,ticket.paymentsCorrectedAt??Infinity,earliestRefund.get(JSON.stringify([date,ticket.id]))??Infinity)});
    };
    for(const ticket of state.tickets)add(state.day.date,ticket);
    for(const day of state.closedDays)for(const ticket of day.ticketSnapshots??[])add(day.date,ticket);
    for(const {date,receipt,at} of state.cancelledSettlements??[])add(date,receipt,at);
    const counts=new Map();
    for (const entry of records) {
      if(!isValidPrintDocument(entry))return false;
      const original=index.get(JSON.stringify([entry.date,entry.ticketId,entry.ticketNumber,entry.version]));
      if(!original||!validIndividualCheckoutSnapshot(original.ticket)||entry.at<original.ticket.individualCheckout.at
        ||entry.at>(original.retiredAt??Infinity)||entry.at>(original.ticket.paymentsCorrectedAt??Infinity))return false;
      const basis=individualPaymentReceiptBasis(original.ticket,entry.individual.personIndex);
      if(!basis||Object.keys(basis).some(key=>basis[key]!==entry.individual[key]))return false;
      const key=JSON.stringify([entry.ticketId,entry.date,entry.version,entry.individual.personIndex]);
      const previous=counts.get(key);
      if(entry.number!==(previous?.number??0)+1||previous&&entry.at<previous.at)return false;
      counts.set(key,entry);
    }
    return true;
  } catch {return false;}
}

export function applyPrintCommand(state, action, actor, at, allocateId) {
  if (action.type === 'savePrintSettings') {
    assertPrint(actor.role === 'admin', '印刷設定を変更するには店舗管理者の権限が必要です。');
    assertPrint(action.settings && typeof action.settings === 'object' && !Array.isArray(action.settings),'印刷設定を確認してください。');
    const {documents,invoiceDate,invoicePurpose} = getPrintSettings(state);
    state.printSettings = normalizePrintSettings({documents,invoiceDate,invoicePurpose,...action.settings});
    return;
  }
  if(action.type==='recordPrintResult'){
    assertPrint(isPrintResultCommand(action),'印刷結果と理由を確認してください。');
    const record=(state.printDocuments??[]).find(row=>row.id===action.documentId&&row.date===action.date);
    assertPrint(canRecordPrintResult(record,actor,state.day.date),'この印刷結果を記録する権限がないか、登録上限に達しました。');
    assertPrint(printDeliveryStatus(record)!==action.status,'同じ印刷結果はすでに記録されています。');
    assertPrint(Number.isSafeInteger(at)&&at>=(record.delivery.events.at(-1)?.at??record.at),'印刷結果の時刻が発行時刻より前です。');
    record.delivery.events.push({status:action.status,at,actor:{...actor},reason:cleanText(action.reason,'理由',160,true)});
    return;
  }
  assertPrint(operatorRoles.has(actor.role), '印刷を発行する権限がありません。');
  const {date, kind} = action;
  assertPrint(typeof kind === 'string' && Object.hasOwn(printDocumentKinds, kind), '印刷する書類を選択してください。');
  assertPrint(actor.role !== 'staff' || date === state.day.date, '過去の営業日の印刷にはマネージャー以上の権限が必要です。');
  const ticket = findPrintableTicket(state, action.ticketId, date);
  assertPrint(ticket, '指定した営業日の伝票が見つかりません。');
  if (kind === 'check') {
    assertPrint(date === state.day.date && state.day.status === 'open' && ticket.status === 'open',
      '会計確認用伝票は営業中の未会計伝票から発行できます。');
  } else {
    assertPrint(settledStatuses.has(ticket.status), '会計確定済みの伝票を選択してください。');
  }
  const individual = kind === individualReceiptKind ? individualPaymentReceiptBasis(ticket,action.personIndex) : undefined;
  assertPrint(kind===individualReceiptKind ? canIssueIndividualPaymentReceipt(ticket,action.personIndex) && action.expectedIndividualAmount===individual?.amount
      && action.expectedIndividualRevision===ticket.individualCheckout.settlementRevision
    : action.personIndex===undefined && action.expectedIndividualAmount===undefined && action.expectedIndividualRevision===undefined,
    '個別支払の受領額と会計の状態を確認してください。訂正・返金後は元会計の内訳から発行できません。');
  const latest = getPrintDocuments(state, ticket, date, kind, action.personIndex).at(-1);
  const number = (latest?.number ?? 0) + 1;
  assertPrint(positiveInteger(number), 'この書類の発行回数を確認できません。');
  let recipient = '';
  let purpose = '';
  if (kind === 'invoice' || kind===individualReceiptKind) {
    if(kind==='invoice')assertPrint(getPrintTenderReceived(ticket) > 0, '会計時に受領した金額がある伝票から領収書を発行できます。');
    const previous = actor.role === 'admin' || latest?.actor?.id === actor.id ? latest : null;
    recipient = cleanText(action.recipient ?? previous?.recipient, '宛名', 80, true);
    purpose = cleanText(action.purpose ?? previous?.purpose, '但し書き', 120, true);
  }
  const version = printVersion(ticket, kind);
  const withDelivery=action.transport!==undefined||action.paperWidth!==undefined;
  assertPrint(!withDelivery||Object.hasOwn(printDeliveryModes,action.transport)&&[58,80].includes(action.paperWidth),'印刷の接続方式と用紙幅を確認してください。');
  const document = { id: allocateId(), ticketId: ticket.id, ticketNumber: ticket.number, date, kind,
    version, number, at, recipient, purpose, actor: { ...actor }, ...(individual&&{individual}),
    ...(withDelivery&&{delivery:{mode:action.transport,width:action.paperWidth,events:[]}}) };
  (state.printDocuments ??= []).push(document);
}
