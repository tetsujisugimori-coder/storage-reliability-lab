"use strict";
const assert = require("node:assert/strict");
const { createHash, generateKeyPairSync, sign, verify } = require("node:crypto");
const digest = bytes => createHash("sha256").update(bytes).digest("hex");
const keys = Object.fromEntries(["primary", "spare"].map(id => [id, generateKeyPairSync("ed25519")]));
const stream = "SRL16-synthetic-stream";

function seal(generation, text, parent, signer = "primary") {
  const bytes = Buffer.from(JSON.stringify({ stream, generation, digest: digest(text), parent, signer }));
  return { bytes, signature: sign(null, bytes, keys[signer].privateKey), text };
}

function authenticated(record) {
  const data = JSON.parse(record.bytes.toString());
  return data.stream === stream && Number.isSafeInteger(data.generation) && data.generation >= 0 &&
    data.digest === digest(record.text) && Object.hasOwn(keys, data.signer) &&
    verify(null, record.bytes, keys[data.signer].publicKey, record.signature) ? data : null;
}

function freshness(local, external, chain = []) {
  const data = authenticated(local);
  if (!data) return { local: "HOLD_INTEGRITY", external: "UNKNOWN", draft: "KEEP" };
  const result = (status) => ({ local: "LOCAL_COMMITTED", external: status, draft: "KEEP" });
  if (!external?.available) return result("PENDING_EXTERNAL");
  if (!external.authorized.has(data.signer)) return result("HOLD_SIGNER");
  if (data.generation < external.generation) return result("STALE");
  if (data.generation === external.generation)
    return result(digest(local.bytes) === external.head ? "OBSERVED_MATCH" : "HOLD_FORK");
  let cursor = external.head;
  let generation = external.generation;
  for (const entry of [...chain, local]) {
    const next = authenticated(entry);
    if (!next || !external.authorized.has(next.signer) || next.parent !== cursor || next.generation !== generation + 1)
      return result("HOLD_CHAIN");
    cursor = digest(entry.bytes);
    generation = next.generation;
  }
  // An intact lineage from an earlier witness is still waiting for an external acknowledgment.
  return result("PENDING_EXTERNAL");
}

const zero = seal(0, "zero", null);
const one = seal(1, "one", digest(zero.bytes));
const two = seal(2, "two", digest(one.bytes), "spare");
const fork = seal(1, "fork", digest(zero.bytes));
const broken = seal(2, "disconnected", "0".repeat(64));
const receipt = (packet, valid = new Set(["primary", "spare"])) => ({
  available: true, generation: authenticated(packet).generation, head: digest(packet.bytes), authorized: valid,
});
const cases = [
  ["offline draft transfer", two, null, [], "PENDING_EXTERNAL"],
  ["restored authentic old data", one, receipt(two), [], "STALE"],
  ["two stores rolled back together", one, receipt(one), [], "OBSERVED_MATCH"],
  ["current external acknowledgment", two, receipt(two), [], "OBSERVED_MATCH"],
  ["two valid competing revisions", fork, receipt(one), [], "HOLD_FORK"],
  ["next authenticated chain", two, receipt(zero), [one], "PENDING_EXTERNAL"],
  ["missing predecessor", two, receipt(zero), [], "HOLD_CHAIN"],
  ["unrelated parent with authentic signature", broken, receipt(one), [], "HOLD_CHAIN"],
  ["key revocation fixture", two, receipt(two, new Set(["primary"])), [], "HOLD_SIGNER"],
  ["content changed after signing", { ...two, text: "changed" }, receipt(two), [], "UNKNOWN"],
];
const results = cases.map(([name, local, external, history, expected]) => {
  const observed = freshness(local, external, history);
  assert.equal(observed.external, expected, name);
  assert.equal(observed.draft, "KEEP", name);
  return { name, observed };
});
console.log(JSON.stringify({
  specification: "SRL16-CK/1", runId: "SRL16-CK-CL-" + process.pid, timestamp: new Date().toISOString(),
  node: process.version, externalIndependence: "UNKNOWN", results
}, null, 2));
