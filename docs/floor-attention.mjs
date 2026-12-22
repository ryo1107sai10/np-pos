import {visitCountdown} from './visit-workflow.mjs';

const previewCount=4;
const clock=new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});

export function floorAttention(state,automatic,ending){
  if(state.day.status!=='open')return [];
  const autoById=new Map(automatic.map(row=>[row.ticketId,row]));
  const endById=new Map(ending.map(row=>[row.ticketId,row]));
  const rows=[];
  for(const ticket of state.tickets){
    if(!ticket.tableIds?.length)continue;
    const automaticNotice=autoById.get(ticket.id);
    const endingNotice=endById.get(ticket.id);
    let kind,priority,when;
    if(ticket.status==='paid'){
      kind='depart';priority=3;when=ticket.settledAt??ticket.createdAt;
    }else if(ticket.status==='open'&&Number.isSafeInteger(ticket.checkoutRequestedAt)){
      kind='checkout';priority=automaticNotice?0:2;when=automaticNotice?.deadline??ticket.checkoutRequestedAt;
    }else if(ticket.status==='open'&&(automaticNotice||endingNotice)){
      kind='extend';priority=automaticNotice?0:endingNotice.overdue?1:4;when=(automaticNotice??endingNotice).deadline;
    }else continue;
    rows.push({ticket,kind,priority,when,automaticNotice,overdue:endingNotice?.overdue??false});
  }
  return rows.sort((a,b)=>a.priority-b.priority||a.when-b.when||a.ticket.number-b.ticket.number||a.ticket.id.localeCompare(b.ticket.id));
}

export function renderFloorAttention(rows,now,{escape,icon,tableName,areaName,actionLabel,automaticActions,expanded}){
  const item=({ticket,kind,automaticNotice,overdue,when})=>{
    const tables=ticket.tableIds.map(tableName).join('・');
    const areas=[...new Set(ticket.tableIds.map(areaName).filter(Boolean))].join('・');
    const label=kind==='depart'?'退店待ち':kind==='checkout'?'会計依頼':automaticNotice?'自動延長の予告':overdue?'終了超過':'延長確認';
    const timeId=`attention-time-${encodeURIComponent(ticket.id)}`;
    const staticTime=new Date(when);
    const timing=automaticNotice||kind==='extend'
      ? `<time data-ends="${when}">${visitCountdown(when,now)}</time>`
      : Number.isFinite(staticTime.valueOf())?`<time datetime="${staticTime.toISOString()}">${clock.format(staticTime)}${kind==='depart'?' 会計済み':' 受付'}</time>`:'';
    const action=actionLabel(ticket,kind,automaticNotice);
    return `<li class="np-attention-item" data-attention-kind="${kind}"${automaticNotice||overdue?' data-attention-urgent':''}>
      <button class="np-attention-row" type="button" data-action="floor-attention" data-id="${escape(ticket.id)}" aria-label="${escape(`${tables} ${label} ${action}`)}"${timing?` aria-describedby="${timeId}"`:''}>
        <span class="np-attention-symbol" aria-hidden="true">${icon({extend:'clock',checkout:'wallet',depart:'checkout'}[kind],17)}</span>
        <span class="np-attention-context"><strong title="${escape(tables)}">${escape(tables)}</strong><span>${label}${areas?`<span class="np-attention-area"> · ${escape(areas)}</span>`:''}</span></span>
        <span class="np-attention-next"><span id="${timeId}">${timing}</span><span>${action}${icon('chevron-right',14)}</span></span>
      </button>${automaticNotice?automaticActions(ticket,kind):''}</li>`;
  };
  return `<section class="np-floor-attention" aria-labelledby="floor-attention-title">
    <header><span class="np-attention-header-icon" aria-hidden="true">${icon('bell',17)}</span><h2 id="floor-attention-title" tabindex="-1">要対応</h2>
      <span class="np-attention-count" data-attention-count>${rows.length}件</span></header>
    ${rows.length?`<ol class="np-attention-list">${rows.slice(0,previewCount).map(item).join('')}</ol>`:'<p class="np-attention-empty">対応が必要な卓はありません。</p>'}
    ${rows.length>previewCount?`<details data-work-options="floor-attention"${expanded?' open':''}>
      <summary>残り ${rows.length-previewCount}件${icon('chevron-down',14)}</summary><ol class="np-attention-list" start="${previewCount+1}">${rows.slice(previewCount).map(item).join('')}</ol></details>`:''}</section>`;
}
