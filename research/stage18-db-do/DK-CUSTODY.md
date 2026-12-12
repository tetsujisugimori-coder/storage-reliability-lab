# 工程DK 原証拠保全台帳

担当 `/root/custody18`、委任元 `/root`。ギャラリアのWindows Codex Local。

**GitHub原物と既存の一時保管Driveコピーの直接再取得および照合はPASS。案件別の正式保全・EAMはHOLD。** 対象の現用Memo-Nexus原稿、添付、利用中のプロファイルは取り扱っていない。

## 対象と原物照合

| 項目 | 観測 |
| --- | --- |
| 証拠ID | 提案台帳ID `SRL-CI-48804195710-16534685289`。GitHub Actions run `48804195710`、attempt `1`、artifact `16534685289`、`srl-synthetic-evidence` |
| 元実行 | HEAD `c2daa1c8b7fea04b6aac23e1e03d99225345b0aa`、tree `721df9b0bf74a12f4829a7cedb4efb0a8d3cbad9`。GitHub Git APIと原ZIP内のcheckoutが一致 |
| 分類 | 合成試験の非機密・一般CI原証拠。TAP、SQLiteとChromiumの結果、合成CLI対照、固定版・バージョンから成る7ファイルを検査。実原稿や個人識別子、認証情報の混入を観測しなかった。当案件で長期保全を要求する重要原物としてLevel 2の手順を適用 |
| 供給元 | GitHub APIで未失効。失効予定 **2026年12月25日23:37:03 JST**。原バイトを新しい作業領域へ再圧縮せず取得 |
| 既存コピー | 旧ローカル3原物との全バイト一致。Driveの既存一時領域と対象ファイルは接続ツールで非共有表示。現在のDriveメタデータのサイズ・SHA-256が一致。新規に取得した認証済みファイル参照で既存の一時コピーを直接読取り、GitHub実バイトと全バイト一致 |
| 同一性 | 3,336 B、SHA-256 `9fc7cede34122a8b90ba9f14274fee870355e3259c57e5ce48588a916719bbaf`、ZIP CRC 7/7。展開・再圧縮を行わず、別々の新規作業ファイルを保持 |
| 独立性 | 第18次のGitHubとDriveは異なる配信経路、同じWindowsホスト・保全担当・所有者の資格情報系。第16次の別担当直接再取得も確認した。案件指定先への新規正式保存を起点とする独立直接再取得はNOT_TESTED |
| 有効容量と権限 | 既存一時コピーの現時点の読取・ダウンロードは実測。正式保全先の使用量・上限、保持期限、必要な主体の実効権限、提供者保証はUNKNOWN。ユーザーが管理する運用保持と提供者保証は個別条件 |

[GitHub Runと原Artifact](https://github.com/tetsujisugimori-coder/storage-reliability-lab/actions/runs/48804195710/artifacts/16534685289)

## 契約と再開条件

中央 main HEAD `40f3ba1bcef283721d8d23163ca833c29c666ebf` / tree `c083338b3fe790e9f9c8c8ca22f6978e6b9ea28c` を読み戻した。v0.5.0の発効は中央 #43 統合の2026-12-10 07:48:22 JST。中央の新規審査・規約解釈に適用し、案件契約の適用・承認を個別に照合する。中央 #54 の指定コメントは当該原Artifactを特定した連携依頼であり正式認定を付与していない。中央 #56 の認定 `GPG-DRIVE-LONG-RETENTION-001` は2026-12-12 20:49:15 JSTから2027-12-31まで有効。対象はLoading Museumの特定3件。中央 #58 のEAM運用台帳機能は確認時点で未統合のDraft。中央 mainには先行のEAMツールがあり、当案件の本人用台帳・登録承認・受領票の欠如が正式登録の具体的な阻害条件。

1. 中央 #54 で、本Artifactの保存先用途認定または案件別適用記録を確認。原則1年以上の本人管理保持、管理責任者、権限、誤削除防止、容量、復元経路、運用期間と許可操作を有効な案件票で固定する。
2. 既存一時Drive領域の再利用を選ぶ場合は、その領域への本案件の新規保存と保持の可否を明示して承認する。非公開の領域ID・容量実値・権限値は本人用台帳に置く。
3. GitHubの確認済み原物を元に、承認先へ別IDの新規原物としてバイトを保持し、元実行、取得期限、指定先の受領票を記録する。
4. 別担当・別作業領域から保存先の新規IDを直接取得し、原物との全バイト・3,336 B・SHA-256・CRC 7/7を照合する。使った権限主体・環境・同一障害領域の有無を記録する。
5. 承認済み本人用EAMで実保存先の受領票とその直接再取得を登録し、正式保全を独立審査する。

[中央v0.5.0規約](https://github.com/tetsujisugimori-coder/git-preservation-gate/blob/40f3ba1bcef283721d8d23163ca833c29c666ebf/docs/v0.5.0/policy.md) · [中央 #54 の対象依頼](https://github.com/tetsujisugimori-coder/git-preservation-gate/issues/54#issuecomment-7654934397) · [用途別台帳](https://github.com/tetsujisugimori-coder/git-preservation-gate/blob/40f3ba1bcef283721d8d23163ca833c29c666ebf/docs/v0.5.0/registry.md) · [用途認定 #56](https://github.com/tetsujisugimori-coder/git-preservation-gate/pull/56) · [EAM運用Draft #58](https://github.com/tetsujisugimori-coder/git-preservation-gate/pull/58)

## 関連原物の所在と保持

各納品フォルダー名は研究作業ディレクトリからの相対名。製品ZIPとbundleは固定実行・再構築の原物。試験原票と故障原ログはLevel 2を要する重要証拠として扱い、公開用コード・報告は通常のGit管理を継続する。個人情報の混入や非公開属性が未審査のログは外部共有をHOLD。各行の長期保持契約とEAM正式登録は確認できていない。

| 工程 | 固定候補・bundle | 試験原票・故障原ログ |
| --- | --- | --- |
| 第15次 | `delivery/Memo-MR11-Windows.zip`、`memo-mr11.bundle`、`srl-cycle15.bundle` | `SRL15-Local-Evidence.zip`、同梱 `SHA256SUMS.txt` |
| 第16次 | `delivery16/Memo-MR11-Windows-16-candidate.zip`、`memo-mr11-by-cn-release.bundle`、`srl-cycle16-release.bundle` | `SRL16-Local-Evidence.zip`、`SRL16-CM-Independent-Evidence.zip`、`SRL16-Attachment-Fault-Evidence.zip`、`SRL16-Custody-Readback.zip`、`SHA256SUMS.txt` |
| 第17次 | `delivery17/Memo-MR11-Windows-17-candidate.zip`、`memo-mr11-co-da-release.bundle`、`srl-cycle17-co-da-release.bundle` | `SRL17-Fault-and-Raw-Evidence.zip`、`SHA256SUMS.txt`。固定製品ZIPのSHA-256 `56b949e39115bb71c5ee303928c4a437c6fa84dcb8e540ff39d4c5a2e88883eb` を再照合 |

## 12月22日の点検

**2026年12月22日10:00 JSTの実登録はUNKNOWN。** ChatGPT Automationsの返却25件に対象・時間の一致を確認できず、Calendar primaryの09:55〜10:05 JSTも0件。Windowsタスクスケジューラは管理シェルでパス不成立だったため、通常ユーザー側の対象名に限定した読み取り照会を再実行し、対象に該当するタスク0件を観測した。名称表現が異なるタスク、別カレンダー、別実行主体の登録を網羅していない。登録主体・通知先ともUNKNOWN。重複回避のため新規登録を見送った。[手動点検手順](DK-MANUAL-CHECK.md)
