# 工程DL 第14次R4原物探索

**所在UNKNOWN。原物の読戻しと保全はHOLD。** 第14次の公開報告が固定したHEADは `c7b08811d6772e7d668a725b8f0bc28b7618c255`、treeは `1aadeea52253e5180affef18c5481aeb6a970562`。第13次から36ファイルを追加したローカル版で、無改変 #477を使った隔離読取り救済、Chromiumの合成本文・タイトル・GIF添付の候補JSON、独立9/9、WPEの添付失敗が手掛かり。公開報告にR4原ZIPのサイズ・SHA-256・Libraryの識別子は記載されていない。[第14次公開報告](https://github.com/tetsujisugimori-coder/storage-reliability-lab/issues/1#issuecomment-7650474779)

| 検索経路 | 範囲と結果 |
| --- | --- |
| ギャラリア既存作業領域・納品 | 第15〜17次の研究・製品とbundleから再構成した計8クローンに対し、固定HEADのGit commit objectを照会してすべて不在。納品・第15〜17次の研究作業と証拠の6範囲で13,879件の名前を確認。既知の研究配布ZIPの目録も固定版短縮値、R4、工程表記等で検査したが直接該当なし。プロファイルやローカル限定試験のディレクトリは対象外 |
| Dev-Artifact-Archive / Hachibei-Evidence-Vault | 両保存先のMemo案件下を読み取り専用で検索。各82件のファイル名にR4・固定版識別子・第14次工程の一致なし。一般または個人用の他案件と、別名だけの識別不能な保管物は未検索 |
| Downloads・その他の既存作業入口 | Downloadsの名称候補2 ZIPは各520,634 B、SHA-256 `1ef5763cb67edff9bd8a723b976706ed375db92e961e7a572dad6968e9c59874`、ファイル132項目、CRC正常。ZIP内のR4関連7項目と目録を照合した結果、`iphone-test-kit`、R4 HEAD `b16aebcdc03d74a300e39bf54b378b4b03e41313` / tree `1f4aa8c7275fd01f5bc7bf53056a7ddca8a73015`。第14次R4の固定値と異なる。Codex作業フォルダー候補とworktrees直下に対象名なし |
| GitHub | 固定HEADをGit object RESTで参照して404、通常Commit APIで422。研究repoの21ブランチに関連名称なし、Releaseは0。公開要約の再取得済み |
| Google Drive | 接続範囲で `MR11 R4` と `SRL14` 等の関連名検索は一致なし。第3次CI原証拠の既知研究フォルダー直下は当該CI ZIPのみ |
| ChatGPT Library | 接続ツールに利用者のLibrary全体を検索する機能を確認できず、対象の既知IDも得られなかったため直接照会未実施 |
| 作業原票・台帳 | 第15〜17次の納品および証拠台帳、R4を引き継いだ第16次の回収記録、第14次公開報告を照合。第15次以降の救済機構は由来の異なる候補として保持 |

根拠のある候補が見つかった場合は、対象の固定HEAD/tree、R4実行ID、元ZIP・原票のサイズとSHA-256を確認する。原物は現在の配置に保持し、承認済み新規保存先へ同一バイトを複製して、別担当が読み戻す。
