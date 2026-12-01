import {roleLabel,roleLabels} from './role-policy.mjs';

const integer = new Intl.NumberFormat('ja-JP');
const offlineTime = new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});

function roleName(role, cloud, profileId) {
  return roleLabel(cloud,role,profileId) || '権限未設定';
}

function button(label, action, { escape, icon }, { id, glyph, tone = 'secondary', disabled = false } = {}) {
  return `<button type="button" class="btn btn-${tone}" data-action="${action}"${id == null ? '' : ` data-id="${escape(id)}"`}${disabled ? ' disabled' : ''}>
    ${glyph ? icon(glyph, 16) : ''}<span>${label}</span></button>`;
}

function field(label, name, type, options = '') {
  return `<label class="field"><span>${label}</span><input type="${type}" name="${name}" ${options}></label>`;
}

function roleOptions(cloud, escape, selected = 'staff') {
  const options = Object.keys(roleLabels).map((role) => [role,roleName(role,cloud)]);
  for (const [id,{label}] of Object.entries(cloud.rolePolicy?.custom ?? {})) options.push([id,label]);
  return options.map(([value,label]) =>
    `<option value="${escape(value)}"${value === selected ? ' selected' : ''}>${escape(label)}</option>`).join('');
}

function heading(iconName, title, api) {
  return `<h3 class="np-cloud-heading">${api.icon(iconName, 17)}<span>${title}</span></h3>`;
}

function isCloudMode(cloud) {
  return cloud.mode === 'cloud' || (cloud.mode == null && Boolean(cloud.store));
}

export function renderCloudEntry(cloud, api) {
  if (cloud.coldOffline) return '';
  const label = isCloudMode(cloud) ? '店舗・アカウント' : cloud.user ? 'クラウド店舗を開く' : 'クラウドにサインイン';
  return `<span class="np-cloud-entry">${button(label, 'cloud-open', api, { glyph: 'user' })}</span>`;
}

export function renderCloudBanner(cloud, api) {
  if (!isCloudMode(cloud)) return '';
  const { escape, icon } = api;
  const { store, status, pending } = cloud;
  const waiting = Array.isArray(pending) ? pending.length : Number(pending) || 0;
  const offline = status === 'offline';
  const failed = status === 'error' || status === 'conflict';
  const connected = status === 'synced';
  const name = store?.name || 'クラウド店舗';
  let caption = 'クラウドに接続しています';
  if (connected) caption = '同期済み';
  if (connected && waiting) caption = '送信を確認しています';
  if (offline) caption = waiting ? `オフライン · ${integer.format(waiting)}件の送信待ち` : 'オフライン';
  if (cloud.coldOffline) caption = waiting ? `端末データで営業中 · ${integer.format(waiting)}件の送信待ち` : '端末データで営業中';
  if (failed) caption = status === 'conflict' ? '操作内容を確認してください' : '接続を確認してください';
  if (connected && store?.hasState === false) caption = '営業データの準備が必要です';
  if(cloud.historyReadOnly)caption=waiting?'履歴閲覧専用 · 送信待ち保留':'履歴閲覧専用';
  else if(cloud.liveScope&&connected)caption=waiting?'営業限定モード · 送信確認中':'営業限定モード · 同期済み';
  return `<section class="np-cloud-banner${failed || offline ? ' np-cloud-banner-warning' : ''}" aria-label="クラウド店舗">
    <span class="np-cloud-symbol">${icon('store', 18)}</span>
    <div class="np-cloud-banner-store"><strong>${escape(name)}</strong>${store?.role ? `<span>${escape(roleName(store.role,cloud,store.profileId))}</span>` : ''}</div>
    <span class="np-cloud-state${connected ? ' np-cloud-state-connected' : ''}" role="status"><span class="dot" aria-hidden="true"></span>${caption}</span>
    ${cloud.mfaRequirement?button('二段階本人確認','cloud-open',api,{glyph:'user',tone:'quiet'}):''}
    ${waiting ? button('送信待ちを確認', 'cloud-sync-review', api, {glyph:'history',tone:'quiet'}) : ''}
    ${status !== 'conflict' && (failed || offline)
      ? button('再接続', 'cloud-sync-retry', api, {glyph:'refresh',tone:'quiet'}) : ''}
    ${cloud.coldOffline && Number.isFinite(cloud.offlineSavedAt) ? `<p class="np-cloud-banner-recovery">${escape(offlineTime.format(cloud.offlineSavedAt))}に保存した営業データです。接続後に操作を同期します。</p>` : ''}
  </section>`;
}

function loginPanel(cloud, api) {
  if(cloud.mfaChallenge?.mode==='signin')return renderMfaChallenge(cloud.mfaChallenge,api,Boolean(cloud.busy));
  const unavailable = cloud.cloudConfigured === false;
  const providers = cloud.providers ?? ['email'];
  const google = providers.includes('google');
  const passwords = providers.includes('password') || providers.includes('email');
  const busy = Boolean(cloud.busy || cloud.status === 'connecting');
  const emailFields = `<div class="np-cloud-detail-body">
        ${field('メールアドレス', 'cloud-email', 'email', `autocomplete="email" maxlength="254"${busy ? ' disabled' : ''}`)}
        ${field('パスワード', 'cloud-password', 'password', `autocomplete="current-password"${busy ? ' disabled' : ''}`)}
    <div class="np-cloud-buttons">${button('サインイン', 'cloud-email-sign-in', api, { tone: google ? 'secondary' : 'primary', disabled: busy })}
      ${button('アカウントを作成', 'cloud-email-register', api, { tone: 'quiet', disabled: busy })}</div>
    <div class="np-cloud-reset">${button('パスワードを再設定', 'cloud-email-reset', api, { tone: 'quiet', disabled: busy })}</div>
  </div>`;
  return `<section class="np-cloud-card np-cloud-intro">
    <span class="np-cloud-symbol">${api.icon('store', 20)}</span>
    <p>PCとスマホで同じ店舗を開き、注文・会計・在庫を共有します。</p>
  </section>
  ${unavailable ? `<p class="np-cloud-message" role="status">この公開先ではクラウド店舗を利用できません。デモは引き続きお試しいただけます。</p>` : `<section class="np-cloud-card np-cloud-sign-in" aria-labelledby="cloud-login-heading">
    <h3 id="cloud-login-heading">サインイン</h3>
    ${google ? `<div class="np-cloud-google">${button('Googleでサインイン', 'cloud-google', api, { glyph: 'user', tone: 'primary', disabled: busy })}</div>` : ''}
    ${passwords ? (google ? `<details data-cloud-section="email"><summary>メールアドレスでサインイン</summary>${emailFields}</details>` : emailFields) : ''}
  </section>`}
  <div class="np-cloud-buttons">${button('サインインなしで試す', 'cloud-demo', api, { glyph: 'arrow-left', tone: 'quiet' })}
    ${button('店舗グループのデモ', 'cloud-groups-demo', api, { glyph: 'users', tone: 'quiet' })}</div>`;
}
export function renderMfaChallenge(challenge,{escape,icon},busy=false){
  const stepUp=challenge.mode==='stepup';
  return `<section class="np-cloud-card np-cloud-sign-in" aria-labelledby="cloud-mfa-heading"><h3 id="cloud-mfa-heading">${stepUp?'重要操作の二段階本人確認':'二段階認証'}</h3><p class="np-cloud-copy">認証アプリに表示された6桁の確認コードを入力してください。${stepUp?'確認後は元の操作内容を再確認してから実行してください。':'確認完了まで店舗のデータは開きません。'}</p>
    <label class="field"><span>認証方法</span><select name="cloud-mfa-factor"${busy?' disabled':''}>${challenge.hints.map(hint=>`<option value="${escape(hint.id)}">${escape(hint.label)}</option>`).join('')}</select></label>
    <label class="field"><span>確認コード（6桁）</span><input name="cloud-mfa-code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]{6}"${busy?' disabled':''}></label>
    <div class="np-cloud-buttons">${button(stepUp?'本人確認を完了':'確認してサインイン',stepUp?'cloud-mfa-stepup-resolve':'cloud-mfa-resolve',{escape,icon},{tone:'primary',disabled:busy})}${button('取り消す','cloud-mfa-cancel',{escape,icon},{tone:'quiet',disabled:busy})}</div></section>`;
}
function mfaAccountPanel(cloud,api){
  if(!cloud.userVerified)return '';
  if(!cloud.mfaEnabled)return cloud.mfaRequirement?'<section class="np-cloud-card"><h3>二段階認証が必要です</h3><p>この配布版では認証アプリを利用できません。店舗管理者に確認してください。</p></section>':'';
  const {escape}=api,busy=Boolean(cloud.busy);
  if(cloud.mfaChallenge?.mode==='stepup')return renderMfaChallenge(cloud.mfaChallenge,api,busy);
  const requirement=cloud.mfaRequirement?'<p role="alert" class="np-cloud-copy">店舗の認証方針により二段階本人確認が必要です。認証後に操作を再確認してから実行してください。</p>':'';
  if(cloud.mfaEnrollment){const enrollment=cloud.mfaEnrollment;return `<section class="np-cloud-card"><h3>認証アプリの登録</h3>
    <p class="np-cloud-copy">認証アプリで時間ベースのアカウント「NP POS」を追加し、次の秘密鍵を手入力してください。秘密鍵は他の人に共有しないでください。</p>
    <label class="field"><span>登録用秘密鍵</span><input type="text" readonly autocomplete="off" value="${escape(enrollment.secretKey)}"></label>
    <p class="np-cloud-copy">${escape(enrollment.algorithm??'SHA1')} / ${escape(enrollment.interval??30)}秒 / 6桁</p><label class="field"><span>認証アプリの確認コード</span><input name="cloud-mfa-enroll-code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6"${busy?' disabled':''}></label>
    <div class="np-cloud-buttons">${button('登録を確定','cloud-mfa-enroll-confirm',api,{tone:'primary',disabled:busy})}${button('取り消す','cloud-mfa-cancel',api,{tone:'quiet',disabled:busy})}</div></section>`;}
  if(!cloud.mfaEnrollmentSupported)return '<section class="np-cloud-card"><h3>二段階認証</h3><p>このブラウザーの認証機能では登録できません。</p></section>';
  const providers=cloud.mfaProviders??[];
  if(cloud.mfaFactorCount!==0)return `<section class="np-cloud-card"><h3>二段階認証</h3>${requirement}<p>${cloud.mfaFactorCount===null?'登録状態を確認できません。再度サインインしてください。':'登録済みです。重要操作の前に本人確認を行えます。認証アプリ紛失時は管理者へ連絡してください。'}</p>
    ${cloud.mfaFactorCount>0&&providers.includes('password')?`${field('現在のパスワード','cloud-mfa-stepup-password','password','autocomplete="current-password"'+(busy?' disabled':''))}${button('認証アプリで本人確認','cloud-mfa-stepup-email',api,{tone:'primary',disabled:busy})}`:''}
    ${cloud.mfaFactorCount>0&&providers.includes('google.com')?button('Googleで本人確認','cloud-mfa-stepup-google',api,{tone:'secondary',disabled:busy}):''}</section>`;
  if(!providers.length)return '';
  return `<section class="np-cloud-card"><h3>${cloud.mfaRequirement?'二段階認証の登録（必須）':'二段階認証（任意）'}</h3>${requirement}<p class="np-cloud-copy">登録すると次回から認証アプリのコードが必要です。紛失時の本人確認・復旧手続きを店舗管理者と確認してから登録してください。</p>
    ${providers.includes('password')?`${field('現在のパスワード','cloud-mfa-password','password','autocomplete="current-password"'+(busy?' disabled':''))}${button('本人確認して登録を開始','cloud-mfa-enroll-email',api,{tone:'primary',disabled:busy})}`:''}
    ${providers.includes('google.com')?button('Googleで本人確認して登録','cloud-mfa-enroll-google',api,{tone:'secondary',disabled:busy}):''}</section>`;
}

function storeChooser(cloud, api) {
  const {escape, icon} = api;
  const stores = Array.isArray(cloud.stores) ? cloud.stores : [];
  const busy = Boolean(cloud.busy);
  return `<section class="np-cloud-card">
    <header class="np-cloud-section-head">${heading('store', '店舗', api)}${button('更新', 'cloud-refresh', api, { glyph: 'refresh', tone: 'quiet', disabled: busy })}</header>
    ${stores.length ? `<ul class="np-cloud-stores">${stores.map((store) => {
      const current = store.id === cloud.store?.id && isCloudMode(cloud);
      return `<li><button type="button" class="np-cloud-store-row" data-action="cloud-select-store" data-id="${escape(store.id)}" aria-pressed="${current}"${busy ? ' disabled' : ''}>
        <span class="np-cloud-symbol">${icon('store', 16)}</span><span class="np-cloud-store-text"><strong>${escape(store.name)}</strong>
        <small>${escape(roleName(store.role,store.id === cloud.store?.id ? cloud : undefined,store.profileId))}${store.hasState === false ? ' · 初期設定待ち' : ''}</small></span>
        ${current ? '<span class="np-cloud-role">利用中</span>' : icon('chevron-right', 14)}</button></li>`;
    }).join('')}</ul>` : '<p class="np-cloud-copy">所属する店舗はありません。招待を受けたメールアドレスでサインインすると店舗が表示されます。</p>'}
    <div class="np-cloud-buttons">${button('店舗グループ','cloud-groups',api,{glyph:'users',disabled:busy})}
    ${stores.some(({role})=>role==='admin') ? button('複数店舗の営業状況','cloud-overview',api,{glyph:'chart',disabled:busy}) : ''}</div>
    <details class="np-cloud-create" data-cloud-section="create"><summary>店舗を作成</summary><div class="np-cloud-detail-body">
      <div class="np-cloud-form-row">${field('店舗名','cloud-store-name','text',`autocomplete="organization" maxlength="80"${busy ? ' disabled' : ''}`)}${button('作成する','cloud-create-store',api,{ glyph:'plus', disabled:busy })}</div>
    </div></details>
  </section>`;
}

function storePreparation(cloud, api) {
  if (!cloud.store || cloud.store.role !== 'admin' || cloud.store.hasState !== false || !isCloudMode(cloud)) return '';
  const {escape} = api;
  return `<section class="np-cloud-card np-cloud-prepare">
    ${heading('box', '営業データの準備', api)}
    <p class="np-cloud-copy">${escape(cloud.store.name)}の初回設定です。保存済みの営業データを移行するか、新しい営業データで始めます。</p>
    <div class="np-cloud-buttons">
      ${cloud.hasLocalData ? button('このブラウザーから移行', 'cloud-migrate', api, { tone: 'primary', glyph: 'move', disabled: cloud.busy }) : ''}
      ${button('新しい営業データで始める', 'cloud-initialize', api, { tone: cloud.hasLocalData ? 'secondary' : 'primary', glyph: 'plus', disabled: cloud.busy })}
    </div>
  </section>`;
}

function memberControls(member, api, cloud) {
  const { escape } = api;
  if (member.primary || member.uid === cloud.user?.uid) return `<span class="np-cloud-role">${member.primary ? '店舗の作成者' : escape(roleName(member.role,cloud))}</span>`;
  if (member.source === 'group') return button('アクセスを解除', 'cloud-member-revoke', api,
    {id:member.uid,tone:'danger',disabled:cloud.busy});
  const link = cloud.castAccounts?.find(({uid}) => uid === member.uid);
  const choices = cloud.castAccountChoices ?? [];
  const castControls = member.role === 'cast' && cloud.store?.hasState ? `<div class="np-cloud-cast-link">
    <label class="field"><span>キャスト</span><select data-cloud-cast-id${cloud.busy ? ' disabled' : ''}><option value="">未設定</option>
      ${link && !choices.some(({id})=>id === link.castId) ? `<option value="${escape(link.castId)}" selected>対象外のキャスト</option>` : ''}
      ${choices.map(({id,name})=>`<option value="${escape(id)}"${id === link?.castId ? ' selected' : ''}>${escape(name)}</option>`).join('')}</select></label>
    ${button('ひもづけを保存','cloud-bind-cast',api,{id:member.uid,disabled:cloud.busy})}</div>` : '';
  const staffLink = cloud.staffPayrollLinks?.find(({uid}) => uid === member.uid);
  const staffChoices = (cloud.staffPayrollPeople ?? []).filter(({role}) => role === member.role);
  const staffControls = cloud.store?.hasState && ['manager','staff'].includes(member.role) ? `<div class="np-cloud-cast-link">
    <label class="field"><span>支給明細を渡す勤務者</span><select data-cloud-staff-payroll${cloud.busy ? ' disabled' : ''}>
      <option value="">未設定</option>${staffLink && !staffChoices.some(({id}) => id === staffLink.personId) ? '<option value="" selected>対象外の勤務者</option>' : ''}
      ${staffChoices.map(({id,name}) => `<option value="${escape(id)}"${id === staffLink?.personId ? ' selected' : ''}>${escape(name)}</option>`).join('')}</select></label>
    ${button('勤務者のひもづけを保存','cloud-bind-staff-payroll',api,{id:member.uid,disabled:cloud.busy})}</div>` : '';
  return `<div class="np-cloud-member-controls"><label class="field"><span class="sr-only">${escape(member.email)}の権限</span>
    <select name="cloud-member-role" data-cloud-member-role${cloud.busy ? ' disabled' : ''}>${roleOptions(cloud,escape,member.profileId ?? member.role)}</select></label>
    ${button('更新', 'cloud-member-save', api, { id: member.uid, disabled: cloud.busy })}
    ${button('アクセスを解除', 'cloud-member-revoke', api, { id: member.uid, tone: 'danger', disabled: cloud.busy })}${castControls}${staffControls}</div>`;
}

function membersPanel(cloud, api) {
  if (!cloud.store || cloud.store.role !== 'admin' || !isCloudMode(cloud)) return '';
  const { escape } = api;
  const members = Array.isArray(cloud.members) ? cloud.members : [];
  const invites = Array.isArray(cloud.invites) ? cloud.invites : [];
  const blocks = Array.isArray(cloud.blocks) ? cloud.blocks : [];
  return `<section class="np-cloud-card">
    ${heading('users', 'メンバーと権限', api)}
    ${cloud.membersLoading ? '<p class="np-cloud-copy" role="status">メンバーを読み込んでいます。</p>' : ''}
    ${members.length ? `<ul class="np-cloud-people">${members.map((member) => `<li class="np-cloud-person">
      <span class="np-cloud-identity"><strong>${escape(member.email || member.uid)}</strong><small>${escape(roleName(member.role,cloud,member.profileId))}
      ${member.source === 'group' ? ' · グループ経由' : ' · 店舗で設定'}${member.uid === cloud.user?.uid ? ' · あなた' : ''}</small></span>
      ${memberControls(member, api, cloud)}</li>`).join('')}</ul>` : ''}
    ${blocks.length ? `<div><h4 class="np-cloud-subheading">アクセス解除済み</h4>
      <ul class="np-cloud-people">${blocks.map((member) => `<li class="np-cloud-person">
        <span class="np-cloud-identity"><strong>${escape(member.email)}</strong><small>${member.groupRole
          ? `グループ経由の${escape(roleName(member.groupRole,cloud))}権限も停止中` : '店舗へのアクセス停止中'}</small></span>
        ${cloud.canRestore && member.groupRole ? button('グループ経由のアクセスを再開','cloud-member-restore',api,
          {id:member.uid,disabled:cloud.busy}) : ''}</li>`).join('')}</ul>
      <p class="np-cloud-copy">${cloud.canRestore ? '直接付与する権限を選ぶ場合は、同じアカウントのメールアドレスで再招待してください。' : 'アクセスの再付与は店舗の作成者が行えます。'}</p>
    </div>` : ''}
    ${invites.length ? `<div><h4 class="np-cloud-subheading">招待中</h4><ul class="np-cloud-people">${invites.map((invite) => `<li class="np-cloud-person">
      <span class="np-cloud-identity"><strong>${escape(invite.email)}</strong><small>${escape(roleName(invite.role,cloud,invite.profileId))}</small></span>
      ${button('招待を取り消す', 'cloud-invite-revoke', api, { id: invite.id, tone: 'quiet', disabled: cloud.busy })}</li>`).join('')}</ul></div>` : ''}
    <details class="np-cloud-create" data-cloud-section="invite"><summary>メンバーを招待</summary>
      <div class="np-cloud-detail-body">
        <div class="np-cloud-invite-form">${field('メールアドレス', 'cloud-invite-email', 'email', `autocomplete="off" maxlength="254"${cloud.busy ? ' disabled' : ''}`)}
          <label class="field"><span>権限</span><select name="cloud-invite-role"${cloud.busy ? ' disabled' : ''}>${roleOptions(cloud,escape)}</select></label></div>
        <p class="np-cloud-copy">相手にこの公開ページを案内してください。招待先と同じ確認済みメールアドレスでサインインすると、店舗が表示されます。</p>
        <div class="np-cloud-buttons">${button('招待を登録', 'cloud-invite', api, { glyph:'plus', disabled:cloud.busy })}</div>
      </div>
    </details>
  </section>`;
}

function accountPanel(cloud, api) {
  const { escape, icon } = api;
  const user = cloud.user;
  const verified = cloud.userVerified ?? user.emailVerified;
  const name = user.displayName || user.email || 'サインイン済み';
  return `<section class="np-cloud-card np-cloud-account">
    <span class="np-cloud-symbol">${icon('user', 19)}</span><div class="np-cloud-identity"><strong>${escape(name)}</strong>
      ${user.email && name !== user.email ? `<small>${escape(user.email)}</small>` : ''}</div>
    ${button('サインアウト', 'cloud-sign-out', api, { tone: 'quiet', disabled: cloud.busy })}
  </section>
  ${verified === false ? `<section class="np-cloud-card np-cloud-verification">${heading('info', 'メールアドレスの確認', api)}
    <p class="np-cloud-copy">確認リンクを開いたら、この画面で「更新」を押すと招待された店舗を確認できます。</p>
    <div class="np-cloud-buttons">${button('確認メールを再送', 'cloud-email-verify', api, { disabled: cloud.busy })}${button('更新', 'cloud-refresh', api, { glyph: 'refresh', tone: 'quiet', disabled: cloud.busy })}</div></section>` : ''}
  ${mfaAccountPanel(cloud,api)}
  ${storePreparation(cloud, api)}
  ${verified === false ? '' : storeChooser(cloud, api)}
  ${membersPanel(cloud, api)}
  <div class="np-cloud-buttons">${button('デモを開く', 'cloud-demo', api, { glyph: 'arrow-left', tone: 'quiet' })}</div>`;
}

export function renderStoreOverview({overview,loading,error,month},{escape,icon,yen}) {
  if (loading) return '<p class="notice" role="status">店舗の営業状況を読み込んでいます。</p>';
  if (error) return `<p class="form-error" role="alert">${escape(error)}</p>`;
  const stores = Array.isArray(overview?.stores) ? overview.stores : [];
  if (!stores.length) return '<p class="form-copy">管理者として所属する店舗がありません。</p>';
  const statuses = {open:'営業中',closed:'閉店',uninitialized:'初期設定待ち'};
  const comparison=overview.comparison;
  return `<p class="form-copy">管理者として所属する店舗の、直近の営業日とその月の売上です。</p>
    <div class="actions"><label>比較する営業月 <input type="month" name="overviewMonth" value="${escape(month??stores[0]?.date?.slice(0,7)??'')}"></label>${button('期間指定で比較','cloud-overview-compare',{escape,icon},{glyph:'chart'})}</div>
    ${comparison?`<p class="notice">${escape(comparison.month)} 表示店舗の税込売上：${comparison.gross==null?'取得不可':yen(comparison.gross)} ／ 推定営業利益：${comparison.profit==null?'未確定':yen(comparison.profit)}（内部取引消去なしの参考合算）</p>`:''}
    ${overview.truncated ? '<p class="ops-highlight">表示は20店舗までです。</p>' : ''}
    <ul class="np-cloud-portfolio">${stores.map((store)=>`<li class="np-cloud-card"><div class="np-cloud-identity">
      <strong>${escape(store.name)}</strong><small>${escape(store.date ?? '')} ／ ${escape(store.hasState ? statuses[store.status] ?? '—' : '初期設定待ち')}</small>
      </div><dl class="lr-money-list"><div><dt>営業日の売上</dt><dd>${store.hasState&&store.dailySales!=null ? yen(store.dailySales) : '—'}</dd></div>
      <div><dt>直近営業月の売上</dt><dd>${store.hasState&&store.monthlySales!=null ? yen(store.monthlySales) : '—'}</dd></div>
      ${store.comparison?`<div><dt>${escape(store.comparison.month)} 売上</dt><dd>${store.comparison.gross==null?'取得不可':yen(store.comparison.gross)}</dd></div><div><dt>推定営業利益</dt><dd>${store.comparison.profit==null?'未確定':yen(store.comparison.profit)}</dd></div><div><dt>損益分岐点</dt><dd>${store.comparison.breakEven==null?'未確定':yen(store.comparison.breakEven)}</dd></div>`:''}</dl>
      ${store.hasState ? button('この店舗を開く','cloud-select-store',{escape,icon},{id:store.id,glyph:'chevron-right'}) : ''}</li>`).join('')}</ul>`;
}

export function renderCloudPanel(cloud, api) {
  const message = cloud.actionError || cloud.message;
  return `<div class="np-cloud-panel"${cloud.busy ? ' aria-busy="true"' : ''}>
    ${message ? `<p class="np-cloud-message${cloud.actionError ? ' np-cloud-message-error' : ''}" role="${cloud.actionError ? 'alert' : 'status'}">${api.escape(message)}</p>` : ''}
    ${cloud.user ? accountPanel(cloud, api) : loginPanel(cloud, api)}
  </div>`;
}

export function renderCloudRestricted(cloud, api) {
  return `<section class="np-cloud-card np-cloud-restricted">
    ${heading('user', '店舗へのアクセス', api)}
    <p class="np-cloud-copy">${api.escape(roleName(cloud.store?.role,cloud))}として所属しています。営業画面の利用権限は店舗管理者に確認してください。</p>
    <div class="np-cloud-buttons">${button('店舗・アカウント', 'cloud-open', api, { glyph: 'user' })}</div>
  </section>`;
}

export function renderCloudMigration({storeName, date, tableCount, ticketCount, closedDayCount, movementCount}, api) {
  const { escape, icon } = api;
  const counts = [['卓', tableCount], ['伝票', ticketCount], ['締め済み営業日', closedDayCount], ['入出庫履歴', movementCount]];
  return `<div class="np-cloud-panel">
    <section class="np-cloud-card np-cloud-intro"><span class="np-cloud-symbol">${icon('move', 20)}</span>
      <div><h3>${escape(storeName)}</h3><p>このブラウザーの店舗設定と営業データを移行します。</p></div></section>
    <section class="np-cloud-card">${heading('history', '移行するデータ', api)}
      ${date ? `<p class="np-cloud-copy">直近の営業日 ${escape(date)}</p>` : ''}
      <dl class="np-cloud-migration-counts">${counts.map(([label, value]) =>
        `<div><dt>${label}</dt><dd>${integer.format(Number(value) || 0)}</dd></div>`).join('')}</dl>
    </section>
    <p class="np-cloud-message">移行すると、この店舗に所属する端末で営業データを共有できます。このブラウザーの元データも保持します。</p>
  </div>`;
}
