# 第23次 Memo-Nexus Edge入力・保存・再起動の検証

## 最終固定版の再実行

HEAD `bc9bda19fdcb74c0ab17ecf11f1e1f0c43c02e67`、tree `231f24456cdfcb8d87c6e0f456ec94dcaa196666`、最終Windows ZIP SHA-256 `0a01a3e51ee050705541787458cd501ba4e199945b42b1515308a2fecbbf1883`。ギャラリア Codex Local、`/root/launch`、Edge 159.0.4402.55、Playwright 1.62.1、Node.js 24.20.0、Python 3.14.7。127.0.0.1:48735、新規の試験専用Edgeプロファイル、2026-12-14 06:26:32–47 JST。

- 仕様 `SRL23-FV-FW-EDGE-INPUT/5` は10項目PASS。入力、Ctrl+Z、長文、合成DOM貼り付け、Chromium composition確定・取消、直後の原稿切替、実トランザクション中止と論理QuotaExceededErrorによる障害を追試した。未確定のcompositionは保存せず、確定後のrevision 72を取消後も維持。両障害で正本を維持し、47バイトと44バイトの編集内容を救済ファイルに照合。製品の再試行操作でrevision 47と91を確認。第22次FIを模した入力前対照は想定どおり、パネル表示中に入力できずFAIL。 [原票 `final-bc9bda1-EdgeA`](evidence/final-bc9bda1-EdgeA.json) SHA-256 `0bf35c929dcc38b159f9765b8ec4a8d86a3e86b04cd6a7dd4023af9fe0c022de`、[ランチャーログ](evidence/final-bc9bda1-EdgeA.log)。
- 仕様 `SRL23-FV-FW-EDGE-RESTART/1` はPASS。通常・オフラインとも同一プロファイルの本文・タイトル・revision 113を読戻した。オフラインHTTP接続はECONNREFUSED、固定Workerが編集画面を制御した。両ランチャー終了コードは0。 [原票 `final-bc9bda1-restart-EdgeA`](evidence/final-bc9bda1-restart-EdgeA.json) SHA-256 `075364f1e6f599df6ca74e595a96ca04db7641c30ddee7685c2f12d9eef3338c`、[通常ログ](evidence/final-bc9bda1-restart-EdgeA-relaunch.log)、[オフラインログ](evidence/final-bc9bda1-restart-EdgeA-offline.log)。

- 別の新規専用プロファイルで、タグの登録・付与・解除とPDFの追加・読戻し・削除を06:29:39–54 JSTに追試しPASS。PDFの実バイト327とSHA-256 `601c3f264e8f0aadddc14157a704bbeaaa5fd4db55467ea9cd0a07e14eb622c6` を独立照合。Edgeのオリジン容量制限試験はFAIL。4,096バイトの上限上書きと使用量114,055バイトを確認後、163,840文字の本文がrevision 1に確定し、実エンジンの容量拒否は観測できなかった。 [原票 `final-bc9bda1-EdgeB`](evidence/final-bc9bda1-EdgeB.json) SHA-256 `3f92981848a14e0416986a66065b6a808b61378f457d79d4a50c7036e8c02cd8`、[ランチャーログ](evidence/final-bc9bda1-EdgeB.log) SHA-256 `be91da23b42e60a0210e4c6ab1062b2648bea11b5d35f212a10303ccf0e3536d`。

## 先行固定版の結果

対象HEAD `80ac372cbdf94614fe192b6c5eccfa8fb8520e23`、tree `0b26ff86133fbb4b66e5d08b0a2ff4a4e2316a84`、Windows ZIP SHA-256 `0b516ad862ae68a296625fd60627f1a333ab4bada78cc0d639511da18749825b`。ギャラリア Codex Local、Edge 159.0.4402.55、Playwright 1.62.1、Node.js 24.20.0、Python 3.14.7。実行担当 `/root/launch`。実装は別担当。新規試験専用プロファイルを使用し、保護オリジンは127.0.0.1:48735。2026-12-14 06:20–06:24 JST。

| 項目 | 判定 | 観測 |
| --- | --- | --- |
| パネルを閉じて編集、キーボード自動保存、Ctrl+Z、9,999文字の入力 | PASS | 別ページの読取り専用IndexedDBで本文・タイトル・revisionを照合。以前の操作を模したCDP対照は、同じ824×855 CSS pxでパネルが入力欄を覆い、入力開始前に停止 |
| 表の貼り付け処理 | PASS | 合成DOM ClipboardEvent、製品UIで挿入を確認、正本に保存された表を独立デコード |
| Chromium composition確定と取消 | PASS | 未確定の状態を700ms保持しても正本不変。確定後にrevision 72。取消後の本文・タイトル・revision 72は取消前と同一 |
| 入力直後に別原稿へ切替 | PASS | 編集元の保存は元のIDに確定。切替先の本文とrevisionに混入なし |
| IndexedDBの実トランザクション中止 | PASS | 制御した製品書込み1件がabort、complete 0件。正本revision 0、画面 `error`、未保存本文を保持。救済した47バイトが編集中の本文に一致。再試行操作でrevision 47、画面 `saved` |
| 論理的QuotaExceededError注入 | PASS | 実トランザクションの中止と合成例外。正本revision 47、画面 `error`、未保存本文を保持。救済した44バイトが編集中の本文に一致。再試行操作でrevision 91、画面 `saved` |
| 同じ専用プロファイルの通常／オフライン再起動 | PASS | 通常・オフラインの双方で本文とタイトルのSHA-256、revision 113を照合。オフライン時にHTTP接続はECONNREFUSED、固定Workerが制御。各起動の終了コード0 |
| タグの登録、原稿への付与、原稿からの解除 | PASS | 製品画面から操作。読取り専用照合でrevision 1→2→3、付与解除後もタグ定義を保持 |
| PDF添付の追加、削除 | PASS | ファイル選択イベントに合成ファイルを渡した。添付専用ストアで327バイトとSHA-256 `601c3f264e8f0aadddc14157a704bbeaaa5fd4db55467ea9cd0a07e14eb622c6` が一致。確認ダイアログを承認後、添付がストアから消えた |
| Edgeのオリジン容量制限で実際の拒否を誘発 | FAIL | DevToolsで4,096バイトの上限上書きが有効、既存の使用量114,055バイト。163,840文字の入力後にIndexedDBのrevision 1がcomplete、画面 `saved`。対象保存で実エンジンのQuotaExceededErrorは観測できなかった |

物理キーボード、Windows IME、システムクリップボード、実ディスク容量枯渇はNOT_TESTED。旧FIの原票には当時のヒットテストがなく、パネルを当時の障害原因と認定する判定はUNKNOWN。容量条件の取得方法はChromium DevTools Protocolの `Storage.getUsageAndQuota`。 [Storageドメイン仕様](https://chromedevtools.github.io/devtools-protocol/tot/Storage/#method-overrideQuotaForOrigin)

## 原票

| 観測 | 実行IDと仕様 | 原票SHA-256 |
| --- | --- | --- |
| キーボード、IME、障害注入、救済 | [final-80ac372-EdgeA](evidence/final-80ac372-EdgeA.json) `SRL23-FV-FW-EDGE-INPUT/4` | `7a6479923a8e8aae58a5aeb1b3605056a1fe08287430d5e14a64fc510c9e2e4a` |
| 通常・オフライン再起動 | [final-80ac372-restart-EdgeC](evidence/final-80ac372-restart-EdgeC.json) `SRL23-FV-FW-EDGE-RESTART/1` | `5c6e5175adbbcb7048cd38857481b8efbaced453d1f6f8dbb55cbb3d0d57fad0` |
| Edgeの容量上限、タグ、添付 | [final-80ac372-EdgeB](evidence/final-80ac372-EdgeB.json) `SRL23-FV-FW-EDGE-INPUT/5` | `e0a23eee70e3d79dc83375f22614d40e5353135d2916fd5d29ccca3284afc5bb` |

再起動の [原票A](evidence/final-80ac372-restart-EdgeA.json) は保存内容の一致後にパネルが設定ボタンを覆い手順停止。[原票B](evidence/final-80ac372-restart-EdgeB.json) は試験ハーネスの停止目印が前回から残っており、新規の専用Edgeが終了した。原票Cでは目印の回収と通常の画面操作によるパネル閉鎖で試験を再開した。

ランチャーログは [EdgeA](evidence/final-80ac372-EdgeA.log)、[EdgeB](evidence/final-80ac372-EdgeB.log)、[通常再起動](evidence/final-80ac372-restart-EdgeC-relaunch.log)、[オフライン再起動](evidence/final-80ac372-restart-EdgeC-offline.log)。入力比較対照は [第22次の固定試験](FV-FW-INPUT.md)。
