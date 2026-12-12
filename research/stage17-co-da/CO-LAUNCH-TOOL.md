# CO 起動成果物の読取り専用確認

`inspect-launch-artifact.py` は、所有者が指定・承認した Windows のローカルファイル一件を読み取り、SHA-256、種別、オリジンとブラウザー・プロファイル指定の参照候補を返す。対象は `.lnk`、`.url`、`.cmd`、`.ps1`。リンクを解決・実行するシェルAPIを呼ばず、スクリプトの静的バイトを読む。出力には配布元オリジンだけを残し、URLのパス・クエリー・利用者情報やファイルの絶対パス・引数実値を出力しない。

## 使い方

1. 所有者がショートカットか起動スクリプト一件の絶対パスを指定し、静的読取り、目的、期限、本人向け出力を個別に承認する。
2. 下記の形式を本人専用の承認票に記録する。既に受領済みのSHA-256で対象版も拘束する場合は `expectedSha256` 欄を加える。例の時刻・パス・承認IDは合成例。
3. Windows の Python 3.13 以降で、承認票の絶対パスを渡す。

```json
{
  "format": "SRL17-CO-LAUNCH-INVENTORY/1",
  "operation": "read-static-launch-metadata",
  "approvalId": "SRL17-CO-EXAMPLE",
  "artifactPath": "C:\\Synthetic\\Memo-Nexus.url",
  "issuedAt": "2026-12-13T00:00:00+09:00",
  "expiresAt": "2026-12-13T00:15:00+09:00"
}
```

```powershell
python .\inspect-launch-artifact.py --approval "C:\Approved\owner-approval.json"
```

Windows ファイルハンドルを読取り共有で開き、比較中の書込み・削除を拒否する。固定ローカルボリューム、正規の絶対パス、終端ファイルの解決結果、通常ファイル、単一リンク、上限サイズ、操作・承認時刻・任意の指紋を照合する。ファイルを変更しない。単一のJSONが真正な所有者の意思を認証する仕組みではないため、本人の個別承認を受領してから承認票を用意する。

`OBSERVED_STATIC_FILE` は、そのファイルに含まれる静的候補の確認まで。実行中の版、プロファイル、DBを `UNKNOWN` と返す。環境変数や動的URL選択、.lnk の可変解決先、ユーザー選択、ブラウザーの既存状態は別の適用範囲。`HOLD` は読取り条件または承認との不一致を示すため、元ファイルを変えずに対象を再確認する。ツールは外部接続・現用アプリ起動・データ退避を行わない。

開発・審査用の合成試験は `python .\test-inspect-launch-artifact.py` で再実行できる。試験は合成のWindowsショートカットを一時作業領域に作るため、書込み可能な研究キット展開先で実行する。
