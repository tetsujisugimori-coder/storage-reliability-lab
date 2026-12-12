# DO–DP 原証拠の保全票（公開版）

判定：暫定保全。正式保全とEAM正式登録は HOLD。個人用のDrive実IDやアクセス情報は公開版に記載しない。

## 対象と来歴
GitHub Actions run 48804195710 / artifact 16534685289 / srl-synthetic-evidence / GitHub記録の元HEAD c2daa1c8b7fea04b6aac23e1e03d99225345b0aa。生成 2026-12-11 23:37:03 JST、失効予定 2026-12-25 23:37:03 JST。第7次報告の最終HEAD 0f69af6729f558b60b58ce8eb9906b8850c9f549 / tree df2c82ec9ad4486834bda36b54716777176d670b と、原runのHEADは異なるため混同しない。

2026-12-12 JST、証拠保全担当サブエージェントが Work Cloud / GitHub連携の artifact download で原ZIPを直接取得、受領したファイルを変更せずDrive案件専用の新規フォルダーへ新規アップロード（09:53:39 JST）。既存のギャラリア・Libraryのコピーを変更しない。GitHub APIのdigestと原バイト：3,336 B、SHA-256 `9fc7cede34122a8b90ba9f14274fee870355e3259c57e5ce48588a916719bbaf` は一致。`unzip -t` で core.tap、sqlite.json、checkout.txt、browser.json、stage2.txt、stage3.txt、versions.txt のCRC 7/7 OK。転送同一性と内容の意味上の正当性は別評価。

保存担当が同じセッションでDriveファイルID指定の直接再取得、cmpで原ZIPとの全バイト一致、3,336 B、同SHA-256、CRC 7/7 OK。DriveメタデータのSHA-256も同値。保存先フォルダー・ファイルの読み戻しでshared=false、permissionsには所有者のみ。これは別資格情報の拒否や読取専用権限の実証ではない。保存先ID・URLは所有者用の会話経路で引き継ぎ、公開台帳から除外。別担当・別セッションの独立取得は別途検証し、この票だけでは独立PASSとしない。

## 判定根拠と再開条件
中央 [v0.5.0](https://github.com/tetsujisugimori-coder/git-preservation-gate/blob/main/docs/v0.5.0/policy.md) は原物を新規保存し直接再取得、全バイト・形式・来歴、別担当別セッション確認、案件契約・保有期間の確認を要求する。中央 [GPG-DRIVE-TRANSFER-001 認定](https://github.com/tetsujisugimori-coder/git-preservation-gate/issues/29#issuecomment-7620445728) は非機密の一時受渡用で、重要原証拠の長期保全を明示的に対象外としている。今回の新規専用領域がこの認定の指定オブジェクトである根拠もなく、同認定を長期保全の根拠に流用しない。個別の保存指示はあるが、案件別の長期保存先認定、保護と管理責任、容量、1年以上の保持・定期照合・復元の運用条件は確認できていない。サービスによる保持保証も UNKNOWN。

1. 案件別の認定と保持・管理責任・容量・保護・定期点検・復元経路を記録する。保持下限は保存開始以降1年以上とし、期限を事実として設定・確認してから記録する。
2. 別担当が別セッション・別作業領域からDrive原ファイルをID指定で直接取得し、サイズ・SHA-256・全バイト・CRC・目録・来歴を独立照合する。操作の分離と資格情報の分離は別判定。
3. 保存先と保持条件、独立検証のすべての案件必須条件が成立後、EAM登録対象と運用先を再確認し、正式登録する。現時点で正式台帳への登録なし。中央EAMは限定試用があるが本番認定を意味しない（[中央記録](https://github.com/tetsujisugimori-coder/git-preservation-gate/issues/29#issuecomment-7620654766)）。
4. 復元は所有者がDrive上の対象IDからZIP原バイトを直接取得し、ここに記載のハッシュ・サイズ・CRCを照合し隔離領域へ展開する。実際の復元訓練・保持継続は別途実証する。

## 12月22日再点検
ユーザー申告の既存再点検についてAutomations peekで返却された25件を照合したが、対象に該当する名称・本文は発見できなかった。取得範囲以外の登録有無、実行主体・時刻は UNKNOWN。登録不存在や実行保証を断定しない。既存登録の正本を確認し、期限前の担当・確認内容を引き継ぐ。今回の新規Drive保存は既存再点検を自動で変更しない。

ツール：GitHub connector（artifact download、run metadata）、Google Drive connector（folder create、upload、raw fetch、metadata）、Work Cloud shell の curl、cmp、sha256sum、unzip。実行環境で確認したバージョン：curl 8.14.1、cmp（GNU diffutils）3.10、sha256sum（GNU coreutils）9.7、UnZip 6.00。コネクタの版は未提供。正式CIの原ログを新たに生成したものではない。

## 別担当の照合（2026-12-12 09:54:34 JST）
別エージェント `/root/review` がGitHubとDriveからそれぞれ直接取得し、Pythonで3,336 Bの全バイト一致、SHA-256一致と `zipfile.testzip()` 正常、目録7件を確認。異なる担当・操作だが同一連携アカウントであり、独立した資格情報や別主体の読取り権限は未証明。CRC：core.tap `5fd143eb`、sqlite.json `e4323f9b`、checkout.txt `dc9c8e2d`、browser.json `de4cc2af`、stage2.txt `0da0c955`、stage3.txt `c639b660`、versions.txt `4558fca8`。
