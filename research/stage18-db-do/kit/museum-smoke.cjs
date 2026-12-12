"use strict";

const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs/promises");
const { pathToFileURL } = require("node:url");
const { createHash, randomUUID } = require("node:crypto");
const { chromium } = require(process.env.MR11_PLAYWRIGHT_MODULE || "playwright");

async function main() {
  const file = path.resolve(process.argv[2] || path.join(__dirname, "..", "Storage-Lab-18.html"));
  const report = { spec: "SRL18-MUSEUM/1", runId: randomUUID(), started: new Date().toISOString(),
    sha256: createHash("sha256").update(await fs.readFile(file)).digest("hex"), viewports: [] };
  const browser = await chromium.launch({ channel: "msedge", chromiumSandbox: true,
    args: ["--disable-gpu", "--disable-sync", "--disable-background-networking",
      "--disable-features=msImplicitSignin,msSingleSignOnOSForPrimaryAccount,msEdgeAccountConsistency"] });
  try {
    report.browser = browser.version();
    for (const width of [320, 390, 1280]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.route("**/*", route => route.request().url().startsWith("file:") ? route.continue() : route.abort());
      await page.goto(pathToFileURL(file).href);
      assert.equal(await page.locator("#case option").count(), 10);
      const steps = [];
      for (let scenario = 0; scenario < 10; scenario++) {
        await page.locator("#case").selectOption(String(scenario));
        const advance = page.locator("#advance");
        let count = 0;
        while (await advance.isEnabled()) {
          await advance.click();
          assert.equal(await page.locator("#proof-cards .card").count(), 6);
          assert.ok(await page.locator("#board [data-change=true]").count());
          assert.ok(await page.locator("#status").textContent());
          assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
          assert.ok(++count <= 4);
        }
        assert.ok(count >= 2);
        await page.locator("#back").click();
        assert.equal(await advance.isEnabled(), true);
        await page.locator("#reset").click();
        assert.equal(await page.locator("#back").isEnabled(), false);
        steps.push(count);
      }
      assert.deepEqual(errors, []);
      report.viewports.push({ width, steps, status: "PASS" });
      await page.close();
    }
  } finally {
    await browser.close();
  }
  report.finished = new Date().toISOString();
  console.log(JSON.stringify(report, null, 2));
}

main().catch(error => { console.error(error); process.exitCode = 1; });
