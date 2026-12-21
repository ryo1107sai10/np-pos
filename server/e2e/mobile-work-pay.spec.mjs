import {test,expect} from '@playwright/test';
import {createLaborDemo} from '../../docs/phase-two-demo.mjs';

test('mobile work screen starts with attendance and keeps corrections and payroll settings behind Other',async({page,baseURL})=>{
  await page.route('**/*',route=>route.request().url().startsWith(baseURL+'/')?route.continue():route.abort());
  const now=Date.now();
  const state=createLaborDemo(now);
  const manager=state.staffLabor.people.find(row=>row.name==='佐伯');
  const staff=state.staffLabor.people.find(row=>row.name==='森');
  const today=new Date(now+32_400_000).toISOString().slice(0,16);
  await page.addInitScript(state=>{if(!localStorage.getItem('np-pos.demo.v1'))localStorage.setItem('np-pos.demo.v1',JSON.stringify(state));},state);
  await page.setViewportSize({width:320,height:800});
  await page.goto('/#attendance');

  const todayCard=page.getByRole('region',{name:'今日の出勤状況'});
  const modal=page.locator('#dialog');
  const confirm=async(name)=>{
    await modal.getByRole('button',{name,exact:true}).click();
    await expect(modal).not.toBeVisible();
  };
  await expect(todayCard).toBeVisible();
  await expect(page.getByRole('button',{name:'勤怠を一括登録・訂正',exact:true})).toHaveCount(0);
  await todayCard.getByRole('button',{name:'勤務を記録',exact:true}).click();
  await modal.locator('[name=staffAttendancePerson]').selectOption(manager.id);
  await modal.locator('[name=staffClockIn]').fill(today);
  await modal.locator('[name=staffAttendanceReason]').fill('スマホから勤務を記録');
  await confirm('勤務を保存');
  await expect(todayCard).toContainText('1名');

  const row=page.locator('.work-attendance-list > li').filter({hasText:'佐伯'}).first();
  await expect(row).toContainText('勤務中');
  await expect(row.getByRole('button',{name:'勤務を訂正',exact:true})).toHaveCount(0);
  await row.locator('summary').click();
  await expect(row.getByRole('button',{name:'勤務を訂正',exact:true})).toBeVisible();

  await page.getByRole('button',{name:'従業員の給与・時給',exact:true}).click();
  const filter=page.getByRole('region',{name:'給与の対象'});
  await filter.getByRole('searchbox',{name:'名前で絞り込む'}).fill(' 森 ');
  await expect(filter.getByRole('status')).toContainText('候補 1人');
  await filter.getByRole('combobox',{name:'勤務者'}).selectOption('staff:'+staff.id);
  const record=state.staffPayroll.records.find(row=>row.personId===staff.id);
  await filter.locator('[data-staff-payroll-month]').fill(record.month);
  await expect(page.getByRole('heading',{name:'森の確定明細',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'計算テンプレート',exact:true})).toHaveCount(0);
  await page.locator('[data-work-options=staff-payroll] > summary').click();
  await expect(page.getByRole('button',{name:'計算テンプレート',exact:true})).toBeVisible();
  await expect(filter.getByRole('button',{name:'日付指定で集計',exact:true})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});

test('self-service puts the actual punch ahead of private payslips on a phone',async({page,baseURL})=>{
  await page.route('**/*',route=>route.request().url().startsWith(baseURL+'/')?route.continue():route.abort());
  await page.addInitScript(state=>{if(!localStorage.getItem('np-pos.demo.v1'))localStorage.setItem('np-pos.demo.v1',JSON.stringify(state));},createLaborDemo());
  await page.setViewportSize({width:390,height:844});
  await page.goto('/#floor');
  await page.getByRole('button',{name:'メニューを開く',exact:true}).click();
  await page.locator('#workspace-menu').getByRole('button',{name:'サンプル操作',exact:true}).click();
  await page.locator('#dialog').getByRole('button',{name:'スタッフで試す',exact:true}).click();
  await page.goto('/#staff-payroll-own');
  const card=page.getByRole('region',{name:'今日の打刻'});
  await expect(card.getByRole('button',{name:'出勤する',exact:true})).toBeVisible();
  await card.getByRole('button',{name:'出勤する',exact:true}).click();
  await page.locator('#dialog').getByRole('button',{name:'出勤する',exact:true}).click();
  await expect(card).toContainText('勤務中');
  await card.getByRole('button',{name:'退勤する',exact:true}).click();
  await page.locator('#dialog').getByRole('button',{name:'退勤する',exact:true}).click();
  await expect(card).toContainText('退勤済み');
  await expect(page.getByRole('heading',{name:'森の支給明細',exact:true})).toBeVisible();
  await expect(page.getByRole('button',{name:'時給を登録・訂正',exact:true})).toHaveCount(0);
});
