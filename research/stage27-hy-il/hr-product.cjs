/* Two old/new synthetic browser origins plus separate persistent Edge profiles. */
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { createHash, randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');

const [older, fixed, playwrightPath, output] = process.argv.slice(2);
const { chromium } = require(playwrightPath);
const oldHead = 'b902c990a8f5e5a826cfa475db6de7490ced4da7';
const oldTree = 'f036e9111d5306086e582ad1d2943696a131451c';
const newHead = 'bc9bda19fdcb74c0ab17ecf11f1e1f0c43c02e67';
const newTree = '231f24456cdfcb8d87c6e0f456ec94dcaa196666';
const sha = data => createHash('sha256').update(data).digest('hex');
const types = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.json':'application/json',
  '.svg':'image/svg+xml', '.png':'image/png', '.woff2':'font/woff2' };

async function waitFor(test, message) {
  const until = Date.now() + 12_000;
  while (Date.now() < until) {
    const value = await test();
    if (value) return value;
    await new Promise(resolve => setTimeout(resolve, 40));
  }
  throw new Error(message);
}

function current() { return { id: currentId, name: db.name, version: db.version }; }

async function note(id) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('notes', 'readonly');
    const lookup = tx.objectStore('notes').get(id);
    tx.oncomplete = () => resolve(lookup.result ?? null);
    tx.onabort = () => reject(tx.error);
  });
}

async function opfs({ filename, contents }) {
  const root = await navigator.storage.getDirectory();
  if (contents !== undefined) {
    const handle = await root.getFileHandle(filename, { create: true });
    const writer = await handle.createWritable();
    await writer.write(contents);
    await writer.close();
  }
  try { return await (await (await root.getFileHandle(filename)).getFile()).text(); }
  catch (error) { if (error.name === 'NotFoundError') return null; throw error; }
}

async function serve(assets, prefix) {
  const server = http.createServer((request, response) => {
    const origin = `http://127.0.0.1:${server.address().port}`;
    const pathname = new URL(request.url, origin).pathname;
    if (request.method !== 'GET' || !pathname.startsWith(prefix) || request.headers.host !== origin.slice(7)) {
      response.writeHead(404).end();
      return;
    }
    const name = pathname.slice(prefix.length) || 'index.html';
    if (!assets.has(name)) response.writeHead(404).end();
    else response.writeHead(200, { 'Content-Type': types[path.extname(name)] || 'application/octet-stream' }).end(assets.get(name));
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  return { server, origin: `http://127.0.0.1:${server.address().port}` };
}

async function launch(profile, origin, url) {
  const context = await chromium.launchPersistentContext(profile, { channel: 'msedge', headless: true, chromiumSandbox: true,
    viewport: { width: 1200, height: 800 }, acceptDownloads: true,
    args: ['--disable-background-networking', '--disable-sync', '--disable-gpu', '--disable-software-rasterizer',
      '--disable-features=msImplicitSignin,msSingleSignOnOSForPrimaryAccount,msEdgeAccountConsistency'] });
  await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  const [page] = context.pages();
  await open(page, url);
  return { context, page, url };
}

async function open(page, url) {
  await page.goto(url);
  await page.locator('#appStartupGuard').waitFor({ state: 'hidden', timeout: 18_000 });
  if (await page.locator('#editor').evaluate(element => Boolean(element.closest('[inert]')))) await page.keyboard.press('Escape');
}

async function edit(page, id, text) {
  await page.locator('#editor').fill(text);
  return waitFor(async () => {
    const stored = await page.evaluate(note, id);
    return stored?.body === text ? stored : null;
  }, 'App save did not reach IndexedDB');
}

async function run() {
  const report = { specification: 'SRL27-IF-PRODUCT/1', trial: randomUUID(), started: new Date().toISOString(),
    execution: 'Galleria Windows Codex Local, fresh profiles', host: os.hostname(), node: process.version,
    versions: { old: { head: oldHead, tree: oldTree }, new: { head: newHead, tree: newTree } }, checks: [] };
  const servers = [], contexts = [];
  async function test(testId, callback) {
    const row = { testId, started: new Date().toISOString(), status: 'FAIL' };
    report.checks.push(row);
    try { row.evidence = await callback(); row.status = 'PASS'; }
    catch (error) { row.error = error.message.split('\n')[0]; }
    row.finished = new Date().toISOString();
    console.log(`${row.status} ${testId}${row.error ? ` ${row.error}` : ''}`);
  }
  try {
    function git(...args) {
      return execFileSync('git', ['-c', `safe.directory=${older.replace(/\\/g, '/')}`, '-C', older, ...args], { maxBuffer: 8 * 1024 * 1024 });
    }
    assert.deepEqual(git('rev-parse', oldHead, `${oldHead}^{tree}`).toString().trim().split(/\s+/), [oldHead, oldTree]);
    const oldAssets = new Map();
    const manifest = git('show', `${oldHead}:offline-shell-manifest.js`);
    const stored = { self: {} };
    vm.runInNewContext(manifest.toString('utf8'), stored);
    for (const [resource, digest] of Object.entries(stored.self.MEMO_OFFLINE_SHELL.files)) {
      const name = resource.split('?')[0];
      const bytes = git('show', `${oldHead}:${name}`);
      assert.equal(sha(bytes), digest, `Old offline asset mismatch: ${name}`);
      oldAssets.set(name, bytes);
    }
    oldAssets.set('offline-shell-manifest.js', manifest);
    oldAssets.set('offline-worker.js', git('show', `${oldHead}:offline-worker.js`));
    report.versions.old.resources = oldAssets.size;

    const newAssets = new Map();
    const checked = JSON.parse(await fs.readFile(path.join(fixed, 'memo-protected-release.json'), 'utf8'));
    assert.equal(checked.commit, newHead);
    assert.equal(checked.tree, newTree);
    for (const [name, expected] of Object.entries(checked.files)) {
      const bytes = await fs.readFile(path.join(fixed, 'app', name));
      assert.equal(sha(bytes), expected, `New release asset mismatch: ${name}`);
      newAssets.set(name, bytes);
    }
    assert.equal(newAssets.size, 152);
    report.versions.new.resources = newAssets.size;

    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'srl26-two-versions-'));
    const oldOrigin = await serve(oldAssets, '/old-26/');
    servers.push(oldOrigin.server);
    const newOrigin = await serve(newAssets, checked.scope);
    servers.push(newOrigin.server);
    assert.notEqual(oldOrigin.origin, newOrigin.origin);
    const old = await launch(path.join(root, 'old-synthetic-profile'), oldOrigin.origin, oldOrigin.origin + '/old-26/');
    contexts.push(old.context);
    const fresh = await launch(path.join(root, 'new-synthetic-profile'), newOrigin.origin, newOrigin.origin + checked.scope);
    contexts.push(fresh.context);
    report.browser = (await (await fresh.context.newCDPSession(fresh.page)).send('Browser.getVersion')).product;
    const oldId = await old.page.evaluate(current);
    const freshId = await fresh.page.evaluate(current);
    assert.ok(oldId.id && freshId.id);
    assert.notEqual(oldId.name, freshId.name);
    let oldZip;
    const newBody = 'SRL26 new-origin durable original';
    const post = 'SRL26 new-origin write after old activity';
    await edit(old.page, oldId.id, 'SRL26 old-origin initial working original');
    const newState = await edit(fresh.page, freshId.id, newBody);

    await test('old-portable-ZIP-without-trusted-history-rejected-in-new-profile', async () => {
      const pending = old.page.waitForEvent('download', { timeout: 12_000 });
      await old.page.evaluate(() => document.querySelector('#backupBtn').click());
      const download = await pending;
      oldZip = await fs.readFile(await download.path());
      assert.equal(oldZip.readUInt32LE(0), 0x04034b50);
      await download.delete();
      await fresh.page.locator('#importMarkdownZipInput').setInputFiles({ name: 'older-synthetic.zip', mimeType: 'application/zip', buffer: oldZip });
      await fresh.page.locator('#backupPreviewDialog').waitFor({ state: 'visible', timeout: 12_000 });
      const blocked = await fresh.page.locator('#confirmBackupPreviewBtn').isDisabled();
      const stopMessage = await fresh.page.locator('#backupPreviewStatus').textContent();
      await fresh.page.locator('#cancelBackupPreviewBtn').click();
      assert.equal(blocked, true);
      assert.match(stopMessage, /通常の保存先への取り込みを停止/);
      assert.deepEqual(await fresh.page.evaluate(note, freshId.id), newState);
      return { ordinaryImportBlocked: true, bytes: oldZip.length, zipSha256: sha(oldZip), newerDataUnchanged: true };
    });

    await test('old-SW-offline-save-and-after-reconnect-isolated', async () => {
      await old.page.bringToFront();
      if (!await old.page.locator('#prepareOfflineBtn').isVisible()) await old.page.locator('#settingsBtn').click();
      await old.page.locator('#prepareOfflineBtn').click();
      const url = await waitFor(() => old.page.evaluate(() => document.querySelector('#offlinePreparationStatus')?.dataset.ready === 'true' && navigator.serviceWorker.controller?.scriptURL), 'Old service worker did not become ready');
      assert.equal(new URL(url).origin, oldOrigin.origin);
      await old.context.setOffline(true);
      try {
        await old.page.reload({ waitUntil: 'domcontentloaded', timeout: 12_000 });
        await old.page.locator('#appStartupGuard').waitFor({ state:'hidden', timeout:12_000 });
        const controlled = await old.page.evaluate(() => navigator.serviceWorker.controller?.scriptURL);
        assert.equal(controlled, url);
        await edit(old.page, oldId.id, 'SRL26 old-origin offline write');
        assert.deepEqual(await fresh.page.evaluate(note, freshId.id), newState);
      } finally { await old.context.setOffline(false); }
      const reconnected = await edit(old.page, oldId.id, 'SRL26 old-origin write after reconnect');
      assert.deepEqual(await fresh.page.evaluate(note, freshId.id), newState);
      assert.equal(await fresh.page.evaluate(() => navigator.serviceWorker.controller?.scriptURL ?? null), null);
      return { oldControlledOffline: true, reconnectedOldCommitRevision: reconnected.revision, newDataUnchanged: true, oldWritesStillPossibleWithinOldScope: true };
    });

    await test('product-multiple-tabs-late-write-and-newer-editor-survives', async () => {
      const peer = await old.context.newPage();
      try {
        await open(peer, old.url);
        assert.deepEqual(await peer.evaluate(current), oldId);
        await edit(fresh.page, freshId.id, post);
        const oldLate = await edit(peer, oldId.id, 'SRL26 other product tab wrote later');
        await waitFor(async () => (await old.page.evaluate(note, oldId.id)).revision === oldLate.revision, 'Old peer write not observable from first old tab');
        const after = await fresh.page.evaluate(note, freshId.id);
        assert.equal(after.body, post);
        assert.ok(after.revision > newState.revision);
        return { oldPeerRevision: oldLate.revision, newRevision: after.revision, newerProductBodyUnchanged: true };
      } finally { await peer.close(); }
    });

    await test('independent-OPFS-file-namespaces', async () => {
      const filename = 'SRL26-synthetic-external-namespace-control.txt';
      assert.equal(await old.page.evaluate(opfs, { filename, contents:'old scope' }), 'old scope');
      assert.equal(await fresh.page.evaluate(opfs, { filename }), null);
      assert.equal(await fresh.page.evaluate(opfs, { filename, contents:'new scope' }), 'new scope');
      assert.equal(await old.page.evaluate(opfs, { filename }), 'old scope');
      return { originPrivateFilesystem: 'separate', WindowsPickerBoundPhysicalFolders: 'NOT_TESTED' };
    });
    await test('same-localStorage-key-isolated-across-old-and-new-origins', async () => {
      const key = '__srl27_synthetic_scope_test__';
      const oldBefore = await old.page.evaluate(key => localStorage.getItem(key), key);
      const newBefore = await fresh.page.evaluate(key => localStorage.getItem(key), key);
      assert.equal(oldBefore, null);
      assert.equal(newBefore, null);
      await old.page.evaluate(key => localStorage.setItem(key, 'old'), key);
      assert.equal(await fresh.page.evaluate(key => localStorage.getItem(key), key), null);
      await fresh.page.evaluate(key => localStorage.setItem(key, 'new'), key);
      assert.equal(await old.page.evaluate(key => localStorage.getItem(key), key), 'old');
      assert.equal(await fresh.page.evaluate(key => localStorage.getItem(key), key), 'new');
      return { oldAndNew: 'separate', scope: 'same synthetic key, fixed product windows' };
    });
  } catch (error) { report.setupError = error.message.split('\n')[0]; }
  finally {
    await Promise.allSettled(contexts.map(context => context.close()));
    await Promise.allSettled(servers.map(server => new Promise(resolve => server.close(resolve))));
    report.finished = new Date().toISOString();
    report.status = report.setupError || report.checks.some(row => row.status === 'FAIL') ? 'FAIL' : 'PASS';
    await fs.writeFile(output, JSON.stringify(report, null, 2) + '\n', { flag:'wx' });
    console.log(`${report.status} ${report.checks.filter(row => row.status === 'PASS').length}/${report.checks.length}${report.setupError ? ' ' + report.setupError : ''}`);
    if (report.status !== 'PASS') process.exitCode = 1;
  }
}

run().catch(error => { console.error(error.message); process.exitCode = 1; });
