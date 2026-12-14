(function (root) {
  'use strict';

  function once(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  function finished(tx) {
    return new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error ?? new DOMException('Transaction aborted', 'AbortError'));
    });
  }

  async function digest(value) {
    const bytes = new TextEncoder().encode(JSON.stringify(value));
    const hash = await crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join('');
  }

  async function connect(name) {
    const request = indexedDB.open(name, 1);
    request.onupgradeneeded = () => request.result.createObjectStore('lab');
    return once(request);
  }

  async function operation(name, mode, action) {
    const db = await connect(name);
    try {
      const tx = db.transaction('lab', mode, mode === 'readwrite' ? { durability: 'strict' } : {});
      const completion = finished(tx);
      // Attach both handlers immediately so an abort can arrive before an awaited request settles.
      const outcome = (async () => {
        try {
          return await action(tx.objectStore('lab'), tx);
        } catch (error) {
          try { tx.abort(); } catch { /* The transaction has already ended. */ }
          throw error;
        }
      })();
      const [result] = await Promise.all([outcome, completion]);
      return result;
    } finally {
      db.close();
    }
  }

  async function createRun() {
    const run = crypto.randomUUID();
    const name = `srl24-synthetic-cutover-${run}`;
    const write = (action) => operation(name, 'readwrite', action);
    const read = () => operation(name, 'readonly', (store) => once(store.get('state')));
    const source = { id: 'old', generation: 1, body: '合成原稿', attachment: [1, 2, 3] };
    const initial = { active: 'old', banks: { old: source }, stopped: null, epoch: 0, receipt: null };
    await write((store) => once(store.add(initial, 'state')));
    let floor = 0;
    const tickets = new WeakSet();
    const approvals = new WeakSet();

    function update(transform) {
      return write(async (store, tx) => {
        const state = await once(store.get('state'));
        const result = transform(state, tx);
        if (result !== 'ABORT') await once(store.put(state, 'state'));
        return result;
      });
    }

    async function stage(mode) {
      const ticket = await update((state) => {
        const target = mode === 'recover' ? 'recovery' : 'new';
        const current = state.banks[state.active];
        state.stopped = crypto.randomUUID();
        state.banks[target] = { ...current, id: target };
        return { run, epoch: state.epoch, active: state.active, target, stopped: state.stopped,
          current: structuredClone(current), candidate: structuredClone(state.banks[target]) };
      });
      tickets.add(ticket);
      return ticket;
    }

    async function approve(ticket) {
      if (!tickets.delete(ticket)) throw new TypeError('Invalid synthetic ticket');
      const approval = Object.freeze({ ...ticket, current: JSON.stringify(ticket.current),
        candidate: JSON.stringify(ticket.candidate), token: crypto.randomUUID(),
        digest: await digest(ticket), expires: Date.now() + 60_000 });
      approvals.add(approval);
      return approval;
    }

    async function confirm(approval, fault = '') {
      if (!approvals.has(approval)) return 'HOLD_BINDING';
      return update((state, tx) => {
        if (state.epoch < floor) return 'HOLD_FRESHNESS';
        if (approval.run !== run || approval.epoch !== state.epoch || approval.active !== state.active ||
            !state.stopped || approval.stopped !== state.stopped || approval.expires <= Date.now() ||
            JSON.stringify(state.banks[state.active]) !== approval.current ||
            JSON.stringify(state.banks[approval.target]) !== approval.candidate) return 'HOLD_BINDING';
        if (fault === 'abort') {
          tx.abort();
          return 'ABORT';
        }
        state.epoch += 1;
        state.active = approval.target;
        state.receipt = { run, epoch: state.epoch, active: state.active, digest: approval.digest, token: approval.token };
        state.stopped = null;
        return 'COMMITTED';
      }).then((result) => result === 'COMMITTED' && fault === 'lost' ? 'RESPONSE_LOST' : result);
    }

    async function inspect(approval) {
      const state = await read();
      if (state.epoch < floor) return 'HOLD_FRESHNESS';
      const receipt = state.receipt;
      if (state.active !== approval.target || !receipt || receipt.run !== run ||
          receipt.epoch !== state.epoch || receipt.epoch !== approval.epoch + 1 ||
          receipt.active !== state.active || receipt.digest !== approval.digest || receipt.token !== approval.token ||
          JSON.stringify(state.banks[state.active]) !== approval.candidate) return 'HOLD_RECEIPT';
      floor = Math.max(floor, state.epoch);
      return 'READBACK_MATCH';
    }

    function edit(body, bypass = false) {
      return update((state) => {
        if (state.stopped && !bypass) return 'HOLD_STOPPED';
        const note = state.banks[state.active];
        state.banks[state.active] = { ...note, generation: note.generation + 1, body };
        return 'EDITED';
      });
    }

    return { run, stage, approve, confirm, inspect, edit, read, rollback: () => write((s) => once(s.put(initial, 'state'))),
      corruptReceipt: () => update((s) => { s.receipt.digest = 'fault'; }),
      restoreOldZipIntoCandidate: () => update((s) => { s.banks.recovery = { ...source, id: 'recovery' }; }),
      close: () => once(indexedDB.deleteDatabase(name)) };
  }

  async function runScenario(scenario) {
    const lab = await createRun();
    const steps = [];
    const mark = (op, result, expected) => {
      steps.push({ op, result, expected, pass: result === expected });
    };
    try {
      const approval = await lab.approve(await lab.stage('switch'));
      switch (scenario) {
        case 'late':
          mark('参加する書込み', await lab.edit('後着'), 'HOLD_STOPPED');
          mark('停止外からの書込みを注入', await lab.edit('後着を救済', true), 'EDITED');
          mark('確定時の再照合', await lab.confirm(approval), 'HOLD_BINDING');
          mark('新規編集の読戻し', (await lab.read()).banks.old.body, '後着を救済');
          break;
        case 'abort':
          try { mark('確定直前の中止', await lab.confirm(approval, 'abort'), 'AbortError'); }
          catch (error) { mark('確定直前の中止', error.name, 'AbortError'); }
          mark('現在の編集先', (await lab.read()).active, 'old');
          mark('確定票', (await lab.read()).receipt, null);
          mark('再試行', await lab.confirm(approval), 'COMMITTED');
          break;
        case 'lost':
          mark('確定後の応答', await lab.confirm(approval, 'lost'), 'RESPONSE_LOST');
          mark('別接続からの確定票照合', await lab.inspect(approval), 'READBACK_MATCH');
          mark('旧承認の再利用', await lab.confirm(approval), 'HOLD_BINDING');
          break;
        case 'rollback':
          mark('確定', await lab.confirm(approval), 'COMMITTED');
          mark('独立下限の記録を模擬', await lab.inspect(approval), 'READBACK_MATCH');
          await lab.rollback();
          mark('正本と確定票の同時巻き戻り', await lab.inspect(approval), 'HOLD_FRESHNESS');
          break;
        case 'receipt':
          mark('確定', await lab.confirm(approval), 'COMMITTED');
          await lab.corruptReceipt();
          mark('受領票の不一致', await lab.inspect(approval), 'HOLD_RECEIPT');
          break;
        case 'recovery':
          mark('確定', await lab.confirm(approval), 'COMMITTED');
          mark('新版での編集', await lab.edit('新版で追記した内容'), 'EDITED');
          const recovery = await lab.approve(await lab.stage('recover'));
          await lab.restoreOldZipIntoCandidate();
          mark('旧ZIPで再作成した候補を照合', await lab.confirm(recovery), 'HOLD_BINDING');
          const restaged = await lab.approve(await lab.stage('recover'));
          try { mark('復旧途中の中止', await lab.confirm(restaged, 'abort'), 'AbortError'); }
          catch (error) { mark('復旧途中の中止', error.name, 'AbortError'); }
          mark('再照合して別領域へ復旧', await lab.confirm(restaged), 'COMMITTED');
          mark('別接続からの確定票照合', await lab.inspect(restaged), 'READBACK_MATCH');
          mark('新版の追記を保持', (await lab.read()).banks.recovery.body, '新版で追記した内容');
          break;
        case 'concurrent': {
          const results = await Promise.all([lab.confirm(approval), lab.confirm(approval)]);
          mark('同時確定を要求', results.sort().join(', '), 'COMMITTED, HOLD_BINDING');
          mark('別接続からの確定票照合', await lab.inspect(approval), 'READBACK_MATCH');
          break;
        }
        case 'normal':
          mark('確定', await lab.confirm(approval), 'COMMITTED');
          mark('別接続からの確定票照合', await lab.inspect(approval), 'READBACK_MATCH');
          break;
        default: throw new RangeError('Unknown scenario');
      }
      return { run: lab.run, scenario, steps };
    } finally {
      await lab.close();
    }
  }

  root.SrlCutoverLab = Object.freeze({ runScenario, digest, operation });
})(globalThis);
