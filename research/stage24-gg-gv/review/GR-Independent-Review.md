# 第24次 GG・GR 独立技術審査

審査担当 `/root/review`。実装担当と分かれたCodex Localのセッションで、第23次成果をギャラリアのWindowsから取得した。Windows実効主体 `CodexSandboxOffline`。固定作業領域のGit/配布ファイルは読取り、専用の審査作業領域には新規作成。GitHubは読取りAPIで確認した。Git 2.53.0.windows.1、Node.js 24.20.0、Python 3.14.7。担当、Gitオブジェクト領域、展開領域、Node試行、一時ディレクトリを分離した。異なる物理ホストでの審査は **NOT_TESTED**。

## 審査した固定対象

| 対象 | HEAD | tree | GitHubと別Git領域 |
| --- | --- | --- | --- |
| Memo-Nexus 第23次 | `bc9bda19fdcb74c0ab17ecf11f1e1f0c43c02e67` | `231f24456cdfcb8d87c6e0f456ec94dcaa196666` | 両者一致、[Draft #491](https://github.com/tetsujisugimori-coder/memo/pull/491) |
| SRL 第23次 | `706c264912de604bc7e59a00831a5f8837e6a5b3` | `fef8196eaadf497e81f38da241e3044b2cc18f2d` | 両者一致、[Draft #35](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/35) |

## GG 固定版の再取得と照合

| 項目 | 判定・根拠 |
| --- | --- |
| GitHubとGit bundle | **PASS**。GitHubの各Draft HEADとGit commit treeをGETで照合。ローカル配布の増分bundle 2本を別々の空のbare repoへ取り込み、採取元から基点だけを取得してから各bundleをverify・fetchした。基点だけの状態に候補HEADが存在しないことを確認し、取込後のHEAD・treeはAPIと一致。実行期間を含む [GitHub読戻し原票](receipts/GG-github-readback.json) と [ローカル再取得原票](receipts/GG-fixed-delivery.json)。 |
| 配布ファイル | **PASS**。配布SHA-256一覧9件一致。Memo ZIPは739,620バイト、CRC 158/158、Web資源152件、ランチャー5件が固定Gitと一致した。オフライン78資源のSHA-256とworker revision、別展開先からの全件読戻しが一致。[配布照合原票](receipts/GG-fixed-delivery.json) |
| SRL研究成果と合成原票 | **PASS**。研究ZIPは77 CRCと固定SRL Git blob 76件、合成原票ZIPは31 CRCと目録記載30件が一致。重複収録の23原票の全バイトは両ZIP間で一致した。第23次独立審査書はGit固定版のSHA-256 `b864274cb72f70e209607293c7f94c32e654be6d70f18f958f0e1119a58758d2` と一致。[配布照合原票](receipts/GG-fixed-delivery.json) |
| 研究ZIPの初回照合 | **FAIL → PASS**。Windowsの `git archive` による改行変換が初回比較に入り、配布ZIPと直接取得したGit blobは同じと再確認した。再試行はGit blob IDを配布バイトから計算して照合した。[初回失敗票](GG-first-attempt.md) |
| 本人専用原本 | **PASS（取得照合・限定画面観測）**。所有者指定の2本だけをギャラリア内で読み、取得票のサイズ・SHA-256と再照合した。ローカルデコーダーと日本語OCRで画面ラベルを限定照合。映像、フレーム、OCR全文の外部転送はなく、詳細は本人専用追補で管理する。録画と当時のDBの対応は **UNKNOWN**。 |
| 第3次原ZIP | **PASS（収録済み複製の照合）**。合成原票ZIPに収録された既存コピーは3,336バイト、SHA-256 `9fc7cede34122a8b90ba9f14274fee870355e3259c57e5ce48588a916719bbaf`、CRC 7/7。認定保全先からの直接再取得・EAM登録はGS担当の原票を参照。 |

## GR 再試験と第24次の判定範囲

| 試験 | 判定・根拠 |
| --- | --- |
| Memo固定版ルート回帰 | **PASS**。固定版を別領域へ取得し、120ファイル、2,010/2,010、失敗・取消・スキップ・TODO 0。既存依存キャッシュは解決済み3種類とMCP SDKを含み、参照lockバイトが固定版と一致。TAPとstderrの指紋は受領票に記録。TAPには試行場所が含まれるため、作業ホスト内の原票で管理する。[実行原票](receipts/GR-fixed-memo-regression.json) |
| 第23次合成SQLite切替・救済 | **PASS**。配布内と対応する17ファイルのSHA-256を別試行領域への複写前後で照合。テスト18/18とデモ5/5。停止拒否・照合後更新で切替なし。確定途中の失敗で受領票なし。成功応答喪失で受領票を再取得。正常経路と復旧試行で編集後のデータ指紋を保って新バンクへ復帰した。[実行原票](receipts/GR-fixed-sqlite.json) |
| 通常入力と再起動読戻し | 第23次独立原票は固定Git・合成原票ZIPとの照合 **PASS**。第24次の実機試験はGH/GI担当の試験票を参照。 |
| 物理IMEと内部DB | **NOT_TESTED**。録画原本と実IndexedDBの同一試験中の証拠が必要。第23次のNode回帰やEdgeキーボード原票から物理IMEを認定できない。 |
| 実保存エンジンの切替・復旧 | **HOLD**。旧版の実書込み停止と実製品での切替が未成立。第23次SQLiteでの合成成功は実IndexedDBの確定に適用できない。 |
| 実物理保全・本人Cloud保全・別環境復元 | **NOT_TESTED**。現用データ、独立物理媒体、本人Cloudの実証はGM/GSの独立取得と復元原票が必要。 |
| 第24次SSI・製品アダプター | **PASS（隔離状態契約）**。別領域に固定したソースで5/5。純粋な取消と先行編集の保持、失敗・救済・再試行、旧応答、世代違いの観測、製品・文書の混同、救済後の次入力を検証。実製品アダプターは試作段階で、保存主・独立観測主体の真正性は接続側の証拠が必要。[SSI独立原票](receipts/GR-stage24-ssi.json) |
| 第24次の研究室HTML | **PASS（合成・ギャラリアEdge）**。固定ソース7ファイルを複写し、2種類のHTMLを再生成して配布候補と全バイト一致。Edge 159.0.4402.55の新規専用プロファイルでCDP IME純粋取消、通常入力、DB確定、別接続読戻し、保存失敗からの救済と次編集、競合、差分・下書き判断を確認。狭幅、JavaScript無効の静的版で10室とHOLDを確認。該当実機はWindows、iPhone実機は **NOT_TESTED**。[再生成原票](receipts/GR-stage24-html-reproduction.json) · [Edge独立原票](receipts/GR-stage24-edge-final.json) |
| 第24次の切替・復旧キット | **PASS（研究室用単一IndexedDB）**。Edge試行内の正常、後着、同時、切替中止、成功応答喪失、確定票不一致、旧ZIP・新版編集後の復旧、正本・確定票同時巻き戻りの8条件27手順が成功。比較対象は合成データで、同時巻き戻り検出の世代下限は実行中の別変数を使用した。永続的な別障害領域の基準、複数DBを跨ぐ製品切替、異なるホストの復旧は **NOT_TESTED**。[Edge独立原票](receipts/GR-stage24-edge-final.json) |
| Edge起動の失敗原票 | **環境起動 BLOCKED、回復後PASS**。管理サンドボックス内の起動2件でタイムアウト・クラッシュとなり、Windows named pipeへのアクセス拒否とGPUプロセスの異常終了を観測した。承認付き最初の試行はサンドボックス作成の複写先がACLで読めなかった。承認主体が直接読める配布候補を既知のSHA-256と照合して別領域に複写し、ブラウザー審査16/16へ到達した。[起動初回](receipts/GR-stage24-edge-initial.json) · [再試行](receipts/GR-stage24-edge-retry.json) · [ACL停止](receipts/GR-stage24-edge-acl.json) |

現時点のWindows限定受入Aは **HOLD**。この審査は固定成果の整合性と再現性を確認した。所有者操作、実データの世代と切替には各証拠が必要となる。
