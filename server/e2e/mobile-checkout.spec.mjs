import {test,expect} from '@playwright/test';
import {apply,createDemo,getSettlementPaymentFees,quote} from '../../docs/engine.mjs';

test('mobile checkout puts amount and method first, reconciles cash and restricts advanced actions',async({page,baseURL})=>{
  await page.route('**/*',route=>route.request().url().startsWith(baseURL+'/')?route.continue():route.abort());
  await page.setViewportSize({width:320,height:780});
  const now=Date.now();
  let state=apply(createDemo('closed',now),{type:'open',openingCash:20000},now);
  for(const tableId of ['a1','a2','a3']){
    state=apply(state,{type:'seat',tableIds:[tableId],guests:2,setId:'set60'},now);
  }
  const [cash,card,qr]=state.tickets;
  state=apply(state,{type:'deposit',ticketId:cash.id,method:'cash',amount:3000},now);
  state=apply(state,{type:'saveCardFeeSettings',settings:{enabled:true,rateBps:750}},now);
  const due=quote(state,cash.id).remaining,cardDue=quote(state,card.id).remaining;
  const cardFee=getSettlementPaymentFees(state,[{method:'card',amount:cardDue}]).total;
  await page.addInitScript(data=>{if(!localStorage.getItem('np-pos.demo.v1'))localStorage.setItem('np-pos.demo.v1',data);},JSON.stringify(state));
  await page.goto('/#floor');
  const modal=page.locator('#dialog');
  const press=(scope,name)=>scope.getByRole('button',{name,exact:true}).click();
  const open=async(id)=>{
    await page.locator(`[data-action=table][data-id=${id}]`).click();
    await press(page,'会計へ進む');
  };
  const closeDetail=()=>press(page,'伝票詳細を閉じる');
  const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('np-pos.demo.v1')));
  const total=modal.locator('[data-checkout-total]'),format=n=>'¥'+n.toLocaleString('ja-JP');
  const methods=modal.getByRole('group',{name:'支払方法',exact:true});
  const other=modal.locator('.np-checkout-extra');
  const confirm=()=>press(modal,'会計を確定');

  await open('a1');
  const methodsBox=await methods.boundingBox(),totalBox=await total.boundingBox();
  expect(totalBox.y).toBeLessThan(methodsBox.y);
  await expect(total).toHaveText(format(due));
  await expect(modal.getByText('前受金 ¥3,000 充当済み')).toBeVisible();
  await expect(methods.getByRole('button')).toHaveCount(3);
  for(const method of ['現金','カード','QR決済'])await expect(methods.getByRole('button',{name:method,exact:true})).toBeVisible();
  await expect(other.getByRole('button',{name:'値引き',exact:true})).toHaveCount(0);
  await expect(modal).not.toContainText('売掛');
  const change=modal.locator('#cash-tender-change'),received=modal.locator('[name=cashReceived]');
  await received.fill(String(due-100));
  await expect(change).toHaveText(/現金の不足額.*¥100/);
  await expect(modal.getByRole('button',{name:'会計を確定',exact:true})).toBeDisabled();
  await press(modal,'ちょうど');
  await expect(received).toHaveValue(String(due));
  await received.fill(String(due+1000));
  await expect(change).toHaveText(/お釣り.*¥1,000/);
  await confirm();
  await expect(modal).not.toBeVisible();
  expect((await saved()).tickets.find(row=>row.id===cash.id).cashTender).toEqual({received:due+1000,change:1000});
  await closeDetail();

  await open('a2');
  await press(methods,'カード');
  await expect(total).toHaveText(format(cardDue+cardFee));
  await expect(received).not.toBeVisible();
  await expect(modal.locator('[data-card-charge]')).toHaveText(format(cardDue+cardFee));
  await confirm();
  await expect(modal).not.toBeVisible();
  expect((await saved()).tickets.find(row=>row.id===card.id).payments[0]).toMatchObject({method:'card',amount:cardDue+cardFee,cardFee});
  await closeDetail();

  await open('a3');
  await other.locator('summary').click();
  await expect(other.getByRole('button',{name:'伝票分割',exact:true})).toBeVisible();
  await expect(other.getByRole('button',{name:'均等割を支払行に入力',exact:true})).toBeVisible();
  await press(other,'値引き');
  await modal.locator('[name=discountValue]').fill('400');
  await modal.locator('[name=reasonCode]').selectOption('service');
  await modal.locator('[name=reason]').fill('モバイル会計のテスト');
  await press(modal,'値引きを確定');
  await expect(modal.getByRole('heading',{name:'お会計',exact:true})).toBeVisible();
  const qrDue=quote(await saved(),qr.id).remaining;
  expect(qrDue).toBeLessThan(quote(state,qr.id).remaining);
  await expect(total).toHaveText(format(qrDue));
  await press(modal,'閉じる');
  await closeDetail();

  await press(page,'メニューを開く');
  await press(page.locator('#workspace-menu'),'サンプル操作');
  await press(modal,'スタッフで試す');
  await open('a3');
  await other.locator('summary').click();
  for(const name of ['値引き','伝票分割','同卓先行会計','個別負担額を設定']){
    await expect(other.getByRole('button',{name,exact:true})).toHaveCount(0);
  }
  await press(methods,'QR決済');
  await expect(total).toHaveText(format(qrDue));
  await expect(modal).not.toContainText('売掛');
  await confirm();
  await expect(modal).not.toBeVisible();
  expect((await saved()).tickets.find(row=>row.id===qr.id).payments[0]).toMatchObject({method:'qr',amount:qrDue});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
