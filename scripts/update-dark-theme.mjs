// Derive color-only overrides from the existing light UI. Keep responsive layout
// and all print styles in their original stylesheets.
import {readFile,writeFile} from 'node:fs/promises';
const docs=new URL('../docs/',import.meta.url);
const palette={
  neutral:{surface:'#1c2638',border:'#465772',ink:'#c7d4e8'},
  violet:{surface:'#29243d',border:'#5f5189',ink:'#d5c9ff'},
  blue:{surface:'#1e304a',border:'#405e87',ink:'#b5d4ff'},
  green:{surface:'#18372f',border:'#3a6e60',ink:'#a0e5cb'},
  gold:{surface:'#3a2e20',border:'#795d3d',ink:'#ffd69d'},
  rose:{surface:'#402738',border:'#86506a',ink:'#ffc1d3'},
};
function hsl(r,g,b){
  r/=255;g/=255;b/=255;
  const max=Math.max(r,g,b),min=Math.min(r,g,b),l=(max+min)/2,d=max-min;
  if(!d)return [0,0,l];
  let h=max===r?((g-b)/d+6)%6:max===g?(b-r)/d+2:(r-g)/d+4;
  return [h*60,d/(1-Math.abs(2*l-1)),l];
}
function recolor(value,kind){
  const raw=value.toLowerCase()==='white'?'fff':value.toLowerCase()==='black'?'000':value.slice(1);
  const hex=raw.length===3||raw.length===4?[...raw].map(ch=>ch+ch).join(''):raw;
  const rgb=[0,2,4].map(i=>parseInt(hex.slice(i,i+2),16));
  const alpha=hex.length===8?hex.slice(6):'ff',a=parseInt(alpha,16)/255;
  const [h,s,l]=hsl(...rgb);
  const family=s<.16?'neutral':h<16||h>325?'rose':h<63?'gold':h<175?'green':h<246?'blue':'violet';
  const p=palette[family],suffix=alpha==='ff'?'':alpha;
  if(kind==='shadow'){
    if(l>.82)return '#b6caf5'+(a>.32?'18':alpha==='ff'?'18':alpha);
    return '#060c18'+(a>.42?'70':alpha==='ff'?'38':alpha);
  }
  if(kind==='ink'){
    if(l>=.66)return '#'+hex;
    if(l<=.22)return '#eef3ff'+suffix;
    return p.ink+suffix;
  }
  if(kind==='border'){
    if(l>.68)return p.border+suffix;
    if(l<.2)return '#455570'+suffix;
    // Midtone borders distinguish selected cards and important states.
    return l<.39&&s<.28?'#50617c'+suffix:'#'+hex;
  }
  // Preserve vibrant controls/graphs and existing dark surface colors.
  // Low alpha highlights in the original dark stylesheet remain highlights.
  if(a<.18||l<=.66)return '#'+hex;
  return (family==='neutral'&&l>.96?'#202b40':p.surface)+suffix;
}
const colors=/(#[0-9a-f]{8}\b|#[0-9a-f]{6}\b|#[0-9a-f]{4}\b|#[0-9a-f]{3}\b|\bwhite\b|\bblack\b)/gi;
function transformValue(value,kind){return value.replace(colors,match=>recolor(match,kind));}
function splitTop(str,separator){
  let depth=0,quote='',escaped=false,start=0,parts=[];
  for(let i=0;i<str.length;i++){
    const c=str[i];
    if(quote){if(escaped)escaped=false;else if(c==='\\')escaped=true;else if(c===quote)quote='';continue;}
    if(c==='"'||c==="'"){quote=c;continue;}
    if(c==='('||c==='[')depth++;
    else if(c===')'||c===']')depth--;
    else if(c===separator&&depth===0){parts.push(str.slice(start,i));start=i+1;}
  }
  parts.push(str.slice(start));return parts;
}
function declarations(block){
  const output=[];
  for(const raw of splitTop(block,';')){
    const colon=raw.indexOf(':');if(colon<0)continue;
    const property=raw.slice(0,colon).trim(),value=raw.slice(colon+1).trim();
    if(!value)continue;
    if(property.startsWith('--lr-')){
      const variables={'--lr-border':'var(--line)','--lr-divider':'var(--line-soft)','--lr-muted':'var(--muted)','--lr-iris':'var(--accent)','--lr-teal':'var(--green)','--lr-surface':'var(--panel)'};
      if(variables[property])output.push(property+': '+variables[property]);
    }else if(['color','fill','stroke','accent-color','caret-color','text-decoration-color'].includes(property))output.push(property+': '+transformValue(value,'ink'));
    else if(property==='box-shadow'||property==='text-shadow'||property==='filter')output.push(property+': '+transformValue(value,'shadow'));
    else if(property==='background'||property==='background-color'||property==='background-image')output.push(property+': '+transformValue(value,'surface'));
    else if(/^(border|outline)(-(top|bottom|left|right|block|inline)(-(start|end))?)?(-color)?$/.test(property)){
      // Do not emit shorthand sizes/styles; only map color components.
      const colorTokens=value.match(colors);
      if(property.endsWith('-color'))output.push(property+': '+transformValue(value,'border'));
      else if(colorTokens?.length===1)output.push(property+'-color: '+recolor(colorTokens[0],'border')+(value.includes('!important')?' !important':''));
      else if(/\btransparent\b/.test(value)||value==='none')output.push(property+'-color: transparent');
    }
  }
  return output.join('; ');
}
function selectorList(raw){
  return splitTop(raw,',').map(selector=>selector.trim()).filter(selector=>selector&&selector!==':root'
    && !selector.includes('.np-print-paper')&&!selector.includes('.np-print-test-scale')&&!selector.includes('.np-print-a4'))
    .map(selector=>selector.startsWith('html')?selector.replace(/^html/,'html[data-theme="dark"]')
      :':where(html[data-theme="dark"]) '+selector).join(', ');
}
function transformRules(source,indent='  '){
  let output='',i=0;
  while(i<source.length){
    while(i<source.length&&/\s/.test(source[i]))i++;
    if(i>=source.length)break;
    const start=i;
    let quote='',escape=false,paren=0;
    for(;i<source.length;i++){
      const c=source[i];
      if(quote){if(escape)escape=false;else if(c==='\\')escape=true;else if(c===quote)quote='';continue;}
      if(c==='"'||c==="'"){quote=c;continue;}
      if(c==='(')paren++;else if(c===')')paren--;
      else if(c==='{'&&paren===0)break;
    }
    if(i===source.length)break;
    const prelude=source.slice(start,i).trim(),bodyStart=++i;
    let level=1;quote='';escape=false;
    for(;i<source.length;i++){
      const c=source[i];
      if(quote){if(escape)escape=false;else if(c==='\\')escape=true;else if(c===quote)quote='';continue;}
      if(c==='"'||c==="'"){quote=c;continue;}
      if(c==='{')level++;else if(c==='}'&&--level===0)break;
    }
    const body=source.slice(bodyStart,i++);
    if(/^@(media|supports)\b/.test(prelude)&&!/^@media.*\bprint\b/.test(prelude)){
      const nested=transformRules(body,indent+'  ');
      if(nested)output+=indent+prelude+' {\n'+nested+indent+'}\n';
    }else if(!prelude.startsWith('@')){
      const selectors=selectorList(prelude),decl=declarations(body);
      if(selectors&&decl)output+=indent+selectors+' { '+decl+'; }\n';
    }
  }
  return output;
}
const index=await readFile(new URL('index.html',docs),'utf8');
const styles=[...index.matchAll(/<link rel="stylesheet" href="([^"]+)">/g)].map(match=>match[1])
  .filter(name=>!['theme.css','theme-generated.css','professional.css'].includes(name));
let output='/* Generated by scripts/update-dark-theme.mjs; color-only screen overrides. */\n@media screen {\n';
for(const name of styles){
  const source=(await readFile(new URL(name,docs),'utf8')).replace(/\/\*[\s\S]*?\*\//g,'');
  output+='  /* '+name+' */\n'+transformRules(source);
}
output+='}\n';
const file=new URL('theme-generated.css',docs);
if(process.argv.includes('--check')){
  if((await readFile(file,'utf8'))!==output)throw new Error('Dark-theme overrides are stale. Run node scripts/update-dark-theme.mjs.');
}else await writeFile(file,output);
