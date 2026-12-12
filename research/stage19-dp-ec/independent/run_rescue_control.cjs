"use strict";

const assert = require("node:assert/strict");
const { spawn, execFileSync } = require("node:child_process");
const { createHash, randomBytes } = require("node:crypto");
const { once } = require("node:events");
const { promises: fs } = require("node:fs");
const { get } = require("node:http");
const path = require("node:path");
const { startDenyProxy } = require(process.env.SRL19_BROWSER_KIT);
const { chromium } = require(process.env.SRL19_PLAYWRIGHT || "playwright");

const [extracted, output] = process.argv.slice(2);
const origin = "http://127.0.0.1:48722";
const base = origin + "/__memo_daily_trial__/";
const digest = bytes => createHash("sha256").update(bytes).digest("hex");

async function readHttp(url) {
  return new Promise((resolve, reject) => get(url, response => {
    const parts = [];
    response.on("data", bytes => parts.push(bytes));
    response.on("end", () => resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(parts) }));
    response.on("error", reject);
  }).on("error", reject));
}

async function main() {
  const receipt = JSON.parse(await fs.readFile(path.join(extracted, "memo-protected-release.json"), "utf8"));
  const result = { startedAt: new Date().toISOString(), head: receipt.commit, tree: receipt.tree, cases: [] };
  const injectedAbort = process.env.SRL19_INJECT_WRITE_ABORT === "1";
  result.testFault = injectedAbort ? "IndexedDB write transaction abort injected in synthetic fixture" : "CDP quota override before product navigation";
  const start = process.hrtime.bigint();
  const elapsed = () => Number(process.hrtime.bigint() - start) / 1e6;
  const pass = (name, detail) => result.cases.push({ name, status: "PASS", detail });
  let server, proxy, browser;
  const denied = [];
  try {
    server = spawn("python3", [path.join(extracted, "launch-trial.py"), "--protected-origin", "--serve-only"], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    result.childSpawnMs = elapsed();
    let serverOutput = "";
    let serverError = "";
    server.stdout.on("data", data => { serverOutput += data; });
    server.stderr.on("data", data => { serverError += data; });
    const deadline = Date.now() + 6000;
    while (!serverOutput.includes(receipt.commit)) {
      if (server.exitCode !== null || Date.now() > deadline) throw Error("Protected server did not start: " + serverError);
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    result.serverReadyLogMs = elapsed();

    const application = await readHttp(base + "app.js");
    result.firstFullHttpMs = elapsed();
    assert.equal(application.status, 200);
    assert.equal(Number(application.headers["content-length"]), application.body.length);
    assert.equal(application.headers["transfer-encoding"], undefined);
    assert.equal(digest(application.body), receipt.files["app.js"]);
    pass("Protected launcher serves full Git-pinned app.js with Content-Length",
      { bytes: application.body.length, sha256: digest(application.body) });

    proxy = await startDenyProxy(denied, new Set([origin]));
    browser = await chromium.launch({
      executablePath: process.env.SRL19_CHROMIUM,
      headless: true,
      chromiumSandbox: true,
      proxy: { server: proxy.url, bypass: "<-loopback>" },
      args: ["--disable-background-networking", "--disable-sync", "--disable-gpu", "--disable-software-rasterizer"],
    });
    result.browser = browser.version();
    result.browserLaunchMs = elapsed();
    const context = await browser.newContext({ serviceWorkers: "block", acceptDownloads: true });
    await context.route("**/*", route => {
      const url = new URL(route.request().url());
      if (url.origin === origin) return route.continue();
      if (["cdn.jsdelivr.net", "fonts.googleapis.com"].includes(url.hostname)) {
        return route.fulfill({ status: 200, contentType: url.pathname.endsWith(".css") ? "text/css" : "application/javascript", body: "" });
      }
      return route.abort();
    });
    await context.addInitScript(() => {
      globalThis.srl19TxErrors = [];
      globalThis.srl19InjectAborts = false;
      const original = IDBDatabase.prototype.transaction;
      IDBDatabase.prototype.transaction = function (...args) {
        const tx = original.apply(this, args);
        const stores = typeof args[0] === "string" ? [args[0]] : Array.from(args[0]);
        const rejectWrite = globalThis.srl19InjectAborts && args[1] === "readwrite" &&
          stores.some(name => ["notes", "attachments"].includes(name));
        tx.addEventListener("abort", () => globalThis.srl19TxErrors.push(tx.error?.name ?? (rejectWrite ? "InjectedAbort" : null)));
        if (rejectWrite) queueMicrotask(() => {
          try { tx.abort(); }
          catch (error) { globalThis.srl19TxErrors.push("InjectionFailed:" + error.name); }
        });
        return tx;
      };
    });
    const page = await context.newPage();
    const cdp = await context.newCDPSession(page);
    if (!injectedAbort) {
      const quotaSize = 256 * 1024;
      await cdp.send("Storage.overrideQuotaForOrigin", { origin, quotaSize });
      assert.equal((await cdp.send("Storage.getUsageAndQuota", { origin })).overrideActive, true);
    }
    const editor = page.locator("#editor");
    const status = page.locator("#editorRescueStatus");
    const verifiedInput = page.locator("#editorRescueVerifyInput");
    const savedCheckButton = page.locator("#editorRescueCheckStoredBtn");
    const storedStatus = page.locator("#editorRescueStoredStatus");
    const browserStatus = page.locator("#browserSaveStatusBtn");
    assert.equal((await page.goto(base, { waitUntil: "commit" })).status(), 200);
    result.browserHttpResponseMs = elapsed();
    await page.locator("#appStartupGuard").waitFor({ state: "hidden", timeout: 15000 });
    await editor.waitFor({ state: "visible", timeout: 15000 });
    result.browserEditorVisibleMs = elapsed();
    assert.equal(await page.evaluate(() => MemoNexusDailyTrial.protectedOrigin), true);
    const initial = "Synthetic original, Unicode 日本語";
    await page.locator("#titleInput").fill("SRL19 independent draft");
    await editor.fill(initial);
    await page.waitForFunction(() => document.querySelector("#browserSaveStatusBtn")?.dataset.state === "saved");
    await browserStatus.click();
    await savedCheckButton.click();
    await page.waitForFunction(() => document.querySelector("#editorRescueStoredStatus").textContent.includes("一致しました"));
    pass("IndexedDB readback matched committed title, body and revision", { detail: await storedStatus.textContent() });
    await page.locator('[data-close-status-popover]').first().click();

    const tiny = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");
    await page.locator("#attachmentInput").setInputFiles({ name: "preserved.gif", mimeType: "image/gif", buffer: tiny });
    await page.waitForFunction(() => document.querySelector("#attachmentStatus")?.textContent.includes("追加しました"));
    const previousDurable = await page.evaluate(async () => {
      const stored = (await getStoredNoteSnapshots([currentId])).get(currentId);
      return { body: stored.body, revision: stored.revision };
    });
    if (injectedAbort) await page.evaluate(() => { globalThis.srl19InjectAborts = true; });
    const large = Buffer.concat([Buffer.from("%PDF-1.7\n"), randomBytes(1024 * 1024), Buffer.from("\n%%EOF\n")]);
    await page.locator("#attachmentInput").setInputFiles({ name: "failed-original.pdf", mimeType: "application/pdf", buffer: large });
    await page.locator("#attachmentStatus.error").waitFor({ state: "attached", timeout: 12000 }).catch(async error => {
      result.attachmentFaultEvidence = { status: await page.locator("#attachmentStatus").textContent(),
        usage: await cdp.send("Storage.getUsageAndQuota", { origin }),
        transactionErrors: await page.evaluate(() => globalThis.srl19TxErrors) };
      throw error;
    });
    const unsaved = randomBytes(420 * 1024).toString("base64").match(/.{1,96}/g).join("\n");
    await editor.evaluate((element, text) => {
      element.value = text;
      element.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText" }));
    }, unsaved, { timeout: 10000 });
    await page.waitForFunction(() => document.querySelector("#browserSaveStatusBtn")?.dataset.state === "error", null, { timeout: 15000 });
    const localErrors = await page.evaluate(() => globalThis.srl19TxErrors);
    const faultName = injectedAbort ? "InjectedAbort" : "QuotaExceededError";
    assert.ok(localErrors.filter(error => error === faultName).length >= 2, JSON.stringify(localErrors));
    await browserStatus.click();
    await savedCheckButton.click();
    await page.waitForFunction(() => document.querySelector("#editorRescueStoredStatus").textContent.includes("一致しません"));
    const currentDurable = await page.evaluate(async () => {
      const stored = (await getStoredNoteSnapshots([currentId])).get(currentId);
      return { body: stored.body, revision: stored.revision };
    });
    assert.deepEqual(currentDurable, previousDurable);
    pass("Combined write failures retain old durable edition and report readback mismatch",
      { faultName, detectedFailures: localErrors.length, durableRevision: currentDurable.revision, detail: await storedStatus.textContent() });

    async function download(selector) {
      const pending = page.waitForEvent("download");
      await page.locator(selector).click();
      const file = await pending;
      return { path: await file.path(), name: file.suggestedFilename() };
    }

    async function chooseFile(bytes, choiceName, expected) {
      await verifiedInput.setInputFiles({ name: choiceName, mimeType: "application/octet-stream", buffer: bytes });
      await page.waitForFunction(text => document.querySelector("#editorRescueStatus").textContent.includes(text), expected);
    }

    const archive = await download("#editorRescueZipBtn");
    await page.waitForFunction(() => document.querySelector("#editorRescueStatus").textContent.includes("ダウンロードを要求"));
    const rescuedZip = await fs.readFile(archive.path);
    const zipCheck = JSON.parse(execFileSync("python3", ["-c", [
      "from hashlib import sha256", "from zipfile import ZipFile", "from pathlib import Path", "import json, sys",
      "with ZipFile(Path(sys.argv[1])) as z:",
      "    assert z.testzip() is None",
      "    m = json.loads(z.read('rescue.json'))",
      "    h = lambda name: sha256(z.read(name)).hexdigest()",
      "    print(json.dumps(dict(body=h('body.txt'), metadata=m['note'],",
      "      assets={a['fileName']:dict(source=a['source'], actual=h(a['path']), declared=a['sha256']) for a in m['attachments']})))",
    ].join("\n"), archive.path], { encoding: "utf8" }));
    assert.equal(zipCheck.body, digest(Buffer.from(unsaved)));
    assert.equal(zipCheck.metadata.durableRevision, null);
    assert.equal(zipCheck.metadata.revisionBasis, "editor-in-memory");
    assert.ok(zipCheck.metadata.editorRevision > currentDurable.revision);
    assert.deepEqual(zipCheck.assets, {
      "preserved.gif": { source: "displayed", actual: digest(tiny), declared: digest(tiny) },
      "failed-original.pdf": { source: "failed-addition-original", actual: digest(large), declared: digest(large) },
    });
    pass("ZIP independently parsed with CRC and exact bytes for unsaved draft, stored and failed attachments",
      { resolution: "ZIP round-trip verified at file level", draftRevision: zipCheck.metadata.editorRevision,
        durableRevision: zipCheck.metadata.durableRevision, assets: zipCheck.assets, bodySha256: zipCheck.body });

    const corrupted = Buffer.from(rescuedZip);
    corrupted[corrupted.length - 5] ^= 0xff;
    await chooseFile(corrupted, archive.name, "一致しません");
    await chooseFile(rescuedZip, archive.name, "救済ファイル照合済み");
    assert.match(await status.textContent(), /復元未確認・最新性不明/);
    pass("Same-length tampered ZIP rejected and exact ZIP acknowledged after explicit readback",
      { sha256: digest(rescuedZip), bytes: rescuedZip.length });

    const plain = await download("#editorRescueTextBtn");
    const rescuedText = await fs.readFile(plain.path);
    assert.equal(digest(rescuedText), zipCheck.body);
    await chooseFile(rescuedZip, archive.name, "一致しません");
    await chooseFile(rescuedText, plain.name, "救済ファイル照合済み");
    assert.match(await status.textContent(), /本文のみ/);
    pass("TXT readback covers exact unsaved body and supersedes the active verification receipt",
      { sha256: digest(rescuedText), bytes: rescuedText.length });
    await page.evaluate(() => {
      const read = File.prototype.arrayBuffer;
      const digest = SubtleCrypto.prototype.digest;
      const delayedBuffers = new WeakSet();
      File.prototype.arrayBuffer = async function () {
        if (this.name !== "synthetic-first-slow.txt") return read.call(this);
        await new Promise(resolve => { globalThis.srl19FinishFirstVerification = resolve; });
        const buffer = await read.call(this);
        delayedBuffers.add(buffer);
        return buffer;
      };
      SubtleCrypto.prototype.digest = async function (algorithm, bytes) {
        const hash = await digest.call(this, algorithm, bytes);
        if (delayedBuffers.has(bytes)) globalThis.srl19FirstDigestComplete = true;
        return hash;
      };
    });
    await verifiedInput.setInputFiles({ name: "synthetic-first-slow.txt", mimeType: "text/plain", buffer: rescuedText });
    await page.waitForFunction(() => typeof globalThis.srl19FinishFirstVerification === "function");
    await chooseFile(Buffer.from("different"), "synthetic-second-mismatch.txt", "一致しません");
    await page.evaluate(() => globalThis.srl19FinishFirstVerification());
    await page.waitForFunction(() => globalThis.srl19FirstDigestComplete === true);
    const observed = await status.textContent();
    const stale = !observed.includes("一致しません");
    result.cases.push({ name: "Older verification does not overwrite result of later selection",
      status: stale ? "FAIL" : "PASS", detail: observed });
    result.status = stale ? "PARTIAL" : "PASS";
  } catch (error) {
    result.status = "FAIL";
    result.error = error.stack;
    process.exitCode = 1;
  } finally {
    if (browser) await browser.close();
    if (proxy) await proxy.close();
    if (server && server.exitCode === null && server.signalCode === null) {
      const stopped = once(server, "exit");
      server.kill("SIGTERM");
      await stopped;
    }
    result.untilMs = elapsed();
    result.offLoopbackRequestsDenied = denied.length;
    result.finishedAt = new Date().toISOString();
    await fs.writeFile(output, JSON.stringify(result, null, 2) + "\n", { flag: "wx" });
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
