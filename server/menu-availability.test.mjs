import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {databaseAdapter} from './restore-drill.mjs';
import {applyCommand,createStore,migrateState,readState} from './database.mjs';
import {apply,createDemo} from '../docs/engine.mjs';
import {isMenuSoldOut} from '../docs/menu-availability.mjs';

test('cloud stale order payload cannot sell an item newly marked sold out; a committed replay remains idempotent',async t=>{
 const sqlite=new DatabaseSync(':memory:');t.after(()=>sqlite.close());sqlite.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
 const db=databaseAdapter(sqlite),owner={uid:'sold-out-owner',email:'owner@example.test'};
 const {store:{id}}=await createStore(db,owner,'合成売切テスト店');
 let snapshot=apply(createDemo('closed'),{type:'open',openingCash:0});snapshot=apply(snapshot,{type:'seat',tableIds:['a1'],guests:1,setId:'set60'});
 let current=await migrateState(db,owner,id,{operationId:'menu-sold-out-fixture',snapshot});
 const order={type:'order',ticketId:current.state.tickets[0].id,items:[{menuId:'nuts',quantity:1}]};
 const originalRevision=current.revision;
 const submit=(command,operationId,expectedRevision,allowConcurrentOrder=false)=>applyCommand(db,owner,id,{command,operationId,expectedRevision,allowConcurrentOrder});
 current=await submit(order,'menu-order-original',originalRevision);
 const postOrder=current.revision,remaining=current.state.stock.find(row=>row.id==='nuts').quantity;
 current=await submit({type:'setMenuSoldOut',menuId:'nuts',soldOut:true,reason:'売切確認'},'menu-soldout-change',postOrder);
 assert.ok(isMenuSoldOut(current.state,'nuts'));
 const replay=await submit(order,'menu-order-original',originalRevision);assert.equal(replay.revision,current.revision);
 await assert.rejects(submit(order,'menu-order-stale-device',postOrder,true),{code:'sold-out'});
 const final=await readState(db,owner,id);assert.equal(final.revision,current.revision);assert.equal(final.state.stock.find(row=>row.id==='nuts').quantity,remaining);
});
