import { createHash, sign, verify } from "node:crypto";
import { closeSync, existsSync, openSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

export const GENESIS = "0".repeat(64);
const POLICY = "srl19-external-tip-v1";
const hashPattern = /^[a-f0-9]{64}$/u;
const idPattern = /^[a-zA-Z0-9_.-]{1,100}$/u;

export class LedgerHold extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function canonical(value) {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value !== null && typeof value === "object") {
    return "{" + Object.keys(value).sort().map(key =>
      JSON.stringify(key) + ":" + canonical(value[key])
    ).join(",") + "}";
  }
  if (value === null || typeof value === "string" || typeof value === "boolean" || Number.isSafeInteger(value)) {
    return JSON.stringify(value);
  }
  throw new TypeError("Unsupported canonical value");
}

function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

const canonicalDigest = value => sha256(canonical(value));
const byId = (a, b) => (a.id > b.id) - (a.id < b.id);

export function collectionFingerprint({ notes, attachments, metadata }) {
  const orderedNotes = [...notes].sort(byId);
  const normalizedAttachments = attachments.map(({ id, noteId, name, bytes }) => {
    if (!(bytes instanceof Uint8Array)) throw new TypeError("Attachment requires raw bytes");
    return { id, noteId, name, length: bytes.byteLength, sha256: sha256(bytes) };
  }).sort(byId);
  const noteIds = new Set(orderedNotes.map(note => note.id));
  const attachmentIds = new Set(normalizedAttachments.map(attachment => attachment.id));
  if (noteIds.size !== orderedNotes.length || attachmentIds.size !== normalizedAttachments.length ||
      orderedNotes.some(note => !idPattern.test(note.id)) ||
      normalizedAttachments.some(attachment => !idPattern.test(attachment.id) || !noteIds.has(attachment.noteId))) {
    throw new TypeError("Invalid or duplicate record identity, or missing attachment owner");
  }
  return canonicalDigest({ format: "srl19-synthetic-collection-v1", notes: orderedNotes, attachments: normalizedAttachments, metadata });
}

function validateObservation(observation) {
  const idFields = ["sourceId", "destinationId", "approvalId", "stopToken"];
  const generationFields = ["sourceGeneration", "destinationGeneration", "approvalExpiresAt", "stopExpiresAt"];
  const hashFields = ["sourceFingerprint", "destinationFingerprint", "rightsFingerprint"];
  if (!observation ||
      idFields.some(field => typeof observation[field] !== "string" || !idPattern.test(observation[field])) ||
      generationFields.some(field => !Number.isSafeInteger(observation[field]) || observation[field] < 0) ||
      hashFields.some(field => typeof observation[field] !== "string" || !hashPattern.test(observation[field])) ||
      typeof observation.stopped !== "boolean" || typeof observation.writeGranted !== "boolean" ||
      Object.keys(observation).length !== idFields.length + generationFields.length + hashFields.length + 2) {
    throw new TypeError("Invalid synthetic observation");
  }
}

function requirePermission(observation, now) {
  if (!observation.stopped || !observation.writeGranted ||
      now >= Math.min(observation.approvalExpiresAt, observation.stopExpiresAt)) {
    throw new LedgerHold("HOLD", "Approval, stop lease, or write permission is unavailable");
  }
}

function receiptBytes(receipt) {
  return Buffer.from(canonical(receipt.payload));
}

function receiptChain(receipts, { issuer, publicKey }) {
  let tip = GENESIS;
  let generation = 0;
  const operations = new Set();
  for (const receipt of receipts) {
    generation += 1;
    const payload = receipt?.payload;
    if (!payload || payload.policy !== POLICY || payload.issuer !== issuer ||
        payload.generation !== generation || payload.parentTip !== tip ||
        typeof payload.operationId !== "string" || !idPattern.test(payload.operationId) ||
        operations.has(payload.operationId) || !hashPattern.test(payload.collectionSha256) ||
        !hashPattern.test(payload.bindingSha256) || !Number.isSafeInteger(payload.committedAt) ||
        !Number.isSafeInteger(payload.destinationGeneration) || !idPattern.test(payload.destinationId) ||
        typeof receipt.signature !== "string" || !/^[a-f0-9]{128}$/u.test(receipt.signature) ||
        !verify(null, receiptBytes(receipt), publicKey, Buffer.from(receipt.signature, "hex"))) {
      throw new LedgerHold("FAIL", "Signed receipt chain invalid");
    }
    operations.add(payload.operationId);
    tip = canonicalDigest(receipt);
  }
  return tip;
}

function requireTip(actual, externallyObserved) {
  if (typeof externallyObserved !== "string" || !hashPattern.test(externallyObserved)) {
    throw new LedgerHold("UNKNOWN", "Current tip from an independent observation is missing");
  }
  if (actual !== externallyObserved) {
    throw new LedgerHold("HOLD", "Local receipt chain differs from independently observed current tip");
  }
}

export function verifyLatest({ receipts, collection, destinationId, destinationGeneration, externalTip, identity }) {
  try {
    const tip = receiptChain(receipts, identity);
    requireTip(tip, externalTip);
    const latest = receipts.at(-1)?.payload;
    if (!latest) throw new LedgerHold("UNKNOWN", "Committed publication is missing");
    if (latest.destinationId !== destinationId || latest.destinationGeneration !== destinationGeneration ||
        latest.collectionSha256 !== collectionFingerprint(collection)) {
      throw new LedgerHold("HOLD", "Collection, generation, or destination differs from the current receipt");
    }
    return { status: "PASS", tip, generation: latest.generation };
  } catch (error) {
    if (!(error instanceof LedgerHold)) throw error;
    return { status: error.status, reason: error.message };
  }
}

export class SyntheticLedger {
  #db;
  #identity;
  #clock;

  constructor(path, identity, clock, initialObservation = null) {
    if (initialObservation) {
      validateObservation(initialObservation);
      closeSync(openSync(path, "wx", 0o600));
    } else if (!existsSync(path)) {
      throw new LedgerHold("UNKNOWN", "Ledger to read is missing");
    }
    this.#identity = identity;
    this.#clock = clock;
    this.#db = new DatabaseSync(path);
    try {
      this.#db.exec("PRAGMA busy_timeout=3000; PRAGMA synchronous=FULL");
      if (initialObservation) {
        this.#transaction(() => {
          this.#db.exec(`
            CREATE TABLE observed (id INTEGER PRIMARY KEY CHECK(id = 1), revision INTEGER NOT NULL, data TEXT NOT NULL);
            CREATE TABLE prepared (operation TEXT PRIMARY KEY, ticket TEXT NOT NULL);
            CREATE TABLE receipts (generation INTEGER PRIMARY KEY, operation TEXT UNIQUE NOT NULL, receipt TEXT NOT NULL);
          `);
          this.#db.prepare("INSERT INTO observed VALUES (1, 0, ?)").run(canonical(initialObservation));
        });
      } else {
        this.#db.prepare("SELECT operation FROM prepared LIMIT 1").get();
        this.#observation();
        this.readReceipts();
      }
    } catch (error) {
      this.#db.close();
      throw error;
    }
  }

  #transaction(task) {
    this.#db.exec("BEGIN IMMEDIATE");
    try {
      const result = task();
      this.#db.exec("COMMIT");
      return result;
    } catch (error) {
      this.#db.exec("ROLLBACK");
      throw error;
    }
  }

  #observation() {
    const row = this.#db.prepare("SELECT revision, data FROM observed WHERE id = 1").get();
    if (!row) throw new LedgerHold("UNKNOWN", "Observed state is missing");
    const observation = JSON.parse(row.data);
    validateObservation(observation);
    if (!Number.isSafeInteger(row.revision) || row.revision < 0) throw new LedgerHold("FAIL", "Invalid observation revision");
    return { revision: row.revision, observation };
  }

  // Fixture instrument only. Both preparation and commit observe this same transaction participant.
  updateFixtureObservation(value) {
    validateObservation(value);
    const encoded = canonical(value);
    this.#db.prepare("UPDATE observed SET revision = revision + 1, data = ? WHERE id = 1 AND data != ?")
      .run(encoded, encoded);
  }

  readReceipts() {
    return this.#db.prepare("SELECT receipt FROM receipts ORDER BY generation").all()
      .map(row => JSON.parse(row.receipt));
  }

  prepare(operationId, externalTip) {
    if (typeof operationId !== "string" || !idPattern.test(operationId)) throw new TypeError("Invalid operation ID");
    return this.#transaction(() => {
      const previousTip = receiptChain(this.readReceipts(), this.#identity);
      requireTip(previousTip, externalTip);
      const { revision, observation } = this.#observation();
      requirePermission(observation, this.#clock());
      const ticket = { operationId, previousTip, observationRevision: revision, observation };
      const encoded = canonical(ticket);
      const existing = this.#db.prepare("SELECT ticket FROM prepared WHERE operation = ?").get(operationId);
      if (existing && existing.ticket !== encoded) {
        throw new LedgerHold("HOLD", "Operation ID is already bound to an earlier confirmation");
      }
      this.#db.prepare("INSERT OR IGNORE INTO prepared VALUES (?, ?)").run(operationId, encoded);
      return ticket;
    });
  }

  commit(ticket, externalTip, { loseResponse = false } = {}) {
    const result = this.#transaction(() => {
      const stored = this.#db.prepare("SELECT ticket FROM prepared WHERE operation = ?").get(ticket.operationId);
      if (!stored) throw new LedgerHold("UNKNOWN", "Confirmation ticket is missing");
      if (stored.ticket !== canonical(ticket)) throw new LedgerHold("HOLD", "Confirmation ticket changed");
      const receipts = this.readReceipts();
      const previousTip = receiptChain(receipts, this.#identity);
      const existing = receipts.find(receipt => receipt.payload.operationId === ticket.operationId);
      if (existing) {
        if (existing.payload.bindingSha256 !== canonicalDigest(ticket)) {
          throw new LedgerHold("FAIL", "Receipt and confirmation binding differ");
        }
        // Retry returns an existing immutable receipt. It does not prove current latestness.
        return { receipt: existing, replayed: true };
      }
      requireTip(previousTip, externalTip);
      if (previousTip !== ticket.previousTip) throw new LedgerHold("HOLD", "Ledger advanced since confirmation");
      const { revision, observation } = this.#observation();
      const committedAt = this.#clock();
      requirePermission(observation, committedAt);
      if (revision !== ticket.observationRevision || canonical(observation) !== canonical(ticket.observation)) {
        throw new LedgerHold("HOLD", "Observed source, destination, rights, approval, or stop state changed");
      }
      const receipt = {
        payload: {
          policy: POLICY, issuer: this.#identity.issuer, generation: receipts.length + 1,
          parentTip: previousTip, operationId: ticket.operationId, committedAt,
          destinationId: observation.destinationId, destinationGeneration: observation.destinationGeneration,
          collectionSha256: observation.destinationFingerprint, bindingSha256: canonicalDigest(ticket),
        },
      };
      receipt.signature = sign(null, receiptBytes(receipt), this.#identity.privateKey).toString("hex");
      const tip = receiptChain([...receipts, receipt], this.#identity);
      this.#db.prepare("INSERT INTO receipts VALUES (?, ?, ?)")
        .run(receipt.payload.generation, ticket.operationId, canonical(receipt));
      return { receipt, tip, replayed: false };
    });
    if (loseResponse) throw new LedgerHold("UNKNOWN", "Synthetic response lost after commit");
    return result;
  }

  close() {
    this.#db.close();
  }
}
