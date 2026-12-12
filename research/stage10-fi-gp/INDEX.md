# 入口
- `Storage-Lab-10.html`：保存状態のタイムラインと経路比較（模型のみ）。再生・停止・段階送り。
- `Memo-Recovery-10.html`：合成見本または事前に隔離されたMarkdownコピーのみ。ブラウザーで出力するだけで、本番保存への接続なし。退避後に同じパッケージを読み直す。
- `offline_verify.py` と `CUSTODY-DEVICE.md`：既存ZIPの原物確認・新規保存のみ。物理独立性の判定には人による環境証拠が別に必要。
- `preflight.py ci-example.json`：非実行型のCI前点検。通過でも個別の起動承認ではない。
- `MEMO-ROUTES.md`：現行・候補台帳。本体の変更はない。
