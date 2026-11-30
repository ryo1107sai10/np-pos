import { prepared, readRows } from './db-queries.mjs';
const encoder=new TextEncoder();
const available=secret=>/^[0-9a-f]{64}$/i.test(secret??'');
const eventFields=['id','scope_kind','scope_id','recorded_at','actor_uid','actor_email','action','request_id','target_table','before_json','after_json'];
const keyFor=secret=>crypto.subtle.importKey('raw',encoder.encode(`np-pos:security-event-seal:v1:${secret.toLowerCase()}`),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
const eventBytes=row=>encoder.encode(JSON.stringify(eventFields.map(key=>row[key])));
const sign=async(key,row)=>Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,eventBytes(row))),v=>v.toString(16).padStart(2,'0')).join('');
const sameScope=(seal,row)=>seal.scope_kind===row.scope_kind&&seal.scope_id===row.scope_id&&seal.recorded_at===row.recorded_at;
async function isValidSeal(key,seal,row) {
  if (!seal||!sameScope(seal,row)||!available(seal.signature)) return false;
  return crypto.subtle.verify('HMAC',key,Uint8Array.from(seal.signature.match(/../g),v=>parseInt(v,16)),eventBytes(row));
}

// Vault records are append-only through the application. A crash after vault write
// but before queue acknowledgement is harmless: the same event is verified again.
export async function mirrorSecurityEvents(db,binding,secret,{now=Date.now(),limit=60}={}) {
  if(!binding||!available(secret))return {status:'unavailable'};
  const vault=binding.withSession?.('first-primary')??binding;
  const key=await keyFor(secret);
  const pending=await readRows(db,`SELECT q.event_id,e.* FROM np_security_seal_pending q LEFT JOIN np_security_events e ON e.id=q.event_id
    ORDER BY q.queued_at,q.event_id LIMIT ?`,Math.max(1,Math.min(80,limit)));
  const rows=pending.filter(row=>row.id!=null);
  const signatures=await Promise.all(rows.map(row=>sign(key,row)));
  if(rows.length)await vault.batch(rows.map((row,i)=>prepared(vault,`INSERT INTO np_security_event_seals(event_id,scope_kind,scope_id,recorded_at,signature,sealed_at)
    VALUES (?,?,?,?,?,?) ON CONFLICT DO NOTHING`,row.id,row.scope_kind,row.scope_id,row.recorded_at,signatures[i],now)));
  const actual=rows.length?await readRows(vault,`SELECT * FROM np_security_event_seals WHERE event_id IN (SELECT value FROM json_each(?))`,JSON.stringify(rows.map(row=>row.id))):[];
  const byId=new Map(actual.map(row=>[row.event_id,row]));
  const verified=await Promise.all(rows.map(row=>isValidSeal(key,byId.get(row.id),row)));
  const delivered=rows.filter((_,i)=>verified[i]).map(row=>row.id);
  if(delivered.length)await prepared(db,`DELETE FROM np_security_seal_pending WHERE event_id IN (SELECT value FROM json_each(?))`,JSON.stringify(delivered)).all();
  const mismatches=pending.length-delivered.length;
  if(mismatches)console.error(JSON.stringify({event:'security_event_seal_mismatch',count:mismatches}));
  return {status:mismatches?'mismatch':'ok',sealed:delivered.length,mismatches};
}

export async function verifySecurityEventPage(binding,secret,kind,id,{rows,upper,lower,limit}) {
  if(!binding||!available(secret))return {status:'unavailable'};
  try {
    const vault=binding.withSession?.('first-primary')??binding;
    const key=await keyFor(secret);
    // Verify the entire covered key range, not just extant rows: deletion of a
    // previously sealed event is visible even on an otherwise empty page.
    const seals=await readRows(vault,`SELECT * FROM np_security_event_seals WHERE scope_kind=? AND scope_id=?
      AND (? IS NULL OR (recorded_at,event_id)<(?,?))
      AND (? IS NULL OR (recorded_at,event_id)>=(?,?)) ORDER BY recorded_at DESC,event_id DESC LIMIT ?`,
      kind,id,upper?.at??null,upper?.at??null,upper?.id??null,lower?.at??null,lower?.at??null,lower?.id??null,limit+1);
    const live=new Map(rows.map(row=>[row.id,row]));
    if(seals.length>rows.length||seals.some(seal=>!live.has(seal.event_id)))return {status:'mismatch'};
    const checks=await Promise.all(seals.map(seal=>isValidSeal(key,seal,live.get(seal.event_id))));
    if(checks.includes(false))return {status:'mismatch'};
    return {status:seals.length===rows.length?'verified':'pending',sealed:seals.length,total:rows.length};
  } catch { return {status:'unavailable'}; }
}

export async function readSecuritySealHealth(db,binding,secret,{now=Date.now(),maxAgeMs=5*60_000}={}){
  if(!binding||!available(secret))return {ok:false,status:'unconfigured'};
  try{
    const vault=binding.withSession?.('first-primary')??binding;
    // Verify that the independent destination is reachable and has the new schema.
    await readRows(vault,'SELECT event_id FROM np_security_event_seals LIMIT 1');
    const [row]=await readRows(db,'SELECT COUNT(*) AS pending,MIN(queued_at) AS oldest FROM np_security_seal_pending');
    const ageMs=row.oldest==null?null:now-row.oldest;
    const status=row.pending===0?'healthy':ageMs===null||ageMs<0?'invalid-timestamp':ageMs>maxAgeMs?'seal-overdue':'pending';
    return {ok:['healthy','pending'].includes(status),status,pending:row.pending,oldestAgeSeconds:ageMs===null?null:Math.floor(ageMs/1000)};
  }catch{return {ok:false,status:'unavailable'};}
}
