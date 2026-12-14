# GW・GX 独立取得・照合票（公開用）
実行ID SRL25-GX-DIRECT-01／担当 /root/evidence（委任元 /root）／Linux隔離クラウド環境・別作業域（物理ギャラリアではない）／2026-12-15 07:23〜07:25 JST。使用：GitHub・Library・Google Drive連携（版不明）、Python 3.12.16、curl 8.14.1。新規正式CI、実原稿アクセス、保存先変更は0。本人専用保存ID、ACL実値、メールアドレス、認証情報は収録しない。

## GW：PARTIAL
- 所有者承認原票 [#7714790204](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/37#issuecomment-7714790204) をGitHub APIで直接読み戻した。OWNERの投稿、9項目確認。現用アクセス・外部転送・鍵管理・切替・正式CIは個別条件を維持。Draft維持。
- [PR #37](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/37) はOPEN/DRAFT、HEAD 72cadfe4982312c7348e95dcdf9e6342f2e39f0f、Git commit APIのtree 311b584153838bfba4346ac20e54e4545580ac4fを実照合。Memo-Nexus #491もOPEN/DRAFT、HEAD bc9bda19fdcb74c0ab17ecf11f1e1f0c43c02e67。
- 05:57 JSTの正常終了・同一プロファイル再起動・合成原稿1件の画面/内部DB revision 2一致は所有者承認投稿で報告された限定PASS。対象実機の追試原票（固定製品、プロファイル、合成ID、題/本文、終了前後のDBと画面観測の対応）は未取得。PR37、Memo #491の追補を閲覧、Drive・Libraryの該当タイトル検索にも原票の一致なし。独立再照合はHOLD。正常再起動をOS再起動・電源断・強制終了耐性に拡張しない。
- 既存685件・86件は第23次の隔離複製の報告件数のみで、現用件数・最新性はUNKNOWN。

## GX：第3次Artifactの認定先直接再取得、同一性、復元 PASS
| 検査対象 | 観測結果 |
|---|---|
| [Run 48804195710](https://github.com/tetsujisugimori-coder/storage-reliability-lab/actions/runs/48804195710) | attempt 1 / completed / success / pull_request |
| workflow / suite / job | 449680712 / 131934772780 / 150049984243 synthetic success |
| [Artifact 16534685289](https://github.com/tetsujisugimori-coder/storage-reliability-lab/actions/runs/48804195710/artifacts/16534685289) | srl-synthetic-evidence、期限2026-12-25 23:37:03 JST、expired=false（照会時）|
| GitHub HEAD / tree | c2daa1c8b7fea04b6aac23e1e03d99225345b0aa / 721df9b0bf74a12f4829a7cedb4efb0a8d3cbad9 |
| 第19次本人用受領票 | SRL19-EA-Owner-Receipt.jsonを全51行読戻し。GPG-DRIVE-LONG-RETENTION-002、分類は非機密一般CI原証拠、認定済み既存個別保全・別担当照合の記録あり |
| 認定先実効読取・共有 | 受領票の確定保存ID（非公開）から直接公式Drive連携で原ZIP取得。非共有・所有者管理をメタデータ照合。資格分離なし、担当と作業域は分離 |
| 保持 | 運用保持2027-12-13 23:59:59 JST、認定期限2027-12-31 23:59:59 JST。提供者保証はUNKNOWN |
| 容量 | 受領票の2026-12-13 共用枠計測1.94/400 GB、今回追加保存0B。今回の容量画面は再計測なし |
| 新規保存 | 0。既存の第19次認定保存物を再利用。上書き・削除・移動・共有変更なし |
| 原ZIPサイズ | 3,336 B |
| SHA-256 | 9fc7cede34122a8b90ba9f14274fee870355e3259c57e5ce48588a916719bbaf |
| 同一性 | 既存Library原ZIPを別経路で取得し、両方の全バイトをcmp: MATCH。第24次GitHub直接原ZIP取得票及びその全7件SHA/CRCと一致。GitHub現時点のartifact digest/sizeとも一致 |
| 形式・復元 | ZIP中央ディレクトリー・CRC 7/7、隔離展開後全7件バイト読戻し一致。checkout.txtのHEAD/treeをGitHub commit APIおよび実jobログ本文で照合 |
| Jobログ | 公式GitHub連携 job 150049984243 を取得、HEAD/treeがログ169-170行と一致。取得したデコード済み文字列のUTF-8再格納43,698 B、SHA-256 a02fee23085c43998d99ae4f9212679b282f3f97e57f30e72093e515835ff877（原Job配布バイトと同一とは断定しない） |
| 一括Runログ原ZIP | 未取得。Job本文とは別種。GPG-CI-LOG-ACQUISITION v1.0.0の一括RunログZIP取得15項目のPASSに転用しない |
| EAM | 既存登録は未確認、正式反映0、登録HOLD。LibraryのEAM-26-Owner.htmlを全件読戻し、第3段階の限定実用化HOLD・現用台帳非接続および正本/権限残条件の明記を確認。候補は来歴・証拠ID・認定・照合・復元を連結し、本人専用正本／更新承認／最新世代下限／重複確認後に適用 |
| 失効前点検 | 12/22 10:00 JSTの既存計画維持、登録実在はUNKNOWN |

### 原ZIP収録全件
| 名前 | bytes | CRC32 |
|---|---:|---|
| core.tap | 5561 | 5fd143eb |
| sqlite.json | 813 | e4323f9b |
| checkout.txt | 82 | dc9c8e2d |
| browser.json | 1340 | de4cc2af |
| stage2.txt | 2287 | 0da0c955 |
| stage3.txt | 523 | c639b660 |
| versions.txt | 23 | 4558fca8 |

### 判定範囲
中央の [v0.5.0](https://github.com/tetsujisugimori-coder/git-preservation-gate/blob/main/docs/v0.5.0/policy.md)、[認定第2号](https://github.com/tetsujisugimori-coder/git-preservation-gate/blob/main/docs/operations/es-drive-long-retention-002-20261213.md)、[GPG-CI-LOG-ACQUISITION v1.0.0](https://github.com/tetsujisugimori-coder/git-preservation-gate/blob/main/docs/operations/EAM-25-Acquisition-Standard.md) を読戻した。既存認定一般CI Artifactの正式保存・独立再取得・同一性・復元記録の確認は成立。現在の直接再取得は第24次のNOT_TESTEDを解消（第24次の旧判定は改変しない）。EAM現用登録、サービスの保持保証、別資格/障害領域の独立性、一括RunログZIPの保全は別判定。今回は新規保全対象の書込みや正式CIを行わない。実原稿は本処理の対象外。
