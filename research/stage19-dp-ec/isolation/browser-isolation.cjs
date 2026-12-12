"use strict";

const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { randomUUID } = require("node:crypto");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");

const [srl, old, candidate, output] = process.argv.slice(2).map(value => path.resolve(value));
if (!output) throw Error("Usage: node browser-isolation.cjs <fixed-srl-repo> <fixed-memo-472> <fixed-memo-candidate> <new-json>");
const { chromium } = require(process.env.MR11_PLAYWRIGHT_MODULE || "playwright");
const { attachGif, edit, inspect, observer, ready, sha, startDenyProxy, startServer } =
  require(path.join(srl, "research/stage18-db-do/independent-kit/browser-kit.cjs"));

const expected = {
  old: ["2b53f2a64eacae9cd2a011822dd26da9e1f75a59", "c8eb0e3cd7e0a4ea867938cbf8e05a11092664e2"],
  candidate: ["bb4cf1aedef272f6cb02d3f152ffb2fe396fb75d", "e4988ffcf2cefc71c04b3d5b1ddb999fc32bb80a"],
  srl: ["65442980945491d4a7010e23a508718b751566d3", "24bedc443506a62506d5df161714c337eaed6c9f"],
};
const captures = [];
const marker = "srl19-synthetic-fixture";

function gitAt(dir, ...args) {
  return execFileSync("git", ["-C", dir, ...args], { encoding: "utf8" }).trim();
}

async function confirmSource(key, dir) {
  const pair = gitAt(dir, "show", "-s", "--format=%H %T").split(" ");
  assert.deepEqual(pair, expected[key], "Unexpected fixed HEAD/tree for " + key);
  assert.equal(gitAt(dir, "status", "--porcelain", "-uno"), "");
  captures.push({ key, head: pair[0], tree: pair[1], appSha256: key === "srl" ? null : sha(await fs.readFile(path.join(dir, "app.js"))) });
}

async function launch(root, proxy) {
  return chromium.launchPersistentContext(root, {
    executablePath: process.env.SRL19_CHROMIUM_EXECUTABLE || undefined,
    channel: process.env.SRL19_BROWSER_CHANNEL || undefined,
    headless: true,
    serviceWorkers: "allow",
    chromiumSandbox: true,
    proxy: { server: proxy.url, bypass: "<-loopback>" },
    args: ["--disable-background-networking", "--disable-sync", "--no-first-run", "--disable-gpu"],
  });
}

async function browserState(page, dbName) {
  const idb = await inspect(page, dbName);
  const web = await page.evaluate(async key => {
    const cacheKeys = (await caches.keys()).sort();
    const registrations = (await navigator.serviceWorker.getRegistrations()).map(item =>
      ({ scope: item.scope, script: item.active?.scriptURL ?? null })).sort((a, b) => a.scope.localeCompare(b.scope));
    return {
      local: localStorage.getItem(key),
      session: sessionStorage.getItem(key),
      oldLocal: localStorage.getItem(key + "-old"),
      fixtureCache: cacheKeys.includes(key),
      oldCache: cacheKeys.includes(key + "-old"),
      registrations,
    };
  }, marker);
  return { db: idb.storesSha256 ?? null, attachments: idb.stores?.attachments?.map(row => row.blob?.sha256) ?? [], web };
}

async function seedBrowserMarker(page, suffix) {
  await page.evaluate(async ({ marker, suffix }) => {
    localStorage.setItem(marker + suffix, "synthetic " + suffix);
    sessionStorage.setItem(marker + suffix, "synthetic session " + suffix);
    const cache = await caches.open(marker + suffix);
    await cache.put("/srl19-synthetic-marker", new Response("synthetic " + suffix));
  }, { marker, suffix });
}

async function runCase(root, configuration, report) {
  const { id, splitOrigin, splitProfile, offline } = configuration;
  const requests = [];
  const rejects = [];
  const existing = await startServer({ candidate, old }, "candidate", requests);
  const previous = splitOrigin ? await startServer({ old }, "old", requests) : existing;
  const proxy = await startDenyProxy(rejects, new Set([existing.origin, previous.origin]));
  const candidateProfile = path.join(root, id, "candidate");
  const oldProfile = path.join(root, id, "legacy");
  const contexts = new Set();
  async function connect(profile) {
    const context = await launch(profile, proxy);
    contexts.add(context);
    return context;
  }
  try {
    const next = await connect(candidateProfile);
    const page = next.pages()[0];
    const cdp = await next.newCDPSession(page);
    report.browser = (await cdp.send("Browser.getVersion")).product;
    await cdp.detach();
    const nextInfo = await ready(page, existing.origin + "/");
    const nextReader = await observer(next, existing.origin);
    await edit(page, nextReader, nextInfo.name, nextInfo.id, "第19次 合成の新版本文", "合成の新版原稿");
    await attachGif(page, nextReader, nextInfo);
    await seedBrowserMarker(nextReader, "");
    const before = await browserState(nextReader, nextInfo.name);
    assert.ok(before.db);
    assert.equal(before.attachments.length, 1);

    if (!splitOrigin) existing.deploy("old");
    let legacy = splitProfile ? await connect(oldProfile) : next;
    let oldPage = splitProfile ? legacy.pages()[0] : await legacy.newPage();
    let oldInfo = await ready(oldPage, previous.origin + "/");
    let oldReader = await observer(legacy, previous.origin);
    if (offline) {
      assert.ok(splitOrigin && splitProfile);
      await oldPage.locator("#settingsBtn").click();
      await oldPage.locator("#prepareOfflineBtn").click();
      await oldPage.waitForFunction(() => document.querySelector("#offlinePreparationStatus")?.dataset.ready === "true",
        null, { timeout: 25000 });
      await legacy.close();
      contexts.delete(legacy);
      legacy = await connect(oldProfile);
      oldReader = await observer(legacy, previous.origin);
      oldPage = legacy.pages()[0];
      previous.available(false);
      const response = await oldPage.goto(previous.origin + "/", { waitUntil: "commit" });
      assert.ok(response?.fromServiceWorker(), "Unmodified old app must actually load through its Service Worker");
      await oldPage.locator("#appStartupGuard").waitFor({ state: "hidden" });
      await oldPage.locator("#editor").waitFor({ state: "visible" });
      oldInfo = await oldPage.evaluate(() => ({ name: db.name, id: currentId }));
    }
    const oldBefore = await browserState(oldReader, oldInfo.name);
    const separatelyAddressed = splitOrigin || splitProfile;
    assert.equal(oldBefore.web.local === before.web.local, !separatelyAddressed);
    assert.equal(oldBefore.web.fixtureCache, !separatelyAddressed);
    assert.equal(oldBefore.web.session, null);
    if (!separatelyAddressed) {
      assert.equal(nextInfo.name, oldInfo.name);
      assert.equal(nextInfo.id, oldInfo.id);
    }
    await edit(oldPage, oldReader, oldInfo.name, oldInfo.id, "第19次 合成の旧版後着本文");
    await seedBrowserMarker(oldReader, "-old");
    const oldAfter = await browserState(oldReader, oldInfo.name);
    const after = await browserState(nextReader, nextInfo.name);
    assert.notEqual(oldBefore.db, oldAfter.db, "Old app write must reach its own IndexedDB");
    assert.equal(after.db === before.db, separatelyAddressed);
    assert.equal(after.web.oldLocal === "synthetic -old", !separatelyAddressed);
    assert.equal(after.web.oldCache, !separatelyAddressed);
    assert.equal(after.web.session, before.web.session);
    assert.deepEqual(after.attachments, before.attachments);
    if (separatelyAddressed) assert.deepEqual(after.web.registrations, before.web.registrations);
    assert.ok(requests.some(row => row.release === "old" && row.pathname === "/app.js"
      && row.sha256 === captures.find(item => item.key === "old").appSha256), "Fixed old app.js served without editing");
    return {
      id, splitOrigin, splitProfile, deliveryStoppedAndServedByServiceWorker: offline, status: "PASS",
      oldBefore, oldAfter, newBefore: before, newAfter: after,
      deniedOffLoopbackCount: rejects.length,
      servedOldAppSha256: captures.find(item => item.key === "old").appSha256,
    };
  } finally {
    await Promise.allSettled([...contexts].map(context => context.close()));
    await proxy.close();
    if (splitOrigin) await previous.close();
    await existing.close();
  }
}

async function main() {
  const result = {
    format: "SRL19-B-ISOLATION/1", runId: randomUUID(), startedAt: new Date().toISOString(),
    platform: process.platform, node: process.version,
    playwright: require((process.env.MR11_PLAYWRIGHT_MODULE || "playwright") + "/package.json").version,
    chromeSandbox: true, sources: captures, cases: [],
  };
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "srl19-browser-fixtures-"));
  try {
    await confirmSource("srl", srl);
    await confirmSource("old", old);
    await confirmSource("candidate", candidate);
    for (const configuration of [
      { id: "combined", splitOrigin: true, splitProfile: true, offline: false },
      { id: "profile-only", splitOrigin: false, splitProfile: true, offline: false },
      { id: "origin-only", splitOrigin: true, splitProfile: false, offline: false },
      { id: "shared", splitOrigin: false, splitProfile: false, offline: false },
      { id: "combined-offline", splitOrigin: true, splitProfile: true, offline: true },
    ]) {
      try {
        result.cases.push(await runCase(root, configuration, result));
      } catch (error) {
        result.cases.push({ id: configuration.id, status: "FAIL", error: error.stack.slice(0, 2800) });
      }
    }
    result.status = result.cases.every(item => item.status === "PASS") ? "PASS" : "FAIL";
  } catch (error) {
    result.status = "FAIL";
    result.error = error.stack.slice(0, 2800);
  } finally {
    result.finishedAt = new Date().toISOString();
    await fs.rm(root, { recursive: true, force: true });
    await fs.writeFile(output, JSON.stringify(result, null, 2) + "\n", { flag: "wx" });
  }
  console.log(result.status, result.cases.map(item => item.id + ":" + item.status).join(" "));
  if (result.status !== "PASS") process.exitCode = 1;
}

main().catch(error => { console.error(error); process.exitCode = 1; });
