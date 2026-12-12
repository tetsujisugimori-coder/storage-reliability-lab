# Windows限定受入A 確認キット

対応する製品、ZIP、研究版と検証原票は、配布フォルダーの SHA256SUMS.txt と固定版記録を参照してください。Windows、Microsoft Edge、Python 3.11以降を使用します。原票を再生成する場合は Node.js と Playwright も必要です。Playwrightのパッケージを別の場所に置く場合は MR11_PLAYWRIGHT_MODULE でその絶対パスを指定できます。

1. 製品ZIPのSHA-256とCRCを確認し、これまで使ったことのない場所に展開します。
2. 保存の確認は `START-MEMO-WINDOWS-17.cmd` を実行し、起動した専用ウィンドウで原稿を新規作成します。合成原稿、合成添付だけを使用します。
3. 添付、タグ、親子のコレクション、検索、ゴミ箱と復元、バックアップを確認します。終了後に同じCMDから起動し、本文・添付・保存状態を確認します。
4. `START-MEMO-WINDOWS-17.cmd --migration` で、別の合成移行ラボを起動します。「合成原稿を開く・再開」、事前移行、旧側の編集、停止、別接続の最終採取、承認、確定の順に試します。そのあと停止を解除し、旧側・新側で編集して、差分照合と別ID救済を確認します。
5. 異常対照は別の合成試験領域を使用します。確定前に停止を解除し、未確定の状態が残ることを確認します。確定中止のボタンで未確定のまま再開し、再試行を確認します。
6. `Storage-Lab-17.html` は単体で開けます。「最終採取から切替まで」の操作は教材模型です。狭幅表示の試験はWindows上で実施しています。iPhoneの実機試験は別票です。

## 機械試験

研究treeから以下を実行します。証拠出力先には毎回新しい絶対パスを指定します。

```powershell
python research/stage17-co-da/kit/windows-source-stop.py <新規Win32証拠フォルダー>
node research/stage17-co-da/kit/exhibit-smoke.cjs
node research/stage17-co-da/kit/windows-a-distribution.cjs <製品ZIPの新規展開先> <新規GUI証拠フォルダー> --visible
node --no-warnings research/stage17-co-da/kit/verify-mnbackup.cjs <照合済み展開先のapp> <読取り承認済みの退避済みファイル> <既知のSHA-256>
```

GUI試験はローカルポート48722を使用します。同ポートが使用中なら、試験を開始する前に占有者を特定してください。現用環境のウィンドウを止めて空ける必要はありません。退避済みファイルの照合では、同梱目録、添付実バイト、原稿と関連データの整合性を確認し、件数と指紋を出力します。保全先の独立性や現用正本の全件取得は別途確認が必要です。製品の正本、外部フォルダー、同期・他端末の判定には、別の承認と受入票が必要です。
