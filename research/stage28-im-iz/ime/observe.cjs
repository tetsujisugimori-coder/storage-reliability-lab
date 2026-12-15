const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { performance } = require('node:perf_hooks');

const [root, playwright, mode = 'owner'] = process.argv.slice(2);
if (!['owner', 'control-observed', 'control-reference'].includes(mode)) throw new Error('Unknown mode');
const control = mode !== 'owner';
const { chromium } = require(playwright);
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };

async function readNote({ name, version, id }) {
  if (!(await indexedDB.databases()).some(item => item.name === name && item.version === version)) {
    throw new Error('Unexpected database identity');
  }
  const handle = await new Promise((resolve, reject) => {
    const request = indexedDB.open(name, version);
    request.onupgradeneeded = () => request.transaction.abort();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = handle.transaction('notes', 'readonly');
      const request = tx.objectStore('notes').get(id);
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally { handle.close(); }
}

const witness = note => ({ id: note.id, revision: note.revision, titleSha256: sha(note.title), bodySha256: sha(note.body) });

function installTrace(scope) {
  if (location.pathname !== scope) return;
  const trace = window.__srl28Trace = [];
  let order = 0;
  let transactionId = 0;
  function queueSnapshot() {
    try {
      const queue = noteSaveFoundation.getState(currentId);
      return queue ? [queue.currentRevision, queue.activeRevision, queue.pendingRevision, queue.dirty] : null;
    } catch { return null; }
  }
  function push(row) {
    if (trace.length >= 4096) { window.__srl28Overflow = true; return; }
    trace.push({ time: Date.now(), tick: performance.now(), order: ++order, ...row });
  }
  for (const type of ['compositionstart', 'compositionupdate', 'compositionend', 'beforeinput', 'input', 'keydown', 'keyup']) {
    document.addEventListener(type, event => {
      if (!['editor', 'titleInput'].includes(event.target.id)) return;
      const key = ['Escape', 'Enter', 'Process', 'Unidentified'].includes(event.key) ? event.key : null;
      const code = ['Escape', 'Enter', 'NumpadEnter'].includes(event.code) ? event.code : null;
      if ((type === 'keydown' || type === 'keyup') && !key && !code) return;
      push({ type, field: event.target.id, trusted: event.isTrusted, key, code, composing: event.isComposing ?? null,
        inputType: event.inputType ?? null, selection: [event.target.selectionStart, event.target.selectionEnd],
        value: event.target.value, lineBreaks: (event.target.value.match(/\n/g) ?? []).length,
        data: event.data ?? null, queue: queueSnapshot() });
    }, true);
  }
  const transaction = IDBDatabase.prototype.transaction;
  IDBDatabase.prototype.transaction = function (...args) {
    const tx = Reflect.apply(transaction, this, args);
    if (tx.mode === 'readwrite' && tx.objectStoreNames.contains('notes')) {
      const id = ++transactionId;
      push({ type: 'tx-start', transactionId: id, queue: queueSnapshot() });
      for (const result of ['complete', 'abort']) tx.addEventListener(result, () => {
        push({ type: `tx-${result}`, transactionId: id, queue: queueSnapshot() });
      }, { once: true });
    }
    return tx;
  };
  document.addEventListener('DOMContentLoaded', () => {
    const status = document.getElementById('browserSaveStatusBtn');
    if (!status) return;
    new MutationObserver(() => push({ type: 'status', value: status.dataset.state, queue: queueSnapshot() }))
      .observe(status, { attributes: true, attributeFilter: ['data-state'] });
  });
}

function appSample() {
  const queue = noteSaveFoundation.getState(currentId);
  return { time: Date.now(), id: currentId, body: editor.value, title: titleInput.value,
    composing: isNoteEditorComposing(currentId), timerForSelected: Boolean(saveTimer && scheduledSaveNoteId === currentId),
    queue: queue ? { current: queue.currentRevision, active: queue.activeRevision, pending: queue.pendingRevision,
      dirty: queue.dirty } : null,
    status: browserSaveStatusBtn.dataset.state, mirror: localStorage.getItem(DRAFT_STORAGE_KEY),
    overflow: Boolean(window.__srl28Overflow), events: window.__srl28Trace?.splice(0) ?? [] };
}

function protectSample(app, data, started, stopped) {
  if (app.mirror) {
    const raw = app.mirror;
    const item = JSON.parse(raw);
    app.mirror = { rawSha256: sha(raw), noteId: item.noteId, revision: item.revision,
      titleSha256: typeof item.title === 'string' ? sha(item.title) : null,
      bodySha256: typeof item.body === 'string' ? sha(item.body) : null };
  }
  for (const event of app.events) {
    if (typeof event.value === 'string' && event.type !== 'status') {
      event.valueSha256 = sha(event.value);
      event.valueLength = event.value.length;
      delete event.value;
    }
    if (typeof event.data === 'string') event.dataLength = event.data.length;
    delete event.data;
  }
  app.bodySha256 = sha(app.body);
  app.titleSha256 = sha(app.title);
  delete app.body;
  delete app.title;
  return { started, stopped, app, db: data ? witness(data) : null };
}

async function main() {
  const run = { specification: 'SRL28-IN/1', runId: randomUUID(), started: new Date().toISOString(), mode,
    environment: 'Galleria Windows Codex Local, Microsoft Edge, fresh persistent synthetic profile',
    operatorBoundary: 'Owner closes the dedicated browser window. Runner reopens the same profile and origin.',
    readback: 'Separate same-origin readonly connection; DOM, save foundation, timer, sampled mirror, and DB reads are not simultaneous',
    targetSampleDelayMs: 200, status: 'HOLD' };
  const title = 'SRL28 合成IME';
  const body = '開始基準：';
  const expectedBody = body + '保存確定';
  const allowed = new Map();
  let server;
  let context;
  try {
    const receipt = await fs.readFile(path.join(root, 'memo-protected-release.json'));
    const release = JSON.parse(receipt);
    assert.equal(release.commit, 'bc9bda19fdcb74c0ab17ecf11f1e1f0c43c02e67');
    assert.equal(release.tree, '231f24456cdfcb8d87c6e0f456ec94dcaa196666');
    Object.assign(run, { head: release.commit, tree: release.tree, releaseReceiptSha256: sha(receipt) });
    for (const [name, digest] of Object.entries(release.files)) {
      const bytes = await fs.readFile(path.join(root, 'app', name));
      assert.equal(sha(bytes), digest, `Fixed resource mismatch: ${name}`);
      allowed.set(name, bytes);
    }
    assert.equal(allowed.size, 152);
    run.verifiedAssets = allowed.size;
    const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'srl28-ime-'));
    server = http.createServer((request, response) => {
      const origin = `http://127.0.0.1:${server.address().port}`;
      const pathname = new URL(request.url, origin).pathname;
      if (request.method !== 'GET' || request.headers.host !== origin.slice(7) || !pathname.startsWith(release.scope)) {
        response.writeHead(404).end();
        return;
      }
      const name = pathname.slice(release.scope.length) || 'index.html';
      if (name === '__srl24_readonly__') {
        response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end('<!doctype html><title>SRL24 readonly witness</title>');
      } else if (allowed.has(name)) {
        response.writeHead(200, { 'Content-Type': types[path.extname(name)] || 'application/octet-stream' }).end(allowed.get(name));
      } else response.writeHead(404).end();
    });
    await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
    run.origin = `http://127.0.0.1:${server.address().port}`;
    const url = run.origin + release.scope;

    async function open() {
      context = await chromium.launchPersistentContext(profile, { channel: 'msedge', headless: control,
        viewport: { width: 1150, height: 760 }, timeout: 18000,
        args: ['--no-first-run', '--disable-background-networking', '--disable-background-mode', '--disable-sync',
          '--disable-features=msImplicitSignin,msSingleSignOnOSForPrimaryAccount,msEdgeAccountConsistency', '--window-size=1200,850'] });
      await context.route('**/*', route => new URL(route.request().url()).origin === run.origin ? route.continue() : route.abort());
      if (mode !== 'control-reference') await context.addInitScript(installTrace, release.scope);
      const page = context.pages()[0] ?? await context.newPage();
      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 15000 });
      await page.locator('#appStartupGuard').waitFor({ state: 'hidden', timeout: 18000 });
      return page;
    }

    async function inspect(page, identity, expectedTitle, expectedBody) {
      const reader = await context.newPage();
      try {
        await reader.goto(url + '__srl24_readonly__');
        const deadline = Date.now() + 10500;
        while (Date.now() < deadline) {
          const saved = await reader.evaluate(readNote, identity);
          if (saved?.title === expectedTitle && saved.body === expectedBody) return witness(saved);
          await new Promise(resolve => setTimeout(resolve, 150));
        }
        throw new Error('Expected synthetic note not found in the committed database');
      } finally { await reader.close(); await page.bringToFront(); }
    }

    const first = await open();
    run.browser = (await (await context.newCDPSession(first)).send('Browser.getVersion')).userAgent.match(/Edg\/[\d.]+/)?.[0];
    const completed = [];
    first.on('console', message => {
      if (!message.text().startsWith('Memo saved') || !message.args()[1]) return;
      const at = Date.now();
      message.args()[1].jsonValue().then(value => {
        if (value && completed.length < 2048) completed.push({ at, id: value.id,
          revision: value.revision, request: value.saveRequestId });
      }).catch(() => {});
    });
    const identity = await first.evaluate(() => ({ name: db.name, version: db.version, id: currentId }));
    assert.ok(identity.id);
    if (await first.locator('#editor').evaluate(element => Boolean(element.closest('[inert]')))) await first.keyboard.press('Escape');
    await first.locator('#titleInput').fill(title);
    await first.locator('#editor').fill(body);
    await first.locator('#editor').press('Tab');
    run.before = await inspect(first, identity, title, body);
    const reader = await context.newPage();
    await reader.goto(url + '__srl24_readonly__');
    await first.evaluate(() => { document.title = 'SRL28 合成専用・物理IME観測'; window.__srl28Trace?.splice(0); });
    await first.bringToFront();

    if (control) {
      const expected = `${body}\n${expectedBody.slice(body.length)}`;
      await first.locator('#editor').focus();
      await first.keyboard.press('Control+End');
      const start = performance.now();
      await first.keyboard.press('Enter');
      await first.keyboard.insertText(expectedBody.slice(body.length));
      const deadline = start + 10000;
      let saved;
      while (performance.now() < deadline) {
        saved = await reader.evaluate(readNote, identity);
        if (saved?.body === expected) break;
        await new Promise(resolve => setTimeout(resolve, 50));
      }
      assert.equal(saved?.body, expected);
      const sample = protectSample(await first.evaluate(appSample), saved, Date.now(), Date.now());
      run.control = { latencyMs: Math.round(performance.now() - start), sameExpectedBody: true, sample,
        enterObserved: sample.app.events.some(e => e.type === 'keydown' && e.key === 'Enter'),
        lineBreakObserved: sample.app.events.some(e => e.type === 'input' && e.inputType === 'insertLineBreak'),
        completedNotesTransaction: sample.app.events.some(e => e.type === 'tx-complete') };
      if (mode === 'control-observed') {
        assert.ok(run.control.enterObserved && run.control.lineBreakObserved && run.control.completedNotesTransaction);
      }
      run.status = 'PASS';
      console.log(`CONTROL_PASS ${run.control.latencyMs}ms`);
      return;
    }

    await first.screenshot({ path: path.join(__dirname, `${run.runId}-baseline.png`), timeout: 6000 });

    let closed = false;
    context.once('close', () => { closed = true; });
    const trace = await fs.open(path.join(__dirname, `${run.runId}.jsonl`), 'wx');
    let last;
    let lastStart;
    let maxGapMs = 0;
    try {
      run.ownerWindowReady = new Date().toISOString();
      console.log(`OWNER_READY ${run.runId.slice(0, 8)}`);
      const deadline = performance.now() + 360000;
      while (!closed && performance.now() < deadline) {
        const start = Date.now();
        const tick = performance.now();
        if (lastStart !== undefined) maxGapMs = Math.max(maxGapMs, tick - lastStart);
        lastStart = tick;
        let result;
        try {
          const app = await first.evaluate(appSample);
          if (app.id !== identity.id) throw new Error('Selected synthetic note changed');
          const persisted = await reader.evaluate(readNote, identity);
          result = protectSample(app, persisted, start, Date.now());
        } catch (error) {
          if (closed || first.isClosed()) break;
          throw error;
        }
        await trace.write(JSON.stringify(result) + '\n');
        last = result;
        await new Promise(resolve => setTimeout(resolve, Math.max(0, 200 - (performance.now() - tick))));
      }
    } finally { await trace.close(); }
    run.maxSampleStartGapMs = Math.round(maxGapMs);
    run.productSaveCompletions = completed.filter(event => event.id === identity.id);
    if (!closed && first.isClosed()) await context.close();
    if (!closed) throw new Error('Owner close not observed before timeout');
    context = null;
    run.ownerWindowClosed = new Date().toISOString();
    console.log('OWNER_WINDOW_CLOSED');

    const after = await open();
    const selected = await after.evaluate(() => ({ name: db.name, version: db.version, id: currentId,
      title: titleInput.value, body: editor.value }));
    assert.equal(selected.name, identity.name);
    assert.equal(selected.version, identity.version);
    const afterReader = await context.newPage();
    await afterReader.goto(url + '__srl24_readonly__');
    run.after = witness(await afterReader.evaluate(readNote, identity));
    run.lastObservedBeforeClose = last?.db ?? null;
    run.visible = { sameId: selected.id === identity.id, sameTitle: selected.title === title,
      sameBody: sha(selected.body) === run.after.bodySha256 };
    run.expectedCommitPresent = run.after.bodySha256 === sha(expectedBody);
    run.sameReadback = JSON.stringify(run.after) === JSON.stringify(run.lastObservedBeforeClose);
    run.reopened = new Date().toISOString();
    await after.screenshot({ path: path.join(__dirname, `${run.runId}-reopened.png`), timeout: 6000 });
    run.status = 'OBSERVED_NOT_JUDGED';
    await afterReader.close();
    console.log(`IN_READBACK ${run.sameReadback ? 'MATCH' : 'MISMATCH'}`);
  } catch (error) {
    run.error = error.message.split('\n')[0];
    if (run.ownerWindowClosed) run.status = 'FAIL';
    process.exitCode = 1;
    console.log(`RESTART_${run.status} ${run.error}`);
  } finally {
    if (context) await context.close().catch(() => {});
    if (server?.listening) await new Promise(resolve => server.close(resolve));
    run.finished = new Date().toISOString();
    await fs.writeFile(path.join(__dirname, `${run.runId}.json`), JSON.stringify(run, null, 2) + '\n', { flag: 'wx' });
    console.log(`RECEIPT ${run.runId}.json`);
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
