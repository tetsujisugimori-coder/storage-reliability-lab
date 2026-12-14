# 第25次 GZ・HA：無副作用採取の隔離実装候補

**判定は PARTIAL（Node 合成プロトコル 23/23、ZIP 層 8/8、Node→ZIP→読戻し 1/1）。** 現用 Memo-Nexus 接続、実際の Edge での IndexedDB 試験、実機 IME、製品 UI 接続、独立実機審査、復元、最新性、移行確定は未成立。ここに実原稿は収録しない。

## 固定根拠と副作用の発見
- Memo-Nexus [Draft PR #491](https://github.com/tetsujisugimori-coder/memo/pull/491) open/draft。固定 HEAD `bc9bda19fdcb74c0ab17ecf11f1e1f0c43c02e67`、tree `231f24456cdfcb8d87c6e0f456ec94dcaa196666`、HTTPS CA 検証有効で取得し、実 Git object を照合済み。
- 固定版 `app.js` 16322 行付近 `downloadMarkdownZip()` は `await flushSave()` を呼ぶ。16346 行付近 `registerPortableRestoreReceipt()` は `local-config` の readwrite transaction の `put()` を行う。正常バックアップの意味としては別物であり、採取には再利用しない。
- `readPortableBackupState()` は既存の5ストアを同一 readonly transaction で読むが、携帯用バックアップは削除履歴や救済候補を省略している。今回の候補は実スキーマと既存添付参照検証器を参照し、rawレコードの採取を独立実装した。
- `reference/` は固定版の公開スキーマ／添付参照検証・依存コードを変更せず収録。製品本体の Git checkout は変更していない。`ref-SHA256SUMS.txt` は同じ内容を同定するためのローカルハッシュ。

## 5機能の分離
| 機能 | 今回の扱い |
|---|---|
| 読取り専用スナップショット | `readonly-snapshot.js`：既存のDB接続のみ。6ストア同一readonly transactionで1回分を取得、同じ操作を再度行い内容署名を照合。入力を変えない。 |
| 編集中原稿の救済 | 観測の前・中・後を別区画に保持。IME未確定候補、原稿ミラー・保存待ちを確定本文に混ぜない。別タブ未確定編集は取得不可。 |
| 通常バックアップ | 既存 `downloadMarkdownZip()` とその flush/照合記録は変更していない。 |
| 移行用バックアップ | 未実装。対象同一性と世代下限の確立が必要。 |
| 復元 | 未実装。既存ZIPインポーターに本候補を渡さない。 |

## 実装契約
`acquire({db,observe,attachmentReferences,signal})`。
- `db` は呼出側で用意した隔離済み・既存の IndexedDB 接続。採取コードはDB開設、アップグレード、flush、put/add/delete、localStorage書込みを行わない。
- 永続サンプル：notes、collections、tags、attachments、note-tombstones、note-conflicts。各レコードの値・ID・revision・日時・削除・添付バイトを型付き表現にシリアライズ、SHA-256。
- 観測：呼出側が純粋読取り関数 `observe()` により `coverage:'local-tab-and-mirror'` と実際の観測範囲を示した値のみ返す。呼出側の純粋性はライブラリだけでは強制できない。現用アプリへの接続未実装。local-config はデバイス設定・復元証情報（機密の可能性）を含むため出力対象外；モデル/合成fixtureでは採取前後に同一か別途比較する。
- 採取前・途中・後に観測。IDBはサンプル内の一貫性のみ。localStorageやin-memoryとの同一トランザクション性はない。不一致時は `HOLD_CHANGED` とし、DBの変更があれば両サンプル保持、常に観測3点保持。データ構造破損は `HOLD_INVALID`。安定した2回の読取りでも `STABLE_SAMPLES_ONLY` に止め、最新性・移行確定は常にfalse。ABA、読取り後の更新、他タブ未確定、未観測の旧世代混入、最新性を証明できない。
- ボディの参照先添付・所有ID・実バイト形式等を照合するが、現行スキーマは添付と本文が同じグローバル世代である保証を持たない。物理的な保存不変性や操作中の副作用は、実機計測で別途証明する必要がある。
- 値型は対応したプレーンオブジェクト/配列/文字列等/Date/Blob/File/ArrayBufferのみ。未知の型、非有限数、循環、未読ストア、読取り失敗、サイズ超過等は拒絶する。バイナリ64MiB/サンプル、JSON256MiBの試験上限は現用データ全量の運用適合を保証しない。採取失敗の場合は成果物を発行しない。元データは変更しない。
- `verify(bytes,receipt)` の外部受領票（サイズ・SHA-256）照合とサンプル署名照合は、取得済みファイルの一致を示すだけ。発行後に取得元が変わらない保証や復元証明ではない。受領票自体の真正性は別管理。
- `snapshot_zip.py` は既存JSON候補の隔離ZIP梱包・明示された受領票・サイズ・SHA-256・CRC・2エントリ厳密一致の検査をする。ZIP層の検査だけではJSサンプルの検査、復元、製品移行、最新性の証明ではない。通常ZIPとは異なる形式。ファイルを展開せず読む。

## 合成試験手順
1. Node 24.x で `node --test --test-reporter=tap readonly-snapshot.test.cjs`（NodeのIDBプロトコルモデル23件）。実ブラウザー環境ではない。
2. Python 3.12 で `python snapshot_zip_test.py`（ZIP層8件）。`node --test --test-reporter=tap package-roundtrip.test.cjs`（合成プロトコルから実際のZIP梱包、ZIP層検査、独立読戻し・JS受領票再照合1件。Pythonも必要）。
3. Windows専用試験プロファイルで本フォルダを `py -m http.server 48876 --bind 127.0.0.1` で提供し、`http://127.0.0.1:48876/browser-check.html` を開く。クリック「合成試験を実行」。新規ランダム名合成DB以外を開かない。実IDB採取前後とlocal-config非変化・別DB接続の書込み競合の2対照を行い、終了時は当該合成DBのみ削除。ギャラリアでは未実行。現環境 `/usr/bin/chromium` が実行ファイル不在、Playwrightの利用可能ブラウザなし、物理IME無し。自動試験は `browser-check.html` の実機試験を代替しない。

## 作業ログ
- 実行主体：八兵衛から委任された `/root/snapshot`（実装担当）→独立審査担当 `/root/review` に固定モジュールハッシュ通知。作成環境：Linux Cloud（x86_64）作業ディレクトリ配下、2026-12-15 JST。固定製品は閲覧専用clone。Node v24.24.0、Python 3.12.16、Git versionは別添 `environment.txt`、GitHub connectorでPR状態確認。正式CI、公開、GitHub書込み、実原稿採取は実施していない。
- `test.tap` は実行結果、`zip-test.log` は ZIP層実行結果。Nodeの参照依存関係を同梱する前の再実行時に依存1件不足で最初は失敗し、公開固定版依存を追加して23/23を再確認した。`module-SHA256SUMS.txt` はコード同定用。独立審査結果で問題が見つかった場合は別改訂候補として再固定・再試験する。

## 残存ゲート
Windows 実機の物理IME、実際のアプリ内観測アダプター、無副作用採取の独立実機審査、対象版固定・世代下限、保全容量、実原稿アクセス個別承認、隔離復元、正式CI、現用切替が残る。採取候補を現用にインストールしてはならない。
