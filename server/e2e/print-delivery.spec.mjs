import {test,expect} from '@playwright/test';
for(const width of [1440,390])test(`print delivery records actual operator confirmation and independent reissue on ${width}px`,async({page,baseURL})=>{
 await page.route('**/*',r=>r.request().url().startsWith(baseURL+'/')?r.continue():r.abort());
 await page.addInitScript(()=>{window.__printCount=0;window.print=()=>{window.__printCount++;window.dispatchEvent(new Event('afterprint'));};});
 await page.setViewportSize({width,height:844});await page.goto('/#floor');
 await page.getByRole('button',{name:/A-03 空席/}).click();await page.locator('[name=guests]').fill('2');await page.getByRole('button',{name:'来店を確定',exact:true}).click();await page.getByRole('button',{name:'会計へ進む',exact:true}).click();await page.getByRole('button',{name:'会計を確定',exact:true}).click();await expect(page.getByRole('dialog')).not.toBeVisible();
 const print=async()=>{await page.getByRole('button',{name:'会計内訳',exact:true}).click();await page.getByRole('button',{name:'レシートを印刷',exact:true}).click();};
 await print();await page.getByRole('button',{name:'印刷する',exact:true}).click();await expect(page.getByRole('dialog')).not.toBeVisible();await expect.poll(()=>page.evaluate(()=>window.__printCount)).toBe(1);
 const openHistory=async()=>{
  const detailMore=page.getByRole('button',{name:'伝票のその他',exact:true});
  if(await detailMore.isVisible()){await detailMore.click();await page.getByRole('button',{name:'印刷状況',exact:true}).click();}
  else {await page.getByRole('button',{name:'ホールのその他',exact:true}).click();await page.getByRole('button',{name:'印刷結果管理',exact:true}).click();}
 };
 await openHistory();await expect(page.locator('#dialog')).toContainText('結果未確認');
 await page.getByRole('button',{name:'印刷結果を記録',exact:true}).click();await page.locator('[name=printResultStatus]').selectOption('unknown');await page.locator('[name=printResultReason]').fill('印刷画面を閉じたため不明');await page.getByRole('button',{name:'結果を記録',exact:true}).click();await expect(page.getByRole('heading',{name:'印刷結果管理'})).toBeVisible();await expect(page.locator('#dialog')).toContainText('出力不明');
 await page.getByRole('button',{name:'印刷結果を記録',exact:true}).click();await page.locator('[name=printResultStatus]').selectOption('failed');await page.locator('[name=printResultReason]').fill('紙切れを確認');await page.getByRole('button',{name:'結果を記録',exact:true}).click();await expect(page.locator('#dialog')).toContainText('未印刷を確認');await page.getByRole('button',{name:'閉じる',exact:true}).click();
 await print();await expect(page.locator('#print-preview')).toContainText('再発行');await page.locator('[name=printWidth]').selectOption('80');await page.getByRole('button',{name:'印刷する',exact:true}).click();await expect(page.getByRole('dialog')).not.toBeVisible();await expect.poll(()=>page.evaluate(()=>window.__printCount)).toBe(2);
 await openHistory();await page.locator('[name=printHistoryStatus]').selectOption('pending');await page.getByRole('button',{name:'絞り込み',exact:true}).click();await expect(page.locator('#dialog')).toContainText('再発行 1 回目');await expect(page.locator('#dialog')).toContainText('80mm');await page.getByRole('button',{name:'印刷結果を記録',exact:true}).click();await page.locator('[name=printResultStatus]').selectOption('confirmed');await page.locator('[name=printResultReason]').fill('デモ用紙確認');await page.getByRole('button',{name:'結果を記録',exact:true}).click();await expect(page.getByRole('heading',{name:'印刷結果管理'})).toBeVisible();await page.getByRole('button',{name:'閉じる',exact:true}).click();await page.reload();await openHistory();await expect(page.locator('#dialog')).toContainText('印刷済みを確認');await expect(page.locator('#dialog')).toContainText('未印刷を確認');
 const rows=await page.evaluate(()=>JSON.parse(localStorage.getItem('np-pos.demo.v1')).printDocuments);expect(rows.map(row=>row.delivery.events.map(e=>e.status))).toEqual([['unknown','failed'],['confirmed']]);expect(await page.locator('#dialog').evaluate(el=>el.scrollWidth<=el.clientWidth)).toBeTruthy();
});
