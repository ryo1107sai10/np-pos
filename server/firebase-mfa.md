# Firebase 認証アプリによる二段階認証（オプション）

本番 Firebase の設定・登録ユーザー・認証要件は変更していません。

- Web の `cloudConfig` に `mfaEnabled: true` を明示した配布でのみ UI が有効になります。Firebase modular SDK の TOTP 対応を実行時に検査します。
- Firebase Authentication with Identity Platform へのアップグレード、TOTP プロバイダーの有効化、メール確認済みアカウントが必要です。Firebase の公式案内: https://firebase.google.com/docs/auth/web/totp-mfa
- パスワードまたは Google で本人確認した後、既存の TOTP 登録者は認証アプリのコードを入力します。初回の任意登録はメール確認済みかつ未登録のアカウントから、直近の本人確認後に手入力用秘密鍵を表示し、アプリのコードで確定します。
- 確認は Firebase 側で行い、NP POS は認証コードを検証・保存しません。秘密鍵は登録中の画面メモリーのみで扱い、取消・期限切れ・完了・端末ロック・画面を閉じたときに破棄します。外部 QR サービスに送信しません。
- 端末 PIN を忘れた場合でも、登録済み TOTP アカウントでは Firebase の二段階本人確認が完了し、元の UID と確認済みメールが一致するまでリセットしません。
- 紛失・機種変更で認証アプリを使えない場合の本人確認、管理者による安全な MFA 復旧、予備管理者アカウントなどの運用手順を公開前に確定し、隔離したテスト Firebase プロジェクトで確認してください。自動解除・自己解除、SMS、複数方式の追加登録、全ユーザーへの MFA 強制はここでは実装していません。
- テストは合成 SDK と合成アカウントによるものです。実 Firebase サービスでの登録・本人確認、Identity Platform の費用と有効化の検証は別途必要です。

公式 SDK 参照: https://firebase.google.com/docs/reference/js/auth.totpsecret
