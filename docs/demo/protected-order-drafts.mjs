import {validOrderDraftRecord,orderDraftIdentity,orderDraftLifetime} from './order-drafts.mjs';

export const protectedDraftDbName='np-pos-preview.order-drafts.vault.v1';
export const protectedDraftMarkerKey='np-pos-preview.order-drafts.protected.v1';
const bucket='records',schema=1,encoder=new TextEncoder(),decoder=new TextDecoder();
const check=(ok,message)=>{if(!ok)throw new Error(message);};
const hex=bytes=>Array.from(new Uint8Array(bytes),byte=>byte.toString(16).padStart(2,'0')).join('');
const validMeta=(row,uid,generation)=>row&&row.uid===uid&&row.generation===generation&&typeof row.id==='string'&&/^[a-f0-9]{64}$/.test(row.id)
 &&typeof row.draftId==='string'&&row.draftId.length<=128&&['active','intent','discarded'].includes(row.status)&&Number.isSafeInteger(row.savedAt)&&row.savedAt>=0;
const message='保護された注文下書きの保存状態を確認できません。';

// Metadata alone is sufficient to atomically reject a second submission of the
// same local draft (including another tab). The order and free-text data are
// always encrypted, never used as a database key or plaintext field.
export function protectedDraftTransition(current,next,kind,now){
 if(!current||current.savedAt+orderDraftLifetime<=now)return kind==='edit'||kind==='intent'||kind==='discard';
 if(current.generation!==next.generation||current.uid!==next.uid)return false;
 if(current.status==='discarded')return ['discard','acknowledge'].includes(kind)&&current.draftId===next.draftId||current.draftId!==next.draftId&&(kind==='edit'||kind==='intent');
 if(current.draftId!==next.draftId)return false;
 // Within a draft, only the owner of a unique local submission attempt can
 // advance/release its quarantine; another restored editor cannot overwrite it.
 if(kind==='discard')return current.status==='active';
 if(kind==='acknowledge')return current.status==='intent'&&!!next.operation&&current.operation===next.operation;
 if(kind==='intent')return current.status==='active'&&next.status==='intent';
 if(kind==='queued'||kind==='release')return current.status==='intent'&&current.attempt===next.attempt;
 return kind==='edit'&&current.status==='active'&&next.status==='active'&&next.savedAt>=current.savedAt;
}

export function openProtectedDraftCache(indexedDB){
 let opening;
 function database(){if(!opening)opening=new Promise((resolve,reject)=>{
  if(!indexedDB){reject(new Error('IndexedDB unavailable'));return;}
  const req=indexedDB.open(protectedDraftDbName,1);
  req.onupgradeneeded=()=>{const store=req.result.createObjectStore(bucket,{keyPath:'id'});store.createIndex('uid','uid',{unique:false});};
  req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>{db.close();opening=undefined;};resolve(db);};req.onerror=()=>reject(req.error);
 }).catch(error=>{opening=undefined;throw error;});return opening;}
 async function transaction(mode,fn){const db=await database();return new Promise((resolve,reject)=>{
  const tx=db.transaction(bucket,mode),store=tx.objectStore(bucket);let result,failure;
  const set=value=>{result=value;};const fail=error=>{failure=error;tx.abort();};
  tx.oncomplete=()=>resolve(result);tx.onabort=()=>reject(failure??tx.error??new Error(message));
  try{fn(store,set,fail);}catch(error){fail(error);}
 });}
 return {
  list:uid=>transaction('readonly',(store,set)=>{const req=store.index('uid').getAll(uid);req.onsuccess=()=>set(req.result);}),
  prune:(uid,before)=>transaction('readwrite',(store,set)=>{const cursor=store.index('uid').openCursor(uid);cursor.onsuccess=()=>{const row=cursor.result;if(row){if(row.value.savedAt<=before)row.delete();row.continue();}else set(true);};}),
  update:(row,kind,now)=>transaction('readwrite',(store,set,fail)=>{const req=store.get(row.id);req.onsuccess=()=>{
   if(!protectedDraftTransition(req.result,row,kind,now)){set(false);return;}
   if(row.status==='discarded'){try{store.put(row);set(true);}catch(error){fail(error);}return;}
   const all=store.index('uid').getAll(row.uid);all.onsuccess=()=>{
    const kept=all.result.filter(old=>old.id!==row.id&&old.generation===row.generation&&old.status!=='discarded'&&old.savedAt+orderDraftLifetime>now);
    if(kept.length>=72||kept.reduce((sum,old)=>sum+(old.ciphertext?.byteLength??0),row.ciphertext.byteLength)>1_600_000){fail(new Error('保護された注文下書きの容量上限です。不要な下書きを破棄してください。'));return;}
    try{store.put(row);set(true);}catch(error){fail(error);}
   };
  };}),
  replaceUser:(uid,rows)=>transaction('readwrite',(store,set)=>{
   const cursor=store.index('uid').openCursor(uid);cursor.onsuccess=()=>{const entry=cursor.result;if(entry){entry.delete();entry.continue();return;}for(const row of rows)store.put(row);set(true);};
  }),
  clearUser:uid=>transaction('readwrite',(store,set)=>{const cursor=store.index('uid').openCursor(uid);cursor.onsuccess=()=>{const entry=cursor.result;if(entry){entry.delete();entry.continue();}else set(true);};}),
 };
}

export function createProtectedDraftVault({cache,storage,crypto=globalThis.crypto,now=Date.now,exclusive=fn=>fn(),validateKey=()=>true}={}){
 let tail=Promise.resolve(),pending=0;
 // Each tab's asynchronous writes are ordered. Cross-tab atomicity comes from
 // the cache's transaction rather than an in-memory lock.
 const ordered=fn=>{pending++;const result=tail.then(()=>exclusive(fn)).finally(()=>pending--);tail=result.catch(()=>{});return result;};
 const marker=uid=>{if(storage)storage.setItem(protectedDraftMarkerKey,JSON.stringify({schema,uid}));};
 const marked=uid=>{try{const saved=JSON.parse(storage?.getItem(protectedDraftMarkerKey));return saved?.schema===schema&&saved.uid===uid;}catch{return false;}};
 const clearMarker=uid=>{if(marked(uid))storage?.removeItem(protectedDraftMarkerKey);};
 function keyInfo(info,uid){check(crypto?.subtle&&info?.key&&typeof info.generation==='string'&&info.uid===uid&&validateKey(info),message);return info;}
 function aad(row){return encoder.encode(JSON.stringify(['np-pos-order-draft',schema,row.id,row.uid,row.generation,row.draftId,row.status,row.attempt??null,row.operation??null,row.savedAt]));}
 async function recordId(scope,visit,info){return hex(await crypto.subtle.digest('SHA-256',encoder.encode(JSON.stringify([schema,info.generation,orderDraftIdentity(scope,visit)]))));}
 async function seal(record,info,status,attempt){
  check(validOrderDraftRecord(record,'cloud',now())&&record.data.draftId,message);keyInfo(info,record.scope.uid);
  const row={id:await recordId(record.scope,record.visit,info),uid:record.scope.uid,generation:info.generation,draftId:record.data.draftId,status,savedAt:record.savedAt,...(attempt&&{attempt}),...(record.data.operationId&&{operation:record.data.operationId})};
  const iv=crypto.getRandomValues(new Uint8Array(12));const ciphertext=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(row)},info.key,encoder.encode(JSON.stringify(record)));
  return {...row,iv,ciphertext};
 }
 async function open(row,info){
  const clear=await crypto.subtle.decrypt({name:'AES-GCM',iv:row.iv,additionalData:aad(row)},info.key,row.ciphertext);
  const record=JSON.parse(decoder.decode(clear));
  check(validOrderDraftRecord(record,'cloud',now())&&record.scope.uid===row.uid&&record.savedAt===row.savedAt&&record.data.draftId===row.draftId&&await recordId(record.scope,record.visit,info)===row.id,message);
  check((row.status==='intent')===Boolean(record.data.operationId)&&((row.status!=='intent')||row.operation===record.data.operationId),message);return record;
 }
 async function write(record,info,kind,status,attempt){
  const row=await seal(record,info,status,attempt);marker(row.uid);
  check(await cache.update(row,kind,now()),'別のタブで下書きの保存または送信状態が更新されました。注文画面を開き直してください。');return true;
 }
 return {
  marked,
  list:(uid,info)=>ordered(async()=>{
   keyInfo(info,uid);await cache.prune?.(uid,now()-orderDraftLifetime);const rows=await cache.list(uid),records=[];
   for(const row of rows){
    if(row.generation!==info.generation||row.savedAt+orderDraftLifetime<=now()||row.status==='discarded')continue;
    check(validMeta(row,uid,info.generation),message);records.push(await open(row,info));
   }
   return records;
  }),
  save:(record,info)=>ordered(()=>write(record,info,'edit','active')),
  intent:(record,info,attempt)=>ordered(()=>{check(record.data.operationId===attempt,message);return write(record,info,'intent','intent',attempt);}),
  queued:(record,info,attempt)=>ordered(()=>write(record,info,'queued','intent',attempt)),
  release:(record,info,attempt)=>ordered(()=>{check(!record.data.operationId,message);return write(record,info,'release','active',attempt);}),
  discard:(scope,visit,draftId,info,operation)=>ordered(async()=>{
   keyInfo(info,scope.uid);if(!draftId)return true;
   const row={id:await recordId(scope,visit,info),uid:scope.uid,generation:info.generation,draftId,status:'discarded',savedAt:now(),...(operation&&{operation})};
   check(await cache.update(row,operation?'acknowledge':'discard',now()),'別の下書きへ変更されたため、元の控えを破棄できません。');return true;
  }),
  replace:(uid,records,info)=>ordered(async()=>{
   keyInfo(info,uid);const rows=[];for(const record of records)rows.push(await seal(record,info,record.data.operationId?'intent':'active',record.data.operationId));
   marker(uid);await cache.replaceUser(uid,rows);return true;
  }),
  clear:(uid)=>ordered(async()=>{await cache.clearUser(uid);clearMarker(uid);return true;}),
  flush:()=>tail,get pending(){return pending;},
 };
}
