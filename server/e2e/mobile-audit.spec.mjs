import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {createAuditDemo} from '../../docs/phase-two-demo.mjs';

test('mobile audit starts with today, filters records and exports only visible audit data',async({page,baseURL})=>{
  const url=new URL(baseURL);
  url.hash='reports';
  await page.route('**/*',route=>new URL(route.request().url()).origin===url.origin?route.continue():route.abort());
  await page.setViewportSize({width:320,height:818});
  await page.goto(url.href);
  const menu=page.locator('#workspace-menu'),modal=page.locator('#dialog');
  const press=(scope,name)=>scope.getByRole('button',{name,exact:true}).click();
  const openSample=async()=>{
    await press(page,'メニューを開く');await press(menu,'サンプル操作');
  };
  const stored=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('np-pos.demo.v1')??localStorage.getItem('np-pos-preview.demo.v1')));
  const date=modal.getByLabel('操作日（日本時間）',{exact:true});
  const actor=modal.getByRole('searchbox',{name:'担当者',exact:true});
  const action=modal.getByRole('searchbox',{name:'操作の種類',exact:true});
  const rows=modal.locator('[data-audit-entry]');

  await openSample();await press(modal,'監査ログを試す');
  await expect(modal.getByRole('heading',{name:'今日の操作',exact:true})).toBeVisible();
  await expect(rows.first()).toContainText('入出金の訂正');
  const initial=await stored();
  const past=initial.closedDays[0].date;
  const today=await date.inputValue();
  expect(today).not.toBe(past);
  await expect(rows.first().locator('time')).toHaveAttribute('datetime',new Date(initial.auditLog[0].at).toISOString());
  const corrected=rows.filter({hasText:'入出金の訂正'}).first();
  await corrected.locator(':scope > summary').click();
  await expect(corrected.getByText('レシートの金額を照合',{exact:false})).toBeVisible();
  await expect(corrected.locator('.ops-audit-compare').first()).toContainText('¥900');
  await expect(corrected.locator('.ops-audit-compare').first()).toContainText('¥1,200');
  const admin=initial.auditLog[0].actor.label;
  await actor.fill('佐伯マネージャー');await action.fill('入出金');await press(modal,'絞り込む');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('佐伯マネージャー');
  await expect(rows.first()).toContainText('入出金の記録');
  await actor.fill(admin);await action.fill('入出金の訂正');await press(modal,'絞り込む');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('入出金の訂正');
  const exportButton=modal.getByRole('button',{name:'監査ログCSVを出力',exact:true});
  await expect(exportButton).not.toBeVisible();
  await modal.locator('[data-work-options=audit-tools] > summary').click();
  const [download]=await Promise.all([page.waitForEvent('download'),exportButton.click()]);
  const csv=await readFile(await download.path(),'utf8');
  expect(download.suggestedFilename()).toBe(`np-pos-audit-${today}.csv`);
  expect(csv).toContain('レシートの金額を照合');
  expect(csv).toContain('変更前,変更後');
  expect(csv).toContain('¥900');
  expect(csv).toContain('¥1,200');
  expect(csv).not.toMatch(/売掛|与信|,佐伯マネージャー,マネージャー,入出金の記録,/);
  await date.fill(past);await actor.fill('');await action.fill('レジ締め');await press(modal,'絞り込む');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('閉店・レジ締め');
  await expect(rows.first()).toContainText(past.replaceAll('-','/'));
  await press(modal,'今日の操作へ戻る');
  await expect(date).toHaveValue(today);
  await expect(modal.getByRole('heading',{name:'今日の操作',exact:true})).toBeVisible();
  await expect(modal).not.toContainText('売掛');
  expect(await modal.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);

  await press(modal,'閉じる');
  await openSample();await press(modal,'マネージャーで試す');
  await expect(modal).not.toBeVisible();
  await press(page,'メニューを開く');
  await menu.getByRole('searchbox',{name:'機能を検索'}).fill('監査ログ');
  await expect(menu.getByRole('button',{name:'監査ログ',exact:true})).toHaveCount(0);
});

test('audit export includes the matching records after the first page',async({page,baseURL})=>{
  const url=new URL(baseURL);
  url.hash='reports';
  const state=createAuditDemo();
  state.auditLog=Array.from({length:35},(_,index)=>({...state.auditLog[0],id:'audit-page-'+index,
    reason:'複数ページ検証 '+String(index).padStart(2,'0'),actor:{id:'test-admin',label:'集計担当',role:'admin'}}));
  await page.addInitScript(data=>{
    for(const key of ['np-pos.demo.v1','np-pos-preview.demo.v1'])localStorage.setItem(key,JSON.stringify(data));
  },state);
  await page.setViewportSize({width:390,height:818});
  await page.goto(url.href);
  await page.getByRole('button',{name:'メニューを開く',exact:true}).click();
  const menu=page.locator('#workspace-menu'),modal=page.locator('#dialog');
  await menu.getByRole('searchbox',{name:'機能を検索'}).fill('監査ログ');
  await menu.getByRole('button',{name:'監査ログ',exact:true}).click();
  const rows=modal.locator('[data-audit-entry]');
  await expect(rows).toHaveCount(30);
  await modal.locator('[data-work-options=audit-tools] > summary').click();
  const [download]=await Promise.all([page.waitForEvent('download'),
    modal.getByRole('button',{name:'監査ログCSVを出力',exact:true}).click()]);
  const csv=await readFile(await download.path(),'utf8');
  expect([...csv.matchAll(/複数ページ検証 \d\d/g)]).toHaveLength(35);
  expect(csv).toContain('複数ページ検証 34');
  await expect(rows).toHaveCount(30);
  await modal.getByRole('button',{name:'さらに表示',exact:true}).click();
  await expect(rows).toHaveCount(35);
});
