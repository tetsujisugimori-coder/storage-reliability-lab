"use strict";

const assert = require("node:assert/strict");
const { createLab, syntheticAttachment, SOURCE } = require("./cutover.cjs");

const mode = process.argv[2] || "normal";
if (!["normal", "source-refusal", "late-write", "commit-abort", "lost-response"].includes(mode)) {
  throw new Error("Usage: node demo.cjs [normal|source-refusal|late-write|commit-abort|lost-response]");
}

const lab = createLab();
const entries = [];
const record = (action, result) => entries.push({ at: new Date().toISOString(), action, result, state: lab.summary() });

function reject(action, code, operation) {
  assert.throws(operation, { code });
  record(action, code);
}

try {
  record("start", "synthetic fixture");
  if (mode === "source-refusal") {
    reject("freeze", "SOURCE_STOP_REFUSED", () => lab.freeze(false));
    reject("stage", "SOURCE_STOP_REQUIRED", () => lab.stage("cutover"));
  } else {
    lab.freeze(true);
    const plan = lab.stage("cutover");
    const approval = lab.approve(plan, true);
    record("stage and approve", { ticket: plan.ticket, source: plan.prior, candidate: plan.destination });
    if (mode === "late-write") {
      lab.write(SOURCE, plan.prior.generation, state => {
        state.notes[0].body = "Synthetic late write";
        return state;
      }, { fault: "synthetic-nonparticipant" });
      reject("activate", "SOURCE_CHANGED_AFTER_APPROVAL", () => lab.activate(approval));
    } else {
      let receipt;
      if (mode === "commit-abort") {
        reject("activate with abort", "COMMIT_ABORTED", () => lab.activate(approval, { fault: "before-commit" }));
        lab.reopen();
        record("reopen and inspect", lab.receipt(plan.ticket));
      }
      if (mode === "lost-response") {
        reject("activate with lost response", "SAVE_UNKNOWN", () => lab.activate(approval, { fault: "lost-response" }));
        lab.reopen();
        receipt = lab.receipt(plan.ticket);
        assert.ok(receipt);
      } else {
        receipt = lab.activate(approval);
      }
      record("read committed receipt", receipt);
      const current = lab.summary().active;
      lab.write(current.bank, current.generation, state => {
        state.notes[0].body = "Synthetic protected edit";
        state.notes[0].revision += 1;
        state.attachments[0] = syntheticAttachment("asset-1", "note-1", "edited-asset-bytes");
        return state;
      });
      const previous = lab.exportActive();
      record("edit and export from protected bank", previous.identity);
      const request = lab.stage("return");
      const returned = lab.activate(lab.approve(request, true));
      lab.reopen();
      assert.deepEqual(lab.exportActive().bytes, previous.bytes);
      assert.notEqual(returned.destination.bank, SOURCE);
      record("return through a new bank and verify identical export bytes", returned);
    }
  }
  process.stdout.write(JSON.stringify({ runId: lab.runId, mode, ...lab.environment,
    startedAt: entries[0].at, finishedAt: new Date().toISOString(), entries }, null, 2) + "\n");
} finally {
  lab.close();
}
