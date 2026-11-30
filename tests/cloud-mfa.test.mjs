import test from 'node:test';
import assert from 'node:assert/strict';
import {createCloudClient} from '../docs/cloud-client.mjs';
const codeError=code=>Object.assign(new Error('synthetic auth error'),{code});
const factor={factorId:'totp',uid:'factor-test',displayName:'認証アプリ'};
const config={firebase:{apiKey:'fake',projectId:'fake'},apiBase:'https://example.test',mfaEnabled:true};
function setup(t,{enabled=true,signedIn=false,enrolled=false,deferred=false,requireMfa=false,staleClaims=false,unexpectedFirstFactor=false}={}){
  let clock=Date.now(),observer,release,authenticatedAt=null,revision=1;const snapshots=[],calls=[],factors=enrolled?[factor]:[];
  const user={uid:'test-user',email:'operator@example.test',emailVerified:true,providerData:[{providerId:'password'}],getIdToken:async()=> 'test-token',getIdTokenResult:async()=>({signInSecondFactor:authenticatedAt===null?null:'totp',authTime:new Date(staleClaims?clock-600000:authenticatedAt??0).toUTCString()})};
  const auth={currentUser:signedIn?user:null},publish=value=>{auth.currentUser=value;observer?.(value);};
  const sdk={getApps:()=>[],initializeApp:()=>({}),getAuth:()=>auth,onAuthStateChanged:(_auth,fn)=>{observer=fn;queueMicrotask(()=>fn(auth.currentUser));return()=>{};},
    signOut:async()=>publish(null),signInWithEmailAndPassword:async()=>{throw codeError('auth/multi-factor-auth-required');},
    getMultiFactorResolver:()=>({hints:[factor,{factorId:'phone',uid:'unsupported'}],resolveSignIn:async assertion=>{
      if(assertion.code!=='123456')throw codeError('auth/invalid-verification-code');
      if(deferred)await new Promise(resolve=>{release=resolve;});
      authenticatedAt=clock;publish(user);return {user};
    }}),
    TotpMultiFactorGenerator:{FACTOR_ID:'totp',assertionForSignIn:(id,code)=>({id,code}),generateSecret:async()=>({secretKey:'TESTONLYSECRET',codeLength:6,hashingAlgorithm:'SHA1',codeIntervalSeconds:30,enrollmentCompletionDeadline:new Date(clock+600000).toISOString()}),assertionForEnrollment:(secret,code)=>({secret,code})},
    EmailAuthProvider:{credential:(email,password)=>({email,password})},reauthenticateWithCredential:async(_user,credentials)=>{
      if(credentials.password!=='test-password')throw codeError('auth/invalid-credential');
      if(factors.length&&!unexpectedFirstFactor)throw codeError('auth/multi-factor-auth-required');return {user};
    },
    multiFactor:()=>({enrolledFactors:factors,getSession:async()=>({synthetic:true}),enroll:async assertion=>{if(assertion.code!=='123456')throw codeError('auth/invalid-verification-code');factors.push(factor);}}),
    reload:async()=>{},
  };
  const client=createCloudClient({...config,mfaEnabled:enabled},{firebaseLoader:async()=>sdk,pollMs:60_000,revisionWaitMs:0,fetchImpl:async(url,options)=>{
    const path=new URL(url).pathname;calls.push({path,method:options.method});
    const denied=code=>Response.json({error:{code,message:code}},{status:403});
    if(path==='/api/stores')return requireMfa&&authenticatedAt===null?denied('mfa-required'):Response.json({stores:requireMfa?[{id:'test-store',name:'店',role:'admin',hasState:true}]:[]});
    if(path.endsWith('/state'))return Response.json({state:{revision},revision,role:'admin'});
    if(path.endsWith('/commands'))return clock-authenticatedAt>300000?denied('mfa-recent-required'):Response.json({state:{revision:++revision},revision,role:'admin'});
    return Response.json({stores:[]});
  },isOnline:()=>true,now:()=>clock,onChange:value=>snapshots.push(value)});
  t.after(client.dispose);
  return {client,snapshots,auth,advance:()=>{clock+=301000;},release:()=>release?.(),factors,calls};
}
test('opt-in challenge accepts only a supported TOTP hint and publishes account only after provider confirmation',async t=>{
  const {client}=setup(t);
  await client.start();await client.signInEmail('operator@example.test','test-password');
  assert.equal(client.snapshot.user,null);assert.deepEqual(client.snapshot.mfaChallenge.hints,[{id:factor.uid,label:factor.displayName}]);
  await assert.rejects(client.resolveMfaSignIn({factorId:'unsupported',code:'123456'}),{code:'mfa-invalid'});
  await assert.rejects(client.resolveMfaSignIn({factorId:factor.uid,code:'999999'}),{code:'auth/invalid-verification-code'});
  assert.equal(client.snapshot.user,null);
  await client.resolveMfaSignIn({factorId:factor.uid,code:'123456'});
  assert.equal(client.snapshot.user.uid,'test-user');assert.equal(client.snapshot.mfaChallenge,null);
});
test('disabled config and expired/cancelled challenge fail closed; late successful observer cannot publish account',async t=>{
  const disabled=setup(t,{enabled:false});
  await assert.rejects(disabled.client.signInEmail('operator@example.test','test-password'),{code:'mfa-unsupported'});
  const expired=setup(t);await expired.client.signInEmail('operator@example.test','test-password');expired.advance();
  await assert.rejects(expired.client.resolveMfaSignIn({factorId:factor.uid,code:'123456'}),{code:'mfa-expired'});
  assert.equal(expired.client.snapshot.mfaChallenge,null);
  const cancelled=setup(t,{deferred:true});await cancelled.client.signInEmail('operator@example.test','test-password');
  const operation=cancelled.client.resolveMfaSignIn({factorId:factor.uid,code:'123456'});await new Promise(resolve=>setImmediate(resolve));
  cancelled.client.cancelMfa();cancelled.release();
  await assert.rejects(operation,{code:'mfa-cancelled'});
  assert.equal(cancelled.auth.currentUser,null);assert.equal(cancelled.client.snapshot.user,null);
  assert.ok(cancelled.snapshots.every(snapshot=>snapshot.user===null));
});
test('enrollment requires recent verified credentials, clears secret on cancel, lock and success; PIN recovery uses same factor',async t=>{
  const {client}=setup(t,{signedIn:true});await client.start();
  await assert.rejects(client.beginMfaEnrollment({method:'email',password:'wrong'}),{code:'auth/invalid-credential'});
  await client.beginMfaEnrollment({method:'email',password:'test-password'});
  assert.equal(client.snapshot.mfaEnrollment.secretKey,'TESTONLYSECRET');
  client.cancelMfa();assert.equal(client.snapshot.mfaEnrollment,null);
  await client.beginMfaEnrollment({method:'email',password:'test-password'});
  await client.setWorkspaceLocked(true);assert.equal(client.snapshot.mfaEnrollment,null);
  await client.setWorkspaceLocked(false);
  await client.beginMfaEnrollment({method:'email',password:'test-password'});
  await assert.rejects(client.completeMfaEnrollment('999999'),{code:'auth/invalid-verification-code'});
  await client.completeMfaEnrollment('123456');assert.equal(client.snapshot.mfaEnrollment,null);assert.equal(client.snapshot.mfaFactorCount,1);
  await client.setWorkspaceLocked(true);
  const verified=await client.verifyDeviceLockAccount('test-user',{method:'email',email:'operator@example.test',password:'test-password'});
  assert.equal(verified,null);assert.equal(client.snapshot.mfaChallenge.mode,'device');
  assert.equal(await client.resolveDeviceMfa({factorId:factor.uid,code:'123456'}),'test-user');
  assert.equal(client.snapshot.mfaChallenge,null);
});


test('server-required MFA opens account step-up, important operation never auto-replays after reauthentication',async t=>{
  const {client,calls,advance}=setup(t,{signedIn:true,enrolled:true,requireMfa:true});await client.start();
  assert.equal(client.snapshot.mfaRequirement,'mfa-required');assert.deepEqual(client.snapshot.stores,[]);
  await assert.rejects(client.beginMfaStepUp({method:'email',password:'wrong'}),{code:'auth/invalid-credential'});
  await client.beginMfaStepUp({method:'email',password:'test-password'});assert.equal(client.snapshot.mfaChallenge.mode,'stepup');
  await assert.rejects(client.resolveMfaStepUp({factorId:factor.uid,code:'999999'}),{code:'auth/invalid-verification-code'});
  await client.resolveMfaStepUp({factorId:factor.uid,code:'123456'});assert.equal(client.snapshot.mfaChallenge,null);assert.equal(client.snapshot.mfaRequirement,null);
  assert.equal(client.snapshot.stores[0].id,'test-store');await client.enterStore('test-store');
  advance();await assert.rejects(client.submit({type:'saveRolePolicy',policy:{}}),{code:'mfa-recent-required'});
  assert.equal(client.snapshot.mfaRequirement,'mfa-recent-required');assert.equal(client.snapshot.pending,0);assert.equal(client.snapshot.revision,1);
  const count=()=>calls.filter(row=>row.path.endsWith('/commands')).length;assert.equal(count(),1);
  await client.beginMfaStepUp({method:'email',password:'test-password'});await client.resolveMfaStepUp({factorId:factor.uid,code:'123456'});
  assert.equal(count(),1);assert.equal(client.snapshot.revision,1);assert.equal(client.snapshot.mfaRequirement,null);
  await client.submit({type:'saveRolePolicy',policy:{}});assert.equal(count(),2);assert.equal(client.snapshot.revision,2);
});

test('step-up rejects refreshed but stale auth_time and first-factor-only responses, cancels expired credentials without publishing success',async t=>{
  const stale=setup(t,{signedIn:true,enrolled:true,staleClaims:true});await stale.client.start();
  await stale.client.beginMfaStepUp({method:'email',password:'test-password'});
  await assert.rejects(stale.client.resolveMfaStepUp({factorId:factor.uid,code:'123456'}),{code:'mfa-not-recent'});assert.equal(stale.client.snapshot.mfaChallenge,null);
  const first=setup(t,{signedIn:true,enrolled:true,unexpectedFirstFactor:true});await first.client.start();
  await assert.rejects(first.client.beginMfaStepUp({method:'email',password:'test-password'}),{code:'mfa-challenge-required'});
  const cancel=setup(t,{signedIn:true,enrolled:true,deferred:true});await cancel.client.start();await cancel.client.beginMfaStepUp({method:'email',password:'test-password'});
  const result=cancel.client.resolveMfaStepUp({factorId:factor.uid,code:'123456'});await new Promise(resolve=>setImmediate(resolve));cancel.client.cancelMfa();cancel.release();
  await assert.rejects(result,{code:'mfa-cancelled'});assert.equal(cancel.client.snapshot.mfaChallenge,null);assert.equal(cancel.auth.currentUser.uid,'test-user');
});
