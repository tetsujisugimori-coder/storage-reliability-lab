"""Check public Memo pull requests and pin their tree/parent identities."""
from datetime import datetime, timezone
import json
from pathlib import Path
import subprocess
import sys


repo = "tetsujisugimori-coder/memo"
expected = {
    491: ("bc9bda19fdcb74c0ab17ecf11f1e1f0c43c02e67", "231f24456cdfcb8d87c6e0f456ec94dcaa196666",
          "80ac372cbdf94614fe192b6c5eccfa8fb8520e23"),
    493: ("238edf8fbab0ea3d59dc89ed38eb3f72cce11115", "d9cdbf4285697f4083b69ba73b9d346089a3b4ad",
          "bc9bda19fdcb74c0ab17ecf11f1e1f0c43c02e67"),
    494: ("89bfd039701fe80eb6af1f3f2b5e80aa01fef66e", "b1730e7b44726f1b12444ddb217519f35fbf573b",
          "bc9bda19fdcb74c0ab17ecf11f1e1f0c43c02e67"),
}


def execute(*arguments):
    return json.loads(subprocess.check_output(["gh", *arguments]))


readback = []
started = datetime.now(timezone.utc).isoformat()
for number, (head, tree, parent) in expected.items():
    pull = execute("pr", "view", str(number), "-R", repo, "--json",
                   "number,state,isDraft,headRefOid,headRefName,baseRefName,url")
    commit = execute("api", f"repos/{repo}/git/commits/{head}")
    assert pull["headRefOid"] == commit["sha"] == head
    assert commit["tree"]["sha"] == tree and [mark["sha"] for mark in commit["parents"]] == [parent]
    readback.append({**pull, "tree": tree, "parents": [parent]})
with Path(sys.argv[1]).open("x", encoding="utf-8") as output:
    json.dump({"specification": "SRL31-KI-PUBLIC-READBACK/1", "started": started,
               "finished": datetime.now(timezone.utc).isoformat(), "pulls": readback}, output, indent=2)
    output.write("\n")
