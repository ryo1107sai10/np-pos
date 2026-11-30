import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {databaseAdapter} from './restore-drill.mjs';
import {applyCommand,createStore,migrateState,readState,listAudit,inviteMember,listStores} from './database.mjs';
import {apply,createDemo,quote,summary} from '../docs/engine.mjs';
const a={uid:'approval-a',email:'a@example.test'},b={uid:'approval-b',email:'b@example.test'},c={uid:'approval-c',email:'c@example.test'},outside={uid:'outside',email:'outside@example.test'};
test('refund approval is scoped, uses distinct authenticated store admins, and executes once over concurrent cloud requests',async t=>{
 const sqlite=new DatabaseSync(':memory:');t.after(()=>sqlite.close());sqlite.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));const db=databaseAdapter(sqlite);
 const {store:{id}}=await createStore(db,a,'二者承認の合成店');await inviteMember(db,a,id,b.email,'admin');await listStores(db,b);await inviteMember(db,a,id,c.email,'manager');await listStores(db,c);
 const now=Date.now();let fixture=apply(createDemo('closed',now),{type:'open',openingCash:20_000},now);fixture=apply(fixture,{type:'seat',tableIds:['a1'],guests:1,setId:'set60'},now);const ticketId=fixture.tickets[0].id;fixture=apply(fixture,{type:'settle',ticketId,payments:[{method:'cash',amount:quote(fixture,ticketId).total}]},now);
 let saved=await migrateState(db,a,id,{operationId:'refund-approval-test-migrate',snapshot:fixture});const send=(actor,command,op,revision=saved.revision)=>applyCommand(db,actor,id,{expectedRevision:revision,operationId:op,command});
 saved=await send(a,{type:'enableRefundApproval',reason:'内部統制'},'refund-enable-policy');const ticket=saved.state.tickets[0],action={type:'cancelSettlement',ticketId,mode:'actualRefund',reason:'実返金',expectedRevision:ticket.settlementRevision??0,expectedPaymentsCorrectedAt:ticket.paymentsCorrectedAt??0};
 await assert.rejects(send(a,action,'refund-direct-blocked'),/二者承認/);await assert.rejects(send(c,{type:'requestRefundApproval',refundAction:action},'refund-manager-denied'),{code:'forbidden'});
 saved=await send(a,{type:'requestRefundApproval',refundAction:action},'refund-approval-request');const approvalId=saved.state.refundApproval.entries[0].id;
 const review={type:'reviewRefundApproval',approvalId,decision:'approve',reason:'承認'};await assert.rejects(send(a,review,'refund-self-denied'),/異なる/);await assert.rejects(send(outside,review,'refund-outside-denied'));
 saved=await send(b,review,'refund-approved-review');assert.equal(saved.state.refundApproval.entries[0].history[1].actor.id,b.uid);assert.equal(saved.state.cancelledSettlements?.length??0,0);
 const manager=await readState(db,c,id);assert.equal(manager.state.refundApproval,undefined);const execute={type:'executeRefundApproval',approvalId,reason:'決済照合済み',confirmExternal:true},revision=saved.revision;
 const contenders=await Promise.allSettled([send(a,execute,'refund-execute-a-once',revision),send(b,execute,'refund-execute-b-once',revision)]);assert.equal(contenders.filter(x=>x.status==='fulfilled').length,1);
 const winner=contenders[0].status==='fulfilled'?{actor:a,id:'refund-execute-a-once'}:{actor:b,id:'refund-execute-b-once'};const replay=await send(winner.actor,execute,winner.id,revision);assert.equal(replay.state.cancelledSettlements.length,1);
 saved=await readState(db,a,id);assert.equal(saved.state.refundApproval.entries[0].history.filter(x=>x.type==='executed').length,1);assert.equal(summary(saved.state).sales,0);assert.equal(summary(saved.state).expectedCash,20_000);
 const audit=await listAudit(db,a,id);assert.ok(audit.events.some(x=>x.action==='cancelSettlement'&&x.after.refundApproval.reviewed.actor.id===b.uid));
});

test('recovery fence blocks pre-restoration approvals and execution without changing the ledger; new request can be made after review',async t=>{
 const sqlite=new DatabaseSync(':memory:');t.after(()=>sqlite.close());sqlite.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));const db=databaseAdapter(sqlite);
 const {store:{id}}=await createStore(db,a,'復旧フェンスの合成店');await inviteMember(db,a,id,b.email,'admin');await listStores(db,b);
 const now=Date.now();let fixture=apply(createDemo('closed',now),{type:'open',openingCash:20_000},now);fixture=apply(fixture,{type:'seat',tableIds:['a1'],guests:1,setId:'set60'},now);const ticketId=fixture.tickets[0].id;fixture=apply(fixture,{type:'settle',ticketId,payments:[{method:'cash',amount:quote(fixture,ticketId).total}]},now);
 let saved=await migrateState(db,a,id,{operationId:'refund-recovery-fixture',snapshot:fixture});const send=(actor,command,op)=>applyCommand(db,actor,id,{expectedRevision:saved.revision,operationId:op,command});
 saved=await send(a,{type:'enableRefundApproval',reason:'内部統制'},'refund-recovery-enable');const ticket=saved.state.tickets[0];const refundAction={type:'cancelSettlement',ticketId,mode:'actualRefund',reason:'実返金',expectedRevision:ticket.settlementRevision??0,expectedPaymentsCorrectedAt:ticket.paymentsCorrectedAt??0};
 saved=await send(a,{type:'requestRefundApproval',refundAction},'refund-recovery-request');let row=saved.state.refundApproval.entries[0];let approvalId=row.id;
 sqlite.prepare('UPDATE np_stores SET refund_approval_not_before=? WHERE id=?').run(row.history[0].at,id);
 const review=(decision)=>({type:'reviewRefundApproval',approvalId,decision,reason:'復旧時確認'});
 await assert.rejects(send(b,review('approve'),'refund-recovery-old-review'),{code:'refund-approval-recovery'});saved=await send(b,review('reject'),'refund-recovery-reject');
 // Move synthetic recovery cut earlier than freshly-created requests while preserving old approval states.
 saved=await send(a,{type:'requestRefundApproval',refundAction},'refund-recovery-request2');row=saved.state.refundApproval.entries[0];approvalId=row.id;saved=await send(b,review('approve'),'refund-recovery-approve2');
 const revision=saved.revision,ledger=JSON.stringify(saved.state.refundApproval);
 sqlite.prepare('UPDATE np_stores SET refund_approval_not_before=? WHERE id=?').run(row.history[0].at,id);
 await assert.rejects(send(a,{type:'executeRefundApproval',approvalId,reason:'復旧前',confirmExternal:true},'refund-recovery-execute'),{code:'refund-approval-recovery'});
 saved=await readState(db,a,id);assert.equal(saved.revision,revision);assert.equal(JSON.stringify(saved.state.refundApproval),ledger);assert.equal(saved.state.cancelledSettlements?.length??0,0);
 saved=await send(a,review('withdraw'),'refund-recovery-withdraw');assert.equal(saved.state.refundApproval.entries[0].history.at(-1).type,'withdrawn');
});
