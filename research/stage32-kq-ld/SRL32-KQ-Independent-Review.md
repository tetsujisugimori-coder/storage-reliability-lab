# 第32次 KQ 独立技術審査

担当 `/root/review26`。ギャラリアの Windows Codex Local で、同一ホストの別作業先にGitHubから2系統を新規取得した。

## 固定成果と公開範囲

| 系統 | 固定Git | Windows確認ZIP |
| --- | --- | --- |
| Draft #44 | HEAD `94ab0af224c4b30af97d7527f29ef90740eba54c`、tree `9eeb14c6f310ffaeeb7922b7ce0e0d27690aef17` | GitHubの生blobを取得。12,307バイト、SHA-256 `710bd7a3a85ba421581b497a43cddb748588635b0ca9118d4166ec6a07381725`、CRC9/9、内部SHA-256と対Gitバイト8/8、外部目録19/19。 |
| ギャラリア補完 | HEAD `a39b9a01075f5f6a9e5f9679978cfa6684400cfb`、tree `d436ec6acb16ec899d0cdb997805211c38eed6da` | ローカル納品ZIP84,048バイトを公開Gitと直接照合。SHA-256 `f197f074d3902022356d3a2607a7bf17e2cd1710548512ed2fc0918254dded5f`、CRC49/49、内部目録48/48、対Gitバイト47/47、外部目録12/12。 |

両系統の親は #43 `5513b353092789d9f9da37831ece1624175d45d0`。公開範囲には報告、合成資材、原票の公開要約と指紋が含まれる。各試行の生TAP、ログ、本人専用原票は両固定系統の公開作業範囲に含まれない。GitHub Actions・チェックの取得件数は各0。公開レビューはCOMMENTEDで、研究承認は14/14。実原稿の作業比較に関する両記録は同一対象の補完根拠として扱い、件数を重複集計しない。[所有者レビュー](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/44#pullrequestreview-6381933770) · [ギャラリア補完](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/44#issuecomment-7788408676)

## 統合成果の照合

Draft #44の記録は `3d60f73926b0d6302dc05f534e08f1f750671666`、補完は `171fbe519be533191ecf9d2f2416add7f499e0fb`。両公開原票の製品tree `352d4a24213083357798cb7b8fb9549f58e4d9f0` とnpmロックは一致した。補完のローカル合成bundleから実コミットと親 #493・#494を再取得し、新規取得した公開両親から再計算したmerge-treeも一致した。GitHubのコミット参照は両統合HEADともHTTP 404。#44側の統合コミットの同一性主張は固定公開原票に基づく。

独立初回は #44側2,100/2,116、補完側2,115/2,116。前者は `MEMO_SOURCE` 未設定による合成試験参照の16失敗、後者は別試行の有限ポーリング1失敗。いずれも再実行2,116/2,116。試行自体とハッシュは別で、合成回帰の試験規模は2,116件として扱う。受入A、現用切替、日常利用再開、正式CI・採用はHOLD。[KQ独立受領票](KQ-Independent-Receipt.json)

## Memoの依存関係

取得時の `main` は `4237b93735acb62e7e95934348119612c5188bce`、tree `c37ae017751e7d4300063402a91a7b3b37c30784`。GitHubの固定コミット比較では `main` は3件の祖先で、#491は69コミット先、同じ #491を基点とする #493・#494は各70コミット先。3件をOPENのDraftとして確認した。[Memo #491](https://github.com/tetsujisugimori-coder/memo/pull/491) · [OAuth #493](https://github.com/tetsujisugimori-coder/memo/pull/493) · [選択救済 #494](https://github.com/tetsujisugimori-coder/memo/pull/494)
