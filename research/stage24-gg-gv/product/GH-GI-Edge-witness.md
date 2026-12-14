# 第24次 GH・GI・GJ 製品原票

ギャラリアのCodex Local担当 `/root/product`。Windows版Edge `159.0.4402.55`、Node.js `24.20.0`、Playwright `1.62.1`、Python `3.14.7`。実行 `SRL24-GH-GI-GJ-C`、2026-12-15 00:00:16.722–00:01:10.257 JST。Memo PR #491 HEAD `bc9bda19fdcb74c0ab17ecf11f1e1f0c43c02e67`、tree `231f24456cdfcb8d87c6e0f456ec94dcaa196666`。配布ZIP 739,620バイト、SHA-256 `0a01a3e51ee050705541787458cd501ba4e199945b42b1515308a2fecbbf1883`、CRC 158/158、配信152資源のSHA-256一致。

**最終実行20/20 PASS。GHとGIの所有者受入はPARTIAL。GJの現用採取はHOLD。** 使用中だった正規の127.0.0.1:48735に触れず、照合済みの配布資源を127.0.0.1:48746に置き、新設ヘッドレスEdgeの専用合成プロフィールを使用した。合成読取り文書からIndexedDBの `readonly` トランザクションと既知のミラーキーを照合した。保護ランチャー、物理IME、OSクリップボード、新規プロファイル以外の保存動作は本実行の測定範囲外。

| 区分 | 結果 |
| --- | --- |
| 本文の未確定保持 | CDPで3.2秒保持。製品状態 `composing`。DOM候補表示と別に、正本revision 67、本文・題とミラーの全内容が維持された。 |
| 純粋な取消 | CDPの空compositionで取消後、DOM・DB・ミラーの題と本文が元の値に一致。DB全フィールドとrevision 67も維持。ミラーでは `bodyUpdatedAt`、`draftSavedAt`、`updatedAt` と `conflictBase` が更新された。`conflictBase` は直前確定済みrevision 66から正本revision 67と一致する内容に更新された。 |
| 題の変換 | CDPで950ミリ秒保持中、正本・ミラーは全内容不変。確定後は題の指紋が正本とミラーで一致、本文維持、revision 67→68。 |
| 変換途中の原稿切替 | CDP変換中に新規作成。元IDに候補が確定しrevision 68→69、先IDのrevision 0と空の本文を独立読取で確認した。 |
| 通常編集 | 本文・題、改行、連続入力と削除、製品Undo/Redo、検索と原稿切替、タグの登録・付与・解除、コレクションの作成・改名、添付の追加・除去がPASS。添付PDFは327バイトをSHA-256で照合。表の貼付けは合成ClipboardEventの製品処理を確認。Windowsの物理キーとOSクリップボードによるコピー・貼付けはNOT_TESTED。 |
| パネル対照 | 824×855でパネルが開くと本文・題のhit testは `layoutBackdrop`、入力領域はinert。Escapeで閉鎖後、両入力欄がhit testに戻りTabでフォーカス移動。1366×855のワイドでは本文・題に到達できた。第22次当時の事象の仕様内条件への対応はUNKNOWN。 |
| 終了・再起動 | 通常終了、通常再起動、HTTP接続のない状態で同一オリジンの固定Service Workerを使うオフライン再起動、配信の回復後の再接続で合成原稿ID・題と本文のSHA-256・revision 70が一致。 |
| 通常ZIP出力 | 合成未保存状態 `pending` のまま機能を起動し、対象本文がrevision 69→70へ確定したうえでZIPを取得。`local-config` に新規の2キーが書き込まれ、1キーは出力ZIPのSHA-256に対応。 |

## 試行と再実行

| 試行 | JST | 結果・原票SHA-256 |
| --- | --- | --- |
| [A](SRL24-GH-GI-GJ-A.json) | 2026-12-14 23:56:23.539–23:57:20.252 | 17 PASS・2 FAIL。純粋取消後の生ミラー一致条件とコレクション入力欄セレクター失敗。`d354b0ba38bad24a30fd445f40c3620b49071fec044d11e62e1a23a95ae2e0e1` |
| [B](SRL24-GH-GI-GJ-B.json) | 2026-12-14 23:58:30.609–23:58:55.927 | 19 PASS・1 FAIL。コレクション入力欄は実際のclassを使用。取消後の正本は同一だが、ミラーに時刻以外の `conflictBase` も変化し、想定条件が失敗。`34a6cdf514bca36f2c25ea03f336a578c15556e8d5fcd5807d32d1ca707cfca3` |
| [C](SRL24-GH-GI-GJ-C.json) | 2026-12-15 00:00:16.722–00:01:10.257 | 20 PASS。`conflictBase` 更新後の値が正本と一致することを追加検証。狭幅では実際のパネル表示とinert状態を観測してからEscapeの復帰を確認。`d0c787786c99db6bc70a3b94f8bbbece5a3537fb5580a18e5d4f56656ea113d6` |

実行ソースは [edge-product.cjs](edge-product.cjs)、[ZIP検証・展開](verify-and-extract.py)、[UI対照支援](edge-note-ui-controls.cjs)。原票の本文・題は合成実験の指紋のみ。専用プロファイルは各試行独立の作業証拠として保存し、配布対象から除く。所有者の追加操作は [GH–GIの操作票](GH-GI-owner-check.md)、採取副作用は [GJ評価](GJ-source-capture.md)。
