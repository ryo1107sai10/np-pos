// Individual overrides are effective by business day. The catalog keeps the
// current rule for older clients; append-only versions and line snapshots keep
// earlier wages reproducible. Missing fields inherit the product rule.
import {validCalculationRuleDate} from './calculation-settings.mjs';
import {selectedCommissionCampaign} from './commission-campaigns.mjs';
const maxVersions=10000;
const fields=['fixed','rate','points'];
const bounds={fixed:[100000000,1],rate:[100,100],points:[10000,1000]};
const text=(value,max)=>typeof value==='string'&&value.trim().length>0&&value.length<=max&&!/[\p{Cc}\u2028\u2029]/u.test(value);
const check=(ok,message)=>{if(!ok)throw new Error(message);};
const validActor=actor=>actor?.role==='admin'&&text(actor.id,256)&&text(actor.label,320);
const validSource=source=>['manual','catalog','configuration'].includes(source);
const validTime=value=>Number.isSafeInteger(value)&&value>=0;
export function validCastRateOverride(override){
  return override===null||Boolean(override&&typeof override==='object'&&!Array.isArray(override)&&Object.keys(override).length&&Object.entries(override).every(([field,value])=>{
    const spec=bounds[field];return Array.isArray(spec)&&Number.isFinite(value)&&value>=0&&value<=spec[0]&&value===Math.round(value*spec[1])/spec[1];
  }));
}
export function normalizeCastRateOverride(override){
  if(override===undefined||override===null||Object.keys(override).length===0)return null;
  check(validCastRateOverride(override),'固定歩合・歩合率・ポイントを確認してください。');
  return Object.fromEntries(fields.filter(field=>Object.hasOwn(override,field)).map(field=>[field,override[field]]));
}
const sameRule=(a,b)=>JSON.stringify(normalizeCastRateOverride(a))===JSON.stringify(normalizeCastRateOverride(b));
export const castRateBook=(state,castId)=>(state.castRateHistory??[]).find(book=>book.castId===castId);
const countVersions=state=>(state.castRateHistory??[]).reduce((sum,book)=>sum+book.versions.length,0);
export const createCastRateVersionId=state=>'cast-rate-version-'+(countVersions(state)+1);
export function effectiveCastRateVersions(book,recordedThrough=Infinity){
  const latest=new Map();
  for(const row of book?.versions??[]){
    if(row.at>recordedThrough)break;
    if(row.kind==='rate')latest.set(row.effectiveFrom,row);
    else if(row.kind==='cancel'&&latest.get(row.effectiveFrom)?.id===row.targetId)latest.delete(row.effectiveFrom);
  }
  return [...latest.values()].sort((a,b)=>a.effectiveFrom.localeCompare(b.effectiveFrom));
}
export const castRateVersionAt=(book,date,recordedThrough=Infinity)=>effectiveCastRateVersions(book,recordedThrough).filter(row=>row.effectiveFrom<=date).at(-1)??null;
export const pendingCastRateVersions=book=>effectiveCastRateVersions(book).filter(row=>row.effectiveFrom>book.activatedThrough);
export function castRateDeletionBlocker(state,castId){
  const book=castRateBook(state,castId);
  return book&&pendingCastRateVersions(book).length?'将来の個人歩合変更が予約されています。先に予約を取り消してください。':'';
}
function appendVersion(state,book,row){
  check(countVersions(state)<maxVersions,'個人歩合変更履歴の保存上限です。');
  check(!book.versions.length||row.at>=book.versions.at(-1).at,'個人歩合変更の記録日時を確認してください。');
  book.versions.push(row);
}
function activateBook(person,book,date){
  const selected=castRateVersionAt(book,date);
  book.appliedDate=date;
  if(date>book.activatedThrough)book.activatedThrough=date;
  book.activeVersionId=selected?.id??null;
  const override=selected?selected.override:book.baseline;
  if(override===null)delete person.commissionOverride;
  else person.commissionOverride={...override};
}
export function recordCastRate(state,{castId,override,effectiveFrom,minimumDate,reason,actor,at,id,source='manual',baseline}){
  const person=state.cast.find(row=>row.id===castId);
  check(person&&validCastRateOverride(override)&&validCalculationRuleDate(effectiveFrom)&&effectiveFrom>=minimumDate&&text(reason,120)&&validActor(actor)&&validSource(source)&&validTime(at),'キャスト・個人歩合・適用開始営業日・変更理由を確認してください。過去の営業日は変更できません。');
  let book=castRateBook(state,castId);
  if(!book){
    book={castId,baseline:normalizeCastRateOverride(baseline===undefined?person.commissionOverride:baseline),appliedDate:minimumDate,activatedThrough:minimumDate,activeVersionId:null,versions:[]};
    (state.castRateHistory??=[]).push(book);
  }
  appendVersion(state,book,{kind:'rate',id,castId,name:person.name,override:normalizeCastRateOverride(override),effectiveFrom,at,actor:{id:actor.id,label:actor.label,role:actor.role},reason:reason.trim(),source});
  if(effectiveFrom===minimumDate)activateBook(person,book,minimumDate);
}
export function cancelCastRate(state,{castId,versionId,reason,actor,at,id}){
  const person=state.cast.find(row=>row.id===castId),book=castRateBook(state,castId);
  const target=book&&pendingCastRateVersions(book).find(row=>row.id===versionId);
  check(person&&target&&text(reason,120)&&validActor(actor)&&validTime(at),'まだ適用していない個人歩合の予約と取消理由を確認してください。');
  appendVersion(state,book,{kind:'cancel',id,castId,name:person.name,targetId:target.id,effectiveFrom:target.effectiveFrom,appliedDate:book.activatedThrough,at,actor:{id:actor.id,label:actor.label,role:actor.role},reason:reason.trim(),source:'manual'});
}
export function activateCastRates(state,date){
  for(const person of state.cast){
    const book=castRateBook(state,person.id);if(book)activateBook(person,book,date);
  }
}
export function recordCatalogCastRateChanges(before,after,{minimumDate,actor,at,source}){
  for(const person of after.cast){
    const old=before.cast.find(row=>row.id===person.id);
    const book=castRateBook(before,person.id),override=normalizeCastRateOverride(person.commissionOverride);
    if(old&&!sameRule(old.commissionOverride,override)||!old&&(book||override!==null)){
      recordCastRate(after,{castId:person.id,override,effectiveFrom:minimumDate,minimumDate,reason:source==='configuration'?'店舗設定ファイルの個人歩合を読み込み':'店舗設定で個人歩合を変更',actor,at,id:createCastRateVersionId(after),source,baseline:normalizeCastRateOverride(old?.commissionOverride)});
    }
  }
}
// New orders use the active catalog and its active version; a retrospective
// addition of a cast to an already-settled line uses information available at
// that line's original time. A legacy line without recorded history cannot
// reconstruct an unknown historical override and keeps the legacy fallback.
export function castRateAssignment(state,person,{date=state.day.date,at,retrospective=false}={}){
  const book=castRateBook(state,person.id);
  if(!book)return {person,basis:null};
  const version=retrospective?castRateVersionAt(book,date,at):book.versions.find(row=>row.id===book.activeVersionId);
  const override=retrospective?(version?version.override:book.baseline):normalizeCastRateOverride(person.commissionOverride);
  return {person:{...person,commissionOverride:override??undefined},basis:version?.id??null};
}
export function exportCastRateSchedule(state){
  if(!state.castRateHistory)return undefined;
  return state.cast.flatMap(person=>{
    const book=castRateBook(state,person.id);return book?pendingCastRateVersions(book).map(({effectiveFrom,override})=>({castId:person.id,effectiveFrom,override:structuredClone(override)})):[];
  });
}
export function normalizeCastRateSchedule(rows,cast){
  const ids=new Set(cast.map(row=>row.id));
  check(Array.isArray(rows)&&rows.length<=maxVersions&&rows.every(row=>row&&ids.has(row.castId)&&validCastRateOverride(row.override)&&validCalculationRuleDate(row.effectiveFrom))&&new Set(rows.map(row=>JSON.stringify([row.castId,row.effectiveFrom]))).size===rows.length,'将来の個人歩合・適用開始営業日を確認してください。');
  return rows.map(({castId,effectiveFrom,override})=>({castId,effectiveFrom,override:normalizeCastRateOverride(override)}));
}
export function validCastRateCommand(action){
  if(action?.type==='saveCastRateSchedule')return text(action.castId,128)&&validCastRateOverride(action.override)&&validCalculationRuleDate(action.effectiveFrom)&&text(action.reason,120);
  if(action?.type==='cancelCastRateSchedule')return text(action.castId,128)&&text(action.versionId,128)&&text(action.reason,120);
  return false;
}
export function validCastRateHistory(state){
  try{
    const history=state.castRateHistory??[],ids=new Map(),people=new Set(),catalog=new Map(state.cast.map(person=>[person.id,person]));
    const tickets=[...(state.tickets??[]),...(state.closedDays??[]).flatMap(day=>day.ticketSnapshots??[]),...(state.cancelledSettlements??[]).map(row=>row.receipt)];
    let count=0;
    if(!Array.isArray(history)||history.length>maxVersions)return false;
    for(const book of history){
      if(!book||!text(book.castId,128)||people.has(book.castId)||!validCastRateOverride(book.baseline)||!validCalculationRuleDate(book.appliedDate)||!validCalculationRuleDate(book.activatedThrough)||book.appliedDate>book.activatedThrough||!(book.activeVersionId===null||text(book.activeVersionId,128))||!Array.isArray(book.versions)||!book.versions.length)return false;
      people.add(book.castId);count+=book.versions.length;if(count>maxVersions)return false;
      const latest=new Map();let at=-1;
      for(const row of book.versions){
        if(!row||!text(row.id,128)||ids.has(row.id)||row.castId!==book.castId||!text(row.name,60)||!validCalculationRuleDate(row.effectiveFrom)||!validTime(row.at)||row.at<at||!validActor(row.actor)||!text(row.reason,120)||!validSource(row.source))return false;
        if(row.kind==='rate'){
          if(!validCastRateOverride(row.override)||row.targetId!==undefined||row.appliedDate!==undefined)return false;
          latest.set(row.effectiveFrom,row);
        }else if(row.kind==='cancel'){
          if(row.source!=='manual'||row.override!==undefined||!validCalculationRuleDate(row.appliedDate)||row.effectiveFrom<=row.appliedDate||latest.get(row.effectiveFrom)?.id!==row.targetId)return false;
          latest.delete(row.effectiveFrom);
        }else return false;
        ids.set(row.id,row);at=row.at;
      }
      const person=catalog.get(book.castId),active=castRateVersionAt(book,book.appliedDate);
      if(book.activeVersionId!==(active?.id??null))return false;
      if(person){
        if(state.day.status==='open'&&book.appliedDate!==state.day.date||!sameRule(person.commissionOverride,active?active.override:book.baseline))return false;
      }else if(pendingCastRateVersions(book).length)return false;
    }
    for(let i=1;i<=count;i++)if(!ids.has('cast-rate-version-'+i))return false;
    return tickets.every(ticket=>(ticket?.lines??[]).every(line=>{
      if(line.castRateVersionIds===undefined)return true;
      if(!Array.isArray(line.castRateVersionIds)||!line.castRateVersionIds.some(Boolean)||line.castRateVersionIds.length!==line.castIds.length)return false;
      return line.castRateVersionIds.every((id,index)=>{
        if(id===null)return true;
        const row=ids.get(id);
        if(row?.kind!=='rate'||row.castId!==line.castIds[index])return false;
        const campaign=selectedCommissionCampaign(line.commissionCampaign,row.castId);
        return campaign||Object.entries(row.override??{}).every(([field,value])=>line.castCommissions?.[index]?.[field]===value);
      });
    }));
  }catch{return false;}
}
