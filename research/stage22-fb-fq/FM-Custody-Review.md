# FM 第3次CI原証拠・保全確認

2026年12月13日 22:23 JST、Codex Local の別担当が実施。対象は公開済みの合成CI原証拠に限定した。

| 項目 | 判定 | 確認範囲 |
|---|---|---|
| GitHub原ZIP | PASS | Run `48804195710`、Artifact `16534685289`、`srl-synthetic-evidence`。APIから今回直接取得したZIPをメモリ上で検査。3,336バイト、SHA-256 `9fc7cede34122a8b90ba9f14274fee870355e3259c57e5ce48588a916719bbaf`、CRC 7/7すべてが第8次台帳と一致。未失効。期限は2026年12月25日23:37:03 JST。新しい保全先への保存は発生していない。[原Artifact](https://github.com/tetsujisugimori-coder/storage-reliability-lab/actions/runs/48804195710/artifacts/16534685289) · [第8次原証拠台帳](https://github.com/tetsujisugimori-coder/storage-reliability-lab/blob/2f1c66f420516da9358633159aaa8da818f44f58/research/stage8-do-ef/evidence/CUSTODY.md) |
| 既存のDrive一時コピー | 過去の照合PASS | 第8次・第18次の記録は、非共有の一時コピーとGitHub原ZIPを別担当が直接取得し、同じ所有者資格で全バイト・CRCを照合したと報告している。今回の直接取得はGitHubに限る。[第8次原証拠台帳](https://github.com/tetsujisugimori-coder/storage-reliability-lab/blob/2f1c66f420516da9358633159aaa8da818f44f58/research/stage8-do-ef/evidence/CUSTODY.md) · [第18次保全票](https://github.com/tetsujisugimori-coder/storage-reliability-lab/blob/65442980945491d4a7010e23a508718b751566d3/research/stage18-db-do/DK-CUSTODY.md) |
| Drive第2号の適格性 | 発効確認 | 中央 #64 の `merged_at` は2026年12月13日07:15:48 JST。本認定の対象は分類済みの非機密一般CI原証拠、所有者管理・非共有の専用領域、新規保存・保持・直接読戻し・隔離復元。案件条件の確認、原則1年以上の運用保持、保存担当と再取得担当の分離が必要。提供者による期限までの保持・削除防止保証は UNKNOWN。満了は2027年12月31日23:59:59 JST。[中央 #64](https://github.com/tetsujisugimori-coder/git-preservation-gate/pull/64) · [発効済み認定票](https://github.com/tetsujisugimori-coder/git-preservation-gate/blob/8b9d830aed4be3790ae771f531c4a09d71326e0f/docs/operations/es-drive-long-retention-002-20261213.md) |
| 第3次原ZIPの案件別保存 | 既報PASS・今回再照合なし | 第19次の公開報告は認定済み第2号への新規保存、別担当の直接再取得、全バイト・CRC・隔離復元の合格を記録。今回は公開報告を照合し、本人用の案件受領票や当該保存物の再取得を実施していない。[第19次 #26](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/26) |
| 正式EAM登録 | HOLD | 第19次報告および第20次の審査コメントでHOLD。今回の登録や変更はない。[第20次審査記録](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/27#issuecomment-7671090677) |
| 12月22日10:00 JSTの失効前点検 | 登録実在 UNKNOWN | 既報の予定を維持。今回のAutomations開示25件に対して対象ID・名称等に一致なし。Google Calendarのprimaryは当日09:55–10:05 JSTの返却0件。ほかの実行主体・登録先は未確認。予定の新規作成・編集はない。[既存手動点検票](https://github.com/tetsujisugimori-coder/storage-reliability-lab/blob/65442980945491d4a7010e23a508718b751566d3/research/stage18-db-do/DK-MANUAL-CHECK.md) |

[今回のGitHub直接取得受領票](FM-Github-original.json) のSHA-256は `e4c1468da9626aef0ba86a19868a3e4e93c1be87df82b4d909ea0700be986f71`。受領票は対象ID・時刻・原ZIPのサイズとハッシュ・7件のCRCを記録する。
