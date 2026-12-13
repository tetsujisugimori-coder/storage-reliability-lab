"use strict";
const assert = require("node:assert/strict");
const { pathToFileURL } = require("node:url");
const { chromium } = require(process.env.SRL23_PLAYWRIGHT || "playwright");

async function main() {
  const browser = await chromium.launch({headless: true, chromiumSandbox: true});
  try {
    const context = await browser.newContext({viewport: {width: 390, height: 844}});
    await context.route(/^https?:/, route => route.abort());
    const page = await context.newPage();
    await page.goto(pathToFileURL(process.argv[2]).href);
    const click = key => page.locator('button[data-key="' + key + '"]').click();
    const text = () => page.locator("#state").textContent();
    for (const key of ["edit", "queue", "write", "compete", "commit"]) await click(key);
    assert.match(await text(), /世代競合/);
    await click("restore");
    assert.match(await text(), /読戻し/);
    await click("readback");
    await click("restore");
    assert.match(await text(), /新しい復旧世代/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    console.log("SRL23-LAB/1: standalone model, stale source and 390px display PASS.");
  } finally { await browser.close(); }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
