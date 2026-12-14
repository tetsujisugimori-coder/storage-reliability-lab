import assert from 'node:assert/strict';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

const runId = 'SRL24-GM-SYNTHETIC-01';
const startedAt = new Date().toISOString();
const suite = [];
const key = randomBytes(32);
const aad = Buffer.from('srl24-custody-synthetic-v1');
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

function fixture(generation, body) {
  const attachments = [
    { id: 'asset-a', bytes: Buffer.from([0, 127, 255]).toString('base64') },
    { id: 'asset-b', bytes: Buffer.from('添付対照').toString('base64') },
  ];
  return {
    generation,
    notes: [{ id: 'synthetic-1', body }, { id: 'synthetic-2', body: '復元対照' }],
    attachments,
    tombstones: ['synthetic-removed'],
  };
}

function protect(payload) {
  const plaintext = Buffer.from(JSON.stringify(payload));
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, nonce).setAAD(aad);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const encrypted = Buffer.concat([nonce, cipher.getAuthTag(), ciphertext]);
  return {
    bytes: encrypted,
    receipt: {
      generation: payload.generation,
      bytes: encrypted.length,
      sha256: sha256(encrypted),
      payloadSha256: sha256(plaintext),
    },
  };
}

function restore(encrypted, receipt, recoveryKey, anchor) {
  assert.equal(encrypted.length, receipt.bytes, 'length mismatch');
  assert.equal(sha256(encrypted), receipt.sha256, 'ciphertext mismatch');
  const decipher = createDecipheriv('aes-256-gcm', recoveryKey, encrypted.subarray(0, 12));
  decipher.setAAD(aad);
  decipher.setAuthTag(encrypted.subarray(12, 28));
  const plaintext = Buffer.concat([decipher.update(encrypted.subarray(28)), decipher.final()]);
  assert.equal(sha256(plaintext), receipt.payloadSha256, 'payload mismatch');
  const payload = JSON.parse(plaintext);
  assert.equal(payload.generation, receipt.generation, 'receipt generation mismatch');
  if (!anchor) return { payload, anchorMatch: 'UNKNOWN' };
  assert.equal(payload.generation, anchor.generation, 'independent generation mismatch');
  assert.equal(sha256(plaintext), anchor.payloadSha256, 'independent payload mismatch');
  return { payload, anchorMatch: 'PASS' };
}

const objects = new Map();
function saveNew(id, sealed) {
  assert.ok(!objects.has(id), 'version already exists');
  objects.set(id, Buffer.from(sealed.bytes));
}
function fetchById(id) {
  assert.ok(objects.has(id), 'object unavailable');
  return Buffer.from(objects.get(id));
}
function test(name, probe) {
  try {
    probe();
    suite.push({ name, status: 'PASS' });
  } catch (error) {
    suite.push({ name, status: 'FAIL', failure: error.message });
  }
}

const oldFixture = fixture(24, '合成第24世代');
const newFixture = fixture(25, '合成第25世代');
const oldVersion = protect(oldFixture);
const newest = protect(newFixture);
const anchor = { generation: 25, payloadSha256: newest.receipt.payloadSha256 };
const version24 = 'synthetic/run24';
const version25 = 'synthetic/run25';
saveNew(version24, oldVersion);
saveNew(version25, newest);

test('全原稿2件・全添付2件・削除記録の隔離読戻し', () => {
  const reobtained = fetchById(version25);
  assert.deepEqual(reobtained, newest.bytes);
  const { payload, anchorMatch } = restore(reobtained, newest.receipt, key, anchor);
  assert.equal(anchorMatch, 'PASS');
  assert.deepEqual(payload.notes, newFixture.notes);
  for (const [i, attachment] of payload.attachments.entries()) {
    const expected = newFixture.attachments[i];
    assert.equal(attachment.id, expected.id);
    assert.deepEqual(Buffer.from(attachment.bytes, 'base64'), Buffer.from(expected.bytes, 'base64'));
  }
  assert.equal(payload.attachments.length, newFixture.attachments.length);
  assert.deepEqual(payload.tombstones, newFixture.tombstones);
});

test('同じ保全IDの上書き拒否と元バイト維持', () => {
  assert.throws(() => saveNew(version25, oldVersion), /version already exists/);
  assert.deepEqual(fetchById(version25), newest.bytes);
});

test('削除・未取得の検出', () => {
  assert.throws(() => fetchById('synthetic/unavailable'), /object unavailable/);
});

test('切断相当の途中ファイル拒否', () => {
  assert.throws(() => restore(newest.bytes.subarray(0, -1), newest.receipt, key, anchor), /length mismatch/);
});

test('破損と改ざんされた暗号文の拒否', () => {
  const damaged = fetchById(version25);
  damaged[damaged.length - 1] ^= 0x01;
  assert.throws(() => restore(damaged, newest.receipt, key, anchor), /ciphertext mismatch/);
  const alteredReceipt = { ...newest.receipt, sha256: sha256(damaged) };
  assert.throws(() => restore(damaged, alteredReceipt, key, anchor));
});

test('誤った復旧鍵の拒否', () => {
  assert.throws(() => restore(fetchById(version25), newest.receipt, randomBytes(32), anchor));
});

test('独立基準による整合した旧世代の拒否', () => {
  assert.throws(() => restore(fetchById(version24), oldVersion.receipt, key, anchor), /generation mismatch/);
});

test('独立基準が見えない場合も復号と最新性を分離', () => {
  assert.equal(restore(fetchById(version24), oldVersion.receipt, key).anchorMatch, 'UNKNOWN');
});

test('暗号文・受領票・独立基準の同時巻き戻りは現行観測だけで識別不能', () => {
  const oldAnchor = { generation: 24, payloadSha256: oldVersion.receipt.payloadSha256 };
  const observed = restore(fetchById(version24), oldVersion.receipt, key, oldAnchor);
  assert.equal(observed.payload.generation, 24);
  assert.equal(observed.anchorMatch, 'PASS');
});

test('同一世代の異内容は独立指紋と一致しない', () => {
  const conflict = protect(fixture(25, '同一世代の競合'));
  assert.throws(() => restore(conflict.bytes, conflict.receipt, key, anchor), /payload mismatch/);
});

const failed = suite.filter(item => item.status === 'FAIL').length;
console.log(JSON.stringify({
  runId,
  scope: 'synthetic process memory only',
  node: process.version,
  startedAt,
  finishedAt: new Date().toISOString(),
  passed: suite.length - failed,
  failed,
  simultaneousRollbackLatest: 'UNKNOWN',
  actualIndependentHost: 'NOT_TESTED',
  physicalStorage: 'NOT_TESTED',
  cloudProviderStorage: 'NOT_TESTED',
  suite,
}, null, 2));
process.exitCode = failed ? 1 : 0;
