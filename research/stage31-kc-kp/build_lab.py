"""Generate the public SSI demonstration and script-free owner edition."""

from html import escape
from pathlib import Path


BASE = """<!doctype html>
<html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Storage Reliability Lab 第31次</title><style>
:root{background:#142237;color:#f1f6fc;font:1rem/1.65 "Yu Gothic",system-ui,sans-serif}
*{box-sizing:border-box}body{margin:0}main{max-width:62rem;margin:auto;padding:clamp(1rem,4vw,3rem)}h1,h2{line-height:1.25}h1{font-size:clamp(2rem,4.8vw,3.1rem);margin:.25rem 0}
.aside{color:#a7d9d2;font-weight:bold}.hold{color:#ffdaa1;font-weight:bold}section{background:#1d3048;border:1px solid #55738f;border-radius:14px;padding:clamp(1rem,3vw,1.5rem);margin:1rem 0}
dl{display:grid;gap:.65rem;grid-template-columns:repeat(auto-fit,minmax(min(100%,12rem),1fr))}dl>div{padding:.7rem;background:#15263a;border:1px solid #55738f;border-radius:8px}dt{color:#b8d3e5}dd{margin:0;font-weight:bold}
.controls{display:flex;flex-wrap:wrap;gap:.5rem}button{font:inherit;background:#2a506a;color:#fff;border:1px solid #8eaaba;border-radius:5px;padding:.35rem .6rem}button:focus-visible{outline:3px solid #ffdaa1;outline-offset:2px}
</style></head><body><main><header><p class="aside">Storage Reliability Lab · 第31次 KC〜KP</p><h1>原稿の保全と復元を検証</h1>
<p class="hold">Windows限定受入A・現用切替・日常利用再開 HOLD</p></header>
<section><h2>保全形式と用途</h2><ul>
<li><strong>標準バックアップ</strong>　保存済み本文と添付を先に退避。完全削除履歴や未保存本文などは別に確認。</li>
<li><strong>完全バックアップ</strong>　固定製品で取得条件を確認。確定記録との照合後に全件隔離復元。</li>
<li><strong>移行受付</strong>　承認済みの新環境に限定し、受付番号と入手した資料を対応付ける。</li>
<li><strong>選択救済</strong>　旧資料の原稿や添付を別IDで回収し、正本への上書きを避ける。</li>
</ul></section>
<!--LAB--></main><!--SCRIPT--></body></html>"""

STATES = [
    ("save", "保存完了", "未確認"), ("readback", "読戻し確認", "未確認"),
    ("physical", "独立保全", "未確認"), ("freshness", "最新性", "UNKNOWN"),
    ("recovery", "復元可能性", "未試験"),
]
ACTIONS = [
    ("started", "取得を開始"), ("verify", "検証を開始"), ("saved", "読戻し一致"),
    ("missing", "不足を検出"), ("conflict", "世代が競合"), ("failed", "検証が失敗"),
    ("approval", "隔離復元を準備"), ("media", "合成の別媒体読戻し"),
]
SCRIPT = """
(() => {
  const status = document.querySelector('#activity');
  const show = (key,text) => { document.querySelector('#state-'+key).textContent = text; };
  let read = false;
  const actions = {
    started() { status.textContent='取得中'; show('save','取得中'); },
    verify() { status.textContent='検証中'; show('readback','検証中'); },
    saved() { status.textContent='読戻し一致'; show('save','退避完了'); show('readback','一致'); read = true; },
    missing() { status.textContent='不足・削除履歴なし'; show('recovery','不足のため保留'); },
    conflict() { status.textContent='競合・後着編集'; show('freshness','競合・HOLD'); },
    failed() { status.textContent='失敗・読戻し不一致'; show('readback','失敗'); show('recovery','保留'); read=false; },
    approval() { status.textContent='承認待ち・実行前'; show('recovery','承認待ち'); },
    media() {
      if (!read) { status.textContent='不足・読戻しの確認が先'; return; }
      status.textContent='合成の別媒体で読戻し一致'; show('physical','合成で一致');
    },
  };
  document.querySelector('.controls').addEventListener('click',event => {
    const key=event.target.closest('button')?.dataset.case;
    if (key && Object.hasOwn(actions,key)) actions[key]();
  });
})();
"""
STATIC = """<section><h2>保存状態の判定</h2><p>保存完了、読戻し確認、独立保全、最新性、復元可能性を個別に確認する。取得中、検証中、競合、不足、失敗、承認待ちの状態を画面に残す。</p><p>初回ローカル退避を確認済み。固定製品での全件隔離復元と独立媒体への保全は承認・適格性・全件照合が必要。</p></section>"""


def main():
    root = Path(__file__).resolve().parent
    buttons = "".join(f'<button type="button" data-case="{key}">{escape(label)}</button>' for key, label in ACTIONS)
    states = "".join(f'<div><dt>{escape(label)}</dt><dd id="state-{key}">{escape(text)}</dd></div>' for key,label,text in STATES)
    panel = f'<section><p class="aside">合成展示</p><h2>保全状態を確認</h2><div class="controls">{buttons}</div><dl>{states}</dl><p id="activity" aria-live="polite">試す操作を選んでください。</p></section>'
    for name, lab, script in (("Storage-Lab-31.html", panel, f"<script>{SCRIPT}</script>"),
                              ("SRL31-Owner-Static.html", STATIC, "")):
        (root / name).write_bytes(BASE.replace("<!--LAB-->", lab).replace("<!--SCRIPT-->", script).encode("utf-8"))


if __name__ == "__main__":
    main()
