import {test,expect} from '@playwright/test';import {createDemo,apply} from '../../docs/engine.mjs';
function fixture(){const at=Date.now(),actor={id:'synthetic-admin',role:'admin',label:'合成管理者'};let s=apply(createDemo('closed',at),{type:'open',openingCash:20000},at,actor);for(let i=0;i<70;i++)s=apply(s,{type:'stockAdjust',stockId:i%2?'soda':'whisky',quantity:0.125,reason:'合成入庫'},at+i,actor);return s;}
test('mobile stock history renders only first 50 rows, and paged inventory ledger retains every fractional movement with filters',async({page,baseURL})=>{
 await page.route('**/*',r=>r.request().url().startsWith(baseURL+'/')?r.continue():r.abort());await page.setViewportSize({width:390,height:844});await page.addInitScript(snapshot=>{if(!localStorage.getItem('np-pos.demo.v1'))localStorage.setItem('np-pos.demo.v1',snapshot);},JSON.stringify(fixture()));await page.goto('/#stock');
 await expect(page.locator('.lr-stock-history tbody tr')).toHaveCount(50);await page.getByRole('button',{name:'さらに50件表示',exact:true}).click();await expect(page.locator('.lr-stock-history tbody tr')).toHaveCount(70);
 await page.locator('[data-stock-options] > summary').click();await page.getByRole('button',{name:'在庫履歴を分割表示',exact:true}).click();const modal=page.locator('#dialog');await expect(modal.locator('tbody tr')).toHaveCount(30);await expect(modal).toContainText('0.125');await modal.getByRole('button',{name:'次の30件'}).click();await expect(modal.locator('tbody tr')).toHaveCount(30);await modal.getByRole('button',{name:'次の30件'}).click();await expect(modal.locator('tbody tr')).toHaveCount(10);await expect(modal.getByRole('button',{name:'次の30件'})).toHaveCount(0);
 await modal.locator('[name=inventoryLedgerStock]').selectOption('soda');await modal.getByRole('button',{name:'絞り込み・再取得'}).click();await expect(modal.locator('tbody tr')).toHaveCount(30);await modal.getByRole('button',{name:'次の30件'}).click();await expect(modal.locator('tbody tr')).toHaveCount(5);expect(await modal.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBeTruthy();
});

test('mobile inventory report calculates the entire chosen date range and displays original cost without login',async({page,baseURL})=>{
 await page.route('**/*',r=>r.request().url().startsWith(baseURL+'/')?r.continue():r.abort());
 const s=fixture(),date=s.day.date,at=Date.now(),ticket=apply(s,{type:'seat',tableIds:['a1'],guests:1,setId:'set60'},at);
 const ordered=apply(ticket,{type:'order',ticketId:ticket.tickets.at(-1).id,items:[{menuId:'highball',quantity:1,castIds:[]}]},at+1);
 await page.addInitScript(snapshot=>{if(!localStorage.getItem('np-pos.demo.v1'))localStorage.setItem('np-pos.demo.v1',snapshot);},JSON.stringify(ordered));
 await page.setViewportSize({width:390,height:844});await page.goto('/#stock');
 await page.locator('[data-stock-options] > summary').click();await page.getByRole('button',{name:'在庫履歴を分割表示',exact:true}).click();const modal=page.locator('#dialog');
 await modal.locator('[name=inventoryLedgerStart]').fill(date);await modal.locator('[name=inventoryLedgerEnd]').fill(date);await modal.getByRole('button',{name:'絞り込み・再取得'}).click();
 const section=modal.getByRole('region',{name:'期間の在庫原価'});await expect(section).toBeVisible();await expect(section).toContainText('72件');await expect(section).toContainText('消費原価（戻し入れ差引）');
 await modal.getByRole('button',{name:'次の30件'}).click();await expect(section).toContainText('72件');expect(await modal.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBeTruthy();
});
