import {cashMovementKinds,cashMovementCategoryLabel} from './cash-ledger.mjs';
export function renderArchivedCashPanel(view,modal,{escape,yen,button}){
  if(!view)return '';
  const total=view.rows.length,page=Math.max(0,Math.min(Math.max(0,Math.ceil(total/30)-1),modal.cashArchivePage??0));
  const rows=view.rows.slice(page*30,(page+1)*30),editable=new Set(view.editable);
  return `<section class="panel"><h3>締め済み日の入出金明細</h3>
    <dl class="lr-money-list"><div><dt>入金</dt><dd>${yen(view.cashIn)}</dd></div><div><dt>出金</dt><dd>${yen(view.cashOut)}</dd></div><div><dt>経費</dt><dd>${yen(view.expenses)}</dd></div></dl>
    <p class="form-hint">帳簿上の誤記を訂正する機能です。元の締め証跡と監査履歴を保持します。本日の資金移動は発生しません。在庫・返金・給与・金庫と連動する記録はこの画面から変更できません。</p>
    ${rows.length?`<table class="np-history-table"><thead><tr><th scope="col">区分</th><th scope="col">金額</th><th scope="col">理由・相手先</th><th scope="col">操作</th></tr></thead><tbody>${rows.map(row=>`<tr><td data-label="区分">${escape(cashMovementKinds[row.kind])} ／ ${escape(cashMovementCategoryLabel(row))}</td><td data-label="金額">${yen(row.amount)}</td><td data-label="理由・相手先">${escape(row.reason)}${row.destination?` ／ ${escape(row.destination)}`:''}${row.voidedAt!=null?`<br>取消済み：${escape(row.voidReason)}`:''}</td><td data-label="操作">${editable.has(row.id)?button('訂正','archive-cash-edit',{id:row.id,tone:'quiet'})+button('取消','archive-cash-void',{id:row.id,tone:'quiet'}):'変更不可'}</td></tr>`).join('')}</tbody></table>`:'<p class="notice">入出金記録はありません。</p>'}
    <p class="form-hint">${escape(total)}件</p><div class="actions">${page?button('前の入出金30件','archive-cash-page',{id:page-1,tone:'quiet'}):''}${(page+1)*30<total?button('次の入出金30件','archive-cash-page',{id:page+1,tone:'quiet'}):''}</div></section>`;
}
