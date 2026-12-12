"use strict";

const assert = require("node:assert/strict");
const { randomBytes, randomUUID } = require("node:crypto");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs/promises");
const path = require("node:path");
const { chromium } = require(process.env.MR11_PLAYWRIGHT_MODULE || "playwright");
const { TRIAL, attachGif, edit, gif, inspect, manuscript, observer, ready, sha,
  startDenyProxy, startServer } = require("./browser-kit.cjs");

const quotaBytes = 256 * 1024;
const candidate = path.resolve(process.argv[2]);
const runId = "dj-independent-" + randomUUID();

async function fileDownload(page, id) {
  const waiting = page.waitForEvent("download", {timeout: 20000});
  await page.locator("#" + id).click();
  return fs.readFile(await (await waiting).path());
}

async function main() {
  const receipt = JSON.parse(await fs.readFile(path.join(candidate, "..", "memo-protected-release.json"), "utf8"));
  const appSha256 = sha(await fs.readFile(path.join(candidate, "app.js")));
  assert.equal(appSha256, receipt.files["app.js"]);
  const report = {
    spec: "SRL18-DJ-INDEPENDENT/1", runId, startedAt: new Date().toISOString(), node: process.version,
    head: receipt.commit, tree: receipt.tree, appSha256, cases: [],
  };
  const record = (id, result) => report.cases.push({ id, status: "PASS", result });
  const server = await startServer({ candidate }, "candidate", [], { port: 48722 });
  const deny = [];
  const proxy = await startDenyProxy(deny, new Set([server.origin]));
  let browser;
  try {
    browser = await chromium.launch({
      channel: "msedge", headless: true, chromiumSandbox: true,
      proxy: { server: proxy.url, bypass: "<-loopback>" },
      args: ["--disable-background-networking", "--disable-sync", "--disable-gpu",
        "--disable-software-rasterizer", "--no-first-run",
        "--disable-features=msImplicitSignin,msSingleSignOnOSForPrimaryAccount,msEdgeAccountConsistency"],
    });
    report.browser = browser.version();
    const context = await browser.newContext({ serviceWorkers: "block", acceptDownloads: true });
    await context.addInitScript(() => {
      // Classification only. No preventDefault, throw, add/put override, or changed request.
      const actual = IDBDatabase.prototype.transaction;
      globalThis.srl18AuditAborts = [];
      IDBDatabase.prototype.transaction = function (...args) {
        const result = actual.apply(this, args);
        result.addEventListener("abort", () => {
          globalThis.srl18AuditAborts.push({name: result.error?.name || "untagged", stores: [...result.objectStoreNames]});
        });
        return result;
      };
    });
    const page = await context.newPage();
    const reader = await observer(context, server.origin);
    const cdp = await context.newCDPSession(page);
    await cdp.send("Storage.overrideQuotaForOrigin", { origin: server.origin, quotaSize: quotaBytes });
    report.quota = await cdp.send("Storage.getUsageAndQuota", { origin: server.origin });
    assert.equal(report.quota.overrideActive, true);
    const info = await ready(page, server.origin + TRIAL);
    const existing = "SRL18 acknowledged synthetic body";
    await edit(page, reader, info.name, info.id, existing, "SRL18 independent synthetic");
    await attachGif(page, reader, info);
    const read = async () => manuscript(await inspect(reader, info.name), info.id);
    const baseline = await read();
    const body = randomBytes(415 * 1024).toString("base64").match(/.{1,87}/g).join("\n");
    const expectedBody = sha(Buffer.from(body));
    await page.locator("#editor").evaluate((editor, value) => {
      editor.value = value;
      editor.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
    }, body, {timeout: 14000});
    await page.waitForFunction(() => globalThis.srl18AuditAborts.some(row =>
      row.name === "QuotaExceededError" && row.stores.includes("notes")),
    null, {timeout: 17000});
    await page.locator("#browserSaveStatusBtn[data-state=error]").waitFor({timeout: 13000});
    assert.deepEqual(await read(), baseline, "attachment attempt altered persisted master");
    assert.equal(sha(Buffer.from(await page.locator("#editor").inputValue())), expectedBody,
      "attachment attempt altered pending body");
    record("native quota fails unstored editor body but old record is retained", { bodySha256: expectedBody,
      acknowledgedRevision: baseline.note.revision, previousAttachmentCount: baseline.attachments.length });

    const failed = Buffer.concat([Buffer.from("%PDF-1.7\n"), randomBytes(870 * 1024), Buffer.from("\n%%EOF\n")]);
    const expectedFailed = sha(failed);
    await page.locator("#attachmentInput").setInputFiles({ name: "srl18-controlled.pdf",
      mimeType: "application/pdf", buffer: failed });
    await page.locator("#attachmentStatus.error").waitFor({timeout: 13000});
    await page.waitForFunction(() => globalThis.srl18AuditAborts.some(row =>
      row.name === "QuotaExceededError" && row.stores.includes("attachments")),
    null, {timeout: 13000});
    assert.deepEqual(await read(), baseline);
    assert.equal(sha(Buffer.from(await page.locator("#editor").inputValue())), expectedBody);
    await page.locator("#browserSaveStatusBtn").click();
    const zip = await fileDownload(page, "editorRescueZipBtn");
    const check = spawnSync("py", ["-3", path.join(__dirname, "dj-rescue-zip.py")],
      {input: zip, encoding: "utf8", timeout: 8000});
    assert.equal(check.status, 0, "independent Python ZIP validation failed: " + check.stderr);
    const exportInfo = JSON.parse(check.stdout);
    report.zipBeforeVerdict = exportInfo;
    assert.equal(exportInfo.body.sha256, expectedBody, "ZIP pending body differs");
    assert.equal(exportInfo.missingDisplayed, 0, "ZIP displayed attachment payload missing");
    assert.equal(exportInfo.assets.length, 2, "ZIP displayed/failed attachment count differs");
    assert.equal(exportInfo.assets.find(row => row.source === "displayed").sha256, sha(gif), "existing attachment differs");
    assert.equal(exportInfo.assets.find(row => row.source === "failed-addition-original").sha256, expectedFailed, "failed attachment differs");
    assert.equal(exportInfo.revisionBasis, "editor-in-memory", "ZIP must identify the editor's nondurable basis");
    assert.equal(exportInfo.durableRevisionFieldPresent, true);
    assert.equal(exportInfo.legacyRevisionFieldPresent, false);
    assert.equal(exportInfo.durableRevision, null, "ZIP must leave unobserved durable revision unknown");
    assert.ok(exportInfo.editorRevision > baseline.note.revision, "synthetic divergence did not occur in this run");
    assert.equal(sha(await fileDownload(page, "editorRescueTextBtn")), expectedBody, "TXT fallback body differs");
    record("independent ZIP CRC and exact unsaved body, stored attachment and failed native attachment",
      { ...exportInfo, independentlyObservedOldRevision: baseline.note.revision, zipSha256: sha(zip) });

    await cdp.send("Storage.overrideQuotaForOrigin", { origin: server.origin, quotaSize: 8 * 1024 * 1024 });
    await page.locator("#editorRescueRetryBtn").click();
    await page.locator("#browserSaveStatusBtn[data-state=saved]").waitFor({timeout: 18000});
    const after = await read();
    assert.equal(sha(Buffer.from(after.note.body)), expectedBody);
    assert.ok(after.note.revision > baseline.note.revision);
    assert.deepEqual(after.attachments, baseline.attachments);
    record("explicit retry with storage restored saves original unsaved bytes without partial attachment",
      { observedRevision: after.note.revision, bodySha256: expectedBody, attachmentCount: after.attachments.length });
    report.loggedQuotaAborts = await page.evaluate(() => globalThis.srl18AuditAborts);
    report.status = "SYNTHETIC_SCOPE_PASS";
  } catch (error) {
    report.status = "FAIL";
    report.error = error.message.split("\n").slice(0, 8).join(" ").slice(0, 400);
    process.exitCode = 1;
  } finally {
    if (browser) await browser.close();
    await proxy.close();
    await server.close();
    report.finishedAt = new Date().toISOString();
    report.deniedOffLoopbackCount = deny.length;
    const evidence = path.join(__dirname, "..", "evidence", runId + ".json");
    await fs.writeFile(evidence, JSON.stringify(report, null, 2) + "\n", {flag: "wx"});
    console.log(runId, report.status, report.error || "");
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
