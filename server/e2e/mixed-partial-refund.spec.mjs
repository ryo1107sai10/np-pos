import {test,expect} from '@playwright/test';
import {apply,createDemo,quote,summary,previewPartialRefund} from '../../docs/engine.mjs';

for(const width of [1440,390]) test(`mixed-only quantity refund and exact allocation on ${width}px`,async({page,baseURL})=>{
  await page.route('**/*',route=>route.request().url().startsWith(baseURL+'/')?route.continue():route.abort());
  await page.setViewportSize({width,height:920});
  const now=Date.now();let state=apply(createDemo('closed',now),{type:'open',openingCash:20_000},now);
  state=apply(state,{type:'seat',tableIds:['a1'],guests:1,setId:'set60'},now);
  const ticketId=state.tickets[0].id;
  state=apply(state,{type:'order',ticketId,items:[{menuId:'castDrink',quantity:3,castIds:['cast2']}]},now);
  const lineId=state.tickets[0].lines.find(row=>row.menuId==='castDrink').id;
  const deposit=width===1440?2000:0;
  if(deposit)state=apply(state,{type:'deposit',ticketId,method:'cash',amount:deposit},now);
  const total=quote(state,ticketId).total,due=quote(state,ticketId).remaining,card=Math.floor((due-1000)/2);
  state=apply(state,{type:'settle',ticketId,payments:[{method:'cash',amount:1000},{method:'card',amount:card},{method:'qr',amount:due-1000-card}]},now);
  const p=previewPartialRefund(state,state.tickets[0],lineId,now,3),refundPayments={cash:1000,card:3000,qr:p.amount-4000};
  await page.addInitScript(snapshot=>{if(!localStorage.getItem('np-pos.demo.v1'))localStorage.setItem('np-pos.demo.v1',snapshot);},JSON.stringify(state));
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  const modal=page.locator('#dialog');
  if(width===390){
    await page.goto('/#refund-approvals');
    await page.getByRole('button',{name:'二者承認を有効にする',exact:true}).click();
    await modal.locator('[name=reason]').fill('二者承認の有効化');
    await modal.getByRole('button',{name:'有効化する',exact:true}).click();
  }
  await page.goto('/#reports');
  await page.locator(`[data-action=history-receipt][data-id="${ticketId}"]`).first().click();
  await modal.getByRole('button',{name:'部分返金',exact:true}).click();
  await modal.locator(`[data-action=partial-refund-line][data-id="${lineId}"]`).click();
  await modal.locator('[name=partialRefundQuantity]').selectOption('3');
  if(deposit){await expect(modal.getByText('元の前受金（返金前）')).toBeVisible();await expect(modal.locator('[name=partialRefundMethod] option[value=tenderRows]')).toHaveCount(1);}
  await expect(modal.locator('[name=partialRefundMethod] option')).toHaveCount(deposit?3:2);
  await modal.locator('[name=partialRefundMethod]').selectOption('mixed');
  await expect(modal.locator('[data-refund-allocation]')).toBeVisible();
  for(const [method,amount] of Object.entries(refundPayments))await modal.locator(`[name=partialRefund_${method}]`).fill(String(amount));
  await expect(modal.locator('[data-refund-allocation-status]')).toHaveText('返金額と内訳が一致しています。');
  await modal.locator('[name=reason]').fill('複数の決済手段で返金');
  const submit=modal.getByRole('button',{name:width===390?'承認依頼を作成':'部分返金を記録',exact:true});
  await modal.locator('[name=partialRefund_qr]').fill(String(refundPayments.qr-1));
  await submit.click();
  await expect(modal.locator('.form-error')).toBeVisible();
  await modal.locator('[name=partialRefund_qr]').fill(String(refundPayments.qr));
  await submit.click();
  if(width===390){
    await expect(page.getByRole('heading',{name:'返金・取消承認',exact:true})).toBeVisible();
    const pending=await page.evaluate(()=>JSON.parse(localStorage.getItem('np-pos.demo.v1')));
    expect(pending.partialRefunds?.length??0).toBe(0);expect(pending.refundApproval.entries[0].snapshot.refundPayments).toEqual(refundPayments);
    await page.getByRole('button',{name:'デモ管理者A/Bを切り替え'}).click();
    await page.getByRole('button',{name:'内容を審査して承認'}).click();
    await modal.locator('[name=reason]').fill('決済内訳照合');
    await modal.getByRole('button',{name:'承認する',exact:true}).click();
    await page.getByRole('button',{name:'承認済みの操作を記録'}).click();
    await modal.locator('[name=confirmExternal]').check();
    await modal.locator('[name=reason]').fill('実返金の照合');
    await modal.getByRole('button',{name:'記録を確定する',exact:true}).click();
    await expect(page.getByRole('heading',{name:/部分返金 ・ 記録済み/})).toBeVisible();
  }else{
    await expect(modal.getByText(/部分返金 3点（残り 0点）.*現金.*カード.*QR/)).toBeVisible();
    await modal.getByText('元決済・返金明細',{exact:true}).click();
    await expect(modal.getByText(/決済ID/)).toHaveCount(3);
  }
  const stored=await page.evaluate(()=>JSON.parse(localStorage.getItem('np-pos.demo.v1')));
  expect(stored.partialRefunds).toHaveLength(1);expect(stored.partialRefunds[0].refundPayments).toEqual(refundPayments);
  expect(stored.partialRefunds[0].paymentChange.reductions).toHaveLength(3);
  expect(summary(stored).sales).toBe(total-p.amount);expect(summary(stored).expectedCash).toBe(20_000+deposit);
  expect(stored.tickets[0].settlement.paid).toBe(total-p.amount-deposit);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
  expect(errors).toEqual([]);
});
