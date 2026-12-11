const test = require('node:test');
const assert = require('node:assert/strict');
const { generateKeyPairSync, sign, verify } = require('node:crypto');
require('../lib/storage.js');
require('../lib/scenarios.js');
const { MemoryStore, freshness, packetDecision, reconcilePending, record, save, scenario, token, valid } = globalThis.SRL;

const setup = async () => new MemoryStore(await record('fixture', 0, null, 'original'));
const request = (id, rec, value = 'next') => ({ id, expected: token(rec), value });

test('normal commit saves the complete record, previous generation, and draft', async () => {
  const store = await setup();
  const before = (await store.read()).current;
  const result = await save(store, request('1', before));
  const state = await store.read();
  assert.deepEqual([result.S1, result.S2, state.current.generation, state.current.value], ['PASS', 'PASS', 1, 'next']);
  assert.deepEqual(state.previous, before);
  assert.equal((await store.recover('1')).value, 'next');
  assert.equal(await valid(state.current), true);
});

for (const fault of ['abort', 'quota', 'permission', 'migration']) {
  test(`${fault}: reject, leave prior record intact, retain the submitted draft`, async () => {
    const store = await setup();
    const prior = await store.read();
    store.fault = fault;
    const result = await save(store, request(fault, prior.current));
    assert.equal(result.S1, 'FAIL');
    assert.deepEqual(await store.read(), prior);
    assert.equal((await store.recover(fault)).value, 'next');
  });
}

test('draft storage failure stops before the main write', async () => {
  const store = await setup();
  const prior = await store.read();
  store.fault = 'draft';
  assert.equal((await save(store, request('1', prior.current))).status, 'DRAFT_FAILED');
  assert.deepEqual(await store.read(), prior);
});

for (const fault of ['readback', 'mismatch']) {
  test(`${fault}: API acceptance and indeterminate readback remain distinct`, async () => {
    const store = await setup();
    const initial = (await store.read()).current;
    store.fault = fault;
    const result = await save(store, request('1', initial));
    assert.deepEqual([result.S1, result.S2, result.stopPersisted], ['PASS', fault === 'mismatch' ? 'FAIL' : 'UNKNOWN', true]);
    const state = await store.read();
    assert.equal(state.blocked, true);
    assert.equal((await save(store, request('2', state.current))).status, 'WRITE_BLOCKED');
  });
}

test('simultaneous writers use only one matching expected generation', async () => {
  const store = await setup();
  const initial = (await store.read()).current;
  const answers = await Promise.all([save(store, request('1', initial, 'left')), save(store, request('2', initial, 'right'))]);
  assert.deepEqual(answers.map(x => x.status).sort(), ['CONFLICT', 'VERIFIED_AT_READ']);
  assert.equal((await store.read()).current.generation, 1);
  assert.equal((await store.recover('2')).value, 'right');
});

test('corruption latches a write stop and leaves the draft recoverable', async () => {
  const store = await setup();
  store.state.current.value = 'damage';
  assert.equal((await save(store, request('1', store.state.current))).status, 'CORRUPT_STOP');
  assert.equal((await store.read()).blocked, true);
  assert.equal((await store.recover('1')).value, 'next');
});

for (const name of ['tabs', 'stale', 'order', 'cas']) {
  test(`${name}: defended fixture blocks stale or forked base and the disabled control overwrites`, async () => {
    const safe = await scenario(name);
    const unsafe = await scenario(name, false);
    assert.equal(safe.log.at(-1).status, 'CONFLICT');
    assert.equal(safe.state.current.value, '先に確定した原稿');
    assert.equal(unsafe.state.current.value, '別の原稿');
  });
}

test('restore from wrong epoch conflicts; explicit tombstone restore keeps a new generation', async () => {
  const store = await setup();
  const base = (await store.read()).current;
  const foreign = await record('foreign', 0, null, 'foreign');
  assert.equal((await save(store, request('0', foreign))).status, 'CONFLICT');
  await save(store, { ...request('1', base), deleted: true });
  const tombstone = (await store.read()).current;
  assert.equal((await save(store, request('2', tombstone))).status, 'TOMBSTONE');
  assert.equal((await save(store, { ...request('3', tombstone), restore: true })).status, 'VERIFIED_AT_READ');
  assert.equal((await store.read()).current.generation, 2);
  assert.equal((await scenario('deletion', false)).state.current.deleted, false);
});

test('fault comparisons preserve failure, recovery, and wrong success', async () => {
  const rescued = await scenario('draft');
  const lost = await scenario('draft', false);
  assert.equal(rescued.recovered.value, '救済対象の原稿');
  assert.equal(lost.recovered, undefined);
  assert.equal((await scenario('falseSuccess')).log[0].S2, 'FAIL');
  assert.equal((await scenario('falseSuccess', false)).log[0].status, 'API_ACCEPTED');
});

test('old-version writer only overwrites the current generation when sharing its storage', async () => {
  assert.equal((await scenario('legacy')).state.current.value, '新版で保存');
  assert.equal((await scenario('legacy', false)).state.current.value, '旧版原稿');
});

test('a valid hash survives rollback but an independent trusted head detects it', async () => {
  const checked = await scenario('rollback');
  assert.equal(checked.log[1].integrity, true);
  assert.equal(checked.log[1].status, 'ROLLED_BACK');
  assert.equal(checked.log[2].status, 'FRESHNESS_UNCONFIRMED');
  assert.equal((await scenario('joint')).log[1].status, 'UNKNOWN');
  assert.equal((await scenario('rollback', false)).log[2].status, 'API_ACCEPTED');
});

test('genuine old signature, current receipt unavailable, and forked receipt', async () => {
  const store = await setup();
  const old = (await store.read()).current;
  const latest = await record(old.epoch, 1, old.hash, 'new');
  const { privateKey, publicKey } = generateKeyPairSync('ed25519');
  const content = Buffer.from(JSON.stringify(old));
  const signature = sign(null, content, privateKey);
  assert.ok(verify(null, content, publicKey, signature));
  assert.equal(freshness(old, { available: false, independent: true }), 'UNKNOWN');
  assert.equal(freshness(old, { available: true, independent: true, head: token(latest) }), 'ROLLED_BACK');
  assert.equal(freshness(old, { available: true, independent: true, head: { ...token(old), hash: 'a'.repeat(64) } }), 'DIVERGED');
});

test('cloud delivery includes disconnect, delay, incomplete, replay, fork, deletion and resurrection', async () => {
  const result = await scenario('cloud');
  assert.deepEqual(result.log.map(x => x.status), ['DEFERRED', 'QUARANTINE_GAP', 'QUARANTINE_INCOMPLETE', 'ACCEPT_NEXT',
    'DUPLICATE', 'ACCEPT_NEXT', 'QUARANTINE_FORK', 'STALE', 'QUARANTINE_RESURRECTION']);
  assert.equal(result.state.current.deleted, true);
  assert.equal((await scenario('cloud', false)).state.current.deleted, false);
  assert.equal(await packetDecision(result.state.current, result.state.current, { online: true, complete: true }), 'DUPLICATE');
});

test('blocked recovery exposes the prior generation; invalid backup remains quarantined', async () => {
  const store = await setup();
  const before = (await store.read()).current;
  await save(store, request('1', before));
  const after = await store.read();
  assert.equal(await valid(after.previous), true);
  assert.equal(await valid({ ...after.previous, value: 'damaged backup' }), false);
});

test('a duplicate draft ID cannot replace the retained original', async () => {
  const store = await setup();
  const initial = (await store.read()).current;
  await save(store, request('once', initial, 'first attempt'));
  const result = await save(store, request('once', (await store.read()).current, 'second attempt'));
  assert.equal(result.status, 'DRAFT_FAILED');
  assert.equal((await store.recover('once')).value, 'first attempt');
});

test('commit fence survives failed readback and failed stop write until explicit recheck', async () => {
  class IntermittentStore extends MemoryStore {
    async readback() { throw new Error('readback unavailable'); }
    async change(edit) {
      if (this.state.pending) throw new Error('cannot persist stop');
      return super.change(edit);
    }
  }
  const initial = (await (await setup()).read()).current;
  const store = new IntermittentStore(initial);
  const result = await save(store, request('1', initial, 'committed'));
  assert.deepEqual([result.S1, result.S2, result.stopPersisted], ['PASS', 'UNKNOWN', false]);
  const restarted = new MemoryStore(initial);
  restarted.state = await store.read();
  assert.equal((await save(restarted, request('2', restarted.state.current))).status, 'VERIFICATION_PENDING');
  assert.equal(await reconcilePending(restarted, token(initial)), false);
  assert.equal(await reconcilePending(restarted, result.head), true);
  assert.equal((await save(restarted, request('3', restarted.state.current))).status, 'VERIFIED_AT_READ');
});

test('failed clearing keeps a successfully verified head on hold', async () => {
  class ClearFails extends MemoryStore {
    async change(edit) {
      if (this.state.pending) throw new Error('cannot clear marker');
      return super.change(edit);
    }
  }
  const initial = (await (await setup()).read()).current;
  const store = new ClearFails(initial);
  const result = await save(store, request('1', initial));
  assert.deepEqual([result.status, result.S1, result.S2], ['VERIFIED_WRITE_HELD', 'PASS', 'PASS']);
  assert.deepEqual((await store.read()).pending, result.head);
});

test('an unchanged stored hash cannot classify a corrupt local head as duplicate', async () => {
  const store = await setup();
  const packet = (await store.read()).current;
  assert.equal(await packetDecision(packet, packet, { online: true, complete: true }), 'DUPLICATE');
  const corrupt = { ...packet, value: 'damaged local data' };
  assert.equal(await packetDecision(packet, corrupt, { online: true, complete: true }), 'QUARANTINE_LOCAL_CORRUPT');
});
