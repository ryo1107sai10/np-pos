import {test,expect} from '@playwright/test';
import {apply,businessDate,createDemo,quote} from '../../docs/engine.mjs';

test.beforeEach(async({page,baseURL})=>{
  await page.route('**/*',route=>route.request().url().startsWith(baseURL+'/')?route.continue():route.abort());
});

test('mobile demo navigation follows the role and keeps all authorized tools searchable',async({page})=>{
  await page.setViewportSize({width:320,height:740});
  await page.goto('/#floor');
  const nav=page.getByRole('navigation',{name:'下部メニュー'});
  const trigger=nav.getByRole('button',{name:'メニューを開く'});
  const menu=page.getByRole('dialog',{name:'メニュー',exact:true});
  const search=menu.getByRole('searchbox',{name:'機能を検索'});
  const demo=page.locator('#dialog');
  const shortcuts=()=>nav.getByRole('button').allTextContents();
  await expect(nav).toBeVisible();
  expect(await shortcuts()).toEqual(['ホール','伝票履歴','日報','メニュー']);
  await nav.getByRole('button',{name:'伝票履歴',exact:true}).click();
  await expect(nav.getByRole('button',{name:'伝票履歴',exact:true})).toHaveAttribute('aria-current','page');
  await nav.getByRole('button',{name:'日報',exact:true}).click();
  await expect(page.getByRole('heading',{name:'今日の売上',exact:true})).toBeVisible();
  await trigger.click();
  await expect(trigger).toHaveAttribute('aria-expanded','true');
  await expect(menu.getByRole('button',{name:'メニュー設定',exact:true})).toHaveCount(0);
  await search.fill('メニュー設定');
  await expect(menu.getByRole('button',{name:'メニュー設定',exact:true})).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();

  const switchRole=async(role)=>{
    await trigger.click();
    await menu.getByRole('button',{name:'サンプル操作',exact:true}).click();
    await demo.getByRole('button',{name:role+'で試す',exact:true}).click();
    await expect(demo).not.toBeVisible();
  };
  await switchRole('マネージャー');
  expect(await shortcuts()).toEqual(['ホール','伝票履歴','日報','メニュー']);
  await switchRole('スタッフ');
  expect(await shortcuts()).toEqual(['ホール','メニュー']);
  await expect(page.getByRole('heading',{name:'ホール',exact:true})).toBeVisible();
  await trigger.click();
  await search.fill('日報');
  await expect(menu.getByRole('status').filter({hasText:'該当する機能はありません。'})).toBeVisible();
  await page.keyboard.press('Escape');
  await switchRole('キャスト');
  expect(await shortcuts()).toEqual(['マイページ','メニュー']);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});

test('daily report shows sales, cash movement and both register balances before optional period tools',async({page})=>{
  const now=Date.now();
  const operator={id:'demo-admin',label:'店舗管理者',role:'admin'};
  let state=createDemo('closed',now);
  state=apply(state,{type:'open',date:businessDate(now),openingCash:20000},now,operator);
  state=apply(state,{type:'seat',tableIds:['a1'],guests:1,setId:'set60'},now,operator);
  const ticket=state.tickets.at(-1);
  const paid=quote(state,ticket.id).remaining;
  state=apply(state,{type:'settle',ticketId:ticket.id,payments:[{method:'cash',amount:paid}]},now,operator);
  state=apply(state,{type:'depart',ticketId:ticket.id},now,operator);
  await page.addInitScript(state=>localStorage.setItem('np-pos.demo.v1',JSON.stringify(state)),state);
  await page.setViewportSize({width:390,height:844});
  await page.goto('/#reports');

  const overview=page.getByRole('region',{name:'本営業日のサマリー'});
  const options=page.locator('[data-report-options]');
  const modal=page.locator('#dialog');
  const yen=(amount)=>'¥'+amount.toLocaleString('ja-JP');
  expect(await overview.getByRole('heading').allTextContents()).toEqual(['今日の売上','入出金','レジ締め']);
  await expect(overview).toContainText(yen(paid));
  await expect(overview).toContainText(yen(20000+paid));
  await expect(options).toHaveJSProperty('open',false);
  await overview.getByRole('button',{name:'入出金管理',exact:true}).click();
  const movement=async(kind,amount)=>{
    await page.getByRole('button',{name:kind==='deposit'?'入金を記録':'経費を記録',exact:true}).click();
    await expect(modal.locator('[name=cashKind]')).toHaveValue(kind);
    await modal.locator('[name=cashAmount]').fill(String(amount));
    await modal.locator('[name=reason]').fill('日報の操作確認');
    await modal.getByRole('button',{name:'入出金を保存',exact:true}).click();
    await expect(modal).not.toBeVisible();
  };
  await movement('deposit',800);
  await movement('expense',300);
  await page.getByRole('navigation',{name:'下部メニュー'}).getByRole('button',{name:'日報',exact:true}).click();
  const expected=20500+paid;
  await expect(overview).toContainText('¥800');
  await expect(overview).toContainText('¥300');
  await expect(overview).toContainText(yen(expected));
  await overview.getByRole('button',{name:'レジ締めを開く',exact:true}).click();
  await page.getByRole('button',{name:'実残高を入力する',exact:true}).click();
  await modal.locator('[name=actualCash]').fill(String(expected-100));
  await modal.locator('[name=reason]').fill('現金差額を確認');
  await modal.getByRole('button',{name:'閉店を確定',exact:true}).click();
  await expect(modal).not.toBeVisible();
  await page.getByRole('navigation',{name:'下部メニュー'}).getByRole('button',{name:'日報',exact:true}).click();
  await expect(overview).toContainText('締め済み');
  await expect(overview).toContainText(yen(expected-100));
  await expect(overview).toContainText('¥100');
  await options.locator('summary').click();
  await options.getByRole('button',{name:'月別',exact:true}).click();
  await expect(options).toHaveJSProperty('open',true);
  await expect(page.getByText('表示中の営業日',{exact:false})).toBeVisible();
  await expect(overview).toContainText(yen(paid));
  await page.getByRole('button',{name:'本営業日へ戻る',exact:true}).click();
  await expect(page.getByRole('button',{name:'日別',exact:true})).toHaveAttribute('aria-pressed','true');
});
