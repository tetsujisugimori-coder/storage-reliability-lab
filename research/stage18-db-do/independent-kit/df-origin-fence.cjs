"use strict";

const assert = require("node:assert/strict");
const { spawn, execFileSync } = require("node:child_process");
const { once } = require("node:events");
const { randomUUID } = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const { chromium } = require(process.env.MR11_PLAYWRIGHT_MODULE || "playwright");
const { TRIAL, attachGif, edit, inspect, observer, ready, sha, startDenyProxy, startServer } =
  require("./browser-kit.cjs");

const working = path.resolve(__dirname, "..");
const [old, source, targetArg] = process.argv.slice(2).map(value => path.resolve(value));
const protectedPort = Number(process.env.SRL18_PROTECTED_PORT || 0);
const git = (...args) => execFileSync("git", ["-c", "safe.directory=" + targetArg.replaceAll("\\", "/"),
  "-C", targetArg, ...args], {encoding: "utf8"}).trim();
const revision = git("show", "-s", "--format=%H %T").split(" ");
const auditId = "df-" + randomUUID();
const runRoot = path.join(working, "local-only", auditId);
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

async function withFence(lock, action) {
  const holder = spawn("py", ["-3", path.join(__dirname, "hold-synthetic-idb-lock.py"), lock], {
    stdio: ["pipe", "pipe", "pipe"], windowsHide: true,
  });
  const done = once(holder, "exit");
  const errors = [];
  holder.stderr.on("data", chunk => errors.push(String(chunk)));
  try {
    const result = await Promise.race([
      once(holder.stdout, "data").then(([chunk]) => String(chunk).trim()),
      done.then(() => ""),
      delay(4000).then(() => ""),
    ]);
    if (result !== "SHARE_READ") throw Error(result || "Synthetic holder did not start. " + errors.join(""));
    return await action();
  } finally {
    if (holder.exitCode === null) holder.stdin.end();
    await done;
  }
}

async function main() {
  await fs.mkdir(runRoot, { recursive: false });
  const requests = [];
  const proxyRejections = [];
  const report = {
    spec: "SRL18-DF-EDGE/1", runId: auditId, startedAt: new Date().toISOString(),
    tracked: git("status", "--porcelain", "-uno"),
    node: process.version, playwright: require((process.env.MR11_PLAYWRIGHT_MODULE || "playwright") + "/package.json").version,
    chromeSandbox: true, targetHead: revision[0], targetTree: revision[1], mode: protectedPort ? "protected-origin" : "plain-origin",
    input: {
      pr472AppSha256: sha(await fs.readFile(path.join(old, "app.js"))),
      pr477AppSha256: sha(await fs.readFile(path.join(source, "app.js"))),
      candidateAppSha256: sha(await fs.readFile(path.join(targetArg, "app.js"))),
    },
    cases: [],
  };
  const previous = await startServer({ old, source }, "source", requests);
  let active, proxy;
  const contexts = new Set();
  async function connect(profile) {
    const context = await chromium.launchPersistentContext(path.join(runRoot, profile), {
      channel: "msedge", headless: true, serviceWorkers: "allow", chromiumSandbox: true,
      proxy: { server: proxy.url, bypass: "<-loopback>" },
      args: ["--disable-background-networking", "--disable-sync", "--no-first-run",
        "--disable-gpu", "--disable-software-rasterizer",
        "--disable-features=msImplicitSignin,msSingleSignOnOSForPrimaryAccount,msEdgeAccountConsistency"],
    });
    contexts.add(context);
    return context;
  }
  async function close(context) {
    if (!context) return;
    await context.close();
    contexts.delete(context);
  }
  function record(id, group, result) { report.cases.push({ id, group, status: "PASS", result }); }
  try {
    active = await startServer({ target: targetArg, "old-on-target": old }, "target", requests, { port: protectedPort });
    proxy = await startDenyProxy(proxyRejections, new Set([previous.origin, active.origin]));
    const targetUrl = active.origin + (protectedPort ? TRIAL : "/");
    let oldContext = await connect("legacy");
    const candidateContext = await connect("new");
    let oldPage = oldContext.pages()[0];
    let sourceInfo = await ready(oldPage, previous.origin + "/");
    let oldReader = await observer(oldContext, previous.origin);
    const newPage = candidateContext.pages()[0];
    const newInfo = await ready(newPage, targetUrl);
    const newReader = await observer(candidateContext, active.origin);
    const browser = await candidateContext.newCDPSession(newPage);
    report.browser = (await browser.send("Browser.getVersion")).product;
    await browser.detach();
    await edit(oldPage, oldReader, sourceInfo.name, sourceInfo.id, "fixture before final capture", "Legacy control");
    await attachGif(oldPage, oldReader, sourceInfo);
    const sourceAtCapture = await inspect(oldReader, sourceInfo.name);
    await edit(newPage, newReader, newInfo.name, newInfo.id, "fixture destination target", "Target control");
    await attachGif(newPage, newReader, newInfo);
    const candidateBefore = await inspect(newReader, newInfo.name);
    assert.equal(sourceAtCapture.exists, true);
    assert.equal(candidateBefore.exists, true);
    const targetBankReadableInOld = await observer(oldContext, active.origin);
    assert.equal((await inspect(targetBankReadableInOld, newInfo.name)).exists, false);
    const oldBankInNewProfile = await observer(candidateContext, previous.origin);
    assert.equal((await inspect(oldBankInNewProfile, sourceInfo.name)).exists, false);
    record("same-origin-profiles-separate", "B", { candidateVisibleInLegacyProfile: false, legacyVisibleInCandidateProfile: false });
    previous.deploy("old");
    sourceInfo = await ready(oldPage, previous.origin + "/");
    const sameOriginRead = await inspect(oldReader, sourceInfo.name);
    assert.equal(sameOriginRead.stores.notes.find(row => row.id === sourceInfo.id)?.body, "fixture before final capture");
    assert.deepEqual(sameOriginRead.stores.attachments, sourceAtCapture.stores.attachments);
    await edit(oldPage, oldReader, sourceInfo.name, sourceInfo.id, "same origin legacy wrote after final capture");
    const afterOnline = await inspect(oldReader, sourceInfo.name);
    assert.notEqual(afterOnline.storesSha256, sourceAtCapture.storesSha256);
    assert.equal((await inspect(newReader, newInfo.name)).storesSha256, candidateBefore.storesSha256);
    record("unmodified-legacy-writer-after-capture", "B", { before: sourceAtCapture.storesSha256,
      after: afterOnline.storesSha256, destinationUnchanged: candidateBefore.storesSha256 });
    await oldPage.locator("#settingsBtn").click();
    await oldPage.locator("#prepareOfflineBtn").click();
    await oldPage.waitForFunction(() => document.querySelector("#offlinePreparationStatus")?.dataset.ready === "true",
      null, { timeout: 25000 });
    await close(oldContext);
    oldContext = await connect("legacy");
    oldPage = oldContext.pages()[0];
    oldReader = await observer(oldContext, previous.origin);
    previous.available(false);
    const offlineResponse = await oldPage.goto(previous.origin + "/", {waitUntil: "commit"});
    assert.ok(offlineResponse?.fromServiceWorker());
    await oldPage.locator("#appStartupGuard").waitFor({ state: "hidden" });
    const offlineRuntime = await oldPage.evaluate(() => ({ db: db.name, id: currentId }));
    assert.equal(offlineRuntime.db, sourceInfo.name);
    await edit(oldPage, oldReader, offlineRuntime.db, offlineRuntime.id, "offline legacy wrote after final capture");
    const afterOffline = await inspect(oldReader, sourceInfo.name);
    assert.notEqual(afterOffline.storesSha256, afterOnline.storesSha256);
    assert.equal((await inspect(newReader, newInfo.name)).storesSha256, candidateBefore.storesSha256);
    assert.ok(candidateBefore.stores.attachments.length > 0);
    record("delivery-stopped-offline-legacy-can-write-source", "B", {
      servedByServiceWorker: true, sourceAfter: afterOffline.storesSha256,
      destinationUnchanged: candidateBefore.storesSha256,
      destinationAttachmentHashes: candidateBefore.stores.attachments.map(row => row.blob.sha256),
    });
    const port = new URL(previous.origin).port;
    const lock = path.join(runRoot, "legacy", "Default", "IndexedDB",
      "http_127.0.0.1_" + port + ".indexeddb.leveldb", "LOCK");
    await assert.rejects(withFence(lock, async () => {}), /WINERROR_32/);
    record("a-still-open-source-defeats-holder-acquisition", "A", {winError: 32});
    await close(oldContext);
    const lockHash = sha(await fs.readFile(lock));
    await withFence(lock, async () => {
      let directWrite = "allowed";
      try { await (await fs.open(lock, "r+")).close(); }
      catch (error) { directWrite = error.code; }
      assert.notEqual(directWrite, "allowed");
      oldContext = await connect("legacy");
      oldPage = oldContext.pages()[0];
      previous.available(false);
      const response = await oldPage.goto(previous.origin + "/", { waitUntil: "commit" });
      await oldPage.locator("#appStartupMessage").waitFor({ state: "visible", timeout: 14000 });
      await oldPage.waitForFunction(() => /保存|読み|保護|開け|利用/.test(document.querySelector("#appStartupMessage")?.textContent || ""),
        null, {timeout: 12000});
      const open = await oldPage.evaluate(async name => {
        const request = indexedDB.open(name);
        return new Promise(resolve => {
          const deadline = setTimeout(() => resolve("TIMEOUT"), 6000);
          const finish = value => { clearTimeout(deadline); resolve(value); };
          request.onupgradeneeded = () => request.transaction.abort();
          request.onsuccess = () => { request.result.close(); finish("OPEN"); };
          request.onerror = () => finish(request.error?.name);
          request.onblocked = () => finish("BLOCKED");
        });
      }, sourceInfo.name);
      assert.equal(open, "UnknownError");
      assert.equal(await oldPage.locator("#editor").isVisible(), false);
      assert.equal(response?.fromServiceWorker(), true);
      const localStorageStillWritable = await oldPage.evaluate(() => {
        localStorage.setItem("srl18-synthetic-negative-only", "still-writable");
        return localStorage.getItem("srl18-synthetic-negative-only") === "still-writable";
      });
      assert.equal(localStorageStillWritable, true);
      record("closed-profile-exact-legacy-idb-fenced-and-launch-refused", "A", {
        exactLockHash: lockHash, directWrite, browserOpen: open, servedByServiceWorker: true,
        localStorageStillWritable,
      });
      await close(oldContext);
    });
    previous.available(true);
    oldContext = await connect("legacy");
    oldPage = oldContext.pages()[0];
    const restored = await ready(oldPage, previous.origin + "/");
    assert.equal(restored.name, sourceInfo.name);
    const finalReader = await observer(oldContext, previous.origin);
    assert.equal((await inspect(finalReader, sourceInfo.name)).storesSha256, afterOffline.storesSha256);
    assert.equal((await inspect(newReader, newInfo.name)).storesSha256, candidateBefore.storesSha256);
    record("release-fence-original-source-and-destination-readback", "A", {
      sourceUnchanged: afterOffline.storesSha256, destinationUnchanged: candidateBefore.storesSha256,
    });
    if (!protectedPort) {
      active.deploy("old-on-target");
      const deliberatelyUnisolated = await candidateContext.newPage();
      const collision = await ready(deliberatelyUnisolated, targetUrl);
      assert.equal(collision.name, newInfo.name);
      assert.equal(collision.id, newInfo.id);
      await edit(deliberatelyUnisolated, newReader, collision.name, collision.id,
        "synthetic same profile and origin collision control");
      const afterCollision = await inspect(newReader, newInfo.name);
      assert.notEqual(afterCollision.storesSha256, candidateBefore.storesSha256);
      record("with-isolation-removed-exact-legacy-can-alter-destination", "B", {
        deliberateSameOrigin: true, deliberateSameProfile: true, modifiedDestination: afterCollision.storesSha256,
      });
    }
    report.status = "SYNTHETIC_SCOPE_PASS";
  } catch (error) {
    report.status = "FAIL";
    report.error = String(error.message).slice(0, 260);
    process.exitCode = 1;
  } finally {
    await Promise.allSettled([...contexts].map(context => context.close()));
    if (proxy) await proxy.close();
    if (active) await active.close();
    await previous.close();
    report.finishedAt = new Date().toISOString();
    report.syntheticRequestHashes = [...new Set(requests.map(row => row.sha256))];
    report.deniedOffLoopbackCount = proxyRejections.length;
    await fs.writeFile(path.join(working, "evidence", auditId + ".json"),
      JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
    console.log(auditId, report.status, report.error || "");
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
