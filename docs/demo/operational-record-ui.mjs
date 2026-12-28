// A compact, read-only view of the selected canonical records. The public
// demo uses the same query contract over its isolated browser data.
export const operationRecordKinds=Object.freeze({
 ticket:'本営業日の伝票','completed-ticket':'本日完了伝票一覧',line:'注文明細',payment:'決済明細',deposit:'前受金','partial-refund':'部分返金履歴','settlement-cancellation':'会計取消履歴',
 'cast-attendance':'キャスト勤怠','cast-daily-attendance':'キャスト日別勤務集計',shift:'キャストシフト','staffLabor:attendance':'従業員勤怠',
 'payroll:records':'キャスト給与','staffPayroll:records':'従業員給与'
});
const personKinds=new Set(['cast-attendance','cast-daily-attendance','shift','staffLabor:attendance','payroll:records','staffPayroll:records']);
const attendanceKinds=new Set(['cast-attendance','staffLabor:attendance']);
const payrollKinds=new Set(['payroll:records','staffPayroll:records']);
const ticketKinds=new Set(['ticket','line','payment','deposit']);
const correctionKinds=new Set(['partial-refund','settlement-cancellation']);
const kindName=kind=>operationRecordKinds[kind]??'業務記録';
const iso=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v))&&new Date(Date.parse(v)).toISOString().slice(0,10)===v;
const staffKind=kind=>kind.startsWith('staff');
const natural=v=>Number.isSafeInteger(v)&&v>=0;
export function operationalLookupQuery({kind,target,recordId='',start,end,revision,after=null}){
 if(!Object.hasOwn(operationRecordKinds,kind)||typeof target!=='string'||target.length>256||/[\u0000-\u001f]/.test(target)||!natural(revision)||!(after===null||natural(after)))throw new Error('対象と保存番号を確認してください。');
 if(typeof recordId!=='string'||recordId.length>256||/[\u0000-\u001f]/.test(recordId))throw new Error('明細IDを確認してください。');
 target=target.trim();recordId=recordId.trim();
 if(kind==='completed-ticket')return {kind,revision,after};
 if(correctionKinds.has(kind)){
  const hasRange=Boolean(start||end);
  if(hasRange&&(!iso(start)||!iso(end)||start>end||Date.parse(end)-Date.parse(start)>366*86400000))throw new Error('期間を366日以内で指定してください。');
  if(!target&&!recordId&&!hasRange)throw new Error('伝票ID、記録ID、対象期間のいずれかを指定してください。');
  return {kind,revision,after,...(target&&{parent:target}),...(recordId&&{id:recordId}),...(hasRange&&{start,end})};
 }
 if(kind==='ticket'&&!target||ticketKinds.has(kind)&&kind!=='ticket'&&!target&&!recordId)throw new Error('本営業日の伝票IDを選択してください。');
 if(personKinds.has(kind)&&(!iso(start)||!iso(end)||start>end||Date.parse(end)-Date.parse(start)>366*86400000))throw new Error('対象期間を開始日・終了日で指定してください（366日以内）。');
 return {kind,revision,after,...(kind==='ticket'?{id:target}:ticketKinds.has(kind)?{...(target&&{parent:target}),...(recordId&&{id:recordId})}:{...(target&&{person:target}),start,end})};
}
function demoKindRows(state,kind,target){
 if(kind==='completed-ticket')return (state.tickets??[]).filter(row=>['departed','void','cancelled'].includes(row.status)).map(({id,number,status,guests,settlement})=>({id,number,status,guests,settlement:settlement?{total:settlement.total}:null}));
 if(correctionKinds.has(kind))return (kind==='settlement-cancellation'?state.cancelledSettlements??[]:state.partialRefunds??[])
  .slice().reverse().filter(row=>!target||row.ticketId===target);
 if(kind==='ticket')return (state.tickets??[]).filter(row=>row.id===target);
 if(['line','payment','deposit'].includes(kind)){const key={line:'lines',payment:'payments',deposit:'deposits'}[kind];return (state.tickets??[]).filter(row=>!target||row.id===target).flatMap(row=>row[key]??[]);}
 if(kind==='cast-attendance')return state.castAttendance??[];
 if(kind==='cast-daily-attendance')return state.attendances??[];
 if(kind==='shift')return state.shifts??[];
 if(kind==='staffLabor:attendance')return state.staffLabor?.attendance??[];
 if(kind==='payroll:records')return state.payroll?.records??[];
 return state.staffPayroll?.records??[];
}
const dateOf=row=>row.date??row.businessDate??row.effectiveDate??(row.month?row.month+'-01':null);
const personOf=row=>row.castId??row.personId??null;
export function demoOperationalLookup(state,query){
 const {kind,id,parent,person,start,end}=query;
 const target=(kind==='ticket'?id:ticketKinds.has(kind)||correctionKinds.has(kind)?parent:person)??'';
 const rows=demoKindRows(state,kind,target).filter(row=>{
   if(id&&row.id!==id)return false;
   if(personKinds.has(kind))return (!target||personOf(row)===target)&&dateOf(row)>=start&&dateOf(row)<=end;
   if(correctionKinds.has(kind)&&start){
     const date=kind==='settlement-cancellation'?row.date:row.refundDate;
     return date>=start&&date<=end;
   }
   return true;
 });
 const offset=(query.after??-1)+1,page=rows.slice(offset,offset+20);
 return {kind:query.kind,revision:query.revision,rows:page.map((value,i)=>({cursor:offset+i,value})),next:page.length&&offset+page.length<rows.length?offset+page.length-1:null};
}
export function operationalLookupResponse(result,query){
 if(result?.kind!==query.kind||result.revision!==query.revision||!Array.isArray(result.rows)||result.rows.length>20||
 !(result.next===null||natural(result.next)))throw new Error('業務レコードの保存版を再確認してください。');
 let prior=query.after??-1;
 const rows=result.rows.map(({cursor,record})=>{
  if(!natural(cursor)||cursor<=prior||!Array.isArray(record)||record.length!==13||record[2]!==(query.kind==='cast-daily-attendance'?'cast-attendance':query.kind==='completed-ticket'?'ticket':query.kind)||typeof record.at(-1)!=='string')throw new Error('業務レコードの項目が一致しません。');
  prior=cursor;
  const raw=record.at(-1),parsed=JSON.parse(raw.startsWith('!')?raw.slice(1):raw),value=raw.startsWith('!')?parsed[0]:parsed;
  const refund=query.kind==='partial-refund',cancellation=query.kind==='settlement-cancellation';
  const date=refund?value?.refundDate:dateOf(value??{});
  if(refund&&(!iso(date)||record[5]!==date||!natural(record[8])||record[8]===0||value.original?.settlement?.total-value.result?.settlement?.total!==record[8]))throw new Error('返金記録の金額または営業日が一致しません。');
  if(cancellation&&(!iso(date)||record[5]!==date||record[3]!==value.id||value.receipt?.id!==value.ticketId||
    value.receipt?.settlement?.total!==record[8]))throw new Error('会計取消記録の伝票と金額を確認してください。');
  if(!value||typeof value!=='object'||Array.isArray(value)||query.kind==='completed-ticket'&&(typeof value.id!=='string'||!value.id||!natural(value.number)||!['departed','void','cancelled'].includes(value.status)||value.guests!==null&&!natural(value.guests)||value.settlement!==null&&!natural(value.settlement?.total))||query.id&&value.id!==query.id||query.parent&&(refund||cancellation?value.ticketId:record[4])!==query.parent||query.person&&personOf(value)!==query.person||query.start&&(!iso(date)||date<query.start||date>query.end))throw new Error('対象レコードが一致しません。');
  return {cursor,value};
 });
 if(result.next!==null&&(!rows.length||result.next!==prior))throw new Error('次の表示位置を確認してください。');
 return {...result,rows};
}
export function renderOperationalLookup(modal,state,{escape,yen,button,cloud=false,canWrite=false,canAttendanceWrite=false,canShiftWrite=false}){
 const model=modal.operational??{},kind=model.kind??'ticket',target=model.target??'',start=model.start??(state?.day?.date?state.day.date.slice(0,7)+'-01':''),end=model.end??state?.day?.date??'';
 const tickets=(state?.tickets??[]).map(row=>({id:row.id,label:`伝票 ${row.number}`}));
 const cast=[...(state?.cast??[]),...(state?.archivedCast??[])].map(row=>({id:row.id,label:row.name}));
 const staff=(state?.staffLabor?.people??[]).map(row=>({id:row.id,label:row.name}));
 const options=[...tickets,...cast,...staff].filter((item,i,arr)=>arr.findIndex(other=>other.id===item.id)===i);
 const renderMoney=amount=>Number.isSafeInteger(amount)?yen(amount):'—';
 const shiftTime=value=>Number.isInteger(value)?String(Math.floor(value/60)).padStart(2,'0')+':'+String(value%60).padStart(2,'0'):'—';
 const rows=(model.result?.rows??[]).map(({value})=>{
  if(kind==='settlement-cancellation'){
   const label=value.mode==='actualRefund'?'実返金':'会計訂正';
   const when=Number.isSafeInteger(value.at)?new Date(value.at).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'}):'—';
   return `<article class="panel"><dl class="lr-money-list"><div><dt>伝票 ${escape(value.ticketNumber??'—')}<br><small>${escape(value.date??'')}</small></dt><dd>${escape(renderMoney(value.receipt?.settlement?.total))}</dd></div></dl>
    <p>${escape(label)} ／ ${escape(when)}${value.reopenedAt?' ／ 再オープン済み':''}</p>
    <p>${escape(value.reason??'')}</p><p class="form-hint">取消ID ${escape(value.id)}<br>伝票ID ${escape(value.ticketId)}</p></article>`;
  }
  if(kind==='partial-refund'){
   const amount=value.original?.settlement?.total-value.result?.settlement?.total;
   const tenders=[['cash','現金'],['card','カード'],['qr','QR']].filter(([key])=>value.refundPayments?.[key]>0)
     .map(([key,label])=>label+' '+renderMoney(value.refundPayments[key])).join(' ・ ');
   return `<article class="panel" style="padding:12px;margin-top:8px"><div class="lr-money-list"><div><dt>伝票 ${escape(value.ticketNumber??'—')}<br><small>返金日 ${escape(value.refundDate)}</small></dt><dd>${escape(renderMoney(amount))}</dd></div></div>
    <p class="form-hint">${escape(tenders)}</p><p>${escape(value.reason??'')}</p><p class="form-hint">返金ID ${escape(value.id)}<br>伝票ID ${escape(value.ticketId)}</p></article>`;
  }
  // The user's store deliberately hides receivables everywhere in this view.
  if(['payment','deposit'].includes(kind)&&value.method==='receivable')return '';
  const name=['ticket','completed-ticket'].includes(kind)?('伝票 '+String(value.number??'—')):kind==='line'?value.name:kind==='payment'||kind==='deposit'?({cash:'現金',card:'カード',qr:'QR',other:'その他'}[value.method]??'その他'):payrollKinds.has(kind)?(value.snapshot?.castName??value.snapshot?.personName??personOf(value)):value.personName??value.name??options.find(row=>row.id===personOf(value))?.label??personOf(value)??kindName(kind);
  const caption=kind==='completed-ticket'?({departed:'退店済み',void:'未会計取消',cancelled:'会計取消'}[value.status]??'—'):kind==='ticket'?value.status:kind==='line'?`${value.quantity??0}点`:kind==='payment'||kind==='deposit'?value.id:payrollKinds.has(kind)?`${value.month} ／ ${value.status==='final'?'確定':'下書き'}`:(dateOf(value)??'—');
  const amount=['ticket','completed-ticket'].includes(kind)?value.settlement?.total:kind==='line'?value.total??value.price:kind==='payment'||kind==='deposit'?value.amount:payrollKinds.has(kind)?value.snapshot?.net:null;
  const attendanceDetail=kind==='cast-daily-attendance'?'<p class="form-hint">'+escape('勤務 '+(value.minutes??0)+'分')+'</p>':attendanceKinds.has(kind)&&value.id?'<p class="form-hint">'+escape(value.voidedAt?'取消済':value.status==='pending'?'確認待ち':value.status==='absent'?'欠勤':value.clockOutAt===null?'未退勤':'勤務 '+(value.minutes??0)+'分')+'</p>'+ (canAttendanceWrite&&!value.voidedAt?button('勤怠を訂正','archive-attendance-edit',{tone:'quiet',id:value.id}):''):'';
  const shiftDetail=kind==='shift'?`<p class="form-hint">${escape(shiftTime(value.startMinute)+' 〜 '+shiftTime(value.endMinute)+(value.status==='confirmed'?' ／ 確定':' ／ 希望'))}<br>${escape(value.note??'')}</p>${canShiftWrite?button('シフトを変更','archive-shift-edit',{tone:'quiet',id:value.id}):''}`:'';
  const detail=payrollKinds.has(kind)&&value.snapshot?'<details><summary>支給明細</summary>'+[['勤務時間',Math.round((value.snapshot.minutes??0))+'分'],['時給分',renderMoney(value.snapshot.hourlyPay)],['手当',renderMoney(value.snapshot.allowanceTotal)],['控除',renderMoney(value.snapshot.deductionTotal)],['支給合計',renderMoney(value.snapshot.net)]].map(([label,v])=>`<p class="form-hint">${escape(label)}：${escape(v)}</p>`).join('')+'</details>':'';
  return `<div class="panel" style="padding:12px;margin-top:8px"><div class="lr-money-list"><div><dt>${escape(name??'—')}<br><small>${escape(caption??'—')}</small></dt><dd>${escape(renderMoney(amount))}</dd></div></div>${detail}${attendanceDetail}${shiftDetail}${kind==='completed-ticket'?`<div class="actions">${button('注文明細','archive-completed-lines',{id:value.id,tone:'quiet'})}${button('決済明細','archive-completed-payments',{id:value.id,tone:'quiet'})}</div>`:''}<p class="form-hint">ID：${escape(value.id??personOf(value)??'—')}</p></div>`;
 }).join('');
 const monthly=payrollKinds.has(kind)&&target&&iso(start)&&iso(end)&&start.endsWith('-01')&&start.slice(0,7)===end.slice(0,7)&&model.result&&model.after==null&&model.result.rows.length<=1;
 const record=monthly?model.result.rows[0]?.value:null;
 const canEdit=monthly&&canWrite&&record?.status!=='final';
 const moneyEditor=(label,key,existing=[])=>`<div><h4>${label}</h4>${[...existing,...(existing.length<20?[{}]:[])].map((row,i)=>`<div class="form-grid"><label class="field"><span>${label} ${i+1} 名称</span><input name="operational${key}Label" maxlength="60" value="${escape(row.label??'')}"></label><label class="field"><span>金額（円）</span><input name="operational${key}Amount" type="number" min="0" step="1" value="${escape(row.amount??'')}"></label></div>`).join('')}</div>`;
 const management=canEdit?`<div class="panel" aria-label="対象月の給与編集" style="margin-top:12px"><h4>${escape(start.slice(0,7))} 対象者の給与</h4><p class="form-hint">確定済み給与は変更できません。保存後に再検索・試算して確定します。空欄の行は保存しません。既存の勤務明細は保持します。</p>${moneyEditor('手当','Allowance',record?.allowances)}${moneyEditor('控除','Deduction',record?.deductions)}
 ${kind==='payroll:records'?`<label class="field"><span>手動前払い（円）</span><input name="operationalManualAdvance" type="number" min="0" step="1" value="${escape(record?.manualAdvance??0)}"></label>`:''}
 <div class="actions">${button('対象月の下書きを保存','archive-operational-draft',{tone:'primary'})}${record?.status==='draft'?button('保存済み下書きを試算','archive-operational-preview',{tone:'quiet'}):''}</div>
 ${model.preview?.status==='draft'?`<div class="notice" role="status">保存済み下書きの支給合計：${escape(renderMoney(model.preview.pay.net))}（画面で未保存の変更は反映されません）</div><div class="actions">${button('この支給額で給与を確定','archive-operational-finalize',{tone:'primary'})}</div>`:''}
 </div>`:'';
 const staffAttendance=kind==='staffLabor:attendance',newAttendance=model.attendanceEdit==='new';
 const attendanceRow=model.result?.rows.find(({value})=>value.id===model.attendanceEdit)?.value;
 const editingAttendance=canAttendanceWrite&&attendanceKinds.has(kind)&&model.result&&(newAttendance&&target&&start===end&&model.after==null||attendanceRow&&!attendanceRow.voidedAt);
 const jst=at=>Number.isFinite(at)?new Date(at+9*3600000).toISOString().slice(0,16):'';
 const attendanceForm=editingAttendance?`<section class="panel" aria-label="対象勤怠の登録・訂正" style="margin-top:12px">
 <h4>${newAttendance?'勤怠を登録':'対象の勤怠を訂正'}</h4><p class="form-hint">出退勤は日本時間。変更理由を入力してください。既存の個別休憩・勤怠項目は保持します。</p>
 <div class="form-grid"><label class="field"><span>営業日</span><input name="operationalAttendanceDate" type="date" value="${escape(attendanceRow?.date??start)}"></label>
 ${staffAttendance?'':`<label class="field"><span>区分</span><select name="operationalAttendanceClass">${[['worked','勤務'],['late','遅刻'],['absent','欠勤'],['no-show','無断欠勤']].map(([v,label])=>`<option value="${v}"${(attendanceRow?.classification??'worked')===v?' selected':''}>${label}</option>`).join('')}</select></label>`}
 <label class="field"><span>出勤日時（日本時間）</span><input name="operationalAttendanceIn" type="datetime-local" value="${escape(jst(attendanceRow?.clockInAt))}"></label>
 <label class="field"><span>退勤日時（空欄は未退勤）</span><input name="operationalAttendanceOut" type="datetime-local" value="${escape(jst(attendanceRow?.clockOutAt))}"></label>
 <label class="field"><span>休憩（分）</span><input name="operationalAttendanceBreak" type="number" min="0" max="1440" step="1" value="${escape(attendanceRow?.breakMinutes??0)}" ${attendanceRow?.breaks?.length?'readonly':''}></label>
 <label class="field"><span>登録・訂正理由（必須）</span><input name="operationalAttendanceReason" maxlength="120" placeholder="例：勤務記録を確認"></label></div>
 <div class="actions">${button('対象勤怠を保存','archive-attendance-save',{tone:'primary'})}
 ${staffAttendance&&attendanceRow?button('この勤怠を取消','archive-attendance-void',{tone:'quiet'}):''}
 ${!staffAttendance&&attendanceRow?.status==='pending'?button('勤怠を承認','archive-attendance-approve',{tone:'quiet'}):''}
 ${!staffAttendance&&['pending','open'].includes(attendanceRow?.status)?button('勤怠を却下','archive-attendance-reject',{tone:'quiet'}):''}</div></section>`:'';
 const newAttendanceButton=canAttendanceWrite&&attendanceKinds.has(kind)&&target&&iso(start)&&start===end&&model.result&&model.after==null?
 `<div class="actions">${button('この対象者の勤怠を登録','archive-attendance-new',{tone:'quiet'})}</div>`:'';
 const shiftRow=model.result?.rows.find(({value})=>value.id===model.shiftEdit)?.value,newShift=model.shiftEdit==='new';
 const canNewShift=canShiftWrite&&kind==='shift'&&target&&iso(start)&&start===end&&model.result&&model.after==null;
 const shiftForm=canShiftWrite&&kind==='shift'&&(shiftRow||newShift&&canNewShift)?`<section class="panel" aria-label="対象シフトの登録・変更" style="margin-top:12px"><h4>${newShift?'シフトを登録':'対象シフトを変更'}</h4><p class="form-hint">時刻は24時間表記。翌日02:00は26:00と入力してください（勤務は24時間以内）。保存前に重複を確認します。</p>
 <div class="form-grid"><label class="field"><span>営業日</span><input name="operationalShiftDate" type="date" value="${escape(shiftRow?.date??start)}"></label>
 <label class="field"><span>開始時刻</span><input name="operationalShiftIn" inputmode="numeric" placeholder="18:00" value="${escape(shiftTime(shiftRow?.startMinute??1080))}"></label>
 <label class="field"><span>終了時刻</span><input name="operationalShiftOut" inputmode="numeric" placeholder="26:00" value="${escape(shiftTime(shiftRow?.endMinute??1560))}"></label>
 <label class="field"><span>状態</span><select name="operationalShiftStatus"><option value="requested"${shiftRow?.status==='requested'?' selected':''}>希望</option><option value="confirmed"${shiftRow?.status!=='requested'?' selected':''}>確定</option></select></label></div>
 <label class="field"><span>メモ（120文字以内）</span><input name="operationalShiftNote" maxlength="120" value="${escape(shiftRow?.note??'')}"></label><div class="actions">${button('対象シフトを保存','archive-shift-save',{tone:'primary'})}${shiftRow?button('このシフトを削除','archive-shift-remove',{tone:'quiet'}):''}</div></section>`:'';
 const newShiftButton=canNewShift?`<div class="actions">${button('この対象者のシフトを登録','archive-shift-new',{tone:'quiet'})}</div>`:'';
 return `<section class="panel" aria-label="業務台帳の個別閲覧" style="margin-top:12px">
 <h3>業務台帳の個別閲覧</h3><p class="form-hint">${cloud?'対象ID・期間だけを取得します。V8以降の保存方式の店舗管理者用です。':'デモの保存済み営業データから同じ条件で検索できます。'}</p>
 <div class="form-grid"><label class="field"><span>記録の種類</span><select name="operationalKind">${Object.entries(operationRecordKinds).map(([key,label])=>`<option value="${escape(key)}"${key===kind?' selected':''}>${escape(label)}</option>`).join('')}</select></label>
 <label class="field"><span>伝票ID・従業員ID（返金・勤怠・給与は任意）</span><input name="operationalTarget" list="operationalCandidates" maxlength="256" value="${escape(target)}" placeholder="IDで検索"><datalist id="operationalCandidates">${options.map(row=>`<option value="${escape(row.id)}">${escape(row.label??'')}</option>`).join('')}</datalist></label>
 <label class="field"><span>明細ID・取消ID・返金ID（任意）</span><input name="operationalRecordId" maxlength="256" value="${escape(model.recordId??'')}" placeholder="明細IDで直接検索"></label>
 <label class="field"><span>開始日（取消・返金・勤怠・給与）</span><input type="date" name="operationalStart" value="${escape(start??'')}" /></label>
 <label class="field"><span>終了日（取消・返金・勤怠・給与）</span><input type="date" name="operationalEnd" value="${escape(end??'')}" /></label></div>
 ${!cloud&&tickets.length?`<div class="actions">${button('最新伝票IDを選ぶ','archive-operational-example',{tone:'quiet',id:tickets.at(-1).id})}</div>`:''}
 <div class="actions">${button('業務記録を検索','archive-operational-search',{tone:'primary',disabled:modal.loading})}${model.result?.next!=null?button('次の業務記録','archive-operational-next',{tone:'quiet',disabled:modal.loading}):''}</div>
 ${model.error?`<p class="notice" role="alert">${escape(model.error)}</p>`:''}
 ${model.result?`<p role="status">${escape(kindName(kind))} ／ ${model.result.rows.length}件（取得範囲）</p>${rows||'<p class="form-hint">表示対象の記録はありません。</p>'}`:''}${newAttendanceButton}${attendanceForm}${newShiftButton}${shiftForm}${management}
 </section>`;
}
