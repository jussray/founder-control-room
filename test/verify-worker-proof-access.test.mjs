import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyProbe, probeProofAccess, hasBlocker, PROOF_URLS } from '../scripts/verify-worker-proof-access.mjs';

test('401 and 403 are explicit proof access blockers', () => {
  for (const status of [401, 403]) assert.equal(classifyProbe(status, ''), 'BLOCKED_ACCESS');
});
test('redirects are blocked without following authentication targets', () => {
  for (const status of [301, 302, 307, 308]) assert.equal(classifyProbe(status, ''), 'BLOCKED_REDIRECT');
});
test('successful response must identify canonical service', () => {
  assert.equal(classifyProbe(200, ''), 'BLOCKED_IDENTITY');
  assert.equal(classifyProbe(200, 'other'), 'BLOCKED_IDENTITY');
  assert.equal(classifyProbe(200, 'founder-control-room'), 'REACHABLE');
});
test('non-access outages are not proof and retain the existing recovery path', () => {
  for (const status of [0, 404, 429, 500, 503]) assert.equal(classifyProbe(status, ''), 'UNVERIFIED');
  assert.equal(hasBlocker([{ state: 'UNVERIFIED' }]), false);
});
test('any explicit denial blocks the entire release preflight', () => {
  assert.equal(hasBlocker([{ state: 'REACHABLE' }, { state: 'BLOCKED_ACCESS' }]), true);
});
test('probes exact origins, never follows redirects or forwards credentials', async () => {
  const calls = [];
  const results = await probeProofAccess(async (url, options) => {
    calls.push([url, options]);
    return new Response(null, { status: 403 });
  });
  assert.deepEqual(calls.map(c => c[0]), PROOF_URLS);
  assert.ok(calls.every(([, options]) => options.redirect === 'manual' && !options.headers && options.method === 'GET'));
  assert.ok(results.every(r => r.state === 'BLOCKED_ACCESS'));
});
test('transport exceptions yield redacted unknown observations', async () => {
  const results = await probeProofAccess(async () => { throw new Error('synthetic-sensitive-message'); });
  assert.ok(results.every(r => r.status === 0 && r.state === 'UNVERIFIED'));
  assert.ok(!JSON.stringify(results).includes('synthetic-sensitive-message'));
});
