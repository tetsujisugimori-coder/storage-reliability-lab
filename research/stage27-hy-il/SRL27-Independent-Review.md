# 第27次 独立技術審査書

実装担当と分かれた `/root/review26` が、統括 `/root` からHY・IA・ILを受任。ギャラリアのWindows Codex Localで別取得・別試行を実施した。同一端末の担当分離。正式CI、現用原稿、現用版の動作は対象外。GitHub CLI 2.96.0、Git 2.53.0.windows.1、Node 24.20.0、npm 11.17.0、Python 3.14.7。

## HY 第26次・第25次・固定製品の照合

| 対象 | 固定値と確認結果 |
| --- | --- |
| SRL #39 | HEAD `54678960d50272e5b5181485c37e395322ede8eb`、tree `ba09930810486af182dc9885d20841c44a31fc45`。Draft OPEN、#38固定HEADを基点に持つ。GitHub TARを別取得し、独立固定票26/26の内容が一致。 |
| SRL #38 | HEAD `05d1a4b74421e9960d415efddf6398b1c66b45fb`、tree `df156eb4358e6d7446f96a477c7c4319a7d2845d`。GitHub上のDraftと公開目録52/52を照合。 |
| Memo #491 | HEAD `bc9bda19fdcb74c0ab17ecf11f1e1f0c43c02e67`、tree `231f24456cdfcb8d87c6e0f456ec94dcaa196666`。GitHub上のDraftと固定TARを照合。 |
| 所有者原票 | #39の第26次承認11項目、#38の第25次承認10項目を読み戻した。現用アクセス等の個別承認を要する境界を確認した。 |

第26次納品の外部SHA-256 8/8、Windows ZIP CRC 55/55、内部目録SHA-256 54/54、キット本体とGitHub 52/52、同梱Memo CRC 158/158・同梱manifest資産SHA-256 152/152。GitHub正本との資産バイト比較はMemo 148/152。残る4 JSONとキットの参考SSI1件の計5件は、すべてキット側CRLFとGitHub側LFだけが異なった。全件でLF正規化後に一致する。厳密な出典バイト比較は **PARTIAL**。初回の厳密照合FAILを保持し、既存配布物とハッシュは保存した。 [第26次固定Draft](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/39) · [第26次所有者承認](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/39#issuecomment-7738978656) · [第25次所有者承認](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/38#issuecomment-7733742088)

## IA OAuth例示設定の独立赤緑・回帰

固定候補 HEAD `238edf8fbab0ea3d59dc89ed38eb3f72cce11115`、tree `d9cdbf4285697f4083b69ba73b9d346089a3b4ad`。親はMemo #491固定HEAD。変更は例示JSONと2テストに限定。例示の許可主体を空配列に変更し、既存の拒否期待を維持した上で、直接検証と別名複写後の拒否対照を追加した。ブリッジ・ランチャー本体の認証、権限、originの実装は固定Git差分で同一。

基点と候補をGit archiveで別展開し、双方について祖先を含め `.git` が存在しないことと固定ロックファイルとの構造一致を確認。通常Windows主体・公式ロック依存99本、SDK 1.32.1、Playwright 1.62.1/オフライン1.64.0を用いた。固定ロックはGit上の正本を起点とし、実行された製品や利用者設定を使用しなかった。

2件の旧症状を基点で **0/2** と確認し、同じ環境の修正版は **2/2 PASS**。関連する2テストファイルは **17/17 PASS**。元の例示設定は同じバイト列でも、Git管理外のファイルとして検証すると受理され、合成Git配下では明示設定をGit外へ置く既存のガードで拒否された。候補はGit外で別名にしても、既存の許可主体の件数制約により拒否された。この3対照と妥当設定の回帰により、例示設定が未編集のまま許可される条件を解消した。

**候補固定版の全件PASS。** 試行 `IA-r-74a56c48`、2026年12月16日00:09:01〜00:10:46 JST。2,115件実行、2,115件PASS、FAIL/SKIP/CANCEL/TODO 0。第26次のWindows全件TAPと、TAPが列挙する2,115件のラベル多重集合は一致した。第25次のクラウドLinux 2,084件との実行集合の同一性は未確定。候補全件TAPのSHA-256 `6a98a83408aa34297f8a0cb58e15e619409c423ab340fdd7c1624e405518729b`。正式CIと現用構成の試験は範囲外。

公開用原票 `HY-Fixed-Receipt.json`、`IA-Independent-Receipt.json`、`IA-Config-Guard-Control.json`。独立試行の生TAP、GitHubアーカイブ、導入ログは担当の作業域に保持。

## IB・IG・IF 別担当の独立追試

通常Windows主体。固定候補4ファイルを別の作業先へ複写し、元と複写のSHA-256一致を確認して実行した。実製品部分は固定Memo #491の合成専用Edgeプロファイルと別オリジン。2026年12月16日00:13:55〜00:14:00 JST、試行 `456dcf14-d647-4806-a875-997817a4a83e`。

- **IB 限定PASS 11/11。** 固定製品IndexedDBに対し、別接続の世代変更、本文指紋がAに戻るABA、最終読取り直後の後着コミット、同一ホストの試験世代下限との比較、世代下限不在のUNKNOWNを確認した。
- **IG 限定PASS 4シナリオ20判定。** 専用の合成IndexedDBで正常4、中断6、後着6、応答喪失4。中断はIndexedDBトランザクションのabortを実測。製品移行と電源断、異なる故障領域からの復元は未検証。
- **IF 限定PASS 12/12。** 同じWindows主体の別プロセスで、一時NTFS領域の別フォルダー不変、同一外部パスの書込み到達、Win32共有モード・ACL拒否、解除後の書込み再開を確認。対象外の許可フォルダーは書込みが続くため、全経路の停止を証明しない。実ブラウザーの外部フォルダー登録、現用版の停止・適用は未実施。

独立IB・IG原票SHA-256 `4ad9f6d2c929ff529ff613bca198b98651db4f37e3f6c1530e92d0817f86b2b9`。独立IF原票SHA-256 `8d978a8a3278e6a068375de03b3f5be7ab0add83af1d8415f6a73843c5230528`。

## IL 配布候補HTMLの独立試験

**限定PASS 18/18。** 最終の操作版とオーナー用静的版を別コピー・同じギャラリアのEdge 159.0.4402.55で確認。SSIの状態遷移・異常応答、独立世代下限と復旧の表示、狭幅、JavaScript無効の静的閲覧を実測した。スマートフォン実機は未実施。

初回は追加した検証器の日本語期待値8箇所が疑問符に文字化けしており、従来8件通過後の最初のSSI遷移で待機が満了した。初回FAILを保持し、実際の日本語画面ラベルに合わせて期待値をUTF-8に修正した。両HTMLのバイト列は初回と再試行で一致。最終検証器SHA-256 `8ea39993ccc3d71f41d5fb3a7fd31dcdeb2fdbda8f00a4f7c8bc3481e74251d9`。

公開用の統合審査原票は `IL-Independent-Receipt.json`。IB・IG・IFの範囲と独立HTML初回FAIL・修正後PASSを含む。現用移行と正式CIは別工程。
