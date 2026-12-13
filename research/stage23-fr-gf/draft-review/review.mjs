const dbName = "srl23-draft-review-synthetic";
const originals = [{id: "source-a", title: "試験原稿", body: "第一行\n保存済みの第二行"}];
const startingDrafts = [
  {id: "draft-a", sourceId: "source-a", title: "試験原稿", body: "第一行\n候補の第二行\n追記", revision: 0},
  {id: "draft-b", sourceId: null, title: "由来不明の試験下書き", body: "元IDの確認が必要", revision: 0},
  {id: "draft-c", sourceId: null, title: "重複した合成候補", body: "判断を記録", revision: 0},
];
const names = {accept: "別原稿として採用", defer: "保留", reject: "却下"};
const ui = Object.fromEntries(Array.from(document.querySelectorAll("[id]"), node => [node.id, node]));
let db;
let observed;
let busy = false;

function requestValue(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function completion(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onabort = () => reject(tx.error || new Error("aborted"));
  });
}

function open() {
  const request = indexedDB.open(dbName, 1);
  request.onupgradeneeded = () => {
    const db = request.result;
    const original = db.createObjectStore("original", {keyPath: "id"});
    const drafts = db.createObjectStore("drafts", {keyPath: "id"});
    db.createObjectStore("recovered", {keyPath: "id"});
    db.createObjectStore("decisions", {keyPath: "sequence", autoIncrement: true});
    originals.forEach(row => original.add(row));
    startingDrafts.forEach(row => drafts.add(row));
  };
  return requestValue(request);
}

function content(row) {
  return [row.title, row.body];
}

function equalContent(a, b) {
  return JSON.stringify(content(a)) === JSON.stringify(content(b));
}

function snapshot() {
  const tx = db.transaction(["drafts", "original", "decisions"], "readonly");
  return Promise.all(["drafts", "original", "decisions"].map(name => requestValue(tx.objectStore(name).getAll())));
}

function writeDecision(selection, kind) {
  const tx = db.transaction(["drafts", "recovered", "decisions"], "readwrite", {durability: "strict"});
  const settled = completion(tx);
  const drafts = tx.objectStore("drafts");
  const get = drafts.get(selection.id);
  let receipt;
  get.onsuccess = () => {
    const row = get.result;
    if (!row || row.revision !== selection.revision || row.decision && row.decision !== "defer" ||
        !equalContent(row, selection)) {
      tx.abort();
      return;
    }
    const updated = {...row, revision: row.revision + 1, decision: kind};
    if (kind === "accept") {
      updated.recoveredId = crypto.randomUUID();
      tx.objectStore("recovered").add({id: updated.recoveredId, draftId: row.id, title: row.title, body: row.body});
    }
    drafts.put(updated);
    receipt = {draftId: row.id, kind, previousRevision: row.revision, nextRevision: updated.revision,
      recoveredId: updated.recoveredId ?? null, decidedAt: new Date().toISOString()};
    tx.objectStore("decisions").add(receipt);
  };
  return settled.then(() => receipt);
}

async function verify(selection, receipt) {
  const tx = db.transaction(["drafts", "recovered", "original"], "readonly");
  const [candidate, recovered, source] = await Promise.all([
    requestValue(tx.objectStore("drafts").get(selection.id)),
    receipt.recoveredId ? requestValue(tx.objectStore("recovered").get(receipt.recoveredId)) : null,
    selection.sourceId ? requestValue(tx.objectStore("original").get(selection.sourceId)) : null,
  ]);
  const baseline = originals.find(row => row.id === selection.sourceId);
  return candidate && candidate.revision === receipt.nextRevision && equalContent(candidate, selection) &&
    (!baseline || source && equalContent(baseline, source)) &&
    (!receipt.recoveredId || recovered && recovered.id !== selection.sourceId && equalContent(recovered, selection));
}

async function render() {
  const selected = ui.draft.value;
  const [drafts, sources, history] = await snapshot();
  ui.draft.replaceChildren(...drafts.map(row => {
    const option = document.createElement("option");
    option.value = row.id;
    option.textContent = row.title + (row.decision ? " · " + names[row.decision] : "");
    return option;
  }));
  if (drafts.some(row => row.id === selected)) ui.draft.value = selected;
  observed = drafts.find(row => row.id === ui.draft.value);
  const original = sources.find(row => row.id === observed.sourceId);
  ui.origin.textContent = original ? "合成データの元IDを確認済み" : "元原稿ID未確認 · 独立候補";
  ui.original.textContent = original ? content(original).join("\n") : "比較元なし";
  ui.proposed.textContent = content(observed).join("\n");
  const oldLines = original ? content(original).join("\n").split("\n") : [];
  const newLines = content(observed).join("\n").split("\n");
  const rows = [];
  for (let index = 0; index < Math.max(oldLines.length, newLines.length); index++) {
    if (oldLines[index] === newLines[index]) continue;
    const line = document.createElement("li");
    line.textContent = String(index + 1) + "行目  " + (oldLines[index] ?? "（なし）") +
      " → " + (newLines[index] ?? "（なし）");
    rows.push(line);
  }
  ui.difference.replaceChildren(...rows);
  ui.history.replaceChildren(...history.map(row => {
    const li = document.createElement("li");
    li.textContent = drafts.find(draft => draft.id === row.draftId)?.title + " · " +
      names[row.kind] + " · 世代 " + row.previousRevision + " → " + row.nextRevision;
    return li;
  }));
  ui.draft.disabled = busy;
  for (const key of Object.keys(names)) ui[key].disabled = busy || Boolean(observed.decision && observed.decision !== "defer");
}

async function decide(kind) {
  if (busy || !observed) return;
  const selection = observed;
  busy = true;
  ui.draft.disabled = true;
  for (const action of Object.keys(names)) ui[action].disabled = true;
  ui.status.textContent = "判断を保存中";
  let receipt;
  try {
    receipt = await writeDecision(selection, kind);
    const verified = await verify(selection, receipt);
    ui.status.textContent = verified ? names[kind] + " · 読戻し照合済み" : "判断を確定 · 読戻し未確認";
  } catch {
    ui.status.textContent = receipt ? "判断を確定 · 読戻し未確認" : "判断は保留 · 変更や保存条件を再確認";
  } finally {
    busy = false;
    await render();
  }
}

for (const action of Object.keys(names)) ui[action].addEventListener("click", () => void decide(action));
ui.draft.addEventListener("change", () => void render());
try {
  db = await open();
  await render();
  ui.status.textContent = "候補を確認してください";
} catch {
  ui.status.textContent = "確認用保存領域を開けませんでした";
}
