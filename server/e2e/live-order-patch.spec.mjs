import {test,expect} from '@playwright/test';
import {apply,businessDate,createDemo,quote,summary} from '../../docs/engine.mjs';
const uid='v3-order-test',storeId='v3-store',actor={id:uid,label:'合成管理者',role:'admin'};
const mib=1024*1024;
const normalStorage={bytes:20*mib,maxBytes:24*mib,warning:true,normalizedHistory:true,normalizedHistoryBytes:8*mib,liveBytes:12*mib,liveMaxBytes:16*mib,historyMaxBytes:16*mib,fullStateMaxBytes:24*mib,fullStateAvailable:true};
async function mockCloud(page,baseURL,{state:stateHandler,commands,archive,ledger,inventory}){
 await page.addInitScript(({uid,storeId})=>localStorage.setItem('np-pos.cloud-workspace.v1',JSON.stringify({uid,id:storeId})),{uid,storeId});
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url()),json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(u.hostname==='www.gstatic.com'&&u.pathname.endsWith('firebase-app.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:'export const getApps=()=>[];export const initializeApp=()=>({});'});
  if(u.hostname==='www.gstatic.com'&&u.pathname.endsWith('firebase-auth.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:`const user={uid:${JSON.stringify(uid)},email:'test@example.test',emailVerified:true,getIdToken:async()=> 'test-only'};const auth={currentUser:user};export const getAuth=()=>auth;export const onAuthStateChanged=(auth,fn)=>{queueMicrotask(()=>fn(user));return ()=>{};};`});
  if(u.origin!==baseURL)return route.abort();if(u.pathname==='/cloud-config.mjs')return route.fulfill({contentType:'text/javascript',body:`export const cloudConfig={firebase:{projectId:'mock-project',apiKey:'test-only'},apiBase:${JSON.stringify(baseURL+'/_v3-test')},providers:[]};`});
  if(u.pathname==='/_v3-test/api/stores')return json({stores:[{id:storeId,name:'分割保存テスト店',role:'admin',hasState:true}]});
  if(u.pathname.endsWith('/events'))return json({kind:'idle',cursor:Number(u.searchParams.get('after'))});
  if(u.pathname.endsWith('/state'))return json(stateHandler(u));
  if(u.pathname.endsWith('/commands'))return commands?json(commands(route.request().postDataJSON())):json({error:{code:'forbidden',message:'閲覧専用'}},403);
  if(u.pathname.endsWith('/inventory-ledger'))return json(inventory(u));
  if(u.pathname.startsWith('/_v3-test/api/')&&u.pathname.includes('/archive'))return json(archive(u));
  if(u.pathname.startsWith('/_v3-test/api/')&&u.pathname.includes('/ledger'))return json(ledger(u));
  return route.continue();
 });
}
function pastDay(){let at=Date.now()-86400000,s=createDemo('closed',at);const step=command=>{s=apply(s,command,at++,actor);};step({type:'open',date:businessDate(at),openingCash:20000});step({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});const id=s.tickets.at(-1).id;step({type:'settle',ticketId:id,payments:[{method:'cash',amount:quote(s,id).remaining}]});step({type:'depart',ticketId:id});step({type:'close',actualCash:summary(s).expectedCash});return s.closedDays[0];}

test('mobile mock-cloud ordinary order accepts a revision-fenced projected patch and continues to use prior history',async({page,baseURL})=>{
 let current=createDemo('live',Date.now()),revision=9;const prior=pastDay();current.closedDays=[prior];const requests=[],orders=[];
 const answer=(u)=>{requests.push(u.searchParams.toString());return u.searchParams.get('since')===String(revision)?{revision,role:'admin',unchanged:true}:{revision,role:'admin',state:current,historyRevision:4,storage:normalStorage};};
 await mockCloud(page,baseURL,{state:answer,commands:body=>{orders.push(body);current=apply(current,body.command,Date.now(),actor);delete current.auditLog;const live={...current};delete live.closedDays;revision++;return {revision,role:'admin',historyRevision:4,storage:normalStorage,liveOrderPatch:{baseRevision:body.expectedRevision,omittedFields:['closedDays'],state:live}};}});
 await page.setViewportSize({width:390,height:844});await page.goto('/#floor');
 await expect(page.getByText('分割保存テスト店',{exact:true}).first()).toBeVisible();
 await expect(page.getByText(/営業・設定 12.0 MiB/)).toBeVisible();
 await page.getByRole('button',{name:/A-01 利用中/}).click();await page.getByRole('button',{name:'注文',exact:true}).click();await page.getByRole('button',{name:'ドリンク',exact:true}).click();await page.locator('button.product[data-id=highball]').click();await page.locator('[name=quantity]').fill('2');await page.getByRole('button',{name:'注文を確定',exact:true}).click();await expect(page.getByRole('dialog')).not.toBeVisible();
 expect(orders).toHaveLength(1);expect(orders[0]).toMatchObject({expectedRevision:9,liveOrderPatch:true,historyRevision:4,allowConcurrentOrder:true});
 await expect(page.locator('.detail')).toContainText('ハイボール');await expect(page.locator('.detail')).toContainText('×2');
 const close=page.getByRole('button',{name:'伝票詳細を閉じる',exact:true});if(await close.isVisible())await close.click();
 await page.getByRole('button',{name:'メニューを開く'}).click();await page.getByRole('navigation',{name:'すべての機能'}).getByRole('button',{name:'日報',exact:true}).click();
 await page.locator('#report-day').selectOption(prior.date);await expect(page.locator('#workspace')).toContainText(prior.date);expect(requests.filter(query=>!query.includes('since=')).length).toBe(1);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});

test('oversize read-only response displays exact archive pages without fake sales or order actions on mobile',async({page,baseURL})=>{
 const storage={...normalStorage,bytes:25*mib,normalizedHistoryBytes:16*mib,liveBytes:9*mib,fullStateAvailable:false};
 const days=Array.from({length:31},(_,n)=>({date:new Date(Date.UTC(2026,9,31)-n*86400000).toISOString().slice(0,10),sales:1000+n,ticketCount:1,guests:1,archiveCount:1,detailsComplete:true}));
 const seen=[];await mockCloud(page,baseURL,{state:()=>({revision:50,role:'admin',state:null,historyReadOnly:true,storage}),archive:u=>{seen.push(u.searchParams.toString());const before=u.searchParams.get('before');const rows=(before?days.filter(d=>d.date<before):days).slice(0,30);return {revision:8,source:'indexed',days:rows,nextBefore:rows.length===30?rows.at(-1).date:null,unindexedDays:0};},ledger:()=>({revision:50,closedDays:null,historyBytes:16*mib,aggregateBytes:25*mib,normalized:true,owner:true,eligible:false,reason:'already-normalized',maxBytes:24*mib,liveBytes:9*mib,liveMaxBytes:16*mib,historyMaxBytes:16*mib,fullStateMaxBytes:24*mib,fullStateAvailable:false}),inventory:()=>({source:'indexed',revision:9,records:[{ordinal:0,movement:{id:'motion1',stockId:'synthetic-only',stockName:'合成の在庫品目',date:'2026-10-31',kind:'purchase',quantity:0.125,unit:'本',unitCost:100,valueChange:12.5}}],nextBefore:null,movementCount:1})});
 await page.setViewportSize({width:390,height:844});await page.goto('/#floor');await expect(page.getByRole('heading',{name:'履歴の閲覧専用'})).toBeVisible();
 await expect(page.getByRole('button',{name:/A-01/})).toHaveCount(0);await expect(page.getByRole('button',{name:'注文',exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'締め済み履歴を分割表示'}).click();const modal=page.locator('#dialog');
 await expect(modal.locator('tbody tr')).toHaveCount(30);await expect(modal).toContainText('ページ 1 ／ 保存版 8');
 await modal.getByRole('button',{name:'次の30件'}).click();await expect(modal.locator('tbody tr')).toHaveCount(1);await expect(modal).toContainText('ページ 2 ／ 保存版 8');
 await modal.getByRole('button',{name:'前の30件'}).click();await expect(modal.locator('tbody tr')).toHaveCount(30);await expect(modal).toContainText('ページ 1 ／ 保存版 8');expect(seen.slice(1).every(value=>value.includes('revision=8'))).toBeTruthy();
 await modal.getByRole('button',{name:'保存方式の事前確認'}).click();await expect(modal).toContainText('営業中・設定等');await expect(modal).toContainText('全体取得は上限を超えています');
 await modal.getByRole('button',{name:'閉じる',exact:true}).click();await page.getByRole('button',{name:'在庫履歴を分割表示',exact:true}).click();await expect(modal).toContainText('合成の在庫品目');await expect(modal.locator('[name=inventoryLedgerStock] option')).toHaveCount(1);
 expect(await modal.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBeTruthy();
});
