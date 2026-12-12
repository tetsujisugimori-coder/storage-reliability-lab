# Memo-Nexus 第10次 FM〜FR・固定版証拠
取得経路 GitHub connector, 2026-12-12 11:47 JST以降、独立委任先（Dot Cloud Linux、Node v24.24.0）。実利用データ・製品ページへの書込みゼロ。

旧側は現行公開 main `4237b93735acb62e7e95934348119612c5188bce`／`c37ae017751e7d4300063402a91a7b3b37c30784`。新側として比較可能な製品コードを含む既存 Draft #477 `7d9bc0d18bdea9fec18976fe3319ff0604251538`（HEADをAPIで確認、treeは本調査で未確認）。旧／新 app.js はそれぞれ `0e6468aab3d2bff22ed586b0a622bb4543d8a345`／`11cc1fc8281a8739315bb2cea5dd9aecb7756c87`。SRL近接 #483 `90d6cec5...`、#484 `5d39b97a...`、#485 `32a6948f...` は app.js blobが公開 main と同一であり、新版の製品保存を実装したブランチではない。

|入口|新旧差と根拠|保証・停止条件|
|---|---|---|
|通常、タイマー、強制flush|新側の通常put / その他 readwrite は継続。両版の note-save-foundation.js 同一blob `56f81461221bd9f9e8dbec1805ea61b9d0ddfeb3`|in-process queue。独立証人なし。旧版や共有フォルダーを遮断しない|
|読み込み・初期化・移行・削除|新しい memo-db-schema.js、indexeddb-lifecycle.js版比較 old `54fd6724...` vs new `bf4b4b4e...`、新側 upgrade/abort、別スキーマサポート|失敗で一時隔離にし、原稿取得を意図した製品起動で初期化・移行しない|
|ミラー、ページ離脱、複数タブ|直接 localStorage 更新候補、ワークスペースのコミットと別。両版 BroadcastChannel|通知や命名は権限分離ではない|
|外部フォルダー、同期|local-fs-adapter.js old `c33765c3...` vs new `e356dc1a...`（verifyLocalTarget/targetWriteBlock）、generation/lockモジュール追加|Driveや同期フォルダーの権限はWebオリジンとは別。旧側には新保存パスを共有・再許可しない|
|ZIP入出力、バックアップ、スナップショット、Web Clipper、添付、Codex連携|製品書き出しは通常保存を伴う場合がある。インポートや付帯ストアに別の readwrite 経路がある|既存コピーだけを救済。フォルダー／ZIP／添付／移行を一括で理解する防御は未実装|
|Service Worker・オフライン|旧側の app.js には登録なし。新側 #477 は `offline-startup.js` blob `8c3e4397...` に現ディレクトリーscopeでの `offline-worker.js` 登録（操作による opt-in、L60）あり|同一オリジン別キャッシュ・別DB名を境界にしない。新オリジンのSWとの分離・オフライン復帰、実機を個別に再検証|
|検出候補数|app.js中IDB “readwrite” 25 / 25、localStorage setItem/removeItem/clear 17 / 18、createWritable 1 / 1。テキスト検索のみ|実行時のリフレクション、モジュール内の別経路、ブラウザー／外部プログラムを網羅した証拠ではない|

## 条件付き設計と判定
同一オリジン／同DB、別DB名、別オリジン、独立保存サービス、新オリジン＋独立ライターの順に評価。最初の二つは強制境界ではない。[HTML Standard origins](https://html.spec.whatwg.org/multipage/browsers.html#origins) と [IndexedDB仕様](https://www.w3.org/TR/IndexedDB/) のモデル上は、ブラウザー側の対象は別オリジンで分離されるが、配備・保存復元・共有フォルダー・別アプリの書込みまで同時には解かない。独立サーバーを使う場合は別認証・拒否・誤配備停止、書き込み権限の集中が必要。正式製品接続・未改変の旧版の両側実ブラウザー起動・SW・オフライン・再許可・iPhoneは NOT_TESTED / HOLD。本件では脆弱性の再現、悪用コード、共有権限変更を行っていない。

正常保存の境界試験：両版から直接取得した同一 upstream save queue を Node v24.24.0 のVMで、隔離の合成ライターを使って8/8。通常要求→dirty→保存状態、既完了要求を増分書込みしない、ライター失敗後に成功世代を進めない。製品UI・実IDB・別オリジン権限・本番製品の検証ではない。

提出保留要因：.github/workflows/palette-conflict-integration.yml の unfiltered PR、既存artifact uploadの容量・保持・予算の確証未成立、製品全経路の変更は未検証。既存 main、ワークフロー、運用機のプロファイル・データには触れない。

別担当のGit Data照合：候補 #477 固定 tree 0474dcca0b47d0ea0e3ad98d6024e1ab831276f9。
