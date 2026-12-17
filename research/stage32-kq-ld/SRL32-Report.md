# Storage Reliability Lab 第32次総合報告

**総合PARTIAL。Windows限定受入A、現用切替、日常利用再開はHOLD。**

標準ZIPによる初回退避の確認を継承した。今回の合成試験で外付けの物理独立性、保存、直接読戻し、破損・取違え・上書き拒否を検証した。実原稿の独立保全には別途承認が必要。標準ZIPには元revisionなどが含まれず、履歴不足を拒否する製品ガードが確認されている。

| 工程 | 判定 | 到達点 |
|---|---|---|
| KQ | PASS | 第31次の提出・補完・承認を新規取得。製品treeの同一性、原票と実行の違いを整理 |
| KR | PARTIAL | ADATA SC750の実媒体適格性。判定の範囲は媒体票 |
| KS | HOLD | Omarchy起動等の所有者実測を継承。転送・内蔵SSDの保全と相互復元は接続条件未確定 |
| KT | HOLD | 現用ZIPと過去保全を分離。実原稿の暗号化保全は個別承認 |
| KU | PASS | 標準、完全、正規移行、選択救済の入力、収録とガードを確認 |
| KV | PARTIAL | 標準ZIPの不足を特定。元ID不明の下書きを独立候補で継承 |
| KW | PARTIAL | 固定製品で合成完全復元32/32、659原稿・77添付の再起動照合、別オリジン保護6/6。追加コールドオフライン起動はFAIL、再接続後の読戻しPASS |
| KX・KY | HOLD | 実原稿入力と承認を待つ。標準ZIPの履歴不足を保護機構で拒否 |
| KZ | HOLD | 旧版全経路の停止票を作成。現用の実効停止は承認後 |
| LA | UNKNOWN | 初回以後の最終世代は未確定。後着保持とKZ後の再照合を計画 |
| LB | PARTIAL | 公開候補と固定統合treeを照合、全件回帰2,116を継承。正式CIと採用はHOLD |
| LC | PARTIAL | 第3次原ArtifactをGitHubと認定Driveから直接再取得し正式保全PASS継承。Run原ログも全バイト一致、正式保全・現用EAMはHOLD |
| LD | PARTIAL | 個別判定票と公開確認キット。Windows限定受入A、切替、日常利用はHOLD |

復旧の順番は、独立媒体への暗号化複製、正規入力による全件隔離復元・再起動照合、旧版の実効停止と最終世代の照合、正式CI・採用と受入、所有者の切替判断。正式CIの予算・証拠保全は実原稿の承認待ちと並行して確認できる。

- [第31次成果の統合](SRL32-Stage31-Reconciliation.md)
- [独立媒体適格性](SRL32-Media-Qualification.md)
- [バックアップ4方式](SRL32-Backup-Methods.md)
- [実原稿保全・復元判定](SRL32-Restoration-Gate.md)
- [旧版停止・最終世代](SRL32-Stop-Final-Generation.md)
- [独立技術審査](SRL32-Independent-Review.md)
- [次工程個別承認](SRL32-Next-Approval.md)
