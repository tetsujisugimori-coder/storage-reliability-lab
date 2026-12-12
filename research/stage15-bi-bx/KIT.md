# 第15次の提出物と実験キット

仕様 SRL15-KIT/1、実行群 CL-BI-BX-20261212-A。提出ZIP内は合成データ専用。プロファイル・認証情報・現用原稿・GraphやDriveの保存先の実IDを含めない。

| 提出物 | 収録先 |
| --- | --- |
| 1、2 障害解析・実被害と既存試験台帳 | REPORT.md、MR-11-BI-BK.md、CASE-MATRIX.md |
| 3 全書込み経路 | WRITE-ROUTES.md |
| 4、5 固定環境・対策前後比較 | ZIP の `mr11-kit`、CASE-MATRIX.md |
| 6 候補コード | ローカル Git bundle、Memo-MR11-Windows.zip |
| 7 移行試作 | `mr11-kit/migration.cjs`、MIGRATION-AND-CUSTODY.md |
| 8 救済追加試験 | `mr11-kit/rescue-and-lab.cjs`、CASE-MATRIX.md。固定 #477 コア。第14次R4本体は未取得 |
| 9 独立台帳・最新性 | `latestness.cjs`、MIGRATION-AND-CUSTODY.md |
| 10 Windowsキット | `mr11-kit/START-WINDOWS.cmd` と候補用起動ZIP |
| 11 Linux・iPhoneキット・試験票 | DEVICE-TEST.md、`mr11-kit`、単体HTML |
| 12 保存技術実験室 | Storage-Lab-15.html |
| 13 原ログ | 私用証拠ZIP、公開可の観測は CASE-MATRIX.md |
| 14 独立技術審査 | BW-review.md |
| 15、16 GitHub記録・EAM | ローカル提出の GitHub 記録票、MIGRATION-AND-CUSTODY.md |
| 17 固定版・SHA-256 | RUN-REGISTER.md、配布一覧の SHA256SUMS.txt |
| 18、19 次工程・所有者の作業 | RUN-REGISTER.md |

## Windows

1. 研究キットを新しい非同期ディレクトリへ展開。Python 3.14、Git、Node.js 24、Playwright 1.62.1 と対応するChromiumを用意する。既存の Playwright モジュールは `MR11_PLAYWRIGHT_MODULE` で指定できる。
2. `python mr11-kit/prepare-sources.py`。公開固定PRから読み取り取得し、HEAD/treeを照合して、ローカルbundleの製品候補を適用する。既に作業用ソースがある場合、専用ディレクトリで停止・保持する。
3. `mr11-kit\START-WINDOWS.cmd compare` で試験専用Chromiumを起動。Edge を選ぶ場合は実行前に `MR11_BROWSER=edge` を指定する。別の `crash`、`migration`、`rescue`、`sqlite`、`witness` による単独試験も可能。`crash` は専用Edgeの指定PIDを終了する。
4. `runs` の結果を保存する。既定ブラウザーと通常のプロファイルを起動しない。予約済み保護用ポート 48722 が使用中なら既存サービスの停止を勝手に行わず、試行を停止する。

製品候補ZIPの `START-PROTECTED.cmd` は配布物のマニフェストを照合し、専用ループバックへ配信するのみ。ブラウザー操作・起動は試験用プロファイルを指定するキットで行う。概念模型だけを使う場合は `Storage-Lab-15.html` を開く。

## Linux

新規専用ディレクトリで同じ `prepare-sources.py` を使用できる。Playwright のLinux用 Chromiumを準備後、`node mr11-kit/compare.cjs --candidate --extended`、`node mr11-kit/migration.cjs` により同じ合成対照を実行する。固定候補のPython Windows専用操作とLinuxの通常フォルダー操作はそれぞれ評価する。iPhone向けの操作は [実機票](DEVICE-TEST.md) に従う。
