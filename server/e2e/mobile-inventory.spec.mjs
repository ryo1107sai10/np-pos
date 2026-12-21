import {test,expect} from '@playwright/test';
import {apply,createDemo} from '../../docs/engine.mjs';

test('mobile stock prioritizes shortages, filters by category and records either direction directly',async({page,baseURL})=>{
  await page.route('**/*',route=>route.request().url().startsWith(baseURL+'/')?route.continue():route.abort());
  const now=Date.now();
  const actor={id:'demo-admin',label:'デモ管理者',role:'admin'};
  let state=apply(createDemo('closed',now),{type:'open',openingCash:20000},now,actor);
  for (const [stockId,actualQuantity] of [['beer',0],['soda',1]]) {
    const {quantity:bookQuantity}=state.stock.find(item=>item.id===stockId);
    state=apply(state,{type:'recordStockOperation',kind:'stocktake',stockId,bookQuantity,actualQuantity,reason:'棚の実数を確認'},now,actor);
  }
  state=apply(state,{type:'saveRolePolicy',policy:{manager:{label:'マネージャー',disabled:[]},staff:{label:'スタッフ',disabled:[]},
    custom:{'role-00000000-0000-4000-8000-000000000026':{label:'在庫閲覧担当',base:'manager',allowed:['inventory']}}}},now,actor);
  await page.addInitScript(state=>{if(!localStorage.getItem('np-pos.demo.v1'))localStorage.setItem('np-pos.demo.v1',JSON.stringify(state));},state);
  await page.setViewportSize({width:320,height:780});
  await page.goto('/#stock');

  const list=page.getByRole('region',{name:'在庫一覧',exact:true});
  const rows=list.locator('.inventory-item');
  const beer=list.locator('[data-stock-id=beer]');
  const search=list.getByRole('searchbox',{name:'品目検索'});
  const category=list.getByRole('combobox',{name:'カテゴリ',exact:true});
  const low=list.getByRole('checkbox',{name:'在庫不足のみ'});
  const dialog=page.locator('#dialog');
  const settings=list.locator('[data-stock-options]');
  await expect(rows.first()).toHaveAttribute('data-stock-id','beer');
  await expect(rows.first()).toContainText('在庫なし');
  await low.check();
  await expect(rows).toHaveCount(state.stock.filter(item=>item.quantity<=item.minimum).length);
  await low.uncheck();
  await search.fill('ｿｰﾀﾞ');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toHaveAttribute('data-stock-id','soda');
  await search.fill('ボトル');
  await expect(rows).toHaveCount(2);
  await search.clear();
  await category.selectOption('ドリンク');
  await expect(rows).toHaveCount(3);
  await expect(beer.getByRole('button',{name:'瓶ビールの棚卸'})).toHaveCount(0);
  await expect(settings.getByRole('button',{name:'品目設定',exact:true})).toHaveCount(0);
  await settings.locator('summary').first().click();
  await expect(settings.getByRole('button',{name:'品目設定',exact:true})).toBeVisible();
  await settings.locator('summary').first().click();

  await beer.getByRole('button',{name:'瓶ビールの入庫',exact:true}).click();
  await expect(dialog.locator('[name=stockAdjustmentMode]')).toHaveValue('purchase');
  await expect(dialog.locator('[name=purchaseUnitCost]')).toBeVisible();
  await dialog.locator('[name=quantity]').fill('7');
  await dialog.locator('[name=reason]').fill('仕入れを検品');
  await dialog.getByRole('button',{name:'入出庫を記録',exact:true}).click();
  await expect(dialog).not.toBeVisible();
  await expect(beer).toContainText('7 本');
  await expect(rows.first()).toHaveAttribute('data-stock-id','soda');

  await beer.getByRole('button',{name:'瓶ビールの出庫',exact:true}).click();
  await expect(dialog.locator('[name=stockAdjustmentMode]')).toHaveValue('usage');
  await expect(dialog.locator('[name=purchaseUnitCost]')).not.toBeVisible();
  await expect(dialog.getByLabel('出庫数量（本）')).toBeVisible();
  await dialog.locator('[name=quantity]').fill('2');
  await dialog.locator('[name=reason]').fill('店舗で使用');
  await dialog.getByRole('button',{name:'入出庫を記録',exact:true}).click();
  await expect(dialog).not.toBeVisible();
  await expect(beer).toContainText('残りわずか');
  await expect(beer).toContainText('5 本');
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('np-pos.demo.v1')));
  expect(saved.movements.slice(0,2).map(({kind,quantity})=>[kind,quantity])).toEqual([['usage',-2],['purchase',7]]);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();

  await page.getByRole('button',{name:'メニューを開く',exact:true}).click();
  await page.locator('#workspace-menu').getByRole('button',{name:'サンプル操作',exact:true}).click();
  await dialog.getByRole('button',{name:'在庫閲覧担当で試す',exact:true}).click();
  await expect(list).toBeVisible();
  await expect(beer.getByRole('button',{name:/瓶ビールの(入庫|出庫)/})).toHaveCount(0);
  await beer.locator('summary').click();
  await expect(beer.getByRole('button',{name:'瓶ビールの棚卸'})).toHaveCount(0);
  if(await settings.count() && !await settings.evaluate(el=>el.open))await settings.locator('summary').first().click();
  await expect(settings.getByRole('button',{name:'品目設定',exact:true})).toHaveCount(0);
});
