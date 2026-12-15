# 第28次 独立技術審査書

統括 `/root` の依頼により、独立担当 `/root/review26` がギャラリアのWindows Codex Localで別取得・別作業先から確認した。GitHub CLI 2.96.0、Git 2.53.0.windows.1、Python 3.14.7を使用した。

## IM 第27次固定成果の独立照合

**PASS。** #40の固定HEAD `796e73346af9f37821eec52811cff46924d151de`、tree `4d3cb5c09b03127db97e38686353b78b6b1994a4`、親の#39固定HEAD `54678960d50272e5b5181485c37e395322ede8eb`、tree `ba09930810486af182dc9885d20841c44a31fc45` をGitHubで照合した。いずれもDraft OPEN。Memo #491のHEAD/treeと、現在及び前回の所有者承認原票も一致した。 [第27次Draft](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/40) · [第27次承認](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/40#issuecomment-7748270941) · [第26次承認](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/39#issuecomment-7738978656)

提出受領票の固定値と独立固定原票17/17を照合した。納品の外部SHA-256は16/16。Windows確認ZIPはCRC 53/53、目録SHA-256 52/52、GitHub固定ソースとの厳密バイト一致52/52。第26次キットに残った改行差5件の判定は前回原票どおりPARTIAL。

IA増分bundleを新しい#491基点へ取り込み、HEAD `238edf8fbab0ea3d59dc89ed38eb3f72cce11115`、tree `d9cdbf4285697f4083b69ba73b9d346089a3b4ad` を照合。同じ基点に納品patchを適用し、GitHub固定掲載のpatchと同じバイト列から同じtreeを再現した。変更範囲は例示設定と2テスト。試行 `IM-fixed-3a19dc9ce`。 [固定照合原票](review/IM-Fixed-Independent.json)

## IM 05:03 JST報告の物理IME追補

**PARTIAL。** 本人ローカルの原票と生トレースを独立に読み、追補のSHA-256、対象の内部同一性、時刻関係を照合した。881標本のうち変換中は63件と31件。94件すべてで編集中の表示が保存済み本文と異なり、各区間のDB本文指紋は不変で、原稿ミラーはDBと一致した。取消後の36標本では、変換前に確定済みだった内容へ戻っていた。

開始2件は `isTrusted=true`。記録された終端2件は `isTrusted=false` であり、Escイベントも記録されていない。終端の物理操作への帰属はUNKNOWN。保存完了3件が記録されたが、active・pendingのキュー遷移を標本で観測していない。最長の標本間隔は220 ms、読取り区間は126 ms。標本間の書込みはUNKNOWN。

**同一試行の再起動読戻しはPASS。** 専用環境を再度開いた後の画面とIndexedDBは、閉じる直前のDBと同じrevision 4で一致した。試行初期のrevisionは2。**予定本文との完全一致はFAIL。** 変換前に保存されていた改行1つを含めると、再起動後の内容と一致した。改行を生じた操作の由来及び製品不具合かどうかはUNKNOWN。原稿ID・画面・個別の入力内容はこの審査票の収録範囲外。 [公開用IME原票](review/IM-IME-Addendum-Independent.json)

## IZ 固定候補の独立追試

| 工程 | 結果 | 実測した範囲 |
| --- | --- | --- |
| IN 観測器の合成対照 | 限定PASS | 通常Windowsの新しいEdgeプロファイルで、自動入力2試行の予定本文が保存された。観測付きではEnter、`insertLineBreak`、notesの書込みトランザクション完了を記録。観測なし356 ms、観測あり355 msは各1回の試行時間。物理IMEの評価と観測の負荷推定は保留。 |
| IU 実製品の隔離復旧 | 最終6/6 限定PASS | 固定Memo #491の合成専用環境で通常エディターから2世代を作成。旧バンク読込み、同一ID競合時の入力保持、要求世代より古い受領票の拒否、実際のIndexedDBトランザクションのabort、最終読戻し応答喪失後の最新バンク保持・出力保留を確認。先行ハーネスの5/5も保持。 |
| IX 保存保証モデル | 14/14 限定PASS | Windows NTFSの試験ファイルに対する認証付き暗号、鍵不足、世代巻き戻り、容量条件、中断後の観測、同策定条件の隔離復元を確認。同一ホスト同一媒体の別ディレクトリと試験鍵での対照。 |
| IY 操作・静的HTML | 24/24 限定PASS | GitHubの#40から取得した前段HTMLを使い、別作業先で配布用HTMLを2本再構成して2/2全バイト一致を確認。Edgeヘッドレスで保存保証・SSI状態の操作、狭幅、スクリプト無効の静的ページを再試験。 |

生原票と試行のソース指紋を担当作業先に保全した。 [公開用独立追試原票](review/IZ-Independent-Receipt.json)

## IN 所有者の物理IME・内部DB同時追試

**PARTIAL。予定本文と再起動読戻しはPASS。** 同じギャラリアの独立担当が、専用合成窓の原票とトレースをローカルで再照合した。1,722標本中、変換中の81標本では編集欄の変換途中文字がDBと異なる一方、各区間のDB本文指紋とrevisionは一定で、原稿ミラーの本文指紋もDBと一致した。

第1区間中に `isTrusted=true` のEsc押下・解放を各2件記録し、空の変換終端後9標本で変換前の本文に戻った。第2区間中には `isTrusted=true` のEnter押下1件を記録。入力に伴う改行イベントと改行を含む入力時編集欄は0件で、予定本文は保存され、再起動前後で画面とDBのrevision 7が一致した。2つの変換終端イベント自体の `isTrusted` はfalse。

notes書込みトランザクションは同じ識別子の開始・完了4/4。4組とも開始と完了でactive revisionが一致し、同revisionの製品保存完了も記録された。activeは標本1件・イベント12件、pendingは0件。最大標本間隔220 ms、最大読取り区間24 ms。ブラウザー側の時刻がNodeの読取り区間外に出た標本は277件で、最大10 ms。標本間の変化と時計差の原因はUNKNOWN。 [所有者の独立追試原票](review/IN-Owner-Independent.json)
