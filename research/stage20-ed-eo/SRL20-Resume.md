# 再開
- Windowsでは START-REVIEW.cmd で教材を開くだけ。Python・サーバー起動不要。
- 隔離Linux（Python 3.12+、Node 24）で `python3 -B test_store.py`、`node async-test.mjs`、`node async-unicode.mjs`。Pythonは新規一時領域だけ使用。既存原稿・既存バックアップ・クラウド同期・ネットワーク共有に向けない。
- 追加のブラウザー対照はPlaywrightとChromiumを用意し、`CSR_CHROMIUM=<明示した実行ファイル> node browser-proof.cjs`。合成ローカル HTTP の2オリジン／閉じた新規プロファイルだけ。OS実機・現用Edge・IDBの既存原稿には接続しない。
- 外側SHA256SUMSを検証。別作業域で `git clone srl20-restart.bundle srl20-restored` と `git -C srl20-restored fsck --strict`。本人用bundleは公表Gitと別履歴。旧Gitブランチには混ぜない。
- 旧原票の再取得は既存受領票と認定範囲で行う。公開資料には非共有領域の参照を含めない。
