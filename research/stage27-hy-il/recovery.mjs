// Synthetic banks in one IndexedDB. An IDB abort models interruption, not physical power loss.
function request(job) {
  return new Promise((resolve, reject) => {
    job.onsuccess = () => resolve(job.result);
    job.onerror = () => reject(job.error);
  });
}

async function operate(name, mode, action) {
  const opening = indexedDB.open(name, 1);
  opening.onupgradeneeded = () => opening.result.createObjectStore('lab');
  const db = await request(opening);
  try {
    const tx = db.transaction('lab', mode, mode === 'readwrite' ? { durability: 'strict' } : {});
    const completion = new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error ?? new DOMException('Interrupted transaction', 'AbortError'));
    });
    const processing = Promise.resolve().then(() => action(tx.objectStore('lab'), tx)).catch(error => {
      try { tx.abort(); } catch { /* The failed transaction has already ended. */ }
      throw error;
    });
    const [result] = await Promise.all([processing, completion]);
    return result;
  } finally { db.close(); }
}

export async function runRecovery(scenario) {
  const name = `srl27-synthetic-recovery-${crypto.randomUUID()}`;
  const write = action => operate(name, 'readwrite', action);
  const read = () => operate(name, 'readonly', store => request(store.get('state')));
  const pre = { active: 'new', old: { generation: 1, body: 'A' },
    new: { generation: 2, body: 'A + 新版追記', conflicts: ['競合候補 A', '競合候補 B'], attachment: [4, 5, 6] }, receipt: null };
  await write(store => request(store.add(pre, 'state')));
  const checks = [];
  const check = (label, observed, expected) => checks.push({ label, observed, expected, pass: observed === expected });
  let expected = structuredClone(pre.new);

  async function commit(snapshot, fault) {
    const result = await write(async (store, tx) => {
      const state = await request(store.get('state'));
      if (state.active !== 'new' || JSON.stringify(state.new) !== JSON.stringify(snapshot)) return 'HOLD_CHANGED';
      state.recovery = structuredClone(snapshot);
      state.active = 'recovery';
      state.receipt = { active: state.active, generation: snapshot.generation, contents: JSON.stringify(snapshot) };
      await request(store.put(state, 'state'));
      if (fault === 'abort') tx.abort();
      return 'COMMITTED';
    });
    return fault === 'lost' && result === 'COMMITTED' ? 'RESPONSE_LOST' : result;
  }

  try {
    if (scenario === 'abort') {
      try { check('確定前の中断', await commit(expected, 'abort'), 'AbortError'); }
      catch (error) { check('確定前の中断', error.name, 'AbortError'); }
      const local = await read();
      check('新領域のまま・受領票なし', local.active === 'new' && local.receipt === null, true);
    } else if (scenario === 'late') {
      await write(async store => {
        const state = await request(store.get('state'));
        state.new.body += ' + 追加編集';
        state.new.generation += 1;
        return request(store.put(state, 'state'));
      });
      check('照合後の変更を拒否', await commit(expected), 'HOLD_CHANGED');
      expected = (await read()).new;
      check('追加編集保持', expected.body.endsWith('追加編集'), true);
    }
    check('別バンク確定', await commit(expected, scenario === 'lost' ? 'lost' : ''),
      scenario === 'lost' ? 'RESPONSE_LOST' : 'COMMITTED');
    const state = await read();
    check('別接続で復元先と受領票が一致', state.active === 'recovery' &&
      state.receipt?.contents === JSON.stringify(expected) && state.receipt?.active === 'recovery', true);
    check('新版追記・添付・競合候補の両方を保持', JSON.stringify(state.recovery) === JSON.stringify(expected), true);
    check('旧バンクの内容を維持', JSON.stringify(state.old) === JSON.stringify(pre.old), true);
    return { scenario, checks };
  } finally { await request(indexedDB.deleteDatabase(name)); }
}
