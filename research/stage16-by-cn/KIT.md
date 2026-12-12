# 提出物と合成キットの使い方

仕様 SRL16-KIT/1。試験用の新規ディレクトリへZIPを展開する。個人用Edgeへのサインインや既存ショートカットの変更をせず、合成素材を使用する。

## 製品確認キット

- `Memo-MR11-Windows-16-candidate.zip` が最終固定候補。SHA-256を照合し、Windowsにインストール済みのEdgeとPython 3.11以上を使用する。
- 閲覧・編集の合成試験は `START-MEMO-PROTECTED.cmd`。専用Edgeアプリウィンドウで、保護試験と版の表示を確認する。専用ウィンドウを通常終了するとランチャーも終了する。
- **移行先の新規プロファイルは通常編集の初回起動より先に** `START-MEMO-PROTECTED.cmd --migration` を使用する。通常編集が初期DBを作った領域では移行を停止する。別の新規展開先を使用し、既存の専用プロファイルを消去しない。
- 救済は `START-MEMO-PROTECTED.cmd --rescue`。合成候補と対象DBを選び、確認可能な本文・タイトル・添付・削除履歴とrevisionを別出力へ保存する。第14次 R4本体は未取得。
- 設定から同版のオフライン資源を準備後、`--offline-restart`。ブラウザーを起動せず配信だけ行う入口は `--serve-only`。いずれも固定ポート競合時は停止する。
- 製品に同梱した `PROTECTED-TRIAL.md` に配布物、専用プロファイル、起動・終了、保留時の操作を記載。今の確認範囲は固定パッケージ一版、外部フォルダーI/Oは停止中。

## 自動の研究キット

1. `SRL16-Windows-Test-Kit.zip` を新規展開。Git、Node.js 24、Python 3.12以上、Playwright 1.62.1 のモジュール、Edgeまたは対応Chromiumを用意する。検証用モジュールの場所は `MR11_PLAYWRIGHT_MODULE` に指定できる。
2. `python phase16-kit/prepare-sources.py` で公開PR #472・#473・#477 のHEAD/treeを照合し、Git bundleの固定候補を専用クローンに展開する。通常のデータ保存領域へ接続しない。
3. `phase16-kit\START-RESEARCH-WINDOWS.cmd gui`、`activation`、`legacy`、`filesystem`、`lab`、`freshness` を試験ごとに実行する。`native-folder` は専用Edgeの通常ピッカーを操作する実験。生成された合成フォルダー以外を選ばない。固定ポートを使うコマンドを同時実行しない。
4. 研究用の容量対照 `node phase16-kit/windows-e2e.cjs --protected --idb-quota` は最大1 MiBの専用IndexedDBプローブ。実Edgeでは制限値の反映を観測したが、拒否は発生しなかった。既知の失敗対照として扱い、通常GUI試験とは別に実行する。
5. 移行の切替トランザクション中止は `node mr16-switch-tests/activation.cjs --abort-cutover`。合成条件の故障注入でありOS全体の停止は不要。
6. `node phase16-kit/windows-e2e.cjs --protected --attachment-fault` は合成添付の2件目に論理エラーを注入し、部分残留なしと再試行を検査する。

## 提出物の対応

| 項目 | 参照先 |
| --- | --- |
| Windows製品候補・CMD | 製品確認ZIPと `START-MEMO-PROTECTED.cmd` |
| 移行・照合・救済 | 製品の移行入口、試験DB反映画面、救済入口。合成ランナー `mr16-switch-tests` |
| 操作可能な単体HTML | [Storage-Lab-16.html](Storage-Lab-16.html) |
| Windows、Linux、iPhone試験票 | [DEVICE-TEST.md](DEVICE-TEST.md) |
| 独立審査・原票・固定版 | 原ログZIP、CM審査報告、[RUN-REGISTER.md](RUN-REGISTER.md) |
| Git bundle、SHA-256 | 固定版配布時のbundleと `SHA256SUMS.txt` |
| 所有者の受入票 | [OWNER-APPROVAL.md](OWNER-APPROVAL.md) |
| 証拠保全・EAM・第15次原票修復 | [PREVIOUS-EVIDENCE.md](PREVIOUS-EVIDENCE.md)、原票修復ZIP、Custody Readback ZIP |
