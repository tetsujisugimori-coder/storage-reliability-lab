"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const fs = require("node:fs/promises");
const path = require("node:path");
const { TRIAL, sha, startServer, startDenyProxy, observer, inspect, manuscript,
  ready, edit, attachGif, gif, choose, eventually } = require("../mr11-kit/browser-kit.cjs");

const driver = process.env.MR11_PLAYWRIGHT_MODULE || "playwright";
const { chromium } = require(driver);
const output = path.resolve(__dirname, "runs");
const app = path.resolve(process.env.FK_MEMO_ROOT || path.join(__dirname, "memo-489"));
const fixture = path.resolve(__dirname, "..", "fixtures", "472");
const port = Number(process.env.FK_MEMO_PORT || 48732);
const label = process.env.FK_MEMO_RELEASE || "489";
const gitRoot = path.resolve(process.env.FK_GIT_ROOT || path.join(__dirname, "..", "memo-fb-fq"));
const fixedHead = process.env.FK_MEMO_HEAD || "df6ae9399ba2a0af7120d4224fdda5482a043faf";
const controlHead = "2b53f2a64eacae9cd2a011822dd26da9e1f75a59";
const testId = "sr22-stage-fk-document";
const initial = { title: "FK synthetic title", body: "FK synthetic original manuscript." };
const keyAssets = ["app.js", "index.html", "daily-trial-context.js", "backup-workspace/trial-storage.js",
  "backup-workspace/cycle17-migration.js", "backup-workspace/storage.js"];
const caseFilter = process.argv.find((arg) => arg.startsWith("--cases="))?.slice(8).split(",");
const failures = [];
const expectedStubs = new Set([
  "https://cdn.jsdelivr.net/npm/katex@0.16.22/dist/katex.min.css",
  "https://cdn.jsdelivr.net/npm/@highlightjs/cdn-assets@11.11.1/highlight.min.js",
  "https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.min.js",
  "https://cdn.jsdelivr.net/npm/katex@0.16.22/dist/katex.min.js",
  "https://cdn.jsdelivr.net/npm/mathjs@15.2.0/lib/browser/math.js",
]);

function git(...args) {
  return execFileSync("git", ["-c", "safe.directory=" + gitRoot.replaceAll("\\", "/"), "-C", gitRoot, ...args],
    { encoding: "utf8" }).trim();
}

async function identity(root, head) {
  const files = {};
  for (const item of keyAssets) {
    const file = path.join(root, item);
    const blob = git("rev-parse", head + ":" + item);
    assert.equal(git("hash-object", "--no-filters", file), blob);
    files[item] = sha(await fs.readFile(file));
  }
  return { head, tree: git("show", "-s", "--format=%T", head), files };
}

async function openFixture(page, server, { protectedOrigin, withAttachment, id = testId } = {}) {
  const current = await ready(page, server.origin + TRIAL);
  assert.equal(await page.evaluate(() => Boolean(MemoNexusDailyTrial.protectedOrigin)), Boolean(protectedOrigin));
  await page.evaluate(async ({ title, body, id }) => { await createNote(title, body, { id }); }, { ...initial, id });
  await choose(page, id);
  const info = { ...current, id };
  if (withAttachment) {
    const observerPage = await observer(page.context(), server.origin);
    await attachGif(page, observerPage, info);
    await observerPage.close();
  }
  return info;
}

async function downloadZip(page) {
  const downloading = page.waitForEvent("download");
  await page.evaluate(() => downloadMarkdownZip());
  const download = await downloading;
  assert.equal(await download.failure(), null);
  return fs.readFile(await download.path());
}

async function readback(page) {
  const button = page.locator("#editorRescueCheckStoredBtn");
  const status = page.locator("#editorRescueStoredStatus");
  if (!await button.isVisible()) {
    await page.locator("#browserSaveStatusBtn").click();
  }
  await button.click();
  await page.waitForFunction(() => document.querySelector("#editorRescueStoredStatus").textContent.startsWith("今回の読戻し"));
  return status.textContent();
}

async function mutateOne(page, dbName, storeName, id, change) {
  await page.evaluate(({ dbName, storeName, id, change }) => new Promise((resolve, reject) => {
    const open = indexedDB.open(dbName);
    open.onupgradeneeded = () => open.transaction.abort();
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const database = open.result;
      const tx = database.transaction(storeName, "readwrite");
      const store = tx.objectStore(storeName);
      const read = store.get(id);
      read.onsuccess = () => {
        const row = read.result;
        if (!row) return tx.abort();
        if (change.body !== undefined) row.body = change.body;
        if (Array.isArray(change.bytes)) {
          row.blob = new Blob([Uint8Array.from(change.bytes)], { type: row.blob.type });
          row.size = row.blob.size;
        }
        store.put(row);
      };
      tx.oncomplete = () => { database.close(); resolve(); };
      tx.onabort = () => { database.close(); reject(tx.error || new Error("Synthetic fault transaction aborted")); };
    };
  }), { dbName, storeName, id, change });
}

async function latest(page, info) {
  return manuscript(await inspect(page, info.name), info.id);
}

async function pauseAttachmentHash(page) {
  await page.evaluate(() => {
    const original = Blob.prototype.arrayBuffer;
    Blob.prototype.arrayBuffer = async function (...args) {
      if (this.type === "image/gif" && !globalThis.fkReleaseHash) {
        await new Promise((release) => {
          globalThis.fkReleaseHash = release;
          console.info("FK hash paused");
        });
      }
      return original.apply(this, args);
    };
  });
}

async function verifyFaults({context, target}) {
  const page = context.pages()[0];
  const reader = await observer(context, target.origin);
  const info = await openFixture(page, target, { protectedOrigin: true, withAttachment: true });
  const baseline = await latest(reader, info);
  assert.equal(baseline.attachments[0].blob.sha256, sha(gif));
  const before = await readback(page);
  assert.match(before, /本文・タイトル 一致.*添付 1件一致/);
  const newBody = "FK body committed on another client only.";
  await mutateOne(reader, info.name, "notes", info.id, { body: newBody });
  const bodyOnly = await latest(reader, info);
  assert.equal(bodyOnly.note.revision, baseline.note.revision);
  assert.equal(bodyOnly.note.body, newBody);
  assert.deepEqual(bodyOnly.attachments, baseline.attachments);
  const bodyStatus = await readback(page);
  assert.match(bodyStatus, /本文・タイトル 不一致.*添付 1件一致/);
  await mutateOne(reader, info.name, "notes", info.id, { body: baseline.note.body });
  const asset = baseline.attachments[0];
  const bigger = Buffer.concat([gif, Buffer.from([0])]);
  await mutateOne(reader, info.name, "attachments", asset.id, { bytes: [...bigger] });
  const attachmentStatus = await readback(page);
  assert.match(attachmentStatus, /本文・タイトル 一致.*添付 不一致または欠損/);
  const changed = Buffer.from(gif);
  changed[20] ^= 1;
  await mutateOne(reader, info.name, "attachments", asset.id, { bytes: [...changed] });
  const sameSize = await latest(reader, info);
  assert.deepEqual(sameSize.note, baseline.note);
  assert.equal(sameSize.attachments[0].blob.size, asset.blob.size);
  assert.equal(sameSize.attachments[0].blob.type, asset.blob.type);
  assert.equal(sameSize.attachments[0].blob.sha256, sha(changed));
  assert.notEqual(sameSize.attachments[0].blob.sha256, asset.blob.sha256);
  const sameSizeStatus = await readback(page);
  assert.match(sameSizeStatus, /本文・タイトル 一致.*添付 不一致または欠損/);
  await mutateOne(reader, info.name, "attachments", asset.id, { bytes: [...gif] });
  assert.deepEqual(await latest(reader, info), baseline);
  const paused = page.waitForEvent("console", { predicate: (event) => event.text() === "FK hash paused" });
  await pauseAttachmentHash(page);
  await page.locator("#editorRescueCheckStoredBtn").click();
  await paused;
  const bodyAfterCheck = baseline.note.body + "\nFK newer edit during verification.";
  await page.locator("#editor").fill(bodyAfterCheck);
  const ended = await eventually(() => latest(reader, info), (draft) => draft.note.body === bodyAfterCheck);
  await page.evaluate(() => globalThis.fkReleaseHash());
  const stale = await page.locator("#editorRescueStoredStatus").textContent();
  assert.match(stale, /未確認|もう一度照合/);
  const confirmed = await readback(page);
  assert.match(confirmed, /本文・タイトル 一致.*添付 1件一致/);
  return { before, bodyStatus, attachmentStatus, sameSizeStatus, stale, confirmed,
    baseline, bodyOnly, sameSize, ended };
}

async function productSafety({ context, target, legacy }) {
  const page = context.pages()[0];
  const old = await context.newPage();
  const reader = await observer(context, target.origin);
  const oldReader = await observer(context, legacy.origin);
  const primary = await openFixture(page, target, { protectedOrigin: true, withAttachment: true });
  const previous = await openFixture(old, legacy, { withAttachment: true });
  const oldZip = await downloadZip(old);
  const ownZip = await downloadZip(page);
  const written = await edit(page, reader, primary.name, primary.id, "FK protected later content.");
  const legacyResult = await edit(old, oldReader, previous.name, previous.id, "FK ordinary old save.");
  assert.deepEqual(await latest(reader, primary), written);
  const attempts = [];
  for (const [filename, bytes] of [["old-product.zip", oldZip], ["same-id-earlier.zip", ownZip]]) {
    await page.locator("#importMarkdownZipInput").setInputFiles({ name: filename, mimeType: "application/zip", buffer: bytes });
    const dialog = page.locator("#backupPreviewDialog");
    await dialog.waitFor({ state: "visible" });
    const result = await page.evaluate((id) => ({
      history: activeBackupPreview.plan.historyStatus,
      decision: activeBackupPreview.plan.noteDecisions.find((entry) => entry.id === id)?.kind,
    }), primary.id);
    const enabled = await page.locator("#confirmBackupPreviewBtn").isEnabled();
    assert.ok(["skip", "keep"].includes(result.decision) || result.history !== "verified");
    assert.equal(enabled, false);
    assert.deepEqual(await latest(reader, primary), written);
    await page.locator("#cancelBackupPreviewBtn").click();
    attempts.push({ filename, sha256: sha(bytes), enabled, ...result });
  }
  const competitor = await context.newPage();
  await ready(competitor, target.origin + TRIAL);
  await choose(competitor, primary.id);
  const sections = ["FK first tab unsaved", "FK second tab unsaved"];
  await Promise.all([page, competitor].map((target, i) => target.locator("#editor").fill(sections[i])));
  const race = await eventually(async () => {
    const snapshot = await inspect(reader, primary.name);
    return { note: manuscript(snapshot, primary.id), candidates: snapshot.stores["note-conflicts"] };
  }, ({ note, candidates }) => sections.includes(note.note.body)
    && candidates.some((item) => item.noteId === primary.id && sections.includes(item.body) && item.body !== note.note.body));
  assert.equal(race.note.note.revision, written.note.revision + 1);
  return { primary, previous, written, legacyResult, attempts, race };
}

async function holdRealNotePut(page, noteId, body) {
  const staged = page.waitForEvent("console", { predicate: (event) => event.text() === "FK product put queued" });
  await page.evaluate(({ noteId, body }) => {
    const realPut = IDBObjectStore.prototype.put;
    globalThis.fkKeepTransactionOpen = true;
    IDBObjectStore.prototype.put = function (value, ...args) {
      const operation = realPut.call(this, value, ...args);
      if (this.name === "notes" && value?.id === noteId && value.body === body) {
        const keepActive = () => {
          if (globalThis.fkKeepTransactionOpen) this.get(noteId).onsuccess = keepActive;
        };
        keepActive();
        console.info("FK product put queued");
      }
      return operation;
    };
  }, { noteId, body });
  await page.locator("#editor").fill(body);
  await staged;
}

async function stopOwnedBrowser(context, expectedDirectory) {
  const cdp = await context.browser().newBrowserCDPSession();
  const commandLine = (await cdp.send("Browser.getBrowserCommandLine")).arguments;
  const flag = commandLine.find((argument) => argument.startsWith("--user-data-dir="));
  assert.ok(flag);
  assert.equal(path.resolve(flag.slice("--user-data-dir=".length)), path.resolve(expectedDirectory));
  const { processInfo } = await cdp.send("SystemInfo.getProcessInfo");
  const browser = processInfo.filter(({ type }) => type === "browser");
  assert.equal(browser.length, 1);
  const [{ id }] = browser;
  assert.ok(Number.isSafeInteger(id) && id > 0 && id !== process.pid);
  const stopped = context.waitForEvent("close", { timeout: 12000 });
  process.kill(id, "SIGKILL");
  await stopped;
  return id;
}

async function processSafety({ context, target, launch, profileDir }) {
  const appPage = context.pages()[0];
  const reader = await observer(context, target.origin);
  const info = await openFixture(appPage, target, { protectedOrigin: true, withAttachment: true });
  const offlineBody = "FK normal autosave during a synthetic browser network disconnect.";
  await holdRealNotePut(appPage, info.id, offlineBody);
  await context.setOffline(true);
  assert.equal(await appPage.evaluate(() => navigator.onLine), false);
  await appPage.evaluate(() => { globalThis.fkKeepTransactionOpen = false; });
  const before = await eventually(() => latest(reader, info), (record) => record.note.body === offlineBody);
  await context.setOffline(false);

  const uncommittedBody = "FK application save interrupted inside its IndexedDB transaction.";
  await holdRealNotePut(appPage, info.id, uncommittedBody);
  const killedBefore = await stopOwnedBrowser(context, profileDir);
  let restarted = await launch("FK-CRASH");
  try {
    const afterStop = await observer(restarted, target.origin);
    const readBeforeCommit = await latest(afterStop, info);
    assert.deepEqual(readBeforeCommit, before);
    const fresh = restarted.pages()[0];
    await ready(fresh, target.origin + TRIAL);
    await choose(fresh, info.id);
    if (!await fresh.locator("#editor").isEditable()) {
      await fresh.locator("[data-memo-conflict-resume]").click();
    }
    const committed = await edit(fresh, afterStop, info.name, info.id, "FK committed before abrupt exit.");
    const killedAfter = await stopOwnedBrowser(restarted, profileDir);
    restarted = await launch("FK-CRASH");
    const afterCommit = await observer(restarted, target.origin);
    const readAfterCommit = await latest(afterCommit, info);
    assert.deepEqual(readAfterCommit, committed);
    return { before, readBeforeCommit, committed, readAfterCommit, killedBefore, killedAfter,
      network: "Browser offline was effective before releasing actual IndexedDB transaction. Physical path and filesystem fault not exercised." };
  } finally { await restarted.close().catch(() => {}); }
}

async function transferSafety({ context, target, source }) {
  const sourcePage = context.pages()[0];
  const sourceReader = await observer(context, source.origin);
  const sourceInfo = await openFixture(sourcePage, source, { withAttachment: true });
  // A real full source capture requires a witnessed tombstone, which is produced
  // through the normal product paths in this fresh synthetic source only.
  await downloadZip(sourcePage);
  const deletedId = "sr22-stage-fk-permanent-deletion";
  sourcePage.on("dialog", async (dialog) => {
    if (dialog.type() === "confirm" && /1件を(ゴミ箱へ移動|完全に削除)/.test(dialog.message())) await dialog.accept();
    else await dialog.dismiss();
  });
  await sourcePage.evaluate(async (id) => {
    await createNote("FK disposable deletion control", "Synthetic deletion history specimen.", { id });
    await moveMemosToTrash([id]);
    await permanentlyDeleteMemos([id]);
  }, deletedId);
  await choose(sourcePage, sourceInfo.id);
  const sourceBefore = await latest(sourceReader, sourceInfo);
  assert.ok(sourceBefore.tombstones.some((record) => record.noteId === deletedId));
  await sourcePage.close();
  const capture = await context.newPage();
  const targetPage = await context.newPage();
  await capture.goto(source.origin + TRIAL + "backup-workspace/index.html");
  await targetPage.goto(target.origin + TRIAL + "backup-workspace/index.html");
  await Promise.all([capture, targetPage].map((page) => page.waitForFunction(() =>
    typeof globalThis.MemoNexusSnapshotLock?.capture === "function")));
  const ticket = await targetPage.evaluate(async () => {
    const product = await import("./storage.js");
    const workspace = await product.openWorkspace();
    try { return await product.requestEditorTransfer(workspace); }
    finally { workspace.close(); }
  });
  async function captureSource(ticket) {
    await capture.waitForFunction(async () => !(await navigator.locks.query()).held
      .some((lock) => lock.name === "memo-nexus-state-capture-v1"));
    const bytes = await capture.evaluate(async (ticket) => {
      const product = await import("./storage.js");
      const archive = await product.readSource(true, async () => true, ticket);
      if (archive.kind !== "complete") throw new Error("Original fixture did not make a complete capture");
      return [...new Uint8Array(await archive.file.arrayBuffer())];
    }, ticket);
    return { bytes, digest: sha(Buffer.from(bytes)) };
  }
  const original = await captureSource(ticket);
  const isolated = await targetPage.evaluate(async ({ packet, ticket }) => {
    const product = await import("./storage.js");
    const workspace = await product.openWorkspace();
    try {
      const file = new Blob([Uint8Array.from(packet.bytes)]);
      const pending = await product.previewTransfer(workspace, file, ticket, packet.digest);
      await product.checkpoint(workspace, pending);
      return (await product.commit(workspace, pending, true)).status;
    } finally { workspace.close(); }
  }, { packet: original, ticket });
  assert.equal(isolated, "COMMITTED");
  await targetPage.goto(target.origin + TRIAL + "backup-workspace/trial.html");
  await targetPage.waitForFunction(() => typeof globalThis.MemoNexusDailyTrial?.requireReference === "function");
  const plan = await targetPage.evaluate(async () => (await import("./trial-storage.js")).prepareTransferredEditor());
  assert.equal(plan.phase, "prepared");
  const reread = await captureSource(plan.recheckTicket);
  const targetReader = await observer(context, target.origin);
  const bank = { name: plan.bank, id: sourceInfo.id };
  const candidate = await latest(targetReader, bank);
  assert.equal(candidate.note.body, sourceBefore.note.body);
  assert.equal(candidate.attachments[0].blob.sha256, sourceBefore.attachments[0].blob.sha256);
  async function tryActivate() {
    return targetPage.evaluate(async ({ plan, record }) => {
      try {
        const { commitTransferredEditor } = await import("./trial-storage.js");
        const result = await commitTransferredEditor(plan, new Blob([Uint8Array.from(record.bytes)]), record.digest, true);
        return { success: true, result };
      } catch (error) { return { success: false, message: error.message }; }
    }, { plan, record: reread });
  }
  const validCapture = await tryActivate();
  assert.equal(validCapture.success, false);
  assert.match(validCapture.message, /^HOLD:.*書込みを確定完了まで遮断する証明/);
  const changed = Buffer.from(gif);
  changed[20] ^= 1;
  const asset = candidate.attachments[0];
  await mutateOne(targetReader, bank.name, "attachments", asset.id, { bytes: [...changed] });
  const rereadChanged = await latest(targetReader, bank);
  assert.equal(rereadChanged.attachments[0].blob.size, asset.blob.size);
  assert.notEqual(rereadChanged.attachments[0].blob.sha256, asset.blob.sha256);
  const staleCandidateProof = await tryActivate();
  assert.equal(staleCandidateProof.success, false);
  assert.match(staleCandidateProof.message, /全件照合が一致しません/);
  const phase = await targetPage.evaluate(async () => (await MemoNexusDailyTrial.requireReference()).transfer.phase);
  assert.equal(phase, "prepared");
  const fresh = await context.newPage();
  await fresh.goto(target.origin + TRIAL);
  await fresh.waitForFunction(() => document.querySelector("#appStartupMessage")?.textContent.includes("移行中"));
  assert.equal(await fresh.locator("#editor").isVisible(), false);
  assert.deepEqual(await latest(sourceReader, sourceInfo), sourceBefore);
  return { phase, originalSha256: original.digest, recheckSha256: reread.digest, validCapture,
    staleCandidateProof, candidateBefore: candidate.sha256, candidateChanged: rereadChanged.sha256,
    editorBlocked: true, sourceUnchanged: sourceBefore.sha256 };
}

async function main() {
  await fs.mkdir(output, { recursive: true });
  const folder = await fs.mkdtemp(path.join(output, "FK-browser-"));
  const logfile = path.join(folder, "results.json");
  const evidence = { spec: "SRL22-FK-WINDOWS/1", runId: path.basename(folder),
    startedAt: new Date().toISOString(), node: process.version,
    playwright: require(path.join(path.dirname(require.resolve(driver)), "package.json")).version,
    label, cases: [], served: [], blocked: [], resourceStubs: [] };
  const publish = () => fs.writeFile(logfile, JSON.stringify(evidence, null, 2) + "\n");
  console.log(evidence.runId);
  const resources = [];
  try {
    evidence.target = await identity(app, fixedHead);
    evidence.legacy = { head: controlHead, tree: "c8eb0e3cd7e0a4ea867938cbf8e05a11092664e2",
      appSha256: sha(await fs.readFile(path.join(fixture, "app.js"))) };
    assert.equal(evidence.legacy.appSha256, "1870dceb45225e08a11254aa4ca728ccd9a8d3ce0f9a72b7749558aeb54466c4");
    const legacy = await startServer({ legacy: fixture }, "legacy", evidence.served);
    resources.push(legacy);
    const target = await startServer({ target: app }, "target", evidence.served, { port });
    resources.push(target);
    const source = await startServer({ source: app }, "source", evidence.served);
    resources.push(source);
    evidence.origins = { target: target.origin, legacy: legacy.origin, source: source.origin };
    const allowed = new Set(Object.values(evidence.origins));
    const proxy = await startDenyProxy(evidence.blocked, allowed);
    resources.push(proxy);
    async function launch(name) {
      const profile = path.join(folder, name);
      const context = await chromium.launchPersistentContext(profile, {
        headless: true, ...(process.env.FK_BROWSER === "edge" ? { channel: "msedge" } : {}),
        chromiumSandbox: true, serviceWorkers: "block", acceptDownloads: true,
        proxy: { server: proxy.url, bypass: "<-loopback>" }, viewport: { width: 1320, height: 900 },
        args: ["--no-first-run", "--disable-background-networking", "--disable-sync", "--enable-automation"],
        timeout: 20000,
      });
      context.setDefaultTimeout(18000);
      await context.route("**/*", (route) => {
        const url = new URL(route.request().url());
        if (allowed.has(url.origin)) return route.continue();
        if (expectedStubs.has(url.href)) {
          evidence.resourceStubs.push(url.href);
          return route.fulfill({ status: 200, contentType: url.pathname.endsWith(".css") ? "text/css" : "application/javascript", body: "" });
        }
        evidence.blocked.push({ via: "route", origin: url.origin });
        return route.abort();
      });
      return context;
    }
    async function record(id, work) {
      if (caseFilter && !caseFilter.includes(id)) return;
      const startedAt = new Date().toISOString();
      let context;
      try {
        context = await launch(id);
        const session = await context.newCDPSession(context.pages()[0]);
        const browser = await session.send("Browser.getVersion");
        await session.detach();
        const result = await work({ context, target, legacy, source, launch, profileDir: path.join(folder, id) });
        evidence.cases.push({ id, startedAt, status: "PASS", browser, result });
      } catch (error) {
        evidence.cases.push({ id, startedAt, status: "FAIL", error: error.stack });
        failures.push(id);
      } finally {
        await context?.close().catch(() => {});
        console.log(id, evidence.cases.at(-1).status);
        await publish();
      }
    }
    await record("FK-PRODUCT", productSafety);
    await record("FK-READBACK", verifyFaults);
    await record("FK-CRASH", processSafety);
    await record("FK-TRANSFER", transferSafety);
  } catch (error) {
    evidence.fatal = error.stack;
    failures.push("infrastructure");
  } finally {
    for (const resource of resources.reverse()) await resource.close();
    evidence.endedAt = new Date().toISOString();
    await publish();
    console.log(logfile);
  }
  if (failures.length) process.exitCode = 1;
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
