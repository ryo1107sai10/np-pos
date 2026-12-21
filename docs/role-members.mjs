import {getCustomRole,roleAllowsAction,roleAllowsCommand,roleGroupAllowed,roleLabel,roleLabels} from './role-policy.mjs';
import {cashDisclosure} from './cash-workspace.mjs';

const searchKey=value=>String(value??'').normalize('NFKC').toLocaleLowerCase('ja').trim();

export function canEditStoreMember(member,uid) {
  return Boolean(member&&!member.primary&&member.uid!==uid);
}

function rolesFor(model) {
  const builtIn=Object.keys(roleLabels).map(role=>[role,roleLabel(model,role)]);
  return [...builtIn,...Object.entries(model.rolePolicy?.custom??{}).map(([id,{label}])=>[id,label])];
}

export function storeRoleOptions(model,escape,selected,{all=false}={}) {
  const options=rolesFor(model);
  if(all)options.unshift(['','すべて']);
  else if(!options.some(([id])=>id===selected)){
    options.unshift(['','役職を選択']);
    selected='';
  }
  return options.map(([id,label])=>`<option value="${escape(id)}"${id===selected?' selected':''}>${escape(label)}</option>`).join('');
}

export function storeMemberName(member,model) {
  const uid=member.uid;
  const staff=model.staffPayrollLinks?.find(row=>row.uid===uid),cast=model.castAccounts?.find(row=>row.uid===uid);
  return member.name||member.displayName||model.staffPayrollPeople?.find(row=>row.id===staff?.personId)?.name
    ||model.castAccountChoices?.find(row=>row.id===cast?.castId)?.name
    ||(uid===model.user?.uid?model.user.displayName:'')||member.email||uid;
}

export function storeMemberPermissions(model,{role,profileId}) {
  if(role==='admin')return ['営業・集計','役職・権限管理','店舗設定'];
  if(role==='cast')return ['自分の勤怠・シフト','自分の支給明細'];
  if(role==='trainee')return ['体入の勤怠'];
  if(!['manager','staff'].includes(role)||profileId&&getCustomRole(model,profileId)?.base!==role)return [];
  const allowed=action=>roleAllowsAction(model,role,action,profileId);
  const group=key=>roleGroupAllowed(model,role,key,profileId);
  return [
    allowed('seat')&&'来店登録',
    allowed('order')&&'注文',
    allowed('settle')&&'会計',
    role==='manager'&&roleAllowsCommand(model,role,{type:'recordCashMovement'},profileId)&&'入出金の記録',
    role==='manager'&&allowed('close')&&'レジ締め',
    group('reports')&&(role==='manager'?'日報・集計':'ホールの売上表示'),
    group('inventory')&&(role==='manager'?'在庫の閲覧':'注文時の在庫情報'),
    group('staffing')&&role==='manager'&&'シフト・勤怠の閲覧',
    group('printing')&&'印刷',
    group('customers')&&allowed('ticket-customer')&&'顧客のひもづけ',
  ].filter(Boolean);
}

function permissionList(model,member,label,escape) {
  const permissions=storeMemberPermissions(model,member);
  return `<div class="np-member-permissions"><span>${label}</span>
    ${permissions.length?`<ul>${permissions.map(item=>`<li>${escape(item)}</li>`).join('')}</ul>`:'<p>表示できる権限情報がありません。</p>'}</div>`;
}

export function renderRolePermissionPreview(model,choice,escape) {
  const profile=getCustomRole(model,choice);
  return permissionList(model,profile?{role:profile.base,profileId:choice}:{role:choice},'割り当て後の主な権限',escape);
}

function roleName(model,member) {
  return member.profileId&&!getCustomRole(model,member.profileId)?'独自役職を確認中':roleLabel(model,member.role,member.profileId)||'役職未設定';
}

function identity(member,model,escape) {
  const name=storeMemberName(member,model);
  return `<div class="np-member-identity"><strong>${escape(name)}</strong>
    ${member.email&&member.email!==name?`<span>${escape(member.email)}</span>`:''}</div>`;
}

function memberActions(member,model,{escape,button,icon},openOptions) {
  if(!canEditStoreMember(member,model.user?.uid))return '';
  const stop=button('アクセスを停止','role-members-stop',{id:member.uid,tone:'danger',disabled:model.busy});
  const link=member.role==='cast'?model.castAccounts?.find(row=>row.uid===member.uid):model.staffPayrollLinks?.find(row=>row.uid===member.uid);
  const choices=member.role==='cast'?model.castAccountChoices??[]:(model.staffPayrollPeople??[]).filter(row=>row.role===member.role);
  const selected=link?.castId??link?.personId;
  const binding=!model.demo&&member.source!=='group'&&model.store.hasState&&['cast','manager','staff'].includes(member.role)
    ?`<div class="np-member-link"><label class="field"><span>${member.role==='cast'?'キャストのひもづけ':'支給明細を渡す勤務者'}</span>
      <select data-role-members-link><option value="">未設定</option>
        ${selected&&!choices.some(row=>row.id===selected)?`<option value="${escape(selected)}" selected>対象外の勤務者</option>`:''}
        ${choices.map(row=>`<option value="${escape(row.id)}"${row.id===selected?' selected':''}>${escape(row.name)}</option>`).join('')}
      </select></label>${button('ひもづけを保存','role-members-link',{id:member.uid,tone:'secondary',disabled:model.busy})}</div>`:'';
  return cashDisclosure('member-'+escape(member.uid),'その他',binding+stop,{icon,openOptions});
}

export function renderRoleMembers(model,view,api) {
  const {escape,button,icon}=api;
  const {members=[],invites=[],blocks=[],loading,busy,failed,message}=model;
  const {query='',role='',openOptions}=view;
  const words=searchKey(query).split(/\s+/u).filter(Boolean);
  const matches=members.filter(member=>{
    const searchable=searchKey([storeMemberName(member,model),member.email,roleName(model,member),roleLabels[member.role]].join(' '));
    return (!role||(member.profileId??member.role)===role)&&words.every(word=>searchable.includes(word));
  });
  const rows=matches.map(member=>{
    return `<li class="np-member-card" data-role-member="${escape(member.uid)}">
      <header>${identity(member,model,escape)}<strong class="np-member-role">${escape(roleName(model,member))}</strong></header>
      <p class="np-member-source">${member.primary?'店舗の作成者':member.source==='group'?'グループ経由':'店舗で設定'}${member.uid===model.user?.uid?' · あなた':''}</p>
      ${permissionList(model,member,'主な権限',escape)}
      ${member.source!=='group'&&canEditStoreMember(member,model.user?.uid)
        ?button('役職を変更','role-members-change',{id:member.uid,glyph:'chevron-right',tone:'secondary',disabled:busy}):''}
      ${memberActions(member,model,api,openOptions)}</li>`;
  }).join('');
  const inviteRows=invites.map(row=>`<li><div>${identity(row,model,escape)}<span>${escape(roleName(model,row))}</span></div>
    ${button('招待を取り消す','role-members-invite-revoke',{id:row.id,tone:'quiet',disabled:busy})}</li>`).join('');
  const stopped=blocks.map(row=>`<li><div>${identity(row,model,escape)}<span>アクセス停止中</span></div>
    ${model.canRestore&&row.groupRole?button('アクセスを再開','role-members-restore',{id:row.uid,tone:'secondary',disabled:busy}):''}</li>`).join('');
  const tools=button('独自役職・細かな権限設定','role-policy-editor',{glyph:'settings',tone:'secondary',disabled:busy})
    +(stopped?`<h3>アクセス停止済み</h3><ul class="np-member-compact">${stopped}</ul>`:'')
    +(inviteRows?`<h3>招待中</h3><ul class="np-member-compact">${inviteRows}</ul>`:'');
  return `<div class="np-members">
    ${model.demo?'<p class="form-hint">サンプル店舗のスタッフと招待を操作できます。</p>':''}
    ${busy?'<p class="form-hint" role="status">変更を保存しています…</p>':message?`<p class="form-hint" role="status">${escape(message)}</p>`:''}
    ${failed?`<p class="notice" role="alert">${escape(failed)}</p>${button('スタッフ一覧を再取得','role-members-retry',{tone:'secondary',disabled:busy})}`:''}
    <section class="np-members-list" aria-label="スタッフと権限">
      <header><h3>スタッフと権限</h3><span role="status">${loading?'':matches.length+'名'}</span></header>
      <div class="np-member-filters">
        <label class="field"><span>名前・メールで検索</span><input type="search" name="roleMemberSearch" maxlength="100" value="${escape(query)}" placeholder="名前・メール"></label>
        <label class="field"><span>役職で絞り込む</span><select name="roleMemberFilter">${storeRoleOptions(model,escape,role,{all:true})}</select></label>
      </div>
      <div class="np-member-quick">${button('スタッフを招待','role-members-invite',{glyph:'plus',tone:'primary',disabled:busy||loading})}
        ${invites.length?`<span>招待中 ${invites.length}件</span>`:''}</div>
      ${cashDisclosure('members-tools','その他',tools,{icon,openOptions})}
      ${loading?'<p class="form-hint" role="status">スタッフを取得しています…</p>':rows?`<ul class="np-member-cards">${rows}</ul>`:failed?'':'<p class="form-hint">該当するスタッフはありません。</p>'}
    </section>
  </div>`;
}

export function renderRoleMemberForm(model,view,{escape,button}) {
  const {mode,member,busy,failed,roleChoice,email}=view;
  const status=busy?'<p class="form-hint" role="status">変更を保存しています…</p>'
    :failed?`<p class="notice" role="alert">${escape(failed)}</p>`:'';
  const verify=model.mfaRequirement?button('二段階本人確認','cloud-open',{glyph:'user',tone:'secondary'}):'';
  const disabled=busy?' disabled':'';
  const selected=roleChoice||member?.profileId||member?.role||'staff';
  const current=member?`<div class="np-member-current">${identity(member,model,escape)}<p>現在の役職　${escape(roleName(model,member))}</p></div>`:'';
  if(mode==='stop'||mode==='restore')return status+current+(mode==='stop'
    ?'<p class="form-copy">この店舗へのアクセスを停止します。グループ経由のアクセスも停止されます。</p>'
    :'<p class="form-copy">この店舗へのグループ経由のアクセスを再開します。</p>')+verify;
  return status+current+(mode==='invite'?`<label class="field"><span>招待先のメールアドレス</span><input name="roleInviteEmail" type="email"
    maxlength="254" autocomplete="off" value="${escape(email??'')}" required${disabled}></label>`:'')
    +`<label class="field"><span>${mode==='change'?'変更後の役職':'割り当てる役職'}</span><select name="roleMemberChoice" required${disabled}>
      ${storeRoleOptions(model,escape,selected)}</select></label>`
    +`<div class="np-member-preview" data-role-preview>${renderRolePermissionPreview(model,selected,escape)}</div>`
    +(mode==='invite'?`<p class="form-hint">${model.demo?'招待内容をデモ内に記録します。':'招待先の確認済みメールアドレスでサインインすると、その店舗が表示されます。'}</p>`:'')
    +verify;
}
