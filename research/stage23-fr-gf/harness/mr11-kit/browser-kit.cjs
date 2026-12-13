"use strict";

const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");
const { once } = require("node:events");
const fs = require("node:fs/promises");
const http = require("node:http");
const path = require("node:path");

const HOST = "127.0.0.1";
const OBSERVER = "/__mr11_observer__";
const TRIAL = "/__memo_daily_trial__/";
const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "application/javascript",
  ".mjs": "application/javascript", ".css": "text/css; charset=utf-8",
  ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png",
  ".gif": "image/gif", ".woff2": "font/woff2", ".ico": "image/x-icon",
};

const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");

async function startServer(roots, initial, requestLog, { port = 0 } = {}) {
  let active = initial;
  let online = true;
  const server = http.createServer(async (req, res) => {
    if (!online) return req.socket.destroy();
    if (req.headers.host !== HOST + ":" + server.address().port) return res.writeHead(403).end();
    if (req.method !== "GET") return res.writeHead(405).end();
    try {
      const url = new URL(req.url, "http://" + HOST);
      if (url.pathname === OBSERVER) {
        return res.writeHead(200, { "Content-Type": MIME[".html"], "Cache-Control": "no-store" })
          .end("<!doctype html><meta charset=utf-8><title>Independent synthetic storage reader</title>");
      }
      const release = active;
      const root = roots[release];
      const relative = decodeURIComponent(url.pathname)
        .replace(/^\/+(?:__memo_daily_trial__\/)?/, "") || "index.html";
      if (relative.split(/[\\/]/).some((part) => part.startsWith("."))) return res.writeHead(403).end();
      const file = path.resolve(root, relative);
      if (!file.startsWith(root + path.sep)) return res.writeHead(403).end();
      const bytes = await fs.readFile(file);
      if (["index.html", "app.js", "offline-worker.js", "offline-shell-manifest.js"].includes(relative)) {
        requestLog.push({ release, pathname: url.pathname, sha256: sha(bytes) });
      }
      res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream",
        "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" }).end(bytes);
    } catch { res.writeHead(404).end(); }
  });
  server.on("connection", (socket) => socket.on("error", () => {}));
  await once(server.listen(port, HOST), "listening");
  return { origin: "http://" + HOST + ":" + server.address().port,
    deploy(version) { assert.ok(roots[version]); active = version; },
    available(value) { online = value; },
    async close() { server.closeAllConnections(); await new Promise((resolve) => server.close(resolve)); } };
}

async function startDenyProxy(rejections, allowed = new Set()) {
  const proxy = http.createServer((request, response) => {
    let target;
    try { target = new URL(request.url); } catch { /* relative proxy requests are rejected */ }
    if (target?.hostname === HOST && allowed.has(target.origin) && request.method === "GET") {
      const headers = { ...request.headers, host: target.host };
      delete headers["proxy-authorization"];
      delete headers["proxy-connection"];
      const upstream = http.request({ hostname: HOST, port: Number(target.port),
        path: target.pathname + target.search, headers }, (incoming) => {
        response.writeHead(incoming.statusCode, incoming.headers);
        incoming.pipe(response);
      });
      upstream.on("error", () => response.destroy());
      response.on("close", () => upstream.destroy());
      upstream.end();
      return;
    }
    rejections.push({ method: request.method, target: request.url });
    response.writeHead(403).end();
  });
  proxy.on("connect", (request, socket) => {
    rejections.push({ method: request.method, target: request.url });
    socket.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
  });
  proxy.on("connection", (socket) => socket.on("error", () => {}));
  await once(proxy.listen(0, HOST), "listening");
  return {
    url: "http://" + HOST + ":" + proxy.address().port,
    async close() { proxy.closeAllConnections(); await new Promise((resolve) => proxy.close(resolve)); },
  };
}

async function observer(context, origin) {
  const page = await context.newPage();
  await page.goto(origin + OBSERVER);
  return page;
}

// This page has no product scripts. Detection precedes open, and a raced
// creation is aborted rather than being allowed to initialize a database.
async function inspect(page, name) {
  const raw = await page.evaluate(async (name) => {
    const catalog = await indexedDB.databases();
    if (!catalog.some((entry) => entry.name === name)) return { catalog, exists: false };
    const handle = await new Promise((resolve, reject) => {
      const req = indexedDB.open(name);
      req.onupgradeneeded = () => req.transaction.abort();
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
      req.onblocked = () => reject(new Error("Independent reader was blocked"));
    });
    async function encode(value) {
      if (value instanceof Blob || ArrayBuffer.isView(value) || value instanceof ArrayBuffer) {
        const blob = value instanceof Blob;
        const bytes = blob ? await value.arrayBuffer() : value instanceof ArrayBuffer
          ? value : value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength);
        const hash = await crypto.subtle.digest("SHA-256", bytes);
        return { type: blob ? value.type : value.constructor.name, size: bytes.byteLength,
          sha256: Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("") };
      }
      if (Array.isArray(value)) return Promise.all(value.map(encode));
      if (value instanceof Date) return { date: value.toISOString() };
      if (value && typeof value === "object") return Object.fromEntries(await Promise.all(
        Object.keys(value).sort().map(async (key) => [key, await encode(value[key])]),
      ));
      return value;
    }
    try {
      const names = [...handle.objectStoreNames].sort();
      const rows = await new Promise((resolve, reject) => {
        const tx = handle.transaction(names, "readonly");
        const stores = names.map((store) => [store, tx.objectStore(store).getAll()]);
        tx.oncomplete = () => resolve(stores.map(([store, req]) => [store, req.result]));
        tx.onabort = () => reject(tx.error);
      });
      return { catalog, exists: true, name, version: handle.version,
        stores: Object.fromEntries(await Promise.all(rows.map(async ([store, entries]) => [store, await encode(entries)]))) };
    } finally { handle.close(); }
  }, name);
  if (raw.exists) raw.storesSha256 = sha(JSON.stringify(raw.stores));
  return raw;
}

function manuscript(snapshot, id) {
  if (!snapshot.exists) return null;
  const note = snapshot.stores.notes?.find((item) => item.id === id);
  const attachments = snapshot.stores.attachments?.filter((item) => item.memoId === id);
  const tombstones = snapshot.stores["note-tombstones"] ?? [];
  const fields = { note, attachments, tombstones };
  return { ...fields, sha256: sha(JSON.stringify(fields)) };
}

async function ready(page, url) {
  const response = await page.goto(url, { waitUntil: "commit" });
  try {
    assert.equal(response?.status(), 200);
    await page.locator("#appStartupGuard").waitFor({ state: "attached", timeout: 18000 });
    await page.locator("#appStartupGuard").waitFor({ state: "hidden", timeout: 18000 });
    await page.locator("#editor").waitFor({ state: "visible", timeout: 18000 });
  } catch (error) {
    const diagnostic = await page.evaluate(() => ({
      readyState: document.readyState, status: document.querySelector("#appStartupMessage")?.textContent,
      db: typeof db === "undefined" ? "script-pending" : db?.name ?? "closed",
    })).catch(() => null);
    throw new Error("Product startup: " + JSON.stringify(diagnostic) + "\n" + error.stack);
  }
  const info = await page.evaluate(() => ({ name: db.name, version: db.version, id: currentId,
    meta: localStorage.getItem(window.MemoNexusDailyTrial?.pointerKey) }));
  assert.ok(info.id, "Ready product has a selected note");
  return info;
}

async function eventually(read, predicate, ms = 9500) {
  const until = Date.now() + ms;
  let value;
  do {
    value = await read();
    if (predicate(value)) return value;
    await new Promise((resolve) => setTimeout(resolve, 75));
  } while (Date.now() < until);
  assert.ok(false, "Timed out waiting for durable product result: " + JSON.stringify(value));
}

async function edit(page, reader, dbName, id, body, title) {
  if (title !== undefined) await page.locator("#titleInput").fill(title);
  await page.locator("#editor").fill(body);
  return eventually(async () => manuscript(await inspect(reader, dbName), id),
    (value) => value?.note?.body === body && (title === undefined || value.note.title === title));
}

async function choose(page, id) {
  if (await page.evaluate(() => currentId) === id) return;
  // Existing product selection, also used by the fixed product's AW test.
  await page.evaluate((id) => openNote(id), id);
  await page.waitForFunction((id) => currentId === id, id);
}

const gif = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7", "base64");

async function attachGif(page, reader, info) {
  await page.locator("#attachmentInput").setInputFiles({ name: "sr15.gif", mimeType: "image/gif", buffer: gif });
  return eventually(async () => manuscript(await inspect(reader, info.name), info.id),
    (value) => value?.attachments?.some((asset) => asset.blob?.sha256 === sha(gif)));
}

module.exports = { HOST, TRIAL, OBSERVER, sha, gif, startServer, startDenyProxy, observer,
  inspect, manuscript, ready, eventually, edit, choose, attachGif };
