import {bottleKeepLimit,getBottleKeepRows,searchCustomers} from './customers.mjs';

export const bottleListLimit=12;
const number=new Intl.NumberFormat('ja-JP',{maximumFractionDigits:6});

function bottleButton(api, label, mode, {customer,slot}, tone='secondary') {
  return api.button(label,'bottle-'+mode,{id:customer.id,tone,data:`data-bottle-slot="${slot}"`});
}

function bottleCard(row, api) {
  const {escape,icon,openOptions=new Set()}=api;
  const {customer,bottle,slot,until,priority}=row;
  const note=priority===0?'期限切れ':until===0?'本日まで':priority===1?`あと${until}日`:priority===3?'残量なし':'';
  const options=bottleButton(api,'訂正する','correct',row)+bottleButton(api,'廃棄する','discard',row,'danger');
  const key=`bottle-${customer.id}-${slot}`;
  const amount=number.format(bottle.quantity)+(bottle.unit?` ${escape(bottle.unit)}`:'');
  return `<article class="np-bottle-card" data-priority="${priority}" data-bottle-card="${escape(customer.id)}:${slot}">
    <header><span>${escape(customer.name)}</span>${note?`<span class="np-bottle-status">${note}</span>`:''}</header>
    <h3>${escape(bottle.name)}</h3>
    <dl><div><dt>残量</dt><dd>${amount}</dd></div><div><dt>期限</dt><dd>${escape(bottle.expiresAt||'設定なし')}</dd></div></dl>
    ${bottleButton(api,'残量を更新','update',row,'primary')}
    ${options?`<details class="np-bottle-options" data-work-options="${escape(key)}"${openOptions.has(key)?' open':''}>
      <summary aria-label="${escape(customer.name)} ${escape(bottle.name)}のその他">その他${icon('chevron-down',14)}</summary>
      <div class="np-bottle-actions">${options}</div></details>`:''}
  </article>`;
}

export function bottleCustomerChoices(customers, query, {escape,button}, mode='register') {
  const matches=searchCustomers({customers},query);
  const rows=matches.slice(0,20).map(customer=>button(escape(customer.name),'bottle-'+mode,{
    id:customer.id,tone:'secondary',data:`aria-label="${escape(customer.name)}"`,
  })).join('');
  return rows?`<div class="np-bottle-customer-choices">${rows}</div>
    ${matches.length>20?'<p class="field-help">名前で絞り込むと、ほかの顧客も選択できます。</p>':''}`
    :'<p class="np-bottle-empty">該当する顧客はいません。</p>';
}

export function renderBottleWorkspace(customers, api) {
  const {escape,button,icon,today,query='',limits={},openOptions=new Set(),sample=false}=api;
  const rows=getBottleKeepRows(customers,today,query);
  const alert=rows.filter(row=>row.priority<2);
  const regular=rows.filter(row=>row.priority===2);
  const empty=rows.filter(row=>row.priority===3);
  const stubs=customers.filter(row=>row.npCustomerStub);
  const cards=(matching,key,emptyLabel)=>{
    const limit=limits[key]??bottleListLimit;
    return matching.length?`<div class="np-bottle-grid">${matching.slice(0,limit).map(row=>bottleCard(row,api)).join('')}</div>
      ${matching.length>limit?button('さらに表示','bottle-more',{id:key,tone:'secondary'}):''}`:`<p class="np-bottle-empty">${emptyLabel}</p>`;
  };
  const register=button('ボトルを登録','bottle-register',{glyph:'plus',tone:'primary'});
  return `<div class="np-bottle-workspace">
    <div class="np-bottle-toolbar"><label class="field np-bottle-search"><span class="sr-only">顧客名や銘柄で検索</span>${icon('search',17)}
      <input type="search" name="bottleSearch" value="${escape(query)}" maxlength="100" autocomplete="off" placeholder="顧客名や銘柄で検索"></label>
      ${register}</div>
    ${stubs.length?'<p class="np-bottle-count">一覧は取得済みのボトルを表示しています。分割取得中の顧客は、下の顧客別の確認から開けます。</p>':''}
    ${query.trim()? `<p class="np-bottle-count" role="status">表示対象のボトル ${rows.length}件</p>`:''}
    <section class="np-bottle-group" aria-label="期限の確認が必要"><header><h2>期限の確認が必要</h2><span>${alert.length}件</span></header>
      ${cards(alert,'alert',stubs.length?'取得済みの一覧に期限が近いボトルはありません。':'期限が近いボトルはありません。')}</section>
    <section class="np-bottle-group" aria-label="キープ中"><header><h2>キープ中</h2><span>${regular.length}件</span></header>
      ${cards(regular,'regular',stubs.length?'取得済みの一覧に該当するボトルはありません。'
        :query.trim()?'該当するボトルはありません。':'キープ中のボトルはありません。')}</section>
    ${empty.length?`<details class="np-bottle-collapsed" data-work-options="bottle-empty"${query.trim()||openOptions.has('bottle-empty')?' open':''}>
      <summary>残量なし<span>${empty.length}件</span>${icon('chevron-down',15)}</summary>${cards(empty,'empty','')}</details>`:''}
    ${stubs.length?`<section class="np-bottle-group" aria-label="顧客別のボトル確認">
      <h2>顧客別のボトル確認</h2><p class="np-bottle-empty">分割取得中の顧客は、名前を選ぶとキープボトルを確認できます。</p>
      ${bottleCustomerChoices(stubs,query,api,'profile')}</section>`:''}
    ${sample&&!rows.length&&!query.trim()?button('サンプル操作','demo',{glyph:'refresh',tone:'secondary'}):''}
  </div>`;
}

export function renderBottleCustomerPicker(customers, api) {
  return `<div class="np-bottle-group">
    <label class="field"><span>顧客を選ぶ</span><input type="search" name="bottleCustomerSearch" maxlength="100" autocomplete="off" placeholder="顧客名で検索"></label>
    <div data-bottle-customer-results>${bottleCustomerChoices(customers,'',api)}</div>
    ${customers.length?'':api.button('顧客を登録','customer-new',{glyph:'plus',tone:'secondary'})}
  </div>`;
}

export function renderBottleProfile(customer, api) {
  const {escape,button,today}=api;
  const rows=getBottleKeepRows([customer],today);
  return `<div class="np-bottle-group"><strong>${escape(customer.name)}</strong>
    ${button('ボトルを登録','bottle-register',{id:customer.id,glyph:'plus',tone:'primary'})}
    ${rows.length?`<div class="np-bottle-grid">${rows.map(row=>bottleCard(row,api)).join('')}</div>`:'<p class="np-bottle-empty">キープボトルはありません。</p>'}</div>`;
}

export function renderBottleEditor(customer, bottle, kind, {escape,operationReason}) {
  const field=(label,control)=>`<label class="field"><span>${label}</span>${control}</label>`;
  const context=`<div class="modal-context"><strong>${escape(customer.name)}</strong>${bottle?`<span>${escape(bottle.name)} · 残り ${number.format(bottle.quantity)} ${escape(bottle.unit||'')}</span>`:''}</div>`;
  const brand=field('銘柄',`<input name="bottleBrand" maxlength="60" value="${escape(bottle?.name??'')}" required>`);
  const quantity=field('残量',`<input name="bottleRemaining" type="number" inputmode="decimal" min="0" max="1000000" step="any"
    value="${bottle?escape(bottle.quantity):'1'}" required>`);
  const unit=field('単位',`<input name="bottleMeasure" maxlength="12" value="${escape(bottle?.unit??'本')}">`);
  const expires=field('期限',`<input name="bottleExpiry" type="date" value="${escape(bottle?.expiresAt??'')}">`);
  if(kind==='register')return context+brand+`<div class="form-grid">${quantity}${unit}</div>`+expires;
  if(kind==='update')return context+quantity;
  if(kind==='correct')return context+brand+`<div class="form-grid">${unit}${expires}</div>`+operationReason({title:'訂正理由'});
  return context+'<p class="form-copy">このボトルを保管一覧から外し、廃棄理由を監査ログに記録します。</p>'+operationReason({title:'廃棄理由'});
}
