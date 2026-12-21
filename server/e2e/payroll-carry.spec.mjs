import {test,expect} from '@playwright/test';
test('previous-month refund adjustment is visible and finalized in the next demo payroll while original stays frozen',async({page,baseURL})=>{
 await page.route('**/*',route=>route.request().url().startsWith(baseURL+'/')?route.continue():route.abort());
 await page.setViewportSize({width:390,height:844});await page.goto('/#floor');
 await page.getByRole('button',{name:'メニューを開く',exact:true}).click();
 await page.getByRole('dialog',{name:'メニュー',exact:true}).getByRole('button',{name:'サンプル操作',exact:true}).click();await page.getByRole('button',{name:'確定給与の繰越調整を試す'}).click();
 await expect(page.getByRole('heading',{name:'前月会計訂正の繰越明細'})).toBeVisible();
 await expect(page.locator('.payroll-total')).toContainText('¥2,600');
 const before=await page.evaluate(()=>JSON.parse(localStorage.getItem('np-pos.demo.v1')));const oldRecord=before.payroll.records.find(r=>r.month===before.payrollCorrections[0].sourceMonth&&r.status==='final');expect(oldRecord.snapshot.net).toBe(3400);
 await page.getByRole('button',{name:'給与を確定',exact:true}).click();await page.getByRole('button',{name:'確定して明細を保存',exact:true}).click();
 await expect(page.getByText('確定明細',{exact:true}).first()).toBeVisible();
 const after=await page.evaluate(()=>JSON.parse(localStorage.getItem('np-pos.demo.v1')));expect(after.payroll.records.find(r=>r.month===oldRecord.month)).toEqual(oldRecord);expect(after.payroll.records.find(r=>r.month===after.payrollCorrections[0].targetMonth).snapshot.net).toBe(2600);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});

test('advanced payroll sample shows frozen source actuals and next-month deduction on a smartphone',async({page,baseURL})=>{
 await page.route('**/*',route=>route.request().url().startsWith(baseURL+'/')?route.continue():route.abort());
 await page.setViewportSize({width:390,height:844});await page.goto('/#floor');
 await page.getByRole('button',{name:'メニューを開く',exact:true}).click();
 await page.getByRole('dialog',{name:'メニュー',exact:true}).getByRole('button',{name:'サンプル操作',exact:true}).click();await page.getByRole('button',{name:'実績・計算式連動の給与訂正を試す'}).click();
 await expect(page.locator('.payroll-total')).toContainText('¥2,150');
 await page.getByText('元月実績の訂正内訳',{exact:true}).click();
 await expect(page.getByText('キャストドリンク ／ 数量',{exact:true})).toBeVisible();
 await expect(page.getByText('1,500 → 0',{exact:true})).toBeVisible();
 const s=await page.evaluate(()=>JSON.parse(localStorage.getItem('np-pos.demo.v1')));const row=s.payrollCorrections[0],record=s.payroll.records.find(r=>r.month===row.sourceMonth&&r.status==='final');
 expect(record.snapshot.net).toBe(3850);expect(row.amount).toBe(-850);expect(row.afterActuals.personalSales).toBe(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});
