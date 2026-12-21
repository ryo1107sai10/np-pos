import {test,expect} from '@playwright/test';

for(const viewport of [{width:1280,height:900},{width:390,height:844}])test(`area pricing and fixed-price free time can be configured and seated (${viewport.width}px)`,async({page})=>{
  await page.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:8120/')?route.continue():route.abort());
  await page.setViewportSize(viewport);
  await page.goto('/#floor');
  await page.getByRole('button',{name:'メニューを開く',exact:true}).click();
  await page.locator('#workspace-menu').getByRole('searchbox',{name:'機能を検索'}).fill('セット料金・フリータイム');await page.getByRole('button',{name:'セット料金・フリータイム',exact:true}).click();
  await page.getByRole('combobox',{name:'フロアAの初回セット'}).selectOption('vip60');
  await page.getByRole('button',{name:'セット料金設定を保存',exact:true}).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  await page.getByRole('button',{name:/A-04 空席/}).click();
  const plan=page.locator('[name=setId]');
  await expect(plan).toHaveValue('vip60');
  await expect(page.locator('[name=setId] option[value=set60]')).toBeDisabled();
  await expect(page.locator('#seat-set-hint')).toContainText('専用料金');
  const incompatible=page.locator('[name=tableIds][value=b3]');
  await incompatible.check();
  await expect(page.locator('#seat-set-hint')).toContainText('料金設定が異なるエリア');
  await incompatible.uncheck();
  await expect(plan).toHaveValue('vip60');
  await page.getByRole('button',{name:'来店を確定',exact:true}).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  const state=await page.evaluate(()=>JSON.parse(localStorage.getItem('np-pos.demo.v1')));
  const line=state.tickets.find(row=>row.tableIds.includes('a4')).lines[0];
  expect(line.seatPricing.requiredSetId).toBe('vip60');
  expect(line.price).toBe(9000);
  // A normal area freely chooses the sample fixed-price plan.
  if(viewport.width===390){
    const close=page.getByRole('button',{name:'伝票詳細を閉じる'});
    if(await close.isVisible())await close.click();
  }
  await page.getByRole('button',{name:/B-03 空席/}).click();
  await plan.selectOption('menu-f2de8810-66d0-4fed-9afd-f01246750999');
  await expect(page.locator('#seat-set-hint')).toContainText('フリータイム終了');
  await page.getByRole('button',{name:'来店を確定',exact:true}).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  const latest=await page.evaluate(()=>JSON.parse(localStorage.getItem('np-pos.demo.v1')));
  const ticket=latest.tickets.find(row=>row.tableIds.includes('b3'));
  expect(ticket.lines[0].price).toBe(12000);
  expect(ticket.lines[0].seatPricing.freeTimeEnd).toBe('02:00');
  expect(ticket.lines[0].seatPricing.initialEndsAt).toBe(ticket.endsAt);
  expect(new Date(ticket.endsAt+9*3600000).getUTCHours()).toBe(2);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
