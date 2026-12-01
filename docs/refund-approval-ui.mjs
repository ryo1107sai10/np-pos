import { approvalStatus,approvalStatusLabel,activeRefundApprovals,refundApprovalEnabled,refundApprovalLabel,rawApprovalStatus,isActualRefund } from './refund-approval.mjs';
import { encodeCsv } from './csv-file.mjs';
const methods={cash:'現金',card:'カード',qr:'QR決済'};
const stamp=at=>new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(at);
const actionLabels={approve:'承認',reject:'却下',withdraw:'取下げ',expire:'期限切れの記録'};
export function renderApprovalQuote(entry,{yen,escape}){
  const q=entry.snapshot;
  if(entry.command.type==='disableRefundApproval')return '<p class="ops-highlight">二者承認を無効化する設定の変更です。次回から店舗管理者一人で会計取消などを記録できるようになります。</p>';
  const total=Object.values(q.refundPayments).reduce((sum,value)=>sum+value,0);
  const methodsText=Object.entries(q.refundPayments).filter(([,value])=>value>0).map(([key,value])=>`${methods[key]} ${yen(value)}`).join('・');
  const carry=q.additional?.payrollCorrections??[];
  const paymentAllocation=q.additional?.paymentAllocation,tenderAllocation=q.additional?.tenderAllocation;
  const paymentDetails=q.additional?.paymentReductions??[];
  return `<section class="np-cloud-card"><strong>伝票 No.${escape(q.ticketNumber)} ・ ${escape(q.sourceDate)}</strong><p>対象：${escape(q.line?`${q.line.name} × ${q.line.refundQuantity??q.line.quantity}${q.line.refundQuantity!==undefined?`（返金前 ${q.line.quantity}点 / 残り ${q.line.remainingQuantity}点）`:''}`:'伝票全体')} ・ 会計版 ${escape(q.revision)} / 支払版 ${escape(q.paymentRevision)}</p>
    <dl class="lr-money-list"><div><dt>元の会計金額</dt><dd>${yen(q.before.total)}</dd></div><div><dt>変更後の会計金額</dt><dd>${yen(q.after?.total??0)}</dd></div><div><dt>実返金を記録する額</dt><dd>${yen(total)}</dd></div></dl>
    <p class="field-help">${escape(methodsText||'実際の資金移動なし')} ・ 操作対象営業日 ${escape(q.currentDate)}（申請時）</p>${Number.isFinite(q.additional?.cashDrawerDelta)?`<p class="field-help">当日レジ理論残高の変動 ${yen(q.additional.cashDrawerDelta)}</p>`:''}
    ${entry.command.method==='advance'?`<section class="ops-highlight"><strong>元の現金前受金からの部分返金</strong><p>${yen(q.before.deposits[0].amount)} → ${yen(q.after.deposits[0].amount)}（返金 ${yen(total)}）<br>前受金ID ${escape(entry.command.refundDepositId)}</p></section>`:''}
    ${tenderAllocation?`<section class="ops-highlight"><strong>全返金元本 ${yen(tenderAllocation.baseAmount)} ・ 加算 ${yen(tenderAllocation.feeAmount)}</strong><p>会計決済の加算は元の実加算額・累計返金割合、前受金は元の加算率と円単位四捨五入を用います。</p><ul>${(q.additional.depositReductions??[]).map(row=>`<li>前受金 ${escape(methods[row.method])}：元本 ${yen(row.baseAmount)} ＋ 加算 ${yen(row.feeAmount)}（計 ${yen(row.amount)}）<br>前受金ID ${escape(row.depositId)}</li>`).join('')}</ul></section>`:''}
    ${paymentAllocation&&paymentDetails.length?`<section class="ops-highlight"><strong>返金元本 ${yen(paymentAllocation.baseAmount)} ・ 決済加算 ${yen(paymentAllocation.feeAmount)}</strong><p>元の決済行に実際に付いた加算額を累計返金元本の割合に基づいて返します。</p><ul>${paymentDetails.map(row=>{const payment=q.before.payments.find(old=>old.id===row.paymentId),reference=q.additional.paymentTerminalEvidence?.find(item=>item.paymentId===row.paymentId)?.reference;return `<li>${escape(methods[row.method])}${payment?.brandName?' '+escape(payment.brandName):''}：元本 ${yen(row.baseAmount)} ＋ 加算 ${yen(row.feeAmount)}（計 ${yen(row.amount)}）<br>決済ID ${escape(row.paymentId)}${reference?` / 端末確認 ${escape(reference)}`:''}</li>`;}).join('')}</ul></section>`:''}
    <details><summary>内訳・在庫・給与の影響</summary><p>消費税 ${yen(q.before.tax??0)} → ${yen(q.after?.tax??0)} ・ サービス料 ${yen(q.before.service??0)} → ${yen(q.after?.service??0)}</p><p>確定歩合 ${yen(q.before.commission.reduce((n,row)=>n+(row.amount??0),0))} → ${yen(q.after?.commission?.reduce((n,row)=>n+(row.amount??0),0)??0)}</p>
    ${q.stockReturns.length?`<p>在庫戻し ${q.stockReturns.length}件（未提供分）</p><ul>${q.stockReturns.map(row=>`<li>${escape(row.stockId)}：${escape(row.quantity)} / 原価 ${escape(row.unitCost)}</li>`).join('')}</ul>`:'<p>在庫戻しなし</p>'}
    ${carry.length?`<p>確定給与差額 ${carry.length}件（次期へ繰越：合計 ${yen(carry.reduce((sum,row)=>sum+row.amount,0))}）</p><ul>${carry.map(row=>`<li>${escape(row.castId)}：${escape(row.targetMonth)} ${yen(row.amount)}</li>`).join('')}</ul>`:''}</details></section>`;
}
function renderEntry(entry,actorId,now,api){
  const {escape,button,canFinalize=()=>true}=api,status=approvalStatus(entry,now),requester=entry.history[0].actor.id===actorId;
  const finalizable=canFinalize(entry);
  const review=(decision,title)=>button(title,'refund-approval-review',{id:entry.id,data:`data-decision="${decision}"`,tone:decision==='approve'?'primary':'secondary',disabled:decision==='approve'&&!finalizable});
  const actions=status==='pending'?[requester?review('withdraw','依頼を取り下げる'):review('approve','内容を審査して承認'),requester?'':review('reject','却下')].join(''):
    status==='approved'?[button('承認済みの操作を記録','refund-approval-execute',{id:entry.id,tone:'primary',disabled:!finalizable}),requester?review('withdraw','依頼を取り下げる'):review('reject','却下')].join(''):
    status==='expired'&&['pending','approved'].includes(rawApprovalStatus(entry))?review('expire','期限切れを記録'):'';
  const eventText={requested:'申請',approved:'承認',rejected:'却下',withdrawn:'取下げ',expired:'期限切れ',executed:'記録完了',invalidated:'移行による失効'};
  return `<article class="np-cloud-card"><div class="section-head"><div><h3>${escape(refundApprovalLabel(entry.command))} ・ ${escape(approvalStatusLabel(status))}</h3><p>${escape(entry.history[0].actor.label)} ・ ${escape(stamp(entry.history[0].at))}申請 ・ ${escape(stamp(entry.expiresAt))}まで</p></div></div>${renderApprovalQuote(entry,api)}<p>申請理由：${escape(entry.command.reason)}</p><div class="ops-actions">${actions}</div>${!finalizable&&['pending','approved'].includes(status)?'<p class="field-help">分割営業モードでは対象の過去伝票または設定変更を承認・記録できません。却下・取下げ等により依頼を整理できます。</p>':''}
    <details><summary>承認履歴 (${entry.history.length}件)</summary>${entry.history.map(event=>`<p><strong>${escape(eventText[event.type])}</strong> · ${escape(stamp(event.at))} · ${escape(event.actor.label)}<br>${escape(event.reason)}</p>`).join('')}</details></article>`;
}
export function renderRefundApprovalPage(state,actorId,{escape,yen,button,demo=false,identityLabel,canFinalize},now=Date.now()){
  const enabled=refundApprovalEnabled(state),rows=state.refundApproval?.entries??[],active=activeRefundApprovals(state,now);
  const sorted=[...rows].sort((a,b)=>Number(['pending','approved'].includes(approvalStatus(b,now)))-Number(['pending','approved'].includes(approvalStatus(a,now))));
  return `<section class="lr-panel"><div class="section-head"><div><h2>会計取消・返金の二者承認</h2><p>申請・別の管理者による承認・記録を分離します。</p></div></div><p class="notice">${enabled?'二者承認：有効（直接取消・返金を拒否）':'二者承認：無効（従来の単独管理者処理）'}</p>
    <p class="form-copy">承認は実際の送金・決済端末操作ではありません。有効時に返金を行うには、先に申請し、別の店舗管理者の承認を受けてください。承認済みの内容を確認し、実返金が必要な場合は元の決済手段で別に処理し、確認後に記録します。会計や対象営業日が変わる場合は資金移動を行わず、依頼を作り直してください。有効期限は申請から20分です。</p>
    ${demo?`<div class="ops-highlight"><p>デモの操作担当：<strong>${escape(identityLabel)}</strong>。別の管理者を切り替えて承認を試せます。本番では別の認証済み店舗管理者アカウントが必要です。</p>${button('デモ管理者A/Bを切り替え','refund-approval-demo-user',{tone:'secondary'})}</div>`:''}
    <div class="ops-actions">${enabled?button('無効化を二者承認で申請','refund-approval-disable',{tone:'quiet',disabled:!!active.length}):button('二者承認を有効にする','refund-approval-enable',{tone:'primary'})}${button('全履歴CSV','refund-approval-export',{glyph:'download',disabled:!rows.length})}</div>
    <p class="field-help">設定の無効化にも、異なる二人の管理者による手続きが必要です。</p></section>
    <section class="lr-panel"><div class="section-head"><h2>承認依頼</h2><p>処理待ち ${active.length}件 / 全${rows.length}件</p></div>${rows.length?sorted.slice(0,100).map(entry=>renderEntry(entry,actorId,now,{escape,yen,button,canFinalize})).join(''):'<p class="notice">依頼はありません。伝票履歴から会計取消または部分返金を開いて申請できます。</p>'}${rows.length>100?'<p class="field-help">処理待ちを優先して100件表示しています。全件はCSVで確認できます。</p>':''}</section>`;
}
export function renderRefundApprovalForm(entry,action,decision,api,reasonField,stale=''){
  const {escape}=api;
  if(entry&&stale)return {title:'承認内容が変更されました',body:renderApprovalQuote(entry,api)+`<p class="ops-highlight" role="alert">${escape(stale)}</p>`,primary:null};
  if(action==='refund-approval-enable')return {title:'会計取消・返金の二者承認を有効化',body:'<p class="form-copy">有効化後は会計取消・部分返金の記録を、別の店舗管理者による承認なしで確定できなくなります。二人以上の管理者アカウントを用意してください。無効化にも別の管理者の承認が必要です。</p>'+reasonField,primary:'有効化する'};
  if(action==='refund-approval-disable')return {title:'二者承認の無効化を申請',body:'<p class="form-copy">別の店舗管理者が承認し、承認済み設定を記録すると設定が無効になります。申請だけでは設定は変更されません。</p>'+reasonField,primary:'無効化を申請'};
  if(!entry)return {title:'承認依頼',body:'<p>依頼が見つかりません。</p>',primary:null};
  if(action==='refund-approval-review')return {title:`承認依頼の${actionLabels[decision]??'確認'}`,body:renderApprovalQuote(entry,api)+`<p class="form-copy">${decision==='approve'?'承認は記録を許可する操作です。返金・会計取消・設定変更はまだ行いません。':decision==='expire'?'期限切れとして履歴を確定します。':'依頼を終了します。会計や資金には反映しません。'}</p>`+reasonField,primary:decision==='approve'?'承認する':`${actionLabels[decision]}を確定`};
  return {title:'承認済みの内容を記録',body:renderApprovalQuote(entry,api)+(isActualRefund(entry.command)?'<p class="ops-highlight">この操作では実際の返金は実行されません。元の決済手段で、承認内容どおりに完了している場合だけ記録してください。</p><label class="inline-check"><input type="checkbox" name="confirmExternal" required>実際の返金金額・決済方法と承認内容を照合し、資金移動が完了した</label>':'<p class="form-copy">承認された内容を確定します。既に処理した依頼は再実行できません。</p>')+reasonField,primary:'記録を確定する'};
}
export function buildRefundApprovalCsv(state){
  return encodeCsv([['承認ID','種別','伝票No','操作','時刻（ISO）','担当者','理由','記録ID','申請内容（固定）','会計内訳（固定）'],...(state.refundApproval?.entries??[]).flatMap(entry=>entry.history.map(event=>[entry.id,refundApprovalLabel(entry.command),entry.snapshot.ticketNumber??'',event.type,new Date(event.at).toISOString(),event.actor.label,event.reason,event.resultId??'',JSON.stringify(entry.command),JSON.stringify(entry.snapshot)]))]);
}
