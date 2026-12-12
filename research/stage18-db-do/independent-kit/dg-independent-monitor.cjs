"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { randomUUID } = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const { chromium } = require(process.env.MR11_PLAYWRIGHT_MODULE || "playwright");
const { sha, startDenyProxy, startServer } = require("./browser-kit.cjs");

const root = path.resolve(process.argv[2]);
const audit = path.resolve(__dirname, "..");
const runId = "dg-independent-" + randomUUID();
const git = (...args) => execFileSync("git", ["-c", "safe.directory=" + root.replaceAll("\\", "/"),
  "-C", root, ...args], {encoding: "utf8"}).trim();

async function main() {
  const profile = path.join(audit, "local-only", runId);
  await fs.mkdir(profile);
  const server = await startServer({ root }, "root", []);
  const denied = [];
  const proxy = await startDenyProxy(denied, new Set([server.origin]));
  const report = { spec: "SRL18-DG-INDEPENDENT/1", runId, startedAt: new Date().toISOString(),
    head: git("rev-parse", "HEAD"), tree: git("rev-parse", "HEAD^{tree}"), tracked: git("status", "--porcelain", "-uno"),
    node: process.version, cases: [] };
  const launch = () => chromium.launchPersistentContext(profile, {
    channel: "msedge", headless: true, serviceWorkers: "block", chromiumSandbox: true,
    proxy: { server: proxy.url, bypass: "<-loopback>" },
    args: ["--disable-background-networking", "--disable-sync", "--no-first-run",
      "--disable-gpu", "--disable-software-rasterizer",
      "--disable-features=msImplicitSignin,msSingleSignOnOSForPrimaryAccount,msEdgeAccountConsistency"],
  });
  const url = server.origin + "/backup-workspace/cycle17-migration.html";
  let context;
  try {
    context = await launch();
    let page = context.pages()[0];
    await page.goto(url);
    const cdp = await context.newCDPSession(page);
    report.browser = (await cdp.send("Browser.getVersion")).product;
    await cdp.detach();
    const first = await page.evaluate(async () => {
      const { openMigrationLab } = await import("./cycle17-migration.js");
      const { fixtureState, fixtureNote } = await import("./cycle17-migration-fixture.js");
      const lab = await openMigrationLab("independent-candidate");
      const watcher = await openMigrationLab("independent-candidate");
      try {
        await lab.seed(fixtureState());
        await lab.stage();
        await lab.freeze();
        const final = await lab.finalCapture(await watcher.observeStop());
        const approval = await lab.approve(final.binding, true);
        await lab.activate(approval);
        await lab.releaseStop();
        for (let index = 1; index <= 21; index += 1) {
          const { source } = await lab.inspect();
          const next = structuredClone(source.state);
          next.notes[0].body = index === 21 ? fixtureState().notes[0].body : "intermediate source edit " + index;
          next.attachments[0].blob = new Blob([Uint8Array.of(1, 2, 3, index)], { type: "application/octet-stream" });
          await lab.writeSource(source.version, next);
        }
        const polled = await watcher.pollMonitor();
        const caughtUp = await watcher.pollMonitor();
        const oldEdition = await watcher.exportMonitorRevision(8);
        const { decode } = await import("./archive.js");
        const older = await decode(oldEdition.file);
        const fresh = await lab.compareAfterCutover();
        const stale = await lab.planRescue(fixtureNote, fresh);
        const { active } = await lab.inspect();
        const edited = structuredClone(active.state);
        edited.notes[0].body = "different target synthetic closed before adoption";
        await lab.writeActive(active.version, edited);
        let staleOutcome;
        try { await lab.adoptRescue(stale, true); staleOutcome = "UNEXPECTED"; }
        catch (error) { staleOutcome = error.message.startsWith("HOLD:") ? "HOLD" : "ERROR"; }
        const newShown = await lab.compareAfterCutover();
        const newPlan = await lab.planRescue(fixtureNote, newShown);
        let lost;
        try { await lab.adoptRescue(newPlan, true, {fault: "after-commit"}); lost = "UNEXPECTED"; }
        catch (error) { lost = error.message.startsWith("SAVE_UNKNOWN:") ? "SAVE_UNKNOWN" : "ERROR"; }
        return { first: { status: polled.status, version: polled.through.version, count: polled.steps.length },
          next: { status: caughtUp.status, version: caughtUp.through.version, count: caughtUp.steps.length },
          oldExportBytes: [...new Uint8Array(await older.state.attachments[0].blob.arrayBuffer())],
          fields: fresh.notes[0].fields, staleOutcome, lost, operation: newPlan.operationId };
      } finally { lab.close(); watcher.close(); }
    });
    assert.deepEqual(first.first, { status: "BACKLOG", version: 17, count: 16 });
    assert.deepEqual(first.next, { status: "CHANGED", version: 22, count: 5 });
    assert.deepEqual(first.oldExportBytes, [1, 2, 3, 7]);
    assert.ok(first.fields.includes("attachment-only"));
    assert.equal(first.staleOutcome, "HOLD");
    assert.equal(first.lost, "SAVE_UNKNOWN");
    report.cases.push({ id: "bounded backlog catches every fingerprinted source state including reverted body",
      status: "PASS", first: first.first, final: first.next, detected: first.fields });
    report.cases.push({ id: "shown-state change is rejected; commit reply loss is explicit", status: "PASS" });
    await context.close();
    context = null;

    context = await launch();
    page = context.pages()[0];
    await page.goto(url);
    const second = await page.evaluate(async expected => {
      const { openMigrationLab } = await import("./cycle17-migration.js");
      const { fixtureNote } = await import("./cycle17-migration-fixture.js");
      const one = await openMigrationLab("independent-candidate");
      const two = await openMigrationLab("independent-candidate");
      try {
        const receipt = await one.readLastRescueReceipt();
        if (receipt.operationId !== expected) throw Error("Wrong restored operation.");
        const a = await one.planRescue(fixtureNote, await one.compareAfterCutover());
        const b = await two.planRescue(fixtureNote, await two.compareAfterCutover());
        const reconciled = await Promise.all([one.adoptRescue(a, true), two.adoptRescue(b, true)]);
        const { active, source, meta, monitor } = await one.inspect();
        const noteId = receipt.id;
        const original = active.state.notes.find(row => row.id === fixtureNote);
        const attachments = active.state.attachments.filter(row => row.memoId === noteId);
        const stored = await new Promise((resolve, reject) => {
          const request = indexedDB.open("srl17-synthetic-migration:independent-candidate");
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
        try {
          // Deliberate loss of this synthetic source comparison baseline.
          await new Promise((resolve, reject) => {
            const tx = stored.transaction("archives", "readwrite");
            tx.objectStore("archives").delete(meta.binding.archiveKey);
            tx.oncomplete = resolve;
            tx.onabort = () => reject(tx.error);
          });
        } finally { stored.close(); }
        const unknown = await two.pollMonitor();
        const unchanged = (await two.inspect()).monitor;
        return { noteCount: active.state.notes.length, sourceCount: source.state.notes.length,
          originalIntact: original.body === "different target synthetic closed before adoption",
          attachmentBytes: [...new Uint8Array(await attachments[0].blob.arrayBuffer())],
          sameReceipt: reconciled.every(row => row.id === noteId), status: unknown.status,
          monitorUnchanged: unchanged.through.version === monitor.through.version &&
            unchanged.baselineSha256 === monitor.baselineSha256 };
      } finally { one.close(); two.close(); }
    }, first.operation);
    assert.deepEqual(second, { noteCount: 2, sourceCount: 1, originalIntact: true,
      attachmentBytes: [1, 2, 3, 21], sameReceipt: true, status: "UNKNOWN", monitorUnchanged: true });
    report.cases.push({ id: "browser process close/restart and duplicate approvals resolve to receipt and one rescue",
      status: "PASS", bodyBranchPreserved: second.originalIntact,
      rescuedAttachmentSha256: sha(Buffer.from(second.attachmentBytes)), noteCount: second.noteCount });
    report.cases.push({ id: "missing comparison baseline returns UNKNOWN without advancing", status: "PASS" });
    report.status = "SYNTHETIC_ONLY_PASS";
  } catch (error) {
    report.status = "FAIL";
    report.error = error.message.slice(0, 300);
    process.exitCode = 1;
  } finally {
    if (context) await context.close();
    await proxy.close();
    await server.close();
    report.finishedAt = new Date().toISOString();
    report.deniedOffLoopbackCount = denied.length;
    await fs.writeFile(path.join(audit, "evidence", runId + ".json"),
      JSON.stringify(report, null, 2) + "\n", {flag: "wx"});
    console.log(runId, report.status, report.error || "");
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
