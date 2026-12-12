"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { TRIAL, sha, gif, observer, inspect, manuscript, ready, eventually, edit, choose, attachGif } =
  require("./browser-kit.cjs");

async function historicalAw({ launch, roots, shared, run }) {
  const { codecFrom, commit } = require(path.join(roots["477"],
    "research/memo-ah-complete-recovery/detached-commit.cjs"));
  const codec = await codecFrom(roots["477"]);
  const state = codec.emptyState();
  const id = "sr15-historical-aw-manuscript";
  const time = 1700000000000;
  state.collections = [{ id: "sr15-historical-aw-collection", name: "SRL15 AW collection", parentId: null }];
  state.notes = [{ id, title: "AW replay synthetic", body: "synthetic historical source",
    collectionId: "sr15-historical-aw-collection", tags: [], revision: 3,
    createdAt: time, updatedAt: time }];
  state.attachments = [{ id: "sr15-historical-aw-gif", memoId: id, fileName: "sr15.gif",
    mimeType: "image/gif", size: gif.length, blob: new Blob([gif], { type: "image/gif" }) }];
  state["note-tombstones"] = [{ noteId: "sr15-historical-aw-deletion", deletionId: "sr15-historical-aw-delete",
    deletedAt: time, schemaVersion: 1 }];
  const coverage = { stores: true, soleClient: true, draftsStable: true, settingsStable: true, externalSettled: true, ownerQuiescent: true };
  const bytes = Buffer.from(await (await codec.encode(state, coverage, "srl15-rebuilt-aw")).arrayBuffer());
  const fixture = path.join(run, "aw-fixture.mnbackup");
  const archiveDir = await fs.mkdtemp(path.join(run, "aw-archive-"));
  const ledgerDir = await fs.mkdtemp(path.join(run, "aw-ledger-"));
  await commit({ archiveDir, ledgerDir, codec, bytes, sequence: 1, initialize: true });
  await fs.writeFile(fixture, bytes, { flag: "wx" });
  const receipt = path.join(ledgerDir, "commit-0000000000000001.json");
  const receiptHash = sha(await fs.readFile(receipt));
  const url = shared.origin + TRIAL;
  const context = await launch("aw-profile");
  try {
    const page = context.pages()[0];
    const reader = await observer(context, shared.origin);
    shared.deploy("472");
    const initial = await ready(page, url);
    assert.equal(initial.version, 8);
    shared.deploy("477");
    await page.goto(url + "backup-workspace/index.html");
    await page.locator("#recovery-check-bundle").setInputFiles(fixture);
    await page.locator("#recovery-check-receipt").setInputFiles(receipt);
    await page.locator("#recovery-check-hash").fill(receiptHash);
    await page.locator("#recovery-check-minimum").fill("1");
    await page.locator("#recovery-check-run").click();
    await page.locator("#prepare-recovery").click();
    await page.locator("#checkpoint").click();
    await page.locator("#confirm").click();
    await page.waitForFunction(() => document.querySelector("#status").textContent.includes("復元完了"));
    await page.locator("#daily-trial-link a").click();
    async function switchBank() {
      await page.locator("#prepare").click();
      await page.locator("#approve").check();
      await page.locator("#apply").click();
      await page.waitForFunction(() => document.querySelector("#state").textContent.includes("反映と読戻しが完了"));
      return page.evaluate(() => ({ key: MemoNexusDailyTrial.pointerKey,
        raw: localStorage.getItem(MemoNexusDailyTrial.pointerKey) }));
    }
    const prior = await switchBank();
    const latest = await switchBank();
    const [oldLedger, newLedger] = [JSON.parse(prior.raw), JSON.parse(latest.raw)];
    assert.notEqual(oldLedger.bank, newLedger.bank);
    const initialNew = await ready(page, url);
    assert.equal(initialNew.name, newLedger.bank);
    await choose(page, id);
    const last = await edit(page, reader, newLedger.bank, id, "SRL15 historical control new bank");
    await page.goto(shared.origin + "/__mr11_observer__");
    // Repeat the prior test's only explicit fault. Both product versions stay unmodified.
    await page.evaluate(({ key, raw }) => localStorage.setItem(key, raw), prior);
    const held = [];
    for (const version of ["477", "473"]) {
      shared.deploy(version);
      await page.goto(url);
      await page.waitForFunction(() => document.querySelector("#appStartupMessage").textContent.includes("隔離履歴と一致しません"));
      assert.equal(await page.evaluate(() => Boolean(db)), false);
      held.push(version);
    }
    shared.deploy("472");
    const old = await ready(page, url);
    assert.equal(old.name, oldLedger.bank);
    assert.equal(old.version, 8);
    await choose(page, id);
    const changed = await edit(page, reader, oldLedger.bank, id, "SRL15 historical control old Bank was written");
    const stillLatest = manuscript(await inspect(reader, newLedger.bank), id);
    assert.deepEqual(stillLatest, last);
    return { status: "PASS", fixture: { sha256: sha(bytes), receiptSha256: receiptHash, original: false },
      held, previous: oldLedger, latest: newLedger, changed, latestBefore: last, latestAfter: stillLatest };
  } finally {
    await context.close();
    shared.deploy("477");
  }
}

async function staleZip({ launch, shared, protectedApp, protectedAppUrl }, candidate) {
  shared.deploy("477");
  const server = candidate ? protectedApp : shared;
  const url = candidate ? protectedAppUrl : shared.origin + TRIAL;
  const context = await launch(candidate ? "zip-candidate" : "zip-baseline");
  try {
    const app = context.pages()[0];
    const reader = await observer(context, server.origin);
    const info = await ready(app, url);
    const now = Date.now();
    const oldTime = new Date(now + 3 * 60 * 60 * 1000);
    const newTime = new Date(now);
    await app.clock.setFixedTime(oldTime);
    const original = await edit(app, reader, info.name, info.id, "SRL15 old archive body", "SRL15 old archive title");
    const downloadPromise = app.waitForEvent("download");
    await app.evaluate(() => downloadMarkdownZip());
    const download = await downloadPromise;
    assert.equal(await download.failure(), null);
    const bytes = await fs.readFile(await download.path());
    await app.clock.setFixedTime(newTime);
    const expected = await edit(app, reader, info.name, info.id, "SRL15 later committed body", "SRL15 later committed title");
    assert.ok(expected.note.revision > original.note.revision);
    assert.ok(expected.note.updatedAt < original.note.updatedAt);
    await app.locator("#importMarkdownZipInput").setInputFiles({ name: "sr15-older.zip", mimeType: "application/zip", buffer: bytes });
    await app.locator("#backupPreviewDialog").waitFor({ state: "visible" });
    const decision = await app.evaluate((id) => ({
      historyStatus: activeBackupPreview.plan.historyStatus,
      decision: activeBackupPreview.plan.noteDecisions.find((entry) => entry.id === id),
    }), info.id);
    assert.equal(decision.historyStatus, "verified");
    const confirm = app.locator("#confirmBackupPreviewBtn");
    const enabled = await confirm.isEnabled();
    if (!candidate) {
      assert.equal(decision.decision.kind, "update");
      assert.equal(enabled, true);
      await confirm.click();
    } else {
      assert.equal(decision.decision.kind, "keep");
    }
    const after = candidate
      ? manuscript(await inspect(reader, info.name), info.id)
      : await eventually(async () => manuscript(await inspect(reader, info.name), info.id), (value) => value?.note?.body === original.note.body);
    if (candidate) assert.deepEqual(after, expected);
    else {
      assert.equal(after.note.title, original.note.title);
      assert.ok(after.note.revision > expected.note.revision);
    }
    return { status: "PASS", archiveSha256: sha(bytes), interpretation: candidate
      ? "Normal verified ZIP import held the existing ID despite clock skew."
      : "A previously exported verified ZIP, issued when the synthetic browser clock was advanced, replaced the newer committed body through normal confirmed restore after the clock went back.",
    oldTime, newTime, enabled, original, before: expected, after, ...decision };
  } finally { await context.close(); }
}

async function staleTab({ launch, shared, protectedApp, protectedAppUrl, useCandidate }, mixed = false) {
  shared.deploy(mixed ? "472" : "477");
  const protectedMode = useCandidate && !mixed;
  const server = protectedMode ? protectedApp : shared;
  const url = protectedMode ? protectedAppUrl : shared.origin;
  const context = await launch(mixed ? "two-tab-mixed" : "two-tab");
  try {
    const first = context.pages()[0];
    const second = await context.newPage();
    const reader = await observer(context, server.origin);
    const info = await ready(first, url);
    const baseline = await edit(first, reader, info.name, info.id, "SRL15 two-tab base");
    if (mixed) shared.deploy("477");
    await ready(second, url);
    await choose(second, info.id);
    const drafts = ["SRL15 first tab commit", "SRL15 second tab commit"];
    await Promise.all([first, second].map((page, i) => page.locator("#editor").fill(drafts[i])));
    const early = await Promise.all([first, second].map((page) => page.evaluate((id) =>
      ({ dirty: noteSaveFoundation.isDirty(id), revision: noteSaveFoundation.getState(id)?.currentRevision }), info.id)));
    const conflict = await eventually(async () => {
      const snapshot = await inspect(reader, info.name);
      return { selected: manuscript(snapshot, info.id),
        savedDrafts: snapshot.stores["note-conflicts"].filter((item) => item.noteId === info.id) };
    }, (state) => drafts.includes(state.selected.note.body) && state.savedDrafts.some((item) => item.kind === "memo-conflict-draft"));
    const other = drafts.find((draft) => draft !== conflict.selected.note.body);
    assert.ok(conflict.savedDrafts.some((item) => item.body === other));
    assert.equal(conflict.selected.note.revision, baseline.note.revision + 1);
    return { status: "PASS", baseline, early, conflict, releases: mixed ? ["472", "477"] : [protectedMode ? "candidate" : "477"] };
  } finally { await context.close(); }
}

async function mirror({ launch, shared, protectedApp, protectedAppUrl }, candidate) {
  shared.deploy("477");
  const server = candidate ? protectedApp : shared;
  const url = candidate ? protectedAppUrl : shared.origin;
  const context = await launch("mirror-profile");
  try {
    const app = context.pages()[0];
    const reader = await observer(context, server.origin);
    const info = await ready(app, url);
    await edit(app, reader, info.name, info.id, "SRL15 mirror base");
    const mirrorKey = await app.evaluate(() => DRAFT_STORAGE_KEY);
    const authoritative = await attachGif(app, reader, info);
    const fixture = { ...authoritative.note, title: "SRL15 unpublished mirror", body: "SRL15 unpublished mirror draft",
      conflictBase: authoritative.note.revision, conflictRequestId: "srl15-mirror-control", draftSavedAt: Date.now() };
    await app.close();
    // The controlled fault is confined to this run: start with a retained distinct product-shaped mirror.
    await reader.evaluate(({ key, value }) => localStorage.setItem(key, JSON.stringify(value)), { key: mirrorKey, value: fixture });
    const reopened = await context.newPage();
    await ready(reopened, url);
    const snapshot = await inspect(reader, info.name);
    const after = manuscript(snapshot, info.id);
    const drafts = snapshot.stores["note-conflicts"].filter((item) => item.noteId === info.id);
    if (candidate) {
      assert.deepEqual(after, authoritative);
      assert.ok(drafts.some((item) => item.body === fixture.body));
    }
    return { status: candidate ? "PASS" : "PARTIAL", authoritative, after, drafts, mirrorWasSynthetic: true,
      mirrorAutoApplied: after.note.body === fixture.body };
  } finally { await context.close(); }
}

async function forceClose({ launch, shared, protectedApp, protectedAppUrl, useCandidate }) {
  shared.deploy("477");
  const server = useCandidate ? protectedApp : shared;
  const url = useCandidate ? protectedAppUrl : shared.origin;
  const profile = "crash-profile";
  let context = await launch(profile);
  try {
    const app = context.pages()[0];
    const reader = await observer(context, server.origin);
    const info = await ready(app, url);
    const before = await edit(app, reader, info.name, info.id, "SRL15 before abrupt browser termination");
    const interrupted = "SRL15 interrupted commit";

    async function terminateDedicatedBrowser(active) {
      const session = await active.browser().newBrowserCDPSession();
      const { arguments: argv } = await session.send("Browser.getBrowserCommandLine");
      const profileArgument = argv.find((argument) => argument.startsWith("--user-data-dir="));
      assert.ok(profileArgument && /[\\/]mr11-kit[\\/]runs[\\/]compare-[a-z\d]+[\\/]crash-profile$/i.test(profileArgument),
        "Termination requires the exact run's private crash profile");
      const { processInfo } = await session.send("SystemInfo.getProcessInfo");
      const browser = processInfo.filter((item) => item.type === "browser");
      assert.equal(browser.length, 1);
      const pid = browser[0].id;
      assert.ok(Number.isInteger(pid) && pid > 0 && pid !== process.pid);
      const stopped = active.waitForEvent("close", { timeout: 12000 });
      process.kill(pid, "SIGKILL");
      await stopped;
      return pid;
    }

    const staged = app.waitForEvent("console", { predicate: (message) => message.text() === "SRL15 fault point: product put queued" });
    await app.evaluate(({ expectedId, body }) => {
      const realPut = IDBObjectStore.prototype.put;
      IDBObjectStore.prototype.put = function (value, ...args) {
        const result = realPut.call(this, value, ...args);
        if (this.name === "notes" && value?.id === expectedId && value.body === body) {
          const keepOpen = () => {
            const request = this.get(expectedId);
            request.onsuccess = keepOpen;
          };
          keepOpen();
          console.info("SRL15 fault point: product put queued");
        }
        return result;
      };
    }, { expectedId: info.id, body: interrupted });
    await app.locator("#editor").fill(interrupted);
    await staged;
    const beforeCommitPid = await terminateDedicatedBrowser(context);
    context = await launch(profile);
    const rereader = await observer(context, server.origin);
    const restartedUncommitted = manuscript(await inspect(rereader, info.name), info.id);
    assert.deepEqual(restartedUncommitted, before);

    const reapp = context.pages()[0];
    await ready(reapp, url);
    await choose(reapp, info.id);
    if (!await reapp.locator("#editor").isEditable()) {
      await reapp.locator("[data-memo-conflict-resume]").click();
    }
    const last = await edit(reapp, rereader, info.name, info.id, "SRL15 completed commit before abrupt termination");
    const afterCommitPid = await terminateDedicatedBrowser(context);
    context = await launch(profile);
    const finalReader = await observer(context, server.origin);
    const restartedCommitted = manuscript(await inspect(finalReader, info.name), info.id);
    assert.deepEqual(restartedCommitted, last);
    return { status: "PASS", before, restartedUncommitted, last, restartedCommitted,
      beforeCommitPid, afterCommitPid, phase: "Private Chromium browser process terminated with actual product IDB put queued and transaction kept open by test instrumentation, then a second termination after independently observed commit." };
  } finally { await context.close().catch(() => {}); }
}

module.exports = { staleZip, staleTab, historicalAw, mirror, forceClose };
