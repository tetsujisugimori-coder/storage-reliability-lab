# 保存技術の基礎研究｜SRL-20261211-R1

## 保存理論

| 技術 | 成立条件と保証 | Memo-Nexusでの適用・限界 |
|---|---|---|
| ACID | 原子性は全適用か無適用、一貫性は制約、その制約を保つのは設計・取引、分離は同時操作から見える状態、永続性は定義した障害後も確定状態が残ること | IDB内のnotesと受領票を取引で結合できる。外部ファイル・別端末・物理媒体への確定は別 |
| WAL | 本体に反映する前に変更の情報を記録。commit境界、順序、チェックポイント、回復時の再適用を定義 | SQLite故障対照で確認。複数SQLiteファイルや別端末へコピーする場合は複合規則が必要 |
| ジャーナリング | ファイルシステムの単位の更新を記録し、障害後に再生。対象と書込み順は構成による | ファイルシステムの整合性とアプリの本文・添付の整合性は別確認 |
| Copy-on-Write | 内容を別領域に作り、確定済み参照から切替。旧領域の回収、親参照、切替の永続性が条件 | 世代別バックアップと相性がよい。古い正しいスナップショットへの復帰と最新性は独立 |
| CAS／楽観的排他 | 期待値と現用値の比較・確定を同一の排他境界に置く。世代ID、保存領域ID、ハッシュを組にする | タブが異なる整合状態を保持しても上書き前に拒否。原稿・添付の範囲をそろえる |
| 悲観的排他 | ロックの対象、プロセス・起動範囲、解放、孤立ロック、タイムアウトを定義 | Web Locksは参加者の協調。別オリジンや旧版・外部クライアントには別の隔離が必要 |
| 世代と削除履歴 | 保存領域ID・単調世代・親ハッシュ・削除マーカー。世代再利用や履歴圧縮には回復規則が必要 | 同世代別ハッシュは衝突。古い版が存在する期間は削除事実を保持 |
| チェックサム／SHA-256 | CRCは偶発破損検査、暗号学的ハッシュは同一バイトの検査。正規シリアライズと信頼できる比較値が条件 | 読戻し証拠。署名は主体検証を追加するが古い署名済み版の再配信を許しうる |
| 隔離・復旧 | commitと記録を対応付け、未確定の変更を取り除き、新旧いずれかの完全な状態を選択 | 隔離領域へ復元し読戻し・計画を照合。失敗時の退避と保持を別評価 |
| 分散整合性・因果 | Lamport時計は因果順序を保つ。並行変更の識別には親関係またはベクトル等、競合を確定するプロトコルが必要 | 同時オフライン編集は別枝を残す。壁時計や到着順だけで優先順位を決めない |

一次資料：[SQLite atomic commit](https://www.sqlite.org/atomiccommit.html) · [SQLite WAL](https://sqlite.org/wal.html) · [Lamport・原著](https://www.microsoft.com/en-us/research/publication/time-clocks-ordering-events-distributed-system/) · [RFC 9162](https://www.rfc-editor.org/rfc/rfc9162)。

## OS・ファイルシステム・媒体

観測を (1) アプリ成功表示、(2) OSの受理、(3) 新規読取り、(4) OS終了後の一致、(5) 指定した物理障害後の一致に分ける。Cloud SQLiteの `SIGKILL` は (3) とプロセス停止復旧の一例。根物理媒体、障害後のキャッシュ残留、OS再起動は観測していない。

| 環境 | 方式と条件 | 今回 |
|---|---|---|
| Linux・ext4 | 同一ファイルシステムのrenameによる名前切替には原子的な見え方がある。ファイルにfsyncし、名前の永続化が必要なら親ディレクトリにもfsyncする。書込みモード・ジャーナル・I/Oエラーを確認 | Work Cloud仮想領域でSQLite WALの停止と再取得。実ext4電源断は未試験 |
| Linux・Btrfs | COWとチェックサム／スナップショット。モデル・マウント設定、COW例外、flushまで試験。誤った世代を選ぶ問題は残る | 資料比較。新Linux機はOS導入・機材構成確認後に実験 |
| Windows・NTFS | 同一ボリューム、一時ファイルおよび共有モードに注意。FlushFileBuffersで対象のOSバッファをflush。ReplaceFileのWRITE_THROUGH指定値は非対応。跨ぎrename・別媒体・SMBは分離 | ギャラリア接続なし。通常Edge、実NTFS、再起動、媒体離脱BLOCKED／NOT_TESTED |
| SSD | ホストキャッシュ→コントローラー→NAND、FTLのマッピング・DRAM・SLC等を区別。flush/FUAの伝達、PLPが保護する範囲はモデル・ファームウェア・構成に依存 | 内蔵／外付けの型番・PLP・デバイス観測未実施 |
| HDD／USB | ドライブの揮発キャッシュ、回転媒体の確定、USBブリッジのコマンド変換と切断を分ける。外付けSSDも同様にブリッジ・電源経路を検証 | 実機抜去、電源断、劣化試験は未実施 |

一次資料：[Linux fsync](https://man7.org/linux/man-pages/man2/fsync.2.html) · [rename](https://man7.org/linux/man-pages/man2/rename.2.html) · [ext4 JBD2](https://docs.kernel.org/filesystems/ext4/journal.html) · [Btrfs](https://btrfs.readthedocs.io/en/latest/) · [Linux writeback cache](https://docs.kernel.org/block/writeback_cache_control.html) · [Windows FlushFileBuffers](https://learn.microsoft.com/en-us/windows/win32/api/fileapi/nf-fileapi-flushfilebuffers) · [ReplaceFile](https://learn.microsoft.com/en-us/windows/win32/api/winbase/nf-winbase-replacefilew)。

## ブラウザー

| 手段 | 使える保証・境界 | 確認項目 |
|---|---|---|
| localStorage | オリジンの同期キー値。複数キーの一括CAS契約なし | quota例外、private、オリジン／プロファイル、別タブイベント |
| IndexedDB | 同一DB・対象object storeの取引。request successとtransaction completeを分ける。strict／relaxedは耐久性ヒント | versionchangeとblocked、abort、Blob、再起動。実ブラウザー2タブとabort、再読込みを検証 |
| OPFS | オリジン内のファイル。通常のstream closeとworker内のsync access handle／flushを区別 | handle再接続、読み戻し、worker停止、quota、同一オリジン分離。Memo既存OPFS試験を利用 |
| Storage API | 容量の見積もりとpersistent要求。ユーザー操作による削除・プロファイル復元・ディスク障害は別条件 | persistentの結果と実取得。WebKitのブラウザー／埋込み／Home Screen条件を分ける |
| Web Locks | 名前付きの協調ロック。アプリ・端末すべてのロック遵守が条件 | 待機／abort／旧版・非参加呼出し、排他中のasync処理 |
| Service Worker | install／activate／fetchでアプリシェルが替わる。Cache全体とDBに跨る取引なし | offlineの新規起動、旧SW、更新途中、互換API、実ブラウザー閉鎖 |

Safari／Playwright WebKit／Linux WebKit／iPhone Safariを別試験にする。Safari実機ではOS版、Safariかホーム画面か、プライベート環境か、ローカル／HTTPS、対象オリジン、タブ再表示／プロセス終了を明示する。iPhoneは今回NOT_TESTED。WebKit Labの [#33](https://github.com/tetsujisugimori-coder/webkit-compatibility-lab/issues/33) （Blob）と [#34](https://github.com/tetsujisugimori-coder/webkit-compatibility-lab/issues/34) （offline）を再利用。仕様：[IndexedDB 3](https://www.w3.org/TR/IndexedDB-3/) · [WHATWG Storage](https://storage.spec.whatwg.org/) · [WHATWG File System](https://fs.spec.whatwg.org/) · [Web Locks](https://www.w3.org/TR/web-locks/) · [Service Workers](https://www.w3.org/TR/service-workers/) · [WebKit Storage Policy](https://webkit.org/blog/14403/updates-to-storage-policy/)。

## 最新性と独立受領票

| 方式 | 検出可能条件 | 欠落時 |
|---|---|---|
| 同じ領域の世代 | 片側の書込み発散、同一稼働中のCAS | スナップショット一括復元はUNKNOWN |
| 別ディレクトリの票 | 片方だけ復元した場合 | 同一ボリューム／バックアップ操作を共有すると独立性不明 |
| 別物理媒体 | 片側と独立したころ合いで最新票を取得できること | 同時復元・同一操作者の誤復元・未接続は別扱い |
| クラウド独立記録 | 独立した書込み資格・領域・再取得経路に最新承認点が残ること | オフラインや権限喪失はUNKNOWN |
| 追記ログ／ハッシュチェーン | 既知の先頭を参照できる場合に欠番・改ざん・分岐を検査 | 古い正当な接頭辞は自己整合的 |
| 署名履歴 | 信頼した公開鍵で発行元・内容を検証 | 古い署名は引き続き検証に通る |
| 独立した最新記録 | データセット、epoch、世代、hash、発行主体、時点、最終確認値と照合 | 前提不明・一致不能をUNKNOWNとして書込み再開を止める |

試作の `independent=true` は外部参照の独立性が事前に検証されたという入力上の仮定。両方が巻き戻った古い受領票を誤ってそう申告すればMATCHEDになるため、実運用では独立性を認証経路と保存側で担保する。署名済み旧データの有効性をEd25519で確認し、外部票を失った場合はUNKNOWN、最新票に照らすとROLLED_BACK。同世代異ハッシュはDIVERGED。外部票とローカル確定を跨ぐアトミックな契約は未実装。

## OneDriveの設計・試験

| 方式 | 判断 |
|---|---|
| 単一ファイル直接同期 | 最終到着・競合コピー・部分ファイルの対照。DBやブラウザー領域をそのまま同期対象にしない |
| 世代ごとの不変ファイル | packet IDで重複排除。確定目録・完全性と親がそろうまで待つ |
| 追記型変更履歴／端末別履歴 | 端末ID、操作ID、親、削除マーカーを保持。順不同を隔離し手動選択可能にする |
| ローカルDBと同期データ分離 | 第一候補。ローカル取引で受理とoutboxを組にし、inboxで確定。送達済みと適用済みを分離 |
| 署名付き同期パッケージ | 既存 #470 を優先参照。発行鍵・失効・古い署名の再配送を試験 |
| 条件付きGraph更新 | 対応endpointのeTag / If-Match、412、conflictBehavior、delta全ページを個別確認。複数ファイルの統一commit保証はない |

模擬：同時端末・オフライン→遅延、逆順・欠番→隔離、重複→no-op、削除後更新→隔離、古い署名→拒否、通信中断→defer／未完成隔離、競合ファイル→分岐、版復元→独立head再照合。実環境は専用の合成データ領域で、2端末、実資格・保存範囲承認、競合コピーの観察、版復元、サーバー受領票、撤収記録を用意してから書込む。今回実OneDrive／Drive書込みなし。[Graph createUploadSession](https://learn.microsoft.com/en-us/graph/api/driveitem-createuploadsession?view=graph-rest-1.0) · [Graph delta](https://learn.microsoft.com/en-us/graph/api/driveitem-delta?view=graph-rest-1.0)。

## 研究台帳・環境・原証拠

[SRL-001〜017](../data/topics.json) が課題番号の正本。[S1〜S7共通契約](../data/save-contract.json) は項目別判定・条件・データ形式を定義する。根拠の単位は固定HEAD/tree、アダプター、工程、試験条件、実行環境。S1/S2が成立しても、環境の異なるS3〜S7を継承しない。P1は001・003・004・011・014・015・017。014は履歴不足の合成復元で現用に復活し得るため追加。現在の故障を断定するラベルではなく、データ損失・復活の影響と回避の可用性で優先順位付けした。

| 条件 | 証拠 | 判定範囲 |
|---|---|---|
| 保存・古い書込み・競合・破損・容量／権限・偽成功・旧版・移行失敗・復元失敗 | 配布同梱 `evidence/core.tap` | メモリー、合成、Node。擬似容量／擬似権限、合成移行 |
| 途中停止 | `evidence/sqlite.json` | SQLite WAL、子プロセス停止、合成。正常、原子、分割の3対照 |
| 競合・再読込み・transaction abort・携帯幅 | `evidence/browser.json` | Work Cloud Linux Chrome Headless Shell。端末・OS再起動は別試験 |
| 複数端末同期・復元・S6/S7 | 上記試作と本資料 | 模擬S5対照のみ。実クラウド・実保持は未試験 |
| Memo #479 | [GitHub正式Run](https://github.com/tetsujisugimori-coder/memo/actions/runs/48740860849) と独立照合。ジョブログ4件（デコード、2回一致）、原ZIP4件（別参照で再取得・全バイト／SHA-256／CRC一致） | 最早GitHub期限2026-12-25 16:59:46 JST。再取得は1時点。生runログZIP、正式長期保全、独立障害領域復元は別 |
| 中央保全規約 | [v0.5.0](https://github.com/tetsujisugimori-coder/git-preservation-gate/blob/main/docs/v0.5.0/policy.md) · [発効 #43](https://github.com/tetsujisugimori-coder/git-preservation-gate/pull/43) | 2026-12-10 07:48:22 JST発効。既存案件版は記録し対象ごとに適用。公開Gitには合成成果・公開ソース所在のみ |

ロードマップは (1) #476の隔離・書込み停止検証と主要経路の故障対照、(2) 別保存先の独立性と通常Edge／NTFS／iPhone実測、(3) 署名済み世代・独立受領票を含む模擬2端末、(4) 許可済みの隔離OneDrive、(5) 適切な対象から共通モジュールを再利用。事前に実データを移行しない。

GitHubで確認した関連先は [保全](https://github.com/tetsujisugimori-coder/git-preservation-gate)（EAMは同リポジトリの `tools/evidence-archive-manager/`）、Execution Trust Lab（非公開、接続権限を確認）、[WebKit](https://github.com/tetsujisugimori-coder/webkit-compatibility-lab)、[Actions](https://github.com/tetsujisugimori-coder/github-actions-reliability-lab)、[Hachibei](https://github.com/tetsujisugimori-coder/Hachibei-Lab)、[Calculator Memo](https://github.com/tetsujisugimori-coder/calculator-memo)、[Loading Museum](https://github.com/tetsujisugimori-coder/Loading-museum)、[Intelligence UI Museum](https://github.com/tetsujisugimori-coder/intelligence-ui-museum)、[Chart engine](https://github.com/tetsujisugimori-coder/chart-engine-lab)。GitHubコネクターは上記実リポジトリ全部の admin/push/pull を返した。EAM単独名は取得できず、中央リポジトリ内のREADMEとツールを確認した。
