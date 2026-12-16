# 第30次 JO・JW 独立技術審査

担当は `/root/review26`、実行環境はギャラリアの Windows Codex Local。製品担当と分離した新規作業先へGitHubから固定コミットを取得し、専用プロファイルで合成試験を再実行した。同じホストでの担当分離である。

## JO　第29次固定成果

**PASS。** #42はDraft・OPEN。HEAD `971bdad05c9d2ab99dc0bb64c21c44959b438b61`、tree `c8612754434f3f0dd52a8f969851c3f7dc72f14a`、親 #41 `223e4aaf823e3e7f9e5dffef9faf28707f7bae11`。配布ZIPは170,034バイトで固定SHA-256、CRC 71/71、内部SHA-256 70/70、Git生blob 69/69、納品全体の外部SHA-256 13/13が一致した。独立審査・復旧判定票、提出受領票と先行独立受領票、製品・独立双方の基点・候補8/8の原票を照合した。[固定Draft #42](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/42) · [JO独立受領票](review/JO-Independent-Receipt.json)

GitHubから再取得した監査器と合成ZIPで、CRC9/9、内部SHA-256 8/8、原稿1件の内容変更、添付の一致を再確認した。鮮度はUNKNOWN、復元可能性はNOT_TESTED。所有者承認原票7767357204の10項目と、標準ZIPの初回退避を優先する方針を確認した。現用の書出し、完全バックアップの副作用を伴う操作、実原稿の保全・隔離復元、書込み停止、正式CI、正式採用、現用切替は個別承認の対象とする。[所有者承認](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/42#issuecomment-7767357204)

## JW　選択救済の候補

**合成限定PASS。** GitHubから新規取得した #491 `bc9bda19fdcb74c0ab17ecf11f1e1f0c43c02e67` に公開差分を隔離Git indexで適用し、候補tree `b1730e7b44726f1b12444ddb217519f35fbf573b` を再構成した。差分は解析器と回帰試験の2ファイル。形式単体試験は基点33/33、候補34/34。解析の追加対照では `source`・`explanations`・`fontSettings` の全設定・各単項目省略・全省略を両版で照合し10/10。各版で未定義メタデータ一般、秘密情報欄、認証情報形式のURLを拒否する対照は計6/6。厳密検査のファイルは全バイト一致した。[JW独立受領票](review/JW-Independent-Receipt.json) · [任意項目原票](review/JW-Independent-Metadata.json)

固定された試験器をGitHubから再取得して、専用Edgeの基点と候補で各8/8。基点の8/8は選択救済の欠陥再現を含む。候補は選択した原稿の本文・添付と参照を保持し、新規IDで隔離救済した。別プロファイルと欠損同一プロファイルでの通常取込み停止、別形式 `.mnbackup` の選択救済も両版で再確認した。任意項目保持の追加対照はZIPの解析段階を対象とする。選択救済の生成物の全項目往復、実原稿、正式採用・CI、Windows限定受入A、現用切替、日常利用再開は今回の実測範囲外。[基点Edge原票](review/JW-Edge-stock.json) · [候補Edge原票](review/JW-Edge-candidate.json)

**独立全件回帰はPARTIAL。** 新規展開先にロック済みnpm依存を導入し、基点2,113/2,115、候補2,114/2,116。両版でOAuth設定例の同じ2件が失敗した。番号を除いて全TAP判定を多重集合で比較し、既存判定の消失は0、局所候補で省略された任意項目を扱うPASSが1件追加された。正式CIは別判定。[全件独立受領票](review/JW-Full-Independent-Receipt.json)

## KB ???????????????

???????????????????????????9/9?????Edge?IndexedDB?OPFS?4/4????????????????????????????????HOLD???????????UNKNOWN??????NOT_TESTED???????????????????????? [????](review/KB-A-B-Independent.json)
