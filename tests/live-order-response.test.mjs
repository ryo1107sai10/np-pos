import test from 'node:test';
import assert from 'node:assert/strict';
import {liveOrderBasis,mergeLiveOrderResponse,storageUsageModel} from '../docs/live-order-response.mjs';
const live={day:{date:'2026-11-30',status:'open'},tables:[],tickets:[],stock:[],menu:[],cast:[]};
function current(role='admin'){
  return {user:{uid:'u1'},store:{id:'shop1',role},state:{...live,...(role==='staff'?{floorMonthSales:100}:{closedDays:[{date:'2026-11-29',sales:500}]}),retired:'remove-me'},revision:8,historyRevision:5};
}
function patch(basis){return {revision:basis.revision+1,role:basis.role,historyRevision:basis.historyRevision,liveOrderPatch:{baseRevision:basis.revision,omittedFields:[basis.omitted],state:{...live,tickets:[{id:'new-ticket'}]}}};}
test('normalized ordinary-order response replaces all projected live fields and preserves exactly one proven historical value',()=>{
  for(const role of ['admin','manager','staff']){
    const now=current(role),basis=liveOrderBasis(now),result=patch(basis),merged=mergeLiveOrderResponse(now,result,basis);
    assert.equal(merged[basis.omitted],now.state[basis.omitted]);
    assert.equal(merged.retired,undefined);assert.deepEqual(merged.tickets,[{id:'new-ticket'}]);
    assert.equal(now.state.retired,'remove-me');assert.equal(Object.hasOwn(result.liveOrderPatch.state,basis.omitted),false);
  }
});
test('patch rejects stale, mismatched role, scope, revision, incomplete or unexpected omitted fields',()=>{
  const now=current(),basis=liveOrderBasis(now);
  for(const changed of [{user:{uid:'other'}},{store:{id:'other',role:'admin'}},{store:{id:'shop1',role:'manager'}},{store:{...now.store,profileId:'custom'}},{state:{...now.state}},{revision:9},{historyRevision:6},{restricted:true},{coldOffline:true},{historyReadOnly:true}])
    assert.equal(mergeLiveOrderResponse({...now,...changed},patch(basis),basis),null);
  for(const mutate of [r=>r.role='manager',r=>r.historyRevision=6,r=>r.profileId='custom',r=>r.revision=8,r=>r.revision=1000,r=>r.liveOrderPatch.baseRevision=7,r=>r.liveOrderPatch.omittedFields=['closedDays','cashAccounts'],r=>r.liveOrderPatch.state.closedDays=[],r=>delete r.liveOrderPatch.state.stock,r=>r.liveOrderPatch.state.day={date:'2026-12-01',status:'open'},r=>r.state={}]){
    const r=patch(basis);mutate(r);assert.equal(mergeLiveOrderResponse(now,r,basis),null);
  }
  assert.equal(liveOrderBasis({...now,historyRevision:null}),null);assert.equal(liveOrderBasis({...now,store:{...now.store,profileId:'custom'}}),null);assert.equal(liveOrderBasis({...current('staff'),state:{...live}}),null);
});
test('capacity model retains checked split limits and does not invent normalized values on legacy or malformed responses',()=>{
  const mib=1048576,split={bytes:20*mib,maxBytes:24*mib,warning:true,normalizedHistory:true,normalizedHistoryBytes:8*mib,liveBytes:12*mib,liveMaxBytes:16*mib,historyMaxBytes:16*mib,fullStateMaxBytes:24*mib,fullStateAvailable:true};
  assert.deepEqual(storageUsageModel(split),split);assert.deepEqual(storageUsageModel({bytes:1,maxBytes:16*mib}),{bytes:1,maxBytes:16*mib,warning:false});
  assert.equal(storageUsageModel({...split,liveMaxBytes:-1}).liveBytes,undefined);assert.equal(storageUsageModel({bytes:-1,maxBytes:12}),null);
});

test('V5 capacity retains record count and enlarged independent allowances',()=>{
 const mib=1048576,usage={bytes:95*mib,maxBytes:208*mib,warning:true,normalizedHistory:true,normalizedHistoryBytes:50*mib,liveBytes:5*mib,liveMaxBytes:16*mib,historyMaxBytes:128*mib,fullStateMaxBytes:24*mib,fullStateAvailable:false,mediaNormalized:true,mediaBytes:40*mib,mediaCount:3500,mediaMaxBytes:64*mib,entityNormalized:true,entityRowsCount:3600};
 assert.deepEqual(storageUsageModel(usage),usage);
 assert.equal(storageUsageModel({...usage,entityRowsCount:-1}),null);
 assert.equal(storageUsageModel({...usage,mediaNormalized:false}),null);
});

test('V7 usage keeps typed operational rows and independent cash bytes without treating omitted cash as zero',()=>{
 const mib=1048576,usage={bytes:132*mib,maxBytes:464*mib,warning:false,normalizedHistory:true,normalizedHistoryBytes:50*mib,liveBytes:2*mib,liveMaxBytes:16*mib,historyMaxBytes:128*mib,fullStateMaxBytes:24*mib,fullStateAvailable:false,mediaNormalized:true,mediaBytes:20*mib,mediaCount:2000,mediaMaxBytes:64*mib,entityNormalized:true,entityRowsCount:100,inventoryNormalized:true,inventoryBytes:30*mib,inventoryCount:50000,inventoryMaxBytes:128*mib,typedNormalized:true,typedRowCount:90,cashNormalized:true,cashBytes:30*mib,cashCount:55000,cashMaxBytes:128*mib};
 assert.deepEqual(storageUsageModel(usage),usage);
 assert.equal(storageUsageModel({...usage,cashBytes:0}),null);
 assert.equal(storageUsageModel({...usage,typedRowCount:-1}),null);
});

test('V8 usage isolates dated payroll documents from the remaining live allowance',()=>{
 const mib=1048576,usage={bytes:82*mib,maxBytes:592*mib,warning:false,normalizedHistory:true,normalizedHistoryBytes:30*mib,liveBytes:2*mib,liveMaxBytes:16*mib,historyMaxBytes:128*mib,fullStateMaxBytes:24*mib,fullStateAvailable:false,mediaNormalized:true,mediaBytes:10*mib,mediaCount:1000,mediaMaxBytes:64*mib,entityNormalized:true,entityRowsCount:1900,inventoryNormalized:true,inventoryBytes:5*mib,inventoryCount:5000,inventoryMaxBytes:128*mib,typedNormalized:true,typedRowCount:1850,cashNormalized:true,cashBytes:10*mib,cashCount:5000,cashMaxBytes:128*mib,relationalNormalized:true,relationCellCount:480000,relationRecordBytes:26*mib,payrollBytes:25*mib,payrollCount:1840,payrollMaxBytes:128*mib};
 assert.deepEqual(storageUsageModel(usage),usage);
 assert.equal(storageUsageModel({...usage,payrollBytes:0}),null);
 assert.equal(storageUsageModel({...usage,relationCellCount:-1}),null);
});

test('V9 usage keeps attendance records independent of payroll and live bytes',()=>{
 const mib=1048576,usage={bytes:110*mib,maxBytes:720*mib,warning:false,normalizedHistory:true,normalizedHistoryBytes:30*mib,liveBytes:2*mib,liveMaxBytes:16*mib,historyMaxBytes:128*mib,fullStateMaxBytes:24*mib,fullStateAvailable:false,mediaNormalized:true,mediaBytes:10*mib,mediaCount:1000,mediaMaxBytes:64*mib,entityNormalized:true,entityRowsCount:2000,inventoryNormalized:true,inventoryBytes:5*mib,inventoryCount:5000,inventoryMaxBytes:128*mib,typedNormalized:true,typedRowCount:1900,cashNormalized:true,cashBytes:10*mib,cashCount:5000,cashMaxBytes:128*mib,relationalNormalized:true,relationCellCount:480000,relationRecordBytes:26*mib,payrollBytes:25*mib,payrollCount:1840,payrollMaxBytes:128*mib,attendanceNormalized:true,attendanceBytes:28*mib,attendanceCount:36003,attendanceMaxBytes:128*mib};
 assert.deepEqual(storageUsageModel(usage),usage);assert.equal(storageUsageModel({...usage,attendanceBytes:0}),null);assert.equal(storageUsageModel({...usage,attendanceCount:-1}),null);
 const schedule={...usage,bytes:153*mib,maxBytes:976*mib,scheduleNormalized:true,dailyWorkBytes:13*mib,dailyWorkCount:140000,dailyWorkMaxBytes:128*mib,shiftJournalBytes:30*mib,shiftJournalCount:59522,shiftJournalMaxBytes:128*mib};
 assert.deepEqual(storageUsageModel(schedule),schedule);
 assert.equal(storageUsageModel({...schedule,dailyWorkCount:-1}),null);
 assert.equal(storageUsageModel({...schedule,shiftJournalBytes:0}),null);
 const native={...schedule,bytes:173*mib,maxBytes:1104*mib,nativeTickets:true,ticketBytes:20*mib,ticketCount:150,lineCount:4500,paymentCount:150,depositCount:35,ticketFieldCount:80000,ticketMaxBytes:128*mib,activeTicketMaxBytes:24*mib};
 assert.deepEqual(storageUsageModel(native),native);
 assert.equal(storageUsageModel({...native,ticketFieldCount:0}),null);
 assert.equal(storageUsageModel({...native,ticketBytes:1}),null);

});
