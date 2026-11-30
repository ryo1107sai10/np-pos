import {test,expect} from '@playwright/test';
test('monthly costs, profit calculation, CSV and forecast work without sign-in',async({page})=>{
  await page.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:8120/')?route.continue():route.abort());
  await page.goto('/#profit');await expect(page.getByRole('heading',{name:'月次損益',exact:true})).toBeVisible();
  await expect(page.getByText(/未確認：/)).toBeVisible();
  await page.getByRole('button',{name:'月次費用を設定'}).click();
  for(const [field,value] of Object.entries({fixedCosts:'5000',laborCosts:'1000',paymentFees:'0',additionalExpenses:'0'}))await page.locator(`input[name=${field}]`).fill(value);
  await page.locator('input[name=inventoryReviewed]').check();await page.locator('input[name=expensesReviewed]').check();
  await page.locator('input[name=reason]').fill('サンプルの費用を確認');
  await page.getByRole('button',{name:'保存する',exact:true}).click();
  await expect(page.getByText('月次費用を保存しました。',{exact:true})).toBeVisible();
  await expect(page.getByText(/未確認：/)).toHaveCount(0);
  const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'CSV出力'}).click()]);
  expect(download.suggestedFilename()).toMatch(/^np-pos-profit-.*\.csv$/);
  await page.reload();await expect(page.getByText('月次損益',{exact:true}).first()).toBeVisible();await expect(page.getByText(/未確認：/)).toHaveCount(0);
  await page.goto('/#analytics');await expect(page.getByRole('heading',{name:'7日間の売上参考予測'})).toBeVisible();
  await expect(page.getByText('履歴不足',{exact:true}).first()).toBeVisible();
});
test('monthly profit page fits a phone and confirmation thresholds can be saved',async({page})=>{
  await page.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:8120/')?route.continue():route.abort());
  await page.setViewportSize({width:390,height:844});
  await page.goto('/#profit');await expect(page.getByRole('heading',{name:'月次損益',exact:true})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth)).toBeTruthy();
  await page.goto('/#operational-alerts');await page.getByRole('button',{name:'確認基準を設定'}).click();
  await page.locator('[name=cashDifference]').fill('2500');await page.locator('[name=reason]').fill('店舗の確認基準変更');
  await page.getByRole('button',{name:'保存する',exact:true}).click();await expect(page.getByText('営業確認基準を保存しました。',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'確認基準を設定'}).click();await expect(page.locator('[name=cashDifference]')).toHaveValue('2500');
});
