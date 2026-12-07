import {ApiError,requireCondition} from './policy.mjs';
import {operationalRecord} from './operational-ledger.mjs';
import {attendanceRecordSections,readAttendanceContext,verifyOmittedAttendanceParts} from './operational-relations.mjs';
import {businessDate,registerCutoff} from '../docs/register-config.mjs';

export const castAttendanceSection=attendanceRecordSections[0],staffAttendanceSection=attendanceRecordSections[1];
export const castAttendanceCommands=['saveManagedAttendance','reviewCastAttendance'];
export const staffAttendanceCommands=['saveStaffAttendance','voidStaffAttendance'];
const fail=()=>new ApiError(409,'attendance-scope-integrity','対象者・対象の勤怠記録以外は変更できません。');
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const verified=row=>{
 if(!same(operationalRecord(row[0],row[1],row.at(-1),true),row))throw new ApiError(503,'operational-relations-incomplete','勤怠と関連情報が一致しません。');
 return row;
};
const data=row=>JSON.parse(row.at(-1));
const sectionRows=(state,section)=>section===castAttendanceSection?(state.castAttendance??[]):(state.staffLabor?.attendance??[]);
function replaceRows(state,section,rows){
 return section===castAttendanceSection?{...state,castAttendance:rows}:{...state,staffLabor:{...state.staffLabor,attendance:rows}};
}
const omitted=(current,section)=>current.storage?.attendanceOmittedParts?.some(part=>part.section===section);
export function mergeAttendanceRows(...groups){
 const map=new Map();
 for(const row of groups.flat()){
  verified(row);
  const key=JSON.stringify([row[0],row[3]]),old=map.get(key);
  if(old&&!same(old,row))throw fail();
  map.set(key,row);
 }
 return [...map.values()].sort((a,b)=>a[0].localeCompare(b[0])||a[1]-b[1]);
}
function attach(state,current,rows){
 for(const section of attendanceRecordSections)if(omitted(current,section))
   state=replaceRows(state,section,rows.filter(row=>row[0]===section).map(data));
 return state;
}

export async function prepareActiveAttendance(db,actor,storeId,current,{now=Date.now()}={}){
 const parts=current.storage?.attendanceOmittedParts;if(!parts?.length)return current;
 await verifyOmittedAttendanceParts(db,storeId,current.revision,parts);
 const date=businessDate(now,registerCutoff(current.state));
 const cutoff=new Date(Date.parse(date)-2*86400000).toISOString().slice(0,10);
 const rows=mergeAttendanceRows(await readAttendanceContext(db,actor,storeId,current,{mode:'active',start:cutoff,currentDate:current.state.day.date}));
 current.storage.attendanceActiveRows=rows;
 current.state=attach(current.state,current,rows);
 return current;
}
export async function attendancePersonForCommand(db,actor,storeId,current,command){
 const cast=castAttendanceCommands.includes(command.type),staff=staffAttendanceCommands.includes(command.type);
 if(!cast&&!staff)return null;
 const section=cast?castAttendanceSection:staffAttendanceSection;
 let person=cast?command.castId:command.personId;
 if(command.attendanceId){
  let previous=sectionRows(current.state,section).find(row=>row.id===command.attendanceId);
  if(!previous&&omitted(current,section)){
    const rows=await readAttendanceContext(db,actor,storeId,current,{mode:'id',section,id:command.attendanceId});
    if(rows.length!==1)throw fail();previous=data(verified(rows[0]));
  }
  const found=previous?.[cast?'castId':'personId'];
  if(!found||person&&person!==found)throw fail();
  person=found;
 }
 if(typeof person!=='string'||!person)throw fail();
 return {section,person};
}
export async function hydrateAttendanceForSelection(db,actor,storeId,current,state,{section=null,person=null,start=null,end=null,wholePerson=false}={}){
 if(!current.storage?.attendanceOmittedParts?.length)return {state,rows:[]};
 const selected=await readAttendanceContext(db,actor,storeId,current,wholePerson?{mode:'person',section,person}:{mode:'period',section,person,start,end});
 const rows=mergeAttendanceRows(current.storage.attendanceActiveRows??[],selected);
 return {state:attach(state,current,rows),rows};
}
export function payrollMonthRange(month){
 if(typeof month!=='string'||!/^\d{4}-\d{2}$/.test(month))throw fail();
 const [year,m]=month.split('-').map(Number);
 if(m<1||m>12||year<1||year>=9999)throw fail();
 const last=new Date(Date.UTC(year,m,0)).getUTCDate();
 return {start:month+'-01',end:month+'-'+String(last).padStart(2,'0')};
}
export async function hydratePayrollAttendance(db,actor,storeId,current,state,{month,castId,personId}){
 const section=castId?castAttendanceSection:staffAttendanceSection,person=castId??personId;
 if(!omitted(current,section))return {state,rows:current.storage?.attendanceActiveRows??[]};
 return hydrateAttendanceForSelection(db,actor,storeId,current,state,{section,person,...payrollMonthRange(month)});
}

// A partial attendance context is read-only except the explicitly requested
// single attendance mutation. Preserve canonical order for existing IDs;
// append new IDs at the end. Confirm every supplied unrelated value.
export function finalizeAttendanceScope(current,source,next,loadedRows,selection,command){
 const patches=[];
 for(const part of current.storage?.attendanceOmittedParts??[]){
  const before=sectionRows(source,part.section),after=sectionRows(next,part.section);
  const map=new Map(before.map(row=>[row.id,row])),latest=new Map(after.map(row=>[row.id,row]));
  if(map.size!==before.length||latest.size!==after.length||before.some(row=>!latest.has(row.id)))throw fail();
  const changed=after.filter(row=>!map.has(row.id)||!same(map.get(row.id),row));
  if(selection?.section===part.section){
   if(changed.length!==1)throw fail();
   const row=changed[0],existing=map.get(row.id),prior=loadedRows.find(r=>r[0]===part.section&&r[3]===row.id);
   if(row[part.section===castAttendanceSection?'castId':'personId']!==selection.person||
     command.attendanceId&&row.id!==command.attendanceId||Boolean(existing)!==Boolean(prior)||
     !existing&&command.attendanceId)throw fail();
   const encoded=operationalRecord(part.section,prior?.[1]??part.count,JSON.stringify(row),true);
   if(!encoded)throw fail();
   patches.push({section:part.section,before:prior??null,after:encoded});
  }else if(changed.length||before.length!==after.length)throw fail();
  next=replaceRows(next,part.section,[]);
 }
 return {next,patches};
}
