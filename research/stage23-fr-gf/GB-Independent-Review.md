# Stage 23 GB 独立技術審査

2026年12月14日 JST、ギャラリアの Codex Local。担当は実装・試験担当と別の /root/tests。独立のGitオブジェクト領域、展開先、SQLite、ブラウザープロファイルを使用した。端末と所有者資格は共通。Node.js 24.20.0、SQLite 3.53.4、Python 3.14.7、Playwright 1.62.1。

## FX・FY 合成切替

**PASS。** 既定目録17件を複写前後で照合し、別領域で SQLite 対照18/18と操作デモ5/5を再実行した。通常切替と復帰では、保護側から編集後の全件を取得し、元バンクと異なる新バンクに復帰させた。現在の保存内容と新バンクの出力バイトは一致し、元の記録は同じまま残った。[切替受領票](evidence/GB-Cutover-Receipt.json)

独立のソース読取りでは、SQLiteの `BEGIN IMMEDIATE` の内側で署名、実行・受付・停止の識別、期限、原本と候補の指紋を再照合し、現行バンクと受領票を一緒に確定する実装だった。別接続の `SQLITE_BUSY` と、確定後に応答が失われても受領票を読めることを再試験した。発行用鍵は試行ローカルで、元バンク、候補、受領票は同じSQLite障害領域にある。運用上独立した署名主体、整合した同時巻き戻りの検知、実製品の複数IndexedDBをまたぐ確定は **NOT_TESTED**。

固定 Memo 候補 `bc9bda19fdcb74c0ab17ecf11f1e1f0c43c02e67` と比較元 `b902c990a8f5e5a826cfa475db6de7490ced4da7` の `backup-workspace/storage.js`、`trial-storage.js`、`cycle17-migration.js` はGit blob一致。通常編集先への切替は、元への書込みを確定完了まで遮断する証明がない場合に入る **HOLD** を維持している。

## 固定製品候補の実行

| 項目 | 判定・観測 |
|---|---|
| 固定Gitと配布ZIP | PASS。最終HEAD `bc9bda19`・tree `231f2445` を、別領域に比較元を取得してから差分bundleの検査・取得で照合。ZIP SHA-256 `0a01a3e51ee050705541787458cd501ba4e199945b42b1515308a2fecbbf1883`、739,620バイト、158 CRC、152ウェブ資源とランチャー5ファイルがGitバイトと一致。78オフライン資源とworker revision、別展開後の再読戻しも一致。[最終配布受領票](evidence/GB-Memo-Release-Final-Receipt.json) |
| Edge キーボード操作 | 最終固定版と先行版で個別にPASS。専用プロファイルで実際にエディターを選択して入力し、72件のtrusted keydown、70件のtrusted inputと `pending → saving → saved` を記録。通常照合と独立IndexedDB読取りで本文・revision 70を確認し、Edge再起動後も一致。先行版と最終版のZIPは目録のcommit/treeだけが変わり、配信とランチャーの157ファイルが全バイト一致した。物理Windows IMEはこの試験では **NOT_TESTED**。[最終版試行原票](evidence/GB-Edge-Key-Final.json) · [先行版試行原票](evidence/GB-Edge-Key.json) |
| ルートテスト | **PASS**。最終固定版120ファイル・2,010件でFAIL・SKIPとも0件。先行版 `80ac372c` はCSS参照版更新に追従していなかった3試験がFAIL。3ファイルの期待値を直した最終版を別Git領域で再試験した。[最終テスト受領票](evidence/GB-Memo-Root-Final-Receipt.json) · [先行失敗受領票](evidence/GB-Memo-Root-Receipt.json) |

キーボード初回の承認済みトークンから、管理サンドボックス主体が作成した試行領域にアクセスすると、ブラウザー起動前にEPERMとなった。同じ固定bundleとZIPを承認済み主体の新しい領域へ再展開し、再照合してから試験した。既存ACLは変更しなかった。初回のSQLite再試験は18件成功していたが表示形式の解析に失敗した。別の新規領域でTAP出力を明示して再実行した。

## 原証拠とCI

GitHub Actions Run `48804195710` / Artifact `16534685289` は今回直接取り直し、3,336バイト、SHA-256 `9fc7cede34122a8b90ba9f14274fee870355e3259c57e5ce48588a916719bbaf` と CRC7件が台帳どおり。2026年12月25日23:37:03 JSTまで未失効。中央 #64 の発効状態を再読取りし、通常の非機密CI原証拠に関する第2号領域の条件を確認した。今回の別保全先への保存とEAM更新は未実施。[原証拠受領票](evidence/GB-Stage3-Access.json) · [原ZIP](https://github.com/tetsujisugimori-coder/storage-reliability-lab/actions/runs/48804195710/artifacts/16534685289) · [中央認定](https://github.com/tetsujisugimori-coder/git-preservation-gate/blob/8b9d830aed4be3790ae771f531c4a09d71326e0f/docs/operations/es-drive-long-retention-002-20261213.md)

Memo・Storage Reliability Lab のActions許可を読んだ。個人アカウントの課金利用量APIは既定版と公開ドキュメント記載版の両方で404。予算上限、超過時停止、含まれる利用枠と保存余力は **UNKNOWN**、正式CIは **HOLD**。GitHubの課金・設定やワークフローは変更していない。[GitHub Billing usage](https://docs.github.com/en/rest/billing/usage) · [GitHub予算と停止条件](https://docs.github.com/en/billing/how-tos/set-up-budgets)
