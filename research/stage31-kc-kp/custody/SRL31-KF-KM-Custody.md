# 第31次 KF・KM 物理媒体・原証拠・正式CIの確認

2026-12-17 07:29 JST開始。ギャラリアのWindows Codex Local、委任元 `/root`、担当 `/root/custody26`。GitHub CLI、Python、Windows Storage、Google Driveコネクターを利用した。SRL #43の固定HEAD `5513b353092789d9f9da37831ece1624175d45d0`、tree `4b3ebb4b94acb2dd33d2511b176d76c980048cb8` とOWNER承認原票を照合した。 [第30次固定Draft](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/43) · [第31次移行の所有者承認](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/43#issuecomment-7787658442)

## KF 実原稿の独立転送先はHOLD

| 項目 | 観測と判定 |
| --- | --- |
| 物理対応 | 07:29:54 JST、`Get-Disk`、`Get-Partition`、`Get-Volume`で、オンライン物理ディスクは内蔵NVMeの約1.00 TBが1台。物理識別値は取得でき、システムと作業域のNTFSは同じ物理ディスクに対応した。NTFSの空きは約245 GB。 |
| 外付け2 TB SSD | 今回の列挙に該当候補0台。実機の接続・識別・暗号化・有効なアクセス権と書込み・復元は未検証。 |
| 新Linux PC | 承認済みの端末識別と読取経路は未確認。独立保全先の認定HOLD。 |
| 暗号化と権限 | システムボリュームの `Get-BitLockerVolume` はCIMエラー、`manage-bde -status` も権限拒否。暗号化はUNKNOWN。指定Vault・外部媒体の実効権限は未検証。中央台帳上のVAULT横断保全認定はHOLD。 |
| 合成転送試験 | 新規の空のワークスペース領域に作った2ディレクトリー間で1,338 Bの合成ZIPを排他保存し、flush・`fsync`、全バイト、SHA-256・CRC・全メンバー、別プロセス読戻しを確認。上書き対照は拒否され、既存試験物のバイトは一致。実測範囲は同じホスト・物理ディスク。 |

[媒体判定原票](KF-Media-Readiness.json) · [合成転送原票](KF-Synthetic-Copy.json) · [中央公開台帳](https://github.com/tetsujisugimori-coder/git-preservation-gate/blob/2142ba7f5b03d105547d63f206b7d885c83cc3ff/docs/v0.5.0/registry.md)

### 独立媒体を認定する手順

1. 接続後にシステム媒体と別の物理識別値、バス、容量、ボリューム対応を再照会する。所有者が使用先と専用の空の合成試験領域を指定し、実効権限、暗号化状態と回復鍵の管理、容量・保持を本人用票へ記録する。
2. 合成試料のみを固有名で新規保存し、上書き拒否、直接再取得、SHA-256・CRC・全メンバーおよび隔離復元を照合する。別担当が対象経路で読み戻し、外付けSSDは再接続後の媒体識別も確認する。
3. 媒体認定と実原稿保全の個別承認が成立した後、既存保全世代を維持して新世代として退避する。候補不一致、暗号化や実効権限が未確認、空き不足、既存物への干渉、比較不一致のときは停止する。

## 正式CI・採用の前提はHOLD

| 候補・条件 | 今回の読取り |
| --- | --- |
| Memo #493 OAuth | OPEN/DRAFT。HEAD `238edf8fbab0ea3d59dc89ed38eb3f72cce11115`、tree `d9cdbf4285697f4083b69ba73b9d346089a3b4ad`。 |
| Memo #494 選択救済 | OPEN/DRAFT。HEAD `89bfd039701fe80eb6af1f3f2b5e80aa01fef66e`、tree `b1730e7b44726f1b12444ddb217519f35fbf573b`。 |
| 来歴と実行 | どちらも基点とコミットの親は #491 `bc9bda19fdcb74c0ab17ecf11f1e1f0c43c02e67`。対象HEADのActions Run・check-runsは両候補とも各0件。 |
| 課金と容量 | 作業上限USD 20。GitHubの実効設定額、停止設定、残額、Actionsストレージ容量はUNKNOWN。既存資格による個人Billing usage・summaryは各HTTP 404で `user` scope要求。 |
| 保持と取得 | 公式保持APIはSRL、Memo-Nexusとも現在値90日・許容上限90日。既存Run attempt 1でArtifactと一括原ログの公式取得を再検証した。実行候補ごとの保持条件、実checkout、個別承認が残る。 |

[正式CI判定原票](KM-CI-Readiness.json) · [Memo #493](https://github.com/tetsujisugimori-coder/memo/pull/493) · [Memo #494](https://github.com/tetsujisugimori-coder/memo/pull/494) · [GitHub課金使用量API](https://docs.github.com/en/rest/billing/usage#get-billing-usage-report-for-a-user) · [GitHub予算設定](https://docs.github.com/en/billing/how-tos/set-up-budgets) · [保持設定API](https://docs.github.com/en/rest/actions/permissions#get-artifact-and-log-retention-settings-for-a-repository)

## KM 認定原証拠の再確認

中央main HEAD `2142ba7f5b03d105547d63f206b7d885c83cc3ff`、tree `41eed6a0fe0f75f600ffc28c0ec7061e177ab51e` で、中央保全規約v0.5.0、原証拠取得標準v1.0.0、Drive認定第2号を確認。認定期限2027-12-31 23:59:59 JST。 [中央規約](https://github.com/tetsujisugimori-coder/git-preservation-gate/blob/2142ba7f5b03d105547d63f206b7d885c83cc3ff/docs/v0.5.0/policy.md) · [取得標準](https://github.com/tetsujisugimori-coder/git-preservation-gate/blob/2142ba7f5b03d105547d63f206b7d885c83cc3ff/docs/operations/EAM-25-Acquisition-Standard.md) · [認定第2号](https://github.com/tetsujisugimori-coder/git-preservation-gate/blob/2142ba7f5b03d105547d63f206b7d885c83cc3ff/docs/operations/es-drive-long-retention-002-20261213.md)

07:32 JST、Run `48804195710` attempt 1の既存認定Drive 2点を、認定親・所有者限定・非共有・固定SHAで同定し、直接受領HTTP 200。GitHubのArtifact APIとattemptログAPIから各HTTP 302→200で得た原配布バイトとメモリ内で全バイト比較し、全メンバー目録、CRC、checkout HEAD `c2daa1c8b7fea04b6aac23e1e03d99225345b0aa`・tree `721df9b0bf74a12f4829a7cedb4efb0a8d3cbad9` が一致した。 [直接取得原票](KM-Readback.json) · [公開Run](https://github.com/tetsujisugimori-coder/storage-reliability-lab/actions/runs/48804195710)

| 現物 | 今回の点検 | 判定 |
| --- | --- | --- |
| Artifact `16534685289` | 3,336 B、CRC 7/7、SHA-256 `9fc7cede34122a8b90ba9f14274fee870355e3259c57e5ce48588a916719bbaf`。GitHub expired=false、予定失効2026-12-25 23:37:03 JST。 | 認定保全PASS、運用保持2027-12-13 23:59:59 JST。 |
| 一括Run原ログZIP | 10,510 B、CRC 2/2、SHA-256 `235f2e584963623e7380c9208369ce9f428f707e524dd29f37fc8c686264aa08`。固有失効日はUNKNOWN。 | 取得・既存保存・直接照合PASS、正式保全HOLD。運用保持指定2027-12-15 23:59:59 JST。 |

両件の提供者保持保証はUNKNOWN。Run ZIPの追加計画時の容量観測は未実施、Google One現在容量も既存連携の取得範囲に含まれずUNKNOWN。現行容量確認と既存例外 `SRL27-IK-EX-48804195710-A1` の審査が残る。現用EAMの正本・重複・実効更新権限・最新世代と独立世代下限・照合対象一致・個別承認は未確定でHOLD。今回の外部書込み、追加原ZIP、正式CI起動、現用EAM登録は各0件。 [第30次保全票](https://github.com/tetsujisugimori-coder/storage-reliability-lab/blob/5513b353092789d9f9da37831ece1624175d45d0/research/stage30-jo-kb/custody/SRL30-JT-JY-KB.md) · [中央EAM隔離試作](https://github.com/tetsujisugimori-coder/git-preservation-gate/pull/75)
