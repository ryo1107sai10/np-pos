import {test,expect} from '@playwright/test';
async function openCloudAccount(page){
  await page.getByRole('button',{name:'ホールのその他',exact:true}).click();
  await page.locator('#dialog [data-action=cloud-open]').click();
}
for(const enrolled of [true,false])test(`opt-in MFA ${enrolled?'sign-in challenge':'enrollment and secret cleanup'} uses synthetic SDK`,async({page,baseURL})=>{
  const fakeAuth=`const factor={factorId:'totp',uid:'totp-test',displayName:'TEST 認証アプリ'};const factors=${enrolled?'[factor]':'[]'};const user={uid:'mfa-user',email:'test@example.test',emailVerified:true,providerData:[{providerId:'password'}],getIdToken:async()=> 'synthetic-token'};const auth={currentUser:null};let observer;const publish=u=>{auth.currentUser=u;observer?.(u);};const error=code=>Object.assign(new Error('mock'),{code});export const getAuth=()=>auth;export const onAuthStateChanged=(_,fn)=>{observer=fn;queueMicrotask(()=>fn(null));return ()=>{};};export const signInWithEmailAndPassword=async()=>{if(factors.length)throw error('auth/multi-factor-auth-required');publish(user);return {user};};export const signOut=async()=>publish(null);export const getMultiFactorResolver=()=>({hints:[factor],resolveSignIn:async assertion=>{if(assertion.code!=='123456')throw error('auth/invalid-verification-code');publish(user);return {user};}});export const TotpMultiFactorGenerator={FACTOR_ID:'totp',assertionForSignIn:(id,code)=>({id,code}),generateSecret:async()=>({secretKey:'TESTONLYSECRET',codeLength:6,codeIntervalSeconds:30,hashingAlgorithm:'SHA1',enrollmentCompletionDeadline:new Date(Date.now()+600000).toISOString()}),assertionForEnrollment:(s,code)=>({code})};export const EmailAuthProvider={credential:(email,password)=>({email,password})};export const reauthenticateWithCredential=async()=>({user});export const multiFactor=()=>({enrolledFactors:factors,getSession:async()=>({}),enroll:async()=>{factors.push(factor);}});export const reload=async()=>{};`;
  await page.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.hostname==='www.gstatic.com'&&url.pathname.endsWith('firebase-app.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:'export const getApps=()=>[];export const initializeApp=()=>({});'});
    if(url.hostname==='www.gstatic.com'&&url.pathname.endsWith('firebase-auth.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:fakeAuth});
    if(url.origin!==baseURL)return route.abort();
    if(url.pathname==='/cloud-config.mjs')return route.fulfill({contentType:'text/javascript',body:`export const cloudConfig={firebase:{projectId:'test-mfa',apiKey:'synthetic'},apiBase:${JSON.stringify(baseURL+'/_test-mfa')},providers:['email'],mfaEnabled:true};`});
    if(url.pathname==='/_test-mfa/api/stores')return route.fulfill({json:{stores:[]}});
    return route.continue();
  });
  await page.setViewportSize({width:390,height:844});
  await page.goto('/#floor');await openCloudAccount(page);
  const modal=page.locator('#dialog');
  await modal.locator('[name=cloud-email]').fill('test@example.test');
  await modal.locator('[name=cloud-password]').fill('mock-password');
  await modal.getByRole('button',{name:'サインイン',exact:true}).click();
  if(enrolled){
    await expect(modal.getByRole('heading',{name:'二段階認証',exact:true})).toBeVisible();
    await modal.locator('[name=cloud-mfa-code]').fill('999999');
    await modal.getByRole('button',{name:'確認してサインイン'}).click();
    await expect(modal.getByRole('alert')).toContainText('認証アプリ');
    await modal.locator('[name=cloud-mfa-code]').fill('123456');
    await modal.getByRole('button',{name:'確認してサインイン'}).click();
    await expect(modal.getByText('登録済みです。',{exact:false})).toBeVisible();
  }else{
    await modal.locator('[name=cloud-mfa-password]').fill('mock-password');
    await modal.getByRole('button',{name:'本人確認して登録を開始'}).click();
    await expect(modal.locator('input[value=TESTONLYSECRET]')).toBeVisible();
    await modal.getByRole('button',{name:'閉じる',exact:true}).click();
    await expect(modal.locator('input[value=TESTONLYSECRET]')).toHaveCount(0);
    await openCloudAccount(page);
    await expect(modal.locator('input[value=TESTONLYSECRET]')).toHaveCount(0);
    await modal.locator('[name=cloud-mfa-password]').fill('mock-password');
    await modal.getByRole('button',{name:'本人確認して登録を開始'}).click();
    await modal.locator('[name=cloud-mfa-enroll-code]').fill('123456');
    await modal.getByRole('button',{name:'登録を確定'}).click();
    await expect(modal.getByText('登録済みです。',{exact:false})).toBeVisible();
    await expect(modal.locator('input[value=TESTONLYSECRET]')).toHaveCount(0);
  }
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});

test('server-required account step-up reauthenticates the same account with TOTP and does not send a deferred write',async({page,baseURL})=>{
  const fakeAuth=`const factor={factorId:'totp',uid:'totp-test',displayName:'合成 認証アプリ'};let authenticatedAt=null;const user={uid:'mfa-user',email:'test@example.test',emailVerified:true,providerData:[{providerId:'password'}],getIdToken:async()=> authenticatedAt?'synthetic-mfa-token':'synthetic-first-factor-token',getIdTokenResult:async()=>({signInSecondFactor:authenticatedAt?'totp':null,authTime:new Date(authenticatedAt??0).toUTCString()})};const auth={currentUser:user};let observer;const err=code=>Object.assign(new Error('mock'),{code});export const getAuth=()=>auth;export const onAuthStateChanged=(_,fn)=>{observer=fn;queueMicrotask(()=>fn(user));return ()=>{};};export const getMultiFactorResolver=()=>({hints:[factor],resolveSignIn:async assertion=>{if(assertion.code!=='123456')throw err('auth/invalid-verification-code');authenticatedAt=Date.now();observer?.(user);return {user};}});export const TotpMultiFactorGenerator={FACTOR_ID:'totp',assertionForSignIn:(id,code)=>({id,code}),generateSecret:async()=>{},assertionForEnrollment:()=>{}};export const multiFactor=()=>({enrolledFactors:[factor]});export const EmailAuthProvider={credential:(email,password)=>({email,password})};export const reauthenticateWithCredential=async(_,credentials)=>{if(credentials.password!=='mock-password')throw err('auth/invalid-credential');throw err('auth/multi-factor-auth-required');};export const reload=async()=>{};`;
  let writeCount=0;
  await page.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.hostname==='www.gstatic.com'&&url.pathname.endsWith('firebase-app.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:'export const getApps=()=>[];export const initializeApp=()=>({});'});
    if(url.hostname==='www.gstatic.com'&&url.pathname.endsWith('firebase-auth.js'))return route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:fakeAuth});
    if(url.origin!==baseURL)return route.abort();
    if(url.pathname==='/cloud-config.mjs')return route.fulfill({contentType:'text/javascript',body:`export const cloudConfig={firebase:{projectId:'test-mfa',apiKey:'synthetic'},apiBase:${JSON.stringify(baseURL+'/_test-mfa')},providers:['email'],mfaEnabled:true};`});
    if(url.pathname==='/_test-mfa/api/stores'){
      if(route.request().method()!=='GET'){writeCount++;return route.fulfill({status:403,json:{error:{code:'mfa-recent-required',message:'重要操作には二段階本人確認が必要です。'}}});}
      if(route.request().headers().authorization!=='Bearer synthetic-mfa-token')return route.fulfill({status:403,json:{error:{code:'mfa-required',message:'二段階本人確認が必要です。'}}});
      return route.fulfill({json:{stores:[]}});
    }
    return route.continue();
  });
  await page.setViewportSize({width:390,height:844});await page.goto('/#floor');await openCloudAccount(page);
  const modal=page.locator('#dialog');await expect(modal.getByText('店舗の認証方針により二段階本人確認が必要です。',{exact:false})).toBeVisible();
  await modal.locator('[name=cloud-mfa-stepup-password]').fill('mock-password');await modal.getByRole('button',{name:'認証アプリで本人確認',exact:true}).click();
  await expect(modal.getByRole('heading',{name:'重要操作の二段階本人確認'})).toBeVisible();
  await modal.locator('[name=cloud-mfa-code]').fill('999999');await modal.getByRole('button',{name:'本人確認を完了'}).click();
  await expect(modal.getByRole('alert')).toContainText('認証アプリ');
  await modal.locator('[name=cloud-mfa-code]').fill('123456');await modal.getByRole('button',{name:'本人確認を完了'}).click();
  await expect(modal.getByText('二段階本人確認が完了しました。',{exact:false})).toBeVisible();
  expect(writeCount).toBe(0);
  await expect(modal.locator('[name=cloud-mfa-code]')).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
});
