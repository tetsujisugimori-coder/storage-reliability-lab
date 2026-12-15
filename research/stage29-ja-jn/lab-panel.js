(() => {
  const state = { committed: 1, mirror: 1, readback: 1, attempt: 0, queue: '待機', archive: null, restore: '未試験' };
  const set = (id, value) => { document.getElementById(id).textContent = value; };
  function show(message) {
    set('lab-queue', state.queue);
    set('lab-db', `世代${state.committed} / 世代${state.mirror}`);
    set('lab-witness', `世代${state.readback}を確認`);
    set('lab-zip', state.archive === null ? '未取得' : `世代${state.archive}の退避候補`);
    set('lab-restore', state.restore);
    set('lab-result', message);
  }
  const cases = {
    start() {
      state.attempt += 1;
      state.queue = `試行${state.attempt} 待ち`;
      show('キューに入りました。DBと読戻しの世代はそのままです。');
    },
    request() {
      if (!state.queue.endsWith('待ち')) return show('先に保存を待たせてください。');
      state.queue = `試行${state.attempt} 要求成功・未確定`;
      show('書込み要求の成功を受け取りました。トランザクション完了はまだです。');
    },
    abort() {
      if (!state.queue.endsWith('未確定')) return show('書込み要求を受理した後で試してください。');
      state.queue = `試行${state.attempt} 中断`;
      show('要求が成功していても、中断後の正本は以前の世代です。');
    },
    commit() {
      if (!state.queue.endsWith('未確定')) return show('書込み要求を受理した後で試してください。');
      state.committed += 1;
      state.readback = state.committed;
      state.queue = `試行${state.attempt} DB確定`;
      show('トランザクションが完了し、別接続の読戻しで一致しました。');
    },
    mirror() {
      state.mirror = Math.max(1, state.committed - 1);
      show(state.readback === state.mirror ? '比較した世代は一致しています。' : 'ミラーがDBより古い状態です。');
    },
    zip() {
      state.archive = state.committed;
      state.restore = '未試験';
      show('この世代は退避候補です。完全削除履歴や未保存原稿の収録は別に確認します。');
    },
    restore() {
      if (state.archive === null) return show('先に標準ZIPを保全してください。');
      state.restore = '通常取り込み HOLD・隔離救済を検討';
      show('保存先に対応する削除履歴と照合票が必要です。元のZIPは保持します。');
    }
  };
  document.querySelector('#idb-study .controls').addEventListener('click', event => {
    const name = event.target.closest('button')?.dataset.case;
    if (name && Object.hasOwn(cases, name)) cases[name]();
  });
})();
