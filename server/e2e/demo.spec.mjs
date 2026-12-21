import { test,expect } from '@playwright/test';

test.beforeEach(async ({page})=>{
  // Synthetic demo only. Block authentication SDK, external printers and every non-local connection.
  await page.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:8120/')?route.continue():route.abort());
});

test('cash refund in demo updates sales, cash ledger and dated history',async({page})=>{
  await page.goto('/#floor');
  await expect(page.getByRole('heading',{name:'ホール',exact:true})).toBeVisible();
  await page.getByRole('button',{name:/B-02 会計済/}).click();
  await page.getByRole('button',{name:'会計内訳',exact:true}).click();
  await page.getByRole('button',{name:'会計を取り消す',exact:true}).click();
  await page.locator('select[name=cancellationMode]').selectOption('actualRefund');
  await page.locator('textarea[name=reason]').fill('自動受入試験：全額現金返金');
  await page.getByRole('button',{name:'会計取消を確定',exact:true}).click();
  await expect(page.getByRole('heading',{name:'本日の実返金履歴',exact:true})).toBeVisible();
  await expect(page.getByText('自動受入試験：全額現金返金',{exact:true})).toBeVisible();
  const overview=page.getByRole('region',{name:'本営業日のサマリー'});
  await expect(overview.getByRole('heading',{name:'今日の売上',exact:true})).toBeVisible();
  await expect(overview.locator('[data-report-sales]')).toHaveText('¥34,188');
  await expect(page.getByText('¥28,840',{exact:true}).first()).toBeVisible();
  await expect(page.getByText('現金返金',{exact:true})).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading',{name:'本日の実返金履歴',exact:true})).toBeVisible();
  await expect(page.getByText('自動受入試験：全額現金返金',{exact:true})).toBeVisible();
});

test('mobile floor fits viewport and exposes workspace menu',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto('/#floor');
  await expect(page.getByRole('heading',{name:'ホール',exact:true})).toBeVisible();
  const dimensions=await page.evaluate(()=>({width:innerWidth,documentWidth:document.documentElement.scrollWidth}));
  expect(dimensions.documentWidth).toBeLessThanOrEqual(dimensions.width+1);
  await page.getByRole('button',{name:'メニューを開く',exact:true}).click();
  await expect(page.locator('#workspace-menu')).toBeVisible();
});
