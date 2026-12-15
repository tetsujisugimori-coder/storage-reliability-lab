const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require(path.resolve(process.argv[2]));

async function main() {
  const active = await fs.readFile(path.join(__dirname, 'Storage-Lab-29.html'));
  const staticPage = await fs.readFile(path.join(__dirname, 'SRL29-Owner-Static.html'));
  assert.doesNotMatch(staticPage.toString(), /<(?:script|button)(?:\s|>)/i);
  const server = http.createServer((req, res) => {
    const body = { '/': active, '/static': staticPage }[req.url];
    if (!Buffer.isBuffer(body)) return res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(body);
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  let browser;
  try {
    browser = await chromium.launch({ channel: 'msedge', headless: true });
    const origin = 'http://127.0.0.1:' + server.address().port;
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const staticView = await browser.newPage({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
    await page.goto(origin);
    const click = value => page.locator(`button[data-case="${value}"]`).click();
    const read = key => page.locator('#lab-' + key).textContent();
    const checks = [];
    assert.equal(await read('db'), '世代1 / 世代1');
    checks.push('initial-revision');
    await click('start'); await click('request');
    assert.match(await read('queue'), /未確定/);
    assert.equal(await read('db'), '世代1 / 世代1');
    checks.push('request-without-db-commit');
    await click('abort');
    assert.match(await read('queue'), /中断/);
    assert.equal(await read('db'), '世代1 / 世代1');
    checks.push('aborted-transaction');
    await click('start'); await click('request'); await click('commit'); await click('mirror');
    assert.equal(await read('db'), '世代2 / 世代1');
    assert.match(await read('witness'), /世代2/);
    checks.push('separate-mirror-and-db-revision');
    await click('zip'); await click('restore');
    assert.match(await read('zip'), /退避候補/);
    assert.match(await read('restore'), /HOLD/);
    assert.equal(await read('current'), 'UNKNOWN');
    checks.push('backup-is-not-freshness-or-restore-proof');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    checks.push('mobile-width');
    await staticView.goto(origin + '/static');
    assert.match(await staticView.locator('h1').textContent(), /標準バックアップ/);
    assert.match(await staticView.locator('body').textContent(), /別プロファイルで通常復元/);
    checks.push('javascript-disabled-preview');
    console.log(JSON.stringify({ checks, passed: checks.length }));
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
