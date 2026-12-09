import {test,expect} from '@playwright/test';
import {createDemo} from '../../docs/engine.mjs';

for(const width of [390,1440])test(`V19 sample business data viewer pages without signing in (${width}px)`,async({page,baseURL})=>{
 const state=createDemo('closed');state.floorBookings=Array.from({length:45},(_,i)=>({id:'booking-sample-'+i,alias:'サンプル予約'+(i+1),status:'cancelled'}));
 await page.addInitScript(value=>{if(!localStorage.getItem('np-pos.demo.v1'))localStorage.setItem('np-pos.demo.v1',value);},JSON.stringify(state));
 await page.route('**/*',r=>r.request().url().startsWith(baseURL+'/')?r.continue():r.abort());await page.setViewportSize({width,height:900});await page.goto('/#tickets');
 const modal=page.locator('#dialog');await page.getByRole('button',{name:'締め済み履歴を分割表示'}).click();await modal.getByRole('button',{name:'保存方式の事前確認'}).click();
 await expect(modal).toContainText('V19 合計1880 MiB');await modal.getByRole('button',{name:'全営業データを分割閲覧'}).click();
 await expect(modal).toContainText('全営業データの分割閲覧');await modal.locator('[name=businessDataTable]').selectOption('demo:floorBookings');
 await expect(modal).toContainText('1〜20 / 45行');await modal.getByText('行 1',{exact:true}).click();await expect(modal).toContainText('サンプル予約1');
 await modal.getByRole('button',{name:'次のページ'}).click();await expect(modal).toContainText('21〜40 / 45行');
 await modal.getByRole('button',{name:'次のページ'}).click();await expect(modal).toContainText('41〜45 / 45行');await expect(modal.getByRole('button',{name:'次のページ'})).toBeDisabled();
 await modal.getByRole('button',{name:'前のページ'}).click();await expect(modal).toContainText('21〜40 / 45行');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});

test('V19 mobile cloud reservation queue loads completed history page by business day',async({page,baseURL})=>{
 const uid='scope-v19-admin',storeId='scope-v19-booking',state=createDemo('live'),date=state.day.date,revision=42,calls=[];
 const at=Date.now(),row=(i)=>({id:'booking-'+i,kind:'walkIn',status:'left',date,alias:'終了予約'+i,guests:1,visitType:'standard',note:'',tableIds:[],createdAt:at,updatedAt:at,arrivedAt:at,closedAt:at,closedReason:'終了'});
 state.closedDays=[];state.movements=[];state.floorBookings=[{...row(0),status:'waiting',alias:'現在の待機客'}];
 const response=()=>({revision,historyRevision:28,role:'admin',state:{...state,floorMonthSales:0},liveScope:{commands:['seat','saveFloorBooking','markFloorBookingArrival','closeFloorBooking'],closedDates:[],openingCashHints:[],streamedArchiveMode:true,omittedFields:['closedDays','movements','floorBookings.history']}});
 await page.addInitScript(({uid,storeId})=>localStorage.setItem('np-pos.cloud-workspace.v1',JSON.stringify({uid,id:storeId})),{uid,storeId});
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url()),json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(u.hostname==='www.gstatic.com'&&u.pathname.endsWith('firebase-app.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:'export const getApps=()=>[];export const initializeApp=()=>({});'});
  if(u.hostname==='www.gstatic.com'&&u.pathname.endsWith('firebase-auth.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:`const user={uid:${JSON.stringify(uid)},email:'scope@example.test',emailVerified:true,getIdToken:async()=> 'test-only'};const auth={currentUser:user};export const getAuth=()=>auth;export const onAuthStateChanged=(auth,fn)=>{queueMicrotask(()=>fn(user));return ()=>{};};`});
  if(u.origin!==baseURL)return route.abort();
  if(u.pathname==='/cloud-config.mjs')return route.fulfill({contentType:'text/javascript',body:`export const cloudConfig={firebase:{projectId:'mock-project',apiKey:'test-only'},apiBase:${JSON.stringify(baseURL+'/_scope-v19')},providers:[]};`});
  if(u.pathname==='/_scope-v19/api/stores')return json({stores:[{id:storeId,name:'予約分割テスト店',role:'admin',hasState:true}]});
  if(u.pathname.endsWith('/events'))return json({kind:'idle',cursor:Number(u.searchParams.get('after'))});
  if(u.pathname.endsWith('/state'))return json(u.searchParams.get('since')===String(revision)?{role:'admin',revision,historyRevision:28,unchanged:true}:response());
  if(u.pathname.endsWith('/ledger/booking-history')){const query=Object.fromEntries(u.searchParams);calls.push(query);expect(query.revision).toBe(String(revision));expect(query.date).toBe(date);return json({revision,records:[row(query.after?2:1)],nextAfter:query.after?null:9});}
  return route.continue();
 });
 await page.setViewportSize({width:390,height:844});await page.goto('/#floor');await expect(page.getByRole('region',{name:'クラウド店舗'}).getByText('予約分割テスト店',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:/予約・待機/}).first().click();const modal=page.locator('#dialog');
 await expect(modal).toContainText('現在の待機客');await expect(modal).toContainText('終了予約1');await modal.getByRole('button',{name:'さらに過去の履歴を取得'}).click();
 await expect(modal).toContainText('終了予約2');await expect(modal).toContainText('終了予約1');expect(calls.length).toBe(2);
});
