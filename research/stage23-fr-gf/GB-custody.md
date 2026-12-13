# 正式CI・開発証拠の保全票

第23次 · 2026-12-14 JST · SRL23-GB-CUSTODY/1

中央規約のmainは 8b9d830aed4be3790ae771f531c4a09d71326e0f。Drive認定第2号は第64PRの統合で発効し、分類済みの非機密一般CI原証拠に適用可能。重要原証拠、現用原稿・添付・下書き、分類未了物は別条件。第23次の原証拠を新規登録するには、案件の分類・保存領域・保持・容量・別担当の直接再取得と全バイト照合を個別に確認する。 [中央認定票](https://github.com/tetsujisugimori-coder/git-preservation-gate/blob/8b9d830aed4be3790ae771f531c4a09d71326e0f/docs/operations/es-drive-long-retention-002-20261213.md)

別担当が第3次のGitHub Actions原ZIPをRESTの固定IDから直接取得した。3,336バイト、SHA-256 9fc7cede34122a8b90ba9f14274fee870355e3259c57e5ce48588a916719bbaf、各CRC 7/7が原台帳と一致。失効予定は2026年12月25日23:37:03 JST。第22次のDrive側の正式保全記録を参照し、今回の照合経路はGitHub。Driveへの上書きや新規保全、EAM登録は実施していない。 [原ZIP](https://github.com/tetsujisugimori-coder/storage-reliability-lab/actions/runs/48804195710/artifacts/16534685289) · [直接取得票](evidence/GB-Stage3-Access.json)

GitHub上のActions利用設定とローカル試験の範囲は確認した。予算の残容量・停止条件・第23次新規証拠の保全条件が成立していないため正式CIをHOLDとした。Draftは確認済みのパス条件・コミット設定を使い、本番配信を行わない。 [GitHubの実行抑止条件](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/skip-workflow-runs)

一般開発証拠は合成原稿のみの受領票・原ログ・固定版・再現キットで構成。本人用の実原稿・添付・候補・内容由来のハッシュ・個人パスは別のローカル領域とアクセス契約で扱う。
