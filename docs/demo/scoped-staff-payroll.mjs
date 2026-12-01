// These internal-employee operations use retained labor, wage, template and
// frozen staff payroll records only. Do not include account bindings, cast
// payroll, shared template editing, or self-service punches.
export const scopedStaffPayrollCommands=Object.freeze([
  'saveStaffPerson','saveStaffRate','saveStaffAttendance','voidStaffAttendance',
  'saveStaffPayrollDraft','finalizeStaffPayroll','assignStaffPayrollTemplate',
]);
export const scopedStaffPayrollActions=Object.freeze({
  'staff-payroll-draft':'saveStaffPayrollDraft',
  'staff-payroll-add-adjustment':'saveStaffPayrollDraft',
  'staff-payroll-remove-adjustment':'saveStaffPayrollDraft',
  'staff-payroll-finalize':'finalizeStaffPayroll',
  'staff-payroll-rate':'saveStaffRate',
  'staff-payroll-templates':'assignStaffPayrollTemplate',
  'attendance-staff-editor':'saveStaffAttendance',
  'attendance-staff-void':'voidStaffAttendance',
  'labor-person':'saveStaffPerson',
  'labor-rate':'saveStaffRate',
});
export const scopedStaffPayrollReadActions=Object.freeze([
  'staff-payroll-managed-print','staff-payroll-managed-pdf','staff-payroll-managed-batch',
  'staff-payroll-range','staff-payroll-range-print','staff-payroll-range-pdf',
  'scope-staff-attendance-prev','scope-staff-attendance-next',
  'scope-staff-roster-prev','scope-staff-roster-next',
]);
export function scopedStaffPayrollAvailable(scope){
  return scope?.role==='admin'&&scopedStaffPayrollCommands.every(type=>scope.commands?.includes(type));
}
