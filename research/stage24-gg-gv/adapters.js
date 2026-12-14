(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./ssi.js'));
  else root.SaveStateAdapters = factory(root.SaveStateInspector);
})(globalThis, function (ssi) {
  'use strict';

  function make(origin, document) {
    const model = ssi.newInspector(origin, document);
    const emit = (kind, fields) => model.send({ ...fields, kind, origin, document });
    const finish = (kind, write) => emit(kind, write);
    return Object.freeze({
      snapshot: model.snapshot,
      compositionStarted: () => emit('composition-start'),
      compositionCancelled: () => emit('composition-cancel'),
      confirmed: (edit) => emit('input-confirmed', edit),
      writing: (write) => emit('save-start', write),
      transactionCompleted: (write) => finish('save-commit', write),
      transactionAborted: (write) => finish('save-fail', write),
      transactionConflict: (write) => finish('save-conflict', write),
      savedRescue: (receipt) => emit('edits-rescued', receipt),
      observed: (receipt) => emit('evidence', receipt)
    });
  }

  return Object.freeze({
    memoNexus(document) { return make('memo-nexus', document); },
    calculatorMemo(document) { return make('calculator-memo', document); },
    eam(document) { return make('eam', document); },
    museum(document) { return make('museum', document); }
  });
});
