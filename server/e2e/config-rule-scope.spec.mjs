import {test,expect} from '@playwright/test';
import {apply,createDemo,businessDate} from '../../docs/engine.mjs';

for(const width of [390,1440])test(`V15 demo rule date and period lookup, version paging and exact cancellation (${width}px)`,async({page,baseURL})=>{
 const now=Date.now(),future=businessDate(now+86400000);
 let fixture=createDemo('closed',now),baseline=fixture.menu.find(row=>row.id==='highball').price;
 for(let i=0;i<25;i++)fixture=apply(fixture,{type:'saveMenuPrice',menuId:'highball',price:1800+i,effectiveFrom:future,reason:'料金予定'+i},now+i);
 await page.route('**/*',route=>route.request().url().startsWith(baseURL+'/')?route.continue():route.abort());
 await page.setViewportSize({width,height:900});await page.addInitScript(s=>{if(!localStorage.getItem('np-pos.demo.v1'))localStorage.setItem('np-pos.demo.v1',s);},JSON.stringify(fixture));
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/#tickets');const modal=page.locator('#dialog');
 const open=async()=>{await page.getByRole('button',{name:'締め済み履歴を分割表示'}).click();await expect(modal).toBeVisible();};
 await open();await modal.getByRole('button',{name:'保存方式の事前確認'}).click();await expect(modal).toContainText('合計1488 MiB');
 const rules=modal.getByRole('region',{name:'料金・歩合設定の個別閲覧'});
 const choose=async()=>{await rules.locator('[name=ruleSection]').selectOption('menuPriceHistory');await rules.locator('[name=ruleRecordId]').fill('highball');};
 await choose();await rules.locator('[name=ruleEffectiveDate]').fill(future);await rules.getByRole('button',{name:'設定を検索'}).click();
 await expect(rules).toContainText('適用営業日：'+future);await expect(rules.locator('pre')).toContainText('"effectiveValue": 1824');
 await rules.locator('[name=ruleStart]').fill(future);await rules.locator('[name=ruleEnd]').fill(future);await rules.getByRole('button',{name:'設定履歴を一覧'}).click();
 await expect(rules).toContainText('20件を表示');await expect(rules).toContainText('menu-price-version-25');await expect(rules.getByRole('button',{name:'予約を取り消す',exact:true})).toHaveCount(1);
 await rules.getByRole('button',{name:'次の20件'}).click();await expect(rules).toContainText('5件を表示');await expect(rules).not.toContainText('menu-price-version-25');
 await rules.getByRole('button',{name:'版の詳細'}).first().click();await expect(rules.locator('pre')).toContainText('menu-price-version-5');
 await rules.getByRole('button',{name:'設定履歴を一覧'}).click();await expect(rules).toContainText('20件を表示');
 await rules.locator('[name=ruleCancelReason]').fill('料金予定の取消');page.once('dialog',d=>d.accept());await rules.getByRole('button',{name:'予約を取り消す',exact:true}).click();
 await expect(modal).not.toBeVisible();
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('np-pos.demo.v1')));
 expect(saved.menuPriceHistory[0].versions.at(-1)).toMatchObject({kind:'cancel',targetId:'menu-price-version-25',reason:'料金予定の取消'});
 await open();await choose();await rules.locator('[name=ruleEffectiveDate]').fill(future);await rules.getByRole('button',{name:'設定を検索'}).click();
 await expect(rules.locator('pre')).toContainText('"source": "baseline"');await expect(rules.locator('pre')).toContainText('"effectiveValue": '+baseline);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();expect(errors).toEqual([]);
});

test('V15 scoped cloud phone reads only requested settings and cancels a pending version absent from the floor snapshot',async({page,baseURL})=>{
 const uid='scope-rule-admin',storeId='scope-rule-synthetic',actor={id:uid,label:'合成管理者',role:'admin'},at=Date.now(),future=businessDate(at+86400000);
 let canonical=apply(createDemo('closed',at),{type:'saveMenuPrice',menuId:'highball',price:1850,effectiveFrom:future,reason:'クラウド合成予約'},at,actor),revision=30;
 const commands=['open','saveMenuPrice','cancelMenuPrice','saveCalculationSettings','saveCastRateSchedule','cancelCastRateSchedule'];
 const scoped=()=>({revision,historyRevision:21,role:'admin',state:{...canonical,closedDays:[],floorMonthSales:0,menuPriceHistory:canonical.menuPriceHistory.map(b=>({...b,versions:[]}))},liveScope:{commands,closedDates:[],openingCashHints:[],omittedFields:['closedDays','settings.rule-history'],customerProfileMode:true}});
 const calls=[],writes=[];await page.addInitScript(({uid,storeId})=>localStorage.setItem('np-pos.cloud-workspace.v1',JSON.stringify({uid,id:storeId})),{uid,storeId});
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url()),json=(value,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(value)});
  if(u.hostname==='www.gstatic.com'&&u.pathname.endsWith('firebase-app.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:'export const getApps=()=>[];export const initializeApp=()=>({});'});
  if(u.hostname==='www.gstatic.com'&&u.pathname.endsWith('firebase-auth.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:`const user={uid:${JSON.stringify(uid)},email:'scope@example.test',emailVerified:true,getIdToken:async()=> 'test-only'};const auth={currentUser:user};export const getAuth=()=>auth;export const onAuthStateChanged=(auth,fn)=>{queueMicrotask(()=>fn(user));return ()=>{};};`});
  if(u.origin!==baseURL)return route.abort();
  if(u.pathname==='/cloud-config.mjs')return route.fulfill({contentType:'text/javascript',body:`export const cloudConfig={firebase:{projectId:'mock-project',apiKey:'test-only'},apiBase:${JSON.stringify(baseURL+'/_scope-rules')},providers:[]};`});
  if(u.pathname==='/_scope-rules/api/stores')return json({stores:[{id:storeId,name:'料金分割テスト店',role:'admin',hasState:true}]});
  if(u.pathname.endsWith('/events'))return json({kind:'idle',cursor:Number(u.searchParams.get('after'))});
  if(u.pathname.endsWith('/state'))return json(u.searchParams.get('since')===String(revision)?{role:'admin',revision,historyRevision:21,unchanged:true}:scoped());
  if(u.pathname.endsWith('/archive'))return json({revision:21,days:[],unindexedDays:0,nextBefore:null});
  if(u.pathname.endsWith('/ledger'))return json({revision,closedDays:0,historyBytes:2,aggregateBytes:18000000,normalized:true,customerProfileMode:true,configRuleMode:true,targetedConfigRules:true,configRuleBytes:18000000,configRuleMaxBytes:128*1024*1024,configRuleCount:1,configRuleVersionCount:1});
  if(u.pathname.endsWith('/ledger/config-rule')){
   const q=Object.fromEntries(u.searchParams);calls.push(q);expect(q.revision).toBe(String(revision));
   const v=canonical.menuPriceHistory[0].versions[0],base={revision,section:q.section,recordId:q.record,versionId:null};
   if(q.page==='1')return json({...base,page:true,value:{versions:[{id:v.id,ordinal:0,kind:'price',effectiveFrom:future,at:v.at,name:v.name,reason:v.reason,pending:true}],nextBefore:null,start:q.start??null,end:q.end??null,before:null}});
   return json({...base,effectiveDate:q.effectiveDate,value:{effectiveDate:q.effectiveDate,source:'version',versionId:v.id,effectiveValue:v.price,version:v}});
  }
  if(u.pathname.endsWith('/commands')){
   const body=route.request().postDataJSON();expect(body).toMatchObject({expectedRevision:revision,historyRevision:21,liveScope:true});
   writes.push(body.command);canonical=apply(canonical,body.command,Date.now(),actor);revision++;return json(scoped());
  }
  return route.continue();
 });
 await page.setViewportSize({width:390,height:844});await page.goto('/#floor');await expect(page.getByRole('region',{name:'クラウド店舗'}).getByText('料金分割テスト店',{exact:true})).toBeVisible();
 await expect(page.getByText(/料金・歩合は適用中の設定だけを取得/)).toBeVisible();
 await page.getByRole('button',{name:'締め済み履歴を分割表示'}).click();const modal=page.locator('#dialog');
 await modal.getByRole('button',{name:'保存方式の事前確認'}).click();
 const rules=modal.getByRole('region',{name:'料金・歩合設定の個別閲覧'});await expect(rules).toBeVisible();expect(calls).toHaveLength(0);
 await rules.locator('[name=ruleSection]').selectOption('menuPriceHistory');await rules.locator('[name=ruleRecordId]').fill('highball');
 await rules.locator('[name=ruleEffectiveDate]').fill(future);await rules.getByRole('button',{name:'設定を検索'}).click();await expect(rules.locator('pre')).toContainText('"effectiveValue": 1850');
 expect(calls[0]).toMatchObject({section:'menuPriceHistory',record:'highball',effectiveDate:future,revision:'30'});
 await rules.getByRole('button',{name:'設定履歴を一覧'}).click();await expect(rules).toContainText('未適用予約');expect(calls[1]).toMatchObject({page:'1',section:'menuPriceHistory',record:'highball'});
 await rules.locator('[name=ruleCancelReason]').fill('合成予約変更');page.once('dialog',d=>d.accept());await rules.getByRole('button',{name:'予約を取り消す',exact:true}).click();
 await expect(modal).not.toBeVisible();expect(writes).toEqual([{type:'cancelMenuPrice',menuId:'highball',versionId:'menu-price-version-1',reason:'合成予約変更'}]);
 expect(canonical.menuPriceHistory[0].versions.at(-1).kind).toBe('cancel');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});
