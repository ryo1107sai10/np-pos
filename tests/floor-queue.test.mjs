import assert from 'node:assert/strict';
import test from 'node:test';
import { apply,createDemo,getLayoutTables,getLayoutAreas,quote,summary } from '../docs/engine.mjs';
import { getFloorBooking,bookingForTable,isValidFloorBookingsSnapshot } from '../docs/floor-queue.mjs';
import { renderFloorQueue } from '../docs/floor-queue-ui.mjs';
import { activeCastAssignments } from '../docs/cast-rotation.mjs';
import { renderCastRotationHistory } from '../docs/cast-rotation-ui.mjs';
import { verifyCommand,validateSnapshot,projectState } from '../server/policy.mjs';
import { writeDemoBackup,readDemoBackup } from '../docs/demo-backup.mjs';

const now=Date.parse('2026-11-30T20:00:00+09:00');
const m=60_000;
const admin={id:'owner',label:'管理者',role:'admin'};
const staff={id:'staff',label:'ホール担当',role:'staff'};
const manager={id:'manager',label:'マネージャー',role:'manager'};
const open=()=>apply(createDemo('closed',now),{type:'open',openingCash:10000},now,admin);
const reserve=(overrides={})=>({type:'saveFloorBooking',kind:'reservation',alias:'予約テスト',guests:2,visitType:'standard',note:'',tableIds:['a1'],startAt:now+30*m,endAt:now+90*m,...overrides});
const walk=(overrides={})=>({type:'saveFloorBooking',kind:'walkIn',alias:'待機テスト',guests:2,visitType:'vip',note:'',tableIds:[],...overrides});
const seat=(id,tables=['a1'])=>({type:'seat',tableIds:tables,guests:2,setId:'set60',...(id&&{floorBookingId:id})});

function readTickets(state) { return [...state.tickets,...state.closedDays.flatMap(day=>day.ticketSnapshots??[]),...(state.cancelledSettlements??[]).map(row=>row.receipt)]; }

test('reservation is charge-free until conversion; conflicts, capacity and duplicate conversion are atomic',()=>{
  let state=apply(open(),reserve(),now,staff);
  const booking=state.floorBookings[0];
  assert.equal(summary(state).sales,0);
  assert.equal(state.tickets.length,0);
  assert.equal(state.auditLog[0].actor.id,staff.id);
  assert.equal(bookingForTable(state,'a1',now).id,booking.id);
  assert.throws(()=>apply(state,reserve({alias:'重複予約'}),now,staff),/重なる予約/);
  assert.throws(()=>apply(state,reserve({tableIds:['a3'],guests:3}),now,staff),/定員/);
  assert.throws(()=>apply(state,seat(),now,staff),/重なる予約/);
  const change=reserve({bookingId:booking.id,tableIds:['a2']});
  assert.throws(()=>verifyCommand('staff',change,state),{code:'forbidden'});
  assert.throws(()=>apply(state,change,now,staff),/許可/);
  const moved=apply(state,change,now,manager);
  assert.equal(apply(moved,seat(),now,staff).tickets.length,1);
  state=apply(state,{type:'markFloorBookingArrival',bookingId:booking.id},now+30*m,staff);
  assert.equal(getFloorBooking(state,booking.id).status,'waiting');
  assert.throws(()=>apply(state,seat(booking.id,['a1','a2']),now+30*m,staffWithDeniedSeat()),/権限/);
  assert.throws(()=>apply(state,{...seat(booking.id),guests:3},now+30*m,staff),/人数と異なります/);
  state=apply(state,seat(booking.id),now+30*m,staff);
  const ticket=state.tickets[0];
  assert.equal(ticket.floorBookingId,booking.id);
  assert.equal(ticket.customer,'予約テスト');
  assert.equal(getFloorBooking(state,booking.id).ticketId,ticket.id);
  assert.equal(getFloorBooking(state,booking.id).status,'seated');
  assert.equal(state.auditLog[0].after.bookingId,booking.id);
  assert.throws(()=>apply(state,seat(booking.id,['a2']),now+31*m,staff),/未案内/);
  assert.ok(isValidFloorBookingsSnapshot(state,readTickets(state)));
  assert.equal(quote(state,ticket.id).subtotal,10000);
  const archived=apply(apply(apply(state,{type:'settle',ticketId:ticket.id,payments:[{method:'cash',amount:quote(state,ticket.id).remaining}]},now+91*m,staff),{type:'depart',ticketId:ticket.id},now+92*m,staff),{type:'close',actualCash:10000+quote(state,ticket.id).total},now+93*m,admin);
  const next=apply(archived,{type:'open',date:'2026-12-01',openingCash:10000},now+24*60*m,admin);
  assert.equal(next.tickets.length,0);
  assert.equal(validateSnapshot(next).floorBookings[0].ticketId,ticket.id);
});

function staffWithDeniedSeat() { return {...staff,role:'cast'}; }

test('waitlist FIFO and closing end waiting rows, future reservations remain intact',()=>{
  let state=open();
  state=apply(state,walk({alias:'第一待機'}),now,staff);
  state=apply(state,walk({alias:'第二待機'}),now+2*m,staff);
  state=apply(state,reserve({alias:'明日の予約',startAt:now+24*60*m,endAt:now+25*60*m}),now+3*m,staff);
  const first=state.floorBookings[0],second=state.floorBookings[1];
  const html=renderFloorQueue(state,state.day.date,{escape:String,tableName:String,button:(label)=>`<button>${label}</button>`},now+4*m);
  assert.ok(html.indexOf('第一待機')<html.indexOf('第二待機'));
  state=apply(state,{type:'closeFloorBooking',bookingId:first.id,status:'left',reason:'待機キャンセル'},now+4*m,manager);
  state=apply(state,{type:'close',actualCash:10000},now+5*m,admin);
  assert.equal(getFloorBooking(state,second.id).status,'left');
  assert.match(getFloorBooking(state,second.id).closedReason,/閉店/);
  assert.deepEqual(state.auditLog[0].after.endedWaitingIds,[second.id]);
  assert.equal(state.floorBookings[2].status,'reserved');
  assert.throws(()=>apply(state,walk(),now+6*m,staff),/営業日/);
  assert.equal(validateSnapshot(state).floorBookings.length,3);
});

test('day cutoff, touching reservation intervals, edits/cancel and reservation-protected layout',()=>{
  const nextMorning=Date.parse('2026-12-01T02:00:00+09:00');
  let state=apply(open(),reserve({startAt:nextMorning,endAt:nextMorning+60*m}),now,admin);
  assert.equal(state.floorBookings[0].date,'2026-11-30');
  state=apply(state,reserve({alias:'次予約',startAt:nextMorning+60*m,endAt:nextMorning+120*m}),now,admin);
  const booking=state.floorBookings[0];
  const layout={type:'saveLayout',areas:getLayoutAreas(state),tables:getLayoutTables(state).filter(t=>t.id!=='a1')};
  assert.throws(()=>apply(state,layout,now,admin),/指定卓/);
  assert.throws(()=>apply(state,{type:'closeFloorBooking',bookingId:booking.id,status:'noShow',reason:'確認'},now,admin),/終了時刻/);
  const cancel={type:'closeFloorBooking',bookingId:booking.id,status:'cancelled',reason:'顧客都合'};
  assert.throws(()=>verifyCommand('staff',cancel,state),{code:'forbidden'});
  assert.throws(()=>apply(state,cancel,now,staff),/許可/);
  state=apply(state,cancel,now,manager);
  state=apply(state,reserve({alias:'振替',startAt:nextMorning,endAt:nextMorning+60*m}),now,staff);
  assert.equal(state.floorBookings.length,3);
  const invalid=structuredClone(state); invalid.floorBookings[0].status='reserved'; delete invalid.floorBookings[0].closedReason; delete invalid.floorBookings[0].closedAt;
  assert.throws(()=>validateSnapshot(invalid),/予約・待機/);
});

test('booking commands are floor/seat scoped, snapshots validate links and demo backups preserve data',async()=>{
  let state=open();
  state.rolePolicy={staff:{label:'スタッフ',disabled:['floor']}};
  assert.throws(()=>verifyCommand('staff',reserve(),state),{code:'forbidden'});
  assert.throws(()=>apply(state,reserve(),now,staff),/許可/);
  assert.throws(()=>verifyCommand('cast',reserve(),state),{code:'forbidden'});
  verifyCommand('manager',reserve(),state);
  state=apply(state,reserve(),now,admin);
  assert.equal(projectState(state,'staff','staff').floorBookings,undefined);
  assert.equal(projectState(state,'manager','manager').floorBookings.length,1);
  state=apply(state,seat(state.floorBookings[0].id),now+30*m,admin);
  const invalid=structuredClone(state); invalid.floorBookings[0].ticketId='other';
  assert.throws(()=>validateSnapshot(invalid),/予約・待機/);
  assert.deepEqual((await readDemoBackup(await writeDemoBackup(state,now))).snapshot.floorBookings,state.floorBookings);
});

test('existing cast rotation preserves help classification and exact started/ended history',()=>{
  let state=apply(open(),seat(undefined),now,staff);
  const ticketId=state.tickets[0].id;
  state=apply(state,{type:'changeCastRotation',ticketId,mode:'enqueue',castId:'cast1',assignmentKind:'help'},now,staff);
  const row=state.tickets[0].castRotation[0];
  state=apply(state,{type:'changeCastRotation',ticketId,mode:'start',assignmentId:row.id},now+5*m,staff);
  assert.equal(activeCastAssignments(state).get('cast1').entry.assignmentKind,'help');
  state=apply(state,{type:'changeCastRotation',ticketId,mode:'finish',assignmentId:row.id},now+18*m,staff);
  assert.equal(state.tickets[0].castRotation[0].endedAt-state.tickets[0].castRotation[0].startedAt,13*m);
  assert.match(renderCastRotationHistory(state.tickets[0],{escape:String}),/ヘルプ/);
  assert.equal(validateSnapshot(state).tickets[0].castRotation[0].assignmentKind,'help');
  assert.equal(summary(state).pendingCommission.length,0);
});
