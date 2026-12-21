import {getKitchenBoard,kitchenStages} from './kitchen.mjs';

const time=new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export const kitchenFilters=Object.freeze({
  all:'すべて',queued:'未着手',preparing:'調理中',ready:'提供待ち',
});
export const kitchenListLimit=20;
const unfinished=new Set(['queued','preparing','ready']);
const stageLabels={...kitchenStages,queued:'未着手',preparing:'調理中'};
const searchKey=value=>value.normalize('NFKC').toLocaleLowerCase('ja')
  .replace(/[ァ-ヶ]/gu,char=>String.fromCharCode(char.charCodeAt(0)-0x60))
  .replace(/[‐‑‒–—−]/gu,'-');

function stageButton(row,label,stage,{escape,button,busy},tone){
  return button(label,'kitchen-stage',{id:row.lineId,tone,disabled:Boolean(busy),
    data:`data-ticket="${escape(row.ticketId)}" data-stage="${stage}"`});
}

function renderKitchenCard(row,api){
  const {escape,icon,canEdit,busy,lineActions}=api;
  const canAdvance=canEdit&&row.active&&unfinished.has(row.stage);
  const stage=row.stage;
  let direct='';
  if(canAdvance){
    if(stage==='queued')direct+=stageButton(row,'調理開始','preparing',api,'primary');
    if(stage==='preparing')direct+=stageButton(row,'調理完了','ready',api,'secondary');
    direct+=stageButton(row,'提供済みにする','served',api,stage==='queued'?'secondary':'primary');
  }
  const options=(row.active?lineActions(row):'')
    +(canAdvance&&stage==='queued'?stageButton(row,'提供待ちにする','ready',api,'secondary'):'');
  const ordered=Number.isSafeInteger(row.orderedAt)?`受付 ${time.format(row.orderedAt)}`:'';
  const finished=Number.isSafeInteger(row.finishedAt)?`${stageLabels[stage]} ${time.format(row.finishedAt)}`:'';
  const elapsed=unfinished.has(stage)&&row.elapsed!==null?`待ち ${row.elapsed}分`:'';
  const detail=[ordered,finished,elapsed].filter(Boolean).join(' · ');
  return `<article class="np-kitchen-card${row.overdue?' np-kitchen-delayed':''}" data-kitchen-line="${escape(row.lineId)}"
      ${busy===row.lineId?' aria-busy="true"':''}>
    <header><span class="np-kitchen-table">${escape(row.tableLabel)}</span>
      <span class="np-kitchen-stage" data-stage="${stage}">${stageLabels[stage]}</span></header>
    <h3>${escape(row.name)} <span>×${escape(row.quantity)}</span></h3>
    ${detail?`<p class="np-kitchen-meta">${detail}</p>`:''}
    ${row.overdue?'<span class="np-kitchen-warning">提供遅れ</span>':''}
    ${direct?`<div class="np-kitchen-actions">${direct}</div>`:''}
    ${options?`<details class="np-kitchen-options" data-work-options="kitchen-${escape(row.lineId)}"${api.openOptions.has('kitchen-'+row.lineId)?' open':''}>
      <summary aria-label="${escape(row.tableLabel)} ${escape(row.name)}のその他">その他${icon('chevron-down',14)}</summary>
      <div class="np-kitchen-actions">${options}</div></details>`:''}
    </article>`;
}

export function renderKitchenBoard(state,api){
  const {escape,icon,button,query='',filter='all',limits={},openOptions=new Set(),now}=api;
  const board=getKitchenBoard(state,{now});
  const active=board.rows.filter(row=>row.active&&unfinished.has(row.stage));
  const words=searchKey(query).trim().split(/\s+/u).filter(Boolean);
  const partial=state.tickets.some(ticket=>ticket.npTargetStub===true&&['open','paid'].includes(ticket.status));
  const matches=row=>{
    if(!words.length)return true;
    const searchable=searchKey(`${row.tableLabel} ${row.name}`);
    return words.every(word=>searchable.includes(word));
  };
  const filtered=active.filter(row=>(filter==='all'||row.stage===filter)&&matches(row));
  const review=board.rows.filter(row=>!row.active&&unfinished.has(row.stage)&&matches(row));
  const history=board.rows.filter(row=>!unfinished.has(row.stage)&&matches(row))
    .sort((a,b)=>(b.finishedAt??b.orderedAt??0)-(a.finishedAt??a.orderedAt??0));
  const counts={all:active.length,queued:0,preparing:0,ready:0};
  for(const row of active)counts[row.stage]++;
  const cards=(rows,key,empty)=>{
    const limit=limits[key]??kitchenListLimit;
    return rows.length
      ? `<div class="np-kitchen-grid">${rows.slice(0,limit).map(row=>renderKitchenCard(row,{...api,openOptions})).join('')}</div>
        ${rows.length>limit?button('さらに表示','kitchen-more',{id:key,tone:'secondary'}):''}`
      : `<p class="np-kitchen-empty">${empty}</p>`;
  };
  const secondary=(key,title,rows)=>rows.length
    ? `<details class="np-kitchen-section" data-work-options="kitchen-${key}"${words.length||openOptions.has('kitchen-'+key)?' open':''}>
      <summary>${title}<span>${rows.length}件</span>${icon('chevron-down',16)}</summary>${cards(rows,key,'')}</details>`:'';
  return `<div class="np-kitchen-workspace">
    <section class="np-kitchen-pending" aria-label="未提供の注文">
      <header class="np-kitchen-heading"><h2>未提供の注文</h2><span>${active.length}件${board.overdue?` · 提供遅れ ${board.overdue}件`:''}</span></header>
      <label class="field np-kitchen-search"><span class="sr-only">卓名や商品名で検索</span>${icon('search',17)}
        <input type="search" name="kitchenSearch" maxlength="80" value="${escape(query)}" autocomplete="off" placeholder="卓名や商品名で検索"></label>
      <div class="np-kitchen-filters" role="group" aria-label="提供状況">${Object.entries(kitchenFilters).map(([id,label])=>
        button(`${label} ${counts[id]}`,'kitchen-filter',{id,data:`aria-label="${label}" aria-pressed="${filter===id}"`})).join('')}</div>
      ${partial?`<div class="notice"><p>ここには取得済みの注文を表示しています。卓ごとの明細はホールで確認できます。</p>
        ${button('ホールで卓を確認','navigate',{id:'floor',tone:'secondary'})}</div>`:''}
      ${words.length||filter!=='all'?`<p class="np-kitchen-meta" role="status">該当する未提供の注文 ${filtered.length}件</p>`:''}
      ${cards(filtered,'active',words.length||filter!=='all'?'条件に一致する未提供の注文はありません。'
        :partial?'取得済みの未提供注文はありません。':'未提供の注文はありません。')}</section>
    ${secondary('review','退店後の未提供',review)}
    ${secondary('history','提供済み・取消の履歴',history)}
  </div>`;
}
