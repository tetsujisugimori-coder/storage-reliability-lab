const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

function database() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('srl31-synthetic-writes', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('notes');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function witness() {
  const db = await database();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('notes', 'readonly');
      const record = tx.objectStore('notes').get('synthetic-id');
      tx.oncomplete = () => resolve(record.result ?? null);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

function syntheticWorker() {
  self.addEventListener('install', () => self.skipWaiting());
  self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
  self.addEventListener('message', event => {
    event.waitUntil((async () => {
      const db = await database();
      try {
        await new Promise((resolve, reject) => {
          const tx = db.transaction('notes', 'readwrite');
          tx.objectStore('notes').put(event.data, 'synthetic-id');
          tx.oncomplete = resolve;
          tx.onabort = () => reject(tx.error);
        });
        event.ports[0].postMessage('committed');
      } finally { db.close(); }
    })());
  });
}

async function workerWrite(value) {
  const worker = await navigator.serviceWorker.ready;
  return new Promise((resolve, reject) => {
    const channel = new MessageChannel();
    const timeout = setTimeout(() => reject(new Error('worker acknowledgement missing')), 6000);
    channel.port1.onmessage = (event) => {
      clearTimeout(timeout);
      resolve(event.data);
    };
    worker.active.postMessage(value, [channel.port2]);
  });
}

async function main() {
  const [playwrightModule, area] = process.argv.slice(2);
  const { chromium } = require(path.resolve(playwrightModule));
  const root = await fs.mkdtemp(path.join(path.resolve(area), 'srl31-fence-'));
  const result = { run: randomUUID(), started: new Date().toISOString(), passed: [],
    target: 'Synthetic Windows Edge origins/profiles and dedicated filesystem sentinel paths only' };
  const servers = [];
  const contexts = new Set();
  const openServer = async worker => {
    const server = http.createServer((req, res) => {
      if (req.url === '/') return res.writeHead(200, { 'Content-Type': 'text/html' }).end('<!doctype html><title>SRL31 fence</title>');
      if (worker && req.url === '/sw.js') return res.writeHead(200, { 'Content-Type': 'text/javascript' })
        .end(`const database = ${database.toString()};(${syntheticWorker.toString()})();`);
      res.writeHead(404).end();
    });
    await new Promise((ok, fail) => server.once('error', fail).listen(0, '127.0.0.1', ok));
    servers.push(server);
    return 'http://127.0.0.1:' + server.address().port;
  };
  try {
    const oldOrigin = await openServer(true);
    const newOrigin = await openServer(false);
    const launch = async name => {
      const context = await chromium.launchPersistentContext(path.join(root, name), { channel: 'msedge', headless: true,
        args: ['--no-first-run', '--disable-background-networking', '--disable-sync'] });
      contexts.add(context);
      await context.route('**/*', request => [newOrigin, oldOrigin].includes(new URL(request.request().url()).origin)
        ? request.continue() : request.abort());
      return context;
    };
    const navigate = async (context, url) => {
      const page = await context.newPage();
      await page.goto(url);
      await page.addScriptTag({ content: `const database = ${database.toString()};` });
      return page;
    };
    let old = await launch('old-profile');
    let oldPage = await navigate(old, oldOrigin);
    result.browser = await oldPage.evaluate(() => navigator.userAgent.match(/Edg\/[\d.]+/)?.[0]);
    await oldPage.evaluate(async () => { await navigator.serviceWorker.register('/sw.js'); });
    assert.equal(await oldPage.evaluate(workerWrite, 'first old write'), 'committed');
    const oldTab = await navigate(old, oldOrigin);
    assert.equal(await oldTab.evaluate(witness), 'first old write');
    result.passed.push('same origin and same profile share old storage');
    const separatedOrigin = await navigate(old, newOrigin);
    assert.equal(await separatedOrigin.evaluate(witness), null);
    result.passed.push('different origin isolates storage in the shared profile');
    const fresh = await launch('new-profile');
    const separatedProfile = await navigate(fresh, oldOrigin);
    assert.equal(await separatedProfile.evaluate(witness), null);
    result.passed.push('different profile isolates storage at the same origin');
    const newPage = await navigate(fresh, newOrigin);
    await old.close();
    contexts.delete(old);
    old = await launch('old-profile');
    oldPage = await navigate(old, oldOrigin);
    assert.equal(await oldPage.evaluate(workerWrite, 'late old write after restart'), 'committed');
    assert.equal(await oldPage.evaluate(witness), 'late old write after restart');
    assert.equal(await newPage.evaluate(witness), null);
    assert.equal(await separatedProfile.evaluate(witness), null);
    result.passed.push('old worker writes after restart but cannot reach new origin and profile');
    const shared = path.join(root, 'shared-synthetic-sentinel');
    const separate = path.join(root, 'new-synthetic-sentinel');
    await fs.writeFile(shared, 'new first', {flag: 'wx'});
    await fs.writeFile(separate, 'new protected by routing', {flag: 'wx'});
    await fs.writeFile(shared, 'old overwrite under same OS identity');
    assert.match(await fs.readFile(shared, 'utf8'), /old overwrite/);
    assert.equal(await fs.readFile(separate, 'utf8'), 'new protected by routing');
    result.passed.push('negative control: same OS identity can overwrite a shared external path');
    result.passed.push('the tested old route kept a separately named external sentinel unchanged');
  } finally {
    await Promise.allSettled([...contexts].map(context => context.close()));
    await Promise.all(servers.map(server => new Promise(resolve => server.close(resolve))));
  }
  result.finished = new Date().toISOString();
  result.count = result.passed.length;
  console.log(JSON.stringify(result, null, 2));
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
