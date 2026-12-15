# 第28次 IW 正式CI準備・IZ 原証拠保全

実行 `SRL28-IW-IZ-GALLERIA-01`。2026-12-16 05:11 JST開始。ギャラリアのWindows Codex Local、委任元 `/root`、担当 `/root/custody26`。GitHub CLI 2.96.0、Python 3.14.7、Google Driveコネクターを使用した。保全先の確定ID、認証付き取得参照、容量実値は本人用記録の対象。

第27次Draft #40のHEAD `796e73346af9f37821eec52811cff46924d151de`、tree `4d3cb5c09b03127db97e38686353b78b6b1994a4`、OWNER承認原票 `7748270941` をGitHubから読んだ。中央保全規約v0.5.0、原証拠取得共通標準 `GPG-CI-LOG-ACQUISITION` v1.0.0、Drive認定第2号は中央main HEAD `2142ba7f5b03d105547d63f206b7d885c83cc3ff`、tree `41eed6a0fe0f75f600ffc28c0ec7061e177ab51e` で現行。認定有効期間は2027-12-31 23:59:59 JSTまで。 [所有者承認](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/40#issuecomment-7748270941) · [中央規約](https://github.com/tetsujisugimori-coder/git-preservation-gate/blob/2142ba7f5b03d105547d63f206b7d885c83cc3ff/docs/v0.5.0/policy.md) · [取得標準](https://github.com/tetsujisugimori-coder/git-preservation-gate/blob/2142ba7f5b03d105547d63f206b7d885c83cc3ff/docs/operations/EAM-25-Acquisition-Standard.md) · [認定第2号](https://github.com/tetsujisugimori-coder/git-preservation-gate/blob/2142ba7f5b03d105547d63f206b7d885c83cc3ff/docs/operations/es-drive-long-retention-002-20261213.md)

## IW 正式CIはHOLD

| 項目 | 実測・判定 |
| --- | --- |
| 作業上の課金上限 | ユーザー指示のUSD 20。サービス側の設定額、停止設定、当月残額、Actionsストレージ使用量・空きはUNKNOWN。 |
| Billingの読取 | 個人アカウントのActions・共有ストレージ・詳細使用量は既存GitHub CLI資格でHTTP 404。2026-03-10版のusageとusage summaryでも404、応答は`user` scopeを要求。GitHub予算画面はブラウザー接続ホスト利用不能。 |
| Actionsの実効設定 | SRLとMemo-Nexusは有効、許可範囲`all`、既定トークン権限`read`。公式リポジトリー保持APIの現在値・最大値は両方90日。個別Artifactに設定された実期限は当該個体の `expires_at` を用いる。 |
| 公式原証拠取得経路 | 既存Run `48804195710` attempt 1のArtifact APIと一括元ログの公式attempt APIをギャラリアから実際に呼び、両方302→200、既存GitHub原本と全バイト一致。取得はメモリ内で照合。将来のRunでは当該Run・attempt・checkoutとダウンロードを再照合する。 |
| 実行 | 残額・容量・停止設定と対象固定版の実行に対する個別承認が未確認。今回のCI起動0、課金設定変更0。 |

[IW判定票](IW-Readiness.json) · [公式取得経路の実測](IW-Origin-Route.json) · [GitHub使用量API](https://docs.github.com/en/rest/billing/usage#get-billing-usage-report-for-a-user) · [GitHub予算と停止設定](https://docs.github.com/en/billing/how-tos/set-up-budgets) · [GitHub保持設定API](https://docs.github.com/en/rest/actions/permissions#get-artifact-and-log-retention-settings-for-a-repository)

## IZ 既存認定保全物の再点検

Run `48804195710`、attempt 1、suite `131934772780`、completed/success。checkout HEAD `c2daa1c8b7fea04b6aac23e1e03d99225345b0aa`、tree `721df9b0bf74a12f4829a7cedb4efb0a8d3cbad9`。05:13 JST、認定Drive第2号の既存2件を一意に確認し、非共有と所有者限定を照合した。Run原ZIPの確定IDと親は第26次本人用受領票に一致。両件を公式連携から直接メモリへ取得し、05:15 JSTにGitHubから直接取得した原バイトとも、既存ローカル原本を比較基準として一致を確認した。 [認定先直接読戻し](IZ-Readback.json) · [公式GitHub元配布読戻し](IW-Origin-Route.json)

| 証拠 | 今回の実測 | 期限・正式判定 |
| --- | --- | --- |
| 原Artifact `16534685289` | 3,336 B、SHA-256 `9fc7cede34122a8b90ba9f14274fee870355e3259c57e5ce48588a916719bbaf`、全バイト一致、CRC 7/7、checkout一致。 | 認定保全PASS。GitHubはexpired=false、失効予定2026-12-25 23:37:03 JST。運用保持2027-12-13 23:59:59 JST。 |
| 一括Run原ログZIP | 10,510 B、SHA-256 `235f2e584963623e7380c9208369ce9f428f707e524dd29f37fc8c686264aa08`、全バイト一致、CRC 2/2、checkoutログ169・170行一致。第26次の別担当直接取得・復元2/2も原票で維持。 | 取得・既存保存・独立照合PASS。正式確定HOLD。元ログ個体の期日はUNKNOWN、運用保持指定2027-12-15 23:59:59 JST。 |

今回の点検は同一ギャラリアと所有者資格で実施した。認定物2件の提供者保持保証はUNKNOWN。クラウド書込み、追加原ZIP、権限変更、現用EAM更新は各0件。 [第27次判断票](https://github.com/tetsujisugimori-coder/storage-reliability-lab/blob/796e73346af9f37821eec52811cff46924d151de/research/stage27-hy-il/custody/SRL27-IK-Custody-Review.md)

一括Run原ログZIPの追加計画時の容量画面は2026-12-15に未観測。今回のGoogle Oneアカウント容量照会もブラウザー接続ホスト利用不能とDriveコネクターの容量照会非提供によりUNKNOWN。現在容量が得られた場合も、当時の欠落と既存1件をどう確定するかは `SRL27-IK-EX-48804195710-A1` の例外審査で明示判断する。 [認定第2号](https://github.com/tetsujisugimori-coder/git-preservation-gate/blob/2142ba7f5b03d105547d63f206b7d885c83cc3ff/docs/operations/es-drive-long-retention-002-20261213.md) · [例外審査票](https://github.com/tetsujisugimori-coder/git-preservation-gate/blob/2142ba7f5b03d105547d63f206b7d885c83cc3ff/docs/operations/general-ci-preservation-exception.md)

現用EAMは個別適用承認、実効更新権限、正本、重複確認、最新世代と独立世代下限、読戻し票と追記対象の同一性が未確定。中央EAM統合試作はDraft #75。既存の候補証拠IDを引き継ぎ、現用登録HOLD。 [中央EAM隔離試作](https://github.com/tetsujisugimori-coder/git-preservation-gate/pull/75)
