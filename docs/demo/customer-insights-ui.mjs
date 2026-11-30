import { customerRankLabels, getCustomerInsights } from './customer-insights.mjs';
import { getCustomerRankSettings } from './customer-rank-settings.mjs';

const pageSize=40;
const percent=(part,total)=>total>0?`${(part*100/total).toFixed(1)}%`:'—';
const label=(row)=>customerRankLabels[row.rank];
export function renderCustomerInsights(state,view,{escape,yen,button,role}) {
  const model=getCustomerInsights(state,{role});
  if(!model)return '<p class="notice">この分析は店舗管理者のみ利用できます。</p>';
  const {settings,start,end,rankComplete,cohorts,customers,countByRank,windowSales,linkedGross,unlinkedGross,unlinkedTickets,windowDays}=model;
  const filtered=customers.filter(row=>!view.rank||row.rank===view.rank);
  const currentPage=Math.min(Math.max(0,view.page??0),Math.max(0,Math.ceil(filtered.length/pageSize)-1));
  const displayed=filtered.slice(currentPage*pageSize,(currentPage+1)*pageSize);
  const metric=(title,value,hint='')=>`<article class="metric"><div><div class="metric-title">${escape(title)}</div><div class="metric-value numeric">${escape(value)}</div>${hint?`<small>${escape(hint)}</small>`:''}</div></article>`;
  const rankAmount=key=>settings.enabled&&rankComplete?`${countByRank[key]}名`:'—';
  const table=(title,head,rows,hint)=>`<section class="lr-panel"><div class="lr-panel-head"><h2>${escape(title)}</h2></div><div class="lr-scroll" tabindex="0" role="region" aria-label="${escape(title)}"><table class="lr-table"><thead><tr>${head.map(text=>`<th scope="col">${escape(text)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>${hint?`<p class="notice">${escape(hint)}</p>`:''}</section>`;
  const cohortRows=cohorts.slice().reverse().map(row=>`<tr><th scope="row">${escape(row.month)}${row.provisional?' <small>暫定</small>':''}</th><td>${row.customers}名</td>${row.followups.map(item=>`<td title="${escape(item.month)}">${item.count===null?'—':`${item.count}名 (${percent(item.count,row.customers)})`}</td>`).join('')}</tr>`).join('');
  const customerRows=displayed.map(row=>`<tr><td>${button(escape(row.name),'customer-detail',{id:row.id,tone:'secondary'})}</td><td><strong>${escape(label(row))}</strong></td><td>${row.primaryDays}日</td><td>${row.companionDays}日</td><td>${rankComplete?yen(row.gross):`${yen(row.gross)}（参考）`}</td><td>${rankComplete?percent(row.gross,windowSales):'—'}</td><td>${row.contribution===null?'未照合':yen(row.contribution)}${row.contribution===null?'':`<small class="lr-muted">原価 ${yen(row.stockCost)} / 歩合 ${yen(row.commission)}</small>`}</td><td>${escape(row.firstDate||'—')}</td><td>${escape(row.lastDate||'—')}</td></tr>`).join('');
  // Names belong to the admin-only detailed screen, not the aggregate CSV.
  return `<div class="lr-view"><section class="lr-panel"><div class="lr-panel-head"><h2>自動ランク・売上寄与</h2><div class="actions">${button('ランク基準を設定','customer-rank-settings',{glyph:'settings',tone:'primary'})}</div></div>
    <p class="notice">対象営業日 ${escape(start)} 〜 ${escape(end)}（${windowDays}記録営業日、最終記録営業日を基準に直近${settings.lookbackDays}日）</p>
    <div class="metrics">${metric('VIP',rankAmount('vip'))}${metric('常連',rankAmount('regular'))}${metric('一般',rankAmount('standard'))}${metric('顧客ひもづけ率',rankComplete?percent(linkedGross,windowSales):'未照合','会計の税込売上ベース')}</div>
    <dl class="lr-money-list"><div><dt>VIP判定基準</dt><dd>${settings.vipMinVisits}日以上・${yen(settings.vipMinSales)}以上</dd></div><div><dt>常連判定基準</dt><dd>${settings.regularMinVisits}日以上・${yen(settings.regularMinSales)}以上</dd></div><div><dt>対象売上</dt><dd>${yen(windowSales)}</dd></div><div><dt>代表顧客ひもづけ売上（明細確認分）</dt><dd>${yen(linkedGross)}</dd></div><div><dt>代表顧客未指定の会計（明細確認分）</dt><dd>${unlinkedTickets}件 / ${yen(unlinkedGross)}</dd></div></dl>
    <p class="notice">${settings.enabled?'自動判定中':'自動判定停止中'}。両方の条件を満たすとランクを付け、同一営業日の複数会計は1来店日です。会計代表者だけに売上を集計し、同席者には会計済みの同席日数を別に記録します。未会計・会計取消は含めません。ランクは参考表示のみで料金・権限・顧客情報は自動変更しません。</p>
    ${!rankComplete?'<p class="ops-highlight">会計明細に不足・不一致があります。自動ランク・寄与率は未確定です。</p>':''}</section>
    <section class="lr-panel"><div class="lr-panel-head"><h2>顧客別の記録実績</h2><label class="field"><span>表示ランク</span><select data-customer-insight-rank><option value="">すべて</option>${Object.entries(customerRankLabels).map(([key,title])=>`<option value="${key}"${view.rank===key?' selected':''}>${title}</option>`).join('')}</select></label></div>
      <div class="lr-scroll" tabindex="0" role="region" aria-label="顧客別の記録実績"><table class="lr-table"><thead><tr>${['顧客','判定','代表来店','同席日数','税込売上（訂正後）','売上寄与率','記録直接寄与（参考）','記録上初回','記録上最終'].map(text=>`<th scope="col">${text}</th>`).join('')}</tr></thead><tbody>${customerRows||'<tr><td colspan="9">条件に該当する顧客はありません。</td></tr>'}</tbody></table></div>
      <div class="ops-actions">${button('前へ','customer-insights-prev',{disabled:currentPage===0})}<span>${filtered.length?`${currentPage*pageSize+1}〜${Math.min((currentPage+1)*pageSize,filtered.length)} / ${filtered.length}名`:'0名'}</span>${button('次へ','customer-insights-next',{disabled:(currentPage+1)*pageSize>=filtered.length})}</div>
      <p class="notice">記録直接寄与 = 税抜の会計額 − 在庫出庫・返却の照合済み原価 − 確定会計歩合。原価は会計ごとに円単位で丸めて集計します。全取消・未会計で消費された原価、商品・サービスの未記録原価、給与、決済事業者手数料、固定費などは含まないため、顧客別の利益ではありません。分割・統合・再オープンなどの原価が特定できない会計、原価記録が一致しない会計を含む場合は「未照合」です。</p></section>
    ${table('継続来店コホート（直近12か月）',['最初の記録月','初回観測人数','翌月','2か月後','3か月後'],cohortRows,'各月の代表会計の有無を初回観測人数で割った比率です。継続月は個別に数え、初回月より前に必ずしも来店していないことを保証しません。現在月・記録不足月・未到来月は「—」。保存された営業履歴の範囲で集計します。')}
    <div class="ops-actions">${button('コホートCSV出力（集計のみ）','customer-cohort-csv',{glyph:'download'})}</div>
    ${model.missingDates.length?`<p class="notice">会計明細の不足・不一致を検出した営業日：${escape(model.missingDates.slice(0,12).join('、'))}${model.missingDates.length>12?` ほか${model.missingDates.length-12}日`:''}</p>`:''}</div>`;
}
export function renderCustomerRankSettings(state,{escape}) {
  const settings=getCustomerRankSettings(state);
  const fields=[['lookbackDays','評価日数（直近）',30,730],['regularMinVisits','常連：最低代表来店日数',1,730],['regularMinSales','常連：最低税込売上（円）',0,1000000000],['vipMinVisits','VIP：最低代表来店日数',1,730],['vipMinSales','VIP：最低税込売上（円）',0,1000000000]];
  return `<p class="form-copy">会計訂正・返金後の記録を用いて、来店日数と税込売上の両方から自動判定します。過去の会計や顧客属性は変更しません。</p><label class="inline-check"><input type="checkbox" name="enabled"${settings.enabled?' checked':''}>自動ランクを表示する</label><div class="form-grid">${fields.map(([key,text,min,max])=>`<label class="field"><span>${escape(text)}</span><input type="number" required name="${key}" min="${min}" max="${max}" step="1" value="${settings[key]}"></label>`).join('')}</div><p class="field-help">VIP基準は常連以上で、来店日数か売上の少なくとも一方を厳しく指定します。日数の条件は集計日数以下で設定してください。</p><label class="field"><span>変更理由</span><input name="reason" required maxlength="120" placeholder="店舗の顧客管理基準を更新"></label>`;
}
export function readCustomerRankSettings(data) {
  const keys=['lookbackDays','regularMinVisits','regularMinSales','vipMinVisits','vipMinSales'];
  return {type:'saveCustomerRankSettings',settings:{enabled:data.has('enabled'),...Object.fromEntries(keys.map(key=>[key,data.get(key)===''?null:Number(data.get(key))]))},reason:String(data.get('reason')??'')};
}
