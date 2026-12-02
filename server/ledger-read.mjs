import {inventoryLedgerBranchSql} from './inventory-ledger.mjs';
import {cashLedgerBranchSql} from './cash-movement-ledger.mjs';
// D1 limits the number of terms in a compound SELECT, so the external ledger
// streams (V6 inventory, V7 cash) share one bounded subquery branch in the
// snapshot reads, the same pattern normalizedHistoryReadSql uses for the
// closed-ledger entity streams.
export function externalLedgersReadSql(columns,{condition='1',inventory=true,cash=true}={}){
 const branches=[];
 if(inventory)branches.push(inventoryLedgerBranchSql(condition));
 if(cash)branches.push(cashLedgerBranchSql(condition));
 if(!branches.length)return '';
 return `UNION ALL SELECT ${columns},NULL AS section,h.position,h.payload,h.row_kind FROM access a JOIN (${branches.join('\nUNION ALL ')}) h ON h.store_id=a.id`;
}
