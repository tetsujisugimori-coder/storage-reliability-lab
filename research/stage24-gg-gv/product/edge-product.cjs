"use strict";

const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const { runEditorNoteUi } = require("./edge-note-ui-controls.cjs");

const scope = __dirname;
const sha = value => createHash("sha256").update(value).digest("hex");
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };
const witness = record => record ? {
  id: record.id, revision: record.revision ?? null,
  titleHash: sha(record.title ?? ""), bodyHash: sha(record.body ?? ""),
  titleLength: record.title?.length, bodyLength: record.body?.length,
  collectionId: record.collectionId,
} : null;

function changedFields(before, after) {
  const keys = new Set([...Object.keys(before ?? {}), ...Object.keys(after ?? {})]);
  return [...keys].filter(key => JSON.stringify(before?.[key]) !== JSON.stringify(after?.[key])).sort();
}

async function poll(check, reason) {
  const deadline = Date.now() + 12000;
  while (Date.now() < deadline) {
    const result = await check();
    if (result) return result;
    await delay(150);
  }
  throw Error(reason);
}

function appState() {
  return { id: currentId, dbName: db.name, dbVersion: db.version, mirrorKey: DRAFT_STORAGE_KEY,
    title: titleInput.value, body: editor.value, save: browserSaveStatusBtn.dataset.state,
    pending: isNoteEditorComposing(currentId), active: document.activeElement?.id };
}

async function snapshot({ dbName, dbVersion, mirrorKey, id, tables = ["notes"] }) {
  const catalog = await indexedDB.databases();
  if (!catalog.some(item => item.name === dbName && item.version === dbVersion)) throw Error("Database identity mismatch");
  const handle = await new Promise((resolve, reject) => {
    const request = indexedDB.open(dbName, dbVersion);
    request.onupgradeneeded = () => request.transaction.abort();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    const result = await new Promise((resolve, reject) => {
      const tx = handle.transaction(tables, "readonly");
      const requests = tables.map(name => {
        const store = tx.objectStore(name);
        return [name, name === "notes" && id ? store.get(id) : store.getAll()];
      });
      tx.oncomplete = () => resolve(Object.fromEntries(requests.map(([name, request]) => [name, request.result])));
      tx.onabort = () => reject(tx.error);
    });
    result.mirror = JSON.parse(localStorage.getItem(mirrorKey) || "null");
    return result;
  } finally { handle.close(); }
}

function hitState() {
  return { viewport: [innerWidth, innerHeight], mode: document.body.dataset.layoutMode, active: document.activeElement?.id,
    focus: document.hasFocus(), panel: !document.querySelector("#layoutBackdrop").hidden,
    editorInert: document.querySelector("#editor").closest("[inert]") !== null,
    targets: ["titleInput", "editor"].map(id => {
      const rect = document.getElementById(id).getBoundingClientRect();
      const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
      return { id, x, y, hit: document.elementFromPoint(x, y)?.id };
    }) };
}

async function main() {
  const root = await fs.realpath(path.resolve(scope, process.argv[2]));
  const output = path.resolve(scope, process.argv[3]);
  const artifact = process.argv[4];
  assert.equal(path.dirname(root), scope);
  assert.equal(path.dirname(output), scope);
  assert.match(artifact, /[\\/]playwright$/);
  const { chromium } = require(artifact);
  const receipt = await fs.readFile(path.join(root, "memo-protected-release.json"));
  const release = JSON.parse(receipt);
  assert.equal(release.commit, "bc9bda19fdcb74c0ab17ecf11f1e1f0c43c02e67");
  assert.equal(release.tree, "231f24456cdfcb8d87c6e0f456ec94dcaa196666");
  assert.equal(release.origin, "http://127.0.0.1:48735");
  const port = 48746;
  const origin = `http://127.0.0.1:${port}`;
  const url = origin + release.scope;
  const profile = path.join(root, "stage24-synthetic-edge-profile");
  await assert.rejects(fs.stat(profile), { code: "ENOENT" });
  const resources = new Map();
  for (const [name, expected] of Object.entries(release.files)) {
    const bytes = await fs.readFile(path.join(root, "app", name));
    assert.equal(sha(bytes), expected, `Fixed release asset changed: ${name}`);
    resources.set(name, bytes);
  }
  const report = { specification: "SRL24-GH-GI-GJ/1", runId: path.basename(output, ".json"),
    started: new Date().toISOString(), runner: "Codex Local /root/product, Windows Galleria",
    instrumentation: "Unchanged verified distribution assets at separate loopback origin. Headless Edge, fresh synthetic profile, Playwright and independent same-origin IndexedDB readonly reader. No result is a protected-launcher or physical IME observation.",
    head: release.commit, tree: release.tree, releaseReceiptSha256: sha(receipt), node: process.version,
    origin, verifiedAssets: resources.size,
    browser: null, tests: [], physicalIme: "NOT_TESTED" };

  async function phase(label, offline, operation) {
    let server, context;
    const started = new Date().toISOString();
    try {
      if (offline) {
        await assert.rejects(fetch(url), error => error.cause?.code === "ECONNREFUSED");
      } else {
        server = http.createServer((request, response) => {
          const pathname = new URL(request.url, origin).pathname;
          if (request.method !== "GET" || !pathname.startsWith(release.scope)) {
            response.writeHead(404).end();
            return;
          }
          const filename = pathname.slice(release.scope.length) || "index.html";
          if (filename === "__memo_verified_release__") {
            response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end("<!doctype html><title>Independent reader</title>");
          } else if (resources.has(filename)) {
            response.writeHead(200, { "Content-Type": types[path.extname(filename)] || "application/octet-stream" }).end(resources.get(filename));
          } else {
            response.writeHead(404).end();
          }
        });
        await new Promise((resolve, reject) => server.once("error", reject).listen(port, "127.0.0.1", resolve));
      }
      context = await chromium.launchPersistentContext(profile, { channel: "msedge", headless: true,
        viewport: { width: 1366, height: 855 }, timeout: 15000,
        args: ["--no-first-run", "--disable-background-networking", "--disable-sync"] });
      const [page] = context.pages();
      const session = await context.newCDPSession(page);
      const info = await session.send("Browser.getVersion");
      report.browser = info.userAgent.match(/\bEdg\/[\d.]+/)?.[0] ?? info.product;
      assert.match(report.browser, /^Edg\//);
      await page.goto(url, { waitUntil: "domcontentloaded", timeout: 18000 });
      page.setDefaultTimeout(3600);
      await page.locator("#appStartupGuard").waitFor({ state: "hidden", timeout: 15000 });
      await operation({ context, page, poll });
    } catch (error) {
      report.tests.push({ name: label, status: "FAIL", error: error.message.split("\n")[0] });
    } finally {
      if (context) await test(label + "-normal-close", async row => {
        row.opened = started;
        await context.close();
      });
      if (server?.listening) await new Promise(resolve => server.close(resolve));
    }
  }

  async function test(name, action) {
    const row = { name, status: "FAIL", started: new Date().toISOString() };
    report.tests.push(row);
    try {
      await action(row);
      row.status = "PASS";
    } catch (error) { row.error = error.message.split("\n")[0]; }
    row.ended = new Date().toISOString();
    console.log(`${name} ${row.status}${row.error ? ` ${row.error}` : ""}`);
  }

  let identity, durable, offlineReady = false;
  await phase("edit", false, async ({ context, page, poll }) => {
    const session = await context.newCDPSession(page);
    identity = await page.evaluate(appState);
    assert.ok(identity.id);
    const reader = await context.newPage();
    await reader.goto(url + "__memo_verified_release__");
    await page.bringToFront();
    const read = (id = identity.id, tables) => reader.evaluate(snapshot, { ...identity, id, tables });
    const commit = (rule, id = identity.id) => poll(async () => {
      const data = await read(id);
      return data.notes && rule(data.notes) ? data.notes : null;
    }, "Independent DB did not contain the expected committed state");
    const state = () => page.evaluate(appState);
    const field = page.locator("#editor");
    const closeBackdrop = async () => {
      const covered = (await page.evaluate(hitState)).targets.find(entry => entry.hit === "layoutBackdrop");
      if (covered) await page.mouse.click(covered.x, covered.y);
    };
    const title = "SRL24 Product Alpha";
    const body = "Synthetic Alpha\nSecond line 0123456789";
    await test("overlay-focus-width-824-and-1366", async row => {
      row.samples = [];
      for (const width of [824, 1366]) {
        await page.setViewportSize({ width, height: 855 });
        await poll(() => page.evaluate(expected => (document.body.dataset.layoutMode === "wide") === expected, width === 1366),
          "Layout mode did not follow viewport width");
        let open = await page.evaluate(hitState);
        if (!open.panel && width === 824) {
          await page.locator("#collectionsBtn").click();
          open = await poll(async () => {
            const current = await page.evaluate(hitState);
            return current.panel ? current : null;
          }, "Narrow collection panel did not open as an overlay");
        }
        if (width === 824) {
          row.narrowOpen = open;
          assert.ok(open.panel && open.editorInert);
          await field.focus().catch(() => {});
          assert.notEqual((await state()).active, "editor");
          await page.keyboard.press("Escape");
          await poll(async () => !(await page.evaluate(hitState)).panel, "Keyboard did not dismiss the collection overlay");
        } else {
          assert.equal(open.panel, false);
        }
        const usable = await page.evaluate(hitState);
        row.samples.push({ open, usable });
        assert.ok(usable.targets.every(item => item.hit === item.id));
        await field.focus();
        await page.keyboard.press("Tab");
        row.samples.at(-1).afterTab = (await state()).active;
        assert.notEqual(row.samples.at(-1).afterTab, "editor");
      }
    });
    await test("title-body-newline-delete-continuous", async row => {
      await page.locator("#titleInput").click();
      await page.keyboard.press("Control+a");
      await page.keyboard.type(title);
      await field.click();
      await page.keyboard.press("Control+a");
      await page.keyboard.type("Synthetic Alpha");
      await page.keyboard.press("Enter");
      await page.keyboard.type("Second line 0123456789X");
      await page.keyboard.press("Backspace");
      const product = await commit(note => note.title === title && note.body === body);
      row.db = witness(product);
      row.mirror = witness((await read()).mirror);
      assert.equal(row.mirror.bodyHash, row.db.bodyHash);
    });
    await test("undo-redo-ui", async row => {
      await delay(900); // Establish a separate product undo group.
      await field.click();
      await page.keyboard.press("Control+End");
      await page.keyboard.type(" redo");
      row.edited = witness(await commit(note => note.body === body + " redo"));
      await page.locator("#undoBtn").click();
      const undoBody = (await state()).body;
      assert.ok(undoBody.startsWith(body) && undoBody.length < (body + " redo").length);
      row.undone = witness(await commit(note => note.body === undoBody));
      await page.locator("#redoBtn").click();
      row.redone = witness(await commit(note => note.body === body + " redo"));
      assert.ok(row.redone.revision > row.undone.revision && row.undone.revision > row.edited.revision);
    });
    await test("paste-product-handler-with-synthetic-table", async row => {
      const before = (await read()).notes;
      await field.click();
      await page.keyboard.press("Control+End");
      await page.evaluate(() => {
        const transfer = new DataTransfer();
        transfer.setData("text/html", "<table><tbody><tr><td>SRL24 paste cell</td><td>test value</td></tr></tbody></table>");
        document.querySelector("#editor").dispatchEvent(new ClipboardEvent("paste", {
          clipboardData: transfer, bubbles: true, cancelable: true,
        }));
      });
      await page.locator("#confirmTablePasteBtn").click();
      const after = await commit(note => [...note.body.matchAll(/<!-- memo-nexus:table-block:([a-f\d]+) -->/gi)]
        .some(([, encoded]) => JSON.parse(Buffer.from(encoded, "hex").toString("utf8")).rows
          ?.some(cells => cells.includes("SRL24 paste cell"))));
      assert.ok(after.revision > before.revision);
      row.db = witness(after);
      row.method = "DOM ClipboardEvent. The Windows clipboard and native Ctrl+C/Ctrl+V were not used.";
    });
    await test("body-cdp-composition-long-hold-and-pure-cancel", async row => {
      const initial = await read();
      await field.click();
      await page.keyboard.press("Control+End");
      const pending = "未確定候補";
      await session.send("Input.imeSetComposition", { text: pending, selectionStart: 0, selectionEnd: pending.length });
      row.holdMilliseconds = 3200;
      await delay(row.holdMilliseconds);
      const during = await state();
      row.during = { composing: during.pending, saveStatus: during.save, dom: witness(during) };
      assert.equal(during.pending, true);
      assert.ok(during.body.endsWith(pending));
      const duringStored = await read();
      row.db = { before: witness(initial.notes), during: witness(duringStored.notes) };
      row.mirror = { before: witness(initial.mirror), during: witness(duringStored.mirror) };
      assert.deepEqual(duringStored, initial, "Unconfirmed composition changed DB or raw mirror during hold");
      await session.send("Input.imeSetComposition", { text: "", selectionStart: 0, selectionEnd: 0 });
      const cancelled = await poll(async () => {
        const current = await state();
        return !current.pending && current.body === initial.notes.body ? current : null;
      }, "Pure protocol cancel did not restore original body");
      await delay(700);
      const after = await read();
      row.cancel = { dom: witness(cancelled), db: witness(after.notes), mirror: witness(after.mirror) };
      row.cancel.dbChangedFields = changedFields(initial.notes, after.notes);
      row.cancel.mirrorChangedFields = changedFields(initial.mirror, after.mirror);
      row.cancel.rawMirrorChanged = row.cancel.mirrorChangedFields.length > 0;
      row.cancel.conflictBase = { before: witness(initial.mirror?.conflictBase), after: witness(after.mirror?.conflictBase) };
      assert.deepEqual(after.notes, initial.notes);
      assert.deepEqual(witness(after.mirror), witness(initial.mirror));
      assert.ok(row.cancel.mirrorChangedFields.every(key => ["updatedAt", "bodyUpdatedAt", "draftSavedAt", "conflictBase"].includes(key)));
      if (row.cancel.mirrorChangedFields.includes("conflictBase")) {
        assert.deepEqual(witness(after.mirror.conflictBase), witness(after.notes));
      }
    });
    await test("title-cdp-composition-hold-and-confirm", async row => {
      const initial = await read();
      await page.locator("#titleInput").click();
      await page.keyboard.press("Control+a");
      const titleIme = "変換確定SRL24";
      await session.send("Input.imeSetComposition", { text: titleIme, selectionStart: 0, selectionEnd: titleIme.length });
      await delay(950);
      const during = await state();
      const duringStored = await read();
      row.during = { composing: during.pending, saveStatus: during.save,
        db: witness(duringStored.notes), mirror: witness(duringStored.mirror) };
      assert.equal(during.pending, true);
      assert.equal(during.title, titleIme);
      assert.deepEqual(duringStored, initial);
      await session.send("Input.insertText", { text: titleIme });
      const saved = await commit(note => note.title === titleIme && note.body === initial.notes.body);
      assert.ok(saved.revision > initial.notes.revision);
      row.after = { db: witness(saved), mirror: witness((await read()).mirror) };
      assert.equal(row.after.mirror.titleHash, row.after.db.titleHash);
    });
    await test("composition-switch-does-not-contaminate-target", async row => {
      const before = await read();
      await field.click();
      await page.keyboard.press("Control+End");
      const token = "移動候補";
      await session.send("Input.imeSetComposition", { text: token, selectionStart: 0, selectionEnd: token.length });
      assert.equal((await state()).pending, true);
      await page.locator("#newBtn").click();
      const destination = await poll(async () => {
        const selected = await state();
        return selected.id && selected.id !== identity.id ? selected : null;
      }, "New note did not receive focus after switching during composition");
      const newStored = await commit(() => true, destination.id);
      assert.ok(!destination.body.includes(token) && !newStored.body.includes(token));
      const source = (await read()).notes;
      assert.ok(source.body === before.notes.body || source.body === before.notes.body + token);
      row.source = { before: witness(before.notes), after: witness(source), observedCommit: source.body.endsWith(token) };
      row.destination = witness(newStored);
    });
    const active = await state();
    const tagPoll = (operation, reason) => poll(operation, reason);
    await runEditorNoteUi({ editor: page, reader, note: active, test, poll: tagPoll, hash: sha });
    await test("collection-ui-and-independent-readback", async row => {
      const collectionName = "SRL24 Synthetic Collection";
      const tab = page.locator("#contextCollectionTab");
      if (!await tab.isVisible()) await page.locator("#collectionsBtn").click();
      await tab.click();
      await page.locator("#addCollectionBtn").click();
      const label = page.locator("#collectionTree .collection-inline-name");
      await label.fill(collectionName);
      await label.press("Enter");
      const matched = await poll(async () => (await read(active.id, ["notes", "collections"])).collections
        .find(entry => entry.name === collectionName), "Collection not found in independent DB reader");
      row.collection = { id: matched.id, nameHash: sha(matched.name), parentId: matched.parentId };
      await closeBackdrop();
    });
    await test("search-and-switch", async row => {
      const query = "変換確定SRL24";
      const search = page.locator("#searchInput");
      if (!await search.isVisible()) {
        if (await page.locator("#contextMemoListTab").isVisible()) await page.locator("#contextMemoListTab").click();
        else await page.locator("#memoPaneBtn").click();
      }
      await search.fill(query);
      await page.locator("#memoList").getByText(query, { exact: true }).click();
      const selected = await state();
      assert.equal(selected.id, identity.id);
      const stored = (await read()).notes;
      assert.equal(selected.body, stored.body);
      row.db = witness(stored);
      await closeBackdrop();
    });
    await test("normal-backup-zip-writes-restore-receipt", async row => {
      await closeBackdrop();
      const config = async () => (await read(null, ["local-config"]))["local-config"].map(item => item.key);
      const before = await config();
      const selected = await state();
      const beforeEdit = (await read(selected.id)).notes;
      const pendingDownload = page.waitForEvent("download", { timeout: 11000 });
      const suffix = "\nSRL24 unsaved at backup button";
      row.stateAtClick = await page.evaluate(text => {
        const field = document.querySelector("#editor");
        field.value += text;
        field.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
        const pendingState = browserSaveStatusBtn.dataset.state;
        document.querySelector("#backupBtn").click();
        return pendingState;
      }, suffix);
      assert.equal(row.stateAtClick, "pending");
      const download = await pendingDownload;
      const bytes = await fs.readFile(await download.path());
      row.zip = { bytes: bytes.length, sha256: sha(bytes) };
      assert.equal(bytes.readUInt32LE(0), 0x04034b50);
      row.dbBeforeClick = witness(beforeEdit);
      row.dbAfterClick = witness(await commit(note => note.body === beforeEdit.body + suffix, selected.id));
      assert.ok(row.dbAfterClick.revision > row.dbBeforeClick.revision);
      const after = await config();
      row.newKeys = after.filter(key => !before.includes(key)).length;
      assert.ok(after.some(key => key.includes(row.zip.sha256)));
      await download.delete();
    });
    await test("prepare-offline-and-freeze-restart-witness", async row => {
      await closeBackdrop();
      const selected = await state();
      durable = witness((await read(selected.id)).notes);
      row.db = durable;
      const prepare = page.locator("#prepareOfflineBtn");
      if (!await prepare.isVisible()) await page.locator("#settingsBtn").click();
      await prepare.click();
      await poll(() => page.evaluate(() => document.querySelector("#offlinePreparationStatus")?.dataset.ready === "true" &&
        navigator.serviceWorker.controller?.scriptURL.endsWith("/offline-worker.js")), "Fixed worker did not control prepared offline app");
      offlineReady = true;
    });
  });

  async function readback({ page }, label) {
    await test(label, async row => {
      assert.ok(durable, "No pre-close durable witness");
      const stored = (await page.evaluate(snapshot, { ...identity, id: durable.id })).notes;
      row.db = witness(stored);
      assert.deepEqual(row.db, durable);
      row.worker = await page.evaluate(() => navigator.serviceWorker.controller?.scriptURL ?? null);
      if (label === "offline-restart-readback") assert.ok(row.worker?.endsWith("/offline-worker.js"));
    });
  }
  if (durable) {
    await phase("normal-restart", false, environment => readback(environment, "normal-restart-readback"));
    if (offlineReady) await phase("offline-restart", true, environment => readback(environment, "offline-restart-readback"));
    await phase("reconnect", false, environment => readback(environment, "reconnect-readback"));
  }
  report.ended = new Date().toISOString();
  report.resultCounts = Object.fromEntries(["PASS", "FAIL"].map(status => [status,
    report.tests.filter(row => row.status === status).length]));
  await fs.writeFile(output, JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
  if (report.resultCounts.FAIL) process.exitCode = 1;
}

main().catch(error => { console.error(error); process.exitCode = 1; });
