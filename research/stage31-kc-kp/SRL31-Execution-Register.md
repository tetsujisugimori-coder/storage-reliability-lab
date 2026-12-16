# 実行主体・環境・承認範囲

2026-12-17 JST、ギャラリア / Windows 10.0.26300系 / Codex Local。担当を分けた実行は同一PCの別作業先。実データ本体には本人専用処理の主担当だけがアクセスした。

| 時刻・工程 | 実行主体とツール | 範囲 |
| --- | --- | --- |
| 07:28〜07:37 KC | 独立技術審査 `/root/srl31_review`、Git 2.53.0、Python 3.14.7 | GitHub固定版、承認、公開配布ZIP。実原稿アクセス0。 |
| 07:30〜07:39 KD・KE | 主担当 `/root`、Python 3.14.7、PowerShell | 所有者が承認した現用標準ZIP一点、資料で一意に特定した歴史世代一点を読取り。保全票と入力ハッシュを照合し、差分台帳はWindows ACLで本人用に限定。 |
| 07:29〜07:32 KF・KJ | 媒体・試験担当 `/root/srl31_media`、PowerShell 7.7.1、Edge 159、Playwright 1.56.1 | Windows物理情報の読取り、合成保存・復元、別Edgeプロファイルと別オリジン。現用環境や指定SSDに書込みなし。 |
| 07:34〜07:36 KH | 主担当 `/root`、Playwright、Edge 159 | 個別承認の固定候補と新規Edge・別オリジンで合成／実標準ZIPのプレビューを個別実行。隔離した復元先は外部通信と同期を遮断、履歴保護の停止を記録。 |
| 07:29〜07:38 KI | 実装 `/root/srl31_build`、独立 `/root/srl31_review`、Node 24.20.0／npm 11.17.0／Edge 159 | #491 #493 #494を直接取得、ローカル二親固定、各2,116/2,116。合成資料に限定。 |
| 07:43 KL | 主担当 `/root`、Edge 159.0.4402.55ヘッドレス | SSI 5状態とJS無効の縦・横幅の自動試験。実機端末操作とは別。 |
| 07:35〜07:38 KM | 証拠保全 `/root/srl31_media`、GitHub CLI 2.96.0、Drive、Python 3.14.7 | 既存の公式Artifactとattempt別ログ、既存認定Drive原物を直接読取り比較。認定先・台帳への書込みなし。 |
| 07:40以降 KN・KP | 主担当 `/root`、GitHubコネクター、Git | 既存Issueと公開合成Draft。本人用資料のGitHub提出なし。 |

Actionsの案件方針はUSD 20。Repo設定は両リポジトリで90日を継承し、SRLの現行APIでも90日。対象個人アカウントの当月残額・停止設定・保存容量は今回未確認。ブラウザー接続ホストが利用不能で設定画面を読めなかったため、正式CIをHOLDとした。公開Draftの既定版・基点の実Git treeにはワークフローがない。Actions一覧に残る2件は現行Git treeにない旧パス。新規研究差分にもワークフローを含めない。正式CI、現用停止、現用切替、正式採用、マージには別の承認が必要。 [承認正本](https://github.com/tetsujisugimori-coder/storage-reliability-lab/pull/43#issuecomment-7787658442)
