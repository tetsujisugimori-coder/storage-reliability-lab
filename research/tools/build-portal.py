#!/usr/bin/env python3
import argparse
import json
from pathlib import Path

root = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument("--output", type=Path, default=root / "index.html")
args = parser.parse_args()
portal = root / "portal"
data = {
    "version": "SRL-20261211-R1",
    "contract": json.loads((root / "data/save-contract.json").read_text()),
    "topics": json.loads((root / "data/topics.json").read_text()),
    "links": [
        ["研究・実験・原証拠台帳", "docs/research.md"],
        ["固定版・監査・障害履歴", "docs/memo-audit.md"],
        ["故障試験原票（配布版）", "evidence/"],
        ["Memo-Nexusの正式CI", "https://github.com/tetsujisugimori-coder/memo/actions/runs/48740860849"],
        ["Memo-Nexusの固定版独立審査", "https://github.com/tetsujisugimori-coder/memo/pull/479#pullrequestreview-6295073780"],
    ],
}
scripts = ["const SRL_PORTAL = " + json.dumps(data, ensure_ascii=False).replace("<", "\\u003c") + ";"]
scripts += [(root / path).read_text() for path in ("lib/storage.js", "lib/indexeddb.js", "lib/scenarios.js", "portal/ui.js")]
html = (portal / "template.html").read_text().replace("/* STYLES */", (portal / "style.css").read_text())
args.output.write_text(html.replace("/* SCRIPT */", "\n".join(scripts)), encoding="utf-8")
