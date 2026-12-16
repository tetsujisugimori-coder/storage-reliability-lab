# 第31次 独立技術審査

独立担当 `/root/review26` が、ギャラリアの Windows Codex Local 上で、新規Git・別作業領域・専用合成Edgeを使用した。同じホスト内で担当と試験領域を分けた検証である。

## KC　継承元の固定資料

**PASS。** GitHubから新規取得したDraft #43のHEAD `5513b353092789d9f9da37831ece1624175d45d0`、tree `4b3ebb4b94acb2dd33d2511b176d76c980048cb8`、親 #42 `971bdad05c9d2ab99dc0bb64c21c44959b438b61` が一致した。提出ZIPは116,925バイト、SHA-256は `43298dcb2997ee6a919ab1d587b8f30b40bc68c66457671e9d5592a8e0b71a94`、CRC 60/60、生Git 58/58、内部目録59/59、外部目録13/13。Gitの原バイトから合成移行対照9/9を再実行し、最新性UNKNOWN、復元NOT_TESTEDを保持した。[第30次固定Draft](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/43) · [KC独立受領票](review/KC-Independent-Receipt.json)

所有者承認7787658442の13項目を読み戻した。06:56 JSTの本人用報告で初回ローカル退避が限定PASSとされた。今回の独立審査で参照した根拠は公開承認原票であり、本人用原物の直接再取得はNOT_TESTED。現用最新性UNKNOWN、独立保全・全件隔離復元・旧版の停止および切替はHOLDを継承する。[第30次所有者承認](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/43#issuecomment-7787658442)

## KI　OAuth・選択救済の固定統合候補

公開のMemo #491・#493・#494を新規に取得し、増分bundle `Memo-SRL31-KI.bundle` を新規領域へ読み込んだ。SHA-256 `3a9f7e3ed1f5339c56be030ff932d020f8d881be939b1f944798b4591cfcfd08`。統合候補`171fbe519be533191ecf9d2f2416add7f499e0fb`のtree `352d4a24213083357798cb7b8fb9549f58e4d9f0` は二親から計算したmerge-treeとも一致した。親は #493 `238edf8fbab0ea3d59dc89ed38eb3f72cce11115` と #494 `89bfd039701fe80eb6af1f3f2b5e80aa01fef66e`。基点との差分5ファイルは両Draftの差分の和である。[Memo基点 #491](https://github.com/tetsujisugimori-coder/memo/pull/491) · [OAuth #493](https://github.com/tetsujisugimori-coder/memo/pull/493) · [選択救済 #494](https://github.com/tetsujisugimori-coder/memo/pull/494)

同じ固定HEADから新規tarを作成し、そのPAXコミット情報と固定lockを確認した。公式npmレジストリから新規環境に依存を導入。合成の重点Node試験は97/97、任意項目と厳密検証の対照は9/9。第30次基点・片側候補で失敗していたOAuth例示2条件は、固定統合候補の重点試験で双方PASS。正式CI、現用切替、実原稿での復元は別判定である。

全件の初回は2,115/2,116で、既存の合成有限ポーリングが期待の `saved` に達せず `timeout` になった。同じテスト単体を変更せず再実行して1/1、重点ブラウザー実行終了後に同じ固定tarを新規展開し全件再実行して2,116/2,116。原因の特定はUNKNOWN。最終回の全判定行を実装担当の全件原票と照合し2,116/2,116で一致した。初回原票と到達条件を保持した。[KI独立受領票](review/KI-Independent-Receipt.json)

Edgeの既存復元履歴試験は、出典を含むプレビュー全文を保存本文と比較するassertでFAIL。試験器側の修正の初回も期待ハッシュの転記誤りで起動前に停止した。その後、本文と出典を別々に確かめ、故障注入後に合成窓の保存状態を再読込みする試験器で27/27を確認した。製品資材は固定版を使用した。別の既存Edge削除保持試験もPASS。原票は既存試験のFAILと試験器修正後の限定PASSを保持する。[KI独立受領票](review/KI-Independent-Receipt.json)

???????????9/9??Edge????????????????Service Worker????????6/6?????????????????????????????????????????????? [??????](review/KP-KE-KJ-Independent.json)
