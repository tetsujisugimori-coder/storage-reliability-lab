# EAM移管の事前照合

既存の保存票、直接取得票、隔離復元票から、同一試行・同一保存版・担当主体の対応を確認する。中央の履歴と要求照会を別々に取得できる場合は、5段階の順序、先行要求ID、世代、役割、コピーの対応を照合する。

```text
python -B preflight.py <input.json>
python -B -m unittest discover -s <this-directory> -v
```

入力JSONは、担当者が承認済みの読取り経路で取得した以下の記録を束ねる。識別子・資格の根拠は管理領域に保存し、資格情報は入力しない。

| キー | 入力 |
| --- | --- |
| `plan` | 試行、Registry、移管、証拠、バイト数、SHA-256、N3配信版、Driveオブジェクト・版・フォルダー、元の作成要求、来歴と両側のコピー・所在。フィールドは `preflight.py` の `IDENTITY`、`DRIVE`、`LEDGER_BINDING` と `revision`、`drive_folder`、`create_request` |
| `central` | 中央の当該試行・Registry・証拠・長さ・SHA-256・配信版に対する直接照会。`expires_unix`、`hold`、`qualified` を含む |
| `copy`、`receive`、`restore` | 各票が示す試行・長さ・SHA-256・Driveオブジェクト・版と実際の担当 `subject`。`copy` は `drive_folder`、`create_request` も含む。同じ担当が兼務した場合は同じ主体IDを使う |
| `stages` | 段階名から、事前に固定した正規台帳の `request`、`subject` への対応。Drive側の作成要求とは別の要求IDを使う |
| `receipts` | 監査役が直接取得した正規履歴の先頭からの順序付き配列 |
| `lookups` | 元と同じ要求内容で個別照会した応答。キーは送った要求ID。応答には中央の `status`、`state`、`generation` を使う |

出力は識別子を含まない。`admission_blockers` は入力票の照合結果、`ledger_readback` は履歴と要求応答の照合結果を示す。照会未実施や結果不明は `UNKNOWN`。終了値は照合完了が `0`、台帳応答の不整合が `1`、停止条件・未確認が `2`。

この処理は読取り専用の照合。各入力の発行権限、取得経路、採取時刻は呼出側で確認する。正式な移管要求の発行・確定、中央の権限判定、Drive操作、終了後の再起動確認は中央と保存先の既存承認・実行経路に従う。台帳で配信版や保存版を結び付ける拡張は中央側の実装が必要。

第48次の合成候補は [中央・SRL間の移管契約案](TRANSFER-CONTRACT.md) を参照。従来の事前照合では先行要求の照会が不明なら、その後の照合結果も不明にする。契約案の照合では配信版・保存版・資格参照・先行票を含む完全な応答を比較する。
