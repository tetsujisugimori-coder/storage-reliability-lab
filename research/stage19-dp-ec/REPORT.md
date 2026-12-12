# Storage Reliability Lab 第19次 DP〜EC クラウド実施報告
**総合 PARTIAL。現用原稿の退避、Windows限定受入A、日常利用はHOLD。**
第18次の固定研究・製品をGitHubから再取得した。ギャラリアの第19次先行ファイルは未取得。公開先行報告をもとにクラウドで候補を再構成し、Windowsの既報値は実機の再試験と区別した。
- [第18次研究Draft](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/25)
- [先行報告・所有者承認](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/25#issuecomment-7660007062)
- [第19次製品Draft](https://github.com/tetsujisugimori-coder/memo/pull/486)

| 固定対象 | HEAD | tree |
| --- | --- | --- |
| 第18次研究基点 | `65442980945491d4a7010e23a508718b751566d3` | `24bedc443506a62506d5df161714c337eaed6c9f` |
| 第18次製品基点 | `bb4cf1aedef272f6cb02d3f152ffb2fe396fb75d` | `e4988ffcf2cefc71c04b3d5b1ddb999fc32bb80a` |
| 第19次クラウド製品 | `8be5da4252f11e76bcf54de55575b361a15e7b8e` | `2268bcebd5a0e02f3238e6db2dd6471df599610c` |

配布ZIPは732,967 B、SHA-256 `6ce6a4bbcce36a604e7f60fa5ed935ce5fd0f4cc1f56f88cbec48778b73bdf21`。GitHubから独立に新規取得し、CRC 158/158、配布資材157/157、配布目録を照合。製品単体試験2,110/2,110、Linux起動配信19/19。

| 工程 | 判定 | 観測と判断 |
| --- | --- | --- |
| DP・DQ | UNKNOWN / PARTIAL | お気に入りの候補のみ。公開入口は固定Gitと全バイト一致。現用タブの実行版や実ストア未観測 |
| DR・DR-2 | HOLD | 合成読み取り5/5。スナップショットと前後の変化を確認。現用退避とWindows ACLは個別承認・実機待ち |
| DS | 合成PASS／現用HOLD | 合成の隔離復元3/3、9区画全バイト、添付実体と参照、終了と再起動後の読戻し |
| DT | PARTIAL | Linux Chromium実旧版の5/5。プロファイルのみ、オリジンのみ、両方、非分離、旧版オフラインを比較。保護製品は専用プロファイル、固定ループバック、外部接続停止を採用。現用採用はHOLD |
| DU・DU-2 | PARTIAL | 32 KiB送信、Linux保護配信、比較HTTP120/120・故障2/2・Chromium24/24。Windows CMD・可視Edge・アクセシビリティ観測器はNOT_TESTED。根因UNKNOWN |
| DV | PARTIAL | Linux専用合成外部フォルダー7/7。共用先で旧版の書込みが新版へ届く故障を確認。Windowsのネイティブ許可、取消、再接続、実同期はNOT_TESTED |
| DW | 合成PASS | 実容量超過時の本文・保存済み添付・追加失敗添付を回収、ZIP/TXTの選択照合、不一致拒否、最新性の区別。連続選択の結果順序を修正後、最終独立試験7/7 |
| DX | 合成PASS | 後着21世代を16件と5件で回収。応答喪失・再起動・重複防止・基準欠損4/4 |
| DY | PARTIAL | Node SQLite・Ed25519合成29/29。独立に現行tipを与えると二重巻戻りを検知。実製品接続と物理・管理的独立性はHOLD |
| DZ | HOLD | Windows実機、現用退避・復元、停止と切替の承認待ち |
| EA | 別途保全受領票 | 第3次原ZIPは認定済みDrive第2号に新規保存し、別担当の直接再取得・隔離復元で合格。正式EAMはHOLD。第14次R4の提出版所在と固定研究ツリーを復元。12月22日点検登録はUNKNOWN |
| EB | 共同研究 | 六層・方式B・保存状態UI・署名付き受領票・起動観測を既存課題に適用 |
| EC | PARTIAL | 研究展示27条件・96状態、製品配布一致と独立技術審査。Windows CMDとiPhone実機はNOT_TESTED |

実行はWork Cloud Linux。調査・実装・配布は主担当、転送比較、隔離、独立技術審査、台帳、展示、原証拠保全は別担当。Linuxのブラウザー試験は新規合成プロファイル。正式CI、Draft解除、マージ、公開、日常利用は未成立。
