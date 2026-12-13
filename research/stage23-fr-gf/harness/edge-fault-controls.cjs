"use strict";
const assert = require("node:assert/strict");
const { randomBytes } = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");

function installFailure({ noteId, mode }) {
  const put = IDBObjectStore.prototype.put;
  const outcome = { mode, writes: 0, aborts: 0, completes: 0, errorName: null };
  IDBObjectStore.prototype.put = function (...args) {
    const request = put.apply(this, args);
    if (this.name !== "notes" || args[0]?.id !== noteId || this.transaction.mode !== "readwrite") return request;
    const affected = this.transaction;
    outcome.writes++;
    if (mode === "injected-quota") {
      // Surface a synthetic quota error on a genuine aborted browser transaction.
      Object.defineProperty(affected, "error", { get: () => new DOMException("SRL23 synthetic quota fault", "QuotaExceededError") });
    }
    affected.addEventListener("abort", () => {
      outcome.aborts++;
      outcome.errorName = affected.error?.name ?? null;
    });
    affected.addEventListener("complete", () => outcome.completes++);
    affected.abort();
    return request;
  };
  window.__srl23Failure = outcome;
  window.__srl23ReleaseFault = () => { IDBObjectStore.prototype.put = put; };
}

async function runFaultControls({ editor, reader, note, replace, current, test, poll, committed,
  readNote, digestFields, hash, transport, root }) {
  const downloadDir = path.join(root, "synthetic-rescue-output");
  await fs.mkdir(downloadDir);
  await transport.send("Browser.setDownloadBehavior", { behavior: "allowAndName", downloadPath: downloadDir });

  for (const mode of ["transaction-abort", "injected-quota"]) {
    await test(mode + "-keeps-durable-and-editor-copy", async row => {
      const before = await reader.evaluate(readNote, note);
      assert.ok(before, "could not read synthetic durable baseline");
      const expected = "Stage 23 retained draft after " + mode;
      const status = editor.locator("#browserSaveStatusBtn");
      row.before = digestFields(before);
      await editor.evaluate(installFailure, { noteId: note.id, mode });
      try {
        await replace("#editor", expected);
        await poll(async () => {
          row.failure = await editor.evaluate(() => ({ ...__srl23Failure }));
          row.statusDuringFault = await status.getAttribute("data-state");
          return row.failure.aborts > 0 && row.statusDuringFault === "error";
        }, "notes transaction did not abort with an editor save error");
        const durable = await reader.evaluate(readNote, note);
        const editing = await current();
        row.durableDuringFault = digestFields(durable);
        row.editorDuringFault = digestFields(editing);
        assert.deepEqual(durable, before, "fault changed the durable row");
        assert.equal(editing.body, expected, "fault removed the edited draft");
        assert.equal(row.failure.completes, 0);
        if (mode === "injected-quota") assert.equal(row.failure.errorName, "QuotaExceededError");

        const combined = editor.locator("#combinedSaveStatusBtn");
        await (await status.isVisible() ? status : combined).click();
        const rescue = editor.locator("#editorRescueTextBtn");
        await rescue.click();
        const rescued = await poll(async () => {
          const names = await fs.readdir(downloadDir);
          for (const name of names) {
            if (name.endsWith(".crdownload")) continue;
            const bytes = await fs.readFile(path.join(downloadDir, name));
            if (bytes.toString("utf8") === expected) return bytes;
          }
          return null;
        }, "rescue file did not match the unsaved editor draft");
        row.rescue = { bytes: rescued.length, sha256: hash(rescued) };
        assert.deepEqual(await reader.evaluate(readNote, note), before, "rescue changed the durable row");
      } finally {
        await editor.evaluate(() => __srl23ReleaseFault());
      }

      const retry = editor.locator("#editorRescueRetryBtn");
      await retry.click();
      const after = await committed(note, record => record.body === expected, "UI retry did not persist the same draft");
      assert.ok(after.revision > before.revision);
      row.afterRetry = digestFields(after);
      await poll(async () => {
        row.statusAfterRetry = await status.getAttribute("data-state");
        return row.statusAfterRetry === "saved";
      }, "save status did not acknowledge successful retry");
      await editor.keyboard.press("Escape");
    });
  }
}

async function runEngineQuotaControl({ editor, reader, note, current, test, poll, committed, readNote, digestFields, hash, cdp, origin }) {
  await test("browser-quota-override-rejects-real-transaction", async row => {
    const status = editor.locator("#browserSaveStatusBtn");
    const durable = await reader.evaluate(readNote, note);
    assert.ok(durable);
    row.before = digestFields(durable);
    const next = randomBytes(80 * 1024).toString("hex");
    const setting = await cdp.send("Storage.getUsageAndQuota", { origin });
    assert.equal(setting.overrideActive, false);
    await cdp.send("Storage.overrideQuotaForOrigin", { origin, quotaSize: 4096 });
    try {
      row.quota = await cdp.send("Storage.getUsageAndQuota", { origin });
      assert.equal(row.quota.overrideActive, true);
      assert.equal(row.quota.quota, 4096);
      await editor.locator("#editor").click();
      await editor.keyboard.press("Control+a");
      await editor.keyboard.insertText(next);
      row.statusDuringFault = await status.getAttribute("data-state");
      await poll(async () => {
        row.statusDuringFault = await status.getAttribute("data-state");
        row.quotaEvents = await editor.evaluate(() => __srl23InputTrace.filter(item =>
          item.type.startsWith("tx-") && item.errorName === "QuotaExceededError"));
        return row.statusDuringFault === "error" && row.quotaEvents.length > 0;
      }, "browser quota override did not yield a real IndexedDB QuotaExceededError");
      const ui = await current();
      assert.equal(hash(ui.body), hash(next), "large unsaved draft lost during browser quota error");
      row.editorDuringFault = digestFields(ui);
      const after = await reader.evaluate(readNote, note);
      row.durableDuringFault = digestFields(after);
      assert.deepEqual(after, durable);
    } finally {
      await cdp.send("Storage.overrideQuotaForOrigin", { origin });
    }
    row.quotaAfterReset = await cdp.send("Storage.getUsageAndQuota", { origin });
    assert.equal(row.quotaAfterReset.overrideActive, false);
    const responsiveStatus = editor.locator("#combinedSaveStatusBtn");
    await (await status.isVisible() ? status : responsiveStatus).click();
    await editor.locator("#editorRescueRetryBtn").click();
    const after = await committed(note, record => record.body === next, "retry after restoring origin quota did not commit");
    row.afterRetry = digestFields(after);
    assert.ok(after.revision > durable.revision);
  });
}

module.exports = { runFaultControls, runEngineQuotaControl };
