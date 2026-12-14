from pathlib import Path
import sys


SOURCE = Path(__file__).resolve().parent


def read(name):
    return (SOURCE / name).read_text(encoding="utf-8")


def build(output):
    output.mkdir(parents=True, exist_ok=True)
    template = read("lab.html").replace("<!-- LAB_STYLE -->", f"<style>\n{read('lab.css')}</style>")
    scripts = ("ssi.js", "adapters.js", "cutover.js", "lab.js")
    js = "\n".join(read(script) for script in scripts)
    (output / "Storage-Lab-24.html").write_text(
        template.replace("<!-- LAB_SCRIPT -->", f"<script>\n{js}</script>"), encoding="utf-8")
    (output / "Storage-Lab-24-static.html").write_text(
        template.replace("<!-- LAB_SCRIPT -->", ""), encoding="utf-8")


if __name__ == "__main__":
    build(Path(sys.argv[1]))
