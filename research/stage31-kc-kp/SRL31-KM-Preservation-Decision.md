# SRL31 KM 第3次原証拠の保全・EAM判定

**Artifact正式保全PASSを継承。一括Run原ログZIPの正式保全とEAM登録はHOLD。** いずれも認定Drive第2号の同一親領域に既存ファイルがあり、現在の直接取得と原物同一性は2/2 PASS。保存時点の容量条件とEAM正本・更新権限を別に扱う。

2026-12-17 07:35〜07:37 JST、ギャラリアのCodex Local `/root/srl31_media` が確認。GitHub CLI 2.96.0から公式Artifactとattempt別ログのZIPを直接取得し、Google Driveコネクタから認証済みストリームで保存済み2件を直接取得。Python 3.14.7で全バイト、SHA-256、CRC、実checkoutを照合。担当を分け、同一Windowsホスト・従来の保全資格を使用した。資格分離や別物理障害領域による独立取得は未実証。

| 原証拠 | 直接照合 | GitHubでの失効 | 保全・EAM |
| --- | --- | --- | --- |
| Artifact `16534685289` | 3,336 B、CRC7/7、GitHub／認定Drive全バイト一致 | 2026-12-25 23:37:03 JST。観測時未失効。 | 先行正式保全PASS、運用保持2027-12-13 23:59:59 JST。 |
| Run `48804195710` attempt 1の一括原ログ | 10,510 B、CRC2/2、GitHub／認定Drive全バイト一致 | 個別失効日時UNKNOWN。SRL現行リポジトリー保持設定90日は個別期限の証明に使わない。 | 正式保全HOLD。既存指定保持は2027-12-15 23:59:59 JST。追加時の容量観測と例外承認が残る。 |

実checkout HEAD `c2daa1c8b7fea04b6aac23e1e03d99225345b0aa`、tree `721df9b0bf74a12f4829a7cedb4efb0a8d3cbad9`。中央認定第2号の有効期限は2027-12-31 23:59:59 JST、提供者の保持保証はUNKNOWN。保存先認定と案件の正式保全は個別判定。現行容量枠・追加量の確認は、対象案件の認定条件に沿って記録する。Memo-Nexusの現用原稿は第2号の対象外。

元配布期限前に今回の合格した直接取得票を保存判定に参照し、所有者の容量観測と既存例外 `SRL27-IK-EX-48804195710-A1` の判断を記録する。既存ZIPは保持し、重複アップロード・上書きを行わない。EAMは登録待ち票に2件を紐付ける。正本・更新責任・世代下限・重複・個別適用承認の照合後に正式登録を再開する。今回の新規正式CI、Drive書込み、EAM書込み、現用原稿アクセスは各0件。

[第30次の保全判定](https://github.com/tetsujisugimori-coder/storage-reliability-lab/blob/5513b353092789d9f9da37831ece1624175d45d0/research/stage30-jo-kb/custody/SRL30-JT-JY-KB.md) · [第3次対象Run](https://github.com/tetsujisugimori-coder/storage-reliability-lab/actions/runs/48804195710) · [認定第2号](https://github.com/tetsujisugimori-coder/git-preservation-gate/blob/2142ba7f5b03d105547d63f206b7d885c83cc3ff/docs/operations/es-drive-long-retention-002-20261213.md) · [Artifact取得API](https://docs.github.com/en/rest/actions/artifacts#download-an-artifact) · [attempt原ログ取得API](https://docs.github.com/en/rest/actions/workflow-runs#download-workflow-run-attempt-logs)

