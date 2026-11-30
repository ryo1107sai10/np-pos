import test from 'node:test';
import assert from 'node:assert/strict';
import {createCloudClient} from '../docs/cloud-client.mjs';
const codeError=code=>Object.assign(new Error('synthetic auth error'),{code});
const factor={factorId:'totp',uid:'factor-test',displayName:'認証アプリ'};
const config={firebase:{apiKey:'fake',projectId:'fake'},apiBase:'https://example.test',mfaEnabled:true};
function setup(t,{enabled=true,signedIn=false,enrolled=false,deferred=false}={}){
  let clock=Date.now(),observer,release;const snapshots=[],factors=enrolled?[factor]:[];
  const user={uid:'test-user',email:'operator@example.test',emailVerified:true,providerData:[{providerId:'password'}],getIdToken:async()=> 'test-token'};
  const auth={currentUser:signedIn?user:null},publish=value=>{auth.currentUser=value;observer?.(value);};
  const sdk={getApps:()=>[],initializeApp:()=>({}),getAuth:()=>auth,onAuthStateChanged:(_auth,fn)=>{observer=fn;queueMicrotask(()=>fn(auth.currentUser));return()=>{};},
    signOut:async()=>publish(null),signInWithEmailAndPassword:async()=>{throw codeError('auth/multi-factor-auth-required');},
    getMultiFactorResolver:()=>({hints:[factor,{factorId:'phone',uid:'unsupported'}],resolveSignIn:async assertion=>{
      if(assertion.code!=='123456')throw codeError('auth/invalid-verification-code');
      if(deferred)await new Promise(resolve=>{release=resolve;});
      publish(user);return {user};
    }}),
    TotpMultiFactorGenerator:{FACTOR_ID:'totp',assertionForSignIn:(id,code)=>({id,code}),generateSecret:async()=>({secretKey:'TESTONLYSECRET',codeLength:6,hashingAlgorithm:'SHA1',codeIntervalSeconds:30,enrollmentCompletionDeadline:new Date(clock+600000).toISOString()}),assertionForEnrollment:(secret,code)=>({secret,code})},
    EmailAuthProvider:{credential:(email,password)=>({email,password})},reauthenticateWithCredential:async(_user,credentials)=>{
      if(credentials.password!=='test-password')throw codeError('auth/invalid-credential');
      if(factors.length)throw codeError('auth/multi-factor-auth-required');return {user};
    },
    multiFactor:()=>({enrolledFactors:factors,getSession:async()=>({synthetic:true}),enroll:async assertion=>{if(assertion.code!=='123456')throw codeError('auth/invalid-verification-code');factors.push(factor);}}),
    reload:async()=>{},
  };
  const client=createCloudClient({...config,mfaEnabled:enabled},{firebaseLoader:async()=>sdk,fetchImpl:async()=>Response.json({stores:[]}),isOnline:()=>true,now:()=>clock,onChange:value=>snapshots.push(value)});
  t.after(client.dispose);
  return {client,snapshots,auth,advance:()=>{clock+=301000;},release:()=>release?.(),factors};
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
