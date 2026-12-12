#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 4 ]]; then
  printf 'Usage: %s <fixed-srl-repo> <fixed-memo-pr472> <fixed-memo-bb4cf1a> <new-results-dir>\n' "$0" >&2
  exit 2
fi

kit_dir=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)
research=$(realpath -e -- "$1")
old=$(realpath -e -- "$2")
candidate=$(realpath -e -- "$3")
output=$(realpath -m -- "$4")
: "${SRL19_CHROMIUM_EXECUTABLE:?Set an absolute path to a Linux Chromium executable}"
export SRL19_REAL_PLAYWRIGHT="${SRL19_REAL_PLAYWRIGHT:-playwright}"
export SRL19_CHROMIUM_EXECUTABLE
node -e 'const fs = require("node:fs"); const path = require("node:path"); const exe=process.env.SRL19_CHROMIUM_EXECUTABLE; if (!path.isAbsolute(exe)) throw Error("Absolute Chromium path required"); fs.accessSync(exe, fs.constants.X_OK);'

mkdir -- "$output"
scratch=$(mktemp -d "${TMPDIR:-/tmp}/srl19-fixed-replay.XXXXXXXX")
trap 'rm -rf -- "$scratch"' EXIT
study='research/stage18-db-do'
git -C "$research" archive 65442980945491d4a7010e23a508718b751566d3 "$study" | tar -x -C "$scratch"
mkdir -- "$scratch/$study/local-only" "$scratch/$study/evidence"

MR11_PLAYWRIGHT_MODULE="$SRL19_REAL_PLAYWRIGHT"   node "$kit_dir/browser-isolation.cjs" "$research" "$old" "$candidate" "$output/browser-isolation.json"
MR11_PLAYWRIGHT_MODULE="$SRL19_REAL_PLAYWRIGHT"   node "$kit_dir/capture-stability.cjs" "$research" "$output/capture-stability.json"
MR11_PLAYWRIGHT_MODULE="$kit_dir/linux-playwright.cjs"   node "$scratch/$study/kit/readonly-capture-smoke.cjs" > "$output/readonly-fixed-replay.json"
MR11_PLAYWRIGHT_MODULE="$kit_dir/linux-playwright.cjs"   node "$scratch/$study/independent-kit/de-isolated-roundtrip.cjs" "$candidate"
roundtrip=("$scratch/$study/evidence"/de-roundtrip-*.json)
cp -- "${roundtrip[0]}" "$output/roundtrip-fixed-replay.json"
python3 "$kit_dir/os-folder-controls.py" "$output/os-folder-controls.json"
