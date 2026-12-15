const find = id => document.getElementById(id);
const show = (id, value) => { find(id).textContent = value; };
for (const item of document.querySelectorAll('.interactive')) item.hidden = false;
for (const item of document.querySelectorAll('.static')) item.hidden = true;

let inspector = witnessAdapters.museum('synthetic-ssi');
let order = 0;
let attempt = 1;
const emit = (kind, target = attempt, outcome) => inspector.observe({ kind, order: ++order,
  generation: 7, attempt: target, digest: 'a'.repeat(64), receipt: '合成受領票', outcome });
const phaseLabels = { waiting: '編集内容確定', writing: 'DB書込み中', committed: 'DBトランザクション完了',
  hold: '競合・保存保留', unknown: 'UNKNOWN' };
const evidenceLabels = { readback: '独立読戻し', latest: '最新世代', medium: '別媒体保全', cloud: 'Cloud保全', restored: '別環境復元' };

function state(message) {
  show('event-result', message);
  const { input, current, history } = inspector.snapshot();
  const rows = [current ? `世代${current.generation}　試行${current.attempt}` : '世代　未選択',
    `入力　${{ unknown: 'UNKNOWN', composing: '未確定', confirmed: '確定' }[input]}`,
    `現在　${phaseLabels[current?.phase] ?? 'UNKNOWN'}`,
    `過去の完了　${history ? `試行${history.attempt}` : '未観測'}`,
    `救済候補　${current?.rescue ? 'あり' : '未確認'}`];
  for (const [key, label] of Object.entries(evidenceLabels)) {
    rows.push(`${label}　${{ match: '一致', mismatch: '不一致' }[current?.observations[key]?.outcome] ?? 'UNKNOWN'}`);
  }
  find('ssi-status').replaceChildren(...rows.map(row => { const node = document.createElement('p'); node.textContent = row; return node; }));
}

find('retry').onclick = () => {
  inspector = witnessAdapters.museum('synthetic-ssi');
  order = 0;
  attempt = 1;
  emit('begin'); emit('writing');
  attempt = 2;
  emit('begin'); emit('writing'); emit('completed');
  state(emit('completed', 1) ? '古い応答を受理' : '試行1の遅延完了を拒否。試行2のDB完了を表示。');
};
find('readback').onclick = () => state(emit('readback', attempt, 'match') ? '現在の試行の読戻しを確認。' : '現在のDB完了の確認が必要です。');
find('conflict').onclick = () => {
  if (!emit('conflict')) return state('対象試行を先に実行してください。');
  emit('rescued');
  state('現在の保存保証を保留し、合成救済候補を保持。');
};
find('unknown').onclick = () => state(emit('unknown') ? '現在の状態はUNKNOWN。過去の完了記録を保持。' : '対象試行を先に実行してください。');
state('保存再試行の合成対照を選んでください。');

let media, original, newRecord;
const mediaLabel = { VERIFIED_SIMULATED: '合成保全の照合一致', RESTORED_SIMULATED: '合成隔離復元の照合一致',
  HOLD_ROLLBACK: 'HOLD　保存先が独立台帳より古い', UNKNOWN_WITNESS: 'UNKNOWN　独立台帳に到達できない' };

async function resetMedia() {
  const product = new SaveStateInspector();
  media = new MediaLedger();
  media.add('cloud');
  async function confirm(body) {
    product.edit(body);
    await product.finishSave(product.startSave());
    await product.verifyDb();
    product.copyMirror();
    await product.verifyMirror();
    return product.source();
  }
  await media.backup('cloud', await confirm('合成世代1'));
  original = media.exportMedia();
  newRecord = await confirm('合成世代2');
  show('media-result', '合成　保存先の世代1と独立台帳が一致。');
}

const controls = [...document.querySelectorAll('#media-controls button')];
async function perform(action) {
  for (const control of controls) control.disabled = true;
  try { await action(); }
  catch { show('media-result', 'UNKNOWN　合成処理を確認できません。'); }
  finally { for (const control of controls) control.disabled = false; }
}
const showMedia = result => show('media-result', mediaLabel[result] ?? result);
find('media-new').onclick = () => perform(async () => showMedia(await media.backup('cloud', newRecord)));
find('media-old').onclick = () => perform(async () => { media.loadMedia(structuredClone(original)); showMedia(await media.audit('cloud')); });
find('media-witness').onclick = () => perform(async () => { media.witnessAvailable('cloud', false); showMedia(await media.audit('cloud')); });
find('media-restore').onclick = () => perform(async () => showMedia(await media.restore('cloud', { requiredGeneration: 2 })));
find('media-reset').onclick = () => perform(resetMedia);
perform(resetMedia);
