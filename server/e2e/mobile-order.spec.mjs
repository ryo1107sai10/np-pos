import {test,expect} from '@playwright/test';

test('mobile order previews staged and current items from the footer and gates adjustments to confirmed lines',async({page,baseURL})=>{
  await page.route('**/*',route=>route.request().url().startsWith(baseURL+'/')?route.continue():route.abort());
  await page.setViewportSize({width:320,height:780});
  await page.goto('/#floor');
  const modal=page.locator('#dialog');
  const press=(scope,name)=>scope.getByRole('button',{name,exact:true}).click();
  const catalog=modal.locator('#order-products');
  const item=id=>catalog.locator(`button.product[data-id=${id}]`);
  const review=modal.getByRole('region',{name:'注文内容',exact:true});
  const other=modal.locator('.np-order-other');
  const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('np-pos.demo.v1')));
  const ticket=async()=>(await saved()).tickets.find(row=>row.tableIds.includes('a1')&&row.status==='open');
  const open=()=>press(page,'注文');

  await page.getByRole('button',{name:/A-01 利用中/}).click();
  await open();
  const original=await ticket();
  await expect(modal.getByRole('button',{name:'よく使う',exact:true})).toHaveAttribute('aria-pressed','true');
  await expect(item('highball')).toBeVisible();
  await expect(item('beer')).toHaveCount(0);
  await expect(modal.getByRole('button',{name:'注文を確定'})).toBeDisabled();
  const search=modal.getByRole('searchbox',{name:'商品名で検索'});
  await search.fill('ﾋﾞｰﾙ');
  await expect(item('beer')).toBeVisible();
  await expect(modal.getByRole('button',{name:'すべて',exact:true})).toHaveAttribute('aria-pressed','true');
  await press(modal,'フード');
  await expect(search).toHaveValue('ﾋﾞｰﾙ');
  await expect(item('beer')).toHaveCount(0);
  await search.clear();
  await expect(item('nuts')).toBeVisible();
  await press(modal,'よく使う');
  await item('castDrink').click();

  await press(modal,'数量を1増やす');
  await press(modal,'数量を1増やす');
  await expect(modal.locator('[name=quantity]')).toHaveValue('3');
  await modal.locator('[name=castIds][value=cast2]').check();
  await press(modal,'注文内容');
  await expect(review).toContainText('キャストドリンク ×3');
  const cast=(await saved()).cast.find(row=>row.id==='cast2');
  await expect(review).toContainText(cast.name);
  await press(review,'入力内容を編集');
  await press(modal,'数量を1減らす');
  await press(modal,'注文リストに追加');

  await item('highball').click();
  await press(modal,'注文内容');
  await expect(review).toContainText('キャストドリンク ×2');
  await expect(review).toContainText('ハイボール ×1');
  await expect(modal.locator('[data-order-summary]')).toContainText('3点');
  expect((await ticket()).lines).toHaveLength(original.lines.length);
  const atBottom=await modal.getByRole('button',{name:'注文を確定',exact:true}).boundingBox();
  expect(atBottom.y+atBottom.height).toBeLessThan(780);
  await press(modal,'注文を確定');
  await expect(modal).not.toBeVisible();

  const placed=(await ticket()).lines.slice(original.lines.length);
  expect(placed.map(({menuId,quantity,castIds})=>({menuId,quantity,castIds}))).toEqual([
    {menuId:'castDrink',quantity:2,castIds:['cast2']},
    {menuId:'highball',quantity:1,castIds:[]},
  ]);
  const stockAfter=(await saved()).stock.find(row=>row.id==='whisky').quantity;
  await open();
  await other.locator('summary').click();
  await other.getByLabel('確定済みの注文明細').selectOption(placed[1].id);
  await press(other,'明細を訂正');
  await modal.locator('[name=quantity]').fill('2');
  await modal.locator('[name=reason]').fill('注文内容の確認');
  await press(modal,'注文の訂正を保存');
  await expect(modal).not.toBeVisible();
  expect((await ticket()).lines.find(row=>row.id===placed[1].id).quantity).toBe(2);

  await open();
  await other.locator('summary').click();
  await other.getByLabel('確定済みの注文明細').selectOption(placed[1].id);
  await press(other,'明細を取り消す');
  await modal.locator('[name=reason]').fill('お客様からの取消依頼');
  await press(modal,'注文を取り消す');
  await expect(modal).not.toBeVisible();
  expect((await ticket()).lines.find(row=>row.id===placed[1].id).cancelledAt).toBeGreaterThan(0);
  expect((await saved()).stock.find(row=>row.id==='whisky').quantity).toBeGreaterThan(stockAfter);

  await press(page,'伝票詳細を閉じる');
  await press(page,'メニューを開く');
  await press(page.locator('#workspace-menu'),'サンプル操作');
  await press(modal,'スタッフで試す');
  await page.getByRole('button',{name:/A-01 利用中/}).click();
  await open();
  await expect(modal.getByLabel('注文のその他',{exact:true})).toHaveCount(0);
  await expect(item('castDrink')).toBeVisible();
});
