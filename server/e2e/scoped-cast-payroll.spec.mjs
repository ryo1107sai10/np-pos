import {test,expect} from '@playwright/test';
import {apply,createDemo,quote,summary} from '../../docs/engine.mjs';
import {liveScopeCommands} from '../../docs/live-scope.mjs';
import {getPayrollDraft,previewPayroll} from '../../docs/payroll.mjs';
import {projectState} from '../policy.mjs';

test('mobile large-store admin selects a prior month, checks server evidence, finalizes and prints cast payroll; manager cannot open it',async({page,baseURL})=>{
 const uid='scope-cast-test',storeId='scope-cast-store',actor={id:uid,label:'合成管理者',role:'admin'};
 const date='2026-10-10',month='2026-10',castId='cast2';
 let at=Date.parse(date+'T20:00:00+09:00'),current=createDemo('closed',at),revision=30,role='admin',tamper=false;
 const step=command=>{current=apply(current,command,at,actor);at+=10;};
 step({type:'open',date,openingCash:10000});step({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});
 const ticketId=current.tickets[0].id;step({type:'order',ticketId,items:[{menuId:'castDrink',quantity:2,castIds:[castId]}]});
 step({type:'settle',ticketId,payments:[{method:'cash',amount:quote(current,ticketId).remaining}]});step({type:'depart',ticketId});
 step({type:'close',actualCash:summary(current).expectedCash});
 at=Date.parse('2026-11-01T20:00:00+09:00');step({type:'open',date:'2026-11-01',openingCash:10000});step({type:'close',actualCash:summary(current).expectedCash});
 delete current.auditLog;
 const commands=[],errors=[],readRequests=[],historyRevision=21;
 const visible=()=>({role,revision,historyRevision,state:{...projectState({...current,closedDays:[]},role,uid),closedDays:[],floorMonthSales:null},
   liveScope:{commands:role==='admin'?[...liveScopeCommands]:['order','open'],closedDates:current.closedDays.map(row=>row.date),openingCashHints:[],omittedFields:['closedDays','customers.photo','customers.bottleKeeps.photo']}});
 page.on('pageerror',error=>errors.push(error.message));
 await page.setViewportSize({width:390,height:844});
 await page.addInitScript(({uid,storeId})=>{localStorage.setItem('np-pos.cloud-workspace.v1',JSON.stringify({uid,id:storeId}));window.print=()=>{window.__printed=document.querySelector('#print-output')?.textContent;};},{uid,storeId});
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url()),json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(url.hostname==='www.gstatic.com'&&url.pathname.endsWith('firebase-app.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:'export const getApps=()=>[];export const initializeApp=()=>({});'});
  if(url.hostname==='www.gstatic.com'&&url.pathname.endsWith('firebase-auth.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:`const user={uid:${JSON.stringify(uid)},email:'synthetic@example.test',emailVerified:true,getIdToken:async()=> 'test-only'};const auth={currentUser:user};export const getAuth=()=>auth;export const onAuthStateChanged=(auth,fn)=>{queueMicrotask(()=>fn(user));return ()=>{};};`});
  if(url.origin!==baseURL)return route.abort();
  if(url.pathname==='/cloud-config.mjs')return route.fulfill({contentType:'text/javascript',body:`export const cloudConfig={firebase:{projectId:'mock-project',apiKey:'test-only'},apiBase:${JSON.stringify(baseURL+'/_scope-cast')},providers:[]};`});
  if(url.pathname==='/_scope-cast/api/stores')return json({stores:[{id:storeId,name:'合成キャスト給与',role,hasState:true}]});
  if(url.pathname.endsWith('/events'))return json({kind:'idle',cursor:Number(url.searchParams.get('after'))});
  if(url.pathname.endsWith('/state'))return json(url.searchParams.get('since')===String(revision)?{role,revision,historyRevision,unchanged:true}:visible());
  if(url.pathname.endsWith('/ledger/cast-payroll-month')){
    expect(url.searchParams.get('month')).toBe(month);expect(url.searchParams.get('cast')).toBe(castId);
    readRequests.push(url.pathname);const record=getPayrollDraft(current,month,castId),pay=record?.snapshot??previewPayroll(current,{...record,month,castId});
    return json({source:'indexed',month,castId,revision:tamper?revision-1:revision,historyRevision,status:record?.status??'preview',pay});
  }
  if(url.pathname.endsWith('/commands')){
   const body=route.request().postDataJSON();expect(body.liveScope).toBe(true);expect(body.historyRevision).toBe(historyRevision);expect(body.expectedRevision).toBe(revision);expect(role).toBe('admin');
   if(body.command.type==='finalizePayroll')expect(body.command.expectedPayrollRevision).toBe(revision);
   commands.push(body.command);current=apply(current,body.command,Date.now(),actor);delete current.auditLog;revision++;return json(visible());
  }
  return route.continue();
 });
 await page.goto('/#floor');await expect(page.getByRole('heading',{name:'営業限定モード（履歴は分割取得）'})).toBeVisible();
 await page.getByRole('button',{name:'メニューを開く',exact:true}).click();await page.locator('#workspace-menu summary').filter({hasText:/^スタッフ管理$/}).click();await page.locator('#workspace-menu [data-id=payroll]').click();
 await expect(page.getByText('分割営業モードのキャスト給与です。',{exact:false})).toBeVisible();
 await page.locator('[data-payroll-month]').fill(month);await page.locator('[data-payroll-cast]').selectOption(castId);
 const modal=page.locator('#dialog');
 const click=async name=>{
  if (['時給を登録'].includes(name)) {
   const other=page.locator('[data-work-options="cast-payroll"]');
   if (!await other.evaluate(el=>el.open)) await other.locator('summary').first().click();
  }
  await page.getByRole('button',{name,exact:true}).click();
 };
 const confirm=async name=>{await modal.getByRole('button',{name,exact:true}).click();await expect(modal).not.toBeVisible();};
 await click('時給を登録');await modal.locator('[name=payrollRateDate]').fill(date);await modal.locator('[name=payrollHourlyRate]').fill('3000');await confirm('時給を保存');
 await click('下書きを作成');await modal.locator('[name=workDate]').fill(date);await modal.locator('[name=workMinutes]').fill('120');
 await modal.getByRole('button',{name:'手当を追加'}).click();
 await modal.locator('[name=allowanceLabel]').fill('合成手当');await modal.locator('[name=allowanceAmount]').fill('1000');
 await confirm('下書きを保存');
 expect(getPayrollDraft(current,month,castId).work).toEqual([{date,minutes:120}]);await expect(page.getByRole('button',{name:'給与を確定',exact:true})).toHaveCount(0);
 tamper=true;await click('給与を最新データで集計');await expect(page.getByText('給与月の集計結果を確認できませんでした。')).toBeVisible();
 await expect(page.getByRole('button',{name:'給与を確定',exact:true})).toHaveCount(0);
 tamper=false;await click('給与を最新データで集計');const pay=previewPayroll(current,getPayrollDraft(current,month,castId));
 expect(pay.commission).toBeGreaterThan(0);
 await expect(page.getByRole('button',{name:'給与を確定',exact:true})).toBeVisible();
 await click('給与を確定');await expect(modal).toContainText(pay.net.toLocaleString('ja-JP'));await confirm('確定して明細を保存');
 const frozen=structuredClone(getPayrollDraft(current,month,castId));expect(frozen.status).toBe('final');expect(frozen.snapshot).toEqual(pay);
 await click('支給明細を印刷・PDF保存');expect(await page.evaluate(()=>window.__printed)).toContain(pay.net.toLocaleString('ja-JP'));
 await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')));
 await click('時給を登録');await modal.locator('[name=payrollRateDate]').fill(date);await modal.locator('[name=payrollHourlyRate]').fill('4200');await confirm('時給を保存');
 expect(getPayrollDraft(current,month,castId)).toEqual(frozen);
 expect(commands.map(row=>row.type)).toEqual(['savePayrollRate','savePayrollDraft','finalizePayroll','savePayrollRate']);expect(readRequests).toHaveLength(2);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
 role='manager';await page.reload();await expect(page.getByRole('heading',{name:'営業限定モード（履歴は分割取得）'})).toBeVisible();
 await page.getByRole('button',{name:'メニューを開く',exact:true}).click();await expect(page.locator('#workspace-menu [data-id=payroll]')).toHaveCount(0);
 expect(errors).toEqual([]);
});
