# Windows確認キット 第18次

ギャラリアで使用した環境は Windows 11、Edge 159.0.4402.55、Node.js 24.20.0、Playwright 1.56.1、Python 3.14.7。製品の日常起動試験には Python 3.11以降とEdgeが必要です。機械試験は別途Node.jsとPlaywrightを使います。外部のPlaywrightを使う場合はモジュールの絶対パスを `MR11_PLAYWRIGHT_MODULE` に設定します。

1. 製品ZIPを新品の展開先に解凍し、SHA-256を目録と照合します。合成試験用の `START-MEMO-WINDOWS-18.cmd` から専用Edgeを起動します。
2. 合成原稿を作って保存し、添付、タグ、階層、検索、削除と復元、ZIP出力を試します。専用ブラウザーを通常終了し、同じCMDで読戻します。オフライン起動の用意は専用GUIの設定から行います。
3. `START-MEMO-WINDOWS-18.cmd --migration` から合成移行ラボを開きます。事前移行、停止、別接続の最終照合、承認、確定を試します。停止を解除して双方編集し、監視を開始または再開します。差分を選び、別ID救済と受領票の読戻しを試します。
4. 保存失敗時はタブを開いたまま「ブラウザ保存」の詳細から退避ZIPまたは本文を保存します。ZIPにはボタンを押した時点の本文、タイトル、表示中の添付と当該タブの失敗添付が入ります。既存原稿への自動復元はありません。ZIPと元原稿を保持し、読み戻した本文と添付を安全な新IDの候補にしてください。
5. `Storage-Lab-18.html` は単体で開き、10実験を視覚的に操作できます。実IndexedDBの測定はこのキットで行います。iPhone実機はNOT_TESTEDです。

```powershell
node research/stage18-db-do/kit/readonly-capture-smoke.cjs
node research/stage18-db-do/kit/museum-smoke.cjs
node research/stage18-db-do/kit/editor-rescue-quota.cjs <固定製品ZIPの新規展開先/app> <新規試験原票JSON>
node research/stage18-db-do/kit/windows-a-distribution.cjs <固定製品ZIPの新規展開先> <新規GUI試験フォルダー> --visible
```

可視GUIと容量試験はポート48722を使用するので逐次実行します。利用中の現用ブラウザーを終了してポートを空ける必要はありません。専用のフォルダー許可試験は独立手順に従い、現用データを使いません。

## 読み取り専用採取の位置づけ

`readonly-memo-capture.js` は、既知の同一オリジンとパスを照合し、既存 `memo-nexus` DBの対象ストアを単一のreadonlyトランザクションで取得する試作品です。原稿ミラーと編集中本文は承認2に明記されたときだけオプションで取得します。設定・外部フォルダー・独立最新性は範囲外で、結果のcoverageは常にpartialです。入力欄やデバッグ接続を操作する許可、本人専用出力先と原物の独立照合が揃ってから別実施票を作ります。通常のZIP出力には既知の配信コードで保存処理が含まれます。
