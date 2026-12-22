import {test,expect} from '@playwright/test';

const press=(scope,name)=>scope.getByRole('button',{name,exact:true}).click();
const stored=page=>page.evaluate(()=>JSON.parse(localStorage.getItem('np-pos.demo.v1')??localStorage.getItem('np-pos-preview.demo.v1')));
const queue=page=>page.getByRole('region',{name:'要対応',exact:true});
const detail=page=>page.getByRole('complementary',{name:'伝票詳細',exact:true});
const row=(page,name)=>queue(page).locator('.np-attention-row').filter({has:page.getByText(name,{exact:true})});
const seat=(page,name)=>page.locator('.floor-content [data-action=table]').filter({has:page.getByText(name,{exact:true})});

async function sample(page,baseURL,label='30卓の要対応ホールを試す'){
  const url=new URL('#floor',baseURL);
  await page.route('**/*',route=>new URL(route.request().url()).origin===url.origin?route.continue():route.abort());
  await page.goto(url.href);
  await press(page,'メニューを開く');
  await press(page.locator('#workspace-menu'),'サンプル操作');
  await press(page.locator('#dialog'),label);
  await expect(page.locator('#dialog')).not.toBeVisible();
}

for(const width of [320,390])test(`30-table floor opens the exact next action at ${width}px`,async({page,baseURL})=>{
  await page.setViewportSize({width,height:800});
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  await sample(page,baseURL);
  const state=await stored(page),modal=page.locator('#dialog');
  expect(state.tables).toHaveLength(30);
  await expect(page.locator('.floor-content [data-action=table]')).toHaveCount(30);
  await expect(queue(page).locator('[data-attention-count]')).toHaveText('7件');
  await expect(queue(page).locator('.np-attention-context strong')).toHaveText(['A-01・A-02','B-02','VIP-02','A-07','VIP-08','A-03','VIP-01']);
  await expect(row(page,'A-01・A-02')).toContainText('超過');
  expect((await row(page,'A-01・A-02').boundingBox()).y).toBeLessThan(300);
  await row(page,'A-01・A-02').click();
  await expect(modal.getByRole('heading',{name:'セットを延長',exact:true})).toBeVisible();
  await expect(modal.locator('.np-visit-header')).toContainText('A-01');
  await press(modal,'延長を確定');
  await expect(row(page,'A-01・A-02')).toHaveCount(0);
  await press(detail(page),'伝票詳細を閉じる');
  await expect(queue(page).getByRole('heading')).toBeFocused();

  await row(page,'VIP-02').click();
  await expect(modal.getByRole('heading',{name:'お会計',exact:true})).toBeVisible();
  await expect(modal.locator('.np-visit-header')).toContainText('VIP-02');
  await expect(modal).not.toContainText('売掛');
  await press(modal,'伝票に戻る');
  await expect(detail(page).getByRole('heading',{name:'VIP-02',exact:true})).toBeVisible();
  await press(detail(page),'伝票詳細を閉じる');
  await expect(row(page,'VIP-02')).toBeFocused();
  await row(page,'VIP-02').click();
  await press(modal,'会計を確定');
  await expect(row(page,'VIP-02')).toContainText('退店待ち');
  await press(detail(page),'伝票詳細を閉じる');
  await expect(row(page,'VIP-02')).toBeFocused();
  await row(page,'VIP-02').click();
  await expect(modal.getByRole('heading',{name:'退店を確定',exact:true})).toBeVisible();
  await expect(modal.locator('.np-visit-header')).toContainText('VIP-02');
  await press(modal,'退店・卓を解放');
  await expect(row(page,'VIP-02')).toHaveCount(0);
  await expect(seat(page,'VIP-02')).toContainText('空席');

  if(width===390){
    await seat(page,'A-05').click();
    await press(detail(page),'伝票のその他');
    await press(modal,'会計依頼を記録');
    await press(modal,'会計依頼を記録する');
    await expect(row(page,'A-05')).toContainText('会計依頼');
    await page.reload();
    await expect(row(page,'A-05')).toContainText('会計依頼');
    await seat(page,'A-05').click();
    await press(detail(page),'伝票のその他');
    await press(modal,'会計依頼を取り消す');
    await press(modal,'取消を確定');
    await expect(row(page,'A-05')).toHaveCount(0);
  }
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

for(const [width,height] of [[768,1024],[1180,820]])test(`30-table iPad layout keeps the map and receipt side by side at ${width}px`,async({browser,baseURL})=>{
  const context=await browser.newContext({viewport:{width,height},hasTouch:true,isMobile:true,deviceScaleFactor:2,serviceWorkers:'block'});
  try{
    const page=await context.newPage();
    await sample(page,baseURL);
    const floor=page.locator('.floor'),floorMain=page.locator('.np-floor-main');
    const mainMap=page.getByRole('region',{name:'メインの卓配置'});
    await expect(mainMap.locator('.layout-tile')).toHaveCount(10);
    await expect(detail(page).getByRole('heading',{name:'A-01',exact:true})).toBeVisible();
    const mapBox=await floor.boundingBox(),receiptBox=await detail(page).boundingBox();
    expect(receiptBox.x).toBeGreaterThanOrEqual(mapBox.x+mapBox.width);
    expect(Math.abs(receiptBox.y-(await floorMain.boundingBox()).y)).toBeLessThan(3);
    expect(mapBox.y).toBeGreaterThan(receiptBox.y);
    expect(Math.abs((await queue(page).boundingBox()).y-receiptBox.y)).toBeLessThan(3);
    expect(receiptBox.y+receiptBox.height).toBeLessThanOrEqual(height);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await row(page,'VIP-02').tap();
    await expect(page.locator('#dialog').locator('.np-visit-header')).toContainText('VIP-02');
    await press(page.locator('#dialog'),'ホールに戻る');
    await expect(page.getByRole('region',{name:'VIPの卓配置'})).toBeVisible();
    await expect(seat(page,'VIP-02')).toHaveAttribute('aria-pressed','true');
    await expect(detail(page).getByRole('heading',{name:'VIP-02',exact:true})).toBeVisible();
    await expect(detail(page).locator('.np-ticket-fixed')).toContainText('会計依頼');
    await expect(page.locator('.detail-shade')).not.toBeVisible();
  }finally{await context.close();}
});

test('the imminent automatic extension retains its one-tap pause and checkout controls',async({page,baseURL})=>{
  await page.setViewportSize({width:390,height:800});
  await sample(page,baseURL,'自動延長とカード会計を試す');
  const auto=row(page,'A-01').locator('..');
  await expect(auto).toContainText('自動延長の予告');
  await expect(auto.getByRole('button',{name:'会計へ進む',exact:true})).toBeVisible();
  await press(auto,'今回の来店だけ自動延長を止める');
  await expect(detail(page)).toContainText('この来店の自動延長は停止中');
  await expect(auto).not.toContainText('自動延長の予告');
});
