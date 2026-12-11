(function (root) {
  'use strict';
  const copy = value => structuredClone(value);
  const bytes = value => new TextEncoder().encode(JSON.stringify(value));
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  async function sha256(value) {
    if (!root.crypto?.subtle) throw new Error('SHA-256には対応ブラウザーのlocalhostまたはHTTPSが必要です');
    const digest = await root.crypto.subtle.digest('SHA-256', bytes(value));
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  }

  async function record(epoch, generation, parent, value, deleted = false) {
    const payload = { epoch, generation, parent, value, deleted };
    return { ...payload, hash: await sha256(payload) };
  }

  async function valid(item) {
    if (!item || typeof item.epoch !== 'string' || !item.epoch ||
        !Number.isSafeInteger(item.generation) || item.generation < 0 ||
        typeof item.value !== 'string' || typeof item.deleted !== 'boolean' ||
        (item.deleted && item.value !== '') ||
        (item.generation === 0 ? item.parent !== null : !hex(item.parent)) || !hex(item.hash)) return false;
    return (await record(item.epoch, item.generation, item.parent, item.value, item.deleted)).hash === item.hash;
  }

  const hex = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
  const token = item => item && { epoch: item.epoch, generation: item.generation, hash: item.hash };
  const outcome = (status, fields = {}) => ({ status, S1: 'NOT_TESTED', S2: 'NOT_TESTED', ...fields });

  function freshness(local, receipt) {
    if (!local || !receipt?.independent || !receipt.available || !receipt.head) return 'UNKNOWN';
    const head = receipt.head;
    if (typeof head.epoch !== 'string' || !Number.isSafeInteger(head.generation) ||
        head.generation < 0 || !hex(head.hash)) return 'UNKNOWN';
    if (head.epoch !== local.epoch) return 'DIVERGED';
    if (head.generation > local.generation) return 'ROLLED_BACK';
    if (head.generation < local.generation) return 'UNKNOWN';
    return head.hash === local.hash ? 'MATCHED' : 'DIVERGED';
  }

  class MemoryStore {
    constructor(initial, fault = '') {
      this.state = { current: copy(initial), previous: null, blocked: false };
      this.drafts = new Map();
      this.fault = fault;
    }
    async read() { return copy(this.state); }
    async remember(id, value) {
      if (this.fault === 'draft') throw new Error('draft');
      if (this.drafts.has(id)) throw new Error('draft ID already exists');
      this.drafts.set(id, copy(value));
    }
    async recover(id) { return copy(this.drafts.get(id)); }
    async change(edit) {
      const { state, result } = edit(copy(this.state));
      if (state && ['abort', 'quota', 'permission', 'migration'].includes(this.fault)) throw new Error(this.fault);
      if (state) this.state = copy(state);
      return result;
    }
    async readback() {
      if (this.fault === 'readback') throw new Error('readback');
      if (this.fault === 'mismatch') return { ...this.state, current: { ...this.state.current, value: '破損' } };
      return this.read();
    }
  }

  async function save(store, request, options = {}) {
    if (typeof request.id !== 'string' || !request.id || typeof request.value !== 'string' ||
        (request.deleted && request.restore)) return outcome('INVALID_REQUEST');
    const safe = options.defended !== false;
    let draft = 'RETAINED';
    try {
      await store.remember(request.id, request);
    } catch {
      draft = 'MANUAL_REQUIRED';
      if (safe) return outcome('DRAFT_FAILED', { draft, S1: 'NOT_APPLICABLE' });
    }
    let next;
    let committed;
    try {
      const observed = await store.read();
      if (safe && observed.blocked) return outcome('WRITE_BLOCKED', { draft, S1: 'NOT_APPLICABLE' });
      if (safe && !(await valid(observed.current))) {
        await store.change(current => same(current.current, observed.current)
          ? { state: { ...current, blocked: true } } : {});
        return outcome('CORRUPT_STOP', { draft, S1: 'NOT_APPLICABLE' });
      }
      if (safe && options.requireReceipt) {
        const status = freshness(observed.current, options.receipt);
        if (status !== 'MATCHED') return outcome('FRESHNESS_UNCONFIRMED', { draft, freshness: status, S1: 'NOT_APPLICABLE' });
      }
      if (observed.current.generation >= Number.MAX_SAFE_INTEGER) return outcome('GENERATION_EXHAUSTED', { draft, S1: 'NOT_APPLICABLE' });
      const base = safe ? observed.current : (options.unsafeBase ?? observed.current);
      next = await record(base.epoch, base.generation + 1, base.hash, request.deleted ? '' : request.value, Boolean(request.deleted));
      committed = await store.change(actual => {
        if (safe && actual.blocked) return { result: 'WRITE_BLOCKED' };
        if (safe && (!same(actual.current, observed.current) || !same(token(actual.current), request.expected))) {
          return { result: 'CONFLICT' };
        }
        if (safe && actual.current.deleted && !request.deleted && !request.restore) return { result: 'TOMBSTONE' };
        return { state: { ...actual, current: next, previous: actual.current }, result: 'COMMITTED' };
      });
    } catch (error) {
      return outcome('WRITE_FAILED', { draft, S1: 'FAIL', reason: error.name === 'Error' ? error.message : error.name });
    }
    if (committed !== 'COMMITTED') return outcome(committed, { draft, S1: 'NOT_APPLICABLE' });
    if (!safe) return outcome('API_ACCEPTED', { draft, S1: 'PASS', head: token(next) });
    try {
      const readback = await store.readback();
      if (same(readback.current, next) && await valid(readback.current)) {
        return outcome('VERIFIED_AT_READ', { draft, S1: 'PASS', S2: 'PASS', head: token(next) });
      }
      if (readback.current?.parent === next.hash && same(readback.previous, next) && await valid(readback.current)) {
        return outcome('SUPERSEDED', { draft, S1: 'PASS', S2: 'PARTIAL', head: token(next) });
      }
    } catch {
      // A committed write can have an unreadable result.
    }
    try {
      const stopPersisted = await store.change(actual => same(actual.current, next)
        ? { state: { ...actual, blocked: true }, result: true } : { result: actual.blocked });
      return outcome('COMMIT_UNVERIFIED', { draft, S1: 'PASS', S2: 'UNKNOWN', stopPersisted });
    } catch {
      return outcome('COMMIT_UNVERIFIED', { draft, S1: 'PASS', S2: 'UNKNOWN', stopPersisted: false });
    }
  }

  async function packetDecision(packet, current, options = {}) {
    if (!options.online) return 'DEFERRED';
    if (!options.complete || !(await valid(packet))) return 'QUARANTINE_INCOMPLETE';
    if (packet.epoch !== current.epoch) return 'QUARANTINE_EPOCH';
    if (packet.hash === current.hash) return 'DUPLICATE';
    if (packet.generation < current.generation) return 'STALE';
    if (packet.generation === current.generation) return 'QUARANTINE_FORK';
    if (packet.generation !== current.generation + 1) return 'QUARANTINE_GAP';
    if (packet.parent !== current.hash) return 'QUARANTINE_FORK';
    if (current.deleted && !packet.deleted) return 'QUARANTINE_RESURRECTION';
    return 'ACCEPT_NEXT';
  }

  root.SRL = { MemoryStore, copy, freshness, packetDecision, record, save, sha256, token, valid };
})(globalThis);
