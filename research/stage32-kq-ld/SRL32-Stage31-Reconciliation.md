# 第31次成果の統合・重複整理票

| 種別 | 原票・結果 | 第32次での扱い |
|---|---|---|
| 公開固定 | Draft #44 `94ab0af224c4b30af97d7527f29ef90740eba54c`、tree `9eeb14c6f310ffaeeb7922b7ce0e0d27690aef17`。ZIP 12,307 B、CRC 9/9、Git生blob 8/8 | 新規取得して照合 |
| 別固定補完 | `a39b9a01075f5f6a9e5f9679978cfa6684400cfb`、tree `d436ec6acb16ec899d0cdb997805211c38eed6da`。ZIP 84,048 B、CRC 49/49、Git生blob 47/47 | 公開Gitと補完経路の包装を照合 |
| 同一製品成果 | `3d60f73926b0d6302dc05f534e08f1f750671666` と `171fbe519be533191ecf9d2f2416add7f499e0fb` はコミットが異なり、製品treeは `352d4a24213083357798cb7b8fb9549f58e4d9f0` | 回帰試験の母集団は2,116件。件数の加算を避ける |
| 別試行の原票 | 公開提出側は初回2,100/2,116、試験環境の `MEMO_SOURCE` 未設定を解消後に全件成功。補完側は初回2,115/2,116、有限待機のタイムアウト記録を残して全件再実行 | 初回失敗の原因と再実行を個別に維持 |
| 本人専用の照合記録 | 685共通、現用側のみ3、過去側のみ0、添付実バイト86/86一致。下書き1は元IDの関連が未確定 | 集計を継承。本人専用台帳との対応は前回原票の記録に依拠 |
| 追加の実製品対照 | 第31次の現用標準ZIPの分離環境での通常取込みは削除履歴不足で拒否。書込み0件 | 履歴保護の成立。全件復元はHOLD |
| 公開経路の差 | 補完側の統合コミットはローカルbundleから再取得した。公開提出側の統合コミット実体は公開Git APIで取得できず、固定提出票とtreeの再計算で照合 | 公開Gitからの直接取得範囲を限定 |

親コミットはいずれも第30次固定 `5513b353092789d9f9da37831ece1624175d45d0`。現行Memo main `4237b937…` は #491 の祖先。#493 と #494 は #491 を共通基点とする。正式採用の前に main と双方の依存PRを再照合する。 [Draft #44](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/44) · [所有者承認](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/44#pullrequestreview-6381933770) · [ギャラリア補完原票](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/44#issuecomment-7788408676)
