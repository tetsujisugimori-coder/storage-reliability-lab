"use strict";

const assert = require("node:assert/strict");
const { test } = require("node:test");
const { createLab, syntheticAttachment, SOURCE } = require("./cutover.cjs");

function prepared(lab, kind = "cutover") {
  if (kind === "cutover") lab.freeze(true);
  const plan = lab.stage(kind);
  return { plan, approval: lab.approve(plan, true) };
}

function updateBody(text) {
  return state => {
    state.notes[0] = { ...state.notes[0], body: text, revision: state.notes[0].revision + 1 };
    return state;
  };
}

function changeAttachment(state) {
  state.attachments[0] = syntheticAttachment("asset-1", "note-1", "fixture-asset-two");
  return state;
}

function withLab(name, operation) {
  test(name, () => {
    let time = 1000000;
    const lab = createLab({ now: () => time });
    try { operation(lab, amount => { time += amount; }); }
    finally { lab.close(); }
  });
}

withLab("FX-01 refuses source stop and keeps original as current", lab => {
  const initial = lab.summary();
  assert.throws(() => lab.freeze(false), { code: "SOURCE_STOP_REFUSED" });
  assert.throws(() => lab.stage("cutover"), { code: "SOURCE_STOP_REQUIRED" });
  assert.deepEqual(lab.summary(), initial);
});

withLab("FX-02 modeled participating writer is refused during the stop", lab => {
  lab.freeze(true);
  const stable = lab.summary();
  assert.throws(() => lab.write(SOURCE, 1, updateBody("new content")), { code: "BANK_WRITE_REFUSED" });
  assert.deepEqual(lab.summary(), stable);
});

withLab("FX-03 late nonparticipant write invalidates the signed cutover", lab => {
  const { plan, approval } = prepared(lab);
  lab.write(SOURCE, 1, updateBody("late content"), { fault: "synthetic-nonparticipant" });
  assert.throws(() => lab.activate(approval), { code: "SOURCE_CHANGED_AFTER_APPROVAL" });
  assert.equal(lab.summary().active.bank, SOURCE);
  assert.equal(lab.receipt(plan.ticket), null);
});

withLab("FX-04 same generation with altered body is detected", lab => {
  const { approval } = prepared(lab);
  lab.write(SOURCE, 1, state => {
    state.notes[0].body = "same note revision, different content";
    return state;
  }, { fault: "synthetic-same-generation" });
  assert.equal(lab.summary().active.generation, 1);
  assert.throws(() => lab.activate(approval), { code: "SOURCE_CHANGED_AFTER_APPROVAL" });
});

withLab("FX-05 partial candidate and missing attachment remain unstaged", lab => {
  lab.freeze(true);
  const stable = lab.summary();
  assert.throws(() => lab.stage("cutover", { transform: state => {
    delete state.tombstones;
    return state;
  } }), { code: "PARTIAL_CANDIDATE" });
  assert.throws(() => lab.stage("cutover", { transform: state => {
    state.attachments.length = 0;
    return state;
  } }), { code: "CANDIDATE_MISMATCH" });
  assert.deepEqual(lab.summary(), stable);
});

withLab("FX-06 same-size replacement with recomputed attachment SHA is detected", lab => {
  lab.freeze(true);
  assert.equal(Buffer.byteLength("fixture-asset-one"), Buffer.byteLength("fixture-asset-two"));
  assert.throws(() => lab.stage("cutover", { transform: changeAttachment }), { code: "CANDIDATE_MISMATCH" });
});

withLab("FX-07 malformed attachment bytes are refused", lab => {
  lab.freeze(true);
  assert.throws(() => lab.stage("cutover", { transform: state => {
    state.attachments[0].bytes = Buffer.from("fixture-asset-two").toString("base64");
    return state;
  } }), { code: "INVALID_ATTACHMENT" });
});

withLab("FX-08 app-confirmation refusal and signed identity tampering are refused", lab => {
  const { plan, approval } = prepared(lab);
  assert.throws(() => lab.approve(plan, false), { code: "APPROVAL_REQUIRED" });
  assert.throws(() => lab.activate({ ...approval, binding: { ...plan, kind: "return" } }), { code: "INVALID_APPROVAL" });
  assert.equal(lab.receipt(plan.ticket), null);
});

withLab("FX-09 expired consent and superseded target are refused", (lab, advance) => {
  const first = prepared(lab);
  const current = lab.stage("cutover");
  assert.throws(() => lab.activate(first.approval), { code: "APPROVAL_SUPERSEDED" });
  const signed = lab.approve(current, true);
  advance(120000);
  assert.throws(() => lab.activate(signed), { code: "APPROVAL_EXPIRED_OR_STOP_CHANGED" });
  assert.equal(lab.summary().active.bank, SOURCE);
  assert.equal(lab.receipt(current.ticket), null);
});

withLab("FX-10 approved candidate changes after readback", lab => {
  const { plan, approval } = prepared(lab);
  lab.corruptStagedBank(plan.ticket, changeAttachment);
  assert.throws(() => lab.activate(approval), { code: "CANDIDATE_CHANGED_AFTER_APPROVAL" });
  assert.equal(lab.receipt(plan.ticket), null);
});

withLab("FX-11 partial staged writes roll back and retry allocates verified bank", lab => {
  lab.freeze(true);
  assert.throws(() => lab.stage("cutover", { abort: true }), { code: "STAGING_ABORTED" });
  lab.reopen();
  assert.equal(lab.summary().bankCount, 1);
  assert.equal(lab.summary().pendingTicket, null);
  const binding = lab.stage("cutover");
  assert.equal(lab.activate(lab.approve(binding, true)).epoch, 1);
});

withLab("FX-12 real cutover pointer/receipt transaction rollback and retry", lab => {
  const { plan, approval } = prepared(lab);
  const stable = lab.summary();
  assert.throws(() => lab.activate(approval, { fault: "before-commit" }), { code: "COMMIT_ABORTED" });
  lab.reopen();
  assert.deepEqual(lab.summary(), stable);
  assert.equal(lab.receipt(plan.ticket), null);
  assert.equal(lab.activate(approval).epoch, 1);
});

withLab("FX-13 lost success response is resolved by a persisted receipt", lab => {
  const { plan, approval } = prepared(lab);
  assert.throws(() => lab.activate(approval, { fault: "lost-response" }), { code: "SAVE_UNKNOWN" });
  lab.reopen();
  const receipt = lab.receipt(plan.ticket);
  assert.equal(receipt.epoch, 1);
  assert.deepEqual(lab.summary().active, receipt.destination);
  assert.throws(() => lab.activate(approval), { code: "APPROVAL_REPLAY" });
});

withLab("FX-14 a separate SQLite writer cannot acquire the commit transaction", lab => {
  const { plan, approval } = prepared(lab);
  const receipt = lab.activate(approval, { fault: "competing-connection" });
  assert.equal(receipt.competingWriter, "SQLITE_BUSY");
  assert.equal(receipt.epoch, 1);
  assert.deepEqual(lab.receipt(plan.ticket), receipt);
});

withLab("FY-01 rejects original and stale editors, preserves current edits on forward return", (lab, advance) => {
  const { approval } = prepared(lab);
  const first = lab.activate(approval).destination;
  const original = lab.summary().original;
  advance(180000);
  assert.throws(() => lab.write(SOURCE, 1, updateBody("original direct return")), { code: "BANK_WRITE_REFUSED" });
  lab.write(first.bank, first.generation, updateBody("new protected edit"));
  assert.throws(() => lab.write(first.bank, first.generation, updateBody("stale edit")), { code: "STALE_EDITOR" });
  const before = lab.exportActive();
  const revert = prepared(lab, "return");
  const receipt = lab.activate(revert.approval);
  lab.reopen();
  const after = lab.exportActive();
  assert.equal(receipt.kind, "return");
  assert.equal(receipt.epoch, 2);
  assert.notEqual(after.identity.bank, SOURCE);
  assert.notEqual(after.identity.bank, first.bank);
  assert.deepEqual(after.bytes, before.bytes);
  assert.deepEqual(lab.summary().original, original);
  assert.throws(() => lab.write(first.bank, before.identity.generation, updateBody("stale bank")), { code: "BANK_WRITE_REFUSED" });
});

withLab("FY-02 late new edit defeats stale return; latest export survives reload", lab => {
  const cutover = lab.activate(prepared(lab).approval);
  const { plan, approval } = prepared(lab, "return");
  lab.write(cutover.destination.bank, cutover.destination.generation, updateBody("edited after return approval"));
  const expected = lab.exportActive();
  assert.throws(() => lab.activate(approval), { code: "SOURCE_CHANGED_AFTER_APPROVAL" });
  lab.reopen();
  assert.deepEqual(lab.exportActive(), expected);
  assert.equal(lab.receipt(plan.ticket), null);
  assert.equal(lab.activate(prepared(lab, "return").approval).epoch, 2);
  assert.deepEqual(lab.exportActive().bytes, expected.bytes);
});

withLab("FY-03 aborted return preserves the latest editor and allows retry", lab => {
  const current = lab.activate(prepared(lab).approval).destination;
  lab.write(current.bank, current.generation, changeAttachment);
  const latest = lab.exportActive();
  const { plan, approval } = prepared(lab, "return");
  assert.throws(() => lab.activate(approval, { fault: "before-commit" }), { code: "COMMIT_ABORTED" });
  lab.reopen();
  assert.deepEqual(lab.exportActive(), latest);
  assert.equal(lab.receipt(plan.ticket), null);
  assert.equal(lab.activate(approval).epoch, 2);
  assert.deepEqual(lab.exportActive().bytes, latest.bytes);
});

withLab("FY-04 late original changes stay separately exportable after cutover", lab => {
  const current = lab.activate(prepared(lab).approval).destination;
  lab.write(current.bank, current.generation, updateBody("synthetic protected note"));
  const newest = lab.exportActive();
  lab.write(SOURCE, 1, updateBody("late synthetic original"), { fault: "synthetic-nonparticipant" });
  const retained = lab.exportRetainedOriginal();
  assert.match(retained.bytes.toString(), /late synthetic original/);
  assert.deepEqual(lab.exportActive(), newest);
  assert.notEqual(retained.identity.snapshotSha256, newest.identity.snapshotSha256);
  lab.activate(prepared(lab, "return").approval);
  assert.deepEqual(lab.exportActive().bytes, newest.bytes);
  assert.deepEqual(lab.exportRetainedOriginal(), retained);
});
