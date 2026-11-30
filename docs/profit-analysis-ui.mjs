import {profitInputFields,getProfitAnalysis} from './profit-analysis.mjs';
export function renderProfitAnalysis(state,month,{escape,yen,button}) {
  const report=getProfitAnalysis(state,month);
  const amount=value=>value==null?'未確定':yen(value);
  const metric=(name,value)=>`<article class="metric"><div><div class="metric-title">${escape(name)}</div><div class="metric-value numeric">${escape(amount(value))}</div></div></article>`;
  return `<section class="lr-panel"><div class="section-head"><div><h2>月次推定損益</h2><p>税抜売上・原価・人件費・固定費を同じ期間で比較します。</p></div><div class="actions"><label>営業月 <input type="month" data-profit-month value="${escape(month)}"></label>${button('月次費用を設定','profit-inputs',{glyph:'settings',tone:'primary'})}${button('CSV出力','profit-csv',{glyph:'download'})}</div></div>
    <p class="notice">${report.monthInProgress?'月途中の営業実績と月額固定費を含みます。':'記録上の月次実績です。'} 税額・費用の確認がない場合、利益を未確定と表示します。</p>
    <div class="metrics">${metric('税込売上',report.gross)}${metric('税抜売上',report.netSales)}${metric('推定営業利益',report.profit)}${metric('損益分岐点（税抜）',report.breakEven)}</div>
    <dl class="lr-money-list"><div><dt>売上税額</dt><dd>${amount(report.salesTax)}</dd></div><div><dt>記録原価（消費・戻し・棚卸減）</dt><dd>${amount(report.stockCost)}</dd></div><div><dt>記録経費（仕入除外）</dt><dd>${amount(report.recordedExpenses)}</dd></div>
    ${Object.entries(profitInputFields).map(([key,label])=>`<div><dt>${escape(label)}</dt><dd>${amount(report.input?.[key])}</dd></div>`).join('')}
    <div><dt>勤怠・歩合ベースの人件費参考値${report.laborPartial?'（一部未確認）':''}</dt><dd>${amount(report.laborReference)}</dd></div><div><dt>推定営業利益率</dt><dd>${report.margin==null?'未確定':`${(100*report.margin).toFixed(1)}%`}</dd></div></dl>
    ${report.missing.length?`<p class="ops-highlight">未確認：${escape(report.missing.join('、'))}</p>`:report.breakEven==null?'<p class="notice">限界利益が正でない場合、損益分岐点は算出しません。</p>':''}
    <p class="field-help">事業管理用の試算です。在庫仕入代金と日払いは費用として二重計上しません。原価と経費は記録日基準、売上は会計の営業日基準。損益分岐点の試算では人件費を変動費に含めます。決済手数料はお客様のカード加算ではなく、事業者から請求される費用を入力してください。</p></section>`;
}
export function renderProfitInputs(state,month,{escape,yen}) {
  const r=getProfitAnalysis(state,month),row=r.input;
  return `<p class="form-copy">${escape(month)} の費用を円単位で入力します。不明の場合は空欄、費用がない場合は0を入力してください。入力額は、記録済みの在庫原価・経費と重複しないようにしてください。</p><div class="form-grid">${Object.entries(profitInputFields).map(([key,label])=>`<label class="field"><span>${escape(label)}</span><input type="number" name="${key}" min="0" max="1000000000" step="1" value="${row?.[key]??''}"></label>`).join('')}</div>
  <p class="field-help">人件費の参考値：${r.laborReference==null?'未確定':yen(r.laborReference)}（確定給与・会社負担とは異なる場合があります）</p>
  <label class="field"><input type="checkbox" name="inventoryReviewed" ${row?.inventoryReviewed?'checked':''}> この月の在庫原価・消費記録を確認した</label><label class="field"><input type="checkbox" name="expensesReviewed" ${row?.expensesReviewed?'checked':''}> この月の経費明細と重複計上がないことを確認した</label>
  <label class="field"><span>入力・変更理由</span><input name="reason" maxlength="120" required placeholder="月次費用を確認・訂正"></label>`;
}
export function readProfitInputs(month,data) {
  return {type:'saveProfitInputs',month,...Object.fromEntries(Object.keys(profitInputFields).map(key=>[key,data.get(key)===''?null:Number(data.get(key))])),inventoryReviewed:data.has('inventoryReviewed'),expensesReviewed:data.has('expensesReviewed'),reason:String(data.get('reason')??'')};
}
