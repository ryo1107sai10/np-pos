import {isBundleUnavailable} from './menu-bundles.mjs';
export function renderBundleEditor(item,menu,{escape,icon}){
  const quantities=new Map((item.bundleComponents??[]).map(row=>[row.menuId,row.quantity]));
  const eligible=menu.filter(row=>row.id!==item.id&&!['セット','延長'].includes(row.category)&&(!row.requiresCast&&row.category!=='指名'&&!row.optionGroups?.length&&!row.bundleComponents?.length||quantities.has(row.id)));
  return `<details class="store-editor-advanced"><summary>${icon('box',16)}<span>固定セット商品（盛り合わせなど）</span><small>${quantities.size}種類</small>${icon('chevron-down',14)}</summary><div class="store-editor-advanced-body">
    <p class="field-help">構成商品と個数を指定できます。価格・税・サービス料・歩合にはこのセット商品の設定を使い、構成商品の在庫を各個数分使用します。「在庫連動」は構成以外の追加使用分です。構成商品は時間料金・指名・担当必須・オプションのない単品で、この商品と同じ税率にしてください。</p><div class="store-editor-stock-grid">${eligible.map(row=>`<label class="field"><span>${escape(row.name)}${row.enabled===false?'［販売停止］':''}</span><input data-bundle-component="${escape(row.id)}" type="number" min="0" max="100" step="1" value="${quantities.get(row.id)??''}" placeholder="0" inputmode="numeric"></label>`).join('')}</div></div></details>`;
}
export function readBundleEditor(dialog){return [...dialog.querySelectorAll('[data-bundle-component]')].filter(field=>field.value!==''&&field.valueAsNumber>0).map(field=>({menuId:field.dataset.bundleComponent,quantity:field.valueAsNumber}));}
export function renderBundleOrder(item,state,escape){
  if(!item.bundleComponents?.length)return '';
  return `<section class="field-help"><strong>固定セットの内訳</strong><ul>${item.bundleComponents.map(row=>`<li>${escape(state.menu.find(child=>child.id===row.menuId)?.name??'登録されていない商品')} × ${row.quantity}</li>`).join('')}</ul>${isBundleUnavailable(state,item)?'セット構成に販売停止または売切の商品があります。':''}</section>`;
}
