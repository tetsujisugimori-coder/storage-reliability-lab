# Storage Reliability Lab 26

- [総合報告](SRL26-Report.md) · [受入・復旧判定](SRL26-Restoration-Gate.md) · [独立技術審査](SRL26-Independent-Review.md)
- [操作研究室](Storage-Lab-26.html) · [静的確認版](SRL26-Owner-Static.html) · [物理IMEの追試票](HL-Owner-Check.md)

Windows確認ZIPを新規フォルダーへ展開し、Python 3とMicrosoft Edgeが利用できるWindowsで `START-CHECK.cmd` を実行する。新しいEdgeプロファイルと空きループバックポートを使う。操作対象は合成データのみ。専用窓を閉じると配信が終了する。`START-CHECK.cmd --smoke` はヘッドレスの起動・配信確認用。iPhoneでの閲覧には `SRL26-Owner-Static.html` を開く。

合成製品のソースを確認する際は同梱の固定配布ZIPを別フォルダーへ展開し、目録の指紋を照合する。既存の現用または専用Edgeプロフィールを入力に渡さない。正式受入・現用切替はHOLD。
