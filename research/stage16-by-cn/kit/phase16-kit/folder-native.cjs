"use strict";
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const fs = require("node:fs/promises");
const http = require("node:http");
const { once } = require("node:events");
const path = require("node:path");
const { chromium } = require(process.env.MR11_PLAYWRIGHT_MODULE || "playwright");
const { HOST, sha, startDenyProxy } = require("../mr11-kit/browser-kit.cjs");

async function main() {
  const workspace = path.join(__dirname, "runs");
  await fs.mkdir(workspace, { recursive: true });
  const folder = await fs.mkdtemp(path.join(workspace, "native-folder-"));
  const synthetic = path.join(folder, "SRL16-PICK-" + randomUUID());
  await fs.mkdir(synthetic);
  const token = randomUUID();
  await fs.writeFile(path.join(synthetic, "SRL16-SYNTHETIC-ONLY.txt"), token, { flag: "wx" });
  const filename = "new-synthetic-file-" + randomUUID() + ".txt";
  const payload = "Synthetic SRL16 native folder data";
  const html = `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width">
  <title>SRL16 専用フォルダー合成試験</title><main><h1>SRL16 専用フォルダー合成試験</h1>
  <p>この画面で指定される作成済みの合成フォルダーを選びます。</p><button id=pick>専用試験フォルダーを選ぶ</button>
  <output id=result role=status></output></main><script>
  document.querySelector('#pick').onclick = async () => {
    const out = document.querySelector('#result');
    try {
      const handle = await window.showDirectoryPicker({id:"srl16-synthetic-folder", mode:"readwrite"});
      if (handle.name !== ${JSON.stringify(path.basename(synthetic))}) throw Error("WRONG_FOLDER");
      const marker = await (await handle.getFileHandle("SRL16-SYNTHETIC-ONLY.txt")).getFile();
      if (marker.size !== 36 || await marker.text() !== ${JSON.stringify(token)}) throw Error("WRONG_FIXTURE");
      const permission = await handle.queryPermission({mode:"readwrite"});
      if (permission !== "granted") throw Error("WRITE_NOT_GRANTED");
      const output = await handle.getFileHandle(${JSON.stringify(filename)}, {create:true});
      const writer = await output.createWritable();
      await writer.write(${JSON.stringify(payload)});
      await writer.close();
      if (await (await output.getFile()).text() !== ${JSON.stringify(payload)}) throw Error("BROWSER_READBACK");
      out.textContent = "PASS";
    } catch (error) { out.textContent = error.name + ": " + error.message; }
    out.dataset.finished = "true";
  };
  </script>`;
  const server = http.createServer((request, response) => {
    if (request.headers.host !== HOST + ":" + server.address().port || request.method !== "GET" || request.url !== "/")
      return response.writeHead(404).end();
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" }).end(html);
  });
  await once(server.listen(0, HOST), "listening");
  const origin = "http://" + HOST + ":" + server.address().port;
  const proxy = await startDenyProxy([], new Set([origin]));
  let context;
  const log = { spec: "SRL16-CE-NATIVE/1", runId: path.basename(folder), origin,
    started: new Date().toISOString(), source: "new synthetic directory only" };
  try {
    context = await chromium.launchPersistentContext(path.join(folder, "edge-profile"), {
      channel: "msedge", headless: false, chromiumSandbox: true,
      args: ["--enable-automation", "--no-first-run", "--disable-background-networking", "--disable-sync"],
      proxy: { server: proxy.url, bypass: HOST }
    });
    log.browser = context.browser().version();
    const system = await context.browser().newBrowserCDPSession();
    const processes = (await system.send("SystemInfo.getProcessInfo")).processInfo;
    const browser = processes.find(item => item.type === "browser");
    assert.ok(browser?.id > 0);
    const [page] = context.pages();
    await page.goto(origin);
    const target = { runId: log.runId, pid: browser.id, path: synthetic };
    await fs.writeFile(path.join(folder, "picker-target.json"), JSON.stringify(target, null, 2));
    console.log("Target", log.runId, "selecting freshly created synthetic directory");
    await page.locator("#pick").click();
    await page.waitForFunction(() => document.querySelector("#result").dataset.finished === "true",
      null, { timeout: 50000 });
    log.page = await page.locator("#result").textContent();
    assert.equal(log.page, "PASS");
    const bytes = await fs.readFile(path.join(synthetic, filename));
    assert.equal(bytes.toString(), payload);
    log.sha256 = sha(bytes);
    log.status = "PASS";
  } catch (error) {
    log.status = "FAIL";
    log.error = error.stack;
    process.exitCode = 1;
  } finally {
    log.finished = new Date().toISOString();
    await context?.close().catch(() => {});
    await proxy.close();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    await fs.writeFile(path.join(folder, "results.json"), JSON.stringify(log, null, 2) + "\n");
    console.log(log.runId, log.status, log.page ?? "");
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
