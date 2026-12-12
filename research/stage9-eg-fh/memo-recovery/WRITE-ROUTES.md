# Memo-Nexus：第9次 書込み経路台帳（EK〜EP）
読取り固定：公開GitHub `tetsujisugimori-coder/memo` の main HEAD `4237b93735acb62e7e95934348119612c5188bce`、tree `c37ae017751e7d4300063402a91a7b3b37c30784`、`app.js` blob `0e6468aab3d2bff22ed586b0a622bb4543d8a345`。第483/484/485候補は未マージの別固定版で main 観測に読み替えない。第484の合成準備、第485の物理Windows Chrome合成は製品実証ではない。GitHub Connector 読取り・Dot Cloud Node v24.24.0、親から委任された別担当 製品調査担当、2026-12-12 02:23–02:27 UTC。製品実データ読取り・書込みともゼロ。

|入口（固定 app.js 行、別ファイル明記）|保存先／確定・競合処理|最新性と残る経路|
|---|---|---|
|通常・新規 createNote 5635 → putNote 2641、タイマー scheduleSave 8649|IDB notes + tombstones、受領票があれば local-config 等との同一トランザクション。既存保存版・revision確認、保存失敗処理あり|現在のDBに対する競合検出、独立最新性台帳ではない。旧版が同一オリジンを使う場合の強制境界なし|
|離脱 pagehide 18877／hidden 18891|原稿反映、forceFlushDraftMirror、保留タイマーなら saveCurrentNote。完了を保証しない|画面切替だけでも保存が起こり得る。旧タブの観測を読取り専用と見なさない|
|原稿ミラー 4443・4470|localStorage JSON、期限切れは removeItem、通常IDBとは別経路|最新性独立証拠なし／プロファイル巻戻り・同期の共通故障|
|複数窓・リンク改名 602,2697,8600 前後|BroadcastChannel 通知、別DBスナップショット and 局所保存トランザクション|別窓イベントは共有オリジン内、別プロファイル・旧版・再接続の全方位遮断なし|
|Codex連携 2768|notes/tombstones 直接トランザクション（スナップショット）|本体の通常保存だけにガードを付けても別入口が残る|
|メモ一括更新／タグ／分類／添付 4296,6867,2879,2892,2838,2851,17078|対象ストアの readwrite、必要時notes・添付等をまとめる|層別確認要。独立台帳と全入口の結合なし|
|競合救済 note-conflict-store.js 46/91/119/133|競合原稿隔離と手動選択。解決時はnotes/tombstones/recoveryのトランザクション|同一DB内。独立媒体に正本確認しない|
|外部フォルダ 3499/3540/3263,候補復元3845/3864/3891・タグ4018、local-fs-adapter.js 67/140/245/318|File System Access のハンドル・権限、境界/版照合、ローカル設定台帳・リース、外部ファイルへ write/close とIDB|同期や旧版で同じフォルダを再選択・再許可するとオリジンと別の共有経路。OS・他アプリも別故障領域|
|Markdown／JSON／Web Clipper／画像 4630/5462/6244/6317|新規IDB作成、添付のまとめ・補償削除、受領票、localStorageも利用|利用者入力の導線が複数。サーバー側専用ライターひとつに収束していない|
|ZIP復元 4764,4944,4992|差分プレビュー/現保存署名、notes/collections/attachments/tags/tombstones同時IDB更新|以前のZIPの古さを独立して証明しない。日時選択が来歴に勝らない|
|ZIP/外部への書出し 15735,17376,17544|通常ZIP書出しは `flushSave()` を先に呼ぶ。フォルダ選択後に createWritable＋close|製品上のボタンを読み取り専用退避として案内しない。既存ZIP/隔離コピーを入力とする|
|初回／移行／削除 2455/17147/17193, indexeddb-lifecycle.js 26|DBv7の schema upgrade、空の初期化を伴い得る。完全削除は tombstone・添付等も操作|新規作成すら起こさない厳密読取は既存スナップショット専用。製品起動・世代変換を見学と混同しない|
|旧版・オフライン・キャッシュ／Service Worker|固定 main app.js に登録なし、`sw.js` 404、完全な再帰ツリー 976 項目に該当一般名なし|旧配信済みキャッシュ、別パスのService Worker、端末内登録、ブラウザー挙動はUNKNOWN。プロファイルや実機実測なし|
|OneDrive・外部同期|確認した現行保存モジュールにOneDriveが正本となる専用の最新性ゲートなし|OS上の同期された外部フォルダーは再接続あり得る。現実の環境構成はUNKNOWN。|

## 推奨と条件
DB名・世代番号は補助、境界ではない。新専用オリジン（scheme/host/port）の DB＋別プロファイル/テスト用ホスト、既存外部フォルダーを渡さない。製品の新規正本はワンライターに集約し、全入口の同一確定処理と外部の単調な証人を要す。独立証人が利用不能なときは公式コミット拒否・書き出し可能な隔離。既存配信オリジンでの移行・本番・新規同期設定は対象外。以前のWindows合成のみで「未修正製品旧版遮断」PASSを与えない。

## 隔離候補と対照
新規 `research/srl9-migration/{index.html,adapter.js}` のみ。既存ZIPのコピーを別途展開した notes/*.md の明示選択から始め、ブラウザーFileで読取りのみ。本文・原バイトのハッシュ、差分、手動選択、別名JSONへの退避。最新版は常にUNKNOWN。添付付き・別メモ・悪いUTF-8・重複キー・ハッシュ不一致を停止。製品の DB・localStorage・外部ディレクトリに触れない。本文のみでありタグ／添付などの完全復元・導入をしない。Node 24.24.0 Linux、固定の `status-time-utils.js` blob 8a571435…、`local-save-state.js` blob 082a7f47…、`local-markdown.js` blob 17a211f3… から実シリアライザーを直接ロードし合成入力→新アダプターで 12/12。Windows／iPhone、旧版製品の別オリジン書込み、製品書込み統制の一気通貫はNOT_TESTED。

## CIと提出判定
main のワークフロー8件確認。ci.yml は main向けpull_request、push、dispatch。特に palette-conflict-integration.yml はパス/ブランチ/ドラフトフィルターなしの pull_request、Chromium/WebKit 2ジョブ各最大20分。いずれのベースへのDraftでも起動リスク。予算・原証拠経路・起動条件と権限を確定するまで Memo Draft PR作成/更新はHOLD。main・既存ブランチ・実データは一切変更していない。
