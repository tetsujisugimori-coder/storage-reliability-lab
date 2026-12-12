# CO・CQ・CY 作業原票索引

担当 `/root/inventory`。依頼・委任元 `/root`。ギャラリアの Windows Codex Local。Codex CLI 0.177.3、Windows PowerShell 5.1.26100.10248、Git 2.53.0.windows.1、GitHub CLI 2.96.0、Python 3.14.7、ripgrep 15.2.0。ブラウザーや現用プロファイルを使用していない。接続ツールは応答にサービスのバージョンまたはサーバー実行IDの記載がないため、名称と確認範囲を記録する。

| 実行ID | 時刻 (JST、2026-12-13) | 役割・経路 | 結果 |
| --- | --- | --- | --- |
| `SRL17-CO-CQ-INVENTORY-20261213-01` | 00:01〜00:05、合成fixture基点の再照合 00:11〜00:12 | 固定資料、GitHub連携、GitHub CLI、Git、ripgrep | 研究 #22、Owner review、Memo #476、#472・#477、製品・研究固定版を照合。fixture tarのGit由来HEADは #472 `2b53f2a64eacae9cd2a011822dd26da9e1f75a59` と #477 `7d9bc0d18bdea9fec18976fe3319ff0604251538`。展開済みのアプリ、スキーマ、worker、登録処理、同期ストレージ各5ファイルは対応するtarのバイトと一致。現用棚卸しの実測はHOLD |
| `SRL17-CU-REFERENCE-20261213-01` | 00:02〜00:03 | Python zipfile/hashlib、独立原票 | `activation-g1zqmZ` 原票と第16次独立ZIP内の同名 member の再照合 PASS。過去の移行負対照は 10 PASS・1 FAIL |
| `SRL17-CY-CUSTODY-20261213-01` | 00:01〜00:05 | GitHub CLI、GitHub連携、Google Drive連携、Python zipfile/hashlib | 原Artifactメタデータ・2既存原ZIPの全バイト/CRC一致。中央 #56の当案件適用外、#58 Draft。正式保全・EAM HOLD。R4所在 UNKNOWN |
| `SRL17-CY-SCHEDULE-20261213-01` | 00:01〜00:05 | Automations非公開照会、カレンダー連携、Windowsタスク読取り照会 | Automations25件に一致なし、primary対象時間帯0件。Windowsタスク照会はアクセス拒否またはパス不成立。本番自動登録 UNKNOWN |
| `SRL17-CO-LAUNCH-20261213-01` | 00:06〜00:10 | Python、合成Windowsショートカット、Windowsファイルハンドル | 合成URL出力と10/10初回対照。PowerShellのstderr取り込み時にunittestの進捗を `NativeCommandError` 形式で表示したがテスト終了0。初回原ログ保持 |
| `SRL17-CO-LAUNCH-20261213-02` | 00:11:12〜00:11:21 | Python、合成Windowsショートカット、Windowsファイルハンドル | 11/11 PASS。書込みハンドルがある場合に読取りを拒否する対照を追加し、試験進捗はstdoutへ分離。ログ `CO-launch-synthetic-final.log` |

本担当は第17次製品の実装・独立製品審査を担当していない。現行環境へのアクセス、外部への新規保存、既存タスク変更は実施していない。
