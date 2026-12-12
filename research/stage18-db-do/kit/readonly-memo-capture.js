/* Explicitly call captureMemoReadOnly only inside an approved existing Memo-Nexus page. */
(() => {
  "use strict";
  const dbName = "memo-nexus";
  const stores = ["notes", "collections", "tags", "attachments", "note-tombstones", "note-conflicts"];
  const mirrorKey = "memo-nexus-current-draft";
  const sensitive = /api.?key|password|secret|token|authorization|cookie|credential|(?:file|directory).?handle|__proto__|^constructor$|^prototype$/i;
  const hardLimit = 64 * 1024 * 1024;
  const encoder = new TextEncoder();

  const req = request => new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(new Error("HOLD: IndexedDB read failed."));
  });
  async function sha(bytes) {
    return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
      byte => byte.toString(16).padStart(2, "0")).join("");
  }
  function editorDraft() {
    const body = document.querySelector("#editor");
    const title = document.querySelector("#titleInput");
    if (!(body instanceof HTMLTextAreaElement) || !(title instanceof HTMLInputElement))
      throw new Error("HOLD: open editor did not match.");
    return { title: title.value, body: body.value };
  }
  function authorizeLocation({ testOrigin }) {
    if (testOrigin !== undefined) {
      if (!/^http:\/\/127\.0\.0\.1:[1-9][0-9]{0,4}$/.test(testOrigin) || location.origin !== testOrigin ||
          location.pathname !== "/srl18-readonly-fixture")
        throw new Error("HOLD: synthetic origin mismatch.");
    } else if (location.origin !== "https://tetsujisugimori-coder.github.io" || location.pathname !== "/memo/") {
      throw new Error("HOLD: Memo-Nexus origin or path mismatch.");
    }
  }

  globalThis.captureMemoReadOnly = async ({ approvalId, mirror = false, editor = false, testOrigin } = {}) => {
    // Local input is a reference to the separately recorded owner approval.
    if (typeof approvalId !== "string" || !/^[a-z\d-]{8,100}$/i.test(approvalId))
      throw new Error("HOLD: owner approval reference required.");
    authorizeLocation({ testOrigin });
    if (typeof indexedDB.databases !== "function") throw new Error("HOLD: cannot identify the existing database.");
    const source = (await indexedDB.databases()).find(item => item.name === dbName);
    if (!Number.isSafeInteger(source?.version)) throw new Error("HOLD: known database is missing.");
    const captureStartedAt = new Date().toISOString();
    const initialMirror = mirror ? localStorage.getItem(mirrorKey) : null;
    const initialDraft = editor ? editorDraft() : null;
    const pending = indexedDB.open(dbName, source.version);
    pending.onupgradeneeded = () => pending.transaction.abort();
    const db = await req(pending);
    let present, records;
    try {
      present = stores.filter(name => db.objectStoreNames.contains(name));
      if (!present.includes("notes")) throw new Error("HOLD: notes store is absent.");
      const transaction = db.transaction(present, "readonly");
      const done = new Promise((resolve, reject) => {
        transaction.oncomplete = resolve;
        transaction.onabort = () => reject(new Error("HOLD: readonly transaction aborted."));
      });
      const observed = present.map(name => {
        const table = transaction.objectStore(name);
        return Promise.all([req(table.getAllKeys()), req(table.getAll())]);
      });
      [records] = await Promise.all([Promise.all(observed), done]);
    } finally { db.close(); }
    const snapshotReadFinishedAt = new Date().toISOString();
    const mirrorStable = !mirror || localStorage.getItem(mirrorKey) === initialMirror;
    const draftStable = !editor || JSON.stringify(editorDraft()) === JSON.stringify(initialDraft);
    let payloadBytes = 0;
    function account(n) {
      payloadBytes += n;
      if (payloadBytes > hardLimit) throw new Error("HOLD: archive limit reached.");
    }
    async function encode(value, depth = 0) {
      if (depth > 70) throw new Error("HOLD: unsupported data depth.");
      if (value instanceof Blob || value instanceof ArrayBuffer || ArrayBuffer.isView(value)) {
        const isBlob = value instanceof Blob;
        const bytes = new Uint8Array(isBlob ? await value.arrayBuffer() :
          value instanceof ArrayBuffer ? value : value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength));
        account(Math.ceil(bytes.length / 3) * 4);
        const chunks = [];
        for (let pos = 0; pos < bytes.length; pos += 16383)
          chunks.push(btoa(String.fromCharCode(...bytes.subarray(pos, pos + 16383))));
        return { encoded: "base64", type: isBlob ? value.type : value.constructor.name,
          fileName: typeof File !== "undefined" && value instanceof File ? value.name : null,
          lastModified: typeof File !== "undefined" && value instanceof File ? value.lastModified : null,
          size: bytes.length, sha256: await sha(bytes), data: chunks.join("") };
      }
      if (value instanceof Date) return { encoded: "date", value: value.toISOString() };
      if (typeof value === "string") { account(encoder.encode(value).byteLength); return value; }
      if (typeof value === "number" && Number.isFinite(value) || value === null || typeof value === "boolean") return value;
      if (Array.isArray(value)) return Promise.all(value.map(item => encode(item, depth + 1)));
      if (value && Object.getPrototypeOf(value) === Object.prototype) {
        const entries = Object.entries(value);
        if (entries.some(([name]) => sensitive.test(name))) throw new Error("HOLD: unapproved sensitive field.");
        return Object.fromEntries(await Promise.all(entries.map(async ([key, item]) => [key, await encode(item, depth + 1)])));
      }
      throw new Error("HOLD: unsupported stored value.");
    }
    const result = {};
    for (const [i, name] of present.entries()) {
      const [keys, values] = records[i];
      if (keys.length !== values.length) throw new Error("HOLD: readonly store correspondence changed.");
      result[name] = await encode(values.map((value, j) => ({ key: keys[j], value })));
    }
    const archive = { format: "srl18-owner-readonly-capture", version: 1, approvalId,
      source: { origin: location.origin, database: dbName, schema: source.version },
      captureStartedAt, snapshotReadFinishedAt, encodedAt: new Date().toISOString(), coverage: "partial",
      includedStores: present, missingStores: stores.filter(name => !present.includes(name)),
      mirrorStable, draftStable, mirror: mirror ? await encode(initialMirror) : null,
      draft: editor ? await encode(initialDraft) : null, records: result };
    const bytes = encoder.encode(JSON.stringify(archive));
    if (bytes.byteLength > hardLimit) throw new Error("HOLD: encoded archive limit reached.");
    return { archive: new Blob([bytes], { type: "application/json" }),
      receipt: { coverage: archive.coverage, counts: Object.fromEntries(present.map(name => [name, result[name].length])),
        omitted: ["settings", "external-folders", "independent-latestness"],
        mirrorStable, draftStable, bytes: bytes.byteLength, sha256: await sha(bytes) } };
  };
})();
