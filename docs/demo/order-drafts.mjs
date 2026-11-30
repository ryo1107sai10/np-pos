import {validOrderOptionPayload} from './menu-options.mjs';
import {validBundlePayload} from './menu-bundles.mjs';

// Drafts are never a business transaction. Demo data is browser-local; authenticated
// drafts live in this tab's session, with explicit account, store, role and visit scope.
export const demoOrderDraftKey='np-pos-preview.order-drafts.demo.v1';
export const cloudOrderDraftKey='np-pos-preview.order-drafts.cloud.v1';
export const orderDraftLifetime=8*60*60*1000;
// Allow every table of the specified 60-table shop to have a local draft.
const maxRecords=72,maxBytes=1_500_000;
const text=(v,max=128)=>typeof v==='string'&&v.length>0&&v.length<=max;
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const validRole=v=>['admin','manager','staff'].includes(v);
const validMode=v=>['demo','cloud','practice'].includes(v);
const safeTime=v=>Number.isSafeInteger(v)&&v>=0;
const uniqueList=(rows,max)=>Array.isArray(rows)&&rows.length<=max&&rows.every(x=>text(x))&&new Set(rows).size===rows.length;
const rawNames=['quantity','orderServiceReason','orderTaxRate','orderTaxReason','orderDiscountMode','orderDiscountValue','orderDiscountReason'];
const stagedFields=new Set(['menuId','quantity','castIds','expectedUnitPrice','optionSelections','expectedBundleSignature','serviceExcluded','serviceExclusionReason','taxRateOverride','taxOverrideReason','lineDiscount']);

export function orderDraftScope({mode,uid,storeId='',role,profileId=''}){
 if(!validMode(mode)||!validRole(role)||!text(uid,256)||typeof storeId!=='string'||storeId.length>256||mode==='cloud'&&!storeId||typeof profileId!=='string'||profileId.length>128)return null;
 return {mode,uid,storeId,role,profileId};
}
export function orderDraftVisit(state,ticket){
 if(state?.day?.status!=='open'||ticket?.status!=='open'||!text(ticket.id)||!safeTime(ticket.createdAt)||!Number.isSafeInteger(ticket.number)||ticket.number<1||!/^\d{4}-\d{2}-\d{2}$/.test(state.day.date))return null;
 const revision=ticket.settlementRevision??0;if(!safeTime(revision))return null;
 return {date:state.day.date,ticketId:ticket.id,createdAt:ticket.createdAt,number:ticket.number,revision};
}
export const orderDraftIdentity=(scope,visit)=>JSON.stringify([scope.mode,scope.uid,scope.storeId,scope.role,scope.profileId,visit.date,visit.ticketId,visit.createdAt,visit.number,visit.revision]);
const validVisit=v=>object(v)&&/^\d{4}-\d{2}-\d{2}$/.test(v.date)&&text(v.ticketId)&&safeTime(v.createdAt)&&Number.isSafeInteger(v.number)&&v.number>=1&&safeTime(v.revision);
const validScope=v=>object(v)&&orderDraftScope(v)!==null;
function validLine(line){
 return object(line)&&Object.keys(line).every(k=>stagedFields.has(k))&&text(line.menuId)&&Number.isInteger(line.quantity)&&line.quantity>=1&&line.quantity<=100&&uniqueList(line.castIds,100)
 &&validOrderOptionPayload(line)&&validBundlePayload(line)
 &&(line.serviceExcluded===undefined||line.serviceExcluded===true&&text(line.serviceExclusionReason,120))
 &&(line.taxRateOverride===undefined||Number.isInteger(line.taxRateOverride)&&line.taxRateOverride>=0&&line.taxRateOverride<=10000&&text(line.taxOverrideReason,120))
 &&(line.lineDiscount===undefined||object(line.lineDiscount)&&['amount','percent'].includes(line.lineDiscount.kind)&&Number.isSafeInteger(line.lineDiscount.value)&&line.lineDiscount.value>0&&line.lineDiscount.value<=100_000_000&&text(line.lineDiscount.reason,120));
}
const validRaw=raw=>raw===null||object(raw)&&object(raw.fields)&&Object.entries(raw.fields).every(([k,v])=>rawNames.includes(k)&&typeof v==='string'&&v.length<=120)
 &&uniqueList(raw.castIds,100)&&Array.isArray(raw.options)&&raw.options.length<=50&&raw.options.every(row=>object(row)&&text(row.groupId)&&typeof row.choiceId==='string'&&row.choiceId.length<=128)&&new Set(raw.options.map(row=>row.groupId)).size===raw.options.length
 &&(raw.serviceExcluded===undefined||typeof raw.serviceExcluded==='boolean')&&typeof raw.priceOpen==='boolean';
export function validOrderDraftData(value){
 return object(value)&&Array.isArray(value.items)&&value.items.length<=100&&value.items.every(validLine)&&typeof value.product==='string'&&value.product.length<=128
 &&typeof value.category==='string'&&value.category.length<=120&&typeof value.search==='string'&&value.search.length<=200&&validRaw(value.raw)
 &&(value.editingIndex===null||Number.isInteger(value.editingIndex)&&value.editingIndex>=0&&value.editingIndex<value.items.length&&value.items[value.editingIndex].menuId===value.product)
 &&(value.product||value.items.length)&&(!value.product?value.raw===null:value.raw!==null)
 &&(value.operationId===undefined||text(value.operationId,128))&&(value.draftId===undefined||text(value.draftId,128));
}
export function validOrderDraftRecord(r,mode,now){return object(r)&&validScope(r.scope)&&r.scope.mode===mode&&validVisit(r.visit)&&safeTime(r.savedAt)&&r.savedAt<=now&&r.savedAt+orderDraftLifetime>now&&validOrderDraftData(r.data);}

export function createOrderDraftStore({demoStorage,cloudStorage,now=Date.now}={}){
 const storage={demo:demoStorage,cloud:cloudStorage},names={demo:demoOrderDraftKey,cloud:cloudOrderDraftKey};
 const memory={demo:[],cloud:[],practice:[]};const failed=new Set();let cloudProtected=false;
 function read(mode){
  if(!validMode(mode))return [];
  if(mode!=='practice'&&!(mode==='cloud'&&cloudProtected)&&!failed.has(mode))try{
   const raw=storage[mode]?.getItem(names[mode]);
   if(!storage[mode])failed.add(mode);
   else memory[mode]=raw&&raw.length<=maxBytes?JSON.parse(raw):[];
  }catch{failed.add(mode);}
  if(!Array.isArray(memory[mode]))memory[mode]=[];
  return memory[mode].filter(row=>validOrderDraftRecord(row,mode,now())).sort((a,b)=>b.savedAt-a.savedAt).slice(0,maxRecords);
 }
 function write(mode,records){
  memory[mode]=records;
  if(mode==='practice'||mode==='cloud'&&cloudProtected)return true;
  if(failed.has(mode))return false;
  try{
   const data=JSON.stringify(records);if(!storage[mode]||data.length>maxBytes)throw new Error('Draft storage limit');
   if(records.length)storage[mode].setItem(names[mode],data);else storage[mode].removeItem(names[mode]);
   return true;
  }catch{failed.add(mode);return false;}
 }
 const removeWhere=(mode,predicate)=>{const all=read(mode),remaining=all.filter(row=>!predicate(row));return write(mode,remaining);};
 return {
  get(scope,visit){if(!validScope(scope)||!validVisit(visit))return null;const hit=read(scope.mode).find(row=>orderDraftIdentity(row.scope,row.visit)===orderDraftIdentity(scope,visit));return hit?structuredClone(hit):null;},
  save(scope,visit,data){
   if(!validScope(scope)||!validVisit(visit)||!validOrderDraftData(data))return false;
   const record={scope:structuredClone(scope),visit:structuredClone(visit),savedAt:now(),data:structuredClone(data)};
   const rows=[record,...read(scope.mode).filter(row=>orderDraftIdentity(row.scope,row.visit)!==orderDraftIdentity(scope,visit))];
   // Never silently evict an older unfinished order to make room.
   if(rows.length>maxRecords||JSON.stringify(rows).length>maxBytes)return false;
   return write(scope.mode,rows);
  },
  discard(scope,visit){if(!validScope(scope)||!validVisit(visit))return false;return removeWhere(scope.mode,row=>orderDraftIdentity(row.scope,row.visit)===orderDraftIdentity(scope,visit));},
  clearMode(mode){if(validMode(mode))write(mode,[]);},
  cloudRecords(uid){return structuredClone(read('cloud').filter(row=>row.scope.uid===uid));},
  activateProtectedCloud(uid,records){
   const checked=records.filter(row=>row.scope.uid===uid&&validOrderDraftRecord(row,'cloud',now()));
   if(checked.length>maxRecords||JSON.stringify(checked).length>maxBytes)throw new Error('保護された注文下書きの保存上限を確認してください。');
   // Remove any prior plain-session representation before enabling protected mode.
   if(cloudStorage)cloudStorage.removeItem(cloudOrderDraftKey);
   cloudProtected=true;memory.cloud=structuredClone(checked);return true;
  },
  suspendProtectedCloud(){if(cloudProtected){memory.cloud=[];cloudStorage?.removeItem(cloudOrderDraftKey);}},
  deactivateProtectedCloud(uid,records=[]){cloudProtected=false;memory.cloud=[];failed.delete('cloud');return write('cloud',records.filter(row=>row.scope.uid===uid&&validOrderDraftRecord(row,'cloud',now())));},
  get cloudProtected(){return cloudProtected;},

  // Explicit sign-out / newly authenticated different UID: erase other cloud drafts.
  retainCloudUser(uid){return removeWhere('cloud',row=>row.scope.uid!==uid);},
  discardCloudRole(uid,storeId,role,profileId=''){return removeWhere('cloud',row=>row.scope.uid===uid&&row.scope.storeId===storeId&&(row.scope.role!==role||row.scope.profileId!==profileId));},
  prune(scope,state){if(!validScope(scope)||!state?.day)return;const live=new Set((state.tickets??[]).map(ticket=>orderDraftVisit(state,ticket)).filter(Boolean).map(visit=>orderDraftIdentity(scope,visit)));
   return removeWhere(scope.mode,row=>row.scope.uid===scope.uid&&row.scope.storeId===scope.storeId&&row.scope.role===scope.role&&row.scope.profileId===scope.profileId&&!live.has(orderDraftIdentity(row.scope,row.visit)));},
 };
}

export function captureOrderForm(form){
 if(!form?.querySelector('[name=quantity]'))return null;
 const fields={};for(const name of rawNames){const field=form.querySelector(`[name="${name}"]`);if(field)fields[name]=field.value.slice(0,120);}
 const service=form.querySelector('[name=orderServiceExcluded]');
 return {fields,castIds:[...form.querySelectorAll('[name=castIds]:checked')].map(row=>row.value),
  options:[...form.querySelectorAll('[data-order-option]')].map(row=>({groupId:row.dataset.orderOption,choiceId:row.value})),
  ...(service&&{serviceExcluded:service.checked}),priceOpen:!!form.querySelector('.order-price-adjustments')?.open};
}
// No synthetic input events: restoration is explicitly reviewed before submit.
export function restoreOrderForm(form,raw){
 if(!raw)return false;let adjusted=false;
 for(const [name,value] of Object.entries(raw.fields)){
  const field=form.querySelector(`[name="${name}"]`);
  if(!field){if(value)adjusted=true;continue;}
  if(field.tagName==='SELECT'&&![...field.options].some(option=>option.value===value)){adjusted=true;continue;}
  field.value=value;
  if(field.value!==value)adjusted=true;
 }
 const castControls=[...form.querySelectorAll('[name=castIds]')];for(const field of castControls)field.checked=raw.castIds.includes(field.value);
 if(raw.castIds.some(id=>!castControls.some(x=>x.value===id)))adjusted=true;
 const options=[...form.querySelectorAll('[data-order-option]')];
 for(const row of raw.options){const field=options.find(x=>x.dataset.orderOption===row.groupId);if(field&&[...field.options].some(x=>x.value===row.choiceId))field.value=row.choiceId;else if(row.choiceId)adjusted=true;}
 const service=form.querySelector('[name=orderServiceExcluded]');if(service&&raw.serviceExcluded!==undefined)service.checked=raw.serviceExcluded;else if(raw.serviceExcluded)adjusted=true;
 for(const [name,id] of [['orderServiceExcluded','order-service-reason'],['orderTaxRate','order-tax-reason'],['orderDiscountMode','order-discount-reason']]){
  const field=form.querySelector(`[name="${name}"]`),reason=form.querySelector(`#${id}`),enabled=!!(field&&(name==='orderServiceExcluded'?field.checked:field.value));
  if(reason){reason.hidden=!enabled;const input=reason.querySelector('textarea');if(input)input.required=enabled;}
  if(name==='orderDiscountMode'){
   const holder=form.querySelector('#order-discount-value'),input=holder?.querySelector('input');
   if(holder&&input){holder.hidden=!enabled;input.required=enabled;input.disabled=!enabled;const pct=field?.value==='percent';input.min=pct?'0.01':'1';input.max=pct?'100':'100000000';input.step=pct?'0.01':'1';}
  }
 }
 const panel=form.querySelector('.order-price-adjustments');if(panel)panel.open=raw.priceOpen;
 return adjusted;
}
