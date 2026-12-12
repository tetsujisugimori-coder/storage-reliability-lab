# BM 書込み経路台帳

仕様 SRL15-BM/1。基準は Memo-Nexus #477 `7d9bc0d18bdea9fec18976fe3319ff0604251538`。コード上の入口と観測状態を記録した。起動時に正本・補助領域・外部出力のすべてを採取する動的網羅性は未検証。

| ID | 開始点と書込み先 | 条件・照合・確定範囲 | 旧版到達・失敗時・試験 |
| --- | --- | --- | --- |
| W01 | `app.js` `flushSave` / `saveCurrentNote` → `note-conflict-store.js` → IndexedDB `notes` | 自動保存と明示的な保存。基点の revision/内容を読取り、同一の readwrite transaction で更新。競合候補と拒否記録は同DBの `note-conflicts` | オリジン・名前・DB版が互換なら旧版が自身の基点で更新可能。現正本を開いた後の旧内容入力も通常編集になる。BL-01〜05, BL-13 |
| W02 | `app.js` `restoreCurrentDraftMirror` / `writeCurrentDraftMirror` → LocalStorage ＋ IndexedDB | エディター入力を同期ミラーへ。#477 の起動復帰は条件次第で正本を変更。LocalStorage 書込みとDB commitは独立。対策候補は競合候補に保存 | 同一オリジンの旧版がミラー・正本に到達。ミラーの書込み失敗はDB成功と別。BL-07, BQ |
| W03 | `applyPortableBackupImport` / `createPortableBackupPlan` / `applyPortableBackupTransaction` → IndexedDB | ZIP構造・ハッシュ・削除履歴の照合、計画の基点と全体状態を再検証。#477 はタイムスタンプに従う同ID反映経路を持つ。候補では同ID差分を保留 | 読み込んだZIPに書き込まず、保存先DBを変更。エラー時はトランザクション中止または救済誘導。BL-06 |
| W04 | `app.js` `applyLocalCandidate` / `readLocalRestoreMetadata` → IndexedDB | 外部変更の候補を確認し、保存先状態と候補指紋を再照合して個別操作。ローカル設定と関連レコードをトランザクションで更新 | 旧版の外部フォルダー許可は旧オリジンに存続し得る。保護候補は専用経路で実フォルダー接続を無効化。BL-08 実OSフォルダーは NOT_TESTED |
| W05 | `performLocalWorkspaceSave` / `local-fs-adapter.js` / `local-generation.js` → 外部ファイルと `local-config` | 外部出力ON、ユーザー許可、対象と指紋の一致。書込み前 intent、外部一時結果・指紋確認、内部状態を前進。外部全ファイル＋IndexedDBを単一原子commitにできない | 旧版へ同じ実フォルダーを再許可するとオリジン境界の外。保護候補の編集起動ではフォルダーI/Oを停止。ACL・再接続・中断試験は別 |
| W06 | `backup-workspace/storage.js` / `trial-storage.js` → 隔離DB、候補バンク、LocalStorage ポインター | 読取専用スナップショット、退避、候補世代、active と読戻しマーカーのトランザクション、確認済みに更新。編集バンク切替はIDBとLocalStorageを両照合 | 同一オリジン #472 が過去バンクを選び書込めた既存AW。#473/477は矛盾で停止。BK, BL-09, BR |
| W07 | `app.js` 起動の schema upgrade / シード → IndexedDB | 形式8、旧レコード・設定の互換処理、試験参照一致が必要。IDB versionchange を利用。既存DBと新規起動のシードを区別 | 同一オリジンで互換DBなら旧版も起動。失敗は起動ブロックまたは復旧UI。BL-03, BL-09 |
| W08 | `persistIncomingNote` / `saveWebClip` / 連携受付 → notes・attachments・local-config | ユーザー操作、受領票、作成の重複やコレクションを検査。添付を含む作成にはトランザクション境界あり | 通常共有領域には旧版が自身の入口から保存可能。BRは同等の件数比較を用いる。個別連携試験 NOT_TESTED |
| W09 | `saveMemoLinkTitleRenameAtomically` / `enqueueCodexThreadSave` / 機能パレット / ゴミ箱・完全削除 | 派生更新は現基点確認。完全削除は関連添付・tombstone・履歴をDBトランザクションで更新 | 同一オリジン旧版が操作可能。候補でも個別全入口の検証は継続。BL-13に加え既存単体試験 |
| W10 | `app.js` UI設定 / クリッパー受領番号 → LocalStorage / SessionStorage | テーマ、文字、画面、転送セッションなど。同期書込みで正本の世代と別。セッションはタブ単位 | 同一オリジンで共有するLocalStorage、独立したSessionStorage。クォータ・ブラウザー依存。動的個別試験 NOT_TESTED |
| W11 | `memoSyncChannel` / `handleMemoSyncMessage` → BroadcastChannel → 再読込み・競合表示 | タブ通知はDBの基点照合を補助。通知・タブ間で永続トランザクションを代行しない | 同一オリジンで受信。欠落時もDB競合判定が必要。BL-04, BL-13 |
| W12 | `offline-startup.js` / `offline-worker.js` → Service Worker・Cache Storage | スコープ、固定ファイル指紋、完了マーカー。キャッシュから起動した旧コードも正本へは自身のオリジンで接続 | ネットワーク経由とキャッシュ経由を区別。BL-10 / BO-02 |
| W13 | JSON・ZIP出力、候補読み取り、添付ダウンロード → ファイル | Blobのエクスポート・ダウンロード、または明示的なファイルハンドル出力。UIからの出力要求とOS永続化は別。救済資料は復元権限を持たない | 同じ実フォルダーへのファイル書込みにはユーザーの個別許可が必要。BQ, BR |
| W14 | OPFS | 確認できた `storage.getDirectory` は隔離E2E用のフォルダー代替。製品の標準正本としては N/A | 実フォルダーACLや実ピッカーの代わりに扱わない |
| W15 | SQLite | Web製品の正本実装としては N/A。BTのWindows用実SQLite対照に限定 | COMMIT前後と別プロセス終了の再読出し。物理SSDは NOT_TESTED |
| W16 | 隔離同期ワークスペース / バックアップ隔離 → 別 IndexedDB | `sync-workspace/storage.js`、`backup-workspace/storage.js`。受領・候補・世代を別DBで管理 | DB名分離を旧コードの強制的な権限制御と扱わない。対象オリジンの全スクリプトの管理が必要 |

照合に使用した書込み入口は固定版のコードと比較試験の実行記録に基づく。製品API、ブラウザー内部DB、外部ファイルのデータ保護範囲は各行の観測範囲に従う。
