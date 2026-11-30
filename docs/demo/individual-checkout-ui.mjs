import {individualCheckoutLimit,normalizeIndividualCheckout,checkoutPersonBreakdown,individualReceiptBreakdown,isCurrentIndividualCheckout} from './individual-checkout.mjs';
const person=index=>`お客様 ${index+1}`;
const methods={cash:'現金',card:'カード',qr:'QR決済'};
export function renderIndividualCheckoutControls(ticket,due,draft,{yen,button}){
  if(ticket.guests<2||due<=0)return '';
  if(ticket.guests>individualCheckoutLimit)return '<p class="field-help">個別支払の割当は最大10名までです。11名以上の伝票は通常会計または既存の伝票分割をご利用ください。</p>';
  if(!draft)return `<div class="ops-actions">${button('個別負担額を設定','individual-custom',{tone:'quiet'})}</div><p class="field-help">均等割または個別負担額を設定すると、各人の支払内訳を会計記録に保存します。</p>`;
  return `<section class="individual-checkout-panel" aria-label="個別支払の負担額"><h3>個別支払の負担額（${draft.mode==='equal'?'均等割':'指定額'}）</h3><p class="form-copy">前受金充当後・決済加算前の負担額を設定し、支払行ごとにお客様を選びます。1円単位の差額も一致させ、全員分をまとめて会計確定します。</p>
    ${draft.shares.map((amount,index)=>`<label class="field"><span>${person(index)}の負担額（円）</span><input type="number" name="individualShare" min="0" max="1000000000" step="1" inputmode="numeric" value="${Number.isSafeInteger(amount)?amount:''}" required ${draft.mode==='equal'?'readonly':''}></label>`).join('')}
    <div class="ops-actions">${draft.mode==='equal'?button('個別負担額を編集','individual-custom',{tone:'quiet'}):''}${button('通常会計へ戻す（支払行を初期化）','individual-clear',{tone:'quiet'})}</div><div data-individual-preview aria-live="polite"></div></section>`;
}
export function renderPersonSelector(draft,entry){
  if(!draft)return '';
  return `<div class="payment-brand-fields"><label class="field"><span>この支払行の負担者</span><select name="paymentPerson" required><option value="">選択してください</option>${draft.shares.map((_,index)=>`<option value="${index}" ${entry.personIndex===index?'selected':''}>${person(index)}</option>`).join('')}</select></label></div>`;
}
export function readIndividualShares(dialog,draft){
  if(!draft)return undefined;
  const inputs=[...dialog.querySelectorAll('[name=individualShare]')];
  return inputs.length===draft.shares.length?inputs.map(input=>input.valueAsNumber):draft.shares.slice();
}
export function individualDraftRequest(dialog,draft,payments){
  if(!draft)return undefined;
  return {mode:draft.mode,shares:readIndividualShares(dialog,draft),assignments:payments.map(row=>row.personIndex)};
}
export function renderIndividualPreview(request,payments,due,guestCount,fees,{escape,yen}){
  try{
    const allocation=normalizeIndividualCheckout(request,payments,due,guestCount);
    const breakdown=checkoutPersonBreakdown(allocation,payments,fees);
    return `<p class="notice">全員の負担額と支払割当が一致しました。</p><dl class="cash-close-breakdown">${breakdown.map(row=>`<div><dt>${person(row.personIndex)}${row.fee?`（加算 ${yen(row.fee)}）`:''}</dt><dd>${yen(row.grossAmount)}</dd></div>`).join('')}</dl>`;
  }catch(error){
    const sums=(request?.shares??[]).map((_,index)=>payments.reduce((total,row,i)=>total+(request.assignments[i]===index&&Number.isSafeInteger(row.amount)?row.amount:0),0));
    return `<p class="ops-highlight">${escape(error.message)}</p><dl class="cash-close-breakdown">${sums.map((amount,index)=>`<div><dt>${person(index)} 割当 / 負担</dt><dd>${yen(amount)} / ${Number.isSafeInteger(request.shares[index])?yen(request.shares[index]):'未入力'}</dd></div>`).join('')}</dl>`;
  }
}
export function renderIndividualReceipt(ticket,{yen,escape}){
  const snapshot=ticket.individualCheckout;
  if(!snapshot)return '';
  const breakdown=individualReceiptBreakdown(snapshot),current=isCurrentIndividualCheckout(ticket);
  return `<section class="individual-checkout-panel" aria-label="個別支払の記録"><h3>${current?'個別支払の記録':'元会計の個別支払記録'}</h3><p class="field-help">${current?'一括会計時の負担額と決済方法です。':'訂正・返金前の元会計時の割当です。現在の会計額や返金先への割当を示すものではありません。'} 前受金 ${yen(snapshot.depositCredit)} は伝票単位で充当しています。</p>
    ${breakdown.map(row=>`<article class="np-cloud-card"><strong>${person(row.personIndex)} · ${yen(row.grossAmount)}</strong><p class="field-help">負担額 ${yen(row.baseAmount)}${row.fee?` ＋ 決済加算 ${yen(row.fee)}`:''}</p>${snapshot.rows.filter(item=>item.personIndex===row.personIndex).map(item=>`<p>${escape(item.brandName??methods[item.method])} ${yen(item.grossAmount)}</p>`).join('')||'<p class="field-help">負担なし</p>'}</article>`).join('')}
    <div class="result-bar"><span>元会計の支払合計（前受除く）</span><strong>${yen(snapshot.due+snapshot.fee)}</strong></div></section>`;
}
