import { getAvailableInitialSets } from './set-schedule.mjs';
import { getSeatPricing, freeTimeCutoff } from './seat-pricing.mjs';

function scheduleRow(rule, plans, { escape, yen }) {
  const { start = '', end = '', setId = '' } = rule;
  const unavailable = setId && !plans.some((plan) => plan.id === setId);
  const choices = plans.map((plan) => `<option value="${escape(plan.id)}"${plan.id === setId ? ' selected' : ''}>
    ${escape(plan.name)} · ${plan.freeTimeEnd?`終了 ${escape(plan.freeTimeEnd)}`:`${plan.duration}分`} · ${yen(plan.price)}/人</option>`).join('');
  return `<fieldset class="choices" data-initial-set-rule>
    <legend>時間帯</legend>
    <div class="form-grid">
      <label class="field"><span>開始</span><input type="time" name="initialSetStart" value="${escape(start)}" required></label>
      <label class="field"><span>終了</span><input type="time" name="initialSetEnd" value="${escape(end)}" required></label>
    </div>
    <label class="field"><span>初回セット</span><select name="initialSetId" required>
      <option value=""${setId ? '' : ' selected'}>選択してください</option>
      ${unavailable ? `<option value="${escape(setId)}" selected>利用できないセット（${escape(setId)}）</option>` : ''}${choices}
    </select></label>
    ${unavailable ? '<p class="field-help">使用できるセットに変更するか、この時間帯を削除してください。</p>' : ''}
    <button class="btn btn-secondary" type="button" data-initial-set-remove>この時間帯を削除</button>
  </fieldset>`;
}

export function renderInitialSetSchedule(state, api) {
  const plans = getAvailableInitialSets(state).map(plan=>({...plan,freeTimeEnd:freeTimeCutoff(state,plan.id)}));
  const rules = state.initialSetSchedule ?? [];
  const pricing=getSeatPricing(state);
  const areas=state.layoutAreas??[...new Set((state.tables??[]).map(row=>row.area))];
  const areaPlans=areas.map(area=>{
    const selected=pricing.areaRules.find(row=>row.area===area)?.setId;
    return `<label class="field"><span>${api.escape(area)}</span><input type="hidden" name="pricingArea" value="${api.escape(area)}"><select name="pricingAreaSet" aria-label="${api.escape(area)}の初回セット"><option value="">通常（選択可能）</option>${selected&&!plans.some(row=>row.id===selected)?`<option value="${api.escape(selected)}" selected>利用できないセット</option>`:''}${plans.map(plan=>`<option value="${api.escape(plan.id)}"${plan.id===selected?' selected':''}>${api.escape(plan.name)} · ${api.yen(plan.price)}/人</option>`).join('')}</select></label>`;
  }).join('');
  const freeTime=plans.map(plan=>{
    const cutoff=pricing.freeTimeRules.find(row=>row.setId===plan.id)?.end??'';
    return `<label class="field"><span>${api.escape(plan.name)}（${api.yen(plan.price)}/人）</span><input type="hidden" name="freeTimeSet" value="${api.escape(plan.id)}"><input type="time" name="freeTimeEnd" value="${api.escape(cutoff)}" aria-label="${api.escape(plan.name)}のフリータイム終了時刻"></label>`;
  }).join('');
  return `<section class="choices"><h3>エリア別の必須セット・VIP料金</h3><p class="form-copy">エリア専用料金の商品を初回セットとして指定できます。指定したエリアは来店登録時にこの料金を必ず適用します。時間帯の提案より優先し、異なる料金設定の卓は別伝票で組みます。卓移動や設定変更で来店時に確定した料金を再計算しません。</p>
    <div class="form-grid">${areaPlans||'<p class="field-help">卓エリアを登録してください。</p>'}</div></section>
    <section class="choices"><h3>フリータイム</h3><p class="form-copy">初回セットの商品ごとに固定価格の終了時刻（日本時間）を指定できます。空欄なら店舗設定の通常分数です。フリータイムは来店後に次に到来する時刻までで、指定時刻ちょうどの来店は翌日の終了になります。終了時刻以降は通常の延長・自動延長ルールが適用されます。</p><div class="form-grid">${freeTime||'<p class="field-help">初回セットを登録してください。</p>'}</div></section>
    <div data-initial-set-schedule>
    <p class="form-copy">来店時のセットを日本時間で提案します。来店登録画面で別のセットに変更できます。</p>
    <p class="field-help">日付をまたぐ場合は、22:00から翌03:00のように開始と終了を入力してください。</p>
    <p class="form-copy" data-initial-set-empty${rules.length ? ' hidden' : ''}>提案する時間帯が未設定です。</p>
    ${plans.length ? '' : '<p class="field-help">店舗設定で利用できる初回セットを登録してください。</p>'}
    <div data-initial-set-rules>${rules.map((rule) => scheduleRow(rule, plans, api)).join('')}</div>
    <div class="ops-actions"><button class="btn btn-secondary" type="button" data-initial-set-add${plans.length ? '' : ' disabled'}>時間帯を追加</button></div>
    <template data-initial-set-template>${scheduleRow({}, plans, api)}</template>
  </div>`;
}

export function handleInitialSetScheduleClick(event) {
  const button = event.target?.closest?.('[data-initial-set-add], [data-initial-set-remove]');
  if (!button) return false;
  const editor = button.closest('[data-initial-set-schedule]');
  const rules = editor.querySelector('[data-initial-set-rules]');
  if (button.hasAttribute('data-initial-set-add')) {
    const template = editor.querySelector('[data-initial-set-template]');
    rules.append(template.content.cloneNode(true));
    rules.lastElementChild.querySelector('input')?.focus();
  } else {
    const rule = button.closest('[data-initial-set-rule]');
    const neighbour = rule.nextElementSibling ?? rule.previousElementSibling;
    rule.remove();
    (neighbour?.querySelector('[data-initial-set-remove]') ?? editor.querySelector('[data-initial-set-add]')).focus();
  }
  editor.querySelector('[data-initial-set-empty]').hidden = rules.children.length > 0;
  return true;
}

export function readInitialSetSchedule(formData) {
  const starts = formData.getAll('initialSetStart');
  const ends = formData.getAll('initialSetEnd');
  const sets = formData.getAll('initialSetId');
  if (starts.length !== ends.length || starts.length !== sets.length) throw new Error('時間帯別セットの一覧を確認してください。');
  return starts.map((start, index) => ({ start, end: ends[index], setId: sets[index] }));
}

export function readSeatPricing(data){
  const areas=data.getAll('pricingArea'),sets=data.getAll('pricingAreaSet');
  const freeTimeSets=data.getAll('freeTimeSet'),ends=data.getAll('freeTimeEnd');
  if(areas.length!==sets.length||freeTimeSets.length!==ends.length)throw new Error('エリア別料金・フリータイムの一覧を開き直してください。');
  return {
    areaRules:areas.map((area,index)=>({area,setId:sets[index]})).filter(row=>row.setId),
    freeTimeRules:freeTimeSets.map((setId,index)=>({setId,end:ends[index]})).filter(row=>row.end),
  };
}
