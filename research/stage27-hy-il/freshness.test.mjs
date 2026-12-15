import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assess, digest, linkEntry, verifyHistory } from './freshness.mjs';

test('A–B–A matches content and advances a verified sequence', async () => {
  const a = await linkEntry({ document: 'n', generation: 1, digest: await digest('A') });
  const b = await linkEntry({ document: 'n', generation: 2, digest: await digest('B') }, a);
  const a2 = await linkEntry({ document: 'n', generation: 3, digest: a.digest }, b);
  assert.deepEqual(await verifyHistory([a, b, a2]), a2);
  assert.equal(await verifyHistory([a, a2]), null);
  const r = assess({ first: a, last: a2, localHead: a2, trustedFloor: a2 });
  assert.equal(r.contentMatches, true);
  assert.equal(r.generationMatches, false);
  assert.equal(r.freshness, 'FLOOR_MATCH_LATER_WRITES_UNKNOWN');
  assert.equal(r.migrationReady, false);
});

test('local rollback, missing observations and confirmed test boundary are distinct', async () => {
  const a = await linkEntry({ document: 'n', generation: 1, digest: await digest('A') });
  const b = await linkEntry({ document: 'n', generation: 2, digest: await digest('B') }, a);
  assert.equal(assess({ first: a, last: a, localHead: a, trustedFloor: b }).freshness, 'HOLD_ROLLBACK');
  const noRead = assess({ first: b, last: null, localHead: null, trustedFloor: null, restored: a });
  assert.equal(noRead.freshness, 'UNKNOWN');
  assert.equal(noRead.writeDetected, 'UNKNOWN');
  assert.equal(noRead.restoreMatch, false);
  const stopped = assess({ first: b, last: b, localHead: b, trustedFloor: b,
    writeBoundary: { verifiedStopped: true, capturedLink: b.link }, restored: b });
  assert.equal(stopped.freshness, 'MATCH_AT_TEST_BOUNDARY');
  assert.equal(stopped.restoreMatch, true);
  assert.equal(stopped.migrationReady, false);
});
