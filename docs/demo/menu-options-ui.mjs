import {resolveBundle,bundleSignature} from './menu-bundles.mjs';
import {maxOptionGroups,maxOptionChoices,resolveOrderMenu} from './menu-options.mjs';

const btn = (title,action,id='',disabled=false) => `<button type="button" class="btn btn-quiet" data-action="store-editor-option-${action}" data-id="${id}"${disabled?' disabled':''}>${title}</button>`;
const input = (label,markup) => `<label class="field"><span>${label}</span>${markup}</label>`;
export function renderMenuOptionsEditor(item,stock,{escape,icon},open=false) {
  const groups=item.optionGroups??[];
  return `<details class="store-editor-advanced" data-menu-options-editor${open?' open':''}><summary>${icon('settings',16)}<span>商品オプション</span><small>${groups.length}種類</small>${icon('chevron-down',14)}</summary>
    <div class="store-editor-advanced-body"><p class="field-help">サイズ、割材などの選択肢を追加できます。各種類から1つ選び、定価と通常の在庫使用量に増減を反映します。保存後の注文から適用されます。</p>
    ${groups.map(group=>`<fieldset class="store-editor-group" data-option-group="${escape(group.id)}"><legend>オプションの種類</legend>
    ${input('種類名',`<input data-option-group-name value="${escape(group.name)}" required maxlength="24">`)}
    <label class="inline-check"><input type="checkbox" data-option-required${group.required?' checked':''}>選択を必須にする</label>
    ${group.choices.map(choice=>{
      const quantities=new Map((choice.recipeDelta??[]).map(row=>[row.stockId,row.quantity]));
      return `<fieldset class="store-editor-group" data-option-choice="${escape(choice.id)}"><legend>選択肢</legend><div class="store-editor-basic-grid">
      ${input('選択肢名',`<input data-option-choice-name value="${escape(choice.name)}" required maxlength="24">`)}
      ${input('価格の増減（円）',`<input type="number" data-option-price value="${choice.priceDelta}" required min="-100000000" max="100000000" step="1" inputmode="numeric">`)}
      </div><details class="store-editor-advanced"><summary>在庫使用量の増減 <small>${quantities.size}品目</small></summary><div class="store-editor-advanced-body"><p class="field-help">使用する量を増やす場合は正の数、減らす場合は負の数で入力してください。</p><div class="store-editor-stock-grid">${stock.filter(row=>!row.hidden||quantities.has(row.id)).map(row=>input(`${escape(row.name)}（${escape(row.unit)}）`, `<input type="number" data-option-stock="${escape(row.id)}" value="${escape(quantities.get(row.id)??'')}" min="-1000000" max="1000000" step="0.000001" inputmode="decimal" placeholder="0">`)).join('')}</div></div></details>
      ${btn('選択肢を削除','choice-remove',escape(choice.id),group.choices.length<=1)}</fieldset>`;
    }).join('')}
    <div class="ops-actions">${btn('選択肢を追加','choice-add',escape(group.id),group.choices.length>=maxOptionChoices)}${btn('この種類を削除','group-remove',escape(group.id))}</div></fieldset>`).join('')}
    ${btn('オプションの種類を追加','group-add','',groups.length>=maxOptionGroups)}</div></details>`;
}
export function readMenuOptionsEditor(dialog) {
  return [...dialog.querySelectorAll('[data-option-group]')].map(group=>({
    id:group.dataset.optionGroup,name:group.querySelector('[data-option-group-name]').value.trim(),required:group.querySelector('[data-option-required]').checked,
    choices:[...group.querySelectorAll('[data-option-choice]')].map(choice=>({id:choice.dataset.optionChoice,name:choice.querySelector('[data-option-choice-name]').value.trim(),priceDelta:choice.querySelector('[data-option-price]').valueAsNumber,
      recipeDelta:[...choice.querySelectorAll('[data-option-stock]')].filter(field=>field.value!==''&&field.valueAsNumber!==0).map(field=>({stockId:field.dataset.optionStock,quantity:field.valueAsNumber}))})),
  }));
}
const newChoice = (n=1) => ({id:`choice-${crypto.randomUUID()}`,name:`選択肢 ${n}`,priceDelta:0,recipeDelta:[]});
const availableName = (prefix,entries) => {let n=1;while(entries.some(row=>row.name===`${prefix} ${n}`))n++;return `${prefix} ${n}`;};
export function handleMenuOptionAction(item,target) {
  const groups=item.optionGroups??=[];
  const {action,id}=target.dataset;
  if (action==='store-editor-option-group-add'&&groups.length<maxOptionGroups) groups.push({id:`option-${crypto.randomUUID()}`,name:availableName('種類',groups),required:false,choices:[newChoice()]});
  else if (action==='store-editor-option-group-remove') item.optionGroups=groups.filter(group=>group.id!==id);
  else if (action==='store-editor-option-choice-add') {
    const group=groups.find(group=>group.id===id);
    if (!group||group.choices.length>=maxOptionChoices) return false;
    const choice=newChoice();choice.name=availableName('選択肢',group.choices);group.choices.push(choice);
  } else if (action==='store-editor-option-choice-remove') {
    const group=groups.find(group=>group.id===target.closest('[data-option-group]')?.dataset.optionGroup);
    if (!group||group.choices.length<=1) return false;
    group.choices=group.choices.filter(choice=>choice.id!==id);
  } else return false;
  return true;
}
export function renderOrderOptions(item,draft,escape,yen) {
  const groups=item.optionGroups??[];
  if (!groups.length) return '';
  const selected=new Map((draft?.optionSelections??[]).map(row=>[row.groupId,row.choiceId]));
  return `<fieldset class="choices"><legend>商品オプション</legend><div class="store-editor-basic-grid">${groups.map(group=>input(`${escape(group.name)}${group.required?'（必須）':''}`,`<select name="orderOptionChoice" data-order-option="${escape(group.id)}"${group.required?' required':''}><option value="">${group.required?'選択してください':'選択なし'}</option>${group.choices.map(choice=>`<option value="${escape(choice.id)}"${selected.get(group.id)===choice.id?' selected':''}>${escape(choice.name)}${choice.priceDelta?`（${choice.priceDelta>0?'+':'−'}${yen(Math.abs(choice.priceDelta))}）`:''}</option>`).join('')}</select>`)).join('')}</div></fieldset>`;
}
export function readOrderOptions(form,item,state) {
  const optionSelections=[...form.querySelectorAll('[data-order-option]')].filter(field=>field.value).map(field=>({groupId:field.dataset.orderOption,choiceId:field.value}));
  const effective=resolveBundle(state,resolveOrderMenu(item,{optionSelections},{quoteOnly:true}),{},{quoteOnly:true});
  return {effective,optionSelections,expectedUnitPrice:effective.price,...(item.bundleComponents?.length&&{expectedBundleSignature:bundleSignature(item)})};
}
export function cartOptionName(item,draft,state) {
  if (!item) return '現在選べない商品';
  try {return resolveBundle(state,resolveOrderMenu(item,draft),draft).name;} catch {
    return `${item.name}（設定変更：編集してください）`;
  }
}
