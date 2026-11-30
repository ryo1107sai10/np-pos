import test from 'node:test';import assert from 'node:assert/strict';
import {createProtectedDraftVault,protectedDraftTransition,protectedDraftMarkerKey} from '../docs/protected-order-drafts.mjs';
import {createOrderDraftStore,orderDraftScope,orderDraftVisit,cloudOrderDraftKey,orderDraftLifetime} from '../docs/order-drafts.mjs';
import {createDeviceLock} from '../docs/device-lock.mjs';
import {createDemo} from '../docs/engine.mjs';
function storage(){const records=new Map();return {records,getItem:k=>records.get(k)??null,setItem:(k,v)=>records.set(k,v),removeItem:k=>records.delete(k)};}
function cache(){const rows=new Map();return {rows,list:async uid=>structuredClone([...rows.values()].filter(r=>r.uid===uid)),update:async(row,kind,now)=>{if(!protectedDraftTransition(rows.get(row.id),row,kind,now))return false;rows.set(row.id,structuredClone(row));return true;},replaceUser:async(uid,input)=>{for(const [k,v] of rows)if(v.uid===uid)rows.delete(k);for(const row of input)rows.set(row.id,structuredClone(row));},clearUser:async uid=>{for(const [k,v] of rows)if(v.uid===uid)rows.delete(k);},prune:async(uid,before)=>{for(const [k,v] of rows)if(v.uid===uid&&v.savedAt<=before)rows.delete(k);}};}
const time=Date.parse('2026-11-30T21:00:00+09:00'),uid='operator-test',pin='527804';
function draft(){const state=createDemo('live',time),scope=orderDraftScope({mode:'cloud',uid,storeId:'shop-x',role:'admin'}),visit=orderDraftVisit(state,state.tickets.find(x=>x.status==='open'));
 return {scope,visit,savedAt:time,data:{draftId:'draft-abc',items:[],product:'highball',category:'ドリンク',search:'',editingIndex:null,raw:{fields:{quantity:'3',orderDiscountReason:'テスト専用の入力'},castIds:[],options:[],priceOpen:false}}};}

test('PIN-encrypted draft has no plaintext, recovers after lock and a fresh vault instance, and isolates other accounts',async()=>{
 const device=storage(),db=cache(),controller=createDeviceLock({storage:device,now:()=>time});await controller.configure({uid,enabled:true,minutes:5,pin});const key=controller.getProtectedDraftKey(uid),record=draft();
 const vault=createProtectedDraftVault({storage:device,cache:db,now:()=>time});await vault.save(record,key);assert.equal(vault.marked(uid),true);
 const raw=[...db.rows.values()][0];assert.ok(raw.ciphertext instanceof ArrayBuffer);assert.equal(JSON.stringify(raw).includes('highball'),false);assert.equal(JSON.stringify(raw).includes('テスト専用'),false);assert.equal(raw.id.length,64);
 controller.lock();assert.equal(controller.getProtectedDraftKey(uid),null);const reloaded=createDeviceLock({storage:device,now:()=>time});await reloaded.unlock(pin);
 const next=createProtectedDraftVault({storage:device,cache:db,now:()=>time});assert.deepEqual(await next.list(uid,reloaded.getProtectedDraftKey(uid)),[record]);assert.equal(reloaded.getProtectedDraftKey('other-user'),null);await assert.rejects(next.list('other-user',key));
 const session=storage(),book=createOrderDraftStore({cloudStorage:session,now:()=>time});book.save(record.scope,record.visit,record.data);assert.ok(session.records.has(cloudOrderDraftKey));book.activateProtectedCloud(uid,[record]);assert.equal(session.records.has(cloudOrderDraftKey),false);assert.deepEqual(book.get(record.scope,record.visit),record);book.suspendProtectedCloud();assert.equal(book.get(record.scope,record.visit),null);
 // Changing the ciphertext makes authenticated decryption fail rather than
 // returning a potentially changed order or silently exposing plaintext.
 const bad=structuredClone(raw);new Uint8Array(bad.ciphertext)[0]^=1;db.rows.set(raw.id,bad);await assert.rejects(next.list(uid,reloaded.getProtectedDraftKey(uid)));
});
test('durable submission intent prevents another editor from creating a duplicate and permits exact queued/release transition',async()=>{
 let now=time;const device=storage(),db=cache(),controller=createDeviceLock({storage:device,now:()=>now});await controller.configure({uid,enabled:true,minutes:5,pin});const key=controller.getProtectedDraftKey(uid),r=draft(),one=createProtectedDraftVault({storage:device,cache:db,now:()=>now}),two=createProtectedDraftVault({storage:device,cache:db,now:()=>now});
 await one.save(r,key);const marker={...r,savedAt:++now,data:{...r.data,operationId:'intent-one'}};await one.intent(marker,key,'intent-one');
 await assert.rejects(two.save({...r,savedAt:++now},key),/別のタブ/);await assert.rejects(two.intent({...marker,savedAt:++now,data:{...marker.data,operationId:'intent-two'}},key,'intent-two'),/別のタブ/);
 const queued={...marker,savedAt:++now,data:{...r.data,operationId:'real-queue-id'}};await one.queued(queued,key,'intent-one');assert.equal((await two.list(uid,key))[0].data.operationId,'real-queue-id');
 await assert.rejects(two.release({...r,savedAt:++now},key,'intent-two'),/別のタブ/);await one.release({...r,savedAt:++now},key,'intent-one');await one.intent({...marker,savedAt:++now},key,'intent-one');await assert.rejects(two.discard(r.scope,r.visit,r.data.draftId,key),/別の下書き/);await assert.rejects(two.discard(r.scope,r.visit,r.data.draftId,key,'intent-two'),/別の下書き/);await one.discard(r.scope,r.visit,r.data.draftId,key,'intent-one');assert.deepEqual(await two.list(uid,key),[]);
 await assert.rejects(two.save({...r,savedAt:++now},key),/別のタブ/);await two.save({...r,savedAt:++now,data:{...r.data,draftId:'new-draft'}},key);assert.equal((await two.list(uid,key))[0].data.draftId,'new-draft');
 now+=orderDraftLifetime;assert.deepEqual(await two.list(uid,key),[]);await two.clear(uid);assert.equal(device.records.has(protectedDraftMarkerKey),false);
});
test('PIN rotation rewrites drafts under a new key generation and the old generation does not restore them',async()=>{
 const device=storage(),db=cache(),controller=createDeviceLock({storage:device,now:()=>time});await controller.configure({uid,enabled:true,minutes:5,pin});const old=controller.getProtectedDraftKey(uid),record=draft(),vault=createProtectedDraftVault({storage:device,cache:db,now:()=>time});await vault.save(record,old);
 const rows=await vault.list(uid,old);await controller.configure({uid,enabled:true,minutes:5,pin:'834071',currentPin:pin});const fresh=controller.getProtectedDraftKey(uid);assert.notEqual(fresh.generation,old.generation);await vault.replace(uid,rows,fresh);assert.deepEqual(await vault.list(uid,fresh),[record]);assert.deepEqual(await vault.list(uid,old),[]);
});
