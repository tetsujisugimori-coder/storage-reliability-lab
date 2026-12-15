# 第29次 独立技術審査

ギャラリアの Windows Codex Local で、実装担当と分離された `/root/review26` が検証した。GitHubから新規に取得した審査専用Gitと、独立した固定製品の展開先を使用した。ブラウザー試験は専用の合成Edgeプロファイルとループバックで実行した。

## JA　継承元の固定成果

**PASS。** GitHubのDraft #41はOPEN。新規取得したHEADは `223e4aaf823e3e7f9e5dffef9faf28707f7bae11`、treeは `1abdc49a1193b68dc1f3799a78b8952d29f6d42e`、親は第27次#40の `796e73346af9f37821eec52811cff46924d151de`。同一ギャラリアの別担当による取得である。[固定Draft #41](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/41)

配布ZIP 122,489バイトのSHA-256は `3438dd2be0fa908141c70d2c587410c42602fde96e7da807caa8496091221c97`。CRC 52/52、内部SHA-256目録51/51、GitHubから再取得したGitの生blob 50/50を照合した。外部目録11/11と、独立審査書・復旧判定票を含む納品済み8ファイルの生blob一致を独立に確認した。提出受領票の固定値・配布目録件数と前回独立受領票の記載SHA-256も一致した。[JA独立原票](review/JA-Independent-Receipt.json)

## JB　物理IMEの実用判定と内部観測

**予定本文完全一致と再起動読戻しは合成専用環境でPASS、物理IME観測全体はPARTIAL。** 第28次は専用プロファイルの画面とDBがrevision 7→7で一致した。変換中81標本で未確定内容はDB・原稿ミラーで観測されず、信頼属性付きEsc・Enterとnotesの書込み開始・完了4組が記録された。変換終端の物理帰属、pending、標本間の未観測区間はUNKNOWN。第27次05:03 JSTの試行は同一専用プロファイルでrevision 4→4の読戻しPASS、先行して保存された改行1つにより予定本文の完全一致はFAIL。今回のJB確認は承認原票と公開固定原票の読み戻しである。[第28次レビュー承認](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/41#issuecomment-7750671357) · [第27次IME追補](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/40#issuecomment-7748560672)

第29次の実用復旧は、型と収録範囲を合成試験で確認した標準完全バックアップを第一選択にする。IndexedDB内部観測や緊急直接採取の検証はB系列で継続する。現用の対象・世代、独立保全と全件復元、実効的な書込み停止は独立に判定し、Windows限定受入A・現用切替・日常利用再開はHOLDを継承する。現用アクセス・採取などの個別実行承認の範囲を所有者の方針承認と区別した。[第29次優先指示](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/41#issuecomment-7750607936)

## JC　標準バックアップ2経路の固定製品確認

Memo #491のHEAD `bc9bda19fdcb74c0ab17ecf11f1e1f0c43c02e67`、tree `231f24456cdfcb8d87c6e0f456ec94dcaa196666` を確認し、別作業先へGit archiveで展開した。[固定製品 #491](https://github.com/tetsujisugimori-coder/memo/pull/491)

| 製品上の操作 | 固定ソースによる収録・副作用の所見 |
| --- | --- |
| 設定 → 完全バックアップ・隔離復元 → 状態を取得してファイルに保存 | `.mnbackup`。原稿・階層・タグ・添付実バイト・削除記録・競合、安定して読めた永続化済み退避原稿とテーマを収録する。添付の関連を検証し、DBの対象storeを一つのreadonlyトランザクションで読む。ページの取得操作がService Worker登録を要求し、対象タブの確認とWeb Locksを使う。外部フォルダーの実ファイルと端末権限、メモリだけにある未確定入力は収録範囲外。 |
| 設定 → バックアップZIPを書き出す | 移植用ZIP。保存済み原稿、ゴミ箱に残る原稿、添付、階層、タグ、テーマを含む。ハード削除記録、競合下書き、未保存下書き、端末設定、フォルダー権限を目録で収録外と宣言する。`flushSave` を呼び、条件がそろうと元DBの `local-config` に復元照合情報を書き込む。 |

完全種別は取得時点の収録条件を表す。全書込み主体の停止と最新性は別途確認する。完全バックアップの隔離復元UIは、別管理された確定記録・そのSHA-256・最新世代番号等を求める。画面の書出しが作る `.mnbackup` と、復旧で参照する独立確定記録の作成・取得は別操作であり、相互の生成と確認を所有者手順に明記する。[固定バックアップ画面](https://github.com/tetsujisugimori-coder/memo/blob/bc9bda19fdcb74c0ab17ecf11f1e1f0c43c02e67/backup-workspace/index.html#L32) · [固定完全取得処理](https://github.com/tetsujisugimori-coder/memo/blob/bc9bda19fdcb74c0ab17ecf11f1e1f0c43c02e67/backup-workspace/storage.js#L102) · [固定ZIP出力処理](https://github.com/tetsujisugimori-coder/memo/blob/bc9bda19fdcb74c0ab17ecf11f1e1f0c43c02e67/app.js#L16322)

固定製品の `backup-workspace.e2e.cjs edge` は、2026-12-16 06:45 JSTに独立実行し**限定PASS**。別タブがあると部分扱い、静止条件がそろうと完全扱い、独立照合記録つきの隔離復元と再起動、元オリジンの採取対象storeの不変、旧世代・破損・差替え・後発競合の保留を含む32件の記録を得た。Node v24.20.0、Playwright 1.62.1、Edge 159.0.4402.55。バックアップ形式の単体試験は固定製品の作業先で33/33。初回は呼出元作業ディレクトリが異なりテストが `index.html` を開けず、その原票を保存した。[完全バックアップE2E原票](review/JC-independent-full-e2e.log) · [形式試験原票](review/JC-independent-integrity-fixed-cwd.log)

生成済みの合成完全バックアップを試験とは別のPython処理で再読取りし、目録SHA-256 14/14と削除記録1・競合2・退避原稿1・添付6件の収録を確認した。別の既存試験では、移植用ZIPを生成後に合成原稿を本削除し、別プロファイルで旧ZIPの確定が保留されることを確認した。同試験の `.mnbackup` 移行専用経路は原稿659、添付77、階層26、タグ11、削除記録1の隔離復元・再起動を記録した。移植用ZIPのCRC 741/741と目録SHA-256 740/740も独立に再読取りした。両ファイルは別の合成試料で、件数は個別試行に対応する。[JC独立原票](review/JC-Independent-Receipt.json) · [移行対照原票](review/JC-independent-portable-e2e.log)

## JI　固定版の選択救済と局所修正候補

固定版では、バックアップの書出し記録を照合できない新規プロファイルと、記録があっても原稿が欠損した同一プロファイルで、移植用ZIPの通常復元が保留された。固定版の別の経路である「選択救済」は、ZIPを解析した原稿で任意の `source`、`explanations`、`fontSettings` が省略される場合に、値が `undefined` のキーを生成した。救済候補と元資料を比較する処理が厳密なメタデータ検査で停止した。独立Edgeでは `source` と `fontSettings` が該当し、画面の停止理由と確定ボタンの無効を確認した。

Memo #491の新規展開先でパッチを適用し、製品担当の候補HEAD `89bfd039701fe80eb6af1f3f2b5e80aa01fef66e`、tree `b1730e7b44726f1b12444ddb217519f35fbf573b` の変更2ファイルと全バイト一致を確認した。解析器が、省略された任意キーを生成しない変更である。救済試験の確認範囲は本文、添付と参照、別ID、出典で、任意メタデータ全項目の往復は未検証。固定候補は合成専用Edgeのローカル資材差替えで確認し、正式採用はHOLD。

初回の固定版と候補版は同じ試験器で7/8。残る `.mnbackup` 対照で試験器の部分文字列指定が同名の原稿と下書きに一致し、選択を実行できなかった。選択肢の完全一致に修正した試験器で、固定版と候補版の双方が8/8。固定版の8/8には選択救済が停止する再現結果を含む。候補は本文と添付の参照を保持し、原稿と添付をそれぞれ新規IDで隔離救済した。両版とも通常復元保護と `.mnbackup` の選択救済を確認した。候補の形式単体試験は34/34。[JI独立受領票](JI-Independent-Receipt.json) · [固定版初回](review/JI-independent-fixed.json) · [候補版初回](review/JI-independent-candidate.json) · [候補形式試験原票](review/JI-independent-candidate-tests.log)

## JN　研究室と監査器の独立再実行

合成移植用ZIPの監査は別コピーでCRC 9/9、内部SHA-256 8/8。2世代の比較で原稿1件の内容が変わり、添付1件は一致した。最新性はUNKNOWN、復元可能性は監査器ではNOT_TESTED。研究室の合成操作・狭幅・JavaScript無効版は専用Edgeで7/7。別物理端末やiPhone実機での実行は今回の独立試験に含まれない。[合成ZIP監査原票](review/JN-audit-independent.json) · [Edge独立原票](review/JN-html-independent.log)
