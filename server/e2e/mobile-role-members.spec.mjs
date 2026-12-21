import {test,expect} from '@playwright/test';

test('mobile roles find staff, assign an independent role and stop access from Other',async({page,baseURL})=>{
  const url=new URL(baseURL);
  url.hash='settings';
  await page.route('**/*',route=>new URL(route.request().url()).origin===url.origin?route.continue():route.abort());
  await page.setViewportSize({width:320,height:844});
  await page.goto(url.href);
  const menu=page.locator('#workspace-menu'),modal=page.locator('#dialog');
  const press=(scope,name)=>scope.getByRole('button',{name,exact:true}).click();
  const openSample=async()=>{await press(page,'メニューを開く');await press(menu,'サンプル操作');};
  const other=modal.locator('[data-work-options=members-tools]');
  const staff=modal.locator('[data-role-member=roles-demo-staff]');
  const search=modal.getByRole('searchbox',{name:'名前・メールで検索'});
  const role=modal.getByRole('combobox',{name:'役職で絞り込む'});
  const expand=async el=>{if(!(await el.evaluate(node=>node.open)))await el.locator(':scope > summary').click();};
  await openSample();await press(modal,'役職・権限を試す');
  await expect(modal.getByRole('heading',{name:'スタッフと権限'})).toBeVisible();
  await expect(staff).toContainText('フロア担当');
  await expect(staff.locator('.np-member-permissions')).toContainText('注文');
  await expect(staff.locator('.np-member-permissions')).not.toContainText('会計');
  await search.fill('木村');
  await expect(search).toBeFocused();
  await expect(modal.locator('[data-role-member]')).toHaveCount(1);
  await search.clear();
  await role.selectOption({label:'フロア担当'});
  await expect(modal.locator('[data-role-member]')).toHaveCount(1);
  await expect(staff).toBeVisible();
  await role.selectOption('');

  await press(modal,'スタッフを招待');
  await modal.getByRole('textbox',{name:'招待先のメールアドレス'}).fill('sample-invite@example.test');
  await modal.getByRole('combobox',{name:'割り当てる役職'}).selectOption({label:'フロア担当'});
  await press(modal,'招待を登録');
  await expect(modal.getByRole('status').filter({hasText:'招待を登録しました。'})).toBeVisible();
  await expand(other);
  await expect(other).toContainText('sample-invite@example.test');
  await expect(other).toContainText('フロア担当');
  await press(other,'招待を取り消す');
  await expect(other).not.toContainText('sample-invite@example.test');

  await expand(other);
  await press(other,'独自役職・細かな権限設定');
  await modal.getByRole('button',{name:'スタッフを基に追加',exact:true}).click();
  const profile=modal.locator('[data-custom-role]').last();
  await profile.getByRole('textbox',{name:'役職名'}).fill('注文係');
  await profile.locator('input[value=addOrders]').check();
  await press(modal,'権限を保存');
  await expect(modal.getByRole('heading',{name:'スタッフと権限'})).toBeVisible();
  await press(staff,'役職を変更');
  await modal.getByRole('combobox',{name:'変更後の役職'}).selectOption({label:'注文係'});
  await expect(modal.locator('[data-role-preview]')).toContainText('注文');
  await expect(modal.locator('[data-role-preview]')).not.toContainText('来店登録');
  await press(modal,'役職を保存');
  await expect(staff).toContainText('注文係');
  await expect(staff.locator('.np-member-permissions')).toContainText('注文');
  await expect(staff.locator('.np-member-permissions')).not.toContainText('来店登録');

  await expect(staff.getByRole('button',{name:'アクセスを停止',exact:true})).not.toBeVisible();
  await expand(staff.locator('details'));
  await press(staff,'アクセスを停止');
  await expect(modal).toContainText('木村 美咲');
  await press(modal,'アクセスを停止');
  await expect(staff).toHaveCount(0);
  await expand(other);
  await expect(other).toContainText('アクセス停止済み');
  await expect(other).toContainText('木村 美咲');

  const inherited=modal.locator('[data-role-member=roles-demo-group]');
  await expect(inherited).toContainText('グループ経由');
  await expect(inherited.getByRole('button',{name:'役職を変更',exact:true})).toHaveCount(0);
  await expand(inherited.locator('details'));
  await press(inherited,'アクセスを停止');
  await press(modal,'アクセスを停止');
  await expect(inherited).toHaveCount(0);
  await expand(other);
  await press(other,'アクセスを再開');
  await press(modal,'アクセスを再開');
  await expect(inherited).toBeVisible();

  expect(await modal.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBe(true);

  await press(modal,'閉じる');
  await openSample();await press(modal,'マネージャーで試す');
  await press(page,'メニューを開く');
  await menu.getByRole('searchbox',{name:'機能を検索'}).fill('役職・権限');
  await expect(menu.getByRole('button',{name:'役職・権限',exact:true})).toHaveCount(0);
});
