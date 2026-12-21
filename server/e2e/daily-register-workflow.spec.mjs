import {test,expect} from '@playwright/test';
import {summary,yen} from '../../docs/engine.mjs';
import {cashDenominations} from '../../docs/register-cash.mjs';

for(const width of [320,390])test(`daily report guides a sign-in-free cash close at ${width}px`,async({page,baseURL})=>{
  const url=new URL('#reports',baseURL);
  await page.route('**/*',route=>new URL(route.request().url()).origin===url.origin?route.continue():route.abort());
  await page.setViewportSize({width,height:740});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const press=(scope,name)=>scope.getByRole('button',{name,exact:true}).click();
  const modal=page.locator('#dialog');
  const overview=page.getByRole('region',{name:'本営業日のサマリー'});
  const register=overview.getByRole('region',{name:'レジ締め',exact:true});
  const actual=modal.getByRole('spinbutton',{name:'実際のレジ残高（円）',exact:true});
  const reason=modal.locator('[name=reason]');
  const balances=register.locator('.np-register-balances dd');
  const countDifference=modal.locator('#cash-close-difference dd');
  const snapshot=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('np-pos.demo.v1')??localStorage.getItem('np-pos-preview.demo.v1')));
  const withoutOverflow=()=>page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);

  await page.goto(url.href);
  await press(page,'メニューを開く');
  await press(page.locator('#workspace-menu'),'サンプル操作');
  await press(modal,'日報からレジ締めまで試す');
  await expect(modal).not.toBeVisible();
  const initial=await snapshot();
  const {sales,payments,expectedCash}=summary(initial);
  expect(initial.receivables??[]).toHaveLength(0);
  await expect(overview.locator('[data-report-sales]')).toHaveText(yen(sales));
  const tenders=overview.locator('.report-tender-summary dl');
  await expect(tenders.locator('dt')).toHaveText(['現金','カード','QR決済']);
  await expect(tenders.locator('dd')).toHaveText(['cash','card','qr'].map(method=>yen(payments[method])));
  expect(Object.values(payments).every(amount=>amount>0)).toBe(true);
  await expect(balances).toHaveText([yen(expectedCash),'—','—']);
  await expect(register).toContainText('締め前');
  await expect(page.locator('[data-report-options]')).toHaveJSProperty('open',false);
  expect(await withoutOverflow()).toBe(true);

  await press(register,'実残高を入力する');
  await expect(modal.getByRole('heading',{name:'レジ締め',exact:true})).toBeVisible();
  await expect(modal.locator('.modal-head')).toContainText(initial.day.date);
  await expect(actual).toHaveAttribute('inputmode','numeric');
  await expect(countDifference).toHaveText('—');
  await actual.fill(String(expectedCash+200));
  await expect(countDifference).toHaveText('+¥200');
  await press(modal,'日報に戻る');
  await expect(balances).toHaveText([yen(expectedCash),'—','—']);
  await expect(register.getByRole('button',{name:'実残高を入力する',exact:true})).toBeFocused();
  await press(register,'実残高を入力する');
  await expect(actual).toHaveValue('');
  const counted=width===320?expectedCash-100:expectedCash;
  if(width===320){
    await actual.fill(String(counted));
    await expect(countDifference).toHaveText('−¥100');
    await expect(reason).toBeVisible();
    await press(modal,'閉店を確定');
    await expect(reason).toBeFocused();
    expect((await snapshot()).day.status).toBe('open');
    await reason.fill('硬貨を再計数して差額を確認');
  }else{
    await modal.getByRole('checkbox',{name:'金種別に数える',exact:true}).check();
    let remaining=counted;
    for(const denomination of cashDenominations){
      const count=Math.floor(remaining/denomination);
      if(count)await modal.locator(`[data-cash-denomination="${denomination}"]`).fill(String(count));
      remaining%=denomination;
    }
    await expect(actual).toHaveValue(String(counted));
    await expect(countDifference).toHaveText('¥0');
    await expect(reason).not.toHaveAttribute('required','');
  }
  expect(await modal.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);
  await expect(modal).not.toContainText('売掛');
  await press(modal,'閉店を確定');
  await expect(modal).not.toBeVisible();
  await expect(register).toContainText('締め済み');
  await expect(register.getByRole('heading')).toBeFocused();
  const variance=counted===expectedCash?'¥0':'−¥100';
  await expect(balances).toHaveText([yen(expectedCash),yen(counted),variance]);
  const saved=(await snapshot()).closedDays.find(row=>row.date===initial.day.date);
  expect([saved.expectedCash,saved.actualCash,saved.discrepancy]).toEqual([expectedCash,counted,counted-expectedCash]);
  expect(saved.reason).toBe(width===320?'硬貨を再計数して差額を確認':'');
  if(width===390)expect(Object.keys(saved.cashDenominations).length).toBeGreaterThan(0);
  await press(register,'締め履歴');
  await expect(page.getByRole('region',{name:'締め履歴',exact:true}).locator(`[data-register-day="${initial.day.date}"]`)).toContainText(variance);
  await press(page.getByRole('region',{name:'本営業日のレジ締め',exact:true}),'日報へ戻る');
  await expect(balances).toHaveText([yen(expectedCash),yen(counted),variance]);
  await expect(page.locator('#workspace')).not.toContainText('売掛');
  expect(await withoutOverflow()).toBe(true);
  expect(errors).toEqual([]);
});

test('daily report sends the operator to the outstanding table before counting cash',async({page,baseURL})=>{
  const url=new URL('#reports',baseURL);
  await page.route('**/*',route=>new URL(route.request().url()).origin===url.origin?route.continue():route.abort());
  await page.setViewportSize({width:390,height:740});
  const press=(scope,name)=>scope.getByRole('button',{name,exact:true}).click();
  const modal=page.locator('#dialog');
  const nav=page.getByRole('navigation',{name:'下部メニュー'});
  await page.goto(url.href);
  await press(page,'メニューを開く');
  await press(page.locator('#workspace-menu'),'サンプル操作');
  await press(modal,'来店から退店まで試す');
  await press(nav,'日報');
  const register=page.getByRole('region',{name:'レジ締め',exact:true});
  await expect(register).toContainText(/未会計 \d+件.*退店待ち \d+件/);
  await expect(register.getByRole('button',{name:'実残高を入力する',exact:true})).toHaveCount(0);
  await press(register,'未完了の伝票を確認');
  await expect(modal.getByRole('heading',{name:'未完了の伝票',exact:true})).toBeVisible();
  await expect(modal.locator('[name=actualCash]')).toHaveCount(0);
  await press(modal,'A-03 · 退店待ち');
  await expect(page.getByRole('complementary',{name:'伝票詳細',exact:true}).getByRole('heading',{name:'A-03',exact:true})).toBeVisible();
});
