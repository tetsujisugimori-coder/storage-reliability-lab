# 第30次 JT・JY・KB 正式CI、物理媒体、原証拠の確認

2026-12-17 05:52 JST開始。ギャラリアのWindows Codex Local、委任元 `/root`、担当 `/root/custody26`。GitHub CLI 2.96.0、Python 3.14.7、Google Driveコネクターを使用した。SRL #42のHEAD `971bdad05c9d2ab99dc0bb64c21c44959b438b61`、tree `c8612754434f3f0dd52a8f969851c3f7dc72f14a` とOWNER承認原票をGitHubから確認した。 [第29次固定Draft](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/42) · [第30次移行の所有者承認](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/42#issuecomment-7767357204)

## JT 世代比較・独立保存の準備

05:52:38 JST、通常Windows主体のStorage読取りで、オンライン物理ディスクは内蔵NVMe 1台、ワークスペースは同じシステムディスクのNTFS上と確認した。列挙に見える外付け候補は0台。外付けSSD、新Linux PCの対象識別と独立復元経路は未確定。中央v0.5.0台帳ではVaultの横断運用認定はHOLD、Archiveと同一故障領域だった過去の観測がある。本人用Vaultの現在の対象ボリューム・ACL・容量・暗号化は未確認。 [媒体判定原票](JT-Media-Gate.json) · [中央台帳](https://github.com/tetsujisugimori-coder/git-preservation-gate/blob/2142ba7f5b03d105547d63f206b7d885c83cc3ff/docs/v0.5.0/registry.md)

実原稿の世代比較は、非同期ローカルの承認済み入力を待つ。既存世代と新規退避の各ハッシュ・作成日時・完全性を別記録し、原稿ID・revision、添付実バイトと参照、削除・競合・下書きの収録範囲を照合する。新規退避の取得時点と最新世代の判定も記録する。

1. 初回退避は、所有者が承認したローカル保全先の新規領域を本人用票で特定する。試験の実行者・読戻し担当、実効ACL、対象ボリューム、暗号化と鍵管理、現在容量と予定サイズ、保持責任を確認する。
2. 合成専用の新規領域に固有名1件を排他保存し、flush・同名上書き拒否と既存物不変を確認する。別担当が直接読み戻し、原バイト、SHA-256、CRC、全メンバーの一致を確認する。対象違い、書込み権限・暗号化・容量不明、上書きの必要性で停止する。
3. 独立コピーを認定するときは別物理ディスクまたは承認済み独立機器を識別し、実際の分離、対象への保存、別経路の再取得、隔離復元を記録する。初回ローカル退避と独立媒体への複製は用途と承認を別に確認する。

第29次の合成NTFS排他保存・2世代維持・別プロセス読み戻しは参考記録。第30次は媒体の読取点検を行い、Vault候補の書込み試験と別媒体復元は未実施。 [第29次合成媒体原票](https://github.com/tetsujisugimori-coder/storage-reliability-lab/blob/971bdad05c9d2ab99dc0bb64c21c44959b438b61/research/stage29-ja-jn/custody/JG-Synthetic-Storage.json)

## JY #493の正式CIはHOLD

| 項目 | 確認結果 |
| --- | --- |
| 固定候補 | Memo #493はOPEN/DRAFT。HEAD `238edf8fbab0ea3d59dc89ed38eb3f72cce11115`、tree `d9cdbf4285697f4083b69ba73b9d346089a3b4ad`、基点とコミットの親は #491 `bc9bda19fdcb74c0ab17ecf11f1e1f0c43c02e67`。対象HEADのActions Run・check-runs各0件。 |
| USD 20 | 作業上限。サービスの設定額、上限到達時の停止設定、当月残額、Actionsストレージ空きはUNKNOWN。 |
| 実効読取 | 既存GitHub CLI資格の個人Billing usage・summaryは各HTTP 404。応答は `user` scopeを要求。本人用の設定画面は今回の読取範囲外。 |
| 保持 | 正式リポジトリー保持APIからSRL、Memo-Nexusの現在値と最大許容値が各90日と確認。Workflowと将来の個別Artifact・ログの保持は対象実行の条件で照合する。 |
| 取得経路 | 既存Run `48804195710` attempt 1のArtifact APIと公式attemptログAPIは、今回もHTTP 302→200、原バイト同一性PASS。次回の取得は対象Run・attempt・実checkoutと紐付ける。 |
| 正式実行・採用 | 課金設定・停止・残額・容量の実効確認と対象固定版の個別承認が未成立。Actions起動0件、課金設定変更0件、正式採用HOLD。 |

[CI判定原票](JY-CI-Readiness.json) · [Memo-Nexus Draft #493](https://github.com/tetsujisugimori-coder/memo/pull/493) · [GitHubの使用量API](https://docs.github.com/en/rest/billing/usage#get-billing-usage-report-for-a-user) · [予算と停止設定](https://docs.github.com/en/billing/how-tos/set-up-budgets) · [保持設定API](https://docs.github.com/en/rest/actions/permissions#get-artifact-and-log-retention-settings-for-a-repository)

## KB 認定原証拠の再取得

現行中央main HEAD `2142ba7f5b03d105547d63f206b7d885c83cc3ff`、tree `41eed6a0fe0f75f600ffc28c0ec7061e177ab51e` の中央v0.5.0、原証拠取得標準 `GPG-CI-LOG-ACQUISITION` v1.0.0、Drive認定第2号を確認。認定期限2027-12-31 23:59:59 JST。 [中央規約](https://github.com/tetsujisugimori-coder/git-preservation-gate/blob/2142ba7f5b03d105547d63f206b7d885c83cc3ff/docs/v0.5.0/policy.md) · [取得標準](https://github.com/tetsujisugimori-coder/git-preservation-gate/blob/2142ba7f5b03d105547d63f206b7d885c83cc3ff/docs/operations/EAM-25-Acquisition-Standard.md) · [認定第2号](https://github.com/tetsujisugimori-coder/git-preservation-gate/blob/2142ba7f5b03d105547d63f206b7d885c83cc3ff/docs/operations/es-drive-long-retention-002-20261213.md)

05:54 JST、Run `48804195710` attempt 1の既存非機密原証拠2点を、GitHubの各公式APIから302→200、認定Driveの既存非共有ファイルから200で取得してメモリ内で直接比較した。全バイト、全メンバー目録、CRC、実checkout固定HEAD `c2daa1c8b7fea04b6aac23e1e03d99225345b0aa` とtree `721df9b0bf74a12f4829a7cedb4efb0a8d3cbad9` が一致。 [直接取得原票](KB-Readback.json) · [公開Run](https://github.com/tetsujisugimori-coder/storage-reliability-lab/actions/runs/48804195710)

| 証拠 | 実測と判定 |
| --- | --- |
| Artifact `16534685289` | **認定保全PASS**。3,336 B、CRC 7/7、SHA-256 `9fc7cede34122a8b90ba9f14274fee870355e3259c57e5ce48588a916719bbaf`。GitHub expired=false、失効予定2026-12-25 23:37:03 JST。認定先運用保持2027-12-13 23:59:59 JST。 |
| 一括Run原ログZIP | **同一性PASS、正式保全HOLD**。10,510 B、CRC 2/2、SHA-256 `235f2e584963623e7380c9208369ce9f428f707e524dd29f37fc8c686264aa08`。第26次の別担当直接取得・隔離復元を維持。認定先運用保持指定2027-12-15 23:59:59 JST、元ログ固有の失効日はUNKNOWN。 |

提供者保持保証は両件ともUNKNOWN。一括Run ZIPの保存計画時の容量画面は未観測。現在のGoogle One容量も、既存Drive連携にアカウント容量照会がなく、本人用画面は今回の読取範囲外のためUNKNOWN。正式確定には現行容量と既存例外 `SRL27-IK-EX-48804195710-A1` の判断が残る。現用EAMも正本、実効更新権限、重複と最新世代・独立世代下限、照合対象の一致、個別適用承認が未確定でHOLD。今回の追加原ZIP、外部保存書込み、現用EAM更新は各0件。 [第29次保全原票](https://github.com/tetsujisugimori-coder/storage-reliability-lab/blob/971bdad05c9d2ab99dc0bb64c21c44959b438b61/research/stage29-ja-jn/custody/SRL29-JG-JK-JN.md) · [中央EAM隔離試作](https://github.com/tetsujisugimori-coder/git-preservation-gate/pull/75)
