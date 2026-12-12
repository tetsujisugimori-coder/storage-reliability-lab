# 第8次研究開発報告（途中成果・HOLD）

第7次 PR #16 HEAD 0f69af6729f558b60b58ce8eb9906b8850c9f549 / tree df2c82ec9ad4486834bda36b54716777176d670b に基づく。第7次レビュー引継ぎは [PRコメント](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/16#issuecomment-7640560480) で読戻し確認。第7次HEADに指定の REPORT.md、SHARING.json、配布ZIP、試験原票は確認できず、他の所在を調査中。

## 判定

正式保全 HOLD、EAM正式登録 HOLD、Memo-Nexus製品保護 HOLD、正式受入 HOLD。試作やZIP検査の成功をこれらの成功に置き換えない。第7次の witness 17件はそのディレクトリから `python3 -m unittest -v` で成功。リポジトリルートからの discover では子プロセスが witness を import できず1件失敗したため、実行場所に依存する。製品や第8次に対する試験ではない。

## DO/DP 原証拠

GitHub Actions 48804195710、artifact 16534685289、GitHub直取得 ZIP 3336 B、SHA-256 `9fc7cede34122a8b90ba9f14274fee870355e3259c57e5ce48588a916719bbaf`。Drive案件別フォルダーに暫定コピー（識別子は非公開経路で管理）。2026-12-12 09:53:39 JST 保存。別エージェントによる GitHub・Drive 直接再取得で全バイト一致、7件CRC正常。ただし両エージェントが同じ連携アカウントを使い、独立主体の読取権限は未証明。Drive owner-only、1年以上の保持条件と案件別認定未成立。GPG-DRIVE-TRANSFER-001 は重要原証拠の長期保全を対象外。正式EAM登録は行わない。GitHub失効は2026-12-25 23:37:03 JST。既存ギャラリアとLibraryコピーを削除しない。

## 工程台帳

|工程|到達点|残件|
|---|---|---|
|DO|Drive暫定コピー、原ZIPと比較|長期保全認定・保持|
|DP|別エージェント直接再取得、一致|別主体権限、正式EAM、12/22登録確認|
|DQ|現行ファイルの書込み経路暫定調査|固定HEADによる全経路、旧版到達性|
|DR–DW|第7次の隔離救済・台帳試作を参照|製品接続、旧版遮断、全故障対照、製品保護|
|DX–DZ|限定試作の別ファイルを参照|実ブラウザー・実機・独立審査|
|EA–EC|物理保存と同期の合成UI、試験仕様|実OneDrive・実機、OS状態|
|ED|8プロジェクトへ着手・課題共有、読戻し|第7次配布ZIPのSHARING照合、受領確認|
|EE|第7次の試験17件を所定ディレクトリで再実行|第8次固定版のGitHub独立取得、CI課金と起動条件|
|EF|Draft 提出予定|正式CI原ログ、正式EAM、受入|

## 6層

完全性：Driveコピーと原ZIPの全バイト一致・CRCは限定 PASS。整合性：内部の業務上の意味と来歴の完全性は UNKNOWN。原子性：製品の全書込み経路は NOT_TESTED。永続性：保持1年以上の運用・権限は UNKNOWN。最新性：製品との独立台帳接続は NOT_TESTED。復旧可能性：同一連携アカウントで読取れたが独立主体の復元は UNKNOWN。各層と成果物の状態を独立に維持する。

## 実行記録

統括 `/root`、実装・試験担当 `/root/memo`, `/root/labs`, `/root/physical`、独立検証 `/root/review`、保存 `/root/evidence`、共有 `/root/sharing`。全員 Work Cloud 上の別エージェントだが、別の人間や別アカウントではない。GitHub/Drive connector、git 2.56.1、Python 3.12.16、Node 24.24.0。2026-12-12 09:53–09:55 JST。個別時刻と根拠は各成果・GitHub投稿のタイムスタンプを参照。Windows、Linux実機、iPhone、Actions、OneDrive実接続は未実施。
