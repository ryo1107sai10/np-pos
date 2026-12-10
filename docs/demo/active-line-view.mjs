// Read-only receipt detail. Only one server-fenced page of original records is
// retained, independently of the normal pricing/ordering workspace.
export function renderActiveLineView(model,{escape,button,yen}){
  const result=model.result,rows=result?.rows??[];
  const lineHtml=rows.map(({cursor,value})=>{
    const cancelled=value.cancelledAt!=null;
    const qty=Number.isSafeInteger(value.quantity)?value.quantity:null;
    const amount=Number.isSafeInteger(value.total)?value.total:null;
    return `<article class="active-record-row"><div class="active-record-heading">
      <div><span class="active-record-index">明細 ${escape(cursor+1)}</span><h3>${escape(value.name??'名称なし')}</h3></div>
      <span class="pill ${cancelled?'pill-overtime':'pill-active'}">${cancelled?'取消済':'有効'}</span></div>
      <dl class="active-record-values"><div><dt>数量</dt><dd>${qty===null?'—':escape(qty)+'点'}</dd></div><div><dt>記録金額</dt><dd class="money">${amount===null?'—':yen(amount)}</dd></div></dl>
      <details><summary>保存内容を確認する</summary><pre class="active-record-json">${escape(JSON.stringify(value,null,2))}</pre></details></article>`;
  }).join('');
  const pager=result?`<div class="actions active-record-pager">${button('前のページ','active-record-prev',{disabled:!model.trail?.length||model.loading})}<span role="status">${rows.length?escape(rows[0].cursor+1)+'–'+escape(rows.at(-1).cursor+1)+' 明細':'0明細'}</span>${button('次のページ','active-record-next',{disabled:result.next===null||model.loading,tone:'secondary'})}</div>`:'';
  return `<div class="modal-context"><strong>伝票 No. ${escape(model.number)}</strong><span>${escape(model.tableLabel)}</span></div>
    <p class="form-copy">明細を小さな単位で取得します。最新の保存版で確認できる閲覧専用の画面です。取消済みの注文も含みます。</p>
    ${model.loading?'<p class="notice" role="status">明細を取得しています…</p>':''}
    ${model.error?`<p class="notice" role="alert">${escape(model.error)}</p>`:''}
    ${result?`<section class="active-record-list" aria-label="保存済み注文明細">${lineHtml||'<p class="field-help">明細がありません。</p>'}</section>${pager}`:''}`;
}
