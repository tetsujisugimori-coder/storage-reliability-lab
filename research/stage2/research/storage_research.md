# 保存保証方針と基礎研究（草案・2026-12-11）

所有者承認原則：「保存できたこと、壊れていないこと、最新であること、復旧できることを、それぞれ独立して証明する。」本書は研究草案であり、リポジトリへの正式反映や実機の受入を意味しない。各軸は独立して判定し、証拠が不足する場合は UNKNOWN / NOT_TESTED とする。

|層|保証対象・判定証拠と故障対照|限界|
|---|---|---|
|完全性|同一とみなすべきデータのバイト。信頼可能な期待値と計算ハッシュの一致、1バイト改変の検出|期待値も同時に巻き戻る場合、最新性は証明できない|
|整合性|本文・添付・参照・スキーマの関係。スキーマ検査と参照解決、参照切れ注入|業務上の意味の正しさは別途検証|
|原子性|定義された更新単位が確定前か確定後か。各段階停止後に部分状態が公開されないこと|対象範囲外の保存先は対象外|
|永続性|合意された障害範囲内で確定内容が存続。永続化要求の結果と再起動・障害後の検査|読戻しのみでは電源断後の媒体到達は証明できない|
|最新性|信頼可能な独立アンカーの確定履歴との祖先関係と内容照合、巻き戻り・分岐注入|アンカーも同時に戻れば判定不能。時刻や番号だけでは不可|
|復旧可能性|指定範囲を安全に復元できること。隔離領域への実復元と内容・参照検査、欠損注入|バックアップ作成成功だけでは不可|

各軸 PASS には範囲、正常対照、故障対照、試験条件、原記録が必要。試作上の PASS を製品・実機・長期保存の PASS に転用しない。

## OneDrive（AC）
文献調査 PARTIAL、実 OneDrive 操作 NOT_TESTED。OneDrive は変更や削除を同期するため、同期だけを独立バックアップとみなせない。クラウドだけにあるファイルは Files On-Demand で開くまでローカルに実体がない場合がある。同期表示、Web 側実ファイル、ハッシュと時刻をそれぞれ確認する。版履歴の旧版復元は可能だが、データと台帳を同じ同期系で運ぶと共通の巻き戻りを検出できる独立アンカーにはならない。

SQLite WAL は同一ホスト内の協調を前提とし、ネットワークファイルシステムでは動かない。OneDrive の同期フォルダーはネットワークファイルシステムそのものとは限らないが、稼働中の DB と WAL 等が別々に同期されるため一貫した遠隔スナップショットが保証されないという設計上の懸念がある。推奨実験は、ローカル DB から SQLite の整合するバックアップ機構で完成した不変スナップショットを作成してから同期し、別端末で独立に読戻し検証すること。複数端末同時編集、切断、競合コピー、削除伝播、旧版復元、同期途中停止、容量不足は隔離された合成データで試験する。同期済み表示だけで真正性や復元可能性を PASS としない。

## iPhone Safari（AD）
文献調査 PARTIAL、iPhone 実機 NOT_TESTED。WebKit の資料では既定の保存は best effort で削除され得る。プライベートブラウズは一時的セッションである。Storage API と永続化要求の結果は別々に記録し、成功しても無条件の永久保存と扱わない。OPFS のプライベートモード対応は資料の公開時点に依存するため実機で機能検出する。通常 Safari とホーム画面アプリは別々に、IndexedDB・localStorage・OPFS・容量推定・タブ終了・バックグラウンド・OS再起動・JSON/ZIP外部救済を確認する。実機で危険な削除を試す場合も合成データだけを用いる。代替 WebKit の結果は iOS の結果ではない。

## 保存経路（AE）
アプリのメモリ → OS ページキャッシュ → ファイルシステム → ドライバー → SSD コントローラーと内部キャッシュ → フラッシュ変換層（FTL） → NAND。FTL は論理アドレスと物理配置を対応付け、ウェアレベリングは書込みを分散し、ECC は誤りの検出・訂正を支え、TRIM は不要領域を通知する。これらの実装や電源断保護は製品ごとに異なる。ジャーナリングは主にファイルシステムの整合性回復に役立つが、アプリの全データの最新性や耐電源断を自動保証しない。

Linux fsync は保存要求であり、ディレクトリエントリの永続化には別途ディレクトリ fsync が必要な場合がある。OS、ドライバー、ハードウェアの応答が実際の媒体保存に対応しているかは別の前提。NTFS と ext4 の振る舞いは設定・実装依存であり、この文献調査では測定していない。Linux 新PC、Windows ギャラリア、外付けSSD、物理電源断は NOT_TESTED。物理電源断や寿命消費を伴う実験は別途承認まで実施しない。

## 主要一次資料
- Microsoft OneDrive 同期と削除 https://support.microsoft.com/en-us/onedrive/sync-your-computer-s-files-and-folders-with-onedrive
- Microsoft Files On-Demand https://support.microsoft.com/en-us/onedrive/save-disk-space-with-onedrive-files-on-demand-for-windows
- Microsoft 版履歴 https://support.microsoft.com/en-us/onedrive/restore-a-previous-version-of-a-file-stored-in-onedrive
- SQLite WAL https://www.sqlite.org/wal.html
- WebKit 保存方針 https://webkit.org/blog/14403/updates-to-storage-policy/
- WebKit プライベートブラウズ https://webkit.org/tracking-prevention/
- WebKit OPFS https://webkit.org/blog/12257/the-file-system-access-api-with-origin-private-file-system/
- Linux fsync https://man7.org/linux/man-pages/man2/fsync.2.html
