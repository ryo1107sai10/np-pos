import {test,expect} from '@playwright/test';
import {apply,createDemo} from '../../docs/engine.mjs';
import {liveScopeCommands} from '../../docs/live-scope.mjs';

for(const typed of [false,true])test(`mobile V${typed?14:4} customer master pages load only targeted details, edit safely and never report partial history as zero`,async({page,baseURL})=>{
 const uid='scope-media-test',storeId='scope-media-store',actor={id:uid,label:'合成管理者',role:'admin'};
 const portrait='data:image/png;base64,'+'AAAA'.repeat(25),bottle='data:image/png;base64,'+'BBBB'.repeat(25);
 let current=createDemo('closed'),revision=30;current.customers=[];
 for(let i=0;i<35;i++)current=apply(current,{type:'saveCustomer',customer:{name:`合成顧客${String(i).padStart(2,'0')}`,...(i===32&&{memo:'個別取得するメモ',photo:portrait,bottleKeeps:[{name:'記録ボトル',quantity:1,photo:bottle}]})}},Date.now(),actor);
 delete current.auditLog;
 const target=current.customers[32],requests=[],writes=[];
 const omitted=()=>({role:'admin',revision,historyRevision:21,state:{...current,closedDays:[],floorMonthSales:null,customers:current.customers.map(({photo,...row})=>typed?Object.fromEntries([...Object.entries(row).filter(([key])=>['id','name','kana','phone','castId','flagged','firstVisitDate','createdByUid','birthday','receiptRecipient','tags'].includes(key)),['npCustomerStub',true]]):({...row,bottleKeeps:row.bottleKeeps.map(({photo,...b})=>b)}))},liveScope:{commands:[...liveScopeCommands],closedDates:[],openingCashHints:[],omittedFields:['closedDays','customers.photo','customers.bottleKeeps.photo',...(typed?['customers.profile-details']:[])]}});
 await page.addInitScript(({uid,storeId})=>localStorage.setItem('np-pos.cloud-workspace.v1',JSON.stringify({uid,id:storeId})),{uid,storeId});
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url()),json=(value,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(value)});
  if(u.hostname==='www.gstatic.com'&&u.pathname.endsWith('firebase-app.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:'export const getApps=()=>[];export const initializeApp=()=>({});'});
  if(u.hostname==='www.gstatic.com'&&u.pathname.endsWith('firebase-auth.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:`const user={uid:${JSON.stringify(uid)},email:'scope@example.test',emailVerified:true,getIdToken:async()=> 'test-only'};const auth={currentUser:user};export const getAuth=()=>auth;export const onAuthStateChanged=(auth,fn)=>{queueMicrotask(()=>fn(user));return ()=>{};};`});
  if(u.origin!==baseURL)return route.abort();if(u.pathname==='/cloud-config.mjs')return route.fulfill({contentType:'text/javascript',body:`export const cloudConfig={firebase:{projectId:'mock-project',apiKey:'test-only'},apiBase:${JSON.stringify(baseURL+'/_scope-customer')},providers:[]};`});
  if(u.pathname==='/_scope-customer/api/stores')return json({stores:[{id:storeId,name:'顧客分割テスト店',role:'admin',hasState:true}]});
  if(u.pathname.endsWith('/events'))return json({kind:'idle',cursor:Number(u.searchParams.get('after'))});
  if(u.pathname.endsWith('/state'))return json(u.searchParams.get('since')===String(revision)?{role:'admin',revision,historyRevision:21,unchanged:true}:omitted());
  if(u.pathname.endsWith('/customer-profile')){
   requests.push({id:u.searchParams.get('customer'),revision:Number(u.searchParams.get('revision'))});
   const customer=current.customers.find(row=>row.id===requests.at(-1).id);
   expect(requests.at(-1).revision).toBe(revision);const {createdByUid,creditEnabled,creditLimit,...profile}=customer;
   return json({role:'admin',revision,customer:profile});
  }
  if(u.pathname.endsWith('/commands')){
   const body=route.request().postDataJSON();expect(body).toMatchObject({expectedRevision:revision,historyRevision:21,liveScope:true});
   current=apply(current,body.command,Date.now(),actor);delete current.auditLog;writes.push(body.command);revision++;return json(omitted());
  }
  return route.continue();
 });
 await page.setViewportSize({width:390,height:844});await page.goto('/#floor');
 await expect(page.getByRole('region',{name:'クラウド店舗'})).toContainText('顧客分割テスト店');
 // Initial scope selection intentionally closes a menu opened before sync.
 await page.getByRole('button',{name:'ホールのその他',exact:true}).click();
 await page.locator('#dialog').getByRole('button',{name:'顧客管理',exact:true}).click();
 await expect(page.locator('.np-directory-row')).toHaveCount(30);expect(requests).toHaveLength(0);
 await page.getByRole('button',{name:'次の30件',exact:true}).click();
 await expect(page.locator('.np-directory-row')).toHaveCount(5);
 await page.getByRole('button',{name:/合成顧客32/}).click();const modal=page.locator('#dialog');
 await expect(modal.getByRole('heading',{name:'顧客詳細'})).toBeVisible();
 await expect(modal).toContainText('過去の来店・指名・売上履歴はこの画面に含まれません');
 await expect(modal.getByRole('button',{name:'来店履歴',exact:true})).toHaveCount(0);
 await expect(modal.locator('img')).toHaveCount(2);await expect(modal).toContainText('個別取得するメモ');
 expect(requests).toEqual([{id:target.id,revision:30}]);
 await modal.locator('.np-customer-options > summary').click();
 await modal.getByRole('button',{name:'編集',exact:true}).click();
 await expect(modal.locator('[name=profilePhoto]')).toHaveValue(portrait);
 await expect(modal.locator('[name=bottlePhoto]').first()).toHaveValue(bottle);
 await modal.locator('[name=name]').fill('更新顧客');
 await modal.locator('[name=bottleQuantity]').first().fill('0.5');
 await modal.locator('[name=profilePhoto]').locator('..').locator('[data-photo-remove]').check();
 await modal.getByRole('button',{name:'顧客情報を保存',exact:true}).click();
 await expect(modal).not.toBeVisible();
 expect(writes).toHaveLength(1);expect(writes[0]).toMatchObject({type:'saveCustomer',customerId:target.id,customer:{name:'更新顧客',photo:'',bottleKeeps:[{name:'記録ボトル',quantity:0.5,photo:bottle}]}});
 expect(current.customers[32].photo).toBeUndefined();
 await page.locator('[name=customerSearch]').fill('更新顧客');
 await expect(page.locator('.np-directory-row')).toHaveCount(1);
 await page.getByRole('button',{name:/更新顧客/}).click();
 await expect(modal.locator('img')).toHaveCount(1);
 expect(requests.at(-1)).toEqual({id:target.id,revision:31});
 expect(await modal.evaluate(node=>node.scrollWidth<=node.clientWidth)).toBeTruthy();
 await modal.getByRole('button',{name:'閉じる',exact:true}).click();
 await page.getByRole('button',{name:'顧客を登録',exact:true}).click();
 await modal.locator('[name=name]').fill('新規合成');
 await modal.getByRole('button',{name:'顧客情報を保存',exact:true}).click();
 await expect(modal).not.toBeVisible();
 expect(writes).toHaveLength(2);expect(current.customers.at(-1).name).toBe('新規合成');
 if(typed){
  await page.goto('/#bottles');
  await page.getByRole('searchbox',{name:'顧客名や銘柄で検索'}).fill('更新顧客');
  const scopedList=page.getByRole('region',{name:'顧客別のボトル確認'});
  await scopedList.getByRole('button',{name:'更新顧客',exact:true}).click();
  await expect(modal).toContainText('記録ボトル');
  expect(requests.at(-1)).toEqual({id:target.id,revision:32});
  await modal.getByRole('button',{name:'残量を更新',exact:true}).click();
  await modal.locator('[name=bottleRemaining]').fill('0.25');
  await modal.getByRole('button',{name:'残量を保存',exact:true}).click();
  await expect(modal).toContainText('0.25');
  expect(writes.at(-1)).toMatchObject({type:'saveCustomer',customerId:target.id,customer:{},
    bottleOperation:{kind:'update',slot:0,quantity:0.25,expected:{name:'記録ボトル',quantity:0.5}}});
  expect(current.customers[32].bottleKeeps[0].photo).toBe(bottle);
  expect(requests.at(-1)).toEqual({id:target.id,revision:33});
 }
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});
