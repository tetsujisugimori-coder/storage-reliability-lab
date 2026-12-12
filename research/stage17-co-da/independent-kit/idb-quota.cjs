"use strict";

const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { once } = require("node:events");
const fs = require("node:fs/promises");
const http = require("node:http");
const path = require("node:path");
const driver = process.env.MR11_PLAYWRIGHT_MODULE || "playwright";
const { chromium } = require(driver);
const { HOST, startDenyProxy } = require("./browser-kit.cjs");

const quotaBytes = 256 * 1024;
const largeWriteBytes = 1024 * 1024;

async function createProbeServer() {
  const server = http.createServer((request, response) => {
    if (request.method !== "GET" || request.url !== "/" ||
        request.headers.host !== HOST + ":" + server.address().port) {
      response.writeHead(404).end();
      return;
    }
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" })
      .end("<!doctype html><meta charset=utf-8><title>SRL17 isolated native quota probe</title>");
  });
  await once(server.listen(0, HOST), "listening");
  return server;
}

async function browserProbe(page, mode, kind) {
  return page.evaluate(async ({ mode, kind, quotaBytes, largeWriteBytes }) => {
    const bucket = mode === "named-bucket" ? await navigator.storageBuckets.open("srl17-quota", {
      quota: quotaBytes, durability: "strict",
    }) : null;
    const db = await new Promise((resolve, reject) => {
      const request = (bucket?.indexedDB ?? indexedDB).open("srl17-quota-evidence", 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore("notes");
        request.result.createObjectStore("attachments");
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const storeNames = ["notes", "attachments"];
    function commit(note, first, second) {
      return new Promise((resolve, reject) => {
        const tx = db.transaction(storeNames, "readwrite", { durability: "strict" });
        const notes = tx.objectStore("notes");
        const attachments = tx.objectStore("attachments");
        const requests = [notes.put(note, "note"), attachments.put(first, "one")];
        if (second) requests.push(attachments.add(second, "two"));
        tx.oncomplete = () => resolve("COMMITTED");
        tx.onabort = () => resolve(tx.error?.name ?? requests.find(r => r.error)?.error?.name ?? "ABORTED");
        tx.onerror = () => {};
      });
    }
    function readBack() {
      return new Promise((resolve, reject) => {
        const tx = db.transaction(storeNames, "readonly");
        const notes = tx.objectStore("notes");
        const attachments = tx.objectStore("attachments");
        const note = notes.get("note");
        const rows = attachments.getAll();
        tx.onabort = () => reject(tx.error);
        tx.oncomplete = async () => {
          try {
            const observed = await Promise.all(rows.result.map(async value => {
              const bytes = value instanceof Blob ? await value.arrayBuffer() : value;
              const digest = await crypto.subtle.digest("SHA-256", bytes);
              return { bytes: bytes.byteLength, sha256: Array.from(new Uint8Array(digest),
                byte => byte.toString(16).padStart(2, "0")).join("") };
            }));
            resolve({ revision: note.result?.revision, observed });
          } catch (error) { reject(error); }
        };
      });
    }
    try {
      const original = new Uint8Array([1, 2, 3]);
      const initial = await commit({ revision: 1 }, original);
      const before = await readBack();
      const draft = { revision: 2 };
      const large = new Uint8Array(largeWriteBytes);
      for (let start = 0; start < large.length; start += 65536) {
        crypto.getRandomValues(large.subarray(start, start + 65536));
      }
      const oversized = kind === "blob" ? new Blob([large]) : large;
      const outcome = await commit(draft, new Uint8Array([4, 5, 6, 7]), oversized);
      const after = await readBack();
      const wasRejected = outcome === "QuotaExceededError";
      const retry = wasRejected ? await commit(draft, new Uint8Array([4, 5, 6, 7]), new Uint8Array([8, 9])) : "SKIPPED";
      const afterRetry = await readBack();
      const estimate = await (bucket ?? navigator.storage).estimate();
      return { mode, kind, initial, before, outcome, after, draftRevision: draft.revision,
        retry, afterRetry, quota: estimate.quota, usage: estimate.usage };
    } finally { db.close(); }
  }, { mode, kind, quotaBytes, largeWriteBytes });
}

async function main() {
  const channel = process.env.SRL17_BROWSER || "msedge";
  const runId = "cx-" + randomUUID();
  const evidenceRoot = path.resolve(__dirname, "../evidence");
  const input = { quotaBytes, largeWriteBytes, attempts: 4 };
  const report = { specification: "SRL17-CX-NATIVE/1", runId, role: "independent Windows reviewer",
    environment: "Codex Local Windows", startedAt: new Date().toISOString(), node: process.version,
    playwright: require(require.resolve("./package.json", { paths: [path.dirname(require.resolve(driver))] })).version,
    channel, input, cases: [] };
  let browser;
  let proxy;
  const servers = [];
  try {
    const allowed = new Set();
    proxy = await startDenyProxy([], allowed);
    browser = await chromium.launch({ channel, chromiumSandbox: true, headless: true,
      proxy: { server: proxy.url, bypass: "<-loopback>" }, args: ["--disable-background-networking", "--disable-sync",
        "--disable-gpu", "--disable-software-rasterizer",
        "--disable-features=msImplicitSignin,msSingleSignOnOSForPrimaryAccount,msEdgeAccountConsistency"] });
    report.browserVersion = browser.version();
    for (const mode of ["named-bucket", "default-cdp"]) {
      for (const kind of ["typed-array", "blob"]) {
        const server = await createProbeServer();
        servers.push(server);
        const origin = "http://" + HOST + ":" + server.address().port;
        allowed.add(origin);
        const context = await browser.newContext({ serviceWorkers: "block" });
        try {
          const page = await context.newPage();
          await page.goto(origin);
          let override;
          if (mode === "default-cdp") {
            const cdp = await context.newCDPSession(page);
            await cdp.send("Storage.overrideQuotaForOrigin", { origin, quotaSize: quotaBytes });
            override = await cdp.send("Storage.getUsageAndQuota", { origin });
            assert.equal(override.overrideActive, true);
            assert.equal(override.quota, quotaBytes);
          }
          const result = await browserProbe(page, mode, kind);
          const entry = { ...result, override, status: "INJECTION_FAIL" };
          report.cases.push(entry);
          assert.equal(result.initial, "COMMITTED");
          if (result.outcome !== "QuotaExceededError") continue;
          entry.status = "FAIL";
          assert.deepEqual(result.after, result.before);
          assert.equal(result.draftRevision, 2);
          assert.equal(result.retry, "COMMITTED");
          assert.equal(result.afterRetry.revision, 2);
          assert.deepEqual(result.afterRetry.observed.map(row => row.bytes), [4, 2]);
          entry.status = "PASS";
        } catch (error) {
          report.cases.push({ mode, kind, status: "FAIL", errorName: error.name, error: error.message });
        } finally { await context.close(); }
      }
    }
    report.status = report.cases.some(entry => entry.status === "PASS") ? "PARTIAL" : "INJECTION_FAIL";
  } catch (error) {
    report.status = "FAIL";
    report.error = error.message;
    process.exitCode = 1;
  } finally {
    await browser?.close().catch(() => {});
    await proxy?.close().catch(() => {});
    await Promise.allSettled(servers.map(server => {
      server.closeAllConnections();
      return new Promise(resolve => server.close(resolve));
    }));
    report.finishedAt = new Date().toISOString();
    await fs.mkdir(evidenceRoot, { recursive: true });
    await fs.writeFile(path.join(evidenceRoot, runId + ".json"), JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
    console.log(runId, report.status, report.cases.map(entry => [entry.mode, entry.kind, entry.status, entry.outcome]));
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
