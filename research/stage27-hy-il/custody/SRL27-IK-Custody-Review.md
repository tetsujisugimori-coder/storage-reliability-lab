# 第27次 IK 原証拠保持点検・例外審査候補

実行 `SRL27-IK-GALLERIA-01`。2026-12-16 00:03 JST開始。ギャラリアのWindows Codex Local、委任元 `/root`、点検担当 `/root/custody26`。GitHub CLI 2.96.0、Python 3.14.7、公式GitHub REST、Google Driveコネクターを使用した。公開原票には証拠のSHA-256と公開Runを記載し、認定先の確定ID・認証参照・容量実値は本人用域で扱う。

## 承認・発効の確認

SRL #39はOPEN/DRAFT、HEAD `54678960d50272e5b5181485c37e395322ede8eb`、tree `ba09930810486af182dc9885d20841c44a31fc45`。GitHub RESTからOWNERコメント `7738978656` を直接読戻し、11項目の研究方針、原Artifact保全PASS、Run一括ログの容量手続きの審査、現用EAM更新の個別承認境界を確認した。 [第26次固定Draft](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/39) · [第27次移行承認](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/39#issuecomment-7738978656)

中央main HEAD `2142ba7f5b03d105547d63f206b7d885c83cc3ff`、tree `41eed6a0fe0f75f600ffc28c0ec7061e177ab51e`。v0.5.0、取得共通標準 `GPG-CI-LOG-ACQUISITION` v1.0.0と認定Drive第2号を参照。取得共通標準は2026-12-14 18:48:14 JST発効。Drive第2号は2026-12-13 07:15:48 JST発効、2027-12-31 23:59:59 JSTまで。 [中央規約](https://github.com/tetsujisugimori-coder/git-preservation-gate/blob/2142ba7f5b03d105547d63f206b7d885c83cc3ff/docs/v0.5.0/policy.md) · [取得共通標準](https://github.com/tetsujisugimori-coder/git-preservation-gate/blob/2142ba7f5b03d105547d63f206b7d885c83cc3ff/docs/operations/EAM-25-Acquisition-Standard.md) · [認定第2号](https://github.com/tetsujisugimori-coder/git-preservation-gate/blob/2142ba7f5b03d105547d63f206b7d885c83cc3ff/docs/operations/es-drive-long-retention-002-20261213.md)

## 既存物の直接点検

Run `48804195710` attempt 1、suite `131934772780`、GitHubではcompleted/success。HEAD `c2daa1c8b7fea04b6aac23e1e03d99225345b0aa`、tree `721df9b0bf74a12f4829a7cedb4efb0a8d3cbad9`。同じ認定Drive親から該当ファイル各1件、両方の非共有・所有者限定を確認した。Run原ZIPは第26次本人用受領票の確定ID・親IDと照合した。00:05:10〜11 JST、認証済みコネクター参照から2件ともHTTP 200でメモリに直接取得し、第26次に公式GitHub RESTから入手した原物と全バイト照合した。既存物の変更・追加保存・原ZIPの再複製は各0件。 [今回の直接取得原票](IK-Readback.json) · [公開Run](https://github.com/tetsujisugimori-coder/storage-reliability-lab/actions/runs/48804195710)

| 証拠 | 現物・形式・来歴 | 保持・正式判定 |
| --- | --- | --- |
| 原Artifact `16534685289` | 3,336 B、SHA-256 `9fc7cede34122a8b90ba9f14274fee870355e3259c57e5ce48588a916719bbaf`、全バイト一致、CRC 7/7、`checkout.txt`一致。第26次の隔離復元7/7記録を維持。 | 認定保全PASS。GitHub現時点`expired=false`、失効予定2026-12-25 23:37:03 JST、運用保持2027-12-13 23:59:59 JST。 |
| 一括Run原ログZIP | 10,510 B、SHA-256 `235f2e584963623e7380c9208369ce9f428f707e524dd29f37fc8c686264aa08`、全バイト一致、CRC 2/2、Jobログ169・170行の実checkout一致。第26次の別担当直接取得と隔離復元2/2記録を維持。 | 取得・保存・同一性・独立照合PASS。正式保全HOLD。元ログの個別失効日はUNKNOWN、運用保持指定2027-12-15 23:59:59 JST。 |

運用保持と認定有効期間を確認した。2件とも提供者保証はUNKNOWN。認定先の今回の再点検は同じギャラリアと所有者資格を用いた。別ホスト・別資格の独立性は未検証。 [前回保存・独立照合](https://github.com/tetsujisugimori-coder/storage-reliability-lab/blob/54678960d50272e5b5181485c37e395322ede8eb/research/stage26-hk-hx/custody/SRL26-HW-Custody.md)

## 一括Run ZIPの容量手続きと例外審査

| 確認対象 | 判定と根拠 |
| --- | --- |
| 第26次の追加計画時 | `NOT_OBSERVED`。2026-12-15 20:55:44 JSTに保存した際、12月13日の共通容量票を再利用した。認定第2号が定める今回の追加計画時点のGoogle One画面での実測は行っていなかった。既存の第26次受領票と所有者レビューが欠落を明示している。 |
| 第27次時点の現在容量 | `UNKNOWN`。Driveコネクターにアカウント容量照会はなく、Google Oneのブラウザー操作は接続ホスト利用不能。今回、使用量・上限・丸め・計測時刻を確認できなかった。 |
| 複製と維持 | 本人用受領票で同定した1件は読み戻し可能。既存の認定フォルダー、ACL、保存日時を維持し、追加量0 B。 |
| 正式確定 | `HOLD`。現在容量を本人のGoogle One容量画面で読み戻し、対象範囲・使用量・上限・丸め・計測時刻を本人用に記録する。保存当時の欠落は事実として維持し、現行規約に従って当該1件の扱いを例外審査する。最新値が得られた場合も例外審査は別に記録する。 |

例外候補 `SRL27-IK-EX-48804195710-A1`。対象は既存証拠 `SRL26-48804195710-A1-RUNLOG` の1件のみ。取得・独立再取得・保持中の原物は維持する。所有者の追加計画時容量欠落に対する明示判断、保存先認定の適格性・版・有効期間、現時点の容量を照合し、正式確定の適用範囲を固定する。計測不能、認定範囲外、容量閾値の不適合、ACL・原物不一致、例外不承認時はHOLDを維持する。 [中央例外審査票](https://github.com/tetsujisugimori-coder/git-preservation-gate/blob/2142ba7f5b03d105547d63f206b7d885c83cc3ff/docs/operations/general-ci-preservation-exception.md)

## 現用EAM登録

現用登録はHOLD、更新0件。既存の第26次候補2件と現在の点検原票を関連付けた。現用正本・更新権限・既存登録と重複の有無・最新世代・独立世代下限・照合対象と適用対象の一致・適用承認は未確定。Run原ログZIPの正式判定にも依存する。第27次の研究方針承認にある「現用EAM更新は個別承認」を適用する。 [第26次候補](https://github.com/tetsujisugimori-coder/storage-reliability-lab/blob/54678960d50272e5b5181485c37e395322ede8eb/research/stage26-hk-hx/custody/HW-EAM-Staging.json) · [中央隔離試作](https://github.com/tetsujisugimori-coder/git-preservation-gate/pull/75)

現用登録の承認票には、対象証拠ID・固定ハッシュ、本人用正本、実効更新者、照合済み世代・独立下限、作用する項目、単一レコードの追記と復元経路を明記する。既存正本との競合、重複、世代差、権限の変化、承認範囲に不一致があれば停止する。
