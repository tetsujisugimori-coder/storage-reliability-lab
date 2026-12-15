import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSaveInspector, witnessAdapters } from './ssi-attempts.mjs';

const a = { generation: 1, attempt: 1, digest: 'a'.repeat(64) };
const r = (kind, order, target = a, receipt = 'synthetic') => ({ ...target, kind, order, receipt });

test('retry on same generation rejects older completion and older conflict', () => {
  const x = witnessAdapters['memo-nexus']('a');
  const next = { ...a, attempt: 2 };
  assert.equal(x.observe(r('begin', 1)), true);
  assert.equal(x.observe(r('writing', 2)), true);
  assert.equal(x.observe(r('begin', 3, next)), true);
  assert.equal(x.observe(r('writing', 4, next)), true);
  assert.equal(x.observe(r('completed', 5, next)), true);
  assert.equal(x.observe(r('completed', 6)), false);
  assert.equal(x.observe(r('conflict', 7)), false);
  assert.equal(x.snapshot().current.phase, 'committed');
});

test('input composition does not turn the DB transaction into a guarantee', () => {
  const x = witnessAdapters['calculator-memo']('a');
  x.observe(r('begin', 1));
  x.observe(r('input-composing', 2));
  assert.equal(x.observe(r('writing', 3)), false);
  assert.equal(x.observe(r('input-cancelled', 4)), true);
  assert.equal(x.observe(r('writing', 5)), true);
  assert.equal(x.observe(r('completed', 6, a, '')), false);
  assert.equal(x.observe(r('readback', 7)), false);
});

test('readback, freshness, backup, and restore require their own observations', () => {
  const x = witnessAdapters.eam('a');
  for (const [kind, order] of [['begin', 1], ['writing', 2], ['completed', 3]]) x.observe(r(kind, order));
  assert.equal(x.observe({ ...r('readback', 4), outcome: 'match' }), true);
  assert.equal(x.observe({ ...r('readback', 4), outcome: 'mismatch' }), false);
  assert.deepEqual(Object.keys(x.snapshot().current.observations), ['readback']);
  assert.equal(x.observe({ ...r('restored', 5, { ...a, generation: 2 }), outcome: 'match' }), false);
});

test('lost state and conflict clear current guarantees while preserving history', () => {
  const x = witnessAdapters.museum('a');
  for (const [kind, order] of [['begin', 1], ['writing', 2], ['completed', 3]]) x.observe(r(kind, order));
  x.observe({ ...r('cloud', 4), outcome: 'match' });
  assert.equal(x.observe(r('conflict', 5)), true);
  assert.deepEqual(x.snapshot().current.observations, {});
  assert.equal(x.observe(r('rescued', 6)), true);
  assert.equal(x.observe(r('unknown', 7)), true);
  assert.equal(x.observe({ ...r('cloud', 8), outcome: 'match' }), false);
  assert.equal(x.snapshot().history.receipt, 'synthetic');
});

test('different digest cannot reuse a generation and origin or document cannot leak into another inspector', () => {
  const x = createSaveInspector('memo-nexus', 'alpha');
  const apply = event => x.accept({ origin: 'memo-nexus', document: 'alpha', ...event });
  assert.equal(apply(r('begin', 1)), true);
  assert.equal(apply(r('begin', 2, { ...a, attempt: 2, digest: 'b'.repeat(64) })), false);
  assert.equal(apply({ ...r('writing', 3), document: 'beta' }), false);
  assert.equal(apply({ ...r('writing', 4), origin: 'eam' }), false);
  assert.equal(x.snapshot().current.phase, 'waiting');
});
