/* Execute the fixed browser harness with a body oracle and a fresh post-fault view. */
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');

const source = path.resolve(process.argv[2]);
const stock = path.join(source, 'restore-history.e2e.cjs');
const code = fs.readFileSync(stock, 'utf8');
const digest = createHash('sha256').update(code).digest('hex');
assert.equal(digest, '74bd2a25b96ee6d6ab19affb08f18e575f56b240a49ce250b70a0ae940d19bdf');

const priorOracle = 'const expectedBody = await rescue.locator("#rescue-text").textContent();';
const testOnlyOracle = [
  'const expectedBody = "version in the ZIP";',
  'const displayed = await rescue.locator("#rescue-text").textContent();',
  'assert.ok(displayed.startsWith(expectedBody + "\\n\\n出典形式 "));',
].join('\n      ');
assert.equal(code.split(priorOracle).length, 2);
const priorDeletion = 'src.on("dialog", d => d.accept());';
const newDeletion = [
  'await src.reload();',
  'await src.waitForFunction(() => db?.version === 8 && localSaveConfigVerified);',
  priorDeletion,
].join('\n    ');
assert.equal(code.split(priorDeletion).length, 2);
process.argv = [process.argv[0], stock, 'edge'];
const harness = new Module(stock, module);
harness.filename = stock;
harness.paths = Module._nodeModulePaths(source);
harness._compile(code.replace(priorOracle, testOnlyOracle).replace(priorDeletion, newDeletion), stock);
