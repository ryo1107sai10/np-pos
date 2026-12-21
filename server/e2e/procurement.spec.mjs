import {test,expect} from '@playwright/test';

test('mobile demo supplier, purchase approval and partial receipt are usable and persist',async({page})=>{
  await page.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:8120/')?route.continue():route.abort());
  await page.setViewportSize({width:390,height:844});
  await page.goto('/#stock');
  await expect(page.getByRole('heading',{name:'在庫',exact:true})).toBeVisible();
  const overview=async()=>{
    const options=page.locator('[data-stock-options]');
    if(!await options.evaluate(el=>el.open))await options.locator('summary').first().click();
    await page.getByRole('button',{name:'発注・仕入先',exact:true}).click();
  };
  const detail=async()=>{await overview();await page.getByRole('button',{name:'詳細',exact:true}).click();};
  await overview();await page.getByRole('button',{name:'仕入先を追加',exact:true}).click();
  await page.getByLabel('仕入先名').fill('合成仕入会社');await page.locator('[name=reason]').fill('テスト登録');
  await page.getByRole('button',{name:'仕入先を保存',exact:true}).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await overview();await page.getByRole('button',{name:'発注を申請',exact:true}).click();
  await page.locator('select[name=supplierId]').selectOption({label:'合成仕入会社'});
  await page.locator('select[name=poStockId]').selectOption('nuts');
  await page.locator('input[name=poQuantity]').fill('2');await page.locator('input[name=poUnitCost]').fill('200');
  await page.locator('[name=reason]').fill('補充テスト');await page.getByRole('button',{name:'承認を申請',exact:true}).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await detail();await page.getByRole('button',{name:'承認する',exact:true}).click();
  await page.locator('[name=reason]').fill('単価と数量を確認');await page.getByRole('button',{name:'発注を承認',exact:true}).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await detail();await page.getByRole('button',{name:'入庫を記録',exact:true}).click();
  await page.locator('input[name^=poReceipt-]').fill('1');await page.locator('[name=reason]').fill('第一便の検品');
  await page.getByRole('button',{name:'入庫を確定',exact:true}).click();await expect(page.getByRole('dialog')).not.toBeVisible();
  await page.reload();await detail();
  await expect(page.getByText('一部入庫',{exact:true})).toBeVisible();
  await expect(page.getByText('発注 2 皿 · 入庫 1 · 残り 1',{exact:true})).toBeVisible();
  await expect(page.getByRole('dialog').getByText(/第一便の検品/)).toBeVisible();
});
