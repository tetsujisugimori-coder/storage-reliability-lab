"use strict";

const assert = require("node:assert/strict");
const { randomBytes, randomUUID } = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const { chromium } = require(process.env.MR11_PLAYWRIGHT_MODULE || "playwright");
const { TRIAL, gif, sha, edit, eventually, inspect, manuscript, observer, ready, startDenyProxy, startServer } =
  require("../../stage17-co-da/independent-kit/browser-kit.cjs");

const quotaBytes = 256 * 1024;
const protectedPort = 48722;

async function waitDownload(page, selector) {
  const waiting = page.waitForEvent("download", { timeout: 15000 });
  await page.locator(selector).click();
  const download = await waiting;
  return await fs.readFile(await download.path());
}

async function main() {
  const [assetRoot, output] = process.argv.slice(2);
  if (!assetRoot || !output) throw Error("Usage: node editor-rescue-quota.cjs APP-ASSET-DIRECTORY NEW_EVIDENCE_JSON");
  const candidate = await fs.realpath(assetRoot);
  const receipt = await fs.readFile(path.join(candidate, "..", "memo-protected-release.json"), "utf8").then(JSON.parse);
  const appSha256 = sha(await fs.readFile(path.join(candidate, "app.js")));
  assert.equal(appSha256, receipt.files["app.js"]);
  const { parseStoredZipEntries } = require(path.join(candidate, "markdown-bundle-utils.js"));
  const report = { spec: "SRL18-DJ-EDITOR-RESCUE/1", runId: "dj-" + randomUUID(),
    startedAt: new Date().toISOString(), node: process.version, head: receipt.commit, tree: receipt.tree,
    source: "fixed ZIP expanded files, isolated loopback / protected trial path", appSha256, cases: [] };
  let browser, server, proxy;
  try {
    server = await startServer({ candidate }, "candidate", [], { port: protectedPort });
    proxy = await startDenyProxy([], new Set([server.origin]));
    browser = await chromium.launch({ channel: "msedge", headless: true, chromiumSandbox: true,
      proxy: { server: proxy.url, bypass: "<-loopback>" },
      args: ["--disable-gpu", "--disable-software-rasterizer", "--disable-background-networking", "--disable-sync",
        "--disable-features=msImplicitSignin,msSingleSignOnOSForPrimaryAccount,msEdgeAccountConsistency"] });
    report.browser = browser.version();
    for (const scenario of ["body-native-quota", "attachment-native-quota", "combined-native-quota"]) {
      const context = await browser.newContext({ serviceWorkers: "block", acceptDownloads: true });
      const row = { scenario, status: "FAIL" };
      report.cases.push(row);
      try {
        await context.route("**/*", route => {
          const url = new URL(route.request().url());
          if (url.origin === server.origin) return route.continue();
          if (["cdn.jsdelivr.net", "fonts.googleapis.com"].includes(url.hostname))
            return route.fulfill({ status: 200, contentType: url.pathname.endsWith(".css") ? "text/css" : "application/javascript", body: "" });
          return route.abort();
        });
        await context.addInitScript(() => {
          globalThis.srl18NativeQuotaEvents = [];
          const transaction = IDBDatabase.prototype.transaction;
          IDBDatabase.prototype.transaction = function (...args) {
            const tx = transaction.apply(this, args);
            tx.addEventListener("abort", () => {
              if (tx.error) globalThis.srl18NativeQuotaEvents.push(tx.error.name);
            });
            return tx;
          };
        });
        const page = await context.newPage();
        const reader = await observer(context, server.origin);
        const cdp = await context.newCDPSession(page);
        await cdp.send("Storage.overrideQuotaForOrigin", { origin: server.origin, quotaSize: quotaBytes });
        row.quota = await cdp.send("Storage.getUsageAndQuota", { origin: server.origin });
        assert.ok(row.quota.overrideActive);
        const info = await ready(page, server.origin + TRIAL);
        const initial = "SRL18 synthetic acknowledged text";
        await edit(page, reader, info.name, info.id, initial, "SRL18 synthetic title");
        const persisted = async () => manuscript(await inspect(reader, info.name), info.id);
        const before = await persisted();
        const title = "SRL18 synthetic title";
        const useBody = scenario !== "attachment-native-quota";
        let expectedBody = initial;
        const expectedFiles = new Map();
        if (scenario !== "body-native-quota") {
          const pdf = Buffer.concat([Buffer.from("%PDF-1.7\n"), randomBytes(1024 * 1024), Buffer.from("\n%%EOF\n")]);
          const input = [
            { name: "small-synthetic.gif", mimeType: "image/gif", buffer: gif },
            { name: "large-synthetic.pdf", mimeType: "application/pdf", buffer: pdf },
          ];
          for (const file of input) expectedFiles.set(file.name, sha(file.buffer));
          await page.locator("#attachmentInput").setInputFiles(input);
          await page.locator("#attachmentStatus.error").waitFor({ state: "attached", timeout: 15000 });
        }
        if (useBody) {
          expectedBody = randomBytes(420 * 1024).toString("base64").match(/.{1,96}/g).join("\n");
          await page.locator("#editor").evaluate((element, text) => {
            element.value = text;
            element.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
          }, expectedBody, { timeout: 15000 });
          await page.waitForFunction(() => document.querySelector("#browserSaveStatusBtn").dataset.state === "error",
            null, { timeout: 18000 });
        }
        row.browserErrors = await page.evaluate(() => globalThis.srl18NativeQuotaEvents);
        assert.ok(row.browserErrors.includes("QuotaExceededError"), "The native browser quota was not reached.");
        if (scenario === "combined-native-quota") {
          assert.ok(row.browserErrors.filter(name => name === "QuotaExceededError").length >= 2);
        }
        const after = await persisted();
        assert.deepEqual(after, before);
        assert.equal(sha(Buffer.from(await page.locator("#editor").inputValue())), sha(Buffer.from(expectedBody)));
        assert.doesNotMatch(await page.locator("#attachmentStatus").textContent(), /追加しました/);
        await page.locator("#browserSaveStatusBtn").click();
        const zip = await waitDownload(page, "#editorRescueZipBtn");
        const parts = new Map(parseStoredZipEntries(new Uint8Array(zip)).map(entry => [entry.name, Buffer.from(entry.data)]));
        const metadata = JSON.parse(parts.get("rescue.json").toString());
        assert.equal(metadata.title, title);
        assert.equal(metadata.note.id, info.id);
        assert.equal(metadata.note.revisionBasis, "editor-in-memory");
        assert.equal(metadata.note.durableRevision, null);
        assert.equal(Object.hasOwn(metadata.note, "revision"), false);
        assert.ok(Number.isSafeInteger(metadata.note.editorRevision));
        assert.equal(metadata.body.sha256, sha(Buffer.from(expectedBody)));
        assert.equal(sha(parts.get("body.txt")), metadata.body.sha256);
        assert.equal(metadata.attachments.length, expectedFiles.size);
        for (const item of metadata.attachments) {
          assert.equal(item.source, "failed-addition-original");
          assert.equal(sha(parts.get(item.path)), expectedFiles.get(item.fileName));
          assert.equal(item.sha256, expectedFiles.get(item.fileName));
        }
        const text = await waitDownload(page, "#editorRescueTextBtn");
        assert.equal(sha(text), metadata.body.sha256);
        row.rescue = { zipBytes: zip.length, zipSha256: sha(zip), bodySha256: metadata.body.sha256,
          attachments: metadata.attachments.map(item => ({ sha256: item.sha256, bytes: item.bytes })) };
        row.baselineRevision = before.note.revision;
        row.editorRevisionInArchive = metadata.note.editorRevision;
        row.durableRevisionInArchive = metadata.note.durableRevision;
        await cdp.send("Storage.overrideQuotaForOrigin", { origin: server.origin, quotaSize: 4 * 1024 * 1024 });
        if (useBody) {
          await page.locator("#editorRescueRetryBtn").click();
          await page.locator('#browserSaveStatusBtn[data-state="saved"]').waitFor({ timeout: 14000 });
          const retried = await persisted();
          assert.equal(sha(Buffer.from(retried.note.body)), metadata.body.sha256);
          assert.ok(retried.note.revision > before.note.revision);
          row.retriedRevision = retried.note.revision;
        }
        row.status = "PASS";
      } catch (error) {
        row.error = error.message.split("\n")[0];
        process.exitCode = 1;
      } finally { await context.close(); }
    }
  } catch (error) {
    report.error = error.message;
    process.exitCode = 1;
  } finally {
    await browser?.close().catch(() => {});
    await proxy?.close().catch(() => {});
    await server?.close().catch(() => {});
    report.finishedAt = new Date().toISOString();
    await fs.writeFile(output, JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
    console.log(report.runId, report.cases.map(row => [row.scenario, row.status, row.error]), report.error ?? "");
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
