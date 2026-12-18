import {test,expect} from '@playwright/test';
import {apply,createDemo,quote,summary,previewPartialRefund} from '../../docs/engine.mjs';
test('mobile demo requires a second admin and records approved partial refund without duplicate execution',async({page})=>{
 await page.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:8120/')?route.continue():route.abort());await page.setViewportSize({width:390,height:844});
 const now=Date.now();let state=apply(createDemo('closed',now),{type:'open',openingCash:20_000},now);state=apply(state,{type:'seat',tableIds:['a1'],guests:1,setId:'set60'},now);const ticketId=state.tickets[0].id;
 state=apply(state,{type:'order',ticketId,items:[{menuId:'castDrink',quantity:1,castIds:['cast2']}]},now);const lineId=state.tickets[0].lines.find(row=>row.menuId==='castDrink').id;const total=quote(state,ticketId).total;state=apply(state,{type:'settle',ticketId,payments:[{method:'cash',amount:total}]},now);
 await page.addInitScript(snapshot=>{if(!localStorage.getItem('np-pos.demo.v1'))localStorage.setItem('np-pos.demo.v1',snapshot);},JSON.stringify(state));
 await page.goto('/#refund-approvals');await page.getByRole('button',{name:'二者承認を有効にする',exact:true}).click();await page.locator('[name=reason]').fill('管理の強化');await page.getByRole('button',{name:'有効化する',exact:true}).click();await expect(page.getByText('二者承認：有効（直接取消・返金を拒否）')).toBeVisible();
 await page.goto('/#reports');const modal=page.locator('#dialog');await page.locator(`[data-action=history-receipt][data-id="${ticketId}"]`).first().click();await modal.getByRole('button',{name:'部分返金',exact:true}).click();await modal.locator(`[data-action=partial-refund-line][data-id="${lineId}"]`).click();await modal.locator('[name=partialRefundMethod]').selectOption('cash');await modal.locator('[name=reason]').fill('承認を依頼する');await modal.getByRole('button',{name:'承認依頼を作成',exact:true}).click();
 await expect(page.getByRole('heading',{name:'返金・取消承認',exact:true})).toBeVisible();await expect(page.getByRole('button',{name:'内容を審査して承認'})).toHaveCount(0);await page.getByRole('button',{name:'デモ管理者A/Bを切り替え'}).click();await page.getByRole('button',{name:'内容を審査して承認'}).click();await modal.locator('[name=reason]').fill('明細を確認した');await modal.getByRole('button',{name:'承認する',exact:true}).click();await expect(page.getByRole('heading',{name:/部分返金 ・ 承認済み・未記録/})).toBeVisible();
 const approved=await page.evaluate(()=>JSON.parse(localStorage.getItem('np-pos.demo.v1')));expect(approved.partialRefunds?.length??0).toBe(0);expect(approved.refundApproval.entries[0].history.map(x=>x.type)).toEqual(['requested','approved']);expect(approved.refundApproval.entries[0].history[0].actor.id).not.toBe(approved.refundApproval.entries[0].history[1].actor.id);
 await page.getByRole('button',{name:'承認済みの操作を記録'}).click();await modal.locator('[name=confirmExternal]').check();await modal.locator('[name=reason]').fill('合成デモの返金照合');await modal.getByRole('button',{name:'記録を確定する',exact:true}).click();await expect(page.getByRole('heading',{name:/部分返金 ・ 記録済み/})).toBeVisible();
 const result=await page.evaluate(()=>JSON.parse(localStorage.getItem('np-pos.demo.v1')));expect(result.partialRefunds).toHaveLength(1);expect(summary(result).sales).toBe(total-result.partialRefunds[0].refundPayments.cash);expect(result.refundApproval.entries[0].history.at(-1).type).toBe('executed');await expect(page.getByRole('button',{name:'承認済みの操作を記録'})).toHaveCount(0);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
 await page.goto('/#tickets');
 await page.getByRole('button',{name:'締め済み履歴を分割表示'}).click();
 const ledger=modal.getByRole('region',{name:'業務台帳の個別閲覧'});
 await ledger.locator('[name=operationalKind]').selectOption('partial-refund');
 await ledger.locator('[name=operationalRecordId]').fill(result.partialRefunds[0].id);
 await ledger.getByRole('button',{name:'業務記録を検索'}).click();
 await expect(ledger).toContainText('部分返金履歴 ／ 1件');
 await expect(ledger).toContainText('承認を依頼する');
});

test('scoped cloud review opens the paid receipt from a floor stub before approving',async({page,baseURL})=>{
 const now=Date.now(),revision=35,historyRevision=24,storeId='scope-refunds',uid='reviewer';
 const applicant={id:'applicant',label:'申請担当',role:'admin'};
 let state=apply(createDemo('closed',now),{type:'open',openingCash:20000},now);
 const step=command=>state=apply(state,command,now,applicant);
 step({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});
 const id=state.tickets[0].id;
 step({type:'order',ticketId:id,items:[{menuId:'highball',quantity:2,castIds:[]}]});
 const total=quote(state,id).remaining;
 step({type:'settle',ticketId:id,payments:[{method:'cash',amount:total}]});
 step({type:'enableRefundApproval',reason:'承認が必要'});
 const ticket=state.tickets[0],lineId=ticket.lines.find(row=>row.menuId==='highball').id;
 const refund=previewPartialRefund(state,ticket,lineId,now,1);
 step({type:'requestRefundApproval',refundAction:{type:'refundSettledLine',ticketId:id,lineId,refundQuantity:1,expectedQuantity:2,expectedRevision:ticket.settlementRevision??0,expectedPaymentsCorrectedAt:ticket.paymentsCorrectedAt??0,method:'cash',expectedAmount:refund.amount,expectedTotal:refund.totals.total,reason:'注文の数量訂正'}});
 const approvalId=state.refundApproval.entries[0].id,requests=[];
 const stub={...ticket,npTargetStub:true,npFloorQuote:{total,remaining:0},lines:[],deposits:[],payments:[],settlement:{total,commission:[],commissionDetails:[]}};
 const result=(selected=false,rev=revision)=>({role:'admin',revision:rev,historyRevision,
  state:{...state,closedDays:[],tickets:selected?[state.tickets[0]]:[stub],floorMonthSales:total},
  liveScope:{streamedArchiveMode:true,commands:['enableRefundApproval','requestRefundApproval','reviewRefundApproval','executeRefundApproval','refundSettledLine','cancelSettlement'],
   closedDates:[],openingCashHints:[],omittedFields:['closedDays','tickets.completed-history','tickets.active-details',...(selected?['tickets.legacy-details']:[])]}});
 await page.addInitScript(({uid,storeId})=>localStorage.setItem('np-pos.cloud-workspace.v1',JSON.stringify({uid,id:storeId})),{uid,storeId});
 await page.route('**/*',async route=>{
  const url=new URL(route.request().url()),json=body=>route.fulfill({contentType:'application/json',body:JSON.stringify(body)});
  if(url.hostname==='www.gstatic.com'&&url.pathname.endsWith('firebase-app.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:'export const getApps=()=>[];export const initializeApp=()=>({});'});
  if(url.hostname==='www.gstatic.com'&&url.pathname.endsWith('firebase-auth.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:`const user={uid:${JSON.stringify(uid)},email:'reviewer@example.test',emailVerified:true,getIdToken:async()=> 'test-only'};export const getAuth=()=>({currentUser:user});export const onAuthStateChanged=(a,f)=>{queueMicrotask(()=>f(user));return ()=>{};};`});
  if(url.origin!==baseURL)return route.abort();
  if(url.pathname==='/cloud-config.mjs')return route.fulfill({contentType:'text/javascript',body:`export const cloudConfig={firebase:{projectId:'mock-project',apiKey:'test-only'},apiBase:${JSON.stringify(baseURL+'/_v22')},providers:[]};`});
  if(url.pathname.endsWith('/api/stores'))return json({stores:[{id:storeId,name:'隔離承認試験',role:'admin',hasState:true}]});
  if(url.pathname.endsWith('/events'))return json({kind:'idle',cursor:revision});
  if(url.pathname.endsWith('/state')){
   const focus=url.searchParams.get('focusTicket');
   if(focus){expect(focus).toBe(id);requests.push('focus');}
   return json(result(Boolean(focus)));
  }
  if(url.pathname.endsWith('/commands')){
   const body=route.request().postDataJSON();
   expect(body.command).toMatchObject({type:'reviewRefundApproval',approvalId,decision:'approve'});
   expect(body.expectedRevision).toBe(revision);
   expect(body.historyRevision).toBe(historyRevision);
   requests.push('approve');
   state=apply(state,body.command,now,{id:uid,label:'reviewer@example.test',role:'admin'});
   return json(result(false,revision+1));
  }
  return route.continue();
 });
 await page.setViewportSize({width:390,height:844});
 await page.goto('/#refund-approvals');
 await expect(page.getByRole('region',{name:'クラウド店舗'})).toContainText('隔離承認試験');
 await page.getByRole('button',{name:'内容を審査して承認'}).click();
 const modal=page.locator('#dialog');
 await modal.locator('[name=reason]').fill('対象の明細と返金額を確認');
 await modal.getByRole('button',{name:'承認する',exact:true}).click();
 await expect(page.getByRole('heading',{name:/部分返金 ・ 承認済み・未記録/})).toBeVisible();
 expect(requests).toEqual(['focus','approve']);
 expect(state.partialRefunds??[]).toHaveLength(0);
});
