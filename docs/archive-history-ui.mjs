const statuses={paid:'会計済み',departed:'退店済み',void:'伝票取消',cancelled:'会計取消（履歴）'};
const clock=new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});

export function renderArchiveHistory(modal,{escape,yen,button}){
  const result=modal.result;
  const money=value=>value==null?'—':yen(value);
  const count=value=>value==null?'—':escape(value);
  const table=(headers,rows)=>`<table class="np-history-table"><thead><tr>${headers.map(label=>`<th scope="col">${label}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map((value,index)=>`<td data-label="${headers[index]}">${value}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  const failed=modal.failed?`<p class="notice" role="alert">${escape(modal.failed)}</p>`:'';
  const busy=modal.loading===true;
  const intro='<p class="form-copy">締め済み営業日と伝票の金額概要を30件ずつ確認できます。個人情報・注文詳細・支払内訳は含まれません。正式な帳票は従来の伝票履歴と日報で確認してください。</p>';
  const source=result?.source==='indexed'?'サーバー分割取得':result?.source==='canonical-fallback'?'分割索引の準備前（全状態から参照）':result?.source==='demo'?'デモデータから表示（取得時点）':'';
  const info=source?`<p class="form-hint" role="status">${source}</p>`:'';
  if(busy)return `${intro}<p class="notice" role="status">取得しています…</p>`;
  if(result?.day){
    const day=result.day;
    const rows=result.tickets.map(ticket=>[count(ticket.number),ticket.at==null||!Number.isFinite(new Date(ticket.at).getTime())?'—':escape(clock.format(ticket.at)),
      escape(statuses[ticket.status]??'不明'),count(ticket.guests),money(ticket.total)]);
    return `${intro}${info}${failed}<p><strong>${escape(day.date)}</strong> 確定売上 ${money(day.sales)}（${count(day.ticketCount)}組）</p>
      ${day.detailsComplete?'':'<p class="notice">旧履歴に伝票明細の不足があります。金額不明の伝票は「—」で表示します。</p>'}
      <p class="form-hint">会計取消行は履歴のため、確定売上には加算しません。</p>
      ${rows.length?table(['伝票番号','時刻','状態','人数','税込金額'],rows):'<p class="notice">取得できる伝票概要はありません。</p>'}
      <div class="actions">${button('営業日の一覧へ','archive-back',{tone:'quiet'})}${result.nextAfter==null?'':button('次の30件','archive-more',{tone:'primary'})}</div>`;
  }
  const rows=(result?.days??[]).map(day=>[button(escape(day.date),'archive-day',{id:day.date,tone:'quiet'}),count(day.ticketCount),count(day.guests),day.detailsComplete?'明細あり':'明細不足',money(day.sales)]);
  return `${intro}<div class="form-grid"><label class="field"><span>開始営業日（任意）</span><input type="date" name="archiveStart" value="${escape(modal.start??'')}"></label><label class="field"><span>終了営業日（任意）</span><input type="date" name="archiveEnd" value="${escape(modal.end??'')}"></label></div>
    <div class="actions">${button('絞り込み・再取得','archive-search',{tone:'primary'})}</div>${info}${failed}
    ${result?.unindexedDays?`<p class="notice">旧履歴 ${count(result.unindexedDays)}件は日付が不明・重複のため概要取得の対象外です。元データは削除していません。</p>`:''}
    ${rows.length?table(['営業日','組数','人数','詳細','税込売上'],rows):modal.failed?'':'<p class="notice">条件に一致する締め済み営業日はありません。営業が締め済みであることを確認してください。</p>'}
    <div class="actions">${result?.nextBefore==null?'':button('次の30件','archive-more',{tone:'primary'})}</div>`;
}
