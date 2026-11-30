import test from 'node:test';import assert from 'node:assert/strict';
import {createDemo,apply,quote,summary} from '../docs/engine.mjs';
import {canRecordPrintResult,isValidPrintDocument,printDeliveryStatus} from '../docs/print-domain.mjs';
import {visiblePrintHistory} from '../docs/print-history-ui.mjs';
import {projectState,validateSnapshot,verifyCommand} from '../server/policy.mjs';
import {writeDemoBackup,readDemoBackup} from '../docs/demo-backup.mjs';
const date='2026-11-30',now=Date.parse(date+'T22:00:00+09:00');
const admin={id:'admin',label:'管理者',role:'admin'},staff={id:'staff',label:'スタッフ',role:'staff'},other={id:'other',label:'別スタッフ',role:'staff'},manager={id:'manager',label:'マネージャー',role:'manager'};
const run=(s,cmd,actor=admin,at=now)=>apply(s,cmd,at,actor);
function fixture(){let s=run(createDemo('closed',now),{type:'open',date,openingCash:20000});s=run(s,{type:'seat',tableIds:['a1'],guests:2,setId:'set60'});const ticketId=s.tickets[0].id;return run(s,{type:'settle',ticketId,payments:[{method:'cash',amount:quote(s,ticketId).remaining}]});}
const issue=(s,actor=staff,extra={})=>run(s,{type:'issuePrintDocument',ticketId:s.tickets[0].id,date,kind:'receipt',transport:'browser',paperWidth:58,...extra},actor);
const result=(s,id,status,actor=staff,at=now+1,reason='用紙を確認')=>run(s,{type:'recordPrintResult',documentId:id,date,status,reason},actor,at);

test('each issued document starts with unknown output, preserves results and reissues independently; only owner or managers can record',async()=>{
 const base=fixture(),before=summary(base);let s=issue(base),first=s.printDocuments[0];assert.equal(printDeliveryStatus(first),'pending');assert.deepEqual(first.delivery,{mode:'browser',width:58,events:[]});assert.deepEqual(summary(s),before);
 assert.throws(()=>issue(base,staff,{paperWidth:57}),/用紙幅/);assert.throws(()=>result(s,first.id,'confirmed',other),/権限/);assert.throws(()=>result(s,first.id,'confirmed',staff,now-1),/時刻/);
 s=result(s,first.id,'unknown',staff,now+1,'印刷画面を閉じた');assert.equal(printDeliveryStatus(s.printDocuments[0]),'unknown');assert.throws(()=>result(s,first.id,'unknown',staff),/すでに/);
 s=result(s,first.id,'confirmed',staff,now+2,'実際の紙を受け取った');assert.equal(printDeliveryStatus(s.printDocuments[0]),'confirmed');assert.throws(()=>result(s,first.id,'failed',staff,now+3),/権限/);
 s=result(s,first.id,'failed',manager,now+3,'管理者再確認');assert.deepEqual(s.printDocuments[0].delivery.events.map(e=>e.status),['unknown','confirmed','failed']);assert.equal(s.auditLog[0].action,'recordPrintResult');assert.deepEqual(summary(s),before);
 s=issue(s,staff,{transport:'epson-lan',paperWidth:80});assert.equal(s.printDocuments.length,2);assert.equal(s.printDocuments[1].number,2);assert.equal(printDeliveryStatus(s.printDocuments[1]),'pending');assert.equal(s.printDocuments[1].delivery.width,80);assert.deepEqual(summary(s),before);
 const projected=projectState(s,'staff',staff.id);assert.equal(projected.printDocuments[0].delivery.events.at(-1).status,'failed');assert.equal(projected.printDocuments[0].delivery.events.at(-1).reason,undefined);assert.equal(projectState(s,'staff',other.id).printDocuments[0].actor,undefined);
 assert.equal(canRecordPrintResult(projected.printDocuments[0],staff,date),false);assert.equal(visiblePrintHistory(s,{date,status:'pending'},admin,true).total,1);
 const migrated=validateSnapshot(s);assert.equal(migrated.printDocuments[0].delivery.events.length,3);assert.ok(migrated.printDocuments.every(isValidPrintDocument));
 const restored=await readDemoBackup(await writeDemoBackup(s,now+4));assert.deepEqual(restored.snapshot.printDocuments,s.printDocuments);
 const broken=structuredClone(s);broken.printDocuments[0].delivery.events[1].at=now-1;assert.throws(()=>validateSnapshot(broken));await assert.rejects(writeDemoBackup(broken,now+4));
});
test('legacy issuance and staff past-day restrictions are preserved; custom printing group controls result command',()=>{
 let s=fixture();s=run(s,{type:'issuePrintDocument',ticketId:s.tickets[0].id,date,kind:'receipt'},staff);assert.equal(printDeliveryStatus(s.printDocuments[0]),'legacy');assert.throws(()=>result(s,s.printDocuments[0].id,'confirmed'),/権限/);
 s=issue(s);const cmd={type:'recordPrintResult',documentId:s.printDocuments[1].id,date,status:'confirmed',reason:'紙を確認'};assert.doesNotThrow(()=>verifyCommand('staff',cmd,s));assert.throws(()=>verifyCommand('staff',{...cmd,status:'pending'},s));assert.throws(()=>verifyCommand('staff',{...cmd,date:'2026-11-29'},s));
 s.rolePolicy={staff:{disabled:['printing']}};assert.throws(()=>verifyCommand('staff',cmd,s));
});
