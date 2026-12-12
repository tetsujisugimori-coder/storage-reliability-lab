"use strict";
const assert = require("node:assert/strict");
const http = require("node:http");
const path = require("node:path");
const { once } = require("node:events");
const { createHash, randomUUID } = require("node:crypto");
const { chromium } = require(process.env.MR11_PLAYWRIGHT_MODULE || "playwright");

async function main() {
  const server = http.createServer((_, res) => res.writeHead(200, { "Content-Type": "text/html" })
    .end('<!doctype html><textarea id="editor">synthetic unsaved</textarea><input id="titleInput" value="synthetic">'));
  await once(server.listen(0, "127.0.0.1"), "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  const report = { spec: "SRL18-CP-READONLY/1", runId: randomUUID(), startedAt: new Date().toISOString(), cases: [] };
  let browser;
  try {
    browser = await chromium.launch({ channel: "msedge", chromiumSandbox: true,
      args: ["--disable-gpu", "--disable-sync", "--disable-background-networking",
        "--disable-features=msImplicitSignin,msSingleSignOnOSForPrimaryAccount,msEdgeAccountConsistency"] });
    report.browser = browser.version();
    const page = await browser.newPage();
    await page.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    await page.goto(origin + "/srl18-readonly-fixture");
    await page.addScriptTag({ path: path.join(__dirname, "readonly-memo-capture.js") });
    const args = { approvalId: "synthetic-control", testOrigin: origin, editor: true, mirror: true };
    await assert.rejects(page.evaluate(options => captureMemoReadOnly(options), args), /missing/);
    assert.deepEqual(await page.evaluate(() => indexedDB.databases()), []);
    report.cases.push("missing DB rejected without creation");
    await assert.rejects(page.evaluate(options => captureMemoReadOnly({ ...options, approvalId: "" }), args), /approval reference/);
    await assert.rejects(page.evaluate(options => captureMemoReadOnly({ ...options, testOrigin: "http://127.0.0.1:9999" }), args), /mismatch/);
    report.cases.push("approval-reference and mismatched origin refused");
    await page.evaluate(() => new Promise((resolve, reject) => {
      const open = indexedDB.open("memo-nexus", 8);
      open.onerror = () => reject(open.error);
      open.onupgradeneeded = () => {
        const db = open.result;
        db.createObjectStore("notes", { keyPath: "id" }).add({ id: "draft-synthetic", body: "persisted", revision: 4 });
        db.createObjectStore("attachments", { keyPath: "id" }).add({ id: "asset", memoId: "draft-synthetic",
          blob: new Blob([new Uint8Array([0, 254, 255, 9])], { type: "application/octet-stream" }) });
        db.createObjectStore("local-settings").add("private-fixture-excluded", "apiToken");
      };
      open.onsuccess = () => { open.result.close(); resolve(); };
    }));
    const result = await page.evaluate(async options => {
      localStorage.setItem("memo-nexus-current-draft", "synthetic mirror");
      const before = localStorage.getItem("memo-nexus-current-draft");
      const transaction = IDBDatabase.prototype.transaction;
      const observed = [];
      IDBDatabase.prototype.transaction = function (stores, mode, ...other) {
        observed.push({ stores, mode });
        return transaction.call(this, stores, mode, ...other);
      };
      let captured;
      try { captured = await captureMemoReadOnly(options); }
      finally { IDBDatabase.prototype.transaction = transaction; }
      return { receipt: captured.receipt, raw: await captured.archive.text(), observed,
        mirrorIntact: before === localStorage.getItem("memo-nexus-current-draft") };
    }, args);
    assert.deepEqual(result.observed, [{ stores: ["notes", "attachments"], mode: "readonly" }]);
    assert.equal(result.mirrorIntact, true);
    assert.doesNotMatch(result.raw, /private-fixture-excluded|apiToken/);
    assert.equal(result.receipt.sha256, createHash("sha256").update(result.raw).digest("hex"));
    const archive = JSON.parse(result.raw);
    assert.equal(archive.coverage, "partial");
    assert.equal(archive.records.notes[0].value.revision, 4);
    const asset = archive.records.attachments[0].value.blob;
    assert.deepEqual(Buffer.from(asset.data, "base64"), Buffer.from([0, 254, 255, 9]));
    assert.equal(asset.sha256, createHash("sha256").update(Buffer.from([0, 254, 255, 9])).digest("hex"));
    assert.equal(archive.draft.body, "synthetic unsaved");
    assert.equal(archive.mirror, "synthetic mirror");
    report.cases.push("single readonly transaction, complete attachment bytes, optional editor and mirror, excluded settings");
    report.receipt = result.receipt;
    report.status = "PASS";
  } finally {
    await browser?.close();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
  report.finishedAt = new Date().toISOString();
  console.log(JSON.stringify(report, null, 2));
}

main().catch(error => { console.error(error); process.exitCode = 1; });
