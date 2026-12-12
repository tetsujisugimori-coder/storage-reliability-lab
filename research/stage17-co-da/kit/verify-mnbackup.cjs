"use strict";

const fs = require("node:fs/promises");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { createHash, randomUUID } = require("node:crypto");

async function main() {
  if (process.argv.length !== 5 || !/^[a-f0-9]{64}$/i.test(process.argv[4])) {
    throw new Error("Usage: node verify-mnbackup.cjs <verified-product-app-dir> <authorized-archive> <expected-SHA256>");
  }
  const [app, file, expected] = process.argv.slice(2);
  const root = path.resolve(app);
  const { decode, limit } = await import(pathToFileURL(path.join(root, "backup-workspace", "archive.js")));
  for (const name of ["attachment-utils.js", "backup-bundle-utils.js", "note-conflict-store.js"]) {
    require(path.join(root, name));
  }
  const handle = await fs.open(file, "r");
  let bytes;
  try {
    const before = await handle.stat({ bigint: true });
    if (!before.isFile() || before.size < 76n || before.size > BigInt(limit)) throw new Error("HOLD: file size/type.");
    bytes = await handle.readFile();
    const after = await handle.stat({ bigint: true });
    if (after.size !== before.size || after.mtimeNs !== before.mtimeNs || BigInt(bytes.length) !== before.size) {
      throw new Error("HOLD: archive changed while reading.");
    }
  } finally {
    await handle.close();
  }
  const digest = createHash("sha256").update(bytes).digest("hex");
  if (digest !== expected.toLowerCase()) throw new Error("HOLD: approved archive SHA-256 mismatch.");
  const { manifest, kind } = await decode(new Blob([bytes]));
  console.log(JSON.stringify({
    spec: "SRL17-ARCHIVE-READBACK/1", runId: randomUUID(), checkedAt: new Date().toISOString(),
    node: process.version, bytes: bytes.length, sha256: digest, kind,
    counts: manifest.counts, coverage: manifest.coverage,
  }, null, 2));
}

main().catch(() => { console.error("HOLD: archived bytes or MNBACK01 structure could not be verified."); process.exitCode = 1; });
