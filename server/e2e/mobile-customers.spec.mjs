import {test,expect} from '@playwright/test';
import {apply,createDemo,quote} from '../../docs/engine.mjs';

test('mobile customer directory opens visits and nominations directly and keeps management permission-scoped',async({page,baseURL})=>{
  await page.route('**/*',route=>route.request().url().startsWith(baseURL+'/')?route.continue():route.abort());
  const now=Date.now();
  const manager={id:'demo-manager',label:'マネージャー',role:'manager'};
  let state=apply(createDemo('closed',now),{type:'open',openingCash:20000},now);
  state=apply(state,{type:'saveCustomer',customer:{name:'橘 検証',kana:'タチバナ ケンショウ',phone:'070-0000-0027'}},now,manager);
  const id=state.customers.at(-1).id;
  state=apply(state,{type:'seat',tableIds:['a1'],guests:1,setId:'set60',customerId:id},now,manager);
  const ticket=state.tickets.at(-1);
  state=apply(state,{type:'order',ticketId:ticket.id,items:[{menuId:'nomination',quantity:1,castIds:['cast1']}]},now);
  state=apply(state,{type:'settle',ticketId:ticket.id,payments:[{method:'cash',amount:quote(state,ticket.id).remaining}]},now);
  state=apply(state,{type:'depart',ticketId:ticket.id},now);
  await page.addInitScript(state=>{if(!localStorage.getItem('np-pos.demo.v1'))localStorage.setItem('np-pos.demo.v1',JSON.stringify(state));},state);
  await page.setViewportSize({width:320,height:760});
  await page.goto('/#customers');

  const search=page.getByRole('searchbox',{name:'顧客を検索'});
  const rows=page.locator('.np-customer-row');
  const dialog=page.locator('#dialog');
  const showOther=()=>dialog.locator('.np-customer-options > summary').click();
  const btn=(name)=>dialog.getByRole('button',{name,exact:true});
  for (const key of ['橘検証','たちばな','(０７０) ００００‐００２７']) {
    await search.fill(key);
    await expect(rows).toHaveCount(1);
    await expect(rows.first()).toHaveAttribute('data-id',id);
  }
  await expect(rows.first()).toContainText('来店・指名履歴');
  await rows.first().click();
  await expect(dialog.getByRole('heading',{name:'来店履歴',exact:true})).toBeVisible();
  await expect(dialog.getByRole('button',{name:/伝票/})).toContainText(String(ticket.number));
  await btn('指名履歴').click();
  await expect(btn('指名履歴')).toHaveAttribute('aria-pressed','true');
  await expect(dialog.getByRole('heading',{name:'指名履歴',exact:true})).toBeVisible();
  await expect(dialog.locator('[data-customer-panel=nominations]')).toContainText(state.cast.find(row=>row.id==='cast1').name);
  await expect(dialog.getByRole('heading',{name:'来店履歴',exact:true})).toHaveCount(0);
  await btn('顧客情報').click();
  await expect(dialog.getByText('070-0000-0027',{exact:true})).toBeVisible();
  await expect(btn('編集')).toHaveCount(0);
  await expect(btn('重複顧客を統合')).toHaveCount(0);
  await showOther();
  await expect(btn('編集')).toBeVisible();
  await expect(btn('重複顧客を統合')).toBeVisible();
  await btn('閉じる').click();

  await page.getByRole('button',{name:'顧客を登録',exact:true}).click();
  await dialog.locator('[name=name]').fill('重複登録の確認');
  await dialog.locator('[name=kana]').fill('ちょうふくとうろく');
  await dialog.locator('[name=phone]').fill('070-0000-0127');
  await btn('顧客情報を保存').click();
  await expect(dialog).not.toBeVisible();
  await search.fill('07000000127');
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText('重複登録の確認');
  const duplicate=await rows.first().getAttribute('data-id');
  await search.fill('タチバナ');
  await rows.first().click();
  await showOther();
  await btn('重複顧客を統合').click();
  await dialog.locator('[name=sourceId]').selectOption(duplicate);
  await dialog.locator('[name=reason]').fill('同じ顧客の登録を確認');
  await btn('統合を確定').click();
  await expect(dialog).not.toBeVisible();
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('np-pos.demo.v1')));
  expect(saved.customers.some(row=>row.id===duplicate)).toBeFalsy();
  expect(saved.tickets.find(row=>row.id===ticket.id).customerId).toBe(id);

  await page.getByRole('button',{name:'メニューを開く',exact:true}).click();
  await page.locator('#workspace-menu').getByRole('button',{name:'サンプル操作',exact:true}).click();
  await btn('マネージャーで試す').click();
  await rows.first().click();
  await showOther();
  await expect(btn('編集')).toBeVisible();
  await expect(btn('重複顧客を統合')).toHaveCount(0);
  await expect(dialog).not.toContainText('売掛');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});
