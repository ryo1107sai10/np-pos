import test from 'node:test';
import assert from 'node:assert/strict';
import {apply,createDemo,quote,summary} from '../docs/engine.mjs';
import {getAdvancedAnalytics,buildAdvancedAnalyticsCsv} from '../docs/advanced-analytics.mjs';
import {renderAnalytics} from '../docs/analytics.mjs';
const date='2026-11-29',nextDate='2026-11-30';
const base=Date.parse(`${date}T20:00:00+09:00`),minute=60000;
function fixture(){
  let state=createDemo('closed',base);let time=base;
  const run=(command,offset=1)=>{time+=offset*minute;state=apply(state,command,time);};
  run({type:'open',date,openingCash:20000});run({type:'saveCustomer',customer:{name:'合成顧客'}});const customerId=state.customers.at(-1).id;
  function visit(tableIds,customerId, offset=1){
    run({type:'seat',tableIds,guests:1,setId:'set60',...(customerId?{customerId}:{})},offset);const ticketId=state.tickets.at(-1).id;
    const amount=quote(state,ticketId).remaining;run({type:'settle',ticketId,payments:[{method:'cash',amount}]},30);run({type:'depart',ticketId},1);return amount;
  }
  const first=visit(['a1','a2'],customerId);const duplicate=visit(['a3'],customerId);run({type:'close',actualCash:summary(state).expectedCash});
  time=Date.parse(`${nextDate}T22:00:00+09:00`);run({type:'open',date:nextDate,openingCash:20000});const repeat=visit(['a1'],customerId);const unlinked=visit(['a4']);
  return {state,first,duplicate,repeat,unlinked};
}
test('hourly and primary-table sales reconcile without turning linked tables into duplicate revenue',()=>{
  const {state,first,duplicate,repeat,unlinked}=fixture();const data=getAdvancedAnalytics(state,{start:date,end:nextDate},true);
  assert.equal(data.ticketSales,first+duplicate+repeat+unlinked);assert.equal(data.hourly.reduce((n,row)=>n+row.sales,0),data.ticketSales);
  assert.equal(data.tables.reduce((n,row)=>n+row.sales,0),data.ticketSales);assert.equal(data.tables.find(row=>row.id==='a1').sales,first+repeat);
  assert.equal(data.tables.find(row=>row.id==='a2').sales,0);assert.equal(data.tables.find(row=>row.id==='a2').turns,1);assert.equal(data.tables.find(row=>row.id==='a2').occupiedMinutes,31);
  assert.deepEqual(data.firstVisits,{new:1,repeat:1,unlinkedTickets:1});assert.equal(data.complete,true);
  const csv=buildAdvancedAnalyticsCsv(state,{start:date,end:nextDate},true);assert.match(csv,/記録上初回/);assert.doesNotMatch(csv,/合成顧客/);
});
test('unknown time and legacy missing details remain visible and customer aggregates require explicit admin scope',()=>{
  const {state}=fixture();const latest=state.tickets.at(-1);delete latest.settledAt;
  const data=getAdvancedAnalytics(state,{start:date,end:nextDate});assert.equal(data.notTimed.tickets,1);assert.equal(data.firstVisits,null);
  const ui=renderAnalytics('analytics',state,{range:{start:date,end:nextDate},escape:String,icon:()=>'',yen:x=>`¥${x}`});
  assert.match(ui,/時間帯別売上/);assert.doesNotMatch(ui,/記録上の初回来店/);
  state.closedDays[0].ticketSnapshots=[];
  const incomplete=getAdvancedAnalytics(state,{start:date,end:nextDate},true);assert.equal(incomplete.complete,false);assert.ok(incomplete.unclassifiedSales>0);
});
