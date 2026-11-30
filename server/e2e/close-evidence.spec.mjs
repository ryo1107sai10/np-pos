import {test,expect} from '@playwright/test';import {apply,createDemo,quote,summary} from '../../docs/engine.mjs';
test('mobile daily report shows original close and exact corrected register totals for admin',async({page,baseURL})=>{
 await page.route('**/*',route=>route.request().url().startsWith(baseURL+'/')?route.continue():route.abort());
 const at=Date.now(),actor={id:'test-admin',label:'検証管理者',role:'admin'};let s=createDemo('closed',at),date=s.day.date;
 const run=(cmd,offset=1)=>{s=apply(s,cmd,at+offset,actor);};run({type:'open',date,openingCash:20000});run({type:'seat',tableIds:['a1'],guests:1,setId:'set60'},2);const ticketId=s.tickets[0].id;
 run({type:'settle',ticketId,payments:[{method:'cash',amount:quote(s,ticketId).remaining}]},3);run({type:'depart',ticketId},4);run({type:'close',actualCash:summary(s).expectedCash},5);
 run({type:'correctRegisterCount',date,actualCash:s.closedDays[0].actualCash-100,reason:'金種再集計'},6);
 await page.addInitScript(state=>{if(!localStorage.getItem('np-pos.demo.v1'))localStorage.setItem('np-pos.demo.v1',JSON.stringify(state));},s);await page.setViewportSize({width:390,height:844});await page.goto('/#reports');
 const panel=page.locator('.lr-panel').filter({has:page.getByRole('heading',{name:'閉店確定時の記録・締め後訂正'})});
 await expect(panel).toBeVisible();await expect(panel).toContainText('締め後の訂正履歴（1件）');await panel.getByText('レジ実残高訂正',{exact:true}).click();await expect(panel.getByText(/操作営業日.*金種再集計/)).toBeVisible();await expect(panel).toContainText('検証管理者');await expect(panel).not.toContainText('売掛');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});
