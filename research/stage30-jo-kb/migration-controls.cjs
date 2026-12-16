const assert = require('node:assert/strict');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { audit, loadVerifier, readEvidence } = require('./migration-check.cjs');
const sha = input => createHash('sha256').update(input).digest('hex');

async function main() {
  const [product, pairDirectory, transferPath] = process.argv.slice(2);
  const v = await loadVerifier(path.resolve(product));
  const fixture = name => readEvidence(path.join(pairDirectory, name), v.limit);
  const [archive, receiptFile, parentFile, oldArchive, transfer] = await Promise.all([
    fixture('new.mnbackup'), fixture('new-receipt.json'), fixture('old-receipt.json'),
    fixture('old.mnbackup'), readEvidence(transferPath, v.limit),
  ]);
  const expectedHash = sha(receiptFile);
  const original = { archive, receiptFile, parentFile, expectedHash, minimum: 2 };
  const result = { started: new Date().toISOString(), cases: [],
    scope: 'Synthetic fixtures and exact fixed Memo product verifier. No read on live environment.' };
  const check = async (name, changes, expected) => {
    const r = await audit(v, { ...original, ...changes });
    for (const [key, value] of Object.entries(expected)) assert.equal(r[key], value, name + ' ' + key);
    assert.equal(r.latestGeneration, 'UNKNOWN');
    assert.equal(r.provenance, 'UNKNOWN');
    assert.equal(r.restored, 'NOT_TESTED');
    result.cases.push({ name, outcome: 'PASS', archiveIntegrity: r.archiveIntegrity,
      recoveryInputs: r.recoveryInputs, reason: r.reason ?? null });
  };
  const changedBytes = Buffer.from(archive);
  changedBytes[changedBytes.length - 1] ^= 1;
  await check('known two-generation package', {}, { archiveIntegrity: 'PASS', recoveryInputs: 'MATCH' });
  await check('archive-only', { receiptFile: undefined }, { archiveIntegrity: 'PASS', recoveryInputs: 'HOLD' });
  await check('external hash and floor absent', { expectedHash: undefined, minimum: undefined }, { recoveryInputs: 'HOLD' });
  await check('wrong floor', { minimum: 1 }, { recoveryInputs: 'HOLD' });
  await check('missing previous record', { parentFile: undefined }, { recoveryInputs: 'HOLD' });
  await check('wrong record hash', { expectedHash: sha(parentFile) }, { recoveryInputs: 'HOLD' });
  await check('later receipt paired to older archive', { archive: oldArchive }, { archiveIntegrity: 'PASS', recoveryInputs: 'HOLD' });
  await check('changed archive payload', { archive: changedBytes }, { archiveIntegrity: 'FAIL', recoveryInputs: 'NOT_TESTED' });
  await check('transfer envelope routed to transfer-specific check', { archive: transfer },
    { archiveIntegrity: 'PASS', recoveryInputs: 'HOLD', transferEnvelope: true, reason: 'USE_DESTINATION_TRANSFER_REQUEST' });
  result.finished = new Date().toISOString();
  result.passed = result.cases.length;
  console.log(JSON.stringify(result, null, 2));
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
