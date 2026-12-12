# 現用起動経路と保存領域 第18次

所有者が示した起動経路は Microsoft Edge のお気に入り、URLは `https://tetsujisugimori-coder.github.io/memo/`。保存オリジン候補はスキームとホストからなる `https://tetsujisugimori-coder.github.io`。保存プロファイルと実行版の確定は承認1の実結果に従う。公開配信の照合には通常のEdgeを使わず、HTTPの静的取得とGitHub APIを利用した。

| 項目 | 観測 |
| --- | --- |
| 公開配信 | GitHub Pages最新成功buildのコミットは `4237b93735acb62e7e95934348119612c5188bce`、tree `c37ae017751e7d4300063402a91a7b3b37c30784`。通常WindowsアカウントのHTTP取得 200、配信 `index.html` のSHA-256 `d9e9d9c9556df2aca68362357bdcf5c9c666ef3591929d7c0cfa77e040800827` が同コミットのGit blobと全バイト一致。入口のスクリプト識別子は `app.js?v=0.5.0-216`。 |
| 現用版 | 実行中のキャッシュ、PWA、起動タブ、Browser profileは公開配信記録からは `UNKNOWN`。お気に入りは候補の手掛かり。同期された同じURLや複数ウィンドウを区別するには追加観測が必要。 |
| 実行主体 | ギャラリアの通常Windowsユーザーと、作業クローン所有者 CodexSandboxOffline は別主体。広域のGit設定、ACL、所有権は変更せず、必要時のGitコマンドだけに対象クローンの絶対パスを指定。 |

```mermaid
flowchart LR
  A["所有者のEdgeお気に入り"] --> B["Memo-Nexus URL /memo/"]
  B --> C["Edgeプロファイル 現用未同定"]
  P["公開配信 Pages main"] --> B
  S["旧PWA・Service Worker・Cache Storage 未確認"] -.-> B
  C --> IDB["IndexedDB 正本候補"]
  C --> W["Local / Session Storage ミラー・設定候補"]
  C -.-> O["外部フォルダー・バックアップ・同期 未確認"]
  IDB -.-> R["承認後の本人専用原稿退避"]
  R -.-> I["独立照合付き隔離復元"]
```

| 領域・主体 | 用途候補と判定に必要な情報 |
| --- | --- |
| IndexedDB、通常タブ、別タブ、ポップアウト | 正本候補。store key、版、対象世代、本文・添付指紋、削除履歴、競合、予約中保存の読戻しが必要。 |
| Local Storage、Session Storage、原稿ミラー | 設定・復元候補。公開コードの原稿ミラーキーは `memo-nexus-current-draft`。外部キーや他アプリの内容は探索しない。未保存メモリーはディスク上のコピーから確認できない。 |
| Service Worker、PWA、Cache Storage | 配信資源とキャッシュ。旧Workerのシェルが通常編集を開始する可能性がある。既存登録と起動済みのコードの特定は別操作の承認後。 |
| 外部フォルダー、バックアップ、添付実体 | 旧版・コピー・独立救済・外部依存候補。保存先と作用主体を特定し、実バイトのSHA-256と添付参照を束ねる。 |
| 同期・他端末、OS上の直接書込み | キューと未観測の後着ライター候補。境界を立証するまで全停止はHOLD。 |

同じオリジン配下のパスにIndexedDB、Local Storageを分離する境界はない。名前空間とアクセス権の設計調査に限定する。Session Storageはタブなどのブラウジングコンテキストにも依存する。Service Workerの登録スコープはキャッシュ済み旧版の起動経路と比較する。関連する他アプリの実保存データには触れない。

承認1の実装は `kit/read-edge-favorite.ps1`。合成対照で入れ子のお気に入りの完全一致だけを出力、URLの下位パス、タグ名、表示名や資格情報を出力しない。候補が一件でも現用正本プロファイルの認定には別の実観測が必要。ディスク上のBookmarksの整合にはハッシュまたは排他保証がないので変動・破損時は保留する。

確認した公開配信版の `downloadMarkdownZip()` はZIP作成前に `flushSave()` を呼び、ログへ出力ファイル名を書き出す。このボタンの通常操作を、承認1・2の読み取り専用の取得方式として使用しない。
