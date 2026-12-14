# GG 再照合の初回失敗

実行 ID `SRL24-GG-othmmfg_`。2026年12月14日 23:54 JST頃、Codex Localのギャラリアで、研究成果ZIPと独立取得したSRL treeから作った `git archive` を比較中に `AssertionError: FV-FW-GALLERIA-FINAL.md`。Memo配布ZIPの同じ試行内の照合は成功しており、その受領票は `GB-release-perbk3tk`。

対象ファイルの配布値と直接読んだGit blobはともに7,572バイト、SHA-256 `5fe010ccd7ca40db29ea31862de22104f2b0bfd9f636896449ec22dafad9c717`。照合に使ったWindowsの `git archive` は7,613バイトで、CRLFが41件あった。CRLFだけをLFに戻すと同じバイトに戻ることを観測した。再試行では展開時変換の入らないGit blob IDと配布バイトの照合を採用した。
