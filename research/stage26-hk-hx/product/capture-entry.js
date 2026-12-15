/* Isolated Stage 26 adapter. The runner supplies a fresh loopback origin and test database identity. */
(() => {
  'use strict';

  function assertFixture({ origin, pathname, dbName }) {
    if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin) || location.origin !== origin ||
        location.pathname !== pathname || !pathname.startsWith('/__memo_daily_trial__/') ||
        typeof db === 'undefined' || db.name !== dbName || !/^memo-nexus-/.test(dbName)) {
      throw new Error('SYNTHETIC_SCOPE_REQUIRED');
    }
  }

  function observe(scope) {
    assertFixture(scope);
    const id = currentId;
    const note = id ? notes.find(candidate => candidate.id === id) : null;
    const queue = Array.from(new Set([id, ...notes.map(candidate => candidate.id), ...noteLiveDrafts.keys()])).filter(Boolean);
    return {
      coverage: 'local-tab-and-mirror',
      mirror: localStorage.getItem(DRAFT_STORAGE_KEY),
      editor: note ? { id, title: titleInput.value, body: editor.value, composing: isNoteEditorComposing(id),
        revision: Number.isSafeInteger(note.revision) && note.revision >= 0 ? note.revision : null } : null,
      liveDrafts: Array.from(noteLiveDrafts, ([draftId, draft]) => ({
        id: draftId, title: draft.title, body: draft.body, revision: draft.revision
      })),
      pendingSave: queue.map(noteId => {
        const state = noteSaveFoundation.getState(noteId);
        return {
          noteId, scheduled: Boolean(saveTimer && scheduledSaveNoteId === noteId),
          dirty: state?.dirty ?? null, activeRevision: state?.activeRevision ?? null,
          pendingRevision: state?.pendingRevision ?? null, status: state?.status ?? null
        };
      }).filter(state => state.scheduled || state.dirty || state.activeRevision !== null || state.pendingRevision !== null),
      pendingAttachments: Array.from(pendingAttachmentAdditions, ([noteId, count]) => ({ noteId, count })),
      saveState: browserSaveStatusBtn.dataset.state || saveStatusState || 'unknown'
    };
  }

  function capture(scope, signal) {
    assertFixture(scope);
    return MemoNexusSrlReadonlySnapshot.acquire({ db, signal, observe: () => observe(scope),
      attachmentReferences: extractAttachmentReferenceIds });
  }

  globalThis.Srl26Capture = Object.freeze({ observe, capture });
})();
