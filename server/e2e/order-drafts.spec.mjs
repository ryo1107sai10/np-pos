import {test,expect} from '@playwright/test';
const demoKey='np-pos.demo.v1',draftKey='np-pos.order-drafts.demo.v1';
const sample=page=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),demoKey);
const draft=page=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)??'[]'),draftKey);
async function openA1(page){await page.getByRole('button',{name:/A-01 利用中/}).click();await page.getByRole('button',{name:'注文',exact:true}).click();}
async function acceptNext(page){page.once('dialog',d=>d.accept());}

for(const width of [1440,390]) test(`staged and incomplete order draft survives close and reload without booking stock (${width}px)`,async({page,baseURL})=>{
 await page.route('**/*',route=>route.request().url().startsWith(baseURL+'/')?route.continue():route.abort());await page.setViewportSize({width,height:844});await page.goto('/#floor');await openA1(page);
 const initial=await sample(page),ticket=initial.tickets.find(row=>row.tableIds.includes('a1'));
 await page.getByRole('button',{name:'ドリンク',exact:true}).click();await page.locator('button.product[data-id="menu-5ba524fa-9e39-455f-b86a-a99246c43125"]').click();
 await page.locator('[data-order-option="size"]').selectOption('large');await page.locator('[data-order-option="mixer"]').selectOption('tea');await page.locator('[name=quantity]').fill('2');
 await page.getByRole('button',{name:'注文リストに追加',exact:true}).click();await expect(page.locator('#order-cart')).toContainText('大・烏龍茶割り');
 await page.locator('button.product[data-id=castDrink]').click();await page.locator('[name=castIds][value=cast2]').check();await page.locator('[name=quantity]').fill('');
 await expect(page.locator('#order-draft-status')).toContainText('未確定の注文下書き');await expect.poll(async()=>{const rows=await draft(page);return rows[0]?.data.raw.fields.quantity;}).toBe('');
 // Declining the exit leaves the incomplete form untouched, accepting saves without a business operation.
 const exit=page.locator('#dialog').getByRole('button',{name:width===390?'ホールに戻る':'閉じる',exact:true});
 page.once('dialog',d=>d.dismiss());await exit.click();await expect(page.getByRole('dialog')).toBeVisible();
 await acceptNext(page);await exit.click();await expect(page.getByRole('dialog')).not.toBeVisible();
 if(width===390)await expect(page.getByRole('complementary',{name:'伝票詳細'})).not.toBeVisible();
 const beforeReload=await sample(page);expect(beforeReload.tickets.find(row=>row.id===ticket.id).lines).toEqual(ticket.lines);expect(beforeReload.stock).toEqual(initial.stock);expect(beforeReload.movements).toEqual(initial.movements);
 await page.reload();await openA1(page);await expect(page.locator('#order-cart')).toContainText('大・烏龍茶割り');await expect(page.locator('[name=quantity]')).toHaveValue('');await expect(page.locator('[name=castIds][value=cast2]')).toBeChecked();
 await expect(page.getByRole('button',{name:'注文を確定',exact:true})).toBeDisabled();await page.locator('[name=quantity]').fill('3');await page.getByRole('button',{name:'下書き内容を確認済み'}).click();await page.getByRole('button',{name:'注文を確定',exact:true}).click();await expect(page.getByRole('dialog')).not.toBeVisible();
 const final=await sample(page),updated=final.tickets.find(row=>row.id===ticket.id);expect(updated.lines.length).toBe(ticket.lines.length+2);expect(updated.lines.at(-1).quantity).toBe(3);expect(updated.lines.at(-1).castIds).toEqual(['cast2']);expect(await draft(page)).toHaveLength(0);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBeTruthy();
});

test('draft is isolated by demo role and explicit discard does not record an order',async({page,baseURL})=>{
 await page.route('**/*',route=>route.request().url().startsWith(baseURL+'/')?route.continue():route.abort());await page.goto('/#floor');await openA1(page);
 const initial=await sample(page);await page.getByRole('button',{name:'ドリンク',exact:true}).click();await page.locator('button.product[data-id=highball]').click();await page.locator('[name=quantity]').fill('4');await acceptNext(page);await page.getByRole('button',{name:'閉じる',exact:true}).click();
 await page.getByRole('button',{name:'サンプル操作',exact:true}).click();await page.getByRole('button',{name:'マネージャーで試す',exact:true}).click();await openA1(page);await expect(page.locator('#order-cart')).toBeEmpty();await expect(page.locator('#order-draft-status')).toBeEmpty();await page.getByRole('button',{name:'閉じる',exact:true}).click();
 await page.getByRole('button',{name:'サンプル操作',exact:true}).click();await page.getByRole('button',{name:'店舗管理者で試す',exact:true}).click();await openA1(page);await expect(page.locator('[name=quantity]')).toHaveValue('4');
 await acceptNext(page);await page.getByRole('button',{name:'下書きを破棄',exact:true}).click();await expect(page.locator('#order-draft-status')).toBeEmpty();await expect(page.locator('#order-cart')).toBeEmpty();await page.getByRole('button',{name:'閉じる',exact:true}).click();expect(await draft(page)).toHaveLength(0);expect((await sample(page)).tickets).toEqual(initial.tickets);
});

// Synthetic cloud store and Firebase module responses. No real account or service
// is contacted; all commands are intentionally rejected with a retained queue.
test('cloud draft is account-scoped and a queued operation cannot be restored as a fresh order',async({page,baseURL})=>{
 const {createDemo}=await import('../../docs/engine.mjs');const source=createDemo('live',Date.now());const operations=[];
 await page.addInitScript(()=>{const uid=sessionStorage.getItem('np-test-user')??'operator-a';sessionStorage.setItem('np-test-user',uid);localStorage.setItem('np-pos.cloud-workspace.v1',JSON.stringify({uid,id:'test-store'}));});
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url());const fulfill=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(url.hostname==='www.gstatic.com'&&url.pathname.endsWith('firebase-app.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:'export const getApps=()=>[];export const initializeApp=()=>({});'});
  if(url.hostname==='www.gstatic.com'&&url.pathname.endsWith('firebase-auth.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:`const uid=sessionStorage.getItem('np-test-user');const user={uid,email:uid+'@example.test',emailVerified:true,getIdToken:async()=> 'test-only'};const auth={currentUser:user};export const getAuth=()=>auth;export const onAuthStateChanged=(auth,fn)=>{queueMicrotask(()=>fn(user));return ()=>{};};`});
  if(url.origin!==baseURL)return route.abort();
  if(url.pathname==='/cloud-config.mjs')return route.fulfill({contentType:'text/javascript',body:`export const cloudConfig={firebase:{projectId:'mock-project',apiKey:'test-only'},apiBase:${JSON.stringify(baseURL+'/_test-cloud')},providers:[]};`});
  if(url.pathname==='/_test-cloud/api/stores')return fulfill({stores:[{id:'test-store',name:'クラウドテスト店',role:'admin',hasState:true}]});
  if(url.pathname.endsWith('/events'))return fulfill({kind:'idle',cursor:Number(url.searchParams.get('after'))});
  if(url.pathname.endsWith('/state'))return fulfill(url.searchParams.get('since')==='1'?{revision:1,role:'admin',unchanged:true}:{revision:1,role:'admin',state:source});
  if(url.pathname.endsWith('/commands')){operations.push(route.request().postDataJSON());return fulfill({error:{code:'revision-conflict',message:'テスト競合'}},409);}
  return route.continue();
 });
 await page.goto('/#floor');await expect(page.getByText('クラウドテスト店',{exact:true}).first()).toBeVisible();await openA1(page);
 await page.getByRole('button',{name:'ドリンク',exact:true}).click();await page.locator('button.product[data-id=highball]').click();await page.locator('[name=quantity]').fill('2');await acceptNext(page);await page.getByRole('button',{name:'閉じる',exact:true}).click();
 expect(operations).toHaveLength(0);await page.reload();await expect(page.getByText('クラウドテスト店',{exact:true}).first()).toBeVisible();await openA1(page);await expect(page.locator('[name=quantity]')).toHaveValue('2');
 await page.getByRole('button',{name:'下書き内容を確認済み'}).click();await page.getByRole('button',{name:'注文を確定',exact:true}).click();await expect(page.locator('#order-draft-status')).toContainText('この控えは再送できません');await expect(page.getByRole('button',{name:'注文を確定',exact:true})).toBeDisabled();
 const record=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('np-pos.order-drafts.cloud.v1'))[0]);expect(record.scope.uid).toBe('operator-a');expect(record.data.operationId).toBe(operations[0].operationId);
 await page.reload();await expect(page.getByText('クラウドテスト店',{exact:true}).first()).toBeVisible();await openA1(page);await expect(page.locator('#order-draft-status')).toContainText('この控えは再送できません');await expect(page.getByRole('button',{name:'注文を確定',exact:true})).toBeDisabled();
 expect(new Set(operations.map(x=>x.operationId)).size).toBe(1);await page.evaluate(()=>sessionStorage.setItem('np-test-user','operator-b'));await page.reload();await expect(page.getByText('クラウドテスト店',{exact:true}).first()).toBeVisible();await openA1(page);await expect(page.locator('#order-draft-status')).toBeEmpty();
 expect(await page.evaluate(()=>JSON.parse(sessionStorage.getItem('np-pos.order-drafts.cloud.v1')??'[]'))).toEqual([]);
});


test('checkout warns about an unconfirmed local draft and only discards it explicitly',async({page,baseURL})=>{
 await page.route('**/*',route=>route.request().url().startsWith(baseURL+'/')?route.continue():route.abort());await page.goto('/#floor');await openA1(page);
 const initial=await sample(page);await page.getByRole('button',{name:'ドリンク',exact:true}).click();await page.locator('button.product[data-id=highball]').click();await page.locator('[name=quantity]').fill('2');await acceptNext(page);await page.getByRole('button',{name:'閉じる',exact:true}).click();
 page.once('dialog',d=>d.dismiss());await page.getByRole('button',{name:'会計へ進む',exact:true}).click();await expect(page.getByRole('dialog')).not.toBeVisible();expect(await draft(page)).toHaveLength(1);
 await acceptNext(page);await page.getByRole('button',{name:'会計へ進む',exact:true}).click();await expect(page.getByRole('heading',{name:'お会計',exact:true})).toBeVisible();expect(await draft(page)).toHaveLength(0);expect((await sample(page)).tickets).toEqual(initial.tickets);
});
