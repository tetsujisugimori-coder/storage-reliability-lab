"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { randomUUID } = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const { chromium } = require(process.env.MR11_PLAYWRIGHT_MODULE || "playwright");
const { sha, startDenyProxy, startServer } = require("./browser-kit.cjs");

const root = path.resolve(process.argv[2]);
const auditRoot = path.resolve(__dirname, "..");
const runId = "de-roundtrip-" + randomUUID();
const git = (...args) => execFileSync("git", ["-c", "safe.directory=" + root.replaceAll("\\", "/"),
  "-C", root, ...args], {encoding: "utf8"}).trim();

function parseIndependently(payload) {
  assert.equal(payload.subarray(0, 8).toString("ascii"), "MNBACK01");
  const end = 76 + payload.readUInt32LE(8);
  assert.ok(end <= payload.length);
  const header = payload.subarray(76, end);
  assert.equal(sha(header), payload.subarray(12, 76).toString("ascii"));
  const manifest = JSON.parse(header.toString("utf8"));
  assert.equal(manifest.format, "memo-nexus-state");
  assert.equal(manifest.version, 1);
  assert.equal(manifest.schema, 8);
  let offset = end;
  const records = new Map();
  for (const part of manifest.inventory) {
    assert.ok(!records.has(part.name));
    assert.ok(Number.isSafeInteger(part.size) && part.size >= 0);
    const data = payload.subarray(offset, offset + part.size);
    assert.equal(data.length, part.size);
    assert.equal(sha(data), part.sha256);
    records.set(part.name, data);
    offset += part.size;
  }
  assert.equal(offset, payload.length);
  return { manifest, records };
}

async function main() {
  const evidence = path.join(auditRoot, "evidence", runId + ".json");
  const profile = path.join(auditRoot, "local-only", runId);
  await fs.mkdir(profile);
  const requests = [];
  const server = await startServer({ root }, "root", requests);
  const denied = [];
  const proxy = await startDenyProxy(denied, new Set([server.origin]));
  const url = server.origin + "/backup-workspace/index.html";
  const report = {
    spec: "SRL18-DE-ISOLATED-ROUNDTRIP/1", runId, startedAt: new Date().toISOString(),
    node: process.version, head: git("rev-parse", "HEAD"), tree: git("rev-parse", "HEAD^{tree}"),
    tracked: git("status", "--porcelain", "-uno"), cases: [],
  };
  let context;
  try {
    const launch = () => chromium.launchPersistentContext(profile, {
      channel: "msedge", headless: true, serviceWorkers: "block", chromiumSandbox: true,
      proxy: { server: proxy.url, bypass: "<-loopback>" },
      args: ["--disable-background-networking", "--disable-sync", "--no-first-run",
        "--disable-gpu", "--disable-software-rasterizer",
        "--disable-features=msImplicitSignin,msSingleSignOnOSForPrimaryAccount,msEdgeAccountConsistency"],
    });
    context = await launch();
    let page = context.pages()[0];
    await page.goto(url);
    const cdp = await context.newCDPSession(page);
    report.browser = (await cdp.send("Browser.getVersion")).product;
    await cdp.detach();
    const captured = await page.evaluate(async () => {
      const { fixtureState } = await import("./cycle17-migration-fixture.js");
      const { encode, sha } = await import("./archive.js");
      const { openWorkspace, previewTransfer, checkpoint, commit } = await import("./storage.js");
      const state = fixtureState();
      const note = state.notes[0];
      const date = note.createdAt;
      state["note-tombstones"].push({
        noteId: "synthetic-deleted-note", deletionId: "synthetic-deletion-id", deletedAt: date, schemaVersion: 1,
      });
      state.drafts.push({ id: note.id, title: "合成の未保存題", body: "合成未保存本文" });
      const conflict = globalThis.MemoNexusNoteConflictStore.conflictRecords(
        { ...note, body: "合成競合本文" }, note, note, "synthetic-request", "synthetic-writer", date,
      );
      state["note-conflicts"].push(conflict.draft, conflict.receipt);
      const coverage = {
        stores: true, soleClient: true, draftsStable: true, settingsStable: true,
        externalSettled: true, ownerQuiescent: true, draftAssetsComplete: true,
      };
      const ticket = crypto.randomUUID();
      const capture = crypto.randomUUID();
      const file = await encode(state, coverage, "profile-transfer-v1/" + ticket + "/" + capture);
      const digest = await sha(file);
      const db = await openWorkspace();
      try {
        const plan = await previewTransfer(db, file, ticket, digest);
        await checkpoint(db, plan);
        const result = await commit(db, plan, true);
        return { result, source: [...new Uint8Array(await file.arrayBuffer())] };
      } finally { db.close(); }
    });
    assert.equal(captured.result.status, "COMMITTED");
    await context.close();
    context = null;
    report.cases.push({ case: "new synthetic isolated backup generation commits and browser exits normally", status: "PASS" });

    context = await launch();
    page = context.pages()[0];
    await page.goto(url);
    const output = await page.evaluate(async () => {
      const { openWorkspace, exportActive, currentWorkspace } = await import("./storage.js");
      const db = await openWorkspace();
      try {
        const state = await currentWorkspace(db);
        const active = await exportActive(db);
        return { edition: state.id, bytes: [...new Uint8Array(await active.arrayBuffer())],
          dbNames: (await indexedDB.databases()).map(row => row.name) };
      } finally { db.close(); }
    });
    assert.equal(output.edition, captured.result.id);
    assert.equal(output.dbNames.some(name => name === "memo-nexus" || name === "memo-nexus-daily-trial-initial"), false);
    report.cases.push({ case: "isolated generation read from new process; editor database not created", status: "PASS" });
    const a = parseIndependently(Buffer.from(captured.source));
    const b = parseIndependently(Buffer.from(output.bytes));
    assert.deepEqual(a.manifest.counts, b.manifest.counts);
    assert.deepEqual(a.manifest.coverage, b.manifest.coverage);
    assert.deepEqual([...a.records], [...b.records]);
    const notes = JSON.parse(b.records.get("notes.json").toString("utf8"));
    const attachments = JSON.parse(b.records.get("attachments.json").toString("utf8"));
    const tombstones = JSON.parse(b.records.get("note-tombstones.json").toString("utf8"));
    const conflicts = JSON.parse(b.records.get("note-conflicts.json").toString("utf8"));
    assert.equal(notes[0].revision, 1);
    assert.ok(notes[0].body.includes("attachment://" + attachments[0].fields.id));
    assert.equal(attachments[0].fields.memoId, notes[0].id);
    assert.equal(new Set(tombstones.map(row => row.noteId)).has(notes[0].id), false);
    assert.equal(conflicts.length, 2);
    assert.equal(conflicts[0].noteId, notes[0].id);
    assert.equal(conflicts[1].noteId, notes[0].id);
    assert.equal(b.records.get("assets/0").length, attachments[0].fields.size);
    report.cases.push({ case: "all-record byte equality plus attachment and history references",
      status: "PASS", counts: a.manifest.counts, comparedSections: a.records.size,
      sourceSha256: sha(Buffer.from(captured.source)), restoredSha256: sha(Buffer.from(output.bytes)),
      attachmentSha256: sha(b.records.get("assets/0")), versionsDiffer: a.manifest.generation !== b.manifest.generation });
    report.status = "SYNTHETIC_ONLY_PASS";
  } catch (error) {
    report.status = "FAIL";
    report.error = error.message.slice(0, 300);
    process.exitCode = 1;
  } finally {
    if (context) await context.close();
    await proxy.close();
    await server.close();
    report.finishedAt = new Date().toISOString();
    report.deniedOffLoopbackCount = denied.length;
    await fs.writeFile(evidence, JSON.stringify(report, null, 2) + "\n", {flag: "wx"});
    console.log(runId, report.status, report.error || "");
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
