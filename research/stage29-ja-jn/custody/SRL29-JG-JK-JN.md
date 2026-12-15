# 第29次 JG・JK・JN 保存先・正式CI・原証拠点検

2026-12-16 06:40 JST開始。ギャラリアのWindows Codex Local、委任元 `/root`、担当 `/root/custody26`。GitHub CLI 2.96.0、Python 3.14.7、Google Driveコネクター。SRL #41の第29次移行承認と標準バックアップ優先の所有者方針を直接読戻した。 [所有者承認](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/41#issuecomment-7750671357) · [優先方針](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/41#issuecomment-7750607936)

## JG ローカル保全先の認定はHOLD

| 対象 | 実測・判定 |
| --- | --- |
| ギャラリアの物理ディスク | 管理サンドボックスのStorage CIMは `0x80041003`。06:41 JSTに通常Windows主体の読取りで、オンライン物理ディスク1台、内蔵NVMe、ワークスペースは同じシステムディスク上のNTFSを確認。現在見える外付け候補は0台。 |
| ワークスペース合成保存 | 06:42 JST、非機密の合成ZIPを2世代排他新規保存。ファイルのflush・`fsync`、別プロセスのSHA-256・CRC・全メンバーハッシュの読み戻し、旧世代への上書き拒否と維持がPASS。同じホスト・物理ディスク内の試験。 |
| 本人専用Vault | 本人領域は未接触。現行中央台帳はVAULTを横断的な原証拠運用認定HOLD、ARCHIVEとの同一故障領域の観測ありと記録。過去の合成子項目の作成拒否は当時の主体・パス・サンドボックスの結果。現在のVaultでの実効権限・暗号化・空き・書込み・再取得は未検証。 |
| 独立媒体 | 外付けSSDは現在の列挙に存在せず、別故障領域への保存・復元は未実施。新Linux PCを識別して接続できる承認済み経路は未確認。 |

[JG判定票](JG-Vault-Readiness.json) · [合成保存原票](JG-Synthetic-Storage.json) · [中央公開台帳](https://github.com/tetsujisugimori-coder/git-preservation-gate/blob/2142ba7f5b03d105547d63f206b7d885c83cc3ff/docs/v0.5.0/registry.md) · [過去のVault合成対照](https://github.com/tetsujisugimori-coder/git-preservation-gate/issues/29#issuecomment-7552095930)

### 認定に必要な最小手順

1. 所有者が初回退避に用いる本人専用の対象領域、合成試験の書込み先、実行主体、用途、保持・管理責任を個別に承認する。媒体ID、実効ACL・共有範囲、暗号化と復号鍵の管理者、現在容量と予定サイズを本人用記録へ保存する。初回ローカル候補と独立コピー候補の物理対応を確認する。
2. 指定した合成試験領域に固有名で1件新規保存し、flush・同名拒否・既存物の不変を確認する。別担当が有効な読取り経路から直接再取得し、原バイト、SHA-256、CRC、メンバー目録一致を確認する。アクセス拒否、対象違い、暗号化・空きの不明、上書きの必要性を観測した場合は停止する。
3. 独立コピーは実際の別物理ディスクまたは承認済み独立機器を用い、取り外し・再接続後の識別と隔離復元、保全元との全件照合を実測する。これをローカル退避の記録と併記し、認定と実原稿の保存は各個別承認で確定する。今回の所有者方針では必要な独立コピーの成立を確認し、Cloudと新Linux研究は別に進める。

## JK 正式CI・採用はHOLD

Memo-Nexus #493はOPEN/DRAFT。GitHubのHEAD `238edf8fbab0ea3d59dc89ed38eb3f72cce11115`、tree `d9cdbf4285697f4083b69ba73b9d346089a3b4ad`、基点・親 `bc9bda19fdcb74c0ab17ecf11f1e1f0c43c02e67` が一致した。照会時点のActions Runは0、check-runsも0。

作業上の課金上限はUSD 20。サービス側の予算設定額・停止設定・当月残額・Actionsストレージの空きはUNKNOWN。既存GitHub CLI資格のBilling usageとsummaryはHTTP 404、応答は`user` scopeを要求。予算画面はブラウザー接続ホスト利用不能。SRLとMemo-Nexusのリポジトリー保持設定は現在値・上限とも実測90日。新規Runの保持条件は対象Workflowと個体の設定を照合する。取得経路は下記の既存Runで確認済み。対象固定版への個別起動承認と、サービス側課金および容量条件が未確定。起動0件、課金設定変更0件。 [JK判定票](JK-Fixed-CI-Readiness.json) · [Memo-Nexus Draft #493](https://github.com/tetsujisugimori-coder/memo/pull/493) · [GitHub使用量API](https://docs.github.com/en/rest/billing/usage#get-billing-usage-report-for-a-user) · [予算設定](https://docs.github.com/en/billing/how-tos/set-up-budgets) · [保持設定API](https://docs.github.com/en/rest/actions/permissions#get-artifact-and-log-retention-settings-for-a-repository)

## JN 認定原証拠の最新点検

中央main HEAD `2142ba7f5b03d105547d63f206b7d885c83cc3ff`、tree `41eed6a0fe0f75f600ffc28c0ec7061e177ab51e` の中央v0.5.0、`GPG-CI-LOG-ACQUISITION` v1.0.0、Drive認定第2号を確認した。認定期限は2027-12-31 23:59:59 JST。 [中央規約](https://github.com/tetsujisugimori-coder/git-preservation-gate/blob/2142ba7f5b03d105547d63f206b7d885c83cc3ff/docs/v0.5.0/policy.md) · [取得標準](https://github.com/tetsujisugimori-coder/git-preservation-gate/blob/2142ba7f5b03d105547d63f206b7d885c83cc3ff/docs/operations/EAM-25-Acquisition-Standard.md) · [認定票](https://github.com/tetsujisugimori-coder/git-preservation-gate/blob/2142ba7f5b03d105547d63f206b7d885c83cc3ff/docs/operations/es-drive-long-retention-002-20261213.md)

06:44 JST、GitHubのRun `48804195710` attempt 1のArtifact APIと公式attemptログAPIを、既存資格で各302→200まで読取った。認定Driveの既存原証拠2点も、認定親への所属、ファイルの一意性、所有者限定・非共有、固定SHA-256を確認してからメモリへ直接取得した。2件とも今回の公式GitHub原バイトと全バイト一致。原ZIPの追加複製は0件。 [直接取得原票](JN-Readback.json) · [公開Run](https://github.com/tetsujisugimori-coder/storage-reliability-lab/actions/runs/48804195710)

| 証拠 | 同一性 | 認定保持と判定 |
| --- | --- | --- |
| Artifact `16534685289` | 3,336 B、SHA-256 `9fc7cede34122a8b90ba9f14274fee870355e3259c57e5ce48588a916719bbaf`、CRC・目録7/7、checkout固定HEAD/tree一致。 | 認定保全PASS。GitHub失効 2026-12-25 23:37:03 JST、現在expired=false。運用保持 2027-12-13 23:59:59 JST。 |
| 一括Run原ログZIP | 10,510 B、SHA-256 `235f2e584963623e7380c9208369ce9f428f707e524dd29f37fc8c686264aa08`、CRC・目録2/2、実checkoutログ169・170行一致。 | 取得・既存保存・別担当照合PASS、正式保全HOLD。運用保持指定 2027-12-15 23:59:59 JST、元ログの失効予定UNKNOWN。 |

認定Drive両件の提供者保持保証はUNKNOWN。一括Run ZIPの2026-12-15追加計画時の容量観測は未実施。今回のGoogle One容量はブラウザー接続ホスト利用不能でUNKNOWN。保存時の欠落に対する既存例外票 `SRL27-IK-EX-48804195710-A1` の審査と、認定票に沿う現行容量確認を要する。現用EAMは正本、実効更新権限、重複、最新世代、独立世代下限、照合対象と書込み対象の一致、個別適用承認が未確定でHOLD。外部保存書込み・現用EAM更新は各0件。 [前回の保全票](https://github.com/tetsujisugimori-coder/storage-reliability-lab/blob/796e73346af9f37821eec52811cff46924d151de/research/stage27-hy-il/custody/SRL27-IK-Custody-Review.md) · [中央EAM隔離試作](https://github.com/tetsujisugimori-coder/git-preservation-gate/pull/75)
