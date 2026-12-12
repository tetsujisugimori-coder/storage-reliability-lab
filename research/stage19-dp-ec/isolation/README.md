# Linux合成隔離・退避・復元キット

必要なものはLinuxの非rootユーザー、Bash、Git、Node.js、Python 3、Playwright、Chromium。Windows版や現用原稿を使わず、合成フォルダーとChromiumの新規プロファイルに限定して実行する。GitHubの固定状態を用意する。

- Storage Reliability Labは第18次 HEAD `65442980945491d4a7010e23a508718b751566d3` の独立したチェックアウト。
- Memo-Nexus旧版はPR #472 HEAD `2b53f2a64eacae9cd2a011822dd26da9e1f75a59` の独立したチェックアウト。
- Memo-Nexus製品は第18次 HEAD `bb4cf1aedef272f6cb02d3f152ffb2fe396fb75d` の独立したチェックアウト。

```bash
export SRL19_CHROMIUM_EXECUTABLE=/absolute/path/to/chromium
export SRL19_REAL_PLAYWRIGHT=/absolute/path/to/node_modules/playwright
./run-linux-isolation.sh /path/to/srl-fixed /path/to/memo-pr472 /path/to/memo-bb4cf1a /path/to/new-result-dir
```

出力先は未作成のディレクトリを指定する。結果は5つの合成対照原票に分かれる。実行ファイルの開発元由来を確認済みのChromiumを指す。既存プロファイルを読み込む引数、Sandboxを無効にするフラグ、現用データへの接続は不要。試験の実測・限界は同梱の報告書を参照する。
