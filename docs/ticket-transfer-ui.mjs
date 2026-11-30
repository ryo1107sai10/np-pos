import { canPartiallyTransferLine, splitRestriction, transferRestriction, partialSettlementRestriction, equalPaymentShares } from './ticket-transfer.mjs';
import { depositGrossAmount } from './card-fee.mjs';

export function renderTicketTransfer(state,ticket,mode,{escape,yen,label,reason}) {
  const partial=mode==='partial';
  const restriction=partial?partialSettlementRestriction(state,ticket):mode==='split'?splitRestriction(ticket):transferRestriction(ticket);
  if(restriction)return {body:`<p role="alert" class="ops-highlight">${escape(restriction)}</p>`,available:false};
  if(mode==='split'||partial){
    const occupied=new Set(state.tickets.filter(row=>['open','paid'].includes(row.status)).flatMap(row=>row.tableIds));
    const tables=state.tables.filter(table=>!occupied.has(table.id));
    const options=tables.map(table=>`<option value="${escape(table.id)}">${escape(table.name)} · 定員${table.capacity}名</option>`).join('');
    if(!partial&&!tables.length)return {body:'<p class="ops-highlight">分割先の空卓がありません。</p>',available:false};
    const lines=ticket.lines.filter(line=>line.cancelledAt===null&&line.category!=='セット');
    return {available:true,body:`<p class="form-copy">${partial?'先に退店するお客様のセット料金・追加注文・前受金を独立した伝票に配分し、現金で会計・退店を確定します。残りのお客様は同じ卓で利用を続けられます。':'初回セットを指定人数分に分け、別の空卓に新しい伝票を作成します。'} 元の代表顧客は元伝票に残ります。税・サービス料・歩合・前受金が元伝票と一致する組合せだけ確定できます。</p>
      <div class="form-grid">${label(partial?'先に会計・退店する人数':'分割先の人数',`<input type="number" name="transferGuests" min="1" max="${ticket.guests-1}" step="1" value="1" inputmode="numeric" required>`)}
      ${partial?label('決済方法','<input value="現金のみ" readonly>'):label('分割先の卓',`<select name="targetTableId" required>${options}</select>`)}</div>
      <h3>新しい伝票へ移す注文明細</h3><p class="field-help">セット料金は自動配分。在庫連動・調理／提供済み・値引き済み明細は数量を分けず、明細全体を移します。</p>
      ${lines.length?lines.map(line=>canPartiallyTransferLine(line)&&line.quantity>1
        ? label(`${escape(line.name)} · ${line.quantity}点 / ${yen(line.total)}`,`<input type="number" name="transferQuantity" data-line-id="${escape(line.id)}" min="0" max="${line.quantity}" step="1" value="0" inputmode="numeric" required>`)
        : `<label class="inline-check"><input name="transferWholeLine" type="checkbox" value="${escape(line.id)}" data-quantity="${line.quantity}"><span>${escape(line.name)} ×${line.quantity} · ${yen(line.total)}</span></label>`).join(''):'<p class="field-help">追加注文はありません。</p>'}
      ${ticket.deposits.length?`<h3>移す前受金（任意）</h3>${ticket.deposits.map(row=>`<label class="inline-check"><input type="checkbox" name="transferDeposit" value="${escape(row.id)}"><span>${yen(depositGrossAmount(row))} · ${escape(({cash:'現金',card:'カード',qr:'QR決済'})[row.method]??'その他')}</span></label>`).join('')}`:''}
      ${partial?label('現金のお預かり額（任意）','<input name="partialCheckoutCashReceived" type="number" min="1" step="1" inputmode="numeric" placeholder="空欄なら必要額のみ受取">'):''}
      ${reason}<div id="ticket-transfer-preview" aria-live="polite"></div>`};
  }
  const choices=state.tickets.filter(row=>row.id!==ticket.id&&row.status==='open');
  if(!choices.length)return {body:'<p class="ops-highlight">統合先の未会計伝票がありません。</p>',available:false};
  return {available:true,body:`<p class="form-copy">選んだ伝票へ注文・人数・前受金と使用卓をまとめます。終了時刻・会計設定・自動延長状態が異なる伝票、値引きや代表顧客の異なる伝票は統合できません。</p>
    ${label('統合先の伝票',`<select name="targetTicketId" required>${choices.map(row=>`<option value="${escape(row.id)}">No. ${row.number} · ${escape(row.tableIds.map(id=>state.tables.find(table=>table.id===id)?.name??id).join('・'))} · ${row.guests}名</option>`).join('')}</select>`)}
    ${reason}<div id="ticket-transfer-preview" aria-live="polite"></div>`};
}

export function readTicketTransferAction(form,mode,ticketId,{preview=false}={}) {
  const data=new FormData(form);
  const reason=String(data.get('reason')??'').trim()||(preview?'試算':'');
  if(mode==='merge')return {type:'mergeTicket',ticketId,targetTicketId:String(data.get('targetTicketId')??''),reason};
  const lines=[...form.querySelectorAll('[name=transferQuantity]')].map(input=>({lineId:input.dataset.lineId,quantity:input.valueAsNumber}))
    .filter(row=>row.quantity!==0);
  for(const input of form.querySelectorAll('[name=transferWholeLine]:checked'))lines.push({lineId:input.value,quantity:Number(input.dataset.quantity)});
  const cashReceived=String(data.get('partialCheckoutCashReceived')??'');
  return {type:mode==='partial'?'partialSettleTicket':'splitTicket',ticketId,...(mode==='partial'?(cashReceived?{cashReceived:Number(cashReceived)}:{}):{targetTableId:String(data.get('targetTableId')??'')}),guests:Number(data.get('transferGuests')),
    lines,depositIds:data.getAll('transferDeposit'),reason};
}

export function renderTicketTransferPreview(result,mode,{yen,cashReceived}) {
  const {source,sourceQuote,target,targetQuote}=result;
  if(mode==='partial')return `<div class="ops-highlight"><strong>同卓先行会計の確認（税込）</strong>
    <div class="result-bar"><span>残る ${source.guests}名の会計額</span><strong>${yen(sourceQuote.total)}</strong></div><p class="field-help">前受金充当後 ${yen(sourceQuote.remaining)} · 同じ卓で利用継続</p>
    <div class="result-bar"><span>先に退店する ${target.guests}名の独立会計額</span><strong>${yen(targetQuote.total)}</strong></div>
    <div class="result-bar"><span>今回受け取る現金</span><strong>${yen(targetQuote.remaining)}</strong></div>${cashReceived!==undefined?`<div class="result-bar"><span>お釣り</span><strong>${yen(cashReceived-targetQuote.remaining)}</strong></div>`:''}
    <p class="field-help">税・サービス料・歩合・前受金の差額なし。確定すると新しい伝票で売上が確定し、残りの卓は解放しません。</p></div>`;
  return `<div class="ops-highlight"><strong>確認金額（税込）</strong>
    ${mode==='split'?`<div class="result-bar"><span>元の伝票 · ${source.guests}名</span><strong>${yen(sourceQuote.total)}</strong></div><p class="field-help">前受金充当後 ${yen(sourceQuote.remaining)}</p>`:''}
    <div class="result-bar"><span>${mode==='split'?'新しい伝票':'統合先 No. '+target.number} · ${target.guests}名</span><strong>${yen(targetQuote.total)}</strong></div>
    <p class="field-help">前受金充当後 ${yen(targetQuote.remaining)} · 税・サービス料・歩合の差額なし</p></div>`;
}

export function renderEqualSplitHint(total,people,{yen,button}) {
  if(people<2||total<=0)return '';
  const shares=equalPaymentShares(total,people);
  const text=[...new Set(shares)].map(amount=>`${shares.filter(value=>value===amount).length}名 × ${yen(amount)}`).join('、');
  return `<div class="ops-highlight"><strong>均等割の目安</strong><p>${text}</p><p class="field-help">前受金充当後、カード等の決済加算前の金額です。均等割を入力すると現在の支払行を現金の均等割に置換します。</p>
    ${people<=10?button('均等割を支払行に入力','payment-equal-split',{tone:'quiet'}):''}</div>`;
}
