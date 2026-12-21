import {test,expect} from '@playwright/test';

test('mobile individual payment receipt prints an exact payer amount, paper width and its own reissue counter',async({page,baseURL})=>{
 await page.route('**/*',route=>route.request().url().startsWith(baseURL+'/')?route.continue():route.abort());
 await page.addInitScript(()=>{window.__printedReceipts=[];window.print=()=>{window.__printedReceipts.push(document.querySelector('#print-output')?.innerHTML);window.dispatchEvent(new Event('afterprint'));};});
 await page.setViewportSize({width:390,height:844});await page.goto('/#floor');
 await page.getByRole('button',{name:/A-03 空席/}).click();await page.locator('[name=guests]').fill('2');await page.getByRole('button',{name:'来店を確定',exact:true}).click();
 await page.getByRole('button',{name:'会計へ進む',exact:true}).click();await page.locator('#dialog .np-checkout-extra > summary').click();await page.getByRole('button',{name:'均等割を支払行に入力',exact:true}).click();
 const amount=Number(await page.locator('[name=individualShare]').first().inputValue());
 await page.getByRole('button',{name:'会計を確定',exact:true}).click();await expect(page.getByRole('dialog')).not.toBeVisible();
 const receipt=async(index)=>{await page.getByRole('button',{name:'会計内訳',exact:true}).click();await page.getByRole('button',{name:`お客様 ${index} の個別支払受領書`,exact:true}).click();};
 await receipt(1);await expect(page.getByRole('heading',{name:'個別支払受領書を印刷',exact:true})).toBeVisible();
 const paper=page.locator('#print-preview .np-print-paper');await expect(paper).toHaveAttribute('data-paper-width','58');
 await page.locator('[name=printWidth]').selectOption('80');await expect(paper).toHaveAttribute('data-paper-width','80');
 await page.locator('[name=printRecipient]').fill('デモ 個別名');await page.locator('[name=printPurpose]').fill('個別受領分');
 await expect(paper.locator('.np-print-amount')).toHaveText(`個別受領額¥${amount.toLocaleString('ja-JP')}`);
 await expect(paper.getByText('再発行',{exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'印刷する',exact:true}).click();await expect(page.getByRole('dialog')).not.toBeVisible();
 await expect.poll(()=>page.evaluate(()=>window.__printedReceipts.length)).toBe(1);
 const first=await page.evaluate(()=>window.__printedReceipts[0]);expect(first).toContain('data-paper-width="80"');expect(first).toContain('デモ 個別名');expect(first).not.toContain('再発行');
 await receipt(1);await expect(paper.getByText('再発行',{exact:true})).toBeVisible();await expect(page.locator('[name=printRecipient]')).toHaveValue('デモ 個別名');
 await page.getByRole('button',{name:'印刷する',exact:true}).click();await expect(page.getByRole('dialog')).not.toBeVisible();await expect.poll(()=>page.evaluate(()=>window.__printedReceipts.length)).toBe(2);
 await receipt(2);await expect(paper.getByText('再発行',{exact:true})).toHaveCount(0);await expect(page.locator('[name=printRecipient]')).toHaveValue('');
 await page.locator('[name=printRecipient]').fill('別のお客様');await page.getByRole('button',{name:'印刷する',exact:true}).click();await expect(page.getByRole('dialog')).not.toBeVisible();
 const records=await page.evaluate(()=>JSON.parse(localStorage.getItem('np-pos.demo.v1')).printDocuments.filter(row=>row.kind==='individualReceipt'));
 expect(records.map(row=>[row.individual.personIndex,row.number])).toEqual([[0,1],[0,2],[1,1]]);expect(records[0].individual.amount).toBe(amount);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});
