// A product's base price and recipe plus at most one choice from each option group.
// Price and stock quantities are integer arithmetic (yen and millionths of a stock unit).
export const maxOptionGroups = 4;
export const maxOptionChoices = 10;
const scale = 1_000_000;
const maxPrice = 100_000_000;
const maxUnits = 1_000_000 * scale;
const idPattern = /^[a-zA-Z0-9_-]{1,128}$/;
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const validId = value => typeof value === 'string' && idPattern.test(value);
const validYenDelta = value => Number.isSafeInteger(value) && Math.abs(value) <= maxPrice;
const validQuantity = value => Number.isFinite(value) && Math.abs(value) <= maxUnits / scale && value === Math.round(value * scale) / scale;
const units = value => Math.round(value * scale);
function assert(condition,message) { if (!condition) throw new Error(message); }
function name(value) {
  const text = typeof value === 'string' ? value.trim() : '';
  assert(text.length > 0 && text.length <= 24 && !/[\p{Cc}\u2028\u2029]/u.test(text),'オプション名は24文字以内で入力してください。');
  return text;
}
function recipeDeltas(entries,stockIds) {
  assert(Array.isArray(entries) && entries.length <= 64,'在庫の増減設定を確認してください。');
  const seen = new Set();
  return entries.map(row => {
    assert(record(row) && validId(row.stockId) && !seen.has(row.stockId) && (!stockIds || stockIds.has(row.stockId)), '存在する在庫品目を重複せず指定してください。');
    assert(validQuantity(row.quantity) && row.quantity !== 0,'在庫増減は0以外の数値を小数第6位まで入力してください。');
    seen.add(row.stockId);
    return {stockId:row.stockId,quantity:row.quantity};
  });
}
function quantities(recipe) {
  assert(Array.isArray(recipe),'商品レシピを確認してください。');
  const values = new Map();
  for (const row of recipe) {
    assert(record(row) && validId(row.stockId) && !values.has(row.stockId) && validQuantity(row.quantity) && row.quantity>0,'商品レシピを確認してください。');
    values.set(row.stockId,units(row.quantity));
  }
  return values;
}
function validateRanges(menu,groups) {
  const base = quantities(menu.recipe ?? []);
  const allStock = new Set([...base.keys(),...groups.flatMap(group=>group.choices.flatMap(choice=>choice.recipeDelta.map(row=>row.stockId)))]);
  let floorPrice=menu.price, ceilingPrice=menu.price;
  for (const group of groups) {
    const prices = group.choices.map(choice=>choice.priceDelta);
    if (!group.required) prices.push(0);
    floorPrice+=Math.min(...prices); ceilingPrice+=Math.max(...prices);
  }
  assert(floorPrice>=0 && ceilingPrice<=maxPrice,'オプションを組み合わせた商品価格は0〜100,000,000円にしてください。');
  assert(menu.hideReceiptLine !== true || ceilingPrice===0,'有料になるオプションがある商品を帳票から非表示にできません。');
  for (const stockId of allStock) {
    let floor=base.get(stockId)??0, ceiling=floor;
    for (const group of groups) {
      const amounts = group.choices.map(choice=>units(choice.recipeDelta.find(row=>row.stockId===stockId)?.quantity??0));
      if (!group.required) amounts.push(0);
      floor+=Math.min(...amounts); ceiling+=Math.max(...amounts);
    }
    assert(floor>=0 && ceiling<=maxUnits,'オプションを組み合わせた在庫使用量は0〜1,000,000単位にしてください。');
  }
}
export function normalizeMenuOptionGroups(menu,stockIds) {
  const groups = menu.optionGroups;
  if (groups === undefined) return [];
  assert(Array.isArray(groups) && groups.length<=maxOptionGroups,'オプションの種類は4件以内で指定してください。');
  assert(!groups.length || !['セット','延長'].includes(menu.category),'セット・延長には商品オプションを設定できません。');
  const groupIds=new Set(), groupNames=new Set();
  const normalized = groups.map(group=> {
    assert(record(group) && validId(group.id) && !groupIds.has(group.id) && typeof group.required==='boolean','オプションの種類を確認してください。');
    const groupName=name(group.name);
    assert(!groupNames.has(groupName),'同じオプションの種類名は設定できません。');
    groupIds.add(group.id);groupNames.add(groupName);
    assert(Array.isArray(group.choices) && group.choices.length>0 && group.choices.length<=maxOptionChoices,'選択肢を1〜10件設定してください。');
    const choiceIds=new Set(),choiceNames=new Set();
    const choices=group.choices.map(choice=> {
      assert(record(choice) && validId(choice.id) && !choiceIds.has(choice.id) && validYenDelta(choice.priceDelta),'オプションの選択肢と価格増減額を確認してください。');
      const choiceName=name(choice.name);
      assert(!choiceNames.has(choiceName),'同じ種類に重複した選択肢を設定できません。');
      choiceIds.add(choice.id);choiceNames.add(choiceName);
      return {id:choice.id,name:choiceName,priceDelta:choice.priceDelta,recipeDelta:recipeDeltas(choice.recipeDelta??[],stockIds)};
    });
    return {id:group.id,name:groupName,required:group.required,choices};
  });
  if (normalized.length) validateRanges(menu,normalized);
  return normalized;
}
export function optionsCatalogFits(menu) {
  return new TextEncoder().encode(JSON.stringify(menu.map(item=>item.optionGroups??[]))).length<=120*1024;
}
export function optionReferencesStock(item,stockId) {
  return item.optionGroups?.some(group=>group.choices.some(choice=>choice.recipeDelta?.some(row=>row.stockId===stockId)))===true;
}
export function validOrderOptionPayload(item) {
  const selected=item.optionSelections;
  return (item.expectedUnitPrice===undefined||(Number.isSafeInteger(item.expectedUnitPrice)&&item.expectedUnitPrice>=0&&item.expectedUnitPrice<=maxPrice))
    && (selected===undefined || (Array.isArray(selected) && selected.length<=maxOptionGroups
      && selected.every(row=>record(row)&&validId(row.groupId)&&validId(row.choiceId))
      && new Set(selected.map(row=>row.groupId)).size===selected.length));
}
function optionRecipe(recipe,selections) {
  const totals=quantities(recipe);
  for (const selected of selections) for (const row of selected.recipeDelta) totals.set(row.stockId,(totals.get(row.stockId)??0)+units(row.quantity));
  assert([...totals.values()].every(value=>Number.isSafeInteger(value)&&value>=0&&value<=maxUnits),'このオプションの在庫使用量を確認してください。');
  return [...totals].filter(([,value])=>value>0).map(([stockId,value])=>({stockId,quantity:value/scale}));
}
export function optionName(base,selections) {
  if (!selections.length) return base;
  return `${base}（${selections.map(row=>row.choiceName).join('・')}）`;
}
export function resolveOrderMenu(menu,item,{quoteOnly=false}={}) {
  assert(validOrderOptionPayload(item),'オプションの選択内容を確認してください。');
  const selected=item.optionSelections??[];
  const groups=menu.optionGroups??[];
  if (!groups.length) {
    assert(!selected.length,'商品のオプションが変更されました。商品を選び直してください。');
    assert(quoteOnly || item.expectedUnitPrice===undefined || item.expectedUnitPrice===menu.price,'商品価格が変更されました。商品を選び直してください。');
    return menu;
  }
  const byGroup=new Map(selected.map(row=>[row.groupId,row.choiceId]));
  const selections=[];
  for (const group of groups) {
    if (!byGroup.has(group.id)) { assert(!group.required,`「${group.name}」を選択してください。`); continue; }
    const choice=group.choices.find(choice=>choice.id===byGroup.get(group.id));
    assert(choice,'商品のオプションが変更されました。商品を選び直してください。');
    selections.push({groupId:group.id,groupName:group.name,choiceId:choice.id,choiceName:choice.name,priceDelta:choice.priceDelta,recipeDelta:structuredClone(choice.recipeDelta??[])});
  }
  assert(selections.length===selected.length,'商品のオプションが変更されました。商品を選び直してください。');
  const price=menu.price+selections.reduce((sum,row)=>sum+row.priceDelta,0);
  assert(Number.isSafeInteger(price)&&price>=0&&price<=maxPrice,'商品のオプション価格を確認してください。');
  assert(quoteOnly || item.expectedUnitPrice===price,'オプションを含む価格が変更されました。商品を選び直してください。');
  const baseRecipe=structuredClone(menu.recipe??[]),recipe=optionRecipe(baseRecipe,selections);
  const effective={...menu,price,recipe,name:optionName(menu.name,selections),
    optionSnapshot:{basePrice:menu.price,baseRecipe,selections},
    stockRecipe:recipe.map(row=>({stockId:row.stockId,unitsPerOrder:units(row.quantity)}))};
  if (menu.printName) {
    const caption=optionName(menu.printName,selections);
    if(caption.length<=60)effective.printName=caption;
    else delete effective.printName; // Show the complete order name rather than cut off a selected choice.
  }
  return effective;
}
export function validMenuOptionSnapshot(line) {
  if (line.optionSnapshot===undefined) return true;
  try {
    const snap=line.optionSnapshot;
    assert(record(snap) && Number.isSafeInteger(snap.basePrice) && snap.basePrice>=0 && snap.basePrice<=maxPrice && Array.isArray(snap.selections) && snap.selections.length<=maxOptionGroups,'オプション履歴を確認してください。');
    assert(validOrderOptionPayload({optionSelections:snap.selections}),'オプション履歴を確認してください。');
    for (const row of snap.selections) {
      assert(name(row.groupName)===row.groupName && name(row.choiceName)===row.choiceName && validYenDelta(row.priceDelta),'オプション履歴を確認してください。');
      recipeDeltas(row.recipeDelta);
    }
    const price=snap.basePrice+snap.selections.reduce((sum,row)=>sum+row.priceDelta,0);
    assert(line.price===price && price>=0 && price<=maxPrice && line.total===line.quantity*price,'オプション価格を確認してください。');
    const recipe=optionRecipe(snap.baseRecipe,snap.selections);
    assert(Array.isArray(line.stockRecipe) && line.stockRecipe.length===recipe.length && recipe.every(row=>line.stockRecipe.some(entry=>entry.stockId===row.stockId&&entry.unitsPerOrder===units(row.quantity))),'オプションの在庫履歴を確認してください。');
    return true;
  } catch {return false;}
}
export function redactMenuOptionRecipes(menu) {
  if (!menu.optionGroups) return;
  for (const group of menu.optionGroups) for (const choice of group.choices) choice.recipeDelta=[];
}
export function redactMenuOptionSnapshot(snapshot) {
  if (!snapshot) return undefined;
  return {...snapshot,baseRecipe:[],selections:snapshot.selections.map(row=>({...row,recipeDelta:[]}))};
}
