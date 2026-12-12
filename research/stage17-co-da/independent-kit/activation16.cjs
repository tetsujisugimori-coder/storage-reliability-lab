"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { startServer, startDenyProxy, observer, inspect, ready, edit, choose, attachGif, sha, TRIAL } =
  require("./browser-kit.cjs");
const driver = process.env.MR11_PLAYWRIGHT_MODULE || "playwright";
const { chromium } = require(driver);
const base = path.join(__dirname, "..", "local-only");
const candidate = path.resolve(base, process.env.MR16_CANDIDATE || "baseline");
const primaryId = "SRL16-CA-CB-CC/1";
const storeNames = ["notes", "collections", "tags", "attachments", "note-conflicts", "note-tombstones"];
const workspace = "backup-workspace/index.html";

async function isolated(context, origin) {
  const page = await context.newPage();
  await page.goto(origin + TRIAL + workspace);
  const ticket = await page.evaluate(async () => {
    const api = await import("./storage.js");
    const db = await api.openWorkspace();
    try { return await api.requestEditorTransfer(db); }
    finally { db.close(); }
  });
  return { page, ticket };
}

async function sourceCapture(pickup, ticket) {
  await pickup.waitForFunction(async () => !(await navigator.locks.query()).held
    .some(lock => lock.name === "memo-nexus-state-capture-v1"));
  const bytes = Buffer.from(await pickup.evaluate(async request => {
    const api = await import("./storage.js");
    const pack = await api.readSource(true, async () => true, request);
    return Array.from(new Uint8Array(await pack.file.arrayBuffer()));
  }, ticket));
  return { ticket, bytes: [...bytes], digest: sha(bytes) };
}

async function startIsolation(page, pack, commit) {
  return page.evaluate(async ({ pack, commit }) => {
    const api = await import("./storage.js");
    const db = await api.openWorkspace();
    try {
      const file = new Blob([Uint8Array.from(pack.bytes)]);
      const plan = await api.previewTransfer(db, file, pack.ticket, pack.digest);
      await api.checkpoint(db, plan);
      return commit ? await api.commit(db, plan, true) : await api.currentWorkspace(db);
    } finally { db.close(); }
  }, { pack, commit });
}

async function editorBlocked(context, target) {
  const page = await context.newPage();
  try {
    await page.goto(target.origin + TRIAL);
    await page.waitForFunction(() => !document.querySelector("#appStartupGuard").hidden &&
      /保護試験DBへ移行中/.test(document.querySelector("#appStartupGuard").textContent));
    assert.equal(await page.locator("#editor").isVisible(), false);
  } finally {
    await page.close();
  }
}

async function prepare(page, origin) {
  await page.goto(origin + TRIAL + "backup-workspace/trial.html");
  return page.evaluate(async () => (await import("./trial-storage.js")).prepareTransferredEditor());
}

async function apply(page, plan, pack, approve) {
  return page.evaluate(async ({ plan, pack, approve }) => {
    const { commitTransferredEditor } = await import("./trial-storage.js");
    return commitTransferredEditor(plan, new Blob([Uint8Array.from(pack.bytes)]), pack.digest, approve);
  }, { plan, pack, approve });
}

async function checkRetainedTheme(page) {
  const isDark = () => page.evaluate(() => document.body.classList.contains("dark"));
  assert.equal(await isDark(), true, "transfer retains dark theme at editor startup");
  await page.locator("#settingsBtn").click();
  await page.locator("#settingsDialog").waitFor({ state: "visible" });
  assert.equal(await isDark(), true, "opening settings preserves the migrated theme");
  await page.locator("#closeSettingsBtn").click();
  await page.locator("#settingsDialog").waitFor({ state: "hidden" });
}

async function writeThroughLegacy(context, source, sourceRead, dbName, body) {
  source.deploy("old");
  const legacy = await context.newPage();
  try {
    const legacyInfo = await ready(legacy, source.origin);
    assert.equal(legacyInfo.name, dbName);
    await legacy.locator("#newBtn").click();
    await legacy.waitForFunction(id => currentId !== id, legacyInfo.id);
    const id = await legacy.evaluate(() => currentId);
    const result = await edit(legacy, sourceRead, dbName, id, body, "Old writer changed this");
    return { id, hash: result.sha256 };
  } finally {
    await legacy.close();
    source.deploy("source");
  }
}

async function abortActivationReceipt(page, plan, pack) {
  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add = function (value, key) {
      const request = original.call(this, value, key);
      const tx = this.transaction;
      if (this.name === "control" && key === "protected-editor-activation-v1" && value.phase === "active") {
        request.addEventListener("success", () => {
          globalThis.__sr16CutoverAborted = {
            event: "activation receipt write request success", durability: tx.durability, mode: tx.mode,
            objectStores: [...tx.objectStoreNames].sort(),
          };
          tx.abort();
        }, { once: true });
      }
      return request;
    };
  });
  await assert.rejects(apply(page, plan, pack, true));
  const reached = await page.evaluate(() => globalThis.__sr16CutoverAborted);
  assert.deepEqual(reached, {
    event: "activation receipt write request success", durability: "strict", mode: "readwrite",
    objectStores: ["checkpoints", "control", "generations"],
  });
  return reached;
}

async function inspectCutover(reader, ticket) {
  return reader.evaluate(async (ticket) => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open("memo-nexus-isolated-restore-v1");
      request.onupgradeneeded = () => request.transaction.abort();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      const tx = db.transaction(["control", "checkpoints"], "readonly");
      const control = tx.objectStore("control");
      const phase = control.get("protected-editor-transfer-v1");
      const receipt = control.get("protected-editor-activation-v1");
      const retained = tx.objectStore("checkpoints").get("protected-source-check:" + ticket);
      return await new Promise((resolve, reject) => {
        tx.oncomplete = () => resolve({ phase: phase.result ?? null, receipt: receipt.result ?? null,
          recheckRetained: retained.result instanceof ArrayBuffer });
        tx.onabort = () => reject(tx.error);
      });
    } finally {
      db.close();
    }
  }, ticket);
}

async function main() {
  const git = (...args) => execFileSync("git", ["-c", "safe.directory=" + candidate.replaceAll("\\", "/"),
    "-C", candidate, ...args], { encoding: "utf8" }).trim();
  const faultCase = process.argv.includes("--abort-cutover");
  const lateCase = process.argv.includes("--late-source-write");
  const expectHold = process.argv.includes("--expect-cutover-hold");
  if (expectHold && !lateCase) throw Error("The fixed negative replay requires --late-source-write");
  const report = { specification: primaryId, startedAt: new Date().toISOString(), cases: [],
    reviewerScenario: lateCase ? "unmodified old writer changes source after valid recapture" :
      faultCase ? "separate reviewer strict cutover abort and theme persistence" : "separate reviewer theme and normal cutover",
    candidateHead: git("rev-parse", "HEAD"), candidateTree: git("rev-parse", "HEAD^{tree}"),
    trackedStatus: git("status", "--porcelain", "-uno"), node: process.version,
    sourceBase: "477", sourceDriftControl: "472", productFiles: {}, browser: [], requests: [] };
  for (const name of ["app.js", "daily-trial-context.js", "backup-workspace/storage.js",
    "backup-workspace/trial-storage.js", "backup-workspace/trial-page.js"])
    report.productFiles[name] = sha(await fs.readFile(path.join(candidate, name)));
  const dir = await fs.mkdtemp(path.join(base, "activation-"));
  report.runId = path.basename(dir);
  const resources = [];
  const browsers = [];
  const pass = (name, data) => report.cases.push({ name, status: "PASS", ...data });
  try {
    const roots = { source: path.join(base, "fixtures", "477"), old: path.join(base, "fixtures", "472"), candidate };
    const source = await startServer(roots, "source", report.requests);
    resources.push(source);
    const target = await startServer(roots, "candidate", report.requests, { port: 48722 });
    resources.push(target);
    report.origins = [source.origin, target.origin];
    const allowed = new Set(report.origins);
    const proxy = await startDenyProxy([], allowed);
    resources.push(proxy);
    async function launch(profile) {
      const context = await chromium.launchPersistentContext(path.join(dir, profile), {
        channel: "msedge", headless: true, chromiumSandbox: true, serviceWorkers: "block",
        proxy: { server: proxy.url, bypass: "<-loopback>" }, viewport: { width: 1280, height: 900 },
        args: ["--no-first-run", "--disable-background-networking", "--disable-quic", "--disable-sync",
          "--disable-gpu", "--disable-software-rasterizer",
          "--disable-features=msImplicitSignin,msSingleSignOnOSForPrimaryAccount,msEdgeAccountConsistency"],
        timeout: 18000,
      });
      browsers.push(context);
      context.setDefaultTimeout(18000);
      const firstPage = context.pages()[0] || await context.newPage();
      const cdp = await context.newCDPSession(firstPage);
      report.browser.push(await cdp.send("Browser.getVersion"));
      await context.route("**/*", route => {
        const url = new URL(route.request().url());
        if (allowed.has(url.origin)) return route.continue();
        if (url.hostname === "cdn.jsdelivr.net" || url.hostname === "fonts.googleapis.com")
          return route.fulfill({ status: 200, contentType: url.pathname.endsWith(".css") ||
            url.hostname === "fonts.googleapis.com" ? "text/css" : "application/javascript", body: "" });
        return route.abort();
      });
      return context;
    }
    let context = await launch("primary-profile");
    const [editor] = context.pages();
    let sourceRead = await observer(context, source.origin);
    const info = await ready(editor, source.origin);
    const content = "SRL16 ordinary editor migration sample";
    await edit(editor, sourceRead, info.name, info.id, content, "SRL16 title");
    await attachGif(editor, sourceRead, info);
    await editor.evaluate(async () => {
      const tx = db.transaction(["notes", "collections", "tags", "note-conflicts"], "readwrite");
      const now = new Date(1700000000000).toISOString();
      const collection = { id: "sr16-parent", name: "Synthetic parent", parentId: null, sortOrder: 10,
        isSystem: false, createdAt: now, updatedAt: now };
      tx.objectStore("collections").add(collection);
      tx.objectStore("collections").add({ ...collection, id: "sr16-child", name: "Synthetic child", parentId: collection.id });
      tx.objectStore("tags").add({ id: "sr16", color: "#0000ff" });
      const committed = { id: "sr16-conflict-note", title: "Synthetic committed", body: "Other committed note",
        createdAt: now, updatedAt: now, bodyUpdatedAt: now, revision: 5, collectionId: "sr16-child", tags: ["sr16"] };
      tx.objectStore("notes").add(committed);
      const conflict = MemoNexusNoteConflictStore.conflictRecords(
        { ...committed, body: "Synthetic unaccepted conflict" }, committed, committed, "sr16-conflict", "sr16-owner");
      for (const row of Object.values(conflict)) tx.objectStore("note-conflicts").add(row);
      await new Promise((resolve, reject) => {
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
      });
    });
    await editor.close();
    await sourceRead.evaluate(async ({ name, id, title }) => {
      localStorage.setItem("memo-nexus-theme", "dark");
      localStorage.setItem("memo-nexus-current-draft", JSON.stringify({ id, title, body: "SRL16 retained draft" }));
      const handle = await new Promise((resolve, reject) => {
        const request = indexedDB.open(name);
        request.onupgradeneeded = () => request.transaction.abort();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      try {
        const tx = handle.transaction(["local-config", "note-tombstones"], "readwrite");
        const row = { noteId: "sr16-deleted", schemaVersion: 1, deletionId: "sr16-deletion",
          deletedAt: new Date(1700000000000).toISOString() };
        tx.objectStore("note-tombstones").add(row);
        tx.objectStore("local-config").put({ key: "portableRestoreHistoryV1",
          value: { epoch: crypto.randomUUID(), tombstones: [row] } });
        await new Promise((resolve, reject) => {
          tx.oncomplete = resolve;
          tx.onabort = () => reject(tx.error);
        });
      } finally { handle.close(); }
    }, { ...info, title: "SRL16 title" });
    const initialSource = await inspect(sourceRead, info.name);
    let pickup = await context.newPage();
    await pickup.goto(source.origin + "/" + workspace);

    let { page, ticket } = await isolated(context, target.origin);
    assert.equal((await isolated(context, target.origin)).ticket, ticket);
    await editorBlocked(context, target);
    pass("durable one-time ticket survives another page and blocks editor");
    const packet = await sourceCapture(pickup, ticket);
    await fs.writeFile(path.join(dir, "original-synthetic.mnbackup"), Uint8Array.from(packet.bytes));
    await assert.rejects(startIsolation(page, { ...packet, digest: "0".repeat(64) }, true));
    assert.equal((await startIsolation(page, packet, false)).id, null);
    await page.reload();
    await editorBlocked(context, target);
    assert.equal((await startIsolation(page, packet, true)).status, "COMMITTED");
    await assert.rejects(startIsolation(page, packet, true));
    pass("corrupt digest rejected; reload before isolation commit leaves editor closed; retry succeeds");
    await page.goto(target.origin + TRIAL + "backup-workspace/trial.html");
    await page.evaluate(() => {
      const original = IDBFactory.prototype.open;
      IDBFactory.prototype.open = function (name, ...args) {
        if (name.startsWith("memo-nexus-daily-trial-"))
          throw new DOMException("SRL16 synthetic staging interruption", "QuotaExceededError");
        return original.call(this, name, ...args);
      };
    });
    await assert.rejects(page.evaluate(async () => (await import("./trial-storage.js")).prepareTransferredEditor()),
      /synthetic staging interruption/);
    await editorBlocked(context, target);
    const prepared = await prepare(page, target.origin);
    assert.equal(prepared.phase, "prepared");
    pass("injected logical staging failure after reservation; fresh page prepares a verified bank");

    let reader = await observer(context, target.origin);
    const staged = await inspect(reader, prepared.bank);
    for (const store of storeNames) assert.deepEqual(staged.stores[store], initialSource.stores[store], store);
    const retained = staged.stores["local-config"].find(row => row.key === "trial-recovery-v1").value;
    assert.equal(retained.theme, "dark");
    assert.equal(retained.drafts.find(row => row.id === info.id).body, "SRL16 retained draft");
    assert.deepEqual(await inspect(sourceRead, info.name), initialSource);
    pass("independent all-record named-store and attachment comparison before publishing", { sha256: staged.storesSha256 });
    await assert.rejects(apply(page, prepared, packet, true));
    const second = await sourceCapture(pickup, prepared.recheckTicket);
    await fs.writeFile(path.join(dir, "recheck-synthetic.mnbackup"), Uint8Array.from(second.bytes));
    const lateSource = lateCase ? await writeThroughLegacy(context, source, sourceRead, info.name,
      "SRL16 synthetic edit after final capture") : null;
    if (expectHold) {
      const before = await inspectCutover(reader, ticket);
      await assert.rejects(apply(page, prepared, second, true), /停止|HOLD/);
      assert.deepEqual(await inspectCutover(reader, ticket), before);
      assert.deepEqual(await inspect(reader, prepared.bank), staged);
      assert.equal(await page.locator("#transfer-apply").count(), 0);
      await editorBlocked(context, target);
      assert.ok((await inspect(sourceRead, info.name)).stores.notes.some(row => row.id === lateSource.id));
      assert.ok(!staged.stores.notes.some(row => row.id === lateSource.id));
      pass("unmodified #472 committed after final capture; direct cutover refused; source and inactive candidate retained",
        { sourceEditSha256: lateSource.hash, archiveSha256: second.digest });
      report.status = "PASS";
      return;
    }
    await assert.rejects(apply(page, prepared, second, false));
    await page.reload();
    if (faultCase) {
      const reached = await abortActivationReceipt(page, prepared, second);
      await context.close();
      context = await launch("primary-profile");
      page = context.pages()[0];
      sourceRead = await observer(context, source.origin);
      pickup = await context.newPage();
      await pickup.goto(source.origin + "/" + workspace);
      reader = await observer(context, target.origin);
      assert.deepEqual(await inspectCutover(reader, ticket), { phase: prepared, receipt: null, recheckRetained: false });
      assert.deepEqual(await inspect(reader, prepared.bank), staged);
      await editorBlocked(context, target);
      await page.goto(target.origin + TRIAL + "backup-workspace/trial.html");
      pass("strict activation transaction aborted after receipt request; reopened process keeps prepared data and editor blocked",
        { reached });
    }
    await page.locator("#transfer-recheck").setInputFiles({
      name: "synthetic-recapture.mnbackup", mimeType: "application/octet-stream", buffer: Buffer.from(second.bytes)
    });
    await page.locator("#transfer-recheck-digest").fill(second.digest);
    await page.locator("#transfer-approve").check();
    await page.locator("#transfer-apply").click();
    await page.locator("#open-app").waitFor({ state: "visible" });
    await assert.rejects(apply(page, prepared, second, true));
    if (faultCase) {
      const published = await inspectCutover(reader, ticket);
      assert.equal(published.phase.phase, "active");
      assert.deepEqual(published.phase, published.receipt);
      assert.equal(published.recheckRetained, true);
      pass("approved retry atomically retains source recheck, activation state and receipt");
    }
    pass("old source proof/refused consent/reused preparation rejected; fresh proof accepted through real UI");
    const oldSourceSnapshot = await inspect(sourceRead, info.name);
    if (lateSource) {
      assert.ok(oldSourceSnapshot.stores.notes.some(row => row.id === lateSource.id));
      assert.ok(!(await inspect(reader, prepared.bank)).stores.notes.some(row => row.id === lateSource.id));
      report.cases.push({
        name: "source fence after final recapture", status: "FAIL",
        expected: "reject cutover after a source edit", observed: "cutover accepted prior ticketed snapshot",
        sourceEditSha256: lateSource.hash,
      });
    } else {
      assert.deepEqual(oldSourceSnapshot, initialSource);
    }

    const split = await launch("separate-drift-target");
    const drift = await isolated(split, target.origin);
    const driftPacket = await sourceCapture(pickup, drift.ticket);
    await startIsolation(drift.page, driftPacket, true);
    const driftPlan = await prepare(drift.page, target.origin);
    await writeThroughLegacy(context, source, sourceRead, info.name, "SRL16 old-version write before recapture");
    await pickup.waitForFunction(async () => !(await navigator.locks.query()).held
      .some(lock => lock.name === "memo-nexus-state-capture-v1"));
    const driftCoverage = await pickup.evaluate(async () => {
      const api = await import("./storage.js");
      return (await api.readSource(true, async () => true)).manifest.coverage;
    });
    const recheck = await sourceCapture(pickup, driftPlan.recheckTicket).then(value => ({ value }),
      error => ({ error: error.message }));
    if (recheck.value) {
      const driftRecheck = recheck.value;
      await fs.writeFile(path.join(dir, "changed-synthetic.mnbackup"), Uint8Array.from(driftRecheck.bytes));
      await assert.rejects(apply(drift.page, driftPlan, driftRecheck, true), /移行を保留/);
      assert.equal(await drift.page.evaluate(async () => (await MemoNexusDailyTrial.requireReference()).transfer.phase), "held");
      await assert.rejects(apply(drift.page, driftPlan, driftRecheck, true));
      pass("unmodified #472 changes source inventory; a complete recheck durably holds the destination");
    } else {
      assert.match(recheck.error, /静止を確認した完全バックアップ/);
      // The original packet cannot answer the new, separately issued challenge.
      await assert.rejects(apply(drift.page, driftPlan, driftPacket, true));
      pass("unmodified #472 performs a late write; source refuses a complete recheck and destination stays blocked",
        { coverage: driftCoverage });
    }
    await editorBlocked(split, target);
    await split.close();
    assert.deepEqual(await inspect(reader, prepared.bank), staged);
    pass("unmodified legacy source write leaves the activated destination stores and attachment bytes unchanged");

    const product = await context.newPage();
    assert.equal((await ready(product, target.origin + TRIAL)).name, prepared.bank);
    await checkRetainedTheme(product);
    await choose(product, info.id);
    const committed = await edit(product, reader, prepared.bank, info.id, "SRL16 post-switch committed edit");
    assert.ok(committed.note.revision > staged.stores.notes.find(n => n.id === info.id).revision);
    await context.close();
    context = await launch("primary-profile");
    assert.equal((await ready(context.pages()[0], target.origin + TRIAL)).name, prepared.bank);
    await checkRetainedTheme(context.pages()[0]);
    pass("migrated dark theme survives opening settings and browser process restart");
    assert.equal((await inspect(await observer(context, target.origin), prepared.bank)).stores.notes
      .find(row => row.id === info.id).body, "SRL16 post-switch committed edit");
    pass("same ordinary editor bank, newer revision survives process restart", { revision: committed.note.revision });
    await context.pages()[0].close();
    const rescue = await context.newPage();
    await rescue.goto(target.origin + TRIAL + "backup-workspace/trial-rescue.html");
    const rescued = await rescue.evaluate(async ({ name, id }) => {
      const api = await import("./trial-rescue.js");
      const state = await api.inspectBank(name);
      const file = await api.exportRescue(state, id);
      return { active: state.sourceReference?.bank, payload: JSON.parse(await file.text()) };
    }, { name: prepared.bank, id: info.id });
    assert.equal(rescued.active, prepared.bank);
    assert.equal(rescued.payload.restoreAllowed, false);
    assert.equal(rescued.payload.records.notes[0].body, "SRL16 post-switch committed edit");
    pass("post-switch data extractable through read-only rescue; transfer bank is recognized");
    report.status = lateCase ? "PARTIAL" : "PASS";
  } catch (error) {
    report.status = "FAIL";
    report.error = error.stack;
    throw error;
  } finally {
    await Promise.allSettled(browsers.map(browser => browser.close()));
    await Promise.allSettled(resources.map(resource => resource.close()));
    report.finishedAt = new Date().toISOString();
    await fs.writeFile(path.join(dir, "activation-result.json"), JSON.stringify(report, null, 2) + "\n");
    console.log(report.runId, report.status, report.cases.length);
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
