import {prepared} from './db-queries.mjs';
import {isValidCashMovement} from '../docs/cash-ledger.mjs';
import {isReportDate} from '../docs/report-period.mjs';
const encoder=new TextEncoder(),byteLength=text=>encoder.encode(text).byteLength;
const format=1,entityMax=160_000,batchMax=180_000;
const check=(condition)=>{if(!condition)throw new Error('unsupported-cash-ledger');};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const movementTable={name:'np_cash_movements',columns:['movement_id','ordinal','business_date','recorded_at','kind','payload']};
export const cashLedgerTables={movements:movementTable};
const projectionTable='np_cash_projection';
export const cashLedgerRowKind='cash-ledger';
// Snapshot branch for stores whose manifest externalized the cashMovements
// array (V7): the ledger rows are canonical only while the projection fence
// matches the store revision, and the manifest marker keeps non-externalized
// stores from paying for the join. position carries the ordinal, and both the
// state array and the rows are oldest-first.
export function cashLedgerBranchSql(condition='1'){
 return `SELECT h.store_id,h.ordinal AS position,h.payload AS payload,'${cashLedgerRowKind}' AS row_kind FROM access a JOIN ${movementTable.name} h ON h.store_id=a.id AND (${condition}) AND a.cash_source_revision=a.revision AND a.cash_supported=1 AND a.cash_format=1 WHERE EXISTS (SELECT 1 FROM np_state_chunks marker WHERE marker.store_id=a.id AND marker.position=0 AND marker.payload LIKE '%"external":"cash-ledger"%')`;
}
export function cashLedgerReadSql(columns,condition='1'){
 return `UNION ALL SELECT ${columns},NULL AS section,h.position AS position,h.payload AS payload,h.row_kind AS row_kind FROM access a JOIN (${cashLedgerBranchSql(condition)}) h ON h.store_id=a.id`;
}
export function cashLedgerSqliteRows(sqlite,storeId){
 return sqlite.prepare(`SELECT payload FROM ${movementTable.name} WHERE store_id=? ORDER BY ordinal`).all(storeId).map(row=>({row_kind:cashLedgerRowKind,payload:row.payload}));
}
// Daily backups carry the ledger rows only for stores whose manifest has the
// external entry; every other store's rows remain a rebuildable projection.
export const cashLedgerBackupCondition=`EXISTS (SELECT 1 FROM np_state_chunks marker WHERE marker.store_id=? AND marker.position=0 AND marker.payload LIKE '%"external":"cash-ledger"%')`;
function payload(record){const json=JSON.stringify(record);check(typeof json==='string'&&byteLength(json)<=entityMax);return json;}
function movementRow(movement,ordinal){
 check(isValidCashMovement(movement));
 return [movement.id,ordinal,isReportDate(movement.date)?movement.date:null,Number.isSafeInteger(movement.at)?movement.at:null,movement.kind,payload(movement)];
}
export function normalizeCashLedger(state){
 try{
  check(Array.isArray(state.cashMovements));
  const seen=new Set(),rows=[];
  for(const [ordinal,movement] of state.cashMovements.entries()){
   const row=movementRow(movement,ordinal);check(!seen.has(row[0]));seen.add(row[0]);rows.push(row);
  }
  return {movements:rows};
 }catch(error){if(error.message==='unsupported-cash-ledger')return null;throw error;}
}
function statementsForRows(db,storeId,table,rows,condition,args){
 if(!rows.length)return [];
 const statements=[];let pending=[],size=2;
 const flush=()=>{if(!pending.length)return;statements.push(prepared(db,`INSERT INTO ${table.name} (store_id,${table.columns.join(',')})
 SELECT ?,${table.columns.map((_,i)=>`json_extract(value,'$[${i}]')`).join(',')} FROM json_each(?) WHERE ${condition}`,storeId,`[${pending.join(',')}]`,...args));pending=[];size=2;};
 for(const values of rows){const data=JSON.stringify(values),length=byteLength(data)+1;if(pending.length&&(pending.length>=400||size+length>batchMax))flush();pending.push(data);size+=length;}flush();return statements;
}
function marker(db,storeId,revision,ledgerRevision,supported,movementCount,condition,args){return prepared(db,`INSERT INTO ${projectionTable} (store_id,source_revision,ledger_revision,format_version,supported,movement_count)
 SELECT ?,?,?,?,?,? WHERE ${condition} ON CONFLICT(store_id) DO UPDATE SET source_revision=excluded.source_revision,ledger_revision=excluded.ledger_revision,format_version=excluded.format_version,supported=excluded.supported,movement_count=excluded.movement_count`,storeId,revision,ledgerRevision,format,supported?1:0,movementCount,...args);}
function rebuildStatements(db,storeId,next,revision,condition,args){
 const normalized=normalizeCashLedger(next);
 const statements=[prepared(db,`DELETE FROM ${movementTable.name} WHERE store_id=? AND ${condition}`,storeId,...args)];
 if(normalized)statements.push(...statementsForRows(db,storeId,movementTable,normalized.movements,condition,args));
 statements.push(marker(db,storeId,revision,revision,Boolean(normalized),normalized?.movements.length??0,condition,args));return statements;
}
// Cash records are only ever appended or edited in place under the same id,
// so the diff is decided from the reconstructed states: unchanged keeps the
// rows, a pure oldest-first prefix plus appended tail inserts incrementally,
// and anything else (an amend/void correction) rebuilds this one table.
export function cashMovementStatements(db,storeId,next,previous,storage,previousStorage,revision,condition,args){
 const old=previousStorage?.cashLedger;
 const fresh=old?.sourceRevision===revision-1&&old.format===format&&Number.isSafeInteger(old.ledgerRevision)&&[0,1].includes(old.supported);
 const oldMoves=previous?.cashMovements??[],newMoves=next?.cashMovements??[];
 if(fresh&&same(oldMoves,newMoves))return [prepared(db,`UPDATE ${projectionTable} SET source_revision=? WHERE store_id=? AND ${condition}`,revision,storeId,...args)];
 if(fresh&&old.supported===1&&old.movementCount===oldMoves.length&&newMoves.length>=oldMoves.length&&same(oldMoves,newMoves.slice(0,oldMoves.length))){
  try{
   const seen=new Set(oldMoves.map(movement=>movement.id));
   const appended=newMoves.slice(oldMoves.length).map((movement,index)=>{
    const row=movementRow(movement,oldMoves.length+index);check(!seen.has(row[0]));seen.add(row[0]);return row;
   });
   return [...statementsForRows(db,storeId,movementTable,appended,condition,args),marker(db,storeId,revision,revision,true,newMoves.length,condition,args)];
  }catch(error){if(error.message!=='unsupported-cash-ledger')throw error;}
 }
 return rebuildStatements(db,storeId,next,revision,condition,args);
}
export function rebuildCashLedger(sqlite,storeId,state,revision){
 if(revision===0)return;
 const normalized=normalizeCashLedger(state);
 if(normalized){
  const insert=sqlite.prepare(`INSERT INTO ${movementTable.name} (store_id,${movementTable.columns.join(',')}) VALUES (?,${movementTable.columns.map(()=>'?').join(',')})`);
  for(const row of normalized.movements)insert.run(storeId,...row);
  const actual=sqlite.prepare(`SELECT ${movementTable.columns.join(',')} FROM ${movementTable.name} WHERE store_id=? ORDER BY ordinal`).all(storeId).map(row=>movementTable.columns.map(name=>row[name]));check(same(actual,normalized.movements));
 }
 sqlite.prepare(`INSERT INTO ${projectionTable} (store_id,source_revision,ledger_revision,format_version,supported,movement_count) VALUES (?,?,?,?,?,?)`).run(storeId,revision,revision,format,normalized?1:0,normalized?.movements.length??0);
}
