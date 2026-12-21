import {test,expect} from '@playwright/test';
import {apply,createDemo} from '../../docs/engine.mjs';
test('mobile stocktake request requires another administrator recounting before exact inventory update',async({page,baseURL})=>{
 await page.route('**/*',route=>route.request().url().startsWith(baseURL+'/')?route.continue():route.abort());await page.setViewportSize({width:390,height:844});
 const now=Date.now();let state=createDemo('closed',now);state=apply(state,{type:'open',openingCash:50000},now);const initial=state.stock.find(row=>row.id==='beer').quantity;
 await page.addInitScript(snapshot=>{if(!localStorage.getItem('np-pos.demo.v1'))localStorage.setItem('np-pos.demo.v1',snapshot);},JSON.stringify(state));
 await page.goto('/#stock');const dialog=page.locator('#dialog');await page.locator('[data-stock-options] > summary').click();await page.getByRole('button',{name:'棚卸承認設定'}).click();await dialog.locator('[name=stocktakeApprovalEnabled]').check();await dialog.locator('[name=reason]').fill('二者確認のデモ');await dialog.getByRole('button',{name:'設定を保存',exact:true}).click();
 await page.locator('[data-stock-id=beer] summary').click();await page.getByRole('button',{name:'瓶ビールの棚卸'}).click();await dialog.locator('[name=actualQuantity]').fill(String(initial-1));await dialog.locator('[name=reason]').fill('数えた実数');await dialog.getByRole('button',{name:'承認を申請',exact:true}).click();
 await expect(page.getByText('瓶ビール · 承認待ち',{exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'再確認して承認'})).toHaveCount(0);
 const pending=await page.evaluate(()=>JSON.parse(localStorage.getItem('np-pos.demo.v1')));expect(pending.stock.find(row=>row.id==='beer').quantity).toBe(initial);
 await page.getByRole('button',{name:'棚卸のデモ管理者を切り替え'}).click();await page.getByRole('button',{name:'再確認して承認'}).click();await dialog.locator('[name=confirmedActualQuantity]').fill(String(initial-1));await dialog.locator('[name=reason]').fill('再度数えて一致');await dialog.getByRole('button',{name:'承認して在庫へ反映'}).click();
 await expect(page.getByText('瓶ビール · 反映済み',{exact:true})).toBeVisible();const done=await page.evaluate(()=>JSON.parse(localStorage.getItem('np-pos.demo.v1')));expect(done.stock.find(row=>row.id==='beer').quantity).toBe(initial-1);expect(done.stocktakeApproval.entries[0].requestedBy.id).not.toBe(done.stocktakeApproval.entries[0].decidedBy.id);expect(done.movements[0].kind).toBe('stocktake');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});
