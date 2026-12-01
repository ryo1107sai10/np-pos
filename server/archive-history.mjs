import { archivePage, buildArchiveProjection,defaultArchivePage,maxArchivePage } from '../docs/archive-history.mjs';
import { isReportDate } from '../docs/report-period.mjs';
import { prepared,readRows } from './db-queries.mjs';
import { ApiError,requireCondition } from './policy.mjs';

const historyFields=['closedDays','cancelledSettlements'];
const samePieces=(left,right)=>left?.length===right?.length&&(left??[]).every((piece,index)=>piece===right?.[index]);
const sameEntry=(left,right)=>JSON.stringify(left)===JSON.stringify(right);
const encoder=new TextEncoder();

function batches(entries){
  // Bound both number of entries and actual parameter bytes. No giant SQL string,
  // no one-statement-per-row migration (a year of tickets may contain thousands).
  const out=[];let current=[],size=2;
  for(const entry of entries){
    const bytes=encoder.encode(JSON.stringify(entry)).byteLength+1;
    if(current.length&&(current.length>=400||size+bytes>180_000)){out.push(JSON.stringify(current));current=[];size=2;}
    current.push(entry);size+=bytes;
  }
  if(current.length)out.push(JSON.stringify(current));
  return out;
}

// All returned statements use the caller's successful-operation/revision guard
// and execute in the same atomic D1 batch as canonical storage + ledger writes.
export function archiveIndexStatements(db,storeId,next,previous,storage,previousStorage,revision,condition,conditionArgs){
  const fresh=previousStorage?.archiveSourceRevision===revision-1&&Number.isSafeInteger(previousStorage?.archiveRevision);
  const unchanged=fresh&&[2,3].includes(previousStorage.format)&&historyFields.every(field=>samePieces((storage.compareFields??storage.fields).get(field),(previousStorage.compareFields??previousStorage.fields).get(field)));
  if(unchanged)return [prepared(db,`UPDATE np_archive_projection SET source_revision = ? WHERE store_id = ? AND ${condition}`,
    revision,storeId,...conditionArgs)];
  const nextProjection=buildArchiveProjection(next);
  const priorProjection=fresh?buildArchiveProjection(previous):null;
  const changed=fresh?[...new Set([...nextProjection.entries.keys(),...priorProjection.entries.keys()])]
    .filter(date=>!sameEntry(nextProjection.entries.get(date),priorProjection.entries.get(date))):[...nextProjection.entries.keys()];
  const statements=[];
  if(!fresh){
    statements.push(prepared(db,`DELETE FROM np_archive_tickets WHERE store_id = ? AND ${condition}`,storeId,...conditionArgs));
    statements.push(prepared(db,`DELETE FROM np_archive_days WHERE store_id = ? AND ${condition}`,storeId,...conditionArgs));
  }else for(const dates of batches(changed)) {
    statements.push(prepared(db,`DELETE FROM np_archive_tickets WHERE store_id = ? AND business_date IN (SELECT value FROM json_each(?)) AND ${condition}`,
      storeId,dates,...conditionArgs));
    statements.push(prepared(db,`DELETE FROM np_archive_days WHERE store_id = ? AND business_date IN (SELECT value FROM json_each(?)) AND ${condition}`,
      storeId,dates,...conditionArgs));
  }
  const rows=changed.flatMap(date=>nextProjection.entries.has(date)?[nextProjection.entries.get(date)]:[]);
  for(const data of batches(rows.map(({day})=>[day.date,JSON.stringify(day)]))) statements.push(prepared(db,
    `INSERT INTO np_archive_days (store_id,business_date,summary) SELECT ?,json_extract(value,'$[0]'),json_extract(value,'$[1]') FROM json_each(?) WHERE ${condition}`,
    storeId,data,...conditionArgs));
  for(const data of batches(rows.flatMap(({day,tickets})=>tickets.map(ticket=>[day.date,ticket.ordinal,JSON.stringify(ticket)])))) statements.push(prepared(db,
    `INSERT INTO np_archive_tickets (store_id,business_date,ordinal,summary) SELECT ?,json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]') FROM json_each(?) WHERE ${condition}`,
    storeId,data,...conditionArgs));
  const archiveRevision=!fresh||changed.length||nextProjection.unindexedDays!==priorProjection.unindexedDays?revision:previousStorage.archiveRevision;
  statements.push(prepared(db,`INSERT INTO np_archive_projection (store_id,source_revision,archive_revision,unindexed_days)
    SELECT ?,?,?,? WHERE ${condition} ON CONFLICT(store_id) DO UPDATE SET source_revision=excluded.source_revision,
    archive_revision=excluded.archive_revision,unindexed_days=excluded.unindexed_days`,storeId,revision,archiveRevision,nextProjection.unindexedDays,...conditionArgs));
  return statements;
}

// Append-only companion to the authoritative ledger write. The old indexed
// rows are deliberately untouched; all conditions are fenced by the command
// transaction. Duplicated dates fail atomically via the existing primary keys.
export function appendArchiveIndexStatements(db,storeId,next,storage,previousStorage,revision,condition,conditionArgs){
  const date=storage?.appendedExternalDate;
  requireCondition(storage?.format===3&&storage.historyOmitted===true&&previousStorage?.historyOmitted===true&&isReportDate(date)&&
    next?.closedDays?.length===1&&next.closedDays[0].date===date&&next.day?.status==='closed'&&next.day.date===date&&
    previousStorage.archiveSourceRevision===revision-1&&Number.isSafeInteger(previousStorage.archiveRevision)&&
    !previousStorage.externalEntry?.dates?.includes(date),409,'history-scope','締め履歴の追加条件を確認してください。');
  const projection=buildArchiveProjection(next),entry=projection.entries.get(date);
  requireCondition(entry&&projection.unindexedDays===0,422,'history-append-unavailable','締め済み営業日の索引を確認してください。');
  const statements=[prepared(db,`INSERT INTO np_archive_days (store_id,business_date,summary) SELECT ?,?,? WHERE ${condition}`,
    storeId,date,JSON.stringify(entry.day),...conditionArgs)];
  for(const data of batches(entry.tickets.map(ticket=>[date,ticket.ordinal,JSON.stringify(ticket)])))statements.push(prepared(db,
    `INSERT INTO np_archive_tickets (store_id,business_date,ordinal,summary) SELECT ?,json_extract(value,'$[0]'),json_extract(value,'$[1]'),json_extract(value,'$[2]') FROM json_each(?) WHERE ${condition}`,
    storeId,data,...conditionArgs));
  statements.push(prepared(db,`UPDATE np_archive_projection SET source_revision=?,archive_revision=? WHERE store_id=? AND ${condition}`,
    revision,revision,storeId,...conditionArgs));
  return statements;
}

// During isolation restore the projection is generated from verified canonical
// data in the outer transaction (do not back up or trust derived summary rows).
export function rebuildArchiveIndex(sqlite,storeId,state,revision){
  if(revision===0)return;
  const projection=buildArchiveProjection(state);
  const insertDay=sqlite.prepare('INSERT INTO np_archive_days (store_id,business_date,summary) VALUES (?,?,?)');
  const insertTicket=sqlite.prepare('INSERT INTO np_archive_tickets (store_id,business_date,ordinal,summary) VALUES (?,?,?,?)');
  for(const {day,tickets} of projection.entries.values()){
    insertDay.run(storeId,day.date,JSON.stringify(day));
    for(const ticket of tickets)insertTicket.run(storeId,day.date,ticket.ordinal,JSON.stringify(ticket));
  }
  sqlite.prepare('INSERT INTO np_archive_projection (store_id,source_revision,archive_revision,unindexed_days) VALUES (?,?,?,?)')
    .run(storeId,revision,revision,projection.unindexedDays);
}

function normalizeFilters({date=null,before=null,after=null,start=null,end=null,limit=defaultArchivePage,revision=null}={}){
  const invalid=()=>{throw new ApiError(400,'invalid-archive-query','履歴の日付と表示位置を確認してください。');};
  if([date,before,start,end].some(value=>value!==null&&!isReportDate(value))||start!==null&&end!==null&&start>end
    ||!Number.isSafeInteger(limit)||limit<1||limit>maxArchivePage
    ||revision!==null&&(!Number.isSafeInteger(revision)||revision<0)
    ||after!==null&&(!Number.isSafeInteger(after)||after<0)
    ||date!==null&&[before,start,end].some(value=>value!==null)||date===null&&after!==null
    ||(before!==null||after!==null)&&revision===null)invalid();
  return {date,before,after,start,end,limit,revision};
}

const accessQuery=`WITH access AS (
  SELECT s.id,s.revision,m.role,p.source_revision,p.archive_revision,p.unindexed_days FROM np_stores s
  JOIN np_store_access m ON m.store_id=s.id AND m.uid=?
  LEFT JOIN np_archive_projection p ON p.store_id=s.id WHERE s.id=?
)`;
const canRead=`a.role='admin' AND a.source_revision=a.revision AND (? IS NULL OR a.archive_revision=?)`;

const nullableInt=value=>value===null||Number.isSafeInteger(value);
const nullableNonnegative=value=>nullableInt(value)&&(value===null||value>=0);
function parseSummary(value,kind,key){
  try{
    const entry=JSON.parse(value);
    if(!entry||typeof entry!=='object'||Array.isArray(entry))throw new Error();
    if(kind==='day'&&Object.keys(entry).length===10&&entry.date===key&&isReportDate(entry.date)
      &&['sales','ticketCount','guests','closedAt','expectedCash','actualCash'].every(name=>nullableNonnegative(entry[name]))
      &&nullableInt(entry.discrepancy)&&Number.isSafeInteger(entry.archiveCount)&&entry.archiveCount>=0
      &&typeof entry.detailsComplete==='boolean')return entry;
    if(kind==='ticket'&&Object.keys(entry).length===6&&entry.ordinal===key&&Number.isSafeInteger(entry.ordinal)&&entry.ordinal>=0
      &&['number','guests','at','total'].every(name=>nullableNonnegative(entry[name]))
      &&['paid','departed','void','cancelled'].includes(entry.status)&&!(entry.status==='void'&&entry.total!==null))return entry;
  }catch{}
  throw new ApiError(503,'archive-incomplete','履歴の保存状態を確認できません。管理者に連絡してください。');
}
function assertRevision(got,expected){
  requireCondition(expected===null||got===expected,409,'archive-updated','締め履歴が更新されました。最初から確認してください。');
}

// The normal path reads only page rows, not a snapshot or even the large
// closedDays section. Store role, archive/source revision, and rows share one
// SQL read snapshot. Old/stale stores fall back to an independently authorized
// canonical read where requested filters and bounds still apply. No mutations.
export async function readArchive(db,actor,storeId,filters,canonical){
  const query=normalizeFilters(filters);
  const {date,before,after,start,end,limit,revision}=query;
  const rows=date===null?await readRows(db,`${accessQuery}
    SELECT a.*,d.business_date AS day_date,d.summary FROM access a LEFT JOIN np_archive_days d ON d.store_id=a.id AND ${canRead}
      AND (? IS NULL OR d.business_date<?) AND (? IS NULL OR d.business_date>=?) AND (? IS NULL OR d.business_date<=?)
    ORDER BY d.business_date DESC LIMIT ?`,actor.uid,storeId,revision,revision,before,before,start,start,end,end,limit+1)
    :await readRows(db,`${accessQuery}
      SELECT a.*,d.business_date AS day_date,d.summary AS day_summary,t.ordinal,t.summary FROM access a
      LEFT JOIN np_archive_days d ON d.store_id=a.id AND d.business_date=? AND ${canRead}
      LEFT JOIN np_archive_tickets t ON t.store_id=d.store_id AND t.business_date=d.business_date AND (? IS NULL OR t.ordinal>?)
      ORDER BY t.ordinal LIMIT ?`,actor.uid,storeId,date,revision,revision,after,after,limit+1);
  const access=rows[0];
  requireCondition(access,403,'store-access','この店舗へのアクセス権がありません。');
  requireCondition(access.role==='admin',403,'forbidden','店舗管理者の権限が必要です。');
  if(access.source_revision!==access.revision){
    const current=await canonical();
    const archiveRevision=current.revision;
    assertRevision(archiveRevision,revision);
    const page=archivePage(buildArchiveProjection(current.state),query);
    requireCondition(page,404,'archive-day-not-found','締め済み営業日が見つかりません。');
    return {revision:archiveRevision,source:'canonical-fallback',...page};
  }
  assertRevision(access.archive_revision,revision);
  const pageRows=rows.filter(({summary})=>summary!==null);
  const result=pageRows.slice(0,limit).map(({summary,day_date,ordinal})=>parseSummary(summary,date===null?'day':'ticket',date===null?day_date:ordinal));
  const common={revision:access.archive_revision,source:'indexed'};
  if(date!==null){
    requireCondition(access.day_summary!==null,404,'archive-day-not-found','締め済み営業日が見つかりません。');
    const day=parseSummary(access.day_summary,'day',date);
    return {...common,day,tickets:result,nextAfter:pageRows.length>limit?result.at(-1).ordinal:null};
  }
  return {...common,days:result,nextBefore:pageRows.length>limit?result.at(-1).date:null,unindexedDays:access.unindexed_days};
}
