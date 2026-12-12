"use strict";
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const { startServer, startDenyProxy, observer, inspect, ready, edit, attachGif, sha } =
  require("./browser-kit.cjs");
const { chromium } = require(process.env.MR11_PLAYWRIGHT_MODULE || "playwright");
const output = path.join(__dirname, "runs");
const roots = {
  old: path.resolve(__dirname, "../fixtures/472"),
  source: path.resolve(__dirname, "../fixtures/477"),
  target: path.resolve(process.env.MR11_CANDIDATE || path.join(__dirname, "../memo-bi-bx"))
};
const report = { specification: "SRL15-BR/1", started: new Date().toISOString(), cases: [], requests: [] };

async function main() {
  await fs.mkdir(output, { recursive: true });
  const directory = await fs.mkdtemp(path.join(output, "migration-"));
  report.runId = path.basename(directory);
  const source = await startServer(roots, "source", report.requests);
  const target = await startServer(roots, "target", report.requests);
  const proxy = await startDenyProxy([], new Set([source.origin, target.origin]));
  const options = {
    headless: true, chromiumSandbox: true, serviceWorkers: "block",
    proxy: { server: proxy.url, bypass: "127.0.0.1" },
    args: ["--disable-background-networking", "--disable-sync", "--no-first-run"]
  };
  const profile = path.join(directory, "synthetic-profile");
  let context;
  try {
    context = await chromium.launchPersistentContext(profile, options);
    report.browser = context.browser().version();
    report.origins = [source.origin, target.origin];
    const [editor] = context.pages();
    const sourceReader = await observer(context, source.origin);
    const info = await ready(editor, source.origin);
    const current = "SRL15 cross-origin migration synthetic note";
    await edit(editor, sourceReader, info.name, info.id, current, "SRL15 migration title");
    await attachGif(editor, sourceReader, info);
    // Seed only the deletion evidence fixture. Notes and attachments use normal product saves.
    await editor.evaluate(async () => {
      const tx = db.transaction(["local-config", "note-tombstones"], "readwrite");
      const row = { noteId: "sr15-deleted", schemaVersion: 1, deletionId: "sr15-deletion",
        deletedAt: new Date(1700000000000).toISOString() };
      tx.objectStore("note-tombstones").add(row);
      tx.objectStore("local-config").put({ key: MemoNexusNoteTombstone.RESTORE_HISTORY_KEY,
        value: { epoch: crypto.randomUUID(), tombstones: [row] } });
      await new Promise((resolve, reject) => {
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
      });
    });
    const sourceState = await inspect(sourceReader, info.name);
    const pickup = await context.newPage();
    const targetPage = await context.newPage();
    const workspace = "/backup-workspace/index.html";
    await pickup.goto(source.origin + workspace);
    await targetPage.goto(target.origin + workspace);
    const ticket = randomUUID();
    const capture = () => pickup.evaluate(async request => {
      const api = await import("./storage.js");
      const pack = await api.readSource(true, async () => true, request);
      return [...new Uint8Array(await pack.file.arrayBuffer())];
    }, ticket);
    await assert.rejects(capture(), /静止を確認した完全バックアップ/);
    report.cases.push("product snapshot lock blocks a concurrent compatible editor");
    await editor.close();
    await pickup.waitForFunction(async () => {
      const locks = await navigator.locks.query();
      return !locks.held.some(lock => lock.name === "memo-nexus-state-capture-v1");
    }, null, { timeout: 12000 });
    report.preflight = await pickup.evaluate(async () => {
      const api = await import("./storage.js");
      const scan = await api.readSource(true, async () => true);
      return scan.manifest.coverage;
    });
    const packet = Buffer.from(await capture());
    const certificate = { ticket, digest: sha(packet), bytes: [...packet] };
    await fs.writeFile(path.join(directory, "synthetic-source.mnbackup"), packet, { flag: "wx" });
    const status = await targetPage.evaluate(async pack => {
      const api = await import("./storage.js");
      const archive = await import("./archive.js");
      const workspace = await api.openWorkspace();
      try {
        const valid = new Blob([Uint8Array.from(pack.bytes)]);
        const corrupt = Uint8Array.from(pack.bytes);
        corrupt[corrupt.length - 1] ^= 1;
        const rejected = async operation => {
          try { await operation(); } catch { return true; }
          throw new Error("Unsafe transfer unexpectedly succeeded");
        };
        await rejected(() => api.previewTransfer(workspace, new Blob([corrupt]), pack.ticket, pack.digest));
        await rejected(() => api.previewTransfer(workspace, valid, crypto.randomUUID(), pack.digest));
        const first = await api.previewTransfer(workspace, valid, pack.ticket, pack.digest);
        await api.checkpoint(workspace, first);
        if ((await api.currentWorkspace(workspace)).id !== null)
          throw new Error("Staging activated a generation");
        // Simulate a lost page/session plan after staging. A fresh plan must be made.
        return { staged: true, empty: true, incomingKind: (await archive.decode(valid)).kind };
      } finally { workspace.close(); }
    }, certificate);
    assert.deepEqual(status, { staged: true, empty: true, incomingKind: "complete" });
    report.cases.push("corrupt bytes and wrong transfer ticket rejected",
      "staged transfer left no active generation");
    await targetPage.reload();
    if (process.argv.includes("--quota")) {
      const cdp = await context.newCDPSession(targetPage);
      await cdp.send("Storage.overrideQuotaForOrigin", { origin: target.origin, quotaSize: 1 });
      try {
        const quotaResult = await targetPage.evaluate(async pack => {
          const api = await import("./storage.js");
          const db = await api.openWorkspace();
          try {
            const plan = await api.previewTransfer(db, new Blob([Uint8Array.from(pack.bytes)]),
              pack.ticket, pack.digest);
            try { await api.checkpoint(db, plan); }
            catch (error) {
              return { error: error.name, activation: (await api.currentWorkspace(db)).id };
            }
            throw new Error("The quota fault did not reach the staging write");
          } finally { db.close(); }
        }, certificate);
        assert.deepEqual(quotaResult, { error: "QuotaExceededError", activation: null });
        report.cases.push("Chromium quota limit rejects staging without activating a generation");
      } finally {
        await cdp.send("Storage.overrideQuotaForOrigin", { origin: target.origin });
        await cdp.detach();
      }
    }
    const committed = await targetPage.evaluate(async pack => {
      const api = await import("./storage.js");
      const file = new Blob([Uint8Array.from(pack.bytes)]);
      const db = await api.openWorkspace();
      try {
        const plan = await api.previewTransfer(db, file, pack.ticket, pack.digest);
        await api.checkpoint(db, plan);
        const result = await api.commit(db, plan, true);
        let duplicateRefused = false;
        try { await api.previewTransfer(db, file, pack.ticket, pack.digest); }
        catch { duplicateRefused = true; }
        return { ...result, duplicateRefused };
      } finally { db.close(); }
    }, certificate);
    assert.equal(committed.status, "COMMITTED");
    assert.equal(committed.duplicateRefused, true);
    report.cases.push("retry after staging interruption", "duplicate transfer rejected");
    await context.close();
    context = await chromium.launchPersistentContext(profile, options);
    const destinationReader = await observer(context, target.origin);
    const dbName = await destinationReader.evaluate(async () => (await indexedDB.databases())
      .find(row => row.name === "memo-nexus-isolated-restore-v1")?.name);
    assert.ok(dbName);
    const readback = await inspect(destinationReader, dbName);
    const active = await destinationReader.evaluate(async ({ dbName, generation }) => {
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open(dbName);
        request.onupgradeneeded = () => request.transaction.abort();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        return await new Promise((resolve, reject) => {
          const tx = db.transaction(["control", "generations"], "readonly");
          const pointer = tx.objectStore("control").get("active");
          const row = tx.objectStore("generations").get(generation);
          tx.onabort = () => reject(tx.error);
          tx.oncomplete = () => resolve(pointer.result === generation ? row.result?.digest : null);
        });
      } finally { db.close(); }
    }, { dbName, generation: committed.id });
    assert.ok(active, "independent IDB readback");
    const activeData = readback.stores.generations.find(row => row.digest === active).data;
    for (const store of ["notes", "collections", "tags", "note-tombstones", "note-conflicts"])
      assert.deepEqual(activeData[store], sourceState.stores[store], store);
    assert.equal(activeData.attachments.length, sourceState.stores.attachments.length);
    const attachmentSha = asset => asset.bytes?.sha256 ?? asset.blob?.sha256;
    assert.ok(activeData.attachments.every(attachmentSha));
    assert.deepEqual(activeData.attachments.map(attachmentSha), sourceState.stores.attachments.map(attachmentSha));
    const sourceRestarted = await observer(context, source.origin);
    assert.deepEqual(await inspect(sourceRestarted, info.name), sourceState);
    assert.equal((await inspect(destinationReader, info.name)).exists, false);
    report.cases.push("independent full note and attachment readback",
      "source unchanged", "destination editor bank absent");
    report.packet = { bytes: packet.length, sha256: certificate.digest };
    report.source = { name: info.name, stateSha256: sourceState.storesSha256 };
    report.destination = { name: dbName, stateSha256: readback.storesSha256, generation: committed.id };
    report.independentReviewer = "pending";
    report.status = "PASS";
  } catch (error) {
    report.status = "FAIL";
    report.error = error.stack;
    throw error;
  } finally {
    report.finished = new Date().toISOString();
    await fs.writeFile(path.join(directory, "migration.json"), JSON.stringify(report, null, 2) + "\n");
    await context?.close();
    await Promise.all([source.close(), target.close(), proxy.close()]);
    console.log(path.basename(directory), report.status, report.cases.length);
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
