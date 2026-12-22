import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {revisionEventQuery,readRevisionEvents,revisionEventWindow,maxRevisionWaitMs} from './revision-events.mjs';
import {openRevisionStream,wantsRevisionStream} from './revision-stream.mjs';
import {readRevisionStream} from '../docs/revision-stream.mjs';
import worker from './index.mjs';

const actor={uid:'event-admin'},staff={uid:'event-staff'},other={uid:'event-outsider'};
function fixture(t){
  const sqlite=new DatabaseSync(':memory:');t.after(()=>sqlite.close());
  sqlite.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
  sqlite.prepare('INSERT INTO np_stores (id,name,owner_uid,created_at,revision) VALUES (?,?,?,?,0)').run('shop','店舗',actor.uid,1);
  for(const [uid,role] of [[actor.uid,'admin'],[staff.uid,'staff']])sqlite.prepare('INSERT INTO np_members (store_id,uid,email,role) VALUES (?,?,?,?)').run('shop',uid,uid+'@example.test',role);
  const queries=[];
  const db={prepare(sql){queries.push(sql);return {bind(...args){return {all:async()=>({results:sqlite.prepare(sql).all(...args)})};}};}};
  const advance=(count=1)=>{
    for(let i=0;i<count;i++){
      const rev=sqlite.prepare('SELECT revision FROM np_stores WHERE id=?').get('shop').revision+1;
      sqlite.prepare('INSERT INTO np_operations (store_id,operation_id,actor_uid,operation,fingerprint,revision,recorded_at) VALUES (?,?,?,?,?,?,?)')
        .run('shop',`private-operation-${rev}`,actor.uid,'private-command','private-fingerprint',rev,rev);
      sqlite.prepare('UPDATE np_stores SET revision=? WHERE id=?').run(rev,'shop');
    }
  };
  return {db,sqlite,advance,queries};
}

test('revision notifications are tenant authorized, ordered, bounded, and contain no business or actor details',async t=>{
  const {db,advance,queries}=fixture(t);
  advance(3);
  const find=(who,after,role='admin')=>readRevisionEvents(db,who,'shop',{after,role,waitMs:0});
  assert.deepEqual(await find(actor,0),{kind:'revisions',cursor:3,revisions:[1,2,3]});
  assert.deepEqual(await find(staff,1,'staff'),{kind:'revisions',cursor:3,revisions:[2,3]});
  assert.deepEqual(await find(actor,3),{kind:'idle',cursor:3});
  await assert.rejects(find(other,0),{code:'store-access'});
  assert.deepEqual(await find(staff,0,'admin'),{kind:'reset'});
  assert.deepEqual(await find(actor,4),{kind:'reset'});
  advance(revisionEventWindow+1);
  assert.deepEqual(await find(actor,3),{kind:'reset'});
  assert.ok(queries.every(sql=>!sql.includes('np_state_chunks')&&!sql.includes('np_state_sections')&&!sql.includes('np_audit_events')));
});

test('missing ledger revisions or changed custom profile return a private reset, never invented events',async t=>{
  const {db,sqlite,advance}=fixture(t);advance(3);
  sqlite.prepare('DELETE FROM np_operations WHERE store_id=? AND revision=?').run('shop',2);
  assert.deepEqual(await readRevisionEvents(db,actor,'shop',{after:0,role:'admin',waitMs:0}),{kind:'reset'});
  const profileId='role-'+crypto.randomUUID();
  sqlite.prepare('INSERT INTO np_member_role_profiles (store_id,uid,profile_id) VALUES (?,?,?)').run('shop',staff.uid,profileId);
  assert.deepEqual(await readRevisionEvents(db,staff,'shop',{after:3,role:'staff',waitMs:0}),{kind:'reset'});
  assert.deepEqual(await readRevisionEvents(db,staff,'shop',{after:3,role:'staff',profileId,waitMs:0}),{kind:'idle',cursor:3});
});

test('long polling observes new orders, current-role changes and revocation before returning; waits stay bounded',async t=>{
  const {db,sqlite,advance}=fixture(t);let time=0,waits=0;
  const options={clock:()=>time,sleep:async ms=>{time+=ms;waits++;advance();}};
  assert.deepEqual(await readRevisionEvents(db,actor,'shop',{after:0,role:'admin',waitMs:8000},options),{kind:'revisions',cursor:1,revisions:[1]});
  assert.equal(waits,1);
  options.sleep=async ms=>{time+=ms;sqlite.prepare('UPDATE np_members SET role=? WHERE store_id=? AND uid=?').run('manager','shop',staff.uid);};
  assert.deepEqual(await readRevisionEvents(db,staff,'shop',{after:1,role:'staff',waitMs:8000},options),{kind:'reset'});
  options.sleep=async ms=>{time+=ms;sqlite.prepare('DELETE FROM np_members WHERE store_id=? AND uid=?').run('shop',staff.uid);advance();};
  await assert.rejects(readRevisionEvents(db,staff,'shop',{after:1,role:'manager',waitMs:8000},options),{code:'store-access'});
  waits=0;options.sleep=async ms=>{time+=ms;waits++;};
  assert.deepEqual(await readRevisionEvents(db,actor,'shop',{after:2,role:'admin',waitMs:8000},options),{kind:'idle',cursor:2});
  assert.equal(waits,16);
  const abort=new AbortController();options.signal=abort.signal;options.sleep=async()=>abort.abort();
  await assert.rejects(readRevisionEvents(db,actor,'shop',{after:2,role:'admin',waitMs:8000},options),{code:'event-cancelled'});
});

test('invalid cursors and unauthenticated HTTP requests cannot reach the ledger',async t=>{
  const {db,queries}=fixture(t);
  assert.throws(()=>revisionEventQuery(new URLSearchParams('after=xyz&role=admin')),{code:'invalid-event-cursor'});
  for(const value of [{after:-1,role:'admin'},{after:0,role:'admin',waitMs:maxRevisionWaitMs+1},
    {after:0,role:'trainee'},{after:0,role:'cast'},{after:0,role:'staff',profileId:'invalid'}])
    await assert.rejects(readRevisionEvents(db,actor,'shop',value),{code:'invalid-event-cursor'});
  assert.equal(queries.length,0);
  const response=await worker.fetch(new Request('https://example.test/api/stores/shop/events?after=0&role=admin'),{DB:db,FIREBASE_PROJECT_ID:'synthetic-test'});
  assert.equal(response.status,401);assert.equal(queries.length,0);
  assert.equal(response.headers.get('Cache-Control'),'no-store');
  const sse=await worker.fetch(new Request('https://example.test/api/stores/shop/events?after=0&role=admin',{headers:{Accept:'text/event-stream'}}),{DB:db,FIREBASE_PROJECT_ID:'synthetic-test'});
  assert.equal(sse.status,401);assert.equal(queries.length,0);assert.match(sse.headers.get('content-type'),/application\/json/);
});

test('SSE opens authorized headers immediately, checks ordered revisions/role, ends at bounded idle, and never reveals data on revocation',async t=>{
  const {db,sqlite,advance,queries}=fixture(t);let clock=0,waits=0;
  const timing={clock:()=>clock,sleep:async ms=>{clock+=ms;waits++;advance();}};
  const open=(who,role,after,waitMs=8000,options=timing)=>openRevisionStream(db,who,'shop',{after,role,waitMs},options);
  assert.equal(wantsRevisionStream(new Request('https://example.test',{headers:{Accept:'text/event-stream'}})),true);
  assert.equal(wantsRevisionStream(new Request('https://example.test',{headers:{Accept:'application/json'}})),false);
  const response=await open(actor,'admin',0);assert.equal(response.status,200);assert.match(response.headers.get('Content-Type'),/text\/event-stream/);
  assert.match(response.headers.get('Cache-Control'),/no-store/);assert.deepEqual(await readRevisionStream(response),{kind:'revisions',cursor:1,revisions:[1]});
  assert.equal(waits,1);
  await assert.rejects(open(other,'admin',0),{code:'store-access'});
  await assert.rejects(open(actor,'admin',1,maxRevisionWaitMs+1),{code:'invalid-event-cursor'});
  timing.sleep=async ms=>{clock+=ms;sqlite.prepare('UPDATE np_members SET role=? WHERE store_id=? AND uid=?').run('manager','shop',staff.uid);};
  assert.deepEqual(await readRevisionStream(await open(staff,'staff',1)),{kind:'reset'});
  timing.sleep=async ms=>{clock+=ms;sqlite.prepare('DELETE FROM np_members WHERE store_id=? AND uid=?').run('shop',staff.uid);advance();};
  const revoked=await open(staff,'manager',1);assert.equal(revoked.status,200);assert.deepEqual(await readRevisionStream(revoked),{kind:'access-denied'});
  waits=0;timing.sleep=async ms=>{clock+=ms;waits++;};const initialClock=clock;
  const text=await (await open(actor,'admin',2)).text();assert.match(text,/: connected\n\n/);assert.match(text,/: heartbeat\n\n/);assert.match(text,/event: idle\nid: 2\ndata: \{"kind":"idle","cursor":2\}/);
  assert.equal(clock-initialClock,8000);assert.equal(waits,16);assert.ok(queries.every(sql=>!sql.includes('np_state_chunks')));
});

test('local workerd HTTP long wait sees a committed D1 revision and membership removal',
  {skip:process.env.NP_POS_TEST_REVISION_D1!=='1'},async t=>{
    const {Miniflare}=await import('miniflare'),{build}=await import('esbuild'),{fileURLToPath}=await import('node:url');
    const {outputFiles}=await build({stdin:{contents:`
      import {readRevisionEvents,revisionEventQuery} from ${JSON.stringify(fileURLToPath(new URL('./revision-events.mjs',import.meta.url)))};
      import {openRevisionStream,wantsRevisionStream} from ${JSON.stringify(fileURLToPath(new URL('./revision-stream.mjs',import.meta.url)))};
      export default {async fetch(request,env){
        const url=new URL(request.url);
        try{const actor={uid:url.searchParams.get('syntheticActor')},query=revisionEventQuery(url.searchParams);return wantsRevisionStream(request)?await openRevisionStream(env.DB,actor,'shop',query,{signal:request.signal}):Response.json(await readRevisionEvents(env.DB,actor,'shop',query,{signal:request.signal}));}
        catch(error){return Response.json({code:error.code??'runtime-error'},{status:error.status??500});}
      }};
    `,resolveDir:fileURLToPath(new URL('.',import.meta.url)),sourcefile:'revision-runtime-fixture.mjs'},
      bundle:true,format:'esm',platform:'browser',target:'es2022',write:false});
    // Local-only fixture: there is no alternate authentication route in the
    // application Worker. Use synthetic actors and an ephemeral database.
    const mf=new Miniflare({host:'127.0.0.1',workers:[{config:{name:'np-pos-revision-synthetic',compatibilityDate:'2026-11-16',
      manifest:{mainModule:'fixture.mjs',modulesRoot:fileURLToPath(new URL('.',import.meta.url)),modules:{'fixture.mjs':{type:'esm',contents:outputFiles[0].text}}},
      env:{DB:{type:'d1',id:'np-pos-revision-synthetic',dev:{remote:false}}}}}]});
    t.after(()=>mf.dispose());
    const db=await mf.getD1Database('DB'),parser=new DatabaseSync(':memory:');
    try{parser.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));await db.batch(parser.prepare('SELECT sql FROM sqlite_schema WHERE sql IS NOT NULL ORDER BY rowid').all().map(({sql})=>db.prepare(sql)));}
    finally{parser.close();}
    await db.batch([
      db.prepare('INSERT INTO np_stores (id,name,owner_uid,created_at) VALUES (?,?,?,?)').bind('shop','合成店舗',actor.uid,1),
      db.prepare('INSERT INTO np_members (store_id,uid,email,role) VALUES (?,?,?,?)').bind('shop',actor.uid,'admin@example.test','admin'),
      db.prepare('INSERT INTO np_members (store_id,uid,email,role) VALUES (?,?,?,?)').bind('shop',staff.uid,'staff@example.test','staff'),
    ]);
    const wait=(who,role,after)=>mf.dispatchFetch(`http://localhost/?syntheticActor=${who.uid}&role=${role}&after=${after}&wait=3000`);
    const stillWaiting=promise=>Promise.race([promise.then(()=>false),new Promise(resolve=>setTimeout(()=>resolve(true),250))]);
    const pending=wait(actor,'admin',0);assert.equal(await stillWaiting(pending),true);
    await db.batch([
      db.prepare('INSERT INTO np_operations (store_id,operation_id,actor_uid,operation,fingerprint,revision,recorded_at) VALUES (?,?,?,?,?,?,?)')
        .bind('shop','synthetic-operation',actor.uid,'order','synthetic-fingerprint',1,1),
      db.prepare('UPDATE np_stores SET revision=1 WHERE id=?').bind('shop'),
    ]);
    assert.deepEqual(await (await pending).json(),{kind:'revisions',cursor:1,revisions:[1]});
    const revoked=wait(staff,'staff',1);assert.equal(await stillWaiting(revoked),true);
    await db.prepare('DELETE FROM np_members WHERE store_id=? AND uid=?').bind('shop',staff.uid).all();
    const response=await revoked;assert.equal(response.status,403);assert.deepEqual(await response.json(),{code:'store-access'});
    const stream=(who,role,after)=>mf.dispatchFetch(`http://localhost/?syntheticActor=${who.uid}&role=${role}&after=${after}&wait=3000`,{headers:{Accept:'text/event-stream'}});
    const active=await stream(actor,'admin',1);assert.equal(active.status,200);assert.match(active.headers.get('content-type'),/text\/event-stream/);
    const reader=active.body.getReader(),decoder=new TextDecoder();const first=await reader.read();assert.match(decoder.decode(first.value),/: connected/);
    await db.batch([
      db.prepare('INSERT INTO np_operations (store_id,operation_id,actor_uid,operation,fingerprint,revision,recorded_at) VALUES (?,?,?,?,?,?,?)')
        .bind('shop','synthetic-operation-2',actor.uid,'order','synthetic-fingerprint',2,2),
      db.prepare('UPDATE np_stores SET revision=2 WHERE id=?').bind('shop'),
    ]);
    let output='';for(;;){const {value,done}=await reader.read();if(done)break;output+=decoder.decode(value,{stream:true});}
    assert.match(output,/event: revisions\nid: 2\ndata: \{"kind":"revisions","cursor":2,"revisions":\[2\]\}/);
    await db.prepare('INSERT INTO np_members (store_id,uid,email,role) VALUES (?,?,?,?)').bind('shop',staff.uid,'staff@example.test','staff').all();
    const opened=await stream(staff,'staff',2),revokedReader=opened.body.getReader();assert.match(decoder.decode((await revokedReader.read()).value),/: connected/);
    await db.prepare('DELETE FROM np_members WHERE store_id=? AND uid=?').bind('shop',staff.uid).all();
    let revokedOutput='';for(;;){const {value,done}=await revokedReader.read();if(done)break;revokedOutput+=decoder.decode(value,{stream:true});}
    assert.match(revokedOutput,/event: access-denied\ndata: \{"kind":"access-denied"\}/);assert.doesNotMatch(revokedOutput,/cursor|revision/);
  });
