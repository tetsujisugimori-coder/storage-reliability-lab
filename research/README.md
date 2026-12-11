# Storage Reliability Lab 第1次研究

合成データ専用。Memo-Nexusのアプリや保全原本へのアクセスを必要としません。

- **PCのブラウザー**で [index.html](index.html) を開くと、巻き戻り・競合・中断・同期の模擬比較を操作できます。ブラウザーが直接ファイルのWeb Cryptoを許可しない場合は試験票のlocalhost起動を使用してください。
- **実IndexedDBの2タブ試験・iPhone**は [端末確認票](docs/device-sheet.md) の起動条件に従います。
- **研究者**は [Memo監査](docs/memo-audit.md)、[基礎研究・環境・原証拠](docs/research.md)、[課題台帳](data/topics.json)、[保存共通契約](data/save-contract.json) を参照してください。
- **再試験**はこのディレクトリで `node --test tests/storage.test.cjs`、`python3 tests/sqlite-faults.py` を実行します。ブラウザー試験はPlaywrightが必要です。必要に応じ `SRL_PLAYWRIGHT_PATH` と `SRL_CHROMIUM` で既設環境を指定します。
- **更新**は `python3 tools/build-portal.py` でソースを単一HTMLへ組み込みます。HTML直開きには標準ブラウザーを使用します。

試作品は1データセット・合成テキスト・単一先頭を扱います。トランザクションは IndexedDB のstate内の `current/previous/blocked/pending` に限定し、原稿退避を別取引で先行させます。原稿IDは1試行につき一意。退避は更新せず、容量・保存期間の管理は試作外。最新版判定の信頼できる外部記録は合成入力です。保存確定時に検証保留を同時記録します。読戻しと解除が失敗しても、当該の状態が残る限り新しい保存を拒否します。実験UIの「保留中の保存を再照合」は同タブの以前の操作結果が必要です。結果を受け取る前の終了や破損停止時は原稿救済・別の照合経路が必要です。保存API、読戻し、再起動、実媒体、同期の保証は各試験記録を参照してください。
