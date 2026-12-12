# 第8次・保存技術実験室の比較試作
第7次 PR #16 固定版 `0f69af6729f558b60b58ce8eb9906b8850c9f549` の `ui/index.html` と `experiments/storage.py` を確認した上で作成。2種類の6層画面、IndexedDBの専用合成データ操作、実SQLiteファイル観測を表示する。正式採用は未決定。

## 開き方
`Storage-Lab-8.html` をブラウザーで開く。合成データのみを専用DBに保存する。環境によってfile URLでIndexedDBを利用できないため、その場合は試験を未実施と扱う。ループバックHTTPでは該当ディレクトリで `python3 -m http.server 8769 --bind 127.0.0.1` を実行し、同じ端末で `http://127.0.0.1:8769/Storage-Lab-8.html` を開く。停止はCtrl+C。iPhone向け静的表示や各実ブラウザーでの動作は未確認。

実SQLiteファイル観測は `python3 sqlite_observe.py > sqlite-observation.json` を実行し、HTMLの入力欄で結果を選択する。SQLite処理は自動削除される隔離一時ディレクトリで合成データを使う。入力したJSONは画面内でのみ処理される。WALとDBのファイル長、排他、プロセス途中終了を記録し、フラッシュや電源断後の永続化を証明しない。未コミット行は書込み側自身の読取り。

## 作業・試験記録
- 実行主体：第8次DX〜DZ試作担当サブエージェント（八兵衛から委任）、Work Cloud、2026-12-12 09:53〜09:55 JST。
- 入力：第7次PR固定版のHTML、SQLite実験、利用説明をGitHubコネクタで取得し確認。第7次自身の実試験を再実施したとの意味ではない。
- Python 3.12.16、SQLite 3.53.1：同梱 `sqlite-observation-workcloud.json` の隔離実ファイル観測に成功。SQLITE_BUSY、子プロセス終了コード67と未コミット行の不在、WAL・DBファイル長の変化を確認。物理媒体・電源断は NOT_TESTED。
- Node.js v24.24.0：画面内JavaScriptの構文検査成功、Pythonコンパイル成功。
- PlaywrightのChromium実行ファイル未導入。システムの `/usr/bin/chromium` も実体 `/usr/lib/chromium/chromium` 不在で起動できず。画面のブラウザー操作、IndexedDB、iPhone、WebKitは NOT_TESTED。独立審査・正式CIは別途必要。
- 復旧先は同一オリジン内の別Object Storeであり、独立保管ではない。旧版と新版の実際のオリジン分離試験は本画面にはない。競合ボタンは故意に古い期待世代を与える制御対照であり、複数タブ競合の実証ではない。
