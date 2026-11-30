import {merchantCsvHeaders,merchantStatusLabels} from './merchant-reconciliation.mjs';
const methods={card:'カード',qr:'QR'},kinds={capture:'売上',refund:'返金'};
const table=(headers,rows)=>`<table class="np-history-table"><thead><tr>${headers.map(header=>`<th scope="col">${header}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map((value,i)=>`<td data-label="${headers[i]}">${value}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
export function renderMerchantReconciliation(model,{escape,button,yen},demo){
 const {period,result,limit=30}=model;
 const html=`<p class="form-copy">決済会社の明細を店舗の端末取引参照番号・営業日・決済方法・売上／返金の区分で照合します。金額だけで自動一致させず、参照番号のない記録は手動確認とします。営業データは変更されません。</p>
 <div class="form-grid"><label class="field"><span>開始営業日</span><input type="date" name="merchantStart" value="${escape(period.start)}" required></label><label class="field"><span>終了営業日</span><input type="date" name="merchantEnd" value="${escape(period.end)}" required></label></div>
 <p class="field-help">CSVはUTF-8、指定の9列。日付はPOSの営業日と外部の入金予定日を区別してください。手数料が戻る場合は負数。明細IDと元取引参照は取引番号のみ（カード番号や口座情報は入力しないでください）。返金総額は正数、入金額は返金・手数料を差し引いた符号付き金額です。</p>
 <label class="field"><span>決済明細CSV（貼り付け）</span><textarea name="merchantCsv" rows="6" spellcheck="false" placeholder="${escape(merchantCsvHeaders.join(','))}">${escape(model.csv??'')}</textarea></label>
 <label class="field"><span>またはCSVファイルを選択</span><input type="file" name="merchantFile" accept=".csv,text/csv"></label>
 <div class="actions">${button('CSVひな型','merchant-template',{glyph:'download',tone:'quiet'})}${demo?button('デモ用明細を入力','merchant-sample',{tone:'quiet'}):''}${button('照合する','merchant-compare',{tone:'primary'})}</div>${demo?'<p class="field-help">確認済み端末取引がまだないデモでは、不一致を確認するサンプルを入力します。</p>':''}`;
 if(!result)return html;
 const {totals,rows,unresolved,unresolvedTotals,payouts}=result;
 const money=v=>v==null?'—':yen(v);
 return html+`<section class="ops-highlight" aria-label="照合集計"><h3>照合結果（${escape(result.period.start)}〜${escape(result.period.end)}）</h3><p>一致 ${totals.matched}件 ／ POSのみ ${totals.posOnly}件 ／ 外部のみ ${totals.providerOnly}件 ／ 金額・件数差異 ${totals.amountMismatch+totals.countMismatch}件 ／ 手動確認 ${unresolved.length}件</p><dl class="lr-money-list"><div><dt>POS 参照付き取引・差引総額</dt><dd>${money(totals.expected)}</dd></div><div><dt>外部CSV・差引総額</dt><dd>${money(totals.reported)}</dd></div><div><dt>外部手数料</dt><dd>${money(totals.fee)}</dd></div><div><dt>外部入金額</dt><dd>${money(totals.net)}</dd></div></dl><p class="field-help">手動確認：売上側 ${money(unresolvedTotals.capture)} ／ 返金側 ${money(unresolvedTotals.refund)} ／ 金額未確認 ${unresolvedTotals.unknown}件。これらはPOS参照付き合計から除外しています。一致は提供されたCSVの照合結果であり、銀行への着金を保証するものではありません。</p></section>
 ${rows.length?table(['営業日','元取引参照','決済・区分','POS総額','外部総額','結果'],rows.slice(0,limit).map(row=>[escape(row.date),escape(row.reference),`${methods[row.method]}・${kinds[row.kind]}`,money(row.expected),money(row.reported),escape(merchantStatusLabels[row.status])])):'<p class="notice">参照付き明細はありません。</p>'}
 <h3>手動確認が必要な記録</h3>${unresolved.length?table(['営業日','伝票','決済・区分','POS総額','理由'],unresolved.slice(0,limit).map(row=>[escape(row.date),escape(row.number??'—'),`${methods[row.method]??'—'}・${kinds[row.kind]??'—'}`,money(row.amount),escape(row.issue)])):'<p class="form-copy">該当なし</p>'}
 <h3>外部CSVの入金日別合計（明細上の金額）</h3>${payouts.length?table(['入金日','差引総額','手数料','入金額'],payouts.slice(0,limit).map(row=>[escape(row.date),money(row.gross),money(row.fee),money(row.net)])):''}
 <div class="actions">${Math.max(rows.length,unresolved.length,payouts.length)>limit?button('さらに30件表示','merchant-more',{tone:'quiet'}):''}${button('照合結果CSV','merchant-export',{glyph:'download',tone:'secondary'})}</div>`;
}
