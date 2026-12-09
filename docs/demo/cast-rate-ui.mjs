import {castRateBook,effectiveCastRateVersions,pendingCastRateVersions} from './cast-rate-history.mjs';
import {calculationRuleMinimumDate} from './calculation-settings.mjs';
import {operationBusinessDate} from './register-config.mjs';
export const castRateFields=[
  {key:'fixed',label:'固定歩合（円）',max:100000000,step:1,mode:'numeric',unit:'円'},
  {key:'rate',label:'歩合率（%）',max:100,step:0.01,mode:'decimal',unit:'%'},
  {key:'points',label:'ポイント',max:10000,step:0.001,mode:'decimal',unit:'pt'},
];
export function castRateLabel(override){
  return castRateFields.map(({key,label,unit})=>label.replace(/（.*）/,'')+' '+(override?.[key]===undefined?'商品設定':String(override[key])+unit)).join(' ／ ');
}
export function renderCastRateSettings(state,modal,{escape,label,button,operationReason,permittedAction,historyOmitted=false}){
  const minimumDate=calculationRuleMinimumDate(state,operationBusinessDate(state)),person=state.cast.find(row=>row.id===modal.rateCastId),book=castRateBook(state,modal.rateCastId);
  const selectable=[...state.cast,...(state.castRateHistory??[]).filter(book=>!state.cast.some(row=>row.id===book.castId)).map(book=>({id:book.castId,name:book.versions.at(-1)?.name??book.castId,archived:true}))];
  if(!person&&!book)return '<p class="notice">キャストを先に登録してください。</p>';
  const effective=effectiveCastRateVersions(book),pending=new Set(pendingCastRateVersions(book).map(row=>row.id)),latest=new Set(effective.map(row=>row.id)),cancelled=new Set((book?.versions??[]).filter(row=>row.kind==='cancel').map(row=>row.targetId));
  const limit=modal.rateHistoryLimit??50,versions=[...(book?.versions??[])].reverse(),rows=versions.slice(0,limit).map(row=>{
    const status=row.kind==='cancel'?'取消記録':cancelled.has(row.id)?'予約取消済':!latest.has(row.id)?'同日差替済':pending.has(row.id)?'将来適用予定':row.id===book.activeVersionId?'現在の適用版':'過去の適用版';
    return `<details class="payroll-edit-section"><summary>${escape(row.effectiveFrom)} ｜ ${escape(status)}</summary>${row.kind==='rate'?'<p class="ops-highlight">'+escape(castRateLabel(row.override))+'</p>':''}<p class="field-help">${escape(row.name)} ・ ${escape(row.actor.label)} ・ ${escape(new Date(row.at).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'}))}<br>理由：${escape(row.reason)}<br>記録ID ${escape(row.id)}</p>${pending.has(row.id)&&permittedAction('cast-rate-cancel')?button('予約を取り消す','cast-rate-cancel',{id:row.id,data:`data-cast-id="${escape(modal.rateCastId)}"`,tone:'quiet'}):''}</details>`;
  }).join('');
  return `${historyOmitted?'<p class="notice">ここには現在の適用版のみ表示します。過去の版・予約は料金・歩合設定の個別閲覧で確認できます。</p>':''}<p class="form-copy">キャストごとの固定歩合・割合・ポイントを営業日指定で予約できます。営業中の変更は保存後に登録した注文から適用。既存明細・確定済み歩合は変わりません。個別の商品歩合キャンペーンは引き続き優先されます。</p>
    ${label('キャスト',`<select name="rateScheduleCast" required>${selectable.map(row=>`<option value="${escape(row.id)}"${row.id===modal.rateCastId?' selected':''}>${escape(row.name)}${row.archived?'（削除済み）':row.enabled===false?'（非表示）':''}</option>`).join('')}</select>`)}
    ${person?`<p class="ops-highlight">現在の個人歩合：${escape(castRateLabel(person.commissionOverride))}${book?.activeVersionId?' ｜ '+escape(book.activeVersionId):''}</p>
      ${label('適用開始営業日',`<input type="date" name="rateScheduleDate" min="${escape(minimumDate)}" value="${escape(modal.rateDraft?.date??minimumDate)}" required>`)}
      <div class="form-grid">${castRateFields.map(({key,label:title,max,step,mode})=>label(title,`<input name="rateSchedule-${key}" type="number" min="0" max="${max}" step="${step}" inputmode="${mode}" placeholder="商品設定を使用" value="${escape(modal.rateDraft?.[key]??person.commissionOverride?.[key]??'')}">`)).join('')}</div>
      <p class="field-help">空欄はメニューに登録された歩合を使用します。0を入力すると、その項目の歩合は0になります。3項目とも空欄で個人設定を解除できます。</p>${operationReason({title:'個人歩合変更・予約理由'})}`:'<p class="ops-highlight">削除済みキャストの履歴です。新たな個人歩合は登録できません。</p>'}
    <section class="payroll-edit-section"><h3>個人歩合変更履歴</h3><p class="field-help">同日の予約は最新の版が有効になります。未適用の予約を取り消しても以前の同日版は復活しません。</p>${book?`<p class="field-help">変更記録開始時：${escape(castRateLabel(book.baseline))}</p>`:''}${rows||'<p class="field-help">まだ個人歩合の変更履歴はありません。</p>'}${versions.length>limit?button('さらに履歴を表示','cast-rate-history-more',{tone:'quiet'}):''}</section>`;
}
