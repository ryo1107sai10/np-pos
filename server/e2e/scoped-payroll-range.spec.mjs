import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {createLaborDemo} from '../../docs/phase-two-demo.mjs';

test('mobile admin demo can date-filter combined payroll reference and export CSV without mutating payroll',async({page,baseURL})=>{
  await page.route('**/*',route=>route.request().url().startsWith(baseURL+'/')?route.continue():route.abort());
  await page.setViewportSize({width:390,height:844});
  const now=Date.parse('2026-11-16T23:00:00+09:00');
  const state=createLaborDemo(now);
  await page.addInitScript(saved=>{if(!localStorage.getItem('np-pos.demo.v1'))localStorage.setItem('np-pos.demo.v1',saved);},JSON.stringify(state));
  await page.goto('/#floor');
  const stored=await page.evaluate(()=>localStorage.getItem('np-pos.demo.v1'));
  await page.getByRole('button',{name:'メニューを開く',exact:true}).click();
  await page.locator('#workspace-menu summary').filter({hasText:/^スタッフ管理$/}).click();await page.locator('[data-action=archive-payroll-range-open]').click();
  const modal=page.locator('#dialog');
  await modal.locator('[name=archivePayrollStart]').fill('2026-11-01');
  await modal.locator('[name=archivePayrollEnd]').fill('2026-11-30');
  await modal.getByRole('button',{name:'給与期間を集計'}).click();
  await expect(modal.locator('tbody')).toContainText('森');
  await expect(modal.locator('tbody')).toContainText('時給未登録');
  await expect(modal).toContainText('確定・振込は実行しません');
  await expect(modal.locator('tbody')).toContainText('¥23,400');
  await expect(modal).not.toContainText('売掛');
  const [download]=await Promise.all([page.waitForEvent('download'),modal.getByRole('button',{name:'給与期間CSVを書き出す'}).click()]);
  const csv=await readFile(await download.path(),'utf8');
  expect(csv).toContain('森');expect(csv).toContain('期間参考額（給与確定明細ではありません）');
  await modal.locator('[name=archivePayrollKind]').selectOption('staff');
  await modal.getByRole('button',{name:'給与期間を集計'}).click();
  await expect(modal.locator('tbody')).toContainText('従業員');await expect(modal.locator('tbody')).not.toContainText('キャスト');
  expect(await page.evaluate(()=>JSON.parse(localStorage.getItem('np-pos.demo.v1')).payroll)).toEqual(JSON.parse(stored).payroll);
  expect(await modal.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBeTruthy();
});

test('cloud live-scope workspace fetches exact selected payroll report only and rejects invalid response',async({page,baseURL})=>{
  const {liveScopeCommands}=await import('../../docs/live-scope.mjs');
  const {buildScopedPayrollRange}=await import('../../docs/scoped-payroll-range.mjs');
  const uid='scoped-payroll-admin-test',storeId='scoped-payroll-store-test',revision=25,historyRevision=21;
  const state=createLaborDemo(Date.parse('2026-11-16T23:00:00+09:00'));
  const expected=buildScopedPayrollRange(state,{start:'2026-11-01',end:'2026-11-30',kind:'all'},'indexed',revision,historyRevision),queries=[];
  delete state.auditLog;
  const visible={...state,closedDays:[],floorMonthSales:null};
  // The displayed live work state intentionally excludes closed history and
  // payroll master. Period payroll must fetch its own exact server result.
  delete visible.payroll;delete visible.staffPayroll;delete visible.staffLabor;delete visible.attendances;
  await page.addInitScript(({uid,storeId})=>localStorage.setItem('np-pos.cloud-workspace.v1',JSON.stringify({uid,id:storeId})),{uid,storeId});
  await page.route('**/*',async route=>{
    const u=new URL(route.request().url()),json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
    if(u.hostname==='www.gstatic.com'&&u.pathname.endsWith('firebase-app.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:'export const getApps=()=>[];export const initializeApp=()=>({});'});
    if(u.hostname==='www.gstatic.com'&&u.pathname.endsWith('firebase-auth.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:`const user={uid:${JSON.stringify(uid)},email:'test@example.test',emailVerified:true,getIdToken:async()=> 'test-only'};const auth={currentUser:user};export const getAuth=()=>auth;export const onAuthStateChanged=(auth,fn)=>{queueMicrotask(()=>fn(user));return ()=>{};};`});
    if(u.origin!==baseURL)return route.abort();
    if(u.pathname==='/cloud-config.mjs')return route.fulfill({contentType:'text/javascript',body:`export const cloudConfig={firebase:{projectId:'mock-project',apiKey:'test-only'},apiBase:${JSON.stringify(baseURL+'/_scope-payroll')},providers:[]};`});
    if(u.pathname==='/_scope-payroll/api/stores')return json({stores:[{id:storeId,name:'給与分割合成店舗',role:'admin',hasState:true}]});
    if(u.pathname.endsWith('/events'))return json({kind:'idle',cursor:Number(u.searchParams.get('after'))});
    if(u.pathname.endsWith('/state'))return json({role:'admin',revision,historyRevision,state:visible,liveScope:{commands:[...liveScopeCommands],closedDates:state.closedDays.map(day=>day.date),openingCashHints:[]}});
    if(u.pathname.endsWith('/ledger/payroll-range')){
      const {start,end,kind}=Object.fromEntries(u.searchParams);queries.push({start,end,kind});
      if(kind==='all')return json(expected);
      const result=buildScopedPayrollRange(state,{start,end,kind},'indexed',revision,historyRevision);
      result.rows[0].net=999999;return json(result);
    }
    return route.continue();
  });
  await page.setViewportSize({width:390,height:844});await page.goto('/#floor');
  await expect(page.getByRole('heading',{name:'営業限定モード（履歴は分割取得）'})).toBeVisible();
  const modal=page.locator('#dialog');
  await page.getByRole('button',{name:'日付指定の給与集計',exact:true}).click();
  await modal.locator('[name=archivePayrollStart]').fill('2026-11-01');await modal.locator('[name=archivePayrollEnd]').fill('2026-11-30');
  await modal.getByRole('button',{name:'給与期間を集計'}).click();
  await expect(modal.locator('tbody')).toContainText('¥23,400');
  await expect(modal.locator('tbody')).toContainText('森');
  await expect(modal.locator('tfoot')).toContainText('従業員合計');
  await expect(modal).toContainText('保存版 25');
  expect(queries).toEqual([{start:'2026-11-01',end:'2026-11-30',kind:'all'}]);
  await modal.locator('[name=archivePayrollKind]').selectOption('staff');await modal.getByRole('button',{name:'給与期間を集計'}).click();
  await expect(modal.getByRole('alert')).toContainText('集計結果を確認できませんでした');
  await expect(modal.getByRole('button',{name:'給与期間CSVを書き出す'})).toHaveCount(0);
  await expect(modal.locator('tbody')).toHaveCount(0);
});
