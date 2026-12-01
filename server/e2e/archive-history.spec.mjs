import {test,expect} from '@playwright/test';
import {apply,businessDate,createDemo,quote,summary} from '../../docs/engine.mjs';

function fixture(){
  const now=Date.now()-34*86_400_000;
  let state=createDemo('closed',now);
  for(let day=0;day<34;day++){
    let at=now+day*86_400_000;
    const step=action=>{state=apply(state,action,at);at+=10;};
    step({type:'open',date:businessDate(at),openingCash:20_000});
    if(day===33)step({type:'saveCustomer',customer:{name:'合成非表示顧客',memo:'合成非表示メモ'}});
    for(let i=0;i<(day===33?34:1);i++){
      const detailFixture=day===33&&i===0;
      step({type:'seat',tableIds:['a1'],guests:1,setId:'set60',...(detailFixture&&{customerId:state.customers.at(-1).id})});
      const ticketId=state.tickets.at(-1).id;
      if(detailFixture){
        step({type:'saveTicketNote',ticketId,note:'合成非表示メモ'});
        step({type:'deposit',ticketId,method:'cash',amount:1000});
        const amount=quote(state,ticketId).remaining;
        step({type:'settle',ticketId,payments:[{method:'cash',amount:1000},{method:'card',amount:1000},{method:'qr',amount:amount-2000}]});
      }else step({type:'settle',ticketId,payments:[{method:'cash',amount:quote(state,ticketId).remaining}]});
      step({type:'depart',ticketId});
    }
    step({type:'close',actualCash:summary(state).expectedCash});
    delete state.auditLog;
  }
  return state;
}

test('admin demo pages closed-day, ticket summaries and exact detail on mobile with date filtering',async({page,baseURL})=>{
  await page.route('**/*',route=>route.request().url().startsWith(`${baseURL}/`)?route.continue():route.abort());
  await page.setViewportSize({width:390,height:844});
  const state=fixture(),newest=state.closedDays[0].date;
  await page.addInitScript(snapshot=>{if(!localStorage.getItem('np-pos.demo.v1'))localStorage.setItem('np-pos.demo.v1',snapshot);},JSON.stringify(state));
  await page.goto('/#tickets');await page.getByRole('button',{name:'締め済み履歴を分割表示'}).click();
  const modal=page.locator('#dialog');
  await expect(modal).toContainText('締め済み営業日・伝票概要');
  await expect(modal.locator('tbody tr')).toHaveCount(30);
  const saved=await page.evaluate(()=>localStorage.getItem('np-pos.demo.v1'));
  await modal.getByRole('button',{name:'保存方式の事前確認'}).click();
  await expect(modal).toContainText('締め済み営業日 34日');await expect(modal).toContainText('端末内のデモデータの概算');
  expect(await page.evaluate(()=>localStorage.getItem('np-pos.demo.v1'))).toBe(saved);
  await modal.getByRole('button',{name:'次の30件'}).click();
  await expect(modal.locator('tbody tr')).toHaveCount(4);
  await modal.locator('[name=archiveStart]').fill(newest);await modal.locator('[name=archiveEnd]').fill(newest);
  await modal.getByRole('button',{name:'絞り込み・再取得'}).click();
  await expect(modal.locator('tbody tr')).toHaveCount(1);
  await modal.getByRole('button',{name:newest,exact:true}).click();
  await expect(modal).toContainText('確定売上');await expect(modal.locator('tbody tr')).toHaveCount(30);
  await modal.getByRole('button',{name:'会計・注文明細を確認'}).click();
  await expect(modal).toContainText('締め済み伝票の詳細');await expect(modal.locator('tbody tr')).toHaveCount(30);
  await modal.getByRole('button',{name:'明細を確認'}).first().click();
  await expect(modal).toContainText('スタンダード 60分');
  await modal.getByRole('button',{name:'支払内訳',exact:true}).click();
  for(const method of ['現金','カード','QR決済'])await expect(modal.locator('tbody')).toContainText(method);
  await modal.getByRole('button',{name:'前受金',exact:true}).click();await expect(modal.locator('tbody')).toContainText('現金');
  for(const privateText of ['合成非表示顧客','合成非表示メモ','売掛'])await expect(modal).not.toContainText(privateText);
  await modal.getByRole('button',{name:'詳細伝票一覧へ'}).click();await expect(modal.locator('tbody tr')).toHaveCount(30);
  await modal.getByRole('button',{name:'次の30件'}).click();await expect(modal.locator('tbody tr')).toHaveCount(4);
  await modal.getByRole('button',{name:'伝票概要へ'}).click();await expect(modal.locator('tbody tr')).toHaveCount(30);
  await modal.getByRole('button',{name:'次の30件'}).click();await expect(modal.locator('tbody tr')).toHaveCount(4);
  await modal.getByRole('button',{name:'営業日の一覧へ'}).click();await expect(modal.locator('tbody tr')).toHaveCount(1);
  await modal.locator('[name=archiveStart]').fill(state.closedDays.at(-1).date);await modal.locator('[name=archiveEnd]').fill(newest);
  await modal.getByRole('button',{name:'期間集計',exact:true}).click();
  const period=modal.getByRole('heading',{name:'締め済み期間集計',exact:true}).locator('..');
  await expect(period).toContainText('34営業日');await expect(period).toContainText('訂正後の締め済み集計');
  await expect(period).toContainText('QR決済受取');await period.getByText('日別の売上・受取・経費',{exact:true}).click();
  await expect(period.locator('details').first().locator('tbody tr')).toHaveCount(30);
  await period.getByRole('button',{name:'次の30日',exact:true}).click();await expect(period.locator('details').first().locator('tbody tr')).toHaveCount(4);
  await period.getByText('日別の売上・受取・経費',{exact:true}).click();
  await period.getByRole('button',{name:state.closedDays.at(-1).date,exact:true}).click();await expect(modal).toContainText('締め済み伝票の詳細');await expect(modal.locator('tbody tr')).toHaveCount(1);
  await modal.getByRole('button',{name:'期間集計へ戻る',exact:true}).click();await expect(period).toContainText('日別ページ 2 / 2');
  await expect(period).not.toContainText('売掛');
  expect(await modal.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBeTruthy();
});
