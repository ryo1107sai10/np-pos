// Closed-history aware cast payroll: calculations happen on the server for a
// single month/cast, not against the browser's intentionally omitted archive.
import {isPayrollMonth,calculatePayrollHourlyPay} from './payroll.mjs';
import {isReportDate} from './report-period.mjs';
export const scopedCastPayrollCommands=Object.freeze(['savePayrollRate','savePayrollDraft','finalizePayroll','assignPayrollTemplate']);
export const scopedCastPayrollActions=Object.freeze({'payroll-rate':'savePayrollRate','payroll-draft':'savePayrollDraft',
  'payroll-add-row':'savePayrollDraft','payroll-remove-row':'savePayrollDraft',
  'payroll-finalize':'finalizePayroll','scope-cast-payroll-template':'assignPayrollTemplate'});
export const scopedCastPayrollReads=Object.freeze(['scope-cast-payroll-preview','payroll-print','payroll-batch']);
export function scopedCastPayrollAvailable(scope){return scope?.role==='admin'&&scopedCastPayrollCommands.every(type=>scope.commands?.includes(type));}
export function validCastPayrollSelection(value){
  return isPayrollMonth(value?.month)&&typeof value.castId==='string'&&value.castId.length>0&&value.castId.length<=128;
}
export function validScopedCastPayrollCommand(command,state,revision){
  const exists=id=>[...(state.cast??[]),...(state.archivedCast??[])].some(row=>row.id===id);
  if(!exists(command?.castId))return false;
  if(command.type==='savePayrollRate'||command.type==='assignPayrollTemplate')return true;
  return validCastPayrollSelection(command)&&command.month<=state.day.date.slice(0,7)&&
    (command.type!=='finalizePayroll'||Number.isSafeInteger(command.expectedPayrollRevision)&&command.expectedPayrollRevision>=1&&
      (revision===undefined||command.expectedPayrollRevision===revision)&&Number.isSafeInteger(command.expectedNet));
}
const natural=value=>Number.isSafeInteger(value)&&value>=0;
const record=value=>value&&typeof value==='object'&&!Array.isArray(value);
export function verifyScopedCastPayrollPreview(result,selection,revision,historyRevision){
  const valid=result?.source==='indexed'&&validCastPayrollSelection(selection)&&result.month===selection.month&&result.castId===selection.castId
    &&Number.isSafeInteger(result.revision)&&result.revision>=1&&result.revision===revision
    &&Number.isSafeInteger(result.historyRevision)&&result.historyRevision>=1&&result.historyRevision===historyRevision
    &&['preview','draft','final','unavailable'].includes(result.status);
  if(!valid)throw new Error('給与の集計結果を確認できません。最新の保存版を確認してください。');
  if(result.status==='unavailable'){
    if(typeof result.message!=='string'||!result.message.trim()||result.message.length>600||result.pay!==undefined)throw new Error('給与の集計結果を確認できません。');
    return result;
  }
  const p=result.pay;
  const moneyRows=rows=>Array.isArray(rows)&&rows.every(row=>record(row)&&typeof row.label==='string'&&natural(row.amount));
  if(!record(p)||p.castId!==selection.castId||p.month!==selection.month||typeof p.castName!=='string'||!p.castName
    ||!['minutes','hourlyPay','rawCommission','commission','pointPay','paidDailyPay','manualAdvance','advance','allowanceTotal','deductionTotal'].every(key=>natural(p[key]))
    ||!Number.isFinite(p.points)||p.points<0||!Number.isSafeInteger(p.net)||!Array.isArray(p.work)
    ||p.work.some(row=>!record(row)||!isReportDate(row.date)||!row.date.startsWith(selection.month+'-')||!natural(row.minutes)||row.minutes>1440||!natural(row.hourlyRate)||!['manual','attendance'].includes(row.source))
    ||!moneyRows(p.allowances)||!moneyRows(p.deductions)||!Array.isArray(p.commissionDetails)
    ||p.commissionDetails.some(row=>!record(row)||typeof row.name!=='string'||!natural(row.amount)||!Number.isFinite(row.points)||row.points<0)
    ||!Array.isArray(p.statementItems)||p.statementItems.some(row=>!record(row)||typeof row.label!=='string'||!['allowance','deduction','intermediate'].includes(row.kind)||!(row.kind==='intermediate'?Number.isFinite(row.amount):natural(row.amount)))
    ||p.helpCompensation!==undefined&&(!record(p.helpCompensation)||!natural(p.helpCompensation.pendingCount)||!natural(p.helpPay)||p.helpCompensation.amount!==p.helpPay)
    ||p.templateColumns!==undefined&&![1,2,3,4].includes(p.templateColumns)
    ||p.formulaContext?.actuals!==undefined&&(!record(p.formulaContext.actuals)||!record(p.formulaContext.actualLabels)||Object.entries(p.formulaContext.actuals).some(([key,value])=>!Number.isFinite(value)||typeof p.formulaContext.actualLabels[key]!=='string'))
    ||p.attendanceItems!==undefined&&(!moneyRows(p.attendanceItems)||p.attendanceItems.some(row=>!['allowance','deduction','points'].includes(row.kind)))
    ||p.carryForwardAdjustments!==undefined&&(!Array.isArray(p.carryForwardAdjustments)||p.carryForwardAdjustments.some(row=>!record(row)||!isPayrollMonth(row.sourceMonth)||!Number.isSafeInteger(row.ticketNumber)||!Number.isSafeInteger(row.amount)))
    ||p.advance!==p.paidDailyPay+p.manualAdvance||!Number.isSafeInteger(p.carryForwardAmount??0)||BigInt(p.net)!==BigInt(p.hourlyPay)+BigInt(p.commission)+BigInt(p.pointPay)+BigInt(p.allowanceTotal)-BigInt(p.deductionTotal)-BigInt(p.advance)+BigInt(p.carryForwardAmount??0))
    throw new Error('給与の集計結果を確認できません。');
  const items=[...p.statementItems,...(p.attendanceItems??[])];
  const sum=(rows,key)=>rows.reduce((total,row)=>total+BigInt(row[key]),0n);
  if(new Set(p.work.map(row=>row.date)).size!==p.work.length||sum(p.work,'minutes')!==BigInt(p.minutes)||calculatePayrollHourlyPay(p.work)!==p.hourlyPay||
    sum(p.commissionDetails,'amount')!==BigInt(p.rawCommission)||sum(p.allowances,'amount')+sum(items.filter(row=>row.kind==='allowance'),'amount')+BigInt(p.helpPay??0)!==BigInt(p.allowanceTotal)||
    sum(p.deductions,'amount')+sum(items.filter(row=>row.kind==='deduction'),'amount')!==BigInt(p.deductionTotal)||sum(p.carryForwardAdjustments??[],'amount')!==BigInt(p.carryForwardAmount??0))
    throw new Error('給与の内訳の合計を確認できません。');
  return result;
}
