import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {databaseAdapter} from './restore-drill.mjs';
import {apply,businessDate,createDemo,quote,summary} from '../docs/engine.mjs';
import {applyCommand,compactClosedHistory,compactCustomerMedia,createStore,inviteMember,listStores,migrateState,readState,listAudit} from './database.mjs';
import {customerMediaSqliteRows} from './customer-media.mjs';

const schema=readFileSync(new URL('./schema.sql',import.meta.url),'utf8');
const owner={uid:'order-coverage-owner',email:'owner@coverage.example.test'};
const staff={uid:'order-coverage-staff',email:'staff@coverage.example.test'};
const photo='data:image/png;base64,'+'AAAA'.repeat(100);
const allowedFlags={liveScope:true,allowConcurrentOrder:true};
const args=(r,command,extra={})=>({expectedRevision:r.revision,historyRevision:r.historyRevision,liveScope:true,operationId:crypto.randomUUID(),command,...extra});

async function fixture(t){
 const sqlite=new DatabaseSync(':memory:');t.after(()=>sqlite.close());sqlite.exec(schema);
 const db=databaseAdapter(sqlite),id=(await createStore(db,owner,'合成順序・整合性試験')).store.id;
 const at=Date.now()-86400000;
 let state=createDemo('closed',at);
 const step=command=>state=apply(state,command,at,{id:owner.uid,label:owner.email,role:'admin'});
 step({type:'open',date:businessDate(at),openingCash:10000});
 step({type:'saveCustomer',customer:{name:'合成顧客',photo}});
 step({type:'seat',tableIds:['a1'],guests:1,setId:'set60'});
 const ticketId=state.tickets[0].id;
 step({type:'settle',ticketId,payments:[{method:'cash',amount:quote(state,ticketId).remaining}]});
 step({type:'depart',ticketId});
 step({type:'close',actualCash:summary(state).expectedCash});
 let r=await migrateState(db,owner,id,{operationId:crypto.randomUUID(),snapshot:state});
 await inviteMember(db,owner,id,staff.email,'staff');await listStores(db,staff);
 r=await compactClosedHistory(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:r.revision,reason:'合成履歴保存'});
 r=await compactCustomerMedia(db,owner,id,{operationId:crypto.randomUUID(),expectedRevision:r.revision,reason:'合成画像保存'});
 r=await applyCommand(db,owner,id,args(r,{type:'open',date:businessDate(),openingCash:10000}));
 r=await applyCommand(db,owner,id,args(r,{type:'seat',tableIds:['a1'],guests:1,setId:'set60'}));
 const order={type:'order',ticketId:r.state.tickets[0].id,items:[{menuId:'highball',quantity:1,castIds:[]}]};
 return {sqlite,db,id,r,order};
}
const archiveRows=(sqlite,id)=>['days','tickets','lines','tenders'].map(name=>sqlite.prepare(`SELECT * FROM np_closed_ledger_${name} WHERE store_id=? ORDER BY 1,2,3`).all(id));

test('V4 online order burst reads one authorized live snapshot per command, retains exact history/media, stock and audits',async t=>{
 const {db,sqlite,id,r,order}=await fixture(t);
 const history=archiveRows(sqlite,id),media=customerMediaSqliteRows(sqlite,id),beforeStock=r.state.stock;
 const originalPrepare=db.prepare.bind(db),reads=[];
 db.prepare=sql=>{
  const stmt=originalPrepare(sql);
  return {...stmt,bind(...args){
   const bound=stmt.bind(...args);
   return {...bound,all:async()=>{
    reads.push(sql);
    return bound.all();
   }};
  }};
 };
 const commands=Array.from({length:6},(_,i)=>({actor:i%2?staff:owner,payload:args(r,order,allowedFlags)}));
 const outcomes=await Promise.all(commands.map(({actor,payload})=>applyCommand(db,actor,id,payload)));
 assert.equal(new Set(outcomes.map(x=>x.revision)).size,6);
 assert.ok(outcomes.every(x=>x.liveScope&&x.historyRevision===r.historyRevision));
 assert.equal(reads.filter(sql=>sql.includes('operation_actor_uid')).length,6,'only one full authorized read for each successfully queued order');
 assert.equal(reads.filter(sql=>sql.includes('scope_selected')&&!sql.includes('operation_actor_uid')).length,0,'no redundant confirmation snapshot on happy path');
 assert.equal(reads.some(sql=>sql.includes("'lines' AS row_kind")||sql.includes("'customer-media' AS row_kind")),false);
 assert.deepEqual(archiveRows(sqlite,id),history);assert.deepEqual(customerMediaSqliteRows(sqlite,id),media);
 const saved=await readState(db,owner,id);
 assert.equal(saved.revision,r.revision+6);
 assert.equal(saved.state.tickets[0].lines.filter(row=>row.menuId==='highball').length,6);
 for(const {stockId,quantity} of saved.state.menu.find(row=>row.id==='highball').recipe)assert.equal(saved.state.stock.find(row=>row.id===stockId).quantity,beforeStock.find(row=>row.id===stockId).quantity-6*quantity);
 assert.equal((await listAudit(db,owner,id)).events.filter(row=>row.action==='order').length,6);
 const replay=await applyCommand(db,commands[0].actor,id,commands[0].payload);
 assert.equal(replay.revision,saved.revision);
 assert.deepEqual(archiveRows(sqlite,id),history);
});

test('V4 order coverage rejects missing history or mismatched media before mutating',async t=>{
 const {db,sqlite,id,r,order}=await fixture(t);
 const revision=()=>sqlite.prepare('SELECT revision FROM np_stores WHERE id=?').get(id).revision;
 const [media]=customerMediaSqliteRows(sqlite,id);const [customerId,slot,payload]=JSON.parse(media.payload);
 sqlite.prepare('DELETE FROM np_customer_media WHERE store_id=? AND customer_id=? AND slot=?').run(id,customerId,slot);
 await assert.rejects(applyCommand(db,owner,id,args(r,order,allowedFlags)),{code:'customer-media-incomplete'});
 assert.equal(revision(),r.revision);
 sqlite.prepare('INSERT INTO np_customer_media(store_id,customer_id,slot,payload) VALUES(?,?,?,?)').run(id,customerId,slot,payload+'AAAA');
 await assert.rejects(applyCommand(db,owner,id,args(r,order,allowedFlags)),{code:'customer-media-incomplete'});
 assert.equal(revision(),r.revision);
 sqlite.prepare('UPDATE np_customer_media SET payload=? WHERE store_id=? AND customer_id=? AND slot=?').run(payload,id,customerId,slot);
 sqlite.prepare('DELETE FROM np_closed_ledger_days WHERE store_id=?').run(id);
 await assert.rejects(applyCommand(db,owner,id,args(r,order,allowedFlags)),{code:'live-scope-stale'});
 assert.equal(revision(),r.revision);
 assert.equal(sqlite.prepare("SELECT COUNT(*) AS n FROM np_operations WHERE store_id=? AND operation='order'").get(id).n,0);
});

test('V4 queued order reloads membership and exact revision before applying, and never publishes a response after access revocation',async t=>{
 const {db,sqlite,id,r,order}=await fixture(t);
 const previousPrepare=db.prepare.bind(db),previousBatch=db.batch.bind(db);
 let enter,release,sawWaiter;
 const entered=new Promise(resolve=>enter=resolve),released=new Promise(resolve=>release=resolve),waiterRead=new Promise(resolve=>sawWaiter=resolve);
 let held=false;
 db.batch=async statements=>{
  if(!held){held=true;enter();await released;}
  return previousBatch(statements);
 };
 db.prepare=sql=>{
  const stmt=previousPrepare(sql);
  return {...stmt,bind(...args){
   const bound=stmt.bind(...args);
   if(sql.includes('s.owner_uid, s.revision')&&args.includes(staff.uid))return {...bound,first:async()=>{const value=await bound.first();sawWaiter();return value;}};
   return bound;
  }};
 };
 const ownerCommit=applyCommand(db,owner,id,args(r,order,allowedFlags));
 await entered;
 const denied=applyCommand(db,staff,id,args(r,order,allowedFlags));
 const deniedCheck=assert.rejects(denied,{code:'store-access'});
 await waiterRead;
 sqlite.prepare('DELETE FROM np_members WHERE store_id=? AND uid=?').run(id,staff.uid);
 release();
 const committed=await ownerCommit;await deniedCheck;assert.equal(committed.revision,r.revision+1);
 db.prepare=previousPrepare;db.batch=previousBatch;
 // Change only authorization after an exact writer succeeds, before its
 // scopeFacts response read. The order remains committed but no prior-role
 // payload can leave the server.
 await inviteMember(db,owner,id,staff.email,'staff');await listStores(db,staff);
 db.batch=async statements=>{
  const result=await previousBatch(statements);
  sqlite.prepare('DELETE FROM np_members WHERE store_id=? AND uid=?').run(id,staff.uid);
  return result;
 };
 await assert.rejects(applyCommand(db,staff,id,args(committed,order,allowedFlags)),{code:'store-access'});
 db.batch=previousBatch;
 const saved=await readState(db,owner,id);
 assert.equal(saved.revision,r.revision+2);assert.equal(saved.state.tickets[0].lines.filter(row=>row.menuId==='highball').length,2);
});
