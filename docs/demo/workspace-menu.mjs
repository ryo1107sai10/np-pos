import {renderThemeSelector} from './theme-settings.mjs';
const groups = ['営業', '顧客・資金', '分析・レポート', 'スタッフ管理', '店舗設定', 'アカウント'];

export function renderWorkspaceMenu({pages, page, ready, isOpen, hasTables, storeName, role, cloud, showOverview,query=''}, {escape, icon, canOpenPage, permittedAction}) {
  const routes = ready ? Object.entries(pages).filter(([id]) => canOpenPage(id)).map(([id, route]) => ({
    id, title:route.title, glyph:route.icon, group:route.group, action:'navigate',
  })) : [];
  const shortcuts = ready ? [
    {group:'営業', title:isOpen?'閉店処理':'開店する', glyph:isOpen?'checkout':'power', action:isOpen?'close':'open'},
    ...(isOpen && hasTables ? [{group:'営業', title:'来店登録', glyph:'plus', action:'seat'}] : []),
    {group:'営業', title:'予約・待機', glyph:'users', action:'floor-queue'},
    ...(isOpen ? [{group:'営業', title:'付け回し一覧', glyph:'users', action:'rotation-board'}] : []),
    {group:'営業', title:'印刷結果管理', glyph:'printer', action:'print-history'},
    {group:'営業', title:'営業のお知らせ', glyph:'alert', action:'ops-notices'},
    {group:'営業', title:'本日の売切設定', glyph:'box', action:'menu-sold-out'},
    {group:'顧客・資金', title:'顧客を登録', glyph:'plus', action:'customer-new'},
    ...(isOpen ? [{group:'顧客・資金', title:'入出金を記録', glyph:'cash', action:'record-cash'}] : []),
    {group:'分析・レポート', title:'監査ログ', glyph:'history', action:'audit-log'},
    {group:'分析・レポート', title:'締め済み会計CSV', glyph:'download', action:'archive-accounting-open'},
    {group:'スタッフ管理', title:'日付指定の給与集計', glyph:'calendar', action:'archive-payroll-range-open'},
    {group:'分析・レポート',title:'NIGHT pallet 実績連携ファイル',glyph:'download',action:'settlement-facts-export'},
    {group:'店舗設定', title:'卓とフロアの配置', glyph:'table', action:'edit-layout'},
    {group:'店舗設定', title:'メニュー設定', glyph:'store', action:'store-settings', id:'menu'},
    {group:'店舗設定', title:'セット・延長料金', glyph:'clock', action:'store-settings', id:'plans'},
    {group:'店舗設定', title:'セット料金・フリータイム', glyph:'calendar', action:'set-schedule'},
    {group:'店舗設定', title:'キャスト歩合設定', glyph:'users', action:'store-settings', id:'cast'},
    {group:'店舗設定', title:'適用日別のキャスト歩合', glyph:'calendar', action:'cast-rate-settings'},
    {group:'店舗設定', title:'在庫品目設定', glyph:'box', action:'stock-settings'},
    {group:'店舗設定', title:'発注・仕入先', glyph:'box', action:'procurement'},
    {group:'店舗設定', title:'自動延長設定', glyph:'clock', action:'billing-settings', id:'auto'},
    ...(hasTables ? [{group:'店舗設定', title:'卓別の自動延長', glyph:'table', action:'table-auto-extension'}] : []),
    {group:'店舗設定', title:'カード会計加算', glyph:'card', action:'billing-settings', id:'card'},
    {group:'店舗設定', title:'端末決済の結果確認', glyph:'card', action:'terminal-settings'},
    {group:'店舗設定', title:'税・サービス料', glyph:'wallet', action:'calculation-settings'},
    {group:'店舗設定', title:'適用日別のメニュー料金',glyph:'clock',action:'menu-price-settings'},
    {group:'店舗設定', title:'運用設定', glyph:'settings', action:'ops-settings'},
    {group:'店舗設定', title:'役職・権限', glyph:'users', action:'role-policy'},
    {group:'店舗設定', title:'LINE通知', glyph:'bell', action:'line-notifications'},
    {group:'店舗設定', title:'金庫・出金先', glyph:'wallet', action:'cash-accounts'},
    {group:'店舗設定', title:'印刷設定', glyph:'printer', action:'print-settings'},
    {group:'店舗設定', title:'設定の移行', glyph:'download', action:'layout-transfer'},
  ] : [];
  const account = [
    ...(showOverview ? [{group:'分析・レポート',title:'複数店舗の営業状況',glyph:'chart',action:'cloud-overview'}] : []),
    {group:'アカウント', title:'店舗グループ', glyph:'users', action:'cloud-groups'},
    {group:'アカウント', title:'店舗・アカウント', glyph:'user', action:'cloud-open'},
    {group:'アカウント', title:'この端末の画面ロック', glyph:'settings', action:'device-lock-settings'},
    {group:'アカウント', title:'今すぐ画面をロック', glyph:'clock', action:'device-lock-now'},
    ...(ready ? [{group:'アカウント', title:'操作ガイド', glyph:'ticket', action:'ops-guide'}] : []),
    ...(!cloud ? [{group:'アカウント', title:'サンプル操作', glyph:'refresh', action:'demo'}] : []),
    ...(!cloud ? [{group:'アカウント', title:'デモデータのバックアップ', glyph:'download', action:'demo-backup'}] : []),
  ];
  const keywords=String(query).normalize('NFKC').toLocaleLowerCase('ja').trim().split(/\s+/).filter(Boolean);
  const entries = [...routes,...shortcuts,...account].filter(({action}) => permittedAction(action)).filter(({title,group})=>{
    const searchable=(title+' '+group).normalize('NFKC').toLocaleLowerCase('ja');
    return keywords.every(word=>searchable.includes(word));
  });
  const sample = keywords.length ? null : entries.find(({action}) => action === 'demo');
  const menuItem = ({id,title,action,glyph}) => {
    const current = action === 'navigate' && id === page ? ' aria-current="page"' : '';
    return `<button type="button" class="workspace-menu-item" data-action="${action}"${id ? ` data-id="${escape(id)}"` : ''}${current}>${icon(glyph,18)}<span>${escape(title)}</span>${icon('chevron-right',14)}</button>`;
  };
  const sections = groups.map((group,index) => {
    const items = entries.filter((entry) => entry.group === group && entry !== sample);
    if (!items.length) return '';
    return `<details data-menu-group="${index}"${keywords.length ? ' open' : ''}>
      <summary>${group}${icon('chevron-down',16)}</summary>
      <ul>${items.map(item=>`<li>${menuItem(item)}</li>`).join('')}</ul></details>`;
  }).join('');
  return `<div class="workspace-menu-panel"><header class="workspace-menu-head">
    <img src="np-pos.svg" alt="" width="40" height="40"><div><h2 id="workspace-menu-title">メニュー</h2><p>${escape(storeName)} · ${escape(role)}</p></div>
    <button type="button" class="icon-btn workspace-menu-close" data-action="close-workspace-menu" aria-label="メニューを閉じる">${icon('x',20)}</button>
  </header><div class="workspace-menu-search">
    <label><span class="sr-only">機能を検索</span><input type="search" name="workspaceMenuSearch" placeholder="機能名で検索" maxlength="80" autocomplete="off" value="${escape(query)}"></label>
    ${keywords.length?`<span class="workspace-search-count" role="status">${entries.length}件の機能</span>`:''}</div>
    <nav class="workspace-menu-nav" aria-label="すべての機能">
      ${sample ? `<div class="workspace-menu-demo">${menuItem(sample)}</div>` : ''}
      ${entries.length ? sections : '<p class="workspace-menu-empty" role="status">該当する機能はありません。</p>'}</nav>
    ${renderThemeSelector()}</div>`;
}
