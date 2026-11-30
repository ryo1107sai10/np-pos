// Guest ordering is a request workflow, never a direct financial operation.
import {isMenuSoldOut} from './menu-availability.mjs';
export const guestSessionLifetime=60*60*1000;
export const guestSessionIdPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const guestTokenPattern=/^[0-9a-f]{64}$/;
export const guestStoreKey='np-pos-preview.guest-demo.v1';
export const guestActions=['issueGuestOrderSession','revokeGuestOrderSession','reviewGuestOrderRequest'];
const insist=(condition,message)=>{if(!condition)throw new Error(message);};
const exactKeys=(value,keys)=>value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).every(key=>keys.includes(key));
const isId=id=>typeof id==='string'&&guestSessionIdPattern.test(id);
const menuId=id=>typeof id==='string'&&/^[\w.:-]{1,128}$/.test(id);
const sameTables=(a,b)=>a.length===b.length&&a.every(id=>b.includes(id));
const activeTicket=(state,session)=>state.day.status==='open'&&state.day.date===session.date
  &&state.tickets.find(row=>row.id===session.ticketId&&row.status==='open'&&sameTables(row.tableIds,session.tableIds));
const sessions=state=>state.guestOrders?.sessions??[];
const requests=state=>state.guestOrders?.requests??[];
export const getGuestSession=(state,id)=>sessions(state).find(row=>row.id===id);
export const getGuestRequests=(state,ticketId)=>requests(state).filter(row=>row.ticketId===ticketId);
export function guestSessionIsActive(state,session,now=Date.now()){
  return Boolean(session&&!session.revokedAt&&session.expiresAt>now&&activeTicket(state,session));
}
export function invalidateGuestSessions(state,now=Date.now()){
  if(!state.guestOrders)return;
  for(const session of sessions(state)){
    if(!session.revokedAt&&(session.expiresAt<=now||!activeTicket(state,session))){
      session.revokedAt=now;session.revokedReason=session.expiresAt<=now?'expired':'visit-changed';
    }
    if(session.revokedAt)for(const request of requests(state))if(request.sessionId===session.id&&request.status==='pending'){
      request.status='expired';request.reviewedAt=now;
    }
  }
}
export function guestMenuEligible(item){
  return Boolean(item&&item.enabled!==false&&!item.requiresCast&&!item.optionGroups?.length&&!item.bundleComponents?.length
    &&['ドリンク','ボトル','フード'].includes(item.category)&&Number.isSafeInteger(item.price)&&item.price>=0);
}
function stocked(state,items){
  const totals=new Map();
  for(const {menuId,quantity} of items){
    const item=state.menu.find(row=>row.id===menuId);
    for(const use of item.recipe??[])totals.set(use.stockId,(totals.get(use.stockId)??0)+use.quantity*quantity);
  }
  return [...totals].every(([id,amount])=>{const item=state.stock.find(row=>row.id===id);return item&&item.quantity+1e-8>=amount;});
}
export function guestPublicView(state,sessionId,now=Date.now()){
  const session=getGuestSession(state,sessionId);
  insist(guestSessionIsActive(state,session,now),'注文リンクの有効期限が切れています。スタッフにお声がけください。');
  // No client, employee, ticket, stock quantity, internal configuration, or other seat data.
  return {expiresAt:session.expiresAt,menu:state.menu.filter(guestMenuEligible).map(item=>({
    id:item.id,name:item.name,category:item.category,unitPrice:item.price,available:!isMenuSoldOut(state,item.id)&&stocked(state,[{menuId:item.id,quantity:1}]),
  })),requests:requests(state).filter(row=>row.sessionId===sessionId).map(row=>({
    id:row.id,status:row.status,submittedAt:row.submittedAt,items:row.items.map(({name,unitPrice,quantity})=>({name,unitPrice,quantity})),
  }))};
}
function validateRequestInput(input){
  insist(exactKeys(input,['requestId','items'])&&isId(input.requestId)&&Array.isArray(input.items)&&input.items.length>0&&input.items.length<=10,
    '注文内容を確認してください。');
  const seen=new Set();let count=0;
  for(const item of input.items){
    insist(exactKeys(item,['menuId','quantity','expectedUnitPrice'])&&menuId(item.menuId)&&!seen.has(item.menuId)
      &&Number.isSafeInteger(item.quantity)&&item.quantity>=1&&item.quantity<=10&&Number.isSafeInteger(item.expectedUnitPrice)&&item.expectedUnitPrice>=0,
      '商品・数量・価格を確認してください。');
    seen.add(item.menuId);count+=item.quantity;
  }
  insist(count<=30,'一度に注文できるのは30点までです。');
}
function pricedItems(state,items){
  const output=items.map(({menuId,quantity,expectedUnitPrice})=>{
    const item=state.menu.find(row=>row.id===menuId);
    insist(guestMenuEligible(item)&&!isMenuSoldOut(state,menuId),'提供できない商品が含まれています。');
    insist(item.price===expectedUnitPrice,'商品の価格が変わりました。メニューを再読み込みしてください。');
    return {menuId,name:item.name,unitPrice:item.price,quantity};
  });
  insist(stocked(state,output),'在庫が不足しています。注文内容をご確認ください。');
  return output;
}
function sameInput(request,input){return request.items.length===input.items.length&&request.items.every((row,i)=>
  row.menuId===input.items[i].menuId&&row.quantity===input.items[i].quantity&&row.unitPrice===input.items[i].expectedUnitPrice);}
export function submitGuestOrder(state,sessionId,input,now=Date.now()){
  validateRequestInput(input);
  const session=getGuestSession(state,sessionId);
  insist(guestSessionIsActive(state,session,now),'注文リンクの有効期限が切れています。スタッフにお声がけください。');
  const previous=requests(state).find(row=>row.sessionId===sessionId&&row.id===input.requestId);
  if(previous){insist(sameInput(previous,input),'同じ注文番号で内容を変更できません。');return {state,requestId:previous.id,replayed:true};}
  insist(!requests(state).some(row=>row.id===input.requestId),'注文番号が重複しています。再読み込みしてください。');
  const related=requests(state).filter(row=>row.sessionId===sessionId);
  insist(requests(state).length<8000&&related.length<40&&related.filter(row=>row.status==='pending').length<5,'注文数の上限に達しました。スタッフにお声がけください。');
  const next=structuredClone(state);
  const row={id:input.requestId,sessionId,ticketId:session.ticketId,date:session.date,status:'pending',submittedAt:now,items:pricedItems(state,input.items)};
  next.guestOrders.requests.push(row);
  return {state:next,requestId:row.id,replayed:false};
}
export function applyGuestStaffAction(state,action,now,actor,addOrder){
  insist(['admin','manager','staff'].includes(actor.role),'注文管理の権限がありません。');
  state.guestOrders??={sessions:[],requests:[]};
  invalidateGuestSessions(state,now);
  if(action.type==='issueGuestOrderSession'){
    insist(exactKeys(action,['type','ticketId','sessionId','tokenHash'])&&menuId(action.ticketId)&&isId(action.sessionId)&&typeof action.tokenHash==='string'&&guestTokenPattern.test(action.tokenHash)&&!getGuestSession(state,action.sessionId),'注文リンクの番号を確認してください。');
    const ticket=state.tickets.find(row=>row.id===action.ticketId&&row.status==='open');
    insist(state.day.status==='open'&&ticket,'利用中の伝票を選択してください。');
    // Session history is short-lived operational metadata. Long-term business changes remain in the audit log.
    const cutoff=now-30*24*60*60*1000;
    state.guestOrders.sessions=state.guestOrders.sessions.filter(row=>row.expiresAt>=cutoff);
    const retained=new Set(sessions(state).map(row=>row.id));
    state.guestOrders.requests=state.guestOrders.requests.filter(row=>retained.has(row.sessionId));
    insist(sessions(state).length<2000&&requests(state).length<8000,'QR注文の保存上限に達しました。管理者にご相談ください。');
    for(const previous of sessions(state))if(previous.ticketId===ticket.id&&!previous.revokedAt){previous.revokedAt=now;previous.revokedReason='replaced';}
    const session={id:action.sessionId,ticketId:ticket.id,date:state.day.date,tableIds:[...ticket.tableIds],issuedAt:now,expiresAt:now+guestSessionLifetime};
    state.guestOrders.sessions.push(session);
    invalidateGuestSessions(state,now);
    return state;
  }
  if(action.type==='revokeGuestOrderSession'){
    insist(exactKeys(action,['type','ticketId','sessionId'])&&menuId(action.ticketId)&&isId(action.sessionId),'注文リンクを確認してください。');
    const session=getGuestSession(state,action.sessionId);
    insist(session&&session.ticketId===action.ticketId&&guestSessionIsActive(state,session,now),'リンクはすでに無効です。');
    session.revokedAt=now;session.revokedReason='staff';
    invalidateGuestSessions(state,now);
    return state;
  }
  insist(exactKeys(action,['type','ticketId','requestId','decision'])&&menuId(action.ticketId)&&isId(action.requestId),'注文依頼を確認してください。');
  const request=requests(state).find(row=>row.id===action.requestId&&row.ticketId===action.ticketId);
  insist(request&&request.status==='pending','確認できる注文依頼が見つかりません。');
  insist(['approve','reject'].includes(action.decision),'承認またはお断りを選択してください。');
  if(action.decision==='reject'){
    request.status='rejected';request.reviewedAt=now;return state;
  }
  insist(guestSessionIsActive(state,getGuestSession(state,request.sessionId),now),'注文リンクが無効です。');
  const orderItems=request.items.map(({menuId,quantity,unitPrice})=>({menuId,quantity,expectedUnitPrice:unitPrice}));
  pricedItems(state,orderItems);
  const updated=addOrder(state,{type:'order',ticketId:request.ticketId,items:orderItems});
  const reviewed=requests(updated).find(row=>row.id===request.id);
  reviewed.status='approved';reviewed.reviewedAt=now;
  return updated;
}
export async function hashGuestToken(token){
  insist(typeof token==='string'&&guestTokenPattern.test(token),'注文リンクを確認してください。');
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token)))].map(x=>x.toString(16).padStart(2,'0')).join('');
}
export async function createGuestCredentials(){
  const sessionId=crypto.randomUUID();
  const token=[...crypto.getRandomValues(new Uint8Array(32))].map(x=>x.toString(16).padStart(2,'0')).join('');
  return {sessionId,token,tokenHash:await hashGuestToken(token)};
}
export function validateGuestOrdersSnapshot(state){
  if(state?.guestOrders===undefined)return true;
  const data=state.guestOrders;
  if(!exactKeys(data,['sessions','requests'])||!Array.isArray(data.sessions)||data.sessions.length>2000||!Array.isArray(data.requests)||data.requests.length>8000)return false;
  const sessionMap=new Map();
  for(const row of data.sessions){
    if(!exactKeys(row,['id','ticketId','date','tableIds','issuedAt','expiresAt','revokedAt','revokedReason'])||!isId(row.id)||sessionMap.has(row.id)
      ||!menuId(row.ticketId)||typeof row.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(row.date)
      ||!Array.isArray(row.tableIds)||!row.tableIds.length||row.tableIds.length>100||row.tableIds.some(id=>!menuId(id))||new Set(row.tableIds).size!==row.tableIds.length
      ||!Number.isSafeInteger(row.issuedAt)||row.expiresAt!==row.issuedAt+guestSessionLifetime
      ||(row.revokedAt!==undefined&&(!Number.isSafeInteger(row.revokedAt)||!['expired','visit-changed','replaced','staff'].includes(row.revokedReason))))return false;
    sessionMap.set(row.id,row);
  }
  const ids=new Set();
  for(const row of data.requests){
    if(!row||typeof row!=='object')return false;
    const session=sessionMap.get(row.sessionId);
    if(!exactKeys(row,['id','sessionId','ticketId','date','status','submittedAt','items','reviewedAt'])||!isId(row.id)||ids.has(row.id)||!session||row.ticketId!==session.ticketId||row.date!==session.date
      ||!['pending','approved','rejected','expired'].includes(row.status)||!Number.isSafeInteger(row.submittedAt)
      ||!Array.isArray(row.items)||!row.items.length||row.items.length>10||row.items.some(item=>!exactKeys(item,['menuId','name','unitPrice','quantity'])||!menuId(item.menuId)||typeof item.name!=='string'||item.name.length>200
        ||!Number.isSafeInteger(item.unitPrice)||item.unitPrice<0||!Number.isSafeInteger(item.quantity)||item.quantity<1||item.quantity>10)
      ||(row.status!=='pending'&&!Number.isSafeInteger(row.reviewedAt)))return false;
    ids.add(row.id);
  }
  return true;
}
