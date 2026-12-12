# Memo-Nexus 書込み経路暫定台帳（DQ–DW）

調査：委任先 `/root/memo`、Work Cloud の GitHub コネクタ。2026-12-12 JST。対象 `tetsujisugimori-coder/memo` の既定ブランチを読取。`app.js` blob `0e6468aab3d2bff22ed586b0a622bb4543d8a345`、`note-conflict-store.js` blob `51c063fa6f86dbae72039dc4d7c5c5b65c2ffcf2`、`local-fs-adapter.js` blob `c33765c3612dd144ae506e747194b54e0564b101`。コミット HEAD・tree はこの調査では固定できていないため、異なる時点の取得を同一スナップショットと証明できない。ソース再取得時には固定コミットで全対象を照合する。

| 経路 | 確認した事実 | 残件・判定 |
|---|---|---|
| 通常保存 → IndexedDB | `app.js:2641` の `putNote` は通常編集を `noteConflictStore.writeNote` へ委譲。同 store では `notes`、tombstone、conflict store を同一 readwrite transaction に含め、基準 revision と本文・題名を照合。競合時は原稿と拒否記録を stage する。 | 同一DB内の競合対策であり、外部の独立最新性や旧コードの直接書込み防止ではない。製品版動作は未試験。 |
| 原稿ミラー → LocalStorage | `app.js:16,4443` は `memo-nexus-current-draft` に draft JSON を保存し、取得・削除経路も存在。 | 復旧時の採用条件、旧版との競合、複数タブ、容量不足は未検証。 |
| 外部フォルダー | `app.js:3263` は権限・要求の世代を確認し、IDB上の write intent を取得して `localFs.writeFile`、`writeJson` を呼ぶ。`local-fs-adapter.js:60` は File System Access の `createWritable` を使用。 | intent はこの実装を経由する処理向け。旧版、他プロセス、別端末、同期サービスに対する排他ではない。部分書込み・台帳との整合は未検証。 |
| バックアップZIP取込み | `app.js:4599,4944,4992`。復元計画を作り、`applyPortableBackupTransaction` が同一 transaction の中で現状署名を照合して notes・関連 store へ反映。 | これが全 import、旧版、別オリジン、外部独立台帳を保護するとは言えない。旧バックアップ・最新性の実行試験は未実施。 |
| 通常Markdown ZIP | `app.js:4599` は完全バックアップと分岐し、新規 ID を生成して読み込む。 | 他の同名・メタデータ経路の全照合は未完。 |
| エクスポート先 | `app.js:17544` の `writeExportFile` は選択フォルダーのファイルを `createWritable` で書く。 | 出力先の既存ファイルとの衝突や同期フォルダー利用を調査する。 |
| Webクリッパー | `app.js:5818` に receipt の LocalStorage 書込みあり。 | 拡張本体・連携・受信確定・外部プロセスの全経路は未調査。 |
| OneDrive等 | 上記外部フォルダーが同期対象となる可能性。 | 実OneDriveへの到達、同期の順序・競合・ローカル完全性は未検証。 |
| 旧版・同一オリジン | IndexedDB名 `memo-nexus`、DB version 7（`app.js:3–10`）。 | 名前空間だけでは旧版コードが直接開いて書くことを防げない。異なるオリジンや権限境界が必要だが実製品適用・旧版対照は未試験。 |

この台帳は一部を確認したものであり、全経路の列挙完了ではない。その他の直接 `put`、自動保存キュー、Worker、サービスワーカー、拡張、MCP、移行、削除、添付、同期の個別到達性と旧版からの経路を固定HEADで引き続き調べる。`app.js` には `store.put`、`noteStore.put` 等が複数存在し、すべてが `putNote` を通るとは確認していない。#429 の過去の不具合観測は現在のコードが同じ無条件保存だという証明ではない。

## 製品接続についての評価

第7次 Draft PR #16 HEAD `0f69af6729f558b60b58ce8eb9906b8850c9f549` の `ledger/witness.py` は、別SQLiteファイルの原稿 pending → 台帳の世代CAS → 原稿 committed と、外部から与える trusted tip で試験する合成モデルである。同伴 README は tip がハーネス注入で、別主体・署名・外部台帳の保証が未実装と明記。これをブラウザー製品へ単に組み込んでも、同じ端末・プロファイルと同時に台帳が巻き戻れば検出できない。

実接続に向けては、全書込み経路に共通する強制ゲートと、独立管理・保持される信頼できる現在tip、原稿と台帳の両方の失敗時に停止・照合する契約が必要。IndexedDBと別の外部台帳間に単一原子的transactionを仮定せず、保留・公開・追認の中断点と救済を検証する。旧クライアントが新領域へ直接書けない物理的なアクセス境界も必要。現状これらは未検証であり、この調査では製品コードの改変や実原稿の取得を行っていない。接続済み・製品保護PASSとは判定しない。

関連：Memo [#429](https://github.com/tetsujisugimori-coder/memo/issues/429)、[#476](https://github.com/tetsujisugimori-coder/memo/issues/476)、Storage Reliability Lab [#16](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/16)。

## 純粋関数の合成対照

2026-12-12 JST、委任先 `/root/memo`、Work Cloud、Node.js v24.24.0。取得した上記 `note-conflict-store.js` の実コードを読み、`matches` の基準一致、世代違い、本文違い、題名違い、基準欠損、不正世代、および `validRecovery` の正常記録と改変記録の計8 assertions が PASS。実IndexedDB、トランザクション、旧版との隔離、同時書込み、製品UI、復元は実施していない。試験原票の保全および固定HEADからの独立再試験は未実施。
