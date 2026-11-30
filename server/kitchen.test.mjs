import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFileSync} from 'node:fs';
import {databaseAdapter} from './restore-drill.mjs';import {createStore,inviteMember,listStores,migrateState,applyCommand,readState,listAudit} from './database.mjs';
import {apply,createDemo,quote} from '../docs/engine.mjs';
const owner={uid:'owner',email:'owner@example.test'},staff={uid:'staff',email:'staff@example.test'};
test('cloud kitchen stage is permission scoped, revisioned, audited and idempotent',async t=>{
 const sqlite=new DatabaseSync(':memory:');t.after(()=>sqlite.close());sqlite.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));const db=databaseAdapter(sqlite);
 const {store:{id}}=await createStore(db,owner,'Synthetic');await inviteMember(db,owner,id,staff.email,'staff');await listStores(db,staff);
 const at=Date.now()-10000;let local=apply(createDemo('closed',at),{type:'open',openingCash:0},at);
 local=apply(local,{type:'seat',tableIds:['a1'],guests:1,setId:'set60'},at+1);const ticketId=local.tickets[0].id;
 local=apply(local,{type:'order',ticketId,items:[{menuId:'highball',quantity:1}]},at+2);const lineId=local.tickets[0].lines.at(-1).id;
 const initial=await migrateState(db,owner,id,{operationId:'kitchen-initialize',snapshot:local});
 const request={operationId:'kitchen-prep-command-001',expectedRevision:initial.revision,command:{type:'kitchenStage',ticketId,lineId,stage:'preparing'}};
 const first=await applyCommand(db,staff,id,request);assert.equal(first.revision,initial.revision+1);assert.ok(first.state.tickets[0].lines.at(-1).kitchenStartedAt);
 assert.equal((await applyCommand(db,staff,id,request)).revision,first.revision);
 await assert.rejects(applyCommand(db,staff,id,{...request,operationId:'kitchen-stale-ready-001',command:{...request.command,stage:'ready'}}),{code:'revision-conflict'});
 assert.ok((await listAudit(db,owner,id)).events.some(e=>e.action==='kitchenStage'));
 const saved=await readState(db,owner,id);assert.equal(quote(saved.state,ticketId).total,quote(local,ticketId).total);
});
