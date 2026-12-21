import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {apply,businessDate,createDemo,quote,summary} from '../../docs/engine.mjs';
import {buildScopedAccounting} from '../../docs/scoped-accounting.mjs';
function fixture(){
 const at=Date.now()-86400000,date=businessDate(at);let state=createDemo('closed',at);
 const step=command=>state=apply(state,command,at);
 step({type:'open',date,openingCash:20000});step({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});
 const ticketId=state.tickets[0].id;step({type:'settle',ticketId,payments:[{method:'cash',amount:quote(state,ticketId).remaining}]});step({type:'depart',ticketId});
 step({type:'recordCashMovement',kind:'expense',category:'supplies',amount:300,reason:'隔離の備品費',destination:'取引先'});
 step({type:'close',actualCash:summary(state).expectedCash});
 return {state,date};
}
async function openRange(page,date){
 await page.getByRole('button',{name:'メニューを開く',exact:true}).click();await page.locator('#workspace-menu summary').filter({hasText:/^分析・レポート$/}).click();await page.locator('[data-action=archive-accounting-open]').click();
 const modal=page.locator('#dialog');await modal.locator('[name=archiveAccountingStart]').fill(date);await modal.locator('[name=archiveAccountingEnd]').fill(date);return modal;
}
test('mobile demo reconciles closed-day freee journal and cash export, excludes open days and clears stale format',async({page,baseURL})=>{
 const {state,date}=fixture(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));await page.route('**/*',r=>r.request().url().startsWith(baseURL+'/')?r.continue():r.abort());
 await page.setViewportSize({width:390,height:844});await page.addInitScript(state=>localStorage.setItem('np-pos.demo.v1',JSON.stringify(state)),state);
 await page.goto('/#floor');const modal=await openRange(page,date);
 await modal.locator('[name=archiveAccountingFormat]').selectOption('tickets');
 await modal.getByRole('button',{name:'対象期間を照合'}).click();await expect(modal).toContainText('仕訳売上差引額');await expect(modal).toContainText('¥6,600');
 const [csv]=await Promise.all([page.waitForEvent('download'),modal.getByRole('button',{name:'照合済みCSVを書き出す'}).click()]);
 const text=await readFile(await csv.path(),'utf8');expect(text).toContain('[表題行]');expect(text).not.toContain('売掛');
 // Editing the request without loading a new result must invalidate download.
 await modal.locator('[name=archiveAccountingFormat]').selectOption('cash');await modal.getByRole('button',{name:'照合済みCSVを書き出す'}).click();await expect(modal).toContainText('再度照合');
 await modal.getByRole('button',{name:'対象期間を照合'}).click();await expect(modal).toContainText('¥300');
 const [cash]=await Promise.all([page.waitForEvent('download'),modal.getByRole('button',{name:'照合済みCSVを書き出す'}).click()]);
 expect(await readFile(await cash.path(),'utf8')).toContain('隔離の備品費');expect(await modal.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBeTruthy();expect(errors).toEqual([]);
});
test('mobile scoped cloud accounting range sends exact revision and rejects a mismatched returned journal total',async({page,baseURL})=>{
 const {state,date}=fixture(),uid='scoped-account-admin',storeId='account-range-shop',requests=[];
 const rev=30,historyRevision=20;let bad=false;
 const scope=()=>({role:'admin',revision:rev,historyRevision,state:{...state,closedDays:[],floorMonthSales:null},liveScope:{commands:['open','order'],closedDates:[date],openingCashHints:[]}});
 await page.addInitScript(({uid,storeId})=>localStorage.setItem('np-pos.cloud-workspace.v1',JSON.stringify({uid,id:storeId})),{uid,storeId});
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url()),json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(url.hostname==='www.gstatic.com'&&url.pathname.endsWith('firebase-app.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:'export const getApps=()=>[];export const initializeApp=()=>({});'});
  if(url.hostname==='www.gstatic.com'&&url.pathname.endsWith('firebase-auth.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:`const user={uid:${JSON.stringify(uid)},email:'synthetic@example.test',emailVerified:true,getIdToken:async()=> 'test-only'};const auth={currentUser:user};export const getAuth=()=>auth;export const onAuthStateChanged=(a,fn)=>{queueMicrotask(()=>fn(user));return ()=>{};};`});
  if(url.origin!==baseURL)return route.abort();
  if(url.pathname==='/cloud-config.mjs')return route.fulfill({contentType:'text/javascript',body:`export const cloudConfig={firebase:{projectId:'mock-project',apiKey:'test-only'},apiBase:${JSON.stringify(baseURL+'/_scope-accounting')},providers:[]};`});
  if(url.pathname.endsWith('/api/stores'))return json({stores:[{id:storeId,name:'会計CSV分割試験店',role:'admin',hasState:true}]});
  if(url.pathname.endsWith('/events'))return json({kind:'idle',cursor:rev});
  if(url.pathname.endsWith('/state'))return json(scope());
  if(url.pathname.endsWith('/ledger/accounting-range')){
   requests.push(Object.fromEntries(url.searchParams));
   const result=buildScopedAccounting(state,{start:date,end:date,format:url.searchParams.get('format')},{source:'indexed',revision:rev,historyRevision,storeId,storeName:'会計CSV分割試験店'});
   return json(bad?{...result,journalSales:result.journalSales+1}:result);
  }
  if(url.pathname.startsWith('/_scope-accounting/'))return json({error:{code:'not-found',message:'試験対象外'}},404);
  return route.continue();
 });
 await page.setViewportSize({width:390,height:844});await page.goto('/#floor');await expect(page.getByRole('heading',{name:'営業限定モード（履歴は分割取得）'})).toBeVisible();
 const modal=await openRange(page,date);await modal.getByRole('button',{name:'対象期間を照合'}).click();await expect(modal).toContainText('¥6,600');
 expect(requests[0]).toEqual({start:date,end:date,format:'daily',revision:'30'});
 bad=true;await modal.getByRole('button',{name:'対象期間を照合'}).click();await expect(modal).toContainText('取得結果を確認できませんでした');
 await expect(modal.getByRole('button',{name:'照合済みCSVを書き出す'})).toHaveCount(0);
});
