# Windows・Linux・OneDrive 試験キット（第4次）

## 判定と対象
Windows「ギャラリア」、新Linux機、内蔵／外付けSSD、OneDrive実同期はこのWork Cloudからアクセスを確認できておらず **NOT_TESTED**。実際のOS・ファイルシステム・媒体構成は UNKNOWN。電源断、媒体切断、寿命消耗試験、OS再起動は実施しない。既存データを移行・削除・上書きしない。

## 共通・Windows
既存の `research/stage2/windows-kit/README.md` と `START-WINDOWS.cmd` を参照。Python 3 を用い、OneDrive外の空のローカル試験場所で合成データだけを作成する。18条件はプロセスの強制終了であり、OS停止・電源断の証拠ではない。ファイルロック、同時書込み、容量不足、実SSD、再起動は別途 NOT_TESTED。所有者の利用を中断する再起動は事前承認が必要。結果のJSONはOS・NTFSの種類、ドライブ、媒体、時刻、Python／SQLite版、SQLite同期設定と併せて保存する。

## Linux設備・試験
OS導入済みと決めつけない。導入後、所有者が対象を確認した新規の空ディレクトリで `python3 research/stage2/windows-kit/storage_probe.py --output-parent <空の試験先>` を実行できる。場所が同期・実データ領域でないことを確認する。`uname -a`、`python3 --version`、`findmnt -T <試験先>`、`python3 -c 'import sqlite3; print(sqlite3.sqlite_version)'` で環境を記録する。プロセス停止後の復旧、ファイル置換とSQLite DELETE/WALを観測するが、物理的永続性は UNKNOWN。外付け媒体への復元・fsyncとfdatasyncの比較・容量不足は別途試験設計が必要。アプリ→OSページキャッシュ→ファイルシステムのジャーナル→SSDコントローラー／キャッシュ→NANDという経路では、それぞれに失敗領域があり、書込み成功応答だけでNANDへの到達を証明できない。

## 確定済みスナップショットの限定合成実験
`python3 research/stage4/platform/snapshot_probe.py`。OS一時領域に一意の新規フォルダーを作り合成SQLite WALのバックアップを生成、SHA-256、integrity_check、読戻し、途中取得を模した切詰めのハッシュ不一致を出力する。実運用の原子公開、ディレクトリfsync、OneDrive同期や容量不足、競合、再起動、世代単調性、独立保存、復元経路は保証しない。出力先は標準出力および同フォルダーの `result.json`。削除は手動で行い、既存データを対象にしない。

## 実OneDrive試験票（未実施）
所有者が承認した合成データのみを使用。世代別確定済みスナップショットを準備し、同期開始・完了時刻、2端末のバージョン、各ファイルのサイズとSHA-256を記録する。オフライン編集、遅延、同時作成、削除伝播、旧世代復帰、同期途中取得、別端末からの取得と復元は各々別項目とする。削除伝播の試験は隔離した合成領域でのみ実施し、共有データには触れない。同期完了表示を独立バックアップの成功とみなさない。実験領域の削除・同期設定変更が既存データに及ぶ場合は実施しない。
