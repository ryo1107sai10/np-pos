import { operationBusinessDate } from './register-config.mjs';

const limit = 4000;
const activeMenuLimit = 100;
const ruleId = v => typeof v==='string' && /^campaign-[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v);
const id = v => typeof v==='string'&&v.length>0&&v.length<=128&&v.trim()===v;
const day = v => typeof v==='string'&&/^\d{4}-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const text = (v,n) => typeof v==='string'&&(v=v.trim()).length>0&&v.length<=n&&!/[\p{Cc}\u2028\u2029]/u.test(v);
const instant = v => Number.isSafeInteger(v)&&v>=0;
const decimal = (v,max,scale) => Number.isFinite(v)&&v>=0&&v<=max&&Math.abs(v*scale-Math.round(v*scale))<0.000001;
const assert=(condition,message)=>{if(!condition)throw new Error(message);};
const fields=['id','menuId','castId','name','startDate','endDate','fixed','rate','points'];
const values=row=>({fixed:row.fixed,rate:row.rate,points:row.points});
const targetOf=(row)=>JSON.stringify([row.menuId,row.castId]);

export const commissionCampaignCommands=Object.freeze(['addCommissionCampaign','cancelCommissionCampaign']);
export const isCommissionCampaignCommand=type=>commissionCampaignCommands.includes(type);

function validBody(row) {
  return row && id(row.menuId)&&(row.castId===null||id(row.castId))&&text(row.name,60)
    && day(row.startDate)&&day(row.endDate)&&row.startDate<=row.endDate
    && Number.isSafeInteger(row.fixed)&&row.fixed>=0&&row.fixed<=100_000_000
    && decimal(row.rate,100,100)&&decimal(row.points,10000,1000);
}
function definition(row) {
  return {id:row.id,menuId:row.menuId,castId:row.castId,name:row.name.trim().normalize('NFC'),startDate:row.startDate,endDate:row.endDate,...values(row)};
}
function checkOverlap(rows) {
  const windows=new Map(), events=new Map();
  for (const row of rows.filter(row=>row.cancelledAt===undefined)) {
    const key=targetOf(row);const group=windows.get(key)??[];group.push(row);windows.set(key,group);
    const menuEvents=events.get(row.menuId)??[];
    menuEvents.push([row.startDate,1],[row.endDate,-1]);events.set(row.menuId,menuEvents);
  }
  for(const group of windows.values()) {
    group.sort((a,b)=>a.startDate.localeCompare(b.startDate));
    for(let index=1;index<group.length;index++)assert(group[index-1].endDate<group[index].startDate,'同じ商品・キャストの歩合キャンペーン期間が重複しています。');
  }
  for(const menuEvents of events.values()) {
    menuEvents.sort((a,b)=>a[0].localeCompare(b[0])||b[1]-a[1]);
    let count=0;
    for(const [,delta] of menuEvents) {
      count+=delta;
      assert(count<=activeMenuLimit,'同じ商品に1営業日100件を超える歩合キャンペーンは登録できません。');
    }
  }
}
function checkTargets(rows,menu,cast) {
  const menus=new Set(menu.map(row=>row.id)), casts=new Set(cast.map(row=>row.id));
  for(const row of rows)assert(menus.has(row.menuId)&&(row.castId===null||casts.has(row.castId)),'歩合キャンペーンに設定されている商品・キャストを確認してください。');
}
export function isValidCommissionCampaignCommand(action) {
  return action?.type==='addCommissionCampaign'?validBody(action.rule):action?.type==='cancelCommissionCampaign'&&ruleId(action.ruleId)&&text(action.reason,120);
}
export function applyCommissionCampaign(state,action,now,actor) {
  assert(actor?.role==='admin','歩合キャンペーンの設定には店舗管理者の権限が必要です。');
  assert(isValidCommissionCampaignCommand(action),'歩合キャンペーンの入力内容を確認してください。');
  const rows=state.commissionCampaigns??=[];
  if(action.type==='cancelCommissionCampaign') {
    const row=rows.find(row=>row.id===action.ruleId&&row.cancelledAt===undefined);
    assert(row,'取消できる歩合キャンペーンが見つかりません。');
    row.cancelledAt=Math.max(now,row.createdAt);row.cancelReason=action.reason.trim();return;
  }
  assert(rows.length<limit,'歩合キャンペーンの履歴件数が上限に達しました。');
  assert(action.rule.endDate>=operationBusinessDate(state,now),'終了済みの期間は登録できません。');
  const row={...definition({...action.rule,id:'campaign-'+crypto.randomUUID()}),createdAt:now};
  checkTargets([row],state.menu,state.cast);
  checkOverlap([...rows,row]);rows.push(row);
}
export function commissionCampaignDeletionBlocker(state,kind,id) {
  return (state.commissionCampaigns??[]).some(row=>row.cancelledAt===undefined&&(kind==='menu'?row.menuId===id:row.castId===id))
    ? '有効な設定履歴に歩合キャンペーンが登録されています。先にキャンペーンを取り消してください。':'';
}
export function assertCommissionCampaignTargets(state) {
  checkTargets((state.commissionCampaigns??[]).filter(row=>row.cancelledAt===undefined),state.menu,state.cast);
}
export function exportCommissionCampaigns(state) {
  return (state.commissionCampaigns??[]).filter(row=>row.cancelledAt===undefined).map(definition);
}
export function parseCommissionCampaigns(input,menu,cast) {
  assert(Array.isArray(input)&&input.length<=limit&&input.every(row=>validBody(row)&&ruleId(row.id)&&Object.keys(row).every(key=>fields.includes(key))),
    '歩合キャンペーンの設定ファイルを確認してください。');
  const rows=input.map(definition);
  assert(new Set(rows.map(row=>row.id)).size===rows.length,'歩合キャンペーンの版が重複しています。');
  checkTargets(rows,menu,cast);checkOverlap(rows);return rows;
}
export function importCommissionCampaigns(state,input,now) {
  const imported=parseCommissionCampaigns(input,state.menu,state.cast);
  const rows=state.commissionCampaigns??=[];
  const byId=new Map(rows.map(row=>[row.id,row]));
  for(const row of imported) {
    const existing=byId.get(row.id);
    if(existing) {
      assert(existing.cancelledAt===undefined&&JSON.stringify(definition(existing))===JSON.stringify(row),'既存のキャンペーン版と一致しません。キャンペーン設定を確認してください。');
      continue;
    }
    rows.push({...row,createdAt:now});
  }
  assert(rows.length<=limit,'歩合キャンペーン履歴の上限に達しました。');checkOverlap(rows);
}
export function validCommissionCampaignsSnapshot(state) {
  if(state.commissionCampaigns===undefined)return true;
  try {
    const rows=state.commissionCampaigns;
    assert(Array.isArray(rows)&&rows.length<=limit&&new Set(rows.map(row=>row.id)).size===rows.length,'不正な歩合キャンペーン');
    for(const row of rows) {
      assert(validBody(row)&&ruleId(row.id)&&instant(row.createdAt)&&Object.keys(row).every(key=>[...fields,'createdAt','cancelledAt','cancelReason'].includes(key)),'不正な歩合キャンペーン');
      assert(row.cancelledAt===undefined?row.cancelReason===undefined:instant(row.cancelledAt)&&row.cancelledAt>=row.createdAt&&text(row.cancelReason,120),'取消履歴が不正です。');
    }
    checkOverlap(rows);assertCommissionCampaignTargets(state);return true;
  }catch{return false;}
}
export function commissionCampaignSnapshot(state,menuId,date=state.day.date) {
  const rows=(state.commissionCampaigns??[]).filter(row=>row.menuId===menuId&&row.cancelledAt===undefined&&row.startDate<=date&&row.endDate>=date).map(definition);
  return rows.length?{version:1,date,rows}:undefined;
}
export function selectedCommissionCampaign(snapshot,castId) {
  return snapshot?.rows.find(row=>row.castId===castId)??snapshot?.rows.find(row=>row.castId===null);
}
export function campaignCommission(base,snapshot,castId) {
  const row=selectedCommissionCampaign(snapshot,castId);
  return row?values(row):base;
}
export function hasActiveCampaign(state,menuId) {
  return Boolean(commissionCampaignSnapshot(state,menuId)?.rows.some(row=>row.fixed||row.rate||row.points));
}
export function validLineCampaignSnapshot(line) {
  const snapshot=line.commissionCampaign;
  if(snapshot===undefined)return true;
  try {
    assert(snapshot&&snapshot.version===1&&day(snapshot.date)&&Array.isArray(snapshot.rows)&&snapshot.rows.length>0&&snapshot.rows.length<=activeMenuLimit
      &&Object.keys(snapshot).every(key=>['version','date','rows'].includes(key)),'歩合版の形式が不正です。');
    assert(new Set(snapshot.rows.map(row=>row.id)).size===snapshot.rows.length,'歩合版が重複しています。');
    for(const row of snapshot.rows)assert(validBody(row)&&ruleId(row.id)&&row.menuId===line.menuId&&row.startDate<=snapshot.date&&row.endDate>=snapshot.date
      &&Object.keys(row).every(key=>fields.includes(key)),'歩合版の内容が不正です。');
    checkOverlap(snapshot.rows);
    const global=selectedCommissionCampaign(snapshot,null);
    const matches=(value,row)=>value&&row.fixed===value.fixed&&row.rate===value.rate&&row.points===value.points;
    if(global)assert(matches(line.commission,global),'歩合版と金額設定が一致しません。');
    for(const [index,castId] of line.castIds.entries()) {
      const row=selectedCommissionCampaign(snapshot,castId);
      if(row)assert(matches(line.castCommissions?.[index],row),'担当キャストの歩合版と歩合設定が一致しません。');
    }
    return true;
  }catch{return false;}
}

export function validCampaignLineSources(state,tickets) {
  try {
    const byId=new Map((state.commissionCampaigns??[]).map(row=>[row.id,JSON.stringify(definition(row))]));
    return tickets.every(ticket=>ticket.lines.every(line=>(line.commissionCampaign?.rows??[]).every(row=>byId.get(row.id)===JSON.stringify(definition(row)))));
  }catch{return false;}
}
