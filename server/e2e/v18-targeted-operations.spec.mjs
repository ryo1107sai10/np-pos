import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {createDemo} from '../../docs/engine.mjs';

for(const width of [390,1440])test(`V18 public sample split export and capacity (${width}px)`,async({page,baseURL})=>{
 const state=createDemo('closed');state.controls={managerDiscountRateBps:1234,legacy:{memo:'分割書き出し検証'}};
 await page.addInitScript(value=>{if(!localStorage.getItem('np-pos.demo.v1'))localStorage.setItem('np-pos.demo.v1',value);},JSON.stringify(state));
 await page.route('**/*',r=>r.request().url().startsWith(baseURL+'/')?r.continue():r.abort());await page.setViewportSize({width,height:900});await page.goto('/#tickets');
 const modal=page.locator('#dialog');await page.getByRole('button',{name:'締め済み履歴を分割表示'}).click();await modal.getByRole('button',{name:'保存方式の事前確認'}).click();
 await expect(modal).toContainText('V18 合計1752 MiB');const downloading=page.waitForEvent('download');await modal.getByRole('button',{name:'サンプル分割書き出し'}).click();
 const downloaded=await downloading;expect(downloaded.suggestedFilename()).toMatch(/np-pos-demo-split-.*\.ndjson/);
 const records=(await readFile(await downloaded.path(),'utf8')).trim().split('\n').map(JSON.parse);
 expect(records[0]).toMatchObject({type:'manifest',demo:true,format:'np-pos-demo-export-v1'});
 expect(records.some(r=>r.section==='controls'&&r.value.managerDiscountRateBps===1234)).toBeTruthy();
 expect(records.at(-1)).toMatchObject({type:'complete',demo:true,rows:records.length-2});
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});

test('V18 scoped cloud phone retrieves and updates selected print evidence without loading all documents',async({page,baseURL})=>{
 const uid='scope-v18-admin',storeId='scope-v18-print',state=createDemo('live'),date=state.day.date;state.closedDays=[];state.movements=[];state.printDocuments=[];
 const ticket=state.tickets[0],actor={id:uid,label:'テスト管理者',role:'admin'},at=Date.now(),calls=[],writes=[];let revision=42;
 const record={id:'remote-print-1',ticketId:ticket.id,ticketNumber:ticket.number,date,kind:'check',version:'draft:0',number:1,at,recipient:'',purpose:'',actor,delivery:{mode:'browser',width:58,events:[]}};
 const response=()=>({revision,historyRevision:28,role:'admin',state:{...state,closedDays:[],floorMonthSales:0},liveScope:{commands:['recordPrintResult','issuePrintDocument'],closedDates:[],openingCashHints:[],omittedFields:['closedDays','movements','printDocuments.history']}});
 await page.addInitScript(({uid,storeId})=>localStorage.setItem('np-pos.cloud-workspace.v1',JSON.stringify({uid,id:storeId})),{uid,storeId});
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url()),json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(u.hostname==='www.gstatic.com'&&u.pathname.endsWith('firebase-app.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:'export const getApps=()=>[];export const initializeApp=()=>({});'});
  if(u.hostname==='www.gstatic.com'&&u.pathname.endsWith('firebase-auth.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:`const user={uid:${JSON.stringify(uid)},email:'scope@example.test',emailVerified:true,getIdToken:async()=> 'test-only'};const auth={currentUser:user};export const getAuth=()=>auth;export const onAuthStateChanged=(auth,fn)=>{queueMicrotask(()=>fn(user));return ()=>{};};`});
  if(u.origin!==baseURL)return route.abort();
  if(u.pathname==='/cloud-config.mjs')return route.fulfill({contentType:'text/javascript',body:`export const cloudConfig={firebase:{projectId:'mock-project',apiKey:'test-only'},apiBase:${JSON.stringify(baseURL+'/_scope-v18')},providers:[]};`});
  if(u.pathname==='/_scope-v18/api/stores')return json({stores:[{id:storeId,name:'印刷分割テスト店',role:'admin',hasState:true}]});
  if(u.pathname.endsWith('/events'))return json({kind:'idle',cursor:Number(u.searchParams.get('after'))});
  if(u.pathname.endsWith('/state'))return json(u.searchParams.get('since')===String(revision)?{role:'admin',revision,historyRevision:28,unchanged:true}:response());
  if(u.pathname.endsWith('/ledger/print-history')){
   const q=Object.fromEntries(u.searchParams);calls.push(q);expect(q.revision).toBe(String(revision));return json({revision,records:[record],total:1,nextAfter:null});
  }
  if(u.pathname.endsWith('/commands')){
   const body=route.request().postDataJSON();expect(body).toMatchObject({expectedRevision:revision,historyRevision:28,liveScope:true,command:{type:'recordPrintResult',documentId:record.id,date,status:'confirmed',reason:'紙を確認'}});
   writes.push(body.command);record.delivery.events.push({status:'confirmed',at:Date.now(),actor,reason:'紙を確認'});revision++;return json(response());
  }
  return route.continue();
 });
 await page.setViewportSize({width:390,height:844});await page.goto('/#floor');await expect(page.getByRole('region',{name:'クラウド店舗'}).getByText('印刷分割テスト店',{exact:true})).toBeVisible();
 await page.getByRole('button',{name:'ホールのその他',exact:true}).click();await page.getByRole('button',{name:'印刷結果管理',exact:true}).click();const modal=page.locator('#dialog');
 await expect(modal).toContainText('1件の発行記録');await expect(modal).toContainText('結果未確認');
 await modal.getByRole('button',{name:'印刷結果を記録'}).click();await modal.locator('[name=printResultStatus]').selectOption('confirmed');await modal.locator('[name=printResultReason]').fill('紙を確認');
 await modal.getByRole('button',{name:'結果を記録',exact:true}).click();await expect.poll(()=>writes.length).toBe(1);await expect(modal.locator('strong').filter({hasText:'印刷済みを確認'})).toBeVisible();expect(calls.length).toBeGreaterThanOrEqual(2);
});
