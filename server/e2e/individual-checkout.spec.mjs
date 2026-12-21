import {test,expect} from '@playwright/test';

test('mobile individual checkout validates each payer, supports custom shares and records tender history',async({page,baseURL})=>{
 await page.route('**/*',route=>route.request().url().startsWith(baseURL+'/')?route.continue():route.abort());
 await page.setViewportSize({width:390,height:844});await page.goto('/#floor');
 await page.getByRole('button',{name:/A-03 空席/}).click();
 await page.locator('[name=guests]').fill('2');await page.getByRole('button',{name:'来店を確定',exact:true}).click();
 await page.getByRole('button',{name:'会計へ進む',exact:true}).click();
 await page.locator('#dialog .np-checkout-extra > summary').click();await page.getByRole('button',{name:'均等割を支払行に入力',exact:true}).click();
 await expect(page.locator('[name=paymentPerson]')).toHaveCount(2);
 await expect(page.locator('[name=paymentPerson]').nth(0)).toHaveValue('0');await expect(page.locator('[name=paymentPerson]').nth(1)).toHaveValue('1');
 await expect(page.getByText('全員の負担額と支払割当が一致しました。',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'個別負担額を編集',exact:true}).click();
 const shares=page.locator('[name=individualShare]'),first=Number(await shares.nth(0).inputValue())+100,second=Number(await shares.nth(1).inputValue())-100;
 await shares.nth(0).fill(String(first));await shares.nth(1).fill(String(second));
 await page.locator('[name=paymentMethod]').nth(0).selectOption('card');
 await page.locator('[name=paymentAmount]').nth(0).fill(String(first));await page.locator('[name=paymentAmount]').nth(1).fill(String(second));
 await page.locator('[name=paymentPerson]').nth(1).selectOption('0');
 await expect(page.getByText('各人の支払行の合計を負担額に一致させてください。',{exact:true})).toBeVisible();
 await expect(page.getByRole('button',{name:'会計を確定',exact:true})).toBeDisabled();
 await page.locator('[name=paymentPerson]').nth(1).selectOption('1');
 await expect(page.getByText('全員の負担額と支払割当が一致しました。',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'会計を確定',exact:true}).click();await expect(page.getByRole('dialog')).not.toBeVisible();
 const state=await page.evaluate(()=>JSON.parse(localStorage.getItem('np-pos.demo.v1'))),ticket=state.tickets.find(t=>t.tableIds.includes('a3')&&t.status==='paid');
 expect(ticket.individualCheckout.shares).toEqual([first,second]);expect(ticket.individualCheckout.rows.map(row=>[row.personIndex,row.method])).toEqual([[0,'card'],[1,'cash']]);
 await page.getByRole('button',{name:'会計内訳',exact:true}).click();await expect(page.getByRole('heading',{name:'個別支払の記録',exact:true})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
 await expect(page.getByRole('dialog')).toBeVisible();
});
