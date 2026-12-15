/* Synthetic validation controls for the fixed IA candidate. No network requests. */
const assert = require('node:assert/strict');
const { createHash, randomUUID } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const source = path.resolve(process.argv[2]);
const output = path.resolve(process.argv[3]);
const sha = data => createHash('sha256').update(data).digest('hex');
const report = { specification:'SRL28-IW-OAUTH-CONTROLS/1', runId:randomUUID(), started:new Date().toISOString(),
  environment:'Galleria Windows Codex Local /root/product26', node:process.version, checks:[] };

try {
  const testRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'srl28-ia-synthetic-'));
  for (let current = testRoot;;) {
    assert.equal(fs.existsSync(path.join(current, '.git')), false, 'The copy control requires a path outside a checkout');
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  const sample = fs.readFileSync(path.join(source, 'mcp-http-oauth.config.example.json'));
  const sampleJson = JSON.parse(sample);
  assert.deepEqual(sampleJson.allowedSubjects, []);
  const { loadConfig, validateConfig } = require(path.join(source, 'mcp-http-auth.js'));
  const { validate } = require(path.join(source, 'memo-nexus-launcher-check.js'));
  report.moduleSha256 = Object.fromEntries(['mcp-http-oauth.config.example.json','mcp-http-auth.js','memo-nexus-launcher-check.js']
    .map(name => [name, sha(fs.readFileSync(path.join(source, name)))]));
  const url = 'http://127.0.0.1:5500/';

  assert.throws(() => validateConfig(sampleJson), /invalid_configuration/);
  report.checks.push({ case:'in-memory unchanged example', expected:'invalid_configuration', status:'PASS' });

  const renamed = path.join(testRoot, 'renamed-synthetic-config.json');
  fs.writeFileSync(renamed, sample, { flag:'wx' });
  assert.equal(sha(fs.readFileSync(renamed)), sha(sample));
  assert.throws(() => loadConfig(renamed), /invalid_configuration/);
  assert.throws(() => validate(renamed, url), /invalid_configuration/);
  report.checks.push({ case:'unchanged example copied outside checkout under a different name', expected:'invalid_configuration', status:'PASS' });

  const configured = { ...sampleJson, resource:'https://resource.example.invalid/mcp', audience:'https://api.example.invalid/',
    authorization_servers:['https://issuer.example.invalid/'], allowedSubjects:['auth0|synthetic-stage28'] };
  const explicit = path.join(testRoot, 'authorized-synthetic-config.json');
  fs.writeFileSync(explicit, JSON.stringify(configured), { flag:'wx' });
  assert.deepEqual(loadConfig(explicit), configured);
  assert.deepEqual(validate(explicit, url), configured);
  report.checks.push({ case:'explicit valid synthetic configuration outside checkout', expected:'accepted', status:'PASS' });
  report.status = 'PASS';
} catch (error) {
  report.status = 'FAIL';
  report.error = error.message.split('\n')[0];
  process.exitCode = 1;
} finally {
  report.finished = new Date().toISOString();
  fs.writeFileSync(output, JSON.stringify(report, null, 2) + '\n', { flag:'wx' });
  console.log(`${report.status} ${report.checks.length}/3${report.error ? ` ${report.error}` : ''}`);
}
