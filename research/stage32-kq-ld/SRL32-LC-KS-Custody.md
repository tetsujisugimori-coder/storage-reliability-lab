# 第32次 LC・KS 保全・接続準備確認票

ギャラリアの Windows Codex Local で、統括の委任を受けた証拠保全担当が第3次の非機密原証拠を直接読み戻した。Linuxの確認は公開記録を対象とした。実原稿へのアクセス、外部書込み、正式CI起動、現用EAMの更新は各0件。

## 認定原証拠と一括Run原ログ

2026年12月17日09:02 JSTに、GitHub公式APIと認定済み非共有Driveから、双方のZIP原バイトをメモリーに再取得した。GitHubは両方とも302経由で200、Driveは両方とも200。ZIPを展開して得たチェックアウト記録も固定版と一致した。公開原票 `LC-Readback.json` に試行識別子と時刻を記載した。実行補助 `readback.py` は第26次の端末入力補助と第29次の照合関数に依存する。対象Runは `48804195710`、attempt `1`、HEAD `c2daa1c8b7fea04b6aac23e1e03d99225345b0aa`、tree `721df9b0bf74a12f4829a7cedb4efb0a8d3cbad9`。 [GitHub Actions Run](https://github.com/tetsujisugimori-coder/storage-reliability-lab/actions/runs/48804195710)

| 対象 | 両経路の実バイト・SHA-256・CRC | 保全判定 |
|---|---|---|
| 第3次原Artifact `16534685289` | 全バイト一致、3,336バイト、`9fc7cede34122a8b90ba9f14274fee870355e3259c57e5ce48588a916719bbaf`、7/7 | 認定保全 PASSを維持。GitHub `expired=false`、失効 2026年12月25日23:37:03 JST。認定運用保持 2027年12月13日23:59:59 JST。 |
| attempt 1一括Run原ログZIP | 全バイト一致、10,510バイト、`235f2e584963623e7380c9208369ce9f428f707e524dd29f37fc8c686264aa08`、2/2 | 実体照合 PASS。正式保全確定 HOLD。既存の運用保持 2027年12月15日23:59:59 JST。GitHubの当該一括原ログZIP固有の失効時刻 UNKNOWN。 |

現行中央規約は版 `v0.5.0`、原ログ原本の取得は `GPG-CI-LOG-ACQUISITION v1.0.0`。固定された中央 main は HEAD `2142ba7f5b03d105547d63f206b7d885c83cc3ff`、tree `41eed6a0fe0f75f600ffc28c0ec7061e177ab51e`。非機密原証拠向け認定 `GPG-DRIVE-LONG-RETENTION-002` の期限は2027年12月31日23:59:59 JST。運用保持日はサービス提供者による保証期限と別項目で、後者は UNKNOWN。 [現行規約](https://github.com/tetsujisugimori-coder/git-preservation-gate/blob/2142ba7f5b03d105547d63f206b7d885c83cc3ff/docs/v0.5.0/policy.md)／[取得規約](https://github.com/tetsujisugimori-coder/git-preservation-gate/blob/2142ba7f5b03d105547d63f206b7d885c83cc3ff/docs/operations/EAM-25-Acquisition-Standard.md)／[非機密Drive認定](https://github.com/tetsujisugimori-coder/git-preservation-gate/blob/2142ba7f5b03d105547d63f206b7d885c83cc3ff/docs/operations/es-drive-long-retention-002-20261213.md)

一括Run原ログの追加時に必要な容量照合の欠落 `SRL27-IK-EX-48804195710-A1` は未解消。今回のコネクタ読取りではDriveのアカウント全体の使用量と残容量は UNKNOWN。現時点の容量を後から確認する場合も、追加当時の容量手続きの判定は別途記録する。認定の使用率基準は70／85／95%。現用EAMは正本識別、実効書込権限、既存登録との重複照合、現世代と独立世代下限、受領票の登録対象、個別承認を確認できず HOLD。 [認定の容量条件](https://github.com/tetsujisugimori-coder/git-preservation-gate/blob/2142ba7f5b03d105547d63f206b7d885c83cc3ff/docs/operations/es-drive-long-retention-002-20261213.md)／[隔離EAMのDraft PR](https://github.com/tetsujisugimori-coder/git-preservation-gate/pull/75)

## 正式CIの前提

USD 20は作業で守る上限。現在のGitHub側の設定額、超過時停止、残額、Actions保存可能容量は UNKNOWN。認証済みのアカウント使用量・集計照会はともにHTTP 404で、利用資格に関するヘッダーは `user` を示した。両リポジトリのActions保持設定は公式APIで90日、最大90日。取得経路の確認範囲は過去の当該Runに対する公式原ZIPと認定Driveの直接読戻し。新規Runの保全先容量と個別承認が未確認のため、正式CIは HOLD。 [GitHubの予算と停止設定](https://docs.github.com/en/billing/how-tos/set-up-budgets)／[リポジトリの保持設定API](https://docs.github.com/en/rest/actions/permissions#get-artifact-and-log-retention-settings-for-a-repository)

| Memo-Nexus候補 | HEAD | tree | 確認結果 |
|---|---|---|---|
| #493 | `238edf8fbab0ea3d59dc89ed38eb3f72cce11115` | `d9cdbf4285697f4083b69ba73b9d346089a3b4ad` | Draft open、固定HEADのActionsとcheck-runs各0件。 |
| #494 | `89bfd039701fe80eb6af1f3f2b5e80aa01fef66e` | `b1730e7b44726f1b12444ddb217519f35fbf573b` | Draft open、固定HEADのActionsとcheck-runs各0件。 |

両候補のbaseは #491 の `bc9bda19fdcb74c0ab17ecf11f1e1f0c43c02e67`。 [Memo-Nexus #493](https://github.com/tetsujisugimori-coder/memo/pull/493)／[Memo-Nexus #494](https://github.com/tetsujisugimori-coder/memo/pull/494)

## 新Linux Omarchy機の接続準備

所有者の公開実機報告で、Omarchy 4.6.1 x86を内蔵1TB SSDへ導入し、SSD起動と再起動、待機後のWi-Fi再接続、IPv4・IPv6の各4/4応答を確認した。実機操作者は所有者で、今回のCodex Local担当は公開記録を読み戻した。連続再接続、端末側のGitHub・Git・gh・Codex認証、別環境復元は未確認。手引きDraft #5の固定HEAD `3cba7fd3dd0792c63aba886eb6d2e663565292a0`、tree `4d36f488d091645fa749591e99ef48ffa2805f94` も照合した。 [所有者の実機報告](https://github.com/tetsujisugimori-coder/linux-power-lab/issues/6#issuecomment-7774771026)／[公開設置原票](https://github.com/tetsujisugimori-coder/linux-power-lab/blob/7d112f0b33205133be9a847cdc2a601ee8e594aa/docs/handbooks/2026-12-16-omarchy-installation/LPL-INSTALL-20261216-03-Public-Record.md)／[手引きDraft #5](https://github.com/tetsujisugimori-coder/linux-power-lab/pull/5)

接続先と接続方式、許可範囲、物理保存先、容量、暗号化、保持期間、独立読戻しは UNKNOWN。Linux転送と保全先認定は HOLD。公開の共同研究記録で先行する合成試験の方針を確認した。 [保存・復元の共同研究記録](https://github.com/tetsujisugimori-coder/linux-power-lab/issues/6#issuecomment-7788162707)

1. 所有者が接続先・接続方式・操作者・読書き範囲を指定する。SSHを選ぶ場合は、所有者がLinux側で確認したホスト鍵指紋と接続時指紋を照合する。
2. 停止条件は接続先／ホスト鍵の不一致、物理媒体の不確定、権限過大、空き容量不足のいずれか。保存先となる物理デバイスとマウントの対応、既存正本との独立性、アクセス権、暗号化と鍵の復旧経路、保持条件を先に確認する。
3. 別途承認された空の試験先に非機密合成データを新世代として保存する。上書き拒否、再接続後の別権限による直接取得、SHA-256とCRC、隔離復元を照合する。実原稿の保全には別承認を適用する。

参照した第31次Draft `#44` は HEAD `94ab0af224c4b30af97d7527f29ef90740eba54c`、tree `9eeb14c6f310ffaeeb7922b7ce0e0d27690aef17`。 [第31次Draft](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/44)／[所有者の追補](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/44#issuecomment-7788408676)
