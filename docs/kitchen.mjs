// Kitchen work tracks physical preparation independently from payment/accounting.
export const kitchenStages=Object.freeze({queued:'受付',preparing:'準備中',ready:'提供待ち',served:'提供済み',cancelled:'取消'});
export const isKitchenLine=line=>Boolean(line&&typeof line.category==='string'&&!['セット','延長','指名','同伴'].includes(line.category)&&line.menuId!=='nominationExtra');
const transitions={queued:['preparing','ready','served'],preparing:['ready','served'],ready:['served'],served:[],cancelled:[]};
export const canAdvanceKitchenLine=(line,stage)=>isKitchenLine(line)&&transitions[kitchenStage(line)].includes(stage);
export const stockReusable=line=>line.providedAt==null&&line.kitchenStartedAt==null;
export function kitchenStage(line){
  if(line.cancelledAt!=null)return 'cancelled';
  if(line.providedAt!=null)return 'served';
  if(line.kitchenReadyAt!=null)return 'ready';
  return line.kitchenStartedAt!=null?'preparing':'queued';
}
const validTime=value=>Number.isSafeInteger(value)&&value>=0;
export function validKitchenLine(line){
  if(line.kitchenStartedAt===undefined&&line.kitchenReadyAt===undefined)return true;
  return isKitchenLine(line)&&validTime(line.createdAt)&&validTime(line.kitchenStartedAt)&&line.kitchenStartedAt>=line.createdAt
    && (line.kitchenReadyAt===undefined||validTime(line.kitchenReadyAt)&&line.kitchenReadyAt>=line.kitchenStartedAt)
    && (line.providedAt==null||validTime(line.providedAt)&&line.providedAt>=(line.kitchenReadyAt??line.kitchenStartedAt))
    && (line.cancelledAt==null||validTime(line.cancelledAt)&&line.cancelledAt>=(line.kitchenReadyAt??line.kitchenStartedAt));
}
const id=value=>typeof value==='string'&&value.length>0&&value.length<=128;
export function validKitchenCommand(command){return id(command.ticketId)&&id(command.lineId)&&['preparing','ready','served'].includes(command.stage);}
export function applyKitchenStage(state,ticket,command,now,actor){
  if(!['admin','manager','staff'].includes(actor.role)||!validKitchenCommand(command))throw new Error('厨房の操作内容を確認してください。');
  if(state.day.status!=='open'||!['open','paid'].includes(ticket.status))throw new Error('営業中の利用・会計済み伝票を選択してください。');
  const line=ticket.lines.find(row=>row.id===command.lineId);
  if(!isKitchenLine(line)||!validTime(now)||now<line.createdAt)throw new Error('提供対象の商品を確認してください。');
  const current=kitchenStage(line);
  if(current===command.stage)return;
  if(!transitions[current].includes(command.stage))throw new Error('注文状態が変更されました。最新の注文を確認してください。');
  if(command.stage==='preparing'||command.stage==='ready')line.kitchenStartedAt??=now;
  if(command.stage==='ready')line.kitchenReadyAt=now;
  if(command.stage==='served')line.providedAt=now;
  if(!validKitchenLine(line))throw new Error('注文の時刻を確認してください。');
}
export function getKitchenBoard(state,{now=Date.now()}={}){
  const rows=[];
  const tableNames=new Map([...(state.archivedTables??[]),...(state.tables??[])].map(({id,name})=>[id,name]));
  for(const ticket of state.tickets??[]){
    const active=['open','paid'].includes(ticket.status);
    const ids=ticket.tableIds?.length?ticket.tableIds:(ticket.tableHistory??[]).map(entry=>entry.tableId);
    const tables=(ticket.tableLabels??[...new Set(ids)].map(id=>tableNames.get(id)??id)).join('・');
    for(const line of ticket.lines??[]){
      if(!isKitchenLine(line))continue;
      const originStage=kitchenStage(line);
      const stage=['void','cancelled','merged'].includes(ticket.status)?'cancelled':originStage;
      // Departed unserved orders are kept visible for follow-up, never mutated.
      const elapsed=validTime(line.createdAt)?Math.max(0,Math.floor(((line.providedAt??line.cancelledAt??now)-line.createdAt)/60000)):null;
      rows.push({ticketId:ticket.id,lineId:line.id,number:ticket.number,tableLabel:tables||'退店／取消済み',name:line.name,quantity:line.quantity,
        orderedAt:line.createdAt,finishedAt:stage==='cancelled'?line.cancelledAt??ticket.voidedAt:line.providedAt,
        stage,elapsed,active,overdue:active&&['queued','preparing','ready'].includes(stage)&&elapsed!==null&&elapsed>=10});
    }
  }
  rows.sort((a,b)=>(a.orderedAt??0)-(b.orderedAt??0)||String(a.lineId).localeCompare(String(b.lineId)));
  return {rows,counts:Object.fromEntries(Object.keys(kitchenStages).map(stage=>[stage,rows.filter(row=>row.stage===stage).length])),
    overdue:rows.filter(row=>row.overdue).length,needsReview:rows.filter(row=>!row.active&&!['served','cancelled'].includes(row.stage)).length};
}
