import {test,expect} from '@playwright/test';
test.beforeEach(async({page})=>{
  await page.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:8120/')?route.continue():route.abort());
});
test('kitchen progresses first order through prep and ready; persists on reload',async({page})=>{
  await page.goto('/#kitchen');await expect(page.getByRole('heading',{name:'厨房・提供管理',exact:true})).toBeVisible();
  const queued=page.locator('.kitchen-column').filter({has:page.getByRole('heading',{name:/^受付/})});
  const first=queued.getByRole('button',{name:'準備開始'}).first();await expect(first).toBeVisible();
  const name=await first.locator('xpath=ancestor::article').getByRole('heading').innerText();
  await first.click();await page.getByRole('button',{name:'確定する',exact:true}).click();
  const preparing=page.locator('.kitchen-column').filter({has:page.getByRole('heading',{name:/^準備中/})});
  const card=preparing.locator('article').filter({has:page.getByRole('heading',{name,exact:true})});await expect(card).toBeVisible();
  await card.getByRole('button',{name:'準備完了'}).click();await page.getByRole('button',{name:'確定する',exact:true}).click();
  const ready=page.locator('.kitchen-column').filter({has:page.getByRole('heading',{name:/^提供待ち/})});
  await expect(ready.getByRole('heading',{name,exact:true})).toBeVisible();
  await page.reload();await expect(ready.getByRole('heading',{name,exact:true})).toBeVisible();
});
test('management analysis renders hour and table sections and admin-only customer aggregate',async({page})=>{
  await page.goto('/#analytics');await expect(page.getByRole('heading',{name:'経営分析',exact:true})).toBeVisible();
  await expect(page.getByRole('heading',{name:'時間帯別売上（会計時刻・日本時間）'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'卓別売上と完了利用回数'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'記録上の初回来店・再来店'})).toBeVisible();
  await page.goto('/#operational-alerts');await expect(page.getByRole('heading',{name:'営業確認・異常候補',exact:true})).toBeVisible();
  await expect(page.getByText('不正を断定しません。',{exact:false})).toBeVisible();
});

test('admin reviews a synthetic operational anomaly with persistent reason',async({page})=>{
  await page.goto('/#floor');await page.getByRole('button',{name:'サンプル操作',exact:true}).click();
  await page.getByRole('button',{name:'営業確認・異常候補を試す'}).click();
  await expect(page.getByRole('heading',{name:'営業確認・異常候補',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'内容を確認して記録'}).first().click();
  await page.locator('textarea[name=reason]').fill('デモの確認理由');
  await page.getByRole('button',{name:'確認を記録',exact:true}).click();
  await expect(page.getByText('確認結果を記録しました。',{exact:true})).toBeVisible();
  await page.getByText('確認履歴（最新100件まで）',{exact:true}).click();
  await expect(page.getByText('デモの確認理由',{exact:true})).toBeVisible();
});
