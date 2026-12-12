# DK・DL 作業ログ

実行担当 `/root/custody18`、委任元 `/root`。Windows PC ギャラリア、Codex Local、Codex CLI 0.177.3、Windows PowerShell 5.1.26100系、Python 3.14.7、Git 2.53.0.windows.1、GitHub CLI 2.96.0。非共有DriveはGoogle Drive連携と.NET認証済みファイル参照。ChatGPT Automations・Google Calendar連携はサービス版・サーバーIDの応答表示なし。時刻はJST。

| 担当工程・実行ID | 日時 | 経路・観測 |
| --- | --- | --- |
| `SRL18-DK-POLICY-20261213-01` | 2026-12-13 00:55〜01:02 | GitHub CLI、中央main固定版 v0.5.0・#54対象コメント・#43正式統合・#56用途範囲・#58 Draft・旧規約のLevel 2要件を読み戻し |
| `SRL18-DK-GITHUB-20261213-01` | 2026-12-13 00:56:38 | GitHub RESTの原Artifact取得、Python zipfile/hashlib、既存ローカル3コピーと全バイト・サイズ・SHA-256・CRC一致、7ファイルの分類 |
| `SRL18-DK-DRIVE-20261213-01` | 2026-12-13 00:57〜00:59:52 | 既存Driveの領域とファイル非共有表示、メタデータSHA-256一致。管理シェル .NETのWin32Exceptionを保持し、通常ユーザー権限で新発行の認証済み参照をTLS検証付きで読み取った。全バイト・CRC一致 |
| `SRL18-DK-SCHEDULE-20261213-01` | 2026-12-13 00:57〜01:00 | ChatGPT Automationsの25件、Calendar primary限定期間、Windows ScheduledTasksの限定語。実登録はUNKNOWN。追加登録・通知先変更なし |
| `SRL18-DL-R4-LOCAL-20261213-01` | 2026-12-13 01:00 | Python標準入力内のPowerShellコードページ変換で日本語を含む正規表現が壊れ、初回探索はFAIL。ファイル保存のUTF-8に切り替えた |
| `SRL18-DL-R4-LOCAL-20261213-02` | 2026-12-13 01:01 | Python、git cat-file、GitHub REST、Google Drive検索。該当する固定object・候補無し。R4所在UNKNOWN |
| `SRL18-DK-MANUAL-CONTROLS-20261213-01` | 2026-12-13 01:03:08 | Python検証器、実GitHub/Drive原物の合致PASS、1ビット変更した隔離対照FAIL、存在しない入力HOLD |

取得済みの2原ZIPは作業領域の新規ファイル。外部保存先や中央台帳への書込み、共有設定、タスク登録、実原稿アクセスを行っていない。第18次の同一担当による二経路検証と、別担当による案件正式保存後の直接再取得を区別する。
