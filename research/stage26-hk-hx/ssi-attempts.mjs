const evidenceKinds = new Set(['readback', 'latest', 'medium', 'cloud', 'restored']);
const origins = new Set(['memo-nexus', 'calculator-memo', 'eam', 'museum']);
const isCounter = value => Number.isSafeInteger(value) && value > 0;
const isDigest = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const hasProof = event => typeof event.receipt === 'string' && event.receipt !== '';

export function createSaveInspector(origin, document) {
  if (!origins.has(origin) || typeof document !== 'string' || !document) throw new TypeError('Unknown SSI scope');
  let input = 'unknown';
  let current = null;
  let history = null;
  let observationOrder = 0;

  function accept(event) {
    if (event.origin !== origin || event.document !== document || !isCounter(event.order) ||
        event.order <= observationOrder) return false;
    const accepted = transition(event);
    if (accepted) observationOrder = event.order;
    return accepted;
  }

  function transition(event) {
    if (event.kind === 'input-composing') { input = 'composing'; return true; }
    if (event.kind === 'input-cancelled') {
      if (input !== 'composing') return false;
      input = current ? 'confirmed' : 'unknown';
      return true;
    }
    if (event.kind === 'begin') {
      if (!isCounter(event.generation) || !isCounter(event.attempt) || !isDigest(event.digest)) return false;
      if (current && (event.generation < current.generation || (event.generation === current.generation &&
          (event.attempt <= current.attempt || event.digest !== current.digest)))) return false;
      current = { generation: event.generation, attempt: event.attempt, digest: event.digest,
        phase: 'waiting', observations: {}, rescue: null };
      input = 'confirmed';
      return true;
    }
    if (!current || current.generation !== event.generation || current.attempt !== event.attempt ||
        current.digest !== event.digest) return false;
    if (event.kind === 'writing' && current.phase === 'waiting' && input === 'confirmed') {
      current.phase = 'writing';
      return true;
    }
    if (event.kind === 'completed' && current.phase === 'writing' && hasProof(event)) {
      current.phase = 'committed';
      history = { generation: event.generation, attempt: event.attempt, digest: event.digest, receipt: event.receipt };
      return true;
    }
    if (event.kind === 'conflict' && ['writing', 'committed'].includes(current.phase) && hasProof(event)) {
      current.phase = 'hold';
      current.observations = {};
      return true;
    }
    if (event.kind === 'failed' && current.phase === 'writing' && hasProof(event)) {
      current.phase = 'hold';
      return true;
    }
    if (event.kind === 'unknown' && hasProof(event)) {
      current.phase = 'unknown';
      current.observations = {};
      return true;
    }
    if (event.kind === 'rescued' && ['hold', 'unknown'].includes(current.phase) && hasProof(event)) {
      current.rescue = event.receipt;
      return true;
    }
    if (evidenceKinds.has(event.kind) && current.phase === 'committed' && hasProof(event) &&
        ['match', 'mismatch'].includes(event.outcome)) {
      current.observations[event.kind] = { outcome: event.outcome, order: event.order, receipt: event.receipt };
      return true;
    }
    return false;
  }

  return Object.freeze({ accept, snapshot: () => structuredClone({ origin, document, input, current, history, observationOrder }) });
}

export const witnessAdapters = Object.freeze(Object.fromEntries([...origins].map(origin => [origin, (document) => {
  const inspector = createSaveInspector(origin, document);
  return Object.freeze({
    observe: event => inspector.accept({ ...event, origin, document }), snapshot: inspector.snapshot
  });
}])));
