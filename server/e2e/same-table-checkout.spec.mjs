import {test,expect} from '@playwright/test';

test('mobile same-table independent checkout prints receipt while other guest remains, then final checkout completes',async({page,baseURL})=>{
 await page.route('**/*',route=>route.request().url().startsWith(baseURL+'/')?route.continue():route.abort());
 await page.addInitScript(()=>{window.__npPrinted=[];window.print=()=>{window.__npPrinted.push(document.querySelector('#print-output')?.innerHTML);window.dispatchEvent(new Event('afterprint'));};});
 await page.setViewportSize({width:390,height:844});await page.goto('/#floor');
 await page.getByRole('button',{name:/A-03 空席/}).click();await page.locator('[name=guests]').fill('2');await page.getByRole('button',{name:'来店を確定',exact:true}).click();
 await page.getByRole('button',{name:'同卓先行会計',exact:true}).click();await expect(page.getByRole('heading',{name:'同卓先行会計',exact:true})).toBeVisible();
 await page.locator('[name=reason]').fill('1名様の先行退店');await page.locator('[name=partialCheckoutCashReceived]').fill('1');
 await expect(page.getByRole('button',{name:'先行会計・退店を確定',exact:true})).toBeDisabled();
 await page.locator('[name=partialCheckoutCashReceived]').fill('10000');await expect(page.getByText('今回受け取る現金',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'先行会計・退店を確定',exact:true}).click();await expect(page.getByRole('heading',{name:/会計内訳 No./})).toBeVisible();
 await expect(page.getByText(/同卓先行会計 · 元伝票/)).toBeVisible();
 let state=await page.evaluate(()=>JSON.parse(localStorage.getItem('np-pos.demo.v1'))),source=state.tickets.find(row=>row.status==='open'&&row.tableIds.includes('a3')),child=state.tickets.find(row=>row.sameTableCheckout&&row.splitFrom.ticketId===source.id);
 expect(source.guests).toBe(1);expect(child.guests).toBe(1);expect(child.status).toBe('departed');expect(child.cashTender.change).toBe(10000-child.settlement.total);
 await page.getByRole('button',{name:'レシートを印刷',exact:true}).click();await expect(page.locator('#print-preview')).toContainText('同卓先行会計');await page.getByRole('button',{name:'印刷する',exact:true}).click();
 await expect(page.getByRole('dialog')).not.toBeVisible();await expect.poll(()=>page.evaluate(()=>window.__npPrinted.length)).toBe(1);
 await expect(page.getByRole('button',{name:/A-03 利用中/})).toBeVisible();
 await page.getByRole('button',{name:/先行会計 No./}).click();await expect(page.getByText(/同卓先行会計 · 元伝票/)).toBeVisible();await page.getByRole('button',{name:'閉じる',exact:true}).click();
 await page.getByRole('button',{name:'会計へ進む',exact:true}).click();await page.getByRole('button',{name:'会計を確定',exact:true}).click();await expect(page.getByRole('dialog')).not.toBeVisible();
 await page.getByRole('button',{name:'退店・卓を解放',exact:true}).click();await page.getByRole('dialog').getByRole('button',{name:'退店・卓を解放',exact:true}).click();
 await expect(page.getByRole('button',{name:/A-03 空席/})).toBeVisible();
 state=await page.evaluate(()=>JSON.parse(localStorage.getItem('np-pos.demo.v1')));expect(state.tickets.find(row=>row.id===source.id).status).toBe('departed');expect(state.printDocuments.find(row=>row.ticketId===child.id).kind).toBe('receipt');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});
