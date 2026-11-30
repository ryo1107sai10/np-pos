import test from 'node:test';import assert from 'node:assert/strict';
import {createOrderDraftStore,orderDraftScope,orderDraftVisit,validOrderDraftData,orderDraftLifetime,demoOrderDraftKey,cloudOrderDraftKey} from '../docs/order-drafts.mjs';
import {createDemo,apply} from '../docs/engine.mjs';
function memoryStorage(){const m=new Map();return {getItem:key=>m.get(key)??null,setItem:(key,v)=>m.set(key,v),removeItem:key=>m.delete(key),m};}
const now=Date.parse('2026-11-30T20:00:00+09:00');
const sample=()=>createDemo('live',now);
const scope=(uid,role='admin',storeId='shop-1',mode='cloud')=>orderDraftScope({mode,uid,storeId,role});
const data=()=>({items:[{menuId:'highball',quantity:2,castIds:[],expectedUnitPrice:1000}],product:'castDrink',category:'ドリンク',search:'',editingIndex:null,
 raw:{fields:{quantity:'',orderDiscountReason:'入力中'},castIds:['cast2'],options:[],priceOpen:true}});

test('draft restores complete staged and unfinished raw values across reload, without mutating the state',()=>{
 const demoStorage=memoryStorage(),cloudStorage=memoryStorage(),s=sample(),v=orderDraftVisit(s,s.tickets.find(row=>row.status==='open'));
 const owner=scope('owner'),book=createOrderDraftStore({demoStorage,cloudStorage,now:()=>now});assert.equal(book.save(owner,v,data()),true);assert.equal(cloudStorage.m.has(cloudOrderDraftKey),true);assert.equal(demoStorage.m.size,0);
 const restored=createOrderDraftStore({demoStorage,cloudStorage,now:()=>now+100}).get(owner,v);
 assert.deepEqual(restored.data,data());assert.equal(restored.data.raw.fields.quantity,'');assert.equal(s.tickets.find(row=>row.id===v.ticketId).status,'open');
 assert.equal(book.get(scope('another'),v),null);assert.equal(book.get(scope('owner','manager'),v),null);assert.equal(book.get(scope('owner','admin','shop-2'),v),null);
 assert.equal(book.get(scope('owner','admin','shop-1','demo'),v),null);assert.equal(book.get(orderDraftScope({...owner,profileId:'custom-role'}),v),null);
 book.retainCloudUser('another');assert.equal(book.get(owner,v),null);assert.equal(cloudStorage.m.size,0);
});
test('demo storage remains separate, obsolete visit is not revived, expiry and submitted marker are preserved',()=>{
 const demoStorage=memoryStorage(),cloudStorage=memoryStorage(),source=sample(),ticket=source.tickets.find(row=>row.status==='open'),v=orderDraftVisit(source,ticket),owner=scope('demo-admin','admin','','demo');let clock=now;
 const book=createOrderDraftStore({demoStorage,cloudStorage,now:()=>clock});const payload={...data(),operationId:'submission-reference-1'};book.save(owner,v,payload);assert.equal(demoStorage.m.has(demoOrderDraftKey),true);assert.equal(cloudStorage.m.size,0);
 assert.equal(book.get(owner,v).data.operationId,'submission-reference-1');assert.equal(book.get(owner,{...v,revision:1}),null);assert.equal(book.get(owner,{...v,createdAt:now+1}),null);
 const next=structuredClone(source);next.tickets.find(row=>row.id===v.ticketId).status='paid';book.prune(owner,next);assert.equal(book.get(owner,v),null);
 book.save(owner,v,data());clock+=orderDraftLifetime;assert.equal(book.get(owner,v),null);
});
test('corrupt or oversized stored inputs are ignored; unavailable storage keeps draft in memory',()=>{
 const s=sample(),v=orderDraftVisit(s,s.tickets.find(row=>row.status==='open')),owner=scope('demo-admin','admin','','demo');
 const demoStorage=memoryStorage();demoStorage.setItem(demoOrderDraftKey,'not-json');let book=createOrderDraftStore({demoStorage,now:()=>now});assert.equal(book.get(owner,v),null);
 assert.equal(book.save(owner,v,{...data(),items:[{menuId:'highball',quantity:-1,castIds:[]}]}),false);assert.equal(validOrderDraftData({...data(),raw:{...data().raw,fields:{password:'not-allowed'}}}),false);
 const unavailable={getItem(){throw new Error('blocked');},setItem(){throw new Error('blocked');},removeItem(){throw new Error('blocked');}};book=createOrderDraftStore({demoStorage:unavailable,now:()=>now});assert.equal(book.save(owner,v,data()),false);assert.deepEqual(book.get(owner,v).data,data());assert.equal(book.discard(owner,v),false);assert.equal(book.get(owner,v),null);
});

test('storage capacity never silently evicts the first unfinished order',()=>{
 const demoStorage=memoryStorage(),s=sample(),v=orderDraftVisit(s,s.tickets.find(row=>row.status==='open')),owner=scope('demo-admin','admin','','demo');const book=createOrderDraftStore({demoStorage,now:()=>now});
 for(let i=0;i<72;i++)assert.equal(book.save(owner,{...v,ticketId:`draft-ticket-${i}`,number:101+i},data()),true);
 assert.equal(book.save(owner,{...v,ticketId:'extra-ticket',number:1000},data()),false);
 assert.deepEqual(book.get(owner,{...v,ticketId:'draft-ticket-0',number:101}).data,data());
});
