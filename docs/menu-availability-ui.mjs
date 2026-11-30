import {isMenuSoldOut} from './menu-availability.mjs';
export function renderSoldOutMenu(state,{escape,button,yen}){
 const items=state.menu.filter(item=>item.enabled!==false&&!['セット','延長'].includes(item.category));
 if(state.day.status!=='open')return '<p class="form-copy">本日の営業を開店すると売切設定が利用できます。</p>';
 return `<p class="form-copy">本日売切にした商品は新規注文を受け付けません。すでに確定している注文や商品マスターは維持され、次の開店時に売切が解除されます。</p>
 <section class="np-cloud-card"><h3>${escape(state.day.date)}営業日 · 売切 ${items.filter(item=>isMenuSoldOut(state,item.id)).length}件</h3><ul class="np-cloud-people">${items.map(item=>{const sold=isMenuSoldOut(state,item.id);return `<li class="np-cloud-person"><span class="np-cloud-identity"><strong>${escape(item.name)}</strong><small>${yen(item.price)} · ${sold?'売切':'販売中'}</small></span>${button(sold?'販売を再開':'本日売切にする','menu-sold-out-change',{id:item.id,tone:sold?'primary':'quiet'})}</li>`;}).join('')}</ul></section>`;
}
export function renderSoldOutChange(state,id,{escape}){
 const item=state.menu.find(row=>row.id===id);
 if(!item)return {body:'<p>商品が見つかりません。</p>',primary:null};
 const sold=isMenuSoldOut(state,id);
 return {body:`<p class="form-copy">${escape(item.name)}を${sold?'販売再開':'本日売切'}として記録します。</p><label class="field"><span>変更理由</span><input name="reason" maxlength="120" required></label>`,primary:sold?'販売を再開':'本日売切を確定'};
}
