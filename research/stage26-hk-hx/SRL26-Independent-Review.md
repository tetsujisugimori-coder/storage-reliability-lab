# 第26次 独立技術審査書

独立担当 `/root/review26`。統括 `/root` からHK・HS・HXの検証を受任。実装担当と分離し、Windowsのギャラリアで固定ソースと試験ログを新たに取得した。同一ホスト内の担当分離であり、物理的な独立保全・別端末復元の証拠は工程別に扱う。Node 24.20.0、npm 11.17.0、Python 3.14.7、Microsoft Edge 159.0.4402.55、GitHub CLI 2.96.0。

## HK 固定資料・第24次原票

| 対象 | 照合結果 |
| --- | --- |
| SRL #38 | HEAD `05d1a4b74421e9960d415efddf6398b1c66b45fb`、tree `df156eb4358e6d7446f96a477c7c4319a7d2845d`。GitHub TAR 795,251 B。公開マニフェスト掲載52件のSHA-256が52/52一致。試行 `HK-srl25-b27d995963`。 |
| SRL #37 | HEAD `72cadfe4982312c7348e95dcdf9e6342f2e39f0f`、tree `311b584153838bfba4346ac20e54e4545580ac4f`。第24次追補をGitHubで読戻した。 |
| Memo #491 | HEAD `bc9bda19fdcb74c0ab17ecf11f1e1f0c43c02e67`、tree `231f24456cdfcb8d87c6e0f456ec94dcaa196666`。GitHub PRのHEADとローカルの固定オブジェクトを照合。 |
| 第24次の合成専用Edge再起動 | **限定PASS**。第25次審査で未取得だった原票をローカルで再取得。実行ID `6d7ca9a3-b19c-4919-aab6-c7956d641615`。2026年12月15日05:56:48.400 JST正常終了観測、05:56:49.132 JST同一プロファイル再起動照合。DBの原稿ID・題名ハッシュ・本文ハッシュ・revision 2の一致と、画面の三項目一致を確認。対象は合成原稿1件。 |

[所有者承認原票](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/38#issuecomment-7733742088) · [第25次独立技術審査](https://github.com/tetsujisugimori-coder/storage-reliability-lab/blob/05d1a4b74421e9960d415efddf6398b1c66b45fb/research/stage25-gw-hj/review/independent-review.md) · [第24次追補](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/37#issuecomment-7715978750)

## HS Node全件回帰

第25次の2081/2084と、3件のMCP SDK欠落を照合。第26次では別ディレクトリへ固定Gitアーカイブを展開し、指定HEAD/treeを検査した。第1回の全依存導入で開発用Playwright 1.64.0が公式npmキャッシュに見つからず `ENOTCACHED`。レジストリを用いる再試行は既定の証明書チェーンで `UNABLE_TO_VERIFY_LEAF_SIGNATURE`。両試行はインストール段階で停止し、テスト未実行として原票を保存した。

| 試行 | 結果 |
| --- | --- |
| `HS-regression-2ed208e0ec` | 通常Windows主体、並列4の固定版依存なし対照。検出2,074、PASS2,070、FAIL4。Chart診断・MCP OAuth・Memo Searchのファイル未ロードと、ランチャーの例示設定の期待不一致。 |
| `HS-regression-95910122d6` | 固定ロックファイルと公式npmキャッシュを使用する `npm ci --offline --omit=dev --ignore-scripts --no-audit --no-fund` が成功。MCP SDK 1.32.1を含む本番依存95本。全件発見2,105、PASS2,092、FAIL13。Playwright省略に伴うファイルロード1、既定並列数でポーリング2、管理サンドボックスで `history_permissions` 8、OAuth例示ファイルを巡る期待不一致2。 |
| `HS-regression-1344bba1b9` | WindowsのシステムCAをNodeで使用し、試行専用キャッシュで公式レジストリーから固定依存99本を導入。ロックファイルは同じバイト列。管理境界内、並列4で検出2,115、PASS2,105、FAIL10。ポーリングとChart診断は通過。失敗は `history_permissions` 8とOAuth例示ファイル2。 |
| `hs-acl-targeted-f6df3ab209c744e89a914278f8a91e8c` | 通常Windows主体の合成専用ディレクトリで受信履歴の試験を再実行し10/10 PASS。 |
| `HS-regression-a0bce3852b` | **PARTIAL**。通常Windows主体で新規固定展開、公式依存99本、並列4。2026年12月15日21:01:07〜21:02:57 JST。検出2,115、**PASS2,113、FAIL2、SKIP/CANCEL/TODO 0**。TAP SHA-256 `7d0867fe1d8318ac543d0d824d0b621991d0c29efa2f876f31e5b7e7ec8a4958`。 |

最終2件は、認証設定の例示ファイルを `loadConfig` とローカルランチャーの `validate` が拒否する期待に対し、例外が発生しなかった。管理主体でも通常Windows主体でも同じ2アサーションが再現した。製品固定HEADのコードまたはテンプレートを修正する場合は別の候補として追試する。現用サービスの認証挙動は未測定。

Windows固定版の対照は依存なし2,074、本番依存2,105、開発依存を含む完全導入2,115。PlaywrightなしのChart診断はファイルロード失敗1件で数えられ、導入後に11件のアサーションとして展開した（純増10）。第25次クラウドLinuxの集計2,084は、同じ固定版のWindows依存なし対照2,074に、実測したChart診断の純増10を加えた結果と数値が整合する。第25次のTAP原票は公開目録52件に含まれていないため、Linuxの個別アサーション集合との同一性はUNKNOWN。 [npm ci仕様](https://docs.npmjs.com/cli/v11/commands/npm-ci/)

## HN 固定候補の独立実Edge再実行

最終3ファイルを別ディレクトリへ複写してSHA-256が一致することを確認し、第23次固定Memo ZIPに由来する152資源を再照合した。通常Windows主体のEdge 159.0.4402.55を新規合成プロフィールと別ポートで起動。実行ID `0c3113e8-8434-4cdd-8a18-25016bf993e1`、2026年12月15日21:01:55〜21:02:49 JST。

**12/12 PASS、適用範囲は合成専用の固定製品。** 保存済み原稿と副作用、入力未確定、CDP IME、保存待ち、競合書込み、観測間のABA、最終読取り直後の書込み、取消、添付実バイトと欠損、削除・競合、合成サイズ上限、別タブ製品UI・自動保存の全対照を再現した。第1候補の独立11/11も保存済み。採取器は観測済みのサンプル範囲で検証され、物理IME、独立した最新性、現用プロファイルの到達可能性、実際のディスク満杯は未証明。

| 最終候補入力 | SHA-256 |
| --- | --- |
| `capture-entry.js` | `2def19789fa6f4ad267706b53c3c1b5845de2cc9ac59bf46feda05df3566d73f` |
| `check.cjs` | `d7b500f8b9d429edc045832a5f23d9d8cf7c3c7172b85cf24a556388bfa625e8` |
| `stage25-readonly-snapshot.js` | `eceb58fa76c99be6c37f33540cb432b4a216432ddc3c664a53606d3aa9d7a51b` |

## HU・HV・HX 固定候補の再構成・実測

- SSI試行ID・操作順序の対照は**5/5 PASS**。古い保存応答と競合の拒否、履歴と現在の表示分離を確認。製品実イベントの真正性と別媒体の証明は適用先で再検証する。
- HUは**11/11 PASS**。ローカルWindowsの合成現物で、プロセス終了前後のファイル同期、SQLiteコミット、世代下限とロールバック、隔離読戻しを再現した。容量不足は注入、Cloud同期は模擬、世代台帳は同一ホストの別論理領域。外付け・Linux・遠隔媒体と電源断は未実施。
- 独立GitHub取得の第25次SSIと第26次固定候補を別コピーから再組立てし、操作版と静的版が配布候補と全バイト一致。Edge狭幅で**10/10 PASS**。静的版はJavaScript無効でも4区画を閲覧できた。別コピーに最終 `START-CHECK.cmd` と `launch-lab.py` を配置し、`--smoke` で専用Edgeとループバック配信を通常Windows主体で起動、終了コード0。iPhone実機は未実施。

第25次のモデルをWindowsで再試行した際の限界も原票に残した。採取モデル＋統合27/28（独立ZIP連結1件は `python3` 呼出し未成立）、Python ZIP 8/8、旧SQLite試験はWinError 32の一時ファイル後始末エラー23、旧SSI＋独立対照＋アダプター43/44（ディレクトリ `fsync` のEPERM）。これらのWindows試行は第25次のLinux原票を変更しない。

## HW 一括Run原ログの独立直接再取得

**PASS**。保全担当が登録した認定Drive第2号から、別担当・別コネクター呼出・別ローカル作業域で原ZIPを取得（利用資格とホストは同一）。GitHub Run `48804195710` attempt 1の原配布と10,510バイトが一致。SHA-256 `235f2e584963623e7380c9208369ce9f428f707e524dd29f37fc8c686264aa08`、CRC 2/2、隔離展開・読戻し2/2。原ログ169・170行のHEAD/treeも一致。本人用ID・認証付き参照は公開票に含まない。原ArtifactとEAM現用登録は別工程。

## 原票の収録対象

公開用の原票要約は `HK-Fixed-Receipt.json`、`HK-Owner-Restart-Receipt.json`、`HS-Regression-Receipt.json`、`HN-Independent-Receipt.json`、`HX-Independent-Receipt.json`、`HW-review-local-fpvkiiyq-receipt.json`。TAPや作業域の絶対パス、Drive認証参照、試行ローカル展開先は担当の作業域に保持する。

## HX 審査分界

採取済みバイトの対象範囲、採取トランザクション中と処理後の状態、最新世代や現用切替の可否を個別に審査する。採取前後の同値観測に世代ABAや直後の書込みに対する排他性はない。現用データ、本人用保存先、正式CIはこの担当の実行対象外。
