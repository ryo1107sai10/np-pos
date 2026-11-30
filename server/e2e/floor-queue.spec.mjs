import { test,expect } from '@playwright/test';

test.beforeEach(async({page})=>{
  await page.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:8120/')?route.continue():route.abort());
});

test('register a walk-in, seat it once and retain booking linkage in demo history',async({page})=>{
  await page.goto('/#floor');
  await page.getByRole('button',{name:'予約・待機',exact:true}).click();
  await page.getByRole('button',{name:'待機客を受付',exact:true}).click();
  await page.locator('[name=bookingAlias]').fill('デモの待機客');
  await page.locator('[name=bookingGuests]').fill('2');
  await page.locator('[name=bookingVisitType]').selectOption('vip');
  await page.getByRole('button',{name:'保存する',exact:true}).click();
  await expect(page.getByRole('heading',{name:'予約・待機一覧',exact:true})).toBeVisible();
  await expect(page.getByText('デモの待機客 ・ 2名 / VIP',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'卓へご案内',exact:true}).click();
  await expect(page.getByRole('heading',{name:'来店登録',exact:true})).toBeVisible();
  await expect(page.locator('[name=guests]')).toHaveValue('2');
  await page.locator('input[name=tableIds][value=a3]').check();
  await page.getByRole('button',{name:'来店を確定',exact:true}).click();
  await expect(page.getByRole('button',{name:/A-03 利用中/})).toBeVisible();
  await page.getByRole('button',{name:'予約・待機',exact:true}).click();
  await expect(page.getByText(/ご案内済み/)).toBeVisible();
  await expect(page.getByRole('button',{name:'卓へご案内',exact:true})).toHaveCount(0);
  await page.reload();
  await page.getByRole('button',{name:'予約・待機',exact:true}).click();
  await expect(page.getByText(/ご案内済み/)).toBeVisible();
});
