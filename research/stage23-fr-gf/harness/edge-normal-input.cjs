"use strict";
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { spawn } = require("node:child_process");
const fs = require("node:fs/promises");
const path = require("node:path");
const { connect, until } = require("./edge-startup-proof.cjs");
const { runFaultControls, runEngineQuotaControl } = require("./edge-fault-controls.cjs");
const { runEditorNoteUi } = require("./edge-note-ui-controls.cjs");

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const hash = value => createHash("sha256").update(value).digest("hex");

function installTrace() {
  const rows = [];
  const editorIds = new Set(["titleInput", "editor"]);
  const record = value => rows.push({ ms: performance.now(), ...value });
  const selected = () => typeof currentId === "undefined" ? null : currentId;
  const typeNames = ["keydown", "keyup", "beforeinput", "input", "paste",
    "compositionstart", "compositionupdate", "compositionend", "focusin", "focusout"];
  for (const type of typeNames) {
    document.addEventListener(type, event => {
      if (!editorIds.has(event.target.id)) return;
      record({ type, id: event.target.id, inputType: event.inputType || null, trusted: event.isTrusted,
        composing: !!event.isComposing, size: event.target.value.length, noteId: selected() });
    }, true);
  }
  document.addEventListener("visibilitychange", () => {
    record({ type: "visibilitychange", visibility: document.visibilityState, noteId: selected() });
  });
  const transaction = IDBDatabase.prototype.transaction;
  IDBDatabase.prototype.transaction = function (...args) {
    const received = transaction.apply(this, args);
    if (received.mode === "readwrite" && received.objectStoreNames.contains("notes")) {
      const noteId = selected();
      record({ type: "tx-start", noteId });
      received.addEventListener("complete", () => record({ type: "tx-complete", noteId }));
      received.addEventListener("error", event => record({ type: "tx-error", noteId, errorName: event.target.error?.name }));
      received.addEventListener("abort", () => record({ type: "tx-abort", noteId, errorName: received.error?.name }));
    }
    return received;
  };
  for (const method of ["put", "add"]) {
    const request = IDBObjectStore.prototype[method];
    IDBObjectStore.prototype[method] = function (...args) {
      if (this.name === "notes") {
        record({ type: "note-" + method, selectedNoteId: selected(), writtenNoteId: args[0]?.id,
          revision: args[0]?.revision, bodyLength: args[0]?.body?.length });
      }
      return request.apply(this, args);
    };
  }
  window.__srl23InputTrace = rows;
}

function editorState() {
  return {
    title: document.querySelector("#titleInput")?.value,
    body: document.querySelector("#editor")?.value,
    active: document.activeElement?.id,
    visibility: document.visibilityState,
    status: document.querySelector("#browserSaveStatusBtn")?.dataset.state,
    id: typeof currentId === "undefined" ? null : currentId,
    dbName: typeof db === "undefined" ? null : db?.name,
    dbVersion: typeof db === "undefined" ? null : db?.version,
    ready: !!document.querySelector("#appStartupGuard")?.hidden,
  };
}

function hitTargets() {
  const hits = ["titleInput", "editor"].map(id => {
    const field = document.getElementById(id);
    const rect = field.getBoundingClientRect();
    const point = { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
    const hit = document.elementFromPoint(point.x, point.y);
    return { field: id, hit: hit?.id, point, readOnly: field.readOnly, disabled: field.disabled };
  });
  return { layoutOverlayOpen: document.body.classList.contains("layout-overlay-open"),
    viewport: [innerWidth, innerHeight], focused: document.hasFocus(), visibility: document.visibilityState,
    active: document.activeElement?.id, hits };
}

async function readNote({ dbName, dbVersion, id }) {
  const catalog = await indexedDB.databases();
  if (!catalog.some(item => item.name === dbName && item.version === dbVersion)) return null;
  const handle = await new Promise((resolve, reject) => {
    const request = indexedDB.open(dbName, dbVersion);
    request.onupgradeneeded = () => request.transaction.abort();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = handle.transaction("notes", "readonly");
      const request = tx.objectStore("notes").get(id);
      tx.oncomplete = () => resolve(request.result ?
        { id: request.result.id, title: request.result.title, body: request.result.body, revision: request.result.revision } : null);
      tx.onabort = () => reject(tx.error);
    });
  } finally { handle.close(); }
}

function digestFields(row) {
  if (!row) return null;
  return { id: row.id, revision: row.revision, titleHash: hash(row.title ?? ""), bodyHash: hash(row.body ?? ""),
    titleLength: row.title?.length, bodyLength: row.body?.length };
}

function hasTableCell(body, value) {
  return Array.from(body.matchAll(/<!-- memo-nexus:table-block:([a-f\d]+) -->/gi)).some(([, encoded]) => {
    const table = JSON.parse(Buffer.from(encoded, "hex").toString("utf8"));
    return Array.isArray(table.rows) && table.rows.some(row => row.includes(value));
  });
}

async function run() {
  const root = await fs.realpath(path.resolve(process.argv[2]));
  const archive = path.resolve(process.argv[3]);
  const logFile = path.resolve(process.argv[4]);
  const [head, tree, packageSha, ...modes] = process.argv.slice(5);
  assert.ok(modes.length === 0 || (modes.length === 1 && ["--fault-controls", "--engine-quota"].includes(modes[0])));
  const scope = await fs.realpath(__dirname);
  assert.ok(root.startsWith(scope + path.sep) && logFile.startsWith(scope + path.sep));
  assert.match(head, /^[a-f0-9]{40}$/);
  assert.match(tree, /^[a-f0-9]{40}$/);
  assert.match(packageSha, /^[a-f0-9]{64}$/);
  assert.equal(hash(await fs.readFile(archive)), packageSha);
  const receipt = await fs.readFile(path.join(root, "memo-protected-release.json"));
  const release = JSON.parse(receipt);
  assert.equal(release.commit, head);
  assert.equal(release.tree, tree);
  assert.match(release.origin, /^http:\/\/127\.0\.0\.1:\d+$/);
  const rootUrl = release.origin + release.scope;
  const launcherCode = await fs.readFile(path.join(root, "launch-trial.py"), "utf8");
  const runtime = launcherCode.match(/PROTECTED_RUNTIME = "(sr\d+-protected-runtime)"/)?.[1];
  assert.ok(runtime);
  const profile = path.join(root, runtime, "edge-profile");
  await assert.rejects(fs.stat(profile), { code: "ENOENT" });

  const playwrightName = process.env.SRL23_PLAYWRIGHT_MODULE || "playwright";
  const { chromium } = require(playwrightName);
  const playwrightVersion = require(require.resolve(playwrightName + "/package.json")).version;
  const report = { spec: "SRL23-FV-FW-EDGE-INPUT/5", runId: path.basename(logFile), started: new Date().toISOString(),
    head, tree, packageSha, origin: release.origin, node: process.version, playwrightVersion,
    fixture: "new protected profile; synthetic editor only", status: "FAIL", tests: [] };
  const launcher = spawn("python", ["-B", path.join(__dirname, "debug-launch.py"), root], {
    cwd: root, stdio: ["ignore", "pipe", "pipe"]
  });
  let exit = null, output = "", transport, browser, editor;
  launcher.on("exit", (code, signal) => { exit = { code, signal }; });
  launcher.on("error", error => { exit = { error: error.code }; });
  for (const stream of [launcher.stdout, launcher.stderr])
    stream.on("data", bytes => { output += bytes.toString("utf8"); });

  async function test(name, operation) {
    const row = { name, status: "FAIL" };
    report.tests.push(row);
    await editor.evaluate(() => { __srl23InputTrace.length = 0; });
    try {
      await operation(row);
      row.status = "PASS";
    } catch (error) { row.error = error.message.split("\n")[0]; }
    row.trace = await editor.evaluate(() => __srl23InputTrace.slice(-180)).catch(() => []);
    console.log(name + " " + row.status + (row.error ? " " + row.error : ""));
  }

  try {
    await until(async () => output.includes("Release receipt SHA-256 " + hash(receipt)),
      Date.now() + 10000, () => exit, "fixed listener marker missing");
    const activePort = path.join(profile, "DevToolsActivePort");
    const localDevTools = await until(async () => {
      const value = await fs.readFile(activePort, "utf8").catch(() => "");
      const [port, endpoint] = value.trim().split(/\r?\n/);
      return /^\d+$/.test(port) && /^\/devtools\/browser\/[\da-f-]+$/i.test(endpoint) ?
        "ws://127.0.0.1:" + port + endpoint : null;
    }, Date.now() + 22000, () => exit, "private DevTools marker missing");
    transport = await connect(localDevTools);
    report.browser = (await transport.send("Browser.getVersion")).product;
    assert.match(report.browser, /^Edg\//);
    browser = await chromium.connectOverCDP(localDevTools);
    const [context] = browser.contexts();
    editor = await until(async () => context.pages().find(item => item.url() === rootUrl),
      Date.now() + 25000, () => exit, "expected editor target missing");
    editor.setDefaultTimeout(8000);
    await editor.locator("#appStartupGuard").waitFor({ state: "hidden", timeout: 26000 });
    await editor.locator("#editor").waitFor({ state: "visible", timeout: 26000 });
    await editor.evaluate(installTrace);
    const primary = await editor.evaluate(editorState);
    assert.ok(primary.dbName && primary.id);
    const cdp = await context.newCDPSession(editor);

    // Reuse the Phase 22 primitive once, before bringing the app to the front.
    await test("stage22-cdp-control", async row => {
      const expectedTitle = "SRL23 CDP control";
      const expectedBody = "CDP input first line\nSecond synthetic line.";
      row.beforeInput = await editor.evaluate(hitTargets);
      for (const [selector, value] of [["#titleInput", expectedTitle], ["#editor", expectedBody]]) {
        await editor.evaluate(sel => {
          const element = document.querySelector(sel);
          element.focus();
          element.select();
        }, selector);
        await cdp.send("Input.insertText", { text: value });
      }
      const state = await editor.evaluate(editorState);
      row.dom = { ...digestFields(state), active: state.active, visibility: state.visibility };
      row.values = { title: state.title === expectedTitle, body: state.body === expectedBody };
      assert.deepEqual(row.values, { title: true, body: true });
      const rowRead = await until(async () => {
        const available = await editor.evaluate(readNote, primary);
        return available?.title === expectedTitle && available.body === expectedBody ? available : null;
      }, Date.now() + 6000, () => exit, "trusted CDP input did not autosave the exact values");
      row.record = digestFields(rowRead);
    });

    const reader = await context.newPage();
    await reader.goto(rootUrl + "__memo_verified_release__");
    await editor.bringToFront();
    await test("normal-editor-actionability", async row => {
      row.before = await editor.evaluate(hitTargets);
      const covered = row.before.hits.find(hit => hit.hit === "layoutBackdrop");
      if (covered) await editor.mouse.click(covered.point.x, covered.point.y);
      await until(async () => {
        row.after = await editor.evaluate(hitTargets);
        return row.after.hits.every(item => item.field === item.hit);
      }, Date.now() + 5000, () => exit, "editor fields remained covered after ordinary backdrop dismiss");
      row.dismissed = !!covered;
    });
    const committed = (note, predicate, reason) => until(async () => {
      const value = await reader.evaluate(readNote, note);
      return value && predicate(value) ? value : null;
    }, Date.now() + 10500, () => exit, reason);
    const current = () => editor.evaluate(editorState);
    const replace = async (selector, value) => {
      await editor.locator(selector).click();
      await editor.keyboard.press("Control+a");
      await editor.keyboard.type(value);
    };
    const assertTrusted = () => editor.evaluate(() => __srl23InputTrace.some(event =>
      event.type === "input" && event.trusted && event.id === "editor"));
    const keyboardTitle = "SRL23 Edge genuine keyboard";
    const keyboardBody = "First typed line for Stage 23";
    let latest;

    await test("keyboard-autosave", async row => {
      const before = await reader.evaluate(readNote, primary);
      await replace("#titleInput", keyboardTitle);
      await replace("#editor", keyboardBody);
      row.dom = digestFields(await current());
      assert.ok(await assertTrusted(), "no trusted product editor input event");
      latest = await committed(primary, record => record.title === keyboardTitle && record.body === keyboardBody,
        "keyboard inputs did not reach the independent reader");
      assert.ok((latest.revision ?? 0) > (before?.revision ?? 0));
      row.record = digestFields(latest);
    });

    await test("keyboard-undo-autosave", async row => {
      assert.equal(latest?.body, keyboardBody, "keyboard baseline unavailable");
      const suffix = " undo sample";
      await pause(900); // Start a separate product undo group.
      await editor.locator("#editor").click();
      await editor.keyboard.press("End");
      await editor.keyboard.type(suffix);
      const beforeUndo = await committed(primary, record => record.body === keyboardBody + suffix,
        "undo setup edit did not commit");
      await editor.keyboard.press("Control+z");
      const undone = (await current()).body;
      assert.ok(undone.startsWith(keyboardBody) && beforeUndo.body.startsWith(undone) &&
        undone.length < beforeUndo.body.length, "native keyboard undo did not remove any of the appended text");
      latest = await committed(primary, record => record.body === undone, "undo state did not autosave");
      row.beforeUndo = digestFields(beforeUndo);
      row.charactersUndone = beforeUndo.body.length - undone.length;
      row.record = digestFields(latest);
    });

    await test("trusted-long-text-input", async row => {
      const body = Array.from({ length: 65 }, (_, i) => "synthetic long line " + i + " " + "x".repeat(130)).join("\n");
      await editor.locator("#editor").click();
      await editor.keyboard.press("Control+a");
      await editor.keyboard.insertText(body);
      row.dom = digestFields(await current());
      assert.ok(await assertTrusted(), "no trusted bulk editor input event");
      latest = await committed(primary, record => record.body === body, "trusted bulk input did not autosave");
      row.record = digestFields(latest);
      row.method = "Playwright keyboard.insertText, separate from native paste and physical keys";
    });

    await test("synthetic-table-paste-handler", async row => {
      await editor.locator("#editor").click();
      await editor.keyboard.press("End");
      await editor.evaluate(() => {
        const clip = new DataTransfer();
        clip.setData("text/html", "<table><tbody><tr><td>SRL23 paste cell</td><td>value</td></tr><tr><td>row two</td><td>another value</td></tr></tbody></table>");
        document.querySelector("#editor").dispatchEvent(new ClipboardEvent("paste", {
          clipboardData: clip, bubbles: true, cancelable: true,
        }));
      });
      await editor.locator("#tablePasteDialog").waitFor({ state: "visible" });
      await editor.locator("#confirmTablePasteBtn").click();
      latest = await committed(primary, record => hasTableCell(record.body, "SRL23 paste cell"),
        "product table-paste insertion did not autosave");
      row.record = digestFields(latest);
      row.method = "browser DOM ClipboardEvent fixture; shared Windows clipboard was untouched";
    });

    await test("composition-protocol-autosave", async row => {
      const composition = "仮名";
      await editor.locator("#editor").click();
      await editor.keyboard.press("Control+a");
      const before = await reader.evaluate(readNote, primary);
      await cdp.send("Input.imeSetComposition", { text: composition, selectionStart: 0, selectionEnd: composition.length });
      await pause(700);
      const interim = await reader.evaluate(readNote, primary);
      row.savedBeforeCompositionCommit = JSON.stringify(interim) !== JSON.stringify(before);
      await cdp.send("Input.insertText", { text: composition });
      await until(() => editor.evaluate(() => __srl23InputTrace.some(event => event.type === "compositionend")),
        Date.now() + 3000, () => exit, "the composition commit did not deliver compositionend");
      const state = await current();
      row.dom = digestFields(state);
      assert.ok(await editor.evaluate(() => __srl23InputTrace.some(event => event.type === "compositionstart")));
      latest = await committed(primary, record => record.body === composition, "protocol-composition value did not autosave");
      row.record = digestFields(latest);
      row.method = "Chromium composition protocol; physical Windows IME is untested";
      assert.equal(row.savedBeforeCompositionCommit, false, "uncommitted IME composition reached existing IndexedDB");
    });

    await test("composition-protocol-cancel", async row => {
      const before = await reader.evaluate(readNote, primary);
      const fixture = "中止予定";
      await editor.locator("#editor").click();
      await editor.keyboard.press("Control+End");
      await cdp.send("Input.imeSetComposition", { text: fixture, selectionStart: 0, selectionEnd: fixture.length });
      await pause(700);
      const interim = await reader.evaluate(readNote, primary);
      row.savedBeforeCompositionCancel = JSON.stringify(interim) !== JSON.stringify(before);
      await cdp.send("Input.imeSetComposition", { text: "", selectionStart: 0, selectionEnd: 0 });
      const returned = await until(async () => {
        const currentState = await current();
        return currentState.body === before.body ? currentState : null;
      }, Date.now() + 3000, () => exit, "composition cancellation did not restore earlier editor value");
      row.dom = digestFields(returned);
      await pause(700);
      const after = await reader.evaluate(readNote, primary);
      row.record = digestFields(after);
      assert.equal(row.savedBeforeCompositionCancel, false, "cancelable IME composition reached IndexedDB before cancellation");
      assert.deepEqual(after, before, "canceled IME composition changed the durable note");
      row.method = "Chromium composition protocol cancellation; physical Windows IME is untested";
    });

    await test("retarget-keeps-queued-edit-on-origin-note", async row => {
      const queued = "Typed just before switching to a new note";
      await replace("#editor", queued);
      await editor.locator("#newBtn").click();
      const next = await until(async () => {
        const state = await current();
        return state.id && state.id !== primary.id ? state : null;
      }, Date.now() + 8000, () => exit, "new note did not become selected");
      const older = await committed(primary, record => record.body === queued, "edit was lost on note retarget");
      const newer = await committed(next, record => record.body !== queued, "edit leaked into the destination note");
      row.original = digestFields(older);
      row.destination = digestFields(newer);
    });
    if (modes.length) {
      const runFailure = modes[0] === "--engine-quota" ? runEngineQuotaControl : runFaultControls;
      await runFailure({ editor, reader, note: await current(), replace, current, test, cdp, origin: release.origin,
        poll: (operation, description) => until(operation, Date.now() + 6000, () => exit, description),
        committed, readNote, digestFields, hash, transport, root });
      if (modes[0] === "--engine-quota") {
        await editor.keyboard.press("Escape");
        await runEditorNoteUi({ editor, reader, note: await current(), test, hash,
          poll: (operation, description) => until(operation, Date.now() + 6500, () => exit, description) });
      }
    }
    await transport.send("Browser.close").catch(() => {});
    await until(async () => exit, Date.now() + 9000, () => null, "owned browser did not close");
    assert.equal(exit.code, 0);
    report.status = report.tests.filter(row => row.name !== "stage22-cdp-control").every(row => row.status === "PASS") ?
      "PASS" : "PARTIAL";
  } catch (error) {
    report.error = error.message;
  } finally {
    if (transport?.socket.readyState === WebSocket.OPEN) {
      await transport.send("Browser.close").catch(() => {});
      transport.socket.close();
    }
    if (exit === null) {
      await fs.writeFile(path.join(root, ".stop-fi-child"), "");
      for (let count = 0; count < 18 && exit === null; count++) await pause(180);
      if (exit === null) launcher.kill();
    }
    report.launcherExit = exit;
    report.finished = new Date().toISOString();
    await fs.writeFile(logFile, JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
    await fs.writeFile(logFile.replace(/\.json$/, ".log"), output, { flag: "wx" });
    console.log(JSON.stringify({ status: report.status, tests: report.tests.map(({ name, status }) => [name, status]) }));
    if (report.status !== "PASS") process.exitCode = 1;
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
