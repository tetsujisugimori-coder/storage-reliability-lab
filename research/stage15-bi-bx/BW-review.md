# 第15次 BW 独立技術審査 · 第16次の参照修正版

第15次の独立審査結果を維持し、ローカル提出の原票参照を復旧しました。原票の実在・SHA-256・第15次ZIP収録有無は [照合票](BY-recovery.json) に記録しました。独立基準の試験コードは実在するローカル原物を回収しました。第15次ZIPには収録されていません。

実行 ID：SRL15-BW-REVIEW-20261212。審査仕様版：BW-1。実施主体は主任から委任された障害解析・審査担当 `/root/incident`。実装・試験ランナー作成・作者試験は別担当。2026-12-12 JST、ギャラリア、Windows Codex Local、Git 2.53.0.windows.1、PowerShell 5.1.26100.10248、Node v24.20.0、Python 3.14.7、Playwright 1.62.1、専用 Chromium 151.0.7922.34 を使用。ブラウザーは試験ごとに新規専用プロファイル、ループバックと拒否プロキシ、Chromium sandbox 有効で実行した。実データ・現用オリジン・通常利用ブラウザープロファイルは試験範囲外。独立性は担当、クローン、観測・再実行に成立。同一PCと共通の承認経路を使った。

## 固定入力・原票の照合

| 対象 | 固定物と確認結果 |
| --- | --- |
| Memo-Nexus 候補 | HEAD `2cce592fc99a67d04a6d93132959a6e44014db99` / tree `f71f70733c5e1503a0ca46324147dacc16a8a1da`。`git clone --no-hardlinks` で別クローン、指定版へdetach、作業ツリーcleanを確認。#477との差分13/13のGit blobと作者側作業ファイルの全バイト比較用SHA-256が一致。[差分ファイル原票](../stage16-by-cn/PREVIOUS-EVIDENCE.md#????) ? `BW-candidate-files.json` |
| 無改変の試験環境 | 独立したGit blob計算で #472 1,002/1,002、#473 1,005/1,005、#477 1,014/1,014。欠損・変更・追加0。全て公開固定ツリーと照合。[固定物照合](../stage16-by-cn/PREVIOUS-EVIDENCE.md#????) ? `BW-fixed-source-check.json` |
| Node回帰 | 固定候補の別クローン上で6ファイルを選択実行し 131/131 PASS、失敗・skipなし。SHA-256 `57747f52f7286880dc22e892dbea79e0c62a08b36e9fc0da91cd218fbcc9fdf5`。[TAP原票](../stage16-by-cn/PREVIOUS-EVIDENCE.md#????) ? `BW-focused-node.tap` |
| SRL 原証拠 | 作者側がGitHubから今回再取得した Run 48804195710 / Artifact 16534685289 とギャラリアの既存取得ZIPを、審査担当がPythonで全バイト比較。双方3,336 B、SHA-256 `9fc7cede34122a8b90ba9f14274fee870355e3259c57e5ce48588a916719bbaf`、CRC 7/7。固定第8次台帳と7件の値まで照合。現ストレージ参照と今回の実行主体の独立条件を取り違えない。正式認定・保持契約・独立した別資格情報での直接復元・EAM登録はHOLD。[第8次保全台帳](https://github.com/tetsujisugimori-coder/storage-reliability-lab/blob/2f1c66f420516da9358633159aaa8da818f44f58/research/stage8-do-ef/evidence/CUSTODY.md) |

## 独立した実行結果

| 実行ID・仕様 | 判定と測定範囲 | 原票 |
| --- | --- | --- |
| `compare-d2Qut1` / SRL15-MR11-BROWSER-1.0 | BO-01 PASS。別ループバックオリジンに保護モードを表示する固定候補と無改変 #472 を配信し、専用ブラウザープロファイルを共用。両側のDB名も同じ。旧側でG2からG1本文・タイトルを再保存した後、保護側の本文、タイトル、添付指紋、削除履歴ストア、revision 2 を別の無製品JSページから比較。正本指紋 `2ad7d1a0c57572f055d15f5966368b42848e6b151b9b6624a55ff3b3b3c3385a` は旧保存直後・ブラウザー再起動後とも一致。同じ実行の対策前実験は起動段階の18秒timeoutでFAIL。DOMContentLoaded前、DBを読む製品スクリプト未準備の観測。巻戻り防御や原因の判定値は未取得。 | [前後比較原票](../stage16-by-cn/PREVIOUS-EVIDENCE.md#????) ? `bw-review-20261212/mr11-kit/runs/compare-d2Qut1/results.json`、SHA-256 `7179c3b0f28d7422dfdf1e49889d4540447e70116408b6a22a1e33803ffa6805` |
| `compare-YDalTf` / SRL15-MR11-BROWSER-1.0 | 前対策の別ポート再試験。主試験と #477 を使う分離正常対照は同じ起動段階のtimeoutで観測点に到達せず、実行FAIL。今回の固定候補の成功原票と別に保持。 | [起動失敗原票](../stage16-by-cn/PREVIOUS-EVIDENCE.md#????) ? `bw-review-20261212/mr11-kit/runs/compare-YDalTf/results.json`、SHA-256 `69617d4234d056a77c24b6cbe28d53d6d85a64d19a43f8b5173af9061b487073` |
| `bw-baseline-dxSQYc` / SRL15-BW-BASELINE/1 | 対策前の独立再構築 PASS。無改変 #472 保存 → 同一試験オリジン・プロファイル・`memo-nexus` DB・原稿IDの #477 保存 → #472 を開き直し、読み出した現行本文の代わりに保持していた旧本文とタイトルを通常入力で再保存。revision 2→4→6。添付は新版で追加したGIF1件のSHA-256が同じ。削除履歴は空で不変。別ページで再起動後の正本指紋 `cd98583c163939b76ab8e5b43570a23ee5b8c778b67deb612425a47ed7c8fe38` を照合。審査用ハーネスは外部通信を拒否するプロキシを使用し、Playwrightのページ横断ルーティングを使わない条件、起動待機26秒、同じ意味の短い合成入力で実施。 | [独立基準原票](../stage16-by-cn/PREVIOUS-EVIDENCE.md#????) ? `bw-review-20261212/mr11-kit/runs/bw-baseline-dxSQYc/baseline.json`、SHA-256 `1b0669b259159465ab0d5b14b2336f363ed64af596788f5917a0ba1ec9911e9d`、[試験コード](../stage16-by-cn/PREVIOUS-EVIDENCE.md#????) ? `bw-review-20261212/mr11-kit/replay-baseline.cjs` |
| `migration-ctf5lB` / SRL15-BR/1 | 8/8 PASS。固定 #477 ソースを合成試験用に作成し、別オリジンで同一Git版の移行エンジンを動作。候補の `backup-workspace/storage.js` は同一バイトで、ディレクトリに候補差分なし。資源照合、切替前のステージ、ページ再ロード後の再試行、重複拒否、ブラウザー再起動後の実active pointer/同じ世代、本文・タイトル・添付実バイト・削除履歴・ソース不変を確認。専用移行領域の確定まで。現用正本化や外部権限引継ぎは範囲外。 | [移行原票](../stage16-by-cn/PREVIOUS-EVIDENCE.md#????) ? `bw-review-20261212/mr11-kit/runs/migration-ctf5lB/migration.json`、SHA-256 `5f625a55bc72b1da48e8c9f27bee202fce51d55da46bbd31178ed458ff503f2e` |
| `rescue-Zeb1RF` / SRL15-BQ-BV/1 | 4/4 PASS。元のR4オーバーレイの取得条件が成立しないため、固定 #477 に存在する救済の読み出しを試験。正常保存後の本文・タイトル・revision・添付のGIFバイト・合成削除履歴、別の個別出力、注入した読み取り権限エラー後の正本不変。単体HTMLを390pxで操作。①旧版ボタンによる合成過去本文、②オリジン分離後の合成確定本文、③移行の保留、④独立下限のHOLDを確認。 | [救済・展示原票](../stage16-by-cn/PREVIOUS-EVIDENCE.md#????) ? `bw-review-20261212/mr11-kit/runs/rescue-Zeb1RF/rescue-and-lab.json`、SHA-256 `cc9b0dc6691a01339bbedcf0ca67a4e351647a34d2e189a2f84fea16c3b364b0` |
| `SRL15-BW-REVIEW-SQLITE-ED25519-20261212` / SRL15-BS/1、SRL15-BT-SQLite/1 | Ed25519合成8/8・隔離SQLite 2/2。真正な旧署名は有効、最新性は証人に依存。証人より高い署名済み世代は下限超過を記録する範囲にとどまる。Windows SQLiteのCOMMIT前に隔離した書込み子プロセスを終了すると旧世代が残り、COMMIT後の終了で新世代が再取得できた。本文・添付ハッシュ・quick_checkを確認。 | [署名原票](../stage16-by-cn/PREVIOUS-EVIDENCE.md#????) ? `bw-review-20261212/BW-latestness.json`、[SQLite原票](../stage16-by-cn/PREVIOUS-EVIDENCE.md#????) ? `bw-review-20261212/BW-sqlite.json` |

移行試験は `ownerQuiescent` と `soleClient` の入力をハーネスから与え、製品のスナップショット排他は実ブラウザーで観測した。エディター終了直後の別の読取では `soleClient:false` が原票に残り、後の完全取得は成功した。容量不足・不参加旧版・端末間・外部フォルダー・保護側の通常エディターへの切替は別受入。

## 受入判断

| 項目 | 審査判定 | 適用範囲 |
| --- | --- | --- |
| G1 巻戻り危険経路の再現 | PASS（限定） | 共有DBの新本文・タイトルが旧内容へ戻る保存と再読取りが、作者と別担当で成立。完全同一ランナーの独立試行では起動失敗があり、別ハーネスで再構築。古い内容の再入力では数値revisionが増える。古い基準を保持したままの競合、全復元経路、実事故の再現は別条件。 |
| G2 無改変旧版の書込み遮断 | PARTIAL | 固定製品の専用ループバック・分離オリジン・正常保存・再起動の条件は独立PASS。旧版を再配置した同一オリジン、移行済み同一ID、外部権限先、多端末の包括保証は未成立。 |
| G3 安全な製品データ移行 | PARTIAL | 隔離世代の移送・照合・中断後再試行・再起動・重複拒否の独立PASS。正常編集DBを移行後の正本として切替えるための条件はHOLD。 |
| G4 本文・タイトル・添付の救済 | PARTIAL | 固定 #477 の既存救済の独立PASS。第14次R4の現物・WPE・実機iPhone・容量不足を今回の結果に含めない。 |
| G5 独立した最新性保証 | UNKNOWN | 合成証人・署名の対照と、実際に独立した耐巻戻り台帳の運用は別条件。 |
| 過去の実被害原因 | UNKNOWN | 対象原稿の事故前後と実操作の対応未取得。[BI/BK](../stage16-by-cn/PREVIOUS-EVIDENCE.md#????) ? `MR-11-BI-BK.md` |
| Windows実機適格性 | PARTIAL | ギャラリアの専用ヘッドレスChromiumとSQLiteの子プロセス終了を確認。通常GUI、再許可、別媒体・同期、実運用条件は別受入。 |
| Linux・iPhone 実機適格性 | NOT_TESTED | 実端末での操作原票なし。 |
| 正式CI・正式長期保全・EAM登録 | HOLD | 既存原証拠の今回の直接取得と全バイト照合のみ。第15次の正式CI、案件別長期保全の認定とEAM登録なし。 |
| MR-11 終了、製品受入・本番公開 | HOLD | 固定試験候補の限定結果。現用保存経路の境界と切替受入未成立。 |
