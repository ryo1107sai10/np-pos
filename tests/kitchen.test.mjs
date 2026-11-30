import test from 'node:test';
import assert from 'node:assert/strict';
import {apply,createDemo,quote,summary} from '../docs/engine.mjs';
import {getKitchenBoard,validKitchenLine,kitchenStage} from '../docs/kitchen.mjs';
import {roleAllowsCommand,roleAllowsPage} from '../docs/role-policy.mjs';
const now=Date.parse('2026-11-30T20:00:00+09:00');
const manager={id:'mgr',label:'合成管理者',role:'manager'};
const staff={id:'staff',label:'合成スタッフ',role:'staff'};
function fixture(){
  let state=apply(createDemo('closed',now),{type:'open',openingCash:20000},now);
  state=apply(state,{type:'seat',tableIds:['a1'],guests:1,setId:'set60'},now,staff);
  const ticketId=state.tickets[0].id;
  state=apply(state,{type:'order',ticketId,items:[{menuId:'highball',quantity:1}]},now+1000,staff);
  const lineId=state.tickets[0].lines.at(-1).id;
  return {state,ticketId,lineId};
}
const stage=(state,ticketId,lineId,stage,at)=>apply(state,{type:'kitchenStage',ticketId,lineId,stage},at,staff);
test('kitchen lifecycle has chronological stages, preserves charges and stock, and detects delays',()=>{
  let {state,ticketId,lineId}=fixture();
  const before=quote(state,ticketId);const stock=structuredClone(state.stock),movements=structuredClone(state.movements);
  assert.equal(getKitchenBoard(state,{now:now+11*60000}).overdue,1);
  state=stage(state,ticketId,lineId,'preparing',now+2000);
  state=stage(state,ticketId,lineId,'ready',now+3000);
  state=stage(state,ticketId,lineId,'served',now+4000);
  const line=state.tickets[0].lines.at(-1);
  assert.equal(kitchenStage(line),'served');assert.equal(line.kitchenStartedAt,now+2000);assert.equal(line.kitchenReadyAt,now+3000);
  assert.equal(line.providedAt,now+4000);assert.ok(validKitchenLine(line));
  state=stage(state,ticketId,lineId,'served',now+5000);assert.equal(state.tickets[0].lines.at(-1).providedAt,now+4000);
  assert.deepEqual(quote(state,ticketId),before);assert.deepEqual(state.stock,stock);assert.deepEqual(state.movements,movements);
  assert.throws(()=>stage(state,ticketId,lineId,'preparing',now+6000),/注文状態/);
  assert.ok(state.auditLog.some(row=>row.action==='kitchenStage'&&row.after?.line?.kitchenReadyAt===now+3000));
});
test('prepared cancellations retain physical consumption, queued cancellation can return stock',()=>{
  let {state,ticketId,lineId}=fixture();const stock=structuredClone(state.stock);
  state=stage(state,ticketId,lineId,'preparing',now+2000);
  assert.throws(()=>apply(state,{type:'cancelLine',ticketId,lineId,returnStock:true,reason:'合成取消'},now+3000,manager),/在庫に戻せません/);
  state=apply(state,{type:'cancelLine',ticketId,lineId,returnStock:false,reason:'合成取消'},now+3000,manager);
  assert.deepEqual(state.stock,stock);assert.equal(getKitchenBoard(state).counts.cancelled,1);
  const queued=fixture();const returned=apply(queued.state,{type:'cancelLine',ticketId:queued.ticketId,lineId:queued.lineId,returnStock:true,reason:'準備前'},now+2000,manager);
  assert.ok(returned.stock.find(item=>item.id==='whisky').quantity>queued.state.stock.find(item=>item.id==='whisky').quantity);
});
test('kitchen can complete preparation after checkout before departure, without changing settlement',()=>{
  let {state,ticketId,lineId}=fixture();state=stage(state,ticketId,lineId,'preparing',now+2000);
  state=apply(state,{type:'settle',ticketId,payments:[{method:'cash',amount:quote(state,ticketId).remaining}]},now+3000,staff);
  const settlement=structuredClone(state.tickets[0].settlement),cash=summary(state).expectedCash;
  state=stage(state,ticketId,lineId,'ready',now+4000);state=stage(state,ticketId,lineId,'served',now+5000);
  assert.deepEqual(state.tickets[0].settlement,settlement);assert.equal(summary(state).expectedCash,cash);
  state=apply(state,{type:'depart',ticketId},now+6000,staff);
  assert.throws(()=>stage(state,ticketId,lineId,'served',now+7000),/営業中/);
});
test('custom role and disabled order permission gate the board and commands',()=>{
  const {state}=fixture();state.rolePolicy={staff:{label:'スタッフ',disabled:['orders']}};
  assert.equal(roleAllowsPage(state,'staff','kitchen'),false);
  assert.equal(roleAllowsCommand(state,'staff',{type:'kitchenStage'}),false);
});
