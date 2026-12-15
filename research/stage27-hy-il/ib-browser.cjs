const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');

const [root, playwright, output] = process.argv.slice(2);
const { chromium } = require(playwright);
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const stamp = () => new Date().toISOString();
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript',
  '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };

async function recordInDb({ identity, action, value }) {
  const { name, version, id } = identity;
  if (!(await indexedDB.databases()).some(item => item.name === name && item.version === version)) throw Error('Unexpected test database');
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open(name, version);
    request.onupgradeneeded = () => request.transaction.abort();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('notes', action === 'read' ? 'readonly' : 'readwrite');
      const notes = tx.objectStore('notes');
      const task = action === 'read' ? notes.get(id) : action === 'delete' ? notes.delete(id) : notes.put(value);
      tx.oncomplete = () => resolve(task.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

async function main() {
  const f = await import('./freshness.mjs');
  const run = { specification: 'SRL27-IB-IG/1', runId: randomUUID(), started: stamp(), tests: [], recovery: [] };
  let server, context;
  try {
    const releaseBytes = await fs.readFile(path.join(root, 'memo-protected-release.json'));
    const release = JSON.parse(releaseBytes);
    assert.equal(release.commit, 'bc9bda19fdcb74c0ab17ecf11f1e1f0c43c02e67');
    assert.equal(release.tree, '231f24456cdfcb8d87c6e0f456ec94dcaa196666');
    const files = new Map();
    for (const [name, expected] of Object.entries(release.files)) {
      const data = await fs.readFile(path.join(root, 'app', name));
      assert.equal(sha(data), expected);
      files.set(release.scope + name, data);
    }
    assert.equal(files.size, 152);
    Object.assign(run, { head: release.commit, tree: release.tree, verifiedAssets: files.size });
    files.set(release.scope, files.get(release.scope + 'index.html'));
    files.set('/srl27-synthetic.html', Buffer.from('<!doctype html><title>SRL27 isolated synthetic witness</title>'));
    files.set('/recovery.mjs', await fs.readFile(path.join(__dirname, 'recovery.mjs')));
    server = http.createServer((req, res) => {
      const pathname = new URL(req.url, 'http://127.0.0.1').pathname;
      const bytes = files.get(pathname);
      if (req.method !== 'GET' || req.headers.host !== `127.0.0.1:${server.address().port}` || !bytes) return res.writeHead(404).end();
      res.writeHead(200, { 'Content-Type': types[path.extname(pathname)] ?? 'text/html; charset=utf-8' }).end(bytes);
    });
    await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
    const origin = `http://127.0.0.1:${server.address().port}`;
    context = await chromium.launch({ channel: 'msedge', headless: true, timeout: 16000,
      args: ['--disable-gpu', '--disable-background-networking', '--disable-sync'] });
    run.edge = context.version();
    const browser = await context.newContext({ viewport: { width: 1280, height: 840 }, serviceWorkers: 'block' });
    await browser.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    const editor = await browser.newPage();
    await editor.goto(origin + release.scope);
    await editor.locator('#appStartupGuard').waitFor({ state: 'hidden', timeout: 18000 });
    const identity = await editor.evaluate(() => ({ id: currentId, name: db.name, version: db.version }));
    assert.ok(identity.id);
    await editor.locator('#titleInput').fill('SRL27 synthetic');
    await editor.locator('#editor').fill('A');
    await editor.locator('#editor').press('Tab');

    const reader = await browser.newPage();
    const writer = await browser.newPage();
    await Promise.all([reader.goto(origin + '/srl27-synthetic.html'), writer.goto(origin + '/srl27-synthetic.html')]);
    const get = () => reader.evaluate(recordInDb, { identity, action: 'read' });
    const put = value => writer.evaluate(recordInDb, { identity, action: 'put', value });
    let original;
    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) {
      original = await get();
      if (original?.body === 'A' && original.title === 'SRL27 synthetic') break;
      await new Promise(resolve => setTimeout(resolve, 120));
    }
    assert.equal(original?.body, 'A');
    assert.equal(original?.title, 'SRL27 synthetic');
    const entry = (note, generation, previous = null) => f.linkEntry({ document: 'synthetic', generation,
      digest: sha(JSON.stringify([note.title, note.body, note.deletedAt ?? null])) }, previous);
    const check = (name, observed, expected) => {
      run.tests.push({ name, observed, expected, status: observed === expected ? 'PASS' : 'FAIL' });
    };
    const noteA = await entry(original, 1);
    await put({ ...original, body: 'B', revision: original.revision + 1 });
    const b = await get();
    const noteB = await entry(b, 2, noteA);
    await put({ ...original, revision: original.revision + 2 });
    const aAgain = await get();
    const noteAAgain = await entry(aAgain, 3, noteB);
    check('Fixed product store contains intermediate B on other connection', b.body, 'B');
    check('A body fingerprint returned and product revision advanced', noteA.digest === noteAAgain.digest && aAgain.revision === original.revision + 2, true);
    const trustedFloor = await f.verifyHistory([noteA, noteB, noteAAgain]);
    check('Three-entry generation hash chain validates', trustedFloor?.link, noteAAgain.link);
    check('Changing the middle digest invalidates the history', await f.verifyHistory([noteA, { ...noteB, digest: noteA.digest }, noteAAgain]) === null, true);
    check('Matching independent test floor alone does not exclude later writes',
      f.assess({ first: noteA, last: noteAAgain, localHead: noteAAgain, trustedFloor }).freshness, 'FLOOR_MATCH_LATER_WRITES_UNKNOWN');
    const finalSample = await get();
    await put({ ...aAgain, body: 'A + late', revision: aAgain.revision + 1 });
    const lateRecord = await get();
    check('Another tab commits after the final sample', finalSample.body === 'A' && lateRecord.body === 'A + late', true);

    await put(original);
    const rolledBack = await get();
    check('Product revision can roll back with restored old bytes in the synthetic fixture', rolledBack.revision, original.revision);
    check('Test floor detects return to an older local snapshot and local ledger',
      f.assess({ first: noteA, last: noteA, localHead: noteA, trustedFloor }).freshness, 'HOLD_ROLLBACK');
    await writer.evaluate(recordInDb, { identity, action: 'delete' });
    check('Selected synthetic product record gone after fault injection', await get() === undefined, true);
    const noFloor = f.assess({ first: noteA, last: noteA, localHead: null, trustedFloor: null });
    check('Both local state and external witness absent yields UNKNOWN and migration false',
      noFloor.freshness === 'UNKNOWN' && noFloor.migrationReady === false, true);
    check('External authoritative floor rejects copied-ahead snapshot until witnessed',
      f.assess({ first: noteA, last: noteAAgain, localHead: noteAAgain, trustedFloor: noteB }).freshness, 'HOLD_UNANCHORED');
    for (const scenario of ['normal', 'abort', 'late', 'lost']) {
      const observations = await reader.evaluate(async scenario => (await import('/recovery.mjs')).runRecovery(scenario), scenario);
      assert.ok(observations.checks.every(item => item.pass), `Recovery ${scenario} failed`);
      run.recovery.push(observations);
    }
    assert.ok(run.tests.every(item => item.status === 'PASS'));
    run.status = 'PASS';
  } catch (error) {
    run.status = 'FAIL';
    run.error = error.message.split('\n')[0];
    process.exitCode = 1;
  } finally {
    if (context) await context.close();
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    run.finished = stamp();
    run.limitations = ['Synthetic fixture and direct IndexedDB fault injection only. The witness resides outside the browser in the same host.',
      'Recovery uses a dedicated laboratory DB. Interruption is an actual IDB abort, not physical power loss.',
      'Product live migration remains blocked. No physical IME evidence or live data access.'];
    await fs.writeFile(output, JSON.stringify(run, null, 2) + '\n', { flag: 'wx' });
    console.log(run.status, run.tests.length, run.recovery.length, run.error ?? '');
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
