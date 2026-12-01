// Base menu prices are versioned independently from stock recipes, options,
// current item metadata and frozen order-line prices.
import {validCalculationRuleDate} from './calculation-settings.mjs';
const validPrice=value=>Number.isSafeInteger(value)&&value>=0&&value<=100_000_000;
const text=(value,max)=>typeof value==='string'&&value.trim().length>0&&value.length<=max;
const check=(ok,message)=>{if(!ok)throw new Error(message);};
const limit=10000;
export const createMenuPriceVersionId=state=>`menu-price-version-${(state.menuPriceHistory??[]).reduce((sum,book)=>sum+book.versions.length,0)+1}`;
export const menuPriceBook=(state,menuId)=>(state.menuPriceHistory??[]).find(row=>row.menuId===menuId);
export function effectiveMenuPriceVersions(book){
  const latest=new Map();
  for(const row of book?.versions??[]){if(row.kind==='price')latest.set(row.effectiveFrom,row);else if(row.kind==='cancel'&&latest.get(row.effectiveFrom)?.id===row.targetId)latest.delete(row.effectiveFrom);}
  return [...latest.values()].sort((a,b)=>a.effectiveFrom.localeCompare(b.effectiveFrom));
}
export const menuPriceVersionAt=(book,date)=>effectiveMenuPriceVersions(book).filter(row=>row.effectiveFrom<=date).at(-1)??null;
export const pendingMenuPriceVersions=book=>effectiveMenuPriceVersions(book).filter(row=>row.effectiveFrom>book.activatedThrough);
export function menuPriceBasis(state,menuId){
  const book=menuPriceBook(state,menuId),item=book?.activeVersionId&&state.menu.find(row=>row.id===menuId);
  return item?{versionId:book.activeVersionId,basePrice:item.price}:null;
}
export function menuPriceDeletionBlocker(state,menuId){
  const book=menuPriceBook(state,menuId);return book&&pendingMenuPriceVersions(book).length>0?'将来の料金変更が予約されています。先に料金変更の予約を取り消してください。':'';
}
const actorRecord=actor=>({id:actor.id,label:actor.label,role:actor.role});
const validActor=actor=>actor?.role==='admin'&&text(actor.id,256)&&text(actor.label,320);
const validSource=value=>['manual','catalog','configuration'].includes(value);
function appendVersion(state,book,row){
  check((state.menuPriceHistory??[]).reduce((sum,item)=>sum+item.versions.length,0)<limit,'料金変更履歴の保存上限です。');
  check(!book.versions.length||row.at>=book.versions.at(-1).at,'料金変更の記録日時を確認してください。');
  book.versions.push(row);
}
function checkPriceOptions(item,price){
  // Option ranges must remain valid under both currently active and future base prices.
  let floor=price,ceil=price;for(const group of item.optionGroups??[]){const values=group.choices.map(row=>row.priceDelta);if(!group.required)values.push(0);floor+=Math.min(...values);ceil+=Math.max(...values);}
  check(validPrice(floor)&&validPrice(ceil),'予約料金ではオプションを組み合わせた価格が範囲外になります。先に料金予約またはオプションを修正してください。');
}
export function assertPendingMenuPriceOptions(state){for(const item of state.menu){const book=menuPriceBook(state,item.id);if(book)for(const row of pendingMenuPriceVersions(book))checkPriceOptions(item,row.price);}}
function applyBook(item,book,date){
  const row=menuPriceVersionAt(book,date);checkPriceOptions(item,row?.price??book.baselinePrice);book.appliedDate=date;book.activatedThrough=book.activatedThrough>date?book.activatedThrough:date;book.activeVersionId=row?.id??null;item.price=row?.price??book.baselinePrice;
  // A billable item must never remain hidden on a receipt. The existing
  // catalog validator already rejects hideReceiptLine for positive prices.
  if(item.price>0)delete item.hideReceiptLine;
  return row;
}
export function recordMenuPrice(state,{menuId,price,effectiveFrom,minimumDate,reason,actor,at,id,source='manual',baselinePrice}){
  const item=state.menu.find(row=>row.id===menuId);
  check(item&&validPrice(price)&&validCalculationRuleDate(effectiveFrom)&&effectiveFrom>=minimumDate&&text(reason,120)&&validActor(actor)&&validSource(source),'メニュー、料金、適用開始営業日と変更理由を確認してください。過去の営業日は変更できません。');
  checkPriceOptions(item,price);
  let book=menuPriceBook(state,menuId);if(!book){book={menuId,baselinePrice:baselinePrice??item.price,appliedDate:minimumDate,activatedThrough:minimumDate,activeVersionId:null,versions:[]};(state.menuPriceHistory??=[]).push(book);}
  appendVersion(state,book,{kind:'price',id,menuId,name:item.name,price,effectiveFrom,at,actor:actorRecord(actor),reason:reason.trim(),source});
  if(effectiveFrom===minimumDate)applyBook(item,book,minimumDate);
}
export function cancelMenuPrice(state,{menuId,versionId,reason,actor,at,id}){
  const book=menuPriceBook(state,menuId),item=state.menu.find(row=>row.id===menuId),target=book&&pendingMenuPriceVersions(book).find(row=>row.id===versionId);
  check(item&&target&&text(reason,120)&&validActor(actor),'まだ適用していない料金変更と取消理由を確認してください。');
  appendVersion(state,book,{kind:'cancel',id,menuId,name:item.name,targetId:target.id,effectiveFrom:target.effectiveFrom,appliedDate:book.activatedThrough,at,actor:actorRecord(actor),reason:reason.trim(),source:'manual'});
}
export function activateMenuPrices(state,date){
  for(const item of state.menu){const book=menuPriceBook(state,item.id);if(book)applyBook(item,book,date);}
}
// Ordinary catalog CRUD stays authoritative. When the current price changes,
// append the immediate version rather than silently replacing a prior history.
export function recordCatalogPriceChanges(before,after,{minimumDate,actor,at,allocateId,source}){
  for(const item of after.menu){
    const old=before.menu.find(row=>row.id===item.id),book=menuPriceBook(before,item.id);
    if(old&&old.price!==item.price||!old&&book)recordMenuPrice(after,{menuId:item.id,price:item.price,effectiveFrom:minimumDate,minimumDate,reason:source==='configuration'?'店舗設定ファイルの料金を読み込み':'店舗設定で現在料金を変更',actor,at,id:allocateId(),source,baselinePrice:old?.price??item.price});
  }
}
export function exportMenuPriceSchedule(state){
  if(!state.menuPriceHistory)return undefined;
  return state.menu.flatMap(item=>{const book=menuPriceBook(state,item.id);return book?pendingMenuPriceVersions(book).map(({effectiveFrom,price})=>({menuId:item.id,effectiveFrom,price})):[];});
}
export function normalizeMenuPriceSchedule(rows,menu){
  const ids=new Set(menu.map(row=>row.id));
  check(Array.isArray(rows)&&rows.length<=limit&&rows.every(row=>row&&ids.has(row.menuId)&&validPrice(row.price)&&validCalculationRuleDate(row.effectiveFrom))&&new Set(rows.map(row=>JSON.stringify([row.menuId,row.effectiveFrom]))).size===rows.length,'将来のメニュー料金・適用開始営業日を確認してください。');
  return rows.map(({menuId,price,effectiveFrom})=>({menuId,price,effectiveFrom}));
}
export function validMenuPriceCommand(action){
  if(action?.type==='saveMenuPrice')return text(action.menuId,128)&&validPrice(action.price)&&validCalculationRuleDate(action.effectiveFrom)&&text(action.reason,120);
  if(action?.type==='cancelMenuPrice')return text(action.menuId,128)&&text(action.versionId,128)&&text(action.reason,120);
  return false;
}
export function validMenuPriceHistory(state){
  try{
    const tickets=[...(state.tickets??[]),...(state.closedDays??[]).flatMap(day=>day.ticketSnapshots??[]),...(state.cancelledSettlements??[]).map(row=>row.receipt)];
    const history=state.menuPriceHistory??[],ids=new Map(),menus=new Set(),catalog=new Map(state.menu.map(row=>[row.id,row]));let count=0;
    if(!Array.isArray(history)||history.length>limit)return false;
    for(const book of history){
      if(!book||!text(book.menuId,128)||menus.has(book.menuId)||!validPrice(book.baselinePrice)||!validCalculationRuleDate(book.appliedDate)||!validCalculationRuleDate(book.activatedThrough)||book.activatedThrough<book.appliedDate||!(book.activeVersionId===null||text(book.activeVersionId,128))||!Array.isArray(book.versions)||!book.versions.length)return false;
      menus.add(book.menuId);count+=book.versions.length;if(count>limit)return false;
      const latest=new Map();let at=-1;
      for(const row of book.versions){
        if(!row||!text(row.id,128)||ids.has(row.id)||row.menuId!==book.menuId||!text(row.name,60)||!validCalculationRuleDate(row.effectiveFrom)||!Number.isSafeInteger(row.at)||row.at<0||row.at<at||!validActor(row.actor)||!text(row.reason,120)||!validSource(row.source))return false;
        if(row.kind==='price'){
          if(!validPrice(row.price)||row.targetId!==undefined||row.appliedDate!==undefined)return false;latest.set(row.effectiveFrom,row);
        }else if(row.kind==='cancel'){
          if(row.source!=='manual'||row.price!==undefined||!validCalculationRuleDate(row.appliedDate)||row.effectiveFrom<=row.appliedDate||latest.get(row.effectiveFrom)?.id!==row.targetId)return false;latest.delete(row.effectiveFrom);
        }else return false;
        ids.set(row.id,row);at=row.at;
      }
      const item=catalog.get(book.menuId);
      // Deleted catalog entries keep historical evidence, but may not carry a
      // future active schedule which would otherwise target a missing item.
      const active=menuPriceVersionAt(book,book.appliedDate);if(book.activeVersionId!==(active?.id??null))return false;
      if(item){if(state.day.status==='open'&&book.appliedDate!==state.day.date||item.price!==(active?.price??book.baselinePrice))return false;}
      else if(pendingMenuPriceVersions(book).length)return false;
    }
    for(let i=1;i<=count;i++)if(!ids.has(`menu-price-version-${i}`))return false;
    assertPendingMenuPriceOptions(state);
    return tickets.every(ticket=>(ticket?.lines??[]).every(line=>{
      const basis=line.menuPriceBasis;if(basis===undefined)return true;const row=ids.get(basis?.versionId);
      return row?.kind==='price'&&row.menuId===line.menuId&&row.price===basis.basePrice&&(!line.optionSnapshot||line.optionSnapshot.basePrice===basis.basePrice)&&(!line.seatPricing||line.seatPricing.unitPrice===basis.basePrice);
    }));
  }catch{return false;}
}
