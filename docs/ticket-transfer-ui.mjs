import { canPartiallyTransferLine, splitRestriction, transferRestriction, partialSettlementRestriction, partialCheckoutExtensionGroups, equalPaymentShares } from './ticket-transfer.mjs';
import { depositGrossAmount, getCardFeeSettings } from './card-fee.mjs';

export function renderTicketTransfer(state,ticket,mode,{escape,yen,label,reason}) {
  const partial=mode==='partial';
  const restriction=partial?partialSettlementRestriction(state,ticket):mode==='split'?splitRestriction(ticket):transferRestriction(ticket);
  if(restriction)return {body:`<p role="alert" class="ops-highlight">${escape(restriction)}</p>`,available:false};
  if(mode==='split'||partial){
    const occupied=new Set(state.tickets.filter(row=>['open','paid'].includes(row.status)).flatMap(row=>row.tableIds));
    const tables=state.tables.filter(table=>!occupied.has(table.id));
    const options=tables.map(table=>`<option value="${escape(table.id)}">${escape(table.name)} · 定員${table.capacity}名</option>`).join('');
    if(!partial&&!tables.length)return {body:'<p class="ops-highlight">分割先の空卓がありません。</p>',available:false};
    const groups=partial?partialCheckoutExtensionGroups(ticket):[];
    const extensionIds=new Set(groups.flatMap(group=>group.lines.map(line=>line.id)));
    const lines=ticket.lines.filter(line=>line.cancelledAt===null&&line.category!=='セット'&&!extensionIds.has(line.id));
    const transferLine=(line,forceWhole=false)=>!forceWhole&&canPartiallyTransferLine(line)&&line.quantity>1
      ? label(`${escape(line.name)} · ${line.quantity}点 / ${yen(line.total)}`,`<input type="number" name="transferQuantity" data-line-id="${escape(line.id)}" min="0" max="${line.quantity}" step="1" value="0" inputmode="numeric" required>`)
      : `<label class="inline-check"><input name="transferWholeLine" type="checkbox" value="${escape(line.id)}" data-quantity="${line.quantity}"><span>${escape(line.name)} ×${line.quantity} · ${yen(line.total)}</span></label>`;
    const terminalControlled=state.terminalPaymentControl?.enabled===true;
    const feeSettings=getCardFeeSettings(state);
    const tender=(method,title,extra=0)=>{
      const prefix=(method==='card'?'partialCheckoutCard':'partialCheckoutQr')+(extra?'Extra'+extra:''),brands=(feeSettings.brands??[]).filter(row=>row.method===method&&row.enabled!==false);
      const defaultFee=method==='card'&&feeSettings.enabled?feeSettings.rateBps:0,caption=title+(extra?' '+(extra+1)+'件目':'');
      return `<div class="form-grid">${label(`${caption}（加算前・円）`,`<input name="${prefix}" type="number" min="0" max="100000000" step="1" value="0" inputmode="numeric">`)}
        ${brands.length?label(`${caption}ブランド`,`<select name="${prefix}Brand"><option value="">指定しない${defaultFee?'（+'+defaultFee/100+'%）':''}</option>${brands.map(({id,name,rateBps})=>`<option value="${escape(id)}">${escape(name)}（+${rateBps/100}%）</option>`).join('')}</select>`):''}
        ${defaultFee>0||brands.some(row=>row.rateBps>0)?`<label class="inline-check"><input type="checkbox" name="${prefix}WaiveFee"><span>${caption}の加算を免除（加算ありの場合）</span></label>`:''}</div>`;
    };
    return {available:true,body:`<p class="form-copy">${partial?'先に退店するお客様のセット・延長料金・追加注文・前受金を独立した伝票に配分し、会計・退店を確定します。残りのお客様は同じ卓で利用を続けられます。':'初回セットを指定人数分に分け、別の空卓に新しい伝票を作成します。'} 元の代表顧客は元伝票に残ります。税・サービス料・歩合・前受金が元伝票と一致する組合せだけ確定できます。</p>
      <div class="form-grid">${label(partial?'先に会計・退店する人数':'分割先の人数',`<input type="number" name="transferGuests" min="1" max="${ticket.guests-1}" step="1" value="1" inputmode="numeric" required>`)}
      ${partial?'':label('分割先の卓',`<select name="targetTableId" required>${options}</select>`)}</div>
      ${groups.length?`<h3>延長料金の配分</h3><p class="field-help">延長時間は残るお客様へ引き継ぎます。単一プランは人数に応じて自動配分し、複数プランの延長は各回の先行会計人数を指定してください。</p>
        ${groups.map((group,index)=>`<section class="payroll-edit-section"><strong>${index+1}回目 · ${group.duration}分${group.charges[0].autoExtension?'（自動延長）':''}</strong>${group.automatic?`<p class="field-help">${escape(group.charges[0].name)} · 人数で自動配分</p>`:group.charges.map(line=>transferLine(line)).join('')}
          ${group.surcharges.length?`<p class="field-help">今回の指名延長料を先行会計に含める場合は明細全体を選択してください（キャスト別の分割は不可）。</p>${group.surcharges.map(line=>transferLine(line,true)).join('')}`:''}</section>`).join('')}`:''}
      <h3>新しい伝票へ移す注文明細</h3><p class="field-help">セット料金は自動配分。在庫連動・調理／提供済み・値引き済み明細は数量を分けず、明細全体を移します。</p>
      ${lines.length?lines.map(line=>transferLine(line)).join(''):'<p class="field-help">追加注文はありません。</p>'}
      ${partial&&ticket.discount?`<p class="ops-highlight">承認済み伝票値引き ${yen(ticket.discount)} は明細値引き後の小計比率で自動配分します（店舗管理者のみ）。元の承認・理由と配分の履歴を保存します。</p>`:''}
      ${ticket.deposits.length?`<h3>移す前受金（任意）</h3>${ticket.deposits.map(row=>`<label class="inline-check"><input type="checkbox" name="transferDeposit" value="${escape(row.id)}"><span>${yen(depositGrossAmount(row))} · ${escape(({cash:'現金',card:'カード',qr:'QR決済'})[row.method]??'その他')}</span></label>`).join('')}`:''}
      ${partial?`<h3>今回の支払内訳</h3>${terminalControlled?'<p class="field-help">端末結果照合を使用中の店舗では、先行会計は現金のみ対応します。</p>':`<p class="field-help">カード・QR決済の元本を入力すると残額は現金になります。外部端末での受取額は下の試算で確認してください。NP POSから実際の決済は行いません。確定に失敗した場合は、端末の取引結果を照合し、二重決済を行わないでください。</p>${tender('card','カード')}${tender('qr','QR決済')}<details><summary>同じ決済方法の別取引を追加</summary><p class="field-help">別々の外部端末取引は金額ごとに入力してください。未使用の入力欄は0円のままにします。</p>${[1,2].map(i=>tender('card','カード',i)).join('')}${[1,2].map(i=>tender('qr','QR決済',i)).join('')}</details>`}
        ${label('現金のお預かり額（任意）','<input name="partialCheckoutCashReceived" type="number" min="1" max="100000000" step="1" inputmode="numeric" placeholder="空欄なら必要額のみ受取">')}`:''}
      ${reason}<div id="ticket-transfer-preview" aria-live="polite"></div>${partial&&!terminalControlled?'<label class="inline-check" data-partial-external-confirm hidden><input type="checkbox" name="partialCheckoutExternalConfirmed"><span>上記のカード・QR決済額を外部端末で受け取ったことを確認しました。</span></label>':''}`};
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
  const nonCashPayments=[];
  if(mode==='partial')for(const [method,base] of [['card','partialCheckoutCard'],['qr','partialCheckoutQr']])for(const suffix of ['','Extra1','Extra2']){
    const prefix=base+suffix,field=form.querySelector(`[name=${prefix}]`);if(!field)continue;
    if(!field.validity.valid)throw new Error('カード・QRの支払額を円単位で入力してください。');
    const amount=field.value===''?0:field.valueAsNumber,brandId=String(data.get(prefix+'Brand')??'');
    if(amount!==0)nonCashPayments.push({method,amount,...(brandId&&{brandId}),...(data.has(prefix+'WaiveFee')&&{waiveFee:true})});
  }
  return {type:mode==='partial'?'partialSettleTicket':'splitTicket',ticketId,...(mode==='partial'?{nonCashPayments,externalTenderConfirmed:data.has('partialCheckoutExternalConfirmed'),...(cashReceived&&{cashReceived:Number(cashReceived)})}:{targetTableId:String(data.get('targetTableId')??'')}),guests:Number(data.get('transferGuests')),
    lines,depositIds:data.getAll('transferDeposit'),reason};
}

export function renderTicketTransferPreview(result,mode,{yen,escape=String}) {
  const {source,sourceQuote,target,targetQuote}=result;
  if(mode==='partial'){
    const plan=result.paymentPlan;
    return `<div class="ops-highlight"><strong>同卓先行会計の確認（税込）</strong>
    <div class="result-bar"><span>残る ${source.guests}名の会計額</span><strong>${yen(sourceQuote.total)}</strong></div><p class="field-help">前受金充当後 ${yen(sourceQuote.remaining)} · 同じ卓で利用継続</p>
    ${source.discount||target.discount?`<p class="field-help">承認済み値引きの配分：残る伝票 ${yen(source.discount)} ／ 独立会計 ${yen(target.discount)}</p>`:''}
    <div class="result-bar"><span>先に退店する ${target.guests}名の会計額（今回の加算前）</span><strong>${yen(targetQuote.total)}</strong></div>
    <div class="result-bar"><span>今回受け取る現金</span><strong>${yen(plan.cash)}</strong></div>${plan.cashTender?`<div class="result-bar"><span>お釣り</span><strong>${yen(plan.cashTender.change)}</strong></div>`:''}
    ${plan.payments.map((row,index)=>row.method==='cash'?'':`<div class="result-bar"><span>${row.method==='card'?'カード':'QR'}端末での受取額${plan.payments.filter(item=>item.method===row.method).length>1?' '+plan.payments.slice(0,index+1).filter(item=>item.method===row.method).length+'件目':''}${plan.metadata[index].brandName?' · '+escape(plan.metadata[index].brandName):''}${plan.fees[index]>0?'（加算込）':''}${row.waiveFee?'（加算免除）':''}</span><strong>${yen(row.amount+plan.fees[index])}</strong></div>`).join('')}
    ${plan.cardFee?`<div class="result-bar"><span>今回の決済加算（税込）</span><strong>${yen(plan.cardFee)}</strong></div>`:''}
    <div class="result-bar"><span>独立会計の最終総額（税込）</span><strong>${yen(plan.checkoutQuote.total)}</strong></div>
    <p class="field-help">分割前の税・サービス料・歩合・前受金の差額なし。今回の決済加算のみ新たな売上です。確定すると新しい伝票で売上が確定し、残りの卓は解放しません。</p></div>`;
  }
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
