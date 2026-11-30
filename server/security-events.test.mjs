import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { databaseAdapter } from './restore-drill.mjs';
import { createStore, listStores, inviteMember, changeMember, revokeInvite, restoreGroupStoreMember } from './database.mjs';
import { createStoreGroup, setGroupStore, inviteGroupMember, changeGroupMember, revokeGroupInvite } from './store-groups.mjs';
import { listSecurityEvents, securityBatch } from './security-events.mjs';
import { prepared } from './db-queries.mjs';

const owner={uid:'owner',email:'owner@example.test'}, worker={uid:'staff',email:'staff@example.test'}, outsider={uid:'outside',email:'outside@example.test'};
function fixture(t) {
  const sqlite=new DatabaseSync(':memory:');t.after(()=>sqlite.close());
  sqlite.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
  return {sqlite,db:databaseAdapter(sqlite)};
}

test('store access invitations, acceptance, elevation and revocation have actor and before/after records',async t=>{
  const {db,sqlite}=fixture(t);
  const {store:{id}}=await createStore(db,owner,'Synthetic');
  await inviteMember(db,owner,id,worker.email,'staff');
  await listStores(db,worker);
  await changeMember(db,owner,id,worker.uid,'admin');
  await changeMember(db,owner,id,worker.uid);
  const {invite}=await inviteMember(db,owner,id,outsider.email,'staff');
  await revokeInvite(db,owner,id,invite.id);
  const {events}=await listSecurityEvents(db,owner,'store',id);
  assert.ok(events.some(e=>e.action==='accept-invitation'&&e.actor.id===worker.uid&&e.after?.role==='staff'));
  assert.ok(events.some(e=>e.actor.id===owner.uid&&e.before?.role==='staff'&&e.after?.role==='admin'));
  assert.ok(events.some(e=>e.target==='np_members'&&e.before?.uid===worker.uid&&e.after===null));
  assert.ok(events.some(e=>e.action==='revoke-store-invitation'&&e.before?.id===invite.id));
  assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM np_security_context').get().n,0);
  let before=null,seen=[];
  do {const page=await listSecurityEvents(db,owner,'store',id,{before,limit:2});seen.push(...page.events.map(e=>e.id));before=page.nextBefore;}while(before);
  assert.equal(new Set(seen).size,events.length);
  assert.equal(seen.length,events.length);
  await assert.rejects(listSecurityEvents(db,worker,'store',id),{code:'forbidden'});
  await assert.rejects(listSecurityEvents(db,outsider,'store',id),{code:'forbidden'});
});

test('group access changes and store block/restore retain separate, authorized ledgers',async t=>{
  const {db}=fixture(t);
  const {store:{id}}=await createStore(db,owner,'Synthetic');
  const {group:{id:group}}=await createStoreGroup(db,owner,'Group');
  await setGroupStore(db,owner,group,id,true);
  await inviteGroupMember(db,owner,group,worker.email,'manager');
  await listStores(db,worker);
  await changeMember(db,owner,id,worker.uid);
  await restoreGroupStoreMember(db,owner,id,worker.uid);
  await changeGroupMember(db,owner,group,worker.uid,'staff');
  await changeGroupMember(db,owner,group,worker.uid);
  const {invite}=await inviteGroupMember(db,owner,group,outsider.email,'staff');
  await revokeGroupInvite(db,owner,group,invite.id);
  await setGroupStore(db,owner,group,id,false);
  const {events}=await listSecurityEvents(db,owner,'group',group);
  assert.ok(events.some(e=>e.target==='np_group_members'&&e.before?.role==='manager'&&e.after?.role==='staff'));
  assert.ok(events.some(e=>e.target==='np_group_members'&&e.before?.uid===worker.uid&&e.after===null));
  assert.ok(events.some(e=>e.target==='np_group_stores'&&e.before?.store_id===id&&e.after===null));
  assert.ok(events.some(e=>e.action==='revoke-group-invitation'));
  const storeEvents=(await listSecurityEvents(db,owner,'store',id)).events;
  assert.ok(storeEvents.some(e=>e.target==='np_store_access_blocks'&&e.after?.uid===worker.uid));
  assert.ok(storeEvents.some(e=>e.action==='restore-group-store-access'&&e.after===null));
  await assert.rejects(listSecurityEvents(db,worker,'group',group),{code:'forbidden'});
});

test('failed authorization transaction rolls back audit and context',async t=>{
  const {db,sqlite}=fixture(t);
  const {store:{id}}=await createStore(db,owner,'Synthetic');
  const before=(await listSecurityEvents(db,owner,'store',id)).events;
  await assert.rejects(securityBatch(db,owner,'synthetic-failure',[
    prepared(db,'INSERT INTO np_members(store_id,uid,email,role) VALUES (?,?,?,?)',id,worker.uid,worker.email,'staff'),
    prepared(db,'INSERT INTO np_members(store_id,uid,email,role) VALUES (?,?,?,?)',id,worker.uid,worker.email,'staff'),
  ]));
  assert.deepEqual((await listSecurityEvents(db,owner,'store',id)).events,before);
  assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM np_security_context').get().n,0);
  assert.equal(sqlite.prepare('SELECT COUNT(*) n FROM np_members WHERE uid=?').get(worker.uid).n,0);
});
