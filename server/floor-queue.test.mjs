import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { applyCommand,createStore,inviteMember,listStores,listAudit,readState } from './database.mjs';
import { databaseAdapter } from './restore-drill.mjs';

const owner={uid:'floor-owner',email:'floor-owner@example.test'};
const staff={uid:'floor-staff',email:'floor-staff@example.test'};
const cast={uid:'floor-cast',email:'floor-cast@example.test'};
const command=(db,actor,store,expectedRevision,operationId,action)=>applyCommand(db,actor,store,{expectedRevision,operationId:'floor-queue-'+operationId,command:action});

test('cloud permits floor staff, retains audit identity, and accepts only one conversion from competing devices',async(t)=>{
  const sqlite=new DatabaseSync(':memory:'); t.after(()=>sqlite.close());
  sqlite.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
  const db=databaseAdapter(sqlite);
  const store=(await createStore(db,owner,'予約クラウド試験')).store.id;
  await inviteMember(db,owner,store,staff.email,'staff'); await listStores(db,staff);
  await inviteMember(db,owner,store,cast.email,'cast'); await listStores(db,cast);
  let snapshot=await command(db,owner,store,0,'floor-test-open',{type:'open',openingCash:0});
  const register={type:'saveFloorBooking',kind:'walkIn',alias:'架空のご案内',guests:2,visitType:'standard',note:'',tableIds:[]};
  await assert.rejects(command(db,cast,store,snapshot.revision,'floor-test-forbidden',register),{code:'forbidden'});
  snapshot=await command(db,staff,store,snapshot.revision,'floor-test-register',register);
  const booking=snapshot.state.floorBookings[0];
  await assert.rejects(command(db,staff,store,snapshot.revision,'floor-test-denied-edit',
    {...register,bookingId:booking.id,alias:'権限のない変更'}),{code:'forbidden'});
  await assert.rejects(command(db,staff,store,snapshot.revision,'floor-test-denied-close',
    {type:'closeFloorBooking',bookingId:booking.id,status:'left',reason:'権限のない変更'}),{code:'forbidden'});
  const first={type:'seat',floorBookingId:booking.id,tableIds:['a1'],guests:2,setId:'set60'};
  const other={...first,tableIds:['a2']};
  const revision=snapshot.revision;
  const [a,b]=await Promise.allSettled([command(db,staff,store,revision,'floor-test-seat-a',first),command(db,staff,store,revision,'floor-test-seat-b',other)]);
  assert.equal([a,b].filter(row=>row.status==='fulfilled').length,1);
  assert.equal([a,b].find(row=>row.status==='rejected').reason.code,'revision-conflict');
  const winning=a.status==='fulfilled'?first:other;
  const winningId=a.status==='fulfilled'?'floor-test-seat-a':'floor-test-seat-b';
  const retry=await command(db,staff,store,revision,winningId,winning);
  snapshot=await readState(db,owner,store,null);
  assert.equal(snapshot.revision,revision+1); assert.equal(retry.revision,snapshot.revision);
  assert.equal(snapshot.state.tickets.length,1);
  const ticket=snapshot.state.tickets[0];
  assert.equal(snapshot.state.floorBookings[0].ticketId,ticket.id);
  assert.equal(ticket.floorBookingId,booking.id);
  await assert.rejects(command(db,staff,store,snapshot.revision,'floor-test-duplicate',other),/未案内/);
  const audit=await listAudit(db,owner,store,{});
  assert.equal(audit.events.filter(event=>event.action==='seat').length,1);
  assert.equal(audit.events.find(event=>event.action==='seat').after.bookingId,booking.id);
  assert.equal(audit.events.find(event=>event.action==='saveFloorBooking').actor.id,staff.uid);
  assert.equal((await readState(db,owner,store,null)).revision,snapshot.revision);
});
