import {getProcurement,purchaseStatuses,remainingQuantity,receivedQuantity,reorderSuggestion,outstandingProcurement,purchaseOrderAmount} from './procurement.mjs';
import {purchaseCancellationBlocker} from './inventory-operations.mjs';
const num=new Intl.NumberFormat('ja-JP',{maximumFractionDigits:6});
const date=new Intl.DateTimeFormat('ja-JP',{dateStyle:'short',timeStyle:'short',timeZone:'Asia/Tokyo'});
const qty=value=>num.format(value);
const pending=new Set(['requested','approved','partial']);
function field(title,control){return `<label class="field"><span>${title}</span>${control}</label>`;}
function reason(title){return field(title,'<input name="reason" maxlength="120" required placeholder="理由を入力">');}
function back(button){return `<div class="ops-actions">${button('発注一覧に戻る','procurement',{glyph:'arrow-left',tone:'quiet'})}</div>`;}
function orderHeader(order,{escape,yen}){return `<div class="modal-context"><strong>${escape(order.supplierName)}</strong><span>${escape(purchaseStatuses[order.status])}</span></div>
  <p class="form-copy">発注番号 ${escape(order.id)} · ${escape(date.format(order.createdAt))}<br>入荷予定日 ${escape(order.dueDate??'未設定')} · 発注予定額 ${yen(purchaseOrderAmount(order))}</p>`;}
function orderLines(order,{escape,yen}){
 return `<section class="np-cloud-card"><h3>発注明細</h3><ul class="np-cloud-people">${order.lines.map(line=>`<li class="np-cloud-person"><span class="np-cloud-identity"><strong>${escape(line.stockName)}</strong><small>発注 ${qty(line.quantity)} ${escape(line.unit)} · 入庫 ${qty(receivedQuantity(order,line.id))} · 残り ${qty(remainingQuantity(order,line))}</small></span><span>${qty(line.unitCost)}円 / ${escape(line.unit)}</span></li>`).join('')}</ul></section>`;
}
export function renderProcurementOverview(state,{escape,button,yen}){
 const {orders,suppliers}=getProcurement(state);
 const activeOrders=orders.filter(row=>pending.has(row.status));
 const history=orders.filter(row=>!pending.has(row.status));
 const suggested=state.stock.filter(stock=>!stock.hidden&&reorderSuggestion(state,stock)>0);
 const options=suppliers.some(supplier=>supplier.enabled)&&state.stock.some(stock=>!stock.hidden);
 const listing=list=>list.map(order=>`<li class="np-cloud-person"><span class="np-cloud-identity"><strong>${escape(order.supplierName)} · ${escape(order.id)}</strong><small>${escape(purchaseStatuses[order.status])} / ${escape(order.dueDate??'入荷予定未設定')} / ${yen(purchaseOrderAmount(order))}</small></span>${button('詳細','procurement-detail',{id:order.id,tone:'quiet',glyph:'chevron-right'})}</li>`).join('');
 return `<p class="form-copy">仕入先・発注の申請から入庫まで記録します。承認・発注の記録は店内管理用です。仕入先への発注連絡は別途行い、実際の納品後に入庫してください。支払を実施した際は入出金管理に記録してください。</p>
  <div class="ops-actions">${button('発注を申請','procurement-request',{glyph:'plus',tone:'primary',disabled:!options})}${button('仕入先を追加','procurement-supplier',{glyph:'plus',tone:'quiet'})}</div>
  ${!options?'<p class="field-help">新規発注には有効な仕入先と在庫品目が必要です。</p>':''}
  <section class="np-cloud-card"><h3>発注の目安</h3>${suggested.length?`<ul class="np-cloud-people">${suggested.map(stock=>`<li class="np-cloud-person"><span class="np-cloud-identity"><strong>${escape(stock.name)}</strong><small>現在庫 ${qty(stock.quantity)} / 未入庫発注 ${qty(outstandingProcurement(state,stock.id))} ${escape(stock.unit)}</small></span><strong>${qty(reorderSuggestion(state,stock))} ${escape(stock.unit)}</strong></li>`).join('')}</ul>`:'<p class="form-copy">現在、追加の発注目安はありません。下限に達した品目の上限までの数量を表示します。</p>'}</section>
  <section class="np-cloud-card"><h3>進行中の発注 ${activeOrders.length}件</h3>${activeOrders.length?`<ul class="np-cloud-people">${listing(activeOrders)}</ul>`:'<p class="form-copy">承認待ち・未入庫の発注はありません。</p>'}</section>
  <section class="np-cloud-card"><h3>仕入先 ${suppliers.length}件</h3>${suppliers.length?`<ul class="np-cloud-people">${suppliers.map(row=>`<li class="np-cloud-person"><span class="np-cloud-identity"><strong>${escape(row.name)}</strong><small>${row.enabled?'有効':'停止中'}${row.contact?` · ${escape(row.contact)}`:''}</small></span>${button('編集','procurement-supplier',{id:row.id,tone:'quiet'})}</li>`).join('')}</ul>`:'<p class="form-copy">仕入先を登録すると発注を申請できます。</p>'}</section>
  <section class="np-cloud-card"><h3>完了・取消履歴 ${history.length}件</h3>${history.length?`<ul class="np-cloud-people">${listing(history)}</ul>`:'<p class="form-copy">完了済みの発注はここに表示されます。</p>'}</section>`;
}
export function renderPurchaseLine(state,{escape}){
  const options=state.stock.filter(stock=>!stock.hidden).map(stock=>`<option value="${escape(stock.id)}">${escape(stock.name)}（${escape(stock.unit)}）</option>`).join('');
  return `<div class="form-grid" data-procurement-line>${field('品目',`<select name="poStockId"><option value="">選択してください</option>${options}</select>`)}
     ${field('数量','<input name="poQuantity" type="number" min="0.000001" max="1000000" step="0.000001" inputmode="decimal">')}${field('仕入単価（円）','<input name="poUnitCost" type="number" min="0" max="100000000" step="0.000001" inputmode="decimal">')}</div>`;
}
export function updatePurchaseLineDefault(state,row){
 const stock=state.stock.find(rowStock=>rowStock.id===row.querySelector('[name=poStockId]').value);
 row.querySelector('[name=poQuantity]').value=stock?(reorderSuggestion(state,stock)||''):'';
 row.querySelector('[name=poUnitCost]').value=stock?(stock.defaultUnitCost??stock.unitCost):'';
}
export function procurementDialog(state,modal,api){
 const {escape,button}=api;
 const model=getProcurement(state);
 if(modal.type==='procurement')return {title:'発注・仕入先',body:renderProcurementOverview(state,api)};
 if(modal.type==='procurement-supplier'){
  const supplier=modal.procurementId?model.suppliers.find(row=>row.id===modal.procurementId):null;
  if(modal.procurementId&&!supplier)return {title:'仕入先',body:back(button)+'<p>仕入先が見つかりません。</p>'};
  return {title:supplier?'仕入先を編集':'仕入先を登録',body:back(button)+field('仕入先名',`<input name="supplierName" maxlength="80" required value="${escape(supplier?.name??'')}">`)+field('連絡先（任意）',`<input name="supplierContact" maxlength="160" value="${escape(supplier?.contact??'')}">`)+field('メモ（任意）',`<input name="supplierMemo" maxlength="160" value="${escape(supplier?.memo??'')}">`)+`<label class="inline-check"><input type="checkbox" name="supplierEnabled" ${supplier?.enabled!==false?'checked':''}>有効にする</label><p class="field-help">停止中も既存の発注と入庫履歴は残ります。</p>`+reason('登録・訂正理由'),primary:'仕入先を保存'};
 }
 if(modal.type==='procurement-request')return {title:'発注を申請',body:back(button)+field('仕入先',`<select name="supplierId" required><option value="">選択してください</option>${model.suppliers.filter(row=>row.enabled).map(row=>`<option value="${escape(row.id)}">${escape(row.name)}</option>`).join('')}</select>`)+field('入荷予定日（任意）','<input type="date" name="dueDate">')+`<section class="np-cloud-card"><h3>発注明細</h3><div data-procurement-lines>${renderPurchaseLine(state,api)}</div>${button('品目を追加','procurement-add-line',{glyph:'plus',tone:'quiet'})}<p class="field-help">品目を選ぶと現在の参考単価・発注目安を表示します。必要な数量・単価に変更してください。</p></section>`+reason('申請理由'),primary:'承認を申請'};
 const order=model.orders.find(row=>row.id===modal.procurementId);
 if(!order)return {title:'発注書',body:back(button)+'<p>発注書が見つかりません。</p>'};
 const prefix=back(button)+orderHeader(order,api);
 if(modal.type==='procurement-detail'){
  const active=pending.has(order.status),canApprove=order.status==='requested',canReceive=['approved','partial'].includes(order.status);
  const detail=orderLines(order,api)+`<p class="form-copy">申請理由：${escape(order.reason)}${order.approvedBy?`<br>承認者：${escape(order.approvedBy.label)} · ${escape(order.approvalReason)}`:''}${order.cancelledBy?`<br>残りの発注取消：${escape(order.cancellationReason)}`:''}</p>`;
  return {title:'発注書の詳細',body:prefix+`<div class="ops-actions">${canApprove?button('承認する','procurement-approve',{id:order.id,tone:'primary'}):''}${canReceive?button('入庫を記録','procurement-receive',{id:order.id,tone:'primary',glyph:'plus'}):''}${active?button('残りの発注を取消','procurement-cancel',{id:order.id,tone:'danger'}):''}</div>`+detail+
    `<section class="np-cloud-card"><h3>入庫履歴</h3>${order.receipts.length?`<ul class="np-cloud-people">${order.receipts.map(receipt=>{const blocked=receipt.lines.some(line=>{const ordered=order.lines.find(row=>row.id===line.lineId);return !state.stock.some(stock=>stock.id===ordered.stockId&&stock.unit===ordered.unit)||purchaseCancellationBlocker(state,state.movements.find(row=>row.id===line.movementId),{procurementReceipt:true});});return `<li class="np-cloud-person"><span class="np-cloud-identity"><strong>${escape(date.format(receipt.receivedAt))} · ${receipt.reversedAt!=null?'取消済み':'入庫済み'}</strong><small>${escape(receipt.receivedBy.label)} · ${escape(receipt.reason)}</small>${receipt.lines.map(line=>{const item=order.lines.find(row=>row.id===line.lineId);return `<small>${escape(item.stockName)} ${qty(line.quantity)}${escape(item.unit)} · ${escape(line.movementId)}</small>`;}).join('')}${receipt.reversedAt!=null?`<small>取消理由：${escape(receipt.reversalReason)}</small>`:blocked?'<small>棚卸・在庫残高のため取消不可</small>':''}</span>${receipt.reversedAt==null?button('入庫取消','procurement-reverse',{id:order.id,data:`data-receipt="${escape(receipt.id)}"`,tone:'danger',disabled:blocked}):''}</li>`;}).join('')}</ul>`:'<p class="form-copy">まだ入庫はありません。</p>'}</section>`};
 }
 if(modal.type==='procurement-approve')return {title:'発注の承認',body:prefix+orderLines(order,api)+'<p class="field-help">承認後の入庫記録で在庫・平均原価が増減します。承認だけでは在庫や現金は変動しません。</p>'+reason('承認理由'),primary:'発注を承認'};
 if(modal.type==='procurement-cancel')return {title:'残りの発注を取り消す',body:prefix+orderLines(order,api)+'<p class="field-help">受領済みの入庫は保持し、未入庫分のみを取り消します。</p>'+reason('取消理由'),primary:'発注を取り消す'};
 if(modal.type==='procurement-receive')return {title:'納品・入庫を記録',body:prefix+`<p class="field-help">実際に納品された数量だけを記録します。空欄の品目は今回は入庫しません。承認時の仕入単価を使用します。</p>${order.lines.filter(line=>remainingQuantity(order,line)>0).map(line=>field(`${escape(line.stockName)}（残り ${qty(remainingQuantity(order,line))} ${escape(line.unit)}）`,`<input name="poReceipt-${escape(line.id)}" type="number" min="0.000001" max="${remainingQuantity(order,line)}" step="0.000001" inputmode="decimal">`)).join('')}`+reason('納品・検品メモ'),primary:'入庫を確定'};
 if(modal.type==='procurement-reverse')return {title:'入庫の取消',body:prefix+'<p class="field-help">選択した入庫の全明細を取り消し、平均原価を再計算します。棚卸後やその数量の在庫がない場合は取消できません。入庫を取り消しても支払額は変更されません。</p>'+reason('入庫の取消理由'),primary:'入庫を取り消す'};
 return null;
}
export function readProcurementForm(state,modal,data){
 const reasonValue=data.get('reason');
 const numeric=v=>typeof v==='string'&&v.trim()!==''?Number(v):NaN;
 let action={reason:reasonValue};
 if(modal.type==='procurement-supplier')return {type:'saveSupplier',...(modal.procurementId&&{supplierId:modal.procurementId}),name:data.get('supplierName'),contact:data.get('supplierContact'),memo:data.get('supplierMemo'),enabled:data.has('supplierEnabled'),...action};
 if(modal.type==='procurement-request'){
  const ids=data.getAll('poStockId'),quantities=data.getAll('poQuantity'),costs=data.getAll('poUnitCost');
  const lines=ids.flatMap((stockId,index)=>{
   if(!stockId&&!quantities[index]&&!costs[index])return [];
   return [{stockId,quantity:numeric(quantities[index]),unitCost:numeric(costs[index])}];
  });
  return {type:'requestPurchaseOrder',supplierId:data.get('supplierId'),dueDate:data.get('dueDate')||null,lines,...action};
 }
 const order=getProcurement(state).orders.find(row=>row.id===modal.procurementId);
 if(!order)throw new Error('発注書が見つかりません。');
 action={...action,orderId:order.id};
 if(modal.type==='procurement-approve')return {type:'approvePurchaseOrder',...action};
 if(modal.type==='procurement-cancel')return {type:'cancelPurchaseOrder',...action};
 if(modal.type==='procurement-receive')return {type:'receivePurchaseOrder',lines:order.lines.flatMap(line=>{const value=data.get(`poReceipt-${line.id}`);return value!==null&&value!==''?[{lineId:line.id,quantity:numeric(value)}]:[];}),...action};
 if(modal.type==='procurement-reverse')return {type:'cancelPurchaseReceipt',receiptId:modal.receiptId,...action};
 return null;
}
