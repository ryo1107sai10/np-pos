import { readFile } from 'node:fs/promises';
import { test,expect } from '@playwright/test';

test('phone store settings prioritize daily tasks and protect backup and role tools',async({page,baseURL})=>{
  await page.route('**/*',route=>route.request().url().startsWith(baseURL+'/')?route.continue():route.abort());
  await page.setViewportSize({width:390,height:844});
  await page.goto('/#floor');
  const menu=page.locator('#workspace-menu');
  const modal=page.locator('#dialog');
  const main=page.getByRole('main');
  const press=(scope,name)=>scope.getByRole('button',{name,exact:true}).click();
  const drawer=()=>press(page,'メニューを開く');
  const role=async(name)=>{
    await drawer();
    await press(menu,'サンプル操作');
    await press(modal,name+'で試す');
    await expect(modal).not.toBeVisible();
  };
  const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('np-pos.demo.v1')));
  await drawer();
  await press(menu,'店舗設定');
  const search=main.getByRole('searchbox',{name:'設定名で検索'});
  const frequent=main.getByRole('region',{name:'よく使う設定'});
  const other=main.locator('[data-work-options="settings-other"]');
  expect(await frequent.getByRole('button').evaluateAll(buttons=>buttons.map(button=>button.getAttribute('aria-label'))))
    .toEqual(['新規商品を登録','卓レイアウト','メニュー設定','セット・延長料金']);
  await expect(other).not.toHaveAttribute('open','');
  await expect(main.getByRole('button',{name:'役職・権限'})).toHaveCount(0);
  await search.fill('セット　延長');
  await expect(search).toBeFocused();
  await expect(frequent.getByRole('button',{name:'セット・延長料金'})).toBeVisible();
  await expect(frequent.getByRole('button',{name:'卓レイアウト'})).toHaveCount(0);
  await search.clear();
  await other.locator('summary').click();
  await press(other,'デモのバックアップ・復元');
  const downloadReady=page.waitForEvent('download');
  await press(modal,'バックアップを書き出す');
  const file=await downloadReady;
  const backup=await readFile(await file.path());
  await press(modal,'閉じる');

  await press(frequent,'卓レイアウト');
  await modal.locator('[data-layout-tile][data-id=a3]').click();
  const tableBefore=await modal.locator('[name=layout-name]').inputValue();
  await modal.locator('[name=layout-name]').fill('試験卓 03');
  await press(modal,'レイアウトを保存');
  await expect(modal).not.toBeVisible();
  expect((await saved()).tables.find(row=>row.id==='a3').name).toBe('試験卓 03');

  await press(frequent,'メニュー設定');
  await modal.locator('.store-editor-row[data-id=highball]').click();
  await modal.locator('[name=store-price]').fill('1234');
  await press(modal,'店舗設定を保存');
  await expect(modal).not.toBeVisible();
  expect((await saved()).menu.find(row=>row.id==='highball').price).toBe(1234);

  await press(frequent,'セット・延長料金');
  await expect(modal.locator('[data-action=store-editor-tab][data-id=plans]')).toHaveAttribute('aria-pressed','true');
  await modal.locator('.store-editor-row[data-id=set60]').click();
  await modal.locator('[name=store-price]').fill('5555');
  await modal.locator('.store-editor-row[data-id=extend30]').click();
  await modal.locator('[name=store-price]').fill('3333');
  await press(modal,'店舗設定を保存');
  await expect(modal).not.toBeVisible();
  expect((await saved()).menu.find(row=>row.id==='set60').price).toBe(5555);
  expect((await saved()).menu.find(row=>row.id==='extend30').price).toBe(3333);

  await role('マネージャー');
  await expect(frequent.getByRole('button',{name:'新規商品を登録'})).toHaveCount(0);
  await expect(other).toHaveCount(0);
  await search.fill('復元');
  await expect(main.getByText('該当する設定はありません。')).toBeVisible();
  await expect(main.getByRole('button',{name:'デモのバックアップ・復元'})).toHaveCount(0);
  await search.clear();
  await role('店舗管理者');
  await drawer();
  await menu.getByRole('searchbox',{name:'機能を検索'}).fill('権限管理');
  await expect(menu.getByRole('button',{name:'役職・権限'})).toBeVisible();
  await press(menu,'店舗設定');
  await expect(search).toHaveValue('権限管理');
  await press(other,'役職・権限');
  await expect(modal.getByRole('heading',{name:'スタッフと権限'})).toBeVisible();
  await modal.locator('[data-work-options=members-tools] > summary').click();
  await press(modal,'独自役職・細かな権限設定');
  await expect(modal.getByRole('button',{name:'権限を保存'})).toBeVisible();
  await press(modal,'閉じる');

  await search.fill('バックアップ');
  await press(other,'デモのバックアップ・復元');
  await modal.locator('[name=demo-backup-file]').setInputFiles({name:file.suggestedFilename(),mimeType:'application/json',buffer:backup});
  await press(modal,'デモデータを復元');
  await expect(modal).not.toBeVisible();
  await expect(page).toHaveURL(/#settings$/);
  expect((await saved()).tables.find(row=>row.id==='a3').name).toBe(tableBefore);
  expect((await saved()).menu.find(row=>row.id==='highball').price).not.toBe(1234);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});

for (const viewport of [{width:320,height:740},{width:1180,height:820}]) {
  test(`product registration opens directly and adds a searchable order item at ${viewport.width}px`,async({page,baseURL})=>{
    await page.route('**/*',route=>route.request().url().startsWith(baseURL.replace(/\/$/,'')+'/')?route.continue():route.abort());
    await page.setViewportSize(viewport);
    await page.goto('./#floor');
    const dialog=page.locator('#dialog');
    const drawer=page.locator('#workspace-menu');
    const register='新規商品を登録';
    const button=(scope,name)=>scope.getByRole('button',{name,exact:true});
    const openMenu=()=>button(page,'メニューを開く').click();

    await openMenu();
    const shortcuts=drawer.locator('.workspace-menu-shortcuts');
    await expect(shortcuts.getByRole('button').first()).toHaveText(register);
    await button(shortcuts,register).click();
    await expect(dialog.getByRole('heading',{name:register})).toBeVisible();
    const name=dialog.getByRole('textbox',{name:'商品名',exact:true});
    const price=dialog.getByRole('spinbutton',{name:/価格/});
    await expect(name).toBeFocused();
    await expect(name).toHaveValue('');
    await expect(price).toHaveValue('');
    await button(dialog,'メニューに登録').click();
    await expect(dialog.getByRole('alert')).toHaveText('商品名を入力してください。');
    await name.fill('キャンセルした商品');
    await button(dialog,'キャンセル').click();

    await openMenu();
    await drawer.getByRole('searchbox',{name:'機能を検索'}).fill('商品登録');
    await expect(button(drawer,register)).toBeVisible();
    await drawer.getByRole('searchbox',{name:'機能を検索'}).clear();
    await button(drawer,'店舗設定').click();
    const frequent=page.getByRole('region',{name:'よく使う設定'});
    await button(frequent,'メニュー設定').click();
    await button(dialog,register).click();
    await expect(name).toBeFocused();
    await button(dialog,'追加を取り消す').click();
    await button(dialog,'閉じる').click();
    await button(frequent,register).click();
    await expect(name).toHaveValue('');
    await name.fill('試験用 ジンジャーソーダ');
    await dialog.getByRole('combobox',{name:/カテゴリ/}).fill('季節限定');
    await price.fill('750');
    await expect(price).toBeInViewport();
    await expect(dialog.getByRole('checkbox',{name:'注文メニューに表示する'})).toBeChecked();
    await button(dialog,'メニューに登録').click();
    await expect(dialog).not.toBeVisible();

    await page.goto('./#floor');
    await page.getByRole('button',{name:/A-01 利用中/}).click();
    await button(page,'注文').click();
    await dialog.locator('#menu-search').fill('キャンセルした商品');
    await expect(dialog.locator('.product')).toHaveCount(0);
    await dialog.locator('#menu-search').fill('ジンジャーソーダ');
    const product=dialog.locator('.product').filter({hasText:'試験用 ジンジャーソーダ'});
    await expect(product).toBeVisible();
    await expect(product).toContainText('750');
    await expect(button(dialog,'季節限定')).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  });
}
