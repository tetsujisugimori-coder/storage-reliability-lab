"use strict";

const assert = require("node:assert/strict");
const { once } = require("node:events");
const { spawn } = require("node:child_process");
const fs = require("node:fs/promises");
const path = require("node:path");
const { createHash, randomUUID } = require("node:crypto");
const { chromium } = require(process.env.MR11_PLAYWRIGHT_MODULE || "playwright");
const { gif, sha, inspect, manuscript, ready, eventually, edit, attachGif, choose, observer, startDenyProxy, startServer: serveFixture } =
  require("../../stage16-by-cn/kit/mr11-kit/browser-kit.cjs");

const root = path.resolve(process.argv[2]);
const evidence = path.resolve(process.argv[3]);
const url = "http://127.0.0.1:48722/__memo_daily_trial__/";
const origin = new URL(url).origin;
const useFixture = process.argv.includes("--isolated-fixture");
const runId = randomUUID();
const profile = path.join(evidence, "isolated-profile");

async function openReader(context) {
  if (useFixture) return observer(context, origin);
  const page = await context.newPage();
  const response = await page.goto(url + "__memo_verified_release__");
  assert.ok(response.ok());
  return page;
}

async function startServer() {
  const child = spawn(process.env.SRL17_PYTHON || "python",
    [path.join(root, "launch-trial.py"), "--protected-origin", "--serve-only"],
    { cwd: root, windowsHide: true });
  try {
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error("The launcher did not become ready.")), 12000);
      const done = error => { clearTimeout(timeout); if (error) reject(error); else resolve(); };
      child.stdout.once("data", data => done(data.toString().includes("Protected synthetic trial:") ? null :
        new Error("The launcher did not identify its protected origin.")));
      child.stderr.once("data", data => done(new Error(data.toString().trim())));
      child.once("error", done);
      child.once("exit", code => done(new Error("Launcher exited " + code)));
    });
    return child;
  } catch (error) {
    child.kill();
    throw error;
  }
}

async function main() {
  await fs.mkdir(evidence);
  const receipt = await fs.readFile(path.join(root, "memo-protected-release.json"));
  const release = JSON.parse(receipt);
  const report = {
    spec: "SRL18-WIN-A-GUI/1", runId, started: new Date().toISOString(), node: process.version,
    head: release.commit, tree: release.tree, browser: null, cases: [],
    transport: useFixture ? "isolated static fixture serving exact ZIP assets" : "protected Python launcher",
  };
  async function start() {
    const trial = await chromium.launchPersistentContext(profile, {
    channel: "msedge", headless: !process.argv.includes("--visible"), chromiumSandbox: true,
    viewport: { width: 1340, height: 920 }, acceptDownloads: true, timeout: 20000,
    proxy: { server: proxy.url, bypass: "<-loopback>" },
    args: ["--disable-gpu", "--disable-sync", "--disable-background-networking", "--disable-quic",
      "--disable-features=msImplicitSignin,msSingleSignOnOSForPrimaryAccount,msEdgeAccountConsistency"],
    });
    await trial.route("**/*", route => {
      const requests = new URL(route.request().url());
      if (requests.origin === origin) return route.continue();
      if (["cdn.jsdelivr.net", "fonts.googleapis.com"].includes(requests.hostname)) {
        const contentType = requests.pathname.endsWith(".css") || requests.hostname === "fonts.googleapis.com"
          ? "text/css" : "application/javascript";
        return route.fulfill({ status: 200, contentType, body: "" });
      }
      return route.abort();
    });
    return trial;
  }
  let server, context, proxy, fixture;
  function record(id, result) { report.cases.push({ id, status: "PASS", result }); }
  try {
    if (useFixture) fixture = await serveFixture({ candidate: path.join(root, "app") }, "candidate", [], { port: 48722 });
    else server = await startServer();
    proxy = await startDenyProxy([], new Set([origin]));
    if (!useFixture) {
      const released = await fetch(url + "__memo_verified_release__").then(response => response.json());
      assert.equal(released.commit, report.head);
      assert.equal(released.tree, report.tree);
      assert.equal(released.receiptSha256, sha(receipt));
    }
    for (const file of ["index.html", "app.js", "backup-workspace/cycle17-migration.html"]) {
      const response = await fetch(url + file);
      assert.ok(response.ok, file);
      const digest = createHash("sha256").update(Buffer.from(await response.arrayBuffer())).digest("hex");
      assert.equal(digest, release.files[file], file);
    }
    record(useFixture ? "fixed package bytes served by static fixture" : "fixed package served by protected launcher", true);
    context = await start();
    let [page] = context.pages();
    const pending = new Set();
    const localAsset = request => {
      const address = new URL(request.url());
      return address.origin === origin ? address.pathname : address.hostname;
    };
    page.on("request", request => pending.add(localAsset(request)));
    page.on("requestfinished", request => pending.delete(localAsset(request)));
    page.on("requestfailed", request => pending.delete(localAsset(request)));
    let reader = await openReader(context);
    report.browser = context.browser().version();
    page.setDefaultTimeout(6000);
    let opened;
    try { opened = await ready(page, url); }
    catch (error) { report.pendingAtStartup = [...pending]; throw error; }
    assert.match(await page.locator("#protectedTrialStorageNotice").innerText(), /現用移行は保留/);
    await page.locator("#newBtn").click();
    await page.waitForFunction(id => currentId !== id, opened.id);
    const target = { name: opened.name, id: await page.evaluate(() => currentId) };
    const title = "SRL17 合成原稿";
    const body = "SRL17 synthetic draft " + runId;
    const persisted = async () => manuscript(await inspect(reader, target.name), target.id);
    const waitRecord = fn => eventually(persisted, fn, 10000);
    await edit(page, reader, target.name, target.id, body, title);
    const original = await attachGif(page, reader, target);
    assert.equal(original.note.title, title);
    assert.equal(original.note.body, body);
    assert.equal(original.attachments[0].blob.sha256, sha(gif));
    record("new edit and complete attachment", { originalRevision: original.note.revision, attachment: sha(gif) });
    if (!await page.locator("#contextMemoListTab").isVisible()) await page.locator("#collectionsBtn").click();
    await page.locator("#contextMemoListTab").click();
    await page.locator("#searchInput").fill(body);
    await page.locator("#memoList").getByText(title, { exact: true }).waitFor();
    await page.locator("#searchInput").fill("");
    record("search via usual GUI", true);

    if (!await page.locator("#contextTagTab").isVisible()) await page.locator("#collectionsBtn").click();
    await page.locator("#contextTagTab").click();
    await page.locator("#createTagBtn").click();
    await page.locator("#createTagNameInput").fill("SRL17 tagging");
    await page.locator("#createTagForm button[type=submit]").click();
    await page.locator("#createTagDialog").waitFor({ state: "hidden" });
    await page.locator("#featurePaletteToggle").click();
    await page.locator("#focusNoteTagBtn").click();
    await page.locator("#noteTagInput").fill("SRL17 tagging");
    await page.locator("#noteTagForm button[type=submit]").click();
    await waitRecord(row => row.note?.tags?.length === 1);
    if (!await page.locator("#addCollectionBtn").isVisible()) await page.locator("#collectionsBtn").click();
    await page.locator("#addCollectionBtn").click();
    const rename = page.locator("#collectionTree input");
    await rename.fill("SRL17 parent");
    await rename.press("Enter");
    const lookup = () => inspect(reader, target.name);
    const parent = (await eventually(lookup, snap => snap.stores.collections.some(row => row.name === "SRL17 parent")))
      .stores.collections.find(row => row.name === "SRL17 parent");
    await page.locator("#addCollectionBtn").click();
    await rename.fill("SRL17 child");
    await rename.press("Enter");
    await eventually(lookup, snap => snap.stores.collections.some(row => row.name === "SRL17 child" && row.parentId === parent.id));
    record("tag assignment and parent-child hierarchy", true);

    await choose(page, target.id);
    page.once("dialog", dialog => dialog.accept());
    await page.locator("#deleteBtn").click();
    await waitRecord(row => Boolean(row.note?.deletedAt));
    if (!await page.locator("#contextMemoListTab").isVisible()) await page.locator("#collectionsBtn").click();
    await page.locator("#contextMemoListTab").click();
    await page.locator("#restoreDeletedNoteBtn").click();
    const restored = await waitRecord(row => row.note && !row.note.deletedAt);
    assert.equal(restored.note.body, body);
    assert.deepEqual(restored.attachments, original.attachments);
    record("trash and restore keep attachment", true);

    const diagnostic = await page.evaluate(() => ({
      protectedOrigin: MemoNexusDailyTrial.protectedOrigin, folderEnabled: localSupport().supported,
    }));
    assert.deepEqual(diagnostic, { protectedOrigin: true, folderEnabled: false });
    record("protected origin and disabled external folder", diagnostic);

    const zipEvent = page.waitForEvent("download", { timeout: 10000 });
    await page.locator("#backupBtn").click();
    const zip = await zipEvent;
    const bytes = await fs.readFile(await zip.path());
    assert.equal(bytes.subarray(0, 4).toString("hex"), "504b0304");
    record("portable backup ZIP from usual GUI", { bytes: bytes.length, sha256: sha(bytes) });

    await page.locator("#settingsBtn").click();
    await page.locator("#prepareOfflineBtn").click();
    await page.waitForFunction(() => document.querySelector("#offlinePreparationStatus").dataset.ready === "true",
      null, { timeout: 35000 });
    await context.close();
    context = await start();
    [page] = context.pages();
    reader = await openReader(context);
    await context.setOffline(true);
    const response = await page.goto(url, { waitUntil: "commit" });
    assert.equal(response.fromServiceWorker(), true);
    await page.locator("#appStartupGuard").waitFor({ state: "hidden", timeout: 18000 });
    await choose(page, target.id);
    assert.equal(await page.locator("#editor").inputValue(), body);
    assert.deepEqual(await persisted(), restored);
    record("actual offline SW after browser restart", true);

    await context.setOffline(false);
    const lab = await context.newPage();
    await lab.goto(url + "backup-workspace/cycle17-migration.html");
    await lab.locator("#connect").click();
    await lab.locator("#stage").click();
    await lab.locator("#write-source").click();
    await lab.locator("#freeze").click();
    await lab.locator("#capture").click();
    await lab.locator("#approve").check();
    await lab.locator("#activate").click();
    await lab.locator("#write-active").click();
    await lab.locator("#release").click();
    await lab.locator("#write-source").click();
    await lab.locator("#compare").click();
    await lab.locator("#rescue").click();
    await lab.waitForFunction(() => document.querySelector("#status").textContent.includes("別ID"));
    record("synthetic migration and fresh ID rescue via normal GUI", true);
  } catch (error) {
    report.error = error.stack;
    process.exitCode = 1;
  } finally {
    if (context) await context.close().catch(() => {});
    if (proxy) await proxy.close().catch(() => {});
    if (fixture) await fixture.close().catch(() => {});
    if (server && server.exitCode === null) {
      const exited = once(server, "exit");
      server.kill();
      await exited;
    }
    report.finished = new Date().toISOString();
    await fs.writeFile(path.join(evidence, "distribution-result.json"), JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
    console.log(report.runId, report.cases.map(row => row.id), report.error ?? "PASS");
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
