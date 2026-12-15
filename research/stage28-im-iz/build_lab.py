"""Build Stage 28 pages from the fixed Stage 27 HTML and the new lesson."""

from pathlib import Path
import re
import sys


HERE = Path(__file__).resolve().parent
CSS = """
.data-flow{list-style:none;margin:.8rem 0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,12rem),1fr));gap:.55rem}
.data-flow li{display:grid;gap:.25rem;padding:.65rem;background:#eaf1e9;border:1px solid var(--border);border-radius:.25rem}
.data-flow span{color:#37544f}.data-flow + .notice{margin-bottom:1rem}
#assurance dd{margin:0 0 .4rem}#assurance dt{font-weight:700}
"""


def build(previous, output):
    control = (HERE / "assurance.html").read_text(encoding="utf-8")
    extension = (HERE / "assurance-ui.js").read_text(encoding="utf-8")
    if "</script" in extension.lower():
        raise ValueError("Invalid inline script delimiter")
    static_control = re.sub(r"<!-- ASSURANCE_ACTIVE -->.*?<!-- ASSURANCE_END -->", "", control, flags=re.DOTALL)
    output.mkdir(parents=True, exist_ok=True)

    def page(source, new_section):
        original = (previous / source).read_text(encoding="utf-8")
        assert original.count('<section id="recovery">') == 1
        return (original.replace("Storage Reliability Lab 27", "Storage Reliability Lab 28")
                .replace("第27次 HY〜IL", "第28次 IM〜IZ").replace("第27次報告書", "第28次報告書")
                .replace('<a href="#recovery">', '<a href="#assurance">6層の保存保証</a><a href="#recovery">')
                .replace('<section id="recovery">', new_section + '\n<section id="recovery">')
                .replace("</style>", CSS + "</style>", 1))

    active = page("Storage-Lab-27.html", control)
    assert active.count("</script>") == 1
    (output / "Storage-Lab-28.html").write_text(active.replace("</script>", "\n" + extension + "\n</script>"),
                                                encoding="utf-8", newline="\n")
    static = page("SRL27-Owner-Static.html", static_control)
    assert "<script" not in static and "<button" not in static
    (output / "SRL28-Owner-Static.html").write_text(static, encoding="utf-8", newline="\n")


if __name__ == "__main__":
    build(Path(sys.argv[1]), Path(sys.argv[2]))
