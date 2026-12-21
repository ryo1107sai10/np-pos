import {test,expect} from '@playwright/test';
import {apply,createDemo} from '../../docs/engine.mjs';
const profileId='role-2a9e1b91-cb2d-46e3-8baa-396ebba92402';
const policy={manager:{label:'限定担当',disabled:['reports']},custom:{[profileId]:{label:'入庫担当',base:'manager',allowed:['inventory','editInventory']}}};
function fixture(){
 const state=createDemo('closed');state.controls={managerDiscountRateBps:1600,castDutyMode:'all'};state.rolePolicy=policy;return state;
}
for(const width of [390,1440])test(`V17 demo common settings, role and stock lookup (${width}px)`,async({page,baseURL})=>{
 const state=fixture();state.controls.legacyRemark={memo:'複合設定の保存',options:[{label:'確認用',enabled:true},null]};await page.addInitScript(value=>{if(!localStorage.getItem('np-pos.demo.v1'))localStorage.setItem('np-pos.demo.v1',value);},JSON.stringify(state));
 await page.route('**/*',route=>route.request().url().startsWith(baseURL+'/')?route.continue():route.abort());await page.setViewportSize({width,height:900});await page.goto('/#tickets');
 const modal=page.locator('#dialog');await page.getByRole('button',{name:'締め済み履歴を分割表示'}).click();await modal.getByRole('button',{name:'保存方式の事前確認'}).click();await expect(modal).toContainText('合計1616 MiB');await expect(modal).toContainText('V17 合計1624 MiB');await expect(modal.getByRole('button',{name:'V17入出庫・複合設定台帳へ切り替える'})).toHaveCount(0);
 const settings=modal.getByRole('region',{name:'共通店舗設定の個別閲覧'});await settings.getByRole('button',{name:'店舗設定を検索'}).click();await expect(settings.locator('pre')).toContainText('フロアA');
 await settings.locator('[name=storeConfigSection]').selectOption('controls');await settings.locator('[name=storeConfigField]').fill('managerDiscountRateBps');await settings.getByRole('button',{name:'店舗設定を検索'}).click();await expect(settings.locator('pre')).toHaveText('1600');
 await settings.locator('[name=storeConfigField]').fill('legacyRemark');await settings.getByRole('button',{name:'店舗設定を検索'}).click();await expect(settings.locator('pre')).toContainText('複合設定の保存');await expect(settings.locator('pre')).toContainText('確認用');
 await settings.locator('[name=storeConfigSection]').selectOption('rolePolicy');await settings.locator('[name=storeConfigField]').fill(profileId);await settings.getByRole('button',{name:'店舗設定を検索'}).click();await expect(settings.locator('pre')).toContainText('入庫担当');await expect(settings.locator('pre')).toContainText('editInventory');
 const master=modal.getByRole('region',{name:'店舗マスターの個別閲覧'});await master.locator('[name=masterSection]').selectOption('stock');await master.locator('[name=masterRecordId]').fill('soda');await master.getByRole('button',{name:'マスターを検索'}).click();await expect(master.locator('pre')).toContainText('quantity');await expect(master.locator('pre')).toContainText('defaultUnitCost');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});
test('V16 scoped cloud smartphone permits role edits while common extension details are queried individually',async({page,baseURL})=>{
 const uid='scope-v16-admin',storeId='scope-v16-synthetic',actor={id:uid,label:'合成管理者',role:'admin'};let canonical=fixture(),revision=30;
 canonical.controls.legacyMemo={note:'個別取得する店舗拡張情報'};canonical.cast[0].legacyNote='読み込まない旧詳細';
 const writes=[],reads=[],accessWrites=[];
 const members=[{uid,email:'scope@example.test',role:'admin',source:'direct',primary:true},
  {uid:'scope-staff',email:'floor@example.test',role:'staff',source:'direct'}],invites=[];
 const scoped=()=>({revision,historyRevision:21,role:'admin',state:{...canonical,closedDays:[],floorMonthSales:0,cast:canonical.cast.map(({legacyNote,...row})=>row),controls:Object.fromEntries(Object.entries(canonical.controls).filter(([k])=>k!=='legacyMemo'))},liveScope:{commands:['open','saveRolePolicy','saveControls'],closedDates:[],openingCashHints:[],omittedFields:['closedDays','masters.active-extra','settings.legacy-details'],customerProfileMode:true,masterIntegrityMode:true}});
 await page.addInitScript(({uid,storeId})=>localStorage.setItem('np-pos.cloud-workspace.v1',JSON.stringify({uid,id:storeId})),{uid,storeId});
 await page.route('**/*',async route=>{
  const u=new URL(route.request().url()),json=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
  if(u.hostname==='www.gstatic.com'&&u.pathname.endsWith('firebase-app.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:'export const getApps=()=>[];export const initializeApp=()=>({});'});
  if(u.hostname==='www.gstatic.com'&&u.pathname.endsWith('firebase-auth.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:`const user={uid:${JSON.stringify(uid)},email:'scope@example.test',emailVerified:true,getIdToken:async()=> 'test-only'};const auth={currentUser:user};export const getAuth=()=>auth;export const onAuthStateChanged=(auth,fn)=>{queueMicrotask(()=>fn(user));return ()=>{};};`});
  if(u.origin!==baseURL)return route.abort();
  if(u.pathname==='/cloud-config.mjs')return route.fulfill({contentType:'text/javascript',body:`export const cloudConfig={firebase:{projectId:'mock-project',apiKey:'test-only'},apiBase:${JSON.stringify(baseURL+'/_scope-v16')},providers:[]};`});
  if(u.pathname==='/_scope-v16/api/stores')return json({stores:[{id:storeId,name:'設定分割テスト店',role:'admin',hasState:true}]});
  if(u.pathname.endsWith('/events'))return json({kind:'idle',cursor:Number(u.searchParams.get('after'))});
  if(u.pathname.endsWith('/members')){
   if(route.request().method()==='POST'){
    const input=route.request().postDataJSON();accessWrites.push(input);invites.push({id:'scope-invite',...input});return json({invite:invites.at(-1)});
   }
   return json({members,invites,blocks:[],canRestore:true});
  }
  if(u.pathname.endsWith('/members/scope-staff')&&route.request().method()==='PATCH'){
   const input=route.request().postDataJSON();accessWrites.push(input);members[1].role=input.role;return json({ok:true});
  }
  if(u.pathname.endsWith('/state'))return json(u.searchParams.get('since')===String(revision)?{role:'admin',revision,historyRevision:21,unchanged:true}:scoped());
  if(u.pathname.endsWith('/archive'))return json({revision:21,days:[],unindexedDays:0,nextBefore:null});
  if(u.pathname.endsWith('/ledger'))return json({revision,closedDays:0,historyBytes:2,aggregateBytes:36000000,normalized:true,masterIntegrityMode:true,targetedConfigRules:true,customerProfileMode:true,configRuleMode:true,storeConfigBytes:18000000,storeConfigMaxBytes:128*1024*1024});
  if(u.pathname.endsWith('/ledger/store-config')){
   const q=Object.fromEntries(u.searchParams);reads.push(q);expect(q.revision).toBe(String(revision));return json({revision,section:q.section,field:q.field??null,value:canonical[q.section]?.[q.field]??null});
  }
  if(u.pathname.endsWith('/commands')){
   const body=route.request().postDataJSON();expect(body).toMatchObject({expectedRevision:revision,historyRevision:21,liveScope:true});
   writes.push(body.command);canonical=apply(canonical,body.command,Date.now(),actor);revision++;return json(scoped());
  }
  return route.continue();
 });
 await page.setViewportSize({width:390,height:844});await page.goto('/#floor');await expect(page.getByRole('region',{name:'クラウド店舗'})).toContainText('設定分割テスト店');await expect(page.getByText(/共通設定の旧拡張項目は個別閲覧/)).toBeVisible();
 await page.getByRole('button',{name:'締め済み履歴を分割表示'}).click();const modal=page.locator('#dialog');await modal.getByRole('button',{name:'保存方式の事前確認'}).click();
 const settings=modal.getByRole('region',{name:'共通店舗設定の個別閲覧'});await expect(settings).toBeVisible();expect(reads).toHaveLength(0);
 await settings.locator('[name=storeConfigSection]').selectOption('controls');await settings.locator('[name=storeConfigField]').fill('legacyMemo');await settings.getByRole('button',{name:'店舗設定を検索'}).click();await expect(settings.locator('pre')).toContainText('個別取得する店舗拡張情報');expect(reads[0]).toMatchObject({section:'controls',field:'legacyMemo',revision:'30'});
 await modal.getByRole('button',{name:'閉じる',exact:true}).click();
 await page.getByRole('button',{name:'メニューを開く',exact:true}).click();await page.locator('#workspace-menu').getByRole('searchbox',{name:'機能を検索'}).fill('役職・権限');await page.locator('#workspace-menu').getByRole('button',{name:'店舗設定',exact:true}).click();await page.locator('#workspace [data-action=role-policy]').click();
 await modal.getByRole('button',{name:'スタッフを招待',exact:true}).click();
 await expect(modal.getByRole('combobox',{name:'割り当てる役職'})).toHaveValue('staff');
 await modal.getByRole('textbox',{name:'招待先のメールアドレス'}).fill('invited@example.test');
 await modal.getByRole('button',{name:'招待を登録',exact:true}).click();
 const member=modal.locator('[data-role-member=scope-staff]');
 await member.getByRole('button',{name:'役職を変更',exact:true}).click();
 await modal.getByRole('combobox',{name:'変更後の役職'}).selectOption('manager');
 await modal.getByRole('button',{name:'役職を保存',exact:true}).click();
 await expect(member.locator('.np-member-role')).toHaveText('限定担当');
 expect(accessWrites).toEqual([{email:'invited@example.test',role:'staff'},{role:'manager'}]);
 await modal.locator('[data-work-options=members-tools] > summary').click();
 await modal.getByRole('button',{name:'独自役職・細かな権限設定',exact:true}).click();
 await modal.locator('[name=roleName-manager]').fill('変更した役職');await modal.getByRole('button',{name:'権限を保存',exact:true}).click();await expect(modal.getByRole('heading',{name:'スタッフと権限'})).toBeVisible();
 expect(writes[0]).toMatchObject({type:'saveRolePolicy',policy:{manager:{label:'変更した役職'}}});expect(canonical.controls.legacyMemo.note).toBe('個別取得する店舗拡張情報');expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});
