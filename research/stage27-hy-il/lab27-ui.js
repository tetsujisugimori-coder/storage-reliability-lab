const resultLabels = { UNKNOWN: 'UNKNOWN', HOLD_ROLLBACK: 'HOLD　巻き戻り', HOLD_CONFLICT: 'HOLD　競合',
  HOLD_UNANCHORED: 'HOLD　未照合の世代', FLOOR_MATCH_LATER_WRITES_UNKNOWN: '下限一致・後着はUNKNOWN',
  MATCH_AT_TEST_BOUNDARY: '試験の停止境界内で下限一致' };

async function abaReport(scenario) {
  const a = await linkEntry({ document: 'synthetic', generation: 1, digest: await digest('A') });
  const b = await linkEntry({ document: 'synthetic', generation: 2, digest: await digest('B') }, a);
  const a2 = await linkEntry({ document: 'synthetic', generation: 3, digest: await digest('A') }, b);
  const witness = await verifyHistory([a, b, a2]);
  const rolledBack = scenario === 'rollback' || scenario === 'missing';
  const last = rolledBack ? a : a2;
  const result = assess({ first: a, last, localHead: scenario === 'missing' ? null : last,
    trustedFloor: scenario === 'missing' ? null : witness,
    writeBoundary: scenario === 'stop' ? { verifiedStopped: true, capturedLink: a2.link } : null });
  show('aba-result', `内容指紋　${result.contentMatches ? '一致' : '不一致'}\n` +
    `観測世代　${a.generation} → ${last.generation}\n最新性　${resultLabels[result.freshness]}\n現用への移行可否　HOLD`);
}

for (const [id, scenario] of [['aba-run', 'aba'], ['aba-rollback', 'rollback'], ['aba-missing', 'missing'], ['aba-stop', 'stop']]) {
  find(id).onclick = () => abaReport(scenario).catch(() => show('aba-result', 'UNKNOWN　確認できませんでした。'));
}

for (const [id, scenario] of [['recover-abort', 'abort'], ['recover-late', 'late'], ['recover-lost', 'lost']]) {
  const control = find(id);
  control.onclick = async () => {
    control.disabled = true;
    try {
      const result = await runRecovery(scenario);
      show('recovery-result', result.checks.map(row => `${row.pass ? 'PASS' : 'FAIL'}　${row.label}`).join('\n'));
    } catch (error) { show('recovery-result', `UNKNOWN　${error.name}`); }
    finally { control.disabled = false; }
  };
}

let saveStep = 0;
find('ssi-step').onclick = () => {
  if (saveStep % 4 === 0) {
    inspector = witnessAdapters.museum('synthetic-ssi');
    order = 0; attempt = 1;
    emit('input-composing');
    state('合成入力を編集中。まだ保存要求はありません。');
  } else if (saveStep % 4 === 1) {
    emit('begin');
    state('編集内容を確定し、保存を要求しました。');
  } else if (saveStep % 4 === 2) {
    emit('writing');
    state('合成のDB書込みを開始しました。');
  } else {
    emit('completed');
    state('合成のDB確定。別読戻しと保全は未確認。');
  }
  saveStep += 1;
};
find('retry').addEventListener('click', () => { saveStep = 0; });
