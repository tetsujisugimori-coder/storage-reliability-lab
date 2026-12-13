const storeNames = ['notes', 'attachments', 'collections', 'tags', 'note-tombstones', 'note-conflicts'];
const ui = Object.fromEntries(Array.from(document.querySelectorAll('[id]'), node => [node.id, node]));
const encoder = new TextEncoder();
const maxInput = 128 * 1024 * 1024;
let opened;
let policy;
let displayedNotes = [];
let selected = null;
let ready = null;

function requireValue(condition, reason) {
  if (!condition) throw new Error(reason);
}

async function sha256(bytes) {
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, '0')).join('');
}

function makeDatabase() {
  return new Promise((resolve, reject) => {
    const label = policy.mode === 'owner-approved' ? 'private' : 'synthetic';
    const request = indexedDB.open('srl22-isolated-recovery-v1-' + label, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const store of [...storeNames, 'meta', 'candidates']) db.createObjectStore(store);
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error('データベースが別の処理で使用されています。'));
  });
}

function complete(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error || new Error('書込みが中断されました。'));
    tx.onerror = () => reject(tx.error || new Error('保存処理に失敗しました。'));
  });
}

function valueOf(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function sorted(rows) {
  return rows.sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
}

async function validate(records) {
  const counts = {notes: records.notes.length, active: 0, deleted: 0, attachments: records.attachments.length};
  const noteIds = new Set(records.notes.map(row => row.key));
  for (const {value: note} of records.notes) {
    requireValue(typeof note.title === 'string' && typeof note.body === 'string' &&
                 Number.isSafeInteger(note.revision) && note.revision >= 0, '原稿の形式を照合できません。');
    if (note.deletedAt === null) counts.active++;
    else {
      requireValue(typeof note.deletedAt === 'number' ||
                   (typeof note.deletedAt === 'string' && note.deletedAt.length > 0), '削除状態を照合できません。');
      counts.deleted++;
    }
  }
  for (const {value: attachment} of records.attachments) {
    const blob = attachment.blob;
    requireValue(noteIds.has(attachment.memoId) && blob && typeof blob.data === 'string' &&
                 typeof blob.sha256 === 'string', '添付の所属または形式を照合できません。');
    const bytes = Uint8Array.from(atob(blob.data), char => char.charCodeAt(0));
    requireValue(bytes.length === blob.size && bytes.length === attachment.size &&
                 await sha256(bytes) === blob.sha256, '添付のサイズまたはSHA-256が一致しません。');
  }
  return counts;
}

async function projectionOf(bytes, sourceHash) {
  const parsed = JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes));
  requireValue(parsed.version === 1 && parsed.source?.database === 'memo-nexus' && parsed.records &&
               Object.keys(parsed.records).length === storeNames.length, '復元対象の退避形式を確認できません。');
  if (policy.mode === 'synthetic') {
    requireValue(parsed.testFixture === 'SRL22-FF/1', 'この環境は第22次の合成ファイル専用です。');
  }
  const records = {};
  for (const store of storeNames) {
    const rows = parsed.records[store];
    requireValue(Array.isArray(rows) && rows.length <= 25000, '対象ストアの形式または件数を照合できません。');
    const seen = new Set();
    for (const entry of rows) {
      requireValue(entry && typeof entry === 'object' && Object.keys(entry).length === 2 &&
                   typeof entry.key === 'string' && entry.key.length > 0 && !seen.has(entry.key) &&
                   entry.value && entry.value[store === 'note-tombstones' ? 'noteId' : 'id'] === entry.key,
                   '重複または一致しないレコードがありました。');
      seen.add(entry.key);
    }
    records[store] = sorted(rows);
  }
  const counts = await validate(records);
  if (policy.mode === 'owner-approved') {
    requireValue(Object.keys(counts).every(key => counts[key] === policy.counts[key]),
                 '受入件数に差異があります。確定を保留しました。');
  }
  const draft = parsed.draft ?? null;
  requireValue(draft === null || (typeof draft.title === 'string' && typeof draft.body === 'string'),
               '採取済み下書きの形式が異なります。');
  return {records, draft, counts, sourceHash};
}

async function digestOf(records, draft) {
  return sha256(encoder.encode(JSON.stringify([storeNames.map(store => records[store]), draft])));
}

async function commit(projection) {
  const {records, draft, counts, sourceHash} = projection;
  const dataHash = await digestOf(records, draft);
  const tx = opened.transaction([...storeNames, 'meta'], 'readwrite', {durability: 'strict'});
  const completed = complete(tx);
  const meta = tx.objectStore('meta');
  // A second concurrent import fails add() and rolls back all its writes.
  meta.add({draft, counts, sourceHash, dataHash}, 'verified-snapshot');
  for (const name of storeNames) {
    const store = tx.objectStore(name);
    for (const {key, value} of records[name]) store.add(value, key);
  }
  await completed;
}

async function readBack() {
  const tx = opened.transaction([...storeNames, 'meta'], 'readonly');
  const finished = complete(tx);
  const [meta, ...stores] = await Promise.all([
    valueOf(tx.objectStore('meta').get('verified-snapshot')),
    ...storeNames.map(async name => {
      const store = tx.objectStore(name);
      const [keys, values] = await Promise.all([valueOf(store.getAllKeys()), valueOf(store.getAll())]);
      return sorted(keys.map((key, index) => ({key, value: values[index]})));
    })
  ]);
  await finished;
  if (!meta) {
    requireValue(stores.every(rows => rows.length === 0), '不完全な復元領域です。');
    return null;
  }
  const records = Object.fromEntries(storeNames.map((name, index) => [name, stores[index]]));
  const digest = await digestOf(records, meta.draft);
  requireValue(digest === meta.dataHash && (policy.mode === 'synthetic' || meta.sourceHash === policy.sha256),
               '保存後の読戻し内容が照合対象と異なります。');
  const counts = await validate(records);
  requireValue(Object.keys(counts).every(key => counts[key] === meta.counts[key]), '読戻し件数が一致しません。');
  return {records, counts, draft: meta.draft};
}

function showNotes() {
  const query = ui.query.value.trim().toLocaleLowerCase();
  ui.notes.replaceChildren();
  for (const {key, value: note} of displayedNotes) {
    if (query && ![note.title, note.body].some(text => text.toLocaleLowerCase().includes(query))) continue;
    const option = document.createElement('option');
    option.value = key;
    option.textContent = (note.deletedAt === null ? '' : '[削除記録] ') + (note.title || '無題');
    ui.notes.append(option);
  }
}

async function listCandidates() {
  const tx = opened.transaction('candidates', 'readonly');
  const finished = complete(tx);
  const entries = await valueOf(tx.objectStore('candidates').getAll());
  await finished;
  ui.candidates.replaceChildren();
  for (const candidate of entries) {
    const li = document.createElement('li');
    const button = document.createElement('button');
    button.textContent = candidate.title || '無題の救済候補';
    button.addEventListener('click', () => {
      selected = candidate;
      ui.title.value = candidate.title;
      ui.body.value = candidate.body;
      ui['note-status'].textContent = '別保存した救済候補';
      ui.candidate.disabled = false;
    });
    li.append(button);
    ui.candidates.append(li);
  }
}

async function render(snapshot) {
  const importAllowed = !snapshot;
  ui.source.disabled = !importAllowed;
  ui.import.disabled = !importAllowed;
  ui.review.hidden = !snapshot;
  if (!snapshot) {
    ui.status.textContent = '未復元';
    return;
  }
  displayedNotes = snapshot.records.notes;
  ready = snapshot;
  ui.draft.hidden = !snapshot.draft;
  ui.candidate.disabled = true;
  showNotes();
  await listCandidates();
  ui.status.textContent = `隔離復元・読戻し照合済み · 原稿 ${snapshot.counts.active} · 削除記録 ${snapshot.counts.deleted} · 添付 ${snapshot.counts.attachments}`;
}

async function start() {
  requireValue(location.origin === 'http://127.0.0.1:48733', '指定された隔離オリジンと異なります。');
  const registrations = await navigator.serviceWorker.getRegistrations();
  requireValue(!navigator.serviceWorker.controller && registrations.length === 0, '既存のService Workerがあるため起動を保留しました。');
  const approval = new URLSearchParams(location.hash.slice(1)).get('approval');
  const headers = approval ? {'X-SRL22-Approval': approval} : undefined;
  const response = await fetch('/policy.json', {cache: 'no-store', credentials: 'omit', headers});
  requireValue(response.ok, '起動条件を確認できません。');
  policy = await response.json();
  requireValue(['synthetic', 'owner-approved'].includes(policy.mode), '起動モードを確認できません。');
  ui.mode.textContent = policy.mode === 'synthetic' ? '合成データ専用・通常製品への切替なし' : '本人専用の隔離領域・通常製品への切替なし';
  opened = await makeDatabase();
  await render(await readBack());
}

ui.import.addEventListener('click', async () => {
  ui.import.disabled = true;
  try {
    const file = ui.source.files[0];
    requireValue(file && file.size <= maxInput, '対象ファイルを選択してください。');
    if (policy.mode === 'owner-approved') requireValue(file.size === policy.size, '承認対象のサイズと一致しません。');
    ui.status.textContent = '原本と添付を照合中';
    const bytes = await file.arrayBuffer();
    const sourceHash = await sha256(bytes);
    if (policy.mode === 'owner-approved') requireValue(sourceHash === policy.sha256, '承認対象のSHA-256と一致しません。');
    await commit(await projectionOf(bytes, sourceHash));
    await render(await readBack());
  } catch {
    ui.status.textContent = '復元保留。ファイル、受入条件、保存領域を確認してください。';
    ui.import.disabled = ui.source.disabled;
  }
});

ui.query.addEventListener('input', showNotes);
ui.notes.addEventListener('change', () => {
  const row = displayedNotes.find(item => item.key === ui.notes.value);
  if (!row) return;
  const note = row.value;
  selected = {noteId: row.key, revision: note.revision, kind: 'snapshot'};
  ui.title.value = note.title;
  ui.body.value = note.body;
  const files = ready.records.attachments.filter(asset => asset.value.memoId === row.key).length;
  ui['note-status'].textContent = `隔離原本 · 世代 ${note.revision} · 照合済み添付 ${files}`;
  ui.candidate.disabled = false;
});

ui.draft.addEventListener('click', () => {
  selected = {kind: 'captured-draft', noteId: null, revision: null};
  ui.title.value = ready.draft.title;
  ui.body.value = ready.draft.body;
  ui['note-status'].textContent = '採取済み下書き · 自動統合なし';
  ui.candidate.disabled = false;
});

ui.candidate.addEventListener('click', async () => {
  if (!selected) return;
  const entry = {...selected, title: ui.title.value, body: ui.body.value};
  ui.candidate.disabled = true;
  try {
    const tx = opened.transaction('candidates', 'readwrite', {durability: 'strict'});
    const finished = complete(tx);
    tx.objectStore('candidates').add(entry, crypto.randomUUID());
    await finished;
    await listCandidates();
    ui['review-status'].textContent = '救済候補を別保存しました。';
  } catch {
    ui['review-status'].textContent = '候補を保存できませんでした。編集中の内容は画面に残っています。';
  } finally {
    ui.candidate.disabled = false;
  }
});

start().catch(() => { ui.status.textContent = '起動・読戻し保留。専用プロファイルと配信元を確認してください。'; });
