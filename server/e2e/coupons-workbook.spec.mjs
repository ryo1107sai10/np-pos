import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
const local=async page=>page.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:8120/')?route.continue():route.abort());
test('admin demo issues, applies, releases and redeems one-time coupon',async({page})=>{
 await local(page);await page.setViewportSize({width:390,height:844});await page.goto('/#coupons');
 await expect(page.getByRole('heading',{name:'クーポン管理',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'クーポンを発行'}).click();await page.locator('[name=couponCode]').fill('SAMPLE-1000');await page.locator('[name=couponLabel]').fill('体験割引');await page.locator('[name=reason]').fill('販促の発行');
 await page.getByRole('button',{name:'発行する',exact:true}).click();await expect(page.getByText('クーポンを発行しました。',{exact:true})).toBeVisible();
 await page.goto('/#floor');await page.getByRole('button',{name:/A-03 空席/}).click();await page.getByRole('button',{name:'来店を確定',exact:true}).click();await expect(page.getByRole('dialog')).not.toBeVisible();
 await expect(page.locator('aside[aria-label=伝票詳細]')).toContainText('A-03');
 const apply=async()=>{await page.getByRole('button',{name:'伝票のその他',exact:true}).click();await page.getByRole('button',{name:'クーポン適用',exact:true}).click();await page.locator('[name=couponCode]').fill('SAMPLE-1000');await page.getByRole('button',{name:'適用する',exact:true}).click();await expect(page.getByText('クーポンを適用しました。',{exact:true})).toBeVisible();};
 await apply();await page.getByRole('button',{name:'伝票のその他',exact:true}).click();await page.getByRole('button',{name:'クーポン解除',exact:true}).click();await page.locator('[name=reason]').fill('再選択');await page.getByRole('button',{name:'確定する',exact:true}).click();await expect(page.getByText('クーポンを解除しました。',{exact:true})).toBeVisible();
 await apply();await page.getByRole('button',{name:'会計へ進む',exact:true}).click();await page.getByRole('button',{name:'会計を確定',exact:true}).click();await expect(page.getByRole('dialog')).not.toBeVisible();
 await page.goto('/#coupons');await expect(page.locator('tbody tr').filter({hasText:'SAMPLE-1000'})).toContainText('利用済み');
 await page.getByRole('button',{name:'履歴',exact:true}).click();await expect(page.getByRole('dialog')).toContainText('利用確定');await expect(page.getByRole('dialog')).toContainText('予約解除');
 const stored=await page.evaluate(()=>JSON.parse(localStorage.getItem('np-pos.demo.v1')));expect(stored.coupons[0].history.map(row=>row.type)).toEqual(['issued','reserved','released','reserved','redeemed']);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});
test('daily report downloads a genuine native Excel workbook from the selected period',async({page})=>{
 await local(page);await page.goto('/#reports');await page.locator('[data-report-options] summary').click();await expect(page.getByRole('button',{name:'日報・レジ締めExcel',exact:true})).toBeEnabled();
 const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'日報・レジ締めExcel',exact:true}).click()]);
 expect(download.suggestedFilename()).toMatch(/\.xlsx$/);const bytes=await readFile(await download.path());expect(bytes.readUInt32LE(0)).toBe(0x04034b50);expect(bytes.includes(Buffer.from('xl/worksheets/sheet2.xml'))).toBe(true);
});
