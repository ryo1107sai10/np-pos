import {stocktakeEntries,stocktakeApprovalEnabled,stocktakeRequestFresh} from './stocktake-approval.mjs';
const fmt=new Intl.NumberFormat('ja-JP',{maximumFractionDigits:6});
const statusLabels={pending:'承認待ち',applied:'反映済み',rejected:'却下済み',withdrawn:'取り下げ済み',invalidated:'移行により失効'};
const signed=value=>`${value>0?'+':''}${fmt.format(value)}`;
export function renderStocktakeApprovals(state,{escape,button,actor,demo,canReview,canSettings}){
 if(!canReview&&!canSettings)return '';
 const enabled=stocktakeApprovalEnabled(state),entries=stocktakeEntries(state),visible=[...entries.filter(row=>row.status==='pending'),...entries.filter(row=>row.status!=='pending').slice(0,20)];
 return `<section class="lr-panel" aria-label="棚卸の二者承認"><div class="lr-panel-head"><h2>棚卸の二者承認</h2><span class="lr-badge">${enabled?'有効':'無効'}</span></div>
 <p class="field-help">有効時は担当者が数えた在庫を申請し、別の管理者が再確認して反映します。入出庫が発生した品目の旧申請は反映できません。</p>
 <div class="ops-actions">${canSettings?button('棚卸承認設定','stocktake-settings',{glyph:'settings',tone:'quiet'}):''}${demo&&canSettings?button('棚卸のデモ管理者を切り替え','stocktake-demo-user',{glyph:'users'}):''}</div>
 ${demo&&canSettings?`<p class="field-help">操作担当：${escape(actor.label)}</p>`:''}
 ${visible.length?`<ul class="payroll-advances">${visible.map(row=>{const fresh=stocktakeRequestFresh(state,row,Date.now());const own=row.requestedBy.id===actor.id;const review=canSettings&&!own;return `<li><div><strong>${escape(row.basis.name)} · ${statusLabels[row.status]}</strong><small>${fmt.format(row.basis.quantity)} → ${fmt.format(row.actualQuantity)} ${escape(row.basis.unit)}（差分 ${signed(row.actualQuantity-row.basis.quantity)}）</small><small>${escape(row.businessDate)} · ${escape(row.requestedBy.label)} · ${escape(row.reason)}</small>${row.decidedBy?`<small>${escape(row.decidedBy.label)} · ${escape(row.decisionReason)}</small>`:''}${row.status==='pending'&&!fresh?'<small>要再申請：帳簿・営業日・有効時間を確認してください。</small>':''}</div><div class="ops-actions">${row.status==='pending'&&review&&fresh?button('再確認して承認','stocktake-review',{id:row.id,data:'data-decision="approve"'}):''}${row.status==='pending'&&review?button('却下','stocktake-review',{id:row.id,data:'data-decision="reject"',tone:'quiet'}):''}${row.status==='pending'&&(own||canSettings)?button('取り下げ','stocktake-review',{id:row.id,data:'data-decision="withdraw"',tone:'quiet'}):''}</div></li>`;}).join('')}</ul>`:'<p class="field-help">棚卸承認の履歴はありません。</p>'}
 ${entries.filter(row=>row.status!=='pending').length>20?'<p class="field-help">完了済みは直近20件を表示しています。全操作は管理者の監査ログで確認できます。</p>':''}</section>`;
}
