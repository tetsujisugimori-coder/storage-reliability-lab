"""Build the Windows exhibition and the script-free preview from shared text."""

from pathlib import Path

BASE = """<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Storage Reliability Lab 第29次</title><style>
:root{color-scheme:dark;--panel:#172738;--edge:#466275;--accent:#90d8c3}
*{box-sizing:border-box}body{margin:0;background:#0e1a27;color:#eef5fc;font:1rem/1.65 "Yu Gothic",system-ui,sans-serif}
main{max-width:64rem;margin:auto;padding:clamp(1rem,4vw,3rem)}h1,h2{line-height:1.25}
h1{font-size:clamp(1.9rem,5vw,3rem);margin:.2rem 0}h2{margin-top:0}
.evidence{font-weight:700;color:var(--accent);margin:.25rem 0}.hold{font-weight:700;color:#ffdb9a}
.panel{border:1px solid var(--edge);border-radius:14px;margin:1.4rem 0;padding:clamp(1rem,3vw,1.6rem);background:var(--panel)}
.flow,dl{display:grid;gap:.6rem;grid-template-columns:repeat(auto-fit,minmax(11rem,1fr))}
.flow div,dl div{border:1px solid var(--edge);background:#0e1a27;padding:.65rem;border-radius:8px}
.flow small,dt{display:block;color:#bfd6e4}dd{margin:0;font-weight:700}
.controls{display:flex;flex-wrap:wrap;gap:.5rem;margin-top:1rem}button{font:inherit;background:#224354;color:white;border:1px solid #72a4ab;border-radius:6px;padding:.45rem .7rem;text-align:left}
button:focus-visible{outline:3px solid #ffdb9a;outline-offset:3px}
</style></head><body><main><header><p>Storage Reliability Lab · 第29次 JA〜JN</p><h1>標準バックアップと保存の研究室</h1>
<p class="hold">Windows限定受入A・現用切替・日常利用再開 HOLD</p></header>
<section class="panel"><h2>現用原稿を退避する経路</h2>
<p class="evidence">固定候補の製品仕様</p>
<ol><li>設定の標準バックアップZIPから、保存済み原稿と添付を本人用ローカルへ書き出す。</li>
<li>ZIPの全バイトと内部目録を確認し、独立した媒体で世代を保持する。</li>
<li>別オリジンと専用プロファイルで復元可能性を検証する。削除履歴・照合票がない場合は通常復元を保留する。</li></ol>
<p>退避候補の完全性、取得した世代の最新性、別環境での復元可能性はそれぞれ評価します。</p></section>
<!--EXHIBIT-->
<section class="panel"><h2>保存状態を読む</h2><p>編集 → 保存要求 → DB確定 → 独立読戻し。保全先の独立性、最新性、復元の証拠は別に確認します。</p>
<p>正常なトランザクション完了とブラウザー再起動後の読戻しは、媒体の電源断やCloudの保存保持を確認する試験とは別です。</p></section></main>
<!--SCRIPT--></body></html>
"""
STATIC = """<section class="panel"><p class="evidence">合成対照の静的確認</p><h2>IndexedDBの故障対照</h2>
<dl><div><dt>要求成功のあとに中断</dt><dd>DBは旧世代</dd></div>
<div><dt>DB確定と別接続</dt><dd>新世代を読戻し</dd></div>
<div><dt>古い原稿ミラー</dt><dd>DBとの不一致を表示</dd></div>
<div><dt>ABAと世代下限</dt><dd>同じ本文でも世代は異なる</dd></div>
<div><dt>標準ZIP保全</dt><dd>取得候補・最新性UNKNOWN</dd></div>
<div><dt>別プロファイルで通常復元</dt><dd>削除履歴・照合票なしでHOLD</dd></div></dl></section>"""


def build(root):
    panel = (root / "lab-panel.html").read_text(encoding="utf-8")
    script = (root / "lab-panel.js").read_text(encoding="utf-8")
    active = BASE.replace("<!--EXHIBIT-->", panel).replace("<!--SCRIPT-->", f"<script>\n{script}</script>\n")
    static = BASE.replace("<!--EXHIBIT-->", STATIC).replace("<!--SCRIPT-->", "")
    for name, page in (("Storage-Lab-29.html", active), ("SRL29-Owner-Static.html", static)):
        (root / name).write_bytes(page.encode("utf-8"))


if __name__ == "__main__":
    build(Path(__file__).resolve().parent)
