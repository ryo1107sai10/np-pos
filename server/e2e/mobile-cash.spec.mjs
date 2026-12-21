import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {summary,yen} from '../../docs/engine.mjs';

test('mobile cash starts with the drawer, filters the ledger and protects corrections',async({page,baseURL})=>{
  const url=new URL(baseURL);
  url.hash='cash';
  await page.route('**/*',route=>new URL(route.request().url()).origin===url.origin?route.continue():route.abort());
  await page.setViewportSize({width:320,height:818});
  await page.goto(url.href);
  const workspace=page.locator('#workspace');
  const dialog=page.locator('#dialog');
  const menu=page.locator('#workspace-menu');
  const overview=page.getByRole('region',{name:'今日の入出金',exact:true});
  const history=page.getByRole('region',{name:'入出金履歴',exact:true});
  const balance=overview.locator('.np-cash-balance');
  const search=history.getByRole('searchbox',{name:'理由や区分で検索',exact:true});
  const filter=history.getByRole('combobox',{name:'入出金の区分',exact:true});
  const dateOptions=history.locator('[data-work-options=cash-period]');
  const output=workspace.locator('[data-work-options=cash-tools]');
  const press=(scope,name)=>scope.getByRole('button',{name,exact:true}).click();
  const stored=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('np-pos.demo.v1')??localStorage.getItem('np-pos-preview.demo.v1')));
  const expand=async details=>{if(!(await details.evaluate(el=>el.open)))await details.locator('summary').click();};
  const changeRole=async name=>{
    await press(page,'メニューを開く');
    await press(menu,'サンプル操作');
    await press(dialog,name+'で試す');
    await expect(dialog).not.toBeVisible();
  };
  await expect(overview).toBeVisible();
  await press(page,'メニューを開く');
  await press(menu,'サンプル操作');
  await press(dialog,'入出金と日報を試す');
  await expect(dialog).not.toBeVisible();
  const initial=await stored();
  const expected=summary(initial).expectedCash;
  const past=initial.closedDays[0].date;
  await expect(balance).toContainText(yen(expected));

  for(const [name,kind,amount,reason] of [
    ['入金','deposit',1200,'レジ追加テスト'],
    ['出金','withdrawal',300,'銀行移動テスト'],
    ['経費','expense',200,'包装材テスト'],
  ]){
    await press(overview,name+'を記録');
    await expect(dialog.locator('[name=cashKind]')).toHaveValue(kind);
    await dialog.locator('[name=cashAmount]').fill(String(amount));
    await dialog.locator('[name=reason]').fill(reason);
    await press(dialog,'入出金を保存');
    await expect(dialog).not.toBeVisible();
  }
  await expect(balance).toContainText(yen(expected+700));
  await filter.selectOption('expense');
  await search.fill('包装材');
  await expect(search).toBeFocused();
  const row=history.locator('[data-cash-row]');
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('包装材テスト');
  await expect(row.getByRole('button',{name:'訂正',exact:true})).not.toBeVisible();
  await expand(row.locator('details'));
  await press(row,'訂正');
  await dialog.locator('[name=cashAmount]').fill('450');
  await dialog.locator('[name=cashCorrectionReason]').fill('レシートで照合');
  await press(dialog,'訂正を保存');
  await expect(balance).toContainText(yen(expected+450));
  await expand(output);
  const [download]=await Promise.all([page.waitForEvent('download'),press(output,'入出金明細CSV')]);
  const csv=await readFile(await download.path(),'utf8');
  expect(csv).toContain('包装材テスト');
  expect(csv).not.toContain('銀行移動テスト');
  await expand(row.locator('details'));
  await press(row,'取消');
  await dialog.locator('[name=cashCorrectionReason]').fill('重複登録');
  await press(dialog,'取消を確定');
  await expect(row).toContainText('取消済み ／ 重複登録');
  await expect(balance).toContainText(yen(expected+900));
  await expect(row.locator('details')).toHaveCount(0);

  await search.fill('交通費');
  await expand(dateOptions);
  await dateOptions.getByLabel('営業日',{exact:true}).selectOption(past);
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('交通費');
  await expect(balance).toContainText(yen(expected+900));
  await changeRole('マネージャー');
  await expect(row).toContainText('交通費');
  await expect(row.locator('details')).toHaveCount(0);
  await expect(workspace).not.toContainText('売掛');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await changeRole('スタッフ');
  await expect(workspace).toHaveAttribute('data-page','floor');
});
