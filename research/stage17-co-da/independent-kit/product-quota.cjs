"use strict";

const assert = require("node:assert/strict");
const { randomBytes, randomUUID } = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const driver = process.env.MR11_PLAYWRIGHT_MODULE || "playwright";
const { chromium } = require(driver);
const { TRIAL, gif, sha, edit, eventually, inspect, manuscript, observer, ready, startDenyProxy, startServer } = require("./browser-kit.cjs");

async function main() {
  const [assetRoot, expectedAppHash] = process.argv.slice(2);
  if (!assetRoot || !expectedAppHash) throw Error("Usage: node product-quota.cjs EXPANDED_APP APP_SHA256");
  const candidate = await fs.realpath(assetRoot);
  const appSha256 = sha(await fs.readFile(path.join(candidate, "app.js")));
  assert.equal(appSha256, expectedAppHash);
  const runId = "cx-product-" + randomUUID();
  const report = { spec: "SRL17-CX-PRODUCT/1", runId, startedAt: new Date().toISOString(),
    environment: "Codex Local Windows / independent reviewer", node: process.version,
    mode: "normal GUI on new loopback origin; protected scheme qualification measured separately",
    source: "newly unpacked candidate ZIP application assets", appSha256 };
  const out = path.join(__dirname, "..", "evidence", runId + ".json");
  let browser;
  let server;
  let proxy;
  try {
    server = await startServer({ candidate }, "candidate", []);
    proxy = await startDenyProxy([], new Set([server.origin]));
    browser = await chromium.launch({ channel: "msedge", headless: true, chromiumSandbox: true,
      proxy: { server: proxy.url, bypass: "<-loopback>" }, args: ["--disable-background-networking", "--disable-sync",
        "--disable-gpu", "--disable-software-rasterizer",
        "--disable-features=msImplicitSignin,msSingleSignOnOSForPrimaryAccount,msEdgeAccountConsistency"] });
    report.browser = browser.version();
    const context = await browser.newContext({ serviceWorkers: "block" });
    await context.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin === server.origin) return route.continue();
      if (url.hostname === "cdn.jsdelivr.net" || url.hostname === "fonts.googleapis.com")
        return route.fulfill({ status: 200, contentType: url.pathname.endsWith(".css") ? "text/css" : "application/javascript", body: "" });
      return route.abort();
    });
    await context.addInitScript(() => {
      globalThis.srl17NativeQuotaEvents = [];
      const open = IDBDatabase.prototype.transaction;
      // Observe browser-generated errors without altering any storage request or event propagation.
      IDBDatabase.prototype.transaction = function (...args) {
        const tx = open.apply(this, args);
        const record = event => {
          const error = event.type === "abort" ? tx.error : event.target.error;
          if (error) globalThis.srl17NativeQuotaEvents.push({ type: event.type, name: error.name });
        };
        tx.addEventListener("error", record);
        tx.addEventListener("abort", record);
        return tx;
      };
    });
    const page = await context.newPage();
    const reader = await observer(context, server.origin);
    const cdp = await context.newCDPSession(page);
    const quotaSize = 256 * 1024;
    await cdp.send("Storage.overrideQuotaForOrigin", { origin: server.origin, quotaSize });
    report.quota = await cdp.send("Storage.getUsageAndQuota", { origin: server.origin });
    assert.equal(report.quota.overrideActive, true);
    assert.equal(report.quota.quota, quotaSize);
    const info = await ready(page, server.origin + TRIAL);
    const currentBody = "SRL17 independent synthetic persisted paragraph";
    await edit(page, reader, info.name, info.id, currentBody, "Synthetic capacity test");
    const before = manuscript(await inspect(reader, info.name), info.id);
    assert.equal(before.attachments.length, 0);
    const large = Buffer.concat([Buffer.from("%PDF-1.7\n"), randomBytes(1024 * 1024), Buffer.from("\n%%EOF\n")]);
    const fixtures = [{ name: "small-synthetic.gif", mimeType: "image/gif", buffer: gif },
      { name: "capacity-synthetic-blob.pdf", mimeType: "application/pdf", buffer: large }];
    report.attachments = fixtures.map(item => ({ bytes: item.buffer.length, sha256: sha(item.buffer) }));
    await page.locator("#attachmentInput").setInputFiles(fixtures);
    await page.locator("#attachmentStatus.error").waitFor({ state: "attached", timeout: 12000 });
    const after = manuscript(await inspect(reader, info.name), info.id);
    const browserErrors = await page.evaluate(() => globalThis.srl17NativeQuotaEvents);
    report.rejected = { browserErrors, attachmentCount: after.attachments.length,
      previousRevision: before.note.revision, observedRevision: after.note.revision,
      bodyRetained: await page.locator("#editor").inputValue() === currentBody,
      successDisplayed: /追加しました/.test(await page.locator("#attachmentStatus").textContent()),
      afterEstimate: await cdp.send("Storage.getUsageAndQuota", { origin: server.origin }) };
    if (!browserErrors.some(row => row.name === "QuotaExceededError")) {
      report.status = "INJECTION_FAIL";
      return;
    }
    assert.deepEqual(after, before);
    assert.equal(report.rejected.successDisplayed, false);
    assert.equal(report.rejected.bodyRetained, true);
    await cdp.send("Storage.overrideQuotaForOrigin", { origin: server.origin, quotaSize: 4 * 1024 * 1024 });
    await page.locator("#attachmentInput").setInputFiles(fixtures);
    const retry = await eventually(async () => manuscript(await inspect(reader, info.name), info.id),
      value => value?.attachments.length === 2, 12000);
    const observed = retry.attachments.map(row => row.blob.sha256).sort();
    assert.deepEqual(observed, report.attachments.map(row => row.sha256).sort());
    report.retry = { quotaBytes: 4 * 1024 * 1024, count: retry.attachments.length, hashes: observed };
    report.status = "PASS";
  } catch (error) {
    report.status = "FAIL";
    report.error = error.message;
    process.exitCode = 1;
  } finally {
    await browser?.close().catch(() => {});
    await proxy?.close().catch(() => {});
    await server?.close().catch(() => {});
    report.finishedAt = new Date().toISOString();
    await fs.writeFile(out, JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
    console.log(runId, report.status, report.error ?? "");
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
