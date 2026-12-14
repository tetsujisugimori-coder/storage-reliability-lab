(function () {
  'use strict';
  const find = (id) => document.getElementById(id);
  const show = (id, text) => { find(id).textContent = text; };
  if (!globalThis.indexedDB || !globalThis.crypto?.subtle) return;
  for (const element of document.querySelectorAll('.interactive')) element.hidden = false;
  find('static-notice').hidden = true;

  const input = find('draft-input');
  const runId = crypto.randomUUID();
  const documentId = 'synthetic-ssi';
  const database = `srl24-synthetic-ssi-${runId}`;
  const { digest, operation } = SrlCutoverLab;
  const model = SaveStateAdapters.museum(documentId);
  let draft = null;
  let seen = '';
  let serial = 0;
  let editOrder = 0;
  let attempt = 0;
  let evidenceOrder = 0;
  let beforeComposition = '';
  let endingComposition = false;
  let pendingDigest = false;
  let busy = false;

  function redraw() {
    const state = model.snapshot();
    const view = SaveStateInspector.view(state);
    show('input-state', view.input);
    show('save-state', view.saving);
    show('db-generation', view.generation ?? '未確認');
    show('rescue-state', view.rescue);
    const list = find('evidence-list');
    list.replaceChildren();
    for (const line of view.evidence) {
      const term = document.createElement('dt');
      const desc = document.createElement('dd');
      term.textContent = line.label;
      const outcome = { unknown: '未確認', match: '一致', mismatch: '不一致' }[line.outcome];
      desc.textContent = line.receipt ? `${outcome} · ${line.observer} · ${line.receipt}` : outcome;
      list.append(term, desc);
    }
    const editable = !busy && (!['failed', 'conflict'].includes(state.phase) || state.rescue);
    input.readOnly = !editable;
    for (const button of document.querySelectorAll('[data-save]')) {
      button.disabled = busy || pendingDigest || state.composing || !['waiting', 'failed'].includes(state.phase);
    }
    find('verify-db').disabled = busy || state.phase !== 'committed';
    find('rescue-edit').disabled = busy || !['failed', 'conflict'].includes(state.phase) || Boolean(state.rescue);
  }

  async function acceptInput(endsComposition = false) {
    if (input.value === seen) {
      serial += 1;
      pendingDigest = false;
      if (endsComposition) {
        model.compositionCancelled();
        endingComposition = false;
      }
      redraw();
      return;
    }
    const body = input.value;
    const request = ++serial;
    pendingDigest = true;
    redraw();
    try {
      const hash = await digest(body);
      if (request !== serial) return;
      const state = model.snapshot();
      const edit = ++editOrder;
      const generation = (state.committed?.generation ?? 0) + 1;
      if (model.confirmed({ edit, generation, digest: hash, endsComposition })) {
        seen = body;
        draft = { body, edit, record: SaveStateInspector.identity(documentId, generation, hash) };
      }
    } catch {
      show('input-feedback', '入力指紋の計算に失敗しました。');
    } finally {
      if (request === serial) {
        pendingDigest = false;
        endingComposition = false;
        redraw();
      }
    }
  }

  input.addEventListener('compositionstart', () => {
    serial += 1;
    pendingDigest = false;
    endingComposition = false;
    beforeComposition = input.value;
    model.compositionStarted();
    redraw();
  });
  input.addEventListener('compositionend', () => {
    if (input.value === beforeComposition) {
      model.compositionCancelled();
      acceptInput();
    } else {
      endingComposition = true;
      acceptInput(true);
    }
    redraw();
  });
  input.addEventListener('input', (event) => {
    if (event.isComposing || (model.snapshot().composing && !endingComposition)) return;
    acceptInput(endingComposition);
  });

  const save = async (fault) => {
    if (!draft || busy) return;
    const work = { edit: draft.edit, record: draft.record, attempt: ++attempt,
      receipt: `IDB-${attempt}` };
    if (!model.writing(work)) return;
    busy = true;
    redraw();
    try {
      // Yield for a frame so the deliberate fault controls expose the in-progress state.
      await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve, 0)));
      let conflict = false;
      try {
        await operation(database, 'readwrite', (store, tx) => {
          const lookup = store.get('note');
          lookup.onsuccess = () => {
            conflict = (lookup.result?.record.generation ?? 0) !== draft.record.generation - 1 || fault === 'conflict';
            if (conflict || fault === 'abort') tx.abort();
            else store.put({ body: draft.body, record: draft.record }, 'note');
          };
        });
        model.transactionCompleted(work);
      } catch {
        if (conflict) model.transactionConflict(work);
        else model.transactionAborted(work);
      }
    } finally {
      busy = false;
      redraw();
    }
  };
  for (const button of document.querySelectorAll('[data-save]')) {
    button.addEventListener('click', () => save(button.dataset.save));
  }

  find('verify-db').addEventListener('click', async () => {
    const record = model.snapshot().committed;
    busy = true;
    redraw();
    try {
      const stored = await operation(database, 'readonly', (store) => {
        return new Promise((resolve, reject) => {
          const request = store.get('note');
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
      });
      const match = SaveStateInspector.same(stored?.record, record) && await digest(stored.body) === record.digest;
      const sequence = ++evidenceOrder;
      model.observed({ slot: 'readback', record, sequence, outcome: match ? 'match' : 'mismatch',
        receipt: `READ-${sequence}`, observer: '研究室の別DB接続' });
    } catch {
      show('input-feedback', 'DBを読み戻せませんでした。');
    } finally {
      busy = false;
      redraw();
    }
  });

  find('rescue-edit').addEventListener('click', async () => {
    if (!draft) return;
    busy = true;
    redraw();
    try {
      const receipt = `RESCUE-${crypto.randomUUID()}`;
      await operation(database, 'readwrite', (store) => { store.add(draft, receipt); });
      model.savedRescue({ record: draft.record, receipt });
    } catch {
      show('input-feedback', '編集内容を別保存できませんでした。');
    } finally {
      busy = false;
      redraw();
    }
  });

  find('delta-run').addEventListener('click', async () => {
    const type = find('delta-choice').value;
    const result = {
      same: `添付バイトのSHA-256は${await digest([1, 2]) === await digest([2, 1]) ? '一致' : '不一致'}。サイズは同じ。`,
      conflict: '同一ID・同一revisionで内容が異なるため、候補を両方保持。',
      missing: '第2候補にIDと削除記録が見つからないため、消失理由は未確認。',
      deleted: '第2候補に削除記録あり。記録の由来と最新世代は別途照合。'
    }[type];
    show('delta-result', `${result}　最新世代は未確認。`);
  });

  let draftRescueId = null;
  find('draft-choices').addEventListener('click', (event) => {
    const decision = event.target.dataset.draft;
    if (!decision) return;
    if (decision === 'separate') {
      draftRescueId ??= `synthetic-${crypto.randomUUID()}`;
      event.target.disabled = true;
    }
    const item = document.createElement('li');
    const message = { separate: `別原稿への救済候補 ${draftRescueId}`,
      proposed: '反映候補として記録。元原稿IDの照合待ち。', hold: '所有者の判断まで保留。',
      rejected: '採用を却下。下書きと履歴を保持。' }[decision];
    item.textContent = `${new Date().toLocaleTimeString('ja-JP')}　${message}`;
    find('draft-history').append(item);
  });

  async function showScenario(button, scenario, target) {
    button.disabled = true;
    show(target, '合成IndexedDBで試験中');
    try {
      const result = await SrlCutoverLab.runScenario(scenario);
      show(target, result.steps.map((step) => `${step.pass ? 'PASS' : 'FAIL'}　${step.op}　${step.result}`).join('\n'));
    } catch (error) {
      show(target, `試験中断　${error.name}`);
    } finally {
      button.disabled = false;
    }
  }

  find('switch-run').addEventListener('click', (event) => showScenario(event.currentTarget, find('switch-case').value, 'switch-result'));
  find('rollback-run').addEventListener('click', (event) => showScenario(event.currentTarget, 'rollback', 'rollback-result'));
  redraw();
})();
