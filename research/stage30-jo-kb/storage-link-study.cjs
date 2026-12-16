const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

async function browserHarness() {
  const fileName = 'synthetic-ref';
  const db = await new Promise((resolve, reject) => {
    const r = indexedDB.open('srl30-synthetic', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('references');
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  const originFiles = await navigator.storage.getDirectory();
  globalThis.harness = {
    async writeFile(body) {
      const file = await originFiles.getFileHandle(fileName, { create: true });
      const writer = await file.createWritable();
      await writer.write(body);
      await writer.close();
    },
    async writeRef(revision) {
      await new Promise((resolve, reject) => {
        const tx = db.transaction('references', 'readwrite');
        tx.objectStore('references').put({ fileName, revision }, 'note');
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
      });
    },
    async observe() {
      const ref = await new Promise((resolve, reject) => {
        const tx = db.transaction('references', 'readonly');
        const r = tx.objectStore('references').get('note');
        tx.oncomplete = () => resolve(r.result ?? null);
        tx.onabort = () => reject(tx.error);
      });
      let body = null;
      try { body = await (await (await originFiles.getFileHandle(fileName)).getFile()).text(); }
      catch (error) { if (error.name !== 'NotFoundError') throw error; }
      return { ref, body };
    },
    async removeFile() { await originFiles.removeEntry(fileName); },
  };
}

async function main() {
  const [playwright, resultRoot] = process.argv.slice(2);
  const { chromium } = require(path.resolve(playwright));
  const result = { id: randomUUID(), started: new Date().toISOString(), outcomes: [],
    scope: 'Actual IndexedDB and OPFS on same Windows host; separate same-host profiles' };
  const server = http.createServer((req, res) => {
    if (req.url !== '/') return res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end('<!doctype html><title>SRL30 storage experiment</title>');
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const profiles = await fs.mkdtemp(path.join(path.resolve(resultRoot), 'srl30-opfs-'));
  const contexts = new Set();
  const start = async name => {
    const context = await chromium.launchPersistentContext(path.join(profiles, name), { headless: true, channel: 'msedge',
      args: ['--no-first-run', '--disable-background-networking', '--disable-sync'] });
    contexts.add(context);
    await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    const page = context.pages()[0];
    await page.goto(origin);
    await page.evaluate(browserHarness);
    return { page, context };
  };
  try {
    let source = await start('source');
    result.browser = await source.page.evaluate(() => navigator.userAgent.match(/Edg\/[\d.]+/)?.[0]);
    await source.page.evaluate(() => harness.writeFile('payload-v1'));
    assert.deepEqual(await source.page.evaluate(() => harness.observe()), { ref: null, body: 'payload-v1' });
    result.outcomes.push('OPFS close can precede IndexedDB publication');
    await source.page.evaluate(() => harness.writeRef(1));
    await source.context.close();
    contexts.delete(source.context);
    source = await start('source');
    const after = await source.page.evaluate(() => harness.observe());
    assert.deepEqual(after, { ref: { fileName: 'synthetic-ref', revision: 1 }, body: 'payload-v1' });
    result.outcomes.push('normal Edge restart read back both committed paths');
    const destination = await start('isolated');
    assert.deepEqual(await destination.page.evaluate(() => harness.observe()), { ref: null, body: null });
    await destination.page.evaluate(async () => { await harness.writeFile('isolated'); await harness.writeRef(1); });
    assert.deepEqual(await source.page.evaluate(() => harness.observe()), after);
    result.outcomes.push('dedicated profile fenced writes with identical logical file name');
    await source.page.evaluate(() => harness.removeFile());
    const missing = await source.page.evaluate(() => harness.observe());
    assert.equal(missing.ref.revision, 1);
    assert.equal(missing.body, null);
    result.outcomes.push('existing IndexedDB reference does not certify OPFS bytes');
  } finally {
    await Promise.allSettled([...contexts].map(context => context.close()));
    await new Promise(resolve => server.close(resolve));
  }
  result.finished = new Date().toISOString();
  result.passed = result.outcomes.length;
  console.log(JSON.stringify(result, null, 2));
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
