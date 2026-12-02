# V7: 入出金台帳（state.cashMovements）の型付き正規化

## 対象と現状（2026-12-02 精査）

- `state.cashMovements` は全期間の入出金を保持する配列で、削除・切り捨ては
  一切されない（`getCashMovements(state, date)` が日付で絞るだけ）。
  1件は id・date・at・kind・amount・category・reason・destination・actor を
  持ち、締め時にその日の分が `closedDays` 側にも複製される（複製側は既に
  締め台帳の型付きテーブルに入っている）。
- 在庫台帳（V6）との決定的な違い: **レコードは同 id のまま書き換わる**
  （`amendCashMovement` / `voidCashMovement` が締め後の日でも管理者訂正で
  置換する）。id の集合は追記のみだが、ペイロードは可変。
- 増え方は在庫より緩やか（入出金は 1 日数件〜数十件）だが上限はなく、
  保存のたびにセクション全体を書き直す現行方式の無駄も同じ。

## 設計

V6 と同じ枠組みを踏襲する。

- マニフェスト外部エントリ `{name:'cashMovements', external:'cash-ledger',
  count:0, reversed:false, bytes, movementCount}`（state 配列は古い順のまま
  保持するので reversed は false）。
- 正本テーブル `np_cash_movements (store_id, movement_id, ordinal,
  business_date, recorded_at, kind, payload)` とフェンス用
  `np_cash_projection (store_id, source_revision, ledger_revision,
  format_version, supported, movement_count)`。
- 台帳バイトはライブ上限（16MiB）から外し、専用上限
  `maxCashLedgerBytes = 128MiB` を持つ。
- 保存時の差分判定は再構成済み state の厳密比較で行う:
  変更なし → フェンスの revision 更新のみ。前方一致＋末尾追記 →
  追記分だけ INSERT。**インプレース訂正を含む変更 → cash テーブルだけ
  全量再構築**（件数が在庫より桁違いに少ないため許容する）。
- レコード検証は `docs/cash-ledger.mjs` の `isValidCashMovement` を再利用。
  検証できない店舗は `supported=0` の射影として扱い、外部化は 422 で拒否。
- 読取りは従来どおり decode が `state.cashMovements` を完全再構成する
  （レポート・レジ・会計の既存消費者は無変更）。ページング読取りは対象外。

## 非目標

- 締め時の `closedDays` への複製は残す（締め台帳側の既存形式と訂正経路が
  それに依存する）。重複排除は別課題。
- `readCashLedger` のようなページング API は作らない（消費者は全量前提）。

## 段階

1. 保存層: 外部エントリの encode/decode、検証、上限、利用量表示。
2. 配線: スナップショット読取りへの台帳行供給、保存ステートメント、
   移行操作 `compact-cash`（所有者のみ・閉店中・V5 店舗のみ）、
   inspect の事前確認、保存方式パネルの UI。
3. バックアップ/復元: 外部化店舗のみ台帳行を正本として含め、復元時に
   decode 照合＋フェンス確認をして保持。それ以外は従来どおり再構築。

段階3が入るまで、実店舗では移行操作を実行しないこと（V6 と同じ規律）。

## 実施記録（2026-12-02）

- 段階1（保存層）: `state-storage.mjs` に外部エントリ（reversed:false）と
  専用上限 `maxCashLedgerBytes` を追加。encode 時に対象レコードを
  `isValidCashMovement` で全件検証し、重複 id は拒否する。
  テスト: `state-storage-cash.test.mjs` 6件（外部化・往復・追記/訂正後の
  継続保存・移行拒否・改竄検知・利用量）。
- 段階2（配線）: `server/cash-movement-ledger.mjs`（行変換・差分ステート
  メント・フェンス）、スナップショット3経路への台帳行供給、移行操作
  `compact-cash`（POST /ledger/cash、所有者のみ・閉店中・V5店舗のみ）、
  inspect の事前確認、保存方式パネルの V7 ブロック。
  テスト: `cash-compact.test.mjs` 3件（所有者限定・無損失・冪等／外部化後の
  追記＝増分、訂正・取消＝再構築でも正確に読める／V5未満の拒否）。
- 段階3（バックアップ/復元）: 外部化店舗のみ台帳2テーブルを正本として
  バックアップに含め、復元時は decode 照合＋フェンス確認をして保持。
  テスト: `daily-backup.test.mjs` に V7 往復テストを追加。
- 段階1〜3が揃ったため、移行操作を実店舗で使う前提条件は満たされた。
  実店舗での実行は所有者の判断と本番切替手順の中で行うこと。

## CI 修正記録（2026-12-02）

初回 push の CI（Run #13/#14）が verify:peak で失敗した。原因は D1 の
compound SELECT 項数制限: スナップショット読取りに在庫・入出金の台帳
ブランチを別々に足したことで上限を超えた（`too many terms in compound
SELECT`）。sqlite アダプタの単体テストでは再現しない。
対策: 履歴読取りと同じ「bounded subquery」方式に統一し、両台帳の
ストリームを `server/ledger-read.mjs` の `externalLedgersReadSql` で
1ブランチにまとめた（読取り3経路すべて）。verify:peak は修正後に通過。
教訓: スナップショット SQL に UNION ブランチを足すときは必ず共有サブ
クエリに畳むこと。CI の verify:peak がこの制限の番人。
