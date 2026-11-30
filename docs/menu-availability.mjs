const ordinary=item=>item&&!['セット','延長'].includes(item.category);
const idValid=id=>typeof id==='string'&&/^[\w.:-]{1,128}$/.test(id);
export function isMenuSoldOut(state,menuId){return state?.menuSoldOut?.date===state?.day?.date&&state?.menuSoldOut?.menuIds?.includes(menuId)===true;}
export function validMenuSoldOutCommand(action){return idValid(action?.menuId)&&typeof action.soldOut==='boolean'&&typeof action.reason==='string'&&action.reason.trim().length>0&&action.reason.trim().length<=120;}
export function applyMenuSoldOut(state,action,actor){
 if(!['admin','manager'].includes(actor.role))throw new Error('売切設定にはマネージャー以上の権限が必要です。');
 if(!validMenuSoldOutCommand(action))throw new Error('商品と売切設定・変更理由を確認してください。');
 if(state.day.status!=='open')throw new Error('本日の営業を開店してから売切を設定してください。');
 const item=state.menu.find(row=>row.id===action.menuId);
 if(!ordinary(item)||item.enabled===false)throw new Error('注文できる商品を選択してください。');
 const ids=new Set(state.menuSoldOut?.date===state.day.date?state.menuSoldOut.menuIds:[]);
 if(action.soldOut)ids.add(action.menuId);else ids.delete(action.menuId);
 state.menuSoldOut={date:state.day.date,menuIds:[...ids]};
}
export function reconcileMenuSoldOut(state){
 if(!state.menuSoldOut)return;
 if(state.menuSoldOut.date!==state.day.date){delete state.menuSoldOut;return;}
 const retained=new Set(state.menu.filter(ordinary).map(item=>item.id));
 state.menuSoldOut.menuIds=state.menuSoldOut.menuIds.filter(id=>retained.has(id));
}
export function validMenuSoldOutSnapshot(state){
 const entry=state.menuSoldOut;
 return entry===undefined||Boolean(entry&&entry.date===state.day.date&&Array.isArray(entry.menuIds)&&new Set(entry.menuIds).size===entry.menuIds.length&&entry.menuIds.every(id=>state.menu.some(item=>ordinary(item)&&item.id===id)));
}
