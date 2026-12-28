import { activeCastAssignments, castRotationAssignmentLabels, castRotationEndLabels, castRotationLimit, getRotationAssignableCast, splitCastRotation } from './cast-rotation.mjs';
import { rotationNgIdsForCustomer, rotationNgReason } from './rotation-ng.mjs';

const clock = new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const time = new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export const rotationPageSize = 20;
const help = row => row.assignmentKind === 'help' ? ' · ヘルプ' : '';
const normalizeSearch = value => value.normalize('NFKC').toLocaleLowerCase('ja')
  .replace(/[ァ-ヶ]/gu,character=>String.fromCharCode(character.charCodeAt(0)-0x60))
  .replace(/[‐‑‒–—−]/gu,'-');

export function renderCastRotationHistory(ticket, {escape}) {
  const {history} = splitCastRotation(ticket);
  if (!history.length) return '';
  return `<details class="rotation-history"><summary>付け回しの履歴（${history.length}件）</summary>
    <ul class="rotation-list">${history.map(row => `<li>
      <span><strong>${escape(row.castName)}${help(row)}</strong><small>${row.startedAt == null ? `待機 ${clock.format(row.queuedAt)}` : clock.format(row.startedAt)} 〜 ${clock.format(row.endedAt)}
      <span> · ${castRotationEndLabels[row.endReason] ?? '終了'}</span></small></span></li>`).join('')}</ul></details>`;
}

function rotationButton(api,label,action,ticket,row,{mode,next,source,tone='secondary'}={}) {
  const data = `data-rotation-ticket="${api.escape(ticket.id)}"`
    + (mode ? ` data-rotation-mode="${mode}"` : '')
    + (next ? ` data-rotation-next="${api.escape(next.id)}"` : '')
    + (source ? ` data-rotation-source="${api.escape(source.id)}"` : '');
  return api.button(label,action,{id:row.id,data,tone,disabled:Boolean(api.busy)});
}

function renderActive(api,ticket,row,first) {
  const {escape,positions,eligible} = api;
  const canSwap = first && eligible.has(first.castId) && !positions.has(first.castId) && !rotationNgReason(api.state,ticket,first.castId);
  const actions = (canSwap ? rotationButton(api,'次と交代','rotation-change',ticket,row,{mode:'swap',next:first,tone:'primary'}) : '')
    + rotationButton(api,'接客終了','rotation-change',ticket,row,{mode:'finish'});
  return `<li class="rotation-person" data-rotation-row="${escape(row.id)}">
    <div><strong>${escape(row.castName)}${help(row)}</strong><small>${time.format(row.startedAt)} から接客中</small>
      ${canSwap ? `<small>次は ${escape(first.castName)}</small>` : ''}</div>
    ${actions ? `<div class="rotation-actions">${actions}</div>` : ''}</li>`;
}

function renderWaiting(api,ticket,row,first) {
  const {escape,icon,ticketLabel,positions,eligible,openOptions=new Set()} = api;
  const source = positions.get(row.castId);
  const blocked = rotationNgReason(api.state,ticket,row.castId);
  const description = blocked ? `NG設定により割当不可 · ${blocked}` : !eligible.has(row.castId) ? '現在は勤務条件の対象外'
    : source ? `${ticketLabel(source.ticket)}で接客中` : `${time.format(row.queuedAt)} から待機中`;
  const start = blocked || !eligible.has(row.castId) ? '' : source
    ? rotationButton(api,'移動して開始','rotation-transfer',ticket,row,{source:source.entry})
    : rotationButton(api,'接客開始','rotation-change',ticket,row,{mode:'start',tone:'primary'});
  const options = rotationButton(api,'割当を訂正','rotation-edit',ticket,row)
    + (row !== first ? rotationButton(api,'次の順番にする','rotation-next',ticket,row) : '')
    + rotationButton(api,'待機を取り消す','rotation-remove',ticket,row,{tone:'danger'});
  return `<li class="rotation-person" data-rotation-row="${escape(row.id)}">
    <div><strong>${escape(row.castName)}${help(row)}</strong><small>${escape(description)}</small></div>
    ${start ? `<div class="rotation-actions">${start}</div>` : ''}
    ${options ? `<details class="rotation-options" data-work-options="rotation-${escape(row.id)}"${openOptions.has('rotation-'+row.id)?' open':''}>
      <summary aria-label="${escape(ticketLabel(ticket))} ${escape(row.castName)}のその他">その他${icon('chevron-down',14)}</summary>
      <div class="rotation-actions">${options}</div></details>` : ''}</li>`;
}

function rotationApi(state,api,now) {
  return {...api,state,positions:activeCastAssignments(state),eligible:new Set(getRotationAssignableCast(state,now).map(({id}) => id))};
}

export function renderCastRotationBoard(state, api) {
  const {escape,icon,button,ticketLabel,query='',limit=rotationPageSize,openOptions=new Set(),sample=false} = api;
  const model = rotationApi(state,api,api.now ?? Date.now());
  const words = normalizeSearch(query).trim().split(/\s+/u).filter(Boolean);
  const castNames = new Map(state.cast.map(({id,name})=>[id,name]));
  const matches = text => {
    if (!words.length) return true;
    const key=normalizeSearch(text);
    return words.every(word=>key.includes(word));
  };
  const rows = state.day.status==='open' ? state.tickets.filter(ticket=>ticket.status==='open').map(ticket=>{
    const {active,waiting}=splitCastRotation(ticket);
    const label=ticketLabel(ticket);
    const names=entry=>`${entry.castName} ${castNames.get(entry.castId)??''}`;
    return {ticket,label,active,waiting,
      visibleActive:active.filter(entry=>matches(label+' '+names(entry))),
      visibleWaiting:waiting.filter(entry=>matches(label+' '+names(entry)))};
  }) : [];
  const renderSection = (title,key,renderPerson,empty) => {
    const matching=rows.filter(row=>row[key].length);
    const count=matching.reduce((total,row)=>total+row[key].length,0);
    const cards=matching.slice(0,limit).map(({ticket,label,waiting,[key]:assignments})=>`<article class="rotation-card">
      <header><strong>${escape(label)}</strong>${button('割当を開く','rotation-ticket',{id:ticket.id,tone:'quiet'})}</header>
      <ul class="rotation-people">${assignments.map(entry=>renderPerson(model,ticket,entry,waiting[0])).join('')}</ul></article>`);
    return `<section class="rotation-section" aria-label="${title}"><header class="rotation-heading"><h2>${title}</h2>
      <span>${count}名${key==='visibleActive'?` · ${matching.length}卓`:''}</span></header>
      ${cards.length?`<div class="rotation-grid">${cards.join('')}</div>`:`<p class="rotation-empty">${empty}</p>`}</section>`;
  };
  const tables=rows.filter(({label})=>matches(label));
  const hasAssignments=rows.some(row=>row.active.length||row.waiting.length);
  const showMore=rows.filter(row=>row.visibleActive.length).length>limit || rows.filter(row=>row.visibleWaiting.length).length>limit || tables.length>limit;
  const sampleButton=sample&&!hasAssignments?button('サンプル操作','demo',{glyph:'refresh',tone:'secondary'}):'';
  return `<div class="rotation-workspace">
    <label class="field rotation-search"><span class="sr-only">卓名やキャスト名で検索</span>${icon('search',17)}
      <input type="search" name="rotationSearch" value="${escape(query)}" maxlength="80" autocomplete="off" placeholder="卓名やキャスト名で検索"></label>
    ${renderSection('接客中の卓','visibleActive',renderActive,words.length?'該当する接客中の卓はありません。':'接客中の卓はありません。')}
    ${renderSection('待機中のキャスト','visibleWaiting',renderWaiting,words.length?'該当する待機はありません。':'待機中のキャストはいません。')}
    ${tables.length ? `<details class="rotation-tables" data-work-options="rotation-tables"${!hasAssignments||words.length||openOptions.has('rotation-tables')?' open':''}>
      <summary>会計前の卓<span>${tables.length}卓</span>${icon('chevron-down',16)}</summary>
      <div class="rotation-locations">${tables.slice(0,limit).map(({ticket,label})=>button(escape(label)+' の割当','rotation-ticket',{id:ticket.id,tone:'secondary'})).join('')}</div>
    </details>`:''}
    ${showMore?button('さらに表示','rotation-more',{tone:'secondary'}):''}
    ${rows.length?'':`<p class="rotation-empty">会計前の伝票がありません。ホールで来店を登録してください。</p>
      ${button('ホールを開く','navigate',{id:'floor',tone:'secondary'})}`}
    ${sampleButton}
  </div>`;
}

export function renderRotationAssignmentFields(state,ticket,{escape},current=null) {
  const {active,waiting} = splitCastRotation(ticket);
  const pendingIds = new Set([...active,...waiting].filter(row=>row!==current).map(({castId}) => castId));
  const blocked = state.cast.filter(({id,enabled}) => enabled !== false && !pendingIds.has(id) && rotationNgReason(state,ticket,id));
  const candidates = state.cast.filter(({id,enabled}) => enabled !== false && !pendingIds.has(id) && !rotationNgReason(state,ticket,id));
  if (!candidates.length || !current && (ticket.castRotation ?? []).length >= castRotationLimit) return '';
  return `<label class="field"><span>${current?'キャスト':'待機に追加するキャスト'}</span><select name="rotationCastId" required>
    <option value="">選択してください</option>${candidates.map(({id,name}) => `<option value="${escape(id)}"${id===current?.castId?' selected':''}>${escape(name)}</option>`).join('')}</select></label>
    ${blocked.length?`<p class="field-help rotation-ng-hint">NG設定で候補から除外：${blocked.map(({name})=>escape(name)).join('・')}。顧客詳細の「付け回しNG」を確認してください。</p>`:''}
    <label class="field"><span>担当区分</span><select name="rotationAssignmentKind">${Object.entries(castRotationAssignmentLabels).map(([value,label])=>`<option value="${value}"${value===(current?.assignmentKind??'main')?' selected':''}>${label}</option>`).join('')}</select></label>`;
}

function rotationNgSummary(state,ticket,api) {
  const customers=[...new Set([ticket.customerId,...(ticket.companionCustomerIds??[])].filter(Boolean))]
    .map(id=>(state.customers??[]).find(row=>row.id===id)).filter(Boolean);
  const casts=new Map([...(state.cast??[]),...(state.archivedCast??[])].map(row=>[row.id,row.name]));
  const rows=[];
  for(const customer of customers){
    for(const castId of rotationNgIdsForCustomer(state,customer.id,'customer'))rows.push(`お客様NG：${customer.name}様 → ${casts.get(castId)??'退籍キャスト'}`);
    for(const castId of rotationNgIdsForCustomer(state,customer.id,'cast'))rows.push(`キャストNG：${casts.get(castId)??'退籍キャスト'} → ${customer.name}様`);
  }
  return rows.length?`<aside class="rotation-ng-summary"><strong>この伝票のNG設定</strong><ul>${rows.map(row=>`<li>${api.escape(row)}</li>`).join('')}</ul></aside>`:'';
}

export function renderCastRotationTicket(state, ticket, api, now = Date.now()) {
  const {active,waiting} = splitCastRotation(ticket);
  const model = rotationApi(state,api,now);
  const add = api.canAdd === false ? '' : renderRotationAssignmentFields(state,ticket,api);
  const group = (title,key,rows,renderPerson,empty) => `<section class="rotation-section" aria-labelledby="rotation-${key}">
    <h3 id="rotation-${key}">${title}</h3>
    ${rows.length?`<ul class="rotation-people">${rows.map(row=>renderPerson(model,ticket,row,waiting[0])).join('')}</ul>`:`<p class="rotation-empty">${empty}</p>`}</section>`;
  return {body:`<div class="rotation-detail">
    ${rotationNgSummary(state,ticket,api)}
    ${group('接客中','active',active,renderActive,'接客中のキャストはいません。')}
    ${group('待機中','waiting',waiting,renderWaiting,'待機中のキャストはいません。')}
    ${add}${renderCastRotationHistory(ticket,api)}</div>`,canAdd:Boolean(add)};
}
