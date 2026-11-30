import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPair,SignJWT} from 'jose';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {firebaseActor} from './index.mjs';
import {actorWithVerifiedMfa,enforceAdminMfa,enforceRecentMfa,enforceRouteMfa,mfaPolicy} from './mfa-policy.mjs';
import {createStore,inviteMember,listStores,readState,applyCommand,changeMember} from './database.mjs';
import {readRevisionEvents} from './revision-events.mjs';

const projectId='synthetic-np-pos-test',account={uid:'operator-test',email:'test@example.test'},owner={uid:'owner-test',email:'owner@example.test'};
const config={FIREBASE_PROJECT_ID:projectId,NP_POS_MFA_MODE:'admin',NP_POS_SENSITIVE_MFA:'1',NP_POS_MFA_MAX_AGE_SECONDS:'300'};
const now=Math.floor(Date.now()/1000);
const makeActor=(identity=account,{totp=false,age=0,environment=config}={})=>actorWithVerifiedMfa(identity,{auth_time:now-age,iat:now,firebase:totp?{sign_in_second_factor:'totp'}:{}},environment);
const failMfa={code:'mfa-required',status:403},failRecent={code:'mfa-recent-required',status:403};

test('verified Firebase JWT claims, not token refresh/first factor, determine TOTP and recent authorization',async()=>{
  const {publicKey,privateKey}=await generateKeyPair('RS256');
  const signed=async({age=0,factor,authTime=now-age,issuer=`https://securetoken.google.com/${projectId}`,audience=projectId,key=privateKey}={})=>new SignJWT({email:account.email,email_verified:true,auth_time:authTime,mfaVerified:true,firebase:{sign_in_provider:'password',...(factor&&{sign_in_second_factor:factor})}})
    .setProtectedHeader({alg:'RS256',kid:'synthetic-key'}).setSubject(account.uid).setIssuer(issuer).setAudience(audience).setIssuedAt(now).setExpirationTime(now+120).sign(key);
  let active=0;
  const verify=async token=>firebaseActor(new Request('https://example.test/api/stores',{headers:{Authorization:`Bearer ${token}`}}),config,{keys:publicKey,activeSession:async()=>{active++;}});
  const first=await verify(await signed());assert.throws(()=>enforceAdminMfa(first,'admin'),failMfa);
  const sms=await verify(await signed({factor:'phone'}));assert.throws(()=>enforceAdminMfa(sms,'admin'),failMfa);
  const stale=await verify(await signed({factor:'totp',age:600}));enforceAdminMfa(stale,'admin');assert.throws(()=>enforceRecentMfa(stale,now*1000),failRecent);
  const fresh=await verify(await signed({factor:'totp',age:3}));enforceAdminMfa(fresh,'admin');enforceRecentMfa(fresh,now*1000);
  assert.deepEqual(Object.keys(fresh).sort(),['email','uid']);
  const other=await generateKeyPair('RS256');
  await assert.rejects(verify(await signed({factor:'totp',key:other.privateKey})),{code:'invalid-token'});
  await assert.rejects(verify(await signed({factor:'totp',audience:'wrong-project'})),{code:'invalid-token'});
  await assert.rejects(verify(await signed({factor:'totp',issuer:'https://wrong.example.test'})),{code:'invalid-token'});
  await assert.rejects(verify(await signed({factor:'totp',authTime:now+60})),{code:'invalid-token'});
  assert.equal(active,4);
});

test('rollout defaults off, admin/all and recent modes cover privileged routes and fail closed on misconfiguration',()=>{
  const off=makeActor(account,{environment:{}});assert.deepEqual(mfaPolicy({}),{mode:'off',sensitive:false,maxAge:300});enforceAdminMfa(off,'admin');enforceRecentMfa(off);
  for(const env of [{NP_POS_MFA_MODE:'oops'},{NP_POS_SENSITIVE_MFA:'yes'},{NP_POS_MFA_MAX_AGE_SECONDS:'-1'},{NP_POS_MFA_MAX_AGE_SECONDS:'9000'}])assert.throws(()=>mfaPolicy(env),{code:'mfa-policy-invalid',status:503});
  const first=makeActor();enforceAdminMfa(first,'manager');enforceAdminMfa(first,'staff');
  const all=makeActor(account,{environment:{NP_POS_MFA_MODE:'all'}});assert.throws(()=>enforceRouteMfa(all,{kind:'stores',method:'GET'}),failMfa);
  const old=makeActor(account,{totp:true,age:600});
  for(const section of ['members','invites','migrate','audit','archive','ledger','security-audit','line-notifications','settlement-facts'])assert.throws(()=>enforceRouteMfa(first,{method:'GET',kind:'store',section}),failMfa);
  for(const request of [{method:'POST',kind:'stores'},{method:'POST',kind:'group'},{method:'PATCH',kind:'group',section:'members'},{method:'POST',kind:'store',section:'migrate'},{method:'POST',kind:'store',section:'ledger'},{method:'GET',kind:'store',section:'settlement-facts'}])assert.throws(()=>enforceRouteMfa(old,request),failRecent);
  for(const type of ['cancelSettlement','refundSettledLine','correctSettledContents','finalizePayroll','saveRolePolicy','unknown-future-command','executeRefundApproval','close','partialSettleTicket'])assert.throws(()=>enforceRouteMfa(old,{method:'POST',kind:'store',section:'commands',command:{type}}),failRecent);
  for(const type of ['seat','order','settle','beginTerminalAttempt','resolveTerminalAttempt','recordPrintResult'])enforceRouteMfa(first,{method:'POST',kind:'store',section:'commands',command:{type}});
  enforceRouteMfa(makeActor(account,{totp:true}),{method:'POST',kind:'store',section:'commands',command:{type:'cancelSettlement'}});
});

function database(){
  const sqlite=new DatabaseSync(':memory:');sqlite.exec(readFileSync(new URL('schema.sql',import.meta.url),'utf8'));
  function run(sql,args){const results=sqlite.prepare(sql).all(...args);return {results,meta:{changes:sqlite.prepare('SELECT changes() AS changes').get().changes}};}
  return {prepare(sql){const bind=(...args)=>({query:()=>run(sql,args),all:async()=>run(sql,args),first:async()=>run(sql,args).results[0]??null});return {bind,...bind()};},async batch(statements){sqlite.exec('BEGIN');try{const results=statements.map(s=>s.query());sqlite.exec('COMMIT');return results;}catch(error){sqlite.exec('ROLLBACK');throw error;}}};
}
test('actual D1-shaped store membership: admin invite/promotion, state, writes and revision events require current MFA role',async()=>{
  const db=database(),store=(await createStore(db,owner,'合成MFA店舗')).store.id;
  await inviteMember(db,owner,store,account.email,'manager');
  const manager=makeActor();assert.equal((await listStores(db,manager)).stores[0].role,'manager');
  const opened=await applyCommand(db,owner,store,{expectedRevision:0,operationId:'test-mfa-store-open',command:{type:'open',openingCash:0}});
  assert.equal((await readState(db,manager,store,null)).role,'manager');
  await changeMember(db,owner,store,account.uid,'admin');
  await assert.rejects(listStores(db,manager),failMfa);
  await assert.rejects(readState(db,manager,store,null),failMfa);
  await assert.rejects(readRevisionEvents(db,manager,store,{after:0,role:'manager',waitMs:0}),failMfa);
  await assert.rejects(applyCommand(db,manager,store,{expectedRevision:opened.revision,operationId:'test-mfa-invalid-command',command:{type:'seat'}}),failMfa);
  const old=makeActor(account,{totp:true,age:600});assert.equal((await readState(db,old,store,null)).role,'admin');
  await assert.rejects(applyCommand(db,old,store,{expectedRevision:opened.revision,operationId:'test-mfa-old-command',command:{type:'saveRolePolicy'}}),failRecent);
  assert.equal((await readState(db,owner,store,null)).revision,opened.revision);
  assert.equal((await listStores(db,makeActor(account,{totp:true}))).stores[0].role,'admin');
});
