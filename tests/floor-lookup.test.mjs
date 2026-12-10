import test from 'node:test';
import assert from 'node:assert/strict';
import {apply,businessDate,createDemo,createFloorLookup,getTicketForTable,quote,tableStatus} from '../docs/engine.mjs';

test('floor lookup matches table status and shared receipts without scanning history per table',()=>{
 const now=Date.parse('2026-12-10T12:00:00Z');let state=createDemo('live',now);
 state=apply(state,{type:'move',ticketId:getTicketForTable(state,'a1').id,tableIds:['a1','a3']},now);
 const actual=state.tickets;state={...state,tickets:[...Array.from({length:10000},(_,i)=>({id:'past-'+i,status:'departed',tableIds:['a1']})),...actual]};
 const lookup=createFloorLookup(state,now);
 for(const t of state.tables){assert.equal(lookup.ticket(t.id),getTicketForTable(state,t.id));assert.equal(lookup.status(t.id),tableStatus(state,t.id,now));}
 const id=lookup.ticket('a1').id;assert.equal(lookup.ticket('a3').id,id);
 assert.deepEqual(lookup.quote(id),quote(state,id));assert.equal(lookup.quote(id),lookup.quote(id));
 assert.equal(createFloorLookup(state,now+120*60000).status('a1'),'overtime');
});

test('floor lookup prices target stubs without attempting to calculate omitted line details',()=>{
 const now=Date.parse('2026-12-10T12:00:00Z'),s=createDemo('closed',now);
 const state=apply(apply(s,{type:'open',date:businessDate(now),openingCash:0},now),{type:'seat',tableIds:['a1'],setId:'set60',guests:1},now);
 const original=state.tickets[0],expected=quote(state,original.id);
 state.tickets=[{...original,npTargetStub:true,npFloorQuote:{total:expected.total,remaining:expected.remaining},lines:[],deposits:[],payments:[]}];
 const lookup=createFloorLookup(state,now);assert.equal(lookup.quote(original.id).total,expected.total);assert.equal(lookup.status('a1'),'active');
});
