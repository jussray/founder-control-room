import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

const read = (path) => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const contract = JSON.parse(read('config/founder-chief-pair.contract.json'));
const workflow = read('.github/workflows/founder-chief-pair-contract.yml');
const verifier = read('scripts/verify-founder-chief-pair.mjs');

test('both peer identities, receipt state and authority remain independent', () => {
  const r = contract.relationship;
  assert.equal(r.topology, 'standalone-peers');
  for (const side of ['controlRoom', 'chiefAI']) {
    for (const field of ['independentlyCallable', 'ownsIdentity', 'ownsLifecycle', 'ownsReceipts', 'ownsFailureState', 'ownsContinuityMarkers']) {
      assert.equal(r[side][field], true, side + '.' + field);
      assert.ok(verifier.includes(field), 'verifier must enforce ' + field);
    }
  }
  for (const field of ['sharedRuntimeRequired', 'identityCollapseAllowed', 'implicitAuthorityTransferAllowed', 'receiptCollapseAllowed', 'failureCollapseAllowed', 'continuityCollapseAllowed', 'evidenceCreatesAuthority']) {
    assert.equal(r.crossSystem[field], false, field);
    assert.ok(verifier.includes(field), 'verifier must prohibit ' + field);
  }
  assert.equal(r.crossSystem.cooperationMayProceedWithinEachSystemsOwnAuthority, true);
});

test('historical Chief PR candidates are not live peer authority', () => {
  assert.equal(contract.candidatePairing.chiefAIPullRequest, 142);
  assert.equal(contract.candidatePairing.chiefAINecessaryFixPolicyPullRequest, 151);
  assert.ok(contract.candidatePairing.truthBoundary.includes('does not grant merge'));
  assert.ok(contract.candidatePairing.carrierSeparationBoundary.includes('Neither carrier donates'));
  assert.ok(workflow.includes('selected_ref="main"'));
  assert.ok(workflow.includes('source="chief-ai-machine/main"'));
  assert.ok(!workflow.includes('paired-same-name-branch'));
});

test('pair workflow always reports required status, without skipping source changes', () => {
  const betweenEvents = workflow.split('  pull_request:')[1]?.split('  merge_group:')[0];
  assert.equal(betweenEvents?.trim(), '', 'PR workflow may not have a paths gate');
  for (const marker of [
    'Classify exact-head pair-enforcement scope against live main',
    'gh api "repos/${GITHUB_REPOSITORY}/branches/main"',
    'git -C founder-control-room diff --no-renames --name-only "$live_main_sha" "$EXPECTED_HEAD_SHA"',
    'scripts/verify-founder-chief-pair.mjs',
    "if: steps.pair-scope.outputs.required == 'true'",
    "if: steps.pair-scope.outputs.required != 'true'",
    'node --test test/founder-chief-pair-peer-contract.test.mjs',
  ]) assert.ok(workflow.includes(marker), 'missing workflow marker: ' + marker);
});

test('green evidence and prior heads cannot create authority', () => {
  for (const marker of [
    'mergeCanon.mergeApprovalRequired === true',
    'mergeCanon.approvalCarryForward === false',
    'mergeCanon.reviewOrGreenChecksDoNotAuthorizeMerge === true',
    'mergeCanon.baseOrHeadMovementExpiresApproval === true',
    'requiresExactHeadForRepositoryMutation === true',
    "contract.postingApprovalPolicy?.includes('fresh exact-proposal approval')",
  ]) assert.ok(verifier.includes(marker), 'missing policy guard: ' + marker);
});

test('path classification sees both sides of a rename', () => {
  const mode = workflow.match(/git -C founder-control-room diff ((?:--[\w-]+ )+)"\$live_main_sha" "\$EXPECTED_HEAD_SHA"/)?.[1]?.trim().split(/\s+/);
  assert.ok(mode, 'exact-head path diff must exist');
  const root = mkdtempSync(join(tmpdir(), 'pair-rename-contract-'));
  const git = (...args) => execFileSync('git', ['-C', root, '-c', 'user.name=Pair Contract', '-c', 'user.email=local@example.invalid', '-c', 'diff.renames=true', ...args], { encoding: 'utf8' }).trim();
  try {
    git('init', '-q');
    mkdirSync(join(root, 'checked')); mkdirSync(join(root, 'archive'));
    writeFileSync(join(root, 'checked', 'file.txt'), 'synthetic file\n');
    git('add', '.'); git('commit', '-qm', 'baseline');
    renameSync(join(root, 'checked', 'file.txt'), join(root, 'archive', 'file.txt'));
    git('add', '.'); git('commit', '-qm', 'move');
    const changed = new Set(git('diff', ...mode, 'HEAD~1', 'HEAD').split('\n'));
    assert.deepEqual(changed, new Set(['checked/file.txt', 'archive/file.txt']));
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
});

test('merge queue checks the exact group commit and runs the full read-only peer proof', () => {
  assert.match(workflow, /^  merge_group:\n    types: \[checks_requested\]/m);
  assert.equal(workflow.match(/github\.event\.merge_group\.head_sha/g)?.length, 2);
  assert.match(workflow, /test "\$\(git -C founder-control-room rev-parse HEAD\)" = "\$EXPECTED_HEAD_SHA"\n          required=true\n          if \[ "\$EVENT_NAME" = 'pull_request' \]; then\n            required=false/);
  assert.match(workflow, /^permissions:\n  contents: read$/m);
});

test('governance reconciliation consumes the same exact checks as its authority readback', () => {
  const advisory = read('.github/workflows/deterministic-review-core-advisory.yml');
  const preflight = read('scripts/audit-github-governance-preflight.mjs');
  const provider = read('src/providers/providerFactory.ts');
  assert.match(advisory, /import \{ collectGovernancePreflight, REQUIRED_CHECKS \} from '\.\/scripts\/audit-github-governance-preflight\.mjs'/);
  assert.match(advisory, /requiredStatusCheckNames: \[\.\.\.REQUIRED_CHECKS\]/);
  const statuses = (source, label) => source.match(new RegExp(label + ' = \\[([\\s\\S]*?)\\]'))?.[1]?.match(/[\"'][^\"']+[\"']/g)?.map((value) => value.slice(1, -1));
  const expected = ['Required Gate', 'Verify test-ledger contract', 'verify-pair-contract'];
  assert.deepEqual(statuses(preflight, 'REQUIRED_CHECKS'), expected);
  assert.deepEqual(statuses(provider, 'FOUNDER_CONTROL_ROOM_REQUIRED_STATUS_CHECKS'), expected);
});
