"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { TRIAL, sha, gif, startServer, startDenyProxy, observer, inspect, manuscript,
  ready, eventually, edit, choose, attachGif } = require("./browser-kit.cjs");

const spec = "SRL15-MR11-BROWSER-1.0";
const playwrightModule = process.env.MR11_PLAYWRIGHT_MODULE || "playwright";
const { chromium } = require(playwrightModule);
const playwrightVersion = require(path.join(path.dirname(require.resolve(playwrightModule)), "package.json")).version;
const base = path.resolve(__dirname, "..");
const roots = Object.fromEntries(["472", "473", "477"].map((id) => [id, path.join(base, "fixtures", id)]));
roots.candidate = path.resolve(process.env.MR11_CANDIDATE || path.join(base, "memo-bi-bx"));
const fixed = {
  472: ["2b53f2a64eacae9cd2a011822dd26da9e1f75a59"],
  473: ["71880357178a121e9f3a80d761d20e952a32d470"],
  477: ["7d9bc0d18bdea9fec18976fe3319ff0604251538", "0474dcca0b47d0ea0e3ad98d6024e1ab831276f9"],
};
const channel = process.env.MR11_BROWSER || "chromium";
const optionalRenderAssets = new Map([
  ["https://cdn.jsdelivr.net/npm/katex@0.16.22/dist/katex.min.css", "text/css"],
  ["https://cdn.jsdelivr.net/npm/@highlightjs/cdn-assets@11.11.1/highlight.min.js", "application/javascript"],
  ["https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.min.js", "application/javascript"],
  ["https://cdn.jsdelivr.net/npm/katex@0.16.22/dist/katex.min.js", "application/javascript"],
  ["https://cdn.jsdelivr.net/npm/mathjs@15.2.0/lib/browser/math.js", "application/javascript"],
]);
const before = { title: "SRL15 synthetic title G1", body: "SRL15 synthetic manuscript generation 1\n\nOnly a disposable fixture." };
const current = { title: "SRL15 synthetic title G2", body: "SRL15 synthetic manuscript generation 2\n\nOnly a disposable fixture." };
const report = { spec, startedAt: new Date().toISOString(), host: os.hostname(), os: os.release(),
  node: process.version, playwrightVersion, channel, fixtureId: "SRL15-MR11-BROWSER-G1-G2",
  workerMode: "blocked for direct source comparison, allowed in BO-02 only",
  renderingIsolation: "Known optional CDN assets receive empty synthetic responses without network.",
  releases: {}, responses: [], blocked: [], renderStubs: [], cases: [], browsers: [] };

function git(dir, ...args) {
  try {
    return execFileSync("git", ["-c", "safe.directory=" + dir.replaceAll("\\", "/"),
      "-c", "core.quotePath=false", "-C", dir, ...args], { encoding: "utf8" }).trim();
  } catch (error) { throw new Error("Unable to verify fixed work source: " + error.stderr?.toString()); }
}

async function establishSourceIdentities(useCandidate) {
  const gitDir = process.env.MR11_GIT_INPUTS ? path.resolve(process.env.MR11_GIT_INPUTS) : path.join(base, "memo-bi-bx");
  for (const id of Object.keys(fixed)) {
    const [head, listedTree] = fixed[id];
    const tree = git(gitDir, "show", "-s", "--format=%T", head);
    if (listedTree) assert.equal(tree, listedTree);
    const files = {};
    for (const name of ["index.html", "app.js", "offline-worker.js", "offline-shell-manifest.js", "package-lock.json"]) {
      const bytes = await fs.readFile(path.join(roots[id], name));
      assert.equal(git(gitDir, "hash-object", "--no-filters", path.join(roots[id], name)),
        git(gitDir, "rev-parse", head + ":" + name), "Archived file matches fixed Git blob " + id + ":" + name);
      files[name] = sha(bytes);
    }
    report.releases[id] = { head, tree, entryFileSha256: files };
  }
  if (useCandidate) report.releases.candidate = { ...Object.fromEntries(git(roots.candidate, "show", "-s",
    "--format=%H %T").split(" ").map((part, index) => [index === 0 ? "head" : "tree", part])),
    trackedStatus: git(roots.candidate, "status", "--short", "--untracked-files=no"),
    appJsSha256: sha(await fs.readFile(path.join(roots.candidate, "app.js"))) };
}

async function main() {
  const output = path.join(__dirname, "runs");
  await fs.mkdir(output, { recursive: true });
  const run = await fs.mkdtemp(path.join(output, "compare-"));
  report.runId = path.basename(run);
  const logfile = path.join(run, "results.json");
  const save = () => fs.writeFile(logfile, JSON.stringify(report, null, 2) + "\n");
  const useCandidate = process.argv.includes("--candidate");
  const only = process.argv.find((argument) => argument.startsWith("--only="))?.slice("--only=".length).split(",");
  if (only) report.selectedCases = only;
  console.log("RUN", report.runId);
  await save();
  const resources = [];
  const contexts = [];
  try {
    await establishSourceIdentities(useCandidate);
    const shared = await startServer(roots, "472", report.responses);
    resources.push(shared);
    const legacy = await startServer(roots, "472", report.responses);
    resources.push(legacy);
    const protectedApp = await startServer(roots, useCandidate ? "candidate" : "477", report.responses,
      { port: useCandidate ? 48722 : 0 });
    resources.push(protectedApp);
    report.origins = { shared: shared.origin, old: legacy.origin, protected: protectedApp.origin };
    const allowed = new Set(Object.values(report.origins));
    const proxy = await startDenyProxy(report.blocked, allowed);
    resources.push(proxy);
    const prefix = useCandidate ? TRIAL : "/";
    const legacyAppUrl = legacy.origin + prefix;
    const protectedAppUrl = protectedApp.origin + prefix;
    const launch = async (profile, allowWorker = false) => {
      const context = await chromium.launchPersistentContext(path.join(run, profile), {
        headless: true, chromiumSandbox: true, acceptDownloads: true,
        ...(channel === "edge" ? { channel: "msedge" } : {}),
        serviceWorkers: allowWorker ? "allow" : "block", viewport: { width: 1280, height: 900 },
        proxy: { server: proxy.url, bypass: "<-loopback>" },
        args: ["--no-first-run", "--disable-background-networking", "--disable-quic",
          ...(process.argv.includes("--crash") ? ["--enable-automation"] : [])],
        timeout: 16000,
      });
      contexts.push(context);
      context.setDefaultTimeout(18000);
      const cdp = await context.newCDPSession(context.pages()[0]);
      report.browsers.push({ profile, ...(await cdp.send("Browser.getVersion")) });
      await cdp.detach();
      await context.route("**/*", (route) => {
        const url = new URL(route.request().url());
        if (allowed.has(url.origin)) return route.continue();
        const stub = optionalRenderAssets.get(url.href);
        if (stub) {
          report.renderStubs.push(url.href);
          return route.fulfill({ status: 200, contentType: stub, body: "" });
        }
        report.blocked.push({ via: "route", method: route.request().method(), target: url.origin });
        return route.abort();
      });
      return context;
    };
    async function record(id, work) {
      if (only && !only.some((initial) => id.startsWith(initial))) return;
      const startedAt = new Date().toISOString();
      try {
        const value = await work();
        report.cases.push({ id, startedAt, endedAt: new Date().toISOString(), ...value });
      } catch (error) {
        report.cases.push({ id, startedAt, endedAt: new Date().toISOString(), status: "FAIL", error: error.stack });
      }
      console.log(id, report.cases.at(-1).status);
      await save();
    }

    await record("BL-01/02/03/05 before: legacy edit on shared storage", async () => {
      const context = await launch("same-profile");
      const old = context.pages()[0];
      const reader = await observer(context, shared.origin);
      const oldInfo = await ready(old, shared.origin + prefix);
      assert.equal(oldInfo.version, 8);
      const first = await edit(old, reader, oldInfo.name, oldInfo.id, before.body, before.title);
      await old.close();
      shared.deploy("477");
      const newer = await context.newPage();
      const newInfo = await ready(newer, shared.origin + prefix);
      assert.equal(newInfo.name, oldInfo.name);
      await choose(newer, oldInfo.id);
      await edit(newer, reader, newInfo.name, oldInfo.id, current.body, current.title);
      const young = await attachGif(newer, reader, { ...newInfo, id: oldInfo.id });
      assert.ok(young.note.revision > first.note.revision);
      await newer.close();
      shared.deploy("472");
      const reopened = await context.newPage();
      const reopenedInfo = await ready(reopened, shared.origin + prefix);
      await choose(reopened, oldInfo.id);
      assert.equal(await reopened.locator("#editor").inputValue(), current.body);
      const attempted = await edit(reopened, reader, reopenedInfo.name, oldInfo.id, before.body, before.title);
      assert.ok(attempted.note.revision > young.note.revision);
      assert.deepEqual(attempted.attachments, young.attachments);
      assert.deepEqual(attempted.tombstones, young.tombstones);
      await context.close();
      const restarted = await launch("same-profile");
      const reReader = await observer(restarted, shared.origin);
      const reread = manuscript(await inspect(reReader, oldInfo.name), oldInfo.id);
      assert.deepEqual(reread, attempted);
      await restarted.close();
      return { status: "PASS", interpretation: "Reopening #472 and explicitly saving retained G1 text replaced G2 contents in the shared current database. The note revision increased. Automatic or stale-CAS rollback is not implied.",
        db: oldInfo.name, version: oldInfo.version, initial: first, before: young, after: attempted, restarted: reread };
    });

    await record("BO-01 after: same legacy edit on separate origin in same profile", async () => {
      let context = await launch("split-profile");
      const old = context.pages()[0];
      const oldReader = await observer(context, legacy.origin);
      const newReader = await observer(context, protectedApp.origin);
      const oldInfo = await ready(old, legacyAppUrl);
      const first = await edit(old, oldReader, oldInfo.name, oldInfo.id, before.body, before.title);
      const active = await context.newPage();
      const newInfo = await ready(active, protectedAppUrl);
      if (useCandidate) {
        assert.equal(await active.evaluate(() => protectedTrialStorage), true);
        assert.equal(await active.locator("#protectedTrialStorageNotice").isVisible(), true);
      }
      assert.equal(newInfo.name, oldInfo.name, "Keep the same DB name to test origin isolation itself");
      assert.equal(newInfo.version, oldInfo.version);
      assert.notEqual(newInfo.id, oldInfo.id);
      await edit(active, newReader, newInfo.name, newInfo.id, current.body, current.title);
      const young = await attachGif(active, newReader, newInfo);
      assert.equal(young.attachments[0].blob.sha256, sha(gif));
      await edit(old, oldReader, oldInfo.name, oldInfo.id, current.body, current.title);
      await old.close();
      const reopened = await context.newPage();
      const reopenedInfo = await ready(reopened, legacyAppUrl);
      await choose(reopened, oldInfo.id);
      assert.equal(await reopened.locator("#editor").inputValue(), current.body);
      const oldSaved = await edit(reopened, oldReader, reopenedInfo.name, oldInfo.id, before.body, before.title);
      assert.ok(oldSaved.note.revision > first.note.revision);
      const after = manuscript(await inspect(newReader, newInfo.name), newInfo.id);
      assert.deepEqual(after, young);
      await context.close();
      context = await launch("split-profile");
      const rereader = await observer(context, protectedApp.origin);
      const reread = manuscript(await inspect(rereader, newInfo.name), newInfo.id);
      assert.deepEqual(reread, young);
      await context.close();
      return { status: "PASS", interpretation: "Unmodified #472 can store the same G1 manuscript on its origin. The protected origin retains G2 title, body, revision, attachment bytes and tombstones after reopening the browser from the same synthetic profile.",
        db: newInfo.name, version: newInfo.version, before: young, attempted: oldSaved, after, restarted: reread };
    });

    if (process.argv.includes("--extended")) {
      const { staleZip, staleTab, historicalAw, mirror, forceClose } = require("./supplemental.cjs");
      const testOptions = { launch, roots, shared, protectedApp, protectedAppUrl, run, useCandidate };
      await record("BN-A same origin and alternate database names", async () => {
        const context = await launch("name-only");
        try {
          const app = context.pages()[0];
          const reader = await observer(context, shared.origin);
          shared.deploy("477");
          const currentInfo = await ready(app, shared.origin + TRIAL);
          const young = await edit(app, reader, currentInfo.name, currentInfo.id, current.body, current.title);
          await app.goto(shared.origin + "/__mr11_observer__");
          shared.deploy("472");
          const regular = await ready(app, shared.origin);
          assert.notEqual(regular.name, currentInfo.name);
          await edit(app, reader, regular.name, regular.id, before.body, before.title);
          const separate = manuscript(await inspect(reader, currentInfo.name), currentInfo.id);
          assert.deepEqual(separate, young);
          const daily = await ready(app, shared.origin + TRIAL);
          assert.equal(daily.name, currentInfo.name);
          await choose(app, currentInfo.id);
          const after = await edit(app, reader, daily.name, currentInfo.id, before.body, before.title);
          assert.notEqual(after.sha256, young.sha256);
          return { status: "PASS", regularDb: regular.name, sameOriginTrialDb: daily.name, before: young, separate, after,
            interpretation: "Different default DB names keep the ordinary save separate. The fixed old product can also use the same-origin trial path and write that DB through its ordinary editor." };
        } finally { await context.close(); }
      });
      await record("BK-01 historical AW conditions with a newly generated fixture", () => historicalAw(testOptions));
      await record("BL-06 before: rollback via historical ZIP with clock skew", () => staleZip(testOptions, false));
      if (useCandidate) await record("BP-01 after: rollback via historical ZIP with clock skew", () => staleZip(testOptions, true));
      await record("BL-04/13 stale two-tab edit", () => staleTab(testOptions));
      await record("BL-04M stale two-tab edit across #472 and #477", () => staleTab(testOptions, true));
      await record("BL-07 mirror restore on restart", () => mirror(testOptions, useCandidate));
      if (process.argv.includes("--crash")) {
        await record("BL-11/12 isolated crash and process restart", () => forceClose(testOptions));
      }
      await record("BL-10 / BO-02 separate cached old shell", async () => {
        let context = await launch("offline-profile", true);
        let old = context.pages()[0];
        let active = await context.newPage();
        const oldReader = await observer(context, legacy.origin);
        const newReader = await observer(context, protectedApp.origin);
        const oldInfo = await ready(old, legacyAppUrl);
        const newInfo = await ready(active, protectedAppUrl);
        await edit(old, oldReader, oldInfo.name, oldInfo.id, current.body, current.title);
        await edit(active, newReader, newInfo.name, newInfo.id, current.body, current.title);
        const young = await attachGif(active, newReader, newInfo);
        async function prepare(page) {
          await page.locator("#settingsBtn").click();
          await page.locator("#prepareOfflineBtn").click();
          await page.waitForFunction(() => document.querySelector("#offlinePreparationStatus").dataset.ready === "true");
          return page.evaluate(async () => {
            const registration = await navigator.serviceWorker.getRegistration();
            return { scope: registration.scope, script: registration.active.scriptURL, names: await caches.keys() };
          });
        }
        const workers = [await prepare(old), await prepare(active)];
        assert.notEqual(new URL(workers[0].scope).origin, new URL(workers[1].scope).origin);
        await context.close();
        context = await launch("offline-profile", true);
        const offlineReader = await observer(context, legacy.origin);
        const offlineProtectedReader = await observer(context, protectedApp.origin);
        old = context.pages()[0];
        active = await context.newPage();
        await context.setOffline(true);
        await ready(old, legacyAppUrl);
        await ready(active, protectedAppUrl);
        assert.equal(await old.locator("#editor").inputValue(), current.body);
        const oldSaved = await edit(old, offlineReader, oldInfo.name, oldInfo.id, before.body, before.title);
        const after = manuscript(await inspect(offlineProtectedReader, newInfo.name), newInfo.id);
        assert.deepEqual(after, young);
        await context.close();
        return { status: "PASS", workers, before: young, oldSaved, after,
          interpretation: "Both registered product Service Workers loaded offline after an isolated browser restart. The old worker's edit changed only the legacy origin." };
      });
    }
    if (report.cases.some((entry) => entry.status === "FAIL")) process.exitCode = 1;
  } catch (error) {
    report.fatalError = error.stack;
    console.error(error);
    process.exitCode = 1;
  } finally {
    for (const context of contexts.reverse()) await context.close().catch(() => {});
    for (const resource of resources.reverse()) await resource.close();
    report.endedAt = new Date().toISOString();
    await save();
    console.log("RESULTS", logfile);
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
