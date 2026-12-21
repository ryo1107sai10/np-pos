import {cashLedgerRows,filterCashLedger} from './cash-report.mjs';
import {renderCashFilters,renderCashLedger} from './cash-workspace.mjs';

export function renderArchivedCashPanel(view,modal,api){
  if(!view)return '';
  const {escape,yen,button}=api;
  const filters=modal.cashArchiveFilters??{};
  const ledger=filterCashLedger(cashLedgerRows(view.rows,view.date),filters);
  const total=ledger.length,page=Math.max(0,Math.min(Math.max(0,Math.ceil(total/30)-1),modal.cashArchivePage??0));
  const rows=ledger.slice(page*30,(page+1)*30),editable=new Set(view.editable);
  return `<section class="panel np-archived-cash"><h3>締め済み日の入出金明細</h3>
    <dl class="lr-money-list"><div><dt>入金</dt><dd>${yen(view.cashIn)}</dd></div><div><dt>出金</dt><dd>${yen(view.cashOut-view.expenses)}</dd></div><div><dt>経費</dt><dd>${yen(view.expenses)}</dd></div></dl>
    <p class="form-hint">訂正・取消は対象営業日の帳簿に反映されます。元の締め証跡と監査履歴を保持します。</p>
    ${renderCashFilters(filters,api,'archivedCash')}
    ${rows.length?renderCashLedger(rows,{...api,archived:true,limit:30,canEditCash:row=>editable.has(row.id)})
      :`<p class="notice">${filters.query?.trim()||filters.kind?'条件に一致する記録はありません。':'入出金記録はありません。'}</p>`}
    <p class="form-hint">${escape(total)}件</p><div class="actions">${page?button('前の入出金30件','archive-cash-page',{id:page-1,tone:'quiet'}):''}${(page+1)*30<total?button('次の入出金30件','archive-cash-page',{id:page+1,tone:'quiet'}):''}</div></section>`;
}
