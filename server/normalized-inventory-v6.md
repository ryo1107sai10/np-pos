# 在庫台帳の正規化（V6）設計メモ

NEXT-IMPLEMENTATION.md の P0-1（保存の長期拡張）に対する次の段階。
対象は `state.movements`（入出庫履歴）の正規化であり、他の未正規化コレクション
（`cashMovements`、`receivables`、`shifts`、`castAttendance` 等）は対象外。

## なぜ movements が先か

- 注文明細ごとに1件ずつ増え、削除・切り捨てが一切ない。実測約265バイト/件で、
  繁忙店では年約12MBに達し、ライブ上限16MiB（`maxStoreSnapshotBytes`）を
  単独で最初に突破する（1〜2年）。
- 型付き台帳 `np_inventory_items` / `np_inventory_movements` と
  ページ取得 `readInventoryLedger` は既に存在するが、現在は state's copy の
  **射影**であり、正本はライブ状態側に残っている。V6 は正本を台帳側へ移す。
- engine の書込みは先頭への `unshift` のみで、既存レコードの編集・削除はない
  （取消は `reversesId` の相殺レコード追加）。締め履歴（V3）の
  「外部エントリ＋追記専用パス」と同じ形に落とせる。

## 形式（state-storage）

- 前提は V5（項目別保存）まで移行済みの format 3 店舗のみ。それ以外への
  `normalizeInventory` は 409 `inventory-compaction-unavailable`。
- マニフェストの `movements` エントリが外部エントリになる:
  `{name:'movements', external:'inventory-ledger', count:0, reversed:true, bytes, movementCount}`。
  `bytes` は元の配列JSONの正確なUTF-8バイト数、`movementCount` は件数。
  セクション行は書かない。マーカーは V5 のまま（旧コードは外部エントリの
  検証で fail-closed になるため、直接ロールバック非対応は従来どおり）。
- 全量読取り: `np_inventory_movements.payload`（ordinal 昇順＝古い順）を
  再構成し、バイト数と件数を照合してから newest-first に戻す。
- 省略読取り（分割営業）: `movements: []` を返し、`inventoryOmitted` を立てる。
- 追記専用保存: 省略状態からの保存は `appendInventory` を必須とし、
  state.movements には新規レコード（newest-first）だけが入っている前提で
  バイト数を差分加算する。各レコードは id / stockId を持つオブジェクトで、
  バッチ内ID重複は拒否する。既存IDとの重複はDB層の一意制約で検出する。
- 容量: movements のバイト数はライブ16MiBから除外し、専用上限
  `maxInventoryLedgerBytes`（128MiB）で数える。全量表示24MiBの制約は従来どおり
  （全量再構成が必要な読取りは上限超過時に拒否される）。

## 段階

1. **保存層**（本メモと同時）: state-storage の encode/decode/usage 対応と
   単体テスト。DB層はまだ有効化しない。
2. **DB層**: snapshot の全量/省略読取りへの台帳行の供給、保存時の
   セクション書込み停止と追記ステートメント、移行適格性検査
   （`normalizeInventoryLedger(state)` が null の店舗は移行不可）と
   compact 操作、live-scope のゲートと在庫コマンドの制約追加。
3. **バックアップ/復元**: 日次バックアップへの台帳行の含有と復元時の
   再構築（`rebuildInventoryLedger` は既存）、復元ドリルの対象追加。

## 互換性上の注意

- バックアップ形式が台帳行を含むまでは（段階3まで）、V6 店舗のバックアップは
  movements を欠くため、段階2の有効化は段階3と同時か、バックアップ側が
  先行して読める状態にしてから行う。
- `movementLedgerStatements` の compareFields 前方追加判定は全量保存専用。
  追記保存では movementCount をフェンスにした専用ステートメントを使う。

## 段階2の実施記録（2026-12-02）

- スナップショット読取りに台帳行の UNION ブランチを追加（projection フェンス
  一致時のみ、マニフェストの外部エントリがある店舗だけが対象）。通常読取り・
  定期自動延長・ゲスト注文の3経路すべてに配線した。
- 移行操作 `compact-inventory`（POST /ledger/inventory）を追加。所有者のみ・
  閉店中・V5（項目別保存）店舗のみ。事前確認（inspect）にも適合可否と
  件数・容量を出す。管理画面（保存方式パネル）からも実行できる。
- 保存時の台帳整合: 外部化済み店舗ではセクション断片で movements の変化を
  検出できないため、`movementLedgerStatements` は再構成済み state の厳密比較で
  「変更なし／前方追加」を判定し、それ以外は全量再構築へ倒す。
- live-scope（分割営業）は従来どおり movements を全量読む（省略しない）。
  省略読取りと追記専用保存は保存層の機能として残し、将来の在庫省略スコープで使う。
- 検証: 統合テスト `server/inventory-compact.test.mjs` 3件（移行の所有者限定・
  無損失・冪等、移行後の注文追記と台帳整合、V5未満の拒否）。全件 737 件 pass。
## 段階3の実施記録（2026-12-02）

- 日次バックアップ: 外部エントリを持つ店舗に限り、`np_inventory_items` /
  `np_inventory_movements` / `np_inventory_projection` を正本行として含める
  （`inventoryLedgerBackupCondition` でゲート）。非外部化店舗の行は従来どおり
  射影として扱い、バックアップには含めない。
- 復元: 外部化店舗はバックアップの台帳行を decode で照合（バイト数・件数）し、
  projection フェンス（source_revision・supported・movement_count）まで確認して
  そのまま保持する。非外部化店舗は従来どおり state から再構築する。
- 検証: `daily-backup.test.mjs` に V6 往復テストを追加（暗号化バックアップ →
  復元で台帳行・state・projection が完全一致）。全件 738 件 pass。
- これで段階1〜3が揃い、移行操作を実店舗で使う前提条件は満たされた。
  実店舗での実行は所有者の判断と本番切替手順の中で行うこと。
