const assert = require('node:assert/strict');
const http = require('node:http');
const { readFile } = require('node:fs/promises');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require(process.env.SRL_PLAYWRIGHT_PATH || 'playwright');

async function main() {
  const htmlPath = resolve(__dirname, '../index.html');
  const html = await readFile(htmlPath);
  const server = http.createServer((request, response) => {
    if (request.url !== '/') { response.writeHead(404).end(); return; }
    response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(html);
  });
  await new Promise((done, failed) => { server.once('error', failed).listen(0, '127.0.0.1', done); });
  let browser;
  const results = [];
  const errors = [];
  const pass = (name, details = {}) => results.push({ name, result: 'PASS', ...details });
  try {
    browser = await chromium.launch({ executablePath: process.env.SRL_CHROMIUM || undefined, args: ['--no-sandbox'] });
    const context = await browser.newContext();
    const uri = `http://127.0.0.1:${server.address().port}/`;
    const a = await context.newPage();
    const b = await context.newPage();
    for (const page of [a, b]) {
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(uri);
      await page.locator('#results article').nth(1).waitFor();
      await page.locator('#tab-load').click();
      await page.waitForFunction(() => document.querySelector('#tab-state').textContent === '読込み完了');
      assert.equal(await page.locator('#tab-gen').textContent(), '0');
    }
    for (const [page, body, outcome] of [[a, 'synthetic A', '読戻し一致'], [b, 'synthetic B', '競合で拒否']]) {
      await page.locator('#tab-value').fill(body);
      await page.locator('#tab-save').click();
      await page.waitForFunction(expected => document.querySelector('#tab-state').textContent === expected, outcome);
    }
    pass('two real tabs, CAS winner and stale rejection');
    await b.reload();
    await b.locator('#tab-recover').click();
    await b.waitForFunction(() => document.querySelector('#tab-state').textContent === '救済完了');
    assert.equal(await b.locator('#tab-value').inputValue(), 'synthetic B');
    await b.locator('#tab-load').click();
    await b.waitForFunction(() => document.querySelector('#tab-status').textContent.includes('synthetic A'));
    pass('reload, winner and rejected draft retained');
    const txProbe = await a.evaluate(async () => {
      const initial = await SRL.record('indexeddb-synthetic', 0, null, 'test fixture');
      const store = await SRL.IndexedStore.open(initial);
      const before = await store.read();
      let faultAborted = false;
      try {
        await store.run('state', 'readwrite', (objectStore, _, abort) => {
          objectStore.put({ ...before, current: { ...before.current, value: 'invalid intermediate' } }, 'head');
          abort(new Error('injected abort'));
        });
      } catch {
        faultAborted = true;
      }
      const after = await store.read();
      store.close();
      return { faultAborted, unchanged: JSON.stringify(after) === JSON.stringify(before) };
    });
    assert.deepEqual(txProbe, { faultAborted: true, unchanged: true });
    pass('real IndexedDB abort rolls back queued put');

    const options = await a.locator('#example option').evaluateAll(nodes => nodes.map(node => node.value));
    assert.equal(options.length, 13);
    for (const name of options) {
      await a.locator('#example').selectOption(name);
      await a.locator('#run').click();
      await a.waitForFunction(() => !document.querySelector('#run').disabled && document.querySelectorAll('#results article').length === 2);
    }
    pass('interactive scenarios', { count: options.length });
    for (const width of [320, 375, 390, 430, 768, 1280]) {
      await a.setViewportSize({width, height: 844});
      const result = await a.evaluate(() => {
        const button = document.querySelector('#run').getBoundingClientRect();
        return { inner: innerWidth, scroll: document.documentElement.scrollWidth, target: button.height };
      });
      assert.equal(result.scroll, result.inner, JSON.stringify(result));
      assert.ok(result.target >= 44, JSON.stringify(result));
      pass(`viewport ${width}px`, result);
    }
    await a.goto(pathToFileURL(htmlPath).href);
    await a.locator('#results article').nth(1).waitFor();
    pass('standalone HTML over file URL');
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ browser: browser.version(), platform: process.platform, results, pageErrors: errors }, null, 2));
  } finally {
    await browser?.close();
    await new Promise(done => server.close(done));
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
