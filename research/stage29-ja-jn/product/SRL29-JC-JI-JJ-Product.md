# 第29次 JC・JI・JJ 製品検証票

ギャラリアの Windows Codex Local。実装・試験担当 `/root/product26`。既存の保護版 Memo #491 HEAD `bc9bda19fdcb74c0ab17ecf11f1e1f0c43c02e67`、tree `231f24456cdfcb8d87c6e0f456ec94dcaa196666`。配布目録と照合した152資産をループバックへ隔離配置し、実 Edge 159、Playwright 1.62.1、Node v24.20.0、試行ごとに作成した合成専用プロファイルを使用した。各原票に試行ID・開始終了日時・ブラウザーバージョン・個別判定を収録する。現用URL、現用プロファイル、実原稿、正式CI、公開環境への操作は0件。

## JC 標準ZIPの取得境界

設定画面の［バックアップ］にある固定版の実ラベルは［バックアップZIPを書き出す］。利用ガイド本文の［完全バックアップZIPを書き出す］はこの導線を指す。ボタンの対象と副作用を操作票で照合し、現用画面で版・対象・承認がそろった場合に取得に進む。同じ固定製品の［完全バックアップ・隔離復元］は別の `.mnbackup` 導線。

`app.js` の `downloadMarkdownZip` が `flushSave` を呼び、未確定保存の残存があれば中断する。取得に成功した合成対照では自動保存待ちだった追記が IndexedDB 本文に反映され、revision が進んだ。出力は5ストアの関連情報を読む。削除状態の照合情報、アーカイブSHA-256固有の照合票は端末DB `local-config` 側に書かれる。標準ZIP取得中の `ServiceWorkerContainer.register` 呼出しは0件。`visibilitychange`・`pagehide` の一般的な保存処理は別にある。ZIPダウンロードと端末照合票の記録は異なる結果を取り得る。

| 項目 | 標準ZIPの固定版実測とソース証拠 |
|---|---|
| 原稿・参照 | 選んだ合成原稿のID、本文、`attachment://` 参照、バックアップ上のrevisionがIndexedDBと一致。 |
| 添付 | UIから追加したPDFの実バイトとSHA-256をIndexedDBと出力ZIPの両方から照合。 |
| ごみ箱・階層 | ごみ箱の削除日時、コレクション、タグを収録。削除トゥームストーンの本体は `coverage.deletions=omitted`。 |
| 下書き・競合 | 別原稿の未保存原稿ミラー、競合候補、端末設定を入れた対照で標準ZIPに収録されなかった。確定済み編集の書出しは上の `flushSave` の結果。 |
| 設定・世代 | テーマを含む。端末固有設定、原稿フォルダー接続、ブラウザープロファイル、独立した保存世代基準の収録保証はない。 |

## JI 標準ZIP復元・追記・再起動

通常取り込みは［設定］→［取り込み］→［バックアップ／Markdown ZIP取り込み］。別の合成専用プロファイルは削除履歴 `unknown` で確定ボタンを無効化し、独立読取りで書込みなし。同じプロファイルに原ZIP照合票を残した上で合成原稿と添付を故障注入で欠損させても、その原稿IDを現存原稿・トゥームストーンのいずれでも説明できないため同じ保護が働いた。

同じプロファイルの正常な対照では照合結果 `verified`。新しい本文とrevisionを保持したままテーマだけを復元した。通常UIでその原稿へ追記し、専用Edgeを終了・同一プロファイルを再起動。別トランザクションから同一ID、本文、revision、添付SHA-256を照合し、標準ZIPを再生成して独自に読んだ結果も一致した。標準ZIPから欠損原稿を一括復元する経路の判定は **HOLD**。

## JJ 隔離選択救済の欠陥と限定修正

固定版の標準ZIPを［完全バックアップ・隔離復元］の一件救済へ入れ、合成原稿を選択すると「停止しました。未定義のメタデータを収録できません」が表示され、チェックポイントと確定はいずれも無効。製品判定 **FAIL**。標準ZIPパーサー `parsePortableBackup` が未指定の `source`・`fontSettings` を `undefined` のown propertyとして作った。未指定の `explanations` も同じ契約違反となり、通常生成ZIPでは同キーに `[]` が入っていた。救済の `same` が内部の検証済みデータ表現 `safeData` に渡したところ、未定義を拒否した。

ローカル候補 HEAD `89bfd039701fe80eb6af1f3f2b5e80aa01fef66e`、tree `b1730e7b44726f1b12444ddb217519f35fbf573b`。値が実在する任意キーのみを出力する修正と対象回帰試験を追加。通常ZIPのトゥームストーン検証／照合票の基準、保存エンジン、復元承認、確定UI、既存#493のコードは差分に含まれない。修正パッチの SHA-256 `823ee856b091b434b80d7067c738dd2c9be29c80a38b3af9f817ef95ab7597ff`。対象テストは58/58 PASS。

同一条件の候補ブラウザー試験は標準ZIP解釈の1資産だけを固定版配布物上で差し替えた。標準ZIP由来の一件を救済し、新規原稿ID・新規添付IDを取得した。本文、添付実バイト、参照の再紐付け、元の標準ZIP SHA-256と形式の来歴を救済出力の読戻しで照合。通常一括の拒否条件も候補の同じ試行で維持された。候補の判定は **限定PASS**。標準ZIP全件復元・未確定編集の一般回収・現用世代の確定・現用適用は **HOLD**。

最終原票 `JI-fixed-final.json`、`JI-candidate-final.json` は各8/8の観測対照が成立した。固定版の標準ZIP救済は期待した停止を測定できたため対照試験PASS、製品機能の判定FAIL。別形式 `.mnbackup` は両方の最終入力で完全アーカイブの生成、続けて一件選択救済の本文・再割当ID・参照・PDF 327バイトのSHA-256一致を確認した。この一件試験を全件の完全復元結果として扱わない。

### 原票と初回失敗

`JI-stock-restore-history.stderr.txt` は固定版既存E2Eの最初の失敗で、選択救済のチェックポイント待ちが30秒でタイムアウトした。原本SHA-256 `d199df3552c5a06785f129aac68195b5b624ee9b7f85296753357263d5442e84`。環境の絶対パスを含むため、公開用には実行結果とハッシュを記録する。

`JI-fixed-product.json` は画面の具体的な停止理由を取得した初回環境原票で、試験側が任意キーの出力を一律不在と期待して中断した。`JI-fixed-verified.json` と `JI-candidate-verified.json` では7件を成立させ、残る `.mnbackup` 対照のセレクターが本体と下書きオプションへ部分一致した。項目名を完全一致へ変更した最終試行で `.mnbackup` 対照を再実行した。先行原票は保持する。

`PRODUCT-SHA256SUMS.json` に公開可能な原票・選択した先行試行・候補差分・合成アーカイブのバイト数とSHA-256を記録した。標準ZIPのCRCはPythonの独立した読取りで全項目照合した。

### 再実行

固定保護版配布物の展開先、Playwrightモジュールの絶対パス、存在しない結果ファイルを順に渡す。レポートと同名の `-synthetic-inputs` フォルダーに実バイトが保存される。候補では第4引数として `portable-rescue-overlay.js` を指定する。作業環境はWindows・Edgeの隔離合成試験のみ。公的CIおよび別端末試験の評価は別票。

```powershell
$stage29Playwright = (Resolve-Path 'stage24-fence-runtime/node_modules/playwright').Path
node stage29-product/portable-check.cjs stage24-product/owner-restart-assets $stage29Playwright stage29-product/fresh-fixed.json
node stage29-product/portable-check.cjs stage24-product/owner-restart-assets $stage29Playwright stage29-product/fresh-candidate.json stage29-product/portable-rescue-overlay.js
```
