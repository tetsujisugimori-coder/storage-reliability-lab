"use strict";

const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const { writeFile } = require("node:fs/promises");
const { chromium } = require(process.env.SRL23_PLAYWRIGHT || "playwright");
const { setTimeout: delay } = require("node:timers/promises");
const origin = "http://127.0.0.1:48734";

async function ready(server) {
  for (let elapsed = 0; elapsed < 50; elapsed++) {
    if (server.exitCode !== null) throw new Error("Dedicated test port unavailable");
    const response = await fetch(origin + "/").catch(() => null);
    if (response?.ok && (await response.text()).includes('src="review.mjs"')) return;
    await delay(100);
  }
  throw new Error("Dedicated test server did not start");
}

async function diskView(page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open("srl23-draft-review-synthetic", 1);
    open.onerror = () => reject(open.error);
    open.onupgradeneeded = () => open.transaction.abort();
    open.onsuccess = () => {
      const db = open.result;
      const types = ["original", "drafts", "recovered", "decisions"];
      const tx = db.transaction(types);
      const reads = Object.fromEntries(types.map(type => [type, tx.objectStore(type).getAll()]));
      tx.oncomplete = () => {
        db.close();
        resolve(Object.fromEntries(types.map(type => [type, reads[type].result])));
      };
      tx.onabort = () => { db.close(); reject(tx.error); };
    };
  }));
}

async function status(page, text) {
  await page.waitForFunction(text => document.querySelector("#status").textContent.includes(text), text);
}

async function main() {
  const report = {specification: "SRL23-FU/1", runId: "FG-FU-draft-review-edge",
    start: new Date().toISOString(), node: process.version, status: "FAIL", cases: []};
  const server = spawn("python", ["-B", "-m", "http.server", "48734", "--bind", "127.0.0.1",
    "--directory", __dirname], {windowsHide: true, stdio: "ignore"});
  let browser;
  try {
    await ready(server);
    browser = await chromium.launch({channel: "msedge", headless: true, chromiumSandbox: true,
      args: ["--no-first-run", "--disable-background-networking", "--disable-sync"]});
    report.browser = browser.version();
    const context = await browser.newContext();
    await context.route(/^https?:/, route => route.request().url().startsWith(origin + "/")
      ? route.continue() : route.abort());
    const page = await context.newPage();
    const stale = await context.newPage();
    await Promise.all([page.goto(origin), stale.goto(origin)]);
    await Promise.all([status(page, "候補を確認してください"), status(stale, "候補を確認してください")]);
    assert.equal(await page.locator("#difference li").count(), 2);
    const baseline = await diskView(page);
    await page.locator("#accept").click();
    await status(page, "読戻し照合済み");
    const accepted = await diskView(page);
    assert.deepEqual(accepted.original, baseline.original);
    assert.equal(accepted.recovered.length, 1);
    assert.notEqual(accepted.recovered[0].id, baseline.original[0].id);
    assert.equal(accepted.recovered[0].body, baseline.drafts[0].body);
    report.cases.push("comparison-and-verified-separate-adoption");
    await stale.locator("#accept").click();
    await status(stale, "判断は保留");
    assert.equal((await diskView(stale)).recovered.length, 1);
    report.cases.push("stale-tab-rejected");
    await page.locator("#draft").selectOption("draft-b");
    await page.waitForFunction(() => document.querySelector("#origin").textContent.includes("元原稿ID未確認"));
    await page.locator("#defer").click();
    await status(page, "保留 · 読戻し照合済み");
    await page.locator("#draft").selectOption("draft-c");
    await page.waitForFunction(() => document.querySelector("#proposed").textContent.includes("重複した合成候補"));
    await page.locator("#reject").click();
    await status(page, "却下 · 読戻し照合済み");
    await page.reload();
    await status(page, "候補を確認してください");
    const after = await diskView(page);
    assert.deepEqual(after.decisions.map(row => row.kind), ["accept", "defer", "reject"]);
    assert.equal(after.drafts.length, 3);
    assert.equal(after.recovered.length, 1);
    assert.deepEqual(after.original, baseline.original);
    report.cases.push("defer-reject-history-and-no-deletion-after-reload");
    report.status = "PASS";
  } catch (error) {
    report.failure = error.name;
    process.exitCode = 1;
  } finally {
    if (browser) await browser.close();
    server.kill();
    report.finish = new Date().toISOString();
    await writeFile(process.argv[2], JSON.stringify(report, null, 2) + "\n", {flag: "wx"});
    console.log(JSON.stringify(report));
  }
}

main().catch(() => { process.exitCode = 1; });
