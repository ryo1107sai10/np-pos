import {operationalRecord} from '../operational-ledger.mjs';
import {test,expect} from '@playwright/test';
import {createDemo,apply,businessDate,quote,summary} from '../../docs/engine.mjs';
for(const width of [390,1440])test(`V12 completed receipt browser and drill-down (${width}px)`,async({page,baseURL})=>{
 await page.route('**/*',route=>route.request().url().startsWith(baseURL+'/')?route.continue():route.abort());
 const now=Date.now()-86400000,date=businessDate(now);let state=createDemo('closed',now);
 const step=command=>state=apply(state,command,now);
 step({type:'open',date,openingCash:10000});step({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});
 const id=state.tickets[0].id;step({type:'order',ticketId:id,items:[{menuId:'highball',quantity:2,castIds:[]}]});
 step({type:'settle',ticketId:id,payments:[{method:'cash',amount:quote(state,id).remaining}]});step({type:'depart',ticketId:id});step({type:'close',actualCash:summary(state).expectedCash});
 await page.addInitScript(snapshot=>{if(!localStorage.getItem('np-pos.demo.v1'))localStorage.setItem('np-pos.demo.v1',snapshot);},JSON.stringify(state));
 await page.setViewportSize({width,height:900});await page.goto('/#tickets');
 await page.getByRole('button',{name:'締め済み履歴を分割表示'}).click();
 const modal=page.locator('#dialog'),panel=modal.getByRole('region',{name:'業務台帳の個別閲覧'});
 await modal.getByRole('button',{name:'保存方式の事前確認'}).click();await expect(modal).toContainText('合計1104 MiB');
 const list=async()=>{await panel.locator('[name=operationalKind]').selectOption('completed-ticket');await panel.getByRole('button',{name:'業務記録を検索'}).click();await expect(panel).toContainText('本日完了伝票一覧 ／ 1件');};
 await list();await expect(panel).toContainText(id);
 await panel.getByRole('button',{name:'注文明細',exact:true}).click();await expect(panel).toContainText('注文明細 ／ 2件');await expect(panel).toContainText('ハイボール');
 await list();await panel.getByRole('button',{name:'決済明細',exact:true}).click();await expect(panel).toContainText('決済明細 ／ 1件');await expect(panel).toContainText('現金');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});


test('V12 scoped mobile report uses exact aggregate and opens completed receipt lines directly',async({page,baseURL})=>{
 const at=Date.now()-86400000,date=businessDate(at),uid='v12-isolated-admin',storeId='v12-scope-test',revision=30,historyRevision=20;
 let state=createDemo('closed',at);const step=command=>state=apply(state,command,at);
 step({type:'open',date,openingCash:10000});step({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});
 const id=state.tickets[0].id;step({type:'order',ticketId:id,items:[{menuId:'highball',quantity:2,castIds:[]}]});
 step({type:'settle',ticketId:id,payments:[{method:'cash',amount:quote(state,id).remaining}]});step({type:'depart',ticketId:id});
 const ticket=state.tickets[0],totals=summary(state),requests=[];
 const projected={...state,closedDays:[],tickets:[],floorMonthSales:totals.sales};
 const report={date,status:'open',sales:totals.sales,tickets:totals.tickets,guests:totals.guests,cash:totals.payments.cash,card:0,qr:0,cashIn:0,cashOut:0,expenses:0,openingCash:10000,expectedCash:totals.expectedCash,actualCash:null,discrepancy:null,cashMovementCount:0};
 await page.addInitScript(({uid,storeId})=>localStorage.setItem('np-pos.cloud-workspace.v1',JSON.stringify({uid,id:storeId})),{uid,storeId});
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url()),json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(u.hostname==='www.gstatic.com'&&u.pathname.endsWith('firebase-app.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:'export const getApps=()=>[];export const initializeApp=()=>({});'});
  if(u.hostname==='www.gstatic.com'&&u.pathname.endsWith('firebase-auth.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:`const user={uid:${JSON.stringify(uid)},email:'test@example.test',emailVerified:true,getIdToken:async()=> 'test-only'};const auth={currentUser:user};export const getAuth=()=>auth;export const onAuthStateChanged=(auth,fn)=>{queueMicrotask(()=>fn(user));return ()=>{};};`});
  if(u.origin!==baseURL)return route.abort();
  if(u.pathname==='/cloud-config.mjs')return route.fulfill({contentType:'text/javascript',body:`export const cloudConfig={firebase:{projectId:'mock-project',apiKey:'test-only'},apiBase:${JSON.stringify(baseURL+'/_v12-scope')},providers:[]};`});
  if(u.pathname.endsWith('/api/stores'))return json({stores:[{id:storeId,name:'隔離検証店',role:'admin',hasState:true}]});
  if(u.pathname.endsWith('/events'))return json({kind:'idle',cursor:revision});
  if(u.pathname.endsWith('/state'))return json({role:'admin',revision,historyRevision,state:projected,liveScope:{commands:['open','close','seat','order','settle','depart'],closedDates:[],openingCashHints:[],omittedFields:['closedDays','tickets.completed-history'],todayReport:report}});
  if(u.pathname.endsWith('/ledger/operational-records')){
   const kind=u.searchParams.get('kind');requests.push(Object.fromEntries(u.searchParams));
   const values=kind==='completed-ticket'?[{id,number:ticket.number,status:ticket.status,guests:ticket.guests,settlement:{total:ticket.settlement.total}}]:ticket.lines;
   const rows=values.map((row,cursor)=>({cursor,record:kind==='completed-ticket'?operationalRecord('tickets',cursor,'!'+JSON.stringify([row,[]]),true):operationalRecord('@np-v5/ticket/'+JSON.stringify([id,'lines']),cursor,JSON.stringify(row),true)}));
   return json({revision,kind,rows,next:null});
  }
  if(u.pathname.startsWith('/_v12-scope/'))return json({error:{code:'not-found',message:'試験対象外'}},404);
  return route.continue();
 });
 await page.setViewportSize({width:390,height:844});await page.goto('/#reports');
 await expect(page.getByRole('heading',{name:'営業限定モード（履歴は分割取得）'})).toBeVisible();
 await expect(page.getByText('退店済み伝票は独立台帳に保存されています。売上と決済別の集計はすべて反映されています。')).toBeVisible();
 await page.getByRole('button',{name:'本日完了伝票の明細'}).click();
 const panel=page.locator('#dialog').getByRole('region',{name:'業務台帳の個別閲覧'});
 await expect(panel).toContainText('本日完了伝票一覧 ／ 1件');await expect(panel).toContainText('退店済み');
 expect(requests[0]).toEqual({kind:'completed-ticket',revision:'30',limit:'20'});
 await panel.getByRole('button',{name:'注文明細',exact:true}).click();
 await expect(panel).toContainText('注文明細 ／ 2件');await expect(panel).toContainText('ハイボール');
 expect(requests[1]).toEqual({kind:'line',revision:'30',limit:'20',ticket:id});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});
