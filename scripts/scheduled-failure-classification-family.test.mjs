import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { buildSourceCheckFamily, classifyRepeatRepair } from './scheduled-failure-classification-family.mjs';

const check = {job: 'Test', step: 'Run tests'};
const lint = {job: 'Lint', step: 'Lint'};
const receipt = (checks = [check], extra = {}) => ({
  repository: 'jussray/founder-control-room', workflowId: 82, runId: 9, runAttempt: 1,
  headSha: 'a'.repeat(40), runConclusion: 'failure',
  handoff: {state: 'LOCAL_PROPOSAL_ELIGIBLE', reason: 'known_failed_source_check', proposalEligible: true,
    mutationAuthorized: false, retryAuthorized: false, mergeAuthorized: false, deployAuthorized: false,
    failedChecks: checks},
  ...extra,
});
const imported = (family) => [
  'fix(ai-repair): repair failed CI [ai-repair 1/2]',
  '', 'Failure-Family: ' + family.fingerprint,
  'Failure-Fingerprint: sha256:' + 'b'.repeat(64), 'Failed-Run: 9',
].join('\n');

test('stable check-family key is distinct from the exact run and is order independent', () => {
  const a = buildSourceCheckFamily(receipt([lint, check]));
  const b = buildSourceCheckFamily(receipt([check, lint], {runId: 10, headSha: 'c'.repeat(40)}));
  assert.deepEqual(a, b);
  assert.notEqual(a.fingerprint, buildSourceCheckFamily(receipt([check])).fingerprint);
  assert.equal(a.relation, 'same-check-family-not-confirmed-cause');
  assert.throws(() => a.checkCodes.push('other'), TypeError);
});

test('provider, skipped, unknown or untrusted outcomes cannot receive a repair family', () => {
  for (const item of [
    receipt([{job: 'Cloudflare Access', step: 'needs owner'}]),
    receipt([{job: 'Test', step: 'Run other tests'}]),
    receipt([check, check]), receipt([]),
    {...receipt(), runAttempt: 2}, {...receipt(), runConclusion: 'success'},
    {...receipt(), repository: 'untrusted/fork'},
    {...receipt(), handoff: {...receipt().handoff, deployAuthorized: true}},
  ]) assert.equal(buildSourceCheckFamily(item), null);
});

test('repeat after an imported repair is held; unrelated history is not a duplicate', () => {
  const family = buildSourceCheckFamily(receipt());
  assert.equal(classifyRepeatRepair(family, ['ordinary fix', imported(family)]), 'repeated-check-family-needs-triage');
  assert.equal(classifyRepeatRepair(family, [imported(buildSourceCheckFamily(receipt([lint])))]),
    'no-matching-import-in-bounded-history');
  assert.equal(classifyRepeatRepair(family, ['Failure-Family: ' + family.fingerprint]),
    'no-matching-import-in-bounded-history');
  assert.equal(classifyRepeatRepair(family, [imported(family) + '\nFailure-Family: ' + family.fingerprint]),
    'no-matching-import-in-bounded-history');
  assert.equal(classifyRepeatRepair(null, []), 'family-evidence-unavailable');
});

test('native intake reads bounded first-parent evidence before any model proposal', () => {
  const workflow = readFileSync(new URL('../.github/workflows/ai-failure-repair.yml', import.meta.url), 'utf8');
  const prepare = workflow.split('\n  prepare:')[1].split('\n  codex:')[0];
  assert.match(prepare, /classifyRepeatRepair\(family/);
  assert.match(prepare, /no-matching-import-in-bounded-history/);
  assert.match(prepare, /steps\.classification\.outputs\.allowed == 'true'/);
  assert.match(prepare, /steps\.classification\.outcome == 'success'/);
  assert.match(prepare, /--first-parent/);
  assert.match(prepare, /state:"HOLD",reason:bound\?recurrence:"unbound-evidence",proposalEligible:false/);
  assert.match(workflow, /Failure-Family: \$\{FAILURE_FAMILY\}/);
  assert.doesNotMatch(prepare, /contents: write|pull-requests: write/);
});
