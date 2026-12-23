import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, existsSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { observeActiveOperatorRelayBindingNames } from './inspect-operator-relay-active-version-bindings.mjs';

const accountId = 'fixture-account';
const workerName = 'founder-control-room';
const apiToken = 'FIXTURE_ONLY';
const expectedSha = 'a'.repeat(40);
const deploymentId = 'bdf7184f-efaf-4e95-a0d4-955b242518c7';
const versionId = 'ef6d828e-3ff4-45b2-88ff-ff028969e0c4';
const otherVersion = '0f6d828e-3ff4-45b2-88ff-ff028969e0c4';
const otherDeployment = 'adf7184f-efaf-4e95-a0d4-955b242518c7';
const bundle = (versions = [{ version_id: versionId, percentage: 100 }], id = deploymentId) =>
  ({ deployments: [{ id, created_on: '2026-12-17T05:46:48.472Z', versions }] });
const value = (names = [], tag = expectedSha, id = versionId) =>
  ({ id, annotations: { 'workers/tag': tag }, resources: {
    bindings: names.map(name => ({ name, text: 'PRIVATE_FIXTURE_VALUE', type: 'plain_text' })),
  } });
const fixture = (responses) => {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push(url);
    assert.equal(init.method, 'GET');
    assert.equal(init.body, undefined);
    assert.equal(init.redirect, 'error');
    const next = responses.shift();
    if (next instanceof Response) return next;
    if (next instanceof Error) throw next;
    return Response.json({ success: true, result: next });
  };
  return { calls, fetchImpl };
};
const run = async (responses, overrides = {}) => {
  const f = fixture(responses);
  const receipt = await observeActiveOperatorRelayBindingNames({ accountId, workerName, apiToken,
    expectedSha, fetchImpl: f.fetchImpl, ...overrides });
  return { receipt, calls: f.calls };
};

test('separately observes Claude and Muse names on exact active version, never values', async () => {
  const { receipt, calls } = await run([bundle(), value([
    'ANTHROPIC_API_KEY', 'FCR_RELAY_ANTHROPIC_MODEL', 'FCR_REMOTE_MCP_OPERATOR_CLIENT_MAP',
    'FCR_RELAY_MUSE_MODEL', 'UNDECLARED_PRIVATE_NAME',
  ]), bundle()]);
  assert.equal(receipt.status, 'OBSERVED');
  assert.equal(receipt.activeDeploymentId, deploymentId);
  assert.equal(receipt.activeVersionId, versionId);
  assert.equal(receipt.exactSourceTagMatched, true);
  assert.deepEqual(receipt.claude, { credentialPresent: true, modelPresent: true, operatorMapPresent: true, allNamesPresent: true });
  assert.deepEqual(receipt.muse, { credentialPresent: false, modelPresent: true, operatorMapPresent: true, allNamesPresent: false });
  assert.equal(receipt.providerLiveProven, false);
  assert.equal(receipt.canAuthorizeProviderMutation, false);
  assert.doesNotMatch(JSON.stringify(receipt), /PRIVATE_FIXTURE_VALUE|UNDECLARED_PRIVATE_NAME|FIXTURE_ONLY/);
  assert.deepEqual(calls.map(u => u.split('/scripts/founder-control-room')[1]),
    ['/deployments?page=1&per_page=20', '/versions/' + versionId, '/deployments?page=1&per_page=20']);
});

test('model configuration is observed even when it is a plain-text binding; source drift separate', async () => {
  const { receipt } = await run([bundle(), value(['FCR_RELAY_ANTHROPIC_MODEL', 'FCR_RELAY_MUSE_MODEL'], 'b'.repeat(40)), bundle()]);
  assert.equal(receipt.status, 'OBSERVED');
  assert.equal(receipt.exactSourceTagMatched, false);
  for (const identity of ['claude','muse']) {
    assert.equal(receipt[identity].modelPresent, true);
    assert.equal(receipt[identity].credentialPresent, false);
    assert.equal(receipt[identity].operatorMapPresent, false);
  }
});
test('missing credential prevents any provider call, no fabricated negative fact', async () => {
  const { receipt, calls } = await run([], { apiToken: '' });
  assert.equal(calls.length, 0);
  assert.equal(receipt.status, 'BLOCKED');
  assert.equal(receipt.claude.credentialPresent, null);
});
test('split traffic fails closed, no version read', async () => {
  const { receipt, calls } = await run([bundle([{ version_id: versionId, percentage: 50 }, { version_id: otherVersion, percentage: 50 }])]);
  assert.equal(receipt.status, 'BLOCKED');
  assert.equal(calls.length, 1);
  assert.equal(receipt.muse.allNamesPresent, null);
});
test('reject missing/duplicate/empty binding metadata or mismatched version identity', async () => {
  for (const invalid of [{ id: versionId }, value([]), value(['MODEL_API_KEY', 'MODEL_API_KEY']), value(['MODEL_API_KEY'], expectedSha, otherVersion)]) {
    const { receipt } = await run([bundle(), invalid]);
    assert.equal(receipt.status, 'BLOCKED');
    assert.equal(receipt.claude.allNamesPresent, null);
  }
});
test('immutable active deployment identity protected against readback race', async () => {
  const { receipt } = await run([bundle(), value(['MODEL_API_KEY']), bundle([{ version_id: versionId, percentage: 100 }], otherDeployment)]);
  assert.equal(receipt.classification, 'active-deployment-changed');
  assert.equal(receipt.muse.credentialPresent, null);
});
test('HTTP denial never exposes raw provider body or missing-key inference', async () => {
  const { receipt } = await run([bundle(), new Response('PRIVATE_PROVIDER_ERROR', { status: 403 })]);
  assert.equal(receipt.status, 'BLOCKED');
  assert.equal(receipt.muse.credentialPresent, null);
  assert.doesNotMatch(JSON.stringify(receipt), /PRIVATE_PROVIDER_ERROR/);
});
test('ambiguous latest timestamp fails closed', async () => {
  const a = bundle().deployments[0], b = { ...a, id: otherDeployment };
  const { receipt } = await run([{ deployments: [a, b] }]);
  assert.equal(receipt.status, 'BLOCKED');
});
test('oversized response fails closed rather than recording metadata', async () => {
  const { receipt } = await run([bundle(), new Response('A'.repeat(1024 * 1024 + 1), { status: 200 })]);
  assert.equal(receipt.status, 'BLOCKED');
  assert.equal(receipt.claude.credentialPresent, null);
});

const cli = fileURLToPath(new URL('./inspect-operator-relay-active-version-bindings.mjs', import.meta.url));
const receiptFile = 'artifacts/operator-relay-active-version-bindings.json';
const cliFixture = (cwd, args = []) => spawnSync(process.execPath, [cli, ...args], {
  cwd, env: {}, encoding: 'utf8',
});

test('CLI rejects absent or unbounded artifact path before any provider read', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'relay-output-'));
  try {
    mkdirSync(join(cwd, 'artifacts'));
    for (const args of [[], ['--receipt-file=../outside.json']]) {
      const run = cliFixture(cwd, args);
      assert.equal(run.status, 1);
      assert.equal(run.stdout, '');
      assert.equal(run.stderr.trim(), 'OPERATOR_RELAY_RECEIPT_PATH_REQUIRED');
      assert.equal(existsSync(join(cwd, receiptFile)), false);
    }
  } finally { rmSync(cwd, { recursive: true, force: true }); }
});

test('CLI writes minimized receipt only to requested bounded file and logs fixed event', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'relay-output-'));
  try {
    mkdirSync(join(cwd, 'artifacts'));
    const run = cliFixture(cwd, ['--receipt-file=' + receiptFile]);
    assert.equal(run.status, 1); // missing diagnostic credential is BLOCKED, not success
    assert.equal(run.stdout.trim(), 'OPERATOR_RELAY_RECEIPT_WRITTEN');
    assert.equal(run.stderr, '');
    const receipt = JSON.parse(readFileSync(join(cwd, receiptFile), 'utf8'));
    assert.equal(receipt.status, 'BLOCKED');
    assert.equal(receipt.muse.credentialPresent, null);
    assert.equal(receipt.providerLiveProven, false);
  } finally { rmSync(cwd, { recursive: true, force: true }); }
});

test('CLI refuses preexisting receipt and a symlink directory', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'relay-output-'));
  try {
    mkdirSync(join(cwd, 'artifacts'));
    writeFileSync(join(cwd, receiptFile), 'unchanged');
    const args = ['--receipt-file=' + receiptFile];
    const existing = cliFixture(cwd, args);
    assert.equal(existing.status, 1);
    assert.equal(existing.stderr.trim(), 'OPERATOR_RELAY_RECEIPT_PATH_UNAVAILABLE');
    assert.equal(readFileSync(join(cwd, receiptFile), 'utf8'), 'unchanged');
    rmSync(join(cwd, 'artifacts'), { recursive: true, force: true });
    mkdirSync(join(cwd, 'untrusted'));
    symlinkSync(join(cwd, 'untrusted'), join(cwd, 'artifacts'));
    const linked = cliFixture(cwd, args);
    assert.equal(linked.status, 1);
    assert.equal(linked.stderr.trim(), 'OPERATOR_RELAY_RECEIPT_PATH_UNAVAILABLE');
    assert.equal(existsSync(join(cwd, 'untrusted/operator-relay-active-version-bindings.json')), false);
  } finally { rmSync(cwd, { recursive: true, force: true }); }
});
