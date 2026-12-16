const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

async function main() {
  const { chromium } = require(path.resolve(process.argv[2]));
  const active = await fs.readFile(path.join(__dirname, 'Storage-Lab-31.html'), 'utf8');
  const staticHtml = await fs.readFile(path.join(__dirname, 'SRL31-Owner-Static.html'), 'utf8');
  assert.doesNotMatch(staticHtml, /<(?:script|button)(?:\s|>)/i);
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const checks = [];
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.route('**/*', route => route.abort());
    await page.setContent(active);
    const trigger = key => page.locator(`button[data-case="${key}"]`).click();
    const state = key => page.locator('#state-' + key).textContent();
    await trigger('started');
    assert.equal(await state('save'), '取得中');
    assert.equal(await state('physical'), '未確認');
    checks.push('capture-in-progress');
    await trigger('verify');
    assert.equal(await state('readback'), '検証中');
    checks.push('verification-is-separate');
    await trigger('saved');
    assert.equal(await state('freshness'), 'UNKNOWN');
    assert.equal(await state('recovery'), '未試験');
    checks.push('readback-does-not-prove-freshness-or-recovery');
    await trigger('media');
    assert.equal(await state('physical'), '合成で一致');
    await trigger('conflict');
    assert.match(await state('freshness'), /HOLD/);
    checks.push('separate-media-readback-and-conflict');
    await trigger('missing');
    assert.match(await state('recovery'), /不足/);
    await trigger('failed');
    assert.equal(await state('readback'), '失敗');
    await trigger('approval');
    assert.equal(await state('recovery'), '承認待ち');
    checks.push('missing-failure-and-approval-wait');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    checks.push('narrow-viewport');
    const noScript = await browser.newPage({ javaScriptEnabled: false });
    await noScript.setContent(staticHtml);
    assert.match(await noScript.locator('body').textContent(), /独立保全/);
    checks.push('static-without-script');
  } finally { await browser.close(); }
  console.log(JSON.stringify({ checks, passed: checks.length }));
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
