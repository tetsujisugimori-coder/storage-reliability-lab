/* Run only with a verified Memo-Nexus #491 synthetic distribution. */
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');

const [assetRoot, playwrightPath, output] = process.argv.slice(2);
const { chromium } = require(playwrightPath);
const sha = data => createHash('sha256').update(data).digest('hex');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const libraryName = 'stage25-readonly-snapshot.js';
const adapterName = 'capture-entry.js';
const stores = ['notes', 'collections', 'tags', 'attachments', 'note-tombstones', 'note-conflicts', 'local-config'];
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.mjs': 'text/javascript',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };

async function until(callback, description) {
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const value = await callback();
    if (value) return value;
    await wait(30);
  }
  throw new Error(description);
}

function unwrap(value) {
  const [type, data] = value;
  if (type === 'object') return Object.fromEntries(data.map(([key, child]) => [key, unwrap(child)]));
  if (type === 'array') return data.map(unwrap);
  if (type === 'null') return null;
  if (type === 'number') return Number(data);
  if (type === 'blob' || type === 'file' || type === 'arraybuffer') return { type, bytes: value.at(-3), sha256: value.at(-2) };
  return data;
}

async function externalOpen({ name, version }) {
  if (!(await indexedDB.databases()).some(entry => entry.name === name && entry.version === version)) throw new Error('DB identity changed');
  globalThis.fixtureDb = await new Promise((resolve, reject) => {
    const request = indexedDB.open(name, version);
    request.onupgradeneeded = () => request.transaction.abort();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function readRaw({ names, key }) {
  return new Promise((resolve, reject) => {
    const tx = fixtureDb.transaction(names, 'readonly');
    const requests = names.map(name => [name, key === undefined ? tx.objectStore(name).getAll() : tx.objectStore(name).get(key)]);
    tx.oncomplete = () => resolve(Object.fromEntries(requests.map(([name, req]) => [name, req.result])));
    tx.onabort = () => reject(tx.error);
  });
}

async function faultWrite({ store, value, key, largeSize }) {
  return new Promise((resolve, reject) => {
    const tx = fixtureDb.transaction(store, 'readwrite');
    if (largeSize) value.blob = new Blob([new Uint8Array(largeSize)]);
    if (value) tx.objectStore(store).put(value);
    else tx.objectStore(store).delete(key);
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error);
  });
}

async function startHiddenBrowser(profile, origin) {
  const context = await chromium.launchPersistentContext(profile, { channel: 'msedge', headless: true,
    viewport: { width: 1200, height: 800 }, chromiumSandbox: true,
    args: ['--disable-background-networking', '--disable-sync', '--disable-gpu', '--disable-software-rasterizer',
      '--disable-features=msImplicitSignin,msSingleSignOnOSForPrimaryAccount,msEdgeAccountConsistency'] });
  await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
  return context;
}

async function run() {
  const report = { specification: 'SRL26-PRODUCT-CAPTURE/1', id: randomUUID(), started: new Date().toISOString(),
    host: os.hostname(), username: os.userInfo().username === 'CodexSandboxOffline' ? 'CodexSandboxOffline' : 'Windows interactive account',
    node: process.version, playwright: require(path.join(playwrightPath, 'package.json')).version,
    execution: 'Windows Codex Local /root/product26', protocolIme: 'CDP', physicalIme: 'NOT_TESTED', cases: [] };
  let server, context;
  try {
    const manifestBytes = await fs.readFile(path.join(assetRoot, 'memo-protected-release.json'));
    const manifest = JSON.parse(manifestBytes);
    assert.equal(manifest.commit, 'bc9bda19fdcb74c0ab17ecf11f1e1f0c43c02e67');
    assert.equal(manifest.tree, '231f24456cdfcb8d87c6e0f456ec94dcaa196666');
    assert.match(manifest.scope, /^\/__memo_daily_trial__\//);
    Object.assign(report, { head: manifest.commit, tree: manifest.tree, manifestSha256: sha(manifestBytes) });
    const assets = new Map();
    for (const [name, expected] of Object.entries(manifest.files)) {
      const bytes = await fs.readFile(path.join(assetRoot, 'app', name));
      assert.equal(sha(bytes), expected, `Fixed resource mismatch: ${name}`);
      assets.set(name, bytes);
    }
    assert.equal(assets.size, 152);
    report.verifiedAssets = assets.size;
    const library = await fs.readFile(path.join(__dirname, libraryName));
    assert.equal(sha(library), 'eceb58fa76c99be6c37f33540cb432b4a216432ddc3c664a53606d3aa9d7a51b');
    const adapter = await fs.readFile(path.join(__dirname, adapterName));
    report.sourceSha256 = { stage25: sha(library), adapter: sha(adapter), runner: sha(await fs.readFile(__filename)) };
    assets.set(libraryName, library);
    assets.set(adapterName, adapter);
    assets.set('__srl26_observer__', Buffer.from('<!doctype html><meta charset="utf-8"><title>Independent synthetic observer</title>'));
    server = http.createServer((request, response) => {
      const origin = `http://127.0.0.1:${server.address().port}`;
      const pathname = new URL(request.url, origin).pathname;
      if (!pathname.startsWith(manifest.scope) || request.headers.host !== origin.slice(7) || request.method !== 'GET') {
        response.writeHead(404).end();
        return;
      }
      const name = pathname.slice(manifest.scope.length) || 'index.html';
      if (!assets.has(name)) response.writeHead(404).end();
      else response.writeHead(200, { 'Content-Type': mime[path.extname(name)] || (name === '__srl26_observer__' ? 'text/html' : 'application/octet-stream') }).end(assets.get(name));
    });
    await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
    const origin = `http://127.0.0.1:${server.address().port}`;
    const url = origin + manifest.scope;
    context = await startHiddenBrowser(await fs.mkdtemp(path.join(os.tmpdir(), 'srl26-capture-')), origin);
    const reader = await context.newPage();
    await reader.goto(url + '__srl26_observer__');
    await reader.addScriptTag({ url: url + libraryName });
    const page = context.pages()[0];
    await page.goto(url);
    await page.locator('#appStartupGuard').waitFor({ state: 'hidden', timeout: 18_000 });
    await page.addScriptTag({ url: url + libraryName });
    await page.addScriptTag({ url: url + adapterName });
    const cdp = await context.newCDPSession(page);
    const version = await cdp.send('Browser.getVersion');
    report.browser = version.product;
    assert.match(version.userAgent, /Edg\//);
    const identity = await page.evaluate(() => ({ name: db.name, version: db.version, id: currentId, pathname: location.pathname }));
    assert.ok(identity.id);
    const scope = { origin, pathname: identity.pathname, dbName: identity.name };
    await reader.evaluate(externalOpen, identity);
    const write = options => reader.evaluate(faultWrite, options);
    const readNote = async () => (await reader.evaluate(readRaw, { names: ['notes'], key: identity.id })).notes;
    const observe = () => page.evaluate(spec => Srl26Capture.observe(spec), scope);
    const capture = async () => page.evaluate(async spec => {
      const out = await Srl26Capture.capture(spec);
      return { artifact: out.artifact, receipt: out.receipt, verified: await MemoNexusSrlReadonlySnapshot.verify(out.bytes, out.receipt) };
    }, scope);

    function opened(result, kind) {
      assert.equal(result.receipt.status, kind);
      assert.equal(result.receipt.latest, false);
      assert.equal(result.receipt.migrationReady, false);
      assert.equal(result.verified.matchesReceipt, true);
      assert.equal(result.verified.restoreVerified, false);
      return result.artifact;
    }
    async function test(name, callback) {
      const entry = { name, started: new Date().toISOString(), status: 'FAIL' };
      report.cases.push(entry);
      try { entry.proof = await callback(); entry.status = 'PASS'; }
      catch (error) { entry.error = error.message.split('\n')[0]; }
      entry.finished = new Date().toISOString();
      console.log(`${entry.status} ${name}${entry.error ? ` ${entry.error}` : ''}`);
    }
    async function edit(body) {
      await page.locator('#editor').fill(body);
      return until(async () => (await readNote()).body === body && (await observe()).pendingSave.length === 0,
        'Product editor did not complete an ordinary save');
    }
    async function pause(kind, callback, capturing = capture) {
      await page.evaluate(index => {
        const original = crypto.subtle.digest;
        let calls = 0;
        globalThis.srl26DigestPause = { release: null, paused: false, restore: () => { crypto.subtle.digest = original; } };
        crypto.subtle.digest = async function(...args) {
          if (++calls === index) {
            await new Promise(resolve => {
              srl26DigestPause.release = resolve;
              srl26DigestPause.paused = true;
            });
          }
          return original.apply(this, args);
        };
      }, kind);
      const ongoing = capturing();
      ongoing.catch(() => {});
      try {
        await page.waitForFunction(() => srl26DigestPause.paused, { timeout: 9000 });
        await callback();
      } finally {
        await page.evaluate(() => { srl26DigestPause.restore(); srl26DigestPause.release?.(); });
      }
      return ongoing;
    }

    await page.bringToFront();
    if (await page.locator('#editor').evaluate(node => Boolean(node.closest('[inert]')))) await page.keyboard.press('Escape');
    await page.locator('#titleInput').fill('SRL26 synthetic acquisition');
    const bodyA = 'SRL26 synthetic committed body A';
    await edit(bodyA);
    await wait(400);

    await test('idle-product-db-and-no-side-effects', async () => {
      const independent = () => reader.evaluate(async names => {
        const rows = await new Promise((resolve, reject) => {
          const tx = fixtureDb.transaction(names, 'readonly');
          const jobs = names.map(name => [name, tx.objectStore(name).getAll()]);
          tx.oncomplete = () => resolve(Object.fromEntries(jobs.map(([name, req]) => [name, req.result])));
          tx.onabort = () => reject(tx.error);
        });
        const local = Object.keys(localStorage).sort().map(key => [key, localStorage.getItem(key)]);
        return MemoNexusSrlReadonlySnapshot.encode({ rows, local });
      }, stores);
      const before = await independent();
      const volatileBefore = await observe();
      const actual = await page.evaluate(async spec => {
        const calls = [];
        const override = (object, method, name) => {
          const real = object[method];
          object[method] = function(...args) { calls.push([name, method, method === 'transaction' ? args[1] : null]); return real.apply(this, args); };
          return () => { object[method] = real; };
        };
        const undo = [[IDBDatabase.prototype,'transaction','db'], [IDBFactory.prototype,'open','idb'],
          [IDBObjectStore.prototype,'put','store'],[IDBObjectStore.prototype,'add','store'],[IDBObjectStore.prototype,'delete','store'],
          [Storage.prototype,'setItem','storage'],[Storage.prototype,'removeItem','storage'],[Storage.prototype,'clear','storage'],
          [HTMLElement.prototype,'focus','ui']].map(args => override(...args));
        try {
          const result = await Srl26Capture.capture(spec);
          return { calls, receipt: result.receipt, artifact: result.artifact,
            verified: await MemoNexusSrlReadonlySnapshot.verify(result.bytes, result.receipt) };
        } finally { undo.reverse().forEach(restore => restore()); }
      }, scope);
      const artifact = opened(actual, 'STABLE_SAMPLES_ONLY');
      assert.deepEqual(await independent(), before);
      assert.deepEqual(await observe(), volatileBefore);
      assert.deepEqual(actual.calls, [['db','transaction','readonly'],['db','transaction','readonly']]);
      assert.equal(unwrap(artifact.committedSamples[0].encoded).notes.find(note => note.id === identity.id).body, bodyA);
      assert.equal(artifact.scope.stores.includes('local-config'), false);
      return { calls: actual.calls, independentStoresCompared: stores, localStorageEqual: true, queueEqual: true, receipt: actual.receipt };
    });

    await test('pending-uncommitted-editor-is-separate', async () => {
      const actual = await page.evaluate(async spec => {
        editor.value += ' unsaved';
        editor.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: ' unsaved' }));
        const result = await Srl26Capture.capture(spec);
        return result.artifact;
      }, scope);
      const before = unwrap(actual.observations.before.encoded);
      assert.ok(before.pendingSave.some(state => state.scheduled || state.dirty));
      assert.ok(before.editor.body.endsWith(' unsaved'));
      assert.equal(unwrap(actual.committedSamples[0].encoded).notes.find(note => note.id === identity.id).body, bodyA);
      assert.equal(actual.scope.latest, false);
      await until(async () => (await readNote()).body.endsWith(' unsaved'), 'Ordinary scheduled edit did not finish');
      await edit(bodyA);
      return { candidateRetainedOutsideCommittedSample: true, observedQueueState: before.pendingSave[0].status, kind: actual.kind };
    });

    await test('CDP-composition-uncommitted-is-separate', async () => {
      await page.locator('#editor').click();
      await page.keyboard.press('Control+End');
      const text = '合成未確定';
      await cdp.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
      try {
        const result = await capture();
        const artifact = opened(result, 'STABLE_SAMPLES_ONLY');
        const before = unwrap(artifact.observations.before.encoded);
        assert.equal(before.editor.composing, true);
        assert.ok(before.editor.body.endsWith(text));
        assert.equal(unwrap(artifact.committedSamples[0].encoded).notes.find(note => note.id === identity.id).body, bodyA);
        assert.equal((await readNote()).body, bodyA);
        return { automatable: 'Edge CDP Input.imeSetComposition', composing: true, savedBodyUnchanged: true };
      } finally { await cdp.send('Input.imeSetComposition', { text: '', selectionStart: 0, selectionEnd: 0 }); }
    });

    await test('in-flight-save-with-independent-IDB-writer-lock', async () => {
      await reader.evaluate(id => new Promise((resolve, reject) => {
        const tx = fixtureDb.transaction('notes', 'readwrite');
        const store = tx.objectStore('notes');
        let ready = false;
        globalThis.srl26ReleaseWriter = false;
        const spin = () => {
          const req = store.get(id);
          req.onsuccess = () => {
            if (!ready) { ready = true; resolve(); }
            if (!globalThis.srl26ReleaseWriter) spin();
          };
          req.onerror = () => reject(req.error);
        };
        spin();
      }), identity.id);
      let ongoing;
      const changed = 'SRL26 ordinary save held in flight';
      try {
        await page.locator('#editor').fill(changed);
        await until(async () => (await observe()).pendingSave.some(state => state.activeRevision !== null), 'No in-flight product save observed');
        ongoing = page.evaluate(async spec => {
          globalThis.srl26LaunchedCapture = true;
          const result = await Srl26Capture.capture(spec);
          return result.artifact;
        }, scope);
        ongoing.catch(() => {});
        await until(() => page.evaluate(() => globalThis.srl26LaunchedCapture === true), 'Capture did not overlap the writer lock');
      } finally { await reader.evaluate(() => { globalThis.srl26ReleaseWriter = true; }); }
      const artifact = await ongoing;
      const before = unwrap(artifact.observations.before.encoded);
      assert.ok(before.pendingSave.some(state => state.activeRevision !== null));
      assert.equal(artifact.kind, 'HOLD_CHANGED');
      await until(async () => (await readNote()).body === changed, 'In-flight save did not commit after releasing test lock');
      await edit(bodyA);
      return { activeRevision: before.pendingSave.find(state => state.activeRevision !== null).activeRevision, kind: artifact.kind };
    });

    await test('other-tab-generation-change-between-samples', async () => {
      const old = await readNote();
      try {
        const actual = await pause(2, async () => {
          await write({ store: 'notes', value: { ...old, revision: old.revision + 1, body: 'SRL26 B committed from second tab' } });
          assert.equal((await readNote()).revision, old.revision + 1);
        });
        const artifact = opened(actual, 'HOLD_CHANGED');
        assert.equal(artifact.committedSamples.length, 2);
        assert.notEqual(artifact.persistedObservations[0].sha256, artifact.persistedObservations[1].sha256);
        return { separateTab: true, operation: 'explicit synthetic IndexedDB writer', samplesKept: artifact.committedSamples.length };
      } finally { await write({ store: 'notes', value: old }); }
    });

    await test('ABA-between-samples-remains-unknown', async () => {
      const old = await readNote();
      const actual = await pause(2, async () => {
        await write({ store: 'notes', value: { ...old, revision: old.revision + 1, body: 'SRL26 ABA middle B' } });
        assert.equal((await readNote()).body, 'SRL26 ABA middle B');
        await write({ store: 'notes', value: old });
        assert.equal((await readNote()).body, old.body);
      });
      const artifact = opened(actual, 'STABLE_SAMPLES_ONLY');
      assert.equal(artifact.persistedObservations[0].sha256, artifact.persistedObservations[1].sha256);
      return { independentlyObservedDurableB: true, samplesMissedInterveningCommit: true, latest: false };
    });

    await test('commit-after-final-read-remains-unknown', async () => {
      const old = await readNote();
      try {
        const actual = await pause(6, async () => {
          await write({ store: 'notes', value: { ...old, revision: old.revision + 1, body: 'SRL26 write after final read' } });
          assert.equal((await readNote()).revision, old.revision + 1);
        });
        const artifact = opened(actual, 'STABLE_SAMPLES_ONLY');
        const stored = unwrap(artifact.committedSamples[0].encoded).notes.find(note => note.id === identity.id);
        assert.equal(stored.revision, old.revision);
        assert.equal((await readNote()).revision, old.revision + 1);
        return { capturedRevision: stored.revision, subsequentRevision: old.revision + 1, latest: false };
      } finally { await write({ store: 'notes', value: old }); }
    });

    await test('abort-between-transactions-produces-no-receipt', async () => {
      await page.evaluate(() => { globalThis.srl26Abort = new AbortController(); });
      const acquiring = () => page.evaluate(async spec => {
        try { await Srl26Capture.capture(spec, srl26Abort.signal); return 'UNEXPECTED_RECEIPT'; }
        catch (error) { return error.code ?? error.message; }
      }, scope);
      const code = await pause(2, () => page.evaluate(() => srl26Abort.abort()), acquiring);
      assert.equal(code, 'ACQUISITION_INTERRUPTED');
      return { code, receipt: false };
    });

    await test('attachment-bytes-present-then-missing', async () => {
      const old = await readNote();
      const id = 'srl26-synthetic-attachment';
      const bytes = Uint8Array.from([4, 49, 16, 75, 0, 255]);
      try {
        await reader.evaluate(({ id, noteId, bytes }) => new Promise((resolve, reject) => {
          const tx = fixtureDb.transaction('attachments', 'readwrite');
          tx.objectStore('attachments').put({ id, memoId: noteId, size: bytes.length, kind: 'image',
            blob: new Blob([Uint8Array.from(bytes)], { type: 'image/png' }) });
          tx.oncomplete = resolve;
          tx.onabort = () => reject(tx.error);
        }), { id, noteId: identity.id, bytes: Array.from(bytes) });
        await write({ store: 'notes', value: { ...old, body: old.body + `\n![test](attachment://${id})` } });
        const present = opened(await capture(), 'STABLE_SAMPLES_ONLY');
        const attachment = unwrap(present.committedSamples[0].encoded).attachments.find(row => row.id === id);
        assert.deepEqual(attachment.blob, { type: 'blob', bytes: bytes.length, sha256: sha(bytes) });
        await write({ store: 'attachments', key: id });
        const missing = opened(await capture(), 'HOLD_INVALID');
        assert.ok(missing.issues.includes('ATTACHMENT_REFERENCE_MISSING'));
        return { bytes: bytes.length, sha256: sha(bytes), missingRejected: true };
      } finally { await write({ store: 'notes', value: old }); await write({ store: 'attachments', key: id }); }
    });

    await test('soft-delete-tombstone-and-conflict-store-retained', async () => {
      const old = await readNote();
      const now = '2026-12-15T00:00:00.000Z';
      const id = 'srl26-synthetic-permanent-deletion';
      const conflict = 'srl26-synthetic-conflict';
      try {
        await write({ store: 'notes', value: { ...old, deletedAt: now } });
        await write({ store: 'note-tombstones', value: { noteId: id, deletionId: 'synthetic-deletion', deletedAt: now, schemaVersion: 1 } });
        await write({ store: 'note-conflicts', value: { id: conflict, noteId: old.id, snapshot: { body: 'SRL26 synthetic conflict candidate' } } });
        const captured = opened(await capture(), 'STABLE_SAMPLES_ONLY');
        const sample = unwrap(captured.committedSamples[0].encoded);
        assert.equal(sample.notes.find(row => row.id === identity.id).deletedAt, now);
        assert.equal(sample['note-tombstones'].find(row => row.noteId === id).deletedAt, now);
        assert.equal(sample['note-conflicts'].find(row => row.id === conflict).noteId, old.id);
        return { softDelete: true, permanentTombstone: true, conflictRows: true, fixtureInsertion: 'synthetic IDB writer' };
      } finally {
        await write({ store: 'notes', value: old });
        await write({ store: 'note-tombstones', key: id });
        await write({ store: 'note-conflicts', key: conflict });
      }
    });

    await test('acquisition-binary-limit-no-receipt', async () => {
      const id = 'srl26-synthetic-capacity-control';
      const size = 64 * 1024 * 1024 + 1;
      try {
        await write({ store: 'attachments', value: { id, memoId: identity.id, size, kind: 'image' }, largeSize: size });
        const code = await page.evaluate(async spec => {
          try { await Srl26Capture.capture(spec); return 'UNEXPECTED_RECEIPT'; }
          catch (error) { return error.code ?? error.message; }
        }, scope);
        assert.equal(code, 'BINARY_LIMIT');
        return { testedBound: '64 MiB acquisition binary limit', standaloneFilesystemENOSPC: 'NOT_TESTED', noReceipt: true };
      } finally { await write({ store: 'attachments', key: id }); }
    });

    await test('separate-product-editor-commits-during-acquisition', async () => {
      const peer = await context.newPage();
      try {
        await peer.goto(url, { waitUntil: 'domcontentloaded' });
        await peer.locator('#appStartupGuard').waitFor({ state: 'hidden', timeout: 15_000 });
        assert.equal(await peer.evaluate(() => currentId), identity.id);
        if (await peer.locator('#editor').evaluate(element => Boolean(element.closest('[inert]')))) await peer.keyboard.press('Escape');
        const before = await readNote();
        const late = 'SRL26 product peer edited and saved during acquisition';
        const actual = await pause(2, async () => {
          await peer.locator('#editor').fill(late);
          await until(async () => (await readNote()).body === late, 'Second product editor did not commit during acquisition');
        });
        const artifact = opened(actual, 'HOLD_CHANGED');
        const bodyOf = item => unwrap(item.encoded).notes.find(row => row.id === identity.id);
        assert.deepEqual(artifact.committedSamples.map(bodyOf).map(row => row.body), [before.body, late]);
        assert.ok(bodyOf(artifact.committedSamples[1]).revision > before.revision);
        return { productEditorAndAutosaveOnSeparateTab: true, retainedSamples: artifact.committedSamples.length,
          priorRevision: before.revision, newerRevision: bodyOf(artifact.committedSamples[1]).revision };
      } finally { await peer.close(); }
    });
  } catch (error) { report.setupError = error.message.split('\n')[0]; }
  finally {
    if (context) await context.close().catch(() => {});
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    report.finished = new Date().toISOString();
    report.result = report.setupError || report.cases.some(test => test.status === 'FAIL') ? 'FAIL' : 'PASS';
    await fs.writeFile(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
    console.log(`${report.result} ${report.cases.filter(test => test.status === 'PASS').length}/${report.cases.length}${report.setupError ? ` ${report.setupError}` : ''}`);
    if (report.result === 'FAIL') process.exitCode = 1;
  }
}

run().catch(error => { console.error(error.message); process.exitCode = 1; });
