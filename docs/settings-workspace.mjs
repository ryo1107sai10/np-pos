const groups = {
  frequent: 'よく使う設定',
  billing: '料金・会計',
  operations: '営業・在庫・スタッフ',
  other: 'その他',
};

export function storeSettingEntries({hasTables,cloud},permittedAction) {
  return [
    {group:'frequent',title:'新規商品を登録',glyph:'plus',action:'store-settings',id:'new-product',description:'商品名・カテゴリ・価格を入力',aliases:'商品追加 商品登録 新商品 メニュー追加 メニュー登録 商品マスター ドリンク フード ボトル'},
    {group:'frequent',title:'卓レイアウト',glyph:'table',action:'edit-layout',description:'卓・定員・フロアの配置',aliases:'卓とフロアの配置 席配置 レイアウト編集 店内配置'},
    {group:'frequent',title:'メニュー設定',glyph:'store',action:'store-settings',id:'menu',description:'商品を探す・価格や表示を変更',aliases:'商品 ドリンク フード 原価 非表示 商品一覧 オプション'},
    {group:'frequent',title:'セット・延長料金',glyph:'clock',action:'store-settings',id:'plans',description:'初回セット・延長プラン',aliases:'セット料金 延長料金 時間料金'},
    {group:'billing',title:'セット料金・フリータイム',glyph:'calendar',action:'set-schedule',aliases:'エリア別料金 時間帯別料金'},
    {group:'billing',title:'自動延長設定',glyph:'clock',action:'billing-settings',id:'auto',aliases:'延長 自動延長 店舗全体'},
    ...(hasTables?[{group:'billing',title:'卓別の自動延長',glyph:'table',action:'table-auto-extension',aliases:'卓 自動延長'}]:[]),
    {group:'billing',title:'適用日別のメニュー料金',glyph:'clock',action:'menu-price-settings',aliases:'メニュー価格 価格変更 商品料金'},
    {group:'billing',title:'カード会計加算',glyph:'card',action:'billing-settings',id:'card',aliases:'カード手数料 タックス'},
    {group:'billing',title:'税・サービス料',glyph:'wallet',action:'calculation-settings',aliases:'消費税 丸め 計算設定'},
    {group:'billing',title:'端末決済の結果確認',glyph:'card',action:'terminal-settings',aliases:'カード 決済端末'},
    {group:'billing',title:'金庫・出金先',glyph:'wallet',action:'cash-accounts',aliases:'現金 資金'},
    {group:'billing',title:'会計CSV設定',glyph:'download',action:'accounting-settings',aliases:'会計連携 freee'},
    {group:'operations',title:'運用設定',glyph:'settings',action:'ops-settings',aliases:'営業日 営業時間 レジ 値引き 勤怠'},
    {group:'operations',title:'在庫品目設定',glyph:'box',action:'stock-settings',aliases:'在庫 原価 単位 下限'},
    {group:'operations',title:'発注・仕入先',glyph:'box',action:'procurement',aliases:'発注 在庫 仕入'},
    {group:'operations',title:'キャスト歩合設定',glyph:'users',action:'store-settings',id:'cast',aliases:'キャスト 歩合'},
    {group:'operations',title:'適用日別のキャスト歩合',glyph:'calendar',action:'cast-rate-settings',aliases:'歩合 料率'},
    {group:'operations',title:'印刷設定',glyph:'printer',action:'print-settings',aliases:'プリンター 伝票 レシート 領収書'},
    {group:'operations',title:'LINE通知',glyph:'bell',action:'line-notifications',aliases:'ライン 通知'},
    {group:'other',title:'役職・権限',glyph:'users',action:'role-policy',aliases:'権限管理 カスタム役職 ロール'},
    {group:'other',title:'設定の書き出し・読み込み',glyph:'download',action:'layout-transfer',aliases:'設定の移行 エクスポート インポート 店舗設定ファイル'},
    ...(!cloud?[{group:'other',title:'デモのバックアップ・復元',glyph:'history',action:'demo-backup',aliases:'デモデータのバックアップ バックアップ 復旧 リストア'}]:[]),
  ].filter(({action})=>permittedAction(action));
}

const searchKey = value=>value.normalize('NFKC').toLocaleLowerCase('ja').trim();
export function matchesStoreSetting(entry,query) {
  const words=searchKey(query).split(/\s+/u).filter(Boolean);
  const searchable=searchKey([entry.title,entry.description,entry.aliases].filter(Boolean).join(' '));
  return words.every(word=>searchable.includes(word));
}

export function renderSettingsWorkspace(entries,{escape,icon,query='',openOptions=new Set()}) {
  const searching=Boolean(searchKey(query));
  const results=searching ? entries.filter(entry=>matchesStoreSetting(entry,query)) : entries;
  const item=({title,description,glyph,action,id})=>`<li>
    <button type="button" class="np-setting-link" data-action="${action}"${id?` data-id="${escape(id)}"`:''} aria-label="${escape(title)}" aria-haspopup="dialog">
      <span class="np-setting-icon">${icon(glyph,19)}</span>
      <span class="np-setting-label"><strong>${escape(title)}</strong>${description?`<small>${escape(description)}</small>`:''}</span>
      ${icon('chevron-right',15)}
    </button></li>`;
  const frequent=results.filter(entry=>entry.group==='frequent');
  const more=Object.entries(groups).filter(([group])=>group!=='frequent').map(([group,title])=>{
    const rows=results.filter(entry=>entry.group===group);
    const key=`settings-${group}`;
    return rows.length?`<details class="np-setting-section" data-work-options="${key}"${searching||openOptions.has(key)?' open':''}>
      <summary>${title}${icon('chevron-down',16)}</summary><ul>${rows.map(item).join('')}</ul></details>`:'';
  }).join('');
  return `<div class="np-settings-workspace" data-settings-searching="${searching}">
    <label class="field np-settings-search"><span class="sr-only">設定名で検索</span>
      <span class="np-settings-search-field">${icon('search',17)}<input type="search" name="storeSettingSearch"
        maxlength="80" autocomplete="off" value="${escape(query)}" placeholder="設定名で検索"></span>
    </label>
    ${searching?`<p class="np-setting-result-count" role="status">${results.length}件の設定</p>`:''}
    ${frequent.length?`<section class="np-setting-frequent" aria-label="${groups.frequent}"><h2>${groups.frequent}</h2>
      <ul>${frequent.map(item).join('')}</ul></section>`:''}
    ${more}
    ${results.length?'':`<p class="np-setting-empty">${searching?'該当する設定はありません。':'利用できる設定はありません。'}</p>`}
  </div>`;
}
