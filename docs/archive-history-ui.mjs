import {renderArchivedCashPanel} from './archived-cash-ui.mjs';
const statuses={paid:'会計済み',departed:'退店済み',void:'伝票取消',cancelled:'会計取消（履歴）'};
const clock=new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const tenderLabels={cash:'現金',card:'カード',qr:'QR決済'};
const sections={lines:'注文明細',payments:'支払内訳',deposits:'前受金'};
const fields=['lines','payments','deposits'];

// The demo uses the same day→record→child page shape and a frozen history
// snapshot. Only the rendered financial fields below are shown to the operator.
export function demoClosedLedgerPage(state,{date,kind='day',record,after=null,revision=0,limit=30}){
  if(revision!==0||!Number.isInteger(limit)||limit<1||limit>30)throw new Error('履歴の表示位置を確認してください。');
  const days=(state?.closedDays??[]).filter(day=>day?.date===date);
  if(days.length!==1)throw new Error('締め済み営業日の元記録を確認してください。');
  const day=days[0],visits=day.ticketSnapshots??[],cancellations=(state.cancelledSettlements??[]).filter(row=>row.date===date);
  if(!Array.isArray(visits)||[...visits,...cancellations.map(row=>row.receipt)].some(ticket=>!ticket?.id))throw new Error('元の伝票明細が不足しています。');
  const common={source:'demo',date,kind,revision:0};
  if(kind==='day'){const header={...day};delete header.ticketSnapshots;return {...common,day:header,ticketSnapshotsPresent:Array.isArray(day.ticketSnapshots),visitCount:visits.length,cancellationCount:cancellations.length};}
  const inputs=[...visits.map(ticket=>({ticket,kind:'visit',recordId:ticket.id})),...cancellations.map(cancellation=>({ticket:cancellation.receipt,kind:'cancellation',recordId:cancellation.id,cancellation}))];
  let rows;
  if(kind==='tickets')rows=inputs.map((entry,ordinal)=>{
    const {ticket,recordId}=entry,header={...ticket};
    for(const field of fields)delete header[field];
    return {ordinal,kind:entry.kind,recordId,ticketId:ticket.id,number:ticket.number,status:ticket.status,totalYen:ticket.settlement?.total??null,
      arrays:Object.fromEntries(fields.map(field=>[field,Array.isArray(ticket[field])])),counts:Object.fromEntries(fields.map(field=>[field,ticket[field]?.length??0])),ticket:header};
  });
  else{
    const selected=inputs[record];if(!selected||!fields.includes(kind))throw new Error('締め済み伝票が見つかりません。');
    rows=(selected.ticket[kind]??[]).map((value,ordinal)=>kind==='lines'?{ordinal,lineId:value.id,quantity:value.quantity,unitPriceYen:value.price,totalYen:value.total,cancelledAt:value.cancelledAt,line:value}
      :{ordinal,tenderId:value.id??null,method:value.method,amountYen:value.amount,cardFeeYen:value.cardFee??null,tender:value});
  }
  const page=rows.filter(row=>after===null||row.ordinal>after).slice(0,limit+1),records=page.slice(0,limit);
  return {...common,records,nextAfter:page.length>limit?records.at(-1).ordinal:null};
}

function renderLedger(modal,{escape,yen,button,registerCorrection,cashCorrection,paymentCorrection}){
  const ledger=modal.ledger,result=ledger.result,header=ledger.header,selected=ledger.selected;
  const money=value=>value==null?'—':yen(value),count=value=>value==null?'—':escape(value);
  const table=(headers,rows)=>`<table class="np-history-table"><thead><tr>${headers.map(label=>`<th scope="col">${label}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map((value,index)=>`<td data-label="${headers[index]}">${value}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  const intro=`<p class="form-copy">締め済み伝票の詳細　<strong>${escape(ledger.date)}</strong>。会計番号・商品・表示対象の決済だけを確認できます。</p>`;
  if(modal.loading)return intro+'<p class="notice" role="status">取得しています…</p>';
  const failed=modal.failed?`<p class="notice" role="alert">${escape(modal.failed)}</p>`:'';
  const source=result?.source==='indexed'?'サーバー明細分割取得':result?.source==='canonical-fallback'?'元の営業データから参照':result?.source==='demo'?'デモデータから表示（取得時点）':'';
  const info=source?`<p class="form-hint" role="status">${source}</p>`:'';
  const more=result?.nextAfter==null?'':button('次の30件','archive-ledger-more',{tone:'primary'});
  const prev=result&&ledger.trail?.length?button('前の30件','archive-ledger-prev',{tone:'quiet'}):'';
  const page=result?`<p class="form-hint" role="status">ページ ${(ledger.trail?.length??0)+1} ／ 保存版 ${escape(result.revision)}</p>`:'';
  const back=button(modal.periodLedger?'期間集計へ戻る':'伝票概要へ','archive-ledger-back',{tone:'quiet'});
  const reload=modal.failed&&!modal.periodLedger?button('履歴を再取得','archive-ledger-reload',{tone:'primary'}):'';
  const register=registerCorrection&&!modal.failed?`<section class="panel"><h3>締め時のレジ残高</h3><dl class="lr-money-list"><div><dt>理論残高</dt><dd>${money(registerCorrection.expectedCash)}</dd></div><div><dt>実残高</dt><dd>${money(registerCorrection.actualCash)}</dd></div><div><dt>差額</dt><dd>${money(registerCorrection.discrepancy)}</dd></div></dl><div class="actions">${button('実残高を訂正','archive-register-correct',{id:registerCorrection.date,tone:'quiet'})}</div></section>`:'';
  if(ledger.kind==='tickets'){
    const rows=(result?.records??[]).map(record=>[count(record.number),escape(record.kind==='cancellation'?statuses.cancelled:statuses[record.status]??'不明'),money(record.totalYen),button('明細を確認','archive-ledger-detail',{id:record.ordinal,tone:'quiet'})]);
    return `${intro}${info}${page}${failed}${register}${!modal.failed?renderArchivedCashPanel(cashCorrection,modal,{escape,yen,button}):''}${header&&!header.ticketSnapshotsPresent?'<p class="notice">旧日報には元伝票配列がありません。</p>':''}${rows.length?table(['伝票番号','状態','確定金額','詳細'],rows):modal.failed?'':'<p class="notice">取得できる伝票明細はありません。</p>'}
      <div class="actions">${back}${reload}${prev}${more}</div>`;
  }
  const tabs=Object.entries(sections).map(([kind,label])=>button(label,'archive-ledger-section',{id:kind,tone:ledger.kind===kind?'primary':'quiet'})).join('');
  const rows=ledger.kind==='lines'?(result?.records??[]).map(row=>[escape(typeof row.line?.name==='string'?row.line.name:'商品'),count(row.quantity),money(row.unitPriceYen),money(row.totalYen),row.cancelledAt==null?'有効':'取消'])
    :(result?.records??[]).filter(row=>Object.hasOwn(tenderLabels,row.method)).map(row=>[tenderLabels[row.method],money(row.amountYen),money(row.cardFeeYen)]);
  const detail=rows.length?table(ledger.kind==='lines'?['商品','数量','単価','金額','状態']:['決済方法','金額','決済加算'],rows):modal.failed?'':'<p class="notice">表示できる明細はありません。</p>';
  return `${intro}${info}${page}${failed}<p><strong>伝票 No. ${count(selected?.number)}　${escape(sections[ledger.kind]??'明細')}</strong></p><p class="form-hint" style="overflow-wrap:anywhere">伝票ID：${escape(selected?.ticketId??'—')}</p><div class="actions">${tabs}</div>${detail}${paymentCorrection?`<div class="actions">${button('支払方法を訂正','archive-tender-correct',{id:paymentCorrection.ticket.id,tone:'primary'})}</div>`:''}
    <div class="actions">${button('詳細伝票一覧へ','archive-ledger-list',{tone:'quiet'})}${back}${reload}${prev}${more}</div>`;
}

export function demoArchiveCapacity(state){
  const closedDays=state?.closedDays??[];
  return {demo:true,closedDays:closedDays.length,historyBytes:new TextEncoder().encode(JSON.stringify(closedDays)).byteLength,
    aggregateBytes:new TextEncoder().encode(JSON.stringify(state)).byteLength,reason:'demo-estimate'};
}
function renderCapacity(modal,{escape,button}){
  const capacity=modal.capacity;
  const size=value=>Number.isSafeInteger(value)&&value>=0?`${(value/1048576).toFixed(2)} MiB`:'—';
  const reasons={'already-normalized':'正規化台帳を締め済み履歴の保存元として使用しています。','owner-required':'保存方式の変更は店舗作成者に限定されます。','no-history':'締め済み営業日がありません。','store-open':'営業を閉店してから適合検査を実行してください。','unsupported':'分割保存に適合しない旧履歴または容量超過があります。元データは保持されています。','eligible':'分割保存に必要な形式の検査に合格しました。実際の切替はバックアップと隔離検証後に管理者が実施します。','demo-estimate':'これは端末内のデモデータの概算です。実際のクラウド保存方式の適合検査・切替は行いません。'};
  const split=capacity?.normalized===true&&Number.isSafeInteger(capacity.liveBytes)&&Number.isSafeInteger(capacity.liveMaxBytes)&&Number.isSafeInteger(capacity.historyMaxBytes);
  const count=capacity?.closedDays===null?'件数の全取得を省略':`${escape(capacity?.closedDays??'—')}日`;
  const splitRows=split?`<dl class="lr-money-list"><div><dt>営業中・設定等</dt><dd>${size(capacity.liveBytes)} / ${size(capacity.liveMaxBytes)}</dd></div><div><dt>締め済み正規化履歴</dt><dd>${size(capacity.historyBytes)} / ${size(capacity.historyMaxBytes)}</dd></div>${capacity.mediaNormalized?`<div><dt>顧客写真（独立保存）</dt><dd>${size(capacity.mediaBytes)} / ${size(capacity.mediaMaxBytes)} ／ ${escape(capacity.mediaCount??'—')}件</dd></div>`:''}<div><dt>全データ（論理容量）</dt><dd>${size(capacity.aggregateBytes)} / ${size(capacity.maxBytes)}</dd></div><div><dt>全体取得の上限</dt><dd>${size(capacity.fullStateMaxBytes)}</dd></div></dl>${capacity.fullStateAvailable===false?`<p class="notice">全体取得は上限を超えています。${modal.liveScope?'履歴は分割閲覧し、営業限定モードで対応操作を行います。':'履歴の分割閲覧のみ可能です。'}</p>`:''}`:'';
  const mediaReasons={'media-eligible':'顧客写真を独立した領域に移し、通常の営業データ読み込みから分離できます。','media-already-normalized':'顧客写真は独立して保存されています。','media-owner-required':'画像保存方式の変更は店舗作成者のみ行えます。','media-store-open':'閉店してから画像保存方式を変更してください。','media-unsupported':'現在のデータでは画像の分割保存を開始できません。元データは保持されています。'};
  const historyAction=capacity?.eligible?`<p>閉店済みの履歴を独立した台帳に移します。最新版の全端末と独立バックアップを確認してください。</p><label class="field"><span>切替理由（必須）</span><input name="historyCompactionReason" maxlength="300" value="${escape(modal.mediaAttempt?.kind==='history'?modal.mediaAttempt.reason:'')}" placeholder="例：締め履歴を分離する"></label><div class="actions">${button('締め履歴の保存方式を切り替える','archive-history-compact',{tone:'primary',disabled:modal.loading})}</div>`:'';
  const media=capacity?.mediaReason?`<h4>顧客写真の独立保存</h4><p class="form-hint">${escape(mediaReasons[capacity.mediaReason]??'')}</p>${capacity.mediaEligible?`<p>分離予定：${escape(capacity.mediaPreviewCount??0)}件 ／ ${size(capacity.mediaPreviewBytes)}。切替後は旧保存方式のサーバーに戻せません。全端末を最新版に更新し、独立バックアップを確認してから実行してください。</p><label class="field"><span>切替理由（必須）</span><input name="mediaCompactionReason" maxlength="300" value="${escape(modal.mediaAttempt?.kind==='media'?modal.mediaAttempt.reason:'')}" placeholder="例：写真を独立保存する"></label><div class="actions">${button('写真の保存方式を切り替える','archive-media-compact',{tone:'primary',disabled:modal.loading})}</div>`:''}`:'';
  const entityReasons={'entity-eligible':'営業伝票・顧客・商品・在庫などを個別レコードで保存できます。締め済み履歴と写真の独立領域も拡張します。','entity-already-normalized':'個別レコード保存を使用しています。','entity-owner-required':'変更は店舗作成者に限定されます。','entity-store-open':'営業を閉店してから変更してください。','entity-unsupported':'現在の保存内容は変更条件を満たしていません。元データは保持されています。'};
  const entities=capacity?.entityReason?`<h4>個別レコード保存（V5）</h4><p class="form-hint">${escape(entityReasons[capacity.entityReason]??'')}</p>${capacity.entityNormalized?`<p>レコード行：${escape(capacity.entityRowsCount??'—')}行。締め履歴・写真を独立保存しています。</p>`:''}${capacity.entityEligible?`<p>分離予定：${escape(capacity.entityPreviewRows??0)}行。移行前に独立バックアップと最新版への更新を確認してください。移行後は旧サーバーには戻せません。</p><label class="field"><span>切替理由（必須）</span><input name="entityCompactionReason" maxlength="300" value="${escape(modal.mediaAttempt?.kind==='entities'?modal.mediaAttempt.reason:'')}" placeholder="例：大容量営業データへ対応する"></label><div class="actions">${button('個別レコード保存へ切り替える','archive-entities-compact',{tone:'primary',disabled:modal.loading})}</div>`:''}`:'';
  const inventoryReasons={'inventory-eligible':'入出庫履歴を専用の台帳領域へ移し、営業中データの容量から分離できます。','inventory-already-externalized':'在庫台帳は専用領域に保存されています。','inventory-owner-required':'変更は店舗作成者に限定されます。','inventory-store-open':'営業を閉店してから変更してください。','inventory-unsupported':'現在の在庫データでは台帳の分離を開始できません。元データは保持されています。','inventory-entities-required':'先に個別レコード保存（V5）へ切り替えてください。','inventory-not-checked':'適合を確認できませんでした。'};
  const inventory=capacity?.inventoryReason?`<h4>在庫台帳の独立保存（V6）</h4><p class="form-hint">${escape(inventoryReasons[capacity.inventoryReason]??'')}</p>${capacity.inventoryExternalized?`<p>台帳：${escape(capacity.inventoryMovementCount??'—')}件 ／ ${size(capacity.inventoryBytes)}。営業中データの容量には数えません。</p>`:`<p>現在の入出庫履歴：${escape(capacity.inventoryMovementCount??'—')}件 ／ ${size(capacity.inventoryBytes)}。</p>`}${capacity.inventoryEligible?`<p>分離予定：${escape(capacity.inventoryPreviewCount??0)}件 ／ ${size(capacity.inventoryPreviewBytes)}。移行前に独立バックアップと最新版への更新を確認してください。移行後は旧サーバーには戻せません。</p><label class="field"><span>切替理由（必須）</span><input name="inventoryCompactionReason" maxlength="300" value="${escape(modal.mediaAttempt?.kind==='inventory'?modal.mediaAttempt.reason:'')}" placeholder="例：在庫履歴を専用台帳へ分離する"></label><div class="actions">${button('在庫台帳の保存方式を切り替える','archive-inventory-compact',{tone:'primary',disabled:modal.loading})}</div>`:''}`:'';
  const typedReasons={'typed-eligible':'伝票・決済・勤怠・給与を型付き業務台帳へ分離し、入出金履歴を独立領域に移せます。','typed-already-normalized':'業務台帳の個別レコード保存を使用しています。','typed-inventory-required':'先に在庫台帳（V6）へ切り替えてください。','typed-owner-required':'変更は店舗作成者に限定されます。','typed-store-open':'閉店してから変更してください。','typed-unsupported':'現在のデータは移行条件を満たしていません。元データは保持されています。'};
  const typed=capacity?.typedReason?`<h4>型付き業務台帳（V7）</h4><p class="form-hint">${escape(typedReasons[capacity.typedReason]??'')}</p>${capacity.typedNormalized?`<p>業務レコード ${escape(capacity.typedRowCount??0)}行 ／ 入出金 ${escape(capacity.cashCount??0)}件（${size(capacity.cashBytes)} / ${size(capacity.cashMaxBytes)}）</p>`:''}${capacity.typedEligible?`<p>移行予定：業務レコード ${escape(capacity.typedPreviewRows??0)}行、入出金 ${escape(capacity.cashPreviewCount??0)}件。最新版への更新と独立バックアップを確認してください。</p><label class="field"><span>切替理由（必須）</span><input name="operationalCompactionReason" maxlength="300" value="${escape(modal.mediaAttempt?.kind==='operational'?modal.mediaAttempt.reason:'')}" placeholder="例：会計と勤怠の業務台帳へ移行する"></label><div class="actions">${button('業務台帳の保存方式を切り替える','archive-operational-compact',{tone:'primary',disabled:modal.loading})}</div>`:''}`:'';
  const relationReasons={'relations-eligible':'業務レコードをID・関連キー・項目値に分解し、給与記録を独立領域へ移します。','relations-already-normalized':'V8の関連レコード保存を使用しています。','relations-v7-required':'先にV7の業務台帳へ切り替えてください。','relations-owner-required':'変更は店舗作成者に限定されます。','relations-store-open':'閉店してから変更してください。','relations-unsupported':'保存方式を切り替えられません。元データは保持されています。'};
  const relations=capacity?.relationsReason?`<h4>業務関連レコード（V8）</h4><p class="form-hint">${escape(relationReasons[capacity.relationsReason]??'')}</p>${capacity.relationalNormalized?`<p>項目値 ${escape(capacity.relationCellCount??0)}件 ／ 給与記録 ${escape(capacity.payrollCount??0)}件（${size(capacity.payrollBytes)} / ${size(capacity.payrollMaxBytes)}）</p>`:''}${capacity.relationsEligible?`<p>分解予定：${escape(capacity.relationPreviewCells??0)}項目。独立バックアップと全端末の更新を確認してください。</p><label class="field"><span>切替理由（必須）</span><input name="relationsCompactionReason" maxlength="300" value="${escape(modal.mediaAttempt?.kind==='relations'?modal.mediaAttempt.reason:'')}" placeholder="例：関連レコードと給与台帳を分離"></label><div class="actions">${button('V8関連レコードへ切り替える','archive-relations-compact',{tone:'primary',disabled:modal.loading})}</div>`:''}`:'';
  const attendanceReasons={'attendance-eligible':'勤怠履歴を独立した台帳容量に分け、普段の営業では直近・未退勤・確認待ちだけを取得します。','attendance-already-normalized':'勤怠台帳の独立保存を使用しています。','attendance-v8-required':'先にV8の関連レコード保存を使用してください。','attendance-owner-required':'切替は店舗作成者に限定されます。','attendance-store-open':'営業を閉店してから変更してください。','attendance-unsupported':'現在の保存内容は移行条件を満たしていません。元データは保持されています。'};
  const attendance=capacity?.attendanceReason?`<h4>勤怠台帳の独立保存（V9）</h4><p class="form-hint">${escape(attendanceReasons[capacity.attendanceReason]??'')}</p>${capacity.attendanceNormalized?`<p>勤怠 ${escape(capacity.attendanceCount??0)}件 ／ ${size(capacity.attendanceBytes)} / ${size(capacity.attendanceMaxBytes)}</p>`:''}${capacity.attendanceEligible?`<p>分離予定：${escape(capacity.attendancePreviewCount??0)}件。独立バックアップと全端末の更新を確認してください。</p><label class="field"><span>切替理由（必須）</span><input name="attendanceCompactionReason" maxlength="300" value="${escape(modal.mediaAttempt?.kind==='attendance'?modal.mediaAttempt.reason:'')}" placeholder="例：勤怠履歴を分離"></label><div class="actions">${button('V9勤怠台帳へ切り替える','archive-attendance-compact',{tone:'primary',disabled:modal.loading})}</div>`:''}`:'';
  const scheduleReasons={'schedule-eligible':'日別勤務とシフトを専用の台帳に保存し、営業時は直近のシフトのみ取得します。','schedule-already-normalized':'日別勤務・シフトの独立保存を使用しています。','schedule-v9-required':'先にV9の勤怠台帳へ変更してください。','schedule-owner-required':'切替は店舗作成者に限定されます。','schedule-store-open':'営業を閉店してから変更してください。','schedule-unsupported':'現在の保存内容は移行条件を満たしていません。元データは保持されています。'};
  const schedule=capacity?.scheduleReason?`<h4>日別勤務・シフトの独立保存（V10）</h4><p class="form-hint">${escape(scheduleReasons[capacity.scheduleReason]??'')}</p>${capacity.scheduleNormalized?`<p>日別勤務 ${escape(capacity.dailyWorkCount??0)}件 ／ ${size(capacity.dailyWorkBytes)} / ${size(capacity.dailyWorkMaxBytes)}<br>シフト ${escape(capacity.shiftJournalCount??0)}件 ／ ${size(capacity.shiftJournalBytes)} / ${size(capacity.shiftJournalMaxBytes)}</p>`:''}${capacity.scheduleEligible?`<p>分離予定：${escape(capacity.schedulePreviewCount??0)}件。独立バックアップと全端末の更新を確認してください。</p><label class="field"><span>切替理由（必須）</span><input name="scheduleCompactionReason" maxlength="300" value="${escape(modal.mediaAttempt?.kind==='schedule'?modal.mediaAttempt.reason:'')}" placeholder="例：勤務集計・シフト履歴を分離"></label><div class="actions">${button('V10勤務・シフト台帳へ切り替える','archive-schedule-compact',{tone:'primary',disabled:modal.loading})}</div>`:''}`:'';
  const ticketReasons={'ticket-eligible':'伝票、注文明細、決済、前受金を専用の関係テーブルに移します。閉店後の大容量キャッシュは次の開店時に読み込みません。','ticket-already-normalized':'営業伝票専用台帳を使用しています。','ticket-v10-required':'先にV10の日別勤務・シフト台帳を使用してください。','ticket-owner-required':'切替は店舗作成者に限定されます。','ticket-store-open':'営業を閉店してから変更してください。','ticket-unsupported':'現在の保存内容は移行条件を満たしていません。元データは保持されています。'};
  const nativeTickets=capacity?.ticketReason?`<h4>営業伝票の専用台帳（V11）</h4><p class="form-hint">${escape(ticketReasons[capacity.ticketReason]??'')}</p>${capacity.nativeTickets?`<p>伝票 ${escape(capacity.ticketCount??0)}件 ／ 注文明細 ${escape(capacity.lineCount??0)}件 ／ 決済 ${escape(capacity.paymentCount??0)}件 ／ 前受金 ${escape(capacity.depositCount??0)}件<br>専用台帳 ${size(capacity.ticketBytes)} / ${size(capacity.ticketMaxBytes)}（営業中の全伝票画面 ${size(capacity.activeTicketMaxBytes)} まで）</p>`:''}${capacity.ticketEligible?`<p>変換予定：${escape(capacity.ticketPreviewCount??0)}伝票。独立バックアップと全端末の更新を確認してください。</p><label class="field"><span>切替理由（必須）</span><input name="ticketCompactionReason" maxlength="300" value="${escape(modal.mediaAttempt?.kind==='tickets'?modal.mediaAttempt.reason:'')}" placeholder="例：営業伝票を専用台帳へ"></label><div class="actions">${button('V11営業伝票台帳へ切り替える','archive-tickets-compact',{tone:'primary',disabled:modal.loading})}</div>`:''}`:'';
  const activeReasons={'active-ticket-eligible':'営業中も退店済み伝票の全量を読み込まず、完了伝票と売上等の集計を独立保存します。','active-ticket-already-normalized':'利用中の卓と完了伝票を分けた営業処理を使用しています。','active-ticket-v11-required':'先にV11の営業伝票専用台帳へ変更してください。','active-ticket-owner-required':'切替は店舗作成者に限定されます。','active-ticket-store-open':'閉店してから変更してください。','active-ticket-unsupported':'移行条件を満たしていません。元データは保持されています。'};
  const activeTickets=capacity?.activeTicketReason?`<h4>営業中の対象伝票処理（V12）</h4><p class="form-hint">${escape(activeReasons[capacity.activeTicketReason]??'')}</p>${capacity.activeTicketMode?`<p>利用中・退店待ち ${escape(capacity.activeTicketCount??0)}件 ／ ${size(capacity.activeTicketBytes)}。退店済みと分離して取得します。</p>`:''}${capacity.activeTicketEligible?`<label class="field"><span>切替理由（必須）</span><input name="activeTicketCompactionReason" maxlength="300" value="${escape(modal.mediaAttempt?.kind==='active-tickets'?modal.mediaAttempt.reason:'')}" placeholder="例：完了伝票を営業中に分離"></label><div class="actions">${button('V12対象伝票台帳へ切り替える','archive-active-tickets-compact',{tone:'primary',disabled:modal.loading})}</div>`:''}`:'';
  const catalog=capacity?.masterCatalog?`<h4>店舗マスター台帳（V13）</h4><p>全マスター ${size(capacity.masterBytes)} / ${size(capacity.masterMaxBytes)} ／ 有効マスター ${size(capacity.masterActiveBytes)} / ${size(capacity.masterActiveMaxBytes)} ／ ${escape(capacity.masterCount??0)}件</p>`:'';
  const targeted=capacity?.activeTicketMode?`<h4>利用中の卓・伝票の個別取得（V13）</h4><p class="form-hint">${capacity.targetedTicketMode?'有効：利用中の全伝票を読み込まず、選択した伝票ごとに取得します。':capacity.targetedTicketEligible?'店舗所有者は閉店中に個別取得方式へ切り替えできます。':'V12の閉店店舗で所有者が切り替えできます。'}</p>${capacity.targetedTicketEligible?`<label class="field"><span>切替理由（必須）</span><input name="targetedTicketCompactionReason" maxlength="300"></label><div class="actions">${button('利用中伝票を個別取得に切り替え','archive-targeted-tickets-compact',{tone:'primary'})}</div>`:''}`:'';
  const profileRules=capacity?.targetedTicketMode?`<h4>顧客詳細・商品設定台帳（V14）</h4><p class="form-hint">${capacity.customerProfileMode?'顧客詳細・写真・商品オプション・料金履歴・歩合履歴を独立保存します。':capacity.profileRuleEligible?'閉店中の店舗所有者は、顧客詳細・料金・歩合を独立保存する方式へ切替できます。':'切替にはV13、閉店状態、店舗所有者の権限が必要です。'}</p>${capacity.customerProfileMode?`<p>顧客詳細 ${size(capacity.customerProfileBytes)} / ${size(capacity.customerProfileMaxBytes)} ／ ${escape(capacity.customerProfileCount??0)}件<br>料金・歩合設定 ${size(capacity.configRuleBytes)} / ${size(capacity.configRuleMaxBytes)} ／ ${escape(capacity.configRuleCount??0)}設定・${escape(capacity.configRuleVersionCount??0)}版</p>`:''}${capacity.profileRuleEligible?`<label class="field"><span>切替理由（必須）</span><input name="profileRuleCompactionReason" maxlength="300" value="${escape(modal.mediaAttempt?.kind==='profile-rules'?modal.mediaAttempt.reason:'')}" placeholder="例：顧客と料金設定を独立保存"></label><div class="actions">${button('V14顧客・商品設定台帳へ切り替える','archive-profile-rules-compact',{tone:'primary',disabled:modal.loading})}</div>`:''}`:'';
  return `<div class="panel" style="margin-top:12px"><h3>締め済み履歴の保存方式</h3><p class="form-hint">履歴の重複保存を分離できるかを確認します。データは変更しません。</p><div class="actions">${button('保存方式の事前確認','archive-storage-check',{tone:'quiet'})}</div>${modal.capacityError?`<p class="notice" role="alert">${escape(modal.capacityError)}</p>`:''}${capacity?`<p role="status">締め済み営業日 ${count} ／ 履歴 ${size(capacity.historyBytes)} ／ 全データ ${size(capacity.aggregateBytes)}</p>${splitRows}<p class="form-hint">${escape(reasons[capacity.reason]??'最新の保存状態を確認してください。')}</p>${historyAction}${media}${entities}${inventory}${typed}${relations}${attendance}${schedule}${nativeTickets}${activeTickets}${targeted}${catalog}${profileRules}${capacity.demo?`<div class="notice"><strong>クラウドの顧客・商品設定台帳（V14）</strong><p>締め済み履歴128 MiB・顧客写真64 MiB・営業中データ16 MiB（V5 合計208 MiB）に、独立した在庫履歴128 MiBを追加（V6 合計336 MiB）、さらに独立した入出金履歴128 MiB（V7 合計464 MiB）、V8では給与記録を独立して128 MiB（V8 合計592 MiB）、V9では勤怠履歴を独立して128 MiB（V9 合計720 MiB）。V10では日別勤務とシフトをそれぞれ128 MiBの独立台帳として加え、合計976 MiB。V11では営業伝票・注文・決済の専用台帳を128 MiB追加し、合計1104 MiB。V12では退店済みを分離します。V13では大容量営業の卓一覧と利用中伝票の明細を別取得し、個別伝票4 MiB・伝票台帳全体128 MiBの論理予算で管理します。商品・在庫・キャスト・卓のマスター台帳も128 MiBの独立領域へ分離（V13 合計1232 MiB）します。V14では顧客詳細128 MiBと料金・歩合設定16 MiBを営業中データとは別に確保（V14 合計1376 MiB）し、商品オプションも関係テーブルに保存します。この公開デモは端末内データのみなので、クラウドの保存方式変更・実容量の検査は行いません。</p></div>`:''}<p class="form-hint">全状態の取得には引き続き容量制限があります。データの削除は不要です。</p>`:''}</div>`;
}

function renderPeriod(modal,{escape,yen,button}){
  const result=modal.period,error=modal.periodError;
  if(!result&&!error)return '';
  if(error)return `<p class="notice" role="alert">${escape(error)}</p>`;
  const labels=[['sales','確定売上'],['guests','人数'],['tickets','組数'],['cash','現金受取'],['card','カード受取'],['qr','QR決済受取'],['expenses','経費'],['cashIn','入金'],['cashOut','出金']];
  const register=[['openingCash','開始現金'],['expectedCash','理論残高'],['actualCash','実残高'],['discrepancy','現金差異']];
  const format=(key,value)=>value==null?'—':key==='guests'||key==='tickets'?escape(value):yen(value);
  const page=Number.isSafeInteger(modal.periodPage)&&modal.periodPage>=0?modal.periodPage:0;
  const rows=result.rows.slice(page*30,(page+1)*30);
  const table=(fields,details=false)=>`<table class="np-history-table"><thead><tr><th scope="col">営業日</th>${fields.map(([,label])=>`<th scope="col">${label}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr><td data-label="営業日">${details?button(escape(row.date),'archive-period-detail',{id:row.date,tone:'quiet'}):escape(row.date)}</td>${fields.map(([key,label])=>`<td data-label="${label}">${format(key,row[key])}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  return `<section class="panel" style="margin-top:12px"><h3>締め済み期間集計</h3><p>${escape(result.start)} 〜 ${escape(result.end)} ／ ${escape(result.days)}営業日 ／ 履歴版 ${escape(result.revision)}</p>
    <p class="form-hint">訂正後の締め済み集計から取得しています。返金・取消の履歴は重複加算しません。受取額は保存された決済・前受の合計で、返金後の売上とは別です。営業中の金額や当初の締め証跡は含みません。</p>
    ${result.days?`<dl class="lr-money-list">${labels.map(([key,label])=>`<div><dt>${label}</dt><dd>${format(key,result.totals[key])}${result.missing[key]?`（${escape(result.missing[key])}日 不明）`:''}</dd></div>`).join('')}</dl><p class="form-hint">未保存・不正な集計値は「—」です。欠損日を0とはみなさず、該当項目の合計は表示しません。レジ残高は日別値のみで合算しません。</p>
    <div class="actions">${button('締め済み日別CSV','archive-period-csv',{tone:'primary'})}</div><p class="form-hint">取得時点の全対象日（表示ページに限定しません）を書き出します。不明値は空欄、freee用CSVとは別形式です。日別一覧の営業日を選ぶと同じ履歴版の伝票を確認できます。</p><details><summary>日別の売上・受取・経費</summary>${table(labels,true)}</details><details><summary>日別のレジ残高</summary>${table(register)}</details>
    <p>日別ページ ${page+1} / ${Math.ceil(result.days/30)}</p><div class="actions">${page?button('前の30日','archive-period-prev',{tone:'quiet'}):''}${(page+1)*30<result.days?button('次の30日','archive-period-next',{tone:'quiet'}):''}</div>`:'<p class="notice">対象の確定済み営業日がありません。売上が0円だったという意味ではありません。</p>'}</section>`;
}

export function renderArchiveHistory(modal,{escape,yen,button,registerCorrection,cashCorrection,paymentCorrection}){
  if(modal.ledger)return renderLedger(modal,{escape,yen,button,registerCorrection,cashCorrection,paymentCorrection});
  const result=modal.result;
  const money=value=>value==null?'—':yen(value);
  const count=value=>value==null?'—':escape(value);
  const table=(headers,rows)=>`<table class="np-history-table"><thead><tr>${headers.map(label=>`<th scope="col">${label}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map((value,index)=>`<td data-label="${headers[index]}">${value}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  const failed=modal.failed?`<p class="notice" role="alert">${escape(modal.failed)}</p>`:'';
  const busy=modal.loading===true;
  const intro=`<p class="form-copy">締め済み営業日と伝票の金額概要を30件ずつ確認できます。個人情報は含まれません。${modal.historyReadOnly?'営業データ全体は未取得ですが、締め済みの限定期間（366日以内）は索引から集計できます。営業操作はできません。':modal.liveScope?'締め済みの限定期間（366日以内）は索引から取得できます。正式な帳票は、通常の全体取得ができる場合に限ります。':'正式な帳票は従来の伝票履歴と日報で確認してください。'}</p>`;
  const source=result?.source==='indexed'?'サーバー分割取得':result?.source==='canonical-fallback'?'分割索引の準備前（全状態から参照）':result?.source==='demo'?'デモデータから表示（取得時点）':'';
  const info=source?`<p class="form-hint" role="status">${source}</p>`:'';
  if(busy)return `${intro}<p class="notice" role="status">取得しています…</p>`;
  const page=result?`<p class="form-hint" role="status">ページ ${(modal.archiveTrail?.length??0)+1} ／ 保存版 ${escape(result.revision??'—')}</p>`:'';
  const prev=result&&modal.archiveTrail?.length?button('前の30件','archive-prev',{tone:'quiet'}):'';
  if(result?.day){
    const day=result.day;
    const rows=result.tickets.map(ticket=>[count(ticket.number),ticket.at==null||!Number.isFinite(new Date(ticket.at).getTime())?'—':escape(clock.format(ticket.at)),
      escape(statuses[ticket.status]??'不明'),count(ticket.guests),money(ticket.total)]);
    return `${intro}${info}${page}${failed}<p><strong>${escape(day.date)}</strong> 確定売上 ${money(day.sales)}（${count(day.ticketCount)}組）</p>
      ${day.detailsComplete?'':'<p class="notice">旧履歴に伝票明細の不足があります。金額不明の伝票は「—」で表示します。</p>'}
      <p class="form-hint">会計取消行は履歴のため、確定売上には加算しません。</p>
      ${rows.length?table(['伝票番号','時刻','状態','人数','税込金額'],rows):'<p class="notice">取得できる伝票概要はありません。</p>'}
      <div class="actions">${button('営業日の一覧へ','archive-back',{tone:'quiet'})}${button('会計・注文明細を確認','archive-ledger-open',{tone:'primary'})}${prev}${result.nextAfter==null?'':button('次の30件','archive-more',{tone:'primary'})}</div>`;
  }
  const rows=(result?.days??[]).map(day=>[button(escape(day.date),'archive-day',{id:day.date,tone:'quiet'}),count(day.ticketCount),count(day.guests),day.detailsComplete?'明細あり':'明細不足',money(day.sales)]);
  return `${intro}<div class="form-grid"><label class="field"><span>開始営業日（任意）</span><input type="date" name="archiveStart" value="${escape(modal.start??'')}"></label><label class="field"><span>終了営業日（任意）</span><input type="date" name="archiveEnd" value="${escape(modal.end??'')}"></label></div>
    <div class="actions">${button('絞り込み・再取得','archive-search',{tone:'primary'})}${button('期間集計','archive-period',{tone:'quiet'})}</div><p class="form-hint">期間集計は開始・終了営業日を入力（366日以内）。</p>${renderPeriod(modal,{escape,yen,button})}${info}${page}${failed}
    ${result?.unindexedDays?`<p class="notice">旧履歴 ${count(result.unindexedDays)}件は日付が不明・重複のため概要取得の対象外です。元データは削除していません。</p>`:''}
    ${rows.length?table(['営業日','組数','人数','詳細','税込売上'],rows):modal.failed||modal.period||modal.periodError?'':'<p class="notice">条件に一致する締め済み営業日はありません。営業が締め済みであることを確認してください。</p>'}
    <div class="actions">${prev}${result?.nextBefore==null?'':button('次の30件','archive-more',{tone:'primary'})}</div>${renderCapacity(modal,{escape,button})}`;
}
