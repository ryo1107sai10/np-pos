const key='np-pos-preview.theme.v1';
const modes=['system','light','dark'];
const prefersDark=globalThis.matchMedia?.('(prefers-color-scheme: dark)');
const readTheme=()=>{
  try{return localStorage.getItem(key);}catch{return null;}
};
let preference=modes.includes(readTheme())?readTheme():'system';
const modeLabels={system:'端末設定',light:'ライト',dark:'ダーク'};
let themeChangeSerial=0;

function applyTheme(){
  const dark=preference==='dark'||preference==='system'&&prefersDark?.matches;
  if(!globalThis.document)return;
  const root=document.documentElement,next=dark?'dark':'light';
  if(root.dataset.theme!==next){
    // Change ink and surface together. Existing button background transitions
    // must not briefly pair dark text with dark surfaces or vice versa.
    const serial=++themeChangeSerial;
    root.dataset.themeChanging='true';
    root.dataset.theme=next;
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      if(serial===themeChangeSerial)delete root.dataset.themeChanging;
    }));
  }
  root.dataset.themePreference=preference;
  const meta=document.querySelector('meta[name="theme-color"]');
  if(meta)meta.content=dark?'#101827':'#f2f4fb';
  for(const input of document.querySelectorAll('input[name="np-theme"]'))input.checked=input.value===preference;
}
export function getThemePreference(){return preference;}
export function setThemePreference(mode){
  if(!modes.includes(mode))return;
  preference=mode;
  try{localStorage.setItem(key,mode);}catch{/* Continue without device storage. */}
  applyTheme();
}
export function renderThemeSelector(){
  return `<fieldset class="np-theme-switch">
    <legend>画面表示 <span>この端末のみ</span></legend>
    <div class="np-theme-options">${modes.map(mode=>`<label><input type="radio" name="np-theme" value="${mode}"${mode===preference?' checked':''}><span>${modeLabels[mode]}</span></label>`).join('')}</div>
  </fieldset>`;
}
if(globalThis.document){
  applyTheme();
  prefersDark?.addEventListener('change',()=>{if(preference==='system')applyTheme();});
  document.addEventListener('change',event=>{
    if(event.target.matches?.('input[name="np-theme"]')&&event.target.checked)setThemePreference(event.target.value);
  });
  globalThis.addEventListener('storage',event=>{
    if(event.key===key){preference=modes.includes(event.newValue)?event.newValue:'system';applyTheme();}
  });
}
