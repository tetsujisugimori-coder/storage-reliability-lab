import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { collectionFingerprint, GENESIS, LedgerHold, SyntheticLedger, verifyLatest } from "./synthetic-ledger.mjs";

const clockStart = 1797114000000;
const issuer = "synthetic-srl-publisher";
const collection = {
  notes: [
    { id: "note-2", title: "後続", body: "合成原稿", revision: 3, tags: ["lab"] },
    { id: "note-1", title: "原稿", body: "本文 attachment://file-1", revision: 2, tags: [] },
  ],
  attachments: [{ id: "file-1", noteId: "note-1", name: "fixture.bin", bytes: new Uint8Array([0, 1, 2, 255]) }],
  metadata: { hierarchy: ["lab"], tombstones: ["note-0"], conflicts: [] },
};

const observation = {
  sourceId: "fixture-old", sourceGeneration: 12, sourceFingerprint: "c".repeat(64),
  destinationId: "fixture-new", destinationGeneration: 31, destinationFingerprint: collectionFingerprint(collection),
  approvalId: "fixture-approval", rightsFingerprint: "d".repeat(64), approvalExpiresAt: clockStart + 30000,
  stopToken: "fixture-stop", stopExpiresAt: clockStart + 15000, stopped: true, writeGranted: true,
};

function makeFixture(t) {
  const directory = mkdtempSync(join(tmpdir(), "srl19-ledger-"));
  let now = clockStart;
  const path = join(directory, "ledger.sqlite");
  const identity = { issuer, ...generateKeyPairSync("ed25519") };
  const verifierIdentity = { issuer, publicKey: identity.publicKey };
  let ledger = new SyntheticLedger(path, identity, () => now, observation);
  t.after(() => {
    ledger?.close();
    rmSync(directory, { recursive: true });
  });
  const fixture = {
    directory, path, identity, verifierIdentity,
    get ledger() { return ledger; },
    close() {
      ledger.close();
      ledger = null;
    },
    reopen() {
      if (ledger) fixture.close();
      ledger = new SyntheticLedger(path, identity, () => now);
      return ledger;
    },
    time(value) { now = value; },
    publish(operationId, tip = GENESIS) {
      const ticket = ledger.prepare(operationId, tip);
      return ledger.commit(ticket, tip);
    },
    assess(options = {}) {
      return verifyLatest({
        receipts: ledger.readReceipts(), collection, externalTip: GENESIS, identity: verifierIdentity,
        destinationId: observation.destinationId, destinationGeneration: observation.destinationGeneration, ...options,
      });
    },
  };
  return fixture;
}

const status = expected => error => error instanceof LedgerHold && error.status === expected;

test("集合指紋は原稿順・メタデータのキー順に依存しない", () => {
  const reordered = { ...collection, notes: [...collection.notes].reverse(),
    metadata: { conflicts: [], tombstones: ["note-0"], hierarchy: ["lab"] } };
  assert.equal(collectionFingerprint(reordered), observation.destinationFingerprint);
});

test("添付だけの変更は集合指紋が異なる", () => {
  const changed = { ...collection, attachments: [{ ...collection.attachments[0], bytes: new Uint8Array([0, 1, 3, 255]) }] };
  assert.notEqual(collectionFingerprint(changed), observation.destinationFingerprint);
});

test("添付の参照先欠損と重複IDを拒否する", () => {
  assert.throws(() => collectionFingerprint({ ...collection, notes: collection.notes.slice(0, 1) }), /missing attachment owner/u);
  assert.throws(() => collectionFingerprint({ ...collection, notes: [...collection.notes, collection.notes[0]] }), /duplicate/u);
});

test("署名済み受領票・実データ・外部tipが揃えば現在を限定確認する", t => {
  const f = makeFixture(t);
  assert.equal(f.assess().status, "UNKNOWN");
  const first = f.publish("synthetic-first");
  assert.equal(first.receipt.payload.parentTip, GENESIS);
  assert.equal(first.receipt.payload.issuer, issuer);
  assert.equal(first.receipt.payload.committedAt, clockStart);
  f.reopen();
  assert.deepEqual(f.assess({ externalTip: first.tip }), { status: "PASS", tip: first.tip, generation: 1 });
});

test("署名が有効でも現在tipの独立観測がない場合はUNKNOWN", t => {
  const f = makeFixture(t);
  f.publish("synthetic-first");
  assert.equal(f.assess({ externalTip: null }).status, "UNKNOWN");
  assert.throws(() => f.ledger.prepare("synthetic-second", null), status("UNKNOWN"));
  assert.equal(f.ledger.readReceipts().length, 1);
});

test("受領票本文の改変・別鍵・順序違いは拒否する", t => {
  const f = makeFixture(t);
  const first = f.publish("synthetic-first");
  const second = f.publish("synthetic-second", first.tip);
  const receipts = f.ledger.readReceipts();
  const altered = structuredClone(receipts);
  altered[1].payload.destinationId = "other-target";
  const otherKey = generateKeyPairSync("ed25519").publicKey;
  assert.equal(f.assess({ receipts: altered, externalTip: second.tip }).status, "FAIL");
  assert.equal(f.assess({ receipts: [...receipts].reverse(), externalTip: second.tip }).status, "FAIL");
  assert.equal(f.assess({ receipts, externalTip: second.tip,
    identity: { issuer, publicKey: otherKey } }).status, "FAIL");
});

test("一致する署名とtipでも本文・保存先・保存先世代の違いは保留する", t => {
  const f = makeFixture(t);
  const issued = f.publish("synthetic-first");
  const changed = structuredClone(collection);
  changed.notes[0].body = "別の最新候補";
  assert.equal(f.assess({ collection: changed, externalTip: issued.tip }).status, "HOLD");
  assert.equal(f.assess({ destinationId: "other", externalTip: issued.tip }).status, "HOLD");
  assert.equal(f.assess({ destinationGeneration: 30, externalTip: issued.tip }).status, "HOLD");
});

const changes = {
  sourceId: "fixture-other-source", sourceGeneration: 13, sourceFingerprint: "1".repeat(64),
  destinationId: "fixture-other-destination", destinationGeneration: 32, destinationFingerprint: "2".repeat(64),
  approvalId: "fixture-new-approval", rightsFingerprint: "3".repeat(64), approvalExpiresAt: clockStart + 20000,
  stopToken: "new-stop-token", stopExpiresAt: clockStart + 9000, stopped: false, writeGranted: false,
};
for (const [field, changed] of Object.entries(changes)) {
  test(`確認後の ${field} 変化は確定を保留する`, t => {
    const f = makeFixture(t);
    const ticket = f.ledger.prepare("synthetic-first", GENESIS);
    const secondConnection = new SyntheticLedger(f.path, f.identity, () => clockStart);
    try {
      secondConnection.updateFixtureObservation({ ...observation, [field]: changed });
    } finally {
      secondConnection.close();
    }
    assert.throws(() => f.ledger.commit(ticket, GENESIS), status("HOLD"));
    assert.equal(f.ledger.readReceipts().length, 0);
  });
}

test("台帳が確認後に進んだ場合は現在tipを観測しても古い確認を確定しない", t => {
  const f = makeFixture(t);
  const left = f.ledger.prepare("synthetic-first", GENESIS);
  const right = f.ledger.prepare("synthetic-second", GENESIS);
  const first = f.ledger.commit(left, GENESIS);
  assert.throws(() => f.ledger.commit(right, first.tip), status("HOLD"));
  assert.equal(f.ledger.readReceipts().length, 1);
});

test("応答喪失後の再起動と同じ操作IDでの再試行に受領票を一件だけ保持する", t => {
  const f = makeFixture(t);
  const ticket = f.ledger.prepare("synthetic-first", GENESIS);
  assert.throws(() => f.ledger.commit(ticket, GENESIS, { loseResponse: true }), status("UNKNOWN"));
  f.reopen();
  const second = f.ledger.commit(ticket, null);
  assert.equal(second.replayed, true);
  assert.equal(second.tip, undefined);
  assert.equal(f.ledger.readReceipts().length, 1);
  assert.deepEqual(second.receipt, f.ledger.readReceipts()[0]);
  assert.equal(f.assess({ externalTip: null }).status, "UNKNOWN");
});

test("別Nodeプロセスが公開鍵でディスク上の受領票を検証できる", t => {
  const f = makeFixture(t);
  const issued = f.publish("synthetic-first");
  const payload = {
    path: f.path, issuer, module: new URL("./synthetic-ledger.mjs", import.meta.url).href,
    key: f.verifierIdentity.publicKey.export({ type: "spki", format: "pem" }),
    collection: { ...collection, attachments: collection.attachments.map(a => ({ ...a, bytes: [...a.bytes] })) },
    destinationId: observation.destinationId, destinationGeneration: observation.destinationGeneration, tip: issued.tip,
  };
  f.close();
  const child = spawnSync(process.execPath, ["--input-type=module", "-e", `
    import { createPublicKey } from "node:crypto";
    import { readFileSync } from "node:fs";
    const input = JSON.parse(readFileSync(0, "utf8"));
    const { SyntheticLedger, verifyLatest } = await import(input.module);
    const identity = { issuer: input.issuer, publicKey: createPublicKey(input.key) };
    const ledger = new SyntheticLedger(input.path, identity, Date.now);
    input.collection.attachments.forEach(a => { a.bytes = Uint8Array.from(a.bytes); });
    console.log(JSON.stringify(verifyLatest({
      receipts: ledger.readReceipts(), collection: input.collection, identity, externalTip: input.tip,
      destinationId: input.destinationId, destinationGeneration: input.destinationGeneration,
    })));
    ledger.close();
  `], { input: JSON.stringify(payload), encoding: "utf8" });
  assert.equal(child.status, 0, child.stderr);
  assert.deepEqual(JSON.parse(child.stdout), { status: "PASS", tip: issued.tip, generation: 1 });
});

test("確認票のすり替えと別内容での操作ID流用を保留する", t => {
  const f = makeFixture(t);
  const ticket = f.ledger.prepare("synthetic-first", GENESIS);
  const altered = { ...ticket, observation: { ...ticket.observation, sourceGeneration: 99 } };
  assert.throws(() => f.ledger.commit(altered, GENESIS), status("HOLD"));
  f.ledger.updateFixtureObservation(altered.observation);
  assert.throws(() => f.ledger.prepare("synthetic-first", GENESIS), status("HOLD"));
});

test("権限を取消して再付与しても確認時の観測世代を再利用しない", t => {
  const f = makeFixture(t);
  const ticket = f.ledger.prepare("synthetic-first", GENESIS);
  f.ledger.updateFixtureObservation({ ...observation, writeGranted: false });
  f.ledger.updateFixtureObservation(observation);
  assert.throws(() => f.ledger.commit(ticket, GENESIS), status("HOLD"));
  assert.equal(f.ledger.readReceipts().length, 0);
});

test("権限状態の行が変わらなくても停止期限または承認期限が満了すれば保留する", t => {
  const f = makeFixture(t);
  const stoppedTicket = f.ledger.prepare("synthetic-stopped", GENESIS);
  f.time(observation.stopExpiresAt);
  assert.throws(() => f.ledger.commit(stoppedTicket, GENESIS), status("HOLD"));
  f.time(clockStart);
  f.ledger.updateFixtureObservation({ ...observation, stopExpiresAt: observation.approvalExpiresAt + 5000 });
  const approvalTicket = f.ledger.prepare("synthetic-approved", GENESIS);
  f.time(observation.approvalExpiresAt);
  assert.throws(() => f.ledger.commit(approvalTicket, GENESIS), status("HOLD"));
  assert.equal(f.ledger.readReceipts().length, 0);
});

test("読戻しのために開く場合は欠損台帳を新規作成しない", t => {
  const f = makeFixture(t);
  assert.throws(() => new SyntheticLedger(join(f.directory, "missing.sqlite"), f.identity, () => clockStart), status("UNKNOWN"));
});

test("同じ保存先の二重初期化を拒否し、以前の受領票を保持する", t => {
  const f = makeFixture(t);
  const issued = f.publish("synthetic-first");
  assert.throws(() => new SyntheticLedger(f.path, f.identity, () => clockStart, observation), { code: "EEXIST" });
  assert.equal(f.assess({ externalTip: issued.tip }).status, "PASS");
});

test("独立観測が残る場合に原稿ファイルとSQLite台帳の同時巻戻りを検出する", t => {
  const f = makeFixture(t);
  const data = join(f.directory, "fixture-data.txt");
  const dataBackup = join(f.directory, "fixture-data-v1.txt");
  const localLedgerBackup = join(f.directory, "fixture-ledger-v1.sqlite");
  writeFileSync(data, collection.notes[0].body);
  copyFileSync(data, dataBackup);
  const first = f.publish("synthetic-first");
  f.close();
  copyFileSync(f.path, localLedgerBackup);
  f.reopen();

  const next = structuredClone(collection);
  next.notes[0].body = "世代2の合成原稿";
  writeFileSync(data, next.notes[0].body);
  f.ledger.updateFixtureObservation({ ...observation, destinationGeneration: 32,
    destinationFingerprint: collectionFingerprint(next) });
  const second = f.publish("synthetic-second", first.tip);
  // Independent observer is injected as a trusted synthetic current tip outside both copied files.
  const independentlyHeldTip = second.tip;
  assert.equal(f.assess({ collection: next, destinationGeneration: 32, externalTip: independentlyHeldTip }).status, "PASS");

  f.close();
  copyFileSync(localLedgerBackup, f.path);
  copyFileSync(dataBackup, data);
  f.reopen();
  const actual = structuredClone(collection);
  actual.notes[0].body = readFileSync(data, "utf8");
  assert.equal(f.assess({ collection: actual, externalTip: independentlyHeldTip }).status, "HOLD");
  assert.equal(f.assess({ collection: actual, externalTip: null }).status, "UNKNOWN");
  // Deliberately unsafe control: mislabelling a rolled-back tip as current undermines detection.
  assert.equal(f.assess({ collection: actual, externalTip: first.tip }).status, "PASS");
});
