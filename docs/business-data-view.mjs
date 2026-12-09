// Read-only, revision-pinned viewer. A single page is retained in the browser;
// navigation uses the server cursor rather than reconstructing a giant state.
const names={day:'営業日',tickets:'伝票',closedDays:'締め済み営業日',floorBookings:'予約・待機履歴',cashMovements:'入出金',stock:'在庫品目',movements:'入出庫履歴',menu:'商品',cast:'キャスト',customers:'顧客',tables:'卓',printDocuments:'印刷履歴',auditLog:'操作履歴',
 np_floor_booking_records:'予約・待機履歴',np_floor_booking_tables:'予約の卓明細',np_live_visits:'利用中伝票',np_live_visit_lines:'営業中の注文明細',np_closed_ledger_lines:'締め済み注文明細',np_open_archive_lines:'退店済み注文明細',np_closed_ledger_line_extensions:'締め済み明細の追加項目',np_open_archive_line_extensions:'退店済み明細の追加項目',np_closed_ledger_line_extension_nodes:'追加項目の内訳（締め済み）',np_open_archive_line_extension_nodes:'追加項目の内訳（退店済み）',np_operations:'処理記録',np_audit_events:'監査ログ',np_state_chunks:'保存形式の管理情報',np_state_sections:'共通営業データ',np_live_visit_tenders:'営業中の決済・内金',np_closed_ledger_tenders:'締め済み決済・内金',np_closed_ledger_tickets:'締め済み伝票',np_open_archive_tickets:'退店済み伝票',np_closed_ledger_days:'締め済み営業日',np_master_catalog:'店舗マスター',np_inventory_movements:'入出庫履歴',np_print_documents:'印刷履歴'};
const label=table=>names[table.replace(/^demo:/,'')]??table.replace(/^np_/,'').replaceAll('_',' ');
export function demoBusinessManifest(state){
 return {format:'np-pos-relational-export-v1',revision:0,tables:Object.entries(state).filter(([key])=>!['receivables','receivablePayments','receivableRecoveries'].includes(key)).map(([key,value])=>({table:'demo:'+key,columns:['ordinal','value'],count:Array.isArray(value)?value.length:1}))};
}
export function demoBusinessPage(state,table,after=null,limit=20){
 const value=state[table.slice(5)],records=Array.isArray(value)?value:[value],start=after===null?0:Number(after);
 const rows=records.slice(start,start+limit).map((v,i)=>[start+i+1,v]);
 return {table,revision:0,total:records.length,rows,nextAfter:start+rows.length<records.length?String(start+rows.length):null};
}
export function validBusinessManifest(result){
 return result?.format==='np-pos-relational-export-v1'&&Array.isArray(result.tables)&&result.tables.length<=300&&new Set(result.tables.map(t=>t.table)).size===result.tables.length&&result.tables.every(t=>typeof t.table==='string'&&Array.isArray(t.columns)&&t.columns.length>0&&t.columns.every(c=>typeof c==='string')&&new Set(t.columns).size===t.columns.length&&Number.isSafeInteger(t.count)&&t.count>=0);
}
export function validBusinessPage(result,spec,after=null){
 return result?.table===spec.table&&result.total===spec.count&&Array.isArray(result.rows)&&result.rows.length<=20&&result.rows.every(r=>Array.isArray(r)&&r.length===spec.columns.length)&&(result.nextAfter===null||typeof result.nextAfter==='string'&&/^[1-9][0-9]{0,18}$/.test(result.nextAfter)&&result.nextAfter!==after&&result.rows.length>0);
}
export function renderBusinessDataView(model,{escape,button}){
 const {manifest,spec,page,loading,error,stack=[],start=0}=model;
 return `<p class="form-copy">全営業データを保存分類ごとに閲覧できます。一度に最大20行だけ取得するため、全量をメモリに読み込む必要がありません。編集は通常の各業務画面から行ってください。</p>
 <p class="form-hint">${model.demo?'デモ：この端末のサンプルデータ':'クラウド：店舗所有者のみ・保存番号 '+escape(model.revision)} ／ 機密情報に注意してください。</p>
 ${manifest?`<label class="field"><span>保存分類</span><select name="businessDataTable"${loading?' disabled':''}>${manifest.tables.map(t=>`<option value="${escape(t.table)}"${t.table===spec?.table?' selected':''}>${escape(label(t.table))}（${t.count.toLocaleString('ja-JP')}行）</option>`).join('')}</select></label>`:''}
 ${error?`<p class="notice" role="alert">${escape(error)}</p>`:''}${loading?'<p role="status">保存データを読み込んでいます…</p>':''}
 ${page&&!loading?`<p role="status">${escape(label(spec.table))}：${page.rows.length?start+1:0}〜${start+page.rows.length} / ${page.total.toLocaleString('ja-JP')}行</p>
 <div class="rotation-list">${page.rows.map((row,index)=>`<details><summary>行 ${start+index+1}　${escape(String(row[spec.columns.indexOf('record_id')]??row[spec.columns.indexOf('ticket_id')]??row[spec.columns.indexOf('booking_id')]??row[spec.columns.indexOf('business_date')]??'').slice(0,120))}</summary><pre style="white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px;max-height:280px;overflow:auto">${escape(JSON.stringify(Object.fromEntries(spec.columns.map((c,i)=>[c,row[i]])),null,2))}</pre></details>`).join('')||'<p>この分類のデータはありません。</p>'}</div>
 <div class="actions">${button('前のページ','archive-data-prev',{tone:'quiet',disabled:!stack.length})}${button('次のページ','archive-data-next',{tone:'secondary',disabled:page.nextAfter===null})}</div>`:''}
 <div class="actions">${button('履歴・保存方式へ戻る','archive-open',{tone:'quiet'})}${error?button('最新の保存版で開き直す','archive-data-reload',{tone:'secondary'}):''}</div>`;
}
