import {test,expect} from '@playwright/test';
import {apply,businessDate,createDemo,summary} from '../../docs/engine.mjs';
import {archivePage,buildArchiveProjection} from '../../docs/archive-history.mjs';
import {demoClosedLedgerPage} from '../../docs/archive-history-ui.mjs';
import {liveScopeCommands} from '../../docs/live-scope.mjs';
const uid='archived-cash-admin',storeId='archived-cash-store',actor={id:uid,label:'合成管理者',role:'admin'};
function fixture(){
 let at=Date.now()-86400000,current=createDemo('closed',at);const step=command=>current=apply(current,command,at++,actor);
 step({type:'open',date:businessDate(at),openingCash:20000});step({type:'recordCashMovement',kind:'expense',category:'transport',amount:500,reason:'交通費'});
 step({type:'recordStockOperation',kind:'purchase',stockId:'soda',quantity:2,unitCost:50,reason:'仕入入庫',cashPayment:{amount:100,destination:'仕入先'}});
 step({type:'close',actualCash:summary(current).expectedCash});return current;
}
for(const scoped of [false,true])test(`mobile ${scoped?'scoped cloud':'demo'} archived cash edit and void preserves original close evidence`,async({page,baseURL})=>{
 let current=fixture(),revision=30,historyRevision=25;const date=current.day.date,target=current.closedDays[0].cashMovements[0].id,requests=[],ledgerReads=[],original=current.closedDays[0].expectedCash;
 const result=()=>{
  const day=current.closedDays[0];
  const {sales,tickets,guests,cashIn,cashOut,expenses,openingCash,expectedCash,actualCash,discrepancy}=day;
  const todayReport={date,status:'closed',sales,tickets,guests,...day.payments,cashIn,cashOut,expenses,openingCash,expectedCash,actualCash,discrepancy,cashMovementCount:day.cashMovements.length};
  return {role:'admin',revision,historyRevision,state:{...current,closedDays:[],floorMonthSales:null},liveScope:{commands:[...liveScopeCommands],closedDates:[date],openingCashHints:[{date,actualCash}],todayReport}};
 };
 if(!scoped){
  await page.addInitScript(snapshot=>{if(!localStorage.getItem('np-pos.demo.v1'))localStorage.setItem('np-pos.demo.v1',snapshot);},JSON.stringify(current));
  await page.route('**/*',route=>route.request().url().startsWith(baseURL+'/')?route.continue():route.abort());
 }else{
  await page.addInitScript(({uid,storeId})=>localStorage.setItem('np-pos.cloud-workspace.v1',JSON.stringify({uid,id:storeId})),{uid,storeId});
  await page.route('**/*',async route=>{
   const u=new URL(route.request().url()),json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
   if(u.hostname==='www.gstatic.com'&&u.pathname.endsWith('firebase-app.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:'export const getApps=()=>[];export const initializeApp=()=>({});'});
   if(u.hostname==='www.gstatic.com'&&u.pathname.endsWith('firebase-auth.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:`const user={uid:${JSON.stringify(uid)},email:'test@example.test',emailVerified:true,getIdToken:async()=> 'test-only'};const auth={currentUser:user};export const getAuth=()=>auth;export const onAuthStateChanged=(auth,fn)=>{queueMicrotask(()=>fn(user));return ()=>{};};`});
   if(u.origin!==baseURL)return route.abort();
   if(u.pathname==='/cloud-config.mjs')return route.fulfill({contentType:'text/javascript',body:`export const cloudConfig={firebase:{projectId:'mock-project',apiKey:'test-only'},apiBase:${JSON.stringify(baseURL+'/_scope-archived-cash')},providers:[]};`});
   if(u.pathname==='/_scope-archived-cash/api/stores')return json({stores:[{id:storeId,name:'締め済み入出金テスト店',role:'admin',hasState:true}]});
   if(u.pathname.endsWith('/events'))return json({kind:'idle',cursor:Number(u.searchParams.get('after'))});
   if(u.pathname.endsWith('/state'))return json(result());
   if(u.pathname.endsWith('/commands')){const body=route.request().postDataJSON();requests.push(body);expect(body.expectedRevision).toBe(revision);expect(body.historyRevision).toBe(historyRevision);current=apply(current,body.command,Date.now(),actor);delete current.auditLog;revision++;historyRevision=revision;return json(result());}
   if(u.pathname.endsWith('/archive')||u.pathname.includes('/archive/')){const day=u.pathname.endsWith('/archive')?null:u.pathname.split('/').at(-1);return json({...archivePage(buildArchiveProjection(current),{date:day,limit:30}),source:'indexed',revision:historyRevision});}
   if(u.pathname.includes('/ledger/')){
    const kind=u.searchParams.get('kind');ledgerReads.push(kind);
    return json({...demoClosedLedgerPage(current,{date:u.pathname.split('/').at(-1),kind,record:Number(u.searchParams.get('record'))}),source:'indexed',revision:historyRevision});
   }
   return route.continue();
  });
 }
 await page.setViewportSize({width:390,height:844});await page.goto(scoped?'/#floor':'/#tickets');const modal=page.locator('#dialog');
 if(scoped)await expect(page.getByRole('heading',{name:'営業限定モード（履歴は分割取得）'})).toBeVisible();
 async function showLedger(){
   await page.getByRole('button',{name:'締め済み履歴を分割表示',exact:true}).click();await modal.getByRole('button',{name:date,exact:true}).click();await modal.getByRole('button',{name:'会計・注文明細を確認'}).click();await expect(modal.getByRole('heading',{name:'締め済み日の入出金明細'})).toBeVisible();
 }
 await showLedger();const cashRow=modal.locator(`[data-cash-row="${target}"]`);
 await expect(modal.locator('[data-cash-row] summary')).toHaveCount(1);
 await cashRow.locator('summary').click();
 await modal.getByRole('button',{name:'訂正',exact:true}).click();await expect(modal.getByRole('heading',{name:'締め済み入出金を訂正'})).toBeVisible();
 await modal.locator('[name=cashAmount]').fill('800');await modal.locator('[name=reason]').fill('精算書で確認');await modal.locator('[name=cashCorrectionReason]').fill('額の誤記');await modal.getByRole('button',{name:'訂正を保存'}).click();await expect(modal).not.toBeVisible();
 await showLedger();await expect(modal).toContainText('800');await expect(modal).toContainText('精算書で確認');
 await cashRow.locator('summary').click();
 await modal.getByRole('button',{name:'取消',exact:true}).click();await modal.locator('[name=cashCorrectionReason]').fill('重複記録');await modal.getByRole('button',{name:'取消を確定'}).click();await expect(modal).not.toBeVisible();
 await showLedger();await expect(modal).toContainText('取消済み ／ 重複記録');await expect(modal.getByRole('button',{name:'訂正',exact:true})).toHaveCount(0);
 if(scoped){
  expect(requests.map(row=>row.command.type)).toEqual(['editArchivedCashMovement','voidArchivedCashMovement']);
  expect(requests.every(row=>row.liveScope&&row.command.archiveDate===date&&row.command.movementId===target)).toBeTruthy();
  await modal.getByRole('button',{name:'閉じる',exact:true}).click();
  await page.goto('/#cash');
  await page.locator('[data-work-options=cash-period] > summary').click();
  const priorReads=ledgerReads.length;
  await page.getByRole('button',{name:'日付の明細を確認',exact:true}).click();
  await expect(modal.getByRole('heading',{name:'締め済み日の入出金明細'})).toBeVisible();
  await modal.getByRole('searchbox',{name:'理由や区分で検索'}).fill('重複記録');
  await expect(modal.locator('[data-cash-row]')).toHaveCount(1);
  expect(ledgerReads.slice(priorReads)).toEqual(['day']);
 }
 else current=JSON.parse(await page.evaluate(()=>localStorage.getItem('np-pos.demo.v1')));
 expect(current.closedDays[0].expectedCash).toBe(original+500);expect(current.closedDays[0].closeEvidence.adjustments).toHaveLength(2);
 expect(await modal.evaluate(e=>e.scrollWidth<=e.clientWidth)).toBeTruthy();
});
