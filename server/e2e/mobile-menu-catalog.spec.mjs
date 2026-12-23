import { test, expect } from '@playwright/test';

test.use({ hasTouch:true, isMobile:true, viewport:{width:320,height:740} });

test('phone catalog filters products and saves price and visibility from the list',async({page,baseURL})=>{
  await page.route('**/*',route=>route.request().url().startsWith(baseURL.replace(/\/$/,'')+'/')?route.continue():route.abort());
  await page.goto('./#settings');
  const dialog = page.locator('#dialog');
  const catalog = dialog.getByRole('region',{name:'商品一覧',exact:true});
  const search = catalog.getByRole('searchbox',{name:'商品名・カテゴリで検索'});
  const category = catalog.getByRole('combobox',{name:'商品カテゴリで絞り込み'});
  const highballPrice = catalog.getByRole('spinbutton',{name:/ハイボールの価格/});
  const nutsPrice = catalog.getByRole('spinbutton',{name:/ミックスナッツの価格/});
  const edit = ()=>page.getByRole('button',{name:'メニュー設定',exact:true}).click();
  const save = ()=>dialog.getByRole('button',{name:'店舗設定を保存',exact:true}).click();
  const order = async()=>{
    await page.goto('./#floor');
    await page.getByRole('button',{name:/A-01 利用中/}).click();
    await page.getByRole('button',{name:'注文',exact:true}).click();
  };

  await edit();
  await search.fill('はいぼーる');
  await search.press('Enter');
  await expect(search).toBeFocused();
  await expect(highballPrice).toBeInViewport();
  await expect(nutsPrice).toBeHidden();
  await highballPrice.fill('1280');
  await expect(dialog.locator('[name=store-price]')).toHaveValue('1280');
  await category.selectOption('フード');
  await expect(catalog.getByText('該当する商品がありません。')).toBeVisible();
  await search.fill('ふーど なっつ');
  await expect(nutsPrice).toBeInViewport();
  await nutsPrice.fill('-1');
  await search.fill('該当なし');
  await save();
  await expect(dialog.getByRole('alert')).toContainText('整数で入力してください');
  await expect(nutsPrice).toBeFocused();
  await search.fill('ミックスナッツ');
  await nutsPrice.fill('950');
  await catalog.getByRole('button',{name:'ミックスナッツを非表示にする',exact:true}).click();
  await expect(catalog.getByRole('button',{name:/ミックスナッツ フード 非表示/})).toBeVisible();
  await expect(catalog.getByRole('button',{name:'ミックスナッツを再表示する'})).toBeVisible();
  await save();
  await expect(dialog).not.toBeVisible();

  await page.reload();
  await order();
  await dialog.locator('#menu-search').fill('ハイボール');
  await expect(dialog.locator('.product[data-id=highball]')).toContainText('1,280');
  await dialog.locator('#menu-search').fill('ミックスナッツ');
  await expect(dialog.locator('.product[data-id=nuts]')).toHaveCount(0);
  await dialog.getByRole('button',{name:'閉じる',exact:true}).click();
  await page.getByRole('button',{name:'伝票詳細を閉じる',exact:true}).click();

  await page.goto('./#settings');
  await edit();
  await search.fill('ミックスナッツ');
  await expect(nutsPrice).toHaveValue('950');
  await catalog.getByRole('button',{name:'ミックスナッツを再表示する'}).click();
  await save();
  await expect(dialog).not.toBeVisible();
  await order();
  await dialog.locator('#menu-search').fill('ミックスナッツ');
  await expect(dialog.locator('.product[data-id=nuts]')).toContainText('950');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
