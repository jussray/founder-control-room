import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  START_MARKER,
  END_MARKER,
  SCHEMA,
  isCurrentCompareStatus,
  classifyCompareStatus,
  assertExpectedHead,
  assertRolloverGeneration,
  isStackedUpdateUnsupported,
  classifyUpdateBranchFailure,
  replaceManagedBlock,
  continuityBlock,
  observedAutoMerge,
  observedFounderAutoMerge,
  collectRolloverOrder,
  sameRepositoryPull,
  rolloverDeferral,
  deferralAlreadyRecorded,
  ROLLOVER_DEFER_LABEL,
  DEFERRED_PROOF_STATE,
} from '../scripts/pr-continuity.mjs';

const repo = 'jussray/example';
const baseRepo = { full_name: repo };
const continuitySource = readFileSync(new URL('../scripts/pr-continuity.mjs', import.meta.url), 'utf8');

function pr(number, baseRef, headRef, state = 'open', headRepo = baseRepo) {
  return { number, state, base: { ref: baseRef, repo: baseRepo }, head: { ref: headRef, repo: headRepo } };
}

test('AT01 identical base/head is current ancestry', () => assert.equal(isCurrentCompareStatus('identical'), true));
test('AT02 ahead head is current ancestry', () => assert.equal(isCurrentCompareStatus('ahead'), true));
test('AT03 behind head fails stale', () => assert.equal(classifyCompareStatus('behind'), 'STALE_BASE'));
test('AT04 diverged head fails stale', () => assert.equal(classifyCompareStatus('diverged'), 'STALE_BASE'));
test('AT05 unknown compare status blocks', () => assert.equal(classifyCompareStatus('mystery'), 'BLOCKED_UNKNOWN_COMPARE'));
test('AT06 expected head mismatch fails', () => assert.throws(() => assertExpectedHead('a'.repeat(40), 'b'.repeat(40)), /HEAD_MOVED/));
test('AT07 exact head match passes', () => assert.equal(assertExpectedHead('a'.repeat(40), 'a'.repeat(40)), true));
test('AT08 fork pull is not same-repository authority', () => assert.equal(sameRepositoryPull(pr(1, 'main', 'fork', 'open', { full_name: 'other/repo' }), repo), false));
test('AT09 same-repo pull qualifies', () => assert.equal(sameRepositoryPull(pr(1, 'main', 'feature'), repo), true));
test('AT10 managed current truth is prepended ahead of human prose', () => {
  const block = `${START_MARKER}\nreceipt\n${END_MARKER}`;
  const next = replaceManagedBlock('Human scope', block);
  assert.equal(next.startsWith(block), true);
  assert.ok(next.indexOf('Human scope') > next.indexOf(END_MARKER));
});
test('AT11 refresh relocates managed truth to the top while preserving human prose order', () => {
  const body = `Before\n\n${START_MARKER}\nold\n${END_MARKER}\n\nAfter`;
  const block = `${START_MARKER}\nnew\n${END_MARKER}`;
  const next = replaceManagedBlock(body, block);
  assert.equal(next.startsWith(block), true);
  assert.doesNotMatch(next, /old/);
  assert.match(next, /Before\n\nAfter/);
  assert.ok(next.indexOf('Before') > next.indexOf(END_MARKER));
});
test('AT12 duplicate markers block metadata mutation', () => assert.throws(() => replaceManagedBlock(`${START_MARKER}${START_MARKER}${END_MARKER}`, 'x'), /MALFORMED/));
test('AT13 orphan start marker blocks', () => assert.throws(() => replaceManagedBlock(`${START_MARKER}x`, 'x'), /MALFORMED/));
test('AT14 orphan end marker blocks', () => assert.throws(() => replaceManagedBlock(`x${END_MARKER}`, 'x'), /MALFORMED/));
test('AT15 proof subject equals live head', () => {
  const block = continuityBlock({ repository: repo, prNumber: 7, rootBaseRef: 'main', rootBaseSha: '1'.repeat(40), baseRef: 'main', baseSha: '1'.repeat(40), headRef: 'feature', headSha: '2'.repeat(40), continuityState: 'CURRENT', proofState: 'EXACT_HEAD_PROOF_SEPARATE' });
  assert.ok(block.includes(`proof_subject: \`${'2'.repeat(40)}\``));
  assert.match(block, /MACHINE CURRENT TRUTH/);
});
test('AT16 receipt exposes merge authority while denying candidate approval and execution', () => {
  const block = continuityBlock({ repository: repo, prNumber: 1, rootBaseRef: 'main', rootBaseSha: '1', baseRef: 'main', baseSha: '1', headRef: 'x', headSha: '2', continuityState: 'CURRENT', proofState: 'SEPARATE' });
  assert.match(block, /merge_authority: \*\*true\*\*/);
  assert.match(block, /merge_approval: \*\*REQUIRED_EXACT_CANDIDATE\*\*/);
  assert.match(block, /merge_approved: \*\*false\*\*/);
  assert.match(block, /authorizes_merge: \*\*false\*\*/);
  assert.match(block, /must not execute/);
});
test('auto-merge intent distinguishes queued, not queued, and provider-unknown without inferring authority', () => {
  assert.equal(observedAutoMerge({ auto_merge: { enabled_by: { login: 'founder' } } }), 'QUEUED');
  assert.equal(observedAutoMerge({ auto_merge: null }), 'NOT_QUEUED');
  assert.equal(observedAutoMerge({}), 'UNKNOWN');
  assert.equal(observedAutoMerge({ auto_merge: 'true' }), 'UNKNOWN');
  for (const autoMergeIntent of ['QUEUED', 'NOT_QUEUED', 'UNKNOWN']) {
    const block = continuityBlock({
      repository: repo,
      prNumber: 1010,
      rootBaseRef: 'main',
      rootBaseSha: '1'.repeat(40),
      baseRef: 'main',
      baseSha: '1'.repeat(40),
      headRef: 'feature',
      headSha: '2'.repeat(40),
      continuityState: 'CURRENT',
      proofState: 'EXACT_HEAD_PROOF_SEPARATE',
      autoMergeIntent,
    });
    assert.ok(block.includes(`auto_merge_intent: **${autoMergeIntent}**`));
    assert.match(block, /merge_approved: \*\*false\*\*/);
    assert.match(block, /authorizes_merge: \*\*false\*\*/);
    assert.match(block, /configured required checks, tests, review-thread resolution and branch protections/);
  }
});

test('founder native Auto-merge is read from current provider actor, never promoted to in-app approval', () => {
  const otherRepo = pr(976, 'main', 'feature');
  const current = { ...otherRepo, auto_merge: { enabled_by: { login: 'jussray' } } };
  assert.equal(observedFounderAutoMerge(current, 'jussray/founder-control-room'), 'UNKNOWN');
  const ownerRepo = { full_name: 'jussray/founder-control-room' };
  const founderPr = { ...current, head: { ...current.head, repo: ownerRepo }, base: { ...current.base, repo: ownerRepo } };
  assert.equal(observedFounderAutoMerge(founderPr, 'jussray/founder-control-room'), 'FOUNDER_SELECTED');
  assert.equal(observedFounderAutoMerge({ ...founderPr, auto_merge: { enabled_by: { login: 'other' } } }, 'jussray/founder-control-room'), 'OTHER_ACTOR');
  assert.equal(observedFounderAutoMerge({ ...founderPr, auto_merge: null }, 'jussray/founder-control-room'), 'NOT_QUEUED');
  assert.equal(observedFounderAutoMerge({ ...founderPr, auto_merge: {} }, 'jussray/founder-control-room'), 'UNKNOWN');
  assert.equal(observedFounderAutoMerge(founderPr, 'jussray/other-repository'), 'NOT_APPLICABLE');
  const block = continuityBlock({
    repository: 'jussray/founder-control-room', prNumber: 976, rootBaseRef: 'main',
    rootBaseSha: '1', baseRef: 'main', baseSha: '1', headRef: 'feature', headSha: '2',
    continuityState: 'CURRENT', proofState: 'SEPARATE', autoMergeIntent: 'QUEUED',
    founderAutoMergeSelection: 'FOUNDER_SELECTED',
  });
  assert.ok(block.includes('founder_auto_merge_selection: **FOUNDER_SELECTED**'));
  assert.ok(block.includes('merge_approved: **false**'));
  assert.ok(block.includes('authorizes_merge: **false**'));
});

test('auto-merge click or cancellation triggers authoritative continuity metadata refresh', () => {
  const workflow = readFileSync('.github/workflows/pr-continuity.yml', 'utf8');
  assert.match(workflow, /pull_request_target:[\s\S]*auto_merge_enabled, auto_merge_disabled/);
  assert.match(workflow, /pull_request:[\s\S]*auto_merge_enabled, auto_merge_disabled/);
  assert.match(workflow, /permissions: \{\}/);
  assert.match(workflow, /name: PR Continuity Metadata Receipt/);
});

test('AT17 receipt explicitly denies deploy authority', () => assert.match(continuityBlock({ repository: repo, prNumber: 1, rootBaseRef: 'main', rootBaseSha: '1', baseRef: 'main', baseSha: '1', headRef: 'x', headSha: '2', continuityState: 'CURRENT', proofState: 'SEPARATE' }), /deploy_authority: \*\*false\*\*/));
test('AT18 stacked dependency graph rolls parent before child', () => assert.deepEqual(collectRolloverOrder([pr(10, 'main', 'parent'), pr(11, 'parent', 'child')]), [10, 11]));
test('AT19 unrelated stack is excluded', () => assert.deepEqual(collectRolloverOrder([pr(10, 'other', 'child')]), []));
test('AT20 cyclic malformed stack terminates once per pull', () => assert.deepEqual(collectRolloverOrder([pr(1, 'main', 'a'), pr(2, 'a', 'main')]), [1, 2]));
test('AT21 continuity compares against the live base ref instead of the PR snapshot SHA', () => {
  assert.match(continuitySource, /branchSha\(repository, pr\.base\.ref\)/);
  assert.doesNotMatch(continuitySource, /compare\(repository, pr\.base\.sha, pr\.head\.sha\)/);
  assert.doesNotMatch(continuitySource, /baseSha:\s*pr\.base\.sha/);
});
test('AT22 continuity CLI actually invokes audit metadata or rollover', () => {
  assert.match(continuitySource, /const mode = process\.argv\[2\]/);
  assert.match(continuitySource, /if \(mode === 'audit'\) return auditMode\(\)/);
  assert.match(continuitySource, /if \(mode === 'metadata'\) return metadataMode\(\)/);
  assert.match(continuitySource, /if \(mode === 'rollover'\) return rolloverMode\(\)/);
  assert.match(continuitySource, /main\(\)\.catch/);
});
test('AT23 exact stacked update-branch refusal is classified fail-closed', () => {
  assert.equal(isStackedUpdateUnsupported(403, "Updating a stacked PR's branch via this endpoint is not supported."), true);
  const failure = classifyUpdateBranchFailure(403, "Updating a stacked PR's branch via this endpoint is not supported.");
  assert.equal(failure.state, 'BLOCKED_STACK_REBASE_REQUIRED');
  assert.deepEqual(failure.failureReceipts.map((receipt) => receipt.code), ['STACKED_UPDATE_UNSUPPORTED']);
});
test('AT24 unrelated provider 403 is not reclassified as a stack condition', () => {
  assert.equal(isStackedUpdateUnsupported(403, 'Resource not accessible by integration'), false);
  const failure = classifyUpdateBranchFailure(403, 'Resource not accessible by integration');
  assert.equal(failure.state, 'BLOCKED_PROVIDER_FORBIDDEN');
  assert.deepEqual(failure.failureReceipts.map((receipt) => receipt.code), ['PROVIDER_FORBIDDEN']);
});
test('AT25 stacked provider refusal becomes an explicit blocked receipt path', () => {
  assert.match(continuitySource, /allow: \[202, 403, 422\]/);
  assert.match(continuitySource, /BLOCKED_STACK_REBASE_REQUIRED/);
  assert.match(continuitySource, /failureReceipts/);
  assert.match(continuitySource, /providerMessage: update\.payload\?\.message \|\| null/);
});
test('AT26 JSON receipts keep merge capability separate from merge execution authorization', () => {
  assert.match(continuitySource, /mergeAuthorityAvailable: true/);
  assert.match(continuitySource, /mergeApprovalRequired: true/);
  assert.match(continuitySource, /mergeApproved: false/);
  assert.match(continuitySource, /authorizesMerge: false/);
});
test('AT27 repository rules keep each provider violation as a separate failure receipt', () => {
  const failure = classifyUpdateBranchFailure(422, 'Repository rule violations found\n\nChanges must be made through a pull request.\n\nRequired status check "Required Gate" is expected.\n\nWaiting for Code Scanning results. Code Scanning may not be configured for the target branch.\n');
  assert.equal(failure.state, 'BLOCKED_REPOSITORY_RULES');
  assert.deepEqual(failure.failureReceipts.map((receipt) => receipt.code), [
    'CHANGES_REQUIRE_PULL_REQUEST',
    'REQUIRED_STATUS_CHECK_EXPECTED',
    'CODE_SCANNING_PENDING_OR_UNCONFIGURED',
  ]);
  assert.equal(failure.failureReceipts[1].checkName, 'Required Gate');
});
test('AT28 merge conflicts are not collapsed into repository-rule blockers', () => {
  const failure = classifyUpdateBranchFailure(422, 'merge conflict between base and head');
  assert.equal(failure.state, 'BLOCKED_MERGE_CONFLICT');
  assert.deepEqual(failure.failureReceipts.map((receipt) => receipt.code), ['MERGE_CONFLICT']);
});
test('AT29 unknown 422 rejection keeps a separate provider-rejected receipt', () => {
  const failure = classifyUpdateBranchFailure(422, 'Validation Failed');
  assert.equal(failure.state, 'BLOCKED_PROVIDER_REJECTED');
  assert.deepEqual(failure.failureReceipts.map((receipt) => receipt.code), ['PROVIDER_UPDATE_REJECTED']);
});
test('AT30 rollover aggregate preserves per-state and per-failure receipt fields', () => {
  assert.match(continuitySource, /blockedByState/);
  assert.match(continuitySource, /failureReceiptCount/);
  assert.match(continuitySource, /failureReceipts/);
  assert.match(continuitySource, /receiptId: `pr-\$\{number\}:\$\{receipt\.code\}`/);
});
test('AT31 drafts are deferred from rollover instead of rolled forward', () => {
  assert.equal(rolloverDeferral({ ...pr(1, 'main', 'a'), draft: true, labels: [] }), 'DEFERRED_DRAFT');
});
test('AT32 stale-labelled ready PRs are deferred; other labels are not', () => {
  assert.equal(ROLLOVER_DEFER_LABEL, 'stale');
  assert.equal(rolloverDeferral({ ...pr(2, 'main', 'b'), draft: false, labels: [{ name: 'stale' }] }), 'DEFERRED_STALE');
  assert.equal(rolloverDeferral({ ...pr(3, 'main', 'c'), draft: false, labels: [{ name: 'keep-open' }] }), null);
  assert.equal(rolloverDeferral({ ...pr(4, 'main', 'd'), draft: false }), null);
  assert.equal(rolloverDeferral(undefined), null);
});
test('AT33 deferred receipts never claim current proof and are written once', () => {
  assert.equal(DEFERRED_PROOF_STATE, 'REVERIFY_OR_ROLLOVER_REQUIRED');
  const block = continuityBlock({ repository: repo, prNumber: 5, rootBaseRef: 'main', rootBaseSha: '1', baseRef: 'main', baseSha: '1', headRef: 'x', headSha: '2', continuityState: 'DEFERRED_DRAFT', proofState: DEFERRED_PROOF_STATE });
  assert.match(block, /continuity: \*\*DEFERRED_DRAFT\*\*/);
  assert.match(block, /authorizes_merge: \*\*false\*\*/);
  assert.equal(deferralAlreadyRecorded(block, 'DEFERRED_DRAFT'), true);
  assert.equal(deferralAlreadyRecorded(block, 'DEFERRED_STALE'), false);
  assert.equal(deferralAlreadyRecorded('', 'DEFERRED_DRAFT'), false);
});
test('AT34 rollover routes deferred PRs away from update-branch and keeps them out of blocked debt', () => {
  assert.match(continuitySource, /const deferral = rolloverDeferral\(byNumber\.get\(number\)\)/);
  assert.match(continuitySource, /deferredCount: deferred\.length/);
  assert.match(continuitySource, /const blocked = results\.filter\(\(item\) => item\.state\.startsWith\('BLOCKED'\)\)/);
});
test('AT35 stacked children are still ordered after a deferred parent', () => {
  assert.deepEqual(collectRolloverOrder([{ ...pr(10, 'main', 'parent'), draft: true }, pr(11, 'parent', 'child')]), [10, 11]);
});
test('schema remains stable', () => assert.equal(SCHEMA, 'juss/pr-continuity@v1'));


// Fail closed if a privileged event guard is broadened.
// Static contract tests do not execute production, cleanup, or rollover jobs.
function skipPolicyJob(source, name) {
  const marker = '\n  ' + name + ':\n';
  const start = source.indexOf(marker);
  assert.notEqual(start, -1, 'Missing job ' + name);
  const tail = source.slice(start + marker.length);
  const next = tail.search(/\n  [a-zA-Z_][a-zA-Z0-9_-]*:\s*\n/);
  return next === -1 ? tail : tail.slice(0, next);
}
function skipPolicyWorkflow(name) {
  return readFileSync(new URL('../.github/workflows/' + name, import.meta.url), 'utf8');
}
function assertExactJobSkipGuard(source, name, expected) {
  const job = skipPolicyJob(source, name);
  const conditions = job.split('\n').filter((line) => /^    if:/.test(line));
  assert.deepEqual(conditions, ['    if: ' + expected], 'Unsafe or missing job-level if on ' + name);
  return job;
}
test('CI-SKIP FCR01 exact-head and privileged metadata retain separated events', () => {
  const source = skipPolicyWorkflow('pr-continuity.yml');
  const audit = assertExactJobSkipGuard(source, 'exact-head-audit', "github.event_name == 'pull_request'");
  const metadata = assertExactJobSkipGuard(source, 'metadata-receipt', "github.event_name == 'pull_request_target'");
  assert.match(audit, /ref:.*github\.event\.pull_request\.head\.sha/);
  assert.match(metadata, /ref:.*github\.sha/);
  assert.doesNotMatch(metadata, /ref:.*github\.event\.pull_request\.head\.sha/);
  assert.match(metadata, /^    permissions:\n      contents: read\n      pull-requests: write$/m);
});
test('CI-SKIP FCR02 rollover remains restricted to main events', () => {
  assertExactJobSkipGuard(
    skipPolicyWorkflow('pr-continuity.yml'),
    'rollover',
    "github.ref == 'refs/heads/main' && (github.event_name == 'workflow_dispatch' || github.event_name == 'push')",
  );
});
test('CI-SKIP FCR03 production witness needs successful main deploy event', () => {
  const workflow = skipPolicyWorkflow('playwright.yml');
  assertExactJobSkipGuard(workflow, 'playwright', "github.event_name != 'workflow_run'");
  const production = assertExactJobSkipGuard(
    workflow,
    'production-release-witness',
    "github.event_name == 'workflow_run' && github.event.workflow_run.event == 'workflow_dispatch' && github.event.workflow_run.head_branch == 'main' && github.event.workflow_run.conclusion == 'success'",
  );
  assert.match(production, /^    environment: production$/m);
});
test('CI-SKIP FCR04 Neon cleanup requires closed same-repo PR', () => {
  const workflow = skipPolicyWorkflow('neon-pr-branches.yml');
  const create = skipPolicyJob(workflow, 'create_neon_branch');
  const cleanup = skipPolicyJob(workflow, 'delete_neon_branch');
  assert.match(create, /github\.event\.action == 'opened'/);
  assert.match(create, /github\.event\.action == 'synchronize'/);
  assert.match(cleanup, /github\.event\.action == 'closed'/);
  assert.match(cleanup, /github\.event\.pull_request\.head\.repo\.full_name == github\.repository/);
  assert.match(cleanup, /^    if: \|$/m);
  assert.doesNotMatch(cleanup, /if: always\(\)/);
});
test('CI-SKIP FCR05 release contract is PR-tested, provenance is gated', () => {
  const workflow = skipPolicyWorkflow('main-release-provenance.yml');
  assert.match(skipPolicyJob(workflow, 'contract'), /node --test scripts\/verify-main-release-provenance\.node-test\.mjs/);
  const provenance = assertExactJobSkipGuard(workflow, 'provenance', "${{ github.event_name != 'pull_request' }}");
  assert.match(provenance, /^    needs: contract$/m);
});
test('CI-SKIP FCR06 reject unconditional and widened metadata expressions', () => {
  const source = skipPolicyWorkflow('pr-continuity.yml');
  const original = "if: github.event_name == 'pull_request_target'";
  for (const replacement of [
    'if: always()',
    original + ' || true',
    original + " || github.event_name == 'pull_request'",
    'if: >',
  ]) {
    const mutant = source.replace(original, replacement);
    assert.notEqual(mutant, source);
    assert.throws(
      () => assertExactJobSkipGuard(mutant, 'metadata-receipt', "github.event_name == 'pull_request_target'"),
      /Unsafe or missing job-level if/,
    );
  }
});

test('CI-SKIP FCR07 Slack credential readiness stays manual-main only', () => {
  const source = skipPolicyWorkflow('sauce-source-guard.yml');
  const expected = "${{ github.ref == 'refs/heads/main' && github.event_name == 'workflow_dispatch' }}";
  assertExactJobSkipGuard(source, 'slack-agent-readiness', expected);
  for (const replacement of ['always()', expected.replace('workflow_dispatch', 'pull_request')]) {
    assert.throws(() => assertExactJobSkipGuard(source.replace(expected, replacement), 'slack-agent-readiness', expected), /Unsafe or missing job-level if/);
  }
});

function assertExactMultilineSkipGuard(source, name, expected) {
  const job = skipPolicyJob(source, name);
  const matches = [...job.matchAll(/^    if: \|\n((?:^      [^\n]*\n)+)/gm)];
  assert.equal(matches.length, 1, 'Missing multiline guard on ' + name);
  assert.equal(matches[0][1], expected, 'Unsafe or widened multiline guard on ' + name);
}
test('CI-SKIP FCR08 Neon creation and cleanup keep exact event boundaries', () => {
  const source = skipPolicyWorkflow('neon-pr-branches.yml');
  const create = "      github.event_name == 'pull_request' &&\n      github.event.pull_request.head.repo.full_name == github.repository &&\n      (github.event.action == 'opened' ||\n       github.event.action == 'reopened' ||\n       github.event.action == 'synchronize')\n";
  const cleanup = "      github.event_name == 'pull_request' &&\n      github.event.action == 'closed' &&\n      github.event.pull_request.head.repo.full_name == github.repository\n";
  assertExactMultilineSkipGuard(source, 'create_neon_branch', create);
  assertExactMultilineSkipGuard(source, 'delete_neon_branch', cleanup);
  assert.throws(() => assertExactMultilineSkipGuard(source.replace(create, create.replace("github.event.action == 'synchronize'", "github.event.action == 'synchronize' || true")), 'create_neon_branch', create), /Unsafe or widened multiline guard/);
  assert.throws(() => assertExactMultilineSkipGuard(source.replace(cleanup, cleanup.replace("github.event.action == 'closed'", "github.event.action == 'opened'")), 'delete_neon_branch', cleanup), /Unsafe or widened multiline guard/);
});

const generationA = 'a'.repeat(40), generationB = 'b'.repeat(40);
test('rollover generation requires exact stable root', () => assert.equal(assertRolloverGeneration(generationA, generationA), generationA));
test('rollover generation movement stops execution', () => assert.throws(() => assertRolloverGeneration(generationA, generationB), /ROLLOVER_GENERATION_MOVED/));
test('rollover generation rejects missing and malformed identities', () => {
  for (const value of ['', undefined, 'main', '0'.repeat(40)]) assert.throws(() => assertRolloverGeneration(generationA, value), /ROLLOVER_GENERATION_UNVERIFIED/);
});
test('rollover checks the generation immediately before branch mutation and does not mark an incomplete pass clear', () => {
  // PUT remains immediately guarded after refactor to try/catch ambiguous provider writes.
  assert.match(continuitySource, /const before = pr\.head\.sha;\n  await assertGeneration\(\);\n  let update;\n  try \{\n    update = await github\(/);
  assert.match(continuitySource, /method: 'PUT',\n      body: \{ expected_head_sha: before \}/);
  assert.match(continuitySource, /rolloverState: 'INCOMPLETE'/);
  assert.match(skipPolicyWorkflow('pr-continuity.yml'), /EXPECTED_ROLLOVER_ROOT_SHA:.*github\.sha/);
});

test('repository rule receipt separates linear history and production deployment blockers', () => {
  const failure = classifyUpdateBranchFailure(422, 'Repository rule violations found\nThis branch must not contain merge commits.\nMissing successful active production deployment.\nChanges must be made through a pull request.');
  assert.equal(failure.state, 'BLOCKED_REPOSITORY_RULES');
  assert.deepEqual(failure.failureReceipts.map((receipt) => receipt.code), [
    'CHANGES_REQUIRE_PULL_REQUEST',
    'LINEAR_HISTORY_REQUIRED',
    'ACTIVE_PRODUCTION_DEPLOYMENT_REQUIRED',
  ]);
});
test('individual deployment blocker remains fail closed', () => {
  const failure = classifyUpdateBranchFailure(403, 'Repository rule violations found\nMissing successful active production deployment.');
  assert.equal(failure.state, 'BLOCKED_REPOSITORY_RULES');
  assert.deepEqual(failure.failureReceipts.map((receipt) => receipt.code), ['ACTIVE_PRODUCTION_DEPLOYMENT_REQUIRED']);
});

 
// Regression: a squash merge can advance main while an old exact-head audit runs.
test('audit distinguishes historical merged evidence from a current open candidate', async (t) => {
  const { auditMode } = await import('../scripts/pr-continuity.mjs');
  const { mkdtempSync, rmSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const head = '699c9521eb732e984808b93c2342e999a6268297';
  const merge = '6b75391a46a0f17a0ce052d1314d9c03fa69957d';
  const later = 'a'.repeat(40);
  const open = { number: 1326, state: 'open', merged: false,
    head: { sha: head, ref: 'repair', repo: baseRepo },
    base: { ref: 'main', repo: baseRepo } };
  const closed = { ...open, state: 'closed', merged: true,
    merged_at: '2026-12-08T06:08:35Z', merge_commit_sha: merge };
  const cases = [
    ['already merged', [closed], {}, 'MERGED_VERIFIED'],
    ['merge during audit', [open, closed], {}, 'MERGED_VERIFIED'],
    ['stale open', [open], {}, /STALE_BASE/],
    ['current open', [open], { status: 'ahead' }, 'CURRENT'],
    ['closed unmerged', [{ ...closed, merged: false }], { status: 'ahead' }, /BLOCKED_CLOSED/],
    ['merge not reachable', [closed], { base: later, ancestry: 'diverged' }, /BLOCKED_MERGE_ANCESTRY/],
    ['head moved', [open, { ...closed, head: { ...closed.head, sha: later } }], {}, /HEAD_MOVED/],
    ['wrong PR', [open, { ...closed, number: 1327 }], {}, /BLOCKED_AUDIT_IDENTITY/],
    ['invalid merge SHA', [{ ...closed, merge_commit_sha: '0'.repeat(40) }], {}, /BLOCKED_MERGE_IDENTITY/],
    ['base advanced after merge', [closed], { base: later, ancestry: 'ahead' }, 'MERGED_VERIFIED'],
    ['base moves during observation', [closed], { moving: true }, /BLOCKED_MERGE_ANCESTRY/],
    ['fork substituted', [open, { ...closed, head: { ...closed.head, repo: { full_name: 'other/repo' } } }], {}, /BLOCKED_AUDIT_IDENTITY/],
  ];
  for (const [name, pulls, options, expected] of cases) {
    await t.test(name, async (sub) => {
      const dir = mkdtempSync(join(tmpdir(), 'continuity-audit-'));
      const artifact = join(dir, 'receipt.json');
      const values = { GITHUB_TOKEN: 'fixture-token', GITHUB_REPOSITORY: repo,
        PR_NUMBER: '1326', EXPECTED_HEAD_SHA: head, ROOT_BASE_REF: 'main', ARTIFACT_PATH: artifact };
      const before = Object.fromEntries(Object.keys(values).map(key => [key, process.env[key]]));
      Object.assign(process.env, values);
      let reads = 0, branchReads = 0;
      sub.mock.method(globalThis, 'fetch', async (url, init) => {
        assert.equal(init.method, 'GET');
        const pathname = new URL(url).pathname;
        const prefix = '/repos/' + repo;
        let payload;
        if (pathname === prefix + '/pulls/1326') payload = pulls[Math.min(reads++, pulls.length - 1)];
        else if (pathname === prefix + '/branches/main') {
          branchReads++;
          payload = { commit: { sha: options.moving && branchReads >= 3 ? later : options.base || merge } };
        } else if (pathname === prefix + '/compare/' + (options.base || merge) + '...' + head) {
          payload = { status: options.status || 'diverged' };
        } else if (pathname === prefix + '/compare/' + merge + '...' + (options.base || merge)) {
          payload = { status: options.ancestry || 'identical' };
        } else throw new Error('Unexpected provider request: ' + pathname);
        return new Response(JSON.stringify(payload), { status: 200 });
      });
      try {
        if (expected instanceof RegExp) await assert.rejects(auditMode(), expected);
        else {
          await auditMode();
          const receipt = JSON.parse(readFileSync(artifact, 'utf8'));
          assert.equal(receipt.state, expected);
          assert.equal(receipt.proofSubjectSha, head);
          assert.equal(receipt.authorizesMerge, false);
          assert.equal(receipt.authorizesDeploy, false);
          if (expected === 'MERGED_VERIFIED') {
            assert.equal(receipt.proofState, 'HISTORICAL_MERGE_ONLY');
            assert.equal(receipt.mergeCommitSha, merge);
          }
        }
      } finally {
        for (const [key, value] of Object.entries(before)) {
          if (value === undefined) delete process.env[key]; else process.env[key] = value;
        }
        rmSync(dir, { recursive: true, force: true });
      }
    });
  }
});
