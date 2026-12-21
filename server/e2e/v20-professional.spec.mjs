import {test,expect} from '@playwright/test';
import {apply,createDemo,quote,summary} from '../../docs/engine.mjs';

for(const {width,height,scheme} of [{width:390,height:844,scheme:'light'},{width:1440,height:960,scheme:'light'},{width:320,height:740,scheme:'dark'},{width:768,height:1024,scheme:'dark'}]){
 test(`V20 professional floor keeps operations reachable at ${width}px (${scheme})`,async({page,baseURL})=>{
  const initial=createDemo('live');
  await page.addInitScript(value=>{if(!localStorage.getItem('np-pos.demo.v1'))localStorage.setItem('np-pos.demo.v1',value);},JSON.stringify(initial));
  await page.route('**/*',r=>r.request().url().startsWith(baseURL+'/')?r.continue():r.abort());
  await page.emulateMedia({colorScheme:scheme});await page.setViewportSize({width,height});await page.goto('/#floor');
  const table=page.locator('[data-action=table][data-id=a1]');await expect(table).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
  if(width===390){const box=await table.boundingBox();expect(box.y+box.height).toBeLessThan(height-55);}
  await table.click();
  const detail=page.getByRole('complementary',{name:'伝票詳細'});
  const dock=detail.locator('.detail-dock');
  await expect(dock.getByRole('button',{name:'注文',exact:true})).toBeVisible();
  const checkout=dock.getByRole('button',{name:'会計へ進む',exact:true}),checkoutBox=await checkout.boundingBox();
  expect(checkoutBox.y).toBeGreaterThan(0);expect(checkoutBox.y+checkoutBox.height).toBeLessThanOrEqual(height);
  // Access the footer even after scrolling to the end of the independent panel.
  await detail.locator('.detail-inner').evaluate(el=>{el.scrollTop=el.scrollHeight;});
  expect((await checkout.boundingBox()).y+checkoutBox.height).toBeLessThanOrEqual(height);
  await dock.getByRole('button',{name:'注文',exact:true}).click();await expect(page.locator('#dialog')).toBeVisible();
  await page.evaluate(()=>window.npTestDialogClosed=false);
  await page.evaluate(()=>document.querySelector('#dialog').addEventListener('close',()=>window.npTestDialogClosed=true,{once:true}));
  await page.locator('#dialog').getByRole('button',{name:'閉じる',exact:true}).click();
  await page.waitForFunction(()=>window.npTestDialogClosed===true);
  await expect(page.locator('#dialog')).not.toBeVisible();
  if(width<=1050)await expect(dock.getByRole('button',{name:'注文',exact:true})).toBeFocused();
  if(width<=1050){const more=detail.getByRole('button',{name:'伝票のその他'});await more.focus();await page.keyboard.press('Shift+Tab');await expect(checkout).toBeFocused();await page.keyboard.press('Tab');await expect(more).toBeFocused();await page.keyboard.press('Escape');await expect(table).toBeFocused();}
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
 });
}

test('V20 demo original order lines paginate and retain cancelled record content',async({page,baseURL})=>{
 let s=createDemo('live');const target=s.tickets.find(t=>t.tableIds.includes('a1')),at=Date.now();
 s=apply(s,{type:'order',ticketId:target.id,items:Array.from({length:25},()=>({menuId:'nomination',quantity:1,castIds:['cast1']}))},at);
 const id=s.tickets.find(t=>t.id===target.id).lines[1].id;
 s=apply(s,{type:'cancelLine',ticketId:target.id,lineId:id,reason:'注文訂正',returnStock:false},at+1);
 const all=s.tickets.find(t=>t.id===target.id).lines;
 await page.addInitScript(value=>{if(!localStorage.getItem('np-pos.demo.v1'))localStorage.setItem('np-pos.demo.v1',value);},JSON.stringify(s));
 await page.route('**/*',r=>r.request().url().startsWith(baseURL+'/')?r.continue():r.abort());await page.setViewportSize({width:390,height:844});await page.goto('/#floor');
 await page.locator('[data-action=table][data-id=a1]').click();await page.getByRole('button',{name:'伝票のその他',exact:true}).click();await page.getByRole('button',{name:'分割閲覧',exact:true}).click();
 const modal=page.locator('#dialog');await expect(modal.getByRole('heading',{name:'注文明細の分割閲覧'})).toBeVisible();
 await expect(modal.locator('.active-record-row')).toHaveCount(20);await expect(modal.locator('.active-record-row').nth(1)).toContainText('取消済');
 await modal.locator('summary').nth(1).click();await expect(modal.locator('.active-record-json').nth(1)).toContainText(id);
 await modal.getByRole('button',{name:'次のページ'}).click();await expect(modal.locator('.active-record-row')).toHaveCount(all.length-20);
 await expect(modal.getByRole('button',{name:'次のページ'})).toBeDisabled();
 await modal.getByRole('button',{name:'前のページ'}).click();await expect(modal.locator('.active-record-row')).toHaveCount(20);
});

test('V20 targeted cloud floor remains readable when normal receipt focus is too large',async({page,baseURL})=>{
 const now=Date.now(),uid='v20-admin',storeId='v20-isolated',revision=47,historyRevision=34;
 const s=createDemo('live',now),target=s.tickets.find(t=>t.tableIds.includes('a1')),totals=summary(s),calls=[];
 const scope={role:'admin',revision,historyRevision,state:{...s,closedDays:[],floorMonthSales:0,tickets:s.tickets.filter(t=>['open','paid'].includes(t.status)).map(t=>({id:t.id,number:t.number,status:t.status,guests:t.guests,createdAt:t.createdAt,endsAt:t.endsAt,tableIds:t.tableIds,lines:[],payments:[],deposits:[],settlement:t.status==='paid'?{total:quote(s,t.id).total,commission:[],commissionDetails:[]}:null,npTargetStub:true,npFloorQuote:{total:quote(s,t.id).total,remaining:quote(s,t.id).remaining}}))},liveScope:{commands:['order','settle','depart'],closedDates:[],openingCashHints:[],omittedFields:['closedDays','tickets.completed-history','tickets.active-details'],streamedArchiveMode:true}};
 await page.addInitScript(({uid,storeId})=>localStorage.setItem('np-pos.cloud-workspace.v1',JSON.stringify({uid,id:storeId})),{uid,storeId});
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url()),json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(u.hostname==='www.gstatic.com'&&u.pathname.endsWith('firebase-app.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:'export const getApps=()=>[];export const initializeApp=()=>({});'});
  if(u.hostname==='www.gstatic.com'&&u.pathname.endsWith('firebase-auth.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:`const user={uid:${JSON.stringify(uid)},email:'test@example.test',emailVerified:true,getIdToken:async()=> 'test-only'};const auth={currentUser:user};export const getAuth=()=>auth;export const onAuthStateChanged=(a,fn)=>{queueMicrotask(()=>fn(user));return ()=>{};};`});
  if(u.origin!==baseURL)return route.abort();
  if(u.pathname==='/cloud-config.mjs')return route.fulfill({contentType:'text/javascript',body:`export const cloudConfig={firebase:{projectId:'mock-project',apiKey:'test-only'},apiBase:${JSON.stringify(baseURL+'/_v20')},providers:[]};`});
  if(u.pathname.endsWith('/api/stores'))return json({stores:[{id:storeId,name:'隔離V20',role:'admin',hasState:true}]});
  if(u.pathname.endsWith('/events'))return json({kind:'idle',cursor:revision});
  if(u.pathname.endsWith('/state')){const focus=u.searchParams.get('focusTicket');if(focus)return json({error:{code:'native-ticket-workspace-size',message:'対象伝票の営業用項目が大きすぎます。'}},413);return json(scope);}
  if(u.pathname.endsWith('/operational-records')){
    const query=Object.fromEntries(u.searchParams);calls.push(query);expect(query.ticket).toBe(target.id);expect(query.revision).toBe(String(revision));expect(query.kind).toBe('line');
    const index=query.after==='0'?1:0,value=target.lines[index],record=['@np-v5/ticket/'+JSON.stringify([target.id,'lines']),index,'line',value.id,target.id,null,null,null,value.total,null,value.quantity,null,JSON.stringify(value)];
    return json({revision,kind:'line',rows:[{cursor:index,record}],next:index===0?0:null});
  }
  if(u.pathname.startsWith('/_v20/'))return json({error:{code:'not-found',message:'試験対象外'}},404);
  return route.continue();
 });
 await page.setViewportSize({width:390,height:844});await page.goto('/#floor');
 await expect(page.getByRole('region',{name:'クラウド店舗'})).toContainText('隔離V20');
 await page.locator('[data-action=table][data-id=a1]').click();
 await page.getByRole('button',{name:'明細を分割閲覧',exact:true}).click();
 const modal=page.locator('#dialog');await expect(modal.locator('.active-record-row')).toContainText(target.lines[0].name);
 await modal.getByRole('button',{name:'次のページ'}).click();await expect(modal.locator('.active-record-row')).toContainText(target.lines[1].name);
 expect(calls.length).toBe(2);
});

test('V20 menu search filters functions in Japanese and preserves navigation',async({page,baseURL})=>{
 await page.route('**/*',r=>r.request().url().startsWith(baseURL+'/')?r.continue():r.abort());await page.setViewportSize({width:390,height:844});await page.goto('/#floor');
 await page.getByRole('button',{name:'メニューを開く'}).click();
 const menu=page.locator('#workspace-menu'),search=menu.getByRole('searchbox',{name:'機能を検索'});
 await search.fill('給与');await expect(menu.locator('.workspace-menu-item')).not.toHaveCount(0);
 await expect(menu.getByRole('button',{name:'給与・支給明細',exact:true})).toBeVisible();await expect(menu.getByRole('button',{name:'ホール',exact:true})).toHaveCount(0);
 await search.fill('存在しない機能');await expect(menu).toContainText('該当する機能はありません。');
 await search.fill('日報');await menu.getByRole('button',{name:'日報',exact:true}).click();await expect(page.getByRole('heading',{name:'日報',exact:true})).toBeVisible();
 await page.getByRole('button',{name:'メニューを開く'}).click();await expect(menu.getByRole('searchbox',{name:'機能を検索'})).toHaveValue('');
});

for(const width of [320,390])test(`mobile floor follows the complete visit at ${width}px`,async({page,baseURL})=>{
 await page.route('**/*',route=>route.request().url().startsWith(baseURL+'/')?route.continue():route.abort());
 await page.setViewportSize({width,height:740});
 await page.addInitScript(snapshot=>{if(!localStorage.getItem('np-pos.demo.v1'))localStorage.setItem('np-pos.demo.v1',snapshot);},JSON.stringify(createDemo('closed')));
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 const modal=page.locator('#dialog'),detail=page.getByRole('complementary',{name:'伝票詳細'}),dock=detail.getByRole('group',{name:'主要操作'});
 const table=page.locator('[data-action=table][data-id=a1]');
 const press=(where,name)=>where.getByRole('button',{name,exact:true}).click();
 const stored=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('np-pos.demo.v1')));
 await page.goto('/#floor');
 await expect(table).toBeDisabled();
 await press(page,'開店する');
 await modal.locator('[name=openingCash]').fill('15000');
 await press(modal,'開店を確定');
 await expect(modal).not.toBeVisible();
 await expect(table).toHaveAccessibleName(/空席.*来店登録/);
 await table.click();
 await press(modal,'来店を確定');
 await expect(modal).not.toBeVisible();
 await expect(dock.getByRole('button')).toHaveText(['注文','延長','会計へ進む']);
 expect(await detail.getByRole('button',{name:'卓移動・連結',exact:true}).count()).toBe(0);
 await press(detail,'伝票のその他');
 await expect(modal.getByRole('button',{name:'卓移動・連結',exact:true})).toBeVisible();
 await expect(modal.getByRole('button',{name:'前受金',exact:true})).toBeVisible();
 await press(modal,'閉じる');
 await expect(detail.getByRole('button',{name:'伝票のその他',exact:true})).toBeFocused();
 await press(dock,'注文');
 await press(modal,'ドリンク');
 await modal.locator('button.product[data-id=highball]').click();
 await press(modal,'注文を確定');
 await expect(modal).not.toBeVisible();
 await expect(detail.getByRole('button',{name:'ハイボールのその他',exact:true})).toBeVisible();
 await press(detail,'ハイボールのその他');
 await expect(modal.getByRole('button',{name:'明細を訂正',exact:true})).toBeVisible();
 await press(modal,'閉じる');
 const firstTicket=(await stored()).tickets[0];
 await press(dock,'延長');
 await press(modal,'延長を確定');
 await expect(modal).not.toBeVisible();
 expect((await stored()).tickets[0].endsAt).toBeGreaterThan(firstTicket.endsAt);
 await press(dock,'会計へ進む');
 await press(modal,'会計を確定');
 await expect(modal).not.toBeVisible();
 await expect(dock.getByRole('button')).toHaveText(['退店・卓を解放']);
 await expect(table).toContainText('退店待ち');
 await press(dock,'退店・卓を解放');
 await press(modal,'退店・卓を解放');
 await expect(detail).not.toBeVisible();
 await expect(table).toHaveAccessibleName(/空席.*来店登録/);
 const final=await stored(),saved=final.tickets.find(row=>row.id===firstTicket.id);
 expect(saved.status).toBe('departed');
 expect(saved.payments[0].amount).toBe(saved.settlement.total);
 expect(summary(final).sales).toBe(saved.settlement.total);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
 expect(errors).toEqual([]);
});
