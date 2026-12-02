import {prepared,readRows} from './db-queries.mjs';
import {ApiError,requireCondition} from './policy.mjs';
import {isReportDate} from '../docs/report-period.mjs';
const encoder=new TextEncoder(),byteLength=text=>encoder.encode(text).byteLength;
const format=1,entityMax=160_000,batchMax=180_000,pageMax=512_000;
const id=value=>typeof value==='string'&&/^[a-zA-Z0-9_.:-]{1,128}$/.test(value);
const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
const short=value=>typeof value==='string'&&value.length<=240&&!/[\u0000-\u001f]/.test(value)?value:null;
const integer=value=>Number.isSafeInteger(value)?value:null;
const check=(condition)=>{if(!condition)throw new Error('unsupported-inventory-ledger');};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const itemTable={name:'np_inventory_items',columns:['stock_id','archived','ordinal','name','unit','quantity_micros','minimum_micros','unit_cost_micros','value_micros','payload']};
const movementTable={name:'np_inventory_movements',columns:['movement_id','stock_id','ordinal','business_date','recorded_at','kind','quantity_micros','unit_cost_micros','value_change_micros','cost_micros','ticket_id','source_line_id','reverses_id','payload']};
export const inventoryLedgerTables={items:itemTable,movements:movementTable};
const projectionTable='np_inventory_projection';
export const inventoryLedgerRowKind='inventory-ledger';
// Snapshot branch for stores whose manifest externalized the movements array
// (V6): the ledger rows are canonical only while the projection fence matches
// the store revision, and the manifest marker keeps non-externalized stores
// from paying for the join. position carries the ordinal (oldest-first).
export function inventoryLedgerBranchSql(condition='1'){
 return `SELECT h.store_id,h.ordinal AS position,h.payload AS payload,'${inventoryLedgerRowKind}' AS row_kind FROM access a JOIN ${movementTable.name} h ON h.store_id=a.id AND (${condition}) AND a.inventory_source_revision=a.revision AND a.inventory_supported=1 AND a.inventory_format=1 WHERE EXISTS (SELECT 1 FROM np_state_chunks marker WHERE marker.store_id=a.id AND marker.position=0 AND marker.payload LIKE '%"external":"inventory-ledger"%')`;
}
export function inventoryLedgerReadSql(columns,condition='1'){
 return `UNION ALL SELECT ${columns},NULL AS section,h.position AS position,h.payload AS payload,h.row_kind AS row_kind FROM access a JOIN (${inventoryLedgerBranchSql(condition)}) h ON h.store_id=a.id`;
}
export function inventoryLedgerSqliteRows(sqlite,storeId){
 return sqlite.prepare(`SELECT payload FROM ${movementTable.name} WHERE store_id=? ORDER BY ordinal`).all(storeId).map(row=>({row_kind:inventoryLedgerRowKind,payload:row.payload}));
}
// Daily backups carry the ledger rows only for stores whose manifest has the
// external entry; every other store's rows remain a rebuildable projection.
export const inventoryLedgerBackupCondition=`EXISTS (SELECT 1 FROM np_state_chunks marker WHERE marker.store_id=? AND marker.position=0 AND marker.payload LIKE '%"external":"inventory-ledger"%')`;
// Preserve the engine's six decimal places without JS integer overflow. Large
// costs/values are exact signed decimal-unit strings; unsupported legacy
// precision remains in the original payload rather than being rounded silently.
export function inventoryMicros(value){
 if(typeof value!=='number'||!Number.isFinite(value))return null;
 const [mantissa,exp='0']=Math.abs(value).toString().split('e'),[whole,fraction='']=mantissa.split('.');
 const power=6+Number(exp)-fraction.length;if(Math.abs(power)>40)return null;
 let n=BigInt(whole+fraction);
 if(power>=0)n*=10n**BigInt(power);else{const divisor=10n**BigInt(-power);if(n%divisor)return null;n/=divisor;}
 if(value<0)n=-n;const out=n.toString();return out.length<=30?out:null;
}
function quantity(value){const units=inventoryMicros(value);if(units===null)return null;const n=Number(units);return Number.isSafeInteger(n)?n:null;}
function payload(record){const json=JSON.stringify(record);check(typeof json==='string'&&byteLength(json)<=entityMax);return json;}
function row(values){check(byteLength(JSON.stringify(values))+1<=batchMax-2);return values;}
function stockRow(item,archived,ordinal){check(object(item)&&id(item.id));return row([item.id,archived,ordinal,short(item.name),short(item.unit),quantity(item.quantity),quantity(item.minimum),inventoryMicros(item.unitCost),inventoryMicros(item.value),payload(item)]);}
function movementRow(movement,ordinal){check(object(movement)&&id(movement.id)&&id(movement.stockId)&&(movement.reversesId==null||id(movement.reversesId)));return row([movement.id,movement.stockId,ordinal,isReportDate(movement.date)?movement.date:null,integer(movement.at),short(movement.kind),quantity(movement.quantity),inventoryMicros(movement.unitCost),inventoryMicros(movement.valueChange),inventoryMicros(movement.cost),id(movement.ticketId)?movement.ticketId:null,id(movement.sourceLineId)?movement.sourceLineId:null,movement.reversesId??null,payload(movement)]);}
function items(state){
 check(Array.isArray(state.stock)&&(state.archivedStock===undefined||Array.isArray(state.archivedStock)));
 const result=[...state.stock.map((item,i)=>stockRow(item,0,i)),...(state.archivedStock??[]).map((item,i)=>stockRow(item,1,i))];
 check(new Set(result.map(row=>row[0])).size===result.length);return result;
}
function movementRows(state,itemRows){
 check(Array.isArray(state.movements));const knownItems=new Set(itemRows.map(row=>row[0])),knownMoves=new Map(),result=[];
 for(const [ordinal,movement] of [...state.movements].reverse().entries()){
  const row=movementRow(movement,ordinal),[movementId,stockId]=row;
  check(knownItems.has(stockId)&&!knownMoves.has(movementId)&&(!movement.reversesId||knownMoves.get(movement.reversesId)===stockId));
  knownMoves.set(movementId,stockId);result.push(row);
 }
 return result;
}
export function normalizeInventoryLedger(state){try{const stock=items(state);return {items:stock,movements:movementRows(state,stock)};}catch(error){if(error.message==='unsupported-inventory-ledger')return null;throw error;}}
function statementsForRows(db,storeId,table,rows,condition,args,upsert=false){
 if(!rows.length)return [];
 const statements=[];let pending=[],size=2;
 const flush=()=>{if(!pending.length)return;statements.push(prepared(db,`INSERT INTO ${table.name} (store_id,${table.columns.join(',')})
 SELECT ?,${table.columns.map((_,i)=>`json_extract(value,'$[${i}]')`).join(',')} FROM json_each(?) WHERE ${condition}
 ${upsert?`ON CONFLICT(store_id,stock_id) DO UPDATE SET ${table.columns.slice(1).map(name=>`${name}=excluded.${name}`).join(',')}`:''}`,storeId,`[${pending.join(',')}]`,...args));pending=[];size=2;};
 for(const values of rows){const data=JSON.stringify(values),length=byteLength(data)+1;if(pending.length&&(pending.length>=400||size+length>batchMax))flush();pending.push(data);size+=length;}flush();return statements;
}
const samePieces=(a,b)=>a?.length===b?.length&&(a??[]).every((value,i)=>value===b?.[i]);
function prefixAppend(before,after){
 if(!before?.length||!after?.length)return false;
 const index=before.length-1;return after.length>=before.length&&before.slice(0,index).every((value,i)=>value===after[i])&&before[index].endsWith(']')&&after[index].startsWith(before[index].slice(0,-1));
}
function marker(db,storeId,revision,ledgerRevision,supported,itemCount,movementCount,condition,args){return prepared(db,`INSERT INTO ${projectionTable} (store_id,source_revision,ledger_revision,format_version,supported,item_count,movement_count)
 SELECT ?,?,?,?,?,?,? WHERE ${condition} ON CONFLICT(store_id) DO UPDATE SET source_revision=excluded.source_revision,ledger_revision=excluded.ledger_revision,format_version=excluded.format_version,supported=excluded.supported,item_count=excluded.item_count,movement_count=excluded.movement_count`,storeId,revision,ledgerRevision,format,supported?1:0,itemCount,movementCount,...args);}
function incrementalStatements(db,storeId,condition,args,revision,oldItems,newItems,oldMoves,newMoves){
 const changed=newItems.filter((value,i)=>!same(value,oldItems[i]));const movements=[];
 const stockIds=new Set(newItems.map(row=>row[0])),newIds=new Map();
 for(const [index,movement] of [...newMoves.slice(0,newMoves.length-oldMoves.length)].reverse().entries()){
  const row=movementRow(movement,oldMoves.length+index);check(stockIds.has(row[1])&&!newIds.has(row[0]));
  if(movement.reversesId)check((newIds.get(movement.reversesId)??oldMoves.find(m=>m.id===movement.reversesId)?.stockId)===row[1]);
  newIds.set(row[0],row[1]);movements.push(row);
 }
 return [...statementsForRows(db,storeId,itemTable,changed,condition,args,true),...statementsForRows(db,storeId,movementTable,movements,condition,args),marker(db,storeId,revision,revision,true,newItems.length,newMoves.length,condition,args)];
}
function rebuildStatements(db,storeId,next,revision,condition,args){
 const normalized=normalizeInventoryLedger(next);
 const statements=[prepared(db,`DELETE FROM ${movementTable.name} WHERE store_id=? AND ${condition}`,storeId,...args),prepared(db,`DELETE FROM ${itemTable.name} WHERE store_id=? AND ${condition}`,storeId,...args)];
 if(normalized){statements.push(...statementsForRows(db,storeId,itemTable,normalized.items,condition,args),...statementsForRows(db,storeId,movementTable,normalized.movements,condition,args));}
 statements.push(marker(db,storeId,revision,revision,Boolean(normalized),normalized?.items.length??0,normalized?.movements.length??0,condition,args));return statements;
}
// Incremental for normal prepend-only orders: stable oldest-first canonical
// chunks prove previous movement content is unchanged, independent of a
// caller's command type. Structural stock changes rebuild the projection.
export function movementLedgerStatements(db,storeId,next,previous,storage,previousStorage,revision,condition,args){
 const old=previousStorage?.inventoryLedger;
 const fresh=old?.sourceRevision===revision-1&&old.format===format&&Number.isSafeInteger(old.ledgerRevision)&&[0,1].includes(old.supported);
 const fields=storage.compareFields??storage.fields??new Map(),before=previousStorage?.compareFields??previousStorage?.fields??new Map();
 if(previousStorage?.inventoryNormalized===true){
  // Section pieces no longer carry movements, so the piece comparisons below
  // cannot see movement changes. Decide from the reconstructed state instead:
  // the previous movements were rebuilt from these very ledger rows under the
  // projection fence, so an exact state comparison is the append proof.
  if(fresh){
   const stockSame=['stock','archivedStock'].every(key=>samePieces(fields.get(key),before.get(key)));
   if(stockSame&&same(previous.movements,next.movements))return [prepared(db,`UPDATE ${projectionTable} SET source_revision=? WHERE store_id=? AND ${condition}`,revision,storeId,...args)];
   if(old.supported===1)try{
    const oldItems=items(previous),newItems=items(next),oldMoves=previous.movements,newMoves=next.movements;
    const sameLayout=oldItems.length===newItems.length&&oldItems.every((value,i)=>value.slice(0,3).every((cell,j)=>cell===newItems[i][j]));
    const append=newMoves.length>=oldMoves.length&&same(oldMoves,newMoves.slice(newMoves.length-oldMoves.length));
    if(sameLayout&&append&&old.itemCount===oldItems.length&&old.movementCount===oldMoves.length)
     return incrementalStatements(db,storeId,condition,args,revision,oldItems,newItems,oldMoves,newMoves);
   }catch(error){if(error.message!=='unsupported-inventory-ledger')throw error;}
  }
  return rebuildStatements(db,storeId,next,revision,condition,args);
 }
 const unchanged=fresh&&['stock','archivedStock','movements'].every(key=>samePieces(fields.get(key),before.get(key)));
 if(unchanged)return [prepared(db,`UPDATE ${projectionTable} SET source_revision=? WHERE store_id=? AND ${condition}`,revision,storeId,...args)];
 if(fresh&&old.supported===1)try{
  const oldItems=items(previous),newItems=items(next),oldMoves=previous.movements,newMoves=next.movements;
  const sameLayout=oldItems.length===newItems.length&&oldItems.every((value,i)=>value.slice(0,3).every((cell,j)=>cell===newItems[i][j]));
  const added=newMoves.length-oldMoves.length;
  const append=added===0&&samePieces(before.get('movements'),fields.get('movements'))||added>0&&prefixAppend(before.get('movements'),fields.get('movements'));
  if(sameLayout&&append&&old.itemCount===oldItems.length&&old.movementCount===oldMoves.length){
   return incrementalStatements(db,storeId,condition,args,revision,oldItems,newItems,oldMoves,newMoves);
  }
 }catch(error){if(error.message!=='unsupported-inventory-ledger')throw error;}
 return rebuildStatements(db,storeId,next,revision,condition,args);
}
export function rebuildInventoryLedger(sqlite,storeId,state,revision){
 if(revision===0)return;
 const normalized=normalizeInventoryLedger(state);
 if(normalized)for(const [key,table] of Object.entries(inventoryLedgerTables)){
  const insert=sqlite.prepare(`INSERT INTO ${table.name} (store_id,${table.columns.join(',')}) VALUES (?,${table.columns.map(()=>'?').join(',')})`);for(const row of normalized[key])insert.run(storeId,...row);
  const actual=sqlite.prepare(`SELECT ${table.columns.join(',')} FROM ${table.name} WHERE store_id=? ORDER BY ${key==='items'?'archived,ordinal':'ordinal'}`).all(storeId).map(row=>table.columns.map(name=>row[name]));check(same(actual,normalized[key]));
 }
 sqlite.prepare(`INSERT INTO ${projectionTable} (store_id,source_revision,ledger_revision,format_version,supported,item_count,movement_count) VALUES (?,?,?,?,?,?,?)`).run(storeId,revision,revision,format,normalized?1:0,normalized?.items.length??0,normalized?.movements.length??0);
}
const incomplete=()=>new ApiError(503,'inventory-ledger-incomplete','分割在庫履歴の保存状態を確認してください。');
function pageRow(record){
 try{const raw=JSON.parse(record.payload),actual=movementRow(raw,record.ordinal);if(!same(actual,movementTable.columns.map(key=>record[key])))throw incomplete();return {ordinal:record.ordinal,movement:raw};}catch{throw incomplete();}
}
export async function readInventoryLedger(db,actor,storeId,{stockId=null,start=null,end=null,before=null,revision=null,limit=30}={}){
 const validNumber=value=>Number.isSafeInteger(value)&&value>=0;
 requireCondition((stockId===null||id(stockId))&&(start===null||isReportDate(start))&&(end===null||isReportDate(end))&&(!start||!end||start<=end)
 &&(before===null||validNumber(before)&&validNumber(revision))&&(revision===null||validNumber(revision))&&Number.isSafeInteger(limit)&&limit>=1&&limit<=30,400,'invalid-inventory-query','在庫履歴の検索条件を確認してください。');
 const rows=await readRows(db,`WITH access AS (SELECT s.id,s.revision,m.role,p.source_revision,p.ledger_revision,p.format_version,p.supported,p.movement_count FROM np_stores s
 JOIN np_store_access m ON m.store_id=s.id AND m.uid=? LEFT JOIN ${projectionTable} p ON p.store_id=s.id WHERE s.id=?)
 SELECT a.*,r.* FROM access a LEFT JOIN ${movementTable.name} r ON r.store_id=a.id AND a.role='admin' AND a.source_revision=a.revision AND a.supported=1 AND a.format_version=1
 AND (? IS NULL OR a.ledger_revision=?) AND (? IS NULL OR r.stock_id=?) AND (? IS NULL OR r.business_date>=?) AND (? IS NULL OR r.business_date<=?) AND (? IS NULL OR r.ordinal<?)
 ORDER BY r.ordinal DESC LIMIT ?`,actor.uid,storeId,revision,revision,stockId,stockId,start,start,end,end,before,before,limit+1);
 const access=rows[0];requireCondition(access,403,'store-access','この店舗へのアクセス権がありません。');requireCondition(access.role==='admin',403,'forbidden','店舗管理者の権限が必要です。');
 if(access.source_revision!==access.revision||access.format_version!==format||access.supported!==1)return {source:'unavailable',revision:null,records:[],nextBefore:null};
 requireCondition(revision===null||access.ledger_revision===revision,409,'inventory-ledger-updated','在庫履歴が更新されました。最初から確認してください。');
 const found=rows.filter(row=>row.movement_id!==null&&row.movement_id!==undefined);
 if(!stockId&&!start&&!end){const head=before??access.movement_count;requireCondition(head<=access.movement_count,400,'invalid-inventory-query','在庫履歴の表示位置を確認してください。');if(found.length!==Math.min(limit+1,head)||found.some((row,i)=>row.ordinal!==head-i-1))throw incomplete();}
 const records=[];let size=0;for(const record of found.slice(0,limit)){const item=pageRow(record),length=byteLength(JSON.stringify(item))+1;if(records.length&&size+length>pageMax)break;size+=length;records.push(item);}
 return {source:'indexed',revision:access.ledger_revision,records,nextBefore:found.length>records.length?records.at(-1).ordinal:null,movementCount:access.movement_count};
}
