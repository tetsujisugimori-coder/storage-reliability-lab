# 正式CI・原証拠保全受領・EAM登録候補

第24次 GS · SRL24-GS-SOURCE-01 · ギャラリアのCodex Local証拠保全担当

## 中央の発効規約と第3次の来歴

2026年12月14日、中央mainのHEAD 2142ba7f5b03d105547d63f206b7d885c83cc3ff、tree 41eed6a0fe0f75f600ffc28c0ec7061e177ab51e をGitHub RESTで特定した。現行保全規約はv0.5.0。原証拠取得共通標準 GPG-CI-LOG-ACQUISITION v1.0.0 は同日18:48:14 JST発効。一括RunログZIPの標準とArtifact原ZIPの取得経路を区別する。 [保全規約](https://github.com/tetsujisugimori-coder/git-preservation-gate/blob/2142ba7f5b03d105547d63f206b7d885c83cc3ff/docs/v0.5.0/policy.md) · [共通標準の発効票](https://github.com/tetsujisugimori-coder/git-preservation-gate/issues/31#issuecomment-7694393479)

Drive第2号 GPG-DRIVE-LONG-RETENTION-002 は2026年12月13日07:15:48 JSTに発効。認定は2027年12月31日23:59:59 JSTまで。運用上の保持は保存日から原則1年以上。第2号の容量条件は70%で注意、85%で分散検討、95%で緊急時以外の新規保存停止。所有者管理の非共有専用領域を用い、認定範囲は分類済みの非機密一般CI原証拠。提供者による保持・削除防止保証はUNKNOWN。現用原稿、本人用録画、重要または分類未確定の原証拠は個別条件で審査する。 [第2号認定票](https://github.com/tetsujisugimori-coder/git-preservation-gate/blob/2142ba7f5b03d105547d63f206b7d885c83cc3ff/docs/operations/es-drive-long-retention-002-20261213.md) · [発効記録](https://github.com/tetsujisugimori-coder/git-preservation-gate/pull/64#issuecomment-7660972641)

## 受領・再取得結果

| 照合 | 判定・根拠 |
|---|---|
| 元Artifact | PASS。GitHub RESTでRun 48804195710 attempt 1、Artifact 16534685289を直接取得。元HEAD c2daa1c8b7fea04b6aac23e1e03d99225345b0aa、tree 721df9b0bf74a12f4829a7cedb4efb0a8d3cbad9。GitHub上の失効は2026年12月25日23:37:03 JST。 [GitHub原ZIP](https://github.com/tetsujisugimori-coder/storage-reliability-lab/actions/runs/48804195710/artifacts/16534685289) |
| 同一性 | PASS。3,336バイト、SHA-256 9fc7cede34122a8b90ba9f14274fee870355e3259c57e5ce48588a916719bbaf、CRC 7/7。第23次の台帳と7件のCRC値が一致。既存ローカル原ZIPとの全バイト比較も一致。 [受領原票](GS-Stage3-source-acquisition.json) |
| 既存の正式保存 | 第19次公開記録でDrive第2号への案件別保存、別担当の直接再取得、全バイト・CRC、隔離復元PASS。第22次と第23次の確認でもこの記録を参照。今回はGitHubと既存ローカルをバイト照合し、Driveでの新規保存は0件。 [第19次 Draft #26](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/26) |
| Drive既存一時コピーの直接読戻し | PASS。最初の完全一致検索は0件。Run番号で取得した案件フォルダーに、第8次台帳と同じ2026年12月12日09:53:39 JST作成の非共有一時コピーを確認。公式コネクターのファイル参照で取得した。初回はTLS証明書検証に失敗し、Windowsの信頼済み証明書を利用する構成でHTTP 200。3,336バイト、指定SHA-256、同じ回にGitHubと照合したローカル原ZIPとの全バイト一致。 |
| 第2号の確定保存物の今回の直接読戻し | NOT_TESTED。第19次の本人用確定保存ID、個別保持期限、保存受領票・別担当照合票が未取得。 |
| EAM | HOLD。既報の状態を読み戻した。正式台帳への反映0件。登録候補に照合結果を記載し、重複・実効更新権限・現用正本・独立世代下限・保存票/照合票競合の確認を待つ。 [第20次判定](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/27#issuecomment-7671090677) · [中央EAM隔離試作](https://github.com/tetsujisugimori-coder/git-preservation-gate/pull/75) |
| 失効前点検 | 2026年12月22日10:00 JSTの既存計画を維持。今回の登録実在はUNKNOWN。保全受領票の取得・本人用保存IDの確認を優先する。 |

## 正式CIと追加証拠

Memo-NexusとSRLでGitHub Actionsの利用可、既定のトークン権限readを確認。第23次の両固定HEADに対応するActions Runの一覧は0件。既存認証で個人Billing usage、Actions使用量とshared-storageの各APIはHTTP 404、現在の資格には指定スコープ要件を示すメッセージが返った。予算上限、残額、超過時停止、アカウント保存容量・保持はUNKNOWNで第24次正式CIはHOLD。本人のBilling画面で対象アカウント／リポジトリ、計測時刻、予算、残額、停止設定、保存容量と当該RunのArtifact保持を読取り、追加ジョブ概算と保全先の適格性を照合する。 [GitHub Actions公式課金資料](https://docs.github.com/en/billing/concepts/product-billing/github-actions) · [予算・停止設定](https://docs.github.com/en/billing/how-tos/set-up-budgets)

新規証拠について、Git成果物・ローカル合成原ログと実原稿等の本人用証拠に別の来歴を持たせる。第23次・第24次の原ログ、試験票、配布物、初回失敗原票を実行単位で固定し、認定先・保持・実効権限が成立した対象から別担当直接再取得と照合に回す。現用台帳反映は現行世代と適用承認の確認後に記録する。
