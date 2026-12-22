import {visitAmount} from './visit-workflow.mjs';
import {cashEntryMaximum} from './register-cash.mjs';

const methodChoices = [
  ['cash','現金','cash'], ['card','カード','card'], ['qr','QR決済','qr'],
];

export function renderCheckoutTotal({due,fee=0,deposit=0},yen){
  return `<section class="np-checkout-total" aria-label="お支払い総額">
    ${visitAmount('お支払い総額',due+fee,yen,{attr:'data-checkout-total aria-live="polite"',heading:true})}
    <div class="np-checkout-total-meta">${deposit>0?`<span>前受金 ${yen(deposit)} 充当済み</span>`:''}
      <span data-checkout-fee${fee===0?' hidden':''}>決済加算 ${yen(fee)} 込み</span></div>
    </section>`;
}

export function renderCheckoutMethodPicker(method,{button}){
  return `<p class="np-checkout-comparison" aria-hidden="true">支払方法 <span>現金との差額</span></p>
    <div class="np-checkout-methods" role="group" aria-label="支払方法">${methodChoices.map(([id,name,glyph])=>
    button(`<span>${name}</span><strong class="money" data-method-total>—</strong><small class="money" data-method-difference aria-hidden="true">—</small>`,'checkout-method',
      {id,glyph,data:`aria-label="${name}" aria-pressed="${id===method}" aria-describedby="checkout-method-${id}"`})).join('')}</div>
    ${methodChoices.map(([id])=>`<span class="sr-only" id="checkout-method-${id}" data-method-description="${id}"></span>`).join('')}`;
}

export function paymentDifference(amount,yen){
  return amount===0?yen(0):`${amount>0?'+':'−'}${yen(Math.abs(amount))}`;
}

export function renderCheckoutBreakdown(due,payments,{metadata,fees,total},{escape,yen},{single=false}={}){
  const external=payments.filter(({method,amount})=>['card','qr'].includes(method)&&amount>0);
  const terms=single?metadata[0]:null;
  const rate=terms?.feeWaived?'加算免除':terms?.rate>0?`${terms.rate/100}%`:'加算なし';
  const rows=external.map(payment=>{
    const {method,amount}=payment,index=payments.indexOf(payment);
    return `<div><dt>${escape(metadata[index].brandName||methodChoices.find(([key])=>key===method)[1])}端末の決済額${external.length>1?`（${index+1}行目）`:''}</dt>
      <dd class="money"${method==='card'?' data-card-charge':''}>${yen(amount+fees[index])}</dd></div>`;
  }).join('');
  return `<dl><div><dt>加算前のお支払い</dt><dd class="money">${yen(due)}</dd></div>
    <div><dt>${single?'現金との差額':'決済加算（税込）'}${single?`<small>${rate}</small>`:''}</dt>
      <dd class="money" data-checkout-difference>${paymentDifference(total,yen)}</dd></div>${rows}</dl>`;
}

export function renderExtensionTotals(before,yen){
  return `<dl class="np-extension-totals" aria-label="延長の金額比較" aria-live="polite">
    <div><dt>延長前（税込）</dt><dd class="money" data-extension-before>${yen(before)}</dd></div>
    <div><dt>追加額</dt><dd class="money" data-extension-difference>—</dd></div>
    <div><dt>延長後（税込）</dt><dd class="money" data-extension-after>—</dd></div></dl>`;
}

export function renderCheckoutCash(received,{escape,button}){
  return `<section id="cash-tender" class="np-checkout-cash" aria-label="現金の受け取り" hidden>
    <div class="np-checkout-cash-due"><span>現金で受け取る額</span><strong data-checkout-cash-due class="money"></strong></div>
    <div class="np-checkout-cash-input"><label class="field"><span>現金のお預かり額（任意）</span>
      <input name="cashReceived" type="number" min="1" max="${cashEntryMaximum}" step="1" inputmode="numeric"
        value="${escape(received??'')}" aria-describedby="cash-tender-change" disabled></label>
      ${button('ちょうど','checkout-cash-exact',{tone:'secondary'})}</div>
    <div id="cash-tender-change" class="result-bar" aria-live="polite"><span>お釣り</span><strong>—</strong></div></section>`;
}
