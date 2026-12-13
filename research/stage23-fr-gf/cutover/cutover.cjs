"use strict";

const { createHash, generateKeyPairSync, randomUUID, sign, verify } = require("node:crypto");
const { mkdtempSync } = require("node:fs");
const { tmpdir } = require("node:os");
const { join } = require("node:path");
const { DatabaseSync } = require("node:sqlite");

const SPEC = "SRL23-FX-FY-SQLITE/1";
const WINDOW_MS = 120000;
const SOURCE = "original";
const fail = code => { throw Object.assign(new Error(code), { code }); };
const fingerprint = bytes => createHash("sha256").update(bytes).digest("hex");
const canonical = value => JSON.stringify(value, (_key, current) =>
  current && typeof current === "object" && !Array.isArray(current)
    ? Object.fromEntries(Object.keys(current).sort().map(key => [key, current[key]]))
    : current);
const digest = value => fingerprint(canonical(value));
const bankKey = id => "bank:" + id;

function syntheticAttachment(id, noteId, text) {
  const bytes = Buffer.from(text);
  return { id, noteId, bytes: bytes.toString("base64"), sha256: fingerprint(bytes) };
}

function fixture() {
  return {
    notes: [{ id: "note-1", title: "Synthetic title", body: "Synthetic draft one", revision: 7,
      collectionId: "child", tags: ["test"] }],
    attachments: [syntheticAttachment("asset-1", "note-1", "fixture-asset-one")],
    collections: [{ id: "parent", parent: null }, { id: "child", parent: "parent" }],
    tags: [{ id: "test" }],
    tombstones: [{ id: "deleted-note", revision: 5 }],
    conflicts: [{ noteId: "note-1", revision: 6, body: "Synthetic alternate" }],
    settings: { theme: "dark" },
  };
}

function index(rows) {
  const keys = new Set(rows.map(row => row.id));
  if (keys.size !== rows.length || [...keys].some(key => typeof key !== "string")) fail("INVALID_INVENTORY");
  return keys;
}

function complete(state) {
  for (const key of ["notes", "attachments", "collections", "tags", "tombstones", "conflicts"]) {
    if (!Array.isArray(state?.[key])) fail("PARTIAL_CANDIDATE");
  }
  if (!["light", "dark"].includes(state.settings?.theme)) fail("PARTIAL_CANDIDATE");
  const notes = index(state.notes);
  const tombstones = index(state.tombstones);
  const collections = index(state.collections);
  const tags = index(state.tags);
  index(state.attachments);
  for (const note of state.notes) {
    if (typeof note.title !== "string" || typeof note.body !== "string" ||
        !Number.isSafeInteger(note.revision) || tombstones.has(note.id) ||
        !collections.has(note.collectionId) || !Array.isArray(note.tags) ||
        !note.tags.every(tag => tags.has(tag))) fail("INVALID_INVENTORY");
  }
  for (const attachment of state.attachments) {
    if (!notes.has(attachment.noteId) || typeof attachment.bytes !== "string") fail("INVALID_ATTACHMENT");
    const bytes = Buffer.from(attachment.bytes, "base64");
    if (bytes.toString("base64") !== attachment.bytes || fingerprint(bytes) !== attachment.sha256)
      fail("INVALID_ATTACHMENT");
  }
  return digest(state);
}

function read(db, key) {
  const entry = db.prepare("SELECT body FROM records WHERE key = ?").get(key);
  return entry ? JSON.parse(entry.body) : null;
}

function insert(db, key, body) {
  db.prepare("INSERT INTO records VALUES (?, ?)").run(key, canonical(body));
}

function set(db, key, body) {
  if (db.prepare("UPDATE records SET body = ? WHERE key = ?").run(canonical(body), key).changes !== 1)
    fail("MISSING_RECORD");
}

function transact(db, operation) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = operation();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function identity(bank) {
  if (!bank || bank.digest !== complete(bank.state)) fail("BANK_READBACK_MISMATCH");
  return { bank: bank.id, generation: bank.generation, snapshotSha256: bank.digest };
}

function createLab({ now = Date.now } = {}) {
  // No caller-supplied file, import, or app connector. Reopen is scoped to this creation.
  const path = join(mkdtempSync(join(tmpdir(), "srl23-cutover-")), "synthetic.sqlite");
  const runId = randomUUID();
  const authority = generateKeyPairSync("ed25519");
  const publicKeyId = fingerprint(authority.publicKey.export({ type: "spki", format: "der" }));
  let db;
  function connect(readOnly = false) {
    const handle = new DatabaseSync(path, { readOnly });
    if (!readOnly) handle.exec("PRAGMA synchronous=FULL");
    return handle;
  }
  function observe(operation) {
    const observer = connect(true);
    try {
      observer.exec("BEGIN");
      const result = operation(observer);
      observer.exec("COMMIT");
      return result;
    }
    finally { observer.close(); }
  }
  db = connect();
  db.exec("CREATE TABLE records (key TEXT PRIMARY KEY, body TEXT NOT NULL)");
  transact(db, () => {
    const state = fixture();
    insert(db, bankKey(SOURCE), { id: SOURCE, generation: 1, digest: complete(state), state });
    insert(db, "control", { active: SOURCE, epoch: 0, fence: null, pendingTicket: null });
  });

  function freeze(accepted) {
    return transact(db, () => {
      const control = read(db, "control");
      if (accepted !== true || control.active !== SOURCE) fail("SOURCE_STOP_REFUSED");
      if (control.fence && now() < control.fence.expiresAt) fail("SOURCE_ALREADY_FROZEN");
      const fence = { id: randomUUID(), expiresAt: now() + WINDOW_MS };
      set(db, "control", { ...control, fence });
      return fence;
    });
  }

  function stage(kind, { transform = state => state, abort = false } = {}) {
    if (!["cutover", "return"].includes(kind)) fail("INVALID_TRANSITION");
    // The witness is a separate SQLite connection on the same fixture file.
    const observed = observe(reader => identity(read(reader, bankKey(read(reader, "control").active))));
    return transact(db, () => {
      const control = read(db, "control");
      const current = read(db, bankKey(control.active));
      const prior = identity(current);
      if (digest(prior) !== digest(observed)) fail("SOURCE_CHANGED_DURING_STAGING");
      if ((kind === "cutover") !== (control.active === SOURCE)) fail("INVALID_TRANSITION");
      const fence = kind === "cutover" ? control.fence : null;
      if (kind === "cutover" && (!fence || now() >= fence.expiresAt)) fail("SOURCE_STOP_REQUIRED");
      const state = transform(structuredClone(current.state));
      const target = randomUUID();
      const snapshotSha256 = complete(state);
      if (snapshotSha256 !== prior.snapshotSha256) fail("CANDIDATE_MISMATCH");
      const bank = { id: target, generation: current.generation, digest: snapshotSha256, state };
      const binding = { spec: SPEC, runId, ticket: randomUUID(), kind, authority: publicKeyId,
        prior, destination: identity(bank), epoch: control.epoch, fence: fence?.id ?? null,
        expiresAt: Math.min(fence?.expiresAt ?? Infinity, now() + WINDOW_MS) };
      insert(db, bankKey(target), bank);
      insert(db, "plan:" + binding.ticket, binding);
      set(db, "control", { ...control, pendingTicket: binding.ticket });
      if (abort) fail("STAGING_ABORTED");
      return binding;
    });
  }

  function approve(binding, accepted) {
    if (accepted !== true) fail("APPROVAL_REQUIRED");
    return { binding, signature: sign(null, Buffer.from(canonical(binding)), authority.privateKey).toString("base64") };
  }

  function observeCompetingWrite() {
    const other = connect();
    try {
      other.exec("BEGIN IMMEDIATE");
      other.exec("ROLLBACK");
      fail("COMPETING_WRITER_NOT_BLOCKED");
    } catch (error) {
      if (error.errcode !== 5) throw error;
      return "SQLITE_BUSY";
    } finally {
      other.close();
    }
  }

  function activate(approval, { fault } = {}) {
    const receipt = transact(db, () => {
      const binding = approval?.binding;
      if (!binding || typeof approval.signature !== "string" || binding.runId !== runId ||
          binding.authority !== publicKeyId || !verify(null, Buffer.from(canonical(binding)),
            authority.publicKey, Buffer.from(approval.signature, "base64"))) fail("INVALID_APPROVAL");
      const control = read(db, "control");
      const plan = read(db, "plan:" + binding.ticket);
      if (!plan || digest(plan) !== digest(binding)) fail("APPROVAL_WRONG_PLAN");
      if (read(db, "receipt:" + binding.ticket)) fail("APPROVAL_REPLAY");
      if (control.pendingTicket !== binding.ticket) fail("APPROVAL_SUPERSEDED");
      if (now() >= binding.expiresAt || (binding.kind === "cutover" && control.fence?.id !== binding.fence))
        fail("APPROVAL_EXPIRED_OR_STOP_CHANGED");
      if (control.epoch !== binding.epoch || control.active !== binding.prior.bank ||
          digest(identity(read(db, bankKey(control.active)))) !== digest(binding.prior)) fail("SOURCE_CHANGED_AFTER_APPROVAL");
      const target = identity(read(db, bankKey(binding.destination.bank)));
      if (digest(target) !== digest(binding.destination)) fail("CANDIDATE_CHANGED_AFTER_APPROVAL");
      const receipt = { ticket: binding.ticket, kind: binding.kind, prior: binding.prior, destination: target,
        epoch: control.epoch + 1, approvalSha256: digest(approval), committedAt: now() };
      if (fault === "competing-connection") receipt.competingWriter = observeCompetingWrite();
      set(db, "control", { ...control, active: target.bank, epoch: receipt.epoch, pendingTicket: null });
      insert(db, "receipt:" + binding.ticket, receipt);
      if (fault === "before-commit") fail("COMMIT_ABORTED");
      return receipt;
    });
    if (fault === "lost-response") fail("SAVE_UNKNOWN");
    return receipt;
  }

  function write(id, generation, change, { fault = null } = {}) {
    return transact(db, () => {
      const control = read(db, "control");
      const bank = read(db, bankKey(id));
      identity(bank);
      const sameGeneration = fault === "synthetic-same-generation";
      const nonparticipant = id === SOURCE && (fault === "synthetic-nonparticipant" || sameGeneration);
      if (!nonparticipant && (id !== control.active || (id === SOURCE && control.fence && now() < control.fence.expiresAt)))
        fail("BANK_WRITE_REFUSED");
      if (bank.generation !== generation) fail("STALE_EDITOR");
      const state = change(structuredClone(bank.state));
      const next = { ...bank, generation: bank.generation + (sameGeneration ? 0 : 1), state, digest: complete(state) };
      set(db, bankKey(id), next);
      return identity(next);
    });
  }

  function corruptStagedBank(ticket, change) {
    return transact(db, () => {
      const target = read(db, "plan:" + ticket)?.destination.bank;
      if (!target || target === read(db, "control").active || read(db, "receipt:" + ticket)) fail("NOT_STAGED");
      const bank = read(db, bankKey(target));
      const state = change(structuredClone(bank.state));
      set(db, bankKey(target), { ...bank, state, digest: complete(state) });
    });
  }

  function summary() {
    return observe(reader => {
      const control = read(reader, "control");
      return { epoch: control.epoch, pendingTicket: control.pendingTicket,
        active: identity(read(reader, bankKey(control.active))),
        original: identity(read(reader, bankKey(SOURCE))), frozen: Boolean(control.fence && now() < control.fence.expiresAt),
        bankCount: reader.prepare("SELECT count(*) AS count FROM records WHERE key LIKE 'bank:%'").get().count };
    });
  }

  function exportBank(reader, id) {
    const bank = read(reader, bankKey(id));
    return { identity: identity(bank), bytes: Buffer.from(canonical(bank.state)) };
  }

  return Object.freeze({ runId, freeze, stage, approve, activate, write, summary, corruptStagedBank,
    exportActive: () => observe(reader => exportBank(reader, read(reader, "control").active)),
    exportRetainedOriginal: () => observe(reader => exportBank(reader, SOURCE)),
    environment: { specification: SPEC, node: process.version, sqlite: db.prepare("SELECT sqlite_version() AS version").get().version,
      operatingSystem: process.platform, synchronous: db.prepare("PRAGMA synchronous").get().synchronous, publicKeyId },
    receipt: ticket => observe(reader => read(reader, "receipt:" + ticket)),
    reopen() { db.close(); db = connect(); },
    close() { db.close(); },
  });
}

module.exports = { createLab, syntheticAttachment, fingerprint, SPEC, SOURCE };
