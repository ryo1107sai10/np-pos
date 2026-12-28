import {archiveLinePayloadSql,hydrateArchiveLinePayload,normalizeArchiveExtensions,closedLineExtensions} from './archive-line-extensions.mjs';
import {isReportDate} from '../docs/report-period.mjs';
import {prepared,readRows} from './db-queries.mjs';
import {ApiError,requireCondition} from './policy.mjs';

const formatVersion=1,entityLimit=160_000,batchLimit=180_000,pageBytes=512_000;
const encoder=new TextEncoder();
const bytes=value=>encoder.encode(value).byteLength;
const integer=value=>Number.isSafeInteger(value)?value:null;
const text=value=>typeof value==='string'&&value.length<=128&&!/[\u0000-\u001f]/.test(value)?value:null;
const id=value=>typeof value==='string'&&/^[a-zA-Z0-9_.:-]{1,128}$/.test(value);
const object=value=>Boolean(value&&typeof value==='object'&&!Array.isArray(value));
const historyFields=['closedDays','cancelledSettlements'];
const arrayFields=['lines','payments','deposits'];
const samePieces=(left,right)=>left?.length===right?.length&&(left??[]).every((value,index)=>value===right?.[index]);
const sameEntry=(left,right)=>JSON.stringify(left)===JSON.stringify(right);
export const closedLedgerTables={
  days:{name:'np_closed_ledger_days',columns:['business_date','day_payload','snapshot_present','visit_count','cancellation_count']},
  tickets:{name:'np_closed_ledger_tickets',columns:['business_date','ordinal','record_kind','record_id','ticket_id','ticket_number','status','settlement_revision','total_yen','array_mask','line_count','payment_count','deposit_count','ticket_payload','cancellation_payload']},
  lines:{name:'np_closed_ledger_lines',columns:['business_date','record_ordinal','ordinal','line_id','menu_id','quantity','unit_price_yen','total_yen','cancelled_at','line_payload']},
  tenders:{name:'np_closed_ledger_tenders',columns:['business_date','record_ordinal','tender_kind','ordinal','tender_id','method','amount_yen','card_fee_yen','tender_payload']},
};
const tables=closedLedgerTables;
export const closedLedgerColumnsSql=(kind,alias)=>tables[kind].columns.map(c=>kind==='lines'&&c==='line_payload'?archiveLinePayloadSql(alias):alias+'.'+c).join(',');


// Keep references to unchanged days; their full entity rows are not rebuilt
// for a live order or on a correction to a different business date.
function locateDays(state){
  const days=state?.closedDays??[],counts=new Map(),cancellations=new Map();
  for(const day of days)if(isReportDate(day?.date))counts.set(day.date,(counts.get(day.date)??0)+1);
  for(const record of state?.cancelledSettlements??[])if(isReportDate(record?.date)){
    if(!cancellations.has(record.date))cancellations.set(record.date,[]);
    cancellations.get(record.date).push(record);
  }
  const entries=new Map();
  for(const day of days)if(counts.get(day?.date)===1)entries.set(day.date,{day,cancellations:cancellations.get(day.date)??[]});
  return {entries,invalidDays:days.length-entries.size};
}

function supported(condition){if(!condition)throw new Error('unsupported-legacy-ledger');}
function payload(value){const result=JSON.stringify(value);supported(typeof result==='string'&&bytes(result)<=entityLimit);return result;}
function row(values){supported(bytes(JSON.stringify(values))+1<=batchLimit-2);return values;}

// Each raw entity preserves every original JSON field apart from the explicitly
// detached child arrays. A bitmask distinguishes missing and empty arrays. IDs
// and accounting amounts are also first-class relational columns. Ambiguous or
// oversized legacy records are never silently dropped from a claimed full day.
export function normalizeClosedLedgerDay(entry){
  if(!entry)return null;
  try{
    const {day,cancellations}=entry,date=day.date;
    supported(object(day)&&isReportDate(date));
    const present=day.ticketSnapshots!==undefined;
    supported(!present||Array.isArray(day.ticketSnapshots));
    const visits=present?day.ticketSnapshots:[];
    const header={...day};delete header.ticketSnapshots;
    const result={days:[row([date,payload(header),present?1:0,visits.length,cancellations.length])],tickets:[],lines:[],tenders:[]};
    const seen=new Set();
    function ticketRecord(ticket,kind,recordId,cancellation){
      supported(object(ticket)&&id(ticket.id)&&id(recordId));
      const identity=kind+':'+recordId;supported(!seen.has(identity));seen.add(identity);
      const ordinal=result.tickets.length,base={...ticket};
      let mask=0;
      const arrays=arrayFields.map((name,index)=>{
        const value=ticket[name];supported(value===undefined||Array.isArray(value));
        delete base[name];if(value!==undefined)mask|=1<<index;
        return value??[];
      });
      const [lines,payments,deposits]=arrays;
      result.tickets.push(row([date,ordinal,kind,recordId,ticket.id,integer(ticket.number),text(ticket.status),integer(ticket.settlementRevision),
        integer(ticket.settlement?.total),mask,lines.length,payments.length,deposits.length,payload(base),cancellation?payload(cancellation):null]));
      const lineIds=new Set();
      for(const [index,line] of lines.entries()){
        supported(object(line)&&id(line.id)&&!lineIds.has(line.id));lineIds.add(line.id);
        result.lines.push(row([date,ordinal,index,line.id,text(line.menuId),integer(line.quantity),integer(line.price),integer(line.total),integer(line.cancelledAt),payload(line)]));
      }
      for(const [tenderKind,values] of [['payment',payments],['deposit',deposits]]){
        const tenderIds=new Set();
        for(const [index,tender] of values.entries()){
          supported(object(tender)&&(tender.id===undefined||tender.id===null||id(tender.id)));
          const tenderId=tender.id??null;
          supported(tenderId===null||!tenderIds.has(tenderId));if(tenderId!==null)tenderIds.add(tenderId);
          result.tenders.push(row([date,ordinal,tenderKind,index,tenderId,text(tender.method),integer(tender.amount),integer(tender.cardFee),payload(tender)]));
        }
      }
    }
    for(const ticket of visits)ticketRecord(ticket,'visit',ticket?.id,null);
    for(const record of cancellations){
      supported(object(record)&&id(record.id)&&object(record.receipt)&&record.ticketId===record.receipt.id);
      const cancellation={...record};delete cancellation.receipt;
      ticketRecord(record.receipt,'cancellation',record.id,cancellation);
    }
    return result;
  }catch(error){if(error.message==='unsupported-legacy-ledger')return null;throw error;}
}

function rowWriter(db,storeId,table,condition,conditionArgs){
  const {name,columns}=table,statements=[];let items=[],size=2;
  const flush=()=>{
    if(!items.length)return;
    statements.push(prepared(db,`INSERT INTO ${name} (store_id,${columns.join(',')})
      SELECT ?,${columns.map((_,index)=>`json_extract(value,'$[${index}]')`).join(',')} FROM json_each(?) WHERE ${condition}`,
      storeId,'['+items.join(',')+']',...conditionArgs));
    items=[];size=2;
  };
  return {add(values){const item=JSON.stringify(values),length=bytes(item)+1;
    if(items.length&&(items.length>=400||size+length>batchLimit))flush();items.push(item);size+=length;},
  finish(){flush();return statements;}};
}

// Called for every canonical mutation with the successful-operation CAS guard.
// A writer from an older version cannot mark this projection fresh. When the
// closed history is unchanged, only the source revision fence advances.
export function closedLedgerStatements(db,storeId,next,previous,storage,previousStorage,revision,condition,conditionArgs){
  const fresh=!(storage.format===3&&previousStorage?.format!==3)&&previousStorage?.ledgerSourceRevision===revision-1&&previousStorage?.ledgerFormat===formatVersion&&
    Number.isSafeInteger(previousStorage?.ledgerRevision)&&Number.isSafeInteger(previousStorage?.ledgerOmittedDays);
  const unchanged=fresh&&[2,3].includes(previousStorage.format)&&historyFields.every(field=>samePieces((storage.compareFields??storage.fields).get(field),(previousStorage.compareFields??previousStorage.fields).get(field)));
  if(unchanged)return [prepared(db,`UPDATE np_closed_ledger_projection SET source_revision=? WHERE store_id=? AND ${condition}`,revision,storeId,...conditionArgs)];
  const current=locateDays(next),prior=fresh?locateDays(previous):null;
  const changed=fresh?[...new Set([...current.entries.keys(),...prior.entries.keys()])].filter(date=>!sameEntry(current.entries.get(date),prior.entries.get(date))):[...current.entries.keys()];
  const statements=[];
  if(!fresh)statements.push(prepared(db,`DELETE FROM np_closed_ledger_days WHERE store_id=? AND ${condition}`,storeId,...conditionArgs));
  else for(let i=0;i<changed.length;i+=400)statements.push(prepared(db,`DELETE FROM np_closed_ledger_days WHERE store_id=? AND business_date IN (SELECT value FROM json_each(?)) AND ${condition}`,
    storeId,JSON.stringify(changed.slice(i,i+400)),...conditionArgs));
  let omitted=fresh?previousStorage.ledgerOmittedDays+current.invalidDays-prior.invalidDays:current.invalidDays;
  const writers=Object.fromEntries(Object.entries(tables).map(([key,table])=>[key,rowWriter(db,storeId,table,condition,conditionArgs)]));
  for(const date of changed){
    if(fresh&&prior.entries.has(date)&&!normalizeClosedLedgerDay(prior.entries.get(date)))omitted--;
    const source=current.entries.get(date),normalized=normalizeClosedLedgerDay(source);
    if(source&&!normalized)omitted++;
    if(normalized)for(const key of Object.keys(tables))for(const values of normalized[key])writers[key].add(values);
  }
  // Parent rows are inserted before their children; the FK cascades only the
  // derived rows of replaced days. The canonical state is not removed.
  for(const key of Object.keys(tables))statements.push(...writers[key].finish());
  if(storage.streamedArchiveMode)for(const date of changed)statements.push(...normalizeArchiveExtensions(db,storeId,closedLineExtensions,condition,conditionArgs,{date}));
  const ledgerRevision=!fresh||changed.length||omitted!==previousStorage?.ledgerOmittedDays?revision:previousStorage.ledgerRevision;
  statements.push(prepared(db,`INSERT INTO np_closed_ledger_projection (store_id,source_revision,ledger_revision,format_version,omitted_days)
    SELECT ?,?,?,?,? WHERE ${condition} ON CONFLICT(store_id) DO UPDATE SET source_revision=excluded.source_revision,
      ledger_revision=excluded.ledger_revision,format_version=excluded.format_version,omitted_days=excluded.omitted_days`,storeId,revision,ledgerRevision,formatVersion,omitted,...conditionArgs));
  return statements;
}

// Scoped close appends exactly one day to an existing V3 archive. Do not use
// the ordinary projection updater: the omitted prior days are not deletions.
// All INSERTs are intentionally non-upserts, so a pre-existing date aborts
// the canonical transaction rather than replacing possibly damaged evidence.
export function appendClosedLedgerStatements(db,storeId,next,storage,previousStorage,revision,condition,conditionArgs){
  const date=storage?.appendedExternalDate,day=next?.closedDays?.[0];
  requireCondition(storage?.format===3&&storage.historyOmitted===true&&previousStorage?.historyOmitted===true&&isReportDate(date)&&
    next.closedDays.length===1&&day?.date===date&&next.day?.status==='closed'&&next.day.date===date&&
    previousStorage.ledgerSourceRevision===revision-1&&previousStorage.ledgerFormat===formatVersion&&previousStorage.ledgerOmittedDays===0&&
    Number.isSafeInteger(previousStorage.ledgerRevision)&&!previousStorage.externalEntry?.dates?.includes(date),409,
    'history-scope','締め履歴の追加条件を確認してください。');
  const normalized=normalizeClosedLedgerDay({day,cancellations:(next.cancelledSettlements??[]).filter(row=>row.date===date)});
  requireCondition(normalized,422,'history-append-unavailable','締め済み営業日の分割保存内容を確認してください。');
  const statements=[];
  for(const [key,table] of Object.entries(tables)){
    const writer=rowWriter(db,storeId,table,condition,conditionArgs);
    for(const values of normalized[key])writer.add(values);
    statements.push(...writer.finish());
  }
  if(storage.streamedArchiveMode)statements.push(...normalizeArchiveExtensions(db,storeId,closedLineExtensions,condition,conditionArgs,{date}));
  statements.push(prepared(db,`UPDATE np_closed_ledger_projection SET source_revision=?,ledger_revision=? WHERE store_id=? AND ${condition}`,
    revision,revision,storeId,...conditionArgs));
  return statements;
}

// Restore from the verified canonical backup, not from untrusted derived rows.
// Compare every relational tuple (including exact entity JSON) read back from
// SQLite before the outer restore transaction is allowed to commit.
export function rebuildClosedLedger(sqlite,storeId,state,revision){
  if(revision===0)return;
  const located=locateDays(state);let omitted=located.invalidDays;
  const inserts=Object.fromEntries(Object.entries(tables).map(([key,{name,columns}])=>[key,sqlite.prepare(`INSERT INTO ${name} (store_id,${columns.join(',')}) VALUES (${columns.map(()=>'?').concat('?').join(',')})`)]));
  const reads=Object.fromEntries(Object.entries(tables).map(([key,{name,columns}])=>[key,sqlite.prepare(`SELECT ${columns.join(',')} FROM ${name} WHERE store_id=? AND business_date=?`)]));
  const multiset=values=>JSON.stringify(values.map(value=>JSON.stringify(value)).sort());
  for(const [date,entry] of located.entries){
    const normalized=normalizeClosedLedgerDay(entry);
    if(!normalized){omitted++;continue;}
    for(const key of Object.keys(tables)){
      for(const values of normalized[key])inserts[key].run(storeId,...values);
      const actual=reads[key].all(storeId,date).map(record=>tables[key].columns.map(column=>record[column]));
      if(multiset(actual)!==multiset(normalized[key]))throw new Error('Restored closed ledger records differ from canonical state');
    }
  }
  sqlite.prepare('INSERT INTO np_closed_ledger_projection (store_id,source_revision,ledger_revision,format_version,omitted_days) VALUES (?,?,?,?,?)')
    .run(storeId,revision,revision,formatVersion,omitted);
}

function filters(input){
  const {date,kind='day',record=null,after=null,limit=20,revision=null}=input;
  const child=['lines','payments','deposits'].includes(kind),nonnegative=value=>Number.isSafeInteger(value)&&value>=0;
  requireCondition(isReportDate(date)&&['day','tickets','lines','payments','deposits'].includes(kind)&&
    (child?nonnegative(record)&&nonnegative(revision):record===null)&&(after===null||kind!=='day'&&nonnegative(after)&&nonnegative(revision))&&
    Number.isInteger(limit)&&limit>=1&&limit<=30&&(revision===null||nonnegative(revision)),400,'invalid-ledger-query','締め済み伝票の取得条件を確認してください。');
  return {date,kind,record,after,limit,revision,child};
}
const assertVersion=(current,requested)=>requireCondition(requested===null||current===requested,409,'ledger-updated','締め済み伝票が更新されました。最初から確認してください。');
const incomplete=()=>new ApiError(503,'ledger-incomplete','締め済み伝票の保存状態を確認してください。');
function parse(value){try{const parsed=JSON.parse(value);if(object(parsed))return parsed;}catch{}throw incomplete();}
function dayResponse(record){
  const value=parse(record.day_payload);if(value.date!==record.business_date||Object.hasOwn(value,'ticketSnapshots')||
    ![0,1].includes(record.snapshot_present)||![record.visit_count,record.cancellation_count].every(count=>Number.isSafeInteger(count)&&count>=0)||
    record.snapshot_present===0&&record.visit_count!==0)throw incomplete();
  return {day:value,ticketSnapshotsPresent:record.snapshot_present===1,visitCount:record.visit_count,cancellationCount:record.cancellation_count};
}
function recordResponse(record,kind){
  if(kind==='tickets'){
    const ticket=parse(record.ticket_payload),cancellation=record.cancellation_payload===null?null:parse(record.cancellation_payload);
    if(ticket.id!==record.ticket_id||arrayFields.some(field=>Object.hasOwn(ticket,field))||integer(ticket.settlement?.total)!==record.total_yen||
      integer(ticket.number)!==record.ticket_number||text(ticket.status)!==record.status||integer(ticket.settlementRevision)!==record.settlement_revision||
      !Number.isInteger(record.array_mask)||record.array_mask<0||record.array_mask>7||[record.line_count,record.payment_count,record.deposit_count]
        .some((count,index)=>!Number.isSafeInteger(count)||count<0||!(record.array_mask&(1<<index))&&count!==0)||
      (record.record_kind==='visit'&&(record.record_id!==ticket.id||cancellation!==null))||
      (record.record_kind==='cancellation'&&(cancellation?.id!==record.record_id||cancellation.ticketId!==ticket.id||Object.hasOwn(cancellation,'receipt'))))throw incomplete();
    return {ordinal:record.ordinal,kind:record.record_kind,recordId:record.record_id,ticketId:record.ticket_id,number:record.ticket_number,status:record.status,
      settlementRevision:record.settlement_revision,totalYen:record.total_yen,arrays:{lines:Boolean(record.array_mask&1),payments:Boolean(record.array_mask&2),deposits:Boolean(record.array_mask&4)},
      counts:{lines:record.line_count,payments:record.payment_count,deposits:record.deposit_count},ticket,cancellation};
  }
  if(kind==='lines'){
    const line=parse(hydrateArchiveLinePayload(record.resolved_line_payload??record.line_payload));if(line.id!==record.line_id||integer(line.total)!==record.total_yen||text(line.menuId)!==record.menu_id||
      integer(line.quantity)!==record.quantity||integer(line.price)!==record.unit_price_yen||integer(line.cancelledAt)!==record.cancelled_at)throw incomplete();
    return {ordinal:record.ordinal,lineId:record.line_id,menuId:record.menu_id,quantity:record.quantity,unitPriceYen:record.unit_price_yen,totalYen:record.total_yen,cancelledAt:record.cancelled_at,line};
  }
  const tender=parse(record.tender_payload);if((tender.id??null)!==record.tender_id||integer(tender.amount)!==record.amount_yen||
    text(tender.method)!==record.method||integer(tender.cardFee)!==record.card_fee_yen)throw incomplete();
  return {ordinal:record.ordinal,tenderId:record.tender_id,method:record.method,amountYen:record.amount_yen,cardFeeYen:record.card_fee_yen,tender};
}
// Exact selected payroll source: preserve original day and visit order, including
// settlement allocations and rotation intervals. Dated payroll never consumes
// lines or tenders. The existing engine handles legacy summary-only days.
export function projectPayrollClosedDays(rows,dates){
  const groups=new Map(),seenVisitIds=new Set();
  // A syntactically valid ticket header can still lose an allocation. When
  // both historical sources are complete, compare the saved day aggregate
  // against the exact settlement allocations; do not accept a false zero.
  function compareAllocations(day,visits){
    const paid=visits.filter(row=>['paid','departed'].includes(row.status));
    if(!Array.isArray(day.commission)||day.tickets!==paid.length||paid.some(row=>!Array.isArray(row.settlement?.commission)))return;
    function totals(entries){
      const result=new Map();
      for(const items of entries){
        const seen=new Set();
        for(const row of items){
          const pointUnits=Math.round(row?.points*1000);
          if(typeof row?.castId!=='string'||!row.castId||row.castId.length>128||seen.has(row.castId)||!Number.isSafeInteger(row.amount)||row.amount<0||
            !Number.isFinite(row.points)||!Number.isSafeInteger(pointUnits)||pointUnits<0)throw incomplete();
          seen.add(row.castId);const total=result.get(row.castId)??[0,0];
          total[0]+=row.amount;total[1]+=pointUnits;
          if(!total.every(Number.isSafeInteger))throw incomplete();result.set(row.castId,total);
        }
      }
      return result;
    }
    const declared=totals([day.commission]),recorded=totals(paid.map(row=>row.settlement.commission));
    if(declared.size!==recorded.size||[...declared].some(([id,[amount,points]])=>amount!==recorded.get(id)?.[0]||points!==recorded.get(id)?.[1]))throw incomplete();
  }
  try{
    if(new Set(dates).size!==dates.length||!dates.every(isReportDate))throw incomplete();
    for(const row of rows){
      if(!['days','tickets'].includes(row.kind)||!dates.includes(row.date))throw incomplete();
      const columns=tables[row.kind].columns,values=JSON.parse(row.payload);
      if(!Array.isArray(values)||values.length!==columns.length)throw incomplete();
      const raw=Object.fromEntries(columns.map((column,i)=>[column,values[i]]));
      if(raw.business_date!==row.date)throw incomplete();
      const group=groups.get(row.date)??{header:null,records:new Map()};groups.set(row.date,group);
      if(row.kind==='days'){
        if(group.header)throw incomplete();group.header=dayResponse(raw);
      }else{
        const record=recordResponse(raw,'tickets');
        if(!Number.isSafeInteger(record.ordinal)||record.ordinal<0||group.records.has(record.ordinal))throw incomplete();
        group.records.set(record.ordinal,record);
      }
    }
    if(groups.size!==dates.length)throw incomplete();
    return dates.map(date=>{
      const group=groups.get(date),header=group?.header;
      if(!header||group.records.size!==header.visitCount+header.cancellationCount)throw incomplete();
      const visits=[];
      for(let i=0;i<group.records.size;i++){
        const record=group.records.get(i),kind=i<header.visitCount?'visit':'cancellation';
        if(!record||record.kind!==kind)throw incomplete();
        if(kind==='visit'){
          if(seenVisitIds.has(record.ticketId))throw incomplete();
          seenVisitIds.add(record.ticketId);visits.push(record.ticket);
        }
      }
      if(header.ticketSnapshotsPresent){compareAllocations(header.day,visits);header.day.ticketSnapshots=visits;}
      return header.day;
    });
  }catch(error){if(error instanceof ApiError)throw error;throw incomplete();}
}

// Accounting consumes frozen settlement/tax and actual tender evidence, not
// mutable catalogue prices or ordered item lines. Check every selected header
// and payment/deposit ordinal. For cancellation duplicates compare the
// canonical journal's header and tenders without reading unrelated lines.
export function projectAccountingClosedDays(rows,dates,{cashOnly=false,cancellations=[]}={}){
  const fail=()=>incomplete(),dateSet=new Set(dates),groups=new Map();
  const stable=value=>Array.isArray(value)?value.map(stable):object(value)?Object.fromEntries(Object.keys(value).sort().map(key=>[key,stable(value[key])])):value;
  const equal=(a,b)=>JSON.stringify(stable(a))===JSON.stringify(stable(b));
  const withoutLines=({lines,...rest})=>rest;
  try{
    if(dateSet.size!==dates.length||!dates.every(isReportDate))throw fail();
    for(const row of rows){
      if(!dateSet.has(row.date)||!['days',...(!cashOnly?['tickets','tenders']:[])].includes(row.kind))throw fail();
      const columns=tables[row.kind].columns,values=JSON.parse(row.payload);
      if(!Array.isArray(values)||values.length!==columns.length)throw fail();
      const raw=Object.fromEntries(columns.map((column,i)=>[column,values[i]]));
      if(raw.business_date!==row.date)throw fail();
      const group=groups.get(row.date)??{header:null,records:new Map(),children:[]};groups.set(row.date,group);
      if(row.kind==='days'){if(group.header)throw fail();group.header=dayResponse(raw);}
      else if(row.kind==='tickets'){
        const item=recordResponse(raw,'tickets');
        if(!Number.isSafeInteger(item.ordinal)||item.ordinal<0||group.records.has(item.ordinal))throw fail();
        group.records.set(item.ordinal,{...item,payments:new Map(),deposits:new Map()});
      }else group.children.push(raw);
    }
    if(groups.size!==dateSet.size)throw fail();
    const canonical=new Map(cancellations.filter(row=>dateSet.has(row.date)).map(row=>[row.id,row]));
    if(canonical.size!==cancellations.filter(row=>dateSet.has(row.date)).length)throw fail();
    const ticketIds=new Set();
    const result=dates.map(date=>{
      const group=groups.get(date),header=group?.header;
      if(!header)throw fail();
      if(cashOnly)return header.day;
      if(!header.ticketSnapshotsPresent||group.records.size!==header.visitCount+header.cancellationCount)throw fail();
      for(const raw of group.children){
        const record=group.records.get(raw.record_ordinal),key=raw.tender_kind==='payment'?'payments':raw.tender_kind==='deposit'?'deposits':null,child=recordResponse(raw,'tenders');
        if(!record||!key||!Number.isSafeInteger(child.ordinal)||child.ordinal<0||child.ordinal>=record.counts[key]||record[key].has(child.ordinal))throw fail();
        record[key].set(child.ordinal,child.tender);
      }
      const visits=[];
      for(let ordinal=0;ordinal<group.records.size;ordinal++){
        const record=group.records.get(ordinal);
        if(!record||record.kind!==(ordinal<header.visitCount?'visit':'cancellation'))throw fail();
        const ticket=record.ticket;
        for(const key of ['payments','deposits']){
          const children=record[key];if(children.size!==record.counts[key])throw fail();
          const ids=[...children.values()].map(row=>row.id).filter(id=>id!=null);if(new Set(ids).size!==ids.length)throw fail();
          if(record.arrays[key])ticket[key]=Array.from({length:children.size},(_,i)=>{const child=children.get(i);if(!child)throw fail();return child;});
        }
        if(record.kind==='visit'){
          if(ticketIds.has(ticket.id))throw fail();ticketIds.add(ticket.id);
          if(['paid','departed'].includes(ticket.status)&&(!record.arrays.payments||!record.arrays.deposits||!Number.isSafeInteger(record.totalYen)||record.totalYen<0))throw fail();
          visits.push(ticket);
        }else{
          const original=canonical.get(record.recordId);
          if(!original||original.date!==date||!equal(record.cancellation,((({receipt,...rest})=>rest)(original)))
            ||!equal(ticket,withoutLines(original.receipt))||record.arrays.lines!==Array.isArray(original.receipt.lines)
            ||record.counts.lines!==(original.receipt.lines??[]).length)throw fail();
          canonical.delete(record.recordId);
        }
      }
      const settled=visits.filter(ticket=>['paid','departed'].includes(ticket.status));
      const total=settled.reduce((sum,ticket)=>sum+ticket.settlement.total,0);
      if(!Number.isSafeInteger(total)||header.day.tickets!==settled.length||header.day.sales!==total)throw fail();
      return {...header.day,ticketSnapshots:visits};
    });
    if(!cashOnly&&canonical.size)throw fail();
    return result;
  }catch(error){if(error instanceof ApiError)throw error;throw fail();}
}

// Authoritative V3 history is opt-in: preserve the full closed-day array in
// V2 whenever a legacy record cannot be represented without loss. Cancellation
// records remain canonical in their original top-level array for now.
export function normalizableClosedHistory(state){
  const {entries,invalidDays}=locateDays(state);
  return invalidDays===0&&entries.size>0&&[...entries.values()].every(entry=>normalizeClosedLedgerDay(entry)!==null);
}

// Reassemble V3 rows from the *same* SQL snapshot as the state manifest.
// Validate every tuple against its typed columns and reject missing/extra rows.
export function reconstructClosedHistory(rows,dates){
  try{
    if(!Array.isArray(dates)||new Set(dates).size!==dates.length||!dates.every(isReportDate))throw incomplete();
    const groups=new Map();
    const objectRows=(key)=>{
      const table=tables[key],list=rows.filter(row=>row.row_kind===key).map(row=>{
        const values=JSON.parse(row.payload);if(!Array.isArray(values)||values.length!==table.columns.length)throw incomplete();
        return Object.fromEntries(table.columns.map((column,index)=>[column,values[index]]));
      });return list;
    };
    if(rows.some(row=>!Object.hasOwn(tables,row.row_kind)))throw incomplete();
    for(const row of objectRows('days')){
      const header=dayResponse(row),date=row.business_date;
      if(!dates.includes(date)||groups.has(date))throw incomplete();
      groups.set(date,{header,records:new Map()});
    }
    if(groups.size!==dates.length)throw incomplete();
    for(const row of objectRows('tickets')){
      const group=groups.get(row.business_date),record=recordResponse(row,'tickets');
      if(!group||!Number.isSafeInteger(record.ordinal)||record.ordinal<0||record.ordinal>=group.header.visitCount+group.header.cancellationCount||group.records.has(record.ordinal))throw incomplete();
      if(record.kind!==(record.ordinal<group.header.visitCount?'visit':'cancellation'))throw incomplete();
      const children={lines:new Map(),payments:new Map(),deposits:new Map()};group.records.set(record.ordinal,{...record,children});
    }
    function putChild(row,kind){
      const record=groups.get(row.business_date)?.records.get(row.record_ordinal),child=recordResponse(row,kind),children=record?.children[kind];
      if(!children||!Number.isSafeInteger(child.ordinal)||child.ordinal<0||child.ordinal>=record.counts[kind]||children.has(child.ordinal))throw incomplete();
      children.set(child.ordinal,kind==='lines'?child.line:child.tender);
    }
    for(const row of objectRows('lines'))putChild(row,'lines');
    for(const row of objectRows('tenders')){if(!['payment','deposit'].includes(row.tender_kind))throw incomplete();putChild(row,row.tender_kind==='payment'?'payments':'deposits');}
    const closedDays=[],cancellations=[];
    for(const date of dates){
      const group=groups.get(date),{header,records}=group,visits=[];
      if(records.size!==header.visitCount+header.cancellationCount)throw incomplete();
      for(let ordinal=0;ordinal<records.size;ordinal++){
        const record=records.get(ordinal);if(!record)throw incomplete();
        const ticket=record.ticket;
        for(const name of arrayFields){const children=record.children[name];if(children.size!==record.counts[name])throw incomplete();
          if(record.arrays[name]){ticket[name]=Array.from({length:children.size},(_,index)=>{const value=children.get(index);if(!value)throw incomplete();return value;});}}
        if(record.kind==='visit')visits.push(ticket);else cancellations.push({...record.cancellation,receipt:ticket});
      }
      if(header.ticketSnapshotsPresent)header.day.ticketSnapshots=visits;
      closedDays.push(header.day);
    }
    return {closedDays,cancellations};
  }catch(error){if(error instanceof ApiError)throw error;throw incomplete();}
}

// The operational cancellation and its closed-day copy must agree. Period
// exports may omit line extensions that are preserved in the full archive.
export function closedHistoryCancellationsMatch(state,reconstructed,{omitLineExtensions=false}={}){
  const dates=new Set(state.closedDays.map(({date})=>date));
  const canonical=(state.cancelledSettlements??[]).filter(row=>dates.has(row.date));
  const expected=new Map(canonical.map(row=>[row.date+'\n'+row.id,row]));
  const sorted=value=>Array.isArray(value)?value.map(sorted):object(value)?Object.fromEntries(Object.keys(value).sort().map(key=>[key,sorted(value[key])])):value;
  const comparable=row=>omitLineExtensions&&Array.isArray(row.receipt?.lines)
    ?{...row,receipt:{...row.receipt,lines:row.receipt.lines.map(({legacyExtension,...line})=>line)}}:row;
  return expected.size===canonical.length&&reconstructed.length===canonical.length&&reconstructed.every(row=>{
    const key=row.date+'\n'+row.id,result=expected.has(key)&&JSON.stringify(sorted(comparable(expected.get(key))))===JSON.stringify(sorted(row));expected.delete(key);return result;
  });
}

function page(rows,query,expectedCount){
  const start=(query.after??-1)+1;
  if(!Number.isSafeInteger(expectedCount)||expectedCount<0||rows.length!==Math.min(query.limit+1,Math.max(0,expectedCount-start))||
    rows.some((row,index)=>row.ordinal!==start+index))throw incomplete();
  const records=[];let size=0;
  for(const row of rows.slice(0,query.limit)){
    const record=recordResponse(row,query.kind),length=bytes(JSON.stringify(record))+1;
    if(records.length&&size+length>pageBytes)break;
    records.push(record);size+=length;
  }
  return {records,nextAfter:rows.length>records.length?records.at(-1).ordinal:null};
}
function rowObjects(table,values){return values.map(row=>Object.fromEntries(table.columns.map((column,index)=>[column,row[index]])));}
function canonicalPage(state,query){
  const located=locateDays(state),entry=located.entries.get(query.date);
  if(!entry){
    requireCondition(!(state.closedDays??[]).some(day=>day?.date===query.date),422,'ledger-unavailable','旧データに重複営業日があるため伝票を分割できません。');
    throw new ApiError(404,'ledger-day-not-found','締め済み営業日が見つかりません。');
  }
  const normalized=normalizeClosedLedgerDay(entry);
  requireCondition(normalized,422,'ledger-unavailable','旧データの識別情報または容量を確認してください。元の会計データは保持されています。');
  if(query.kind==='day')return dayResponse(rowObjects(tables.days,normalized.days)[0]);
  if(query.child)requireCondition(normalized.tickets[query.record],404,'ledger-ticket-not-found','締め済み伝票が見つかりません。');
  const key=query.kind==='tickets'?'tickets':query.kind==='lines'?'lines':'tenders';
  const rows=rowObjects(tables[key],normalized[key]).filter(row=>(query.after===null||row.ordinal>query.after)&&
    (!query.child||row.record_ordinal===query.record)&&(key!=='tenders'||row.tender_kind===(query.kind==='payments'?'payment':'deposit'))).slice(0,query.limit+1);
  const count=query.child?normalized.tickets[query.record][query.kind==='lines'?10:query.kind==='payments'?11:12]:normalized.tickets.length;
  return page(rows,query,count);
}

// Scope, revision fence, and page rows are selected in a single authorized SQL
// snapshot. No canonical sections or unrelated ticket entities are joined on
// the usual indexed path. A stale projection uses an independently authorized
// canonical read, with the same bounds and exact entity shape.
export async function readClosedLedger(db,actor,storeId,input,canonical){
  const query=filters(input),{date,kind,record,after,limit,revision,child}=query;
  const base=`WITH access AS (SELECT s.id,s.revision,m.role,p.source_revision,p.ledger_revision,p.format_version,p.omitted_days FROM np_stores s
    JOIN np_store_access m ON m.store_id=s.id AND m.uid=? LEFT JOIN np_closed_ledger_projection p ON p.store_id=s.id WHERE s.id=?)`;
  const dayJoin=`LEFT JOIN np_closed_ledger_days d ON d.store_id=a.id AND d.business_date=? AND a.role='admin'
    AND a.source_revision=a.revision AND a.format_version=1 AND (? IS NULL OR a.ledger_revision=?)`;
  let sql,args=[actor.uid,storeId,date,revision,revision];
  if(kind==='day')sql=`${base} SELECT a.*,d.business_date AS found,d.* FROM access a ${dayJoin}`;
  else if(kind==='tickets'){
    sql=`${base} SELECT a.*,d.business_date AS found,d.visit_count+d.cancellation_count AS expected_count,t.* FROM access a ${dayJoin}
      LEFT JOIN np_closed_ledger_tickets t ON t.store_id=d.store_id AND t.business_date=d.business_date AND (? IS NULL OR t.ordinal>?) ORDER BY t.ordinal LIMIT ?`;
    args.push(after,after,limit+1);
  }else{
    const isLine=kind==='lines',table=isLine?tables.lines:tables.tenders;
    const count=kind==='lines'?'line_count':kind==='payments'?'payment_count':'deposit_count';
    sql=`${base} SELECT a.*,d.business_date AS found,t.ordinal AS record_found,t.${count} AS expected_count,r.*${isLine?','+archiveLinePayloadSql('r')+' AS resolved_line_payload':''} FROM access a ${dayJoin}
      LEFT JOIN np_closed_ledger_tickets t ON t.store_id=d.store_id AND t.business_date=d.business_date AND t.ordinal=?
      LEFT JOIN ${table.name} r ON r.store_id=t.store_id AND r.business_date=t.business_date AND r.record_ordinal=t.ordinal
        ${isLine?'':'AND r.tender_kind=?'} AND (? IS NULL OR r.ordinal>?) ORDER BY r.ordinal LIMIT ?`;
    args.push(record,...(isLine?[]:[kind==='payments'?'payment':'deposit']),after,after,limit+1);
  }
  const rows=await readRows(db,sql,...args),access=rows[0];
  requireCondition(access,403,'store-access','この店舗へのアクセス権がありません。');
  requireCondition(access.role==='admin',403,'forbidden','店舗管理者の権限が必要です。');
  const fresh=access.source_revision===access.revision&&access.format_version===formatVersion;
  if(fresh)assertVersion(access.ledger_revision,revision);
  if(!fresh||(!access.found&&access.omitted_days>0)){
    const current=await canonical();assertVersion(current.revision,revision);
    return {source:'canonical-fallback',revision:current.revision,date,kind,...canonicalPage(current.state,query)};
  }
  requireCondition(access.found,404,'ledger-day-not-found','締め済み営業日が見つかりません。');
  if(child)requireCondition(access.record_found!==null,404,'ledger-ticket-not-found','締め済み伝票が見つかりません。');
  return {source:'indexed',revision:access.ledger_revision,date,kind,...(kind==='day'?dayResponse(access):page(rows.filter(row=>row.ordinal!==null),query,access.expected_count))};
}
