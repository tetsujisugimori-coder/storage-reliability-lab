(function (root) {
  'use strict';
  const { MemoryStore, freshness, packetDecision, record, save, token, valid } = root.SRL;
  const labels = {
    normal: '通常保存', tabs: '複数タブの同時編集', stale: '古いデータによる上書き',
    order: '非同期保存の順序逆転', cas: '同世代異内容とCAS', atomic: '中断とアトミック保存',
    rollback: '保存領域全体の巻き戻り', joint: '保存領域と受領票の同時巻き戻り',
    legacy: '旧版アプリの書込み', deletion: '削除済みデータの復活',
    draft: '保存失敗と原稿救済', falseSuccess: '保存成功の誤表示',
    cloud: 'クラウド同期の順序・重複・欠番'
  };

  async function scenario(kind, defended = true, injectedFault = '') {
    const log = [];
    const initial = await record('synthetic-v1', 0, null, '初期原稿');
    const store = new MemoryStore(initial);
    const write = async (id, base, value, flags = {}) => {
      const response = await save(store, { id, expected: token(base), value, ...flags }, { defended });
      log.push({ action: id, ...response });
      return response;
    };
    const current = async () => (await store.read()).current;
    const read = async () => {
      const state = await store.read();
      return { state, log, recovered: await store.recover('B') };
    };

    if (kind === 'normal') await write('A', initial, '保存した原稿');
    if (['tabs', 'stale', 'cas'].includes(kind)) {
      await write('A', initial, '先に確定した原稿');
      let base = initial;
      if (kind === 'cas') base = await record(initial.epoch, 1, initial.hash, '分岐した原稿');
      await write('B', base, '別の原稿');
    }
    if (kind === 'order') {
      let release;
      const gate = new Promise(resolve => { release = resolve; });
      const late = (async () => {
        log.push({ action: 'Bが旧世代を取得し、非同期処理を開始' });
        await gate;
        await write('B', initial, '別の原稿');
      })();
      try {
        await write('A', initial, '先に確定した原稿');
      } finally {
        release();
      }
      await late;
    }
    if (kind === 'atomic' || kind === 'draft' || kind === 'falseSuccess') {
      store.fault = injectedFault || { atomic: 'abort', draft: 'quota', falseSuccess: 'mismatch' }[kind];
      const result = await write('B', initial, '救済対象の原稿');
      if (kind === 'draft' && !defended && result.S1 === 'FAIL') store.drafts.delete('B');
      if (kind === 'falseSuccess') {
        store.fault = '';
        const base = await current();
        if (defended) await write('停止確認', base, '追記');
      }
    }
    if (kind === 'rollback' || kind === 'joint') {
      const snapshot = await store.read();
      await write('A', initial, '新しい原稿');
      const latest = token(await current());
      store.state = snapshot;
      const receipt = { available: true, independent: kind === 'rollback', head: kind === 'rollback' ? latest : token(initial) };
      log.push({ action: 'スナップショット復元', integrity: await valid(await current()),
        status: defended ? freshness(await current(), receipt) : 'UNCHECKED_GENERATION_MATCH' });
      const result = await save(store, { id: 'B', expected: token(initial), value: '復元後の原稿' },
        { defended, requireReceipt: true, receipt });
      log.push({ action: '書込み再開', ...result });
    }
    if (kind === 'legacy') {
      await write('A', initial, '新版で保存');
      if (defended) {
        const legacyStore = new MemoryStore(initial);
        const result = await save(legacyStore, { id: '旧版', value: '旧版原稿' }, { defended: false });
        log.push({ action: '旧版を別保存領域に隔離', status: result.status, isolated: true });
      } else {
        const result = await save(store, { id: '旧版', value: '旧版原稿' }, { defended: false, unsafeBase: initial });
        log.push({ action: '旧版が同じ保存領域を更新', status: result.status, isolated: false });
      }
    }
    if (kind === 'deletion') {
      await write('A', initial, '', { deleted: true });
      await write('B', await current(), initial.value);
    }
    if (kind === 'cloud') {
      const one = await record(initial.epoch, 1, initial.hash, '端末Aの変更');
      const two = await record(initial.epoch, 2, one.hash, '', true);
      const fork = await record(initial.epoch, 2, one.hash, '端末Bの競合');
      const three = await record(initial.epoch, 3, two.hash, '古い内容の復活');
      const deliveries = [
        ['オフライン', one, false, true], ['逆順・欠番', two, true, true],
        ['中断された配送', one, true, false], ['配送の再開', one, true, true],
        ['重複配送', one, true, true], ['削除', two, true, true],
        ['同世代の競合ファイル', fork, true, true], ['旧版再配送', one, true, true],
        ['削除後の更新', three, true, true]
      ];
      for (const [action, packet, online, complete] of deliveries) {
        const status = defended ? await packetDecision(packet, await current(), { online, complete })
          : online ? 'UNCONDITIONAL_OVERWRITE' : 'DEFERRED';
        if (['ACCEPT_NEXT', 'UNCONDITIONAL_OVERWRITE'].includes(status)) store.state.current = packet;
        log.push({ action, status, generation: (await current()).generation });
      }
    }
    return read();
  }
  root.SRL.labels = labels;
  root.SRL.scenario = scenario;
})(globalThis);
