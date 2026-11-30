import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { databaseAdapter } from './restore-drill.mjs';
import { createStore, inviteMember, revokeInvite } from './database.mjs';
import { listSecurityEvents } from './security-events.mjs';
import { mirrorSecurityEvents,readSecuritySealHealth } from './security-seals.mjs';
const owner={uid:'owner',email:'owner@example.test'};
const key='c'.repeat(64);
function fixture(t){
  const primary=new DatabaseSync(':memory:'), external=new DatabaseSync(':memory:');
  t.after(()=>{primary.close();external.close();});
  primary.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
  external.exec(readFileSync(new URL('./backup-vault.sql',import.meta.url),'utf8'));
  return {primary,external,db:databaseAdapter(primary),vault:databaseAdapter(external)};
}

test('security audit sealing retries idempotently and verifies paginated records',async t=>{
  const {primary,external,db,vault}=fixture(t);
  const {store:{id}}=await createStore(db,owner,'Synthetic');
  const {invite}=await inviteMember(db,owner,id,'a@example.test','staff');
  await revokeInvite(db,owner,id,invite.id);
  const options={binding:vault,secret:key};
  assert.equal((await listSecurityEvents(db,owner,'store',id,{},options)).integrity.status,'pending');
  assert.equal((await mirrorSecurityEvents(db,vault,key)).sealed,3);
  assert.equal(primary.prepare('SELECT COUNT(*) n FROM np_security_seal_pending').get().n,0);
  assert.equal(external.prepare('SELECT COUNT(*) n FROM np_security_event_seals').get().n,3);
  let before=null,seen=0;
  do{const page=await listSecurityEvents(db,owner,'store',id,{before,limit:1},options);assert.equal(page.integrity.status,'verified');seen+=page.events.length;before=page.nextBefore;}while(before);
  assert.equal(seen,3);
  // Restore/requeue from a legitimate previous backup does not overwrite a seal.
  primary.prepare('INSERT INTO np_security_seal_pending SELECT id,recorded_at FROM np_security_events').run();
  assert.equal((await mirrorSecurityEvents(db,vault,key)).sealed,3);
  assert.equal(external.prepare('SELECT COUNT(*) n FROM np_security_event_seals').get().n,3);
  await assert.rejects(listSecurityEvents(db,{uid:'other'},'store',id,{},options),{code:'forbidden'});
});

test('operator can identify mismatches in a sealed audit record and missing records',async t=>{
  const {primary,db,vault}=fixture(t);
  const {store:{id}}=await createStore(db,owner,'Synthetic');
  await inviteMember(db,owner,id,'a@example.test','staff');
  await mirrorSecurityEvents(db,vault,key);
  const options={binding:vault,secret:key};
  // Synthetic DB only: exercise integrity verification after data corruption.
  const changed=primary.prepare('SELECT id FROM np_security_events WHERE action=?').get('invite-store-member').id;
  primary.prepare('UPDATE np_security_events SET after_json=? WHERE id=?').run('{"role":"manager"}',changed);
  assert.equal((await listSecurityEvents(db,owner,'store',id,{},options)).integrity.status,'mismatch');
  primary.prepare('DELETE FROM np_security_events WHERE id=?').run(changed);
  assert.equal((await listSecurityEvents(db,owner,'store',id,{},options)).integrity.status,'mismatch');
  primary.prepare('DELETE FROM np_security_events').run();
  const empty=await listSecurityEvents(db,owner,'store',id,{},options);
  assert.equal(empty.events.length,0);assert.equal(empty.integrity.status,'mismatch');
});

test('external seal health exposes delayed delivery without revealing event content',async t=>{
  const {primary,db,vault}=fixture(t);
  await createStore(db,owner,'Synthetic');
  const now=Date.now();primary.prepare('UPDATE np_security_seal_pending SET queued_at=?').run(now-360000);
  const delayed=await readSecuritySealHealth(db,vault,key,{now});
  assert.deepEqual(delayed,{ok:false,status:'seal-overdue',pending:1,oldestAgeSeconds:360});
  await mirrorSecurityEvents(db,vault,key,{now});
  assert.equal((await readSecuritySealHealth(db,vault,key,{now})).status,'healthy');
});
