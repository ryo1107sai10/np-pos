import {test,expect} from '@playwright/test';
import {fileURLToPath} from 'node:url';

test('demo menu photo is resized and persists; sold-out products stay visible but disabled until reopened',async({page})=>{
 await page.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:8120/')?route.continue():route.abort());
 await page.goto('/#floor');
 await expect(page.getByRole('heading',{name:'ホール',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'ホールのその他',exact:true}).click();await page.getByRole('button',{name:'店舗設定',exact:true}).click();
 await page.locator('.store-editor-row[data-id=nuts]').click();
 await page.locator('[data-menu-image-file]').setInputFiles(fileURLToPath(new URL('../../docs/np-pos-192.png',import.meta.url)));
 await expect(page.locator('[data-menu-image-status]')).toContainText('写真を読み込みました');
 await page.getByRole('button',{name:'店舗設定を保存',exact:true}).click();
 await expect(page.getByRole('dialog')).not.toBeVisible();
 await page.getByRole('button',{name:'ホールのその他',exact:true}).click();await page.getByRole('button',{name:'本日の売切設定',exact:true}).click();
 await page.getByRole('listitem').filter({hasText:'ミックスナッツ'}).getByRole('button',{name:'本日売切にする'}).click();
 await page.locator('[name=reason]').fill('在庫確認テスト');await page.getByRole('button',{name:'本日売切を確定',exact:true}).click();
 await expect(page.getByRole('dialog')).not.toBeVisible();
 await page.getByRole('button',{name:/A-01 利用中/}).click();await page.getByRole('button',{name:'注文',exact:true}).click();
 const product=page.locator('button.product[data-id=nuts]');await expect(product).toBeDisabled();await expect(product).toContainText('本日売切');
 await expect(product.locator('img')).toBeVisible();
 await expect.poll(()=>product.locator('img').evaluate(img=>img.complete&&img.naturalWidth>0)).toBe(true);
 await page.getByRole('button',{name:'閉じる',exact:true}).click();
 await page.getByRole('button',{name:'ホールのその他',exact:true}).click();await page.getByRole('button',{name:'本日の売切設定',exact:true}).click();
 await page.getByRole('listitem').filter({hasText:'ミックスナッツ'}).getByRole('button',{name:'販売を再開'}).click();
 await page.locator('[name=reason]').fill('在庫補充テスト');await page.getByRole('button',{name:'販売を再開',exact:true}).click();
 await expect(page.getByRole('dialog')).not.toBeVisible();await page.reload();
 await page.getByRole('button',{name:/A-01 利用中/}).click();await page.getByRole('button',{name:'注文',exact:true}).click();
 await expect(page.locator('button.product[data-id=nuts]')).toBeEnabled();await expect(page.locator('button.product[data-id=nuts] img')).toBeVisible();
});
