const searchKey=value=>value.normalize('NFKC').toLocaleLowerCase('ja')
  .replace(/[ァ-ヶ]/gu,char=>String.fromCharCode(char.charCodeAt(0)-0x60));

export function productSearchMatches(query){
  const words=searchKey(query).trim().split(/\s+/u).filter(Boolean);
  return ({name,category})=>{
    const searchable=searchKey(`${name} ${category}`);
    return words.every(word=>searchable.includes(word));
  };
}

export function findOrderProducts(menu,category,query){
  const matches=productSearchMatches(query);
  return menu.filter(item=>{
    if(item.enabled===false||['セット','延長'].includes(item.category))return false;
    if(category==='よく使う'?!item.popular:category&&item.category!==category)return false;
    return matches(item);
  });
}

export function renderOrderFilters(categories,category,search,{escape,button,icon}){
  const options=[{id:'よく使う',name:'よく使う'},{id:'',name:'すべて'},
    ...categories.map(name=>({id:name,name:name==='すべて'?'すべて（カテゴリ）':name}))];
  return `<div class="order-tools np-order-filters">
    <label class="field np-order-search"><span class="sr-only">商品名で検索</span>${icon('search',17)}
      <input type="search" id="menu-search" placeholder="商品名・カテゴリで検索" maxlength="120" autocomplete="off" value="${escape(search)}"></label>
    <div class="seg order-seg" role="group" aria-label="メニューのカテゴリ">${options.map(({id,name})=>
      button(escape(name),'category',{id,data:`aria-pressed="${id===category}"`})).join('')}</div>
  </div>`;
}

export function renderOrderQuantity(quantity,{button}){
  return `<div class="np-order-quantity">
    ${button('','order-quantity',{id:-1,glyph:'minus',tone:'secondary',data:'aria-label="数量を1減らす"'})}
    <label class="field"><span class="sr-only">数量</span>
      <input name="quantity" type="number" min="1" max="100" step="1" value="${quantity}" inputmode="numeric" required></label>
    ${button('','order-quantity',{id:1,glyph:'plus',tone:'secondary',data:'aria-label="数量を1増やす"'})}
  </div>`;
}

export function renderOrderReviewButton({button}){
  return button('<span>注文内容</span><small id="order-summary" data-order-summary aria-live="polite"><span data-order-count></span><strong class="money" data-order-value></strong></small>','order-review',{
    cls:'np-order-review-button',tone:'secondary',data:'aria-label="注文内容" aria-describedby="order-summary" aria-controls="order-review" aria-expanded="false"'
  });
}
