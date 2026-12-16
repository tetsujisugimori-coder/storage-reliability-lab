"""Build the synthetic owner review and the static companion."""

from pathlib import Path

SHELL = """<!doctype html><html lang="ja"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Storage Reliability Lab 第30次</title><style>
:root{color-scheme:dark;--ink:#eaf3fc;--muted:#b4c8dc;--line:#456782;--tone:#97d7cb}
*{box-sizing:border-box}body{margin:0;background:#102032;color:var(--ink);font:1rem/1.6 "Yu Gothic",system-ui,sans-serif}
main{max-width:69rem;margin:auto;padding:clamp(1rem,4vw,3rem)}h1,h2{line-height:1.28}h1{font-size:clamp(1.8rem,4vw,3rem);margin:.2rem 0}
h2{margin-top:0}.mark{color:var(--tone);font-weight:bold}.hold{color:#ffd58e;font-weight:bold}
section{background:#172d45;border:1px solid var(--line);border-radius:14px;padding:clamp(1rem,3vw,1.5rem);margin:1rem 0}
.routes,dl{display:grid;gap:.7rem;grid-template-columns:repeat(auto-fit,minmax(min(100%,12rem),1fr))}
article,dl div{border:1px solid var(--line);border-radius:8px;background:#102237;padding:.8rem}
h3{margin:0;font-size:1rem}p{margin:.5rem 0}dt{color:var(--muted)}dd{font-weight:bold;margin:0}
.controls{display:flex;flex-wrap:wrap;gap:.5rem}button{font:inherit;padding:.4rem .7rem;border:1px solid #7da8b4;background:#234e63;border-radius:5px;color:#fff}
button:focus-visible{outline:3px solid #ffd58e;outline-offset:2px}
</style></head><body><main><header><p class="mark">Storage Reliability Lab · 第30次 JO〜KB</p>
<h1>標準ZIPの退避と完全復旧</h1><p class="hold">Windows限定受入A・現用切替・日常利用再開 HOLD</p></header>
<section><h2>製品標準の二つの取得経路</h2><div class="routes">
<article><h3>標準ZIP</h3><p>保存済み原稿と添付の初回退避。削除履歴・未保存原稿を含まない。</p></article>
<article><h3>完全バックアップ（.mnbackup）</h3><p>静止条件の確認後に取得。削除履歴、退避原稿、競合も条件付きで収録。</p></article>
<article><h3>隔離復元</h3><p>本体と確定記録を照合。別に保持した記録のSHA-256・既知の最新連番も必要。</p></article>
</div></section>
<!--LAB--></main><!--SCRIPT--></body></html>
"""
KIND = [
    ("db", "DB確定", "確認前"),
    ("readback", "独立読戻し", "確認前"),
    ("zip", "標準ZIP退避", "未取得"),
    ("full", "完全バックアップ", "未取得"),
    ("freshness", "最新性", "UNKNOWN"),
    ("custody", "物理独立保全", "確認前"),
    ("restore", "隔離復元", "保留"),
]
ACTIONS = [
    ("commit", "DB確定を確認"), ("read", "別接続で読む"), ("zip", "標準ZIPを退避"),
    ("archive", "完全形式の本体を取得"), ("compare", "独立記録と照合"), ("fail", "物理媒体を失う"),
]
SCRIPT = """
(() => {
  const current = { committed: false, archived: false };
  const write = (key, value) => { document.querySelector('#value-' + key).textContent = value; };
  const notify = text => { document.querySelector('#lab-status').textContent = text; };
  const action = {
    commit() { current.committed = true; write('db', 'トランザクション完了'); notify('DBの確定を記録しました。'); },
    read() {
      if (!current.committed) return notify('先にDB確定を記録してください。');
      write('readback', '別接続で一致');
      notify('その時点のDBと一致しました。');
    },
    zip() {
      write('zip', '退避候補として保持');
      notify('ZIPの退避候補を保持します。完全削除履歴は対象外です。');
    },
    archive() {
      current.archived = true;
      write('full', '本体の目録一致');
      notify('本体を照合しました。独立確定記録と世代はまだ確認していません。');
    },
    compare() {
      if (!current.archived) return notify('先に本体を取得してください。');
      write('restore', '入力一致・隔離復元試験待ち');
      notify('合成の独立記録と世代は一致しました。実際の復元と原稿の最新性は未確認です。');
    },
    fail() {
      write('custody', '別媒体からの再取得 未確認');
      write('restore', '保留');
      notify('この合成例では同じ媒体にあった記録も失われました。');
    },
  };
  document.querySelector('.controls').addEventListener('click', event => {
    const key = event.target.closest('button')?.dataset.action;
    if (key && Object.hasOwn(action, key)) action[key]();
  });
})();
"""
STATIC = """
<section><h2>保存状態の見分け方</h2><ol>
<li>DB確定と独立読戻しを個別に確認します。</li>
<li>標準ZIPの退避と完全形式の本体取得は、両方を取得できた場合も別に判定します。</li>
<li>原物・独立確定記録・世代・照合値を合わせ、最新性・独立保全・隔離復元を別に確認します。</li>
</ol><p>実機での取得状況と残条件は総合報告書をご覧ください。</p></section>
"""


def main():
    root = Path(__file__).resolve().parent
    buttons = "".join(f'<button type="button" data-action="{key}">{label}</button>' for key, label in ACTIONS)
    indicators = "".join(f'<div><dt>{label}</dt><dd id="value-{key}">{value}</dd></div>' for key, label, value in KIND)
    lab = f'<section><p class="mark">合成展示</p><h2>保存状態を個別に確認</h2><div class="controls">{buttons}</div><dl>{indicators}</dl><p id="lab-status" aria-live="polite">試す操作を選んでください。</p></section>'
    outputs = {
        "Storage-Lab-30.html": SHELL.replace("<!--LAB-->", lab).replace("<!--SCRIPT-->", f"<script>{SCRIPT}</script>"),
        "SRL30-Owner-Static.html": SHELL.replace("<!--LAB-->", STATIC).replace("<!--SCRIPT-->", ""),
    }
    for name, content in outputs.items():
        (root / name).write_bytes(content.encode("utf-8"))


if __name__ == "__main__":
    main()
