# [Dot Cloud] Storage Reliability Lab・第11次 FU〜GL
総合 **PARTIAL**。完全性、整合性、原子性、永続性、最新性、復旧可能性を別々に確認する。
|工程|判定|範囲|
|---|---|---|
|FU|PASS|#19の固定HEAD/tree、既存レビューと原票、公開19ファイルおよび配布原物を再取得。第10次の判定は変更しない。|
|FV|限定完成PASS|既存隔離コピーの比較・個別と一括退避・再読取り・作業履歴。元データの非書込み。CLIの排他発行と不完全入力拒否。製品適用・復元・物理永続性は未成立。|
|FW|PARTIAL|Memoの固定mainと候補から通常保存、ミラー、復元、外部フォルダー、旧SW等を台帳化。全経路の動的網羅性は未立証。|
|FX|PARTIAL|GitHub固定正常保存キューと注入された信頼ポートを結合した隔離用防御候補。製品・全入口の運用境界はHOLD。|
|FY|NOT_TESTED|実製品の未改変旧版を起動した遮断は未検証。隔離・旧タブ・旧キャッシュ・外部経路は再開票参照。|
|FZ|PARTIAL|固定コードの通常保存と注入異常8/8。新旧実製品のブラウザー、実ストレージ、障害後の一般的な復元PASSではない。|
|GA|PARTIAL|7方式を障害域/権限/費用で比較し、複数の設定独立領域の観測一致を合成実装。実認証・別アカウント/媒体は未検証。|
|GB|PARTIAL|故障対照18/18。照合不能ならUNKNOWN、不一致ならHOLD。設定上別でもすべて同時に巻き戻れば検出不能。|
|GC|PARTIAL|GitHub/Drive/Libraryから原ZIPを直接再取得、3,336 B、指定SHAとCRC7/7、全バイト一致。所有者物理媒体への新規保存なし。|
|GD|NOT_TESTED|同じ実体の参照を拒否するコードは9/9。別実体での一致≠別媒体。元認証不要の実機復元、保持とEAMは未成立。|
|GE|PARTIAL|Windows/Linuxのループバックと復元試験キット。実験はDot Cloud tmpfs。所有者のWindows、Linux、SSD、iPhoneは未検証。|
|GF|PASS|実IndexedDBを専用ループバックでstore/key/index/バージョン/commitとabort。概念模型と表示を区別。|
|GG|PASS|WAL表示と実SQLiteキット。原物ではない一時DBのファイル・ページ・コミット・復旧のみ。|
|GH|PASS|経路、OS/SSD/FTL/NAND模型タイムライン。ハードウェア内部観測なし。|
|GI|PARTIAL|ローカル・固定化・独立再取得・再試験・Draftを継続。正式CI・保全・受入は別ゲート。Memo側Draftは自動発火ワークフローの条件・容量/保持が不明で保留。|
|GJ|PARTIAL|既存関連プロジェクトへの限定共有。正確な投稿・読戻し・受領状態はSHARING.json。|
|GK|PARTIAL|別担当が固定版を再取得し試験。物理や実製品の未実施は検証済みとしない。|
|GL|PARTIAL|第10次 #19 に積むSRLのDraftと操作版。正式原物保全・EAM・物理復元・Memo製品受入・マージ推奨・本番公開はHOLD。|

## 保証の境界
救済画面の出力要求は、OSが保存したことではない。期待SHAが別途保持されているパケットだけ再照合できる。セルフハッシュは出典認証ではない。ブラウザーで既存ファイル名の選択を統制できないため、名前衝突対照は別添Pythonの専用ディレクトリー・ハードリンク可能FSだけ。保存の完全性と物理永続性は別。

## 正式CI前の順序
ローカル実装→ローカル試験→固定版→別担当へ引継ぎ→全バイト照合→独立再試験。提出、CIの起動条件、正式CI、証拠の長期保全、正式受入は別ゲート。SRLの既存設定は研究専用のワークフローなし。Memoの無条件PRトリガーは変更・迂回せず、保存容量/期限/予算に証拠がないのでDraft未提出。mainへの直接変更なし、マージ・配布先の外部公開なし。

## 一次技術資料
- [W3C IndexedDB](https://www.w3.org/TR/IndexedDB/) ：オリジン、版、トランザクション。APIのcommit完了を物理SSDの計測に読み替えない。
- [SQLite WAL](https://www.sqlite.org/wal.html)・[ファイル形式](https://www.sqlite.org/fileformat.html)：読取りスナップショットとチェックポイント、WALフレームの境界。
- [Python sameopenfile](https://docs.python.org/3.12/library/os.path.html#os.path.sameopenfile)：ファイル記述子が指す実体の同一性。別実体は別媒体の証明ではない。
