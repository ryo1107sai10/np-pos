import {test,expect} from '@playwright/test';
import {apply,createDemo,quote,summary,getSettlementPaymentFees,previewPartialRefund} from '../../docs/engine.mjs';
import {openTerminalPlan,currentAttempt} from '../../docs/terminal-payments.mjs';

for(const width of [1440,390])test(`surcharge refund selects exact original card transactions and shows gross, fee and reference on ${width}px`,async({page,baseURL})=>{
  await page.route('**/*',route=>route.request().url().startsWith(baseURL+'/')?route.continue():route.abort());
  await page.setViewportSize({width,height:920});
  const now=Date.now();let state=apply(createDemo('closed',now),{type:'open',openingCash:20_000},now);
  const step=action=>{state=apply(state,action,now);};
  step({type:'saveCardFeeSettings',settings:{enabled:true,rateBps:775,brands:[{id:'visa',name:'Visa',method:'card',rateBps:775}]}});
  step({type:'saveTerminalPaymentControl',enabled:true,reason:'端末照合'});
  step({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});
  const ticketId=state.tickets[0].id;
  step({type:'order',ticketId,items:[{menuId:'castDrink',quantity:3,castIds:['cast2']}]});
  const lineId=state.tickets[0].lines.find(row=>row.menuId==='castDrink').id,due=quote(state,ticketId).remaining;
  const payments=[{method:'card',brandId:'visa',amount:3001},{method:'card',brandId:'visa',amount:3002},{method:'cash',amount:due-6003}];
  const fee=getSettlementPaymentFees(state,payments).total;
  step({type:'beginTerminalPlan',ticketId,payments,expectedDue:due,expectedCardFee:fee});
  const terminalPlanId=openTerminalPlan(state,ticketId).id;
  for(const index of [0,1]){
    step({type:'beginTerminalAttempt',planId:terminalPlanId,rowIndex:index});
    step({type:'resolveTerminalAttempt',planId:terminalPlanId,attemptId:currentAttempt(openTerminalPlan(state,ticketId),index).id,reference:'TEST-TX-'+index,result:'confirmed',reason:'端末明細を確認'});
  }
  step({type:'settle',ticketId,payments,terminalPlanId,expectedCardFee:fee});
  const ticket=state.tickets[0],preview=previewPartialRefund(state,ticket,lineId,now,1),refundRows=[{paymentId:ticket.payments[0].id,baseAmount:1000},{paymentId:ticket.payments[1].id,baseAmount:preview.amount-1000}],planned=preview.makeRowResult(refundRows);
  await page.addInitScript(snapshot=>{if(!localStorage.getItem('np-pos.demo.v1'))localStorage.setItem('np-pos.demo.v1',snapshot);},JSON.stringify(state));
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  const modal=page.locator('#dialog');
  if(width===390){
    await page.goto('/#refund-approvals');
    await page.getByRole('button',{name:'二者承認を有効にする',exact:true}).click();
    await modal.locator('[name=reason]').fill('二者承認');
    await modal.getByRole('button',{name:'有効化する',exact:true}).click();
  }
  await page.goto('/#reports');
  await page.locator(`[data-action=history-receipt][data-id="${ticketId}"]`).first().click();
  await modal.getByRole('button',{name:'部分返金',exact:true}).click();
  await modal.locator(`[data-action=partial-refund-line][data-id="${lineId}"]`).click();
  await modal.locator('[name=partialRefundMethod]').selectOption('rows');
  await expect(modal.locator('[data-refund-row-allocation]')).toBeVisible();
  await expect(modal.locator('[data-refund-row-allocation]').getByText(/TEST-TX-0/)).toBeVisible();
  await expect(modal.locator('[data-refund-row-allocation]').getByText(/TEST-TX-1/)).toBeVisible();
  for(const row of refundRows)await modal.locator(`[data-refund-payment-id="${row.paymentId}"]`).fill(String(row.baseAmount));
  await expect(modal.locator('[data-refund-row-status]')).toHaveText('元決済明細・返金額・加算額が一致しています。');
  const compact=locator=>locator.innerText().then(value=>Number(value.replace(/[^0-9]/g,'')));
  expect(await compact(modal.locator('[data-refund-row-fee]'))).toBe(planned.feeAmount);
  expect(await compact(modal.locator('[data-refund-row-gross]'))).toBe(planned.amount);
  expect(await compact(modal.locator('[data-refund-row-total]'))).toBe(planned.totals.total);
  await expect(modal.locator('[name=partialRefundFeePolicy]')).not.toBeChecked();
  await modal.locator('[name=partialRefundFeePolicy]').check();
  await modal.locator('[name=reason]').fill('元のカード2取引の加算を含めて返金');
  await modal.getByRole('button',{name:width===390?'承認依頼を作成':'部分返金を記録',exact:true}).click();
  if(width===390){
    await expect(page.getByRole('heading',{name:'返金・取消承認',exact:true})).toBeVisible();
    const pending=await page.evaluate(()=>JSON.parse(localStorage.getItem('np-pos.demo.v1')));
    expect(pending.partialRefunds?.length??0).toBe(0);
    expect(pending.refundApproval.entries[0].snapshot.additional.paymentAllocation.feeAmount).toBe(planned.feeAmount);
    await page.getByRole('button',{name:'デモ管理者A/Bを切り替え'}).click();
    await page.getByRole('button',{name:'内容を審査して承認'}).click();
    await expect(modal.getByText(/元本.*加算.*TEST-TX-0/)).toBeVisible();
    await modal.locator('[name=reason]').fill('明細別の計算を確認');
    await modal.getByRole('button',{name:'承認する',exact:true}).click();
    await page.getByRole('button',{name:'承認済みの操作を記録'}).click();
    await modal.locator('[name=confirmExternal]').check();await modal.locator('[name=reason]').fill('返金記録と照合');
    await modal.getByRole('button',{name:'記録を確定する',exact:true}).click();
    await expect(page.getByRole('heading',{name:/部分返金 ・ 記録済み/})).toBeVisible();
  }else{
    await expect(modal.getByText(/部分返金 1点（残り 2点）/)).toBeVisible();
    await modal.getByText('元決済・返金明細',{exact:true}).click();
    await expect(modal.getByText(/返金.*元本.*加算.*TEST-TX-0/)).toBeVisible();
  }
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('np-pos.demo.v1')));
  expect(saved.partialRefunds).toHaveLength(1);expect(saved.partialRefunds[0].paymentChange.allocation.feeAmount).toBe(planned.feeAmount);
  expect(saved.partialRefunds[0].paymentChange.terminalEvidence.map(row=>row.reference)).toEqual(['TEST-TX-0','TEST-TX-1']);
  expect(summary(saved).sales).toBe(ticket.settlement.total-planned.amount);
  expect(saved.tickets[0].settlement.cardFee).toBe(ticket.settlement.cardFee-planned.feeAmount);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
  expect(errors).toEqual([]);
});
