# BY・CL 第15次BW原票の回収と保全

実行ID CL-BY-CL-20261212-RETRIEVAL。第15次の固定木と6配布物のSHA-256、原ログZIPの原物48件、原票目録の18件を照合した。固定 #15の成果物は維持し、このブランチでBWの原票参照9件を修正した。

## 原票索引

所有者用の `Stage15-BW-Reference-Repair.zip` を新規展開すると、修復版 `BW-review.md` から `BW-raw/` の原票を相対リンクで開ける。対象12件のサイズ・SHA-256・配布物との対応は [BY-recovery.json](BY-recovery.json) に記載。前回ZIPに未収録だった再実行用 `replay-baseline.cjs` は今回発見したローカル原物を回収した。ファイル本体を保持した所有者用ZIPのSHA-256は `205bb50c196c260647ca95bf44baf75eba13ba8777035fb4e5686b23660ca9ba`。

第14次報告の固定 HEAD `c7b08811d6772e7d668a725b8f0bc28b7618c255` と tree `1aadeea52253e5180affef18c5481aeb6a970562`、R4本体、当時の原ログを回収できなかった。ローカル成果物、GitHub参照とアーティファクト、Drive名検索を照会した。Library全体の直接検索経路は未確認。R4に相当する第15次候補の既存救済コアを別の成果として扱う。[第14次報告](https://github.com/tetsujisugimori-coder/storage-reliability-lab/issues/1#issuecomment-7650474779)

## 元CI原物の保全

Run `48804195710`、Artifact `16534685289`、`srl-synthetic-evidence`。GitHubと既存の非共有Driveコピーを別担当が直接取得し、3,336 B、SHA-256 `9fc7cede34122a8b90ba9f14274fee870355e3259c57e5ce48588a916719bbaf`、CRC 7/7、全バイト一致。取得直後の生ZIPを保持。Drive経路で発生したTLS失敗とHTTP 403も保存した。照合は同じ物理端末と同じ所有者資格情報で実施。異なる資格情報での復元は未実証。[CI原物](https://github.com/tetsujisugimori-coder/storage-reliability-lab/actions/runs/48804195710/artifacts/16534685289)

中央 v0.5.0。Drive長期保全認定 #56 は2026-12-12 20:49:15 JST発効。対象はLoading MuseumのRun `48236119348` の限定3件で、今回のSRLは対象外。正式保全・EAM登録はHOLD。公開ソースと設計票、固定bundle・配布物、原ログ、期限付きCI原物ごとに来歴・取得経路・SHA-256を保持する。[中央保全規約](https://github.com/tetsujisugimori-coder/git-preservation-gate/blob/40f3ba1bcef283721d8d23163ca833c29c666ebf/docs/v0.5.0/policy.md) · [長期保全認定 #56](https://github.com/tetsujisugimori-coder/git-preservation-gate/pull/56)

GitHub原物の失効予定は2026-12-25 23:37:03 JST。12月22日10:00 JSTの点検予定は維持。Automationsの表示25件、カレンダーの該当時間帯、Windowsタスク照会で登録を確認できず、登録実在と起動主体はUNKNOWN。登録案は所有者指定の証拠保全担当による単発実行、上記ID、隔離先への直接取得、サイズ・SHA-256・CRC・全バイト確認、異常時の元原物保持と報告。
