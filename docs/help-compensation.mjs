// Help compensation is a supplement for actual started/ended helper service, not an
// additional attendance interval. Versions and decisions are append-only.
const hour=3_600_000,maxRate=100_000_000,maxIntervals=100_000;
const check=(ok,message)=>{if(!ok)throw new Error(message);};
const validId=v=>typeof v==='string'&&v.trim()===v&&v.length>0&&v.length<=256;
const validDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&!/^(0000)/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const instant=v=>Number.isSafeInteger(v)&&v>=0&&v<=8.64e15;
const rateValue=v=>Number.isSafeInteger(v)&&v>=0&&v<=maxRate;
const reasonValid=v=>typeof v==='string'&&v.trim().length>0&&v.length<=120;
const record=v=>v&&typeof v==='object'&&!Array.isArray(v);
const isActor=v=>record(v)&&validId(v.id)&&typeof v.label==='string'&&v.label.trim().length>0&&v.label.length<=320&&v.role==='admin';
const adminActor=actor=>({id:actor.id,label:actor.label,role:'admin'});
const model=state=>state.helpCompensation??{rates:[],intervals:[],reviews:[]};
const mutable=state=>state.helpCompensation??={rates:[],intervals:[],reviews:[]};
export const isHelpCompensationCommand=type=>['saveHelpRate','reviewHelpInterval'].includes(type);
export function validHelpCompensationCommand(action){
  if(!record(action)||!reasonValid(action.reason))return false;
  if(action.type==='saveHelpRate')return validDate(action.effectiveDate)&&rateValue(action.hourlyRate);
  return action.type==='reviewHelpInterval'&&validId(action.assignmentId)&&Number.isSafeInteger(action.expectedRevision)&&action.expectedRevision>=0
    &&['approve','exclude'].includes(action.decision)&&(action.decision==='approve'?validId(action.rateId):action.rateId===null);
}
export const getHelpRates=state=>model(state).rates.slice();
const finalFor=(state,date,castId)=>(state.payroll?.records??[]).some(r=>r.month===date.slice(0,7)&&r.castId===castId&&r.status==='final');
function effectiveRate(state,date,startedAt){
  return model(state).rates.filter(row=>row.effectiveDate<=date&&row.createdAt<=startedAt)
    .sort((a,b)=>a.effectiveDate.localeCompare(b.effectiveDate)||a.createdAt-b.createdAt).at(-1)??null;
}
function ticketEntries(tickets,date){
  return (tickets??[]).flatMap(ticket=>(ticket.castRotation??[]).filter(r=>r.assignmentKind==='help'&&r.startedAt!==null).map(r=>({assignmentId:r.id,ticketId:ticket.id,
    ticketNumber:ticket.number,castId:r.castId,castName:r.castName,date,startedAt:r.startedAt,endedAt:r.endedAt})));
}
function historicalEntries(state){
  return [...state.closedDays.flatMap(d=>ticketEntries(d.ticketSnapshots,d.date)),
    ...(state.cancelledSettlements??[]).flatMap(d=>ticketEntries([d.receipt],d.date)),...ticketEntries(state.tickets,state.day.date)];
}
// Current state and pre-operation state preserve actual help even for an unbilled,
// voided or reopened ticket later omitted from the archived settlement snapshots.
export function captureHelpIntervals(before,after,now){
  const previous=ticketEntries(before.tickets,before.day.date),next=ticketEntries(after.tickets,after.day.date);
  const priorIds=new Set(previous.map(r=>r.assignmentId));
  if(!after.helpCompensation&&!previous.length&&!next.length)return;
  const first=!before.helpCompensation;
  const data=mutable(after),byId=new Map(data.intervals.map(row=>[row.assignmentId,row]));
  const source=first?historicalEntries(before):previous;
  for(const row of [...source,...next]){
    const existing=byId.get(row.assignmentId);
    if(existing){
      check(existing.ticketId===row.ticketId&&existing.castId===row.castId&&existing.date===row.date&&existing.startedAt===row.startedAt,'ヘルプの接客履歴が一致しません。');
      if(existing.endedAt===null&&row.endedAt!==null)existing.endedAt=row.endedAt;
      else check(row.endedAt===null||existing.endedAt===row.endedAt,'終了済みヘルプの接客時間は変更できません。');
      continue;
    }
    if(next.some(r=>r.assignmentId===row.assignmentId)&&!priorIds.has(row.assignmentId)&&row.startedAt>=now)
      check(!finalFor(after,row.date,row.castId),'確定給与の月に新たなヘルプ接客を開始できません。');
    check(data.intervals.length<maxIntervals,'ヘルプ接客の履歴保存上限に達しました。');
    const rate=effectiveRate(before,row.date,row.startedAt);
    const interval={...row,recordedAt:now,initialRateId:rate?.id??null};
    data.intervals.push(interval);byId.set(row.assignmentId,interval);
  }
}
function reviewed(data,id){return data.reviews.filter(row=>row.assignmentId===id).at(-1)??null;}
function calculateAmount(interval,rate){
  check(interval.endedAt!==null&&interval.endedAt>=interval.startedAt&&interval.endedAt-interval.startedAt<=24*hour,
    '24時間以内の終了済み接客記録を確認してください。超過の記録は理由を入力して対象外にしてください。');
  const amount=Number((BigInt(interval.endedAt-interval.startedAt)*BigInt(rate.hourlyRate)+BigInt(hour/2))/BigInt(hour));
  check(Number.isSafeInteger(amount),'ヘルプ手当の計算範囲を超えています。');return amount;
}
export function getHelpIntervals(state,{month,castId,includes=()=>true}={}){
  const data=model(state), latest=new Map(data.reviews.map(row=>[row.assignmentId,row]));
  // Legacy recorded rotations are visible for review before configuring a rate.
  const rows=data.intervals.slice(), known=new Set(rows.map(row=>row.assignmentId));
  for(const row of state.helpCompensation?[]:historicalEntries(state))if(!known.has(row.assignmentId)){
    known.add(row.assignmentId);rows.push({...row,initialRateId:null,recordedAt:row.startedAt});
  }
  return rows.filter(row=>(!month||row.date.slice(0,7)===month)&&(!castId||row.castId===castId)&&includes(row.date))
    .map(row=>({...row,review:latest.get(row.assignmentId)??null,finalized:finalFor(state,row.date,row.castId)}))
    .sort((a,b)=>a.date.localeCompare(b.date)||a.startedAt-b.startedAt||a.assignmentId.localeCompare(b.assignmentId));
}
export function applyHelpCompensationCommand(state,action,at,actor,allocateId){
  check(actor.role==='admin','ヘルプの手当は店舗管理者が設定・承認できます。');
  check(validHelpCompensationCommand(action),'ヘルプ時給・承認区分・変更理由を確認してください。');
  // For the first explicit administrative action, import available history before recording a new rate.
  if(!state.helpCompensation){const before=structuredClone(state);mutable(state);captureHelpIntervals(before,state,at);}
  const data=mutable(state);
  if(action.type==='saveHelpRate'){
    check(action.effectiveDate>=state.day.date,'新しい時給版は現在の営業日以降を指定してください。過去の接客は個別の承認で指定してください。');
    check(data.rates.length<1200,'ヘルプ時給の保存上限に達しました。');
    data.rates.push({id:allocateId('help-rate'),effectiveDate:action.effectiveDate,hourlyRate:action.hourlyRate,createdAt:at,actor:adminActor(actor),reason:action.reason.trim()});return;
  }
  const interval=data.intervals.find(row=>row.assignmentId===action.assignmentId);
  check(interval&&interval.endedAt!==null&&at>=interval.endedAt,'終了済みヘルプ接客を選択してください。');
  check(!finalFor(state,interval.date,interval.castId),'確定済みの給与月の接客手当は翌月の調整で訂正してください。');
  const current=reviewed(data,interval.assignmentId);
  check((current?.revision??0)===action.expectedRevision,'審査結果が更新されました。画面を開き直してください。');
  let amount=0;
  if(action.decision==='approve'){
    const rate=data.rates.find(row=>row.id===action.rateId);
    check(rate&&rate.createdAt<=at,'登録済みの時給版を選択してください。');
    check(!data.intervals.some(other=>other.assignmentId!==interval.assignmentId&&other.castId===interval.castId&&other.endedAt!==null
      &&other.startedAt<interval.endedAt&&interval.startedAt<other.endedAt&&reviewed(data,other.assignmentId)?.decision==='approve'),'同じキャストの承認済みヘルプ時間と重複しています。');
    amount=calculateAmount(interval,rate);
  }
  check(data.reviews.length<maxIntervals*3,'ヘルプ手当の審査履歴上限に達しました。');
  data.reviews.push({id:allocateId('help-review'),assignmentId:interval.assignmentId,revision:(current?.revision??0)+1,decision:action.decision,
    rateId:action.rateId,amount,at,actor:adminActor(actor),reason:action.reason.trim()});
}
export function helpPayFor(state,month,castId,includes=()=>true,finalSnapshot){
  if(finalSnapshot){
    const details=(finalSnapshot.helpCompensation?.details??[]).filter(row=>includes(row.date));
    const recorded=getHelpIntervals(state,{month,castId,includes});
    // Old final statements are not rewritten. Legacy help not reflected in them is flagged.
    const ids=new Set(details.map(row=>row.assignmentId));
    const unresolved=recorded.filter(row=>!ids.has(row.assignmentId)).map(row=>row.assignmentId);
    return {amount:details.reduce((sum,row)=>sum+row.amount,0),details,pendingCount:unresolved.length};
  }
  const intervals=getHelpIntervals(state,{month,castId,includes}),rates=new Map(getHelpRates(state).map(row=>[row.id,row]));
  const details=intervals.filter(row=>row.endedAt!==null&&row.review).map(row=>({assignmentId:row.assignmentId,date:row.date,
    ticketNumber:row.ticketNumber,startedAt:row.startedAt,endedAt:row.endedAt,decision:row.review.decision,
    rateId:row.review.rateId,hourlyRate:rates.get(row.review.rateId)?.hourlyRate??null,amount:row.review.amount,reviewId:row.review.id}));
  const amount=details.reduce((sum,row)=>sum+row.amount,0);
  check(Number.isSafeInteger(amount),'ヘルプ手当の計算範囲を超えています。');
  return {amount,details,pendingCount:intervals.length-details.length};
}
export function validHelpCompensationSnapshot(state){
  if(state.helpCompensation===undefined)return true;
  try{
    const data=state.helpCompensation,casts=new Set([...state.cast,...(state.archivedCast??[])].map(row=>row.id));
    if(!record(data)||!Array.isArray(data.rates)||data.rates.length>1200||!Array.isArray(data.intervals)||data.intervals.length>maxIntervals
      ||!Array.isArray(data.reviews)||data.reviews.length>maxIntervals*3)return false;
    const rates=new Map();for(const row of data.rates){
      if(!record(row)||!validId(row.id)||rates.has(row.id)||!validDate(row.effectiveDate)||!rateValue(row.hourlyRate)||!instant(row.createdAt)||!isActor(row.actor)||!reasonValid(row.reason))return false;rates.set(row.id,row);
    }
    const intervals=new Map(),operatingDates=new Set([state.day.date,...state.closedDays.map(d=>d.date)]);
    for(const row of data.intervals){
      if(!record(row)||!validId(row.assignmentId)||intervals.has(row.assignmentId)||!validId(row.ticketId)||!Number.isSafeInteger(row.ticketNumber)||!casts.has(row.castId)
        ||typeof row.castName!=='string'||!row.castName.trim()||row.castName.length>80||!validDate(row.date)||!operatingDates.has(row.date)
        ||!instant(row.startedAt)||!instant(row.recordedAt)||!(row.endedAt===null||instant(row.endedAt)&&row.endedAt>=row.startedAt)
        ||(row.initialRateId!==null&&!rates.has(row.initialRateId)))return false;
      if(row.initialRateId!==null){const rate=rates.get(row.initialRateId);if(rate.createdAt>row.startedAt||rate.effectiveDate>row.date)return false;}
      intervals.set(row.assignmentId,row);
    }
    const sources=new Set();
    for(const row of historicalEntries(state)){
      const found=intervals.get(row.assignmentId);
      if(!found||found.date!==row.date||found.ticketId!==row.ticketId||found.castId!==row.castId||found.startedAt!==row.startedAt||found.endedAt!==row.endedAt)return false;
      sources.add(row.assignmentId);
    }
    if(sources.size!==intervals.size)return false;
    const ids=new Set(),latest=new Map();
    for(const row of data.reviews){
      const interval=intervals.get(row?.assignmentId),prior=latest.get(row?.assignmentId),rate=rates.get(row?.rateId);
      if(!record(row)||!validId(row.id)||ids.has(row.id)||!interval||interval.endedAt===null||row.revision!==(prior?.revision??0)+1
        ||!instant(row.at)||row.at<interval.endedAt||row.at<(prior?.at??0)||!isActor(row.actor)||!reasonValid(row.reason)
        ||!['approve','exclude'].includes(row.decision)||!Number.isSafeInteger(row.amount)||row.amount<0
        ||(row.decision==='approve'?(!rate||rate.createdAt>row.at||calculateAmount(interval,rate)!==row.amount):(row.rateId!==null||row.amount!==0)))return false;
      ids.add(row.id);latest.set(row.assignmentId,row);
    }
    // No overlapping approved help service for a single cast, including historical imports.
    const byCast=new Map();
    for(const row of data.intervals){if(latest.get(row.assignmentId)?.decision!=='approve')continue;
      const entries=byCast.get(row.castId)??[];entries.push(row);byCast.set(row.castId,entries);}
    return [...byCast.values()].every(rows=>rows.sort((a,b)=>a.startedAt-b.startedAt).every((row,i)=>i===0||row.startedAt>=rows[i-1].endedAt));
  }catch{return false;}
}
