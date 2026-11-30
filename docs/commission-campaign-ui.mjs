import { operationBusinessDate } from './register-config.mjs';

export function renderCommissionCampaigns(state,{escape,button,yen},now=Date.now()) {
  const date=operationBusinessDate(state,now);
  const menuName=id=>state.menu.find(row=>row.id===id)?.name??id;
  const castName=id=>id===null?'すべてのキャスト':[...state.cast,...(state.archivedCast??[])].find(row=>row.id===id)?.name??id;
  const status=row=>row.cancelledAt!==undefined?'取消済み':row.startDate>date?'開始予定':row.endDate<date?'期間終了':'適用中';
  const rows=(state.commissionCampaigns??[]).slice().sort((a,b)=>b.startDate.localeCompare(a.startDate)||b.createdAt-a.createdAt);
  return `<p class="form-copy">注文を登録した営業日（営業日切替時刻に準拠）に適用される、商品の期間別歩合です。キャスト指定のキャンペーンを商品全体のキャンペーンより優先し、率・固定歩合・ポイントの3項目を置き換えます。確定済み給与と登録済み注文の歩合は変わりません。</p>
    <div class="ops-actions">${button('期間別歩合を登録','commission-campaign-add',{glyph:'plus',tone:'secondary'})}</div>
    ${rows.length?`<ul class="rotation-list">${rows.map(row=>`<li><span><strong>${escape(row.name)}</strong><small>${escape(menuName(row.menuId))} · ${escape(castName(row.castId))}</small><small>${row.startDate} 〜 ${row.endDate}（両日含む） · ${status(row)}</small><small>固定 ${yen(row.fixed)}／率 ${row.rate}%／${row.points}pt</small>${row.cancelReason?`<small>取消理由：${escape(row.cancelReason)}</small>`:''}</span>${row.cancelledAt===undefined?button('設定を取り消す','commission-campaign-cancel',{tone:'quiet',id:row.id}):''}</li>`).join('')}</ul>`:'<p class="field-help">期間別歩合の設定はまだありません。</p>'}`;
}

export function renderCommissionCampaignEditor(state,{escape,button},now=Date.now()) {
  const day=operationBusinessDate(state,now);
  return `<p class="form-copy">期間が重複する同一の商品・キャストの設定は登録できません。設定の変更は既存版を取り消して新しい版を登録します。</p>
    <label class="field"><span>施策名</span><input name="campaignName" maxlength="60" placeholder="例：12月ボトルキャンペーン" required></label>
    <label class="field"><span>対象商品</span><select name="campaignMenuId" required><option value="">選択してください</option>${state.menu.map(row=>`<option value="${escape(row.id)}">${escape(row.name)}</option>`).join('')}</select></label>
    <label class="field"><span>キャスト指定</span><select name="campaignCastId"><option value="">すべてのキャスト</option>${state.cast.map(row=>`<option value="${escape(row.id)}">${escape(row.name)}</option>`).join('')}</select></label>
    <div class="form-grid"><label class="field"><span>開始営業日</span><input name="campaignStart" type="date" required value="${day}"></label><label class="field"><span>終了営業日（含む）</span><input name="campaignEnd" type="date" required value="${day}"></label></div>
    <div class="form-grid"><label class="field"><span>固定歩合（円）</span><input name="campaignFixed" type="number" min="0" max="100000000" step="1" value="0" required></label><label class="field"><span>売上歩合率（%）</span><input name="campaignRate" type="number" min="0" max="100" step="0.01" value="0" required></label><label class="field"><span>ポイント</span><input name="campaignPoints" type="number" min="0" max="10000" step="0.001" value="0" required></label></div>
    <div class="ops-actions">${button('期間別歩合一覧へ戻る','commission-campaigns',{tone:'quiet'})}</div>`;
}

export function renderCommissionCampaignCancel(row,{escape}) {
  return `<p class="form-copy">${escape(row.name)}を取り消します。取消後の新規注文にはこの版を使用しません。すでに記録された注文・給与の歩合とこの設定の履歴は維持します。</p>
    <label class="field"><span>取消理由</span><input name="campaignReason" maxlength="120" required></label>`;
}
