import {test,expect} from '@playwright/test';
import {apply,businessDate,createDemo} from '../../docs/engine.mjs';
import {demoClosedLedgerPage} from '../../docs/archive-history-ui.mjs';
import {liveScopeCommands} from '../../docs/live-scope.mjs';
const uid='scope-register-admin',storeId='scope-register-store',actor={id:uid,label:'合成管理者',role:'admin'};
test('mobile scoped archived register correction uses fresh ledger header, denomination values and exact revision',async({page,baseURL})=>{
 let revision=30,historyRevision=25,at=Date.now()-86400000,current=createDemo('closed',at),date=businessDate(at),commands=[];current=apply(current,{type:'open',date,openingCash:20000},at++,actor);current=apply(current,{type:'close',actualCash:20000,cashDenominations:{'10000':2}},at++,actor);
 const reads=[];
 const result=()=>{
  const row=current.closedDays[0];
  const todayReport={date,status:'closed',sales:row.sales,tickets:row.tickets,guests:row.guests,cash:row.payments.cash,card:row.payments.card,qr:row.payments.qr,
    cashIn:row.cashIn,cashOut:row.cashOut,expenses:row.expenses,openingCash:row.openingCash,expectedCash:row.expectedCash,actualCash:row.actualCash,discrepancy:row.discrepancy};
  return {role:'admin',revision,historyRevision,state:{...current,closedDays:[],floorMonthSales:null},liveScope:{commands:[...liveScopeCommands],todayReport,closedDates:[date],openingCashHints:[{date,actualCash:row.actualCash}]}};
 };
 await page.addInitScript(({uid,storeId})=>localStorage.setItem('np-pos.cloud-workspace.v1',JSON.stringify({uid,id:storeId})),{uid,storeId});
 await page.route('**/*',async route=>{const u=new URL(route.request().url()),json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(u.hostname==='www.gstatic.com'&&u.pathname.endsWith('firebase-app.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:'export const getApps=()=>[];export const initializeApp=()=>({});'});
  if(u.hostname==='www.gstatic.com'&&u.pathname.endsWith('firebase-auth.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:`const user={uid:${JSON.stringify(uid)},email:'test@example.test',emailVerified:true,getIdToken:async()=> 'test-only'};const auth={currentUser:user};export const getAuth=()=>auth;export const onAuthStateChanged=(auth,fn)=>{queueMicrotask(()=>fn(user));return ()=>{};};`});
  if(u.origin!==baseURL)return route.abort();if(u.pathname==='/cloud-config.mjs')return route.fulfill({contentType:'text/javascript',body:`export const cloudConfig={firebase:{projectId:'mock-project',apiKey:'test-only'},apiBase:${JSON.stringify(baseURL+'/_scope-register')},providers:[]};`});
  if(u.pathname==='/_scope-register/api/stores')return json({stores:[{id:storeId,name:'実残高訂正テスト店',role:'admin',hasState:true}]});
  if(u.pathname.endsWith('/events'))return json({kind:'idle',cursor:Number(u.searchParams.get('after'))});
  if(u.pathname.endsWith('/state'))return json(result());
  if(u.pathname.endsWith('/commands')){const body=route.request().postDataJSON();commands.push(body);expect(body.expectedRevision).toBe(revision);expect(body.historyRevision).toBe(historyRevision);current=apply(current,body.command,Date.now(),actor);delete current.auditLog;revision++;if(body.command.type==='correctRegisterCount')historyRevision=revision;return json(result());}
  if(u.pathname.includes('/ledger/')){
   reads.push(u.searchParams.get('kind'));return json({...demoClosedLedgerPage(current,{date:u.pathname.split('/').at(-1),kind:u.searchParams.get('kind')}),source:'indexed',revision:historyRevision});
  }
  return route.continue();});
 await page.setViewportSize({width:390,height:844});await page.goto('/#floor');const modal=page.locator('#dialog');await expect(page.getByRole('heading',{name:'営業限定モード（履歴は分割取得）'})).toBeVisible();
 const menu=page.locator('#workspace-menu');
 await page.getByRole('button',{name:'メニューを開く',exact:true}).click();
 await menu.getByRole('searchbox',{name:'機能を検索'}).fill('レジ締め');
 await menu.getByRole('button',{name:'レジ締め',exact:true}).click();
 const workspace=page.getByRole('region',{name:'締め履歴',exact:true});
 await workspace.getByLabel('営業日で絞り込む').fill(date);await workspace.getByRole('button',{name:date+'の締め結果を確認',exact:true}).click();
 const history=modal.locator('[data-register-day]'),action=modal.getByRole('button',{name:'実残高を訂正',exact:true});
 await expect(history).toContainText('¥20,000');await expect(action).not.toBeVisible();
 await history.locator('summary').click();await action.click();
 await expect(modal.getByRole('heading',{name:'閉店時の実残高を訂正'})).toBeVisible();
 await expect(modal.locator('[name=countByDenomination]')).toBeChecked();await expect(modal.locator('[data-cash-denomination="10000"]')).toHaveValue('2');
 await modal.locator('[data-cash-denomination="10000"]').fill('1');await modal.locator('[data-cash-denomination="5000"]').fill('1');
 await modal.locator('[name=reason]').fill('現金の枚数を再確認');await modal.getByRole('button',{name:'訂正を保存',exact:true}).click();
 await expect(history).toContainText('¥15,000');await expect(history).toContainText('−¥5,000');
 expect(reads).toEqual(['day','day']);expect(current.closedDays[0].actualCash).toBe(15000);
 expect(current.closedDays[0].closeEvidence.original.actualCash).toBe(20000);
 await modal.getByRole('button',{name:'閉じる',exact:true}).click();

 async function ownerMenu(action){await page.getByRole('button',{name:'メニューを開く',exact:true}).click();await page.locator('#workspace-menu').getByRole('searchbox',{name:'機能を検索'}).fill(action==='menu-price-settings'?'適用日別のメニュー料金':'税・サービス料');await page.locator(`[data-action=${action}]`).click();}
 const future=businessDate(Date.now()+86400000),oldPrice=current.menu.find(row=>row.id==='highball').price;
 await ownerMenu('menu-price-settings');await modal.locator('[name=priceScheduleMenu]').selectOption('highball');await modal.locator('[name=priceScheduleDate]').fill(future);await modal.locator('[name=priceScheduleAmount]').fill('1999');await modal.locator('[name=reason]').fill('適用日予約');await modal.getByRole('button',{name:'料金の適用日を保存',exact:true}).click();await expect(modal).not.toBeVisible();expect(current.menu.find(row=>row.id==='highball').price).toBe(oldPrice);
 await ownerMenu('menu-price-settings');await modal.locator('[name=priceScheduleMenu]').selectOption('highball');await modal.getByText(/将来適用予定/).click();await modal.getByRole('button',{name:'予約を取り消す',exact:true}).click();await modal.locator('[name=reason]').fill('改定延期');await modal.getByRole('button',{name:'予約を取り消す',exact:true}).click();await expect(modal).not.toBeVisible();
 await ownerMenu('calculation-settings');await modal.locator('[name=calculationEffectiveFrom]').fill(future);await modal.locator('[name=serviceRate]').fill('12.3');await modal.locator('[name=reason]').fill('将来の料率変更');await modal.getByRole('button',{name:'計算設定を保存',exact:true}).click();await expect(modal).not.toBeVisible();
 expect(commands.map(row=>row.command.type)).toEqual(['correctRegisterCount','saveMenuPrice','cancelMenuPrice','saveCalculationSettings']);expect(commands.slice(1).every(row=>row.liveScope===true&&row.historyRevision===31)).toBeTruthy();expect(current.calculationRuleHistory.versions[0].settings.serviceRateBps).toBe(1230);expect(current.menuPriceHistory[0].versions.map(row=>row.kind)).toEqual(['price','cancel']);

});
