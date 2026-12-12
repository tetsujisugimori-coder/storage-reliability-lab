"use strict";
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs/promises");
const path = require("node:path");
const os = require("node:os");
const { chromium } = require(process.env.MR11_PLAYWRIGHT_MODULE || "playwright");
const { TRIAL, gif, sha, startServer, startDenyProxy, observer, inspect, manuscript,
  ready, eventually, edit, choose, attachGif } = require("../mr11-kit/browser-kit.cjs");

const repository = path.resolve(process.env.SRL16_CANDIDATE || path.join(__dirname, "../memo-by-cn"));
const channel = process.env.SRL16_BROWSER || "msedge";
const headless = process.argv.includes("--headless");
const port = process.argv.includes("--protected") ? 48722 : 0;
const runRoot = path.join(__dirname, "runs");
const remoteStubs = new Map([
  ["https://cdn.jsdelivr.net/npm/katex@0.16.22/dist/katex.min.css", "text/css"],
  ["https://cdn.jsdelivr.net/npm/@highlightjs/cdn-assets@11.11.1/highlight.min.js", "application/javascript"],
  ["https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.min.js", "application/javascript"],
  ["https://cdn.jsdelivr.net/npm/katex@0.16.22/dist/katex.min.js", "application/javascript"],
  ["https://cdn.jsdelivr.net/npm/mathjs@15.2.0/lib/browser/math.js", "application/javascript"],
]);
const noteText = "SRL16-example-search-8231";
const noteTitle = "SRL16 Windows GUI synthetic manuscript";
const retryText = "SRL16 synthetic quota failure draft";

function git(...args) {
  return execFileSync("git", ["-c", "safe.directory=" + repository.split(path.sep).join("/"),
    "-C", repository, ...args], { encoding: "utf8" }).trim();
}

async function main() {
  await fs.mkdir(runRoot, { recursive: true });
  const directory = await fs.mkdtemp(path.join(runRoot, "windows-"));
  const profile = path.join(directory, "isolated-edge-profile");
  const report = {
    specification: "SRL16-CF-CG/1", runId: path.basename(directory), started: new Date().toISOString(),
    host: os.hostname(), os: os.release(), node: process.version, channel, headless, protectedPort: port,
    revision: git("show", "-s", "--format=%H %T"), dirty: git("status", "--short"),
    appSha256: sha(await fs.readFile(path.join(repository, "app.js"))), cases: [], responses: [], blocked: []
  };
  const server = await startServer({ candidate: repository }, "candidate", report.responses, { port });
  report.origin = server.origin;
  const allowed = new Set([server.origin]);
  const proxy = await startDenyProxy(report.blocked, allowed);
  const url = server.origin + TRIAL;
  let context;
  async function start() {
    const next = await chromium.launchPersistentContext(profile, {
      channel, headless, chromiumSandbox: true, acceptDownloads: true,
      viewport: { width: 1340, height: 920 }, timeout: 18000,
      proxy: { server: proxy.url, bypass: "127.0.0.1" },
      args: ["--no-first-run", "--disable-background-networking", "--disable-sync", "--disable-quic"]
    });
    await next.route("**/*", route => {
      const requestUrl = route.request().url();
      if (allowed.has(new URL(requestUrl).origin)) return route.continue();
      const type = remoteStubs.get(requestUrl);
      return type ? route.fulfill({ status: 200, contentType: type, body: "" }) : route.abort();
    });
    return next;
  }
  async function control(id, action) {
    try {
      report.cases.push({ id, status: "PASS", result: await action() });
    } catch (error) {
      report.cases.push({ id, status: "FAIL", error: error.stack });
    } finally {
      await fs.writeFile(path.join(directory, "results.json"), JSON.stringify(report, null, 2) + "\n");
    }
  }
  try {
    context = await start();
    let [page] = context.pages();
    let reader = await observer(context, server.origin);
    report.browser = context.browser().version();
    page.setDefaultTimeout(4500);
    let target, current;
    const persisted = async () => manuscript(await inspect(reader, target.name), target.id);
    const waitRecord = predicate => eventually(persisted, predicate, 8500);
    await control("CF-01 open, new, edit, attachment", async () => {
      const opened = await ready(page, url);
      const support = await page.evaluate(() => ({
        protected: Boolean(MemoNexusDailyTrial.protectedOrigin),
        visibility: document.visibilityState, screen: [screen.width, screen.height],
        outer: [outerWidth, outerHeight]
      }));
      assert.equal(support.protected, Boolean(port));
      await page.locator("#newBtn").click();
      await page.waitForFunction(id => currentId !== id, opened.id);
      target = { name: opened.name, id: await page.evaluate(() => currentId) };
      await edit(page, reader, target.name, target.id, noteText, noteTitle);
      current = await attachGif(page, reader, target);
      assert.equal(current.note.title, noteTitle);
      assert.ok(current.attachments.some(asset => asset.blob.sha256 === sha(gif)));
      return { ...support, database: opened.name, version: opened.version,
        revision: current.note.revision, attachment: sha(gif) };
    });
    assert.ok(target, "No synthetic note created");
    await control("CF-02 search", async () => {
      if (!await page.locator("#contextMemoListTab").isVisible()) await page.locator("#collectionsBtn").click();
      await page.locator("#contextMemoListTab").click();
      const input = page.locator("#searchInput");
      await input.fill("SRL16-unrelated-synthetic");
      assert.equal(await page.locator("#memoList").getByText(noteTitle, { exact: true }).count(), 0);
      await input.fill(noteText);
      await page.locator("#memoList").getByText(noteTitle, { exact: true }).waitFor();
      await input.fill("");
      if (await page.locator("#closeMemoPaneBtn").isVisible()) await page.locator("#closeMemoPaneBtn").click();
      return { result: "text search excludes nonmatching and finds synthetic note" };
    });
    await control("CF-03 tag creation and assignment", async () => {
      const tag = "SRL16-GUI";
      if (!await page.locator("#contextTagTab").isVisible()) await page.locator("#collectionsBtn").click();
      await page.locator("#contextTagTab").click();
      await page.locator("#createTagBtn").click();
      await page.locator("#createTagNameInput").fill(tag);
      await page.locator("#createTagForm button[type=submit]").click();
      await page.locator("#createTagDialog").waitFor({ state: "hidden" });
      await page.locator("#featurePaletteToggle").click();
      await page.locator("#focusNoteTagBtn").click();
      await page.locator("#noteTagInput").fill(tag);
      await page.locator("#noteTagForm button[type=submit]").click();
      const next = await waitRecord(record => record.note.tags?.length === 1);
      const snapshot = await inspect(reader, target.name);
      assert.equal(snapshot.stores.tags.find(item => item.id === next.note.tags[0]).name, tag);
      return { tagCount: next.note.tags.length };
    });
    await control("CF-04 create parent and child collections", async () => {
      if (!await page.locator("#addCollectionBtn").isVisible()) await page.locator("#collectionsBtn").click();
      const previous = await inspect(reader, target.name);
      await page.locator("#addCollectionBtn").click();
      const rename = page.locator("#collectionTree input");
      await rename.fill("SRL16 parent");
      await rename.press("Enter");
      const parent = await eventually(() => inspect(reader, target.name),
        snapshot => snapshot.stores.collections.some(c => c.name === "SRL16 parent"));
      const treeParent = parent.stores.collections.find(c => c.name === "SRL16 parent");
      await page.locator("#addCollectionBtn").click();
      await rename.fill("SRL16 child");
      await rename.press("Enter");
      const after = await eventually(() => inspect(reader, target.name),
        snapshot => snapshot.stores.collections.some(c => c.name === "SRL16 child" && c.parentId === treeParent.id));
      assert.equal(after.stores.collections.length, previous.stores.collections.length + 2);
      return { added: 2, childParentExact: true };
    });
    await control("CF-05 trash and explicit undo", async () => {
      await choose(page, target.id);
      page.once("dialog", dialog => dialog.accept());
      await page.locator("#deleteBtn").click();
      await waitRecord(record => Boolean(record.note?.deletedAt));
      if (!await page.locator("#contextMemoListTab").isVisible()) await page.locator("#collectionsBtn").click();
      await page.locator("#contextMemoListTab").click();
      await page.locator("#restoreDeletedNoteBtn").click();
      const restored = await waitRecord(record => record.note && !record.note.deletedAt);
      assert.equal(restored.note.body, current.note.body);
      assert.deepEqual(restored.attachments, current.attachments);
      return { revision: restored.note.revision, restored: true };
    });
    await control("CG-01 real scoped browser Web Storage limit", async () => {
      const result = await page.evaluate(() => {
        const probe = "srl16-quota-probe";
        let classification = "unexpected success";
        try { localStorage.setItem(probe, "Q".repeat(6 * 1024 * 1024)); }
        catch (error) { classification = error.name; }
        const partial = localStorage.getItem(probe) !== null;
        if (partial) localStorage.removeItem(probe);
        return { classification, partial };
      });
      assert.deepEqual(result, { classification: "QuotaExceededError", partial: false });
      return result;
    });
    if (port) {
      await control("CE-05 protected candidate rejects external folder entry", async () => {
        const before = await persisted();
        const observed = await page.evaluate(async () => {
          const pick = window.showDirectoryPicker;
          let requests = 0;
          window.showDirectoryPicker = () => {
            requests++;
            throw Error("The protected page attempted to display a folder picker");
          };
          try {
            const support = localSupport();
            const selection = await selectLocalSaveFolder();
            await runLocalGeneration(true);
            const generationStatus = document.querySelector("#localGenerationStatus").textContent;
            return { support, selection, generationStatus, requests };
          } finally { window.showDirectoryPicker = pick; }
        });
        assert.equal(observed.support.supported, false);
        assert.equal(observed.selection, false);
        assert.ok(observed.generationStatus.includes(observed.support.reason));
        assert.equal(observed.requests, 0);
        assert.deepEqual(await persisted(), before);
        return observed;
      });
    }
    if (process.argv.includes("--idb-quota")) {
      await control("CG-03 actual IndexedDB quota under a CDP per-origin cap", async () => {
        const valueBefore = await persisted();
        const cdp = await context.newCDPSession(page);
        const quota = 65536;
        await cdp.send("Storage.overrideQuotaForOrigin", { origin: server.origin, quotaSize: quota });
        try {
          const constraint = await cdp.send("Storage.getUsageAndQuota", { origin: server.origin });
          report.capacityConstraint = constraint;
          assert.equal(constraint.overrideActive, true);
          const result = await page.evaluate(async () => {
            const db = await new Promise((resolve, reject) => {
              const request = indexedDB.open("srl16-quota-only", 1);
              request.onupgradeneeded = () => request.result.createObjectStore("probe");
              request.onsuccess = () => resolve(request.result);
              request.onerror = () => reject(request.error);
            });
            try {
              const bytes = new Uint8Array(1024 * 1024);
              for (let offset = 0; offset < bytes.length; offset += 65536) {
                crypto.getRandomValues(bytes.subarray(offset, offset + 65536));
              }
              return await new Promise(resolve => {
                const tx = db.transaction("probe", "readwrite", { durability: "strict" });
                const request = tx.objectStore("probe").add(bytes, "sealed");
                tx.oncomplete = () => resolve("COMMITTED");
                tx.onabort = () => resolve(tx.error?.name ?? request.error?.name ?? "ABORTED");
              });
            } finally { db.close(); }
          });
          assert.equal(result, "QuotaExceededError");
          assert.deepEqual(await persisted(), valueBefore);
          return { quota, variation: "dedicated native IDB test transaction", result };
        } finally {
          await cdp.send("Storage.overrideQuotaForOrigin", { origin: server.origin });
          await cdp.detach();
        }
      });
    }
    await control("CG-02 injected logical IndexedDB write rejection and retry", async () => {
      await choose(page, target.id);
      const before = await persisted();
      await page.evaluate(({ id, text }) => {
        const original = IDBObjectStore.prototype.put;
        window.srl16FaultCount = 0;
        IDBObjectStore.prototype.put = function (row, ...rest) {
          if (this.name === "notes" && row?.id === id && row.body === text) {
            window.srl16FaultCount++;
            throw new DOMException("Synthetic scoped write fault", "QuotaExceededError");
          }
          return original.call(this, row, ...rest);
        };
        window.srl16ClearFault = () => { IDBObjectStore.prototype.put = original; };
      }, { id: target.id, text: retryText });
      try {
        await page.locator("#editor").fill(retryText);
        await page.waitForFunction(() => window.srl16FaultCount > 0 &&
          ["error", "pending"].includes(document.querySelector("#browserSaveStatusBtn").dataset.state));
        assert.deepEqual(await persisted(), before);
        const held = await page.evaluate(text => {
          const key = MemoNexusDailyTrial.draftKey(db.name);
          const mirror = JSON.parse(localStorage.getItem(key));
          return { editor: document.querySelector("#editor").value === text, mirror: mirror?.body === text,
            state: document.querySelector("#browserSaveStatusBtn").dataset.state, calls: window.srl16FaultCount };
        }, retryText);
        assert.equal(held.editor, true);
        assert.equal(held.mirror, true);
        assert.notEqual(held.state, "saved");
        report.logicalDraft = held;
      } finally { await page.evaluate(() => window.srl16ClearFault()); }
      await page.locator("#editor").fill(retryText + " — retry");
      const retried = await waitRecord(value => value.note.body === retryText + " — retry");
      assert.ok(retried.note.revision > before.note.revision);
      assert.deepEqual(retried.attachments, before.attachments);
      current = retried;
      return { injected: "QuotaExceededError", preservedRevision: before.note.revision,
        retriedRevision: retried.note.revision, ...report.logicalDraft };
    });
    if (process.argv.includes("--attachment-fault")) {
      await control("CG-04 injected second attachment failure rolls back entire batch", async () => {
        await choose(page, target.id);
        const before = await persisted();
        await page.evaluate(id => {
          const put = IDBObjectStore.prototype.put;
          window.srl16AttachmentPuts = 0;
          IDBObjectStore.prototype.put = function(row, ...args) {
            if (this.name === "attachments" && row?.memoId === id &&
                String(row.fileName).startsWith("srl16-fault-")) {
              window.srl16AttachmentPuts++;
              if (window.srl16AttachmentPuts === 2) throw new DOMException("Synthetic second attachment",
                "QuotaExceededError");
            }
            return put.call(this, row, ...args);
          };
          window.srl16ResetAttachmentPuts = () => { IDBObjectStore.prototype.put = put; };
        }, target.id);
        const batch = ["a", "b"].map(letter => ({
          name: "srl16-fault-" + letter + ".gif", mimeType: "image/gif", buffer: gif,
        }));
        let failure;
        try {
          await page.locator("#attachmentInput").setInputFiles(batch);
          await page.waitForFunction(() => window.srl16AttachmentPuts === 2 &&
            document.querySelector("#attachmentStatus").classList.contains("error"));
          failure = await page.locator("#attachmentStatus").textContent();
          assert.deepEqual(await persisted(), before);
        } finally {
          await page.evaluate(() => window.srl16ResetAttachmentPuts());
        }
        await page.locator("#attachmentInput").setInputFiles(batch);
        const retried = await waitRecord(value => value.attachments.length === before.attachments.length + 2);
        assert.deepEqual(retried.note, before.note);
        return { failure, firstWriteQueued: true, partialAttachments: 0, retriedAttachments: 2,
          firstVerifiedBytes: retried.attachments.find(a => a.fileName === batch[0].name)?.blob.sha256 };
      });
    }
    await control("CF-06 ordinary browser close/reopen and re-edit", async () => {
      const expected = await persisted();
      await context.close();
      context = await start();
      [page] = context.pages();
      reader = await observer(context, server.origin);
      await ready(page, url);
      assert.deepEqual(await persisted(), expected);
      await choose(page, target.id);
      const next = await edit(page, reader, target.name, target.id, noteText + " reopen");
      return { before: expected.note.revision, after: next.note.revision, attachment: next.attachments[0].blob.sha256 };
    });
    await control("BZ-CF-07 actual offline Service Worker restart", async () => {
      const expected = await persisted();
      await page.locator("#settingsBtn").click();
      await page.locator("#prepareOfflineBtn").click();
      await page.waitForFunction(() => document.querySelector("#offlinePreparationStatus").dataset.ready === "true",
        null, { timeout: 35000 });
      await context.close();
      context = await start();
      [page] = context.pages();
      reader = await observer(context, server.origin);
      await context.setOffline(true);
      const response = await page.goto(url, { waitUntil: "commit" });
      assert.equal(response.fromServiceWorker(), true);
      await page.locator("#appStartupGuard").waitFor({ state: "hidden", timeout: 18000 });
      await choose(page, target.id);
      assert.equal(await page.locator("#editor").inputValue(), expected.note.body);
      assert.deepEqual(await persisted(), expected);
      return { worker: "actual", reloadPreservedRevision: expected.note.revision };
    });
  } catch (error) {
    report.error = error.stack;
  } finally {
    report.finished = new Date().toISOString();
    report.status = !report.error && report.cases.every(row => row.status === "PASS") ? "PASS" : "PARTIAL";
    await context?.close().catch(() => {});
    await Promise.allSettled([server.close(), proxy.close()]);
    await fs.writeFile(path.join(directory, "results.json"), JSON.stringify(report, null, 2) + "\n");
    console.log(report.runId, report.status, report.cases.map(c => [c.id, c.status]));
    if (report.status !== "PASS") process.exitCode = 1;
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
