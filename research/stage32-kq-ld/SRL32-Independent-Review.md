# 独立技術審査書

担当を分け、ギャラリアのWindows Codex Localで実行した。KQ・LBの独立審査担当はGitHubから第31次の公開固定成果を新規取得し、同じ作業者の既存checkoutとは別にHEAD・tree・Git生blob・CRC・内部目録を照合した。補完経路の製品統合はローカルbundleの別再取得と統合treeの独立再計算を用いた。2,116件の回帰は第31次の合格原票を照合した継承結果。

| 証拠 | 審査対象 | 判定 |
|---|---|---|
| KQ-Independent-Receipt.json | #44本体・補完、ZIPとGit、製品統合候補 | PASS。公開側の製品統合コミット実体は公開APIで取得不能と記録 |
| KR-Synthetic-Before.json | 外付けSSDに合成ZIPを新規作成し、別プロセスで直接読戻し | PASS |
| 媒体の安全な取り外し・再接続と審査担当による読戻し | 物理切離し・同一媒体・合成復元の対応 | HOLD。物理再接続原票待ち |
| KU-KV-KW-Receipt.json | 製品試験担当が固定bundleの隔離Edgeで再実行 | 合成完全復旧32/32、合成全件移行659原稿・77添付、方式B 6/6。追加のコールドオフライン起動FAIL |
| LD-Preflight-Independent.json | 別担当が専用Edgeの起動、展示とJavaScriptなしの表示、合成復元ツールを再実行 | 展示10/10、合成CRC4/4。媒体を使った試験とは区別 |
| LC-Readback.json | 証拠保全担当がGitHubと認定Drive両系統を直接再取得 | 全バイト一致。第3次Artifactの正式保全PASS。原ログの正式保全とEAMはHOLD |
| 実原稿の複製・隔離復元と現用停止 | 各承認と再起動・直接読戻し | HOLD |

同期・外部フォルダー上の現用書込み主体、新Linux側の媒体識別と実復元は別途確認が必要。合成対照は実原稿の最新性・実効停止・正式受入の代替にならない。

## 実行記録

| 担当 | 実行環境とツール | 対象・試行の原票 |
|---|---|---|
| /root | ギャラリア、Windows、PowerShell 7、Python 3、7-Zip 25.01 | KRの試行時刻と方法は各JSON。固定候補の包装はGit生blob |
| /root/review26 | ギャラリア、別担当、Git・Python | KQ原票の開始終了、固定HEAD・tree、試験条件 |
| /root/product26 | ギャラリア、Edge 159.0.4402.55、Node 24.20.0、Playwright 1.62.1 | KW原票の成否、先行失敗、再試行、固定製品tree |
| /root/custody26 | 別担当、Windows Codex Local、GitHubと認定Driveの読取り | LC原票の開始終了、Run・attempt・固定値 |

担当分離は同一ギャラリア内。別物理ホストによる実原稿再取得や復元、正式CIは今回の審査範囲外。
