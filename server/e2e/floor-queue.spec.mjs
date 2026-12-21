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
  await page.getByText('利用区分・メモ',{exact:true}).click();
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

test('mobile booking board finds customers by name and date and separates reception from changes',async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await page.goto('/#floor');
  const modal=page.locator('#dialog');
  const openBoard=()=>page.getByRole('button',{name:/^予約・待機/}).click();
  const chooseRole=async(name)=>{
    await page.getByRole('button',{name:'メニューを開く'}).click();
    await page.locator('#workspace-menu').getByRole('button',{name:'サンプル操作',exact:true}).click();
    await modal.getByRole('button',{name:`${name}で試す`,exact:true}).click();
  };
  await openBoard();
  await modal.getByRole('button',{name:'予約のサンプルを試す'}).click();
  await expect(modal.getByRole('region',{name:'今日の来店待ち'})).toContainText('宮本 あおい');
  await expect(modal.getByRole('region',{name:'今日の予約'})).toContainText('橘 さくら');
  const date=modal.getByLabel('営業日',{exact:true});
  const tomorrow=new Date(Date.parse(await date.inputValue())+86_400_000).toISOString().slice(0,10);
  await date.fill(tomorrow);
  await expect(modal.getByRole('region',{name:'指定日の予約'})).toContainText('小野 ゆき');
  await modal.getByRole('button',{name:'今日',exact:true}).click();
  const search=modal.getByRole('searchbox',{name:'顧客名で検索'});
  await search.fill('橘　さ');
  await expect(search).toBeFocused();
  await expect(modal.locator('[data-booking-row]')).toHaveCount(1);
  await expect(modal.getByRole('button',{name:'予約を変更'})).toHaveCount(0);
  await modal.getByLabel('橘 さくらのその他',{exact:true}).click();
  await expect(modal.getByRole('button',{name:'予約をキャンセル'})).toBeVisible();
  await modal.getByRole('button',{name:'閉じる',exact:true}).click();

  await chooseRole('スタッフ');
  await openBoard();
  await expect(modal.locator('details.np-booking-more')).toHaveCount(0);
  await modal.getByRole('button',{name:'予約を登録',exact:true}).click();
  await modal.getByLabel('代表者・呼び名').fill('青木 りな');
  await modal.getByRole('button',{name:'保存する',exact:true}).click();
  const reservation=modal.getByRole('region',{name:'今日の予約'}).locator('[data-booking-row]').filter({hasText:'青木 りな'});
  await reservation.getByRole('button',{name:'来店を受付',exact:true}).click();
  await modal.getByRole('button',{name:'来店を受付',exact:true}).click();
  const waiting=modal.getByRole('region',{name:'今日の来店待ち'}).locator('[data-booking-row]').filter({hasText:'青木 りな'});
  await waiting.getByRole('button',{name:'卓へご案内',exact:true}).click();
  await modal.locator('input[name=tableIds][value=a3]').check();
  await modal.getByRole('button',{name:'来店を確定',exact:true}).click();
  await expect(page.getByRole('button',{name:/A-03 利用中/})).toBeVisible();
  await page.getByRole('button',{name:'伝票詳細を閉じる',exact:true}).click();

  await chooseRole('マネージャー');
  await openBoard();
  await expect(modal.getByRole('region',{name:'受付・終了履歴'})).toContainText('青木 りな');
  await modal.getByLabel('橘 さくらのその他',{exact:true}).click();
  await modal.getByRole('button',{name:'予約を変更',exact:true}).click();
  await modal.getByLabel('代表者・呼び名').fill('橘 ひかり');
  await modal.getByRole('button',{name:'保存する',exact:true}).click();
  await modal.getByLabel('橘 ひかりのその他',{exact:true}).click();
  await modal.getByRole('button',{name:'予約をキャンセル',exact:true}).click();
  await modal.getByLabel('理由',{exact:true}).fill('日程変更');
  await modal.getByRole('button',{name:'終了を確定',exact:true}).click();
  await expect(modal.getByRole('region',{name:'受付・終了履歴'})).toContainText('日程変更');
  expect(await modal.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBeTruthy();
});
