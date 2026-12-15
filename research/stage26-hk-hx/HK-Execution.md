# HK 実行台帳

2026年12月15日 JST、ギャラリアのCodex Local。Windows PowerShell 5.1.26100.10248、Python 3.14.7、Node v24.20.0、Microsoft Edge 159.0.4402.55。通常Windows主体の言語一覧で日本語の入力方法登録を確認した。入力モード・操作の実測はHLで判定する。C: はNTFS、20:53 JSTの空きは271,927,296,000バイト、可視固定ディスクは1台。外付けSSD、新Linux PC、遠隔製品検証環境の接続・書込み権限は立証していない。

| 担当 / 委任 | 実行環境と対象 | 原票 |
| --- | --- | --- |
| `/root` 統括・HL・HU・HV・成果提出 | Codex Local、合成専用Edge・ローカル媒体。ブラウザーは新規専用プロファイル、Node Playwrightは既存の固定依存。試行と外部提出を分離 | `HL-summary.json`、`HU-local-media.json`、`HX-browser.json` |
| `/root/product26` (統括から委任) | Codex Localの別実行。HM・HN の #491 実Edgeと実IndexedDB、HRの旧・新固定候補 | `product/` の実行票 |
| `/root/review26` (統括から委任) | 同一ギャラリアの別担当・別作業域。第25次公開成果の再取得、Memo固定回帰、追加独立対照 | `SRL26-Independent-Review.md` と `review/` の受領票 |
| `/root/custody26` (統括から委任) | Codex Local・GitHubとDriveの許可済み経路。Run ZIP、原Artifactと認定先、正式CI前提 | `custody/` の技術票 |

05:57 JSTの第24次原票を取得し、別担当が原バイトSHA、試行ID、製品固定HEAD/tree、前後の画面とDBを照合した。試行 `6d7ca9a3-b19c-4919-aab6-c7956d641615`、正常終了 05:56:48.400、同じ専用プロファイルで再起動 05:56:49.132。対象は合成1件 revision 2。原票の所在は本人用作業の既存フォルダー。今回の新規物理IME試行は別原票。 [独立照合票](review/HK-Owner-Restart-Receipt.json)
