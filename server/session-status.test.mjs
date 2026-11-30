import test from 'node:test';
import assert from 'node:assert/strict';
import { requireActiveFirebaseSession } from './session-status.mjs';
const env={FIREBASE_PROJECT_ID:'synthetic',FIREBASE_WEB_API_KEY:'test-key'};
const payload={sub:'u',email:'u@example.test',auth_time:100,iat:150};
const user={localId:'u',email:'u@example.test',emailVerified:true,validSince:'100'};
const answer=(data,status=200)=>async()=>Response.json(data,{status});
test('active account must match verified identity and revocation time',async()=>{
  await requireActiveFirebaseSession('synthetic-token',payload,env,{fetcher:answer({users:[user]})});
  for (const update of [{validSince:'101'},{disabled:true},{emailVerified:false},{email:'other@example.test'},{localId:'else'}]) {
    await assert.rejects(requireActiveFirebaseSession('synthetic-token',payload,env,{fetcher:answer({users:[{...user,...update}]})}),{code:'session-revoked'});
  }
});
test('invalid account, malformed response and provider outage fail closed',async()=>{
  await assert.rejects(requireActiveFirebaseSession('synthetic-token',payload,env,{fetcher:answer({error:{message:'USER_DISABLED'}},400)}),{code:'session-revoked'});
  await assert.rejects(requireActiveFirebaseSession('synthetic-token',payload,env,{fetcher:answer({users:[{...user,validSince:undefined}]})}),{code:'auth-status-unavailable'});
  await assert.rejects(requireActiveFirebaseSession('synthetic-token',payload,env,{fetcher:answer({error:{}},500)}),{code:'auth-status-unavailable'});
});
