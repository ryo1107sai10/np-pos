import {test,expect} from '@playwright/test';
import {apply,businessDate,createDemo,quote,summary} from '../../docs/engine.mjs';
import {readFile} from 'node:fs/promises';
import {liveScopeCommands} from '../../docs/live-scope.mjs';
import {demoClosedPeriod} from '../../docs/closed-period.mjs';
import {demoClosedLedgerPage} from '../../docs/archive-history-ui.mjs';
import {projectState} from '../policy.mjs';
const uid='v3-order-test',storeId='v3-store',actor={id:uid,label:'合成管理者',role:'admin'};
const mib=1024*1024;
const normalStorage={bytes:20*mib,maxBytes:24*mib,warning:true,normalizedHistory:true,normalizedHistoryBytes:8*mib,liveBytes:12*mib,liveMaxBytes:16*mib,historyMaxBytes:16*mib,fullStateMaxBytes:24*mib,fullStateAvailable:true};
async function mockCloud(page,baseURL,{state:stateHandler,commands,archive,ledger,inventory,audit,role='admin'}){
 await page.addInitScript(({uid,storeId})=>localStorage.setItem('np-pos.cloud-workspace.v1',JSON.stringify({uid,id:storeId})),{uid,storeId});
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url()),json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(u.hostname==='www.gstatic.com'&&u.pathname.endsWith('firebase-app.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:'export const getApps=()=>[];export const initializeApp=()=>({});'});
  if(u.hostname==='www.gstatic.com'&&u.pathname.endsWith('firebase-auth.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:`const user={uid:${JSON.stringify(uid)},email:'test@example.test',emailVerified:true,getIdToken:async()=> 'test-only'};const auth={currentUser:user};export const getAuth=()=>auth;export const onAuthStateChanged=(auth,fn)=>{queueMicrotask(()=>fn(user));return ()=>{};};`});
  if(u.origin!==baseURL)return route.abort();if(u.pathname==='/cloud-config.mjs')return route.fulfill({contentType:'text/javascript',body:`export const cloudConfig={firebase:{projectId:'mock-project',apiKey:'test-only'},apiBase:${JSON.stringify(baseURL+'/_v3-test')},providers:[]};`});
  if(u.pathname==='/_v3-test/api/stores')return json({stores:[{id:storeId,name:'分割保存テスト店',role,hasState:true}]});
  if(u.pathname.endsWith('/events'))return json({kind:'idle',cursor:Number(u.searchParams.get('after'))});
  if(u.pathname.endsWith('/state'))return json(stateHandler(u));
  if(u.pathname.endsWith('/commands'))return commands?json(commands(route.request().postDataJSON())):json({error:{code:'forbidden',message:'閲覧専用'}},403);
  if(u.pathname.endsWith('/inventory-ledger'))return json(inventory(u));
  if(u.pathname.endsWith('/audit')&&audit)return json(audit(u));
  if(u.pathname.startsWith('/_v3-test/api/')&&u.pathname.includes('/archive'))return json(archive(u));
  if(u.pathname.startsWith('/_v3-test/api/')&&u.pathname.includes('/ledger'))return json(ledger(u,{method:route.request().method(),body:route.request().method()==='POST'?route.request().postDataJSON():null}));
  return route.continue();
 });
}
function pastDay(){let at=Date.now()-86400000,s=createDemo('closed',at);const step=command=>{s=apply(s,command,at++,actor);};step({type:'open',date:businessDate(at),openingCash:20000});step({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});const id=s.tickets.at(-1).id;step({type:'settle',ticketId:id,payments:[{method:'cash',amount:quote(s,id).remaining}]});step({type:'depart',ticketId:id});step({type:'close',actualCash:summary(s).expectedCash});return s.closedDays[0];}

test('mobile mock-cloud ordinary order accepts a revision-fenced projected patch and continues to use prior history',async({page,baseURL})=>{
 let current=createDemo('live',Date.now()),revision=9;const prior=pastDay();current.closedDays=[prior];const requests=[],orders=[];
 const answer=(u)=>{requests.push(u.searchParams.toString());return u.searchParams.get('since')===String(revision)?{revision,role:'admin',unchanged:true}:{revision,role:'admin',state:current,historyRevision:4,storage:normalStorage};};
 await mockCloud(page,baseURL,{state:answer,commands:body=>{orders.push(body);current=apply(current,body.command,Date.now(),actor);delete current.auditLog;const live={...current};delete live.closedDays;revision++;return {revision,role:'admin',historyRevision:4,storage:normalStorage,liveOrderPatch:{baseRevision:body.expectedRevision,omittedFields:['closedDays'],state:live}};}});
 await page.setViewportSize({width:390,height:844});await page.goto('/#floor');
 await expect(page.getByRole('region',{name:'クラウド店舗'})).toContainText('分割保存テスト店');
 await expect(page.getByText(/営業・設定 12.0 MiB/)).toBeVisible();
 await page.getByRole('button',{name:/A-01 利用中/}).click();await page.getByRole('button',{name:'注文',exact:true}).click();await page.getByRole('button',{name:'ドリンク',exact:true}).click();await page.locator('button.product[data-id=highball]').click();await page.locator('[name=quantity]').fill('2');await page.getByRole('button',{name:'注文を確定',exact:true}).click();await expect(page.getByRole('dialog')).not.toBeVisible();
 expect(orders).toHaveLength(1);expect(orders[0]).toMatchObject({expectedRevision:9,liveOrderPatch:true,historyRevision:4,allowConcurrentOrder:true});
 await expect(page.locator('.detail')).toContainText('ハイボール');await expect(page.locator('.detail')).toContainText('×2');
 const close=page.getByRole('button',{name:'伝票詳細を閉じる',exact:true});if(await close.isVisible())await close.click();
 await page.getByRole('button',{name:'メニューを開く'}).click();await page.locator('#workspace-menu summary').filter({hasText:/^分析・レポート$/}).click();await page.getByRole('navigation',{name:'すべての機能'}).getByRole('button',{name:'日報',exact:true}).click();
 await page.locator('[data-report-options] summary').click();await page.locator('#report-day').selectOption(prior.date);await expect(page.locator('#workspace')).toContainText(prior.date);expect(requests.filter(query=>!query.includes('since=')).length).toBe(1);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});

test('oversize read-only response displays exact archive pages without fake sales or order actions on mobile',async({page,baseURL})=>{
 const storage={...normalStorage,bytes:25*mib,normalizedHistoryBytes:16*mib,liveBytes:9*mib,fullStateAvailable:false};
 const days=Array.from({length:31},(_,n)=>({date:new Date(Date.UTC(2026,9,31)-n*86400000).toISOString().slice(0,10),sales:1000+n,ticketCount:1,guests:1,archiveCount:1,detailsComplete:true}));
 const seen=[];await mockCloud(page,baseURL,{state:()=>({revision:50,role:'admin',state:null,historyReadOnly:true,storage}),archive:u=>{seen.push(u.searchParams.toString());const before=u.searchParams.get('before');const rows=(before?days.filter(d=>d.date<before):days).slice(0,30);return {revision:8,source:'indexed',days:rows,nextBefore:rows.length===30?rows.at(-1).date:null,unindexedDays:0};},ledger:()=>({revision:50,closedDays:null,historyBytes:16*mib,aggregateBytes:25*mib,normalized:true,owner:true,eligible:false,reason:'already-normalized',maxBytes:24*mib,liveBytes:9*mib,liveMaxBytes:16*mib,historyMaxBytes:16*mib,fullStateMaxBytes:24*mib,fullStateAvailable:false}),inventory:()=>({source:'indexed',revision:9,records:[{ordinal:0,movement:{id:'motion1',stockId:'synthetic-only',stockName:'合成の在庫品目',date:'2026-10-31',kind:'purchase',quantity:0.125,unit:'本',unitCost:100,valueChange:12.5}}],nextBefore:null,movementCount:1})});
 await page.setViewportSize({width:390,height:844});await page.goto('/#floor');await expect(page.getByRole('heading',{name:'履歴の閲覧専用'})).toBeVisible();
 await expect(page.getByRole('button',{name:/A-01/})).toHaveCount(0);await expect(page.getByRole('button',{name:'注文',exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:'締め済み履歴を分割表示'}).click();const modal=page.locator('#dialog');
 await expect(modal.locator('tbody tr')).toHaveCount(30);await expect(modal).toContainText('ページ 1 ／ 保存版 8');
 await modal.getByRole('button',{name:'次の30件'}).click();await expect(modal.locator('tbody tr')).toHaveCount(1);await expect(modal).toContainText('ページ 2 ／ 保存版 8');
 await modal.getByRole('button',{name:'前の30件'}).click();await expect(modal.locator('tbody tr')).toHaveCount(30);await expect(modal).toContainText('ページ 1 ／ 保存版 8');expect(seen.slice(1).every(value=>value.includes('revision=8'))).toBeTruthy();
 await modal.getByRole('button',{name:'保存方式の事前確認'}).click();await expect(modal).toContainText('営業中・設定等');await expect(modal).toContainText('全体取得は上限を超えています');
 await modal.getByRole('button',{name:'閉じる',exact:true}).click();await page.getByRole('button',{name:'在庫履歴を分割表示',exact:true}).click();await expect(modal).toContainText('合成の在庫品目');await expect(modal.locator('[name=inventoryLedgerStock] option')).toHaveCount(1);
 expect(await modal.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBeTruthy();
});

test('mobile scoped cloud serves live ordering and closes without loading historical snapshot; exact period CSV stays separate',async({page,baseURL})=>{
 let at=Date.now()-86400000,current=createDemo('closed',at),revision=30,historyRevision=20;
 const step=command=>{current=apply(current,command,at++,actor);};step({type:'open',date:businessDate(at),openingCash:20000});step({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});const id=current.tickets.at(-1).id;step({type:'settle',ticketId:id,payments:[{method:'cash',amount:quote(current,id).remaining}]});step({type:'depart',ticketId:id});step({type:'close',actualCash:summary(current).expectedCash});
 const prior=current.closedDays[0];current.controls={...current.controls,register:{...current.controls?.register,openingMode:'previous'}};
 const storage={...normalStorage,maxBytes:64*mib,bytes:30*mib,normalizedHistoryBytes:20*mib,liveBytes:10*mib,historyMaxBytes:56*mib,fullStateAvailable:false};
 const scopes=[],commands=[],periods=[],ledgerRevisions=[];
 const response=()=>({role:'admin',revision,historyRevision,storage,state:{...current,closedDays:[],floorMonthSales:null},liveScope:{commands:liveScopeCommands.filter(type=>!['setTicketCustomer','setTicketCompanion'].includes(type)),closedDates:current.closedDays.map(x=>x.date),openingCashHints:[{date:current.closedDays[0].date,actualCash:current.closedDays[0].actualCash}]}});
 await mockCloud(page,baseURL,{state:u=>{scopes.push(u.searchParams.toString());return response();},commands:body=>{commands.push(body);expect(body.expectedRevision).toBe(revision);expect(body.historyRevision).toBe(historyRevision);current=apply(current,body.command,Date.now(),actor);delete current.auditLog;revision++;if(body.command.type==='close')historyRevision=revision;return response();},ledger:u=>{const start=u.searchParams.get('start'),end=u.searchParams.get('end');if(u.pathname.endsWith('/ledger/period')){periods.push(u.pathname);return {...demoClosedPeriod(current,{start,end}),source:'indexed',revision:historyRevision};}ledgerRevisions.push(u.searchParams.get('revision'));return {...demoClosedLedgerPage(current,{date:u.pathname.split('/').at(-1),kind:u.searchParams.get('kind'),record:Number(u.searchParams.get('record'))}),source:'indexed',revision:historyRevision};}});
 await page.setViewportSize({width:390,height:844});await page.goto('/#reports');await expect(page.getByRole('heading',{name:'営業限定モード（履歴は分割取得）'})).toBeVisible();
 expect(new URL(page.url()).hash).toBe('#floor');await expect(page.getByText('取得不可',{exact:true}).first()).toBeVisible();await page.getByRole('button',{name:'ホールのその他',exact:true}).click();await expect(page.locator('#dialog').getByRole('button',{name:'レイアウト編集',exact:true})).toBeVisible();await page.locator('#dialog').getByRole('button',{name:'閉じる',exact:true}).click();
 await page.getByRole('button',{name:'メニューを開く'}).click();await page.getByRole('searchbox',{name:'機能を検索'}).fill('日報');await expect(page.getByRole('navigation',{name:'すべての機能'}).getByRole('button',{name:'日報',exact:true})).toHaveCount(0);await page.getByRole('button',{name:'メニューを閉じる'}).click();
 await page.getByRole('button',{name:'開店する',exact:true}).click();const modal=page.locator('#dialog');await expect(modal.locator('[name=openingCash]')).toHaveValue(String(prior.actualCash));await modal.getByRole('button',{name:'開店を確定'}).click();await expect(modal).not.toBeVisible();
 await page.getByRole('button',{name:/A-01 空席/}).click();await expect(modal.locator('[name=customerQuery]')).toHaveCount(0);await modal.getByRole('button',{name:'来店を確定'}).click();await expect(modal).not.toBeVisible();
 await page.getByRole('button',{name:'注文',exact:true}).click();await modal.getByRole('button',{name:'ドリンク',exact:true}).click();await modal.locator('button.product[data-id=highball]').click();await modal.locator('[name=quantity]').fill('1');await modal.getByRole('button',{name:'注文を確定',exact:true}).click();await expect(modal).not.toBeVisible();await expect(page.locator('.detail')).toContainText('ハイボール');
 await page.getByRole('button',{name:'会計へ進む',exact:true}).click();await modal.getByRole('button',{name:'会計を確定',exact:true}).click();await expect(modal).not.toBeVisible();
 await page.getByRole('button',{name:'退店・卓を解放',exact:true}).click();await modal.getByRole('button',{name:'退店・卓を解放',exact:true}).click();await expect(modal).not.toBeVisible();
 const closeDetails=page.getByRole('button',{name:'伝票詳細を閉じる',exact:true});if(await closeDetails.isVisible())await closeDetails.click();
 await page.getByRole('button',{name:'ホールのその他',exact:true}).click();await page.getByRole('button',{name:'閉店処理',exact:true}).click();await modal.locator('[name=actualCash]').fill(String(summary(current).expectedCash));await modal.getByRole('button',{name:'閉店を確定',exact:true}).click();await expect(modal).not.toBeVisible();
 expect(new URL(page.url()).hash).toBe('#floor');expect(commands.map(x=>x.command.type)).toEqual(['open','seat','order','settle','depart','close']);expect(commands.every(x=>x.liveScope===true&&x.allowConcurrentOrder===(x.command.type==='order'?true:undefined)&&x.liveOrderPatch===undefined)).toBeTruthy();expect(scopes.every(q=>q.includes('liveScope=1')&&!q.includes('liveOrderPatch'))).toBeTruthy();
 await page.getByRole('button',{name:'締め済み期間集計',exact:true}).click();await expect(modal.getByRole('heading',{name:'締め済み期間集計',exact:true})).toBeVisible();await modal.locator('[name=archiveStart]').fill(prior.date);await modal.locator('[name=archiveEnd]').fill(current.day.date);await modal.getByRole('button',{name:'期間集計',exact:true}).click();await expect(modal).toContainText('2営業日');
 const [download]=await Promise.all([page.waitForEvent('download'),modal.getByRole('button',{name:'締め済み日別CSV',exact:true}).click()]);expect(download.suggestedFilename()).toMatch(/np-pos-closed-period.*\.csv/);
 const csv=await readFile(await download.path(),'utf8');expect(csv).toContain(prior.date);expect(csv).toContain(current.day.date);expect(csv).not.toContain('売掛');expect(periods.every(path=>path.endsWith('/ledger/period'))).toBeTruthy();
 await modal.getByText('日別の売上・受取・経費',{exact:true}).click();await modal.getByRole('button',{name:prior.date,exact:true}).click();await expect(modal).toContainText('締め済み伝票の詳細');await expect(modal.locator('tbody tr')).toHaveCount(1);expect(ledgerRevisions).toEqual([String(historyRevision),String(historyRevision)]);await modal.getByRole('button',{name:'期間集計へ戻る',exact:true}).click();await expect(modal).toContainText('2営業日');
 expect(await modal.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBeTruthy();
});

function currentDayFacts(current){
 const c=current.day.status==='open'?{...summary(current),openingCash:current.day.openingCash,actualCash:null,discrepancy:null}:current.closedDays.find(row=>row.date===current.day.date);
 return {date:current.day.date,status:current.day.status,sales:c.sales,guests:c.guests,tickets:c.tickets,cash:c.payments.cash,card:c.payments.card,qr:c.payments.qr,cashIn:c.cashIn,cashOut:c.cashOut,expenses:c.expenses,openingCash:c.openingCash,expectedCash:c.expectedCash,actualCash:c.actualCash,discrepancy:c.discrepancy,cashMovementCount:c.cashMovements?.length??null};
}
test('mobile scoped kitchen sends a direct stage update at the current revision',async({page,baseURL})=>{
 let current=createDemo('live',Date.now()),revision=25;
 const historyRevision=14,commands=[];
 const ticket=current.tickets.find(row=>row.status==='open'&&row.tableIds.includes('a1'));
 const line=ticket.lines.find(row=>row.menuId==='castDrink');
 const response=()=>({role:'admin',revision,historyRevision,
   state:{...current,closedDays:[],tickets:current.tickets.filter(row=>['open','paid'].includes(row.status)).map(row=>{
     if(row.id===ticket.id)return row;
     const {total,remaining}=quote(current,row.id);
     return {...row,npTargetStub:true,npFloorQuote:{total,remaining},lines:[],payments:[],deposits:[]};
   })},
   liveScope:{commands:['kitchenStage'],closedDates:[],openingCashHints:[],
     omittedFields:['closedDays','tickets.completed-history','tickets.active-details'],streamedArchiveMode:true}});
 await mockCloud(page,baseURL,{state:response,commands:body=>{
   commands.push(body);
   current=apply(current,body.command,Date.now(),actor);
   revision++;
   return response();
 }});
 await page.setViewportSize({width:390,height:844});
 await page.goto('/#kitchen');
 const board=page.getByRole('region',{name:'未提供の注文',exact:true});
 const card=board.locator(`[data-kitchen-line="${line.id}"]`);
 await expect(board.getByRole('button',{name:'ホールで卓を確認',exact:true})).toBeVisible();
 await card.getByRole('button',{name:'調理開始',exact:true}).click();
 await expect(card.getByText('調理中',{exact:true})).toBeVisible();
 await card.getByRole('button',{name:'提供済みにする',exact:true}).click();
 await expect(card).toHaveCount(0);
 expect(commands).toHaveLength(2);
 expect(commands.map(({expectedRevision,historyRevision,liveScope,command})=>({expectedRevision,historyRevision,liveScope,command}))).toEqual(
   ['preparing','served'].map((stage,index)=>({expectedRevision:25+index,historyRevision,liveScope:true,
     command:{type:'kitchenStage',ticketId:ticket.id,lineId:line.id,stage}})));
});

for(const viewport of [{width:1280,height:900},{width:390,height:844}])test(`scoped current-day report, cash, print and inventory at ${viewport.width}px`,async({page,baseURL})=>{
 let current=createDemo('closed',Date.now()),revision=80;const commands=[],at=Date.now();const step=command=>{current=apply(current,command,at,actor);};step({type:'open',date:businessDate(at),openingCash:20000});step({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});const ticketId=current.tickets.at(-1).id;step({type:'settle',ticketId,payments:[{method:'cash',amount:quote(current,ticketId).remaining}]});step({type:'depart',ticketId});
 const initialExpected=summary(current).expectedCash,number=current.tickets.find(row=>row.id===ticketId).number;
 const response=()=>({role:'admin',revision,historyRevision:60,state:{...current,closedDays:[],floorMonthSales:summary(current).sales},liveScope:{commands:[...liveScopeCommands],closedDates:[],openingCashHints:[],todayReport:currentDayFacts(current)}});
 await page.addInitScript(()=>{window.print=()=>{};});
 await mockCloud(page,baseURL,{state:response,commands:body=>{commands.push(body);expect(body.expectedRevision).toBe(revision);expect(body.historyRevision).toBe(60);current=apply(current,body.command,Date.now(),actor);delete current.auditLog;revision++;return response();}});
 await page.setViewportSize(viewport);await page.goto('/#reports');await expect(page.getByRole('heading',{name:'今日の売上',exact:true})).toBeVisible();await page.locator('[data-report-options] summary').click();await expect(page.getByRole('heading',{name:'最新営業日のみ'})).toBeVisible();await expect(page.getByRole('heading',{name:'決済方法別の受取額'})).toBeVisible();
 const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'本営業日サマリーCSV',exact:true}).click()]);const csv=await readFile(await download.path(),'utf8');expect(csv).toContain(String(initialExpected));expect(csv).not.toContain('売掛');expect(csv).toContain('営業中（取得時点）');
 await page.getByRole('button',{name:`No. ${number}`,exact:true}).click();const modal=page.locator('#dialog');await modal.getByRole('button',{name:'レシートを印刷',exact:true}).click();await modal.getByRole('button',{name:'印刷する',exact:true}).click();await expect(modal).not.toBeVisible();
 await page.getByRole('button',{name:'印刷結果管理',exact:true}).click();await expect(modal.locator('[name=printHistoryDate]')).toBeDisabled();await modal.getByRole('button',{name:'印刷結果を記録',exact:true}).click();await modal.locator('[name=printResultStatus]').selectOption('confirmed');await modal.locator('[name=printResultReason]').fill('用紙を確認した');await modal.getByRole('button',{name:'結果を記録',exact:true}).click();await expect(modal).toContainText('用紙を確認した');await modal.getByRole('button',{name:'閉じる',exact:true}).click();
 await page.getByRole('region',{name:'本営業日のサマリー'}).getByRole('button',{name:'入出金管理',exact:true}).click();
 const cashOverview=page.getByRole('region',{name:'今日の入出金',exact:true});
 await expect(cashOverview.locator('.np-cash-balance')).toContainText('¥'+initialExpected.toLocaleString('ja-JP'));
 await cashOverview.getByRole('button',{name:'経費を記録',exact:true}).click();
 await expect(modal.locator('[name=cashKind]')).toHaveValue('expense');
 await modal.locator('[name=cashKind]').selectOption('deposit');await expect(modal.locator('[name=cashCategory] option[value=safe]')).toHaveCount(0);
 await modal.locator('[name=cashKind]').selectOption('expense');await modal.locator('[name=cashAmount]').fill('300');await modal.locator('[name=reason]').fill('備品費');
 await modal.getByRole('button',{name:'入出金を保存',exact:true}).click();await expect(modal).not.toBeVisible();
 const cashRow=page.locator('[data-cash-row]').filter({hasText:'備品費'});
 await expect(cashRow).toBeVisible();expect(summary(current).expectedCash).toBe(initialExpected-300);
 await cashRow.locator('summary').click();await cashRow.getByRole('button',{name:'訂正',exact:true}).click();
 await modal.locator('[name=cashAmount]').fill('500');await modal.locator('[name=cashCorrectionReason]').fill('金額を訂正');
 await modal.getByRole('button',{name:'訂正を保存',exact:true}).click();await expect(modal).not.toBeVisible();expect(summary(current).expectedCash).toBe(initialExpected-500);
 await page.getByRole('searchbox',{name:'理由や区分で検索'}).fill('備品');
 await page.locator('[data-work-options=cash-tools] > summary').click();
 const [cashDownload]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'本営業日入出金CSV'}).click()]);
 expect(await readFile(await cashDownload.path(),'utf8')).toContain('備品費');
 const cashOptions=cashRow.locator('details');
 if(!(await cashOptions.evaluate(element=>element.open)))await cashOptions.locator('summary').click();
 await cashRow.getByRole('button',{name:'取消',exact:true}).click();await modal.locator('[name=cashCorrectionReason]').fill('誤登録');
 await modal.getByRole('button',{name:'取消を確定'}).click();await expect(modal).not.toBeVisible();
 expect(summary(current).expectedCash).toBe(initialExpected);await expect(cashRow).toContainText('取消済み');
 const menu=page.getByRole('button',{name:'メニューを開く'});await menu.click();await page.locator('#workspace-menu summary').filter({hasText:/^営業$/}).click();await page.getByRole('navigation',{name:'すべての機能'}).getByRole('button',{name:'在庫',exact:true}).click();await expect(page.getByRole('heading',{name:'現在の在庫残高'})).toBeVisible();await page.getByRole('button',{name:/の入庫$/}).first().click();await modal.locator('[name=quantity]').fill('1');await modal.locator('[name=reason]').fill('仕入検証');await modal.getByRole('button',{name:'入出庫を記録',exact:true}).click();await expect(modal).not.toBeVisible();
 expect(commands.map(item=>item.command.type)).toEqual(['issuePrintDocument','recordPrintResult','recordCashMovement','editCashMovement','voidCashMovement','recordStockOperation']);expect(commands.every(item=>item.liveScope===true)).toBeTruthy();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
 await page.goto('/#tickets');
 const history=page.getByRole('region',{name:'伝票の一覧'});
 await expect(history.getByRole('heading',{name:'今日の伝票',exact:true})).toBeVisible();
 await history.getByRole('button',{name:`会計内容 No. ${number} ${current.day.date}`,exact:true}).click();
 await expect(modal.getByRole('heading',{name:`会計内訳 No. ${number}`,exact:true})).toBeVisible();
 await modal.locator('.receipt-options > summary').click();
 await expect(modal.getByRole('button',{name:/^レシートを(再)?印刷$/})).toBeVisible();
});

test('staff scoped mobile floor supports authorized order, not manager history, close or hidden sales',async({page,baseURL})=>{
 let current=createDemo('live'),revision=70;current.rolePolicy={...current.rolePolicy,staff:{label:'スタッフ',disabled:['reports']}};
 const commands=[],requests=[];const result=()=>({role:'staff',revision,historyRevision:60,state:{...projectState(current,'staff',uid),floorMonthSales:null},liveScope:{commands:['seat','order','settle','depart','move','extend'],closedDates:[],openingCashHints:[]}});
 await mockCloud(page,baseURL,{role:'staff',state:u=>{requests.push(u.searchParams.toString());return result();},commands:body=>{commands.push(body);current=apply(current,body.command,Date.now(),{...actor,role:'staff'});revision++;return result();}});
 await page.setViewportSize({width:390,height:844});await page.goto('/#floor');await expect(page.getByRole('heading',{name:'営業限定モード（履歴は分割取得）'})).toBeVisible();
 await page.getByRole('button',{name:'ホールのその他',exact:true}).click();
 for(const label of ['閉店処理','締め済み履歴を分割表示','締め済み期間集計','在庫履歴を分割表示','レイアウト編集'])await expect(page.getByRole('button',{name:label,exact:true})).toHaveCount(0);
 await page.locator('#dialog').getByRole('button',{name:'閉じる',exact:true}).click();
 await expect(page.getByText('月間売上',{exact:true})).toHaveCount(0);await expect(page.getByText('営業売上',{exact:true})).toHaveCount(0);
 await page.getByRole('button',{name:/A-01 利用中/}).click();await page.getByRole('button',{name:'注文',exact:true}).click();const modal=page.locator('#dialog');await modal.getByRole('button',{name:'ドリンク',exact:true}).click();await modal.locator('button.product[data-id=highball]').click();await modal.locator('[name=quantity]').fill('1');await modal.getByRole('button',{name:'注文を確定',exact:true}).click();await expect(modal).not.toBeVisible();await expect(page.locator('.detail')).toContainText('ハイボール');
 expect(commands[0]).toMatchObject({liveScope:true,historyRevision:60,expectedRevision:70,allowConcurrentOrder:true});expect(requests.every(q=>q.includes('liveScope=1'))).toBeTruthy();
});

test('scoped floor searches existing customer master with no inferred visit history and edits current visit association',async({page,baseURL})=>{
 let current=createDemo('closed'),revision=50;const at=Date.now(),commands=[];const step=command=>{current=apply(current,command,at,actor);};step({type:'saveCustomer',customer:{name:'合成顧客検索',kana:'ごうせい'}});const customerId=current.customers.at(-1).id;step({type:'open',date:businessDate(at),openingCash:20000});
 const response=()=>({role:'admin',revision,historyRevision:30,state:{...current,closedDays:[],floorMonthSales:summary(current).sales},liveScope:{commands:[...liveScopeCommands],closedDates:[],openingCashHints:[],todayReport:currentDayFacts(current)}});
 await mockCloud(page,baseURL,{state:response,commands:body=>{commands.push(body);step(body.command);revision++;return response();}});await page.setViewportSize({width:390,height:844});await page.goto('/#floor');await expect(page.getByRole('heading',{name:'営業限定モード（履歴は分割取得）'})).toBeVisible();
 await page.getByRole('button',{name:/A-01 空席/}).click();const modal=page.locator('#dialog');await expect(modal.locator('[name=customerQuery]')).toHaveValue('');await expect(modal.locator('[name=seatGuestChoice]')).toHaveCount(0);await modal.locator('[name=customerQuery]').fill('合成顧客検索');await modal.locator('[name=seatGuestChoice]').check();await expect(modal).toContainText('代表のお客様');await expect(modal.locator('.np-seat-customer-hints')).toHaveCount(0);await modal.getByRole('button',{name:'来店を確定'}).click();await expect(modal).not.toBeVisible();expect(current.tickets.at(-1).customerId).toBe(customerId);
 await page.getByRole('button',{name:'伝票のその他',exact:true}).click();await page.getByRole('button',{name:'顧客を設定',exact:true}).click();await modal.getByRole('button',{name:'ひもづけを解除',exact:true}).click();await modal.getByRole('button',{name:'顧客の設定を保存'}).click();await expect(modal).not.toBeVisible();expect(current.tickets.at(-1).customerId??null).toBeNull();expect(commands.map(item=>item.command.type)).toEqual(['seat','setTicketCustomer']);
});

test('mobile owner confirms all five storage migrations and verifies fresh capacity without replacing state with mutation responses',async({page,baseURL})=>{
 const prior=pastDay(),current=createDemo('closed',Date.now());current.closedDays=[prior];let revision=12,phase=0;const writes=[];
 const before={...normalStorage,bytes:15*mib,maxBytes:48*mib,liveBytes:7*mib,normalizedHistoryBytes:8*mib,historyMaxBytes:32*mib};
 const storage=()=>phase===0?{bytes:15*mib,maxBytes:16*mib,warning:true}:phase===1?before:{...before,maxBytes:80*mib,liveBytes:5*mib,mediaNormalized:true,mediaBytes:2*mib,mediaCount:100,mediaMaxBytes:32*mib,...(phase>=3&&{maxBytes:208*mib,historyMaxBytes:128*mib,mediaMaxBytes:64*mib,entityNormalized:true,entityRowsCount:321}),...(phase>=4&&{maxBytes:336*mib,liveBytes:4*mib,inventoryNormalized:true,inventoryBytes:1*mib,inventoryCount:100,inventoryMaxBytes:128*mib}),...(phase===5&&{maxBytes:464*mib,liveBytes:3*mib,typedNormalized:true,typedRowCount:120,cashNormalized:true,cashBytes:1*mib,cashCount:50,cashMaxBytes:128*mib})};
 await mockCloud(page,baseURL,{state:()=>({revision,role:'admin',state:current,...(phase&&{historyRevision:8}),storage:storage()}),archive:()=>({revision:8,source:'indexed',days:[{date:prior.date,sales:prior.sales,ticketCount:1,guests:1,archiveCount:1,detailsComplete:true}],nextBefore:null,unindexedDays:0}),ledger:(url,{method,body})=>{
   if(method==='POST'){expect(url.pathname.endsWith(phase===0?'/ledger':phase===1?'/ledger/media':phase===2?'/ledger/entities':phase===3?'/ledger/inventory':'/ledger/operational')).toBeTruthy();writes.push(body);expect(body.expectedRevision).toBe(revision);phase++;revision++;return {revision,role:'admin',storage:storage(),liveScope:{commands:[],closedDates:[],openingCashHints:[]},state:null};}
   const usage=storage();return {revision,closedDays:1,historyBytes:8*mib,aggregateBytes:usage.bytes,normalized:phase>0,owner:true,eligible:phase===0,reason:phase===0?'eligible':'already-normalized',...usage,...(phase>0&&{mediaEligible:phase===1,mediaReason:phase>=2?'media-already-normalized':'media-eligible',mediaPreviewCount:100,mediaPreviewBytes:2*mib}),...(phase>=2&&{entityEligible:phase===2,entityReason:phase>=3?'entity-already-normalized':'entity-eligible',entityPreviewRows:321}),...(phase>=3&&{inventoryEligible:phase===3,inventoryReason:phase>=4?'inventory-already-externalized':'inventory-eligible',inventoryExternalized:phase>=4,inventoryMovementCount:100,inventoryBytes:1*mib,inventoryPreviewCount:100,inventoryPreviewBytes:1*mib}),...(phase>=4&&{typedEligible:phase===4,typedReason:phase===5?'typed-already-normalized':'typed-eligible',typedPreviewRows:120,cashPreviewCount:50})};
 }});
 await page.setViewportSize({width:390,height:844});await page.goto('/#tickets');const modal=page.locator('#dialog');await page.getByRole('button',{name:'締め済み履歴を分割表示'}).click();await modal.getByRole('button',{name:'保存方式の事前確認'}).click();await modal.locator('[name=historyCompactionReason]').fill('隔離締め履歴の切替');page.once('dialog',dialog=>dialog.accept());await modal.getByRole('button',{name:'締め履歴の保存方式を切り替える'}).click();await expect(modal).toContainText('顧客写真の独立保存');
 await modal.locator('[name=mediaCompactionReason]').fill('隔離写真保存の切替');page.once('dialog',dialog=>dialog.accept());await modal.getByRole('button',{name:'写真の保存方式を切り替える'}).click();await expect(modal).toContainText('顧客写真は独立して保存されています。');await expect(modal).toContainText('100件');await modal.locator('[name=entityCompactionReason]').fill('隔離個別レコード切替');page.once('dialog',dialog=>dialog.accept());await modal.getByRole('button',{name:'個別レコード保存へ切り替える'}).click();await expect(modal).toContainText('個別レコード保存を使用しています。');await expect(modal).toContainText('208.00 MiB');await expect(modal).toContainText('321行');await modal.locator('[name=inventoryCompactionReason]').fill('隔離在庫台帳切替');page.once('dialog',dialog=>dialog.accept());await modal.getByRole('button',{name:'在庫台帳の保存方式を切り替える'}).click();await expect(modal).toContainText('在庫台帳は専用領域に保存されています。');await expect(modal).toContainText('336.00 MiB');await modal.locator('[name=operationalCompactionReason]').fill('隔離業務台帳切替');page.once('dialog',dialog=>dialog.accept());await modal.getByRole('button',{name:'業務台帳の保存方式を切り替える'}).click();await expect(modal).toContainText('業務台帳の個別レコード保存を使用しています。');await expect(modal).toContainText('464.00 MiB');expect(writes).toHaveLength(5);expect(writes.map(row=>row.reason)).toEqual(['隔離締め履歴の切替','隔離写真保存の切替','隔離個別レコード切替','隔離在庫台帳切替','隔離業務台帳切替']);expect(writes.every(row=>/^[a-f0-9-]{36}$/.test(row.operationId))).toBeTruthy();expect(writes[0].operationId).not.toBe(writes[1].operationId);expect(await modal.evaluate(el=>el.scrollWidth<=el.clientWidth)).toBeTruthy();
});

test('scoped mobile report corrects the tender and reopens a cancelled current-day receipt without changing old history',async({page,baseURL})=>{
 let current=createDemo('closed'),revision=81;const at=Date.now(),commands=[];
 const step=command=>{current=apply(current,command,at,actor);};
 step({type:'open',date:businessDate(at),openingCash:20000});step({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});
 const id=current.tickets.at(-1).id;
 step({type:'order',ticketId:id,items:[{menuId:'highball',quantity:1,castIds:[]}]});
 const amount=quote(current,id).remaining;step({type:'settle',ticketId:id,payments:[{method:'cash',amount}]});step({type:'depart',ticketId:id});
 const number=current.tickets.find(row=>row.id===id).number;
 const response=()=>({role:'admin',revision,historyRevision:60,state:{...current,closedDays:[],floorMonthSales:summary(current).sales},liveScope:{commands:[...liveScopeCommands],closedDates:[],openingCashHints:[],todayReport:currentDayFacts(current)}});
 await mockCloud(page,baseURL,{state:response,audit:()=>({events:current.auditLog??[],nextBefore:null}),commands:body=>{commands.push(body);step(body.command);revision++;return response();}});
 await page.setViewportSize({width:390,height:844});await page.goto('/#floor');await page.getByRole('button',{name:'本営業日の日報',exact:true}).click();
 await page.getByRole('button',{name:`No. ${number}`,exact:true}).click();const modal=page.locator('#dialog');
 await modal.getByRole('button',{name:'支払方法を訂正',exact:true}).click();
 await modal.locator('[name=correction-cash]').fill('0');await modal.locator('[name=correction-card]').fill(String(amount));await modal.locator('[name=reason]').fill('隔離支払方法の訂正');await modal.getByRole('button',{name:'支払方法の訂正を保存'}).click();
 await expect(modal.getByRole('button',{name:'会計を取り消す',exact:true})).toBeVisible();
 expect(summary(current).expectedCash).toBe(20000);expect(summary(current).sales).toBe(amount);
 await modal.getByRole('button',{name:'会計を取り消す',exact:true}).click();await modal.locator('[name=cancellationMode]').selectOption('accountingCorrection');await modal.locator('[name=reason]').fill('隔離会計取消');await modal.getByRole('button',{name:'会計取消を確定'}).click();
 await expect(modal).not.toBeVisible();await expect(page.getByRole('heading',{name:'本営業日の取消・返金済み伝票'})).toBeVisible();expect(summary(current).sales).toBe(0);
 await page.getByRole('button',{name:'取消の内容を確認'}).click();await expect(modal).toContainText('隔離会計取消');await modal.getByRole('button',{name:'伝票を再オープン'}).click();await modal.locator('[name=tableIds][value=a1]').check();await modal.locator('[name=reason]').fill('隔離再オープン');await modal.getByRole('button',{name:'再オープンを確定'}).click();await expect(modal).not.toBeVisible();
 expect(current.tickets.find(row=>row.id===id).status).toBe('open');expect(current.cancelledSettlements[0].reopenedTicketId).toBe(id);
 expect(commands.map(x=>x.command.type)).toEqual(['correctSettledTicketPayments','cancelSettlement','reopenTicket']);expect(commands.every(x=>x.liveScope===true&&x.historyRevision===60)).toBeTruthy();
 await page.getByRole('button',{name:'伝票のその他',exact:true}).click();await page.getByRole('button',{name:'操作履歴',exact:true}).click();
 await expect(modal).toContainText('隔離会計取消');await expect(modal).toContainText('隔離再オープン');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});

test('scoped departure preserves the released table when the updated workspace omits its receipt',async({page,baseURL})=>{
 const at=Date.now();
 let current=apply(createDemo('closed',at),{type:'open',openingCash:15000},at,actor),revision=70;
 current=apply(current,{type:'seat',tableIds:['a1','a2'],guests:2,setId:'set60'},at,actor);
 const ticketId=current.tickets[0].id;
 current=apply(current,{type:'settle',ticketId,payments:[{method:'cash',amount:quote(current,ticketId).remaining}]},at,actor);
 const commands=[];
 const response=()=>({role:'admin',revision,historyRevision:60,
   state:{...current,closedDays:[],tickets:current.tickets.filter(row=>['open','paid'].includes(row.status)),floorMonthSales:summary(current).sales},
   liveScope:{commands:['depart'],closedDates:[],openingCashHints:[],omittedFields:['closedDays','tickets.completed-history'],todayReport:currentDayFacts(current)}});
 await mockCloud(page,baseURL,{state:response,commands:body=>{
   commands.push(body.command);
   current=apply(current,body.command,Date.now(),actor);
   delete current.auditLog;
   revision++;
   return response();
 }});
 await page.setViewportSize({width:390,height:820});
 await page.goto('/#floor');
 const table=page.locator('.floor-content [data-action=table][data-id=a2]'),modal=page.locator('#dialog');
 await expect(page.getByRole('region',{name:'クラウド店舗'})).toContainText('同期済み');
 await table.click();
 const detail=page.getByRole('complementary',{name:'伝票詳細'});
 await expect(detail.getByRole('heading',{name:'A-02',exact:true})).toBeVisible();
 await detail.getByRole('button',{name:'退店・卓を解放',exact:true}).click();
 await modal.getByRole('button',{name:'退店・卓を解放',exact:true}).click();
 await expect(modal).not.toBeVisible();
 await expect(page.getByRole('region',{name:'直前に操作した卓'})).toContainText('退店を確定しました。');
 await expect(table).toHaveAttribute('aria-pressed','true');
 await expect(table).toBeDisabled();
 await expect(page.getByRole('heading',{name:'座席一覧',exact:true})).toBeFocused();
 expect(commands).toEqual([{type:'depart',ticketId}]);
 expect(response().state.tickets).toEqual([]);
});
