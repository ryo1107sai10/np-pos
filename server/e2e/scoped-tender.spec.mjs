import {test,expect} from '@playwright/test';
import {apply,businessDate,createDemo,quote,summary} from '../../docs/engine.mjs';
import {demoClosedPeriod} from '../../docs/closed-period.mjs';
import {demoClosedLedgerPage} from '../../docs/archive-history-ui.mjs';
import {liveScopeCommands} from '../../docs/live-scope.mjs';
const uid='scope-tender-admin',storeId='scope-tender-store',actor={id:uid,label:'合成管理者',role:'admin'};
function fixture(){
 const at=Date.now()-86400000,date=businessDate(at);let current=apply(createDemo('closed',at),{type:'open',date,openingCash:20000},at,actor);
 current=apply(current,{type:'seat',tableIds:['a1'],guests:1,setId:'set60'},at+1,actor);const ticketId=current.tickets[0].id;
 current=apply(current,{type:'deposit',ticketId,method:'cash',amount:1000},at+2,actor);
 current=apply(current,{type:'settle',ticketId,payments:[{method:'cash',amount:quote(current,ticketId).remaining}]},at+3,actor);
 current=apply(current,{type:'depart',ticketId},at+4,actor);current=apply(current,{type:'close',actualCash:summary(current).expectedCash},at+5,actor);
 return current;
}
async function selectTender(modal,date){
 await modal.getByRole('button',{name:date,exact:true}).click();await modal.getByRole('button',{name:'明細を確認'}).click();
 await modal.getByRole('button',{name:'支払内訳',exact:true}).click();
 const options=modal.locator('.receipt-options > summary');
 if (await options.isVisible()) await options.click();
 await expect(modal.getByRole('button',{name:'支払方法を訂正',exact:true})).toBeVisible();
 await modal.getByRole('button',{name:'支払方法を訂正',exact:true}).click();
 await expect(modal.getByRole('heading',{name:'締め済み伝票の支払方法を訂正'})).toBeVisible();
}
async function correct(modal,amount){
 await modal.locator('[name=correction-cash]').fill('0');await modal.locator('[name=correction-card]').fill(String(amount));await modal.locator('[name=reason]').fill('締め後の決済方法誤記');
 await modal.getByRole('button',{name:'支払方法の訂正を保存'}).click();await expect(modal).not.toBeVisible();
}
test('mobile demo historical tender correction retains receipt and updates original date',async({page,baseURL})=>{
 const seed=fixture(),day=seed.closedDays[0],amount=day.ticketSnapshots[0].payments[0].amount;
 await page.route('**/*',route=>route.request().url().startsWith(baseURL+'/')?route.continue():route.abort());
 await page.setViewportSize({width:390,height:844});await page.addInitScript(s=>{if(!localStorage.getItem('np-pos.demo.v1'))localStorage.setItem('np-pos.demo.v1',s);},JSON.stringify(seed));
 await page.goto('/#tickets');await page.getByRole('button',{name:'締め済み履歴を分割表示'}).click();
 const modal=page.locator('#dialog');await modal.locator('[name=archiveStart]').fill(day.date);await modal.locator('[name=archiveEnd]').fill(day.date);await modal.getByRole('button',{name:'期間集計',exact:true}).click();await modal.getByText('日別の売上・受取・経費',{exact:true}).click();
 await selectTender(modal,day.date);await correct(modal,amount);
 const stored=await page.evaluate(()=>JSON.parse(localStorage.getItem('np-pos.demo.v1'))),after=stored.closedDays[0];
 expect(after.expectedCash).toBe(day.expectedCash-amount);expect(after.actualCash).toBe(day.actualCash);expect(after.ticketSnapshots[0].settlement).toEqual(day.ticketSnapshots[0].settlement);
 expect(after.ticketSnapshots[0].payments[0].method).toBe('card');expect(after.closeEvidence.adjustments.at(-1).reason).toBe('締め後の決済方法誤記');
});
test('mock large-store archive tender form submits exact history revision and explicit target',async({page,baseURL})=>{
 let current=fixture(),revision=30,historyRevision=25;
 const day=current.closedDays[0],date=day.date,ticket=day.ticketSnapshots[0],amount=ticket.payments[0].amount,commands=[];
 const response=()=>({role:'admin',revision,historyRevision,state:{...current,closedDays:[],floorMonthSales:null},liveScope:{commands:[...liveScopeCommands],closedDates:[date],openingCashHints:[{date,actualCash:day.actualCash}]}});
 await page.addInitScript(({uid,storeId})=>localStorage.setItem('np-pos.cloud-workspace.v1',JSON.stringify({uid,id:storeId})),{uid,storeId});
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url()),json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(u.hostname==='www.gstatic.com'&&u.pathname.endsWith('firebase-app.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:'export const getApps=()=>[];export const initializeApp=()=>({});'});
  if(u.hostname==='www.gstatic.com'&&u.pathname.endsWith('firebase-auth.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:`const user={uid:${JSON.stringify(uid)},email:'test@example.test',emailVerified:true,getIdToken:async()=> 'test-only'};const auth={currentUser:user};export const getAuth=()=>auth;export const onAuthStateChanged=(a,fn)=>{queueMicrotask(()=>fn(user));return ()=>{};};`});
  if(u.origin!==baseURL)return route.abort();
  if(u.pathname==='/cloud-config.mjs')return route.fulfill({contentType:'text/javascript',body:`export const cloudConfig={firebase:{projectId:'mock-project',apiKey:'test-only'},apiBase:${JSON.stringify(baseURL+'/_scope-tender')},providers:[]};`});
  if(u.pathname==='/_scope-tender/api/stores')return json({stores:[{id:storeId,name:'支払訂正試験店',role:'admin',hasState:true}]});
  if(u.pathname.endsWith('/events'))return json({kind:'idle',cursor:Number(u.searchParams.get('after'))});
  if(u.pathname.endsWith('/state'))return json(response());
  if(u.pathname.endsWith('/commands')){const body=route.request().postDataJSON();commands.push(body);expect(body.expectedRevision).toBe(revision);expect(body.historyRevision).toBe(historyRevision);current=apply(current,body.command,Date.now(),actor);delete current.auditLog;revision++;historyRevision=revision;return json(response());}
  if(u.pathname.endsWith('/ledger/period'))return json({...demoClosedPeriod(current,{start:u.searchParams.get('start'),end:u.searchParams.get('end')}),source:'indexed',revision:historyRevision});
  if(u.pathname.includes('/ledger/'))return json({...demoClosedLedgerPage(current,{date,kind:u.searchParams.get('kind'),record:u.searchParams.has('record')?Number(u.searchParams.get('record')):undefined,after:u.searchParams.has('after')?Number(u.searchParams.get('after')):null}),source:'indexed',revision:historyRevision});
  return route.continue();
 });
 await page.setViewportSize({width:390,height:844});await page.goto('/#floor');
 await page.getByRole('button',{name:'締め済み期間集計',exact:true}).click();const modal=page.locator('#dialog');
 await modal.locator('[name=archiveStart]').fill(date);await modal.locator('[name=archiveEnd]').fill(date);await modal.getByRole('button',{name:'期間集計',exact:true}).click();await modal.getByText('日別の売上・受取・経費',{exact:true}).click();
 await selectTender(modal,date);expect(await modal.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBeTruthy();await correct(modal,amount);
 expect(commands).toHaveLength(1);expect(commands[0]).toMatchObject({liveScope:true,expectedRevision:30,historyRevision:25,command:{type:'correctSettledTicketPayments',archiveDate:date,recordOrdinal:0,ticketId:ticket.id,payments:[{method:'card',amount}],reason:'締め後の決済方法誤記'}});
 expect(current.closedDays[0].expectedCash).toBe(day.expectedCash-amount);
});
