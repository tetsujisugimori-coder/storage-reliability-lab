# 実機試験票
端末、OS／ブラウザー版、HTML SHA、Git HEAD/tree、日時、試験箇所、結果、再現手順を記す。
- iPhone：保存したHTMLをSafariで開き、縦横・文字拡大・左右見切れ、A/Bモニターとケース切替を確認。ファイルアプリのプレビューでJavaScriptを実行できなければ閲覧のみ。実IndexedDBは別途認可済みの安全な専用テストオリジンを用意する。通常の家庭内LANのHTTPで実IndexedDB試験済みとはしない。
- Windows／Linux：HTML単体で合成モデル。Python 3でSTART-WINDOWS.cmd、または `sh START-LINUX.sh`。127.0.0.1専用のテストDBでcommit/reopen/abort。実利用データは入力しない。終了Ctrl+C。
- SQLite：`python fb_experiments.py`。合成子プロセスだけを終了する試験。実OS再起動や物理電源断は不要。
- 外部媒体を試す場合は所有者が明示した空きテスト領域のみ。実データ、既存証拠、ユーザー鍵は削除しない。
