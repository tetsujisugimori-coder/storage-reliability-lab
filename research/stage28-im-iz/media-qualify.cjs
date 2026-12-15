'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');

const sha = data => crypto.createHash('sha256').update(data).digest('hex');
const now = () => new Date().toISOString();
const format = 'SRL28-SYNTHETIC-AES256GCM/1';

function makeGeneration(generation) {
  const bytes = Buffer.from([generation, 7, 11, 23, 42]);
  return { generation, note: { id: 'synthetic-note', revision: generation, attachment: 'fixture' },
    attachment: { id: 'fixture', sha256: sha(bytes), data: bytes.toString('base64') } };
}

function seal(record, key) {
  const nonce = crypto.randomBytes(12);
  const header = { format, generation: record.generation, nonce: nonce.toString('hex') };
  const contents = Buffer.from(JSON.stringify(record));
  const cipher = crypto.createCipheriv('aes-256-gcm', key, nonce);
  cipher.setAAD(Buffer.from(JSON.stringify(header)));
  const encrypted = Buffer.concat([cipher.update(contents), cipher.final()]);
  return Buffer.from(JSON.stringify({ header, encrypted: encrypted.toString('base64'), tag: cipher.getAuthTag().toString('hex') }));
}

function open(payload, key) {
  const { header, encrypted, tag } = JSON.parse(payload);
  if (header.format !== format) throw new Error('Unexpected archive format');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(header.nonce, 'hex'));
  decipher.setAAD(Buffer.from(JSON.stringify(header)));
  decipher.setAuthTag(Buffer.from(tag, 'hex'));
  const clear = Buffer.concat([decipher.update(Buffer.from(encrypted, 'base64')), decipher.final()]);
  const record = JSON.parse(clear);
  if (record.generation !== header.generation || record.note.revision !== record.generation ||
      record.note.attachment !== record.attachment.id || sha(Buffer.from(record.attachment.data, 'base64')) !== record.attachment.sha256) {
    throw new Error('Unbound generation or damaged attachment');
  }
  return record;
}

async function newFile(file, bytes, quota = Infinity) {
  if (bytes.length > quota) return 'HOLD_CAPACITY';
  const sink = await fs.open(file, 'wx');
  try {
    await sink.writeFile(bytes);
    await sink.sync();
  } finally { await sink.close(); }
  return 'WRITTEN';
}

async function evaluate(file, key, anchor) {
  let bytes;
  try { bytes = await fs.readFile(file); }
  catch (error) { if (error.code === 'ENOENT') return { status: 'HOLD_MISSING' }; throw error; }
  if (!key) return { status: 'HOLD_KEY_UNAVAILABLE' };
  let document;
  try { document = open(bytes, key); }
  catch { return { status: 'HOLD_INTEGRITY' }; }
  if (!anchor) return { status: 'UNKNOWN_FRESHNESS' };
  if (document.generation < anchor.generation) return { status: 'HOLD_ROLLBACK' };
  if (document.generation > anchor.generation) return { status: 'HOLD_UNANCHORED' };
  if (sha(bytes) !== anchor.encryptedSha256) return { status: 'HOLD_CONFLICT' };
  return { status: 'MATCHED_TEST_FLOOR', document };
}

async function main() {
  const started = now();
  const output = path.resolve(process.argv[2]);
  const fixture = await fs.mkdtemp(path.join(path.dirname(output), 'srl28-qualify-'));
  const media = path.join(fixture, 'media');
  const witness = path.join(fixture, 'witness');
  const restore = path.join(fixture, 'restore');
  await Promise.all([fs.mkdir(media), fs.mkdir(witness), fs.mkdir(restore)]);
  const results = [];
  const test = (name, observed, expected) => results.push({ name, observed, expected, status: observed === expected ? 'PASS' : 'FAIL' });
  try {
    const key = crypto.randomBytes(32);
    const old = seal(makeGeneration(1), key);
    const fresh = seal(makeGeneration(2), key);
    const oldFile = path.join(media, 'generation-1.payload');
    const freshFile = path.join(media, 'generation-2.payload');
    test('generation 1 exclusive write', await newFile(oldFile, old), 'WRITTEN');
    test('generation 2 exclusive write', await newFile(freshFile, fresh), 'WRITTEN');
    const anchorFile = path.join(witness, 'generation-2.json');
    await newFile(anchorFile, Buffer.from(JSON.stringify({ generation: 2, encryptedSha256: sha(fresh) })));
    const anchor = JSON.parse(await fs.readFile(anchorFile));
    const verified = await evaluate(freshFile, key, anchor);
    test('readback matches authenticated test floor', verified.status, 'MATCHED_TEST_FLOOR');
    test('unchanged older generation and valid ciphertext rejected by floor', (await evaluate(oldFile, key, anchor)).status, 'HOLD_ROLLBACK');
    test('witness inaccessible', (await evaluate(freshFile, key, null)).status, 'UNKNOWN_FRESHNESS');
    test('copy unavailable after simulated device or deletion loss', (await evaluate(path.join(media, 'absent'), key, anchor)).status, 'HOLD_MISSING');
    test('recovery key inaccessible', (await evaluate(freshFile, null, anchor)).status, 'HOLD_KEY_UNAVAILABLE');
    test('wrong recovery key refused', (await evaluate(freshFile, crypto.randomBytes(32), anchor)).status, 'HOLD_INTEGRITY');
    const altered = JSON.parse(fresh);
    const misread = Buffer.from(altered.encrypted, 'base64');
    misread[0] ^= 1;
    altered.encrypted = misread.toString('base64');
    const corrupt = path.join(media, 'altered-copy');
    await newFile(corrupt, Buffer.from(JSON.stringify(altered)));
    test('changed byte fails authenticated readback', (await evaluate(corrupt, key, anchor)).status, 'HOLD_INTEGRITY');
    const other = path.join(media, 'same-generation-different-envelope');
    await newFile(other, seal(makeGeneration(2), key));
    test('same generation different valid envelope held by external receipt', (await evaluate(other, key, anchor)).status, 'HOLD_CONFLICT');
    const unanchored = path.join(media, 'interrupted-candidate');
    await newFile(unanchored, seal(makeGeneration(3), key));
    test('candidate persisted without external receipt', (await evaluate(unanchored, key, anchor)).status, 'HOLD_UNANCHORED');
    const rejected = path.join(media, 'quota-rejected');
    test('safe quota injection', await newFile(rejected, fresh, fresh.length - 1), 'HOLD_CAPACITY');
    await assert.rejects(fs.stat(rejected), { code: 'ENOENT' });
    await assert.rejects(newFile(oldFile, fresh), { code: 'EEXIST' });
    test('older generation bytes not overwritten', sha(await fs.readFile(oldFile)), sha(old));
    const restored = path.join(restore, 'readback.json');
    await newFile(restored, Buffer.from(JSON.stringify(verified.document)));
    test('isolated restoration preserves exact note, attachment bytes and references',
      sha(await fs.readFile(restored)), sha(Buffer.from(JSON.stringify(makeGeneration(2)))));
  } finally {
    const parent = path.dirname(output);
    if (path.dirname(fixture) !== parent || !path.basename(fixture).startsWith('srl28-qualify-')) {
      throw new Error('Refusing to clean up outside synthetic fixture');
    }
    await fs.rm(fixture, { recursive: true, force: false });
  }
  const receipt = { specification: 'SRL28-IX-QUALIFICATION/1', started, finished: now(), node: process.version,
    environment: 'Node filesystem and NTFS fixture, single Windows host',
    independentWitness: 'separate directory on the same visible NTFS volume, test-only',
    faultModes: 'synthetic missing copy, quota, lost key, changed test bytes and interrupted checkpoint', results };
  await fs.writeFile(output, JSON.stringify(receipt, null, 2) + '\n', { flag: 'wx' });
  const passes = results.filter(x => x.status === 'PASS').length;
  console.log(`${passes}/${results.length}`);
  if (passes !== results.length) process.exitCode = 1;
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
