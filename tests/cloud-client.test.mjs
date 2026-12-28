import {scopedCastPayrollCommands} from '../docs/scoped-cast-payroll.mjs';
import {scopedStaffPayrollCommands} from '../docs/scoped-staff-payroll.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createCloudClient } from '../docs/cloud-client.mjs';
import { createDemo } from '../docs/engine.mjs';
import { offlineWorkspaceLifetime } from '../docs/offline-snapshot.mjs';
import {scopedSettlementCommands} from '../docs/scoped-settlement.mjs';
import {liveScopeCommands} from '../docs/live-scope.mjs';

const account = {
  uid: 'user-a',
  email: 'operator@example.test',
  emailVerified: true,
  async getIdToken() { return 'firebase-token'; },
};
const cloudConfig = { firebase: { apiKey: 'test-key', projectId: 'test-project' }, apiBase: 'https://api.example.test' };
const failure = (code, status) => Response.json({ error: { code, message: code } }, { status });

function testQueue() {
  const records = new Map();
  return {async update(key,change) {
    const before = structuredClone(records.get(key) ?? []);
    if (!change) return before;
    const after = change(before);
    records.set(key,structuredClone(after));
    return after;
  }};
}

function testOfflineCache() {
  const records = new Map();
  return {
    async read(key) { return structuredClone(records.get(key)); },
    async write(key,record) {
      if (record) records.set(key,structuredClone(record));
      else records.delete(key);
    },
  };
}

function service(t, { verified = true, role = 'admin', command, readState, events, archive,ledger,customerProfile,revisionWaitMs=0, pollMs=60_000, project = (value) => value,
  queue = testQueue(), identity = account, offlineCache, offlineAccessAllowed, offlineKeyFor, now } = {}) {
  let online = true;
  let revision = 0;
  let state = { revision: 0 };
  const calls = [];
  const snapshots = [];
  let watch;
  const auth = { currentUser: { ...identity, emailVerified: verified } };
  const sdk = {
    getApps: () => [],
    initializeApp: () => ({}),
    getAuth: () => auth,
    onAuthStateChanged: (_auth, observer) => {
      watch = observer;
      queueMicrotask(() => watch(auth.currentUser));
      return () => { watch = undefined; };
    },
    signOut: async () => {
      auth.currentUser = null;
      watch?.(null);
    },
    EmailAuthProvider: { credential: (email,password) => ({email,password}) },
    reauthenticateWithCredential: async (user, {email,password}) => {
      if (email !== user.email || password !== 'valid-password') throw Object.assign(new Error('Invalid credential'), {code:'auth/invalid-credential'});
      return {user};
    },
  };
  const client = createCloudClient(cloudConfig, {
    pollMs,revisionWaitMs,
    firebaseLoader: async () => sdk,
    isOnline: () => online,
    operationQueue:queue,
    offlineCache, offlineAccessAllowed, offlineKeyFor, now,
    onChange: (snapshot) => snapshots.push(snapshot),
    fetchImpl: async (url, options) => {
      const path = new URL(url).pathname;
      const query = new URL(url).searchParams;
      const payload = options.body ? JSON.parse(options.body) : undefined;
      assert.equal(options.headers.Authorization, 'Bearer firebase-token');
      calls.push({ path, query, payload });
      if (path === '/api/stores') {
        return Response.json({ stores: [{ id: 'shop', name: '店', role, hasState: revision > 0 }] });
      }
      if(path.includes('/archive'))return archive?.({query,revision,role,path})??failure('not-found',404);
      if(path.endsWith('/customer-profile'))return customerProfile?.({query,revision,role,path})??failure('not-found',404);
      if(path.includes('/ledger'))return ledger?.({query,revision,role,path,payload,state,setRevision})??failure('not-found',404);
      if(path.endsWith('/events'))return events?.({query,signal:options.signal,revision,role,accept:options.headers.Accept})??failure('not-found',404);
      if (path.endsWith('/state')) {
        const override = readState?.({role,revision,state,query});
        if (override) return override;
        if (['cast', 'trainee'].includes(role)) return Response.json({ revision, role, restricted: true });
        return Response.json(query.get('since') === String(revision)
          ? { revision, role, unchanged: true } : { state: project(state, role), revision, role });
      }
      if (path.endsWith('/commands')) {
        const override = command?.(payload, { setRevision, calls });
        if (override) return override;
        if (payload.expectedRevision !== revision) return failure('revision-conflict', 409);
      } else if (!path.endsWith('/migrate')) {
        return failure('not-found', 404);
      }
      setRevision(revision + 1, payload.snapshot);
      return Response.json({ state, revision, role });
    },
  });
  t.after(client.dispose);
  function setRevision(next, snapshot) {
    revision = next;
    state = snapshot ?? { revision: next };
  }
  return {
    client, calls, snapshots, setRevision,
    setOnline(next) { online = next; },
    setRole(next) { role = next; },
  };
}

test('verified membership and cloud state remain separate from an offline pending operation', async (t) => {
  const { client, calls, setOnline } = service(t);
  await client.start();
  assert.equal(client.snapshot.status, 'ready');
  await client.enterStore('shop');
  setOnline(false);
  const outcome = await client.submit({ type: 'order', ticketId: 'tab' }, 0);
  assert.equal(outcome.queued, true);
  assert.equal(client.snapshot.status, 'offline');
  assert.equal(client.snapshot.pending, 1);
  assert.equal(client.snapshot.state.revision, 0);
  assert.equal(calls.filter(({ path }) => path.endsWith('/commands')).length, 0);
  await assert.rejects(client.submit({ type: 'settle', ticketId: 'tab', payments:[] }, 0), { code: 'sync-pending' });
  await assert.rejects(client.leaveStore(), { code: 'sync-pending' });
  setOnline(true);
  await client.retrySync();
  assert.equal(client.snapshot.revision, 1);
  assert.equal(client.snapshot.pending, 0);
  assert.equal(calls.at(-1).payload.operationId, outcome.operationId);
});

function waitUntil(check,timeout=2500){
  const started=Date.now();
  return new Promise((resolve,reject)=>{
    const tick=()=>{if(check())resolve();else if(Date.now()-started>timeout)reject(new Error('Timed out waiting for revision notification'));else setTimeout(tick,10);};
    tick();
  });
}

function deferredEvents(){
  const waiting=[];
  return {waiting,events:({query,signal,accept})=>new Promise((resolve,reject)=>{
    const entry={query,signal,accept,respond(value){signal.removeEventListener('abort',cancel);resolve(Response.json(value));},
      respondStream(chunks){signal.removeEventListener('abort',cancel);resolve(new Response(new ReadableStream({start(controller){for(const part of chunks)controller.enqueue(new TextEncoder().encode(part));controller.close();}}),{headers:{'Content-Type':'text/event-stream'}}));},
      fail(code,status){signal.removeEventListener('abort',cancel);resolve(failure(code,status));}};
    const cancel=()=>reject(new DOMException('cancelled','AbortError'));
    signal.addEventListener('abort',cancel,{once:true});waiting.push(entry);
  })};
}

test('authenticated fetch SSE uses incremental frames, falls back to authorized JSON on malformed streams, and denies revoked access',async t=>{
  const stream=deferredEvents(),{client,setRevision}=service(t,{events:stream.events,revisionWaitMs:1000});
  setRevision(1);await client.start();await client.enterStore('shop');await waitUntil(()=>stream.waiting.length===1);
  assert.equal(stream.waiting[0].accept,'text/event-stream');assert.equal(stream.waiting[0].query.get('after'),'1');assert.equal(stream.waiting[0].query.has('token'),false);
  setRevision(2);stream.waiting[0].respondStream([': connected\n\n','event: revisions\nid: 2\ndata: {"kind":"revisions",','"cursor":2,"revisions":[2]}\n\n']);
  await waitUntil(()=>client.snapshot.revision===2);await waitUntil(()=>stream.waiting.length===2);
  stream.waiting[1].respondStream(['event: revisions\nid: 9\ndata: {"kind":"revisions","cursor":3,"revisions":[3]}\n\n']);
  await waitUntil(()=>stream.waiting.length===3);assert.equal(stream.waiting[2].accept,undefined);assert.equal(stream.waiting[2].query.get('after'),'2');
  setRevision(3);stream.waiting[2].respond({kind:'revisions',cursor:3,revisions:[3]});await waitUntil(()=>client.snapshot.revision===3);
  client.dispose();
  const denied=deferredEvents(),separate=service(t,{events:denied.events,revisionWaitMs:1000});
  await separate.client.start();await separate.client.enterStore('shop');await waitUntil(()=>denied.waiting.length===1);
  denied.waiting[0].respondStream([': connected\n\n','event: access-denied\ndata: {"kind":"access-denied"}\n\n']);
  await waitUntil(()=>separate.client.snapshot.store===null);assert.equal(separate.client.snapshot.state,null);assert.equal(denied.waiting.length,1);
});

test('a stalled revision stream catches up before the idle poll',async t=>{
  let connected=false;
  const {client,setRevision,calls}=service(t,{revisionWaitMs:8000,events:()=>new Response(
    new ReadableStream({start(controller){
      controller.enqueue(new TextEncoder().encode(': connected\n\n'));
      connected=true;
    }}),{headers:{'Content-Type':'text/event-stream'}})});
  setRevision(1);
  await client.start();await client.enterStore('shop');
  await waitUntil(()=>connected);
  setRevision(2);
  await waitUntil(()=>client.snapshot.revision===2,4800);
  assert.equal(calls.filter(call=>call.path.endsWith('/state')).at(-1).query.get('since'),'1');
});

test('revision stream applies an ordered notification using the role-projected snapshot and resumes from its real revision',async t=>{
  const stream=deferredEvents();
  const {client,setRevision,calls}=service(t,{events:stream.events,revisionWaitMs:1000,role:'staff',
    project:value=>({revision:value.revision,visible:value.visible})});
  setRevision(1,{revision:1,visible:'old',secret:'do-not-deliver'});
  await client.start();await client.enterStore('shop');
  await waitUntil(()=>stream.waiting.length===1);
  assert.equal(stream.waiting[0].query.get('after'),'1');assert.equal(stream.waiting[0].query.get('role'),'staff');
  setRevision(4,{revision:4,visible:'new',secret:'private'});
  // The notification only reaches revision 3; fetching state may safely
  // coalesce an additional committed order, and cursor resumes at revision 4.
  stream.waiting[0].respond({kind:'revisions',cursor:3,revisions:[2,3]});
  await waitUntil(()=>client.snapshot.revision===4&&stream.waiting.length>=2);
  assert.deepEqual(client.snapshot.state,{revision:4,visible:'new'});
  assert.equal(stream.waiting[1].query.get('after'),'4');
  assert.equal(calls.filter(call=>call.path.endsWith('/state')).at(-1).query.get('since'),'1');
  stream.waiting[1].respond({kind:'idle',cursor:4});
  await waitUntil(()=>stream.waiting.length>=3);
  assert.equal(calls.filter(call=>call.path.endsWith('/state')).length,2);
});

test('reset notification clears an obsolete role projection before resubscribing at a restored lower cursor',async t=>{
  const stream=deferredEvents();
  const {client,setRevision,setRole,snapshots}=service(t,{events:stream.events,revisionWaitMs:1000,
    project:(value,role)=>role==='admin'?value:{revision:value.revision}});
  setRevision(7,{revision:7,private:'admin-only'});
  await client.start();await client.enterStore('shop');await waitUntil(()=>stream.waiting.length===1);
  assert.equal(client.snapshot.state.private,'admin-only');
  setRole('staff');setRevision(2,{revision:2,private:'new-admin-only'});
  stream.waiting[0].respond({kind:'reset'});
  await waitUntil(()=>client.snapshot.revision===2&&stream.waiting.length>=2);
  assert.equal(client.snapshot.store.role,'staff');assert.deepEqual(client.snapshot.state,{revision:2});
  assert.ok(snapshots.some(snapshot=>snapshot.status==='connecting'&&snapshot.state===null&&snapshot.revision===null));
  assert.equal(stream.waiting[1].query.get('after'),'2');
});

test('invalid or unsupported revision notifications fall back to a full authorized state read',async t=>{
  for(const mode of ['invalid','old-server']){
    const stream=deferredEvents();
    const {client,setRevision,calls}=service(t,{events:stream.events,revisionWaitMs:1000});
    await client.start();await client.enterStore('shop');await waitUntil(()=>stream.waiting.length===1);
    setRevision(3);
    if(mode==='invalid')stream.waiting[0].respond({kind:'revisions',cursor:3,revisions:[1,3]});
    else stream.waiting[0].fail('not-found',404);
    await waitUntil(()=>client.snapshot.revision===3);
    assert.equal(client.snapshot.status,'synced');
    assert.equal(calls.filter(call=>call.path.endsWith('/state')).at(-1).query.has('since'),false);
    client.dispose();
  }
});

test('membership denial removes the active workspace; lock cancels the in-flight revision request',async t=>{
  const stream=deferredEvents();
  const {client,calls}=service(t,{events:stream.events,revisionWaitMs:1000});
  await client.start();await client.enterStore('shop');await waitUntil(()=>stream.waiting.length===1);
  await client.setWorkspaceLocked(true);
  assert.equal(stream.waiting[0].signal.aborted,true);
  const count=calls.length;
  await new Promise(resolve=>setTimeout(resolve,150));
  assert.equal(calls.length,count);
  await client.setWorkspaceLocked(false);
  await waitUntil(()=>stream.waiting.length>=2);
  stream.waiting[1].fail('store-access',403);
  await waitUntil(()=>client.snapshot.store===null);
  assert.equal(client.snapshot.state,null);assert.equal(client.snapshot.revision,null);
  assert.equal(calls.filter(call=>call.path.endsWith('/state')).length,1);
});

test('enqueue observer receives the exact pending operation despite a later revision conflict',async t=>{
  const {client,calls}=service(t,{command:()=>failure('revision-conflict',409)});
  await client.start();await client.enterStore('shop');
  let observed;
  await assert.rejects(client.submit({type:'order',ticketId:'tab'},0,{onEnqueued(operationId){observed=operationId;throw new Error('listener is not a command failure');}}),{code:'revision-conflict'});
  assert.equal(client.snapshot.pending,1);assert.equal(client.snapshot.waiting[0].operationId,observed);
  assert.equal(calls.find(call=>call.path.endsWith('/commands')).payload.operationId,observed);
});

test('a restored cursor can be refreshed without replaying or dropping the conflicted pending command',async t=>{
  const stream=deferredEvents();
  const {client,setRevision,calls}=service(t,{events:stream.events,revisionWaitMs:1000,command:()=>failure('revision-conflict',409)});
  setRevision(7);await client.start();await client.enterStore('shop');await waitUntil(()=>stream.waiting.length===1);
  setRevision(2);
  let operationId;
  await assert.rejects(client.submit({type:'order',ticketId:'tab'},7,{onEnqueued:id=>operationId=id}),{code:'revision-conflict'});
  assert.equal(stream.waiting[0].signal.aborted,true);
  await waitUntil(()=>stream.waiting.length>=2);
  stream.waiting[1].respond({kind:'reset'});
  await waitUntil(()=>client.snapshot.revision===2&&stream.waiting.length>=3);
  assert.equal(client.snapshot.status,'conflict');assert.equal(client.snapshot.pending,1);
  assert.equal(client.snapshot.waiting[0].operationId,operationId);
  assert.equal(calls.filter(call=>call.path.endsWith('/commands')).length,1);
  // A denied membership must still clear the workspace while conflict is present.
  stream.waiting[2].fail('store-access',403);
  await waitUntil(()=>client.snapshot.store===null);
});

test('duty mode requests an updated staff projection at a time boundary and requires live assignment confirmation', async (t) => {
  const {client,calls,setOnline,setRevision} = service(t,{role:'staff'});
  setRevision(1,{controls:{castDutyMode:'shifts'},castDutyProjection:{ids:['cast1'],refreshAt:Date.now() - 1}});
  await client.start();
  await client.enterStore('shop');
  await client.retrySync();
  assert.equal(calls.at(-1).query.has('since'),false);
  setOnline(false);
  const order = {type:'order',ticketId:'tab',items:[{menuId:'castDrink',quantity:1,castIds:['cast1']}]};
  assert.throws(() => client.submit(order),{code:'offline-command'});
  assert.equal(client.snapshot.pending,0);
  const queued = await client.submit({...order,items:[{menuId:'highball',quantity:1,castIds:[]}]});
  assert.equal(queued.queued,true);
});

test('rotation staff eligibility requests fresh data at the earliest projected boundary',async (t) => {
  const {client,calls,setRevision} = service(t,{role:'staff'});
  setRevision(7,{castDutyProjection:{ids:['cast1'],refreshAt:Date.now() + 60_000},
    castRotationDutyProjection:{ids:['cast1'],refreshAt:Date.now() - 1}});
  await client.start();
  await client.enterStore('shop');
  await client.retrySync();
  assert.equal(calls.at(-1).query.has('since'),false);
});

test('device lock pauses authenticated workspace requests and preserves queued orders through account verification', async (t) => {
  const {client, calls, setOnline} = service(t);
  await client.setWorkspaceLocked(true);
  await client.start();
  assert.equal(client.snapshot.userVerified,true);
  assert.equal(calls.length,0);
  await assert.rejects(client.listStores(),{code:'device-locked'});
  await client.setWorkspaceLocked(false);
  await client.enterStore('shop');
  setOnline(false);
  const queued = await client.submit({type:'order',ticketId:'tab',items:[{menuId:'highball',quantity:1}]});
  assert.equal(queued.queued,true);
  await client.setWorkspaceLocked(true);
  const previous = calls.length;
  setOnline(true);
  await assert.rejects(client.retrySync(),{code:'device-locked'});
  await assert.rejects(client.clearQueue(),{code:'device-locked'});
  await assert.rejects(client.verifyDeviceLockAccount('another',{method:'email',email:account.email,password:'valid-password'}),
    {code:'device-account-mismatch'});
  await assert.rejects(client.verifyDeviceLockAccount(account.uid,{method:'email',email:account.email,password:'incorrect'}),
    {code:'auth/invalid-credential'});
  assert.equal(await client.verifyDeviceLockAccount(account.uid,{method:'email',email:account.email,password:'valid-password'}),account.uid);
  assert.equal(calls.length,previous);
  assert.equal(client.snapshot.pending,1);
  assert.equal(client.snapshot.store.id,'shop');
  await client.setWorkspaceLocked(false);
  await client.retrySync();
  assert.equal(client.snapshot.pending,0);
  assert.equal(calls.at(-1).payload.operationId,queued.operationId);
});

test('cold offline restores only the device-bound operational data and revalidates before replay', async (t) => {
  const offlineCache = testOfflineCache();
  const queue = testQueue();
  const fixedTime = Date.parse('2026-11-17T20:00:00+09:00');
  let time = fixedTime;
  const options = {offlineCache,queue,offlineAccessAllowed:(uid) => uid === account.uid,now:() => time};
  const {client:online,setRevision} = service(t,options);
  const state = createDemo('live',fixedTime);
  state.customers = [{id:'private-customer',name:'private-client-name'}];
  state.receivables = [{amount:1000,customerId:'private-customer'}];
  state.payroll = {salary:'private-salary'};
  state.auditLog = [{action:'private-audit'}];
  state.closedDays = [{date:'2026-11-15',sales:99_999,private:'private-day'}];
  state.stock[0].unitCost = 743;
  const ticket = state.tickets.find(({status}) => status === 'open');
  Object.assign(ticket,{customer:'private-client-name',customerId:'private-customer',note:'private-guest-note',castRotation:[{castName:'private-rotation'}]});
  state.castRotationDutyProjection = {ids:['cast1'],refreshAt:fixedTime};
  setRevision(7,state);
  await online.start();
  await online.enterStore('shop');
  online.dispose();

  const {client,calls,setOnline,setRevision: currentRevision} = service(t,options);
  currentRevision(7,state);
  setOnline(false);
  await client.start();
  assert.equal(client.snapshot.user,null);
  await assert.rejects(client.restoreOfflineStore({uid:'different-user',storeId:'shop'}),{code:'offline-snapshot-unavailable'});
  await assert.rejects(client.restoreOfflineStore({uid:account.uid,storeId:'different-store'}),{code:'offline-snapshot-unavailable'});
  await client.setWorkspaceLocked(true);
  await assert.rejects(client.restoreOfflineStore({uid:account.uid,storeId:'shop'}),{code:'device-locked'});
  await client.setWorkspaceLocked(false);
  await client.restoreOfflineStore({uid:account.uid,storeId:'shop'});
  assert.equal(client.snapshot.coldOffline,true);
  assert.equal(client.snapshot.userVerified,false);
  assert.deepEqual(client.snapshot.user,{uid:account.uid});
  assert.equal(client.snapshot.offlineSavedAt,time);
  assert.equal(client.snapshot.offlineExpiresAt,time + offlineWorkspaceLifetime);
  assert.equal(client.snapshot.state.stock[0].unitCost,0);
  assert.equal(client.snapshot.state.tickets.find(({id})=>id===ticket.id).customer,'');
  assert.equal(client.snapshot.state.tickets.find(({id})=>id===ticket.id).castRotation,undefined);
  assert.equal(client.snapshot.state.castRotationDutyProjection,undefined);
  assert(!JSON.stringify(client.snapshot).includes('private-'));
  assert.equal(calls.length,0);
  assert.throws(()=>client.submit({type:'seat',tableIds:['a3'],customer:'offline-name'}),{code:'offline-command'});
  assert.throws(()=>client.submit({type:'settle',ticketId:ticket.id,payments:[{method:'receivable',amount:1000}]}),{code:'offline-command'});
  const order = {type:'order',ticketId:ticket.id,items:[{menuId:'highball',quantity:1}]};
  const queued = await client.submit(order);
  assert.equal(queued.queued,true);
  assert.equal(calls.length,0);
  assert.equal(client.snapshot.pending,1);
  setOnline(true);
  time += 60_000;
  await client.retrySync();
  assert.equal(client.snapshot.coldOffline,false);
  assert.equal(client.snapshot.userVerified,true);
  assert.equal(client.snapshot.revision,8);
  assert.equal(client.snapshot.pending,0);
  const readIndex = calls.findIndex(({path})=>path.endsWith('/state'));
  const writeIndex = calls.findIndex(({path})=>path.endsWith('/commands'));
  assert(readIndex >= 0 && readIndex < writeIndex);
  assert.equal(calls[readIndex].query.get('since'),null);
  assert.deepEqual(calls[writeIndex].payload,{command:order,operationId:queued.operationId,expectedRevision:7});
});

test('PIN workspace extras encrypt customer and rotation data and queue exact revision offline', async (t) => {
  const offlineCache = testOfflineCache();
  const key = await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  const wrongKey = await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  const time = Date.parse('2026-11-16T20:00:00+09:00');
  const options = {offlineCache,offlineAccessAllowed:() => true,offlineKeyFor:() => key,now:() => time};
  const source = createDemo('live',time);
  source.customers = [{id:'guest-known-1',name:'暗号化する顧客',kana:'あんごう',phone:'09000000001',notes:'private-note'}];
  const ticket = source.tickets.find(({status})=>status === 'open');
  ticket.castRotation = [{id:'waiting-1',castId:source.cast[0].id,castName:'待機者',queuedAt:time,startedAt:null,endedAt:null},
    {id:'private-history',castId:source.cast[0].id,castName:'終了者',queuedAt:time - 10,startedAt:null,endedAt:time - 5,endReason:'removed'}];
  const online = service(t,options);
  online.setRevision(11,source);
  await online.client.start();
  await online.client.enterStore('shop');
  assert(await online.client.saveOfflineSnapshot({force:true}));
  online.client.dispose();
  const stored = await offlineCache.read(JSON.stringify(['https://api.example.test/api','test-project']));
  assert(stored.extras.ciphertext instanceof ArrayBuffer);
  assert(!JSON.stringify(stored).includes('暗号化する顧客'));
  assert(!JSON.stringify(stored).includes('待機者'));

  const wrong = service(t,{...options,offlineKeyFor:() => wrongKey});
  wrong.setOnline(false);
  await wrong.client.restoreOfflineStore({uid:account.uid,storeId:'shop'});
  assert.equal(wrong.client.snapshot.state.offlineCustomerSearch,undefined);
  assert.throws(()=>wrong.client.submit({type:'changeCastRotation',ticketId:ticket.id}),{code:'offline-command'});

  const local = service(t,options);
  local.setRevision(11,source);
  local.setOnline(false);
  await local.client.restoreOfflineStore({uid:account.uid,storeId:'shop'});
  const restored = local.client.snapshot.state;
  assert.deepEqual(restored.customers,[{id:'guest-known-1',name:'暗号化する顧客',kana:'あんごう',restricted:true}]);
  assert.deepEqual(restored.tickets.find(({id})=>id === ticket.id).castRotation.map(({id})=>id),['waiting-1']);
  assert.throws(()=>local.client.submit({type:'seat',customerId:'other'}),{code:'offline-command'});
  const seat = {type:'seat',tableIds:['a3'],guests:1,setId:'set60',customerId:'guest-known-1'};
  const rotation = {type:'changeCastRotation',ticketId:ticket.id,mode:'remove',assignmentId:'waiting-1'};
  const first = await local.client.submit(seat);
  const second = await local.client.submit(rotation);
  await assert.rejects(local.client.submit({type:'close',actualCash:0}),{code:'sync-pending'});
  local.setOnline(true);
  await local.client.retrySync();
  await local.client.retrySync();
  const writes = local.calls.filter(({path})=>path.endsWith('/commands')).map(({payload})=>payload);
  assert.deepEqual(writes,[{command:seat,operationId:first.operationId,expectedRevision:11},
    {command:rotation,operationId:second.operationId,expectedRevision:12}]);
});

test('an isolated offline close uses the encrypted drawer aggregate and cannot queue around other changes', async (t) => {
  const offlineCache = testOfflineCache();
  const key = await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  const time = Date.parse('2026-11-16T20:00:00+09:00');
  const options = {offlineCache,offlineAccessAllowed:() => true,offlineKeyFor:() => key,now:() => time};
  const source = createDemo('live',time);
  source.tickets = [];
  source.day.openingCash = 47_000;
  const online = service(t,options);
  online.setRevision(7,source);
  await online.client.start();
  await online.client.enterStore('shop');
  online.client.dispose();
  const local = service(t,options);
  local.setRevision(7,source);
  local.setOnline(false);
  await local.client.restoreOfflineStore({uid:account.uid,storeId:'shop'});
  assert.equal(local.client.snapshot.state.day.openingCash,0);
  assert.equal(local.client.snapshot.state.offlineCloseSummary.expectedCash,47_000);
  const close = {type:'close',actualCash:47_000,reason:''};
  assert.equal((await local.client.submit(close)).queued,true);
  await assert.rejects(local.client.submit({type:'seat',tableIds:['a1']}),{code:'sync-pending'});
  local.setOnline(true);
  await local.client.retrySync();
  const write = local.calls.find(({path})=>path.endsWith('/commands'));
  assert.deepEqual(write.payload.command,close);
  assert.equal(write.payload.expectedRevision,7);
});

test('expired, revoked and signed-out browser workspaces never reuse the offline lease', async (t) => {
  const offlineCache = testOfflineCache();
  let time = Date.parse('2026-11-17T20:00:00+09:00');
  let deviceUnlocked = true;
  const options = {offlineCache,offlineAccessAllowed:(uid)=>uid === account.uid && deviceUnlocked,now:() => time};
  const online = service(t,options);
  online.setRevision(4,createDemo('live',time));
  await online.client.start();
  await online.client.enterStore('shop');
  const offline = service(t,options);
  offline.setOnline(false);
  time += offlineWorkspaceLifetime;
  await assert.rejects(offline.client.restoreOfflineStore({uid:account.uid,storeId:'shop'}),{code:'offline-snapshot-unavailable'});
  await online.client.saveOfflineSnapshot();
  deviceUnlocked = false;
  await assert.rejects(offline.client.restoreOfflineStore({uid:account.uid,storeId:'shop'}),{code:'offline-snapshot-unavailable'});
  deviceUnlocked = true;
  await offline.client.restoreOfflineStore({uid:account.uid,storeId:'shop'});
  deviceUnlocked = false;
  offline.client.checkOfflineAccess();
  assert.equal(offline.client.snapshot.state,null);
  assert.equal(offline.client.snapshot.coldOffline,false);
  deviceUnlocked = true;
  time += 300_001;
  await online.client.saveOfflineSnapshot();
  await online.client.signOut();
  await assert.rejects(offline.client.restoreOfflineStore({uid:account.uid,storeId:'shop'}),{code:'offline-snapshot-unavailable'});
});

test('reconnect replaces cached permissions and does not replay orders after losing authorization', async (t) => {
  const offlineCache = testOfflineCache();
  const queue = testQueue();
  const options = {offlineCache,queue,offlineAccessAllowed:(uid)=>uid === account.uid};
  const online = service(t,options);
  const state = createDemo('live');
  online.setRevision(3,state);
  await online.client.start();
  await online.client.enterStore('shop');
  online.client.dispose();
  const {client,calls,setOnline,setRevision} = service(t,{...options,role:'trainee'});
  setRevision(3,state);
  setOnline(false);
  await client.restoreOfflineStore({uid:account.uid,storeId:'shop'});
  await client.submit({type:'order',ticketId:state.tickets.find(({status})=>status==='open').id,items:[{menuId:'highball',quantity:1}]});
  setOnline(true);
  await assert.rejects(client.retrySync(),{code:'forbidden'});
  assert.equal(client.snapshot.store.role,'trainee');
  assert.equal(client.snapshot.restricted,true);
  assert.equal(client.snapshot.state,null);
  assert.equal(client.snapshot.pending,1);
  assert.equal(calls.some(({path})=>path.endsWith('/commands')),false);
  const another = service(t,options);
  another.setOnline(false);
  await assert.rejects(another.client.restoreOfflineStore({uid:account.uid,storeId:'shop'}),{code:'offline-snapshot-unavailable'});
});

test('multiple queued orders survive a client restart and replay in the original order at successive revisions', async (t) => {
  const queue = testQueue();
  const one = service(t,{queue});
  await one.client.start();
  await one.client.enterStore('shop');
  one.setOnline(false);
  const firstOrder = {type:'order',ticketId:'tab',items:[{menuId:'highball',quantity:1}]};
  const secondOrder = {type:'order',ticketId:'tab',items:[{menuId:'cola',quantity:2}]};
  const first = await one.client.submit(firstOrder);
  const second = await one.client.submit(secondOrder);
  assert.equal(one.client.snapshot.pending,2);
  assert.deepEqual(one.client.snapshot.waiting.map(({type})=>type),['order','order']);
  assert.equal(one.calls.filter(({path})=>path.endsWith('/commands')).length,0);
  one.client.dispose();
  const other = service(t,{queue,identity:{...account,uid:'different-uid'}});
  await other.client.start();
  await other.client.enterStore('shop');
  assert.equal(other.client.snapshot.pending,0);
  other.client.dispose();
  const resumed = service(t,{queue});
  await resumed.client.start();
  resumed.setOnline(false);
  await resumed.client.enterStore('shop');
  assert.equal(resumed.client.snapshot.state,null);
  assert.equal(resumed.client.snapshot.pending,2);
  resumed.setOnline(true);
  await resumed.client.retrySync();
  await resumed.client.retrySync();
  const commands = resumed.calls.filter(({path})=>path.endsWith('/commands')).map(({payload})=>payload);
  assert.deepEqual(commands,[{command:firstOrder,operationId:first.operationId,expectedRevision:0},
    {command:secondOrder,operationId:second.operationId,expectedRevision:1}]);
  assert.equal(resumed.client.snapshot.pending,0);
  assert.equal(resumed.client.snapshot.revision,2);
});

test('recovery preserves unsent operations after the first definitive rejection and does not rebase other payment amounts', async (t) => {
  const {client,calls,setOnline} = service(t,{command:()=>failure('rejected-command',422)});
  await client.start();
  await client.enterStore('shop');
  setOnline(false);
  await client.submit({type:'order',ticketId:'tab',items:[{menuId:'cola',quantity:2}]});
  await client.submit({type:'settle',ticketId:'other',payments:[{method:'cash',amount:1500}]});
  setOnline(true);
  await assert.rejects(client.retrySync(),{code:'rejected-command'});
  assert.equal(client.snapshot.pending,2);
  assert.equal(client.snapshot.status,'conflict');
  await client.retrySync();
  assert.equal(calls.filter(({path})=>path.endsWith('/commands')).length,1);
  await client.clearQueue();
  assert.equal(client.snapshot.pending,0);
});

test('when device storage cannot be used, offline actions do not falsely report a saved order', async (t) => {
  const queue = {async update() { throw new Error('storage disabled'); }};
  const {client,setOnline} = service(t,{queue});
  await client.start();
  await client.enterStore('shop');
  setOnline(false);
  await assert.rejects(client.submit({type:'order',ticketId:'tab'}),{code:'queue-unavailable'});
  assert.equal(client.snapshot.pending,0);
  setOnline(true);
  await client.submit({type:'order',ticketId:'tab'});
  assert.equal(client.snapshot.revision,1);
});

test('an uncertain response retries the exact operation identifier and original revision', async (t) => {
  let applied;
  const { client, calls } = service(t, {
    command(payload, { setRevision }) {
      if (!applied) {
        applied = payload.operationId;
        setRevision(1);
        throw new TypeError('connection dropped after commit');
      }
      assert.equal(payload.operationId, applied);
      return Response.json({ state: { revision: 1 }, revision: 1, role: 'admin' });
    },
  });
  await client.start();
  await client.enterStore('shop');
  const outcome = await client.submit({ type: 'settle', ticketId: 'tab', payments: [] });
  assert.equal(outcome.queued, true);
  assert.equal(client.snapshot.revision, 0);
  await client.retrySync();
  assert.equal(client.snapshot.revision, 1);
  const commands = calls.filter(({ path }) => path.endsWith('/commands'));
  assert.equal(commands.length, 2);
  assert.deepEqual(commands[0].payload, commands[1].payload);
});

test('server revision conflict refreshes the view without rebasing the queued operation', async (t) => {
  const { client, calls, setRevision } = service(t);
  await client.start();
  await client.enterStore('shop');
  setRevision(2);
  await assert.rejects(client.submit({ type: 'seat', tableIds: ['a1'] }, 0), { code: 'revision-conflict' });
  assert.equal(client.snapshot.status, 'conflict');
  assert.equal(client.snapshot.pending, 1);
  await client.retrySync();
  assert.equal(client.snapshot.state.revision, 2);
  assert.equal(calls.filter(({ path }) => path.endsWith('/commands')).length, 1);
  await client.clearQueue();
  assert.equal(client.snapshot.pending, 0);
  assert.equal(client.snapshot.conflict, '');
  assert.throws(() => client.submit({ type: 'seat' }, 0), { code: 'revision-conflict' });
});

test('a fresh online order sends its original revision and omits the concurrency flag on uncertain replay', async (t) => {
  const order = {type:'order',ticketId:'tab',items:[{menuId:'highball',quantity:1,castIds:[]}]};
  let first;
  const {client,setRevision} = service(t,{
    command(payload,{setRevision:update}) {
      assert.equal(payload.expectedRevision,1);
      if (!first) {
        assert.equal(payload.allowConcurrentOrder,true);
        first = payload;
        update(3);
        throw new TypeError('connection dropped after commit');
      }
      assert.equal(payload.operationId,first.operationId);
      assert.equal(payload.allowConcurrentOrder,undefined);
      assert.deepEqual(payload.command,first.command);
      return Response.json({state:{revision:3},revision:3,role:'admin'});
    },
  });
  setRevision(2);
  await client.start();
  await client.enterStore('shop');
  assert.throws(() => client.submit({type:'settle',ticketId:'tab'},1),{code:'revision-conflict'});
  assert.throws(() => client.submit({...order,items:[{...order.items[0],taxRateOverride:800}]},1),{code:'revision-conflict'});
  const outcome = await client.submit(order,1);
  assert.equal(outcome.queued,true);
  await client.retrySync();
  assert.equal(client.snapshot.revision,3);
  assert.equal(client.snapshot.pending,0);
});

test('an order first queued offline cannot opt in to online reconciliation on reconnect', async (t) => {
  const {client,calls,setOnline,setRevision} = service(t);
  setRevision(1);
  await client.start();
  await client.enterStore('shop');
  setOnline(false);
  const order = {type:'order',ticketId:'tab',items:[{menuId:'highball',quantity:1}]};
  const outcome = await client.submit(order,1);
  assert.equal(outcome.queued,true);
  setRevision(2);
  setOnline(true);
  await assert.rejects(client.retrySync(),{code:'revision-conflict'});
  const sent = calls.find(({path}) => path.endsWith('/commands')).payload;
  assert.deepEqual(sent,{command:order,expectedRevision:1,operationId:outcome.operationId});
  assert.equal(client.snapshot.pending,1);
});

test('restricted roles do not receive operational data and an upgraded role reloads the full snapshot', async (t) => {
  const { client, setRole } = service(t, { role: 'cast' });
  await client.start();
  await client.enterStore('shop');
  assert.equal(client.snapshot.restricted, true);
  assert.equal(client.snapshot.state, null);
  assert.throws(() => client.submit({ type: 'order' }, 0), { code: 'store-restricted' });
  setRole('staff');
  await client.retrySync();
  assert.equal(client.snapshot.restricted, false);
  assert.deepEqual(client.snapshot.state, { revision: 0 });
});

test('cast clients accept only scoped responses and discard a late privileged response after demotion', async (t) => {
  const personal = {cast:{id:'cast1',name:'本人'},date:'2026-11-16',shifts:[],attendances:[]};
  let blockAdminRead = false;
  let releaseAdmin;
  let sawAdminRead;
  let legacy = false;
  const adminRead = new Promise((resolve) => {sawAdminRead = resolve;});
  const {client,calls,snapshots,setRevision,setRole} = service(t,{
    readState({role,revision,state}) {
      if (role === 'admin' && blockAdminRead) {
        sawAdminRead();
        return new Promise((resolve) => { releaseAdmin = () => resolve(Response.json({revision,role,state})); });
      }
      if (role === 'cast') return Response.json(legacy ? {role,revision,state} : {role,revision,scope:'cast',state:personal});
    },
    command(payload,{setRevision}) {
      assert.deepEqual(payload.command,{type:'castClockIn'});
      assert.equal(payload.expectedRevision,1);
      setRevision(2,{confidential:'another privileged snapshot'});
      return Response.json({role:'cast',revision:2,scope:'cast',state:{...personal,openClock:{id:'clock1'}}});
    },
  });
  setRevision(1,{confidential:'administrator data'});
  await client.start();
  await client.enterStore('shop');
  assert.equal(client.snapshot.state.confidential,'administrator data');
  blockAdminRead = true;
  const older = client.retrySync();
  await adminRead;
  setRole('cast');
  await client.retrySync();
  assert.equal(client.snapshot.store.role,'cast');
  assert.equal(client.snapshot.restricted,false);
  assert.deepEqual(client.snapshot.state,personal);
  releaseAdmin();
  await older;
  assert.equal(client.snapshot.store.role,'cast');
  assert.deepEqual(client.snapshot.state,personal);

  await client.submit({type:'castClockIn'});
  assert.deepEqual(client.snapshot.state.openClock,{id:'clock1'});
  assert.equal(client.snapshot.revision,2);
  assert.equal(calls.filter(({path}) => path.endsWith('/commands')).length,1);
  legacy = true;
  await client.retrySync();
  assert.equal(client.snapshot.restricted,true);
  assert.equal(client.snapshot.state,null);
  assert.throws(() => client.submit({type:'castClockOut'}),{code:'store-restricted'});
  assert.ok(snapshots.filter(({store}) => store?.role === 'cast').every(({state}) => state?.confidential === undefined));
});

test('same-revision demotion removes privileged data before loading the staff projection', async (t) => {
  const { client, calls, snapshots, setRevision, setRole } = service(t, {
    role: 'manager',
    project: (value, role) => role === 'staff' ? { revision: value.revision } : value,
  });
  setRevision(3, { revision: 3, confidential: 'manager data' });
  await client.start();
  await client.enterStore('shop');
  assert.equal(client.snapshot.state.confidential, 'manager data');
  setRole('staff');
  await client.retrySync();
  assert.deepEqual(client.snapshot.state, { revision: 3 });
  assert.equal(client.snapshot.store.role, 'staff');
  const reads = calls.filter(({ path }) => path.endsWith('/state'));
  assert.deepEqual(reads.map(({ query }) => query.get('since')), [null, '3', null]);
  assert.ok(snapshots.some((value) => value.store?.role === 'staff' && value.state === null));
  assert.ok(snapshots.filter((value) => value.store?.role === 'staff').every((value) => !value.state?.confidential));
});

test('a custom role change clears previous store data even if the base role and revision are unchanged', async (t) => {
  let profileId = 'role-a';
  const {client,calls,snapshots,setRevision} = service(t,{role:'manager',readState({role,revision,query}) {
    return Response.json(query.get('since') === String(revision)
      ? {revision,role,profileId,unchanged:true}
      : {revision,role,profileId,state:profileId === 'role-a' ? {reports:'visible'} : {orders:'visible'}});
  }});
  setRevision(3);
  await client.start();
  await client.enterStore('shop');
  assert.deepEqual(client.snapshot.state,{reports:'visible'});
  profileId = 'role-b';
  await client.retrySync();
  assert.equal(client.snapshot.store.role,'manager');
  assert.equal(client.snapshot.store.profileId,'role-b');
  assert.deepEqual(client.snapshot.state,{orders:'visible'});
  assert.ok(snapshots.some(({store,state})=>store?.profileId === 'role-b' && state === null));
  assert.ok(snapshots.filter(({store})=>store?.profileId === 'role-b').every(({state})=>!state?.reports));
  assert.deepEqual(calls.filter(({path})=>path.endsWith('/state')).map(({query})=>query.get('since')),[null,'3',null]);
});

test('migration is explicit and sign-out discards authenticated state', async (t) => {
  const { client, calls, setOnline } = service(t);
  await client.start();
  await client.enterStore('shop');
  const original = { name: 'previous local operations' };
  await client.migrate(original);
  assert.deepEqual(client.snapshot.state, original);
  assert.ok(calls.at(-1).payload.operationId);
  assert.throws(() => client.migrate({ name: 'another' }), { code: 'migration-not-available' });
  setOnline(false);
  assert.throws(() => client.submit({ type: 'saveLayout' }), { code: 'offline-command' });
  await client.submit({ type: 'order' });
  await assert.rejects(client.signOut(), { code: 'sync-pending' });
  await client.signOut({ discard: true });
  assert.equal(client.snapshot.user, null);
  assert.equal(client.snapshot.store, null);
  assert.equal(client.snapshot.state, null);
  assert.equal(client.snapshot.pending, 0);
});

test('unverified authentication cannot list stores or expose a store', async (t) => {
  const { client, calls } = service(t, { verified: false });
  await client.start();
  assert.equal(client.snapshot.status, 'needs-verification');
  assert.equal(client.snapshot.userVerified, false);
  await assert.rejects(client.listStores(), { code: 'verification-required' });
  assert.equal(calls.length, 0);
});

test('a completed network response cannot restore store data after logout', async (t) => {
  let finish;
  let startSending;
  const sent = new Promise((resolve) => { startSending = resolve; });
  const { client } = service(t, {
    command() {
      startSending();
      return new Promise((resolve) => { finish = resolve; });
    },
  });
  await client.start();
  await client.enterStore('shop');
  const operation = client.submit({ type: 'order', ticketId: 'tab' });
  await sent;
  await client.signOut({ discard: true });
  finish(Response.json({ state: { private: 'store data' }, revision: 1, role: 'admin' }));
  await assert.rejects(operation, { code: 'store-changed' });
  assert.equal(client.snapshot.user, null);
  assert.equal(client.snapshot.state, null);
  assert.equal(client.snapshot.pending, 0);
});

test('an automatic deadline requests a full snapshot and a changed checkout is released without rebasing', async (t) => {
  const now = Date.now();
  const initial = {
    day: {status:'open'},
    autoExtensionSettings: {enabled:true,menuId:'extend30',effectiveAt:now-60_000},
    menu: [{id:'extend30',category:'延長',duration:30}],
    tickets: [{id:'tab',status:'open',endsAt:now-5_000}],
  };
  const updated = {...initial,tickets:[{...initial.tickets[0],endsAt:now+30*60_000}]};
  const {client,calls,setRevision} = service(t,{
    command(_payload, storage) {
      storage.setRevision(2,updated);
      return failure('auto-extension-updated',409);
    },
  });
  setRevision(1,initial);
  await client.start();
  await client.enterStore('shop');
  await client.retrySync();
  assert.equal(calls.at(-1).query.has('since'),false);
  await assert.rejects(client.submit({type:'settle',ticketId:'tab',payments:[]},1),{code:'auto-extension-updated'});
  assert.equal(client.snapshot.pending,0);
  assert.equal(client.snapshot.conflict,'');
  await client.retrySync();
  assert.equal(client.snapshot.revision,2);
  assert.equal(calls.filter(({path})=>path.endsWith('/commands')).length,1);
});

test('admin storage warning survives unchanged polling and clears on role downgrade',async(t)=>{
  const storage={bytes:13*1024*1024,maxBytes:16*1024*1024,warning:true};
  const {client,setRole,setRevision}=service(t,{readState({role,revision,state,query}){
    return Response.json(query.get('since')===String(revision)
      ? {role,revision,unchanged:true} : {role,revision,state,...(role==='admin'&&{storage})});
  }});
  setRevision(3);
  await client.start();await client.enterStore('shop');
  assert.deepEqual(client.snapshot.storage,storage);
  await client.retrySync();assert.deepEqual(client.snapshot.storage,storage);
  setRole('staff');await client.retrySync();assert.equal(client.snapshot.storage,null);
  await client.leaveStore();assert.equal(client.snapshot.storage,null);
});

const patchLive={day:{date:'2026-11-30',status:'open'},tables:[],tickets:[],stock:[],menu:[],cast:[]};
const fullV3=(revision,state,role='admin',historyRevision=3)=>({revision,state,role,historyRevision});
function partialV3(base,revision,state,{role='admin',historyRevision=3,omitted='closedDays'}={}){
  const replacement={...state};delete replacement[omitted];return {revision,role,historyRevision,liveOrderPatch:{baseRevision:base,omittedFields:[omitted],state:replacement}};
}
const simpleOrder={type:'order',ticketId:'tab',items:[{menuId:'drink',quantity:1}]};
test('V3 order patch is negotiated only on the known full revision; preserves exact closed history and replaces other state',async t=>{
 let body;
 const first={...patchLive,closedDays:[{date:'2026-11-29',sales:1234}],removedField:'old'};
 const next={...patchLive,closedDays:first.closedDays,tickets:[{id:'ordered'}]};
 const {client,calls,setRevision}=service(t,{readState({role,revision,state,query}){return Response.json(query.has('since')?{role,revision,unchanged:true}:fullV3(revision,state,role));},command(payload,{setRevision}){
  body=payload;setRevision(6,next);return Response.json(partialV3(payload.expectedRevision,6,next));
 }});
 setRevision(5,first);await client.start();await client.enterStore('shop');assert.equal(client.snapshot.historyRevision,3);
 const outcome=await client.submit(simpleOrder);
 assert.equal(body.liveOrderPatch,true);assert.equal(body.historyRevision,3);assert.equal(body.expectedRevision,5);
 assert.equal(outcome.revision,6);assert.deepEqual(outcome.state.closedDays,first.closedDays);assert.deepEqual(outcome.state.tickets,next.tickets);assert.equal(outcome.state.removedField,undefined);
 assert.equal(client.snapshot.pending,0);assert.equal(calls.filter(x=>x.path.endsWith('/state')).length,1);
 await client.retrySync();assert.equal(calls.at(-1).query.get('liveOrderPatch'),'1');assert.equal(calls.at(-1).query.get('historyRevision'),'3');assert.equal(client.snapshot.historyRevision,3);
});
test('conditional GET order patch merges only equal history revision and reloads complete store on mismatch',async t=>{
 let wrong=false;
 const {client,calls,setRevision,snapshots}=service(t,{readState({role,revision,state,query}){
   if(query.get('liveOrderPatch')==='1')return Response.json(partialV3(Number(query.get('since')),revision,state,{historyRevision:wrong?4:3}));
   return Response.json(fullV3(revision,state,role,wrong?4:3));
 }});
 const initial={...patchLive,closedDays:[{date:'2026-11-29',sales:1}]};setRevision(5,initial);await client.start();await client.enterStore('shop');
 setRevision(6,{...initial,tickets:[{id:'other-terminal-order'}]});await client.retrySync();assert.equal(client.snapshot.revision,6);assert.deepEqual(client.snapshot.state.closedDays,initial.closedDays);
 const next={...initial,closedDays:[{date:'2026-11-29',sales:99}],tickets:[]};wrong=true;setRevision(7,next);await client.retrySync();assert.deepEqual(client.snapshot.state,next);assert.equal(client.snapshot.historyRevision,4);
 assert.ok(snapshots.some(x=>x.store?.id==='shop'&&x.state===null&&x.status==='connecting'));assert.equal(calls.at(-1).query.has('since'),false);
 assert.equal(snapshots.some(x=>x.revision===7&&x.state?.closedDays?.[0]?.sales===1),false);
});
test('malformed post-commit order patch does not replay a new operation or expose incomplete financial data while full reload is unavailable',async t=>{
 let blockFull=false;const state={...patchLive,closedDays:[{date:'2026-11-29',sales:100}]};
 const {client,calls,setRevision}=service(t,{readState({role,revision,state}){return blockFull?failure('temporarily-unavailable',503):Response.json(fullV3(revision,state,role));},command(payload,{setRevision}){
  setRevision(6,{...state,tickets:[{id:'recorded'}]});blockFull=true;const result=partialV3(payload.expectedRevision,6,state);result.liveOrderPatch.baseRevision=4;return Response.json(result);
 }});
 setRevision(5,state);await client.start();await client.enterStore('shop');const outcome=await client.submit(simpleOrder);
 assert.equal(outcome.queued,true);assert.equal(client.snapshot.pending,1);assert.equal(client.snapshot.state,null);assert.equal(client.snapshot.revision,null);assert.equal(calls.filter(x=>x.path.endsWith('/commands')).length,1);assert.equal(client.snapshot.waiting[0].operationId,outcome.operationId);
 assert.throws(()=>client.submit(simpleOrder),{code:'store-restricted'});
});
test('custom roles, offline replay and unavailable full-state mode never negotiate an order patch or write with incomplete data',async t=>{
 const source={...patchLive,closedDays:[{date:'2026-11-29',sales:100}]};let readOnly=false;
 const {client,calls,setRevision,setOnline}=service(t,{readState({role,revision,state}){return Response.json(readOnly?{revision,role,historyReadOnly:true,state:null,storage:{bytes:26*1024*1024,maxBytes:24*1024*1024,warning:true}}:fullV3(revision,state,role));},archive:()=>Response.json({revision:3,source:'indexed',days:[],nextBefore:null,unindexedDays:0})});
 setRevision(5,source);await client.start();await client.enterStore('shop');setOnline(false);const waiting=await client.submit(simpleOrder);assert.equal(waiting.queued,true);
 readOnly=true;setRevision(6);setOnline(true);
 // Revalidation of an existing pending command can begin with a read-only
 // envelope; hold the queue once that envelope has been accepted.
 await client.retrySync().catch(()=>{});await client.retrySync();
 assert.equal(client.snapshot.historyReadOnly,true);assert.equal(client.snapshot.state,null);assert.equal(client.snapshot.historyRevision,null);assert.throws(()=>client.submit(simpleOrder),{code:'store-restricted'});
 const before=calls.filter(x=>x.path.endsWith('/commands')).length;await client.retrySync();assert.equal(calls.filter(x=>x.path.endsWith('/commands')).length,before);
 assert.ok(calls.filter(x=>x.path.endsWith('/commands')).every(x=>x.payload.liveOrderPatch===undefined));
 const archive=await client.listArchiveHistory();assert.deepEqual(archive.days,[]);
});

test('role change in a delta forces a full authorized refresh and cannot carry former admin history',async t=>{
 const original={...patchLive,closedDays:[{date:'2026-11-29',sales:55,private:'admin-only'}]};
 let role='admin';const next={...patchLive,closedDays:[],floorMonthSales:55,tickets:[{id:'new'}]};
 const {client,calls,snapshots,setRevision}=service(t,{readState({revision,state}){return Response.json(fullV3(revision,state,role));},command(payload,{setRevision}){role='staff';setRevision(6,next);return Response.json(partialV3(payload.expectedRevision,6,next,{role:'staff',omitted:'floorMonthSales'}));}});
 setRevision(5,original);await client.start();await client.enterStore('shop');await client.submit(simpleOrder);
 assert.equal(client.snapshot.store.role,'staff');assert.deepEqual(client.snapshot.state,next);assert.equal(client.snapshot.pending,0);assert.equal(client.snapshot.storage,null);
 assert.ok(snapshots.some(x=>x.store?.role==='staff'&&x.state===null));assert.ok(snapshots.filter(x=>x.store?.role==='staff').every(x=>!JSON.stringify(x.state).includes('admin-only')));assert.equal(calls.at(-1).query.has('since'),false);
});

test('stale history page cannot return under a demoted actor or mismatched history revision',async t=>{
 let release;const waiting=new Promise(resolve=>{release=resolve;});let started;
 const begin=new Promise(resolve=>{started=resolve;});
 const {client,setRevision,setRole}=service(t,{archive:()=>{started();return waiting;}});
 setRevision(5,{...patchLive,closedDays:[]});await client.start();await client.enterStore('shop');const pending=client.listArchiveHistory({before:'2026-11-29',revision:3});await begin;
 setRole('staff');setRevision(6,{...patchLive,closedDays:[]});await client.retrySync();release(Response.json({revision:3,source:'indexed',days:[{date:'2026-11-28',sales:1234}],nextBefore:null}));
 await assert.rejects(pending,{code:'forbidden'});
});

const scopedV3=(revision,state,historyRevision=20)=>({revision,state,role:'admin',historyRevision,liveScope:{commands:[...liveScopeCommands],closedDates:['2026-11-29'],openingCashHints:[{date:'2026-11-29',actualCash:15000}]}});
test('scoped large-store state never saves offline data or sends history-dependent commands; online writes have exact scope and revision',async t=>{
 const cacheWrites=[];const bodies=[];const cached=testOfflineCache();const live={...createDemo('live'),closedDays:[],floorMonthSales:null};
 let fail=false;const {client,calls,setRevision,setOnline}=service(t,{offlineCache:{...cached,write:async(key,record)=>{cacheWrites.push(record);await cached.write(key,record);}},offlineAccessAllowed:()=>true,
  readState({role,revision,state,query}){assert.equal(query.get('liveScope'),'1');assert.notEqual(query.get('liveOrderPatch'),'1');return Response.json(query.get('since')===String(revision)?{revision,role,unchanged:true}:scopedV3(revision,state));},
  command(body,{setRevision}){bodies.push(body);if(fail){fail=false;throw new Error('lost response');}setRevision(body.expectedRevision+1,{...live,floorMonthSales:999});return Response.json(scopedV3(body.expectedRevision+1,{...live,floorMonthSales:999}));}
 });
 setRevision(30,live);await client.start();await client.enterStore('shop');assert.ok(client.snapshot.liveScope);assert.equal(client.snapshot.state.floorMonthSales,null);assert.equal(await client.saveOfflineSnapshot({force:true}),false);assert.ok(cacheWrites.every(row=>row===null));
 assert.throws(()=>client.submit({type:'cancelSettlement'}),{code:'live-scope-command'});assert.throws(()=>client.submit({type:'settle',ticketId:'tab'},29),{code:'revision-conflict'});
 setOnline(false);assert.throws(()=>client.submit(simpleOrder),{code:'offline-command'});assert.equal(client.snapshot.pending,0);
 setOnline(true);await client.submit(simpleOrder);assert.equal(client.snapshot.revision,31);assert.equal(client.snapshot.state.floorMonthSales,999);assert.equal(bodies[0].liveScope,true);assert.equal(bodies[0].historyRevision,20);assert.equal(bodies[0].allowConcurrentOrder,true);assert.equal(bodies[0].liveOrderPatch,undefined);
 fail=true;const queued=await client.submit({type:'deposit',ticketId:'tab',method:'cash',amount:300});assert.equal(queued.queued,true);assert.equal(client.snapshot.pending,1);
 await client.retrySync();assert.equal(bodies.at(-1).operationId,queued.operationId);assert.equal(bodies.at(-1).expectedRevision,31);assert.equal(bodies.at(-1).historyRevision,20);assert.equal(client.snapshot.pending,0);
 await client.retrySync();assert.equal(calls.at(-1).query.has('liveOrderPatch'),false);assert.ok(client.snapshot.liveScope);assert.ok(cacheWrites.every(row=>row===null));
});

test('an unreadable scoped command response leaves exact operation pending while latest state cannot be confirmed',async t=>{
 const live={...createDemo('live'),closedDays:[],floorMonthSales:1234};let unavailable=false;let first=true;const bodies=[];
 const {client,setRevision}=service(t,{readState({revision,state}){return unavailable?failure('temporarily-unavailable',503):Response.json(scopedV3(revision,state));},command(body,{setRevision}){
  bodies.push(body);if(first){first=false;unavailable=true;setRevision(31,live);const corrupt=scopedV3(31,live);corrupt.liveScope.commands=['unknown'];return Response.json(corrupt);}return Response.json(scopedV3(31,live));
 }});
 setRevision(30,live);await client.start();await client.enterStore('shop');const outcome=await client.submit(simpleOrder);assert.equal(outcome.queued,true);assert.equal(client.snapshot.state,null);assert.equal(client.snapshot.liveScope,null);assert.equal(client.snapshot.pending,1);
 unavailable=false;await client.retrySync();assert.ok(client.snapshot.liveScope);assert.equal(client.snapshot.revision,31);await client.retrySync();assert.equal(client.snapshot.pending,0);assert.equal(bodies.length,2);assert.equal(bodies[0].operationId,bodies[1].operationId);assert.equal(bodies[0].expectedRevision,bodies[1].expectedRevision);assert.equal(bodies[0].allowConcurrentOrder,true);assert.equal(bodies[1].allowConcurrentOrder,undefined);
});

test('scoped demotion replaces privileged state, clears old drawer hints and forbids archive access; manager and staff opt in independently',async t=>{
 let role='admin';const current={...createDemo('live'),closedDays:[],floorMonthSales:321};const bodies=[];
 const scoped=(revision,state)=>{const result=scopedV3(revision,state);result.role=role;if(role==='manager')result.liveScope.commands=result.liveScope.commands.filter(type=>!['approveDiscount','rejectDiscount','correctRegisterCount','saveCalculationSettings','saveMenuPrice','cancelMenuPrice','saveCastRateSchedule','cancelCastRateSchedule','saveLayout','saveAutoExtensionSettings','saveCardFeeSettings','savePrintSettings','editArchivedCashMovement','voidArchivedCashMovement',...scopedSettlementCommands,...scopedStaffPayrollCommands,...scopedCastPayrollCommands,'saveManagedAttendance','reviewCastAttendance','saveShift','removeShift'].includes(type));if(role==='staff'){result.liveScope.commands=['order','settle','seat'];result.liveScope.closedDates=[];result.liveScope.openingCashHints=[];}return result;};
 const {client,setRevision,setRole,calls}=service(t,{readState({revision,state,query}){assert.equal(query.get('liveScope'),'1');return Response.json(scoped(revision,state));},command(body,{setRevision}){bodies.push(body);setRevision(body.expectedRevision+1,current);return Response.json(scoped(body.expectedRevision+1,current));}});
 setRevision(30,{...current,privateAdminMetadata:'admin-only'});await client.start();await client.enterStore('shop');assert.equal(client.snapshot.liveScope.role,'admin');assert.ok(client.snapshot.liveScope.openingCashHints.length);
 role='manager';setRole(role);setRevision(31,current);await client.retrySync();assert.equal(client.snapshot.liveScope.role,'manager');assert.equal(client.snapshot.state.privateAdminMetadata,undefined);await assert.rejects(client.listClosedPeriod({start:'2026-11-01',end:'2026-11-30'}),{code:'forbidden'});
 role='staff';setRole(role);setRevision(32,current);await client.retrySync();assert.equal(client.snapshot.liveScope.role,'staff');assert.deepEqual(client.snapshot.liveScope.closedDates,[]);assert.deepEqual(client.snapshot.liveScope.openingCashHints,[]);assert.throws(()=>client.submit({type:'close'}),{code:'live-scope-command'});await assert.rejects(client.listArchiveHistory(),{code:'forbidden'});
 await client.submit(simpleOrder);assert.equal(client.snapshot.revision,33);assert.equal(bodies[0].liveScope,true);assert.equal(bodies[0].historyRevision,20);
 assert.ok(calls.filter(c=>c.path.endsWith('/state')).every(c=>c.query.get('liveScope')==='1'&&!c.query.has('liveOrderPatch')));
});

test('closed owner media migration is online-only, revision-fenced, and recovers committed response loss without a second write',async t=>{
 let migrated=false,attempts=0;
 const baseStorage={bytes:1000,maxBytes:48*1024*1024,normalizedHistory:true,liveBytes:500,liveMaxBytes:16*1024*1024,normalizedHistoryBytes:500,historyMaxBytes:32*1024*1024,fullStateMaxBytes:24*1024*1024,fullStateAvailable:true};
 const svc=service(t,{readState({role,revision,state}){return Response.json({role,revision,historyRevision:3,state,storage:migrated?{...baseStorage,maxBytes:80*1024*1024,liveBytes:400,mediaNormalized:true,mediaBytes:100,mediaCount:1,mediaMaxBytes:32*1024*1024}:baseStorage})},ledger({path,revision,payload,state,setRevision}){
  assert.ok(path.endsWith('/ledger/media'));assert.equal(payload.expectedRevision,revision);assert.equal(payload.reason,'隔離切替試験');attempts++;migrated=true;setRevision(revision+1,state);throw new Error('synthetic lost response after commit');
 }});
 const {client,setRevision,setOnline,calls}=svc;setRevision(5,createDemo('closed'));await client.start();await client.enterStore('shop');
 await assert.rejects(client.compactCustomerMedia({expectedRevision:4,reason:'古い版'}),{code:'revision-conflict'});assert.equal(attempts,0);
 await client.compactCustomerMedia({expectedRevision:5,reason:'隔離切替試験',operationId:'11111111-2222-4333-8444-555555555555'});assert.equal(client.snapshot.revision,6);assert.equal(client.snapshot.storage.mediaNormalized,true);assert.equal(client.snapshot.pending,0);assert.equal(attempts,1);assert.equal(calls.find(row=>row.path.endsWith('/ledger/media')).payload.operationId,'11111111-2222-4333-8444-555555555555');
 setOnline(false);await assert.rejects(client.compactCustomerMedia({expectedRevision:6,reason:'接続なし'}),{code:'sync-required'});assert.equal(attempts,1);
});

test('large split store encrypts a minimal PIN-bound order workspace, reopens it after restart and replays the exact operation after authorization',async t=>{
 const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 const wrong=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 const cache=testOfflineCache(),queue=testQueue();
 const date=Date.parse('2026-11-30T20:00:00+09:00');
 let time=date,revision=30;
 const live={...createDemo('live',date),closedDays:[],floorMonthSales:999999};
 const ticket=live.tickets.find(row=>row.status==='open');
 ticket.customer='PRIVATE_SCOPED_CUSTOMER';
 const menu=live.menu.find(row=>row.id==='highball');
 const order={type:'order',ticketId:ticket.id,items:[{menuId:menu.id,quantity:1,castIds:[],expectedUnitPrice:menu.price}]};
 const bodies=[];
 const options={offlineCache:cache,queue,offlineAccessAllowed:(uid,store)=>uid===account.uid&&store==='shop',offlineKeyFor:()=>key,now:()=>time,
   readState({state,revision}){return Response.json(scopedV3(revision,state));},
   command(body,{setRevision}){bodies.push(body);assert.equal(body.expectedRevision,revision);revision++;setRevision(revision,live);return Response.json(scopedV3(revision,live));}};
 const original=service(t,options);
 original.setRevision(revision,live);await original.client.start();await original.client.enterStore('shop');assert.equal(original.client.snapshot.scopedOfflineReady,true);
 const cacheKey=JSON.stringify(['https://api.example.test/api','test-project']);
 const stored=await cache.read(cacheKey);
 assert.equal(stored.scopeVersion,1);assert.equal(stored.state,undefined);assert.ok(stored.sealedScope.ciphertext instanceof ArrayBuffer);
 assert.ok(!JSON.stringify(stored).includes('PRIVATE_SCOPED_CUSTOMER'));
 original.client.dispose();
 const invalid=service(t,{...options,offlineKeyFor:()=>wrong});invalid.setOnline(false);
 await assert.rejects(invalid.client.restoreOfflineStore({uid:account.uid,storeId:'shop'}),{code:'offline-snapshot-unavailable'});
 const restarted=service(t,options);
 restarted.setRevision(revision,live);restarted.setOnline(false);
 await restarted.client.restoreOfflineStore({uid:account.uid,storeId:'shop'});
 const snapshot=restarted.client.snapshot;
 assert.equal(snapshot.scopedOfflineReady,true);assert.equal(snapshot.coldOffline,true);assert.equal(snapshot.historyRevision,20);
 assert.deepEqual(snapshot.liveScope.commands,['order']);assert.deepEqual(snapshot.liveScope.closedDates,[]);assert.equal(snapshot.liveScope.todayReport,null);
 assert.equal(snapshot.state.floorMonthSales,undefined);assert.equal(snapshot.state.tickets.find(row=>row.id===ticket.id).customer,'');
 for(const command of [{type:'settle',ticketId:ticket.id},{type:'close'},{...order,ticketId:'wrong'}, {...order,items:[{menuId:menu.id,quantity:1}]},{...order,items:[{...order.items[0],taxRateOverride:10}]}])
   assert.throws(()=>restarted.client.submit(command),{code:'offline-command'});
 const saved=await restarted.client.submit(order);assert.equal(saved.queued,true);assert.equal(restarted.calls.length,0);
 const second=await restarted.client.submit(order);assert.equal(second.queued,true);assert.equal(restarted.client.snapshot.pending,2);
 restarted.setOnline(true);time+=60000;await restarted.client.retrySync();
 assert.equal(restarted.client.snapshot.coldOffline,false);assert.equal(restarted.client.snapshot.pending,1);
 await restarted.client.retrySync();
 assert.equal(restarted.client.snapshot.pending,0);assert.equal(restarted.client.snapshot.revision,32);
 assert.equal(bodies.length,2);
 assert.deepEqual(bodies.map(x=>[x.operationId,x.expectedRevision,x.historyRevision,x.liveScope,x.allowConcurrentOrder]),[[saved.operationId,30,20,true,undefined],[second.operationId,31,20,true,undefined]]);
 const firstRead=restarted.calls.findIndex(row=>row.path.endsWith('/state')),firstWrite=restarted.calls.findIndex(row=>row.path.endsWith('/commands'));
 assert.ok(firstRead>=0&&firstRead<firstWrite);
});

test('warm large-store offline order keeps its original cursor and is not rebased after another terminal changes the revision',async t=>{
 const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 const state={...createDemo('live'),closedDays:[],floorMonthSales:42};
 const ticket=state.tickets.find(row=>row.status==='open'),menu=state.menu.find(row=>row.id==='highball');
 const order={type:'order',ticketId:ticket.id,items:[{menuId:menu.id,quantity:1,castIds:[],expectedUnitPrice:menu.price}]};
 const bodies=[];
 const svc=service(t,{offlineCache:testOfflineCache(),offlineAccessAllowed:()=>true,offlineKeyFor:()=>key,
  readState({state,revision}){return Response.json(scopedV3(revision,state));},
  command(body){bodies.push(body);return failure('revision-conflict',409);}});
 svc.setRevision(30,state);await svc.client.start();await svc.client.enterStore('shop');
 svc.setOnline(false);const pending=await svc.client.submit(order);
 svc.setRevision(31,state);svc.setOnline(true);
 await assert.rejects(svc.client.retrySync(),{code:'revision-conflict'});
 assert.equal(svc.client.snapshot.pending,1);assert.equal(svc.client.snapshot.status,'conflict');
 assert.equal(bodies.length,1);assert.equal(bodies[0].operationId,pending.operationId);assert.equal(bodies[0].expectedRevision,30);assert.equal(bodies[0].allowConcurrentOrder,undefined);
 assert.ok(svc.calls.filter(x=>x.path.endsWith('/state')).length>=2);
});

test('customer profile reads are scoped to the exact revision, with malformed and late demoted responses discarded',async t=>{
  const customer={id:'scope-photo-customer',name:'合成プロフィール',bottleKeeps:[]};
  const portrait='data:image/png;base64,'+'AAAA'.repeat(25);
  let mode='normal',started,release;const delayed=new Promise(resolve=>{started=resolve;});
  const {client,setRevision,setRole,calls}=service(t,{
    readState({revision,role,state}){const value=scopedV3(revision,state);value.role=role;if(role==='staff'){value.liveScope.commands=['order'];value.liveScope.closedDates=[];value.liveScope.openingCashHints=[];}return Response.json(value);},
    customerProfile({query,revision,role}){
      assert.equal(query.get('customer'),customer.id);assert.equal(query.get('revision'),String(revision));
      const result={revision,role,customer:{...customer,photo:portrait}};
      if(mode==='wrong')return Response.json({...result,customer:{...result.customer,id:'another-store-customer'}});
      if(mode==='late')return new Promise(resolve=>{release=()=>resolve(Response.json(result));started();});
      return Response.json(result);
    },
  });
  const initial={...createDemo('closed'),closedDays:[],floorMonthSales:null,customers:[customer]};
  setRevision(50,initial);await client.start();await client.enterStore('shop');
  const profile=await client.readScopedCustomerProfile(customer.id,50);assert.equal(profile.photo,portrait);assert.equal(client.snapshot.state.customers[0].photo,undefined);
  const count=()=>calls.filter(row=>row.path.endsWith('/customer-profile')).length;
  await assert.rejects(client.readScopedCustomerProfile(customer.id,49),{code:'revision-conflict'});assert.equal(count(),1);
  mode='wrong';await assert.rejects(client.readScopedCustomerProfile(customer.id,50),{code:'invalid-response'});assert.equal(count(),2);
  mode='late';const pending=client.readScopedCustomerProfile(customer.id,50);await delayed;setRole('staff');setRevision(51,{...initial,customers:[{id:customer.id,name:customer.name,restricted:true}]});await client.retrySync();release();
  await assert.rejects(pending,{code:'forbidden'});assert.equal(client.snapshot.store.role,'staff');
  await assert.rejects(client.readScopedCustomerProfile(customer.id,51),{code:'forbidden'});assert.equal(count(),3);
});

test('connectivity returning during durable scoped enqueue never enables online concurrent rebasing',async t=>{
 const key=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
 const state={...createDemo('live'),closedDays:[],floorMonthSales:42};
 const ticket=state.tickets.find(row=>row.status==='open'),menu=state.menu.find(row=>row.id==='highball');
 const order={type:'order',ticketId:ticket.id,items:[{menuId:menu.id,quantity:1,castIds:[],expectedUnitPrice:menu.price}]};
 const stored=testQueue(),bodies=[];let reconnect;
 const queue={async update(key,change){
   const result=await stored.update(key,change);
   if(change&&reconnect){const complete=reconnect;reconnect=undefined;complete();}
   return result;
 }};
 const svc=service(t,{queue,offlineCache:testOfflineCache(),offlineAccessAllowed:()=>true,offlineKeyFor:()=>key,
   readState({state,revision}){return Response.json(scopedV3(revision,state));},
   command(body){bodies.push(body);return failure('revision-conflict',409);}});
 svc.setRevision(30,state);await svc.client.start();await svc.client.enterStore('shop');svc.setOnline(false);
 reconnect=()=>{svc.setRevision(31,state);svc.setOnline(true);};
 await assert.rejects(svc.client.submit(order),{code:'revision-conflict'});
 assert.equal(svc.client.snapshot.pending,1);assert.equal(bodies.length,1);assert.equal(bodies[0].expectedRevision,30);
 assert.equal(bodies[0].liveScope,true);assert.equal(bodies[0].allowConcurrentOrder,undefined);
});

test('V20 an oversized selected receipt never poisons subsequent floor synchronization',async t=>{
 const initial=createDemo('live'),target=initial.tickets.find(row=>row.status==='open');
 const state={...initial,closedDays:[]};
 const {client,setRevision,calls}=service(t,{readState({revision,query}){
  if(query.has('focusTicket'))return failure('native-ticket-workspace-size',413);
  return Response.json(scopedV3(revision,state));
 }});
 setRevision(35,state);await client.start();await client.enterStore('shop');
 await assert.rejects(client.focusTicket(target.id),{code:'native-ticket-workspace-size'});
 assert.equal(client.snapshot.status,'synced');
 await client.retrySync();
 const reads=calls.filter(c=>c.path.endsWith('/state'));
 assert.equal(reads.filter(c=>c.query.has('focusTicket')).length,1);
 assert.equal(reads.at(-1).query.has('focusTicket'),false);
 assert.equal(client.snapshot.revision,35);
});
