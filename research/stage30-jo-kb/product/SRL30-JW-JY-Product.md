# 第30次 JW・JY 選択救済候補の再検証

ギャラリア、Windows Codex Local。担当 `/root/product26`、統括 `/root`。時刻はUTCを試験原票へ記録した。JP用本文の評価は合成データのみ。現用版、現用原稿、正式CI、GitHubへの書込みは0件。

## JW 実測結果

固定候補 HEAD `89bfd039701fe80eb6af1f3f2b5e80aa01fef66e`、tree `b1730e7b44726f1b12444ddb217519f35fbf573b`。基点 Memo #491 HEAD `bc9bda19fdcb74c0ab17ecf11f1e1f0c43c02e67`、tree `231f24456cdfcb8d87c6e0f456ec94dcaa196666`。差分は `backup-bundle-utils.js` と単体試験。トゥームストーン、復元承認、正本の保存、ワークフロー定義に差分なし。

| 試験 | 基点 #491 | 選択救済候補 | 使い捨てローカル統合 |
| --- | --- | --- | --- |
| 固定Node全件 | 2,113/2,115、既知2 FAIL | 2,114/2,116、同じ2 FAIL | 2,116/2,116 PASS |
| 外部の任意メタデータ・保護対照 | 6/9、修正対象の3対照FAIL | 9/9 PASS | 基点・候補の比較対象外 |
| 実Edgeの選択救済等 | 第29次の固定FAIL原票を維持 | 第30次8/8、選択救済は限定PASS | 未実施 |

Node v24.20.0、npm 11.17.0、同じロックSHA-256、公式レジストリからの `npm ci --ignore-scripts`。基点と候補の残り2件はいずれもOAuth例示設定の試験で、正式候補単独の判定は **PARTIAL**。候補の追加回帰1件はPASS、スキップ等0。使い捨てローカル統合は選択救済候補に別Draft #493の変更を一度だけ適用した試験対象。HEAD `1e6359d61e9f20a54fa7377a47c6a95ceac7df9a`、tree `352d4a24213083357798cb7b8fb9549f58e4d9f0`。候補のHEADと#493は維持した。

外部試験では、標準ZIPパーサーが指定済みの `source`、`explanations`、`fontSettings` を値ごと保持し、未指定と明示nullのキーを必要に応じて省略することを確認。説明の配列以外は従来どおり省略され、その他の真値のスカラーをパーサーが受理する範囲も従来どおり。選択救済はパーサー内で正常な任意値を受理しても、それらすべてを救済後の新原稿へ移す仕様にはならない。既存の機密性検証・非有限値や未定義の拒否、目録改変、削除履歴込みZIP、照合票未確定・不一致の一括取り込み拒否を確認した。元の標準ZIP・各入力メンバーと添付SHA-256は読取り前後で一致した。

実Windows Edge `159.0.4402.55`、Playwright 1.62.1の専用新規プロファイル。固定配布物の152資産を照合し、候補の資産1点だけを差し替えた。標準ZIPの一件選択救済で新規原稿IDと添付IDを作成し、本文と再紐付けした参照、添付327バイト、元ZIP SHA-256を読戻し。通常一括取り込みの別プロファイル拒否と、同一プロファイルの欠損原稿拒否を維持した。別形式 `.mnbackup` の一件選択を別対照として扱う。全件復元や現用への適用は **HOLD**。

## JY Draftの固定コミット提出条件

GitHubの読取りで、#491の頭 `lab/mr11-stage23-fr-gf` は基点SHAに一致し、公開Pagesのデプロイ元は `main` 直下と確認。#493は同じ基点上の別Draft。同名候補枝 `research/stage30-portable-zip-rescue` は確認時に未作成で、同名PRは0件。新規Draftの基底は `lab/mr11-stage23-fr-gf`、候補は `research/stage30-portable-zip-rescue` とする。

`workflow-events.json` の既定枝8・基点14・候補14の定義は `push`、`pull_request`、`workflow_dispatch`。候補枝はいずれのpushブランチ条件にも該当しない。候補HEADのコミット本文に `[skip ci]` があり、発火条件に該当し得る `pull_request` はその抑止対象。手動実行は個別承認対象のまま。Draft状態そのものによる抑止は評価に使わない。調査は取得時点のGitHub Actions定義とPages設定の範囲。提出直前に枝と定義を再読し、提出後は実行一覧を照合する。 [GitHub Actions のスキップ仕様](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/skip-workflow-runs) · [GitHub Actionsのイベント仕様](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows)

固定SHAを新規枝へ送る単一refspecを使う。ローカルbareで空枝条件付き送信と送信先のHEAD/tree一致を実測した。差分から新しいGitHubコミットを作成する方式では同じHEADを維持できない。増分bundleの前提は #491 基点。 [Gitのpush仕様](https://git-scm.com/docs/git-push)

## 提出用原票

- `regression-public.json` に固定3試行の件数、失敗ケース名、依存バージョン、実行時刻、無加工原票のSHA-256を記録。
- `metadata-public.json` に外部対照の個別結果と原票SHA-256を記録。実行器は `portable-metadata-check.cjs`。
- `edge-candidate.json` に固定候補の隔離Edge個別試験と配布SHA・試行IDを記録。
- `workflow-events.json` にreadbackしたGit blob ID、イベント定義、取得時刻を記録。
- 公開用には結果の構造化原票と合成アーカイブを扱う。ホスト絶対パスと詳細診断を含む生TAPはハッシュ固定してローカル専用に保持する。

外部対照を再実行する場合は、固定ソース展開先と添付つき合成ZIPを環境変数で指定する。固定テスト対象は引数なしのNode全件回帰。

```powershell
$env:SRL30_MEMO_SOURCE = (Resolve-Path 'stage30-product/candidate-run/source').Path
$env:SRL30_ZIP_FIXTURE = (Resolve-Path 'stage30-product/srl30-source-fixture.zip').Path
node --test stage30-product/portable-metadata-check.cjs
```
