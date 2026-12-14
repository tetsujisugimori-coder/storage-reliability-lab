(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SaveStateInspector = factory();
})(globalThis, function () {
  'use strict';

  const evidenceSlots = ['readback', 'latest', 'physical', 'cloud', 'restore'];
  const labels = {
    readback: '独立読戻し一致', latest: '最新世代確認', physical: '物理媒体への保全',
    cloud: 'Cloudへの保全', restore: '別環境での復元確認'
  };
  const unsettled = new Set(['waiting', 'saving', 'failed', 'conflict', 'committed']);
  const allowedOrigins = new Set(['memo-nexus', 'calculator-memo', 'eam', 'museum']);
  const present = (value) => typeof value === 'string' && value.length > 0;
  const isDigest = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
  const same = (a, b) => Boolean(a && b && a.document === b.document &&
    a.generation === b.generation && a.digest === b.digest);

  function identity(document, generation, digest) {
    if (!present(document) || !Number.isSafeInteger(generation) || generation < 0 || !isDigest(digest)) {
      throw new TypeError('Invalid record identity');
    }
    return Object.freeze({ document, generation, digest });
  }

  function newInspector(origin, document) {
    if (!allowedOrigins.has(origin) || !present(document)) throw new TypeError('Invalid scope');
    let value = {
      origin, document, composing: false, edit: 0, candidate: null, phase: 'unobserved',
      attempt: null, committed: null, savedProof: null, rescue: null, observations: {}
    };

    function update(patch) {
      value = { ...value, ...patch };
      return true;
    }

    function send(event) {
      if (event.origin !== origin || event.document !== document) return false;
      switch (event.kind) {
        case 'composition-start':
          return value.composing ? false : update({ composing: true });
        case 'composition-cancel':
          return value.composing ? update({ composing: false }) : false;
        case 'input-confirmed': {
          if (!Number.isSafeInteger(event.edit) || event.edit <= value.edit ||
              (value.composing && event.endsComposition !== true)) return false;
          if (value.phase === 'saving' || (['failed', 'conflict'].includes(value.phase) && !value.rescue)) return false;
          const candidate = identity(document, event.generation, event.digest);
          if (value.committed && (same(candidate, value.committed) ||
              candidate.generation <= value.committed.generation)) return false;
          return update({ composing: false, edit: event.edit, candidate, phase: 'waiting',
            attempt: null, rescue: null, observations: {} });
        }
        case 'save-start':
          return !value.composing && ['waiting', 'failed'].includes(value.phase) &&
            value.edit === event.edit && Number.isSafeInteger(event.attempt) &&
            event.attempt > (value.attempt ?? 0) && same(value.candidate, event.record) &&
            update({ attempt: event.attempt, phase: 'saving' });
        case 'save-commit':
        case 'save-fail':
        case 'save-conflict': {
          if (value.phase !== 'saving' || event.edit !== value.edit || value.attempt !== event.attempt ||
              !same(value.candidate, event.record) || !present(event.receipt)) return false;
          if (event.kind === 'save-commit') {
            return update({ phase: 'committed', committed: value.candidate,
              savedProof: { outcome: event.kind, receipt: event.receipt }, observations: {}, rescue: null });
          }
          return update({ phase: event.kind === 'save-fail' ? 'failed' : 'conflict',
            savedProof: { outcome: event.kind, receipt: event.receipt } });
        }
        case 'edits-rescued':
          return (value.phase === 'failed' || value.phase === 'conflict') &&
            same(value.candidate, event.record) && present(event.receipt) &&
            update({ rescue: { receipt: event.receipt } });
        case 'evidence': {
          if (!evidenceSlots.includes(event.slot) || !same(value.committed, event.record) ||
              value.phase !== 'committed' || !present(event.receipt) || !present(event.observer) ||
              !['match', 'mismatch'].includes(event.outcome)) return false;
          const previous = value.observations[event.slot];
          if (!Number.isSafeInteger(event.sequence) || event.sequence <= (previous?.sequence ?? 0)) return false;
          const evidence = { observer: event.observer, receipt: event.receipt,
            outcome: event.outcome, sequence: event.sequence };
          return update({ observations: { ...value.observations, [event.slot]: evidence } });
        }
        default:
          return false;
      }
    }

    return { send, snapshot: () => structuredClone(value) };
  }

  function view(state) {
    const phase = unsettled.has(state.phase) ? state.phase : 'unobserved';
    return {
      input: state.composing ? '入力途中（変換中）' : state.edit ? '入力確定' : '入力未観測',
      saving: { waiting: '保存待ち', saving: '保存処理中', failed: '保存失敗',
        conflict: '世代競合', committed: 'DB確定', unobserved: '保存状態未観測' }[phase],
      rescue: state.rescue ? '編集内容救済・受領票あり' : '救済未確認',
      generation: state.committed?.generation ?? null,
      evidence: evidenceSlots.map((slot) => ({ slot, label: labels[slot],
        outcome: state.observations[slot]?.outcome ?? 'unknown',
        receipt: state.observations[slot]?.receipt ?? null,
        observer: state.observations[slot]?.observer ?? null }))
    };
  }

  return Object.freeze({ newInspector, identity, same, view });
});
