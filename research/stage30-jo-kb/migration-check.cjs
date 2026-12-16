const fs = require('node:fs/promises');
const { createHash } = require('node:crypto');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { parseArgs } = require('node:util');

const RELEASE_SHA = 'c8cb58d1aaacca83823d1373079a8d1752ac9ae738e4dc9986f6aae5ddf59180';
const HEAD = 'bc9bda19fdcb74c0ab17ecf11f1e1f0c43c02e67';
const TREE = '231f24456cdfcb8d87c6e0f456ec94dcaa196666';
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

async function loadVerifier(root) {
  const assetReceipt = await fs.readFile(path.join(root, 'memo-protected-release.json'));
  if (digest(assetReceipt) !== RELEASE_SHA) throw new Error('FIXED_MANIFEST_MISMATCH');
  const release = JSON.parse(assetReceipt);
  if (release.commit !== HEAD || release.tree !== TREE) throw new Error('FIXED_PRODUCT_MISMATCH');
  const app = path.join(root, 'app');
  for (const [name, hash] of Object.entries(release.files)) {
    if (digest(await fs.readFile(path.join(app, name))) !== hash) throw new Error('FIXED_ASSET_MISMATCH');
  }
  require(path.join(app, 'attachment-utils.js'));
  require(path.join(app, 'backup-bundle-utils.js'));
  require(path.join(app, 'note-conflict-store.js'));
  const storage = await import(pathToFileURL(path.join(app, 'backup-workspace', 'storage.js')).href);
  return {
    ...await import(pathToFileURL(path.join(app, 'backup-workspace', 'archive.js')).href),
    ...await import(pathToFileURL(path.join(app, 'backup-workspace', 'recovery-check.js')).href),
    isTransfer: storage.isTransfer,
  };
}

async function readEvidence(name, maximum) {
  const handle = await fs.open(name, 'r');
  try {
    const size = (await handle.stat()).size;
    if (size < 1 || size > maximum) throw new Error('EVIDENCE_SIZE_OUT_OF_RANGE');
    const data = await handle.readFile();
    if (data.length !== size || (await handle.stat()).size !== size) throw new Error('EVIDENCE_CHANGED');
    return data;
  } finally { await handle.close(); }
}

async function audit(verifier, { archive, receiptFile, parentFile, expectedHash, minimum }) {
  const archiveBlob = new Blob([archive]);
  const result = {
    productHead: HEAD, productTree: TREE, archiveBytes: archive.length, archiveSha256: digest(archive),
    archiveIntegrity: 'FAIL', recoveryInputs: 'NOT_TESTED', provenance: 'UNKNOWN',
    latestGeneration: 'UNKNOWN', restored: 'NOT_TESTED',
  };
  let decoded;
  try { decoded = await verifier.decode(archiveBlob); }
  catch { return { ...result, reason: 'ARCHIVE_REJECTED_BY_FIXED_DECODER' }; }
  Object.assign(result, { archiveIntegrity: 'PASS', coverage: decoded.kind,
    counts: decoded.manifest.counts, archiveGeneration: decoded.manifest.generation,
    membersVerified: decoded.manifest.inventory.length,
    transferEnvelope: verifier.isTransfer(decoded.manifest) });
  if (result.transferEnvelope) return { ...result, recoveryInputs: 'HOLD', reason: 'USE_DESTINATION_TRANSFER_REQUEST' };
  if (!receiptFile || !expectedHash || !Number.isSafeInteger(minimum) || minimum < 1) {
    return { ...result, recoveryInputs: 'HOLD', reason: 'INDEPENDENT_RECORD_OR_FLOOR_MISSING' };
  }
  try {
    const checked = await verifier.inspectRecoveryInputs({
      archive: archiveBlob,
      receiptFile: new Blob([receiptFile]),
      parentFile: parentFile ? new Blob([parentFile]) : undefined,
      expectedHash, minimum,
    });
    if (checked.state === 'matches') {
      return { ...result, recoveryInputs: 'MATCH', suppliedSequence: checked.sequence,
        receiptSha256: checked.receiptSha256 };
    }
  } catch { return { ...result, recoveryInputs: 'HOLD', reason: 'FIXED_RECOVERY_CHECK_REJECTED' }; }
  return { ...result, recoveryInputs: 'HOLD', reason: 'FIXED_RECOVERY_CHECK_NOT_MATCHED' };
}

async function main() {
  const { values } = parseArgs({ options: {
    product: { type: 'string' }, archive: { type: 'string' }, receipt: { type: 'string' },
    parent: { type: 'string' }, 'expected-hash': { type: 'string' }, minimum: { type: 'string' },
  } });
  const verifier = await loadVerifier(path.resolve(values.product));
  const result = await audit(verifier, { archive: await readEvidence(values.archive, verifier.limit),
    receiptFile: values.receipt ? await readEvidence(values.receipt, verifier.receiptLimit) : undefined,
    parentFile: values.parent ? await readEvidence(values.parent, verifier.receiptLimit) : undefined,
    expectedHash: values['expected-hash'], minimum: Number(values.minimum) });
  console.log(JSON.stringify(result, null, 2));
  if (result.archiveIntegrity !== 'PASS') process.exitCode = 1;
  else if (result.recoveryInputs !== 'MATCH') process.exitCode = 2;
}

module.exports = { audit, loadVerifier, readEvidence };
if (require.main === module) main().catch(error => {
  const name = /^FIXED_|^EVIDENCE_/.test(error.message) ? error.message : 'INPUT_READ_OR_USAGE_ERROR';
  console.error(JSON.stringify({ status: 'HOLD', reason: name }));
  process.exitCode = 1;
});
