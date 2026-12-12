# 第17次 Windows独立技術審査

**Windows限定受入Aの現用利用はHOLD。** 第16次の後着漏れを再現した。第17次は同じ順序で無改変 #472 が最終採取後に保存しても、旧来の切替経路で通常編集バンクを採用させない。合成IndexedDBでは、停止票と候補を拘束した確定、中断後の読戻し、別IDによる添付付き救済を独立確認した。現用の退避・外部依存・全書込み主体の停止・通常編集バンクへの実データ移行は未立証。

## 対象・実行主体

- 統括 `/root` から委任された独立Windows試験担当 `/root/review`。同じギャラリア上の別クローン・新規Edgeコンテキストで再実行。通常Edgeのプロファイル、現用原稿、実設定にはアクセスせず、ブラウザー通信は試験用ループバックに限定した。
- 製品第17次 HEAD `912b3b6bcdabec7981a6c0117c1c3ffdf9d8dfd9`、tree `854c485d3598bf78f56f2167ae8921d20e72a5e9`。第16次対照 HEAD `07ded6debd7ff860206d1fe7340bcc749b766f36`、tree `3c065db507b1f4b4e9d12e09d7ac597031365265`。別クローンで追跡ファイルはクリーン。
- 製品ZIPのSHA-256 `56b949e39115bb71c5ee303928c4a437c6fa84dcb8e540ff39d4c5a2e88883eb`。Web資材152点・起動資材5点が固定Gitと全バイト一致。CRC 158/158。
- Codex Local Windows NT 10.0.26300、Codex CLI 0.177.3、Git 2.53.0.windows.1、Node.js 24.20.0、Python 3.14.7、Playwright 1.56.1、Edge 159.0.4402.55。管理シェルのEdge GPUプロセスが `0xC0000022` で失敗したため、限定合成試験だけを実行承認付きで再実行した。Chromiumのサンドボックスを有効にした。Git の別所有者チェックは試験クローン一件をコマンドごとに指定した。

## 受入条件

| 条件 | 判定 | 根拠 |
| --- | --- | --- |
| G1 危険経路の再現 | PASS | 無改変 #472 の最終採取後の通常保存が到達し、第16次は切替先に後着原稿を含まなかった |
| G2 無改変旧版の書込み遮断 | HOLD | 第17次は同じ条件で**切替を拒否**。OS単一ファイルと合成DBの停止は実測済み。現用の旧版・オフライン・PWA・同期・実フォルダー・他端末の全遮断は未立証 |
| G3 安全な移行 | HOLD | 合成DBで停止票・期限・受領票拘束と中断からの復帰を確認。実データの通常編集バンク採用は `NOT_TESTED` |
| G4 原稿・添付の救済 | PARTIAL | 合成旧新双方編集、同一revision、添付別バイト、救済承認後の世代差、別IDと添付実バイトを確認。現用領域は `NOT_TESTED` |
| G5 独立最新性保証 | HOLD | 別接続で合成DBと受領票を照合。現用の全経路・他端末・独立した保存証拠の最新性は `UNKNOWN` |

| 工程・範囲 | 判定 | 試験範囲と残り |
| --- | --- | --- |
| 書込み経路網羅とCR | PARTIAL | Win32の単一ファイルで直接書込み・改名を拒否。解除・保持主体の異常終了後に書込み可能に戻る対照を含む。ブラウザープロファイル全体への適用はHOLD |
| CS 後着差分・救済 | PARTIAL | 旧新双方編集、同一revision、添付差分、確認後に正本が変わった場合の拒否、履歴のない原稿欠落のUNKNOWNを合成実測 |
| CT 確定条件 | PARTIAL | 停止票偽装・期限超過・別受付流用・停止解除を拒否。合成DBの確定前後論理故障から復帰 |
| CU 故障対照・再開 | PARTIAL | 事前後・最終前の旧側編集、最終直後の第16次後着、照合後と承認後の合成旧側保存拒否、重複承認拒否、確定前後の異常、双方編集、救済を各原票で確認。キャッシュ/PWA/SW・同期・実フォルダー経由は `NOT_TESTED` |
| CV Windows通常GUI・限定受入A | HOLD | 通常GUIの基本回帰は統括側試験。独立担当はZIPの等価と容量故障時の通常GUIを確認。現用原稿・添付の外部依存と安全移行を要確認 |
| CW 実フォルダー・限定受入B | HOLD | OS属性・排他・移動後再読込み4/4。専用Edge二プロファイルの初期未接続を確認。実ピッカー・ブラウザー許可とACLによる別主体分離、製品GUIでの再接続は `NOT_TESTED` |
| CX 実IndexedDB容量制限 | PARTIAL | 書込み前の256 KiB CDP制限でEdgeの `QuotaExceededError` を取得。展開配布物の通常GUIで二つの添付の残存0件、旧revision・編集欄維持、成功表示抑止、上限4 MiBで同一添付再試行。OS物理媒体容量不足、未保存本文と確定移行への同故障は `NOT_TESTED` |
| 限定受入C・Linux実機・iPhone実機 | CはHOLD、実機はNOT_TESTED | 実同期・複数端末、実機の再起動・添付・救済を別途検証 |
| 正式CI・正式保全・全体受入・本番公開 | HOLD | ローカル独立試験の範囲外。正式手続は統括・中央保全記録で管理 |

## 六層保存保証

| 保証 | 判定 | 観測 |
| --- | --- | --- |
| 完全性 | PARTIAL | 合成候補・添付実バイト・配布資材を照合。現用正本の全件性は `UNKNOWN` |
| 整合性 | PARTIAL | 合成原稿・添付・版を照合。現用全領域は `UNKNOWN` |
| 原子性 | PARTIAL | 合成確定の中断時に候補未採用。実容量拒否時の添付残存0件 |
| 永続性 | PARTIAL | 別接続で確定票・原本を読戻し。電源断、端末損失、実運用経路は `NOT_TESTED` |
| 最新性 | HOLD | 第16次の後着漏れ再現と第17次の旧切替拒否。現用の全書込み主体の停止は `UNKNOWN` |
| 復旧可能性 | PARTIAL | 合成再開、受領票読戻し、添付付き別ID救済。現用退避からの復元は `NOT_TESTED` |

## 実行記録

2026-12-13 JST。各原票に開始・終了のUTCと実行IDを収録。原票JSONは所有者向けの SRL17-Fault-and-Raw-Evidence.zip に収録。合成Edgeプロファイルは保全対象から除外した。

| 実行ID | JST | 使用ツール・結果 |
| --- | --- | --- |
| `activation-g1zqmZ` | 第16次 | 7,077 Bの元ZIPメンバーと原票が全バイト一致。SHA-256 `5436c7eb0dd39b942014c49b7e79ebe15219726f86fe9aca3ce585c35e901962`。 `activation-g1zqmZ-original.json` |
| `activation-UZ5xZh` | 00:08–00:09 | Playwright/Edge、第16次10 PASS・1期待FAIL。 `activation-UZ5xZh-rerun.json` |
| `activation-aTPSMs` | 00:15 | Playwright/Edge、第17次5 PASS。旧版の後着を実読戻しして切替拒否を確認。 `activation-aTPSMs-candidate17.json` |
| `96e06901f20c4b599682efefbff43448` | 00:07 | Python / Win32、試験器をSHA-256同一の別コピーから使用、13/13 PASS。 `CR-win32-96e06901-rerun.json` |
| `ce-win-eauelrd5` | 00:07 | Python / Win32、ファイル属性・排他・移動4/4 PASS。 `CW-filesystem-eauelrd5-rerun.json` |
| `cw-native-dd2f1988-ab00-4b27-921a-5e76bfefd80f` | 00:13 | Edge専用二プロファイルの未接続状態を実測。 `cw-native-dd2f1988-ab00-4b27-921a-5e76bfefd80f.json` ・ [実操作手順](CW-NATIVE-OWNER.md) |
| `cx-ce2b1cd7-62e8-41ab-b584-5b86fe6bd8db` | 00:08 | Edge/CDP 既定バケット型付き配列で原物維持・縮小再試行PASS。Blobと名前付きバケットの同一制限下の再試行は容量拒否。 `cx-ce2b1cd7-62e8-41ab-b584-5b86fe6bd8db.json` |
| `cx-product-2b4b1b6b-516c-4191-99de-7d21fe9d5d7a` | 00:16 | Edge/CDP、展開配布物の通常GUIでネイティブ容量拒否と同一添付再試行PASS。別のループバックオリジンを使用。 `cx-product-2b4b1b6b-516c-4191-99de-7d21fe9d5d7a.json` |
| `cu-df861e4b-3461-457d-acf8-a004147b9e1a` | 00:14 | Playwright/Edge、別クローンの合成IndexedDB10/10 PASS。 `cu-df861e4b-3461-457d-acf8-a004147b9e1a.json` |
| `da-zip-9cc63f66-3c5e-44b5-8d33-d662c7c673d2` | 00:15 | Python/Git、全配布資材と158 CRC一致。 `da-zip-9cc63f66-3c5e-44b5-8d33-d662c7c673d2.json` |

起動失敗ID `activation-Qp1MPx`、`activation-OKLoA2`、`activation-9ZyIGJ`、`cx-cf4b245d-6b89-48b5-bb0a-ade3352567ac`。固定ポートと異なるポートで試した `activation-6ft3i4` は、保護オリジンの受付が拒否した。問題を修正してから同条件を再実行した。

容量試験の参照先。 [Chrome DevTools Protocol Storage](https://chromedevtools.github.io/devtools-protocol/tot/Storage/#method-overrideQuotaForOrigin) ・ [ChromiumのIndexedDB容量判定](https://chromium.googlesource.com/chromium/src/%2B/a668925e87ffe57a69e638abf5a7683f66a220a3/content/browser/indexed_db/instance/bucket_context.cc) ・ [Storage Buckets API](https://wicg.github.io/storage-buckets/)
