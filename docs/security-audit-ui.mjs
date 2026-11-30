const descriptions={
  'create-store':'店舗作成','accept-invitation':'招待の受け入れ','invite-store-member':'店舗招待',
  'change-store-member':'店舗権限変更・解除','restore-group-store-access':'店舗アクセス再付与',
  'revoke-store-invitation':'店舗招待取消','revoke-payroll-membership':'給与連携アカウント権限変更',
  'create-group':'グループ作成','rename-group':'グループ名変更','change-group-store':'グループ所属店舗変更',
  'accept-group-invitation':'グループ招待受入','invite-group-member':'グループ招待','change-group-member':'グループ権限変更・解除',
  'revoke-group-invitation':'グループ招待取消',
};
const targets={np_members:'店舗メンバー',np_invites:'店舗招待',np_store_access_blocks:'店舗アクセス停止',np_member_role_profiles:'独自役職',
  np_invite_role_profiles:'招待の独自役職',np_group_members:'グループメンバー',np_group_invites:'グループ招待',np_group_stores:'所属店舗',np_groups:'グループ'};
const fields={uid:'ユーザーID',email:'メール',role:'権限',id:'ID',profile_id:'独自役職ID',invite_id:'招待ID',store_id:'店舗ID',group_id:'グループID',created_at:'作成時刻',name:'名称',owner_uid:'所有者ID'};
const roles={admin:'店舗管理者',manager:'マネージャー',staff:'スタッフ',cast:'キャスト',trainee:'研修'};
const fmt=new Intl.DateTimeFormat('ja-JP',{dateStyle:'short',timeStyle:'medium',timeZone:'Asia/Tokyo'});
export function renderSecurityAudit(model,{escape,button}) {
  const values=record=>record===null ? '<span>なし</span>' : `<dl>${Object.entries(record).map(([key,value])=>`<dt>${escape(fields[key]??key)}</dt><dd>${escape(key==='role'?(roles[value]??value):key==='created_at'&&Number.isFinite(value)?fmt.format(value):String(value??'なし'))}</dd>`).join('')}</dl>`;
  return `<p class="form-copy">権限変更・招待・所属変更の時刻、操作者、変更前後を表示します。取引監査とは別の記録です。導入前の操作は遡って表示されません。</p>
    ${model.integrity?`<p class="notice" role="status">${escape({verified:'表示範囲の外部保管照合済み',pending:'外部保管の照合待ちの記録があります',mismatch:'外部保管の記録と一致しません。管理者に確認してください。',unavailable:'外部保管の照合を利用できません'}[model.integrity.status]??'照合状態不明')}</p>`:''}
    ${model.failed?`<p class="notice" role="alert">${escape(model.failed)}</p>`:''}
    ${model.entries.map(event=>`<section class="np-cloud-card"><h3>${escape(descriptions[event.action]??event.action)} · ${escape(targets[event.target]??event.target)}</h3><p>${escape(fmt.format(event.at))} · ${escape(event.actor.label)}</p><div class="form-grid"><div><strong>変更前</strong>${values(event.before)}</div><div><strong>変更後</strong>${values(event.after)}</div></div><small>操作ID ${escape(event.requestId)}</small></section>`).join('')}
    ${!model.entries.length&&!model.loading&&!model.failed?'<p class="notice">記録はまだありません。</p>':''}
    ${model.loading?'<p role="status">読み込み中…</p>':model.more||model.failed?button(model.failed?'再読み込み':'さらに表示','security-audit-more',{tone:'quiet'}):''}`;
}
