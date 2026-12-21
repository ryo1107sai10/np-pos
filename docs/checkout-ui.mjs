import {visitAmount} from './visit-workflow.mjs';
import {cashEntryMaximum} from './register-cash.mjs';

const methodChoices = [
  ['cash','現金','cash'], ['card','カード','card'], ['qr','QR決済','qr'],
];

export function renderCheckoutTotal({due,fee=0,deposit=0,context},yen){
  return `<section class="np-checkout-total" aria-label="お支払い総額">
    ${visitAmount('お支払い総額',due+fee,yen,{attr:'data-checkout-total aria-live="polite"',heading:true})}
    <div class="np-checkout-total-meta">${deposit>0?`<span>前受金 ${yen(deposit)} 充当済み</span>`:''}
      <span data-checkout-fee${fee===0?' hidden':''}>決済加算 ${yen(fee)} 込み</span></div>
    ${context??''}</section>`;
}

export function renderCheckoutMethodPicker(method,{button}){
  return `<div class="np-checkout-methods" role="group" aria-label="支払方法">${methodChoices.map(([id,name,glyph])=>
    button(name,'checkout-method',{id,glyph,data:`aria-pressed="${id===method}"`})).join('')}</div>`;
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
