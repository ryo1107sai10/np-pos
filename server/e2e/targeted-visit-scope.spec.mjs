import {test,expect} from '@playwright/test';
import {createDemo,apply,businessDate,quote,summary} from '../../docs/engine.mjs';
for(const width of [390,1440])test(`V14 demo master and rule catalog lookup and capacity (${width}px)`,async({page,baseURL})=>{
 await page.route('**/*',route=>route.request().url().startsWith(baseURL+'/')?route.continue():route.abort());
 await page.setViewportSize({width,height:900});await page.goto('/#tickets');
 await page.getByRole('button',{name:'締め済み履歴を分割表示'}).click();
 const modal=page.locator('#dialog');await modal.getByRole('button',{name:'保存方式の事前確認'}).click();await expect(modal).toContainText('合計1232 MiB');await expect(modal).toContainText('合計1376 MiB');
 const panel=modal.getByRole('region',{name:'店舗マスターの個別閲覧'});
 await panel.locator('[name=masterRecordId]').fill('highball');await panel.getByRole('button',{name:'マスターを検索'}).click();
 await expect(panel).toContainText('ハイボール ／ ID：highball');await expect(panel).toContainText('recipe');
 await panel.locator('[name=masterSection]').selectOption('tables');await panel.locator('[name=masterRecordId]').fill('a1');await panel.getByRole('button',{name:'マスターを検索'}).click();await expect(panel).toContainText('A-01 ／ ID：a1');
 const rules=modal.getByRole('region',{name:'料金・歩合設定の個別閲覧'});
 await rules.getByRole('button',{name:'設定を検索'}).click();await expect(rules).toContainText('設定ID：store');await expect(rules).toContainText('serviceRateBps');
 await rules.locator('[name=ruleRecordId]').fill('not-found');await rules.getByRole('button',{name:'設定を検索'}).click();await expect(rules).toContainText('対象の設定が見つかりません');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});
test('V13 scoped mobile floor hydrates only the selected active receipt and can switch selection',async({page,baseURL})=>{
 const now=Date.now()-60000,date=businessDate(now),uid='v13-admin',storeId='v13-isolated',revision=30,historyRevision=20;
 let state=createDemo('closed',now);const step=command=>state=apply(state,command,now);
 step({type:'open',date,openingCash:10000});step({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});const first=state.tickets[0].id;
 step({type:'order',ticketId:first,items:[{menuId:'highball',quantity:1,castIds:[]}]});step({type:'seat',tableIds:['a2'],guests:1,setId:'set60'});const second=state.tickets[1].id;
 step({type:'order',ticketId:second,items:[{menuId:'oolong',quantity:1,castIds:[]}]});
 const focused=[],totals=summary(state);
 const scope=id=>({role:'admin',revision,historyRevision,state:{...state,closedDays:[],floorMonthSales:0,tickets:state.tickets.map(t=>t.id===id?t:{id:t.id,number:t.number,status:t.status,guests:t.guests,createdAt:t.createdAt,endsAt:t.endsAt,tableIds:t.tableIds,lines:[],payments:[],deposits:[],settlement:null,npTargetStub:true,npFloorQuote:{total:quote(state,t.id).total,remaining:quote(state,t.id).remaining}})},liveScope:{commands:['open','close','seat','order','settle','depart','move','deposit'],closedDates:[],openingCashHints:[],omittedFields:['closedDays','tickets.completed-history','tickets.active-details'],todayReport:{date,status:'open',sales:0,tickets:0,guests:0,cash:0,card:0,qr:0,cashIn:0,cashOut:0,expenses:0,openingCash:10000,expectedCash:totals.expectedCash,actualCash:null,discrepancy:null,cashMovementCount:0}}});
 await page.addInitScript(({uid,storeId})=>localStorage.setItem('np-pos.cloud-workspace.v1',JSON.stringify({uid,id:storeId})),{uid,storeId});
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url()),json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(u.hostname==='www.gstatic.com'&&u.pathname.endsWith('firebase-app.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:'export const getApps=()=>[];export const initializeApp=()=>({});'});
  if(u.hostname==='www.gstatic.com'&&u.pathname.endsWith('firebase-auth.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:`const user={uid:${JSON.stringify(uid)},email:'test@example.test',emailVerified:true,getIdToken:async()=> 'test-only'};const auth={currentUser:user};export const getAuth=()=>auth;export const onAuthStateChanged=(auth,fn)=>{queueMicrotask(()=>fn(user));return ()=>{};};`});
  if(u.origin!==baseURL)return route.abort();
  if(u.pathname==='/cloud-config.mjs')return route.fulfill({contentType:'text/javascript',body:`export const cloudConfig={firebase:{projectId:'mock-project',apiKey:'test-only'},apiBase:${JSON.stringify(baseURL+'/_v13')},providers:[]};`});
  if(u.pathname.endsWith('/api/stores'))return json({stores:[{id:storeId,name:'隔離V13',role:'admin',hasState:true}]});
  if(u.pathname.endsWith('/events'))return json({kind:'idle',cursor:revision});
  if(u.pathname.endsWith('/state')){const id=u.searchParams.get('focusTicket');if(id){focused.push(id);await new Promise(r=>setTimeout(r,160));}return json(scope(id));}
  if(u.pathname.startsWith('/_v13/'))return json({error:{code:'not-found',message:'試験対象外'}},404);
  return route.continue();
 });
 await page.setViewportSize({width:390,height:844});await page.goto('/#floor');
 await expect(page.getByText('利用中の卓一覧は要約表示し、選択した伝票の明細だけ取得します。',{exact:false})).toBeVisible();
 await page.locator('[data-action=table][data-id=a1]').click();
 await expect(page.getByRole('button',{name:'伝票詳細を取得'})).toBeVisible();
 const details=page.getByRole('complementary',{name:'伝票詳細'});await expect(details).toContainText('ハイボール');expect(focused).toContain(first);
 await details.getByRole('button',{name:'伝票詳細を閉じる'}).click();
 await page.locator('[data-action=table][data-id=a2]').click();await expect(details).toContainText('烏龍茶');await expect(details.locator('.ticket-lines')).not.toContainText('ハイボール');expect(focused).toContain(second);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});
