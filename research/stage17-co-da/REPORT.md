# Storage Reliability Lab 第17次 CO〜DA

**総合 PARTIAL。現用原稿の退避・移行・Windows日常利用は HOLD。** ギャラリアのCodex Localで、第16次固定版を引き継ぎ、実原稿を開かずに合成データで開発・検証した。

## 固定候補

| 対象 | 照合結果 |
| --- | --- |
| 第16次研究基点 | HEAD `81296a438ad4e2369769a9988dbe1d3629d4f2f9` / tree `5d77299fa33693e552de0dbaf5e6fdc17e0b64d3` |
| 第16次製品基点 | HEAD `07ded6debd7ff860206d1fe7340bcc749b766f36` / tree `3c065db507b1f4b4e9d12e09d7ac597031365265` |
| 第17次製品候補 | HEAD `912b3b6bcdabec7981a6c0117c1c3ffdf9d8dfd9` / tree `854c485d3598bf78f56f2167ae8921d20e72a5e9` |
| 配布ZIP | `Memo-MR11-Windows-17-candidate.zip` SHA-256 `56b949e39115bb71c5ee303928c4a437c6fa84dcb8e540ff39d4c5a2e88883eb`。別クローンの固定treeとWeb資源152・ランチャー5ファイルが全バイト一致、ZIP CRC 158/158。 |

[第16次Draft](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/22) · [所有者開発レビュー](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/22#pullrequestreview-6313454868) · [Memo-Nexus管理Issue](https://github.com/tetsujisugimori-coder/memo/issues/476)

## 工程判定

| 工程 | 結果 |
| --- | --- |
| CO | 記録棚卸しと構成図 PARTIAL、メタデータツールは合成11/11 PASS。現用の正本、起動経路とプロファイルはUNKNOWN。 |
| CP | 実退避 HOLD。本人専用保存先と対象を未承認。退避済みMNBACK01を照合する読取り専用ツールは合成原物でPASS。同じ外部SHA-256との不一致と、外部SHA-256を更新しても収録データの指紋が不一致になる対照を拒否。 |
| CQ | #472・#477の書込み経路表 PARTIAL。現用・他端末・外部ライター網羅はUNKNOWN。 |
| CR | Win32単一合成ファイルで書込み・改名拒否を実測。停止中に既存ライターが競合すると採取前に拒否し、停止プロセス異常終了で書込みが再び可能。無改変ブラウザー、他端末、外部フォルダー全体はHOLD。 |
| CS | 合成DBで後着差分・双方編集・同一revisionを検出し、原本保持・別ID・条件付き救済を確認。旧領域を読めない場合はUNKNOWN。本番経路はHOLD。 |
| CT | 合成の二段階移行 PASS。停止票・指紋・原アーカイブSHA-256・候補世代・承認・期限を確定処理に拘束。停止を保証できない従来経路の確定を保留。 |
| CU | 第16次の負対照を別担当が再現。第17次は無改変旧版が最終採取後に保存できる条件で従来経路の確定を拒否。合成プロトコル、停止解除、古い承認、競合、確定前中断、確定後応答喪失、双方編集・救済を実Edgeで再実行。PWA・同期・OSを含む全対象経路はHOLD。 |
| CV | 新規展開した配布ZIPからWindows専用CMDを実行。可視Edgeに合成移行画面が表示され、専用プロファイルの固定版票が一致し、通常終了した。Windows可視Edgeの合成GUI9項目と保護ランチャー19項目 PASS。実原稿の外部依存・安全退避が未確認のため限定受入A HOLD。限定B/C HOLD。 |
| CW | 専用Windowsフォルダーと専用2プロファイルの準備、一部OSファイル対照を実施。ピッカーによる実ユーザー許可、取消・再接続と旧版許可の分離はNOT_TESTED。 |
| CX | Edgeの隔離オリジンで実IndexedDBが `QuotaExceededError` で中止。固定ZIPと同じ製品資源を別の合成オリジンで起動し、256 KiBの上限で添付2件がともに未採用、旧本文とrevisionを保持、成功表示なし。4 MiBへ引き上げた再試行で2件ともSHA-256が一致。実ファイルシステム枯渇、容量不足中の未保存本文の救済はNOT_TESTED。 |
| CY | GitHubの原Artifactメタデータと既存2原ZIPの全バイト・CRC一致を再確認。案件別正式保全とEAMはHOLD。R4所在、自動点検登録はUNKNOWN。 |
| CZ | 7段階の承認票と合成リハーサルを作成。現用版の識別と実退避の個別承認を待つ。 |
| DA | 固定製品を別担当・別クローン・別プロファイルから検証。人・資格情報・障害領域の独立は未成立。Windows実受入HOLD。 |

## 独立審査の判定

- G1 **PASS**。固定失敗の再現範囲。第16次の原票 `activation-g1zqmZ` は 10 PASS・1 FAIL。原票SHA-256 `5436c7eb0dd39b942014c49b7e79ebe15219726f86fe9aca3ce585c35e901962`。
- G2 **HOLD**。管理下の合成ライターとWin32単一ファイルを遮断。無改変#472の実書込みは第17次でも発生し、その条件で確定が拒まれる。
- G3 **HOLD**。合成経路を確定し、応答喪失と再開も照合。現用原稿の移行・通常編集バンクへの第17次確定を保留。
- G4 **PARTIAL**。合成原稿・添付の実バイトと別ID救済、通常編集のZIP出力を確認。現用の原稿・添付・旧領域は未取得。
- G5 **HOLD**。現用経路の独立最新性はUNKNOWN。同一権限主体の別接続から停止を観測。異なる故障領域の独立基準は未立証。

保存の6層は、完全性・整合性・原子性・永続性・復旧可能性を合成範囲で確認済みで、現用範囲はPARTIALまたはHOLD。独立した最新性はUNKNOWN。永続性の観測はブラウザーの通常終了・再起動で、OS電源断・媒体障害はNOT_TESTED。

Windows通常GUIは合成適格、限定A/B/C、MR-11全体受入はHOLD。Linux実機とiPhone実機はNOT_TESTED。正式CIは承認待ちのHOLD。Draft解除・マージ・本番公開は各工程の承認待ち。

## 配布と操作

[操作教材](Storage-Lab-17.html) · [Windows確認キット](KIT.md) · [現用構成図](CO-CQ-INVENTORY.md) · [承認票](OWNER-APPROVAL.md) · [設計](RESTORE-DESIGN.md) · [対照一覧](CASE-MATRIX.md) · [独立審査](DA-independent-review.md) · [保全記録](CY-CUSTODY.md) · [残試験票](DEVICE-TEST.md) · [実行登録](RUN-REGISTER.md)

配布ZIPは新規展開し、Windowsで `START-MEMO-WINDOWS-17.cmd` を使用する。`--migration` は実IndexedDBの合成移行ラボ。単体HTMLはメモリー内の教材。新領域の保護と、旧領域への書込みの停止を別々に判定する。現用の次の操作は、所有者から既知のショートカットの絶対パス、または既知の起動URLとプロファイル表示名を受け取り、承認1の対象を固定すること。
