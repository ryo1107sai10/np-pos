// Count requests never alter stock. A second authenticated operator recounts
// and applies the adjustment atomically against the same frozen inventory basis.
const check=(value,message)=>{if(!value)throw new Error(message);};
const text=(value,max)=>typeof value==='string'&&value.trim().length>0&&value.length<=max;
const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
const fixed=value=>Number.isFinite(value)&&value>=0&&Number.isSafeInteger(Math.round(value*1e6))&&Math.abs(Math.round(value*1e6)/1e6-value)<1e-8;
const count=value=>fixed(value)&&value<=1_000_000;
const id=value=>text(value,256);
const time=value=>Number.isSafeInteger(value)&&value>=0;
const date=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
const actorRecord=actor=>({id:actor.id,label:actor.label,role:actor.role});
const validActor=actor=>object(actor)&&id(actor.id)&&text(actor.label,320)&&['admin','manager'].includes(actor.role);
const same=(a,b)=>object(a)&&object(b)&&Object.keys(a).length===Object.keys(b).length&&Object.entries(a).every(([key,value])=>b[key]===value);
export const stocktakeApprovalCommands=['saveStocktakeApprovalSetting','requestStocktake','reviewStocktake'];
export const stocktakeApprovalEnabled=state=>state.stocktakeApproval?.enabled===true;
export const stocktakeEntries=state=>state.stocktakeApproval?.entries??[];
const pending=(state,stockId)=>stocktakeEntries(state).some(row=>row.status==='pending'&&(!stockId||row.stockId===stockId));
export function stocktakeBasis(state,stockId){
 const stock=state.stock.find(row=>row.id===stockId);check(stock,'在庫品目が見つかりません。');
 return {name:stock.name,unit:stock.unit,quantity:stock.quantity,value:stock.value,unitCost:stock.unitCost,lastMovementId:state.movements.find(row=>row.stockId===stockId)?.id??null};
}
const validBasis=b=>object(b)&&Object.keys(b).length===6&&text(b.name,120)&&text(b.unit,30)&&fixed(b.quantity)&&fixed(b.value)&&fixed(b.unitCost)&&(b.lastMovementId===null||id(b.lastMovementId));
export function validStocktakeApprovalCommand(command){
 if(!object(command)||!text(command.reason,120))return false;
 if(command.type==='saveStocktakeApprovalSetting')return typeof command.enabled==='boolean';
 if(command.type==='requestStocktake')return id(command.stockId)&&validBasis(command.basis)&&count(command.actualQuantity);
 return command.type==='reviewStocktake'&&id(command.requestId)&&['approve','reject','withdraw'].includes(command.decision)&&(command.decision==='approve'?count(command.confirmedActualQuantity):command.confirmedActualQuantity===undefined);
}
export function stocktakeRequestFresh(state,row,now){
 if(row.status!=='pending'||state.day.status!=='open'||state.day.date!==row.businessDate||now>=row.requestedAt+3600000)return false;
 try{return same(row.basis,stocktakeBasis(state,row.stockId));}catch{return false;}
}
export function applyStocktakeApproval(state,command,now,actor,{allocateId,applyCount}){
 check(validStocktakeApprovalCommand(command)&&validActor(actor),'棚卸承認の入力内容を確認してください。');
 const book=state.stocktakeApproval??={enabled:false,entries:[]};
 if(command.type==='saveStocktakeApprovalSetting'){
  check(actor.role==='admin','管理者だけ棚卸承認の設定を変更できます。');
  check(!pending(state),'未処理の棚卸申請を確認してから設定を変更してください。');
  book.enabled=command.enabled;return;
 }
 check(book.enabled,'二者棚卸承認は無効です。');
 if(command.type==='requestStocktake'){
  check(state.day.status==='open','棚卸承認を行う営業日を開店してください。');
  check(!pending(state,command.stockId),'同じ品目の未処理の棚卸申請があります。');
  check(book.entries.length<20_000,'棚卸承認履歴の保存上限に達しました。');
  const basis=stocktakeBasis(state,command.stockId);
  check(same(basis,command.basis),'帳簿在庫が更新されました。棚卸を開き直してください。');
  book.entries.unshift({id:allocateId(),stockId:command.stockId,basis,actualQuantity:command.actualQuantity,businessDate:state.day.date,status:'pending',requestedAt:now,requestedBy:actorRecord(actor),reason:command.reason.trim()});return;
 }
 const row=book.entries.find(entry=>entry.id===command.requestId);
 check(row?.status==='pending','未処理の棚卸申請を選択してください。');
 check(command.decision==='withdraw'?actor.id===row.requestedBy.id||actor.role==='admin':actor.role==='admin'&&actor.id!==row.requestedBy.id,'申請と承認・却下は別の管理者で行ってください。');
 check(now>=row.requestedAt,'棚卸申請の時刻を確認してください。');
 if(command.decision==='approve'){
  check(stocktakeRequestFresh(state,row,now),'帳簿在庫または営業日が変わったか、申請から1時間経過しています。再度実数を数えて申請してください。');
  check(command.confirmedActualQuantity===row.actualQuantity,'再確認した実数が申請と異なります。申請を却下して作り直してください。');
  const movement=applyCount({type:'recordStockOperation',kind:'stocktake',stockId:row.stockId,bookQuantity:row.basis.quantity,actualQuantity:row.actualQuantity,reason:row.reason});
  check(movement?.kind==='stocktake'&&movement.stockId===row.stockId,'棚卸の反映結果を確認してください。');
  row.movementId=movement.id;row.status='applied';
 }else row.status=command.decision==='reject'?'rejected':'withdrawn';
 Object.assign(row,{decidedAt:now,decidedBy:actorRecord(actor),decisionReason:command.reason.trim()});
}
export function validateStocktakeApprovalSnapshot(state){
 const book=state.stocktakeApproval;if(book===undefined)return true;
 check(object(book)&&typeof book.enabled==='boolean'&&Array.isArray(book.entries)&&book.entries.length<=20_000,'棚卸承認台帳を確認してください。');
 const ids=new Set(),active=new Set(),movementIds=new Set();
 const movements=new Map(state.movements.map(row=>[row.id,row]));
 for(const row of book.entries){
  check(object(row)&&id(row.id)&&!ids.has(row.id)&&id(row.stockId)&&validBasis(row.basis)&&count(row.actualQuantity)&&date(row.businessDate)&&time(row.requestedAt)&&validActor(row.requestedBy)&&text(row.reason,120)&&['pending','applied','rejected','withdrawn','invalidated'].includes(row.status),'棚卸承認台帳を確認してください。');ids.add(row.id);
  if(row.status==='pending'){check(book.enabled&&!active.has(row.stockId)&&row.movementId===undefined&&row.decidedBy===undefined&&row.decidedAt===undefined&&row.decisionReason===undefined,'未処理の棚卸申請を確認してください。');active.add(row.stockId);continue;}
  check(time(row.decidedAt)&&row.decidedAt>=row.requestedAt&&validActor(row.decidedBy)&&text(row.decisionReason,120),'棚卸承認者と時刻を確認してください。');
  if(row.status==='applied'){
   const movement=movements.get(row.movementId);
   check(row.decidedBy.role==='admin'&&row.decidedBy.id!==row.requestedBy.id&&movement&&!movementIds.has(movement.id)&&movement.kind==='stocktake'&&movement.stockId===row.stockId&&movement.bookQuantity===row.basis.quantity&&movement.actualQuantity===row.actualQuantity&&movement.at===row.decidedAt&&movement.date===row.businessDate&&movement.reason===row.reason,'棚卸承認と反映履歴が一致しません。');movementIds.add(movement.id);
  }else check(row.movementId===undefined&&(row.status!=='rejected'||(row.decidedBy.role==='admin'&&row.decidedBy.id!==row.requestedBy.id)),'棚卸承認の処理状態を確認してください。');
 }
 return true;
}
// Browser-imported identities are untrusted; give each historical actor an
// import-local label, invalidate pending requests, and never reuse live UIDs.
export function sanitizeImportedStocktakes(state){
 const actors=new Map();const sanitize=actor=>{if(!actors.has(actor.id))actors.set(actor.id,`imported-stocktake-${actors.size+1}`);return {id:actors.get(actor.id),label:'ブラウザー移行記録',role:actor.role};};
 for(const row of stocktakeEntries(state)){
  row.requestedBy=sanitize(row.requestedBy);if(row.decidedBy)row.decidedBy=sanitize(row.decidedBy);
  if(row.status==='pending')Object.assign(row,{status:'invalidated',decidedAt:row.requestedAt,decidedBy:{id:'imported-stocktake',role:'admin',label:'ブラウザー移行記録'},decisionReason:'営業データ移行のため再申請が必要'});
 }
}
export function projectStocktakeApproval(state,role,uid,allowed){
 if(!state.stocktakeApproval)return;
 if(role!=='manager'||!allowed){delete state.stocktakeApproval;return;}
 state.stocktakeApproval={enabled:state.stocktakeApproval.enabled,entries:state.stocktakeApproval.entries.filter(row=>row.requestedBy.id===uid).map(({decidedBy,...row})=>({...row,...(decidedBy&&{decidedBy:{role:decidedBy.role,label:decidedBy.label}})}))};
}
