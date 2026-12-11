(async function () {
  'use strict';
  const { labels, scenario, IndexedStore, record, reconcilePending, save, token } = SRL;
  const get = id => document.getElementById(id);
  function element(tag, text, classname) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (classname) node.className = classname;
    return node;
  }

  const descriptions = {
    VERIFIED_AT_READ: '読戻し一致', API_ACCEPTED: 'API成功のみ', CONFLICT: '競合で拒否',
    WRITE_FAILED: '書込み失敗', COMMIT_UNVERIFIED: '確定後の読戻し不明',
    READBACK_MISMATCH: '読戻し不一致', VERIFICATION_PENDING: '検証待ちのため書込み保留',
    VERIFIED_WRITE_HELD: '読戻し一致・書込み保留', QUARANTINE_LOCAL_CORRUPT: '現用データの破損を隔離',
    WRITE_BLOCKED: '書込み停止', SUPERSEDED: '確認前に後続世代が確定',
    TOMBSTONE: '削除履歴により拒否', FRESHNESS_UNCONFIRMED: '最新性未確立',
    MATCHED: '独立受領票と一致', ROLLED_BACK: '巻き戻り検知', UNKNOWN: '最新性不明',
    UNCHECKED_GENERATION_MATCH: '独立性未確認のまま判定',
    ACCEPT_NEXT: '次の世代を適用', DUPLICATE: '重複を無視', STALE: '旧世代を拒否',
    DEFERRED: '配送を保留', QUARANTINE_INCOMPLETE: '未完了を隔離', QUARANTINE_FORK: '分岐を隔離',
    QUARANTINE_GAP: '欠番を隔離', QUARANTINE_RESURRECTION: '削除復活を隔離',
    UNCONDITIONAL_OVERWRITE: '無条件上書き'
  };
  const explain = key => descriptions[key] ?? key ?? '—';
  const metric = (name, value) => {
    const cell = element('div');
    cell.append(element('dt', name), element('dd', value));
    return cell;
  };
  for (const [value, label] of Object.entries(labels)) {
    const option = element('option', label);
    option.value = value;
    get('example').append(option);
  }
  get('example').value = 'rollback';
  function renderResult(defended, result) {
    const box = element('article', undefined, defended ? 'panel result safe' : 'panel result');
    const record = result.state.current;
    const metrics = element('dl', undefined, 'metrics');
    metrics.append(metric('現在世代', record.generation), metric('書込み停止', result.state.blocked ? '停止' : result.state.pending ? '検証待ち' : '継続'),
      metric('現在の原稿', record.deleted ? '削除済み' : record.value),
      metric('最後の処理', explain(result.log.at(-1)?.status)));
    const log = element('ol');
    for (const item of result.log) {
      const phases = item.S1 ? ` · API ${item.S1} / 読戻し ${item.S2}` : '';
      const freshness = item.freshness ? ` · ${explain(item.freshness)}` : '';
      const integrity = item.integrity !== undefined ? ` · SHA-256 ${item.integrity ? '一致' : '不一致'}` : '';
      log.append(element('li', [item.action, explain(item.status), phases, freshness, integrity].join(' ')));
    }
    box.append(element('h3', defended ? '防御あり' : '防御なし'), metrics, log,
      element('p', result.recovered ? `原稿の救済候補 — ${result.recovered.value}` : '原稿の救済候補 — なし', 'draft'));
    return box;
  }
  async function run() {
    const button = get('run');
    button.disabled = true;
    const experiment = get('example').value;
    try {
      const [safe, unsafe] = await Promise.all([scenario(experiment), scenario(experiment, false)]);
      get('results').replaceChildren(renderResult(true, safe), renderResult(false, unsafe));
      get('run-status').textContent = `${labels[experiment]}の比較結果を表示しました。`;
    } catch (error) {
      get('run-status').textContent = error.message;
    } finally {
      button.disabled = false;
    }
  }
  get('run').addEventListener('click', run);

  for (const item of SRL_PORTAL.contract.checks) {
    get('contract-items').append(element('dt', `${item.id} · ${item.label}`), element('dd', item.evidence));
  }
  for (const item of SRL_PORTAL.topics) get('topics').append(element('li', `${item.id} · ${item.title} · ${item.priority}`));
  for (const [label, uri] of SRL_PORTAL.links) {
    const li = element('li');
    const a = element('a', label);
    a.href = uri;
    li.append(a);
    get('evidence-links').append(li);
  }
  get('version').textContent = SRL_PORTAL.version;

  let store;
  let expected;
  let lastDraft;
  const report = (message, phase) => {
    get('tab-status').textContent = message;
    get('tab-state').textContent = phase;
    get('tab-history').textContent = `${get('tab-history').textContent}${phase} · ${message}\n`.slice(-3000);
  };
  async function getStore() {
    if (location.protocol === 'file:') throw new Error('この試験はlocalhostまたはHTTPSで開いてください。');
    store ??= await IndexedStore.open(await record('indexeddb-synthetic', 0, null, '初期データ'));
    return store;
  }
  get('tab-load').addEventListener('click', async () => {
    try {
      const current = (await (await getStore()).read()).current;
      expected = token(current);
      get('tab-gen').textContent = expected.generation;
      report(`現在の保存本文 — ${current.value}`, '読込み完了');
    } catch (error) { report(error.message, '未確認'); }
  });
  get('tab-form').addEventListener('submit', async event => {
    event.preventDefault();
    if (!expected) { report('先に世代を読み込んでください。', '未開始'); return; }
    get('tab-save').disabled = true;
    try {
      lastDraft = crypto.randomUUID();
      sessionStorage.setItem('srl:last-draft', lastDraft);
      const result = await save(await getStore(), { id: lastDraft, expected, value: get('tab-value').value });
      report(`S1 ${result.S1} / S2 ${result.S2} / 原稿 ${result.draft ?? '未確認'}`, explain(result.status));
      if (result.S1 === 'PASS' && result.head && result.status !== 'VERIFIED_AT_READ') {
        sessionStorage.setItem('srl:held-head', JSON.stringify(result.head));
      }
      if (result.status === 'VERIFIED_AT_READ') {
        sessionStorage.removeItem('srl:held-head');
        expected = result.head;
        get('tab-gen').textContent = expected.generation;
      }
    } catch (error) { report(error.message, '失敗'); }
    finally { get('tab-save').disabled = false; }
  });
  get('tab-recover').addEventListener('click', async () => {
    try {
      const id = lastDraft ?? sessionStorage.getItem('srl:last-draft');
      const draft = id && await (await getStore()).recover(id);
      if (!draft) { report('このタブに救済原稿がありません。', '未取得'); return; }
      get('tab-value').value = draft.value;
      report('原稿を入力欄に戻しました。', '救済完了');
    } catch (error) { report(error.message, '失敗'); }
  });
  get('tab-verify').addEventListener('click', async () => {
    try {
      const receipt = JSON.parse(sessionStorage.getItem('srl:held-head'));
      if (!receipt || !await reconcilePending(await getStore(), receipt)) {
        report('照合票がないか、現在のデータを照合できません。原稿は回収できます。', '書込み保留');
        return;
      }
      expected = receipt;
      get('tab-gen').textContent = expected.generation;
      sessionStorage.removeItem('srl:held-head');
      report('以前の操作結果と読み直した保存内容が一致しました。', '保留を解除');
    } catch (error) { report(error.message, '書込み保留'); }
  });
  await run();
})();
