const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const [playwright, output] = process.argv.slice(2);
const { chromium } = require(path.resolve(playwright));
const pageBody = '<!doctype html><meta charset="utf-8"><title>SRL29 synthetic IndexedDB</title>';

async function installBrowserHarness() {
  const open = () => new Promise((resolve, reject) => {
    const request = indexedDB.open('srl29-synthetic', 1);
    request.onupgradeneeded = () => {
      const notes = request.result.createObjectStore('notes', { keyPath: 'id' });
      notes.createIndex('byRevision', 'revision');
      request.result.createObjectStore('assets');
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  const read = async () => {
    const db = await open();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(['notes', 'assets'], 'readonly');
        const note = tx.objectStore('notes').get('N');
        const asset = tx.objectStore('assets').get('A');
        const byRevision = tx.objectStore('notes').index('byRevision').getAllKeys();
        tx.oncomplete = () => resolve({ note: note.result, asset: asset.result, indexedKeys: byRevision.result,
          mirror: localStorage.getItem('srl29-synthetic-mirror') });
        tx.onabort = () => reject(tx.error);
      });
    } finally { db.close(); }
  };
  const write = async ({ body, revision, asset, abort = false }) => {
    const db = await open();
    try {
      return await new Promise((resolve, reject) => {
        const tx = db.transaction(['notes', 'assets'], 'readwrite', { durability: 'strict' });
        const request = tx.objectStore('notes').put({ id: 'N', body, revision });
        tx.objectStore('assets').put(asset, 'A');
        let requestSucceeded = false;
        request.onsuccess = () => {
          requestSucceeded = true;
          if (abort) tx.abort();
        };
        tx.oncomplete = () => resolve({ outcome: 'complete', requestSucceeded, durability: tx.durability });
        tx.onabort = () => abort ? resolve({ outcome: 'abort', requestSucceeded }) : reject(tx.error);
      });
    } finally { db.close(); }
  };
  window.study = { read, write };
}

async function main() {
  const receipt = { trial: randomUUID(), started: new Date().toISOString(),
    environment: 'Windows Edge, synthetic loopback origin and dedicated profile',
    boundary: 'IndexedDB requests use actual transactions; deliberately delayed queue and external floor are models.',
    tests: [] };
  const profile = await fs.mkdtemp(path.join(path.dirname(path.resolve(output)), 'srl29-idb-profile-'));
  const server = http.createServer((req, res) => {
    if (req.url !== '/') return res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }).end(pageBody);
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  let context;
  const check = async (name, test) => {
    try { receipt.tests.push({ name, status: 'PASS', evidence: await test() }); }
    catch (error) { receipt.tests.push({ name, status: 'FAIL', assertion: error.code ?? error.name }); }
  };
  const launch = async () => {
    context = await chromium.launchPersistentContext(profile, { channel: 'msedge', headless: true,
      args: ['--no-first-run', '--disable-background-networking', '--disable-sync'] });
    await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    const page = context.pages()[0];
    const reader = await context.newPage();
    await Promise.all([page, reader].map(async tab => {
      await tab.goto(origin);
      await tab.evaluate(installBrowserHarness);
    }));
    return { page, reader };
  };
  try {
    let { page, reader } = await launch();
    receipt.browser = await page.evaluate(() => navigator.userAgent.match(/Edg\/[\d.]+/)?.[0]);
    const write = data => page.evaluate(value => study.write(value), data);
    const read = () => reader.evaluate(() => study.read());
    const first = { body: 'A', revision: 1, asset: [11, 22, 33] };
    await check('complete-and-independent-indexed-read', async () => {
      const event = await write(first);
      assert.equal(event.outcome, 'complete');
      const after = await read();
      assert.deepEqual(after, { note: { id: 'N', body: 'A', revision: 1 }, asset: first.asset,
        indexedKeys: ['N'], mirror: null });
      return event;
    });
    await check('request-success-then-transaction-abort', async () => {
      const event = await write({ body: 'aborted', revision: 2, asset: [4], abort: true });
      assert.deepEqual(event, { outcome: 'abort', requestSucceeded: true });
      const after = await read();
      assert.equal(after.note.revision, 1);
      assert.deepEqual(after.asset, first.asset);
      return event;
    });
    await check('delayed-active-and-pending-queue', async () => {
      const queue = { active: 2, pending: null };
      let release;
      const delay = new Promise(resolve => { release = resolve; });
      const active = delay.then(() => write({ body: 'B', revision: queue.active, asset: first.asset }));
      queue.pending = 3;
      const beforeRelease = await read();
      assert.equal(beforeRelease.note.revision, 1);
      release();
      const committed = await active;
      assert.equal(committed.outcome, 'complete');
      assert.equal((await read()).note.revision, 2);
      const pending = queue.pending;
      queue.active = pending;
      queue.pending = null;
      await write({ body: 'A', revision: queue.active, asset: first.asset });
      const after = await read();
      assert.equal(after.note.revision, 3);
      assert.equal(after.note.body, beforeRelease.note.body);
      return { active: 2, pending, before: 1, after: 3, sameBodyDifferentRevision: true };
    });
    await check('mirror-is-outside-idb-transaction', async () => {
      await page.evaluate(() => localStorage.setItem('srl29-synthetic-mirror', 'B'));
      const after = await read();
      assert.equal(after.note.body, 'A');
      assert.equal(after.mirror, 'B');
      return { committedRevision: after.note.revision, mismatch: true };
    });
    await check('dedicated-profile-restart-and-readback', async () => {
      await context.close();
      ({ page, reader } = await launch());
      const after = await read();
      assert.equal(after.note.revision, 3);
      assert.equal(after.mirror, 'B');
      assert.deepEqual(after.asset, first.asset);
      return { revision: 3, normalBrowserRestart: true, attachmentsMatched: true };
    });
    await check('rolled-back-revision-is-below-model-floor', async () => {
      const floor = (await read()).note.revision;
      await write(first);
      const rolledBack = await read();
      assert.equal(rolledBack.note.body, 'A');
      assert.ok(rolledBack.note.revision < floor);
      return { candidate: rolledBack.note.revision, independentFloorModel: floor, latest: 'HOLD' };
    });
  } finally {
    if (context) await context.close().catch(() => {});
    await new Promise(resolve => server.close(resolve));
  }
  receipt.finished = new Date().toISOString();
  receipt.passed = receipt.tests.filter(item => item.status === 'PASS').length;
  await fs.writeFile(output, JSON.stringify(receipt, null, 2) + '\n', { flag: 'wx' });
  console.log(JSON.stringify({ tests: receipt.tests.length, pass: receipt.passed, browser: receipt.browser }));
  if (receipt.passed !== receipt.tests.length) process.exitCode = 1;
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
