# 第23次 FV・FW Edge入力と保存の対照

第22次固定対照 `b902c990a8f5e5a826cfa475db6de7490ced4da7`、tree `f036e9111d5306086e582ad1d2943696a131451c`、配布ZIP SHA-256 `bf9a1a7209fe94c04e9efa5754afd4e2b21208c61a160b23893f8e607584c234`。ギャラリアのCodex Localで新規合成プロファイルを作成。Microsoft Edge 159.0.4402.55、Playwright 1.62.1、Node.js 24.20.0、Python 3.14.7。試験担当 `/root/launch`。ループバック48732。

## 第22次のFI入力失敗を追試

同じ手順の `focus/select` と `Input.insertText` では入力欄が変更されなかった。初期表示のサイズは824×855 CSS px。起動ガードは閉じていたが、`#layoutBackdrop` がタイトル欄と本文欄の中央を覆い、編集欄のフォーカス・入力イベントは記録されなかった。

通常のマウスクリックでパネルを閉じると、両欄の中央が各入力欄に復帰した。Playwrightのキーボード操作で信頼済み入力イベントが発生し、製品の自動保存が開始・確定された。以前のFI原票には当時のヒットテスト・フォーカス記録がなく、今回の再現条件を第22次の現象へ直接結び付ける判断はUNKNOWN。

## 第22次固定対照の結果

実行ID `baseline-b902c99-C`、仕様 `SRL23-FV-FW-EDGE-INPUT/3`、2026-12-14 06:15:18–27 JST。

| 項目 | 判定 | 観測 |
| --- | --- | --- |
| FIのCDP操作 | FAIL | 入力欄がパネルに覆われ、期待値・入力イベントとも未観測 |
|通常のパネル閉鎖 | PASS | ポインター操作後に2つのフィールドが通常の入力対象になった |
| キーボード自動保存 | PASS | 信頼済みキーボード・入力イベントから正本revisionが進行。別ページの新規読み取り専用IndexedDB接続でタイトル・本文ハッシュが一致 |
| 取り消し | PASS | Ctrl+Zで末尾1文字が戻った画面値を、通常自動保存後の別ページ読取りと照合 |
| 長文一括入力 | PASS | Chromiumが発行した信頼済み入力による9,999文字の本文を照合 |
| 表の貼り付け処理 | PASS | 合成DOM ClipboardEvent、製品の表ダイアログ確定、正本のシリアライズ済み表を独立デコード。Windows共有クリップボード操作はNOT_TESTED |
| composition確定前 | FAIL | 確定操作前に生成途中の2文字が既存原稿でcommitされた |
| composition取消前 | FAIL | 取消待ちの追加で6文字がrevision 73に確定。取消後に本文は戻ったが、正本revisionは74になった |
| 入力直後の別原稿選択 | PASS | 新規原稿が選択された後のcommitは入力元のIDを更新。新しい原稿の本文は空、revision 0 |

保存時は `IDBDatabase.transaction` と `IDBObjectStore.put/add` を透過観測し、対象ノートIDとトランザクションのcompleteを記録した。書込みは製品操作のみ。ハーネスは `flushSave()`、`saveCurrentNote()`、直接のDB書込みを呼ばない。通常のキーボード・マウス操作、CDP一括挿入、DOM貼り付けイベント、Chromium compositionプロトコルは別条件。物理キーボードの電気信号、実Windows IME、Windowsクリップボードは観測していない。[Chrome DevTools Input プロトコル](https://chromedevtools.github.io/devtools-protocol/tot/Input/)

## 原票と再実行

- [初回A](evidence/baseline-b902c99-A.json) SHA-256 `fa64970a75924bfab44d5990f00b745e372312373be57e86c3fc8d673b5dd432`。覆われたままの初期入力とクリックタイムアウト。
- [再試B](evidence/baseline-b902c99-B.json) SHA-256 `bb240137e68558dda05dbc7db3bf52f3a060c3da2fde866ec8b36d6196014e0a`。パネル閉鎖で通常入力が成立した対照。取り消しを全バッチで評価した初期オラクル、表セルを本文の平文で検索した初期オラクル、composition確定前保存の観測を保持。
- [固定対照C](evidence/baseline-b902c99-C.json) SHA-256 `2a2dee2dba3092c953af19eebf32318f45845af9c92d1305097e5d667e597d72`。試験コード `edge-normal-input.cjs` SHA-256 `34ee9cad939088fc7b43878c084ad65a23e71380053ff3ce1eea4461bb7b21e4`。同梱の `debug-launch.py`、`edge-startup-proof.cjs` を使用。

固定ZIPをこの実験フォルダー下の未使用先に展開する。環境変数 `SRL23_PLAYWRIGHT_MODULE` に確認したPlaywrightパッケージを指定する。実行引数はNodeスクリプトの後に展開先、ZIP、JSON出力先、完全HEAD、tree、SHA-256。実ブラウザーはZIPの既存ランチャーから新規専用プロファイルで起動する。試験用DevToolsはエフェメラルなループバックに限定。生成したブラウザープロファイルは提出物に含めない。
