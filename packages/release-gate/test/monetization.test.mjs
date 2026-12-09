import { test } from 'node:test';
import assert from 'node:assert/strict';
import { reviewMonetizationEvidence } from '../src/monetization.mjs';
const candidate = { repository: 'jussray/jussray', sha: 'a'.repeat(40), zone: 'jussco.company' };
const live = () => ({
  sourcePolicy: { repository: candidate.repository, sha: candidate.sha, conclusion: 'success', workflow: 'cloudflare-monetization-gate.yml' },
  provider: { zone: candidate.zone, sellerEligible: true, resourceRights: true, originValidation: true, publicRoutesFree: true },
  runtime: { repository: candidate.repository, sha: candidate.sha, zone: candidate.zone, sandboxPaid: true, unpaidRejected: true, forgedRejected: true, noDoubleCharge: true }
});
test('source-only success cannot establish payment readiness', () => {
  const { sourcePolicy } = live();
  const result = reviewMonetizationEvidence(candidate, { sourcePolicy });
  assert.equal(result.eligibleForReview, false);
  assert.equal(result.sourcePolicyPassed, true);
  assert.equal(result.authorizesActivation, false);
});
test('unrelated or stale workflow and runtime receipts are rejected', () => {
  const evidence = live();
  evidence.sourcePolicy.workflow = 'skills-conformance.yml';
  evidence.runtime.sha = 'b'.repeat(40);
  const result = reviewMonetizationEvidence(candidate, evidence);
  assert.equal(result.eligibleForReview, false);
  assert.equal(result.sourcePolicyPassed, false);
  assert.equal(result.runtimePassed, false);
});
test('matching evidence only makes a candidate reviewable, never authorized', () => {
  const result = reviewMonetizationEvidence(candidate, live());
  assert.equal(result.eligibleForReview, true);
  assert.equal(result.authorizesActivation, false);
});
test('missing or forged-payment rejection evidence blocks review', () => {
  const evidence = live();
  evidence.runtime.forgedRejected = false;
  assert.equal(reviewMonetizationEvidence(candidate, evidence).eligibleForReview, false);
  assert.equal(reviewMonetizationEvidence({}, evidence).eligibleForReview, false);
});
