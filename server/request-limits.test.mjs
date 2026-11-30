import test from 'node:test';import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';import {readFileSync} from 'node:fs';
import {databaseAdapter} from './restore-drill.mjs';import {consumeRequestLimit,pruneRequestLimits} from './request-limits.mjs';
import {createStore,listStores} from './database.mjs';
const a={uid:'a',email:'a@example.test'},b={uid:'b',email:'b@example.test'};
function fixture(t){const sqlite=new DatabaseSync(':memory:');t.after(()=>sqlite.close());sqlite.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));return {db:databaseAdapter(sqlite),sqlite};}
test('authenticated request budgets are atomic, isolated by account and read/write, and renew each minute',async t=>{
 const {db,sqlite}=fixture(t),options={now:120000,readLimit:2,writeLimit:1};
 assert.equal((await consumeRequestLimit(db,a,'GET',options)).remaining,1);
 assert.equal((await consumeRequestLimit(db,a,'GET',options)).remaining,0);
 await assert.rejects(consumeRequestLimit(db,a,'GET',options),{code:'request-limit'});
 assert.equal((await consumeRequestLimit(db,a,'POST',options)).remaining,0);
 await assert.rejects(consumeRequestLimit(db,a,'POST',options),{code:'request-limit'});
 assert.equal((await consumeRequestLimit(db,b,'GET',options)).remaining,1);
 assert.equal((await consumeRequestLimit(db,a,'GET',{...options,now:180000})).remaining,1);
 await pruneRequestLimits(db,{now:180000+24*3600000+1});assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM np_request_limits').get().n,0);
});
test('store quota rejects concurrent creates without leaving membership or audit artifacts',async t=>{
 const {db,sqlite}=fixture(t);const all=await Promise.allSettled([createStore(db,a,'A',{maxOwned:1}),createStore(db,a,'B',{maxOwned:1})]);
 assert.equal(all.filter(r=>r.status==='fulfilled').length,1);assert.equal(all.find(r=>r.status==='rejected').reason.code,'store-quota');
 assert.equal((await listStores(db,a)).stores.length,1);assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM np_security_events').get().n,1);
 await createStore(db,b,'Other',{maxOwned:1});assert.equal((await listStores(db,b)).stores.length,1);
});
