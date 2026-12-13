"use strict";

const assert = require("node:assert/strict");
const { spawn, spawnSync } = require("node:child_process");
const { createHash, randomBytes } = require("node:crypto");
const { once } = require("node:events");
const fs = require("node:fs/promises");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");

const playwright = process.env.SRL22_PLAYWRIGHT || "playwright";
const { chromium } = require(playwright);
const { version: playwrightVersion } = require(path.join(path.dirname(require.resolve(playwright)), "package.json"));
const origin = "http://127.0.0.1:48733";
const database = "srl22-isolated-recovery-v1-synthetic";
const approvalDatabase = "srl22-isolated-recovery-v1-private";
const swProbe = "/__srl22_synthetic_sw_probe__";
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const storeNames = ["notes", "attachments", "collections", "tags", "note-tombstones", "note-conflicts"];

function fixture() {
  const data = Buffer.from([0, 17, 127, 128, 254, 255]);
  const row = (id, props) => ({ key: id, value: { id, ...props } });
  return {
    testFixture: "SRL22-FF/1",
    version: 1,
    source: { database: "memo-nexus" },
    draft: { title: "Synthetic draft", body: "Unmerged draft" },
    records: {
      notes: [
        row("sr22-note-z", { title: "<b>Synthetic note</b>", body: "Body search needle", revision: 7, deletedAt: null }),
        row("sr22-note-a", { title: "Synthetic deleted", body: "Retained as deleted", revision: 3, deletedAt: "2026-02-01T00:00:00Z" })
      ],
      attachments: [row("sr22-attachment", {
        memoId: "sr22-note-z", size: data.length, mimeType: "application/octet-stream",
        blob: { data: data.toString("base64"), size: data.length, sha256: sha256(data) }
      })],
      collections: [row("sr22-collection", { name: "Synthetic collection" })],
      tags: [row("sr22-tag", { name: "Synthetic tag" })],
      "note-tombstones": [{ key: "sr22-note-a", value: { noteId: "sr22-note-a", deletedAt: "2026-02-01T00:00:00Z" } }],
      "note-conflicts": [row("sr22-conflict", { noteId: "sr22-note-z", revision: 6 })]
    }
  };
}

function bytesOf(value) {
  return Buffer.from(JSON.stringify(value));
}

async function fileIdentities() {
  const files = ["index.html", "recovery.css", "recovery.js", "recovery.py", path.basename(__filename)];
  return Object.fromEntries(await Promise.all(files.map(async name => [
    name, sha256(await fs.readFile(path.join(__dirname, name)))
  ])));
}

async function getLocal(headers, target = "/policy.json") {
  return new Promise((resolve, reject) => {
    const request = http.get(origin + target, { headers }, response => {
      const chunks = [];
      response.on("data", chunk => chunks.push(chunk));
      response.on("end", () => resolve({
        status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks)
      }));
      response.on("error", reject);
    });
    request.on("error", reject);
  });
}

async function listenProxy() {
  const server = http.createServer((request, response) => {
    let target;
    try { target = new URL(request.url); } catch { response.writeHead(403).end(); return; }
    if (target.origin !== origin || request.method !== "GET") {
      response.writeHead(403).end();
      return;
    }
    if (target.pathname === swProbe + ".html") {
      response.writeHead(200, { "Content-Type": "text/html" }).end("<!doctype html><title>Synthetic SW probe</title>");
      return;
    }
    if (target.pathname === swProbe + ".js") {
      response.writeHead(200, { "Content-Type": "text/javascript" }).end(
        'self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));'
      );
      return;
    }
    const headers = { host: target.host };
    if (request.headers["sec-fetch-site"]) headers["sec-fetch-site"] = request.headers["sec-fetch-site"];
    if (request.headers["x-srl22-approval"]) headers["x-srl22-approval"] = request.headers["x-srl22-approval"];
    const upstream = http.request({
      hostname: "127.0.0.1", port: 48733, method: "GET", path: target.pathname + target.search, headers
    }, result => {
      response.writeHead(result.statusCode, result.headers);
      result.pipe(response);
    });
    upstream.on("error", () => response.destroy());
    response.on("close", () => upstream.destroy());
    upstream.end();
  });
  server.on("connection", socket => socket.on("error", () => {}));
  server.on("connect", (_request, socket) => socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n"));
  await once(server.listen(0, "127.0.0.1"), "listening");
  return server;
}

async function verifyProxyRefusal(proxy) {
  const denied = await new Promise((resolve, reject) => {
    const request = http.get({
      host: "127.0.0.1", port: proxy.address().port, path: "http://srl22-synthetic.invalid/reject"
    }, response => {
      response.resume();
      response.on("end", () => resolve(response.statusCode));
      response.on("error", reject);
    });
    request.on("error", reject);
  });
  assert.equal(denied, 403);
}

async function waitForServer(child) {
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error("Synthetic server never became ready")), 5000);
    let output = "";
    child.once("error", error => { clearTimeout(timeout); reject(error); });
    child.once("exit", code => {
      clearTimeout(timeout);
      reject(new Error(`Synthetic server exited before readiness (${code})`));
    });
    child.stdout.on("data", chunk => {
      output += chunk;
      if (output.includes("SRL22-FF/1 listening on fixed isolated origin")) {
        clearTimeout(timeout);
        resolve();
      }
    });
  });
}

async function status(page, text) {
  await page.waitForFunction(expected => document.querySelector("#status").textContent.includes(expected), text);
}

async function selectInput(page, value) {
  await page.locator("#source").setInputFiles({
    name: "synthetic-test.json", mimeType: "application/json", buffer: bytesOf(value)
  });
  await page.locator("#import").click();
}

async function readStores(page, databaseName = database) {
  return page.evaluate(async ({ database, storeNames }) => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open(database, 1);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.onupgradeneeded = () => request.transaction.abort();
    });
    try {
      const names = [...storeNames, "meta", "candidates"];
      const transaction = db.transaction(names, "readonly");
      const values = Object.fromEntries(names.map(name => [name, transaction.objectStore(name).getAll()]));
      const keys = Object.fromEntries(names.map(name => [name, transaction.objectStore(name).getAllKeys()]));
      return await new Promise((resolve, reject) => {
        transaction.oncomplete = () => resolve(Object.fromEntries(names.map(name => [
          name, keys[name].result.map((key, index) => ({ key, value: values[name].result[index] }))
        ])));
        transaction.onabort = () => reject(transaction.error);
      });
    } finally {
      db.close();
    }
  }, { database: databaseName, storeNames });
}

async function saveCandidate(page, title, body) {
  await page.locator("#title").fill(title);
  await page.locator("#body").fill(body);
  await page.locator("#candidate").click();
  await page.getByRole("button", { name: title }).waitFor({ state: "visible" });
}

function checkRestoredStores(restored, input) {
  for (const store of storeNames) {
    const expected = [...input.records[store]].sort((a, b) => a.key.localeCompare(b.key));
    assert.deepEqual(restored[store], expected);
  }
  assert.equal(restored.meta[0].value.sourceHash, sha256(bytesOf(input)));
  const blob = restored.attachments[0].value.blob;
  assert.equal(sha256(Buffer.from(blob.data, "base64")), blob.sha256);
  return { stores: storeNames.length, attachmentBytes: blob.size, attachmentSha256: blob.sha256 };
}

function approvalFixture() {
  const input = fixture();
  delete input.testFixture;
  const capability = randomBytes(32).toString("hex");
  const wrongCapability = (capability[0] === "0" ? "1" : "0") + capability.slice(1);
  return { input, wrongCapability, policy: {
    mode: "owner-approved", authorization: "FB-FQ-SRL22-SYNTHETIC-E2E",
    capability, sha256: sha256(bytesOf(input)), size: bytesOf(input).length,
    counts: { notes: 2, active: 1, deleted: 1, attachments: 1 }
  } };
}

async function checkApprovalHttp(owner, pass) {
  const header = token => ({ "X-SRL22-Approval": token });
  for (const [name, headers] of [["missing", {}], ["wrong", header(owner.wrongCapability)]]) {
    const response = await getLocal(headers);
    assert.equal(response.status, 403);
    assert.equal(response.body.includes(owner.policy.sha256), false);
    assert.equal(response.body.includes(owner.policy.capability), false);
    pass(`${name} synthetic capability receives HTTP 403 without policy fields`);
  }
  const approved = await getLocal(header(owner.policy.capability));
  assert.equal(approved.status, 200);
  const { capability: _, ...expected } = owner.policy;
  assert.deepEqual(JSON.parse(approved.body), expected);
  assert.equal(approved.headers["cache-control"], "no-store");
  assert.equal(approved.headers["referrer-policy"], "no-referrer");
  assert.equal(approved.headers["cross-origin-resource-policy"], "same-origin");
  assert.match(approved.headers["content-security-policy"], /worker-src 'none'/);
  pass("correct synthetic capability receives policy without the capability");
}

async function checkApprovalBrowser(browser, owner, pass) {
  const authorizedUrl = origin + "/#approval=" + owner.policy.capability;
  for (const url of [origin, origin + "/#approval=" + owner.wrongCapability]) {
    const refused = await browser.newPage();
    try {
      await refused.goto(url);
      await status(refused, "起動・読戻し保留");
      assert.ok(await refused.locator("#source").isDisabled());
      assert.ok(await refused.locator("#review").isHidden());
      assert.deepEqual(await refused.evaluate(() => indexedDB.databases()), []);
    } finally {
      await refused.close();
    }
  }
  pass("missing and wrong synthetic capabilities keep browser recovery disabled before database creation");

  const [page] = browser.pages();
  await page.goto(authorizedUrl);
  await status(page, "未復元");
  assert.match(await page.locator("#mode").textContent(), /本人専用/);
  const changed = structuredClone(owner.input);
  changed.records.notes[0].value.body = "Body search Needle";
  assert.equal(bytesOf(changed).length, owner.policy.size);
  assert.notEqual(sha256(bytesOf(changed)), owner.policy.sha256);
  await selectInput(page, changed);
  await status(page, "復元保留");
  assert.ok(Object.values(await readStores(page, approvalDatabase)).every(rows => rows.length === 0));
  pass("approved synthetic session rejects a same-size wrong SHA-256 before any writes");

  await selectInput(page, owner.input);
  await status(page, "原稿 1 · 削除記録 1 · 添付 1");
  const restored = await readStores(page, approvalDatabase);
  pass("approved synthetic archive restores and independently verifies the six stores and attachment",
    checkRestoredStores(restored, owner.input));
  return { authorizedUrl, restored };
}

async function main() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "srl22-ff-synthetic-"));
  const profile = path.join(root, "dedicated-profile");
  const output = process.argv[2];
  const owner = process.argv.includes("--owner-approval-fixture") ? approvalFixture() : null;
  const python = process.env.SRL22_PYTHON || "python";
  const report = {
    specification: "SRL22-FF-BROWSER/1", runId: path.basename(root),
    startedAt: new Date().toISOString(), actor: "/root/recovery", environment: "Codex Local",
    platform: `${os.type()} ${os.release()} ${os.arch()}`, host: os.hostname(),
    node: process.version, playwright: playwrightVersion, origin,
    python: spawnSync(python, ["--version"], { windowsHide: true, encoding: "utf8" }).stdout?.trim() || "UNKNOWN",
    scope: owner ? "Synthetic archive, synthetic approval manifest and fresh dedicated profiles only" :
      "Synthetic buffers and fresh dedicated browser profiles only", cases: []
  };
  const pass = (name, details) => report.cases.push({ name, status: "PASS", ...details });
  let proxy;
  let child;
  let browser;
  try {
    report.sourceFiles = await fileIdentities();
    const serverArgs = ["-u", path.join(__dirname, "recovery.py")];
    if (owner) {
      const manifest = path.join(root, "synthetic-approval.json");
      await fs.writeFile(manifest, bytesOf(owner.policy), { flag: "wx" });
      serverArgs.push("--approved-policy", manifest);
    }
    child = spawn(python, serverArgs,
      { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    child.stderr.resume();
    await waitForServer(child);
    assert.equal((await getLocal({ Host: "localhost:48733" })).status, 421);
    assert.equal((await getLocal({ "Sec-Fetch-Site": "cross-site" })).status, 421);
    if (!owner) {
      const permitted = await getLocal({});
      assert.equal(permitted.status, 200);
      assert.equal(permitted.headers["cross-origin-resource-policy"], "same-origin");
      assert.match(permitted.headers["content-security-policy"], /worker-src 'none'/);
    }
    pass("HTTP guard refuses alias Host and cross-site requests");
    if (owner) {
      assert.equal((await getLocal({}, "/Storage-Lab-22.html")).status, 404);
      await checkApprovalHttp(owner, pass);
    }

    proxy = await listenProxy();
    const browserOptions = {
      channel: process.env.SRL22_CHANNEL || "msedge",
      headless: true, chromiumSandbox: true,
      proxy: { server: `http://127.0.0.1:${proxy.address().port}`, bypass: "<-loopback>" },
      args: ["--no-first-run", "--disable-background-networking", "--disable-quic"]
    };
    async function openContext(directory) {
      const context = await chromium.launchPersistentContext(directory, browserOptions);
      await context.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
      return context;
    }
    browser = await openContext(profile);
    const [page] = browser.pages();
    const cdp = await browser.newCDPSession(page);
    report.browser = (await cdp.send("Browser.getVersion")).product;
    if (owner) {
      await verifyProxyRefusal(proxy);
      pass("isolated proxy refuses an off-origin request without forwarding it");
      const { authorizedUrl, restored } = await checkApprovalBrowser(browser, owner, pass);
      await browser.close();
      browser = await openContext(profile);
      const [reopened] = browser.pages();
      await reopened.goto(origin);
      await status(reopened, "起動・読戻し保留");
      assert.ok(await reopened.locator("#review").isHidden());
      const authorized = await browser.newPage();
      await authorized.goto(authorizedUrl);
      await status(authorized, "原稿 1 · 削除記録 1 · 添付 1");
      assert.ok(await authorized.locator("#source").isDisabled());
      assert.deepEqual(await readStores(authorized, approvalDatabase), restored);
      pass("restarted browser requires the synthetic token and reads back the identical snapshot");
      assert.deepEqual(await fileIdentities(), report.sourceFiles, "Tested source files changed during this run");
      report.status = "PASS";
      return;
    }
    await page.goto(origin);
    await status(page, "未復元");
    assert.match(await page.locator("#mode").textContent(), /合成データ専用/);
    const policy = await page.evaluate(async () => (await fetch("/policy.json")).json());
    assert.deepEqual(policy, { mode: "synthetic" });
    pass("fixed companion starts in synthetic-only policy");

    const invalid = [
      ["reject unmarked synthetic input", value => delete value.testFixture],
      ["reject duplicate record key", value => value.records.notes.push(value.records.notes[0])],
      ["reject incorrect attachment hash", value => { value.records.attachments[0].value.blob.sha256 = "0".repeat(64); }],
      ["reject attachment without a parent note", value => { value.records.attachments[0].value.memoId = "no-parent"; }]
    ];
    for (const [name, invalidate] of invalid) {
      const value = fixture();
      invalidate(value);
      await selectInput(page, value);
      await status(page, "復元保留");
      assert.ok(Object.values(await readStores(page)).every(entries => entries.length === 0));
      pass(name, { committedRows: 0 });
    }

    const secondPage = await browser.newPage();
    await secondPage.goto(origin);
    await status(secondPage, "未復元");
    const goodFixture = fixture();
    await selectInput(page, goodFixture);
    await status(page, "原稿 1 · 削除記録 1 · 添付 1");
    const restored = await readStores(page);
    const restoredDetails = checkRestoredStores(restored, goodFixture);
    assert.ok(await page.locator("#source").isDisabled());
    assert.ok(await page.locator("#import").isDisabled());
    pass("restore six stores and read exact attachment bytes independently", restoredDetails);

    const duplicate = fixture();
    duplicate.records.notes[0].value.body = "Mismatched second input";
    await selectInput(secondPage, duplicate);
    await status(secondPage, "復元保留");
    assert.deepEqual(await readStores(secondPage), restored);
    await secondPage.close();
    pass("stale second tab cannot overwrite the verified snapshot");

    await page.locator("#query").fill("search needle");
    assert.equal(await page.locator("#notes option").count(), 1);
    await page.locator("#notes").selectOption("sr22-note-z");
    assert.equal(await page.locator("#title").inputValue(), "<b>Synthetic note</b>");
    assert.equal(await page.locator("#notes b").count(), 0);
    assert.match(await page.locator("#note-status").textContent(), /世代 7 · 照合済み添付 1/);
    await saveCandidate(page, "Edited synthetic candidate", "New body kept apart");
    await page.locator("#query").fill("");
    await page.locator("#notes").selectOption("sr22-note-a");
    assert.match(await page.locator("#notes option:checked").textContent(), /削除記録/);
    await page.locator("#draft").click();
    assert.equal(await page.locator("#body").inputValue(), "Unmerged draft");
    await saveCandidate(page, "Edited draft candidate", "Draft kept separate");
    const rescued = await readStores(page);
    assert.equal(rescued.candidates.length, 2);
    assert.deepEqual({ ...rescued, candidates: [] }, restored);
    const noteCandidate = rescued.candidates.find(row => row.value.kind === "snapshot").value;
    assert.equal(noteCandidate.noteId, "sr22-note-z");
    assert.equal(noteCandidate.revision, 7);
    pass("find current/deleted notes and preserve note and draft candidates separately");

    await browser.close();
    browser = await openContext(profile);
    const [reopened] = browser.pages();
    await reopened.goto(origin);
    await status(reopened, "原稿 1 · 削除記録 1 · 添付 1");
    await reopened.getByRole("button", { name: "Edited synthetic candidate" }).click();
    assert.equal(await reopened.locator("#body").inputValue(), "New body kept apart");
    assert.deepEqual(await readStores(reopened), rescued);
    pass("new browser process reads identical snapshot, candidates and attachment");

    await reopened.evaluate(async database => {
      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open(database, 1);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
        request.onupgradeneeded = () => request.transaction.abort();
      });
      try {
        await new Promise((resolve, reject) => {
          const tx = db.transaction("notes", "readwrite");
          const store = tx.objectStore("notes");
          const request = store.get("sr22-note-z");
          request.onsuccess = () => store.put({ ...request.result, revision: 8 }, "sr22-note-z");
          tx.oncomplete = resolve;
          tx.onabort = () => reject(tx.error);
        });
      } finally {
        db.close();
      }
    }, database);
    await reopened.reload();
    await status(reopened, "起動・読戻し保留");
    assert.ok(await reopened.locator("#review").isHidden());
    assert.ok(await reopened.locator("#import").isDisabled());
    pass("controlled synthetic store modification fails readback and does not offer another import");

    await browser.close();
    browser = await openContext(path.join(root, "synthetic-stale-worker-profile"));
    const [workerPage] = browser.pages();
    await workerPage.goto(origin + swProbe + ".html");
    await workerPage.evaluate(async url => {
      await navigator.serviceWorker.register(url, { scope: "/" });
      await navigator.serviceWorker.ready;
    }, origin + swProbe + ".js");
    await workerPage.goto(origin);
    await status(workerPage, "起動・読戻し保留");
    assert.ok(await workerPage.locator("#review").isHidden());
    assert.ok(await workerPage.locator("#import").isDisabled());
    assert.deepEqual(await workerPage.evaluate(() => indexedDB.databases()), []);
    pass("existing inert synthetic Service Worker blocks startup before any database is created");
    assert.deepEqual(await fileIdentities(), report.sourceFiles, "Tested source files changed during this run");
    report.status = "PASS";
  } catch (error) {
    report.status = "FAIL";
    report.error = owner ? error.stack?.replaceAll(owner.policy.capability, "[synthetic capability omitted]") : error.stack;
    process.exitCode = 1;
  } finally {
    await browser?.close();
    if (proxy) {
      proxy.closeAllConnections();
      await new Promise(resolve => proxy.close(resolve));
    }
    if (child && child.exitCode === null && child.signalCode === null) {
      const ended = once(child, "exit");
      child.kill();
      await ended;
    }
    report.finishedAt = new Date().toISOString();
    const result = JSON.stringify(report, null, 2) + "\n";
    if (output) await fs.writeFile(output, result, { flag: "wx" });
    console.log(result);
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
