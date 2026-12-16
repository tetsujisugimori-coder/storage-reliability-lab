# JW・JY 選択救済の修正と採用審査

対象はMemo #491を基点とする固定HEAD `89bfd039701fe80eb6af1f3f2b5e80aa01fef66e`、tree `b1730e7b44726f1b12444ddb217519f35fbf573b`、差分SHA-256 `823ee856b091b434b80d7067c738dd2c9be29c80a38b3af9f817ef95ab7597ff`。ZIP解析時の任意キー `source`、`explanations`、`fontSettings` を扱う局所差分と回帰1件。通常取り込み時の削除履歴保護は同じ。

固定基点の標準ZIP選択救済はFAILを再現し、候補は限定PASS。合成Edgeで本文、添付の全バイト、参照の付け替え、別ID、元ZIPの不変性を確認。任意メタデータ有・無・異常、保護フィールドや改変ZIPの拒否を個別に確認した。実装の対照9/9、独立審査のメタデータ条件10/10と厳格拒否6/6。実装・独立それぞれ固定基点と候補のEdge対照8/8。基点の対照は欠陥が停止する現象を期待結果として数えている。選択一件の救済範囲は、元IDでの全件移行や全任意項目の往復と異なる。

| ローカル全件回帰 | 実装 | 独立 |
| --- | --- | --- |
| 固定基点 #491 | 2,113 / 2,115 | 2,113 / 2,115 |
| 選択救済候補 | 2,114 / 2,116 | 2,114 / 2,116 |
| 両修正を適用した使い捨て対照 | 2,116 / 2,116 | 未実施 |

全件候補はPARTIAL。両版で同じOAuth例示設定2件がFAIL。比較で従来結果の除外はなく、選択救済1件が追加PASS。実装の使い捨て対照はOAuth候補を重ねた結果であり、公開候補の固定HEADは維持。OAuth例示修正は既存Draft #493の既存回帰各2,115/2,115と設定4/4を継承。 [選択救済 Draft #494](https://github.com/tetsujisugimori-coder/memo/pull/494) · [OAuth Draft #493](https://github.com/tetsujisugimori-coder/memo/pull/493)

既定・基点・候補のワークフロートリガーと固定コミットのスキップ指示を確認し、Draftを分けた。正式CI・正式採用はHOLD。サービス側残額、上限時停止とストレージ容量を確認し、予算USD20の範囲、保持、原証拠取得と長期保全条件を提示して個別承認を得る。 [GitHubのスキップ条件](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/skip-workflow-runs)
