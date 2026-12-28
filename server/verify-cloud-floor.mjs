import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile,readdir} from 'node:fs/promises';
import {createServer} from 'node:http';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';
import {Miniflare} from 'miniflare';
import {build} from 'esbuild';
import {chromium} from 'playwright';
import {apply,businessDate,createDemo,quote,summary} from '../docs/engine.mjs';
import * as storage from './database.mjs';

const owner={uid:'floor-phone',email:'floor-phone@example.test'};
const colleague={uid:'floor-ipad',email:'floor-ipad@example.test'};
const operators=[owner,colleague].map(actor=>({...actor,token:randomUUID()}));
const rounds=Number(process.env.NP_POS_FLOOR_ROUNDS??6);
const latency=Number(process.env.NP_POS_FLOOR_RTT_MS??80);
const cpuRate=Number(process.env.NP_POS_FLOOR_CPU_RATE??2);
const p95Budget=Number(process.env.NP_POS_FLOOR_P95_BUDGET_MS??0);
const syncBudget=Number(process.env.NP_POS_FLOOR_SYNC_BUDGET_MS??5000);
assert.ok(Number.isInteger(rounds)&&rounds>=2&&rounds<=24);
assert.ok(Number.isInteger(latency)&&latency>=0&&latency<=400);
assert.ok(Number.isInteger(cpuRate)&&cpuRate>=1&&cpuRate<=6);
const docs=new URL('../docs/',import.meta.url);
const here=fileURLToPath(new URL('.',import.meta.url));
const fields=path=>JSON.stringify(fileURLToPath(new URL(path,import.meta.url)));

function measureDatabase(db, samples) {
  const statements=new WeakMap();
  const measure=async (kind,execute)=>{
    const started=performance.now();
    try{return await execute();}
    finally{samples.push({kind,ms:performance.now()-started});}
  };
  const wrap=(statement,kind)=>{
    const wrapped={
      bind:(...args)=>wrap(statement.bind(...args),kind),
      first:(...args)=>measure(kind,()=>statement.first(...args)),
      all:(...args)=>measure(kind,()=>statement.all(...args)),
      run:(...args)=>measure(kind,()=>statement.run(...args)),
    };
    statements.set(wrapped,statement);
    return wrapped;
  };
  return {
    prepare(sql){
      const kind=sql.includes('operation_actor_uid')?'snapshot':
        sql.includes('np_live_visit_fields')?'visit':sql.includes('np_request_limits')?'limit':'other';
      return wrap(db.prepare(sql),kind);
    },
    batch:batch=>measure('batch',()=>db.batch(batch.map(statement=>statements.get(statement)))),
  };
}

async function makeWorker(){
  // Local fixture only. Firebase sign-in is represented by two isolated synthetic
  // users. Revisions, actor limits, membership, writes and projections use D1.
  const {outputFiles}=await build({stdin:{resolveDir:here,sourcefile:'cloud-floor-worker.mjs',contents:`
    import {applyCommand,listStores,readState} from ${fields('./database.mjs')};
    import {readRevisionEvents,revisionEventQuery} from ${fields('./revision-events.mjs')};
    import {openRevisionStream,wantsRevisionStream} from ${fields('./revision-stream.mjs')};
    import {consumeRequestLimit} from ${fields('./request-limits.mjs')};
    const measureDatabase=${measureDatabase.toString()};
    export default {async fetch(request,env){
      const url=new URL(request.url);
      const actor=JSON.parse(env.OPERATORS).find(row=>request.headers.get('Authorization')==='Bearer '+row.token);
      const {method}=request;
      try {
        if(!actor)return Response.json({error:{code:'unauthenticated'}},{status:401});
        if(env.LATENCY)await new Promise(resolve=>setTimeout(resolve,env.LATENCY/2));
        const queries=[];
        const session=env.DB.withSession('first-primary');
        const db=url.pathname.endsWith('/commands')||url.pathname.endsWith('/state')?measureDatabase(session,queries):session;
        const started = performance.now();
        await consumeRequestLimit(db,actor,method);
        const authorized = performance.now();
        const match=/^\\/api\\/stores\\/([^/]+)\\/(state|events|commands)$/.exec(url.pathname);
        let result;
        if(url.pathname==='/api/stores'&&method==='GET')result=await listStores(db,actor);
        else if(match?.[2]==='state'&&method==='GET'){
          const q=url.searchParams;
          result=await readState(db,actor,match[1],q.has('since')?Number(q.get('since')):null,{
            liveScope:q.get('liveScope')==='1',focusTicketId:q.get('focusTicket'),liveOrderPatch:q.get('liveOrderPatch')==='1',liveVisitDelta:q.get('liveVisitDelta')==='1',historyRevision:q.has('historyRevision')?Number(q.get('historyRevision')):null
          });
        }else if(match?.[2]==='events'&&method==='GET'){
          const query=revisionEventQuery(url.searchParams);
          if(wantsRevisionStream(request))return openRevisionStream(env.DB,actor,match[1],query,{signal:request.signal});
          result=await readRevisionEvents(env.DB,actor,match[1],query,{signal:request.signal});
        }else if(match?.[2]==='commands'&&method==='POST')result=await applyCommand(db,actor,match[1],await request.json());
        else return Response.json({error:{code:'not-found'}},{status:404});
        const completed = performance.now();
        const payload = JSON.stringify(result);
        if(env.LATENCY)await new Promise(resolve=>setTimeout(resolve,env.LATENCY/2));
        return new Response(payload,{headers:{'content-type':'application/json',
          'server-timing':'limit;dur='+(authorized-started)+', operation;dur='+(completed-authorized),
          'x-fixture-bytes':String(new TextEncoder().encode(payload).byteLength),
          'x-fixture-db':JSON.stringify(queries)}});

      }catch(error){return Response.json({error:{code:error.code,message:error.message}},{status:error.status??500});}
    }};
  `},bundle:true,format:'esm',platform:'browser',target:'es2022',write:false});
  return new Miniflare({host:'127.0.0.1',workers:[{config:{name:'np-pos-floor-synthetic',compatibilityDate:'2026-11-16',
    manifest:{mainModule:'fixture.mjs',modulesRoot:here,modules:{'fixture.mjs':{type:'esm',contents:outputFiles[0].text}}},
    env:{DB:{type:'d1',id:'np-pos-floor-synthetic',dev:{remote:false}},OPERATORS:{type:'json',value:JSON.stringify(operators)},LATENCY:{type:'json',value:latency}}}}]});
}

async function initialize(db){
  const parser=new DatabaseSync(':memory:');
  try{
    parser.exec(await readFile(new URL('./schema.sql',import.meta.url),'utf8'));
    const statements=parser.prepare('SELECT sql FROM sqlite_schema WHERE sql IS NOT NULL ORDER BY rowid').all();
    await db.batch(statements.map(({sql})=>db.prepare(sql)));
  } finally {parser.close();}
  const {store:{id}}=await storage.createStore(db,owner,'75卓のクラウド検証店');
  await storage.inviteMember(db,owner,id,colleague.email,'manager');
  await storage.listStores(db,colleague);
  const now=Date.now();
  const areas=Array.from({length:5},(_,i)=>`エリア${i+1}`);
  const tables=areas.flatMap((area,floor)=>Array.from({length:15},(_,i)=>({
    id:`table-${randomUUID()}`,name:`T-${String(floor*15+i+1).padStart(2,'0')}`,area,x:i%4*3,y:Math.floor(i/4)*2,capacity:4,
  })));
  const yesterday=now-86_400_000;
  let snapshot=apply({...createDemo('closed',yesterday),customers:[]},{type:'saveLayout',areas,tables},yesterday);
  const step=command=>snapshot=apply(snapshot,command,yesterday);
  step({type:'open',openingCash:25000});
  step({type:'seat',tableIds:[tables[0].id],guests:2,setId:'set60'});
  const pastTicket=snapshot.tickets.at(-1).id;
  const pastCash=quote(snapshot,pastTicket).remaining;
  step({type:'settle',ticketId:pastTicket,payments:[{method:'cash',amount:pastCash}]});
  step({type:'depart',ticketId:pastTicket});
  step({type:'close',actualCash:25000+pastCash});
  if(process.env.NP_POS_FLOOR_LEGACY==='1'){
    snapshot=apply(snapshot,{type:'open',openingCash:25000},now);
    for(const table of tables){
      snapshot=apply(snapshot,{type:'seat',tableIds:[table.id],guests:2,setId:'set60'},now);
      snapshot=apply(snapshot,{type:'order',ticketId:snapshot.tickets.at(-1).id,items:initialItems()},now);
    }
  }
  let saved=await storage.migrateState(db,owner,id,{snapshot,operationId:randomUUID()});
  if(snapshot.day.status==='closed'){
    for(const compact of [storage.compactClosedHistory,storage.compactCustomerMedia,storage.compactStateEntities,
      storage.compactInventoryLedger,storage.compactOperationalLedger,storage.compactOperationalRelations,
      storage.compactAttendanceLedger,storage.compactWorkSchedule,storage.compactNativeTickets,storage.compactActiveTicketScope,
      storage.compactTargetedTicketScope,storage.compactProfileRules,storage.compactConfigRuleScope,storage.compactMasterIntegrity,
      storage.compactDeepRelations,storage.compactPrintLedger,storage.compactStreamedArchive]){
      saved=await compact(db,owner,id,{operationId:randomUUID(),expectedRevision:saved.revision,reason:'75卓の合成データ検証'});
    }
    const send=async command=>saved=await storage.applyCommand(db,owner,id,{
      command,operationId:randomUUID(),expectedRevision:saved.revision,
      ...(saved.liveScope&&{liveScope:true,historyRevision:saved.historyRevision})
    });
    await send({type:'open',date:businessDate(now),openingCash:25000});
    for(const table of tables){
      await send({type:'seat',tableIds:[table.id],guests:2,setId:'set60'});
      await send({type:'order',ticketId:saved.state.tickets.at(-1).id,items:initialItems()});
    }
  }
  const initial=await storage.readState(db,owner,id,null,{liveScope:true});
  assert.equal(initial.state.tickets.filter(ticket=>ticket.status==='open').length,75);
  console.log(JSON.stringify({storeMode:initial.storage?.streamedArchiveMode?'streamed archive':'legacy',tables:75,open:75,
    revision:initial.revision,lines:initial.state.tickets.reduce((total,ticket)=>total+ticket.lines.length,0),rttMs:latency,cpuRate,rounds}));
  return {id,tables,initial};
}
function initialItems(){
  return Array.from({length:6},(_,i)=>({menuId:i%2?'nomination':'inHouse',quantity:1,castIds:['cast1']}));
}

async function serveAssets(workerUrl){
  const allowed=new Set(await readdir(docs));
  const contentTypes={html:'text/html; charset=utf-8',mjs:'text/javascript; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css',svg:'image/svg+xml',png:'image/png',webmanifest:'application/manifest+json'};
  const server=createServer(async(req,res)=>{
    if(req.url.startsWith('/api/')){
      const abort=new AbortController();
      res.once('close',()=>abort.abort());
      try{
        const method=req.method;
        const headers={...req.headers,'accept-encoding':'identity'};
        const upstream=await fetch(workerUrl+req.url,{method,headers,signal:abort.signal,
          ...(method==='POST'&&{body:Readable.toWeb(req),duplex:'half'})});
        const responseHeaders=Object.fromEntries(upstream.headers);
        for(const key of ['content-encoding','content-length','transfer-encoding','connection'])delete responseHeaders[key];
        res.writeHead(upstream.status,responseHeaders);
        res.flushHeaders();
        await pipeline(Readable.fromWeb(upstream.body),res);
      }catch(error){
        if(!abort.signal.aborted){if(!res.headersSent)res.writeHead(502);res.end();}
      }
      return;
    }
    const pathname=new URL(req.url,'http://localhost').pathname;
    const name=pathname==='/'?'index.html':pathname.slice(1);
    const type=contentTypes[name.split('.').at(-1)];
    if(name==='cloud-config.mjs'){
      res.writeHead(200,{'Content-Type':type});
      res.end(`export const cloudConfig={firebase:{projectId:'np-pos-floor-local',apiKey:'synthetic'},apiBase:'/api',providers:[]};`);
    }else if(allowed.has(name)&&type){
      res.writeHead(200,{'Content-Type':type});res.end(await readFile(new URL(name,docs)));
    }else{res.writeHead(404);res.end();}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  return {server,url:`http://127.0.0.1:${server.address().port}`};
}

async function newTerminal(browser,assetOrigin,actor,storeId,viewport){
  const context=await browser.newContext({viewport,hasTouch:true,isMobile:true,serviceWorkers:'block'});
  const page=await context.newPage();
  const cdp=await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate',{rate:cpuRate});
  const traffic=[],errors=[],stateReads=[],events=[];
  page.on('pageerror',error=>errors.push(error.message));
  const eventRequest=(request,outcome)=>{
    const url=new URL(request.url());
    if(url.pathname.endsWith('/events'))events.push({
      outcome,after:Number(url.searchParams.get('after')),ms:Math.round(request.timing().responseEnd),
    });
  };
  page.on('requestfinished',request=>eventRequest(request,'finished'));
  page.on('requestfailed',request=>eventRequest(request,'cancelled'));
  if(process.env.NP_POS_FLOOR_DEBUG==='1')page.on('requestfailed',request=>console.error('failed',new URL(request.url()).pathname,request.failure()));
  page.on('response',response=>{
    const pathname=new URL(response.url()).pathname;
    if(pathname.startsWith('/api/')&&(process.env.NP_POS_FLOOR_DEBUG==='1'||response.status()>=400))console.error('Fixture API',pathname,response.status());
    const diagnostics=()=>({httpMs:Math.round(response.request().timing().responseEnd),
      timing:response.headers()['server-timing'],bytes:Number(response.headers()['x-fixture-bytes']),
      db:JSON.parse(response.headers()['x-fixture-db']??'[]')});
    if(pathname.endsWith('/commands'))void response.json().then(body=>traffic.push({status:response.status(),
      operation:response.request().postDataJSON(),revision:body.revision,code:body.error?.code,...diagnostics()})).catch(()=>{});
    if(pathname.endsWith('/state'))void response.finished().then(()=>stateReads.push(diagnostics())).catch(()=>{});
  });
  await page.addInitScript(({uid,id})=>{
    localStorage.setItem('np-pos.cloud-workspace.v1',JSON.stringify({uid,id}));
    // Record the tap inside the page. Driver overhead before dispatching
    // the click and after observing the result is tracked separately.
    document.addEventListener('click',event=>{
      if(!event.target.closest?.('#submit-dialog'))return;
      const dialog=document.querySelector('#dialog[open]');
      if(!dialog)return;
      const started=performance.now();
      window.visitSaveMs=null;
      const close=new MutationObserver(()=>{
        if(dialog.open)return;
        close.disconnect();
        requestAnimationFrame(()=>requestAnimationFrame(()=>{window.visitSaveMs=performance.now()-started;}));
      });
      close.observe(dialog,{attributes:true,attributeFilter:['open']});
      dialog.addEventListener('close',()=>close.disconnect(),{once:true});
    },{capture:true});
    const observer=new MutationObserver(()=>{
      if(document.querySelectorAll('#workspace[data-page=floor] .floor-content [data-action=table]').length!==75)return;
      observer.disconnect();
      requestAnimationFrame(()=>requestAnimationFrame(()=>{window.floorReadyMs=performance.now();}));
    });
    observer.observe(document,{childList:true,subtree:true});
  },{uid:actor.uid,id:storeId});
  await page.route(url=>url.origin!==assetOrigin,async route=>{
    const req=route.request();
    const url=new URL(req.url());
    const script=body=>route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body});
    if(url.hostname==='www.gstatic.com'&&url.pathname.endsWith('firebase-app.js'))return script('export const getApps=()=>[];export const initializeApp=()=>({});');
    if(url.hostname==='www.gstatic.com'&&url.pathname.endsWith('firebase-auth.js')){
      return script(`const user=${JSON.stringify({uid:actor.uid,email:actor.email,emailVerified:true})};user.getIdToken=async()=>${JSON.stringify(actor.token)};const auth={currentUser:user};export const getAuth=()=>auth;export const onAuthStateChanged=(a,fn)=>{queueMicrotask(()=>fn(user));return ()=>{};};`);
    }
    return route.abort();
  });
  return {page,context,traffic,errors,stateReads,events};
}

const press=(scope,name)=>scope.getByRole('button',{name,exact:true}).click();
const detail=page=>page.locator('.detail[data-ticket]');
const dialog=page=>page.locator('#dialog');
async function openTable(page,table){
  const close=page.getByRole('button',{name:'伝票詳細を閉じる',exact:true});
  if(await close.isVisible())await close.click();
  const control=page.locator(`.floor-content [data-action=table][data-id="${table.id}"]`);
  await control.click();
  await detail(page).getByRole('heading',{name:table.name,exact:true}).waitFor();
  await detail(page).getByRole('button',{name:'注文',exact:true}).first().waitFor();
}
async function prepareOrder(page,menuId){
  await press(detail(page).getByRole('group',{name:'主要操作'}),'注文');
  if(menuId==='oolong')await press(dialog(page),'ドリンク');
  await dialog(page).locator(`button.product[data-id="${menuId}"]`).click();
}
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function elapsed(start){return Math.round(performance.now()-start);}
async function measureClose(page,button){
  const form=dialog(page);
  const start=performance.now();
  await press(form,button);
  try{
    await page.waitForFunction(()=>!document.querySelector('#dialog[open]'),null,{timeout:15000});
  }catch(error){
    console.error('Visit save',button,await page.locator('#dialog [role=alert], #notifications').allTextContents());
    throw error;
  }
  const driver=elapsed(start);
  await page.waitForFunction(()=>Number.isFinite(window.visitSaveMs));
  return {driver,tap:Math.round(await page.evaluate(()=>window.visitSaveMs))};
}
function stats(values){
  const sorted=[...values].sort((a,b)=>a-b);
  return {samples:sorted.length,p50:sorted[Math.ceil(sorted.length*.5)-1],p95:sorted[Math.ceil(sorted.length*.95)-1],max:sorted.at(-1)};
}

let local,worker,browser;
try {
  worker=await makeWorker();
  const workerUrl=new URL(await worker.ready).origin;
  const db=await worker.getD1Database('DB');
  const {id,tables,initial}=await initialize(db);
  local=await serveAssets(workerUrl);
  browser=await chromium.launch();
  const terminals=await Promise.all([newTerminal(browser,local.url,operators[0],id,{width:390,height:844}),
    newTerminal(browser,local.url,operators[1],id,{width:1180,height:820})]);
  const [phone,pad]=terminals.map(t=>t.page);
  const results={floor:[],floorWarm:[],order:[],checkout:[],orderTap:[],checkoutTap:[],orderSync:[],checkoutSync:[]};
  await Promise.all(terminals.map(async({page},index)=>{
    await page.goto(local.url+'/#floor',{waitUntil:'domcontentloaded'});
    try{await page.locator('.workspace .store-label').filter({hasText:'75卓のクラウド検証店'}).waitFor({state:'attached',timeout:8000});}
    catch(error){console.error('Startup:',(await page.locator('body').innerText()).slice(0,1300),terminals[index].errors);throw error;}
    await page.getByRole('group',{name:'卓の状態で絞り込む'}).waitFor();
    await page.waitForFunction(()=>Number.isFinite(window.floorReadyMs));
    results.floor[index]=Math.round(await page.evaluate(()=>window.floorReadyMs));
    await press(page.getByRole('group',{name:'ホールの表示形式'}),'一覧');
    assert.equal(await page.locator('.floor-content [data-action=table]').count(),75);
    await page.evaluate(()=>{location.hash='reports';});
    await page.locator('#workspace[data-page=reports]').waitFor();
    const warm=performance.now();
    await page.evaluate(()=>{location.hash='floor';});
    await page.waitForFunction(()=>document.querySelectorAll('#workspace[data-page=floor] .floor-content [data-action=table]').length===75);
    results.floorWarm[index]=elapsed(warm);
    console.log(JSON.stringify({terminal:index===0?'phone':'ipad',cold:results.floor[index],warm:results.floorWarm[index],visibility:await page.evaluate(()=>document.visibilityState)}));
  }));
  for(let n=0;n<rounds;n++){
    // Both devices order on the same open visit. Then one settles it while
    // the peer stays on the same visit and waits for the pushed update.
    const table=tables[n];
    await Promise.all([openTable(phone,table),openTable(pad,table)]);
    await Promise.all([prepareOrder(phone,'highball'),prepareOrder(pad,'oolong')]);
    const orderStart=performance.now();
    const orders=await Promise.all([measureClose(phone,'注文を確定'),measureClose(pad,'注文を確定')]);
    results.order.push(...orders.map(({driver})=>driver));
    results.orderTap.push(...orders.map(({tap})=>tap));
    const orderSaved=performance.now();
    try{
      await Promise.all([[phone,'烏龍茶'],[pad,'ハイボール']].map(([page,product])=>page.waitForFunction(name=>document.querySelector('.detail[data-ticket]')?.textContent.includes(name),product,{timeout:20000})));
    }catch(error){
      for(const terminal of terminals)console.error('Peer sync:',await detail(terminal.page).innerText(),terminal.traffic.map(({status,operation,revision,code})=>({status,type:operation.command.type,revision,code})));
      throw error;
    }
    results.orderSync.push(elapsed(orderSaved));
    const [payer,observer]=n%2?[pad,phone]:[phone,pad];
    const otherTable=tables[45+n];
    await Promise.all([
      press(detail(payer).getByRole('group',{name:'主要操作'}),'会計へ進む'),
      openTable(observer,otherTable).then(()=>prepareOrder(observer,'highball')),
    ]);
    assert.equal((await dialog(payer).textContent()).includes('売掛'),false);
    const [checkout,mixedOrder]=await Promise.all([measureClose(payer,'会計を確定'),measureClose(observer,'注文を確定')]);
    results.checkout.push(checkout.driver);
    results.checkoutTap.push(checkout.tap);
    results.order.push(mixedOrder.driver);
    results.orderTap.push(mixedOrder.tap);
    const checkoutSaved=performance.now();
    await observer.waitForFunction(id=>document.querySelector(`.floor-content [data-action=table][data-id="${id}"].seat-paid`),table.id,{timeout:20000});
    results.checkoutSync.push(elapsed(checkoutSaved));
    console.log(JSON.stringify({round:n+1,roundMs:elapsed(orderStart),orderSync:results.orderSync.at(-1),checkout:results.checkout.at(-1),checkoutSync:results.checkoutSync.at(-1)}));
    await sleep(160);
  }
  const final=await storage.readState(db,owner,id);
  assert.equal(final.revision,initial.revision+rounds*4);
  assert.equal(final.state.tickets.filter(ticket=>ticket.status==='paid').length,rounds);
  assert.equal(final.state.stock.find(row=>row.id==='soda').quantity,initial.state.stock.find(row=>row.id==='soda').quantity-.25*2*rounds);
  for(const table of tables.slice(0,rounds)){
    const ticket=final.state.tickets.find(row=>row.tableIds.includes(table.id));
    assert.equal(ticket.lines.filter(row=>row.menuId==='highball'||row.menuId==='oolong').length,2);
    assert.equal(ticket.payments.length,1);
    assert.equal(quote(final.state,ticket.id).remaining,0);
  }
  const cash=final.state.tickets.flatMap(ticket=>ticket.payments).reduce((sum,payment)=>sum+payment.amount,0);
  assert.equal(summary(final.state).sales,cash);
  assert.equal(summary(final.state).expectedCash,25000+cash);
  for(const table of tables.slice(45,45+rounds)){
    const ticket=final.state.tickets.find(row=>row.tableIds.includes(table.id));
    assert.equal(ticket.lines.filter(row=>row.menuId==='highball').length,1);
    assert.equal(ticket.status,'open');
  }
  const {results:audit}=await db.prepare(`SELECT o.revision,o.operation,a.payload FROM np_operations o
    JOIN np_audit_events a ON a.store_id=o.store_id AND a.revision=o.revision AND a.operation_id=o.operation_id
    WHERE o.store_id=? AND o.revision>? ORDER BY o.revision`).bind(id,initial.revision).all();
  assert.equal(audit.length,rounds*4);
  for(const [index,row] of audit.entries()){
    assert.equal(row.revision,initial.revision+index+1);
    assert.ok(operators.some(({uid})=>uid===JSON.parse(row.payload).actor.id));
  }
  for(const {traffic,errors} of terminals)assert.deepEqual({failed:traffic.filter(row=>row.status!==200),errors},{failed:[],errors:[]});
  console.log(JSON.stringify({requests:terminals.map(({traffic,stateReads,events},index)=>({
    terminal:index===0?'phone':'ipad',commands:traffic.map(({operation,httpMs,timing,bytes,db})=>({type:operation.command.type,httpMs,timing,bytes,db})),
    stateReads,events,
  }))}));
  const timingsMs=Object.fromEntries(Object.entries(results).map(([name,values])=>[name,stats(values)]));
  console.log(JSON.stringify({timingsMs,orders:rounds*3,settlements:rounds,duplicates:0,syncDrift:0}));
  assert.ok(timingsMs.orderSync.max<=syncBudget&&timingsMs.checkoutSync.max<=syncBudget,'The peer UI exceeded the synchronization budget');
  if(p95Budget>0){
    assert.ok(timingsMs.orderTap.p95<=p95Budget,'Order p95 exceeds the tap-to-paint budget');
    assert.ok(timingsMs.checkoutTap.p95<=p95Budget,'Checkout p95 exceeds the tap-to-paint budget');
  }
}finally{
  await browser?.close();
  await worker?.dispose();
  local?.server.close();
}
