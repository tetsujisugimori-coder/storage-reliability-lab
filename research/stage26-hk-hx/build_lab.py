"""Build the self-contained active and script-free Stage 26 pages."""

import re
import sys
from pathlib import Path


HERE = Path(__file__).resolve().parent


def build(previous, output):
    template = (HERE / "lab-template.html").read_text(encoding="utf-8")
    sources = [previous, HERE / "ssi-attempts.mjs", HERE / "lab-ui.js"]
    contents = [re.sub(r"^export ", "", path.read_text(encoding="utf-8"), flags=re.MULTILINE) for path in sources]
    script = "\n".join(contents)
    if "</script" in script.lower():
        raise ValueError("Inline script delimiter in input")
    output.mkdir(parents=True, exist_ok=True)
    (output / "Storage-Lab-26.html").write_text(
        template.replace("<!-- RUN_SCRIPT -->", f"<script>\n{script}\n</script>"), encoding="utf-8", newline="\n")
    static = re.sub(r'<div class="interactive" hidden>.*?</div>(?=\n<div class="static"|\n<div class="scroll")', "", template, flags=re.DOTALL)
    (output / "SRL26-Owner-Static.html").write_text(static.replace("<!-- RUN_SCRIPT -->", ""),
                                                    encoding="utf-8", newline="\n")


if __name__ == "__main__":
    build(Path(sys.argv[1]), Path(sys.argv[2]))
