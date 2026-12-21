import { barcodeScannerAvailable } from './barcode-scanner.mjs';

export const stockNumber = new Intl.NumberFormat('ja-JP',{maximumFractionDigits:6});
export const stockValuation = (item) => item.value ?? item.quantity * (Number.isFinite(item.unitCost) ? item.unitCost : 0);
const nameOrder = new Intl.Collator('ja',{numeric:true});
const size = 30;
const normalize = (value) => String(value ?? '').normalize('NFKC').trim().toLowerCase();
const isLow = ({quantity,minimum}) => Number.isFinite(quantity) && Number.isFinite(minimum) && quantity <= minimum;

function priority(item) {
  if (item.hidden) return 3;
  if (item.quantity === 0) return 0;
  return isLow(item) ? 1 : 2;
}

function itemRow(item, api) {
  const {escape,icon,yen,button,canAdjustStock=true,canStocktake=canAdjustStock,canViewStockCost=true,scoped=false}=api;
  const unit=escape(item.unit ?? '');
  const id=escape(item.id);
  const name=escape(item.name);
  const amount=(value)=>Number.isFinite(value) ? `${stockNumber.format(value)} ${unit}` : '—';
  const token=(action,label,mode,glyph)=>{
    const data=`aria-label="${name}の${label}"${mode ? ` data-stock-mode="${mode}"` : ''}`;
    return button ? button(label,action,{id:item.id,data,glyph,tone:'secondary'})
      : `<button type="button" class="btn btn-secondary" data-action="${action}" data-id="${id}" ${data}>${glyph ? icon(glyph,16) : ''}${label}</button>`;
  };
  const move=canAdjustStock ? token('stock-adjust','入庫','purchase','plus')+token('stock-adjust','出庫','usage','minus') : '';
  const take=canStocktake ? token('stocktake','棚卸','','') : '';
  const costLabel=scoped ? '平均単価' : '仕入原価';
  const restockCost=scoped ? item.unitCost : item.defaultUnitCost ?? item.unitCost;
  const details=`${canViewStockCost && Number.isFinite(restockCost) ? `<div><span>${costLabel}</span>¥${stockNumber.format(restockCost)} / ${unit}</div>` : ''}
    ${canViewStockCost && !scoped ? `<div><span>評価額</span>${yen(Math.round(stockValuation(item)))}</div>` : ''}
    ${item.maximum != null && Number.isFinite(item.quantity) ? `<div><span>発注目安</span>${amount(Math.max(0,item.maximum-item.quantity))}</div>` : ''}
    ${item.itemCode || item.barcode ? `<div><span>コード</span>${escape([item.itemCode,item.barcode].filter(Boolean).join(' ／ '))}</div>` : ''}`;
  const status=item.quantity === 0 ? '在庫なし' : isLow(item) ? '残りわずか' : Number.isFinite(item.quantity) ? '在庫あり' : '残高未取得';
  const category=item.category ? escape(item.category) : '';
  return `<li class="inventory-item" data-stock-id="${id}">
    <div class="inventory-item-name"><strong>${name}</strong>${category ? `<span>${category}</span>` : ''}
      ${item.hidden ? '<span class="lr-badge">非表示</span>' : ''}</div>
    <div class="inventory-item-balance"><span class="lr-badge${isLow(item) ? ' lr-badge-warning' : ''}">${status}</span>
      <strong aria-label="現在庫 ${amount(item.quantity)}">${amount(item.quantity)}</strong><small>下限 ${amount(item.minimum)}</small></div>
    ${move ? `<div class="inventory-movements">${move}</div>` : ''}
    ${take || details.trim() ? `<details class="inventory-item-options" data-stock-item-options="${id}"${api.openStockItems?.has(item.id) ? ' open' : ''}>
      <summary aria-label="${name}のその他">その他${icon('chevron-down',15)}</summary>
      <div class="inventory-item-details">${details}${take}</div></details>` : ''}
  </li>`;
}

export function renderInventory(items,api) {
  const {escape,icon,button,stockSearch='',stockCategory='',stockLowOnly=false,stockBarcodeExact=false,showHiddenStock=false,scoped=false,stockExtras=''}=api;
  const available=items.filter((item)=>showHiddenStock && !scoped || item.hidden!==true);
  const categories=[...new Set(available.map(({category})=>category).filter(Boolean))].sort(nameOrder.compare);
  const selectedCategory=categories.includes(stockCategory) ? stockCategory : '';
  const query=normalize(stockSearch);
  const filtered=available.filter((item)=>(!stockLowOnly || isLow(item)) && (!selectedCategory || item.category === selectedCategory)
    && (!query || (stockBarcodeExact ? normalize(item.barcode) === query
      : [item.name,item.category,item.itemCode,item.barcode].some((value)=>normalize(value).includes(query)))))
    .sort((a,b)=>priority(a)-priority(b) || nameOrder.compare(a.name,b.name));
  const lastPage=Math.max(0,Math.ceil(filtered.length/size)-1);
  const index=Math.min(lastPage,Math.max(0,api.listPage ?? 0));
  const rows=filtered.slice(index*size,(index+1)*size);
  const lowCount=filtered.filter((item)=>!item.hidden&&isLow(item)).length;
  const hiddenCount=items.filter((item)=>item.hidden===true).length;
  const scanner=barcodeScannerAvailable() ? button?.('カメラでバーコードを読む','stock-barcode-search',{glyph:'box'}) ?? '' : '';
  const hidden=!scoped && hiddenCount ? button?.('非表示を含む','toggle-hidden-stock',{glyph:'filter',data:`aria-pressed="${showHiddenStock}"`}) ?? '' : '';
  const options=scanner+hidden+stockExtras;
  return `<section class="inventory-workspace" aria-label="在庫一覧">
    <div class="inventory-toolbar">
      <label class="field inventory-search"><span class="sr-only">品目検索</span><input type="search" name="stockSearch" maxlength="100"
        value="${escape(stockSearch)}" placeholder="品目名・カテゴリ・コード" autocomplete="off"></label>
      <label class="field inventory-category"><span class="sr-only">カテゴリ</span><select name="stockCategory">
        <option value="">すべてのカテゴリ</option>${categories.map((category)=>`<option value="${escape(category)}"${selectedCategory===category ? ' selected' : ''}>${escape(category)}</option>`).join('')}
      </select></label>
      <label class="inline-check inventory-low"><input type="checkbox" name="stockLowOnly"${stockLowOnly ? ' checked' : ''}>在庫不足のみ</label>
    </div>
    ${options.trim() ? `<details class="report-options inventory-options" data-stock-options${api.stockOptionsOpen ? ' open' : ''}>
      <summary aria-label="在庫のその他">その他${icon('chevron-down',16)}</summary><div class="report-options-body">
        ${scanner || hidden ? `<div class="ops-tools">${scanner}${hidden}</div>` : ''}${stockExtras}</div></details>` : ''}
    <div class="inventory-results">
      <div class="inventory-results-head"><h2>${scoped ? '現在の在庫残高' : '在庫残高'}</h2>
        <p role="status">${filtered.length}品目 · 在庫不足 ${lowCount}品目</p></div>
      ${rows.length ? `<ul class="inventory-items">${rows.map((item)=>itemRow(item,api)).join('')}</ul>`
        : `<p class="inventory-empty">${available.length ? '条件に一致する品目がありません。' : '表示できる在庫品目がありません。'}</p>`}
      ${lastPage ? `<div class="inventory-pagination">${index ? button?.('前の30件','scope-report-prev',{id:index-1}) ?? '' : ''}
        <span>${index+1} / ${lastPage+1}</span>${index < lastPage ? button?.('次の30件','scope-report-next',{id:index+1}) ?? '' : ''}</div>` : ''}
    </div>

  </section>`;
}
