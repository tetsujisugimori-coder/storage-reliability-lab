/* External controls for the unchanged fixed Memo backup parser and isolation safeguards. */
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { createHash } = require('node:crypto');

const root = path.resolve(process.env.SRL30_MEMO_SOURCE);
const { parseStoredZipEntries } = require(path.join(root, 'markdown-bundle-utils.js'));
const { parseLocalNote } = require(path.join(root, 'local-markdown.js'));
const { normalizeTagDefinitions } = require(path.join(root, 'tags.js'));
const { parsePortableBackup, sealPortableFiles, verifyPortableFiles } = require(path.join(root, 'backup-bundle-utils.js'));
const { restoreHistoryStatus, deletionEvidence } = require(path.join(root, 'note-tombstone.js'));
const archive = import(pathToFileURL(path.join(root, 'backup-workspace', 'archive.js')));
const original = fs.readFile(process.env.SRL30_ZIP_FIXTURE);
const zipTitle = 'SRL29 合成専用 ZIP復元';
const fields = ['source', 'explanations', 'fontSettings'];
const sha = input => createHash('sha256').update(input).digest('hex');
const noteFrom = records => records.find(record => record.note.title === zipTitle);
const options = { parseNote: parseLocalNote, normalizeTagDefinitions, verifyInventory: true, idFactory: () => 'test-only-attachment' };
const originalDigest = '97006beee135d7189152d30d5e28e70220efc31d117787a77ed99623f961ca06';

async function entriesWith(lines) {
  const entries = parseStoredZipEntries(await original);
  const files = entries.map(entry => {
    if (!entry.name.startsWith('notes/')) return { name: entry.name, content: Buffer.from(entry.data) };
    const markdown = Buffer.from(entry.data).toString('utf8');
    const info = parseLocalNote(markdown);
    if (info.metadata.title !== zipTitle) return { name: entry.name, content: markdown };
    const headerEnd = markdown.indexOf('\n---\n', 4);
    assert.ok(headerEnd > 0);
    const kept = markdown.slice(0, headerEnd).split('\n').filter(line => !fields.some(name => line.startsWith(name + ':')));
    return { name: entry.name, content: kept.concat(lines).join('\n') + markdown.slice(headerEnd) };
  });
  const manifest = files.find(file => file.name === 'manifest.json');
  manifest.content = manifest.content.toString('utf8');
  return (await sealPortableFiles(files)).map(file => ({ name: file.name, data: Buffer.from(file.content) }));
}

async function load(entries) {
  const before = entries.map(entry => sha(entry.data));
  await verifyPortableFiles(entries);
  const parsed = parsePortableBackup(entries, options);
  assert.deepEqual(entries.map(entry => sha(entry.data)), before);
  const record = noteFrom(parsed.notes);
  assert.ok(record, 'the synthetic note is present');
  assert.equal(record.attachments.length, 1);
  assert.equal(sha(record.attachments[0].data), '4028af3714fa07d2f20e758649532faef11b4818c99a2b8dc0c88170a0dc8784');
  assert.ok(record.note.body.includes('attachment://' + record.attachments[0].id));
  return record.note;
}

test('the original ZIP hash, contents and PDF attachment remain unchanged by the product reads', async () => {
  const bytes = await original;
  assert.equal(sha(bytes), originalDigest);
  const note = await load(parseStoredZipEntries(bytes));
  assert.ok(Number.isSafeInteger(note.revision));
  assert.deepEqual(note.explanations, []);
  assert.equal(sha(bytes), originalDigest);
});

test('the omitted keys are absent own properties and the product equality path accepts the note', async () => {
  const note = await load(await entriesWith([]));
  for (const key of fields) assert.equal(Object.hasOwn(note, key), false, key);
  const { same } = await archive;
  assert.equal(same(note, structuredClone(note)), true);
});

test('explicit null source/font and non-array explanation preserve their omission semantics', async () => {
  const note = await load(await entriesWith(['source: null', 'fontSettings: null', 'explanations: false']));
  for (const key of fields) assert.equal(Object.hasOwn(note, key), false, key);
});

test('valid source, explanations and font settings survive the portable parser exactly', async () => {
  const present = { source: {kind:'local',title:'Synthetic provenance'}, explanations:[{id:'E1',text:'Synthetic explanation'}],
    fontSettings:{enabled:true, bodyFontId:'noto-sans-jp-web',bodyFontSize:17} };
  const note = await load(await entriesWith(fields.map(key => key + ': ' + JSON.stringify(present[key]))));
  for (const key of fields) assert.deepEqual(note[key], present[key], key);
  assert.equal((await archive).same(note, structuredClone(note)), true);
});

test('wrong types remain within their existing coverage: source/font scalar parsing and explanations filtering', async () => {
  const note = await load(await entriesWith(['source: 23', 'fontSettings: true', 'explanations: {"text":"wrong structure"}']));
  assert.equal(note.source, 23);
  assert.equal(note.fontSettings, true);
  assert.equal(Object.hasOwn(note, 'explanations'), false);
  assert.equal((await archive).same(note, structuredClone(note)), true);
});

test('metadata embedded in a supported optional field is still refused by the isolated archive sanitizer', async () => {
  const note = await load(await entriesWith([
    'source: {"credential":"synthetic-placeholder"}', 'explanations: []', 'fontSettings: {"enabled":true}',
  ]));
  assert.throws(() => require(path.join(root, 'backup-workspace', 'archive.js')).same(note, note), /権限または秘密情報/);
});

test('the undefined and non-finite values rejected by the integrity comparator remain rejected', async () => {
  const { same } = await archive;
  assert.throws(() => same({ item: undefined }, { item: undefined }), /未定義/);
  assert.throws(() => same({ item: Infinity }, { item: Infinity }), /メタデータ型/);
});

test('the existing inventory rejects changes and the deletion payload remains explicitly unsupported', async () => {
  const entries = await entriesWith([]);
  const note = entries.find(entry => entry.name.startsWith('notes/'));
  note.data[0] ^= 1;
  await assert.rejects(verifyPortableFiles(entries), /サイズまたはSHA-256/);
  const clean = await entriesWith([]);
  clean.push({ name:'deletions.json', data:Buffer.from('[]') });
  assert.throws(() => parsePortableBackup(clean, options), /削除履歴を含むZIP/);
});

test('the normal restore gate distinguishes unbound, unaccounted, inconsistent and deletion-accounted IDs', () => {
  const digest = 'zip-digest';
  const tombstone = {schemaVersion:1,noteId:'old-id',deletionId:'deleted-id',deletedAt:'2026-12-16T00:00:00.000Z'};
  const witness = {ledger:{epoch:'test-epoch',tombstones:[tombstone]},archive:{digest,epoch:'test-epoch'}};
  assert.ok(deletionEvidence([tombstone]));
  assert.equal(restoreHistoryStatus(digest, null, [], [], ['old-id']), 'unknown');
  assert.equal(restoreHistoryStatus(digest, witness, [tombstone], [], ['different-id']), 'unknown');
  assert.equal(restoreHistoryStatus(digest, witness, [], [], ['old-id']), 'inconsistent');
  assert.equal(restoreHistoryStatus(digest, witness, [tombstone], ['old-id'], ['old-id']), 'inconsistent');
  assert.equal(restoreHistoryStatus(digest, witness, [tombstone], [], ['old-id']), 'verified');
});
