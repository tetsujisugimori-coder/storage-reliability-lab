"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { createHash, randomUUID } = require("node:crypto");
const { once } = require("node:events");
const fs = require("node:fs/promises");
const http = require("node:http");
const path = require("node:path");
const [srl, output] = process.argv.slice(2).map(value => path.resolve(value));
if (!output) throw Error("Usage: node capture-stability.cjs <fixed-srl-repo> <new-json>");
const { chromium } = require(process.env.MR11_PLAYWRIGHT_MODULE || "playwright");

const sha = value => createHash("sha256").update(value).digest("hex");
const source = path.join(srl, "research/stage18-db-do/kit/readonly-memo-capture.js");

async function comparison(page, raced) {
  return page.evaluate(async raced => {
    const options = { approvalId: "synthetic-stage19", testOrigin: location.origin, mirror: true, editor: true };
    const result = async () => {
      const captured = await captureMemoReadOnly(options);
      return {
        archive: JSON.parse(await captured.archive.text()),
        receipt: captured.receipt,
      };
    };
    const initial = await result();
    const original = IDBDatabase.prototype.transaction;
    let pendingWrite;
    if (raced) {
      IDBDatabase.prototype.transaction = function (names, mode, ...remaining) {
        const active = original.call(this, names, mode, ...remaining);
        if (mode === "readonly" && pendingWrite === undefined) {
          const write = original.call(this, ["notes", "attachments"], "readwrite");
          pendingWrite = new Promise((resolve, reject) => {
            write.oncomplete = resolve;
            write.onabort = () => reject(write.error);
          });
          write.objectStore("notes").put({ id: "n", body: "後着の別合成本文", revision: 8, attachmentId: "a" });
          write.objectStore("attachments").put({ id: "a", memoId: "n",
            blob: new Blob([new Uint8Array([8, 7, 6, 5])], { type: "application/octet-stream" }) });
          localStorage.setItem("memo-nexus-current-draft", "後着合成ミラー");
          document.querySelector("#editor").value = "後着合成の未保存本文";
        }
        return active;
      };
    }
    let during;
    try {
      during = await result();
    } finally {
      IDBDatabase.prototype.transaction = original;
    }
    await pendingWrite;
    const after = await result();
    return { initial, during, after };
  }, raced);
}

function state(capture) {
  const { archive, receipt } = capture;
  const note = archive.records.notes[0].value;
  const attachment = archive.records.attachments[0].value;
  assert.equal(attachment.memoId, note.id);
  assert.equal(note.attachmentId, attachment.id);
  assert.equal(sha(Buffer.from(attachment.blob.data, "base64")), attachment.blob.sha256);
  return {
    coverage: archive.coverage,
    schemaVersion: archive.source.schema,
    revision: note.revision,
    counts: receipt.counts,
    canonicalRecordsSha256: sha(JSON.stringify(archive.records)),
    attachmentSha256: attachment.blob.sha256,
    draftSha256: sha(JSON.stringify(archive.draft)),
    mirrorSha256: sha(JSON.stringify(archive.mirror)),
    draftStableInTransactionWindow: archive.draftStable,
    mirrorStableInTransactionWindow: archive.mirrorStable,
  };
}

async function main() {
  const [head, tree] = execFileSync("git", ["-C", srl, "show", "-s", "--format=%H %T"],
    { encoding: "utf8" }).trim().split(" ");
  assert.equal(head, "65442980945491d4a7010e23a508718b751566d3");
  assert.equal(tree, "24bedc443506a62506d5df161714c337eaed6c9f");
  const report = {
    format: "SRL19-DR-SNAPSHOT-STABILITY/1", runId: randomUUID(), startedAt: new Date().toISOString(),
    source: { head, tree, captureScriptSha256: sha(await fs.readFile(source)) },
    platform: process.platform, node: process.version, chromeSandbox: true, cases: [],
  };
  const server = http.createServer((_, res) => res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
    .end('<!doctype html><meta charset=utf-8><textarea id="editor">合成の未保存本文</textarea><input id="titleInput" value="合成">'));
  await once(server.listen(0, "127.0.0.1"), "listening");
  const origin = "http://127.0.0.1:" + server.address().port;
  let browser;
  try {
    browser = await chromium.launch({
      executablePath: process.env.SRL19_CHROMIUM_EXECUTABLE || undefined,
      channel: process.env.SRL19_BROWSER_CHANNEL || undefined,
      chromiumSandbox: true, headless: true, args: ["--disable-background-networking", "--disable-sync", "--no-first-run"],
    });
    report.browser = browser.version();
    const page = await browser.newPage({ serviceWorkers: "block" });
    await page.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    await page.goto(origin + "/srl18-readonly-fixture");
    await page.addScriptTag({ path: source });
    await page.evaluate(() => new Promise((resolve, reject) => {
      localStorage.setItem("memo-nexus-current-draft", "合成ミラー");
      const request = indexedDB.open("memo-nexus", 8);
      request.onerror = () => reject(request.error);
      request.onupgradeneeded = () => {
        request.result.createObjectStore("notes", { keyPath: "id" })
          .add({ id: "n", body: "合成の保存本文", revision: 7, attachmentId: "a" });
        request.result.createObjectStore("attachments", { keyPath: "id" })
          .add({ id: "a", memoId: "n", blob: new Blob([new Uint8Array([1, 2, 3, 4])], { type: "application/octet-stream" }) });
      };
      request.onsuccess = () => { request.result.close(); resolve(); };
    }));

    const stable = await comparison(page, false);
    const baseline = state(stable.initial);
    assert.deepEqual(state(stable.during), baseline);
    assert.deepEqual(state(stable.after), baseline);
    report.cases.push({ case: "stable-independent-readonly-captures", status: "PASS", baseline });

    const raced = await comparison(page, true);
    const before = state(raced.initial);
    const during = state(raced.during);
    const after = state(raced.after);
    assert.equal(during.revision, 7);
    assert.equal(after.revision, 8);
    assert.deepEqual(after.counts, before.counts);
    assert.equal(during.attachmentSha256, before.attachmentSha256);
    assert.notEqual(after.attachmentSha256, before.attachmentSha256);
    assert.equal(during.canonicalRecordsSha256, before.canonicalRecordsSha256);
    assert.notEqual(after.canonicalRecordsSha256, before.canonicalRecordsSha256);
    assert.equal(during.draftStableInTransactionWindow, false);
    assert.equal(during.mirrorStableInTransactionWindow, false);
    assert.equal(during.coverage, "partial");
    assert.notEqual(after.draftSha256, before.draftSha256);
    assert.notEqual(after.mirrorSha256, before.mirrorSha256);
    report.cases.push({ case: "same-row-counts-hide-revision-change-readonly-pair-consistent-with-different-live-mirror",
      status: "PASS", before, during, after });
    report.status = "PASS";
  } catch (error) {
    report.status = "FAIL";
    report.error = error.stack.slice(0, 2500);
  } finally {
    await browser?.close();
    server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
    report.finishedAt = new Date().toISOString();
    await fs.writeFile(output, JSON.stringify(report, null, 2) + "\n", { flag: "wx" });
  }
  console.log(report.status, report.cases.length);
  if (report.status !== "PASS") process.exitCode = 1;
}
main().catch(error => { console.error(error); process.exitCode = 1; });
