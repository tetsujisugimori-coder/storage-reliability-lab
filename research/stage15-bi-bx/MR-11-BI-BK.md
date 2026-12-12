# MR-11 障害解析・過去の試験照合（BI・BK）

実行 ID：SRL15-BI-BK-20261212。試験仕様版：BI-BK-1（読取り調査）。調査環境：ギャラリア、Windows Codex Local。主任から委任された障害解析担当 /root/incident が 2026-12-12 20:33–20:37 JST に GitHub REST（GitHub CLI 2.96.0）、PowerShell 5.1.26100.10248、rg、Python 3.14.7 で調査した。GitHubの設定・成果物・現用保存データは変更していない。本票の実機保存試験欄には第15次試験担当の原票を参照する。

## BI 実被害の照合

実被害が発生したとの情報源は本工程の所有者指示。公開資料で対象原稿と保存履歴の対応を確認できる原証拠は得られず、発生機構は **UNKNOWN**。条件の一致を検証できるまで、複数タブ競合、旧版・旧SW復帰、外部ファイル遅延配送、起動時切替、各復元経路は調査仮説として扱う。

| 項目 | MR-11 実被害 | 根拠 |
| --- | --- | --- |
| 発生日時 | UNKNOWN | 対象事象を特定する原票未取得 |
| 使用製品版 | UNKNOWN | 当該画面・資源ハッシュ・利用時の固定Git版未取得 |
| 原稿世代 | UNKNOWN | 事故前後の対象ID・世代・値を独立比較できる記録未取得 |
| 保存日時 | UNKNOWN | 対象世代の確定記録未取得 |
| 復元日時 | UNKNOWN | 実際の復元操作の有無・時刻とも不明 |
| 使用端末 | UNKNOWN | ギャラリアは今回の検証機。事故時の端末は未照合 |
| 保存領域 | UNKNOWN | 当該原稿のDB・外部フォルダー・バックアップとの対応未確認 |
| 旧版起動 | UNKNOWN | 事故時の版・プロファイル・SWの対応未取得 |
| バックアップ復元 | UNKNOWN | 事故と結びついた操作記録未取得 |
| 同時起動・競合保存 | UNKNOWN | 対象のタブ・端末・書込み順未取得 |
| 原証拠の所在 | UNKNOWN | 所有者指定の事故専用ログ／保全物未取得 |

[Memo #476 第3次固定報告](https://github.com/tetsujisugimori-coder/memo/issues/476#issuecomment-7645596679)・[SRL 第14次公開報告](https://github.com/tetsujisugimori-coder/storage-reliability-lab/issues/1#issuecomment-7650474779)

## 実観測・隔離対照・静的所見

| 根拠 | 種別 | 観測と判定範囲 |
| --- | --- | --- |
| [Memo #460](https://github.com/tetsujisugimori-coder/memo/issues/460) | 所有者の実機観測 | 2026-11-29 の Windows 11 Edge 起動停止。HTML指定版 v0.5.0-210、部分退避の完全性未確認。当該起動停止とMR-11原稿との対応は UNKNOWN。 |
| [Memo #429](https://github.com/tetsujisugimori-coder/memo/issues/429)・[受入契約 #431](https://github.com/tetsujisugimori-coder/memo/issues/431) | 過去の隔離実製品 | 旧main 8f35ca25 ベース、Windows Playwright 1.62.1 Chromium/WebKit、同じ合成原稿を二タブで通常保存。後発保存が先発の編集行を消し、両タブが保存済み。Chromium 再読込み後も欠落、該当 WebKit 再読込は UNKNOWN。実被害の原因へは結びつけられない。 |
| [Memo #467](https://github.com/tetsujisugimori-coder/memo/issues/467)・[固定外部保存設計](https://github.com/tetsujisugimori-coder/memo/blob/be8716bc5bf73583e8ca23790404f6a92060e7c5/docs/storage-migration-and-backup.md) | 過去の隔離外部同期対照 | 新旧の同名ファイルを模擬同期先へ新→旧の順に配送すると旧本文に置換。物理二端末・実同期先の最新性と通常DBへの昇格は未成立。 |
| [Memo #429 書込み経路補足](https://github.com/tetsujisugimori-coder/memo/issues/429#issuecomment-7618014607) | 静的所見 | #479 の既存Webクリップの更新は本文・添付の同一取引。新規Webクリップは添付と本文が別取引となる故障窓の指摘。 |
| [Memo #477 AW 独立技術審査](https://github.com/tetsujisugimori-coder/memo/pull/477#pullrequestreview-6288107854) | 過去の隔離実製品、審査記録 | 無改変 #472 が同一形式8、同一プロファイル内で旧バンクに書込。#473/#477 は古い切替記録で停止。下のBK参照。 |
| [Memo #477 SW追試](https://github.com/tetsujisugimori-coder/memo/pull/477#issuecomment-7600347413) | 過去の隔離実製品、試験報告 | Work Cloud Chromium 156、同一ループバックオリジン／専用プロファイルで旧SW再有効化とオフライン旧画面復帰。DBバンク故障と独立した対照。 |
| [Memo #476 第1次集中対策](https://github.com/tetsujisugimori-coder/memo/issues/476#issuecomment-7643688491)・[同第2次](https://github.com/tetsujisugimori-coder/memo/issues/476#issuecomment-7643940531) | 過去の隔離実製品、報告 | 別オリジンの正常保存、旧版が自己領域に保存した後の保護側の本文・世代不変。報告に並記の [Memo #481](https://github.com/tetsujisugimori-coder/memo/pull/481) の今回の公開差分は独立した研究ディレクトリ4ファイル。別途報告された製品派生版の同一性には固定物が要る。 |
| [Memo #476 第3次集中対策](https://github.com/tetsujisugimori-coder/memo/issues/476#issuecomment-7645596679) | 過去の隔離試験、報告 | 正本の変更を避ける本文・タイトル退避 R1、合成 Chromium/WPE。 |
| [SRL 第12次](https://github.com/tetsujisugimori-coder/storage-reliability-lab/issues/1#issuecomment-7646279009)・[第13次](https://github.com/tetsujisugimori-coder/storage-reliability-lab/issues/1#issuecomment-7650019739)・[第14次](https://github.com/tetsujisugimori-coder/storage-reliability-lab/issues/1#issuecomment-7650474779) | 過去の研究・隔離対照 | R2/R3 は合成原稿の別SQLite、R4 は固定 #477 の明示読取り・候補JSON。R4 Chromium 9/9 の既報と WPE通常添付失敗の既報がある。実原因・同一領域の対策前後は未成立と明記。 |

現時点で最も有効な事故資料は、所有者の安全に退避済みの事故時系列と、同一原稿の事故前後の匿名識別子・ハッシュ・確定世代、起動した資源の版、旧版や復元操作の記録を結びつけたもの。通常環境の起動や実DB接続を要する取得は別工程で判断する。

## SRL 第1次から第14次の公開追跡

| 次 | 取得・照合できた資料 | 読取りで成立した範囲 |
| --- | --- | --- |
| 1 | [管理報告](https://github.com/tetsujisugimori-coder/storage-reliability-lab/issues/1#issuecomment-7618257875)・[台帳 #2](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/2)・[試作 #3](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/3) | 公開履歴、静的書込み監査、隔離合成対照。 |
| 2 | [Draft #4](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/4) | メモリー上の合成モデル、最新性と救済。 |
| 3 | [Draft #7](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/7)・[Draft #8](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/8)・[原証拠Run](https://github.com/tetsujisugimori-coder/storage-reliability-lab/actions/runs/48804195710) | 別Draftで合成・SQLite・実ブラウザー研究。Run の HEAD は #8 の合成候補。 |
| 4 | [Draft #10](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/10)・[Draft #11](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/11)・[Draft #12](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/12) | 合成台帳、確定済みコピー、展示の試験キー分離。 |
| 5 | [Draft #13](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/13)・[Draft #14](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/14)・[Draft #15](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/15) | 合成別ファイル台帳・同時巻戻り、ブラウザー保存路観測。 |
| 6 | [SRL 管理Issue](https://github.com/tetsujisugimori-coder/storage-reliability-lab/issues/1) と公開PR一覧 | SRL第6次の固定一次資料を特定できず UNKNOWN。第7次の報告による補完は行わない。 |
| 7 | [Draft #16](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/16) | IndexedDB別オリジン対照、旧SW、別SQLite、ファイルWAL。製品の最終書込み未変更。 |
| 8 | [Draft #17](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/17) | 保全試作と合成保存技術。暫定保全と正式保全を独立判定。 |
| 9 | [Draft #18](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/18) | 原物照合と固定Memo版の読取り台帳、隔離救済。 |
| 10 | [Draft #19](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/19) | 読取専用救済候補・証人・別媒体復元。 |
| 11 | [Draft #20](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/20) | 実IndexedDB・SQLiteの隔離救済・同時巻戻り模型。最新公開Draft。 |
| 12–14 | 上段の各固定報告 | ローカル固定版の公開要約。今回の調査には第14次の現物・原ログが未供給。 |

## BK #477 AW の試験条件と原票の所在

| 項目 | 確認 |
| --- | --- |
| 旧版 #472 | 2b53f2a64eacae9cd2a011822dd26da9e1f75a59 / c8eb0e3cd7e0a4ea867938cbf8e05a11092664e2 |
| 中間版 #473 | 71880357178a121e9f3a80d761d20e952a32d470 / ce588ca545a171396e84081a53a00c0e68b43f3e |
| 新版 #477 | 7d9bc0d18bdea9fec18976fe3319ff0604251538 / 0474dcca0b47d0ea0e3ad98d6024e1ab831276f9。既報のクラウド内ローカル検証版 92de1cc0b2dcd9412739cfb3912a53fa70cb348d は同treeと報告。今回のAPIは三つの公開固定HEADのGitオブジェクトを直接照会した。 |
| 対照 main | 4237b93735acb62e7e95934348119612c5188bce / c37ae017751e7d4300063402a91a7b3b37c30784 |
| 試験コード | [windows-trial-compatibility.e2e.cjs](https://github.com/tetsujisugimori-coder/memo/blob/7d9bc0d18bdea9fec18976fe3319ff0604251538/windows-trial-compatibility.e2e.cjs#L53)・[過去の試験票](https://github.com/tetsujisugimori-coder/memo/blob/7d9bc0d18bdea9fec18976fe3319ff0604251538/tools/windows-daily-trial/FAULT-AND-MIGRATION.md) |
| サーバーと実行条件 | 127.0.0.1の動的ポート一つで同じ試験用ルート `/__memo_daily_trial__/` に固定配信物を切替。Chromium headless、同一一時context、SW block。原票が出力する正確な Chromium バージョンと入力ZIPダイジェストは UNKNOWN。Chromium 156 は別SW試験の既報。 |
| 合成fixture | MEMO_COMPAT_FIXTURE・MEMO_COMPAT_RECEIPT。復旧Workspaceに合成bundleと受領票を読ませ、受領票SHA-256を入力し、最低世代1条件で起動。元の2ファイルは未取得。同じ旧版・経路で新規生成する合成入力は今回専用の証拠とする。 |
| 故障と観測 | 新版で二度バンクを切り替え、最新バンクに本文を通常保存した後、切替LocalStorage値だけを旧値に戻した。#473/#477 は履歴不整合でDB未オープン。無改変 #472 は形式8の旧バンクを選択して保存。候補の読取救済画面が二バンクを照会し、旧バンクの本文変化と最新側の本文保持を同時にassertした。 |
| 旧DB書込みと巻戻り | 旧バンクへの実書込みと進行中の見かけ上の過去選択が観測範囲。新バンクへの書込みと内容上書きは当時の実測では成立していない。タイトル・添付・削除履歴の全比較も対象外。 |
| 版非互換対照 | 普通用の同じ隔離オリジンでは形式8を形式7のmainが開けなかった。別contextの空領域ではmainが形式7を作成。形式8同士の #472 と #477 は別の条件。 |
| AW原ログ | 公開されているのは固定試験コード、[別セッション審査](https://github.com/tetsujisugimori-coder/memo/pull/477#pullrequestreview-6288107854) と [管理報告](https://github.com/tetsujisugimori-coder/memo/issues/476#issuecomment-7600272650)。当該 #477 時点で正式CI 0。AWそのものの実行JSON・固定fixtureは未取得。従前の #472 CI [48461943876](https://github.com/tetsujisugimori-coder/memo/actions/runs/48461943876)・#473 CI [48614451458](https://github.com/tetsujisugimori-coder/memo/actions/runs/48614451458) の成果物は存在・失効期限を確認したが、AW原票の代替ではない。 |

## 固定版・第14次・保全情報

- 開始時の GitHub main は SRL `3b5fd1d9a4fb44a753c84708580db6c99ef89fd9` / `3b1ea8bda51879b9d008e409adb3739d63a1d5c5`、Memo `4237b93735acb62e7e95934348119612c5188bce` / `c37ae017751e7d4300063402a91a7b3b37c30784`、中央 `db3ab84ad9fa43fc71d766e1b9adee465bfe6cca` / `a35b405c8b931dd11278c09cb35b4475d1853a4e`。公開SRL Draftの最新番号は #20（第11次）。[SRL #20](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/20)
- 第14次の既報固定 HEAD `c7b08811d6772e7d668a725b8f0bc28b7618c255` / tree `1aadeea52253e5180affef18c5481aeb6a970562` は直接コミット照会が HTTP 422。作業開始時のSRL用フォルダーに既存gitがなく、指定可能なローカル作業領域、Codex worktree・当日セッションのファイル名照合、Downloads、Documents、Desktopと一時ディレクトリの候補名を点検した。今回以前の一致するローカルGitまたはZIPは見つからなかった。接続ツールに全体Libraryを直接検索する手段を確認できず、既知の第14次のLibrary成果物ID／ダウンロードリンクも公開記録から得られなかった。現物未取得、R4追加検証への正確な継承はHOLD。[第14次記録](https://github.com/tetsujisugimori-coder/storage-reliability-lab/issues/1#issuecomment-7650474779)
- GitHub Actions Run 48804195710 は成功、HEAD `c2daa1c8b7fea04b6aac23e1e03d99225345b0aa`。Artifact 16534685289 のAPIサイズ 3,336 バイト、SHA-256 `9fc7cede34122a8b90ba9f14274fee870355e3259c57e5ce48588a916719bbaf`、失効 2026-12-25 23:37:03 JST。Windowsの既存取得ZIPとAPI digest が一致し、ZIPのCRC 7件を確認。主任の今回の直接再取得比較は別原票。12月22日10:00 JST点検予定は既報から維持。[原Run・成果物](https://github.com/tetsujisugimori-coder/storage-reliability-lab/actions/runs/48804195710/artifacts/16534685289)
- 中央規約 v0.5.0 の発効は 2026-12-10 07:48:22 JST。#56 は OPEN Draft、Loading Museumの用途・領域に限る未発効候補。今回の研究の原証拠は第14次中央共有で EAM-CK-01 範囲外と記録済み。正式長期保全・EAM は HOLD。[規約の採用 PR #43](https://github.com/tetsujisugimori-coder/git-preservation-gate/pull/43)・[採用記録](https://github.com/tetsujisugimori-coder/git-preservation-gate/blob/db3ab84ad9fa43fc71d766e1b9adee465bfe6cca/docs/v0.5.0/adoption.md)・[候補 #56](https://github.com/tetsujisugimori-coder/git-preservation-gate/pull/56)・[第14次中央共有](https://github.com/tetsujisugimori-coder/git-preservation-gate/issues/36#issuecomment-7650429831)
