# 第27次 IA　OAuth例示設定の修正と回帰

ギャラリアのCodex Local。実装担当 `/root/product26`、委任元 `/root`。通常Windows主体で、祖先に `.git` を持たないGitアーカイブを試行ごとに独立展開した。固定版から修正候補を分離した。

| 対象 | HEAD | tree |
| --- | --- | --- |
| 第26次の基準 Memo #491 | `bc9bda19fdcb74c0ab17ecf11f1e1f0c43c02e67` | `231f24456cdfcb8d87c6e0f456ec94dcaa196666` |
| 第27次 IA候補 | `238edf8fbab0ea3d59dc89ed38eb3f72cce11115` | `d9cdbf4285697f4083b69ba73b9d346089a3b4ad` |

## 原因と差分

`loadConfig()` は祖先に `.git` を持つパスの実運用設定を拒否する。第26次回帰のGitアーカイブ展開先には `.git` がなく、例示ファイルには形式上有効な架空の許可利用者IDが1件あったため、その内容は `validateConfig()` を通過した。ランチャーの `validate()` も同じ `loadConfig()` を呼ぶため、例示ファイルが拒否されるべき2つのアサーションが失敗した。静的設定検証と現用サービスの認証挙動は別の検証境界である。

例示ファイルの `allowedSubjects` だけを空配列に変更し、既存の必須条件で拒否させた。2つの既存テストに設定内容単体とチェックアウト外コピーの拒否対照を加えた。認証実行時のコード、公開パス検査、ローカルランチャー、依存ロック、ワークフローに差分はない。 [修正差分](IA-OAuth-Example.patch)

## 公式依存と試験範囲

Node 24.20.0、npm 11.17.0、Git 2.53.0。各試行の空のnpmユーザー・グローバル設定と専用キャッシュを用い、公式npm registryの `npm ci --prefer-offline --ignore-scripts --no-audit --no-fund` をWindows CAで実施した。固定ロックSHA-256 `eab9ef2f7a5400e3e91e1016a86faa9484eca4c7b060b7bb938e7812f110e06d`。認証試験には合成設定・合成主体・隔離フィクスチャだけを使用した。

| 試行 | 結果・境界 |
| --- | --- |
| `base-repro` | 基準版の対象2件で2件FAILを再現。試験名は第26次と同じ。原ログを保全。 |
| `fixed-run` 対象 | **2/2 PASS**。例示設定の直接読取り、アーカイブ展開先とコピー先、明示的なテスト設定の対照。 |
| `fixed-run` 関連 | **39/39 PASS**。OAuth・Discovery・ランチャー・Memo Searchの既存試験。 |
| `fixed-run` 全件 | **2,115/2,115 PASS**。FAIL・SKIP・CANCEL・TODOは0件。2026年12月16日00:07:59.932〜00:10:01.588 JST。TAP SHA-256 `792ccd63770c678052ee0d1a1732e592ea986799867e32eeb299e4afdee233e3`。 |

[照合済み試験受領票](IA-Receipt.json) に依存の実バージョン、試験前後の時刻、初回失敗と最終回帰のSHA-256を記録した。生ログ・ソース展開・キャッシュはホスト内 `evidence/` に保持する。

同じ試験構成を再実行するには、増分Git bundleを第26次基準HEADのあるローカルリポジトリへ取り込み、各固定版を `git archive --format=tar` で出力し、 [試験ランナー](retest.py) にアーカイブと新規試行先、固定HEAD・treeを渡す。現用サービス、実認証情報、公式CIは今回の実装試験の範囲外。
