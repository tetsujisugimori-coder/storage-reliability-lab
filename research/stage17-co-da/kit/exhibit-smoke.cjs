"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { createHash, randomUUID } = require("node:crypto");
const { chromium } = require(process.env.MR11_PLAYWRIGHT_MODULE || "playwright");

async function main() {
  const runId = randomUUID();
  const started = new Date().toISOString();
  const html = path.resolve(process.argv[2] || path.join(__dirname, "..", "Storage-Lab-17.html"));
  const sha256 = createHash("sha256").update(await fs.readFile(html)).digest("hex");
  const browser = await chromium.launch({
    channel: "msedge", chromiumSandbox: true,
    args: ["--disable-gpu", "--disable-sync", "--disable-background-networking",
      "--disable-features=msImplicitSignin,msSingleSignOnOSForPrimaryAccount,msEdgeAccountConsistency"],
  });
  try {
    const checks = [];
    for (const width of [390, 1280]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.route("**/*", route => route.request().url().startsWith("file:") ? route.continue() : route.abort());
      await page.goto(pathToFileURL(html).href);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      const click = id => page.locator("#" + id).click();
      const result = () => page.locator("#co-result").textContent();
      await click("copy");
      await click("oldSave");
      await click("verify");
      await click("activate");
      assert.match(await page.locator("#migrationStatus").textContent(), /保留/);
      await click("co-stage");
      await click("co-append");
      await click("co-stop");
      await click("co-final");
      assert.match(await result(), /原稿 1件/);
      await click("co-append");
      assert.match(await result(), /拒否/);
      await click("co-approve");
      await click("co-release");
      await click("co-commit");
      assert.match(await result(), /保留/);
      await click("co-interrupt");
      await click("co-final");
      assert.match(await result(), /再開してください/);
      await click("co-resume");
      await click("co-stop");
      await click("co-final");
      await click("co-approve");
      await click("co-commit");
      assert.match(await result(), /成功/);
      await click("co-release");
      await click("co-append");
      await click("co-diff");
      assert.match(await result(), /追加 1件/);
      await click("co-rescue");
      assert.match(await result(), /別IDで救済/);
      assert.match(await page.locator("#co-active").textContent(), /原稿 4件/);
      await click("co-rescue");
      assert.match(await result(), /保留/);
      assert.deepEqual(errors, []);
      checks.push({ width, status: "PASS" });
      await page.close();
    }
    console.log(JSON.stringify({
      spec: "SRL17-EXHIBIT/1", runId, started, finished: new Date().toISOString(),
      node: process.version, browser: browser.version(), sha256, checks
    }, null, 2));
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
