# 物理保存と同期：証明境界
4本柱は製品保護、共通保存技術、物理保存技術、操作型の保存実験室。完全性、整合性、原子性、永続性、最新性、復旧可能性は独立の検収軸とする。表示上の「保存済み」だけではどの保証も自動的には成立しない。

- [SQLite WAL](https://sqlite.org/wal.html)：確定済みの変更もチェックポイント前にはWAL側に存在しうる。動作中のDB本体だけを同期・コピーしない。バックアップAPIを使い、別世代に全バイト検証後に発行する。同期到着順・mtimeを最新性としない。
- [Linux fsync(2)](https://man7.org/linux/man-pages/man2/fsync.2.html)：ファイルとディレクトリーの永続化要求は別。プロセス退出からの復元と物理電源断を分離。実験はtmpfsで行っており、実SSDの電源断を再現していない。
- [ext4 journal](https://docs.kernel.org/filesystems/ext4/journal.html) と [WindowsのI/Oバッファ](https://learn.microsoft.com/en-us/windows/win32/fileio/flushing-system-buffered-i-o-data-to-disk)：ファイルシステムのジャーナル、OSキャッシュ、デバイス内部保存は別。NTFSとext4が同じタイミングで保証するとは扱わない。
- HDDは磁気記録、SSDは半導体のNAND等。SLC/MLC/TLC/QLCは典型的にセル当たり1/2/3/4ビット。FTLの論理物理変換、寿命平準化、GC、TRIM、ECC、コントローラのキャッシュと電源断保護は概念図であって、試験で当該機器への実装や設定を確認したものではない。
- OneDriveは未実測。比較対象はDB直接同期、確定スナップショット、世代別スナップショット、追記履歴、独立台帳併用。受信側の世代の飛越し、部分転送、枝分かれは昇格させず候補として保持する。同期経路の成功と整合性・最新性は別。
- Windows「ギャラリア」、新Linux機、iPhone、外付けSSD、GitHub Actions は別環境。OS導入・媒体/権限を推測せず、接続が確認できない場合は機器別試験票を使用。ユーザー媒体破壊・強制再起動なし。

## 技術仕様・製品技術資料
- [W3C IndexedDB 3](https://www.w3.org/TR/IndexedDB/)：strictは記憶媒体の確認を考慮するヒントで、completeだけで物理保持を検査したことにはならない。
- [Microsoft NTFS](https://learn.microsoft.com/en-us/windows-server/storage/file-server/ntfs-overview) のファイルシステム復旧とアプリの確定は別。
- [Seagate HDDの原理](https://www.seagate.com/innovation/hard-drives-and-ssds/)、[Micron NAND方式](https://www.micron.com/products/storage/nand-flash/choosing-the-right-nand)、[Kingston オーバープロビジョニング](https://www.kingston.com/unitedkingdom/en/blog/pc-performance/overprovisioning)、[Micron 電源断保護比較](https://www.micron.com/content/dam/micron/global/public/products/technical-marketing-brief/client-vs-enterprise-performance-use-cases-tech-brief.pdf#page=5)、[NVMe公式仕様](https://nvmexpress.org/specifications/)：機構の参考仕様。TRIM・deallocateは未使用範囲の通知で、消去やバックアップの証明ではない。対象SSDのPLP・不揮発化能力は型番の仕様と実験を照合するまでUNKNOWN。
