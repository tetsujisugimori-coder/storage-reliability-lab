"use strict";
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { spawn } = require("node:child_process");
const fs = require("node:fs/promises");
const path = require("node:path");
const { connect, until } = require("./edge-startup-proof.cjs");
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const hash = value => createHash("sha256").update(value).digest("hex");

async function readDurable(id) {
  if (!db) return null;
  const connection = await new Promise((resolve, reject) => {
    const open = indexedDB.open(db.name, db.version);
    open.onupgradeneeded = () => open.transaction.abort();
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = connection.transaction("notes", "readonly");
      const read = tx.objectStore("notes").get(id);
      tx.oncomplete = () => resolve(read.result ? { id: read.result.id, title: read.result.title,
        body: read.result.body, revision: read.result.revision } : null);
      tx.onabort = () => reject(tx.error);
    });
  } finally { connection.close(); }
}

async function run() {
  const root = await fs.realpath(path.resolve(process.argv[2]));
  const archive = path.resolve(process.argv[3]);
  const input = path.resolve(process.argv[4]);
  const output = path.resolve(process.argv[5]);
  const scope = await fs.realpath(__dirname);
  for (const name of [root, input, output]) assert.ok(name.startsWith(scope + path.sep));
  const previousRun = JSON.parse(await fs.readFile(input));
  assert.equal(hash(await fs.readFile(archive)), previousRun.packageSha);
  const receipt = await fs.readFile(path.join(root, "memo-protected-release.json"));
  const release = JSON.parse(receipt);
  assert.equal(release.commit, previousRun.head);
  assert.equal(release.tree, previousRun.tree);
  assert.equal(release.origin, previousRun.origin);
  assert.match(release.origin, /^http:\/\/127\.0\.0\.1:\d+$/);
  const rootUrl = release.origin + release.scope;
  const runtime = (await fs.readFile(path.join(root, "launch-trial.py"), "utf8"))
    .match(/PROTECTED_RUNTIME = "(sr\d+-protected-runtime)"/)?.[1];
  assert.ok(runtime);
  const activePort = path.join(root, runtime, "edge-profile", "DevToolsActivePort");
  const proof = previousRun.tests.find(row => row.name === "retarget-keeps-queued-edit-on-origin-note" && row.status === "PASS")?.original;
  assert.ok(proof, "the supplied report has no durable keyboard body witness");
  const playwrightName = process.env.SRL23_PLAYWRIGHT_MODULE || "playwright";
  const { chromium } = require(playwrightName);
  const report = { spec: "SRL23-FV-FW-EDGE-RESTART/1", runId: path.basename(output), started: new Date().toISOString(),
    head: release.commit, tree: release.tree, packageSha: previousRun.packageSha, previousRun: previousRun.runId,
    origin: release.origin, status: "FAIL", phases: {} };

  async function phase(offline) {
    const key = offline ? "offline" : "relaunch";
    const ran = report.phases[key] = { status: "FAIL", started: new Date().toISOString() };
    const previous = await fs.readFile(activePort, "utf8").catch(() => "");
    const flags = offline ? ["--offline-restart"] : [];
    const launcher = spawn("python", ["-B", path.join(__dirname, "debug-launch.py"), root, ...flags],
      { cwd: root, stdio: ["ignore", "pipe", "pipe"] });
    let exit = null, log = "", transport;
    launcher.on("exit", (code, signal) => { exit = { code, signal }; });
    launcher.on("error", error => { exit = { error: error.code }; });
    for (const stream of [launcher.stdout, launcher.stderr]) stream.on("data", data => { log += data.toString(); });
    const wait = (fn, why) => until(fn, Date.now() + 20000, () => exit, why);
    try {
      const marker = offline ? "Offline reservation held at " + release.origin : "Release receipt SHA-256 " + hash(receipt);
      await wait(async () => log.includes(marker), "launcher did not verify/reserve the protected origin");
      if (offline) {
        await assert.rejects(fetch(rootUrl, { signal: AbortSignal.timeout(4000) }), error => error.cause?.code === "ECONNREFUSED");
        ran.httpListenerAbsent = true;
      }
      const endpoint = await wait(async () => {
        const current = await fs.readFile(activePort, "utf8").catch(() => "");
        const [port, socket] = current.trim().split(/\r?\n/);
        return current !== previous && /^\d+$/.test(port) && /^\/devtools\/browser\/[\da-f-]+$/i.test(socket) ?
          "ws://127.0.0.1:" + port + socket : null;
      }, "new owned browser DevTools endpoint missing");
      transport = await connect(endpoint);
      ran.browser = (await transport.send("Browser.getVersion")).product;
      assert.match(ran.browser, /^Edg\//);
      const browser = await chromium.connectOverCDP(endpoint);
      const [context] = browser.contexts();
      const editor = await wait(async () => context.pages().find(page => page.url() === rootUrl), "protected editor missing");
      await editor.locator("#appStartupGuard").waitFor({ state: "hidden", timeout: 25000 });
      const data = await editor.evaluate(readDurable, proof.id);
      assert.ok(data, "durable keyboard witness missing after restart");
      ran.durable = { id: data.id, revision: data.revision, titleHash: hash(data.title), bodyHash: hash(data.body),
        titleLength: data.title.length, bodyLength: data.body.length };
      assert.deepEqual(ran.durable, proof);
      if (!offline) {
        const covered = await editor.evaluate(() => {
          const rect = document.querySelector("#editor").getBoundingClientRect();
          const point = { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
          return document.elementFromPoint(point.x, point.y)?.id === "layoutBackdrop" ? point : null;
        });
        if (covered) await editor.mouse.click(covered.x, covered.y);
        ran.dismissedBackdrop = !!covered;
        const settings = editor.locator("#settingsBtn");
        const prepare = editor.locator("#prepareOfflineBtn");
        if (!await prepare.isVisible()) await settings.click({ timeout: 4000 });
        await prepare.click({ timeout: 4000 });
        await wait(() => editor.evaluate(() => document.querySelector("#offlinePreparationStatus")?.dataset.ready === "true" &&
          navigator.serviceWorker.controller?.scriptURL.endsWith("/offline-worker.js")), "offline preparation did not bind a service worker");
      }
      ran.controlledBy = await editor.evaluate(() => navigator.serviceWorker.controller?.scriptURL);
      assert.equal(ran.controlledBy, rootUrl + "offline-worker.js");
      await transport.send("Browser.close").catch(() => {});
      await until(async () => exit, Date.now() + 9000, () => null, "owned Edge did not close normally");
      assert.equal(exit.code, 0);
      ran.status = "PASS";
    } catch (error) {
      ran.error = error.message;
    } finally {
      if (transport?.socket.readyState === WebSocket.OPEN) {
        await transport.send("Browser.close").catch(() => {});
        transport.socket.close();
      }
      for (let count = 0; count < 12 && exit === null; count++) await pause(150);
      if (exit === null) {
        const sentinel = path.join(root, ".stop-fi-child");
        await fs.writeFile(sentinel, "", { flag: "wx" });
        for (let count = 0; count < 18 && exit === null; count++) await pause(180);
        if (exit === null) launcher.kill();
        await fs.unlink(sentinel);
      }
      ran.launcherExit = exit;
      ran.finished = new Date().toISOString();
      await fs.writeFile(output.replace(/\.json$/, "-" + key + ".log"), log, { flag: "wx" });
    }
    return ran.status === "PASS";
  }

  try {
    if (await phase(false) && await phase(true)) report.status = "PASS";
    else report.status = "PARTIAL";
  } finally {
    report.finished = new Date().toISOString();
    await fs.writeFile(output, JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
    console.log(JSON.stringify(report));
    if (report.status !== "PASS") process.exitCode = 1;
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
