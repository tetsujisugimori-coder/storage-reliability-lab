# 第3次研究開発 中間報告（AK〜AZ）

基点は第2次 Draft PR #4 の HEAD `d456e6638305fe8eaa823472606da42285c2f7f6`、tree `f3345bc7bc8a597bf7b9bb2096220ae782a516f9`。2026-12-11 時点で一致。第3次は研究試作であり、製品受入・実データ移行・公開・Draft解除・マージは HOLD。各結果の適用範囲は独立に評価する。

| 工程 | 判定 | 根拠・残課題 |
|---|---|---|
| AK | PARTIAL | HEAD/tree 一致。別cloneで第2次合成 Python 20件、Node 25件、SQLite kill 3件を再実行。原成果物全バイト照合・正式保全未完 |
| AL | PARTIAL | [6層候補](model-and-platforms.md)。main制定・所有者正式承認は未了 |
| AM | PARTIAL | 既存第1次台帳を継承。Memo/Calculator の全ページ・全レビュー・コミットの網羅確認未完 |
| AN–AP | BLOCKED | 本体側の別 Draft PR を参照。未取得の場合は未知であり、この文書だけでは保護を提供しない |
| AQ | PARTIAL | model 内に単一プロセスの合成状態モデル。実保存や原子CASではない |
| AR | PARTIAL | 独立性と限界を整理。独立実台帳は未接続 |
| AS | PARTIAL | 状態案を整理。実製品と独立状態検証は未実装 |
| AT | PARTIAL | Work Cloud tmpfs で18条件実行。Windows NTFS・Edge・実SSDは NOT_TESTED。既存 stage2/windows-kit を利用 |
| AU | PARTIAL | 方式比較のみ。実OneDrive試験 NOT_TESTED |
| AV | PARTIAL | 実機試験ページが含まれる場合も実機結果は NOT_TESTED |
| AW | PARTIAL | 実保存アダプターを備えた共通ライブラリ第2次は未完成。合成モデルは製品利用不可 |
| AX | PARTIAL | 展示を含む場合も固定シナリオと実APIの区別が必要。正式公開 HOLD |
| AY | PARTIAL | 指定6共有先読戻し、本体 #476 に共有。独立レビューは対象固定版ごとに必要 |
| AZ | HOLD | 第3次正式CI、原証拠の独立再取得・全バイト照合・復元・保持は未確認 |

## 保存境界
台帳とデータの双方が同時に同じ過去へ戻れば、外部に残った信頼できる観測がない限り内部情報だけで最新性を証明できない。独立台帳はフォルダー名の違いではなく、故障領域・同期経路・認証主体・削除権限・復元経路で評価する。台帳取得不能・古い応答・分岐は UNKNOWN とし現用データの上書きを停止する設計が必要。

## 実行記録
2026-12-11 23:32 JST、Work Cloud Linux 6.18.64、Python 3.12.16、SQLite 3.53.1、Node 24.24.0、Git 2.56.1。実装担当と別の独立審査担当を分離。主担当は stage2/windows-kit/storage_probe.py を /tmp の新規合成領域で実行し、18条件・実行エラー0を記録。/tmp は tmpfs であり実SSDの耐久性試験ではない。[JSON](evidence/work-cloud-process-kill.json) は暫定作業記録であって規約準拠の正式保全済み原証拠とはしない。ケースの見え方の判定と実媒体・電源断は別。

## 共有
既存6件のIssue本文とコメントを読戻し：git-preservation-gate #52、Execution Trust #15、Codex-Orchestration #27、Actions Reliability #18、Calculator Memo #154、memo-nexus-visual #8。Memo本体は `tetsujisugimori-coder/memo`、#476 は visual の代替ではない。Visual Presentation Lab への追加共有は未確認。
