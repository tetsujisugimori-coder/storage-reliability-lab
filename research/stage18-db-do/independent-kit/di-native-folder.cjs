"use strict";

const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { once } = require("node:events");
const fs = require("node:fs/promises");
const http = require("node:http");
const path = require("node:path");
const driver = process.env.MR11_PLAYWRIGHT_MODULE || "playwright";
const { chromium } = require(driver);
const { HOST, sha, startDenyProxy } = require("./browser-kit.cjs");

function folderPage(config) {
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>${config.windowTag}</title>
<h1>専用フォルダー試験 ${config.profile}</h1>
<p>端末に作成された専用フォルダーを、試験端末に表示された指定パスから選択します。</p>
<p>選択するフォルダー名 <code>${config.folder}</code></p>
<button id="query">現在の許可と読取りを調べる</button>
<button id="select">読取りで選択・再接続</button>
<button id="grant">書込み許可を求める</button>
<button id="write">専用ファイルを書き込む</button>
<button id="finish">結果を記録して終了</button>
<pre id="out" aria-live="polite"></pre>
<script>(${pageLogic.toString()})(${JSON.stringify(config)})</script>`;
}

function pageLogic(config) {
  const out = document.querySelector("#out");
  const events = JSON.parse(sessionStorage.getItem("srl17-events") || "[]");
  let db;
  let handle;
  function observed(event) {
    events.push(event);
    sessionStorage.setItem("srl17-events", JSON.stringify(events));
    out.textContent = JSON.stringify(events, null, 2);
  }
  function openDb() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open("srl17-synthetic-folder-handle", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("selected");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    });
  }
  function savedHandle(newHandle) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction("selected", newHandle ? "readwrite" : "readonly");
      const store = tx.objectStore("selected");
      const request = newHandle ? store.put(newHandle, "fixture") : store.get("fixture");
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  }
  async function verify(target) {
    if (target.name !== config.folder && target.name !== config.folder + "-moved") throw Error("WRONG_FIXTURE");
    const marker = await (await target.getFileHandle("fixture.marker")).getFile();
    if (marker.size !== config.token.length || await marker.text() !== config.token) throw Error("WRONG_FIXTURE");
  }
  const operations = {
    async query() {
      if (!handle) return { handlePresent: false };
      const read = await handle.queryPermission({ mode: "read" });
      const write = await handle.queryPermission({ mode: "readwrite" });
      let marker;
      if (read === "granted") {
        try { await verify(handle); marker = "matched"; }
        catch (error) { marker = error.name === "Error" ? error.message : error.name; }
      }
      return { handlePresent: true, read, write, marker };
    },
    async select() {
      const chosen = await window.showDirectoryPicker({ id: "srl17-fixture", mode: "read" });
      await verify(chosen);
      await savedHandle(chosen);
      handle = chosen;
      return { ...await operations.query(), moved: chosen.name.endsWith("-moved") };
    },
    async grant() {
      if (!handle) throw Error("NO_FIXTURE");
      return { write: await handle.requestPermission({ mode: "readwrite" }) };
    },
    async write() {
      if (!handle) throw Error("NO_FIXTURE");
      if (await handle.queryPermission({ mode: "readwrite" }) !== "granted") throw Error("WRITE_NOT_GRANTED");
      await verify(handle);
      const result = await handle.getFileHandle("observed-synthetic.txt", { create: true });
      const writable = await result.createWritable();
      await writable.write(config.payload);
      await writable.close();
      const matching = await (await result.getFile()).text() === config.payload;
      return { matching };
    },
  };
  document.querySelector("#finish").onclick = () => { out.dataset.done = "true"; };
  openDb().then(async ready => {
    db = ready;
    handle = await savedHandle();
    observed({ operation: "startup", ...await operations.query() });
    for (const [id, action] of Object.entries(operations)) {
      document.querySelector("#" + id).onclick = async () => {
        try { observed({ operation: id, ...await action() }); }
        catch (error) { observed({ operation: id, error: error.name === "Error" ? error.message : error.name }); }
      };
    }
    out.dataset.ready = "true";
  }).catch(error => observed({ operation: "startup", error: error.name }));
}

async function main() {
  const observeDialog = process.argv.includes("--observe-dialog");
  const interactive = observeDialog || process.argv.includes("--interactive");
  const runId = "di-native-" + randomUUID();
  const evidence = path.resolve(__dirname, "../evidence");
  const root = path.resolve(__dirname, "../local-only", runId);
  await fs.mkdir(root, { recursive: true });
  const configs = new Map();
  for (const profile of ["A", "B"]) {
    const folder = "SRL18-" + profile + "-" + randomUUID();
    const config = { folder, profile, token: randomUUID(), payload: "SRL18 fixture " + profile,
      windowTag: "SRL18-DI-" + profile + "-" + runId.slice(10, 18) };
    configs.set("/" + profile, config);
    await fs.mkdir(path.join(root, folder));
    await fs.writeFile(path.join(root, folder, "fixture.marker"), config.token, { flag: "wx" });
  }
  const server = http.createServer((request, response) => {
    const config = configs.get(request.url);
    if (request.method !== "GET" || !config || request.headers.host !== HOST + ":" + server.address().port) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }).end(folderPage(config));
  });
  await once(server.listen(0, HOST), "listening");
  const origin = "http://" + HOST + ":" + server.address().port;
  const proxy = await startDenyProxy([], new Set([origin]));
  const report = { spec: "SRL18-DI-NATIVE/1", runId, os: "Windows", node: process.version,
    startedAt: new Date().toISOString(), mode: observeDialog ? "dialog initiation, owner approval not attempted" :
      interactive ? "manual physical picker" : "startup smoke", profiles: [] };
  const contexts = [];
  const pages = [];
  try {
    for (const [route, config] of configs) {
      const context = await chromium.launchPersistentContext(path.join(root, "edge-" + config.profile), {
        channel: "msedge", headless: !interactive, chromiumSandbox: true, serviceWorkers: "block",
        proxy: { server: proxy.url, bypass: "<-loopback>" }, args: ["--disable-background-networking", "--disable-sync",
          "--disable-gpu", "--disable-software-rasterizer",
          "--disable-features=msImplicitSignin,msSingleSignOnOSForPrimaryAccount,msEdgeAccountConsistency"],
      });
      contexts.push(context);
      const page = context.pages()[0] || await context.newPage();
      pages.push({ config, page });
      await page.goto(origin + route);
      await page.locator("#out[data-ready=true]").waitFor();
      if (interactive) console.log(config.profile, path.join(root, config.folder));
    }
    if (observeDialog) {
      const { config, page } = pages[0];
      console.log("DIALOG " + config.windowTag);
      await page.locator("#select").click({ timeout: 12000, noWaitAfter: true });
      report.dialogRequested = true;
      await new Promise(resolve => setTimeout(resolve, 60000));
    } else if (interactive) {
      await Promise.all(pages.map(({ page }) => page.locator("#out[data-done=true]").waitFor({ timeout: 600000 })));
    }
    for (const { page, config } of pages) {
      const events = JSON.parse(await page.locator("#out").textContent());
      assert.deepEqual(events[0], { operation: "startup", handlePresent: false });
      const reads = [];
      for (const suffix of ["", "-moved"]) {
        const bytes = await fs.readFile(path.join(root, config.folder + suffix, "observed-synthetic.txt"))
          .catch(error => { if (error.code !== "ENOENT") throw error; return null; });
        if (bytes) reads.push({ moved: Boolean(suffix), sha256: sha(bytes), expected: bytes.toString() === config.payload });
      }
      assert.ok(reads.every(item => item.expected));
      report.profiles.push({ profile: config.profile, events, osFileReadbacks: reads });
    }
    report.status = observeDialog ? "DIALOG_REQUESTED_NO_PERMISSION_GRANTED" :
      interactive ? "OBSERVED_REVIEW_REQUIRED" : "STARTUP_PASS_PICKER_NOT_TESTED";
  } catch (error) {
    report.status = "FAIL";
    report.error = error.message;
    process.exitCode = 1;
  } finally {
    await Promise.allSettled(contexts.map(context => context.close()));
    await proxy.close();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    report.finishedAt = new Date().toISOString();
    await fs.mkdir(evidence, { recursive: true });
    await fs.writeFile(path.join(evidence, runId + ".json"), JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
    console.log(runId, report.status);
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
