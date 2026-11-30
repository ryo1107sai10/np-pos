import { createHash } from 'node:crypto';
import { mkdir,readdir,readFile,writeFile } from 'node:fs/promises';
import { resolve, relative, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const source=fileURLToPath(new URL('../docs/',import.meta.url));
// Only persistence identifiers change; portable layout and backup file formats stay compatible.
const isolatedKeys=Object.freeze({
  'np-pos.demo.v1':'np-pos-preview.demo.v1',
  'np-pos.order-drafts.demo.v1':'np-pos-preview.order-drafts.demo.v1',
  'np-pos.order-drafts.cloud.v1':'np-pos-preview.order-drafts.cloud.v1',
  'np-pos.order-drafts.vault.v1':'np-pos-preview.order-drafts.vault.v1',
  'np-pos.order-drafts.protected.v1':'np-pos-preview.order-drafts.protected.v1',
  'lumi-pos.demo.v1':'np-pos-preview.legacy-demo.v1',
  'np-pos.floor-view.v1':'np-pos-preview.floor-view.v1',
  'np-pos.cloud-workspace.v1':'np-pos-preview.cloud-workspace.v1',
  'np-pos.payroll-notice.v1:':'np-pos-preview.payroll-notice.v1:',
  'np-pos.staff-payroll-notice.v1:':'np-pos-preview.staff-payroll-notice.v1:',
  'np-pos.theme.v1':'np-pos-preview.theme.v1',
  'np-pos.device-lock.v1':'np-pos-preview.device-lock.v1',
  'np-pos.offline-workspace.v1':'np-pos-preview.offline-workspace.v1',
  'np-pos.pending-operations.v1':'np-pos-preview.pending-operations.v1',
  'np-pos.receipt-printer.v1:':'np-pos-preview.receipt-printer.v1:',
  'np-pos.guest-demo.v1':'np-pos-preview.guest-demo.v1',
  'np-pos.guest-request.':'np-pos-preview.guest-request.',
});
const assetPattern=/\.(?:html|mjs|css|svg|png|webmanifest)$/;
const publishPattern=/\.(?:html|mjs|css|svg|png|webmanifest|js|txt)$/;
const sha=(data,encoding='hex')=>createHash('sha256').update(data).digest(encoding);
export async function buildIsolatedDemo(outputDir,{sourceDir=source}={}){
  const output=resolve(outputDir),input=resolve(sourceDir),inside=relative(output,input);
  if(output===input||(!inside.startsWith(`..${sep}`)&&inside!=='..'))throw new Error('Choose a separate output directory (not the source or its parent).');
  await mkdir(output,{recursive:true});
  const names=(await readdir(input,{withFileTypes:true})).filter(entry=>entry.isFile()&&publishPattern.test(entry.name)&&entry.name!=='offline-assets.js').map(entry=>entry.name).sort();
  const replacements=new Set();
  for(const name of names){
    let data=await readFile(resolve(input,name));
    if(name==='cloud-config.mjs')data=Buffer.from('// Public sample only. No cloud service or authentication configuration.\nexport const cloudConfig = {firebase:null,apiBase:"",providers:[]};\n');
    else if(name.endsWith('.mjs')){
      let text=data.toString('utf8');
      for(const [live,demo] of Object.entries(isolatedKeys))if(text.includes(live)){replacements.add(live);text=text.replaceAll(live,demo);}
      if(name==='app.mjs')text=text.replaceAll('銀座店 デモ店舗','銀座店 公開デモ店舗');
      data=Buffer.from(text);
    }
    await writeFile(resolve(output,name),data);
  }
  for(const key of Object.keys(isolatedKeys))if(!replacements.has(key))throw new Error(`Review the demo storage isolation: expected identifier missing ${key}`);
  const assets=await Promise.all(names.filter(name=>assetPattern.test(name)).map(async name=>[name,`sha256-${sha(await readFile(resolve(output,name)),'base64')}`]));
  const worker=await readFile(resolve(output,'offline-worker.js'));
  const revision=createHash('sha256').update(JSON.stringify(assets)).update(worker).digest('hex').slice(0,20);
  await writeFile(resolve(output,'offline-assets.js'),`// Isolated public demo assets.\nself.npPosStatic = {\n  revision: '${revision}',\n  assets: [\n${assets.map(asset=>'    '+JSON.stringify(asset)).join(',\n')}\n  ],\n};\n`);
  return {output,revision,assets:assets.length};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  if(!process.argv[2])throw new Error('Usage: node scripts/build-isolated-demo.mjs <output-directory>');
  console.log(await buildIsolatedDemo(process.argv[2]));
}
