# Save State Inspector 状態契約

SRL24-SSI/1 · Intelligent UI Museum #137 共同研究用

通常表示は入力、保存、確定済みの世代。詳細を開くと編集内容救済、独立読戻し、最新世代、物理保全、Cloud保全、別環境復元を読める。色に依存せず、ラベルと読み上げ用の状態表示を備える。狭幅では目次と操作を折り返す。

| イベント | 受理条件と表示 |
| --- | --- |
| `composition-start` / `composition-cancel` | 入力途中と取消。既存の保存処理やDB確定は独立に表示する。 |
| `input-confirmed` | 文書ID、編集連番、対象世代、SHA-256。変換中は `endsComposition` が明示された確定以外を受理しない。入力後は保存待ち。 |
| `save-start` | 編集連番と文書・世代・SHA-256が一致し、書込み試行番号が前に進む。 |
| `save-commit` | 書込み試行と候補に対応するトランザクション完了証拠を付ける。要求受付や個別リクエスト成功で送信しない。 |
| `save-fail` / `save-conflict` | 中止や世代競合を明示。直前に確定した世代は表示し続ける。 |
| `edits-rescued` | 候補を別に保存した受領票。失敗または競合後の編集を再開できる。 |
| `evidence` | 対象文書・世代・SHA-256、観測者、受領票、証拠イベント連番と一致・不一致。スロットごとに進行。新しい候補と古い観測結果を混ぜない。 |

`ssi.js` は同期状態機械、`adapters.js` は取り込み境界、`lab.js` はIndexedDBの操作と表示。アダプターの `false` はイベント未受理を示す。製品接続では書込み進行中の新規編集を別キューに保持し、前の成功・失敗の処理後に登録する。試作では書込み時に入力を読み取り専用にして直列化する。証拠の真正性、観測者の独立性、世代下限はアダプターより手前の製品側で検証し、検証済み票のみ渡す契約。試作品の別IndexedDB接続は同一オリジン内で、別担当・別ホストの判定を受け持たない。

| 連携先 | 隔離アダプターへの割当て | 調査した既存資産 |
| --- | --- | --- |
| Memo-Nexus | 本文・題名の入力確定、IndexedDB完了、原稿ミラーの別観測、読戻し | 固定版 `app.js` のIME処理と保存表示、`backup-workspace/storage.js` の隔離世代と読戻し |
| Calculator Memo | 入力バッファから数式確定。確定した式・結果・履歴の組を一世代とし、一緒に読戻す | `lib` の計算状態、計算証拠、保存ファサード、復旧読取り |
| EAM | 編集中候補、保存受領票、直接再取得、ロールバック、最新世代の外部照合 | 現行保全規約、EAM隔離台帳と登録手順 |
| Intelligent UI Museum | 操作展示と状態契約の比較。進行と結果の表示を既存展示と照合 | `apps/v10`・`apps/v11`、SDK parity ワークフロー、状態を持つコントロール研究 |

各アダプターはこの状態契約につなぐ隔離試作。製品の保存形式、依存関係、UIの置き換えは未統合。Museum側へ組み込む際は既存SDK比較図鑑を維持し、共通アクセシビリティとフォーカス基準を同一端末とモバイルで検証する。

[Museumの既存展示](https://github.com/tetsujisugimori-coder/intelligence-ui-museum/tree/main/apps) · [Calculator Memoの既存ロジック](https://github.com/tetsujisugimori-coder/calculator-memo/tree/main/lib) · [IndexedDB仕様](https://w3c.github.io/IndexedDB/)
