# 第31次 KI 公開3版の隔離統合

ギャラリアの Windows Codex Local で `/root/product26` が実装試験を担当。GitHubの公開 #491・#493・#494 をRESTでツリー・親まで読戻し、Gitの各PR refを隔離ローカルへ取得した。3件は取得時点でOPENのDraft。現用プロファイル、実原稿、本人用保全領域、GitHub・本番への書込み、正式CI実行は0件。

| 対象 | HEAD | tree |
| --- | --- | --- |
| #491 基点 | `bc9bda19fdcb74c0ab17ecf11f1e1f0c43c02e67` | `231f24456cdfcb8d87c6e0f456ec94dcaa196666` |
| #493 OAuth | `238edf8fbab0ea3d59dc89ed38eb3f72cce11115` | `d9cdbf4285697f4083b69ba73b9d346089a3b4ad` |
| #494 選択救済 | `89bfd039701fe80eb6af1f3f2b5e80aa01fef66e` | `b1730e7b44726f1b12444ddb217519f35fbf573b` |
| 第31次ローカル統合 | `171fbe519be533191ecf9d2f2416add7f499e0fb` | `352d4a24213083357798cb7b8fb9549f58e4d9f0` |

統合は #493 と #494 を二親に持つmerge commit。対象の実装差分はZIPパーサーとOAuth例示設定。既存の保存・通常復元・トゥームストーンのコードに変更なし。GitアーカイブのPAXコミット情報、固定ロックを照合し、原票へNode/npmと実時間を記録した。

[Memo #491](https://github.com/tetsujisugimori-coder/memo/pull/491) · [Memo #493](https://github.com/tetsujisugimori-coder/memo/pull/493) · [Memo #494](https://github.com/tetsujisugimori-coder/memo/pull/494)

## 全件ローカル回帰

固定Gitアーカイブを展開し、同一公式npmロックから依存を導入。Node v24.20.0、npm 11.17.0、MCP SDK 1.32.1、jose 6.2.12、Playwright 1.62.1。Nodeの標準全件回帰は **2,116/2,116 PASS**、FAIL、SKIP、CANCEL、TODOは0件。全原票は環境ローカルに保持し、公開用原票にはカウント・日時・SHA-256を記録した。

## 重点試験

| 対象 | 結果 | 観測範囲 |
| --- | --- | --- |
| バックアップ、削除保護、OAuth、起動設定のNode重点試験 | **97/97 PASS** | 第30次で基点と選択救済候補単独に残ったOAuthの2件も明示PASS。合成認証設定の明示要求、エイリアス拒否、通常設定受理など。 |
| 任意メタデータの外部対照 | **9/9 PASS** | 有無・明示null・不適合、機密性検証、目録変更の拒否、元ZIPと添付不変。 |
| 実Edgeの通常取込、選択救済と添付 | **限定PASS 27/27** | 元ZIPのSHA-256と新規原稿ID。選択外原稿の除外、欠損添付の拒否、新規添付ID・実バイト・参照。同一IDの上書き防止、削除履歴消失後および照合前後の競合で確定拒否。別プロファイルの通常側への書込み0。 |
| 実Edgeの削除競合 | **限定PASS 4/4** | 合成のライブ削除、同タブ再読込、ポップアウト起動と再読込。削除復活防止と救済本文保持を確認。 |

実Edgeは 159.0.4402.55、ループバックのみ、固定Gitアーカイブの製品コードを使用した。既存テスト `restore-history.e2e.cjs` は画面の出典説明を含む全文を本文と比べ、救済後の照合で **FAIL**。初回原票を保持した。別ハーネス `restore-oracle.cjs` は固定テストのSHA-256を検証し、入力した合成本文を判定値に使い、故障注入でIndexedDBを直接変更した後は通常の再読込を待つ。この2点だけをテストに適用した最終試行で27項目が成立した。途中試行のSHA指定誤りと、読込み前に操作して製品が書込みを安全に止めた記録も保持した。製品のHEAD/treeと保護コードは維持した。既存原票のFAILを含むため、ブラウザー試験の実行器全体の終了コードは1。

重点試験の件数は互いに重なるため、合計を回帰の分母へ加算しない。 `KI-Full-Regression.json` と `KI-Focused-Tests.json` は個人パスや生ログを除いた公開用原票。

## 再現方法

増分bundleには統合コミットと両親の差分を収録し、#491のGitオブジェクトを前提とする。隔離済みの #491 調査リポジトリでbundleを取得し、アーカイブを生成するか、保存済み `integration.tar` のSHA-256を照合して使う。試験は専用作業領域を新規作成して行う。

```powershell
python -B stage31-product/full-regression.py stage31-product/integration.tar stage31-product/another-run 171fbe519be533191ecf9d2f2416add7f499e0fb 352d4a24213083357798cb7b8fb9549f58e4d9f0
python -B stage31-product/focus-check.py stage31-product/another-run/source stage31-product/another-focus-node 171fbe519be533191ecf9d2f2416add7f499e0fb --mode node
python -B stage31-product/focus-check.py stage31-product/another-run/source stage31-product/another-focus-browser 171fbe519be533191ecf9d2f2416add7f499e0fb --mode browser
```

試験範囲は合成データ、ループバックと隔離ブラウザー。正式CI、現用切替、実原稿復元、別ホストの審査は個別判定。
