// Purchase commitments and physical receipts are independent of cash payments.
// All receipt quantities use the inventory ledger's six-decimal precision.
const scale=1_000_000;
const pendingStatuses=new Set(['requested','approved','partial']);
export const purchaseStatuses=Object.freeze({requested:'承認待ち',approved:'承認済み・未入庫',partial:'一部入庫',received:'入庫完了',cancelled:'発注取消'});
export const procurementManagerCommands=['requestPurchaseOrder','receivePurchaseOrder'];
export const procurementAdminCommands=['saveSupplier','approvePurchaseOrder','cancelPurchaseOrder','cancelPurchaseReceipt'];
const types=new Set([...procurementManagerCommands,...procurementAdminCommands]);
export const isProcurementCommand=type=>types.has(type);
const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const idValid=id=>typeof id==='string'&&/^[\w.:-]{1,128}$/.test(id);
const validText=(value,max,allowEmpty=false)=>typeof value==='string'&&value.trim().length<=(max)&& (allowEmpty||value.trim().length>0)&&!/[\p{Cc}\u2028\u2029]/u.test(value.trim());
const text=(value,max)=>typeof value==='string'?value.trim().normalize('NFC').slice(0,max):'';
const key=name=>name.normalize('NFKC').toLowerCase();
const validQty=(value,max=1_000_000,min=0)=>typeof value==='number'&&Number.isFinite(value)&&value>=min&&value<=max&&Math.round(value*scale)/scale===value;
const units=value=>Math.round(value*scale);
const validPrice=value=>validQty(value,100_000_000);
const dateValid=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(Date.parse(value)).toISOString().slice(0,10)===value;
const timeValid=value=>Number.isSafeInteger(value)&&value>=0;
const assert=(condition,message)=>{if(!condition)throw new Error(message);};
const actorRef=actor=>({id:actor.id,label:actor.label,role:actor.role});
const validActor=actor=>record(actor)&&typeof actor.id==='string'&&actor.id.length>0&&actor.id.length<=128&&validText(actor.label,320)&&['admin','manager'].includes(actor.role);
const unique=(rows,key='id')=>Array.isArray(rows)&&rows.every(row=>record(row)&&idValid(row[key]))&&new Set(rows.map(row=>row[key])).size===rows.length;
const validReason=action=>validText(action.reason,120);
const supplierFields=row=>validText(row.name,80)&&validText(row.contact??'',160,true)&&validText(row.memo??'',160,true)&&typeof row.enabled==='boolean';
const validLines=lines=>unique(lines,'stockId')&&lines.length>0&&lines.length<=30&&lines.every(row=>validQty(row.quantity,1_000_000,0.000001)&&validPrice(row.unitCost));
const validReceiptLines=lines=>unique(lines,'lineId')&&lines.length>0&&lines.length<=30&&lines.every(row=>validQty(row.quantity,1_000_000,0.000001));
export function validProcurementCommand(action) {
  if(!record(action)||!types.has(action.type)||!validReason(action))return false;
  if(action.type==='saveSupplier')return(action.supplierId===undefined||idValid(action.supplierId))&&supplierFields(action);
  if(action.type==='requestPurchaseOrder')return idValid(action.supplierId)&&validLines(action.lines)&&(action.dueDate==null||dateValid(action.dueDate));
  if(!idValid(action.orderId))return false;
  if(action.type==='receivePurchaseOrder')return validReceiptLines(action.lines);
  if(action.type==='cancelPurchaseReceipt')return idValid(action.receiptId);
  return true;
}
export const getProcurement=state=>state.procurement??{suppliers:[],orders:[]};
export function receivedQuantity(order,lineId) {
  return order.receipts.filter(row=>row.reversedAt==null).reduce((sum,receipt)=>sum+receipt.lines.filter(row=>row.lineId===lineId).reduce((subtotal,row)=>subtotal+units(row.quantity),0),0)/scale;
}
export function remainingQuantity(order,line) {
  return Math.max(0,(units(line.quantity)-units(receivedQuantity(order,line.id)))/scale);
}
export function outstandingProcurement(state,stockId) {
  const model=getProcurement(state);
  return model.orders.filter(order=>pendingStatuses.has(order.status)).reduce((sum,order)=>sum+order.lines.filter(line=>line.stockId===stockId).reduce((subtotal,line)=>subtotal+units(remainingQuantity(order,line)),0),0)/scale;
}
export function reorderSuggestion(state,stock) {
  const outstanding=outstandingProcurement(state,stock.id);
  const projected=units(stock.quantity)+units(outstanding);
  if(projected>units(stock.minimum))return 0;
  return Math.max(0,units(stock.maximum??stock.minimum)-projected)/scale;
}
export function purchaseOrderAmount(order) {
  // Display-only estimate: round once over exact six-place products.
  const exact=order.lines.reduce((sum,line)=>sum+BigInt(units(line.quantity))*BigInt(units(line.unitCost)),0n);
  const result=Number((exact+500_000_000_000n)/1_000_000_000_000n);
  return Number.isSafeInteger(result)?result:null;
}
function receiptStatus(order){
  if(order.cancelledAt!=null)return 'cancelled';
  if(order.approvedAt==null)return 'requested';
  if(order.lines.every(line=>remainingQuantity(order,line)===0))return 'received';
  return order.receipts.some(receipt=>receipt.reversedAt==null)?'partial':'approved';
}

export function applyProcurementCommand(state,action,now,actor,api) {
  assert(validProcurementCommand(action),'発注・入庫の入力内容を確認してください。理由は120文字以内で入力できます。');
  assert(procurementAdminCommands.includes(action.type)?actor.role==='admin':['admin','manager'].includes(actor.role),'この発注操作を行う権限がありません。');
  const model=state.procurement??={suppliers:[],orders:[]};
  const reason=text(action.reason,120);
  if(action.type==='saveSupplier') {
    const supplier=action.supplierId===undefined?null:model.suppliers.find(row=>row.id===action.supplierId);
    assert(action.supplierId===undefined||supplier,'仕入先が見つかりません。');
    const name=text(action.name,80);
    assert(!model.suppliers.some(row=>row.id!==supplier?.id&&key(row.name)===key(name)),'仕入先名が重複しています。');
    const update={name,contact:text(action.contact,160),memo:text(action.memo,160),enabled:action.enabled,updatedAt:now,updatedBy:actorRef(actor),reason};
    if(supplier)Object.assign(supplier,update);
    else {assert(model.suppliers.length<500,'仕入先は500件まで登録できます。');model.suppliers.push({id:api.createId('supplier'),createdAt:now,...update});}
    return;
  }
  if(action.type==='requestPurchaseOrder') {
    const supplier=model.suppliers.find(row=>row.id===action.supplierId&&row.enabled);
    assert(supplier,'有効な仕入先を選択してください。');
    const lines=action.lines.map(input=>{
      const stock=state.stock.find(row=>row.id===input.stockId&&!row.hidden);
      assert(stock,'有効な品目を選択してください。');
      assert(units(stock.quantity)+units(input.quantity)<=scale*1_000_000,'入庫後の数量が在庫の上限を超えます。');
      return {id:api.createId('purchase-line'),stockId:stock.id,stockName:stock.name,unit:stock.unit,quantity:input.quantity,unitCost:input.unitCost};
    });
    const order={id:api.createId('purchase-order'),supplierId:supplier.id,supplierName:supplier.name,status:'requested',createdAt:now,
      createdBy:actorRef(actor),reason,dueDate:action.dueDate??null,lines,receipts:[]};
    assert(purchaseOrderAmount(order)!==null,'発注金額が計算範囲を超えています。');
    model.orders.unshift(order);
    return;
  }
  const order=model.orders.find(row=>row.id===action.orderId);
  assert(order,'発注書が見つかりません。');
  if(action.type==='approvePurchaseOrder') {
    assert(order.status==='requested','承認待ちの発注書を選択してください。');
    assert(model.suppliers.some(row=>row.id===order.supplierId&&row.enabled),'この仕入先は停止中です。再有効化するか発注を取り消してください。');
    assert(order.lines.every(line=>state.stock.some(stock=>stock.id===line.stockId&&!stock.hidden&&stock.unit===line.unit)), '発注品目の設定を確認してください。');
    Object.assign(order,{status:'approved',approvedAt:now,approvedBy:actorRef(actor),approvalReason:reason});
  } else if(action.type==='cancelPurchaseOrder') {
    assert(pendingStatuses.has(order.status),'未完了の発注書を選択してください。');
    Object.assign(order,{status:'cancelled',cancelledAt:now,cancelledBy:actorRef(actor),cancellationReason:reason});
  } else if(action.type==='receivePurchaseOrder') {
    assert(['approved','partial'].includes(order.status),'承認済み・入庫途中の発注書を選択してください。');
    const receipt={id:api.createId('purchase-receipt'),receivedAt:now,receivedBy:actorRef(actor),reason,lines:[]};
    for(const input of action.lines){
      const line=order.lines.find(row=>row.id===input.lineId);
      assert(line&&units(input.quantity)<=units(remainingQuantity(order,line)),'入庫数が未入庫数を超えています。最新の発注書を確認してください。');
      const stock=state.stock.find(row=>row.id===line.stockId&&row.unit===line.unit);
      assert(stock,'発注時の在庫品目・単位が見つかりません。');
      assert(units(stock.quantity)+units(input.quantity)<=scale*1_000_000,'入庫後の数量が在庫の上限を超えます。');
      const movement=api.receive({type:'recordStockOperation',kind:'purchase',stockId:line.stockId,quantity:input.quantity,unitCost:line.unitCost,reason});
      Object.assign(movement,{purchaseOrderId:order.id,purchaseReceiptId:receipt.id});
      receipt.lines.push({lineId:line.id,quantity:input.quantity,movementId:movement.id});
    }
    order.receipts.push(receipt);
    order.status=receiptStatus(order);
  } else if(action.type==='cancelPurchaseReceipt') {
    const receipt=order.receipts.find(row=>row.id===action.receiptId&&row.reversedAt==null);
    assert(receipt,'未取消の入庫履歴を選択してください。');
    for(const received of receipt.lines){
      const line=order.lines.find(row=>row.id===received.lineId);
      assert(state.stock.some(stock=>stock.id===line.stockId&&stock.unit===line.unit),'入庫時と在庫の単位が一致しません。');
      const movement=api.reverse({type:'recordStockOperation',kind:'purchaseCancellation',stockId:line.stockId,purchaseId:received.movementId,reason});
      Object.assign(movement,{purchaseOrderId:order.id,purchaseReceiptId:receipt.id});
      received.reversalMovementId=movement.id;
    }
    Object.assign(receipt,{reversedAt:now,reversedBy:actorRef(actor),reversalReason:reason});
    order.status=receiptStatus(order);
  }
}

export function validateProcurementSnapshot(state) {
  if(state.procurement===undefined){
    assert(!state.movements.some(row=>row.purchaseOrderId!==undefined||row.purchaseReceiptId!==undefined),'発注入庫履歴が見つかりません。');return;
  }
  const model=state.procurement;
  const fail='発注・仕入先の履歴を確認してください。';
  assert(record(model)&&unique(model.suppliers)&&model.suppliers.length<=500&&unique(model.orders),fail);
  assert(model.suppliers.every(row=>supplierFields(row)&&timeValid(row.createdAt)&&timeValid(row.updatedAt)&&row.updatedAt>=row.createdAt&&validActor(row.updatedBy)&&validReason(row)),fail);
  assert(new Set(model.suppliers.map(row=>key(row.name))).size===model.suppliers.length,fail);
  const movementMap=new Map(state.movements.map(row=>[row.id,row]));
  const reversals=new Map();
  for(const row of state.movements.filter(row=>row.reversesId)){
    if(!reversals.has(row.reversesId))reversals.set(row.reversesId,[]);
    reversals.get(row.reversesId).push(row);
  }
  const supplierIds=new Set(model.suppliers.map(row=>row.id));
  const usedMovements=new Set();
  const usedReceipts=new Set();
  const usedLines=new Set();
  for(const order of model.orders){
    assert(supplierIds.has(order.supplierId)&&validText(order.supplierName,80)&&Object.hasOwn(purchaseStatuses,order.status)&&timeValid(order.createdAt)&&validActor(order.createdBy)&&validReason(order)&&
      (order.dueDate===null||dateValid(order.dueDate))&&unique(order.lines)&&validLines(order.lines)&&unique(order.receipts),fail);
    assert(order.approvedAt===undefined||timeValid(order.approvedAt)&&order.approvedAt>=order.createdAt&&validActor(order.approvedBy)&&order.approvedBy.role==='admin'&&validText(order.approvalReason,120),fail);
    assert(order.cancelledAt===undefined||timeValid(order.cancelledAt)&&order.cancelledAt>=(order.approvedAt??order.createdAt)&&validActor(order.cancelledBy)&&order.cancelledBy.role==='admin'&&validText(order.cancellationReason,120),fail);
    assert(order.status===receiptStatus(order)&&purchaseOrderAmount(order)!==null,fail);
    for(const line of order.lines){
      assert(!usedLines.has(line.id)&&validText(line.stockName,80)&&validText(line.unit,24)&&units(receivedQuantity(order,line.id))<=units(line.quantity),fail);usedLines.add(line.id);
      if(pendingStatuses.has(order.status)&&remainingQuantity(order,line)>0)assert(state.stock.some(row=>row.id===line.stockId&&row.unit===line.unit),fail);
    }
    for(const receipt of order.receipts){
      assert(!usedReceipts.has(receipt.id)&&order.approvedAt!==undefined&&timeValid(receipt.receivedAt)&&receipt.receivedAt>=order.approvedAt&&(order.cancelledAt==null||receipt.receivedAt<=order.cancelledAt)&&validActor(receipt.receivedBy)&&validReason(receipt)&&validReceiptLines(receipt.lines),fail);usedReceipts.add(receipt.id);
      assert(receipt.reversedAt===undefined||timeValid(receipt.reversedAt)&&receipt.reversedAt>=receipt.receivedAt&&validActor(receipt.reversedBy)&&receipt.reversedBy.role==='admin'&&validText(receipt.reversalReason,120),fail);
      for(const row of receipt.lines){
        const line=order.lines.find(item=>item.id===row.lineId),movement=movementMap.get(row.movementId);
        assert(line&&idValid(row.movementId)&&!usedMovements.has(row.movementId)&&movement?.kind==='purchase'&&movement.stockId===line.stockId&&movement.quantity===row.quantity&&movement.unitCost===line.unitCost&&movement.purchaseOrderId===order.id&&movement.purchaseReceiptId===receipt.id,fail);usedMovements.add(row.movementId);
        const reversalList=reversals.get(row.movementId)??[];
        const reversal=reversalList[0];
        if(receipt.reversedAt!==undefined){
          assert(reversalList.length===1&&idValid(row.reversalMovementId)&&reversal?.id===row.reversalMovementId&&reversal.kind==='purchaseCancellation'&&reversal.quantity===-row.quantity&&reversal.stockId===line.stockId&&reversal.purchaseOrderId===order.id&&reversal.purchaseReceiptId===receipt.id&&!usedMovements.has(reversal.id),fail);usedMovements.add(reversal.id);
        } else assert(row.reversalMovementId===undefined&&!reversal,fail);
      }
    }
  }
  assert(state.movements.every(row=>(row.purchaseOrderId===undefined&&row.purchaseReceiptId===undefined)||usedMovements.has(row.id)),fail);
}

export function sanitizeImportedProcurement(state){
  if(!state.procurement)return;
  const mark=actor=>{if(!actor)return;const prefix='ブラウザー移行 · ';actor.id='imported-browser';actor.label=(actor.label.startsWith(prefix)?actor.label:prefix+actor.label).slice(0,320);};
  for(const row of state.procurement.suppliers)mark(row.updatedBy);
  for(const order of state.procurement.orders){
    for(const actor of [order.createdBy,order.approvedBy,order.cancelledBy])mark(actor);
    for(const receipt of order.receipts)for(const actor of [receipt.receivedBy,receipt.reversedBy])mark(actor);
  }
}
