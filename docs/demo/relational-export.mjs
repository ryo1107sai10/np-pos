// Write an exact revision-fenced NDJSON stream. No complete compatibility
// snapshot is constructed at the server. Count/final-marker checks make a
// cancelled or interrupted archive distinguishable from a complete one.
const natural=x=>Number.isSafeInteger(x)&&x>=0;
const valid=(ok)=>{if(!ok)throw new Error('分割書き出しの保存内容が一致しません。最初から実行してください。');};
export async function writeRelationalExport(manifest,readPage,write,{ensure=()=>{},progress=()=>{}}={}){
 valid(manifest?.format==='np-pos-relational-export-v1'&&typeof manifest.storeId==='string'&&natural(manifest.revision)&&manifest.revision>0&&Array.isArray(manifest.tables)&&manifest.tables.length<=100);
 const names=new Set(),counts={};let total=0,completed=0;
 for(const t of manifest.tables){valid(/^np_[a-z0-9_]+$/.test(t.table)&&!names.has(t.table)&&natural(t.count)&&Array.isArray(t.columns)&&t.columns[0]==='store_id'&&t.columns.every(k=>typeof k==='string'&&/^[a-z_]+$/.test(k)));names.add(t.table);total+=t.count;valid(natural(total));}
 const append=async value=>{ensure();await write(JSON.stringify(value)+'\n');};
 await append({type:'manifest',...manifest});
 for(const spec of manifest.tables){
  let after=null,count=0;
  while(count<spec.count){
   ensure();const page=await readPage({table:spec.table,revision:manifest.revision,after,limit:500});ensure();
   valid(page?.revision===manifest.revision&&page.table===spec.table&&page.total===spec.count&&Array.isArray(page.rows)&&page.rows.length>0&&page.rows.length<=500&&count+page.rows.length<=spec.count);
   const rows=page.rows.map(values=>{valid(Array.isArray(values)&&values.length===spec.columns.length&&values[0]===manifest.storeId);return JSON.stringify({type:'row',table:spec.table,values});}).join('\n')+'\n';
   await write(rows);count+=page.rows.length;completed+=page.rows.length;progress({completed,total,table:spec.table});
   valid(count===spec.count?page.nextAfter===null:typeof page.nextAfter==='string'&&/^[1-9][0-9]{0,18}$/.test(page.nextAfter)&&(after===null||BigInt(page.nextAfter)>BigInt(after)));
   after=page.nextAfter;
  }
  counts[spec.table]=count;
 }
 ensure();await append({type:'complete',revision:manifest.revision,rows:completed,counts});return {rows:completed,total};
}
export function demoExportText(state){
 const fields=Object.entries(state),manifest={type:'manifest',format:'np-pos-demo-export-v1',demo:true,sections:fields.map(([key,value])=>({key,count:Array.isArray(value)?value.length:1}))};
 const rows=fields.flatMap(([key,value])=>(Array.isArray(value)?value:[value]).map((value,ordinal)=>({type:'row',section:key,ordinal,value})));
 return [manifest,...rows,{type:'complete',demo:true,rows:rows.length}].map(row=>JSON.stringify(row)).join('\n')+'\n';
}
