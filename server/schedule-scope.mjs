import {ApiError,requireCondition} from './policy.mjs';
import {verifyScheduleCoverage,readScheduleContext,encodeScheduleRow,scheduleKey} from './work-schedule.mjs';
import {businessDate,registerCutoff} from '../docs/register-config.mjs';
import {payrollMonthRange,castAttendanceSection} from './attendance-scope.mjs';

export const shiftCommands=['saveShift','removeShift'];
const fail=()=>new ApiError(409,'work-schedule-scope','対象者・対象日以外の日別勤務・シフトを変更できません。');
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const omitted=(current,section)=>current.storage?.scheduleOmitted&&current.storage.scheduleEntries.some(entry=>entry.name===section);
const dateOffset=(date,delta)=>{const stamp=Date.parse(date);if(!Number.isFinite(stamp))throw fail();return new Date(stamp+delta*86400000).toISOString().slice(0,10);};
function merge(...groups){
 const map=new Map();
 for(const row of groups.flat()){
  const key=JSON.stringify([row.section,row.key]),prior=map.get(key);
  if(prior&&!same(prior,row))throw fail();
  map.set(key,row);
 }
 return [...map.values()].sort((a,b)=>a.section.localeCompare(b.section)||a.ordinal-b.ordinal);
}
function attach(state,current,rows){
 for(const part of current.storage?.scheduleEntries??[])if(current.storage.scheduleOmitted)
  state={...state,[part.name]:rows.filter(row=>row.section===part.name).map(row=>row.value)};
 return state;
}
export async function prepareActiveSchedule(db,actor,storeId,current,{now=Date.now()}={}){
 if(!current.storage?.scheduleOmitted)return current;
 await verifyScheduleCoverage(db,storeId,current.revision,current.storage.scheduleEntries);
 const date=businessDate(now,registerCutoff(current.state)),rows=await readScheduleContext(db,actor,storeId,current,{
  section:'shifts',start:dateOffset(date,-2),end:dateOffset(date,7),active:true
 });
 current.storage.scheduleActiveRows=rows;
 current.state=attach(current.state,current,rows);
 return current;
}
export async function hydrateDailyWorkRange(db,actor,storeId,current,state,{person=null,start,end}={}){
 if(!omitted(current,'attendances'))return {state,rows:current.storage?.scheduleActiveRows??[]};
 const rows=merge(current.storage.scheduleActiveRows??[],await readScheduleContext(db,actor,storeId,current,{section:'attendances',person,start,end}));
 return {state:attach(state,current,rows),rows};
}
export async function hydratePayrollDailyWork(db,actor,storeId,current,state,{castId,month}={}){
 if(!castId||!omitted(current,'attendances'))return {state,rows:current.storage?.scheduleActiveRows??[]};
 return hydrateDailyWorkRange(db,actor,storeId,current,state,{person:castId,...payrollMonthRange(month)});
}
export async function hydrateScheduleCommand(db,actor,storeId,current,state,command,attendanceSelection){
 const active=current.storage?.scheduleActiveRows??[];
 if(!current.storage?.scheduleOmitted)return {state,rows:active,selection:null};
 if(attendanceSelection?.section===castAttendanceSection&&omitted(current,'attendances')){
  const old=command.attendanceId?state.castAttendance?.find(row=>row.id===command.attendanceId):null;
  const dates=[...new Set([old?.date,command.date].filter(Boolean))];
  if(!dates.length||command.attendanceId&&!old)throw fail();
  const fetched=[];
  for(const date of dates)fetched.push(...await readScheduleContext(db,actor,storeId,current,{section:'attendances',person:attendanceSelection.person,start:date,end:date}));
  const rows=merge(active,fetched);
  return {state:attach(state,current,rows),rows,selection:{section:'attendances',person:attendanceSelection.person,dates}};
 }
 if(shiftCommands.includes(command.type)&&omitted(current,'shifts')){
  const fetched=[];
  let original=null;
  if(command.shiftId){
   const exact=await readScheduleContext(db,actor,storeId,current,{section:'shifts',id:command.shiftId});
   if(exact.length!==1)throw fail();original=exact[0];fetched.push(original);
  }
  if(command.type==='saveShift'){
   // A shift can extend across midnight but never >24 hours; adjacent
   // business dates are sufficient to prove all time overlaps.
   fetched.push(...await readScheduleContext(db,actor,storeId,current,{section:'shifts',person:command.castId,start:dateOffset(command.date,-1),end:dateOffset(command.date,1)}));
  }else if(!original)throw fail();
  const rows=merge(active,fetched);
  return {state:attach(state,current,rows),rows,selection:{section:'shifts',id:command.shiftId??null,person:command.castId??original?.value.castId}};
 }
 if(['savePayrollDraft','finalizePayroll'].includes(command.type)){
  const hydrated=await hydratePayrollDailyWork(db,actor,storeId,current,state,command);
  return {...hydrated,selection:null};
 }
 return {state,rows:active,selection:null};
}
export function finalizeScheduleScope(current,source,next,loadedRows,selection,command){
 if(!current.storage?.scheduleOmitted)return {next,patches:[]};
 const patches=[];
 for(const entry of current.storage.scheduleEntries){
  const before=source[entry.name]??[],after=next[entry.name]??[];
  const old=new Map(before.map(value=>[scheduleKey(entry.name,value),value])),latest=new Map(after.map(value=>[scheduleKey(entry.name,value),value]));
  if(old.size!==before.length||latest.size!==after.length)throw fail();
  const removed=before.filter(value=>!latest.has(scheduleKey(entry.name,value)));
  const changed=after.filter(value=>!old.has(scheduleKey(entry.name,value))||!same(old.get(scheduleKey(entry.name,value)),value));
  if(selection?.section!==entry.name){if(removed.length||changed.length)throw fail();}
  else{
   const affected=[...removed,...changed];
   if(entry.name==='attendances'){
    if(affected.length>2||affected.some(value=>value.castId!==selection.person||!selection.dates.includes(value.date)))throw fail();
   }else{
    if(affected.length>1||command.type==='removeShift'&&(removed.length!==1||changed.length)||command.type==='saveShift'&&removed.length||
      affected.some(value=>selection.id?value.id!==selection.id:value.castId!==selection.person))throw fail();
   }
   let ordinal=entry.nextOrdinal;
   for(const value of [...removed,...changed]){
    const key=scheduleKey(entry.name,value),prior=loadedRows.find(row=>row.section===entry.name&&row.key===key);
    if(Boolean(prior)!==old.has(key)||prior&&!same(prior.value,old.get(key)))throw fail();
    const afterRow=latest.has(key)?encodeScheduleRow(entry.name,value,prior?.ordinal??ordinal++):null;
    patches.push({section:entry.name,before:prior??null,after:afterRow});
   }
  }
  next={...next,[entry.name]:[]};
 }
 return {next,patches};
}
