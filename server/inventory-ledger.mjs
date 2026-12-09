import {movementRelationSql,movementLogicalBytesSql,movementAttributesSql,movementSnapshotPayloadSql,decodeMovementSnapshotPayload,reconstructMovement,isMovementRelation,normalizeMovementAttributeStatements} from './inventory-movement-relations.mjs';
import {validInventorySummaryRange,inventoryCostKinds,finishInventorySummary} from '../docs/inventory-range-summary.mjs';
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
export function inventoryLedgerEntityReadSql(condition='1'){
 return `SELECT h.store_id,NULL AS section,h.ordinal AS position,${movementSnapshotPayloadSql('h',movementTable.columns)} AS payload,'${inventoryLedgerRowKind}' AS row_kind FROM access a JOIN ${movementTable.name} h ON h.store_id=a.id AND (${condition}) AND a.inventory_source_revision=a.revision AND a.inventory_supported=1 AND a.inventory_format=1 WHERE EXISTS (SELECT 1 FROM np_state_chunks marker WHERE marker.store_id=a.id AND marker.position=0 AND marker.payload LIKE '%"external":"inventory-ledger"%')`;
}
export function inventoryLedgerReadSql(columns,condition='1'){
 return `UNION ALL SELECT ${columns},NULL AS section,h.position,h.payload,h.row_kind FROM access a JOIN (${inventoryLedgerEntityReadSql(condition)}) h ON h.store_id=a.id`;
}
export function inventoryLedgerSqliteRows(sqlite,storeId){
 const rows=[];
 for(const record of sqlite.prepare(`SELECT h.*,${movementAttributesSql('h')} AS attributes_json FROM ${movementTable.name} h WHERE store_id=? ORDER BY ordinal`).iterate(storeId)){
  if(record.ordinal!==rows.length)throw incomplete();
  rows.push({row_kind:inventoryLedgerRowKind,payload:JSON.stringify(pageRow(record).movement)});
 }
 return rows;
}
// Daily backups carry the ledger rows only for stores whose manifest has the
// external entry; every other store's rows remain a rebuildable projection.
export function inventorySnapshotPayload(payload,expectedRelation=false){return decodeMovementSnapshotPayload(payload,movementTable.columns,pageRow,expectedRelation);}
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
function stockRow(item,archived,ordinal,identityOnly=false){check(object(item)&&id(item.id));return row([item.id,archived,ordinal,short(item.name),short(item.unit),identityOnly&&archived?null:quantity(item.quantity),identityOnly&&archived?null:quantity(item.minimum),identityOnly&&archived?null:inventoryMicros(item.unitCost),identityOnly&&archived?null:inventoryMicros(item.value),payload(identityOnly?{id:item.id}:item)]);}
function movementRow(movement,ordinal){check(object(movement)&&id(movement.id)&&id(movement.stockId)&&(movement.reversesId==null||id(movement.reversesId)));return row([movement.id,movement.stockId,ordinal,isReportDate(movement.date)?movement.date:null,integer(movement.at),short(movement.kind),quantity(movement.quantity),inventoryMicros(movement.unitCost),inventoryMicros(movement.valueChange),inventoryMicros(movement.cost),id(movement.ticketId)?movement.ticketId:null,id(movement.sourceLineId)?movement.sourceLineId:null,movement.reversesId??null,payload(movement)]);}
function items(state,identityOnly=false){
 check(Array.isArray(state.stock)&&(state.archivedStock===undefined||Array.isArray(state.archivedStock)));
 const result=[...state.stock.map((item,i)=>stockRow(item,0,i,identityOnly)),...(state.archivedStock??[]).map((item,i)=>stockRow(item,1,i,identityOnly))];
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
export function normalizeInventoryLedger(state,{identityOnly=false}={}){try{const stock=items(state,identityOnly);return {items:stock,movements:movementRows(state,stock)};}catch(error){if(error.message==='unsupported-inventory-ledger')return null;throw error;}}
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
function incrementalStatements(db,storeId,condition,args,revision,oldItems,newItems,oldMoves,newMoves,relationMode=false){
 const changed=newItems.filter((value,i)=>!same(value,oldItems[i]));const movements=[];
 const stockIds=new Set(newItems.map(row=>row[0])),newIds=new Map();
 for(const [index,movement] of [...newMoves.slice(0,newMoves.length-oldMoves.length)].reverse().entries()){
  const row=movementRow(movement,oldMoves.length+index);check(stockIds.has(row[1])&&!newIds.has(row[0]));
  if(movement.reversesId)check((newIds.get(movement.reversesId)??oldMoves.find(m=>m.id===movement.reversesId)?.stockId)===row[1]);
  newIds.set(row[0],row[1]);movements.push(row);
 }
 return [...statementsForRows(db,storeId,itemTable,changed,condition,args,true),...statementsForRows(db,storeId,movementTable,movements,condition,args),...(relationMode&&movements.length?normalizeMovementAttributeStatements(db,storeId,oldMoves.length,condition,args):[]),marker(db,storeId,revision,revision,true,newItems.length,newMoves.length,condition,args)];
}
function rebuildStatements(db,storeId,next,revision,condition,args,identityOnly=false,relationMode=false){
 const normalized=normalizeInventoryLedger(next,{identityOnly});
 const statements=[prepared(db,`DELETE FROM ${movementTable.name} WHERE store_id=? AND ${condition}`,storeId,...args),prepared(db,`DELETE FROM ${itemTable.name} WHERE store_id=? AND ${condition}`,storeId,...args)];
 if(normalized){statements.push(...statementsForRows(db,storeId,itemTable,normalized.items,condition,args),...statementsForRows(db,storeId,movementTable,normalized.movements,condition,args));}
 if(normalized&&relationMode)statements.push(...normalizeMovementAttributeStatements(db,storeId,0,condition,args));
 statements.push(marker(db,storeId,revision,revision,Boolean(normalized),normalized?.items.length??0,normalized?.movements.length??0,condition,args));return statements;
}
// Incremental for normal prepend-only orders: stable oldest-first canonical
// chunks prove previous movement content is unchanged, independent of a
// caller's command type. Structural stock changes rebuild the projection.
// The canonical ledger may be deliberately absent from a live snapshot.
// Never rebuild it from an empty array or treat missing history as zero.
export function inventoryScopeFenceMatches(storage,revision,state){
 const meta=storage?.inventoryLedger;
 return storage?.inventoryNormalized===true&&meta?.sourceRevision===revision&&meta.format===format&&meta.supported===1
   &&Number.isSafeInteger(meta.ledgerRevision)&&meta.ledgerRevision>0&&meta.ledgerRevision<=revision
   &&Number.isSafeInteger(storage.inventoryCount)&&storage.inventoryCount>=0&&meta.movementCount===storage.inventoryCount
   &&meta.itemCount===(state?.stock?.length??0)+(state?.archivedStock?.length??0);
}
// Count actual rows and ordinal endpoints via the store/ordinal index. No
// historic JSON payloads enter the Worker. The byte total is checked by the
// canonical decoder/restore and incremented from exact new record bytes.
export const inventoryCoverageSql=storeExpr=>`(SELECT json_array(p.source_revision,p.ledger_revision,p.format_version,p.supported,p.item_count,p.movement_count,
  (SELECT COUNT(*) FROM np_inventory_items i WHERE i.store_id=p.store_id),
  (SELECT COUNT(*) FROM np_inventory_movements m WHERE m.store_id=p.store_id),
  (SELECT MIN(ordinal) FROM np_inventory_movements m WHERE m.store_id=p.store_id),
  (SELECT MAX(ordinal) FROM np_inventory_movements m WHERE m.store_id=p.store_id))
  FROM np_inventory_projection p WHERE p.store_id=${storeExpr})`;
export function verifyInventoryScopeCoverage(storage,revision,state,raw){
 let row;try{row=JSON.parse(raw);}catch{}
 const meta=storage.inventoryLedger,count=storage.inventoryCount;
 requireCondition(inventoryScopeFenceMatches(storage,revision,state)&&same(row,[revision,meta.ledgerRevision,format,1,meta.itemCount,count,meta.itemCount,count,count?0:null,count?count-1:null]),
   503,'inventory-ledger-incomplete','在庫台帳の保存件数・保存版が一致しません。管理者に連絡してください。');
}
export async function verifyInventoryCoverageForStore(db,storeId,current){
 if(!current.storage?.inventoryNormalized)return;
 const rows=await readRows(db,`SELECT ${inventoryCoverageSql('s.id')} AS inventory FROM np_stores s WHERE s.id=? AND s.revision=?`,storeId,current.revision);
 requireCondition(rows.length===1,409,'live-scope-stale','営業データまたは履歴が更新されました。再取得してください。');
 verifyInventoryScopeCoverage(current.storage,current.revision,current.state,rows[0]?.inventory);
}

// Exact legacy void-return evidence is targeted by the indexed ticket ID.
// The caller retains these rows only for engine evaluation, then verifies
// that the original suffix is unchanged before appending the new records.
export async function readScopedVoidReturns(db,storeId,current,ticketId){
 const join=`FROM np_stores s JOIN np_inventory_projection p ON p.store_id=s.id AND p.source_revision=s.revision AND p.supported=1
 LEFT JOIN np_inventory_movements m ON m.store_id=s.id AND m.ticket_id=? AND m.kind='return' WHERE s.id=? AND s.revision=?`;
 const stats=(await readRows(db,`SELECT COUNT(m.movement_id) AS count,COALESCE(SUM(${movementLogicalBytesSql('m')}),0) AS bytes ${join} GROUP BY s.id`,ticketId,storeId,current.revision))[0];
 requireCondition(stats&&Number.isSafeInteger(stats.count)&&Number.isSafeInteger(stats.bytes),409,'inventory-scope','在庫履歴の保存版を確認してください。');
 requireCondition(stats.count<=20000&&stats.bytes<=2*1024*1024,413,'inventory-return-size','取消履歴が多すぎます。対象伝票の履歴を確認してください。');
 const rows=stats.count?await readRows(db,`SELECT m.*,${movementAttributesSql('m')} attributes_json ${join} AND m.movement_id IS NOT NULL ORDER BY m.ordinal DESC LIMIT 20001`,ticketId,storeId,current.revision):[];
 if(current.storage.deepRelationsMode&&rows.some(row=>!isMovementRelation(JSON.parse(row.payload))))throw incomplete();
 const movements=rows.map(row=>pageRow(row).movement);
 requireCondition(movements.length===stats.count&&movements.reduce((n,row)=>n+byteLength(JSON.stringify(row)),0)===stats.bytes,409,'inventory-scope','在庫履歴の保存版を確認してください。');
 return movements;
}
export async function requireUnlinkedInventoryCash(db,storeId,current,movementId){
 const rows=await readRows(db,`SELECT s.revision,EXISTS(SELECT 1 FROM np_inventory_movements m WHERE m.store_id=s.id AND json_type(m.payload,'$.cashMovementId')='text' AND json_extract(m.payload,'$.cashMovementId')=?) OR EXISTS(SELECT 1 FROM np_inventory_movement_attributes a WHERE a.store_id=s.id AND a.field_name='cashMovementId' AND a.value_kind='text' AND a.value_text=?) AS linked
 FROM np_stores s JOIN np_inventory_projection p ON p.store_id=s.id AND p.source_revision=s.revision AND p.supported=1 WHERE s.id=? AND s.revision=?`,movementId,movementId,storeId,current.revision);
 requireCondition(rows.length===1&&rows[0].linked===0,409,'inventory-cash-linked','仕入れに連動した出金はこの画面では訂正できません。');
}
function omittedInventoryStatements(db,storeId,next,previous,storage,previousStorage,revision,condition,args){
 try{
  check(inventoryScopeFenceMatches(previousStorage,revision-1,previous)&&Array.isArray(previous.movements)&&previous.movements.length===0&&Array.isArray(next.movements));
  const oldItems=items(previous,previousStorage?.masterIntegrityMode===true),newItems=items(next,storage.masterIntegrityMode===true),oldCount=previousStorage.inventoryCount;
  check(oldItems.length===newItems.length&&oldItems.every((value,i)=>value.slice(0,3).every((cell,j)=>cell===newItems[i][j])));
  check(storage.inventoryCount===oldCount+next.movements.length);
  const changed=newItems.filter((value,i)=>!same(value,oldItems[i])),stockIds=new Set(newItems.map(row=>row[0])),seen=new Set(),movements=[];
  for(const [index,movement] of [...next.movements].reverse().entries()){
   // A scoped stock-purchase cancellation is not permitted. Other return
   // records have sourceLineId, not a dependency on an omitted movement.
   const row=movementRow(movement,oldCount+index);
   check(stockIds.has(row[1])&&!seen.has(row[0])&&!movement.reversesId);
   seen.add(row[0]);movements.push(row);
  }
  const old=previousStorage.inventoryLedger,convert=storage.deepRelationsMode&&!previousStorage.deepRelationsMode;
  if(!changed.length&&!movements.length&&!convert)return [prepared(db,`UPDATE ${projectionTable} SET source_revision=? WHERE store_id=? AND ${condition}`,revision,storeId,...args)];
  return [...statementsForRows(db,storeId,itemTable,changed,condition,args,true),...statementsForRows(db,storeId,movementTable,movements,condition,args),...(storage.deepRelationsMode&&(convert||movements.length)?normalizeMovementAttributeStatements(db,storeId,convert?0:oldCount,condition,args):[]),marker(db,storeId,revision,revision,true,newItems.length,storage.inventoryCount,condition,args)];
 }catch(error){if(error.message==='unsupported-inventory-ledger')throw new ApiError(409,'inventory-scope','在庫台帳を保持したまま更新できません。履歴を確認してください。');throw error;}
}
export function movementLedgerStatements(db,storeId,next,previous,storage,previousStorage,revision,condition,args){
 if(previousStorage?.inventoryOmitted)return omittedInventoryStatements(db,storeId,next,previous,storage,previousStorage,revision,condition,args);
 // Promotion from V5 must materialize the exact old canonical rows; never
 // silently trust a rebuildable projection as the new authority.
 if(storage.inventoryNormalized&&!previousStorage?.inventoryNormalized){
  requireCondition(normalizeInventoryLedger(next,{identityOnly:storage.masterIntegrityMode===true})!==null,422,'inventory-compaction-unavailable','在庫台帳の分割保存に対応しない履歴が含まれています。');
  return rebuildStatements(db,storeId,next,revision,condition,args,storage.masterIntegrityMode===true,storage.deepRelationsMode===true);
 }
 const old=previousStorage?.inventoryLedger;
 const fresh=old?.sourceRevision===revision-1&&old.format===format&&Number.isSafeInteger(old.ledgerRevision)&&[0,1].includes(old.supported);
 const fields=storage.compareFields??storage.fields??new Map(),before=previousStorage?.compareFields??previousStorage?.fields??new Map();
 if(previousStorage?.inventoryNormalized===true){
  // Section pieces no longer carry movements, so the piece comparisons below
  // cannot see movement changes. Decide from the reconstructed state instead:
  // the previous movements were rebuilt from these very ledger rows under the
  // projection fence, so an exact state comparison is the append proof.
  if(fresh){
   const stockSame=storage.masterEntries?.length?same(items(previous,previousStorage?.masterIntegrityMode===true),items(next,storage.masterIntegrityMode===true)):['stock','archivedStock'].every(key=>samePieces(fields.get(key),before.get(key)));
   if(storage.deepRelationsMode&&!previousStorage.deepRelationsMode)return rebuildStatements(db,storeId,next,revision,condition,args,storage.masterIntegrityMode===true,true);
   if(stockSame&&same(previous.movements,next.movements))return [prepared(db,`UPDATE ${projectionTable} SET source_revision=? WHERE store_id=? AND ${condition}`,revision,storeId,...args)];
   if(old.supported===1)try{
    const oldItems=items(previous,previousStorage?.masterIntegrityMode===true),newItems=items(next,storage.masterIntegrityMode===true),oldMoves=previous.movements,newMoves=next.movements;
    const sameLayout=oldItems.length===newItems.length&&oldItems.every((value,i)=>value.slice(0,3).every((cell,j)=>cell===newItems[i][j]));
    const append=newMoves.length>=oldMoves.length&&same(oldMoves,newMoves.slice(newMoves.length-oldMoves.length));
    if(sameLayout&&append&&old.itemCount===oldItems.length&&old.movementCount===oldMoves.length)
     return incrementalStatements(db,storeId,condition,args,revision,oldItems,newItems,oldMoves,newMoves,storage.deepRelationsMode===true);
   }catch(error){if(error.message!=='unsupported-inventory-ledger')throw error;}
  }
  requireCondition(fresh&&old.supported===1&&Array.isArray(previous.movements)&&Array.isArray(next.movements)&&next.movements.length>=previous.movements.length
    &&same(previous.movements,next.movements.slice(next.movements.length-previous.movements.length))&&normalizeInventoryLedger(next,{identityOnly:storage.masterIntegrityMode===true})!==null,
    409,'inventory-scope','分割在庫台帳の既存履歴を変更できません。');
  return rebuildStatements(db,storeId,next,revision,condition,args,storage.masterIntegrityMode===true,storage.deepRelationsMode===true);
 }
 const unchanged=fresh&&['stock','archivedStock','movements'].every(key=>samePieces(fields.get(key),before.get(key)));
 if(unchanged)return [prepared(db,`UPDATE ${projectionTable} SET source_revision=? WHERE store_id=? AND ${condition}`,revision,storeId,...args)];
 if(fresh&&old.supported===1)try{
  const oldItems=items(previous,previousStorage?.masterIntegrityMode===true),newItems=items(next,storage.masterIntegrityMode===true),oldMoves=previous.movements,newMoves=next.movements;
  const sameLayout=oldItems.length===newItems.length&&oldItems.every((value,i)=>value.slice(0,3).every((cell,j)=>cell===newItems[i][j]));
  const added=newMoves.length-oldMoves.length;
  const append=added===0&&samePieces(before.get('movements'),fields.get('movements'))||added>0&&prefixAppend(before.get('movements'),fields.get('movements'));
  if(sameLayout&&append&&old.itemCount===oldItems.length&&old.movementCount===oldMoves.length){
   return incrementalStatements(db,storeId,condition,args,revision,oldItems,newItems,oldMoves,newMoves,storage.deepRelationsMode===true);
  }
 }catch(error){if(error.message!=='unsupported-inventory-ledger')throw error;}
 return rebuildStatements(db,storeId,next,revision,condition,args,storage.masterIntegrityMode===true,storage.deepRelationsMode===true);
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
// During independent restore, compare the typed item projection against the
// restored canonical stock and verify the exact ordinal fence. The movement
// decoder above validates each typed movement against its preserved payload.
export function validateRestoredInventoryLedger(sqlite,storeId,state,storage,revision){
 const p=sqlite.prepare('SELECT * FROM np_inventory_projection WHERE store_id=?').get(storeId);
 const expected=items(state,storage.masterIntegrityMode===true);
 const actual=sqlite.prepare(`SELECT ${itemTable.columns.join(',')} FROM ${itemTable.name} WHERE store_id=? ORDER BY archived,ordinal`).all(storeId).map(row=>itemTable.columns.map(key=>row[key]));
 if(storage.deepRelationsMode&&sqlite.prepare(`SELECT COUNT(*) n FROM np_inventory_movements h WHERE store_id=? AND NOT COALESCE((${movementRelationSql('h')}),0)`).get(storeId).n)throw incomplete();
 if(!p||p.source_revision!==revision||p.supported!==1||p.format_version!==format||!Number.isSafeInteger(p.ledger_revision)||p.ledger_revision<1||p.ledger_revision>revision
   ||p.item_count!==expected.length||p.movement_count!==storage.inventoryCount||!same(expected,actual))
  throw new Error('Backup inventory ledger does not match the completed manifest');
}
const incomplete=()=>new ApiError(503,'inventory-ledger-incomplete','分割在庫履歴の保存状態を確認してください。');
function pageRow(record){
 try{const header=JSON.parse(record.payload),raw=reconstructMovement(record,JSON.parse(record.attributes_json??"[]")),actual=movementRow(raw,record.ordinal),expected=movementTable.columns.map(key=>record[key]);if(!same(isMovementRelation(header)?actual.slice(0,-1):actual,isMovementRelation(header)?expected.slice(0,-1):expected))throw incomplete();return {ordinal:record.ordinal,movement:raw};}catch{throw incomplete();}
}
export async function readInventoryLedger(db,actor,storeId,{stockId=null,start=null,end=null,before=null,revision=null,limit=30}={}){
 const validNumber=value=>Number.isSafeInteger(value)&&value>=0;
 requireCondition((stockId===null||id(stockId))&&(start===null||isReportDate(start))&&(end===null||isReportDate(end))&&(!start||!end||start<=end)
 &&(before===null||validNumber(before)&&validNumber(revision))&&(revision===null||validNumber(revision))&&Number.isSafeInteger(limit)&&limit>=1&&limit<=30,400,'invalid-inventory-query','在庫履歴の検索条件を確認してください。');
 const rows=await readRows(db,`WITH access AS (SELECT s.id,s.revision,m.role,p.source_revision,p.ledger_revision,p.format_version,p.supported,p.movement_count,
 (SELECT substr(payload,1,19) IN ('NP-POS-SECTIONS-VH'||char(10),'NP-POS-SECTIONS-VI'||char(10),'NP-POS-SECTIONS-VJ'||char(10)) FROM np_state_chunks WHERE store_id=s.id AND position=0) AS deep_relations,
 (SELECT COUNT(*) FROM np_inventory_movements x WHERE x.store_id=s.id) AS actual_count,
 (SELECT MIN(ordinal) FROM np_inventory_movements x WHERE x.store_id=s.id) AS first_ordinal,
 (SELECT MAX(ordinal) FROM np_inventory_movements x WHERE x.store_id=s.id) AS last_ordinal FROM np_stores s
 JOIN np_store_access m ON m.store_id=s.id AND m.uid=? LEFT JOIN ${projectionTable} p ON p.store_id=s.id WHERE s.id=?)
 SELECT a.*,r.*,${movementAttributesSql('r')} attributes_json FROM access a LEFT JOIN ${movementTable.name} r ON r.store_id=a.id AND a.role='admin' AND a.source_revision=a.revision AND a.supported=1 AND a.format_version=1
 AND (? IS NULL OR a.ledger_revision=?) AND (? IS NULL OR r.stock_id=?) AND (? IS NULL OR r.business_date>=?) AND (? IS NULL OR r.business_date<=?) AND (? IS NULL OR r.ordinal<?)
 ORDER BY r.ordinal DESC LIMIT ?`,actor.uid,storeId,revision,revision,stockId,stockId,start,start,end,end,before,before,limit+1);
 const access=rows[0];requireCondition(access,403,'store-access','この店舗へのアクセス権がありません。');requireCondition(access.role==='admin',403,'forbidden','店舗管理者の権限が必要です。');
 if(access.source_revision!==access.revision||access.format_version!==format||access.supported!==1)return {source:'unavailable',revision:null,records:[],nextBefore:null};
 requireCondition(revision===null||access.ledger_revision===revision,409,'inventory-ledger-updated','在庫履歴が更新されました。最初から確認してください。');
 requireCondition(access.actual_count===access.movement_count&&access.first_ordinal===(access.movement_count?0:null)&&access.last_ordinal===(access.movement_count?access.movement_count-1:null),503,'inventory-ledger-incomplete','在庫台帳の保存件数が一致しません。');
 const found=rows.filter(row=>row.movement_id!==null&&row.movement_id!==undefined);
 if(access.deep_relations===1&&found.some(row=>!isMovementRelation(JSON.parse(row.payload))))throw incomplete();
 if(!stockId&&!start&&!end){const head=before??access.movement_count;requireCondition(head<=access.movement_count,400,'invalid-inventory-query','在庫履歴の表示位置を確認してください。');if(found.length!==Math.min(limit+1,head)||found.some((row,i)=>row.ordinal!==head-i-1))throw incomplete();}
 const records=[];let size=0;for(const record of found.slice(0,limit)){const item=pageRow(record),length=byteLength(JSON.stringify(item))+1;if(records.length&&size+length>pageMax)break;size+=length;records.push(item);}
 return {source:'indexed',revision:access.ledger_revision,records,nextBefore:found.length>records.length?records.at(-1).ordinal:null,movementCount:access.movement_count};
}

// Aggregate only typed date/kind/cost columns, never the historic JSON
// stream. Five six-digit limbs prevent SQLite's signed-64-bit SUM overflow
// even when an individual exact decimal exceeds Number.MAX_SAFE_INTEGER.
export async function readInventoryRangeSummary(db,actor,storeId,range,revision){
 requireCondition(validInventorySummaryRange(range)&&Number.isSafeInteger(revision)&&revision>0,400,'invalid-inventory-summary','366日以内の営業日と在庫履歴版を指定してください。');
 const {stockId=null,start,end}=range;
 const guard=await readRows(db,`SELECT s.revision,m.role,p.source_revision,p.ledger_revision,p.supported,p.format_version,p.movement_count,p.item_count,
 (SELECT COUNT(*) FROM np_inventory_movements r WHERE r.store_id=s.id) AS actual_count,
 (SELECT MIN(ordinal) FROM np_inventory_movements r WHERE r.store_id=s.id) AS first_ordinal,
 (SELECT MAX(ordinal) FROM np_inventory_movements r WHERE r.store_id=s.id) AS last_ordinal
 FROM np_stores s JOIN np_store_access m ON m.store_id=s.id AND m.uid=? LEFT JOIN np_inventory_projection p ON p.store_id=s.id WHERE s.id=?`,actor.uid,storeId);
 const access=guard[0];requireCondition(access&&access.role==='admin',403,'forbidden','店舗管理者の権限が必要です。');
 requireCondition(access.source_revision===access.revision&&access.ledger_revision===revision&&access.supported===1&&access.format_version===1,409,'inventory-ledger-updated','在庫履歴が更新されました。最初から確認してください。');
 requireCondition(access.actual_count===access.movement_count&&access.first_ordinal===(access.movement_count?0:null)&&access.last_ordinal===(access.movement_count?access.movement_count-1:null),
   503,'inventory-ledger-incomplete','在庫台帳の保存件数が一致しません。');
 const valid="typeof(r.cost_micros)='text' AND length(r.cost_micros) BETWEEN 1 AND 30 AND r.cost_micros NOT GLOB '*[^0-9]*' AND (length(r.cost_micros)=1 OR substr(r.cost_micros,1,1)<>'0')";
 const limbs=Array.from({length:5},(_,i)=>`COALESCE(SUM(CASE WHEN ${valid} THEN CAST(substr(substr('000000000000000000000000000000'||r.cost_micros,-30),${25-i*6},6) AS INTEGER) ELSE 0 END),0) AS limb${i}`).join(',');
 const rows=await readRows(db,`SELECT r.kind,CASE WHEN r.business_date IS NULL THEN 1 ELSE 0 END AS undated,
 COUNT(r.movement_id) AS count,COALESCE(SUM(CASE WHEN r.movement_id IS NOT NULL AND COALESCE((${valid}),0)=0 THEN 1 ELSE 0 END),0) AS bad,${limbs}
 FROM np_stores s JOIN np_store_access m ON m.store_id=s.id AND m.uid=? AND m.role='admin'
 JOIN np_inventory_projection p ON p.store_id=s.id AND p.source_revision=s.revision AND p.ledger_revision=? AND p.supported=1
 LEFT JOIN np_inventory_movements r ON r.store_id=s.id AND (? IS NULL OR r.stock_id=?) AND (r.business_date BETWEEN ? AND ? OR r.business_date IS NULL)
 WHERE s.id=? AND s.revision=? GROUP BY r.kind,undated`,actor.uid,revision,stockId,stockId,start,end,storeId,access.revision);
 requireCondition(rows.length>0,409,'inventory-ledger-updated','在庫履歴が更新されました。最初から確認してください。');
 const groups=Object.create(null);let recordCount=0,undatedCount=0,invalidCostCount=0;
 for(const row of rows){
  requireCondition(Number.isSafeInteger(row.count)&&row.count>=0,503,'inventory-ledger-incomplete','在庫台帳の集計件数が一致しません。');
  if(row.undated){undatedCount+=row.count;continue;}
  recordCount+=row.count;
  if(!inventoryCostKinds.includes(row.kind))continue;
  requireCondition(Number.isSafeInteger(row.bad)&&row.bad>=0&&row.bad<=row.count,503,'inventory-ledger-incomplete','在庫台帳の原価件数が一致しません。');
  invalidCostCount+=row.bad;let amount=0n;
  for(let i=4;i>=0;i--){const n=row['limb'+i];requireCondition(Number.isSafeInteger(n)&&n>=0,503,'inventory-ledger-incomplete','在庫原価が集計できません。');amount=amount*1000000n+BigInt(n);}
  groups[row.kind]=amount;
 }
 return finishInventorySummary(groups,{start,end,stockId},'indexed',revision,{recordCount,undatedCount,invalidCostCount});
}
