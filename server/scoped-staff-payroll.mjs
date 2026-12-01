import {scopedStaffPayrollCommands} from '../docs/scoped-staff-payroll.mjs';
import {requireCondition} from './policy.mjs';

// A second safety fence in the scoped writer: even a future change to shared
// engine hooks cannot let a staff payroll mutation rewrite an unrelated
// register, ticket, cast payroll, stock or preserved customer/history section.
// Finalized records and existing account bindings must remain byte-for-byte.
export function verifyScopedStaffPayrollMutation(before,after,command){
  if(!scopedStaffPayrollCommands.includes(command.type))return;
  const allowed=new Set(['staffLabor','staffPayroll','nextId','auditLog']);
  const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
  const keys=new Set([...Object.keys(before),...Object.keys(after)]);
  const finalRecords=state=>(state.staffPayroll?.records??[]).filter(row=>row.status==='final');
  const old=finalRecords(before),latest=finalRecords(after),finalCount=command.type==='finalizeStaffPayroll'?1:0;
  const key=row=>JSON.stringify([row.personId,row.month]);
  const byMonth=new Map(latest.map(row=>[key(row),row]));
  requireCondition([...keys].every(key=>allowed.has(key)||equal(before[key],after[key]))
    &&equal(before.staffPayroll?.links,after.staffPayroll?.links)
    &&latest.length===old.length+finalCount&&byMonth.size===latest.length
    &&old.every(row=>equal(byMonth.get(key(row)),row)),
  409,'scoped-staff-payroll-integrity','従業員給与の操作範囲を確認できません。確定済み給与と営業データは変更していません。');
}
