"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { randomUUID } = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const driver = process.env.MR11_PLAYWRIGHT_MODULE || "playwright";
const { chromium } = require(driver);
const { sha, startServer, startDenyProxy } = require("./browser-kit.cjs");

async function exercise(page, label) {
  return page.evaluate(async label => {
    const { openMigrationLab } = await import("./cycle17-migration.js");
    const { fixtureNote, fixtureState } = await import("./cycle17-migration-fixture.js");
    const lab = await openMigrationLab(label);
    const observer = await openMigrationLab(label);
    const writer = await openMigrationLab(label);
    const result = [];
    let reopened;
    function check(condition, message) {
      if (!condition) throw Error(message);
    }
    async function mustReject(fn, expression = /^HOLD:/) {
      let error;
      try { await fn(); } catch (caught) { error = caught; }
      check(error && expression.test(error.message), "Expected documented refusal: " + (error?.message ?? "accepted"));
    }
    async function run(name, fn) {
      try {
        const data = await fn();
        result.push({ name, status: "PASS", ...data });
      } catch (error) {
        result.push({ name, status: "FAIL", error: error.message });
        throw error;
      }
    }
    try {
      await lab.seed(fixtureState());
      const staged = await lab.stage();
      let stop;
      let observation;
      let final;
      let approval;
      const sourceAfterStage = fixtureState();
      sourceAfterStage.notes[0].body += "\nIndependent pre-final edit";
      await run("write after preliminary migration and before final freeze", async () => {
        await writer.writeSource(1, sourceAfterStage);
        stop = await lab.freeze();
        check(stop.source.version === 2, "Freeze omitted latest source write");
        await mustReject(() => writer.writeSource(2, fixtureState()));
        await mustReject(() => lab.observeStop());
      });
      await run("confirmation proves observed receipt and exact observer identity", async () => {
        await mustReject(() => lab.finalCapture({ id: crypto.randomUUID(), observer: crypto.randomUUID(),
          observedAt: Date.now(), stop }));
        observation = await observer.observeStop();
        await mustReject(() => lab.finalCapture({ ...observation, observer: crypto.randomUUID() }));
        const originalNow = Date.now;
        try {
          Date.now = () => observation.observedAt + 61000;
          await mustReject(() => lab.finalCapture(observation));
        } finally { Date.now = originalNow; }
      });
      await run("unmodified candidate bytes and intended late source edit in final capture", async () => {
        final = await lab.finalCapture(observation);
        check(final.binding.source.version === 2, "Final source version mismatch");
        check(final.delta.notes[0].fields.includes("body"), "Final diff omitted body change");
        check(final.delta.notes[0].fields.includes("same-revision-different-content"), "Revision-only comparison detected");
        const original = await lab.readArchive(staged.preliminary.archiveKey);
        check(original.digest === staged.preliminary.digest, "Preliminary archive changed");
        await mustReject(() => writer.writeSource(2, fixtureState()));
        await mustReject(() => lab.approve({ ...final.binding, generation: -1 }, true));
        await mustReject(() => lab.approve(final.binding, false));
      });
      await run("approval followed by attempted write, then explicit stop loss", async () => {
        approval = await lab.approve(final.binding, true);
        await mustReject(() => writer.writeSource(2, fixtureState()));
        await writer.releaseStop();
        await mustReject(() => lab.activate(approval));
        const held = await lab.inspect();
        check(held.meta.phase === "held" && !held.active, "Lost stop adopted incomplete candidate");
      });
      const newerSource = fixtureState();
      newerSource.notes[0].title = "Independent new baseline";
      await writer.writeSource(2, newerSource);
      const next = await lab.stage();
      await lab.freeze();
      final = await lab.finalCapture(await observer.observeStop());
      const fresh = await lab.approve(final.binding, true);
      await run("expired or other ticket approval is refused", async () => {
        check(next.ticket !== staged.ticket, "Previous stage ticket was reused");
        await mustReject(() => lab.activate(approval));
        const originalNow = Date.now;
        try {
          Date.now = () => fresh.binding.expiresAt + 1;
          await mustReject(() => lab.activate(fresh));
        } finally { Date.now = originalNow; }
      });
      await run("cutover transaction interruption holds original and candidate for retry", async () => {
        await mustReject(() => lab.activate(fresh, { fault: "before-commit" }), /transaction interrupted|AbortError/i);
        lab.close();
        reopened = await openMigrationLab(label);
        const held = await reopened.inspect();
        check(held.meta.phase === "approved" && !held.active, "Aborted switch published candidate");
        check(held.source.version === 3, "Abort changed source");
      });
      await run("after-commit acknowledgement loss recovered with one durable receipt", async () => {
        await mustReject(() => reopened.activate(fresh, { fault: "after-commit" }), /^SAVE_UNKNOWN:/);
        const committed = await observer.inspect();
        check(committed.meta.phase === "active" && committed.meta.receipt.approvalId === fresh.id, "Receipt absent on readback");
        check(committed.active.state.notes[0].title === newerSource.notes[0].title, "Candidate content mismatch");
        await mustReject(() => reopened.activate(fresh));
        await mustReject(() => writer.writeSource(3, fixtureState()));
      });
      let lateSource;
      await run("post-cutover both-edited same-revision conflict and attachment difference", async () => {
        await reopened.releaseStop();
        lateSource = structuredClone(newerSource);
        lateSource.notes[0].body += "\nIndependent delayed draft";
        lateSource.notes[0].title += " changed";
        lateSource.attachments[0].blob = new Blob([Uint8Array.of(9, 61, 201)], { type: "application/octet-stream" });
        lateSource.attachments[0].size = 3;
        await writer.writeSource(3, lateSource);
        const competingWinner = structuredClone(newerSource);
        competingWinner.notes[0].title = "Independently edited current edition";
        await reopened.writeActive(1, competingWinner);
        const diff = await observer.compareAfterCutover();
        check(diff.status === "CHANGED", "No post-cutover drift reported");
        for (const field of ["body", "title", "attachment-changed", "both-edited", "same-revision-different-content"]) {
          check(diff.notes[0].fields.includes(field), "Omitted diff " + field);
        }
      });
      await run("rescue confirmation is bound to current destination and uses fresh IDs", async () => {
        const old = await reopened.planRescue(fixtureNote);
        const current = (await observer.inspect()).active;
        const competing = structuredClone(current.state);
        competing.notes[0].revision += 1;
        await writer.writeActive(current.version, competing);
        await mustReject(() => reopened.adoptRescue(old, true));
        const freshPlan = await reopened.planRescue(fixtureNote);
        const exported = await reopened.exportRescue(freshPlan);
        const saved = await reopened.adoptRescue(freshPlan, true);
        const snapshot = (await observer.inspect()).active.state;
        const oldNote = snapshot.notes.find(row => row.id === fixtureNote);
        const rescued = snapshot.notes.find(row => row.id === saved.id);
        const attachment = snapshot.attachments.find(row => row.memoId === rescued.id);
        check(oldNote.title === competing.notes[0].title && oldNote.revision === competing.notes[0].revision,
          "Rescue overwrote active note");
        check(rescued.title === lateSource.notes[0].title && rescued.id !== fixtureNote, "Distinct rescue note absent");
        check(attachment.id !== lateSource.attachments[0].id && rescued.body.includes("attachment://" + attachment.id),
          "Rescue attachment reference was not rewritten");
        check(Array.from(new Uint8Array(await attachment.blob.arrayBuffer())).join() === "9,61,201", "Rescue bytes differ");
        check(saved.archiveSha256 === exported.digest || (await reopened.readArchive("rescue-source:" + saved.id)).digest === saved.archiveSha256,
          "Rescue archive missing");
        await mustReject(() => reopened.adoptRescue(freshPlan, true));
      });
      await run("unexplained source loss reports UNKNOWN instead of MATCH", async () => {
        const missing = fixtureState();
        missing.notes = [];
        missing.attachments = [];
        await writer.writeSource(4, missing);
        const diff = await observer.compareAfterCutover();
        check(diff.status === "UNKNOWN" && diff.notes.some(row => row.fields.includes("missing-note")), "Missing source inferred deleted");
      });
    } catch (error) {
      if (!result.some(row => row.status === "FAIL")) result.push({ name: "scenario setup", status: "FAIL", error: error.message });
    } finally { lab.close(); observer.close(); writer.close(); reopened?.close(); }
    return result;
  }, label);
}

async function main() {
  const [clonePath, expectedHead, expectedTree] = process.argv.slice(2);
  if (!clonePath || !expectedHead || !expectedTree) throw Error("Usage: node migration17.cjs CLONE HEAD TREE");
  const candidate = await fs.realpath(clonePath);
  const git = (...args) => execFileSync("git", ["-c", "safe.directory=" + candidate.replaceAll("\\", "/"),
    "-C", candidate, ...args], { encoding: "utf8" }).trim();
  const head = git("rev-parse", "HEAD");
  const tree = git("rev-parse", "HEAD^{tree}");
  assert.equal(head, expectedHead);
  assert.equal(tree, expectedTree);
  assert.equal(git("status", "--porcelain", "-uno"), "");
  const runId = `cu-${randomUUID()}`;
  const report = { specification: "SRL17-CU-INDEPENDENT/1", runId, checkedAt: new Date().toISOString(),
    execution: "Codex Local Windows, independent reviewer", node: process.version,
    playwright: require(require.resolve("./package.json", { paths: [path.dirname(require.resolve(driver))] })).version,
    head, tree, requests: [], cases: [] };
  const out = path.join(__dirname, "..", "evidence", runId + ".json");
  let server;
  let browser;
  let proxy;
  try {
    server = await startServer({ candidate }, "candidate", report.requests);
    proxy = await startDenyProxy([], new Set([server.origin]));
    browser = await chromium.launch({ channel: "msedge", headless: true, chromiumSandbox: true,
      proxy: { server: proxy.url, bypass: "<-loopback>" }, args: ["--disable-background-networking", "--disable-sync",
        "--disable-gpu", "--disable-software-rasterizer",
        "--disable-features=msImplicitSignin,msSingleSignOnOSForPrimaryAccount,msEdgeAccountConsistency"] });
    report.browser = browser.version();
    const context = await browser.newContext({ serviceWorkers: "block" });
    const page = await context.newPage();
    await page.goto(server.origin + "/backup-workspace/cycle17-migration.html");
    report.files = {};
    for (const file of ["backup-workspace/cycle17-migration.html", "backup-workspace/cycle17-migration.js",
      "backup-workspace/cycle17-migration-fixture.js", "backup-workspace/storage.js"]) {
      report.files[file] = sha(await fs.readFile(path.join(candidate, file)));
    }
    report.cases = await exercise(page, runId);
    report.status = report.cases.some(row => row.status === "FAIL") ? "FAIL" : "PASS";
  } catch (error) {
    report.status = "FAIL";
    report.error = error.message;
  } finally {
    await browser?.close().catch(() => {});
    await proxy?.close().catch(() => {});
    await server?.close().catch(() => {});
    report.finishedAt = new Date().toISOString();
    await fs.writeFile(out, JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
    console.log(runId, report.status, report.cases.map(row => [row.status, row.name, row.error]));
  }
  if (report.status === "FAIL") process.exitCode = 1;
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
