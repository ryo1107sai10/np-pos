import {ApiError} from './policy.mjs';
import {prepared} from './db-queries.mjs';
const group={name:'np_menu_option_groups',columns:['section','record_id','group_id','ordinal','name','required','key_order']};
const choice={name:'np_menu_option_choices',columns:['record_id','group_id','choice_id','ordinal','name','price_delta_yen','key_order']};
const delta={name:'np_menu_option_recipe_deltas',columns:['record_id','group_id','choice_id','ordinal','stock_section','stock_id','quantity_units','key_order']};
const bundle={name:'np_menu_bundle_components',columns:['section','record_id','ordinal','component_section','component_id','quantity','key_order']};
const commission={name:'np_master_commission_rules',columns:['section','record_id','fixed_yen','rate_bps','points_milli','value_kind','key_order']};
export const masterRuleTables=[group,choice,delta,bundle,commission];
const bad=()=>new ApiError(422,'master-rule-unavailable','商品オプション・歩合の関連台帳に変換できない値があります。元データは保持されています。');
const incomplete=()=>new ApiError(503,'master-rule-incomplete','商品オプション・歩合の関連台帳に不一致があります。元データは保持されています。');
const valid=x=>{if(!x)throw bad();},check=x=>{if(!x)throw incomplete();};
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x),same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const id=x=>typeof x==='string'&&x.length>0&&x.length<=256&&!/[\u0000-\u001f]/.test(x);
const keys=(x,wanted)=>object(x)&&same(Object.keys(x).sort(),[...wanted].sort());
const keyOrder=x=>JSON.stringify(Object.keys(x));
const scaled=(n,factor)=>{valid(Number.isFinite(n));const v=Math.round(n*factor);valid(Number.isSafeInteger(v)&&v/factor===n);return v;};
export const masterRuleSections=['menu','cast'];
export const masterRuleKeys=section=>section==='menu'?['optionGroups','bundleComponents','commission']:section==='cast'?['commissionOverride']:[];
export function encodeMasterRules(section,value){
 const rows=[[],[],[],[],[]],menu=value.id;
 if(section==='menu'){
  if(Object.hasOwn(value,'optionGroups')){
   valid(Array.isArray(value.optionGroups)&&value.optionGroups.length<=4);const groups=new Set();
   for(const [i,g] of value.optionGroups.entries()){
    valid(keys(g,['id','name','required','choices'])&&id(g.id)&&!groups.has(g.id)&&typeof g.name==='string'&&typeof g.required==='boolean'&&Array.isArray(g.choices)&&g.choices.length<=10);
    groups.add(g.id);rows[0].push(['menu',menu,g.id,i,g.name,Number(g.required),keyOrder(g)]);const choices=new Set();
    for(const [j,c] of g.choices.entries()){
     valid(keys(c,['id','name','priceDelta','recipeDelta'])&&id(c.id)&&!choices.has(c.id)&&typeof c.name==='string'&&Number.isSafeInteger(c.priceDelta)&&Array.isArray(c.recipeDelta));
     choices.add(c.id);rows[1].push([menu,g.id,c.id,j,c.name,c.priceDelta,keyOrder(c)]);const stocks=new Set();
     for(const [k,d] of c.recipeDelta.entries()){
      valid(keys(d,['stockId','quantity'])&&id(d.stockId)&&!stocks.has(d.stockId)&&d.quantity!==0);
      stocks.add(d.stockId);rows[2].push([menu,g.id,c.id,k,'stock',d.stockId,scaled(d.quantity,1e6),keyOrder(d)]);
     }
    }
   }
  }
  if(Object.hasOwn(value,'bundleComponents')){
   valid(Array.isArray(value.bundleComponents)&&value.bundleComponents.length<=10);const children=new Set();
   for(const [i,c] of value.bundleComponents.entries()){
    valid(keys(c,['menuId','quantity'])&&id(c.menuId)&&c.menuId!==menu&&!children.has(c.menuId)&&Number.isSafeInteger(c.quantity)&&c.quantity>0);
    children.add(c.menuId);rows[3].push(['menu',menu,i,'menu',c.menuId,c.quantity,keyOrder(c)]);
   }
  }
 }
 const field=section==='menu'?'commission':section==='cast'?'commissionOverride':null;
 if(field&&Object.hasOwn(value,field)){
  const c=value[field];
  if(c===null)rows[4].push([section,menu,null,null,null,'null','[]']);
  else{
   valid(object(c)&&Object.keys(c).every(key=>['fixed','rate','points'].includes(key)));
   const get=(key,factor)=>!Object.hasOwn(c,key)||c[key]===null?null:scaled(c[key],factor);
   rows[4].push([section,menu,get('fixed',1),get('rate',100),get('points',1000),'object',keyOrder(c)]);
  }
 }
 return rows;
}
const ordering=(json,fields)=>{const order=JSON.parse(json);check(Array.isArray(order)&&new Set(order).size===order.length&&order.every(k=>Object.hasOwn(fields,k)));return Object.fromEntries(order.map(k=>[k,fields[k]]));};
export function decodeMasterRules(section,recordId,order,rows){
 try{
  check(Array.isArray(rows)&&rows.length===5&&rows.every(Array.isArray));const [groups,choices,deltas,bundles,commissions]=rows,value={};
  if(section==='menu'&&order.includes('optionGroups')){
   value.optionGroups=groups.map((g,i)=>{
    check(g.length===7&&g[0]==='menu'&&g[1]===recordId&&g[3]===i);
    const options=choices.filter(c=>c[1]===g[2]).map((c,j)=>{
     check(c.length===7&&c[0]===recordId&&c[3]===j);
     const recipeDelta=deltas.filter(d=>d[1]===g[2]&&d[2]===c[2]).map((d,k)=>{check(d.length===8&&d[0]===recordId&&d[3]===k&&d[4]==='stock');return ordering(d[7],{stockId:d[5],quantity:d[6]/1e6});});
     return ordering(c[6],{id:c[2],name:c[4],priceDelta:c[5],recipeDelta});
    });
    return ordering(g[6],{id:g[2],name:g[4],required:Boolean(g[5]),choices:options});
   });
  }
  if(section==='menu'&&order.includes('bundleComponents'))value.bundleComponents=bundles.map((b,i)=>{check(b.length===7&&b[0]==='menu'&&b[1]===recordId&&b[2]===i&&b[3]==='menu');return ordering(b[6],{menuId:b[4],quantity:b[5]});});
  const field=section==='menu'?'commission':section==='cast'?'commissionOverride':null;
  if(field&&order.includes(field)){
   check(commissions.length===1);const r=commissions[0];check(r.length===7&&r[0]===section&&r[1]===recordId&&['null','object'].includes(r[5]));
   value[field]=r[5]==='null'?null:ordering(r[6],{fixed:r[2],rate:r[3]===null?null:r[3]/100,points:r[4]===null?null:r[4]/1000});
  }
  check(same(canonicalMasterRules(encodeMasterRules(section,{id:recordId,...value})),rows));return value;
 }catch(error){if(error?.code==='master-rule-incomplete')throw error;throw incomplete();}
}
const orderBy=['ordinal','group_id,ordinal','group_id,choice_id,ordinal','ordinal','record_id'];
export function masterRuleReadSql(alias){
 return `json_array(${masterRuleTables.map((t,i)=>`json(COALESCE((SELECT json_group_array(json_array(${t.columns.join(',')})) FROM (SELECT ${t.columns.join(',')} FROM ${t.name} r WHERE r.store_id=${alias}.store_id AND r.record_id=${alias}.record_id AND ${i===4?`r.section=${alias}.section`:`${alias}.section='menu'`} ORDER BY ${orderBy[i]})),'[]'))`).join(',')})`;
}
// DB returns options ordered by key and ordinal. Keep deterministic relation
// order by group/choice IDs, while their display order is independent.
export function sortedMasterRules(rows){
 return rows.map((rs,i)=>i===1?[...rs].sort((a,b)=>a[1].localeCompare(b[1])||a[3]-b[3]):i===2?[...rs].sort((a,b)=>a[1].localeCompare(b[1])||a[2].localeCompare(b[2])||a[3]-b[3]):rs);
}
const compareId=(a,b)=>a===b?0:a<b?-1:1;
export function canonicalMasterRules(rows){return rows.map((rs,i)=>i===1?[...rs].sort((a,b)=>compareId(a[1],b[1])||a[3]-b[3]):i===2?[...rs].sort((a,b)=>compareId(a[1],b[1])||compareId(a[2],b[2])||a[3]-b[3]):rs);}
export function masterRuleCounts(rows){return [0,1,2,3,4].map(i=>rows.reduce((s,r)=>s+(r.rules?.[i]?.length??0),0));}
export const masterRuleBackupCondition="EXISTS(SELECT 1 FROM np_state_chunks marker WHERE marker.store_id=? AND marker.position=0 AND substr(marker.payload,1,19) IN ('NP-POS-SECTIONS-VE'||char(10),'NP-POS-SECTIONS-VF'||char(10),'NP-POS-SECTIONS-VG'||char(10),'NP-POS-SECTIONS-VH'||char(10),'NP-POS-SECTIONS-VI'||char(10),'NP-POS-SECTIONS-VJ'||char(10)))";
export function deleteMasterRules(db,storeId,ids,condition,args){
 const out=[];for(let i=0;i<ids.length;i+=200){const batch=JSON.stringify(ids.slice(i,i+200));
  for(const table of [group,bundle,commission])out.push(prepared(db,`DELETE FROM ${table.name} WHERE store_id=? AND (section,record_id) IN(SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]') FROM json_each(?)) AND ${condition}`,storeId,batch,...args));
 }return out;
}
export function writeMasterRules(db,storeId,changes,condition,args){
 const out=[];for(const [i,t] of masterRuleTables.entries()){
  const rows=changes.flatMap(r=>r.rules?.[i]??[]);for(let j=0;j<rows.length;j+=250){const batch=JSON.stringify(rows.slice(j,j+250));valid(new TextEncoder().encode(batch).length<180000);
   out.push(prepared(db,`INSERT INTO ${t.name}(store_id,${t.columns.join(',')}) SELECT ?,${t.columns.map((_,n)=>`json_extract(value,'$[${n}]')`).join(',')} FROM json_each(?) WHERE ${condition}`,storeId,batch,...args));
  }
 }return out;
}
