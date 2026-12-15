/* Fixed synthetic Memo ships the editor and isolated recovery implementation. */
const assert = require('node:assert/strict');
const { createHash, randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const [assetRoot, playwrightPath, output] = process.argv.slice(2);
const { chromium } = require(playwrightPath);
const sha = data => createHash('sha256').update(data).digest('hex');
const mime = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8',
  '.json':'application/json', '.svg':'image/svg+xml', '.png':'image/png', '.woff2':'font/woff2' };
const firstBody = 'SRL28 synthetic baseline';
const secondBody = 'SRL28 synthetic baseline\nSRL28 new editor writes after the earlier backup';
const title = 'SRL28 synthetic product restore';

function samplePdf(label) {
  const page = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${label} 72] >>`;
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Kids [3 0 R] /Count 1 >>', page];
  let text = '%PDF-1.4\n';
  const offsets = [];
  for (const body of objects) {
    offsets.push(text.length);
    text += `${offsets.length} 0 obj\n${body}\nendobj\n`;
  }
  const xref = text.length;
  text += 'xref\n0 4\n0000000000 65535 f \n' + offsets.map(offset => String(offset).padStart(10, '0') + ' 00000 n \n').join('');
  return Buffer.from(text + `trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
}

async function observeEditor({ name, version, id }) {
  const database = await new Promise((resolve, reject) => {
    const request = indexedDB.open(name, version);
    request.onupgradeneeded = () => request.transaction.abort();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    const rows = await new Promise((resolve, reject) => {
      const tx = database.transaction(['notes', 'attachments'], 'readonly');
      const current = tx.objectStore('notes').get(id);
      const files = tx.objectStore('attachments').index('memoId').getAll(id);
      tx.oncomplete = () => resolve({ note: current.result, files: files.result });
      tx.onabort = () => reject(tx.error);
    });
    const digest = async blob => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', await blob.arrayBuffer())),
      byte => byte.toString(16).padStart(2, '0')).join('');
    return { note: rows.note, files: await Promise.all(rows.files.map(async row => ({
      id: row.id, owner: row.memoId, bytes: row.blob.size, sha256: await digest(row.blob)
    }))) };
  } finally { database.close(); }
}

async function until(test) {
  const finish = Date.now() + 10_000;
  while (Date.now() < finish) {
    const value = await test();
    if (value) return value;
    await new Promise(resolve => setTimeout(resolve, 35));
  }
  throw new Error('Independent product persistence witness timed out');
}

async function decodeBackup({ data, id }) {
  const { decode, sha } = await import('./archive.js');
  const decoded = await decode(new Blob([Uint8Array.from(data)]));
  const files = decoded.state.attachments.filter(row => row.memoId === id);
  return {
    kind: decoded.kind, manifest: decoded.manifest,
    tombstonesSha256: await sha(new TextEncoder().encode(JSON.stringify(decoded.state['note-tombstones']))),
    note: decoded.state.notes.find(row => row.id === id),
    files: await Promise.all(files.map(async row => ({ id:row.id, owner:row.memoId, bytes:row.blob.size, sha256:await sha(row.blob) })))
  };
}

function recoveryRecord(bytes, decoded, previous) {
  const m = decoded.manifest;
  return Buffer.from(JSON.stringify({ recordVersion:1, status:'committed', sequence:previous ? 2 : 1,
    parentReceiptSha256:previous ? sha(previous) : null, createdAt:'2026-12-16T00:00:00.000Z',
    archiveBytes:bytes.length, archiveSha256:sha(bytes), bundle:{ generation:m.generation, version:m.version,
      schema:m.schema, appVersion:m.appVersion, counts:m.counts, inventory:m.inventory,
      inventorySha256:sha(JSON.stringify(m.inventory)), tombstonesSha256:decoded.tombstonesSha256, coverage:decoded.kind } }));
}

function inputs(archive, receipt, parent) {
  return { archive:Array.from(archive), receipt:Array.from(receipt), parent:parent ? Array.from(parent) : null,
    expectedHash:sha(receipt), minimum:parent ? 2 : 1 };
}

async function isolatedWitness(noteId) {
  const api = await import('./storage.js');
  const { sha } = await import('./archive.js');
  const connection = await api.openWorkspace();
  try {
    const bank = await api.currentWorkspace(connection);
    const state = bank.state;
    return { id:bank.id, note:state.notes.find(row => row.id === noteId) ?? null,
      files:await Promise.all(state.attachments.filter(row => row.memoId === noteId).map(async row => ({
        id:row.id, owner:row.memoId, bytes:row.blob.size, sha256:await sha(row.blob)
      }))), catalog:(await indexedDB.databases()).map(row => row.name).sort(), workingBank:MemoNexusDailyTrial.initialName };
  } finally { connection.close(); }
}

async function faultRun({ data, fault }) {
  const api = await import('./storage.js');
  const raw = bytes => new Blob([Uint8Array.from(bytes)]);
  const files = { archive:raw(data.archive), receiptFile:raw(data.receipt), parentFile:data.parent ? raw(data.parent) : undefined,
    expectedHash:data.expectedHash, minimum:data.minimum };
  const connection = await api.openWorkspace();
  const originalAdd = IDBObjectStore.prototype.add;
  const originalGet = IDBObjectStore.prototype.get;
  let injected = 0;
  try {
    const plan = await api.previewVerifiedRecovery(connection, files);
    await api.checkpoint(connection, plan);
    if (fault === 'pre-commit-abort') IDBObjectStore.prototype.add = function(value, key) {
      const request = originalAdd.call(this, value, key);
      if (!injected && this.name === 'control' && key === 'pendingReadback') {
        injected++;
        this.transaction.abort();
      }
      return request;
    };
    if (fault === 'post-commit-readback') IDBObjectStore.prototype.get = function(key) {
      if (!injected && this.name === 'control' && String(key).startsWith('receipt:')) {
        injected++;
        throw new Error('Synthetic readback loss after completed transaction');
      }
      return originalGet.call(this, key);
    };
    await api.commit(connection, plan, true, files);
    return { accepted:true, injected };
  } catch (error) {
    return { accepted:false, injected, code:error.message };
  } finally {
    IDBObjectStore.prototype.add = originalAdd;
    IDBObjectStore.prototype.get = originalGet;
    connection.close();
  }
}

async function inspectRecovery({ confirm, observedId }) {
  const api = await import('./storage.js');
  const archive = await import('./archive.js');
  const connection = await api.openWorkspace();
  try {
    const lookup = key => new Promise((resolve, reject) => {
      const tx = connection.transaction('control', 'readonly');
      const request = tx.objectStore('control').get(key);
      tx.oncomplete = () => resolve(request.result ?? null);
      tx.onabort = () => reject(tx.error);
    });
    const id = await lookup('active');
    const pending = await lookup('pendingReadback');
    const receipt = id ? await lookup('receipt:' + id) : null;
    let exportAllowed = false, failure = null, exported = null;
    if (confirm) {
      if (id !== observedId) throw new Error('Independent observer saw an unexpected bank');
      await api.inspectAndConfirm(connection);
    }
    try {
      const bytes = await api.exportActive(connection, true);
      exported = (await archive.decode(bytes)).manifest;
      exportAllowed = true;
    }
    catch (error) { failure = error.message; }
    return { id, pending, receipt, exportAllowed, failure, exported };
  } finally { connection.close(); }
}

async function run() {
  const report = { specification:'SRL28-IU-PRODUCT/1', trial:randomUUID(), started:new Date().toISOString(),
    environment:'Galleria Windows Codex Local /root/product26, dedicated headless Edge profiles', host:os.hostname(),
    node:process.version, playwright:require(path.join(playwrightPath, 'package.json')).version, checks:[] };
  const servers = [], contexts = [];
  async function check(name, fn) {
    const item = { name, started:new Date().toISOString(), status:'FAIL' };
    report.checks.push(item);
    try { item.evidence = await fn(); item.status = 'PASS'; }
    catch (error) { item.error = error.message.split('\n')[0]; }
    item.finished = new Date().toISOString();
    console.log(`${item.status} ${name}${item.error ? ` ${item.error}` : ''}`);
    if (item.status === 'FAIL') throw new Error(`Dependent product test could not continue after ${name}`);
  }
  try {
    const receipt = await fs.readFile(path.join(assetRoot, 'memo-protected-release.json'));
    const m = JSON.parse(receipt);
    assert.equal(m.commit, 'bc9bda19fdcb74c0ab17ecf11f1e1f0c43c02e67');
    assert.equal(m.tree, '231f24456cdfcb8d87c6e0f456ec94dcaa196666');
    assert.equal(m.scope, '/__memo_daily_trial__/');
    const fixed = new Map();
    for (const [name, digest] of Object.entries(m.files)) {
      const bytes = await fs.readFile(path.join(assetRoot, 'app', name));
      assert.equal(sha(bytes), digest, name);
      fixed.set(name, bytes);
    }
    assert.equal(fixed.size, 152);
    Object.assign(report, { head:m.commit, tree:m.tree, fixedAssets:fixed.size, manifestSha256:sha(receipt),
      runnerSha256:sha(await fs.readFile(__filename)) });
    const productRestore = fixed.get('backup-workspace/index.html').toString('utf8');
    const witnessDependencies = Array.from(productRestore.matchAll(/<script defer src="[^"]+"><\/script>/g), item => item[0]);
    assert.equal(witnessDependencies.length, 14);
    const witnessHtml = '<!doctype html><meta charset="utf-8"><title>SRL28 isolated observer</title>' + witnessDependencies.join('\n');
    const profileRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'srl28-fixed-recovery-'));
    async function launch(profilePath, origin) {
      const context = await chromium.launchPersistentContext(profilePath, {channel:'msedge', headless:true,
        chromiumSandbox:true, viewport:{ width:1200, height:800 }, acceptDownloads:true,
        args:['--disable-background-networking','--disable-sync','--disable-gpu','--disable-software-rasterizer'] });
      contexts.push(context);
      await context.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
      return context;
    }
    async function workspace(role) {
      const server = http.createServer((request, response) => {
        const origin = `http://127.0.0.1:${server.address().port}`;
        const route = new URL(request.url, origin).pathname;
        if (!route.startsWith(m.scope) || request.method !== 'GET' || request.headers.host !== origin.slice(7)) {
          response.writeHead(404).end(); return;
        }
        const name = route.slice(m.scope.length) || 'index.html';
        if (name === 'backup-workspace/__srl28_observer__') {
          response.writeHead(200, { 'Content-Type':'text/html; charset=utf-8' }).end(witnessHtml);
        } else if (fixed.has(name)) response.writeHead(200, { 'Content-Type':mime[path.extname(name)] || 'application/octet-stream' }).end(fixed.get(name));
        else response.writeHead(404).end();
      });
      await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
      servers.push(server);
      const origin = `http://127.0.0.1:${server.address().port}`;
      const profilePath = path.join(profileRoot, role);
      const context = await launch(profilePath, origin);
      const app = origin + m.scope;
      return {context, page:context.pages()[0], app, origin, profilePath, restore:app + 'backup-workspace/index.html',
        observe:app + 'backup-workspace/__srl28_observer__'};
    }
    const source = await workspace('source-editor');
    const baseline = await workspace('old-isolation-bank');
    const repaired = await workspace('new-isolation-bank');
    report.browser = (await (await source.context.newCDPSession(source.page)).send('Browser.getVersion')).product;
    async function openEditor() {
      await source.page.goto(source.app, {waitUntil:'domcontentloaded'});
      await source.page.locator('#appStartupGuard').waitFor({state:'hidden', timeout:18000});
      if (await source.page.locator('#editor').evaluate(node => Boolean(node.closest('[inert]')))) await source.page.keyboard.press('Escape');
    }
    async function capture(id) {
      await source.page.goto(source.restore);
      await source.page.locator('#quiet').check();
      const pending = source.page.waitForEvent('download', {timeout:15000});
      await source.page.locator('#capture').click();
      const download = await pending;
      const filename = download.suggestedFilename();
      const bytes = await fs.readFile(await download.path());
      await download.delete();
      assert.match(filename, /memo-complete/);
      const decoded = await source.page.evaluate(decodeBackup, {data:Array.from(bytes), id});
      assert.equal(decoded.kind, 'complete');
      return {bytes, decoded};
    }
    async function appendUi(body, attachmentName, size, identity) {
      await source.page.locator('#editor').fill(body);
      const buffer = samplePdf(size);
      const choosing = source.page.waitForEvent('filechooser', {timeout:8000});
      await source.page.locator('#addAttachmentBtn').click();
      await (await choosing).setFiles({name:attachmentName, buffer, mimeType:'application/pdf'});
      return until(async () => {
        const audit = await source.page.evaluate(observeEditor, identity);
        return audit.note?.title === title && audit.note.body === body && audit.files.some(file => file.sha256 === sha(buffer)) ? audit : null;
      });
    }
    let identity, old, newer, olderRecord, newerRecord;
    await check('ordinary-editor-creates-note-and-two-durable-backup-generations', async () => {
      await openEditor();
      const previous = await source.page.evaluate(() => currentId);
      await source.page.locator('#newBtn').click();
      await source.page.waitForFunction(id => currentId && currentId !== id, previous);
      identity = await source.page.evaluate(() => ({id:currentId, name:db.name, version:db.version}));
      await source.page.locator('#titleInput').fill(title);
      const initial = await appendUi(firstBody, 'srl28-old-reference.pdf', 71, identity);
      old = await capture(identity.id);
      assert.equal(old.decoded.note.revision, initial.note.revision);
      assert.deepEqual(old.decoded.files, initial.files);
      olderRecord = recoveryRecord(old.bytes, old.decoded);
      await openEditor();
      assert.equal(await source.page.evaluate(() => currentId), identity.id);
      const changed = await appendUi(secondBody, 'srl28-new-reference.pdf', 73, identity);
      newer = await capture(identity.id);
      assert.equal(newer.decoded.note.body, secondBody);
      assert.deepEqual(newer.decoded.files, changed.files);
      assert.ok(newer.decoded.note.revision > old.decoded.note.revision);
      assert.equal(newer.decoded.files.length, 2);
      newerRecord = recoveryRecord(newer.bytes, newer.decoded, olderRecord);
      const rawDirectory = path.resolve(path.dirname(output), path.parse(output).name + '-synthetic-inputs');
      await fs.mkdir(rawDirectory);
      const artifacts = [['old.mnbackup', old.bytes], ['new.mnbackup', newer.bytes], ['old-receipt.json', olderRecord], ['new-receipt.json', newerRecord]];
      for (const [filename, content] of artifacts) {
        const dest = path.join(rawDirectory, filename);
        await fs.writeFile(dest, content, {flag:'wx'});
        assert.equal(sha(await fs.readFile(dest)), sha(content));
      }
      report.syntheticInputs = Object.fromEntries(artifacts.map(([filename, content]) => [filename, sha(content)]));
      return { old:{ revision:initial.note.revision, archiveSha256:sha(old.bytes), files:initial.files },
        new:{ revision:changed.note.revision, archiveSha256:sha(newer.bytes), files:changed.files }, productUi:true };
    });

    let oldBank;
    await check('product-isolated-recovery-ui-loads-the-old-bank', async () => {
      const page = baseline.page;
      await page.goto(baseline.restore);
      const upload = (id, name, buffer) => page.locator(id).setInputFiles({ name, buffer, mimeType:'application/octet-stream' });
      await upload('#recovery-check-bundle', 'synthetic-old.mnbackup', old.bytes);
      await upload('#recovery-check-receipt', 'synthetic-receipt.json', olderRecord);
      await page.locator('#recovery-check-hash').fill(sha(olderRecord));
      await page.locator('#recovery-check-minimum').fill('1');
      await page.locator('#recovery-check-run').click();
      await page.locator('#prepare-recovery').click();
      const pending = page.waitForEvent('download', {timeout:10000});
      await page.locator('#checkpoint').click();
      const checkpoint = await pending;
      const saved = await fs.readFile(await checkpoint.path());
      await checkpoint.delete();
      await page.locator('#confirm').click();
      await page.waitForFunction(() => document.querySelector('#status').textContent.includes('復元完了'));
      oldBank = await page.evaluate(isolatedWitness, identity.id);
      assert.ok(oldBank.id);
      assert.equal(oldBank.note.body, firstBody);
      assert.deepEqual(oldBank.files, old.decoded.files);
      assert.ok(!oldBank.catalog.includes(oldBank.workingBank));
      return { oldBank:oldBank.id, oldRevision:oldBank.note.revision, checkpointSha256:sha(saved) };
    });

    const latest = inputs(newer.bytes, newerRecord, olderRecord);
    await check('same-id-conflict-preserves-old-bank-and-both-inputs', async () => {
      const result = await baseline.page.evaluate(faultRun, {data:latest, fault:'none'});
      assert.equal(result.accepted, false);
      assert.match(result.code, /同一ID.*履歴/);
      assert.deepEqual(await baseline.page.evaluate(isolatedWitness, identity.id), oldBank);
      return { code:result.code, oldBankUnchanged:true, oldInputSha256:sha(old.bytes), newInputSha256:sha(newer.bytes) };
    });

    await repaired.page.goto(repaired.restore);
    await check('product-recovery-refuses-an-older-than-required-receipt', async () => {
      const stale = { ...inputs(old.bytes, olderRecord, null), minimum:2 };
      const refused = await repaired.page.evaluate(faultRun, {data:stale, fault:'none'});
      assert.equal(refused.accepted, false);
      assert.match(refused.code, /最新世代/);
      const seen = await repaired.page.evaluate(inspectRecovery, {confirm:false});
      assert.equal(seen.id, null);
      return { policyMinimum:2, inputSequence:1, activeUnchanged:true };
    });
    await check('product-activation-transaction-abort-does-not-change-active-bank', async () => {
      const result = await repaired.page.evaluate(faultRun, {data:latest, fault:'pre-commit-abort'});
      assert.equal(result.accepted, false);
      assert.equal(result.injected, 1);
      const seen = await repaired.page.evaluate(inspectRecovery, {confirm:false});
      assert.equal(seen.id, null);
      assert.equal(seen.pending, null);
      assert.equal(seen.receipt, null);
      assert.equal(seen.exportAllowed, false);
      return { realIdbAbort:true, activeUnchanged:true, receiptAbsent:true, stoppedExport:true };
    });

    await check('lost-final-readback-keeps-newest-bank-with-export-held', async () => {
      const result = await repaired.page.evaluate(faultRun, {data:latest, fault:'post-commit-readback'});
      assert.equal(result.accepted, false);
      assert.equal(result.injected, 1);
      assert.match(result.code, /SAVE_UNKNOWN/);
      const next = await repaired.page.evaluate(inspectRecovery, {confirm:false});
      assert.ok(next.id);
      assert.equal(next.pending, next.id);
      assert.equal(next.receipt.sourceRecovery.sequence, 2);
      assert.equal(next.exportAllowed, false);
      assert.match(next.failure, /SAVE_UNKNOWN/);
      const final = await repaired.page.evaluate(isolatedWitness, identity.id);
      assert.equal(final.id, next.id);
      assert.equal(final.note.body, secondBody);
      assert.equal(final.note.revision, newer.decoded.note.revision);
      assert.deepEqual(final.files, newer.decoded.files);
      assert.ok(!final.catalog.includes(final.workingBank));
      await repaired.context.close();
      const reopened = await launch(repaired.profilePath, repaired.origin);
      const witness = reopened.pages()[0];
      await witness.goto(repaired.observe, {waitUntil:'domcontentloaded'});
      const stillHeld = await witness.evaluate(inspectRecovery, {confirm:false});
      assert.equal(stillHeld.id, next.id);
      assert.equal(stillHeld.pending, next.id);
      assert.equal(stillHeld.exportAllowed, false);
      const verified = await witness.evaluate(inspectRecovery, {confirm:true, observedId:next.id});
      assert.equal(verified.exportAllowed, true);
      assert.deepEqual(verified.exported.inventory, newer.decoded.manifest.inventory);
      assert.deepEqual(verified.exported.counts, newer.decoded.manifest.counts);
      assert.deepEqual(await witness.evaluate(isolatedWitness, identity.id), final);
      assert.deepEqual(await baseline.page.evaluate(isolatedWitness, identity.id), oldBank);
      return { unknownBeforeIndependentReadback:true, exportHeldBeforeReadback:true, exportAfterReadback:true,
        heldAfterEdgeRestart:true, exportedInventoryMatches:true, newBank:final.id,
        retainedRevision:final.note.revision, retainedFiles:final.files, oldBankUnchanged:true };
    });
  } catch (error) { report.error = error.message.split('\n')[0]; }
  finally {
    await Promise.allSettled(contexts.map(context => context.close()));
    await Promise.allSettled(servers.map(server => new Promise(resolve => server.close(resolve))));
    report.finished = new Date().toISOString();
    report.status = report.error || report.checks.some(check => check.status !== 'PASS') ? 'FAIL' : 'PASS';
    await fs.writeFile(output, JSON.stringify(report, null, 2) + '\n', {flag:'wx'});
    console.log(`${report.status} ${report.checks.filter(check => check.status === 'PASS').length}/${report.checks.length}${report.error ? ` ${report.error}` : ''}`);
    if (report.status !== 'PASS') process.exitCode = 1;
  }
}

run().catch(error => { console.error(error.message); process.exitCode = 1; });
