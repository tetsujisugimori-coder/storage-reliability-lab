const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

async function main() {
  const [playwright, labelPreview] = process.argv.slice(2);
  const { chromium } = require(path.resolve(playwright));
  const active = await fs.readFile(path.join(__dirname, 'Storage-Lab-30.html'), 'utf8');
  const staticPage = await fs.readFile(path.join(__dirname, 'SRL30-Owner-Static.html'), 'utf8');
  assert.doesNotMatch(staticPage, /<(?:script|button)(?:\s|>)/i);
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.route('**/*', route => route.abort());
    await page.setContent(active);
    const click = key => page.locator(`[data-action="${key}"]`).click();
    const value = key => page.locator('#value-' + key).textContent();
    const checks = ['static contains no script'];
    await click('read');
    assert.equal(await value('readback'), '確認前');
    await click('commit');
    await click('read');
    assert.match(await value('db'), /完了/);
    assert.match(await value('readback'), /一致/);
    checks.push('DB commit distinguished from separate readback');
    await click('zip');
    assert.match(await value('zip'), /退避候補/);
    assert.equal(await value('full'), '未取得');
    await click('archive');
    assert.match(await value('full'), /目録一致/);
    assert.equal(await value('restore'), '保留');
    checks.push('portable export and full archive separate');
    await click('compare');
    assert.match(await value('restore'), /試験待ち/);
    assert.equal(await value('freshness'), 'UNKNOWN');
    await click('fail');
    assert.equal(await value('restore'), '保留');
    checks.push('input match is not a restore or latestness verdict');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    checks.push('mobile width');
    const noScript = await browser.newPage({ javaScriptEnabled: false, viewport: { width: 390, height: 844 } });
    await noScript.setContent(staticPage);
    assert.match(await noScript.locator('body').textContent(), /確定記録/);
    checks.push('static preview works without JavaScript');
    if (labelPreview) {
      const fixedCopy = await fs.readFile(path.join(labelPreview, 'index.html'), 'utf8');
      const captureCopy = await fs.readFile(path.join(labelPreview, 'backup-workspace', 'index.html'), 'utf8');
      await noScript.route('**/*', route => route.abort());
      await noScript.setContent(fixedCopy);
      assert.equal(await noScript.locator('#settingsBackupBtn').textContent(), 'バックアップZIPを書き出す');
      assert.match(await noScript.locator('body').textContent(), /別プロファイルでは削除履歴/);
      await noScript.setContent(captureCopy);
      assert.equal(await noScript.locator('#capture').count(), 1);
      assert.equal(await noScript.locator('#recovery-check-receipt').count(), 1);
      assert.match(await noScript.locator('body').textContent(), /ここで保存するのは \.mnbackup 本体/);
      checks.push('patched product HTML labels preserve separate action and receipt controls');
    }
    console.log(JSON.stringify({ checks, passed: checks.length }, null, 2));
  } finally { await browser.close(); }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
