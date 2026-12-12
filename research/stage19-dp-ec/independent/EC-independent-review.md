# 第19次 独立技術審査

総合 **PARTIAL**。GitHubの最終製品候補は配布一致、Linux保護配信、容量超過時の救済と後着世代の回帰に合格。ギャラリアのWindows通常起動、現用原稿と添付の退避・復元、安全切替および日常利用開始は **HOLD**。

| 項目 | 判定と根拠 |
| --- | --- |
| 最終固定版・配布 | **PASS**。別作業域でGitHubから最終ブランチを新規取得しHEAD `8be5da4252f11e76bcf54de55575b361a15e7b8e`、tree `2268bcebd5a0e02f3238e6db2dd6471df599610c` を照合。配布ZIPは732,967 B、SHA-256 `6ce6a4bbcce36a604e7f60fa5ed935ce5fd0f4cc1f56f88cbec48778b73bdf21`。CRC 158/158、うち152件のWeb配布資材と5件の起動資材をGit blobと全バイト照合。残る1件は配布目録のHEAD、tree、全Web資材のハッシュを照合。 |
| DU 配信処理 | **Linux PASS／Windows NOT_TESTED**。64 KiB + 26 Bの固定資源を、旧版は一括、新版は32 KiB・32 KiB・26 Bの各writeで送ることを呼出境界で記録。連結バイトとContent-Length一致。最終ZIPの実Linux保護ランチャーから約938 kBのapp.jsを全バイト受信し、配布目録とSHA-256一致。Chromiumでエディタ表示・編集・保存・読戻しを操作。Windows CMD、可視Edge、アクセシビリティ観測器はギャラリアで未再検証。起動障害の根本原因 **UNKNOWN**。 |
| DW 実容量故障・読戻し | **合成PASS**。専用Chromium156で起動前に容量を上書きし、添付と本文の書込みで実 `QuotaExceededError` 2件。永続側revision 2の本文を保持したまま、編集側revision 3との差を表示。救済ZIPから未保存本文、保存済みGIF、追加失敗PDFをPythonで独立解析し、CRC及びSHA-256照合。 |
| DW 照合状態・競合修正 | **合成PASS**。同長の破損ZIPを拒否し、正しいZIP・TXTを照合。先に選択した正常ファイルの読取り中に後の誤ファイルを選ぶ故障対照で、先行候補 `100e991` は遅い成功が後の不一致を上書きした。最終候補で後の不一致表示が維持されることを確認。同一タブで最後に出力した1点の照合を対象とし、復元・最新性の判定は別途必要。 |
| DX 後着差分 | **合成PASS**。最終固定版で既存独立キット4/4。21世代を16件と5件に分けて回収し、本文を元に戻した世代と添付のみの差を検出。表示後の正本変更、確定後の応答喪失、正常終了とプロセス再起動後の冪等性を確認。比較元欠損時はUNKNOWNで監視点を進めない。 |
| DS・DT・DV・DY・EA | **本審査の製品候補試験外**。隔離復元、外部フォルダー権限、最新性台帳、証拠保全の各担当原票を参照。現用アクセス、Vault ACL、Windows実機、独立した物理保管領域の確認は未実施。 |
| DZ・MR-11 | **HOLD**。Windows通常起動の再検証、現用データの全件退避と復元、切替の個別承認が必要。 |

## 再試験の記録

2026-12-13 07:18–07:29 JST、独立審査担当がWork Cloudの新規クローンと専用合成ブラウザー領域で実施。Debian 13/Linux x86_64、Git 2.56.1、Python 3.12.16、Node.js 24.24.0、Playwright 1.57.0。救済の確認はChromium 156.0.8078.129、後着回帰はChromium 153.0.8010.0。両方とも独立した新規合成のブラウザー実行、同一クラウドホスト・同一実行主体。現用Edge・現用データ・Windows ACLには接続していない。既存DXキットのEdge指定は専用アダプターでLinux Chromium実行ファイル指定に置換し、試験コードの本体は固定Gitから複製。ローカルHTTPに限定した。

| 原票 | 記録 |
| --- | --- |
| `ZIP-final-independent.json` | 新規HTTPS再取得した最終候補と最終配布ZIPの独立照合。 |
| `DW-final-independent.json` | 最終候補の書込み故障・救済・競合対照7/7、Linux起動時刻と資源受信結果。 |
| `DW-100e991-before-fix.json` | 修正前の6合格と連続照合競合1失敗。 |
| `DW-quota-benchmark-startup-after.json` | CDP上限を初回起動後に変更した負対照。上限の表示は変化したが添付書込みは成立。起動前設定の試験で実abortを確認。 |
| `DX-final-independent.json` | 最終版の後着回帰4/4。 |
| `DU-writer-calls.json` | 第18次／第19次の送信単位と資源ハッシュ。アプリ側のwriter呼出を観測。実ネットワークのTCPパケット境界は測定外。 |

製品Draft #486は実行候補の記録。正式CI、マージ、公開、現用適用は各受入条件の確認対象。https://github.com/tetsujisugimori-coder/memo/pull/486
