import test from 'node:test';import assert from 'node:assert/strict';
import {apply,createDemo,quote,summary,yen} from '../docs/engine.mjs';
import {closeFinancialValues,validCloseEvidence} from '../docs/close-evidence.mjs';
import {renderCloseEvidence} from '../docs/close-evidence-ui.mjs';
import {validateSnapshot,projectState} from '../server/policy.mjs';
import {writeDemoBackup,readDemoBackup} from '../docs/demo-backup.mjs';
const date='2026-11-30',nextDate='2026-12-01',at=Date.parse(date+'T21:00:00+09:00'),actor={id:'actor',label:'検証管理者',role:'admin'};
function fixture(){let s=apply(createDemo('closed',at),{type:'open',date,openingCash:20000},at,actor);const run=(command,offset=1)=>{s=apply(s,command,at+offset,actor);};run({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});const ticketId=s.tickets[0].id;run({type:'order',ticketId,items:[{menuId:'castDrink',quantity:1,castIds:['cast1']}]},2);const amount=quote(s,ticketId).remaining;run({type:'settle',ticketId,payments:[{method:'cash',amount}]},3);run({type:'depart',ticketId},4);run({type:'close',actualCash:summary(s).expectedCash},5);return {s,ticketId,amount};}
const escape=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
test('original close remains immutable across register correction, tender correction and subsequent-day refund; precise replay, backup and role boundaries',async()=>{
 let {s,ticketId,amount}=fixture();const first=structuredClone(s.closedDays[0].closeEvidence),expected=s.closedDays[0].expectedCash;
 assert.deepEqual(first.original,closeFinancialValues(s.closedDays[0]));assert.deepEqual(first.closedBy,actor);assert.equal(first.adjustments.length,0);
 s=apply(s,{type:'correctRegisterCount',date,actualCash:expected-100,reason:'現金再確認'},at+6,actor);
 s=apply(s,{type:'correctSettledTicketPayments',ticketId,payments:[{method:'card',amount}],reason:'決済内訳訂正'},at+7,actor);
 const corrected=s.closedDays[0].expectedCash;s=apply(s,{type:'open',date:nextDate,openingCash:20000},at+86400000,actor);
 s=apply(s,{type:'cancelSettlement',ticketId,mode:'actualRefund',reason:'翌日実返金確認'},at+86400001,actor);
 const day=s.closedDays[0],e=day.closeEvidence;assert.deepEqual(e.original,first.original);assert.deepEqual(e.closedBy,first.closedBy);assert.equal(e.adjustments.length,3);assert.equal(e.adjustments[2].businessDate,nextDate);assert.equal(e.adjustments[2].action,'cancelSettlement');assert.equal(day.sales,0);assert.equal(day.expectedCash,corrected);
 assert.ok(e.adjustments[1].changes.some(row=>row.field==='payments'&&row.before.cash===amount&&row.after.card===amount));assert.ok(e.adjustments[2].changes.some(row=>row.field==='commission'));assert.equal(e.adjustments[2].auditId,s.auditLog[0].id);
 assert.ok(validCloseEvidence(day));assert.ok(validateSnapshot(s));assert.equal(validateSnapshot(s).closedDays[0].closeEvidence.closedBy.id,'imported-browser');
 const restored=(await readDemoBackup(await writeDemoBackup(s))).snapshot;assert.deepEqual(restored.closedDays[0].closeEvidence,e);
 assert.equal(projectState(s,'manager','manager').closedDays[0].closeEvidence,undefined);assert.deepEqual(projectState(s,'admin','actor').closedDays[0].closeEvidence,e);
 const html=renderCloseEvidence(day,s,{escape,yen});assert.match(html,/閉店確定時の記録/);assert.match(html,/現金再確認/);assert.match(html,/締め後の訂正履歴（3件）/);assert.match(html,/翌日実返金確認/);assert.doesNotMatch(html,/売掛/);
 for(const mutate of [copy=>copy.closedDays[0].closeEvidence.original.sales++,copy=>copy.closedDays[0].closeEvidence.adjustments[0].changes[0].before++,copy=>copy.closedDays[0].sales++,copy=>{copy.closedDays[0].closeEvidence.adjustments[1].businessDate='2026-02-30';},copy=>{copy.closedDays[0].closeEvidence.adjustments[1].at=copy.closedDays[0].closeEvidence.adjustments[0].at-1;}]){const bad=structuredClone(s);mutate(bad);assert.equal(validCloseEvidence(bad.closedDays[0]),false);assert.throws(()=>validateSnapshot(bad));await assert.rejects(writeDemoBackup(bad));}
});
test('legacy closing evidence is explicitly unavailable and never fabricated by later register correction',()=>{
 let {s}=fixture();delete s.closedDays[0].closeEvidence;const expected=s.closedDays[0].expectedCash;
 s=apply(s,{type:'correctRegisterCount',date,actualCash:expected-1,reason:'旧日報訂正'},at+6,actor);assert.equal(s.closedDays[0].closeEvidence,undefined);assert.ok(validateSnapshot(s));
 assert.match(renderCloseEvidence(s.closedDays[0],s,{escape,yen}),/当初の締め証跡がありません/);
});
