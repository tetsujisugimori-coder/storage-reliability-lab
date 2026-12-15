"""Compose the active and JavaScript-free Stage 27 laboratory."""

import re
from pathlib import Path
import sys


HERE = Path(__file__).resolve().parent


def read(path):
    return path.read_text(encoding="utf-8")


def build(previous25, previous26, output):
    page = (read(previous26 / "lab-template.html").replace("Lab 26", "Lab 27").replace("第26次 HK〜HX", "第27次 HY〜IL")
            .replace("第26次報告書", "第27次報告書"))
    page = page.replace('<a href="#recovery">復旧条件</a>', '<a href="#aba">ABA・復旧対照</a><a href="#recovery">復旧条件</a>')
    page = page.replace('<section id="recovery">', read(HERE / "controls.html") + '\n<section id="recovery">')
    page = page.replace('<button id="retry">', '<button id="ssi-step">編集→保存を1段進める</button><button id="retry">')
    sources = (previous25, previous26 / "ssi-attempts.mjs", previous26 / "lab-ui.js",
               HERE / "freshness.mjs", HERE / "recovery.mjs", HERE / "lab27-ui.js")
    script = "\n".join(re.sub(r"^export ", "", read(p), flags=re.MULTILINE) for p in sources)
    script = script.replace("waiting: '編集内容確定'", "waiting: '保存要求済み'")
    if "</script" in script.lower():
        raise ValueError("Inline script delimiter in input")
    output.mkdir(parents=True, exist_ok=True)
    (output / "Storage-Lab-27.html").write_text(page.replace("<!-- RUN_SCRIPT -->", f"<script>\n{script}\n</script>"),
                                               encoding="utf-8", newline="\n")
    static = re.sub(r"<!-- SRL27-ACTIVE -->.*?<!-- SRL27-END -->", "", page, flags=re.DOTALL)
    static = re.sub(r'<div class="interactive" hidden>.*?</div>(?=\n<div class="static"|\n<div class="scroll")', "", static, flags=re.DOTALL)
    (output / "SRL27-Owner-Static.html").write_text(static.replace("<!-- RUN_SCRIPT -->", ""), encoding="utf-8", newline="\n")


if __name__ == "__main__":
    build(*(Path(arg) for arg in sys.argv[1:]))
