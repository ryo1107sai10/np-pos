import {cloudConfig} from './cloud-config.mjs';
import {guestSessionIdPattern,guestTokenPattern,guestStoreKey,hashGuestToken,guestPublicView,submitGuestOrder} from './guest-orders.mjs';
const storageKey='np-pos-preview.demo.v1';
const query=new URLSearchParams(location.hash.slice(1));
const sessionId=query.get('session'),token=query.get('token'),storeId=query.get('store');
const mode=query.get('demo')==='1'?'demo':'cloud';
const status=document.querySelector('#guest-status'),menu=document.querySelector('#guest-menu'),history=document.querySelector('#guest-history'),cart=document.querySelector('#guest-cart'),send=document.querySelector('#guest-send'),total=document.querySelector('#guest-total');
const format=value=>new Intl.NumberFormat('ja-JP',{style:'currency',currency:'JPY',maximumFractionDigits:0}).format(value);
const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const valid=()=>guestSessionIdPattern.test(sessionId??'')&&guestTokenPattern.test(token??'')&&(mode==='demo'||/^[\w.:-]{1,128}$/.test(storeId??''));
let view=null,busy=false,request=null;
const quantities=new Map();
let timer;
function notice(text,error=false){status.textContent=text;status.classList.toggle('guest-error',error);}
function fatal(error){view=null;clearInterval(timer);menu.replaceChildren();history.replaceChildren();cart.hidden=true;notice(error.message,true);}
async function demoAccess(input){
  const hash=await hashGuestToken(token);
  const execute=()=>{
    const tokens=JSON.parse(localStorage.getItem(guestStoreKey)??'{}');
    if(tokens[sessionId]?.hash!==hash||tokens[sessionId]?.expiresAt<=Date.now())throw new Error('注文リンクの期限切れ、または別のブラウザーです。デモは同じブラウザーでお試しください。');
    const state=JSON.parse(localStorage.getItem(storageKey)??'null');
    if(!state)throw new Error('デモ注文リンクは同じブラウザーでお試しください。');
    if(input===undefined)return guestPublicView(state,sessionId);
    const result=submitGuestOrder(state,sessionId,input);
    if(!result.replayed){
      // The demo uses the same Web Lock as POS writes. Cloud always uses an atomic server revision.
      const row=result.state.guestOrders.requests.find(row=>row.id===result.requestId);
      result.state.auditLog=[{id:'guest-'+row.id,at:Date.now(),actor:{id:'guest-session:'+sessionId,label:'ゲスト注文',role:'guest'},action:'submitGuestOrder',businessDate:row.date,target:{kind:'ticket',id:row.ticketId,label:'QR注文依頼'},before:null,after:row,reason:'ゲストから注文依頼'},...(result.state.auditLog??[])];
      localStorage.setItem(storageKey,JSON.stringify(result.state));
    }
    return guestPublicView(result.state,sessionId);
  };
  if(navigator.locks?.request)return navigator.locks.request(storageKey,execute);
  if(input!==undefined)throw new Error('このブラウザーでは安全なデモ注文の保存に対応していません。');
  return execute();
}
async function access(input){
  if(!valid())throw new Error('注文リンクが無効です。スタッフにお声がけください。');
  if(mode==='demo')return demoAccess(input);
  if(!cloudConfig.apiBase)throw new Error('クラウド注文の接続先が設定されていません。');
  const base=new URL(cloudConfig.apiBase,location.href).href.replace(/\/$/,'');
  const endpoint=base.endsWith('/api')?base:base+'/api';
  const response=await fetch(endpoint+'/guest-orders/'+encodeURIComponent(storeId)+'/'+encodeURIComponent(sessionId),
    {method:input===undefined?'GET':'POST',headers:{Authorization:'Bearer '+token,...(input!==undefined&&{'Content-Type':'application/json'})},...(input!==undefined&&{body:JSON.stringify(input)}),credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'});
  const data=await response.json();
  if(!response.ok){const err=new Error(data.error?.message??'注文サービスに接続できません。');err.status=response.status;throw err;}
  return data;
}
function display(){
  if(!view)return;
  const groups=new Map();
  for(const item of view.menu){if(!groups.has(item.category))groups.set(item.category,[]);groups.get(item.category).push(item);}
  for(const id of quantities.keys())if(!request&&!view.menu.some(row=>row.id===id&&row.available))quantities.delete(id);
  menu.innerHTML=[...groups].map(([name,rows])=>`<h2>${escape(name)}</h2><div class="guest-products">${rows.map(item=>`<article class="guest-product"><div><h3>${escape(item.name)}</h3><span class="guest-price">${format(item.unitPrice)}</span></div>
    ${item.available?`<div class="guest-stepper"><button type="button" data-id="${escape(item.id)}" data-change="-1" aria-label="${escape(item.name)}を減らす" ${busy||request?'disabled':''}>−</button><output>${quantities.get(item.id)??0}</output><button type="button" data-id="${escape(item.id)}" data-change="1" aria-label="${escape(item.name)}を増やす" ${busy||request?'disabled':''}>＋</button></div>`:'<span class="guest-sold">提供休止中</span>'}</article>`).join('')}</div>`).join('')||'<p>現在注文できる商品はありません。</p>';
  const labels={pending:'スタッフ確認待ち',approved:'注文受付済み',rejected:'受付できませんでした',expired:'期限切れ'};
  history.innerHTML=view.requests.length?`<h2>ご注文状況</h2>${view.requests.slice().reverse().map(row=>`<article class="guest-product guest-history-row"><strong>${labels[row.status]??''}</strong><ul>${row.items.map(item=>`<li>${escape(item.name)} ×${item.quantity}</li>`).join('')}</ul></article>`).join('')}`:'';
  const amount=request?request.items.reduce((sum,row)=>sum+row.expectedUnitPrice*row.quantity,0):view.menu.reduce((sum,row)=>sum+row.unitPrice*(quantities.get(row.id)??0),0);
  total.textContent=format(amount);cart.hidden=false;send.disabled=busy||(!request&&!quantities.size);
  send.textContent=request?'同じ注文を再送':'注文を依頼する';
}
const pendingIdKey='np-pos-preview.guest-request.'+(sessionId??'');
try{request=JSON.parse(sessionStorage.getItem(pendingIdKey)??'null');if(!request?.requestId||!Array.isArray(request.items))request=null;if(request?.items)for(const item of request.items)quantities.set(item.menuId,item.quantity);}catch{request=null;}
function clearRequest(){request=null;try{sessionStorage.removeItem(pendingIdKey);}catch{}}
menu.addEventListener('click',event=>{
  const target=event.target.closest('button[data-change]');
  if(!target||busy||!view||request)return;
  const id=target.dataset.id,qty=Math.min(10,Math.max(0,(quantities.get(id)??0)+Number(target.dataset.change)));
  if(qty)quantities.set(id,qty);else quantities.delete(id);
  display();
});
async function refresh(){
  if(busy)return;
  try{
    view=await access();if(request&&view.requests.some(row=>row.id===request.requestId)){clearRequest();quantities.clear();}
    notice('注文受付中 · 表示金額は商品小計です。サービス料・税等は店舗でご精算します。');display();
  }catch(error){if(!view||error.status===403||mode==='demo')fatal(error);else notice(error.message,true);}
}
send.addEventListener('click',async()=>{
  if(busy||!view||(!request&&!quantities.size))return;
  const items=view.menu.filter(row=>quantities.has(row.id)).map(row=>({menuId:row.id,quantity:quantities.get(row.id),expectedUnitPrice:row.unitPrice}));
  if(!request){
    if(items.length>10||items.reduce((sum,row)=>sum+row.quantity,0)>30){notice('一度に10種類・合計30点まで選択してください。',true);return;}
    request={requestId:crypto.randomUUID(),items};try{sessionStorage.setItem(pendingIdKey,JSON.stringify(request));}catch{}
  }
  busy=true;display();notice('スタッフへの注文依頼を送信しています…');
  try{view=await access(request);clearRequest();quantities.clear();notice('注文依頼を送信しました。スタッフの確認をお待ちください。');}
  catch(error){
    if(error.status===403){fatal(error);return;}
    // A definitive rejection was not saved; allow the guest to edit. Ambiguous network errors
    // retain the exact id and payload so retrying cannot create a duplicate.
    if(error.status===422||mode==='demo'){clearRequest();}
    notice(error.message+(request?' 同じ注文を再送できます。':''),true);
  }
  finally{busy=false;display();}
});
if(valid()){
  void refresh();timer=setInterval(()=>void refresh(),10_000);
}else fatal(new Error('注文リンクが無効です。スタッフにお声がけください。'));
window.addEventListener('storage',event=>{if(mode==='demo'&&event.key===storageKey)void refresh();});
