# NIGHT pallet 確定実績ファイル契約 v1

本契約はPOSを会計・伝票・確定歩合の正本とし、NIGHT palletを勤怠・給与支給の正本とするための**読取専用エクスポート**です。NIGHT palletとの実接続、認証交換、ID対応表、Webhook、送受信履歴、自動同期は未実装です。

## 入手方法

NP POSの店舗管理者は「メニュー → NIGHT pallet 実績連携ファイル」で営業日範囲を指定してJSONを出力できます。クラウド店舗では認証済み内部API `GET /api/stores/{id}/settlement-facts?start=YYYY-MM-DD&end=YYYY-MM-DD` が最新の保存版を読みます。対象は最大366暦日です。店舗初期化前・管理者権限なし・伝票詳細が欠ける日・集計不一致では出力しません。通信断や未送信操作がある端末での出力もUIで停止します。

## JSON構造

| フィールド | 意味 |
|---|---|
| format / version | `np-pos.night-pallet.settlement-facts` / 1 |
| source | system=`np-pos`、kind=`cloud` または `demo`、storeId、storeRevision（保存版の単調増加整数）、importable |
| semantics | `authoritative-covered-business-dates-replace`（加算禁止） |
| currency / pointsScale | JPY、1000（pointUnits 1000 = 1ポイント） |
| period | 入力範囲 start/end と、実際に記録が存在する coveredBusinessDates |
| totals | 確定売上・会計件数・来店人数・castId別の個人売上/確定歩合/ポイント |
| days | 営業日、締め状態、上記の日別確定合計、tickets |
| tickets | 安定したfactKey、ticketId、ticketNumber、businessDate、settlementRevision（旧形式0）、settledAt、人数、小計・値引き・サービス料・税・税込合計・決済加算、税率別内訳、lineItems、commissionFacts |
| lineItems | factKey、sourceLineId、productId、区分、数量、単価、明細額、値引き、税率bps、作成時刻、castIds。取消明細は除外 |
| commissionFacts | factKey、kind（orderLine / personalSalesAdjustment / ticketAggregate）、sourceId、sourceLineId、castId、personalSalesYen、commissionYen、pointUnits、createdAt。原因となった明細や調整IDで追跡 |
| commissionDetailBasis | 会計時記録 settlementRecorded、計算根拠を照合して復元した旧記録 legacyReconciled、旧伝票のキャスト別集約のみ legacyTicketAggregate |
| cancellations | 取消ID、元ticketId/number、元businessDate、取消会計版、取消時刻、取消モード、実返金日（該当時） |

金額は全て円の整数、税率はbasis points（100 bps = 1%）、時刻はepoch milliseconds（旧記録で不明は null）。営業日はNP POSが記録した営業日を使用し、受入側で時刻から再計算しません。個人売上調整はマイナス値もあります。顧客情報・決済方法・支払明細・給与・キャスト名・理由自由記述は出力対象外です。デモはstoreId/storeRevisionがnull、importable=falseであり、本番取込不可です。

## 受入側の整合性ルール

1. 承認済みの法人/店舗・キャストID対応を用意し、他社/他店舗への誤対応を拒否してください。名称やメールによる自動結合は不可。未知IDは隔離し、取込確定しないでください。
2. storeId と businessDate を範囲キーとし、coveredBusinessDates **だけ**の現在の伝票・歩合を同一トランザクションで置換します。期間内でも存在しない営業日は変更しません。
3. factKeyは名前・価格・時刻に依存しないJSON配列文字列の識別キーです。sourceLineId等が別伝票へ移動する場合は元キーを置換で除去し、新キーを保存します。storeRevisionを日別に保持し、同一版の再取込は冪等、古い版は拒否してください。復元による版の巻戻しが起きた場合は管理者検算と再基準化が必要です。
4. settlementRevisionは会計内容の訂正版です。会計取消は元の営業日・元会計版の削除を意味します。実返金日を給与実績の帰属日に使用しません。取消後に伝票を再会計した場合も現在の tickets を優先し、旧版取消を新会計へ重複適用しません。
5. 日別・期間ごとの伝票合計、castId別歩合の和を totals と照合し、不一致ならコミットしないでください。legacyTicketAggregate は伝票単位の根拠であり、注文配分を推定しないでください。
6. 営業中の日は暫定的な確定実績スナップショットです。締め後の再取込で更新できます。NIGHT palletで給与確定済みの月は支給確定値を上書きせず、別の訂正・翌期調整手続を用意してください。

自動連携の前に、NIGHT pallet側の正本定義・認証・法人/店舗/人物対応・入出力契約・実データを使った双方検算を確定する必要があります。
