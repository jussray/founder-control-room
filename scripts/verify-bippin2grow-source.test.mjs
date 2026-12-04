import test from 'node:test';
import assert from 'node:assert/strict';
import { verifyBippin2GrowSource } from './verify-bippin2grow-source.mjs';
const candidate = 'a'.repeat(40), blob = 'b'.repeat(40);
const sourceCommit = '528bfbf5dbc6f3f7b5fa1c5aac89d06665cac859', sourceBlob = 'f6ca2f430cba395e076ce2ae2a811a9acf923f6e';
function reader(overrides = {}) {
  const responses = {
    'repos/jussray/Sekret-Bip-Parents': { full_name: 'jussray/Sekret-Bip-Parents', id: 1246557167 },
    'repos/jussray/Sekret-Bip': { full_name: 'jussray/Sekret-Bip', id: 1251880174 },
    ['repos/jussray/Sekret-Bip-Parents/commits/' + sourceCommit]: { sha: sourceCommit },
    ['repos/jussray/Sekret-Bip/commits/' + candidate]: { sha: candidate },
    ['repos/jussray/Sekret-Bip-Parents/contents/fixed%20bug?ref=' + sourceCommit]: { type: 'file', sha: sourceBlob, content: 'never emit' },
    ['repos/jussray/Sekret-Bip/contents/screens/GrowthScreen.tsx?ref=' + candidate]: { type: 'file', sha: blob, content: 'never emit' },
    ...overrides,
  };
  return async path => { assert.ok(Object.hasOwn(responses, path), path); return responses[path]; };
}
test('exact recovery source returns non-authorizing metadata only', async () => {
  const receipt = await verifyBippin2GrowSource(candidate, blob, reader());
  assert.equal(receipt.status, 'OBSERVED_SOURCE');
  assert.equal(receipt.runtimeVerified, false);
  assert.equal(receipt.mutationAuthorized, false);
  assert.equal(receipt.target.commit, candidate);
  assert.ok(!JSON.stringify(receipt).includes('never emit'));
});
test('rejects a repository alias resolving to a different identity', async () => {
  await assert.rejects(verifyBippin2GrowSource(candidate, blob, reader({
    'repos/jussray/Sekret-Bip': { full_name: 'jussray/Sekret-Bip-Parents', id: 1246557167 },
  })), /repository_identity_mismatch/);
});
test('rejects mismatched blob and unpinned candidate', async () => {
  await assert.rejects(verifyBippin2GrowSource(candidate, 'c'.repeat(40), reader()), /source_revision_mismatch/);
  await assert.rejects(verifyBippin2GrowSource('main', blob, reader()), /exact_candidate_required/);
});

test('recovery bridge keeps its JSON receipt separate from diagnostic output', async () => {
  const { readFile } = await import('node:fs/promises');
  const script = await readFile(new URL('./verify-sekret-bip-control-room-bridge.mjs', import.meta.url), 'utf8');
  assert.match(script, /if \(recoveryIndex !== -1\)[\s\S]*?console\.log\(JSON\.stringify\(receipt\)\);\s*\} else \{\s*console\.log\(/);
});
