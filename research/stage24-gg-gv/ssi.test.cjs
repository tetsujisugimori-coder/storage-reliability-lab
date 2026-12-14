const { test } = require('node:test');
const assert = require('node:assert/strict');
const { identity, view, newInspector } = require('./ssi.js');
const adapters = require('./adapters.js');

const record = identity('n', 1, 'a'.repeat(64));
const edit = { generation: 1, digest: record.digest, edit: 1 };
const tx = { edit: 1, attempt: 1, record, receipt: 'idb-complete-1' };

test('composition stalls only the next write and pure cancellation adds no edit', () => {
  const driver = adapters.memoNexus('n');
  assert.equal(driver.compositionStarted(), true);
  assert.equal(driver.confirmed(edit), false);
  assert.equal(driver.compositionCancelled(), true);
  assert.equal(driver.snapshot().edit, 0);
  assert.equal(driver.confirmed(edit), true);
  driver.compositionStarted();
  assert.equal(driver.writing(tx), false);
  driver.compositionCancelled();
  assert.equal(driver.writing(tx), true);
  driver.compositionStarted();
  assert.equal(driver.transactionCompleted(tx), true);
  assert.equal(view(driver.snapshot()).input, '入力途中（変換中）');
  assert.equal(view(driver.snapshot()).saving, 'DB確定');
});

test('aborted generation stays uncommitted and stale completion is declined', () => {
  const driver = adapters.calculatorMemo('n');
  driver.confirmed(edit);
  assert.equal(driver.writing(tx), true);
  assert.equal(driver.transactionAborted(tx), true);
  assert.equal(driver.snapshot().committed, null);
  assert.equal(driver.transactionCompleted(tx), false);
  assert.equal(driver.writing(tx), false);
  const retry = { ...tx, attempt: 2 };
  assert.equal(driver.writing(retry), true);
  assert.equal(driver.transactionCompleted(tx), false);
  assert.equal(driver.transactionCompleted(retry), true);
});

test('conflict preserves candidate until separate rescue confirms it', () => {
  const driver = adapters.eam('n');
  driver.confirmed(edit);
  driver.writing(tx);
  assert.equal(driver.transactionConflict(tx), true);
  assert.equal(driver.confirmed({ ...edit, edit: 2 }), false);
  assert.equal(driver.savedRescue({ record, receipt: '' }), false);
  assert.equal(driver.savedRescue({ record, receipt: 'rescue' }), true);
  assert.equal(driver.confirmed({ ...edit, edit: 2 }), true);
});

test('evidence binds to the record, cannot regress in order and does not carry over', () => {
  const driver = adapters.museum('n');
  driver.confirmed(edit);
  driver.writing(tx);
  driver.transactionCompleted(tx);
  const proof = { slot: 'readback', record, sequence: 2, observer: 'second-db-connection', receipt: 'read-1', outcome: 'match' };
  assert.equal(driver.observed(proof), true);
  assert.equal(driver.observed({ ...proof, sequence: 1, outcome: 'mismatch' }), false);
  assert.equal(driver.observed({ ...proof, slot: 'latest', record: { ...record, generation: 0 } }), false);
  assert.equal(view(driver.snapshot()).evidence.filter((p) => p.outcome === 'match').length, 1);
  driver.confirmed({ ...edit, generation: 2, edit: 2 });
  assert.equal(driver.observed(proof), false);
  assert.equal(view(driver.snapshot()).evidence.every((p) => p.outcome === 'unknown'), true);
});

test('missing or unrelated receipts cannot produce a committed state', () => {
  const driver = adapters.memoNexus('n');
  assert.equal(driver.transactionCompleted(tx), false);
  driver.confirmed(edit);
  driver.writing(tx);
  assert.equal(driver.transactionCompleted({ ...tx, receipt: '' }), false);
  assert.equal(driver.transactionCompleted({ ...tx, record: { ...record, document: 'other' } }), false);
  const model = newInspector('memo-nexus', 'n');
  assert.equal(model.send({ kind: 'input-confirmed', origin: 'eam', document: 'n', ...edit }), false);
});
