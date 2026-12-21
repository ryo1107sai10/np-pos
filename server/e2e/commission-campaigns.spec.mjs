import {test,expect} from '@playwright/test';
test('admin creates and cancels a dated commission campaign in the demo',async({page})=>{
 await page.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:8120/')?route.continue():route.abort());
 await page.goto('/#commission');
 await page.locator('[data-work-options=commission-other] > summary').click();
 await page.getByRole('button',{name:'期間別歩合',exact:true}).click();
 await page.getByRole('button',{name:'期間別歩合を登録',exact:true}).click();
 await page.locator('[name=campaignName]').fill('デモの期間別歩合');
 await page.locator('[name=campaignMenuId]').selectOption('castDrink');
 await page.locator('[name=campaignFixed]').fill('600');
 await page.getByRole('button',{name:'登録する',exact:true}).click();
 await expect(page.getByText('デモの期間別歩合',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'設定を取り消す',exact:true}).click();
 await page.locator('[name=campaignReason]').fill('デモ取消');
 await page.getByRole('button',{name:'取消を確定',exact:true}).click();
 await expect(page.getByText('取消理由：デモ取消',{exact:true})).toBeVisible();
});
