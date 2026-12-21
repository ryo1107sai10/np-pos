import {test,expect} from '@playwright/test';
import {apply,createDemo} from '../../docs/engine.mjs';
import {liveScopeCommands} from '../../docs/live-scope.mjs';

for(const streamedArchiveMode of [false,true])test(`PIN-protected split store ${streamedArchiveMode?'V19':'legacy'} restores a mobile workspace while its API is unreachable and queues a normal order for strict replay`,async({page,context,baseURL})=>{
 const uid='offline-scope-operator',storeId='offline-scope-shop',pin='582604';
 let current=createDemo('live'),revision=30,disconnected=false;
 const operations=[],apiReads=[];
 const response=()=>({revision,role:'admin',historyRevision:20,state:{...current,closedDays:[],floorMonthSales:42},liveScope:{commands:[...liveScopeCommands,...(streamedArchiveMode?['saveFloorBooking','markFloorBookingArrival','closeFloorBooking']:[])],...(streamedArchiveMode&&{streamedArchiveMode:true}),closedDates:[],openingCashHints:[]}});
 await context.addInitScript(({uid,storeId})=>{
  localStorage.setItem('np-pos.cloud-workspace.v1',JSON.stringify({uid,id:storeId}));
  window.scopedTestOffline=localStorage.getItem('np-pos.scope-test-offline')==='1';
  Object.defineProperty(navigator,'onLine',{configurable:true,get:()=>!window.scopedTestOffline});
 },{uid,storeId});
 await context.route('**/*',async route=>{
  const u=new URL(route.request().url()),json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(u.hostname==='www.gstatic.com'&&u.pathname.endsWith('firebase-app.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:'export const getApps=()=>[];export const initializeApp=()=>({});'});
  if(u.hostname==='www.gstatic.com'&&u.pathname.endsWith('firebase-auth.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:`const user={uid:${JSON.stringify(uid)},email:'synthetic@example.test',emailVerified:true,getIdToken:async()=> 'test-only'};const auth={currentUser:user};export const getAuth=()=>auth;export const onAuthStateChanged=(a,fn)=>{queueMicrotask(()=>fn(user));return ()=>{};};`});
  if(u.origin!==baseURL)return route.abort();
  if(u.pathname==='/cloud-config.mjs')return route.fulfill({contentType:'text/javascript',body:`export const cloudConfig={firebase:{projectId:'mock-project',apiKey:'test-only'},apiBase:${JSON.stringify(baseURL+'/_scope-offline-test')},providers:[]};`});
  if(u.pathname.startsWith('/_scope-offline-test/api/')){
   if(disconnected)return route.abort();
   if(u.pathname.endsWith('/stores'))return json({stores:[{id:storeId,name:'分割オフライン試験店',role:'admin',hasState:true}]});
   if(u.pathname.endsWith('/events'))return json({kind:'idle',cursor:Number(u.searchParams.get('after'))});
   if(u.pathname.endsWith('/state')){apiReads.push(revision);return json(response());}
   if(u.pathname.endsWith('/commands')){
    const body=route.request().postDataJSON();operations.push(body);
    if(body.expectedRevision!==revision)return json({error:{code:'revision-conflict',message:'別端末で更新されました'}},409);
    current=apply(current,body.command,Date.now(),{id:uid,label:'合成試験',role:'admin'});revision++;
    return json(response());
   }
   return json({error:{code:'not-found',message:'試験対象外'}},404);
  }
  return route.continue();
 });
 await page.setViewportSize({width:390,height:844});await page.goto('/#floor');
 await expect(page.getByRole('region',{name:'クラウド店舗'})).toContainText('分割オフライン試験店');
 await page.getByRole('button',{name:'メニューを開く'}).click();
 await page.locator('#workspace-menu summary').filter({hasText:/^アカウント$/}).click();await page.getByRole('button',{name:'この端末の画面ロック',exact:true}).click();
 await page.locator('[name=deviceLockEnabled]').selectOption('on');await page.locator('[name=deviceNewPin]').fill(pin);await page.locator('[name=deviceConfirmPin]').fill(pin);
 await page.locator('#submit-dialog').click();await expect(page.locator('#dialog')).not.toBeVisible();
 // Observe the actual persisted encrypted record before closing the tab.
 await expect.poll(()=>page.evaluate(()=>new Promise(resolve=>{const req=indexedDB.open('np-pos.offline-workspace.v1',1);req.onerror=()=>resolve(false);req.onsuccess=()=>{const db=req.result;if(!db.objectStoreNames.contains('workspaces')){db.close();resolve(false);return;}const tx=db.transaction('workspaces','readonly'),rows=tx.objectStore('workspaces').getAll();rows.onsuccess=()=>resolve(rows.result.some(r=>r.scopeVersion===1&&r.state===undefined&&r.sealedScope?.ciphertext instanceof ArrayBuffer));tx.oncomplete=()=>db.close();};}))).toBeTruthy();
 await page.evaluate(()=>localStorage.setItem('np-pos.scope-test-offline','1'));
 disconnected=true;await page.close();
 const reopened=await context.newPage();await reopened.setViewportSize({width:390,height:844});await reopened.goto('/#floor');
 await expect(reopened.getByRole('heading',{name:'画面をロックしました'})).toBeVisible();
 await reopened.locator('[name=pin]').fill(pin);await reopened.getByRole('button',{name:'ロックを解除',exact:true}).click();
 await expect(reopened.getByText('通常注文のみ送信待ちに保存できます。',{exact:false})).toBeVisible();
 await expect(reopened.getByRole('button',{name:'閉店処理',exact:true})).toHaveCount(0);
 await expect(reopened.getByRole('button',{name:'締め済み履歴を分割表示',exact:true})).toHaveCount(0);
 await reopened.getByRole('button',{name:/A-01 利用中/}).click();
 await expect(reopened.getByRole('button',{name:'会計へ進む',exact:true})).toHaveCount(0);
 await reopened.getByRole('button',{name:'注文',exact:true}).click();
 await reopened.getByRole('button',{name:'ドリンク',exact:true}).click();await reopened.locator('button.product[data-id=highball]').click();
 await reopened.locator('[name=quantity]').fill('1');await reopened.getByRole('button',{name:'注文を確定',exact:true}).click();
 await expect(reopened.locator('#dialog')).not.toBeVisible();expect(operations).toHaveLength(0);
 await expect(reopened.getByText('送信待ちを端末に保存しました。',{exact:false})).toBeVisible();
 disconnected=false;
 await reopened.evaluate(()=>{localStorage.removeItem('np-pos.scope-test-offline');window.scopedTestOffline=false;window.dispatchEvent(new Event('online'));});
 await expect.poll(()=>operations.length,{timeout:15000}).toBe(1);
 expect(operations[0]).toMatchObject({expectedRevision:30,historyRevision:20,liveScope:true});
 expect(operations[0].allowConcurrentOrder).toBeUndefined();expect(apiReads.length).toBeGreaterThan(1);
 await expect(reopened.getByRole('region',{name:'クラウド店舗'})).toContainText('同期済み');
 await expect(reopened.locator('.detail')).toContainText('ハイボール');
 expect(await reopened.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});
