"use strict";
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { spawn } = require("node:child_process");
const fs = require("node:fs/promises");
const path = require("node:path");

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const digest = bytes => createHash("sha256").update(bytes).digest("hex");

async function connect(endpoint) {
  const socket = new WebSocket(endpoint);
  const pending = new Map();
  let sequence = 0;
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", () => reject(new Error("Local DevTools connection failed")), { once: true });
  });
  socket.addEventListener("message", event => {
    const response = JSON.parse(event.data);
    const wait = pending.get(response.id);
    if (wait) wait(response);
  });
  const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++sequence;
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(method + " did not respond"));
    }, 4500);
    pending.set(id, response => {
      clearTimeout(timer);
      pending.delete(id);
      if (response.error) reject(new Error(method + ": " + response.error.message));
      else resolve(response.result);
    });
    socket.send(JSON.stringify({ id, method, params, sessionId }));
  });
  return { send, socket };
}

async function until(fn, deadline, browserExit, stage) {
  while (Date.now() < deadline && browserExit() === null) {
    const value = await fn();
    if (value) return value;
    await pause(180);
  }
  throw new Error(stage);
}

async function run() {
  const root = path.resolve(process.argv[2]);
  const runtimeName = process.argv[3];
  const evidenceFile = path.resolve(process.argv[4]);
  const scopeRoot = path.resolve(__dirname);
  if (!root.startsWith(scopeRoot + path.sep) || !evidenceFile.startsWith(scopeRoot + path.sep))
    throw new Error("Synthetic test paths must be inside stage22-fi.");
  assert.match(runtimeName, /^sr\d+-protected-runtime$/);
  const runtime = path.join(root, runtimeName);
  await assert.rejects(fs.stat(runtime), { code: "ENOENT" });
  const receipt = await fs.readFile(path.join(root, "memo-protected-release.json"));
  const release = JSON.parse(receipt);
  const entry = release.origin + release.scope;
  const report = { spec: "SRL22-FI-EDGE/1", runId: path.basename(evidenceFile), started: new Date().toISOString(),
    node: process.version, commit: release.commit, tree: release.tree, origin: release.origin, packageReceiptSha256: digest(receipt),
    instrumentation: "Fixed packaged launcher plus localhost-only ephemeral DevTools in a newly created synthetic profile",
    status: "FAIL", phases: {} };
  const launcher = spawn("python", ["-B", path.join(__dirname, "debug-launch.py"), root],
    { cwd: root, stdio: ["ignore", "pipe", "pipe"] });
  let exit = null, connectState, output = "";
  launcher.on("exit", (code, signal) => { exit = { code, signal }; });
  launcher.on("error", error => { exit = { error: error.code }; });
  for (const stream of [launcher.stdout, launcher.stderr])
    stream.on("data", bytes => { output += bytes.toString("utf8"); });
  try {
    const started = Date.now();
    const confirmed = await until(async () => {
      if (!output.includes("Release receipt SHA-256 " + digest(receipt))) return null;
      return true;
    }, started + 8000, () => exit, "launcher did not bind the expected release");
    report.phases.fixedListener = confirmed;
    const asset = await fetch(entry + "app.js", { signal: AbortSignal.timeout(5000) });
    const appJs = Buffer.from(await asset.arrayBuffer());
    report.phases.appJsHttp = { status: asset.status, bytes: appJs.length, sha256: digest(appJs) };
    assert.equal(asset.status, 200);
    assert.equal(digest(appJs), release.files["app.js"]);
    const portFile = path.join(runtime, "edge-profile", "DevToolsActivePort");
    const listener = await until(async () => {
      const text = await fs.readFile(portFile, "utf8").catch(() => "");
      const [port, endpoint] = text.trim().split(/\r?\n/);
      return /^\d+$/.test(port) && /^\/devtools\/browser\/[\da-f-]+$/i.test(endpoint) ? { port, endpoint } : null;
    }, started + 15000, () => exit, "Edge did not reach the isolated DevTools listener");
    connectState = await connect("ws://127.0.0.1:" + listener.port + listener.endpoint);
    const { send } = connectState;
    report.phases.browser = await send("Browser.getVersion");
    const target = await until(async () => {
      const { targetInfos } = await send("Target.getTargets");
      return targetInfos.find(item => item.type === "page" && item.url === entry);
    }, started + 22000, () => exit, "Edge did not navigate to the fixed loopback editor");
    report.phases.editorNavigation = true;
    const { sessionId } = await send("Target.attachToTarget", { targetId: target.targetId, flatten: true });
    const readiness = await until(async () => {
      const evaluation = await send("Runtime.evaluate", {
        expression: `(async () => {
          const guard = document.querySelector("#appStartupGuard");
          const editor = document.querySelector("#editor");
          const editorVisible = !!editor?.getClientRects().length;
          return { page: document.title, readyState: document.readyState, guardHidden: guard?.hidden ?? false,
            editorVisible, databases: guard?.hidden && editorVisible ? await indexedDB.databases() : [] };
        })()`, awaitPromise: true, returnByValue: true,
      }, sessionId);
      report.phases.lastAppObservation = evaluation.result.value;
      return evaluation.result.value?.guardHidden && evaluation.result.value?.editorVisible ? evaluation.result.value : null;
    }, started + 28000, () => exit, "editor did not become ready in the protected page");
    assert.ok(readiness.databases.some(({ name }) => name.startsWith("memo-nexus-")));
    report.phases.ready = readiness;
    await send("Browser.close").catch(() => {});
    const cleanExit = await until(async () => exit, Date.now() + 8000, () => null, "launcher did not finish after closing its browser");
    assert.equal(cleanExit.code, 0);
    report.status = "PASS";
  } catch (error) {
    report.error = error.message;
  } finally {
    if (connectState?.socket.readyState === WebSocket.OPEN) {
      await connectState.send("Browser.close").catch(() => {});
      connectState.socket.close();
    }
    if (exit === null) {
      await fs.writeFile(path.join(root, ".stop-fi-child"), "");
      for (let count = 0; count < 18 && exit === null; count++) await pause(180);
      // Only terminate the Python launcher started by this synthetic test.
      if (exit === null) launcher.kill();
    }
    report.launcherExit = exit;
    report.finished = new Date().toISOString();
    await fs.writeFile(evidenceFile, JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
    await fs.writeFile(evidenceFile.replace(/\.json$/, ".log"), output, { flag: "wx" });
    console.log(JSON.stringify(report));
    if (report.status !== "PASS") process.exitCode = 1;
  }
}

if (require.main === module)
  run().catch(error => { console.error(error); process.exitCode = 1; });
module.exports = { connect, until };
