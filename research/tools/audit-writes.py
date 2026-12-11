#!/usr/bin/env python3
"""Lexical write-site candidates, suitable for comparing two fixed checkouts."""
import argparse
import csv
import re
import sys
from pathlib import Path

RULES = {
    "idb-transaction": r"\.transaction\(",
    "idb-write-candidate": r"\.(?:put|add|delete|clear|createObjectStore|deleteObjectStore)\(",
    "browser-kv": r"(?:localStorage|sessionStorage)\.(?:setItem|removeItem|clear)\(",
    "external-fs": r"\.(?:createWritable|createSyncAccessHandle|removeEntry|truncate)\(|\b(?:writeFile|rename|appendFile|unlink)\(",
    "cache": r"\b(?:caches|cache)\.(?:open|put|delete|addAll)\(",
    "lifecycle": r"\.on(?:complete|abort|blocked|versionchange)\s*=",
    "lock": r"(?:navigator\.locks|\.requestPermission\(|\.queryPermission\()",
}
PATTERNS = {key: re.compile(value) for key, value in RULES.items()}
OMIT = {"node_modules", ".git", "vendor", "design", "experiments", "research", "docs"}
TEST = re.compile(r"(?:^|[.-])(?:test|e2e|fixture|check)(?:[.-]|$)")
FUNCTION = re.compile(r"\bfunction\s+(\w+)\s*\(")


def scan(root):
    for path in sorted(root.rglob("*")):
        rel = path.relative_to(root)
        if any(part in OMIT for part in rel.parts) or not path.is_file():
            continue
        if path.suffix not in {".js", ".cjs", ".mjs", ".ts", ".html"} or TEST.search(path.name):
            continue
        if path.name.endswith(".min.js") or path.stat().st_size > 2_000_000:
            continue
        owner = ""
        for number, line in enumerate(path.read_text(errors="replace").splitlines(), 1):
            if line.lstrip().startswith(("//", "*")):
                continue
            match = FUNCTION.search(line)
            if match:
                owner = match[1]
            found = [label for label, pattern in PATTERNS.items() if pattern.search(line)]
            if found:
                yield rel.as_posix(), number, owner, "|".join(found)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("checkout", type=Path)
    args = parser.parse_args()
    writer = csv.writer(sys.stdout, lineterminator="\n")
    writer.writerow(("path", "line", "most_recent_named_function_hint", "matched_rules"))
    writer.writerows(scan(args.checkout))
