import {renderThemeSelector} from './theme-settings.mjs';
import {matchesStoreSetting,storeSettingEntries} from './settings-workspace.mjs';
const groups = ['営業', '顧客・資金', '分析・レポート', 'スタッフ管理', '店舗設定', 'アカウント'];

export function renderWorkspaceMenu({pages, page, ready, isOpen, hasTables, storeName, role, cloud, showOverview,query=''}, {escape, icon, canOpenPage, permittedAction}) {
  const routes = ready ? Object.entries(pages).filter(([id]) => canOpenPage(id)).map(([id, route]) => ({
    id, title:route.title, glyph:route.icon, group:route.group, action:'navigate',
  })) : [];
  const shortcuts = ready ? [
    {group:'営業', title:isOpen?'閉店処理':'開店する', glyph:isOpen?'checkout':'power', action:isOpen?'close':'open'},
    ...(isOpen && hasTables ? [{group:'営業', title:'来店登録', glyph:'plus', action:'seat'}] : []),
    {group:'営業', title:'予約・待機', glyph:'users', action:'floor-queue'},
    {group:'営業', title:'印刷結果管理', glyph:'printer', action:'print-history'},
    {group:'営業', title:'営業のお知らせ', glyph:'alert', action:'ops-notices'},
    {group:'営業', title:'本日の売切設定', glyph:'box', action:'menu-sold-out'},
    {group:'顧客・資金', title:'顧客を登録', glyph:'plus', action:'customer-new'},
    ...(isOpen ? [{group:'顧客・資金', title:'入出金を記録', glyph:'cash', action:'record-cash'}] : []),
    {group:'分析・レポート', title:'監査ログ', glyph:'history', action:'audit-log'},
    {group:'分析・レポート', title:'締め済み会計CSV', glyph:'download', action:'archive-accounting-open'},
    {group:'スタッフ管理', title:'日付指定の給与集計', glyph:'calendar', action:'archive-payroll-range-open'},
    {group:'分析・レポート',title:'NIGHT pallet 実績連携ファイル',glyph:'download',action:'settlement-facts-export'},
  ] : [];
  const account = [
    ...(showOverview ? [{group:'分析・レポート',title:'複数店舗の営業状況',glyph:'chart',action:'cloud-overview'}] : []),
    {group:'アカウント', title:'役職・権限', glyph:'users', action:'role-policy', aliases:'権限管理 スタッフ招待 独自役職'},
    {group:'アカウント', title:'店舗グループ', glyph:'users', action:'cloud-groups'},
    {group:'アカウント', title:'店舗・アカウント', glyph:'user', action:'cloud-open'},
    {group:'アカウント', title:'この端末の画面ロック', glyph:'settings', action:'device-lock-settings'},
    {group:'アカウント', title:'今すぐ画面をロック', glyph:'clock', action:'device-lock-now'},
    ...(ready ? [{group:'アカウント', title:'操作ガイド', glyph:'ticket', action:'ops-guide'}] : []),
    ...(!cloud ? [{group:'アカウント', title:'サンプル操作', glyph:'refresh', action:'demo'}] : []),
  ];
  const keywords=String(query).normalize('NFKC').toLocaleLowerCase('ja').trim().split(/\s+/).filter(Boolean);
  const settingMatches=ready ? storeSettingEntries({hasTables,cloud},permittedAction)
    .filter(entry=>keywords.length ? matchesStoreSetting(entry,query) : entry.id==='new-product') : [];
  const entries = [...routes,...shortcuts,...account].filter(({action}) => permittedAction(action)).filter(({title,group,aliases=''})=>{
    const searchable=(title+' '+group+' '+aliases).normalize('NFKC').toLocaleLowerCase('ja');
    return keywords.every(word=>searchable.includes(word));
  }).concat(settingMatches.filter(entry=>entry.group!=='other').map(entry=>({...entry,group:'店舗設定'})));
  const settingsPage=routes.find(({id})=>id==='settings');
  if(settingsPage&&settingMatches.some(({group})=>group==='other')&&!entries.includes(settingsPage)){
    entries.push({...settingsPage,settingsQuery:query});
  }
  const shortcutsOnTop=keywords.length ? [] : ['new-product','settings','demo']
    .flatMap(key=>entries.filter(({action,id})=>key==='demo' ? action==='demo' : id===key));
  const menuItem = ({id,title,action,glyph,settingsQuery}) => {
    const current = action === 'navigate' && id === page ? ' aria-current="page"' : '';
    const search = settingsQuery ? ` data-settings-query="${escape(settingsQuery)}"` : '';
    return `<button type="button" class="workspace-menu-item" data-action="${action}"${id ? ` data-id="${escape(id)}"` : ''}${search}${current}>${icon(glyph,18)}<span>${escape(title)}</span>${icon('chevron-right',14)}</button>`;
  };
  const sections = groups.map((group,index) => {
    const items = entries.filter((entry) => entry.group === group && !shortcutsOnTop.includes(entry));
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
      ${shortcutsOnTop.length ? `<div class="workspace-menu-shortcuts">${shortcutsOnTop.map(menuItem).join('')}</div>` : ''}
      ${entries.length ? sections : '<p class="workspace-menu-empty" role="status">該当する機能はありません。</p>'}</nav>
    ${renderThemeSelector()}</div>`;
}
