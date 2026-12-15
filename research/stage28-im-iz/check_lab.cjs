const { readFileSync, writeFileSync } = require('node:fs');
const { createServer } = require('node:http');
const { createHash } = require('node:crypto');
const assert = require('node:assert/strict');
const { join } = require('node:path');

const [artifact, folder, output] = process.argv.slice(2);
const { chromium } = require(artifact);

async function check() {
  const active = readFileSync(join(folder, 'Storage-Lab-28.html'));
  const staticPage = readFileSync(join(folder, 'SRL28-Owner-Static.html'));
  const receipt = { schema: 'SRL28-HX-BROWSER/1', started: new Date().toISOString(),
    sha256: [active, staticPage].map(bytes => createHash('sha256').update(bytes).digest('hex')), cases: [] };
  const server = createServer((request, response) => {
    const found = { '/': active, '/static': staticPage }[request.url];
    if (found) response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(found);
    else response.writeHead(404).end();
  });
  let browser;
  try {
    await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
    const url = `http://127.0.0.1:${server.address().port}`;
    browser = await chromium.launch({ channel: 'msedge', headless: true, timeout: 16000,
      args: ['--disable-gpu', '--disable-background-networking', '--disable-sync'] });
    receipt.edge = browser.version();
    const page = await browser.newPage({ viewport: { width: 390, height: 800 } });
    await page.goto(url);
    const action = async (id, result, expected) => {
      await page.locator(`#${id}`).click();
      await page.waitForFunction(({ result, expected }) => document.getElementById(result).textContent.includes(expected),
        { result, expected }, { timeout: 4000 });
      receipt.cases.push({ action: id, status: 'PASS' });
    };
    await action('retry', 'event-result', '遅延完了を拒否');
    await action('readback', 'event-result', '読戻しを確認');
    assert.match(await page.locator('#ssi-status').innerText(), /Cloud保全　UNKNOWN/);
    await action('conflict', 'event-result', '救済候補を保持');
    await action('unknown', 'event-result', '過去の完了記録を保持');
    await action('media-new', 'media-result', '合成保全の照合一致');
    await action('media-restore', 'media-result', '合成隔離復元の照合一致');
    await action('media-old', 'media-result', '独立台帳より古い');
    await action('media-witness', 'media-result', '独立台帳に到達できない');
    await action('ssi-step', 'event-result', '編集中');
    await action('ssi-step', 'event-result', '保存を要求');
    await action('ssi-step', 'event-result', 'DB書込みを開始');
    await action('ssi-step', 'event-result', 'DB確定');
    await action('aba-run', 'aba-result', '後着はUNKNOWN');
    await action('aba-rollback', 'aba-result', '巻き戻り');
    await action('aba-missing', 'aba-result', '最新性　UNKNOWN');
    await action('recover-late', 'recovery-result', 'PASS　新版追記');
    await action('layers-confirm', 'layers-result', '読戻しを観測');
    await action('layers-restore', 'layers-result', '本文・添付・参照が一致');
    await action('layers-rollback', 'layers-result', '世代1が伝播');
    assert.match(await page.locator('#layers-status').innerText(), /最新性　HOLD　旧世代/);
    await action('layers-witness', 'layers-result', '最新性はUNKNOWN');
    await action('layers-key', 'layers-result', '復旧鍵なし');
    await action('layers-restore', 'layers-result', '復元はHOLD');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    receipt.cases.push({ action: 'narrow viewport', status: 'PASS' });
    const offlineView = await browser.newPage({ javaScriptEnabled: false, viewport: { width: 390, height: 800 } });
    await offlineView.goto(url + '/static');
    assert.equal(await offlineView.locator('script, button').count(), 0);
    assert.equal(await offlineView.locator('section').count(), 6);
    assert.match(await offlineView.locator('header').innerText(), /HOLD/);
    receipt.cases.push({ action: 'script-free narrow viewport', status: 'PASS' });
    receipt.status = 'PASS';
  } catch (error) {
    receipt.status = 'FAIL';
    receipt.error = String(error.message).split('\n')[0];
    process.exitCode = 1;
  } finally {
    if (browser) await browser.close();
    if (server.listening) await new Promise(resolve => server.close(resolve));
    receipt.finished = new Date().toISOString();
    writeFileSync(output, JSON.stringify(receipt, null, 2) + '\n', { flag: 'wx' });
    console.log(receipt.status, receipt.cases.length, receipt.error ?? '');
  }
}

check().catch(error => { console.error(error.message); process.exitCode = 1; });
