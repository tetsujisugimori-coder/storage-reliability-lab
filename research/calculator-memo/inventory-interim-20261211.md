# Calculator Memo 保存課題の棚卸し・中間研究
2026-12-11 JST / Work Cloud。作業正本: [Issue #5](https://github.com/tetsujisugimori-coder/storage-reliability-lab/issues/5)。判定: **PARTIAL。全件の精読・分類は未完**。本書は確定的な全件台帳ではなく、再開可能な初期台帳と構想である。既存 [第1次 #2](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/2)（SRL-001〜017）、[試作 #3](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/3)、[第2次 #4](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/4) を基礎とする。#4 は合成メモリー限定・正式CI未実施・実機未検証であり、その結果を本稿の受入に流用しない。
## 調査範囲と数え方
- Calculator Memo PR専用 REST `/pulls?state=all&per_page=100&page=1` 84件、page=2 0件。PR検索84件と一致。merged/closed/openを含む。
- Issue専用検索69件。REST issues一覧はPRを含みpage1 100件・page2 53件。84+69=153件で件数一致。ただし集合の個別照合は未完。
- 153件に対するコメント取得は全件成功、応答内371件。取得は通読・全レビュー種別の網羅確認ではない。レビュー/インラインスレッドのページネーション・欠落、PR全差分は別途照合が必要。
- main の全ツリー1,170項目（API truncated=false）を取得。保存関連14文書/ソースを取得、うち一部を精読。LOGは取得したが全文精読・網羅的突合は未完。取得した本文・コメントも全件手動判定は未完。
- Memo-Nexus側は既存研究と #429/#460/#467/#474/#476 を参照。今回の検索は最大100件で打切りのため比較対象全件網羅を主張しない。
- 事例区分: 実障害=所有者環境で観測、潜在=ソース/設計上の危険、合成=隔離架空データ、実機=実端末で実施した試験。件数は事例の重複排除後に確定する。
## 初期課題台帳
各行は課題群でありIssue件数ではない。複数層が関係する。記載した検証は既存報告であり今回の再実行ではない。
| ID / 優先 | 分類・事象と原因 | 対策・実装状況 | 既報検証と未解決 | 根拠 |
|---|---|---|---|---|
| C01 P1 | 潜在／完全性・整合性: 不正ブロック縮退や不正メモの除外後、自動保存すると原構造が失われ得る | 未知・不正構造を拒否し原JSONを保持、全データ保存停止。PR #34 merged | 実ユーザーデータの損失は確認されていない。旧版readerや一部history正規化、長期保持は別 | [Issue 33](https://github.com/tetsujisugimori-coder/calculator-memo/issues/33), [PR 34](https://github.com/tetsujisugimori-coder/calculator-memo/pull/34), [設計](https://github.com/tetsujisugimori-coder/calculator-memo/blob/main/docs/agent/nondestructive-storage.md) |
| C02 P1 | 潜在／完全性: 計算ブロック再計算で未知追加フィールドが落ち得た | コピーして計算結果を重ねる修正 merged | レビュー反例の修正前12失敗を報告。実損失とは区別、未知値の意味的妥当性は保証外 | [PR 34](https://github.com/tetsujisugimori-coder/calculator-memo/pull/34) |
| C03 P1 | 潜在／原子性・最新性: localStorageの比較と書込みはCASではなく、旧版・非協調writerやABAが割り込める | 共通Facade・協調Web Lockと確認読戻し。未対応時は同一タブqueueに限る | 読戻し・通知だけで完全な競合防止は証明できない | [PR 125](https://github.com/tetsujisugimori-coder/calculator-memo/pull/125), [PR 127](https://github.com/tetsujisugimori-coder/calculator-memo/pull/127), [実装](https://github.com/tetsujisugimori-coder/calculator-memo/blob/main/lib/storage-lock.ts) |
| C04 P1 | 合成／原子性・最新性: request successとtransaction完了、競合、abort、応答喪失を誤認し得る | IDBの別非同期fixture、同一transaction内比較・更新、世代/operation/receipt、UNKNOWN停止。製品backendには未接続 | [PR 145](https://github.com/tetsujisugimori-coder/calculator-memo/pull/145) はChromium/WebKit各28正常・故障対照を報告。物理媒体保証ではない | [Issue 128](https://github.com/tetsujisugimori-coder/calculator-memo/issues/128), [PR 129](https://github.com/tetsujisugimori-coder/calculator-memo/pull/129), [PR 145](https://github.com/tetsujisugimori-coder/calculator-memo/pull/145) |
| C05 P1 | 潜在・合成／最新性・復旧: 移行先への保存後も旧localStorage writerが変更でき、領域間transactionはない | 分岐の読取・保全、明示的選択を隔離研究。自動mergeや本番移行なし | 全旧タブ停止・跨媒体原子性は未保証。失敗中に観測した値が常に保全される保証なし | [Issue 130](https://github.com/tetsujisugimori-coder/calculator-memo/issues/130), [PR 131](https://github.com/tetsujisugimori-coder/calculator-memo/pull/131), [設計](https://github.com/tetsujisugimori-coder/calculator-memo/blob/main/docs/design/storage-migration-stage3b5.md) |
| C06 P1 | 潜在／復旧可能性: バックアップ未作成、読取不能、復元時上書き、確認後の状態変化 | 原JSON出力 #107、保全と比較・明示承認による全体復元 #109、復旧copy管理 #111 はmerged | 合成データで復元→再出力→reloadの検証報告。OSによるダウンロード完了・実機Safariは別 | [PR 107](https://github.com/tetsujisugimori-coder/calculator-memo/pull/107), [PR 109](https://github.com/tetsujisugimori-coder/calculator-memo/pull/109), [PR 111](https://github.com/tetsujisugimori-coder/calculator-memo/pull/111) |
| C07 P1 | 潜在・合成／復旧可能性・整合性: 部分選択時の原文喪失、選択と実行の間の競合 | 選択preview/plan/直前検証は読取専用でmerged。実行権限はfalse | Stage 3B HOLD、実際の選択復元は許可されていない | [PR 113](https://github.com/tetsujisugimori-coder/calculator-memo/pull/113), [PR 115](https://github.com/tetsujisugimori-coder/calculator-memo/pull/115), [PR 117](https://github.com/tetsujisugimori-coder/calculator-memo/pull/117), [Issue 121](https://github.com/tetsujisugimori-coder/calculator-memo/issues/121) |
| C08 P1 | 合成／最新性: 判断資料が古いまま再利用される、検証中の競合 | VALID/STALE/UNKNOWN、fingerprint、通知と利用前照合はfixture専用 | PR #139は6条件102ケース、PR #141は84ケースを報告。未観測ABAや非協調writerは未保証 | [PR 139](https://github.com/tetsujisugimori-coder/calculator-memo/pull/139), [PR 141](https://github.com/tetsujisugimori-coder/calculator-memo/pull/141) |
| C09 P1 | 合成／整合性・原子性: 複数タブの通信と競合、通知欠落 | BroadcastChannel/Web Locks/IDBの隔離試験 | PR #143 はChromium/WebKit各15例。WebKit変異対照、実Safari、quota/eviction/OS killは未試験 | [Issue 142](https://github.com/tetsujisugimori-coder/calculator-memo/issues/142), [PR 143](https://github.com/tetsujisugimori-coder/calculator-memo/pull/143) |
| C10 P1 | 未検証／永続性: transaction完了やreadbackを媒体耐久と誤認 | 物理観測基盤・iPhone用原票受付とportalはDraft | #147 PARTIAL、#151/#152 は合成準備。実iPhone Safari、物理電源断、実容量枯渇、媒体耐久は未証明 | [PR 147](https://github.com/tetsujisugimori-coder/calculator-memo/pull/147), [PR 151](https://github.com/tetsujisugimori-coder/calculator-memo/pull/151), [PR 152](https://github.com/tetsujisugimori-coder/calculator-memo/pull/152) |
## Memo-Nexusとの比較
- **実機障害:** [Memo #460](https://github.com/tetsujisugimori-coder/memo/issues/460) は所有者のWindows/Edge起動停止。保存領域読取数の観測あり、原因箇所はUNKNOWN、緊急JSONの完全性も未確認。Calculator Memoの上記潜在事例を実損失と呼ばない。
- **隔離再現:** [Memo #429](https://github.com/tetsujisugimori-coder/memo/issues/429) は架空メモを2タブで同時編集し片側の変更が保存記録から消え、両方が保存済み表示。実利用者損失ではない。競合拒否・原稿保全の [PR 435](https://github.com/tetsujisugimori-coder/memo/pull/435) はmerged、[PR 448](https://github.com/tetsujisugimori-coder/memo/pull/448) はDraft。全writerが解決済みとはしない。
- [Memo #467](https://github.com/tetsujisugimori-coder/memo/issues/467) は旧/新版の同名ファイルを新→旧順で同期したときの隔離巻戻りと複数端末・削除履歴の未解決。Calculatorの旧タブ問題と「旧writerの隔離」「世代を伴う競合判定」が共通。Memoは添付・フォルダ・同期・複数端末、Calculatorは単一JSONと計算/根拠関係が固有。
## 6層と再利用評価
| 層 | 再利用候補 | 境界・未解決 |
|---|---|---|
| 完全性 | 原文保持、hash、独立読戻し | hashは正しさ・真正性・最新性を単独で証明しない |
| 整合性 | schema拒否、参照整合検査、判断資料の対象束縛 | Memoの添付・削除、Calculatorの式/根拠はアプリ別adapter |
| 原子性 | 隔離IDBで比較と複数record更新を同一transactionにする契約 | localStorageとIDB、外部フォルダを跨ぐ原子性はない |
| 永続性 | 完了後の独立readback、障害点別試験票 | complete/readbackは物理flushや長期保持の証拠ではない |
| 最新性 | incarnation/generation/operation ID、独立受領票、旧writer遮断 | 同時巻戻りは内部情報だけでは検出できない。信頼点の独立性は別途検証 |
| 復旧可能性 | 原本保全、全体backup、選択previewと明示承認、UNKNOWN停止 | 本番選択復元はHOLD。独立媒体の実際の復元試験が必要 |
## Storage Reliability Engine：基本構想（研究候補）
1. アプリ側adapter: raw/schema/参照関係と全writerを定義し、未対応は安全側に停止。既存FacadeをそのままIDBへPromise化しない。
2. commit境界: expected tokenとoperation IDの比較をIDB readwrite transaction内で実施し、対象・前原文・receiptを束縛。Web Locks/通知は協調の補助であり非協調旧writerを排除しない。
3. 状態機械: VERIFIED / CONFLICT / BLOCKED / UNKNOWNを分離。応答喪失や検証不能時は原稿を保持し、自動再試行せず独立照合。
4. 復旧: 書出し→内容と範囲の確認→読取専用preview→事前保全→明示承認→再検証→対象範囲の反映→独立読戻し。現在は設計候補であり実行許可を与えない。
5. 独立アンカー: 保存領域と異なる故障・権限・管理経路を検証。全コピー同時巻戻りの検出不能、攻撃者モデルと運用上の限界を明記。
6. 合成試験からChromium/WebKit、実機、OS中断、実媒体まで条件別に段階受入。6層を別々に判定し、1つのPASSを他層へ拡大しない。
## 次工程・未調査
P1: 全153件本文・全レビュー/インライン・コメントを個別に分類し、PR変更ファイルと履歴・LOGを固定SHAで突合。PR一覧ページネーションと個別数を再検算。各事例に原証拠、現状、未確認と時点を記録。P1: Memo #429/#460/#467/#476および既存SRL-001〜017と照合して重複を排除。P2: writer一覧、旧タブ遮断、IDB/外部保存アダプター能力・復旧UXの受入契約と独立アンカーを設計。P2: 既存の実機試験票を再利用し、将来の実機・媒体試験を別途計画。
実データ操作・移行・実復元・製品コード変更・Draft解除・マージ・公開は行っていない。新たな試験やCIは実行していない。原artifactの取得・長期保全の現況は未確認。
