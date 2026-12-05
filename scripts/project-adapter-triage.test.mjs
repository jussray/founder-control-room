import test from 'node:test';
import assert from 'node:assert/strict';
import { planFreshnessIncident } from './project-adapter-triage.mjs';

const checkoutSha = 'a'.repeat(40);
const commit = 'b'.repeat(40);
const now = Date.parse('2026-12-05T09:35:00.000Z');
const auditedContractBlobs = { 'contract.json': 'c'.repeat(40) };
const adapters = ['a', 'b'].map(id => ({
  id, repository: 'owner/' + id, auditedSourceHead: commit, auditedContractBlobs,
}));
const env = { checkoutSha, runId: '23', runAttempt: '1', adapters, now };
function fixture() {
  return {
    schemaVersion: 1, kind: 'portfolio-project-adapter-freshness', source: 'github-api-read',
    checkedAt: new Date(now - 1000).toISOString(), checkoutSha, runId: '23', runAttempt: '1',
    allFresh: true, adapterCount: adapters.length, mutationAuthorized: false,
    providerMutationPerformed: false,
    results: adapters.map(a => ({
      adapterId: a.id, repository: a.repository, auditedHead: commit, currentHead: commit,
      auditedContractBlobs, observedContractBlobs: auditedContractBlobs,
      mainHeadConfirmedAfterBlobRead: true, mutationAuthorized: false, providerMutationPerformed: false,
      assessment: { state: 'verified', freshness: 'fresh', contractPathsMissing: [], contractPathsDrifted: [] },
    })),
  };
}
function hold(overrides, reason) {
  assert.deepEqual(planFreshnessIncident({ ...fixture(), ...overrides }, env),
    { decision: 'review-needed', reason, authorizesIssueWrite: false });
}

test('complete exact fresh evidence only proposes human closure', () => {
  assert.deepEqual(planFreshnessIncident(fixture(), env), {
    decision: 'consider-closure', reason: 'fresh-complete-source-proof', authorizesIssueWrite: false,
  });
});
test('one omitted adapter and internally matching reduced count cannot propose closure', () => {
  hold({ results: fixture().results.slice(0, 1), adapterCount: 1 }, 'incomplete-or-foreign-adapter-set');
});
test('duplicated or foreign IDs cannot stand in for an expected adapter', () => {
  const [a, b] = fixture().results;
  hold({ results: [a, a] }, 'incomplete-or-foreign-adapter-set');
  hold({ results: [a, { ...b, adapterId: 'c' }] }, 'incomplete-or-foreign-adapter-set');
});
test('previous attempt and wrong checkout cannot reuse evidence', () => {
  hold({ runAttempt: '2' }, 'wrong-run-identity');
  hold({ runId: '24' }, 'wrong-run-identity');
  hold({ checkoutSha: commit }, 'wrong-run-identity');
});
test('old, future, malformed receipts cannot propose closure', () => {
  hold({ checkedAt: new Date(now - 600_001).toISOString() }, 'stale-or-invalid-receipt');
  hold({ checkedAt: new Date(now + 1).toISOString() }, 'stale-or-invalid-receipt');
  hold({ checkedAt: 'not-a-date' }, 'stale-or-invalid-receipt');
});
test('receipt-supplied hashes and repository cannot override canonical evidence', () => {
  const [a, b] = fixture().results;
  const forged = { 'contract.json': 'd'.repeat(40) };
  hold({ results: [a, { ...b, auditedContractBlobs: forged, observedContractBlobs: forged }] },
    'incomplete-or-inconsistent-source-proof');
  hold({ results: [a, { ...b, repository: 'owner/rogue' }] }, 'incomplete-or-inconsistent-source-proof');
});
test('drift and fallback are reports, not authorization', () => {
  hold({ allFresh: false }, 'freshness-verifier-reported-drift-or-missing-proof');
  hold({ source: 'github-actions-fallback', allFresh: false }, 'invalid-receipt');
});
