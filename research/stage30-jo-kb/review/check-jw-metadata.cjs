const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { readFileSync, writeFileSync } = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const keys = ['source', 'explanations', 'fontSettings'];
const present = {
  source: { title: 'Synthetic source', url: 'https://example.invalid/reference' },
  explanations: [{ type: 'note', text: 'Synthetic explanation' }],
  fontSettings: { fontFamily: 'system', fontSize: 19 },
};
const collection = [];
const header = {
  format: 'memo-nexus-backup', version: 2, exportedAt: '2026-01-01T00:00:00Z',
};
const markdownBody = 'Synthetic body\nSecond line';

function entry(name, text) {
  return { name, data: new TextEncoder().encode(text) };
}

async function run(folder, variant) {
  const from = filename => path.join(folder, filename);
  const { parsePortableBackup } = require(from('backup-bundle-utils.js'));
  const { parseLocalNote, serializeLocalNote } = require(from('local-markdown.js'));
  const { normalizeTagDefinitions } = require(from('tags.js'));
  const { safeData } = await import(pathToFileURL(from('backup-workspace/archive.js')).href);
  const template = serializeLocalNote({ id: 'jw-metadata-fixture', title: 'Synthetic test', ...present }, markdownBody);
  const conditions = [[], ...keys.map(key => [key]), keys];
  const cases = conditions.map(omitted => {
    const markdown = template.split('\n').filter(line => !omitted.some(key => line.startsWith(key + ':'))).join('\n');
    const entries = [entry('manifest.json', JSON.stringify(header)), entry('collections.json', JSON.stringify(collection)),
      entry('notes/jw-metadata-fixture.md', markdown)];
    const result = parsePortableBackup(entries, { parseNote: parseLocalNote, normalizeTagDefinitions });
    const note = result.notes[0].note;
    assert.equal(note.body, markdownBody);
    for (const key of keys) {
      if (omitted.includes(key)) {
        assert.equal(Object.hasOwn(note, key), variant === 'stock', key);
        assert.equal(note[key], undefined);
      } else {
        assert.deepEqual(note[key], present[key], key);
      }
    }
    const expectsStrictFailure = variant === 'stock' && omitted.length > 0;
    if (expectsStrictFailure) assert.throws(() => safeData(note), /未定義/);
    else assert.doesNotThrow(() => safeData(note));
    return { omitted, strictMetadataCheck: expectsStrictFailure ? 'REJECTED' : 'ACCEPTED' };
  });
  assert.throws(() => safeData({ other: undefined }), /未定義/);
  assert.throws(() => safeData({ accessToken: 'synthetic sentinel' }), /秘密情報/);
  assert.throws(() => safeData({ sourceUrl: 'https://example.invalid/path?token=synthetic' }), /認証情報/);
  const fileSha = name => createHash('sha256').update(readFileSync(from(name))).digest('hex');
  return { variant, cases, backupParserSha256: fileSha('backup-bundle-utils.js'),
    archiveSafetySha256: fileSha('backup-workspace/archive.js'), strictRejectionControls: '3/3' };
}

async function main() {
  const [stockPath, candidatePath, receipt] = process.argv.slice(2);
  const started = new Date().toISOString();
  const stock = await run(path.resolve(stockPath), 'stock');
  const candidate = await run(path.resolve(candidatePath), 'candidate');
  assert.equal(candidate.archiveSafetySha256, stock.archiveSafetySha256);
  const summary = { schema: 'SRL30-JW-INDEPENDENT-METADATA/1', reviewer: '/root/review26',
    environment: 'Galleria / Windows Codex Local; separate source and synthetic fixture',
    started, finished: new Date().toISOString(), node: process.version, stock, candidate,
    scope: 'ZIP parse and shared strict metadata checks; exported rescue metadata retention requires separate validation' };
  writeFileSync(receipt, JSON.stringify(summary, null, 2) + '\n', { flag: 'wx' });
  console.log('Metadata conditions 10/10; strict negative controls 6/6; strict-validation file unchanged');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
