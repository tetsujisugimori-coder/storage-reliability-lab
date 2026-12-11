# 第5次研究開発 BQ〜CF 中間総合報告（2026-12-12 JST）

総合 PARTIAL。Memo-Nexus の実製品での旧版書込み遮断、巻戻り防止、実原稿の救済・復元はいずれも NOT_TESTED。受入、公開、Draft解除、マージ、実データ移行は HOLD。本報告は未完を含む中間記録であり完成報告ではない。

## 優先成果と原証拠

- BQ HOLD：第3次 Actions run 48804195710、artifact 16534685289 を隔離一時領域に取得し 3336 bytes、SHA-256 `9fc7cede34122a8b90ba9f14274fee870355e3259c57e5ce48588a916719bbaf` 一致、ZIP 7件の CRC を確認。期限 2026-12-25 23:37:03 JST。一時領域は長期保全先ではない。対象認定・ACL・責任主体・1年以上の保持・復元と定期照合を確認できる保全先が未確定。正式保存、保存先からの別担当の直接取得と全バイト比較、EAM登録は未実施。Drive 一時受渡し認定を長期保全に流用しない。
- Memo #483 HEAD `90d6cec5ed9426a57b8b01696cdc7321015f0b0a` tree `43a97851a26618f5db941b874df13bd50b3e6e1a` は単一ミラー確認と JSON 書出し要求の限定試作。CI は success 1、cancelled 1、skipped 1。旧版遮断、復元、ブラウザー実行は未証明。
- Memo #484 HEAD `41cbf3a2b2c5b9b09f1148db022f52e214cdc46b` tree `e66bd892bcb29fb9e157ed8dec72d3f74a6d0246` は #483 を基点とした部分的静的台帳と合成 IndexedDB 同一／別オリジン対照の試作。独立担当が固定版を取得し構文と試験の制約を静的に確認したが、実ブラウザー起動は双方で失敗。実旧版UI、終了時保存、Service Worker、実製品遮断・救済復元は未試験。
- 部分的静的候補（app.js、#483固定版）：putNote 2641/2662、putCodexThreadSnapshot 2772、添付削除 2840/2855、collections 2881/2894、withLocalRestoreTransaction 3847、updateNotesTransaction 4310、deleteNote 4407、単一 draft mirror 4443、applyPortableBackupTransaction 4995、WebClip 6317、tags 6871、削除 17163/17201、pagehide 18877、visibilitychange 18891。行番号は固定版の目安。呼出関係・旧版到達性・動的観測は未完で全経路台帳ではない。比較用旧基点 `4237b93735acb62e7e95934348119612c5188bce` は #483 の親であり実被害旧キャッシュ版の同定ではない。
- 分離方式：DB名・スキーマ変更は同一オリジンの直接アクセスを防ぐ保証がない。世代照合は全書込み経路が従う必要がある。Service Worker 管理は残存旧タブを単独で無効化できる証明がない。別オリジンはブラウザーの保存領域境界を使う有力研究候補だが、移行・認証・オフライン・添付・迂回の検証が必要。サーバー側の権限・世代管理はサーバー基盤と競合処理が必要。いずれも実製品採用判定前。

## 工程判定

| 工程 | 判定 | 理由 |
|---|---|---|
| BQ | HOLD | 正式長期保存先未確定、独立再取得・EAM未実施 |
| BR | PARTIAL | 静的候補のみ、履歴・実行時を含む全経路未完 |
| BS | PARTIAL | 同一／別オリジン合成試作、実ブラウザー未実行 |
| BT | NOT_TESTED | 固定した実旧版と新版の遮断故障対照なし |
| BU | PARTIAL | 既存単一ミラー #483、複数原稿・添付の救済未実装 |
| BV | NOT_TESTED | 隔離復元・元データとの比較未実施 |
| BW | NOT_TESTED | 指定の実ブラウザー故障対照未実施 |
| BX | PARTIAL | #483 静的独立審査、実ブラウザー・製品回帰未実施 |
| BY | PARTIAL | IL-0〜4 比較の初期研究、費用・運用未実測 |
| BZ | PARTIAL | #13 別ファイル合成試作、独立権限・実停止・復元未実施 |
| CA | NOT_TESTED | Windows 実機未接続 |
| CB | NOT_TESTED | 新 Linux 物理機未接続 |
| CC | PARTIAL | 合成 SQLite と OneDrive API 作成を確認、再取得403・同期と復元未検証 |
| CD | NOT_TESTED | HTTPS直接ページおよび iPhone 実機試験未提供 |
| CE | PARTIAL | #14 概念操作・試験用 IndexedDB 実装、ブラウザー・携帯・全展示未完 |
| CF | PARTIAL | 本報告と9研究先への投稿・読戻し。正式保全・製品独立実試験未完 |

## 台帳、試験、審査

#13 HEAD `af07a48d8d0827b626b000a80d1195374315c0ab` tree `46aceb444bad5554eec4172209cdbf11f39eb875`。主保存・台帳・復旧ファイルは同じ一時ディレクトリで IL-1 相当の配置に留まり、別主体・権限・媒体の独立を意味しない。独立審査担当が旧 HEAD の親世代不正受入れを発見し、修正版を GitHub から取得、付属12条件と追加不正親世代が UNKNOWN/STOP になることを確認。全記録と外部期待値が同時に古くなる場合は検出不能。過去データの実体ハッシュ検証、署名、復元、実停止、並行処理は未完。固定 HEAD の PR CI は確認時なし。

IL-0 同一 DB は共通巻戻りに弱い。IL-1 別ファイルも同一権限・媒体等を共有し得る。IL-2 は保存主体とアクセス権の分離、IL-3 は別媒体、IL-4 は別設備・障害領域を表す。高水準でも下位の権限・鮮度・復元保証は自動的に成立しない。

#14 は #12 HEAD `ecb879d8b55a8339d7a212ae692a704673bdb88b` を基点とする未統合の展示。旧 HEAD `19881bf91b548328c8ce20c81749d47d4f101b82` tree `ec1299c42e0ba08212d623a0556f89623b8c4e9c` は CI run 48872939523 が success、ブラウザー試験ではない。独立静的審査で試験IDを変更しても既読世代を流用できる欠陥を発見、修正 HEAD `666cec5c43b4e94edb0e09bc7d0231c6a7578739` でID束縛と完了後の既読世代更新を実装者が報告。独立担当が修正版を GitHub から取得して静的に ID 束縛と完了後更新を確認。固定版 CI run 48873166868 は success、実ブラウザーは未確認。10シナリオ、直接プレビュー、SSD内部、iPhone試験も未完。

Work Cloud の Chromium 本体が見つからず Playwright が exit 127。構文検査や CI 成功を実ブラウザーの PASS に読み替えない。SQLite WAL 合成試験では 8192 B スナップショットの読戻し・切詰めハッシュ不一致を観測。OneDrive 合成専用領域にファイルと manifest を作成したが再取得は 403 serviceReadOnly。同期クライアント、別機器、復元は NOT_TESTED。実機の NTFS・Linux 物理媒体・iPhone は未接続。

6層（完全性・整合性・原子性・永続性・最新性・復旧可能性）は製品レベルではいずれも十分な証拠なし、UNKNOWN／NOT_TESTED。局所合成実験の部分成功は各層の製品保証を意味しない。

## 横断共有（投稿後読戻し確認）

- Memo https://github.com/tetsujisugimori-coder/memo/issues/429#issuecomment-7634415836
- Calculator Memo https://github.com/tetsujisugimori-coder/calculator-memo/issues/154#issuecomment-7634416757
- git-preservation-gate https://github.com/tetsujisugimori-coder/git-preservation-gate/issues/52#issuecomment-7634416364
- Execution Trust Lab https://github.com/tetsujisugimori-coder/execution-trust-lab/issues/15#issuecomment-7634414912
- Codex-Orchestration-Lab https://github.com/tetsujisugimori-coder/Codex-Orchestration-Lab/issues/27#issuecomment-7634415300
- WebKit Compatibility Lab https://github.com/tetsujisugimori-coder/webkit-compatibility-lab/issues/33#issuecomment-7634417292
- Actions Reliability Lab https://github.com/tetsujisugimori-coder/github-actions-reliability-lab/issues/18#issuecomment-7634417904
- Visual Presentation Lab https://github.com/tetsujisugimori-coder/visual-presentation-lab/issues/6#issuecomment-7634432516
- Intelligence UI Museum https://github.com/tetsujisugimori-coder/intelligence-ui-museum/issues/126#issuecomment-7634433106

Calculator Memo は既存 #130, #142, #144, #146, #150 の関連性を記録した段階。全件棚卸しと固有課題の厳密な比較は未完。

## 実行主体と次の停止条件

2026-12-12 05:47–05:52 JST、Work Cloud Linux 6.18.64。統括 /root、製品調査・試作 /root/memo、展示 /root/museum、台帳実装 /root/ledger、独立審査 /root/review、保全 /root/evidence、実機基盤 /root/platforms。GitHub connector の版は UNKNOWN、Git 2.56.1、Node 24.24.0、Python 3.12.16、SQLite 3.53.1、curl 8.14.1、UnZip 6.00。主体は別サブエージェントだが同じ Work Cloud の共有環境を使用し、独立した設備・保全先を意味しない。

所有者に認定済み長期保存先の対象・領域・ACL・保持・復元方法を確認し、保存後に別担当が保存先から直接取得して全バイト比較する。旧版・新版を固定し隔離ブラウザー実測、実データへ影響しない救済・復元、回帰・故障対照を完成させる。Windows/Linux の物理作業は接続と試験領域確認後、実データ破壊・物理電源断・媒体取り外しは別承認まで禁止。失敗や UNKNOWN を PASS に変換しない。
