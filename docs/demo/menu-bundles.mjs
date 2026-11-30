import {defaultItemTaxRateBps} from './calculation-settings.mjs';
import {isMenuSoldOut} from './menu-availability.mjs';
const scale=1_000_000,maxUnits=1_000_000*scale;
const validId=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(id);
const record=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const ordinary=item=>item&&!['セット','延長'].includes(item.category);
const count=quantity=>Number.isSafeInteger(quantity)&&quantity>=1&&quantity<=100;
const maxComponents=10;
function check(ok,message){if(!ok)throw new Error(message);}
function accumulate(totals,recipe,multiplier=1){
  check(Array.isArray(recipe),'セット商品の在庫連動を確認してください。');
  const seen=new Set();
  for(const row of recipe){
    check(record(row)&&validId(row.stockId)&&!seen.has(row.stockId)&&Number.isFinite(row.quantity)&&row.quantity>0&&row.quantity<=1_000_000&&row.quantity===Math.round(row.quantity*scale)/scale,'セット商品の在庫連動を確認してください。');
    seen.add(row.stockId);
    const total=(totals.get(row.stockId)??0)+Math.round(row.quantity*scale)*multiplier;
    check(Number.isSafeInteger(total)&&total<=maxUnits,'セット商品1点あたりの在庫使用量を確認してください。');
    totals.set(row.stockId,total);
  }
}
function combinedRecipe(baseRecipe,components){
  const totals=new Map();accumulate(totals,baseRecipe);
  for(const row of components)accumulate(totals,row.recipe,row.quantity);
  return [...totals].map(([stockId,quantity])=>({stockId,quantity:quantity/scale}));
}
export function normalizeBundleComponents(item){
  if(item.bundleComponents===undefined)return [];
  const rows=item.bundleComponents;
  check(Array.isArray(rows)&&rows.length<=maxComponents,'セット商品は構成商品を10種類以内で登録してください。');
  check(!rows.length||ordinary(item)&&!item.optionGroups?.length,'セット・延長料金や選択式オプションを含む商品に固定セット構成を設定できません。');
  const seen=new Set();
  return rows.map(row=>{
    check(record(row)&&validId(row.menuId)&&row.menuId!==item.id&&!seen.has(row.menuId)&&count(row.quantity),'セット商品の構成商品と数量を確認してください。');
    seen.add(row.menuId);return {menuId:row.menuId,quantity:row.quantity};
  });
}
function snapshotComponents(item,byId){
  return item.bundleComponents.map(row=>{
    const child=byId.get(row.menuId);
    check(ordinary(child)&&!child.requiresCast&&child.category!=='指名'&&!child.optionGroups?.length&&!child.bundleComponents?.length,'セット商品の構成には、単品（担当必須・指名・オプション・別のセット・時間料金を除く）を指定してください。');
    check((child.taxRate??defaultItemTaxRateBps)===(item.taxRate??defaultItemTaxRateBps),'税率の異なる商品は1つの固定セット商品に登録できません。');
    return {menuId:child.id,name:child.name,quantity:row.quantity,recipe:structuredClone(child.recipe??[])};
  });
}
export function validateBundleCatalog(menu){
  const byId=new Map(menu.map(item=>[item.id,item]));
  for(const item of menu)if(item.bundleComponents?.length)combinedRecipe(item.recipe??[],snapshotComponents(item,byId));
}
export function bundleSignature(item){return JSON.stringify((item.bundleComponents??[]).map(row=>[row.menuId,row.quantity]));}
export function validBundlePayload(item){return item.expectedBundleSignature===undefined||typeof item.expectedBundleSignature==='string'&&item.expectedBundleSignature.length<=1600;}
export function isBundleUnavailable(state,item){
  return !!item.bundleComponents?.some(row=>{const child=state.menu.find(child=>child.id===row.menuId);return !ordinary(child)||child.enabled===false||isMenuSoldOut(state,child.id);});
}
export function resolveBundle(state,item,command,{quoteOnly=false}={}){
  check(validBundlePayload(command),'セット商品の確認情報を確認してください。');
  if(!item.bundleComponents?.length){check(command.expectedBundleSignature===undefined,'セット商品の設定が変更されました。商品を選び直してください。');return item;}
  check(quoteOnly||command.expectedUnitPrice===item.price&&command.expectedBundleSignature===bundleSignature(item),'セット商品が変更されました。商品を選び直してください。');
  check(!isBundleUnavailable(state,item),'セット構成商品に販売停止・売切の商品があります。');
  const components=snapshotComponents(item,new Map(state.menu.map(row=>[row.id,row])));
  const baseRecipe=structuredClone(item.recipe??[]),recipe=combinedRecipe(baseRecipe,components);
  return {...item,recipe,name:`${item.name}（${components.map(row=>`${row.name}×${row.quantity}`).join('・')}）`,
    bundleSnapshot:{unitPrice:item.price,baseRecipe,components},stockRecipe:recipe.map(row=>({stockId:row.stockId,unitsPerOrder:Math.round(row.quantity*scale)}))};
}
export function validBundleSnapshot(line){
  if(line.bundleSnapshot===undefined)return true;
  try{
    const snap=line.bundleSnapshot;
    check(record(snap)&&Number.isSafeInteger(snap.unitPrice)&&snap.unitPrice>=0&&snap.unitPrice<=100_000_000&&line.price===snap.unitPrice&&line.total===line.quantity*line.price&&!line.optionSnapshot,'セット商品の会計履歴を確認してください。');
    check(Array.isArray(snap.components)&&snap.components.length>0&&snap.components.length<=maxComponents&&new Set(snap.components.map(row=>row.menuId)).size===snap.components.length,'セット商品の内訳を確認してください。');
    check(snap.components.every(row=>record(row)&&validId(row.menuId)&&row.menuId!==line.menuId&&count(row.quantity)&&typeof row.name==='string'&&row.name.length>0&&row.name.length<=60),'セット商品の内訳を確認してください。');
    const recipe=combinedRecipe(snap.baseRecipe,snap.components);
    check(Array.isArray(line.stockRecipe)&&line.stockRecipe.length===recipe.length&&recipe.every(row=>line.stockRecipe.some(entry=>entry.stockId===row.stockId&&entry.unitsPerOrder===Math.round(row.quantity*scale))),'セット商品の在庫履歴を確認してください。');
    return true;
  }catch{return false;}
}
export function redactBundleSnapshot(snapshot){
  return {...snapshot,baseRecipe:[],components:snapshot.components.map(row=>({...row,recipe:[]}))};
}
