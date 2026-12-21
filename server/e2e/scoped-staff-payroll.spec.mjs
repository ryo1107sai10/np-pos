import {test,expect} from '@playwright/test';
import {apply,businessDate,createDemo} from '../../docs/engine.mjs';
import {liveScopeCommands} from '../../docs/live-scope.mjs';
import {getStaffPayrollDraft} from '../../docs/staff-payroll.mjs';
import {projectState} from '../policy.mjs';

test('mobile large-store admin registers internal staff, records wage and attendance, finalizes and prints frozen payroll',async({page,baseURL})=>{
 const uid='scope-staff-test',storeId='scope-staff-store',actor={id:uid,label:'合成管理者',role:'admin'};
 let current=createDemo('closed'),revision=30,role='admin';const commands=[],errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 const date=businessDate(Date.now()-2*86400000),month=date.slice(0,7);
 const visible=()=>({role,revision,historyRevision:21,state:{...projectState({...current,closedDays:[]},role,uid),closedDays:[],floorMonthSales:null},
   liveScope:{commands:role==='admin'?[...liveScopeCommands]:['order','open'],closedDates:[],openingCashHints:[],omittedFields:['closedDays','customers.photo','customers.bottleKeeps.photo']}});
 await page.setViewportSize({width:390,height:844});
 await page.addInitScript(({uid,storeId})=>{localStorage.setItem('np-pos.cloud-workspace.v1',JSON.stringify({uid,id:storeId}));window.print=()=>{window.__printed=document.querySelector('#print-output')?.textContent;};},{uid,storeId});
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url()),json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(url.hostname==='www.gstatic.com'&&url.pathname.endsWith('firebase-app.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:'export const getApps=()=>[];export const initializeApp=()=>({});'});
  if(url.hostname==='www.gstatic.com'&&url.pathname.endsWith('firebase-auth.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:`const user={uid:${JSON.stringify(uid)},email:'synthetic@example.test',emailVerified:true,getIdToken:async()=> 'test-only'};const auth={currentUser:user};export const getAuth=()=>auth;export const onAuthStateChanged=(auth,fn)=>{queueMicrotask(()=>fn(user));return ()=>{};};`});
  if(url.origin!==baseURL)return route.abort();
  if(url.pathname==='/cloud-config.mjs')return route.fulfill({contentType:'text/javascript',body:`export const cloudConfig={firebase:{projectId:'mock-project',apiKey:'test-only'},apiBase:${JSON.stringify(baseURL+'/_scope-staff')},providers:[]};`});
  if(url.pathname==='/_scope-staff/api/stores')return json({stores:[{id:storeId,name:'合成従業員給与',role,hasState:true}]});
  if(url.pathname.endsWith('/events'))return json({kind:'idle',cursor:Number(url.searchParams.get('after'))});
  if(url.pathname.endsWith('/state'))return json(url.searchParams.get('since')===String(revision)?{role,revision,historyRevision:21,unchanged:true}:visible());
  if(url.pathname.endsWith('/commands')){
   const body=route.request().postDataJSON();expect(body.liveScope).toBe(true);expect(body.historyRevision).toBe(21);expect(body.expectedRevision).toBe(revision);expect(role).toBe('admin');
   commands.push(body.command);current=apply(current,body.command,Date.now(),actor);delete current.auditLog;revision++;return json(visible());
  }
  return route.continue();
 });
 await page.goto('/#floor');await expect(page.getByRole('heading',{name:'営業限定モード（履歴は分割取得）'})).toBeVisible();
 await page.getByRole('button',{name:'メニューを開く',exact:true}).click();await page.locator('#workspace-menu summary').filter({hasText:/^スタッフ管理$/}).click();await page.locator('#workspace-menu [data-id=staff-payroll]').click();
 await expect(page.getByText('分割営業モードの従業員専用給与です。',{exact:false})).toBeVisible();
 const modal=page.locator('#dialog');
 const click=async name=>{
  if (['勤務者を登録', '時給を登録・訂正', '計算テンプレート'].includes(name)) {
   const other=page.locator('[data-work-options="staff-payroll"]');
   if (!await other.evaluate(el=>el.open)) await other.locator('summary').first().click();
  }
  await page.getByRole('button',{name,exact:true}).click();
 };
 const confirm=async name=>{await modal.getByRole('button',{name,exact:true}).click();await expect(modal).not.toBeVisible();};
 await click('勤務者を登録');
 await modal.locator('[name=staffName]').fill('合成内勤A');await modal.locator('[name=staffRole]').selectOption('staff');await confirm('勤務者を保存');
 await click('時給を登録・訂正');await modal.locator('[name=staffRateDate]').fill(date);await modal.locator('[name=staffHourlyRate]').fill('2400');await confirm('時給を保存');
 await click('従業員の勤怠を確認');await expect(page.getByText('管理者・マネージャー・スタッフ・体入の勤怠専用です。')).toBeVisible();
 await expect(page.getByRole('button',{name:'勤怠を一括登録・訂正'})).toHaveCount(0);
 await click('勤務を記録');await modal.locator('[name=staffAttendanceDate]').fill(date);await modal.locator('[name=staffClockIn]').fill(date+'T18:00');
 await modal.locator('[name=staffClockOut]').fill(date+'T20:30');await modal.locator('[name=staffBreak]').fill('30');await modal.locator('[name=staffAttendanceReason]').fill('合成勤務');await confirm('勤務を保存');
 await click('従業員の給与・時給');await page.locator('[data-staff-payroll-month]').fill(month);
 await click('下書きを作成');await modal.locator('[name=allowanceLabel]').fill('定額手当');await modal.locator('[name=allowanceAmount]').fill('1000');
 await modal.locator('[name=deductionLabel]').fill('調整控除');await modal.locator('[name=deductionAmount]').fill('300');await confirm('下書きを保存');
 await click('給与を確定');await expect(modal).toContainText('¥5,500');await confirm('確定する');
 const personId=current.staffLabor.people.at(-1).id,frozen=structuredClone(getStaffPayrollDraft(current,personId,month));
 expect(frozen.snapshot.net).toBe(5500);expect(frozen.snapshot.work[0].minutes).toBe(120);
 await expect(page.getByRole('button',{name:'下書きを編集'})).toHaveCount(0);
 await click('A4で印刷');expect(await page.evaluate(()=>window.__printed)).toContain('合成内勤A');
 expect(await page.evaluate(()=>window.__printed)).toContain('5,500');
 await page.evaluate(()=>window.dispatchEvent(new Event('afterprint')));
 await click('計算テンプレート');await expect(modal.locator('[data-action=staff-payroll-template-editor]')).toHaveCount(0);await modal.getByRole('button',{name:'閉じる',exact:true}).click();
 await click('時給を登録・訂正');await modal.locator('[name=staffRateDate]').fill(date);await modal.locator('[name=staffHourlyRate]').fill('3200');await confirm('時給を保存');
 expect(getStaffPayrollDraft(current,personId,month)).toEqual(frozen);
 expect(commands.map(row=>row.type)).toEqual(['saveStaffPerson','saveStaffRate','saveStaffAttendance','saveStaffPayrollDraft','finalizeStaffPayroll','saveStaffRate']);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
 // The manager workspace with the real read projection cannot enter either
 // new admin-only scope page or open the staff payroll action.
 role='manager';await page.reload();await expect(page.getByRole('heading',{name:'営業限定モード（履歴は分割取得）'})).toBeVisible();
 await page.getByRole('button',{name:'メニューを開く',exact:true}).click();await expect(page.locator('#workspace-menu [data-id=staff-payroll]')).toHaveCount(0);await expect(page.locator('#workspace-menu [data-id=attendance]')).toHaveCount(0);
 expect(errors).toEqual([]);
});
