"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const path = require("node:path");
const { pathToFileURL } = require("node:url");
const { chromium } = require(process.env.MR11_PLAYWRIGHT_MODULE || "playwright");
const { TRIAL, gif, sha, startServer, startDenyProxy, observer, inspect, ready, edit, attachGif } =
  require("./browser-kit.cjs");

async function main() {
  const report = { specification: "SRL15-BQ-BV/1", source: "7d9bc0d18bdea9fec18976fe3319ff0604251538",
    started: new Date().toISOString(), cases: [], scope: "fixed #477 rescue core, not original R4 overlay" };
  const directory = await fs.mkdtemp(path.join(__dirname, "runs", "rescue-"));
  report.runId = path.basename(directory);
  const server = await startServer({ fixed: path.resolve(__dirname, "../fixtures/477") }, "fixed", []);
  const proxy = await startDenyProxy([]);
  const options = {
    headless: true, chromiumSandbox: true, serviceWorkers: "block",
    proxy: { server: proxy.url, bypass: "127.0.0.1" },
    args: ["--disable-background-networking", "--disable-sync", "--no-first-run"], timeout: 12000
  };
  const profile = path.join(directory, "profile");
  let context;
  try {
    context = await chromium.launchPersistentContext(profile, options);
    report.browser = context.browser().version();
    report.origin = server.origin;
    const [page] = context.pages();
    const reader = await observer(context, server.origin);
    const record = await ready(page, server.origin + TRIAL);
    const title = "SRL15 synthetic rescue";
    const body = "SRL15 rescue fixture — exact body";
    await edit(page, reader, record.name, record.id, body, title);
    await attachGif(page, reader, record);
    await page.evaluate(async () => {
      const tx = db.transaction("note-tombstones", "readwrite");
      tx.objectStore("note-tombstones").add({ noteId: "sr15-rescue-deleted", deletionId: "demo-tombstone",
        schemaVersion: 1, deletedAt: new Date(1700000000000).toISOString() });
      await new Promise((resolve, reject) => {
        tx.oncomplete = resolve;
        tx.onabort = () => reject(tx.error);
      });
    });
    const original = await inspect(reader, record.name);
    await context.close();
    context = await chromium.launchPersistentContext(profile, options);
    const [rescue] = context.pages();
    await rescue.goto(server.origin + TRIAL + "backup-workspace/trial-rescue.html");
    const extract = await rescue.evaluate(async ({ name, id }) => {
      const api = await import("./trial-rescue.js");
      const bank = await api.inspectBank(name);
      const file = await api.exportRescue(bank);
      const note = await api.exportRescue(bank, id);
      return { all: JSON.parse(await file.text()), note: JSON.parse(await note.text()) };
    }, record);
    assert.equal(extract.all.restoreAllowed, false);
    assert.equal(extract.note.records.notes.length, 1);
    assert.equal(extract.note.records.notes[0].body, body);
    assert.equal(extract.note.records.notes[0].title, title);
    assert.equal(extract.note.records.notes[0].revision, original.stores.notes.find(note => note.id === record.id).revision);
    assert.deepEqual(extract.all.records["note-tombstones"], original.stores["note-tombstones"]);
    assert.ok(extract.note.records.attachments.some(asset => sha(Buffer.from(asset.data, "base64")) === sha(gif)));
    report.cases.push("restarted and extracted #477 title/body/GIF/tombstone/revision", "separate selective export");
    await rescue.evaluate(() => {
      const open = IDBFactory.prototype.open;
      IDBFactory.prototype.open = function (name, version) {
        if (name.startsWith("memo-nexus-daily-trial")) throw new DOMException("synthetic read refusal", "SecurityError");
        return open.call(this, name, version);
      };
    });
    await assert.rejects(rescue.evaluate(async name => {
      const api = await import("./trial-rescue.js");
      await api.inspectBank(name);
    }, record.name), /synthetic read refusal/);
    const readback = await observer(context, server.origin);
    assert.deepEqual(await inspect(readback, record.name), original);
    report.cases.push("injected IDB permission refusal keeps original unchanged");
    const lab = await context.newPage({ viewport: { width: 390, height: 844 } });
    const file = path.join(__dirname, "Storage-Lab-15.html");
    const labPath = await fs.access(file).then(() => file, () =>
      path.resolve(__dirname, "../srl-bi-bx/research/stage15-bi-bx/Storage-Lab-15.html"));
    await lab.goto(pathToFileURL(labPath).href);
    await lab.locator("#old").click();
    assert.equal(await lab.locator("#body").textContent(), "草稿");
    await lab.locator("#reset").click();
    await lab.locator("[value=origin]").check();
    await lab.locator("#old").click();
    assert.equal(await lab.locator("#body").textContent(), "校了稿");
    await lab.locator("#copy").click();
    await lab.locator("#check").click();
    await lab.locator("#restore").click();
    await lab.locator("#approve").click();
    assert.match(await lab.locator("#move").textContent(), /保留/);
    await lab.locator("#witness").click();
    assert.match(await lab.locator("#auth").textContent(), /HOLD/);
    assert.equal(await lab.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    report.cases.push("standalone model 390px interaction and rendering smoke");
    report.status = "PASS";
  } catch (error) {
    report.status = "FAIL";
    report.error = error.stack;
    throw error;
  } finally {
    report.finished = new Date().toISOString();
    await Promise.allSettled([context?.close(), server.close(), proxy.close()]);
    await fs.writeFile(path.join(directory, "rescue-and-lab.json"), JSON.stringify(report, null, 2) + "\n");
    console.log(report.runId, report.status, report.cases.length);
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
