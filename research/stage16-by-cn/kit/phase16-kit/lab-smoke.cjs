"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { chromium } = require(process.env.MR11_PLAYWRIGHT_MODULE || "playwright");
const { startDenyProxy, sha } = require("../mr11-kit/browser-kit.cjs");

async function main() {
  const file = path.resolve(__dirname, "../srl-by-cn/research/stage16-by-cn/Storage-Lab-16.html");
  const html = await fs.readFile(file);
  const proxy = await startDenyProxy([]);
  let browser;
  try {
    browser = await chromium.launch({ chromiumSandbox: true, proxy: { server: proxy.url } });
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, acceptDownloads: true });
    await page.setContent(html.toString());
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.locator("#copy").click();
    await page.locator("#oldSave").click();
    await page.locator("#verify").click();
    await page.locator("#activate").click();
    assert.match(await page.locator("#migrationStatus").textContent(), /保留/);
    await page.locator("#reset").click();
    await page.locator("#copy").click();
    await page.locator("#verify").click();
    await page.locator("#activate").click();
    await page.locator("#save").click();
    await page.locator("#interrupt").click();
    assert.match(await page.locator("#master").textContent(), /新しい追記/);
    const download = page.waitForEvent("download");
    await page.locator("#rescue").click();
    const file = await (await download).path();
    assert.equal(JSON.parse(await fs.readFile(file, "utf8")).manuscript.text, "新しい追記");
    await page.locator("#both").click();
    assert.match(await page.locator("#freshness").textContent(), /検出できません/);
    console.log(JSON.stringify({ spec: "SRL16-LAB/1", runId: "SRL16-LAB-" + process.pid,
      started: new Date().toISOString(), viewport: [390, 844], browser: browser.version(),
      sha256: sha(html), status: "PASS", scope: "Chromium standalone concept model, not iPhone hardware" }));
  } finally {
    await browser?.close();
    await proxy.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
