# 第26次 HS・HW 原証拠点検・保全受領票

実行 `SRL26-HW-GALLERIA-01`。委任元 `/root`、取得・保存担当 `/root/custody26`。ギャラリアのWindows Codex Local、2026-12-15 20:48 JST開始。GitHub CLI 2.96.0、Python 3.14.7、GitHub REST API 2022-11-28、Google Driveコネクター。保存先の確定ID、ACLの主体名、資格と短寿命参照、原ZIP本体は本人用域で扱う。現用原稿は範囲外。

## 根拠と対象識別

第25次の報告・承認と第24次追補を直接読戻した。SRL #38 HEAD `05d1a4b74421e9960d415efddf6398b1c66b45fb`、tree `df156eb4358e6d7446f96a477c7c4319a7d2845d`。所有者は第3次原Artifactの認定保全をPASSとし、一括Run原ログZIPと現用EAM登録を別工程に指定した。 [所有者承認](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/38#issuecomment-7733742088) · [第25次固定票](https://github.com/tetsujisugimori-coder/storage-reliability-lab/blob/05d1a4b74421e9960d415efddf6398b1c66b45fb/research/stage25-gw-hj/reports/GW-GX-evidence.md) · [第24次追補](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/37#issuecomment-7715978750)

中央main HEAD `2142ba7f5b03d105547d63f206b7d885c83cc3ff`、tree `41eed6a0fe0f75f600ffc28c0ec7061e177ab51e`をGitHub RESTで確認。v0.5.0に加え、`GPG-CI-LOG-ACQUISITION` v1.0.0はPR #74の統合時刻 2026-12-14 18:48:14 JSTから発効。Drive第2号は2026-12-13 07:15:48 JST発効、2027-12-31 23:59:59 JSTまで。 [中央規約](https://github.com/tetsujisugimori-coder/git-preservation-gate/blob/2142ba7f5b03d105547d63f206b7d885c83cc3ff/docs/v0.5.0/policy.md) · [取得共通標準](https://github.com/tetsujisugimori-coder/git-preservation-gate/blob/2142ba7f5b03d105547d63f206b7d885c83cc3ff/docs/operations/EAM-25-Acquisition-Standard.md) · [Drive認定票](https://github.com/tetsujisugimori-coder/git-preservation-gate/blob/2142ba7f5b03d105547d63f206b7d885c83cc3ff/docs/operations/es-drive-long-retention-002-20261213.md)

Run `48804195710`、attempt 1、suite `131934772780`、workflow `449680712`、唯一のJob `150049984243` synthetic、イベント `pull_request`、SRL PR #8。RunとJobはcompleted/success。GitHub Run HEAD、commit APIのtree、Artifact内`checkout.txt`と一括原ログの実checkoutを照合した。HEAD `c2daa1c8b7fea04b6aac23e1e03d99225345b0aa`、tree `721df9b0bf74a12f4829a7cedb4efb0a8d3cbad9`。 [対象Run](https://github.com/tetsujisugimori-coder/storage-reliability-lab/actions/runs/48804195710) · [試験Workflow固定版](https://github.com/tetsujisugimori-coder/storage-reliability-lab/blob/c2daa1c8b7fea04b6aac23e1e03d99225345b0aa/.github/workflows/srl.yml)

## 原Artifactの失効前点検 PASS

| 照合 | 今回の実測 |
| --- | --- |
| 元配布 | Artifact `16534685289`。公式RESTで20:50:44〜46 JST、HTTP 302→200、Location有。原物3,336 B、SHA-256 `9fc7cede34122a8b90ba9f14274fee870355e3259c57e5ce48588a916719bbaf`、全CRC 7/7。 |
| 認定先の直接再取得 | Drive第2号の認定親から第19次の既存確定名を直接列挙。作成2026-12-13 07:29:57 JST、所有者限定、非共有。20:53 JSTに公式コネクター参照を受領、HTTP 200、GitHub原物との全バイト一致、CRC 7/7、隔離復元後の再読戻し7/7、実checkout一致。別の取得経路を用いた同一担当内照合。第19次・第25次の別担当照合を維持。 |
| 期限 | GitHubメタデータはexpired=false、失効予定2026-12-25 23:37:03 JST。認定先運用保持2027-12-13 23:59:59 JST、提供者保証UNKNOWN。認定先への新規複製0件。 |
| 再点検 | 2026-12-22 10:00 JSTの既存予定を維持。予約の実在はUNKNOWN。認定票全体の次回は2027-03-13 JST。 |

[GitHub取得原票](HW-GitHub-Acquisition.json) · [認定先直接取得原票](HW-Drive-Artifact-Direct.json) · [元Artifact](https://github.com/tetsujisugimori-coder/storage-reliability-lab/actions/runs/48804195710/artifacts/16534685289)

## 一括Run原ログZIPの取得・保存・独立照合 PASS／正式保全 HOLD

attempt 1のGitHub公式REST `GET /actions/runs/48804195710/attempts/1/logs` を既存GitHub CLI資格で20:50:46〜47 JSTに取得した。初回302・Location有、転送200。隔離ローカル域への書込み後の読戻しと受領データが一致した。取得した正式配布原バイトは **10,510 B、SHA-256 `235f2e584963623e7380c9208369ce9f428f707e524dd29f37fc8c686264aa08`、CRC 2/2**。

| 収録 | バイト | CRC32 | SHA-256 |
| --- | ---: | --- | --- |
| `0_synthetic.txt` | 43,698 | `e284777c` | `a02fee23085c43998d99ae4f9212679b282f3f97e57f30e72093e515835ff877` |
| `synthetic/system.txt` | 826 | `ad73b43e` | `a23a75e2ae2349c8178fdaeb538b39c4e2d9ec28b9d7726eb5ea53a8f0e648da` |

固定された公開リポジトリーの合成Jobと全2ファイルの構成から非機密一般CIと分類した。Jobログ169〜170行のHEAD/treeが固定値と一致。資格パターン・メールアドレス等の検査で非マスク該当0、マスク済み表記3。第25次で取得したデコード済みJob本文のUTF-8ハッシュは当該ZIPのJobメンバーと一致する。一括ZIPは公式RESTから別に入手した。Runログ自体の明示的な失効日はUNKNOWN。

Drive第2号の同じ非共有認定領域へ、20:55:44 JSTに一括Run原ログZIPを1件だけ新規保存した。指定親、バイト数、SHA-256、非共有、所有者限定を保存直後のメタデータで読み戻した。運用保持指定2027-12-15 23:59:59 JST、提供者保証UNKNOWN。保存前の容量判断では同一認定の第19次共通容量票（2026-12-13）を再利用した。その後に読み戻した第2号固有の「追加計画時の容量画面」要件については、今回の計画時点では画面を確認していなかった。新たな画面確認はブラウザーの接続ホスト利用不能によりUNKNOWN。原証拠を保持し、現行の容量・適用条件の照合と、この判断時系列の審査まで正式保全確定をHOLDとする。 [保存原票](HW-Drive-Run-Save.json) · [取得原票](HW-GitHub-Acquisition.json) · [公式REST](https://docs.github.com/en/rest/actions/workflow-runs#download-workflow-run-attempt-logs)

別担当 `/root/review26` は20:59:04〜14 JST、本人用受領票の確定IDから公式Driveを別に呼び出し、HTTP 200で別作業域へ直接取得した。GitHub原物と全バイト一致、CRC 2/2、隔離展開と読戻し2/2、実checkout一致。担当・取得操作・作業域は分離。同じギャラリアと所有者資格を用い、別ホスト・別資格での照合はNOT_TESTED。 [独立直接再取得原票](HW-Drive-Run-Independent.json)

## EAMと正式CI

現用EAMへの登録HOLD。隔離候補に証拠種別、Run/attempt、固定HEAD/tree、証拠サイズとハッシュ、保存・照合・復元・保持の各判定を束ねた。現用正本、実効更新権限、承認、既存登録の重複、独立世代下限、照合対象と適用対象の一致は未確認。現用台帳への変更0件。 [候補票](HW-EAM-Staging.json) · [中央隔離試作](https://github.com/tetsujisugimori-coder/git-preservation-gate/pull/75)

正式CIはHOLD。SRL・MemoのActions有効、既定トークン権限readを確認。既存GitHub CLI資格で個人BillingのActions、共有ストレージ、詳細使用量照会は各HTTP 404、CLIは`user` scopeを要求した。現行予算、残額、ストレージ余力、新規実行の証拠保持、明示承認が整うまで正式CIを起動しない。既存Runの再取得はジョブ追加・課金上限変更を伴っていない。 [GitHub公式課金](https://docs.github.com/en/billing/concepts/product-billing/github-actions) · [予算と停止設定](https://docs.github.com/en/billing/how-tos/set-up-budgets)

## 既存共同研究6件の読戻し

固定#38受領票とGitHub RESTの各コメント本文を全件比較し6/6一致。第26次の新規技術成果を別の資料で関連付け、旧投稿を再投稿しない。

| 既存先 | 主題 |
| --- | --- |
| [Calculator Memo #156](https://github.com/tetsujisugimori-coder/calculator-memo/issues/156#issuecomment-7715920082) | 数式・結果・履歴の採取とSSI |
| [Intelligent UI Museum #137](https://github.com/tetsujisugimori-coder/intelligence-ui-museum/issues/137#issuecomment-7715920418) | SSIの試行・遅延結果 |
| [git-preservation-gate #54](https://github.com/tetsujisugimori-coder/git-preservation-gate/issues/54#issuecomment-7715920727) | 独立世代下限、証拠種別とEAM |
| [Execution Trust Lab #17](https://github.com/tetsujisugimori-coder/execution-trust-lab/issues/17#issuecomment-7715921597) | 採取時と実行時の固定証拠 |
| [Codex Orchestration Lab #29](https://github.com/tetsujisugimori-coder/Codex-Orchestration-Lab/issues/29#issuecomment-7715921968) | 独立実行と成果物来歴 |
| [Memo-Nexus #465](https://github.com/tetsujisugimori-coder/memo/issues/465#issuecomment-7715922412) | 無副作用採取と書込み監視 |
