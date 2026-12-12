# CY 研究原証拠とEAMの保全状況

実行ID `SRL17-CY-CUSTODY-20261213-01`。ギャラリア Windows Codex Local の `/root/inventory` が `/root` の委任で公開メタデータ・中央規約・既存合成原物を再照合した。

## 第3次 CI 原証拠

| 項目 | 第17次の観測 |
| --- | --- |
| GitHub 原証拠 | Run `48804195710`、Artifact `16534685289`、`srl-synthetic-evidence`。REST API で未失効、3,336 B、SHA-256 `9fc7cede34122a8b90ba9f14274fee870355e3259c57e5ce48588a916719bbaf`、失効日時 2026-12-25 23:37:03 JST を再確認 |
| 既存の原ZIP | 第16次のGitHub直接取得物とDrive直接取得物の既存ファイルを再読取り。各 3,336 B、上記SHA-256、CRC 7/7、全バイト一致 |
| 再取得の範囲 | 第16次は同じ物理端末・所有者資格情報系で別担当が各経路から直接再取得。第17次の本試行は両ローカル原物の再照合とGitHubメタデータ観測 |
| 長期保全・EAM | **HOLD**。当案件の長期用途認定・保存先契約・EAM発効を確認できていない |

[GitHubの原Artifact](https://github.com/tetsujisugimori-coder/storage-reliability-lab/actions/runs/48804195710/artifacts/16534685289) · [第16次の取得・故障履歴](https://github.com/tetsujisugimori-coder/storage-reliability-lab/blob/81296a438ad4e2369769a9988dbe1d3629d4f2f9/research/stage16-by-cn/PREVIOUS-EVIDENCE.md)

## 現行規約と当案件の正式条件

中央 main `40f3ba1bcef283721d8d23163ca833c29c666ebf` / tree `c083338b3fe790e9f9c8c8ca22f6978e6b9ea28c` を確認。v0.5.0 は中央 #43 統合の 2026-12-10 07:48:22 JST から中央の新規審査・規約解釈に適用される。案件別の適用契約と既存判定は採用記録に従って対応付ける。規約は、保持・復元条件が確認済みの本人管理領域の有効な共通契約を再利用できる。

Drive用途別認定 `GPG-DRIVE-LONG-RETENTION-001` は中央 #56 の統合 2026-12-12 20:49:15 JST から有効で、2027-12-31 JST まで。対象は Loading Museum Run `48236119348` の非機密の一般CI原証拠3件と確認済み領域。Storage Reliability Lab の対象Artifactは範囲外。EAMの運用台帳・レビュー連携 #58 は未統合のDraft。

案件の正式保全には、規約版・案件契約、証拠の分類・元実行と固定HEAD/tree、明示された保存場所・資格情報・許可操作・保護・保持期間・容量と復元経路を対応付ける。確定後に対象・承認・取得元を再照合して原物を新規保存し、その新規保存IDの受領票を残す。別担当・別セッションが保存先から直接取得し、元のサイズ・SHA-256・CRC・必要な全バイトを照合する。操作の分離、実効資格情報の分離、障害領域の分離は個別に記録する。正式登録は採用済みのEAM手順に従って行い、公開欄には証拠IDと状態だけを記録する。

[v0.5.0 規約本文](https://github.com/tetsujisugimori-coder/git-preservation-gate/blob/40f3ba1bcef283721d8d23163ca833c29c666ebf/docs/v0.5.0/policy.md) · [採用記録](https://github.com/tetsujisugimori-coder/git-preservation-gate/blob/40f3ba1bcef283721d8d23163ca833c29c666ebf/docs/v0.5.0/adoption.md) · [用途別台帳](https://github.com/tetsujisugimori-coder/git-preservation-gate/blob/40f3ba1bcef283721d8d23163ca833c29c666ebf/docs/v0.5.0/registry.md) · [EAM Draft #58](https://github.com/tetsujisugimori-coder/git-preservation-gate/pull/58)

## 証拠の分類と引継ぎ

| 対象 | 管理上の分類 | 判定・引継ぎ |
| --- | --- | --- |
| 第15・16次の公開コード、設計・報告 | 公開Git管理の通常成果物 | #21・#22と各固定ツリー。別版の原ログや試験バイトを代用しない |
| 第15・16次の固定Git bundle・製品配布ZIP・試験キット | 再現性に必要な原物 | 第16次の配布目録と校合記録あり。案件の正式な長期保全判定はHOLD |
| 第15・16次の独立審査原票・故障原ログ | 重要な原証拠、内部扱い | 第16次負対照 `activation-g1zqmZ` 原票の単体ファイル・独立証拠ZIPの同名メンバー一致。原票ZIPを保持し、所有者向け配布と公開報告を分ける |
| 第17次の候補、bundle、ZIP、原ログ、独立審査 | 各元実行を固定する新規証拠 | 今回の作業完了時にルート担当のSHA-256一覧と実行IDへ紐付け。CY時点の正式保全・EAMはHOLD |
| 現用原稿・添付・設定 | 本人専用保全 | 承認済み実データ取得・退避なし。一般CI証拠の保存先は対象外 |

## 12月22日の予定と R4

- 2026-12-22 10:00 JST の点検予定は継続記録。今回のAutomations閲覧で返った25件に対象ID・対象リポジトリ・該当予定時刻の一致がなかった。Google Calendar primary の 09:55〜10:05 JST は0件。Windowsタスクはアクセス拒否またはパス不成立。実登録・実行主体・対象の対応は **UNKNOWN**。自動実行は新規登録しなかった。本人管理の登録が確認できれば、原ZIPを新しい隔離先へ直接再取得し、発行元、サイズ、SHA-256、CRC 7件、全バイトを照合する。
- R4 は固定 #477・隔離オリジンでの読取り救済オーバーレイとして公開報告を照合。Chromium 9対照の主張と WPE 添付未到達の報告を確認。研究リポジトリのRelease一覧は空、リモートbranch一覧と固定ツリーにR4/第14次の原物を示す一致はなかった。接続済みDriveの関連名、収納先と見られる研究フォルダー内の限定検索にも原物の識別子は現れなかった。所在 **UNKNOWN**、原物照合 **HOLD**。別名・権限外・本人保管の範囲は未確認。[第14次公開報告](https://github.com/tetsujisugimori-coder/storage-reliability-lab/issues/1#issuecomment-7650474779)
