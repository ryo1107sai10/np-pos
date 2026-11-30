import {test,expect} from '@playwright/test';
import {apply,businessDate,createDemo,quote,summary} from '../../docs/engine.mjs';

function fixture(){
  const now=Date.now()-34*86_400_000;
  let state=createDemo('closed',now);
  for(let day=0;day<34;day++){
    let at=now+day*86_400_000;
    const step=action=>{state=apply(state,action,at);at+=10;};
    step({type:'open',date:businessDate(at),openingCash:20_000});
    for(let i=0;i<(day===33?34:1);i++){
      step({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});
      const ticketId=state.tickets.at(-1).id;
      step({type:'settle',ticketId,payments:[{method:'cash',amount:quote(state,ticketId).remaining}]});
      step({type:'depart',ticketId});
    }
    step({type:'close',actualCash:summary(state).expectedCash});
    delete state.auditLog;
  }
  return state;
}

test('admin demo pages closed-day and ticket summaries on mobile with date filtering',async({page})=>{
  await page.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:8120/')?route.continue():route.abort());
  await page.setViewportSize({width:390,height:844});
  const state=fixture(),newest=state.closedDays[0].date;
  await page.addInitScript(snapshot=>{if(!localStorage.getItem('np-pos.demo.v1'))localStorage.setItem('np-pos.demo.v1',snapshot);},JSON.stringify(state));
  await page.goto('/#tickets');await page.getByRole('button',{name:'締め済み履歴を分割表示'}).click();
  const modal=page.locator('#dialog');
  await expect(modal).toContainText('締め済み営業日・伝票概要');
  await expect(modal.locator('tbody tr')).toHaveCount(30);
  await modal.getByRole('button',{name:'次の30件'}).click();
  await expect(modal.locator('tbody tr')).toHaveCount(4);
  await modal.locator('[name=archiveStart]').fill(newest);await modal.locator('[name=archiveEnd]').fill(newest);
  await modal.getByRole('button',{name:'絞り込み・再取得'}).click();
  await expect(modal.locator('tbody tr')).toHaveCount(1);
  await modal.getByRole('button',{name:newest,exact:true}).click();
  await expect(modal).toContainText('確定売上');await expect(modal.locator('tbody tr')).toHaveCount(30);
  await modal.getByRole('button',{name:'次の30件'}).click();await expect(modal.locator('tbody tr')).toHaveCount(4);
  await modal.getByRole('button',{name:'営業日の一覧へ'}).click();await expect(modal.locator('tbody tr')).toHaveCount(1);
  expect(await modal.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBeTruthy();
});
