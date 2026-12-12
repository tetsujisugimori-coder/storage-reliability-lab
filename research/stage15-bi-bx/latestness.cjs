"use strict";
const assert = require("node:assert/strict");
const { generateKeyPairSync, createHash, sign, verify } = require("node:crypto");

const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const key = generateKeyPairSync("ed25519");
function issue(generation, body, parent) {
  const record = JSON.stringify({ stream: "bi-bx-synthetic", generation, hash: digest(body), parent });
  return { record, signature: sign(null, Buffer.from(record), key.privateKey) };
}
function assess(packet, body, witness) {
  if (!verify(null, Buffer.from(packet.record), key.publicKey, packet.signature)) return "INVALID_SIGNATURE";
  const record = JSON.parse(packet.record);
  if (record.hash !== digest(body)) return "INVALID_BYTES";
  if (!witness) return "UNKNOWN";
  if (record.stream !== witness.stream || record.generation < witness.generation ||
      (record.generation === witness.generation && digest(packet.record) !== witness.recordHash)) return "HOLD";
  if (record.generation > witness.generation) return "ABOVE_OBSERVED_FLOOR_UNVERIFIED";
  return "MATCHED_OBSERVED_GENERATION";
}
const oldest = issue(7, "synthetic seven", null);
const latest = issue(8, "synthetic eight", digest(oldest.record));
const witnessOf = packet => ({
  ...JSON.parse(packet.record), recordHash: digest(packet.record)
});
const root = witnessOf(latest);
const fork = issue(8, "synthetic fork", digest(oldest.record));
const cases = [
  ["signature does not attest current revision", oldest, "synthetic seven", null, "UNKNOWN"],
  ["fresh witness sees replayed valid signature", oldest, "synthetic seven", root, "HOLD"],
  ["matching witness", latest, "synthetic eight", root, "MATCHED_OBSERVED_GENERATION"],
  ["all observation sources roll back together", oldest, "synthetic seven", witnessOf(oldest), "MATCHED_OBSERVED_GENERATION"],
  ["same generation fork", fork, "synthetic fork", root, "HOLD"],
  ["higher signed generation with unrelated parent", issue(9, "synthetic nine", "0".repeat(64)),
    "synthetic nine", root, "ABOVE_OBSERVED_FLOOR_UNVERIFIED"],
  ["forged bytes", latest, "tampered", root, "INVALID_BYTES"],
  ["forged signature", { ...latest, signature: Buffer.alloc(64) }, "synthetic eight", root, "INVALID_SIGNATURE"],
];
const results = cases.map(([name, packet, body, witness, expected]) => {
  const actual = assess(packet, body, witness);
  assert.equal(actual, expected, name);
  return { name, expected, actual };
});
console.log(JSON.stringify({
  specification: "SRL15-BS/1", runId: process.env.SRL15_RUN_ID ?? "manual",
  timestamp: new Date().toISOString(), node: process.version, crypto: "Ed25519",
  witness: "synthetic in-process observation", independentLatestness: "UNKNOWN", results
}, null, 2));
