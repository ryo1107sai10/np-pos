import {validClosedPeriodRange} from './closed-period.mjs';
import {previewPayrollRange,MissingPayrollRateError} from './payroll.mjs';
import {previewStaffPayrollRange} from './staff-payroll.mjs';
import {getStaffLabor} from './labor-workspace.mjs';
import {encodeCsv} from './csv-file.mjs';

export const maxPayrollRangeRows=1000;
export const payrollRangePageSize=25;
const rangeKinds=['all','cast','staff'];
const kinds=['cast','staff'];
const nullableNatural=value=>value===null||Number.isSafeInteger(value)&&value>=0;
const nullableSigned=value=>value===null||Number.isSafeInteger(value);
const fields=['minutes','hourlyPay','commission','pointPay','helpPay','otherAllowance','deduction','advance','net'];
const issues=['時給未登録','未確認勤怠','歩合元データ不足','未確認ヘルプ','未退勤'];
export const payrollRangeColumns=Object.freeze([
  ['minutes','勤務分数'],['hourlyPay','時給分'],['commission','確定歩合'],['pointPay','ポイント換金'],['helpPay','ヘルプ手当'],
  ['otherAllowance','その他勤怠手当'],['deduction','勤怠控除'],['advance','日払い済み'],['net','参考差引額'],
]);
export function validPayrollRangeRequest({start,end,kind='all'}={}){
  return validClosedPeriodRange(start,end)&&rangeKinds.includes(kind);
}
export function buildScopedPayrollRange(state,{start,end,kind='all'},source='demo',revision=0,historyRevision=null){
  if(!validPayrollRangeRequest({start,end,kind}))throw new Error('開始日・終了日（366日以内）と給与区分を指定してください。');
  const rows=[];
  if(kind!=='staff'){
    const roster=new Set([...state.cast,...(state.archivedCast??[])].map(row=>row.id));
    const paidAllocations=tickets=>(tickets??[]).filter(row=>['paid','departed'].includes(row.status)).flatMap(row=>row.settlement?.commission??[]);
    const allocations=[...state.closedDays.filter(day=>day.date>=start&&day.date<=end).flatMap(day=>[
      ...(day.commission??[]),...paidAllocations(day.ticketSnapshots)]),
      ...(state.day.date>=start&&state.day.date<=end?paidAllocations(state.tickets):[])];
    if(allocations.some(row=>!roster.has(row.castId)&&(row.amount||row.points)))throw new Error('過去の確定歩合に紐づくキャスト情報が見つかりません。退店済みキャストの履歴を確認してください。');
    const result=previewPayrollRange(state,{start,end});
    for(const row of result.rows){
      const status=[];
      if(row.missingDates.length)status.push('時給未登録');
      if(row.pendingDates.length)status.push('未確認勤怠');
      if(result.unavailableDates.length)status.push('歩合元データ不足');
      if(row.helpPendingCount)status.push('未確認ヘルプ');
      rows.push({kind:'cast',personId:row.castId,name:row.castName,minutes:row.minutes,
        hourlyPay:row.missingDates.length?null:row.hourlyPay,
        commission:result.unavailableDates.length?null:row.commission,pointPay:result.unavailableDates.length?null:row.pointPay,
        helpPay:row.helpPendingCount?null:row.helpPay??0,otherAllowance:row.allowanceTotal-(row.helpPay??0),deduction:row.deductionTotal,
        advance:row.advance,net:status.length?null:row.net,status});
    }
    // A legacy day can lack allocation detail even when no known cast has activity.
    if(result.unavailableDates.length&&!rows.some(row=>row.kind==='cast'))throw new Error('指定期間の歩合元データが不足しています。対象営業日の確定履歴をご確認ください。');
  }
  if(kind!=='cast'){
    const {people,attendance}=getStaffLabor(state);
    for(const person of people){
      const hasAttendance=attendance.some(row=>row.personId===person.id&&row.date>=start&&row.date<=end&&row.voidedAt===undefined);
      try{
        const {snapshot}=previewStaffPayrollRange(state,{personId:person.id,start,end});
        if(!hasAttendance&&!snapshot.work.length)continue;
        rows.push({kind:'staff',personId:person.id,name:person.name,minutes:snapshot.minutes,hourlyPay:snapshot.hourlyPay,
          commission:null,pointPay:null,helpPay:null,otherAllowance:null,deduction:null,advance:null,net:snapshot.hourlyPay,status:[]});
      }catch(error){
        const missing=error instanceof MissingPayrollRateError;
        const pending=attendance.some(row=>row.personId===person.id&&row.date>=start&&row.date<=end&&row.voidedAt===undefined&&row.clockOutAt===null);
        if(!missing&&!pending)throw error;
        // Never guess remaining hours for a staff member with incomplete attendance or rate data.
        rows.push({kind:'staff',personId:person.id,name:person.name,minutes:null,hourlyPay:null,commission:null,pointPay:null,
          helpPay:null,otherAllowance:null,deduction:null,advance:null,net:null,status:[missing?'時給未登録':'未退勤']});
      }
    }
  }
  return verifyScopedPayrollRange({source,revision,historyRevision,start,end,kind,rows},{start,end,kind});
}
export function verifyScopedPayrollRange(result,request={}){
  const {source,revision,historyRevision,start,end,kind,rows}=result??{};
  const invalid=()=>{throw new Error('給与期間の集計結果を確認できません。再取得または対象期間を短くしてください。');};
  if(!validPayrollRangeRequest({start,end,kind})||request.start&&request.start!==start||request.end&&request.end!==end||request.kind&&request.kind!==kind||
    !['demo','indexed','stored'].includes(source)||!Number.isSafeInteger(revision)||revision<0||
    historyRevision!==null&&(!Number.isSafeInteger(historyRevision)||historyRevision<0)||
    (source==='indexed'?historyRevision===null:historyRevision!==null)||
    !Array.isArray(rows)||rows.length>maxPayrollRangeRows)invalid();
  const ids=new Set(),clean=rows.map(row=>{
    if(!row||!kinds.includes(row.kind)||kind!=='all'&&kind!==row.kind||typeof row.personId!=='string'||!row.personId||row.personId.length>128||
      typeof row.name!=='string'||!row.name.trim()||row.name.length>160||ids.has(row.kind+'\n'+row.personId)||
      !fields.every(field=>(field==='net'?nullableSigned:nullableNatural)(row[field]))||
      !Array.isArray(row.status)||row.status.length>issues.length||row.status.some(value=>!issues.includes(value))||new Set(row.status).size!==row.status.length||
      row.status.length>0&&row.net!==null||!row.status.length&&(!Number.isSafeInteger(row.net)||!Number.isSafeInteger(row.hourlyPay)||!Number.isSafeInteger(row.minutes))||
      row.kind==='staff'&&fields.filter(field=>!['minutes','hourlyPay','net'].includes(field)).some(field=>row[field]!==null)||
      row.kind==='cast'&&!row.status.length&&fields.some(field=>!Number.isSafeInteger(row[field])))invalid();
    if(!row.status.length){
      const expected=row.kind==='staff'?row.hourlyPay:row.hourlyPay+row.commission+row.pointPay+row.helpPay+row.otherAllowance-row.deduction-row.advance;
      if(!Number.isSafeInteger(expected)||row.net!==expected)invalid();
    }
    ids.add(row.kind+'\n'+row.personId);
    return {kind:row.kind,personId:row.personId,name:row.name,...Object.fromEntries(fields.map(field=>[field,row[field]])),status:[...row.status]};
  });
  const totals=Object.fromEntries(kinds.map(kind=>{
    const group=clean.filter(row=>row.kind===kind);
    return [kind,{kind,people:group.length,...Object.fromEntries(fields.map(field=>{
      if(!group.length||group.some(row=>row[field]===null))return [field,null];
      const value=group.reduce((sum,row)=>sum+row[field],0);
      if(!Number.isSafeInteger(value))invalid();return [field,value];
    }))}];
  }));
  return {source,revision,historyRevision,start,end,kind,rows:clean,totals};
}
const label=kind=>kind==='cast'?'キャスト':'従業員';
export function buildScopedPayrollRangeCsv(result,storeName){
  const verified=verifyScopedPayrollRange(result);
  if(!verified.rows.length)throw new Error('出力する給与集計がありません。');
  return encodeCsv([['店舗','集計開始','集計終了','保存版','履歴版','集計区分','勤務者ID','勤務者名',...payrollRangeColumns.map(([,title])=>title),'確認状況','用途'],
    ...verified.rows.map(row=>[storeName,verified.start,verified.end,verified.revision,verified.historyRevision,label(row.kind),row.personId,row.name,
      ...payrollRangeColumns.map(([field])=>row[field]),row.status.join(' / ')||'集計可能','期間参考額（給与確定明細ではありません）'])]);
}
export function renderScopedPayrollRange(modal,{escape,button,yen}){
  const {range,result,loading,error}=modal;
  const verified=result?verifyScopedPayrollRange(result,range):null;
  const page=Math.min(Math.max(0,modal.page??0),Math.max(0,Math.ceil((verified?.rows.length??0)/payrollRangePageSize)-1));
  const rows=verified?.rows.slice(page*payrollRangePageSize,(page+1)*payrollRangePageSize)??[];
  const group=kind=>({all:'キャスト・従業員',cast:'キャスト',staff:'従業員'}[kind]);
  const cells=row=>payrollRangeColumns.map(([field,title])=>`<td><span class="payroll-range-caption" aria-hidden="true">${escape(title)}</span>${row[field]===null?'—':field==='minutes'?`${row[field]}分`:yen(row[field])}</td>`).join('');
  return `<div class="form-grid"><label>開始営業日<input type="date" name="archivePayrollStart" value="${escape(range.start)}" required></label>
    <label>終了営業日<input type="date" name="archivePayrollEnd" value="${escape(range.end)}" required></label>
    <label>給与区分<select name="archivePayrollKind">${rangeKinds.map(kind=>`<option value="${kind}"${range.kind===kind?' selected':''}>${group(kind)}</option>`).join('')}</select></label></div>
    <p class="field-help">勤務・確定歩合は営業日、日払いは実際の支給日で集計します（最大366日）。月次手当・控除、繰越調整、月次給与の確定は別の操作です。大容量の場合は短い期間に分けてください。</p>
    <div class="actions">${loading?'<p role="status">集計中…</p>':button('給与期間を集計','archive-payroll-range-search',{glyph:'calendar',tone:'primary'})}</div>
    ${error?`<p role="alert" class="notice">${escape(error)}</p>`:''}
    ${verified?`<h3>${escape(verified.start)} 〜 ${escape(verified.end)}　${verified.rows.length}名</h3>
      <p class="field-help">取得時点の参考額。空欄は対象外または未確定です。給与確定・振込は実行しません。保存版 ${verified.revision}</p>
      ${rows.length?`<div class="analytics-table payroll-range-table" tabindex="0"><table><thead><tr><th scope="col">勤務者</th>${payrollRangeColumns.map(([,title])=>`<th scope="col">${escape(title)}</th>`).join('')}<th scope="col">確認状況</th></tr></thead>
      <tbody>${rows.map(row=>`<tr><th scope="row">${escape(row.name)}<br><small>${label(row.kind)}</small></th>${cells(row)}<td>${escape(row.status.join(' / ')||'集計可能')}</td></tr>`).join('')}</tbody>
      <tfoot>${Object.values(verified.totals).filter(row=>row.people).map(row=>`<tr><th scope="row">${label(row.kind)}合計（${row.people}名）</th>${cells(row)}<td>全期間</td></tr>`).join('')}</tfoot></table></div>
      <div class="actions">${page>0?button('前の25名','archive-payroll-range-prev',{glyph:'chevron-left'}):''}${(page+1)*payrollRangePageSize<verified.rows.length?button('次の25名','archive-payroll-range-next',{glyph:'chevron-right'}):''}${button('給与期間CSVを書き出す','archive-payroll-range-csv',{glyph:'download'})}</div>`:'<p>指定した期間に該当する実績がありません。</p>'}`:''}`;
}
