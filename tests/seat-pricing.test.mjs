import {test} from 'node:test';
import assert from 'node:assert/strict';
import {apply,createDemo,quote,exportStoreConfiguration,parseStoreConfiguration,getLayoutTables,summary} from '../docs/engine.mjs';
import {getStoreSettings} from '../docs/store-settings.mjs';
import {nextFreeTimeEnd,requiredSeatSet,seatQuote,validSeatPricingLine} from '../docs/seat-pricing.mjs';
import {initialSetForSeat} from '../docs/set-schedule.mjs';
import {readSeatPricing,renderInitialSetSchedule} from '../docs/set-schedule-ui.mjs';
import {writeDemoBackup,readDemoBackup} from '../docs/demo-backup.mjs';
import {createOfflineWorkspace} from '../docs/offline-snapshot.mjs';
import {validateSnapshot,verifyCommand} from '../server/policy.mjs';

const now=Date.parse('2026-11-30T22:30:00+09:00');
const cutoff=Date.parse('2026-12-01T02:00:00+09:00');
const minute=60_000;
const pricing={areaRules:[{area:'VIP',setId:'vip60'}],freeTimeRules:[{setId:'set90',end:'02:00'}]};
const settingsCommand={type:'saveInitialSetSchedule',rules:[{start:'20:00',end:'23:00',setId:'set60'}],seatPricing:pricing};
const fresh=()=>apply(createDemo('closed',now),{type:'open',openingCash:20000},now);
const config=()=>apply(fresh(),settingsCommand,now);
const manager={id:'manager',label:'店長',role:'manager'};
const staff={id:'staff',label:'スタッフ',role:'staff'};
function seat(s,tableIds,setId,guests=2,at=now,extra={}){
  return apply(s,{type:'seat',tableIds,guests,setId,...extra},at,staff);
}

test('mandatory area price takes precedence over time suggestions and rejects incompatible linked tables',()=>{
  const state=config();
  assert.equal(requiredSeatSet(state,['v1','v2']),'vip60');
  assert.deepEqual(initialSetForSeat(state,'v1',now),{id:'vip60',suggested:false,required:true});
  assert.equal(requiredSeatSet(state,['a1','b1']),null);
  assert.throws(()=>seat(state,['v1'],'set60'),/指定された初回セット/);
  assert.throws(()=>seat(state,['a1','v1'],'vip60'),/料金設定が異なる/);
  const admitted=seat(state,['v1','v2'],'vip60',6);
  const ticket=admitted.tickets[0],line=ticket.lines[0];
  assert.deepEqual(line.seatPricing,{areas:['VIP'],unitPrice:9000,arrivedAt:now,initialEndsAt:now+60*minute,requiredSetId:'vip60',duration:60});
  assert.equal(quote(admitted,ticket.id).subtotal,54000);
  assert.equal(line.stockUses.length,0);
  assert.equal(admitted.auditLog[0].after.lines[0].seatPricing.requiredSetId,'vip60');
  assert.equal(validSeatPricingLine(line),true);
  assert.equal(state.tickets.length,0);
});

test('VIP admission charge remains frozen through catalog edits, area changes and table moves',()=>{
  let state=seat(config(),['v1'],'vip60');
  const ticket=state.tickets[0],before=quote(state,ticket.id).total;
  const catalog=getStoreSettings(state);
  catalog.menu.find(row=>row.id==='vip60').price=11000;
  state=apply(state,{type:'saveStoreSettings',settings:catalog},now+minute);
  state=apply(state,{type:'move',ticketId:ticket.id,tableIds:['a1']},now+2*minute);
  assert.equal(quote(state,ticket.id).total,before);
  assert.equal(state.tickets[0].lines[0].seatPricing.areas[0],'VIP');
  const corrected=state.tickets[0].lines[0];
  assert.throws(()=>apply(state,{type:'editTicketLine',ticketId:ticket.id,lineId:corrected.id,quantity:2,price:1,reason:'価格訂正'},now+3*minute,manager),/セット単価は変更できません/);
  state=seat(state,['v1'],'vip60',2,now+4*minute);
  assert.equal(state.tickets.at(-1).lines[0].price,11000);
  assert.equal(state.tickets[0].lines[0].price,9000);
});

test('fixed price free time ends at next Tokyo cutoff, then existing extension applies, with no premature surcharge',()=>{
  assert.equal(nextFreeTimeEnd(now,'02:00'),cutoff);
  assert.equal(nextFreeTimeEnd(cutoff,'02:00'),cutoff+24*60*minute);
  let state=apply(config(),{type:'saveAutoExtensionSettings',enabled:true,menuId:'extend30'},now-5*minute);
  state=seat(state,['a1'],'set90');
  const ticket=state.tickets[0];
  assert.equal(ticket.endsAt,cutoff);
  assert.equal(ticket.lines[0].seatPricing.freeTimeEnd,'02:00');
  assert.equal(quote(state,ticket.id).subtotal,14000);
  state=apply(state,{...settingsCommand,seatPricing:{...pricing,freeTimeRules:[{setId:'set90',end:'03:00'}]}},now+minute);
  assert.equal(state.tickets[0].endsAt,cutoff);
  state=apply(state,{type:'syncAutoExtensions'},cutoff-1,staff);
  assert.equal(state.tickets[0].lines.length,1);
  state=apply(state,{type:'syncAutoExtensions'},cutoff,staff);
  assert.equal(state.tickets[0].endsAt,cutoff+30*minute);
  assert.equal(state.tickets[0].lines.length,2);
  assert.equal(quote(state,ticket.id).subtotal,19000);
  state=apply(state,{type:'settle',ticketId:ticket.id,payments:[{method:'cash',amount:quote(state,ticket.id).remaining}]},cutoff+minute,staff);
  state=apply(state,{type:'depart',ticketId:ticket.id},cutoff+2*minute,staff);
  state=apply(state,{type:'close',actualCash:summary(state).expectedCash},cutoff+3*minute);
  assert.equal(validateSnapshot(state).closedDays[0].ticketSnapshots[0].lines[0].seatPricing.freeTimeEnd,'02:00');
});

test('quoted price and cutoff protect against a stale seat preview including crossing the cutoff',()=>{
  const state=config();
  const plan=state.menu.find(row=>row.id==='set90');
  const expectedSeatPricing=seatQuote(state,['a1'],plan,cutoff-1);
  assert.throws(()=>seat(state,['a1'],'set90',2,cutoff,{expectedSeatPricing}),/料金・フリータイム終了時刻が変わりました/);
  assert.throws(()=>seat(state,['a1'],'set90',2,now,{expectedSeatPricing:{...seatQuote(state,['a1'],plan,now),unitPrice:1}}),/料金・フリータイム終了時刻が変わりました/);
  const admitted=seat(state,['a1'],'set90',2,now,{expectedSeatPricing:seatQuote(state,['a1'],plan,now)});
  assert.equal(admitted.tickets[0].endsAt,cutoff);
});

test('admin-only validation and referential integrity survive imports and catalog/layout edits',()=>{
  const base=fresh();
  assert.throws(()=>apply(base,settingsCommand,now,manager),/権限/);
  assert.throws(()=>verifyCommand('manager',settingsCommand,base),/権限/);
  for(const invalid of [
    {...pricing,areaRules:[...pricing.areaRules,...pricing.areaRules]},
    {...pricing,areaRules:[{area:'unknown',setId:'vip60'}]},
    {...pricing,freeTimeRules:[{setId:'set90',end:'24:00'}]},
    {...pricing,freeTimeRules:[{setId:'extend30',end:'02:00'}]},
  ])assert.throws(()=>apply(base,{...settingsCommand,seatPricing:invalid},now));
  const state=config();
  const file=JSON.stringify(exportStoreConfiguration(state));
  const imported=apply(base,{type:'importStoreConfiguration',configuration:parseStoreConfiguration(file)},now);
  assert.deepEqual(imported.seatPricing,state.seatPricing);
  const older=JSON.stringify(exportStoreConfiguration(base));
  assert.deepEqual(apply(imported,{type:'importStoreConfiguration',configuration:parseStoreConfiguration(older)},now).seatPricing,state.seatPricing);
  const reset=apply(imported,{...settingsCommand,seatPricing:{areaRules:[],freeTimeRules:[]}},now);
  assert.equal(requiredSeatSet(reset,['v1']),null);
  const settings=getStoreSettings(state);
  settings.menu.find(row=>row.id==='vip60').enabled=false;
  assert.throws(()=>apply(state,{type:'saveStoreSettings',settings},now),/初回セット/);
  const tables=getLayoutTables(state).map(row=>row.area==='VIP'?{...row,area:'特別席'}:row);
  assert.throws(()=>apply(state,{type:'saveLayout',areas:['フロアA','フロアB','特別席'],tables},now),/エリアと利用できる初回セット/);
  assert.equal(state.seatPricing.areaRules[0].area,'VIP');
});

test('demo backup retains initial rule snapshots and rejects a changed frozen price; offline floor gets pricing',async()=>{
  const state=seat(config(),['v1'],'vip60');
  const text=await writeDemoBackup(state,now);
  const restored=await readDemoBackup(text);
  assert.deepEqual(restored.snapshot.seatPricing,state.seatPricing);
  assert.deepEqual(restored.snapshot.tickets[0].lines[0].seatPricing,state.tickets[0].lines[0].seatPricing);
  const invalid=structuredClone(state);invalid.tickets[0].lines[0].seatPricing.unitPrice=1;
  assert.throws(()=>validateSnapshot(invalid));
  await assert.rejects(writeDemoBackup(invalid,now),/読み取れません/);
  const cache=createOfflineWorkspace({uid:'user',store:{id:'shop',name:'店',role:'staff'},state,revision:1,savedAt:now});
  assert.deepEqual(cache.state.seatPricing,state.seatPricing);
  assert.deepEqual(cache.state.tickets[0].lines[0].seatPricing,state.tickets[0].lines[0].seatPricing);
});

test('admin setup renders and reads area and fixed-end selections without touching unconfigured plans',()=>{
  const state=config();
  const html=renderInitialSetSchedule(state,{escape:String,yen:String});
  assert.match(html,/エリア別の必須セット・VIP料金/);
  assert.match(html,/フリータイム終了時刻/);
  const data=new FormData();
  data.append('pricingArea','VIP');data.append('pricingAreaSet','vip60');
  data.append('pricingArea','フロアA');data.append('pricingAreaSet','');
  data.append('freeTimeSet','set90');data.append('freeTimeEnd','02:00');
  data.append('freeTimeSet','set60');data.append('freeTimeEnd','');
  assert.deepEqual(readSeatPricing(data),pricing);
});
