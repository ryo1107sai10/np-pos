import {test,expect} from '@playwright/test';
import {createDemo} from '../../docs/engine.mjs';
const uid='protected-test-user',storeId='protected-test-store',pin='582604';
async function vaultRows(page){return page.evaluate(()=>new Promise((resolve,reject)=>{const request=indexedDB.open('np-pos.order-drafts.vault.v1',1);request.onerror=()=>reject(request.error);request.onsuccess=()=>{const db=request.result,tx=db.transaction('records','readonly'),query=tx.objectStore('records').getAll();query.onsuccess=()=>resolve(query.result.map(row=>({id:row.id,status:row.status,operation:row.operation,draftId:row.draftId,hasCipher:row.ciphertext instanceof ArrayBuffer,bytes:row.ciphertext?.byteLength??0,plainKeys:Object.keys(row)})));tx.oncomplete=()=>db.close();};}));}
async function openOrder(page){await page.getByRole('button',{name:/A-01 利用中/}).click();await page.getByRole('button',{name:'注文',exact:true}).click();await expect(page.getByRole('heading',{name:'注文を追加',exact:true})).toBeVisible();}
async function closeDraft(page){page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'閉じる',exact:true}).click();await expect(page.getByRole('dialog')).not.toBeVisible();}
async function unlock(page){await expect(page.getByRole('heading',{name:'画面をロックしました'})).toBeVisible();await page.locator('[name=pin]').fill(pin);await page.getByRole('button',{name:'ロックを解除',exact:true}).click();await expect(page.getByText('保護下書きテスト店',{exact:true}).first()).toBeVisible();}

test('PIN-protected order draft survives actual tab closure, and an uncertain submission remains quarantined',async({page,context,baseURL})=>{
 const source=createDemo('live',Date.now()),operations=[];await context.addInitScript(({uid,storeId})=>{localStorage.setItem('np-pos.cloud-workspace.v1',JSON.stringify({uid,id:storeId}));},{uid,storeId});
 await context.route('**/*',async route=>{
  const u=new URL(route.request().url()),json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(u.hostname==='www.gstatic.com'&&u.pathname.endsWith('firebase-app.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:'export const getApps=()=>[];export const initializeApp=()=>({});'});
  if(u.hostname==='www.gstatic.com'&&u.pathname.endsWith('firebase-auth.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:`const user={uid:${JSON.stringify(uid)},email:'synthetic@example.test',emailVerified:true,getIdToken:async()=> 'test-only'};const auth={currentUser:user};export const getAuth=()=>auth;export const onAuthStateChanged=(auth,fn)=>{queueMicrotask(()=>fn(user));return ()=>{};};`});
  if(u.origin!==baseURL)return route.abort();if(u.pathname==='/cloud-config.mjs')return route.fulfill({contentType:'text/javascript',body:`export const cloudConfig={firebase:{projectId:'mock-project',apiKey:'test-only'},apiBase:${JSON.stringify(baseURL+'/_protected-test')},providers:[]};`});
  if(u.pathname==='/_protected-test/api/stores')return json({stores:[{id:storeId,name:'保護下書きテスト店',role:'admin',hasState:true}]});
  if(u.pathname.endsWith('/events'))return json({kind:'idle',cursor:Number(u.searchParams.get('after'))});
  if(u.pathname.endsWith('/state'))return json(u.searchParams.get('since')==='1'?{revision:1,role:'admin',unchanged:true}:{revision:1,role:'admin',state:source});
  if(u.pathname.endsWith('/commands')){operations.push(route.request().postDataJSON());return json({error:{code:'revision-conflict',message:'隔離テストの競合'}},409);}
  return route.continue();
 });
 await page.goto('/#floor');await expect(page.getByText('保護下書きテスト店',{exact:true}).first()).toBeVisible();
 await page.getByRole('button',{name:'メニューを開く'}).click();await page.locator('#workspace-menu summary').filter({hasText:/^アカウント$/}).click();await page.getByRole('button',{name:'この端末の画面ロック',exact:true}).click();
 await page.locator('[name=deviceLockEnabled]').selectOption('on');await page.locator('[name=deviceNewPin]').fill(pin);await page.locator('[name=deviceConfirmPin]').fill(pin);await page.locator('#submit-dialog').click();await expect(page.getByRole('dialog')).not.toBeVisible();
 await openOrder(page);await page.getByRole('button',{name:'ドリンク',exact:true}).click();await page.locator('button.product[data-id=highball]').click();await page.locator('[name=quantity]').fill('3');
 await expect(page.locator('#order-draft-status')).toContainText('PINで暗号化した端末内');await expect.poll(async()=>{const rows=await vaultRows(page);return rows.some(row=>row.status==='active'&&row.hasCipher);}).toBeTruthy();
 expect(await page.evaluate(()=>sessionStorage.getItem('np-pos.order-drafts.cloud.v1'))).toBeNull();expect((await vaultRows(page))[0].plainKeys).not.toContain('data');expect(operations).toHaveLength(0);
 await closeDraft(page);
 await page.getByRole('button',{name:'メニューを開く'}).click();await page.locator('#workspace-menu summary').filter({hasText:/^アカウント$/}).click();await page.getByRole('button',{name:'この端末の画面ロック',exact:true}).click();
 await page.locator('[name=deviceCurrentPin]').fill(pin);await page.locator('[name=deviceNewPin]').fill('623801');await page.locator('[name=deviceConfirmPin]').fill('623801');await page.locator('#submit-dialog').click();await expect(page.locator('.form-error')).toContainText('PINの変更・解除前');await page.getByRole('button',{name:'閉じる',exact:true}).click();
 await page.close();let reopened=await context.newPage();await reopened.goto('/#floor');await unlock(reopened);await openOrder(reopened);await expect(reopened.locator('[name=quantity]')).toHaveValue('3');await expect(reopened.getByRole('button',{name:'注文を確定',exact:true})).toBeDisabled();
 await reopened.getByRole('button',{name:'下書き内容を確認済み'}).click();await reopened.getByRole('button',{name:'注文を確定',exact:true}).click();await expect(reopened.locator('#order-draft-status')).toContainText('この控えは再送できません');await expect.poll(async()=>{const rows=await vaultRows(reopened);return rows.some(row=>row.status==='intent'&&row.hasCipher);}).toBeTruthy();
 expect(new Set(operations.map(x=>x.operationId)).size).toBe(1);expect((await vaultRows(reopened)).find(row=>row.status==='intent').operation).toBe(operations[0].operationId);await closeDraft(reopened);await reopened.close();reopened=await context.newPage();await reopened.goto('/#floor');await unlock(reopened);await openOrder(reopened);await expect(reopened.locator('#order-draft-status')).toContainText('この控えは再送できません');await expect(reopened.getByRole('button',{name:'注文を確定',exact:true})).toBeDisabled();expect(new Set(operations.map(x=>x.operationId)).size).toBe(1);
 reopened.once('dialog',d=>d.accept());await reopened.getByRole('button',{name:'送信済み候補の控えを破棄',exact:true}).click();await expect(reopened.locator('#order-draft-status')).toBeEmpty();expect((await vaultRows(reopened)).every(row=>row.status==='discarded'&&!row.hasCipher)).toBeTruthy();
});
