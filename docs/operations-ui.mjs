import {auditActionLabel,auditQueryLimit} from './audit-filters.mjs';
import {cashDisclosure} from './cash-workspace.mjs';
import { getPersonalSalesDiscountMode, maxPersonalSalesAdjustment, personalSalesDiscountModes } from './personal-sales.mjs';
import { castDutyModes } from './cast-duty.mjs';

const timestamp = new Intl.DateTimeFormat('ja-JP', {
  timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
});
const japaneseNumber = new Intl.NumberFormat('ja-JP', { maximumFractionDigits: 6 });
const moneyFields = new Set(['amount', 'total', 'subtotal', 'discount', 'price', 'value', 'cost', 'unitCost', 'expectedCash', 'actualCash', 'discrepancy',
  'received', 'change', 'cardFee', 'grossAmount', 'net', 'manualAdvance', 'hourlyRate', 'pointRate', 'personalSales', 'adjustmentAmount']);
const omittedAuditFields = new Set(['receivable','receivables','receivableSales','recoveries','recoveryRows','creditLimit','creditEnabled','creditOverride']);
const hiddenAuditText = /売掛|与信|receivable|credit(?:Limit|Enabled|Override)/i;
const roles = { admin: '店舗管理者', manager: 'マネージャー', staff: 'スタッフ', cast:'キャスト' };

const valueLabels = {
  soldOut:'本日売切', productImage:'商品写真',
  personalSales:'個人売上', adjustmentAmount:'調整額', adjustmentId:'調整記録ID',
  personalSalesMode:'値引きの個人売上への反映', ...personalSalesDiscountModes,
  calculationSettings:'会計の計算設定',rule:'適用版',effectiveFrom:'適用開始営業日',calculationVersions:'計算設定履歴',menuPriceVersion:'料金の適用版',menuPriceVersions:'料金履歴',menuPriceBasis:'注文時の基準料金版',menuPrices:'メニュー料金',castRateVersion:'個人歩合の適用版',castRateVersions:'個人歩合履歴',castRateVersionIds:'注文時の個人歩合版',castRates:'キャスト個人歩合',commissionOverride:'個人歩合設定',serviceRateBps:'サービス料率', serviceRounding:'サービス料の端数',
  taxRounding:'消費税の端数', serviceBase:'サービス料の計算基準', priceMode:'メニュー価格',
  allowOrderServiceExclusion:'注文明細ごとのサービス料除外', serviceExcluded:'サービス料対象外',
  serviceExclusionReason:'サービス料の除外理由',
  allowOrderTaxOverride:'注文明細ごとの税率変更', taxRate:'適用した消費税率', originalTaxRate:'注文時のメニュー税率',
  taxOverrideReason:'税率の変更理由',
  allowOrderLineDiscount:'注文明細ごとの値引き',lineDiscount:'明細値引き',lineDiscountReason:'明細値引きの理由',
  percent:'割合',lineDiscountRateBps:'値引き率',
  beforeDiscount:'値引き前',afterDiscount:'値引き後',exclusive:'税抜価格',inclusive:'税込価格',
  floor:'切り捨て',round:'四捨五入',ceil:'切り上げ',
  amount: '金額', total: '合計', subtotal: '小計', discount: '値引き額', status: '状態', payments: '支払い',
  deposits: '前受金', quantity: '数量', name: '名称', price: '単価', managerDiscountRateBps: '値引き上限',
  castDutyMode:'注文の担当キャストの候補',
  discountRequest: '値引き申請', discountDetails: '適用した値引き', commission: '歩合', stockMovements: '在庫の増減',
  menu: 'メニュー・プラン', cast: 'キャスト', stock: '在庫品目', tables: '卓', areas: 'エリア', tableIds: '使用卓',
  changedFields: '変更項目', customerId: '顧客ID', customerName: '顧客名',
  bottle:'キープボトル',bottleAction:'ボトルの操作',expiresAt:'期限',unit:'単位',
  kind: '種類', category: '理由区分', destination: '相手先・移動先',
  stocktake: '棚卸', purchase: '仕入れ・入庫', loss: '廃棄・破損（ロス）', usage: '店舗消費', adjust: '数量調整', unitCost: '仕入単価',
  cashPayment:'レジ現金支払', stockPurchaseId:'入庫記録ID', voidedAt:'取消時刻',
  expectedCash: 'レジ理論残高', actualCash: 'レジ実残高', discrepancy: 'レジ差額',
  cashTender: '現金のお預かりとお釣り', received: '現金お預かり', change: 'お釣り', cashDenominations: '金種別の枚数',
  issueNumber: '発行回数', width: '用紙幅（mm）', storeName: '印字する店名', address: '住所', phone: '電話番号',
  registrationNumber: '登録番号', showItems: '明細を印字', autoReceipt: '会計時のレシート自動印刷',
  enabled: '有効', menuId: '延長プラン', rateBps: '加算率', cardFee: '決済加算', grossAmount: '受取額',
  brandName: '決済ブランド', cardFeeRateBps: '決済加算率', feeWaived: '加算を免除', waivedFeeRate: '免除した加算率',
  paused: '今回の停止', source: '操作', manual: '通知から停止', checkout: '通知から会計へ',
  method:'決済方法', reason:'理由', points:'ポイント', cost:'原価', value:'評価額', actor:'記録者',label:'表示名',role:'役職',
  id:'記録ID',date:'営業日',at:'記録時刻',deposit:'入金',withdrawal:'出金',expense:'経費',supplies:'消耗品',
  request: '承認申請', approved: '承認', rejected: '却下', pending: '承認待ち', paid: '会計済み',
  cancelled: '取消済み', departed: '退店済み', open: '利用中', cash: '現金', card: 'カード', qr: 'QR決済', bank: '振込',
  hourlyRate: '時給', effectiveDate: '適用開始日', net: '支給額', work: '勤務', allowances: '手当', deductions: '控除', manualAdvance: '手入力の日払い済み額',
  pointRate: 'ポイント換金単価', commissionRounding: '歩合の端数処理', commissionUnit: '歩合の丸め単位', dailyPayLimitBps: '日払い上限率',
  draft: '下書き', final: '確定', requested: '申請中', castName: 'キャスト名', month: '給与対象月',
  reviewReason: '審査理由', paidDate: '支給営業日', cashMovementId: '入出金記録ID', floor: '切り捨て', nearest: '四捨五入',
  note: '伝票メモ', endsAt: '終了時刻', extensionCount:'延長回数', extensionPlan:'延長プラン',
  startsAt:'開始時刻', arrivedAt:'来店時刻', providedAt:'提供時刻', cancelledAt:'取消時刻', lines:'注文明細', castNames:'歩合対象者',
  guests:'滞在人数', admittedGuests:'来店人数の合計', guestChangeMode:'変更方法', correct:'人数の訂正', join:'途中合流', leave:'一部退店',
  castRotation:'付け回し', assignment:'付け回し', ticketNumber:'伝票番号', queuedAt:'待機時刻', startedAt:'接客開始時刻', endedAt:'接客終了時刻', endReason:'終了区分', waitingOrder:'待機順',
  attendanceTimeUnit:'設定の時間単位（分）',timeUnitMinutes:'記録時の時間単位（分）',clockInAt:'出勤時刻',clockOutAt:'退勤時刻',
  breakMinutes:'休憩（分）',minutes:'勤務分数',rows:'対象の勤怠',record:'勤怠記録',
};

function inputLabel(label, control) {
  return `<label class="field"><span>${label}</span>${control}</label>`;
}

export function operationReason({ title = '理由', required = true } = {}) {
  return inputLabel(title, `<textarea name="reason" rows="2" maxlength="120"${required ? ' required' : ''} placeholder="具体的な理由を入力"></textarea>`);
}

export function renderDiscountForm({ticket, subtotal, limit, role, reasonCodes, priceMode, defaultPersonalMode}, {escape, yen}) {
  const existing = ticket.discountRequest;
  const mode = existing?.mode ?? 'amount';
  const personalSales = existing?.personalSalesMode ?? getPersonalSalesDiscountMode(ticket,defaultPersonalMode);
  const subtotalLabel = priceMode === 'serviceInclusive' ? '小計' : priceMode === 'inclusive' ? '税込小計' : '税抜小計';
  return `<p class="form-copy">${subtotalLabel} ${yen(subtotal)} · 適用中の値引き ${yen(ticket.discount)}</p>
    ${existing ? `<p class="ops-highlight" role="status">${yen(existing.amount)}の承認待ちです。新しい申請で差し替えられます。</p>` : ''}
    <div class="form-grid">
      ${inputLabel('指定方法', `<select name="discountMode"><option value="amount"${mode === 'amount' ? ' selected' : ''}>金額（円）</option><option value="percent"${mode === 'percent' ? ' selected' : ''}>率（%）</option></select>`)}
      ${inputLabel(mode === 'percent' ? '値引き率（%）' : '値引き額（円）', `<input name="discountValue" type="number" min="0" max="${mode === 'percent' ? 100 : subtotal}" step="${mode === 'percent' ? '0.01' : '1'}" value="${existing?.value ?? ticket.discount}" inputmode="decimal" required>`)}
    </div>
    ${inputLabel('値引きの個人売上への反映', `<select name="personalSalesMode">${Object.entries(personalSalesDiscountModes).map(([key,text]) =>
      `<option value="${key}"${personalSales === key ? ' selected' : ''}>${text}</option>`).join('')}</select>`)}
    ${inputLabel('理由区分', `<select name="reasonCode" required><option value="">選択してください</option>${Object.entries(reasonCodes).map(([key,value]) => `<option value="${escape(key)}"${existing?.reasonCode === key ? ' selected' : ''}>${escape(value)}</option>`).join('')}</select>`)}
    ${inputLabel('理由の詳細', `<textarea name="reason" rows="2" maxlength="120" required placeholder="例　クーポンを受領したため">${escape(existing?.reason ?? '')}</textarea>`)}
    <p class="field-help" id="discount-preview" aria-live="polite">${role === 'manager' ? `小計の${limit / 100}%を超える場合は管理者の承認が必要です。` : `値引きは${subtotalLabel}に適用します。`}</p>`;
}

export function renderPersonalSalesAdjustment(ticket, people, commission, { escape, yen, selectedCast }) {
  const byCast = new Map(commission.map(({ castId, sales }) => [castId, sales]));
  const options = people.map(({ id, name }) => `<option value="${escape(id)}"${id===selectedCast?' selected':''}>${escape(name)} · ${yen(byCast.get(id) ?? 0)}</option>`).join('');
  const rows = (ticket.personalSalesAdjustments ?? []).slice().reverse().map((row) =>
    `<li><span><strong>${escape(row.castName)}</strong><br><small>${escape(row.reason)} · ${escape(row.actor.label)} · ${timestamp.format(row.at)}</small></span>
      <strong class="money">${row.amount > 0 ? '+' : '−'}${yen(Math.abs(row.amount))}</strong></li>`).join('');
  return `<p class="form-copy">キャスト別の個人売上だけを調整します。歩合・ポイントは注文に基づいて計算します。</p>
    ${people.length ? `${inputLabel('キャストと現在の個人売上', `<select name="personalSalesCast" required><option value="">選択してください</option>${options}</select>`)}
      <div class="form-grid">${inputLabel('増減', '<select name="personalSalesDirection"><option value="add">加算</option><option value="subtract">減算</option></select>')}
      ${inputLabel('金額（円）', `<input type="number" name="personalSalesAmount" min="1" max="${maxPersonalSalesAdjustment}" step="1" inputmode="numeric" required>`)}</div>
      ${operationReason({ title:'個人売上を調整する理由' })}` : '<p class="field-help">対象にできるキャストがいません。</p>'}
    ${rows ? `<section><h3>この伝票の調整履歴</h3><ul class="deposit-list">${rows}</ul></section>` : ''}`;
}

function visibleAuditFields(value) {
  return Object.entries(value).filter(([field]) => !omittedAuditFields.has(field)&&!hiddenAuditText.test(field));
}

function readableValue(value, key) {
  if (value == null) return value;
  if (key === 'castDutyMode') return castDutyModes[value] ?? value;
  if (key === 'role') return roles[value] ?? value;
  if (['at','startsAt','endsAt','arrivedAt','providedAt','cancelledAt','voidedAt','clockInAt','clockOutAt'].includes(key) && Number.isFinite(new Date(value).getTime())) return timestamp.format(value);
  if (['managerDiscountRateBps','rateBps','dailyPayLimitBps','serviceRateBps','cardFeeRateBps','waivedFeeRate',
    'taxRate','originalTaxRate','lineDiscountRateBps'].includes(key)) return `${value / 100}%`;
  if (typeof value === 'number' && moneyFields.has(key)) return `¥${japaneseNumber.format(value)}`;
  if (typeof value === 'string') return hiddenAuditText.test(value)?'—':valueLabels[value] ?? value;
  if (Array.isArray(value)) return value.filter((entry) => entry?.method !== 'receivable'
    && (key !== 'changedFields' || !omittedAuditFields.has(entry)&&!hiddenAuditText.test(String(entry)))).map((entry) => readableValue(entry));
  if (typeof value === 'object') return Object.fromEntries(visibleAuditFields(value).map(([field, entry]) =>
    [valueLabels[field] ?? field, readableValue(entry, field)]));
  return value;
}

function displayValue(value, key) {
  const readable = readableValue(value, key);
  if (readable == null) return '—';
  return typeof readable === 'object' ? JSON.stringify(readable, null, 2) : String(readable);
}

function auditTarget(target) {
  const label=!target||typeof target==='string'?target??'':target.label??target.name??(target.ticketNumber?`伝票 No. ${target.ticketNumber}`:target.id??'');
  return hiddenAuditText.test(label)?'':label;
}

function auditValues(title, value, escape) {
  if (value == null || typeof value !== 'object' || Array.isArray(value)) return `<div><h4>${title}</h4><pre>${escape(displayValue(value))}</pre></div>`;
  return `<div><h4>${title}</h4><dl>${visibleAuditFields(value).map(([key, entry]) => `<div><dt>${escape(valueLabels[key] ?? key)}</dt><dd><pre>${escape(displayValue(entry,key))}</pre></dd></div>`).join('')}</dl></div>`;
}

function auditComparison(entry,{escape,icon}) {
  const {before,after}=entry;
  const blocks=(oldValues,newValues,compact=false)=>
    `<div class="ops-audit-compare${compact?' np-audit-changes':''}">${auditValues('変更前',oldValues,escape)}${auditValues('変更後',newValues,escape)}</div>`;
  if(![before,after].every(value=>value&&typeof value==='object'&&!Array.isArray(value)))return blocks(before,after);
  const keys=new Set([...visibleAuditFields(before),...visibleAuditFields(after)].map(([key])=>key));
  const changes=[...keys].filter(key=>displayValue(before[key],key)!==displayValue(after[key],key));
  if(!changes.length||changes.length===keys.size)return blocks(before,after);
  const project=value=>Object.fromEntries(changes.map(key=>[key,value[key]??null]));
  return blocks(project(before),project(after),true)
    +`<details class="np-audit-full"><summary>変更前後の全項目${icon('chevron-down',15)}</summary>${blocks(before,after)}</details>`;
}

function auditMetadata(entry) {
  const at = new Date(entry.at);
  const label=auditActionLabel(entry);
  const reason = entry.action==='settle'&&entry.after?.receivable?.creditOverride?'会計を確定':entry.reason;
  return {date:Number.isFinite(at.getTime())?timestamp.format(at):'—',iso:Number.isFinite(at.getTime())?at.toISOString():'',
    action:hiddenAuditText.test(label)?'操作':label,target:auditTarget(entry.target),
    actor:entry.actor?.label??entry.actor?.id??'—',role:roles[entry.actor?.role]??'',
    reason:reason&&!hiddenAuditText.test(reason)?reason:''};
}

export function visibleAuditEntries(entries) {
  return entries.filter(entry=>entry&&entry.action!=='recoverReceivable'&&entry.target?.kind!=='receivable'
    && !(entry.action==='saveCustomer'&&Array.isArray(entry.after?.changedFields)&&entry.after.changedFields.length
      && entry.after.changedFields.every(field=>omittedAuditFields.has(field)||hiddenAuditText.test(String(field)))));
}

export const auditCsvHeaders = ['操作日時（日本時間）','対象の営業日','担当者','役職','操作の種類','対象','理由','変更前','変更後'];

export function auditCsvRows(entries) {
  return visibleAuditEntries(entries).map(entry=>{
    const {date,actor,role,action,target,reason}=auditMetadata(entry);
    return [date,entry.businessDate,actor,role,action,target,reason,displayValue(entry.before),displayValue(entry.after)];
  });
}

function auditSearch({filters,today},{escape,button}) {
  if (!filters) return '';
  return `<div class="np-audit-filters">
    <label class="field"><span>操作日（日本時間）</span><input type="date" name="auditDate" value="${escape(filters.date??'')}" max="${escape(today)}"></label>
    <label class="field"><span>担当者</span><input type="search" name="auditActor" maxlength="${auditQueryLimit}" value="${escape(filters.actorQuery??'')}" placeholder="名前・ID"></label>
    <label class="field"><span>操作の種類</span><input type="search" name="auditAction" maxlength="${auditQueryLimit}" value="${escape(filters.actionQuery??'')}" placeholder="会計取消など"></label>
    <div class="np-cash-actions"><button type="submit" class="btn btn-primary">絞り込む</button>
    ${filters.date!==today||filters.actorQuery||filters.actionQuery?button('今日の操作へ戻る','audit-today',{tone:'quiet'}):''}</div>
  </div>`;
}

export function renderAuditLog(view,{escape,icon,button=()=>'',securityTools=''}) {
  const {entries,loading,more,failed,integrity,filters,today,exporting,exportProgress,openOptions,openRows,canExport}=view;
  const visible = visibleAuditEntries(entries);
  const rows = visible.map((entry,index) => {
    const {date,iso,action,target,actor,role,reason}=auditMetadata(entry);
    const key=String(entry.id??index);
    const expanded=openRows?.has(key)||!openRows&&visible.length===1;
    return `<li><details class="ops-audit-row" data-audit-entry="${escape(key)}"${expanded?' open':''}><summary>
      <span class="ops-audit-header"><strong>${escape(action)}</strong>${target?`<span>${escape(target)}</span>`:''}</span>
      <span class="ops-audit-meta"><time datetime="${escape(iso)}">${escape(date)}</time><span>${escape(actor)}</span>
        ${role?`<span>${escape(role)}</span>`:''}</span>${icon('chevron-down',16)}
    </summary><div class="ops-audit-detail">
      ${entry.businessDate?`<p class="ops-audit-reason"><strong>対象の営業日</strong> ${escape(entry.businessDate)}</p>`:''}
      <p class="ops-audit-reason"><strong>理由</strong> ${escape(reason||'—')}</p>
      ${auditComparison(entry,{escape,icon})}
    </div></details></li>`;
  }).join('');
  const integrityLabels = {verified:'取得した記録を別の保管先の署名と照合しました。',pending:'新しい記録は署名の保存待ちです。',
    mismatch:'監査ログと別の保管先の署名が一致しません。欠落・変更をご確認ください。',unavailable:'監査ログの署名を照合できません。'};
  const message=integrityLabels[integrity?.status];
  const status=message?`<p role="${integrity.status==='mismatch'?'alert':'status'}" class="${integrity.status==='mismatch'?'ops-highlight':'form-copy'}">${message}
    ${Number.isSafeInteger(integrity.through)&&integrity.through>0?`（${integrity.through}番まで保存済み）`:''}</p>`:'';
  const tools=(canExport?button('監査ログCSVを出力','audit-export',{tone:'secondary',glyph:'download',disabled:loading||exporting||!visible.length}):'')+securityTools;
  const heading=!filters?'操作履歴':filters.date===today?'今日の操作':`${escape(filters.date)} の操作`;
  const options=cashDisclosure('audit-tools','その他',tools||message&&integrity.status!=='mismatch'
    ?`<div class="np-cash-actions">${tools}</div>${exportProgress?`<p class="form-hint" role="status">${escape(exportProgress)}</p>`:''}${integrity?.status!=='mismatch'?status:''}`
    :'',{icon,openOptions});
  return `<div class="ops-audit">
    ${integrity?.status==='mismatch'?status:''}
    <section class="np-audit-results" aria-label="${heading}"><header><h3>${heading}</h3><span>${visible.length}件${more?'を表示中':''}</span></header>
      ${auditSearch(view,{escape,button})}
      ${options}
      ${failed?`<p role="alert" class="notice">${escape(failed)}</p>`:''}
      ${rows?`<ul class="np-audit-rows">${rows}</ul>`:loading||failed?'':'<p class="np-cash-empty" role="status">該当する監査記録はありません。</p>'}
      ${loading?'<p class="form-hint" role="status">監査ログを取得しています…</p>':''}
      ${more||failed?`<button type="button" class="btn btn-secondary" data-action="audit-more"${loading?' disabled':''}>${failed?'取得を再試行':'さらに表示'}</button>`:''}
    </section>
  </div>`;
}
