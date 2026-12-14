# 第25次 独立技術審査書（HA・HE・HF / HG〜HI）
## 判定
合成・研究候補に限定した再実行はPASS。実製品の無副作用採取受入・実機物理IME・現用データ最終世代照合・実媒体保全・現用切替・正式CI・日常利用再開はHOLD。採取候補の最新性、全体完了、復元成立を承認しない。
独立担当 /root/review、委任元 /root。実装担当と分離し、候補バイト列を別の一時ディレクトリに複製して実行した。遠隔GitHubからの別セッション再取得ではない。実データの利用なし。Linux雲上環境 Node v24.24.0/Python 3.12.16/Git 2.56.1。Windowsギャラリアではない。

| 対象 | 固定対象 / 対照 | 独立結果 |
|---|---|---|
| Memo #491基準版 | Git HEAD bc9bda19fdcb74c0ab17ecf11f1e1f0c43c02e67、tree 231f24456cdfcb8d87c6e0f456ec94dcaa196666 | 2081/2084。3失敗は @modelcontextprotocol/sdk 不在という環境要因。回帰全件PASSではない（オフラインnpm ci: ENOTCACHED） |
| 無副作用採取モデル | readonly-snapshot.js eceb58fa76c99be6c37f33540cb432b4a216432ddc3c664a53606d3aa9d7a51b | 23/23 再実行 + 独自4/4、実IDB不可 |
| 採取ZIP層 | snapshot_zip.py e394030976ecc1e1ec68c9563cf88f59b5d78b7bc261696ad20aa9da11bba067 | 8/8 + 統合入口1/1。独自4件中1件でもJS採取→Python実ZIP→読戻し→JS照合 |
| SQLite隔離移行 | isolated_migration.py e627dd5dd45263d3404a6835df573bd9d544e8ac32faf1df69765b3e5b71442b | 18/18 再実行 + 独自5/5、SQLite実DBによる合成 |
| SSI／論理媒体 | ssi.mjs 356ffb3a199dfb0313b7fe7cbe75a106ddccc1f468ee0cb9515d68b2a35304bf | 29/29 再実行 + 独自6/6（証明境界の確認を2件含む。実媒体保証ではない） |
| SSI合成アダプター候補 | adapters.mjs f509f8c9255964f0840c487d9cf2f7d9793f45992f87c34dfe71637dfbf460f0 | 9/9 再実行、製品連携なし |
| GY固定製品ZIP | SRL25-IME-Fixed-491.zip 2d0d97f1596813706904635841336e1567d7130c7f8af73006b5b08c9b77ca19 | ZIP CRC 158/158、152/152 app資産をGit固定オブジェクトとmanifestのSHA-256・全バイト照合。観測スクリプト静的審査。起動／物理IMEは未実施 |

## 独立審査で検出・修正後に確認した点
- GZ: 観測器のcoverageラベルだけで必須項目が欠落していても安定扱いになる設計を差し戻し。修正版では明示スキーマ、editor条件、未宣言revision・不正tagの保留、二つの採取時刻とダイジェストが記録される。独自4対照PASS。
- HD: Python boolの数値等価性により世代trueを受け付け、受領票と移行後SHAが異なる反例、および空レコードで世代99のターゲットが世代1へ降格する反例を再現・差戻し。修正版では厳密型・正準ハッシュ比較・完全初期ターゲット要求が成立。独自対照では別接続のBEGIN IMMEDIATEが、移行元ロック保持中に実際にdatabase is lockedとなること、およびロック解除後の旧元書込みは別DBの移行先に届かないことを検証。
- HH: 非同期ハッシュ中に媒体レコードのbytesを同じオブジェクト内で改変すると、旧版auditはVERIFIED_SIMULATED、直後auditはHOLD_CORRUPTとなる競合を再現。cloneによる不変観測候補・再照合に改修。独自red/green対照でHOLD_CHANGED→HOLD_CORRUPTを確認。
- SSI独自対照における競合時の判定は変化検出HOLD_CHANGEDも適切であり、HOLD_CONFLICTのみに限定しない（テスト期待値を狭く記述した初回のみ1件失敗。実装のPASS水増しではなく、許容された停止判定に基準修正）。
- GY観測器: 固定配信版をrelease endpointで照合、専用新規プロファイル、明示プロキシ/ページリクエスト制限、基準原稿1件をID・revisionで固定、所有者による終了と自動通常終了を区別するよう修正された。スクリプトの実行成立までは未確認。

## 受入を妨げる証明境界
1. 採取のreadonlyは既に開いたDBを受け渡す依存契約。観測器自体が副作用を持たないこと、実ブラウザの同時編集とタブ間整合、IDBトランザクションの実動作は未実証。スナップショットは2時点の同値サンプルにすぎず、間のABA・最終サンプル後の書込みを見逃しうる。local-configを意図的に除外し、他タブの未確定編集・未アクセス添付は完全収録していない。常にlatest=false、migrationReady=falseであり、全原稿最新保全ではない。ZIP照合は受領票とバイト整合を示すだけで真正性や製品復元ではない。
2. SQLiteは合成であり製品IDBと別。元のロックは単一DBの書込みロックで、ファイル差替え、他媒体、切替後の分散コミットを保証しない。初期DBスキーマに依存。captureのdigestはnotes/attachments/generationのみ。救済・receipt行の改変をこのdigestでは検出しない独自境界対照あり（救済別受領票と検証が必要）。ファイルパスのTOCTOU、実媒体・電源断試験は未実施。
3. SSI/媒体: 合成記憶マップと同一ホスト上の独立論理ファイルであり、物理独立・鍵暗号化・長期保持・別環境実復元は未実証。最新世代のauditは過去の保持レコード改変を検出しないことを独自の境界対照で確認。データ・局所下限・独立証人まで全体が一緒に戻ると現在の証拠だけで判別不能。別の現在下限と必要digestが必要。過去の復元履歴と現在の保全／復元可能性は別表示・別判定とする。
4. アダプター候補は合成の契約変換のみ。実イベントの認証・独立証拠の真正性、同一世代内の保存試行ID・順序制御は未実装。競合イベントIDでHOLDを返しても前回受理の保存済み状態は残る契約、遅延queuedが同世代へ再追加される契約を独自確認。製品採用前に歴史的な結果と新しい不整合を視覚的に区別し、試行IDによる照合を追加する必要がある。
5. GYはノートとミラーを別の読み取りサンプルで観測。連続操作の全DBイベント・添付・保存キューの完全追跡ではなく、短時間の変化は見逃しうる。サービスワーカーを無効化するためオフライン再起動を代替しない。Chromium実体がクラウド環境で欠落しており、物理IMEと実DBの同時照合はHOLD。合成トレースも実行していない。
6. 実利用原稿・物理媒体・Cloud・正式CIの証明はこの独立審査の範囲外。

## 原票／再実行手順
- base-regression.tap、dependency-check.txt、log.txt: 基準版をgit archiveで独立展開し、MEMO_SOURCE=$PWD node --test --test-reporter=tap。初回MEMO_SOURCE無しで2065/2084、設定後2081/2084。
- snapshot-rerun.tap、snapshot-zip-rerun.txt、snapshot-package-rerun.tap、snapshot-independent.tap: 候補の別複製でnode --test --test-reporter=tap readonly-snapshot.test.cjs、python3 -m unittest -v snapshot_zip_test、node --test --test-reporter=tap package-roundtrip.test.cjs。snapshot-independent.test.cjsは候補フォルダに独立複製し同じNodeテスト実行。
- migration-rerun.txt、migration-independent.txt: 別複製でpython3 -m unittest -v test_isolated_migration。independent_migration.pyを同じ候補フォルダに複製してpython3 independent_migration.py。
- ssi-rerun.tap、ssi-independent.tap、adapters-rerun.tap: 別複製でnode --test --test-reporter=tap ssi.test.mjs、adapters.test.mjs。ssi-independent.test.mjsをSSID候補フォルダに複製しNodeテスト実行。
- ime-fixed-bundle.txt: ZIPのCRC及び各manifest app資産の固定Gitオブジェクトとの全バイト照合。
- acceptance-matrix.md: HFの受入条件を個別に扱うための判定基準。
