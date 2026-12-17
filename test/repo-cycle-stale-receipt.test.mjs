import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const workflow = readFileSync(new URL('../.github/workflows/repo-cycle.yml', import.meta.url), 'utf8');
const expected = 'a'.repeat(40);
const successor = 'b'.repeat(40);
const dispatch = 'Verify dispatch ref is still the approved head';
const guard = 'Verify approved head is the current target branch tip';
const receipt = 'Ensure evidence receipt exists';

function step(name) {
  const start = workflow.indexOf(`      - name: ${name}\n`);
  assert.notEqual(start, -1, `missing step: ${name}`);
  const block = workflow.slice(start).split('\n      - name: ')[0];
  const marker = '\n        run: |\n';
  assert.ok(block.includes(marker), `missing shell body: ${name}`);
  return block.split(marker)[1].split('\n').map(line => line.slice(10)).join('\n');
}

function fixture(t, overrides = {}) {
  const cwd = mkdtempSync(join(tmpdir(), 'repo-cycle-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const bin = join(cwd, 'bin');
  mkdirSync(bin);
  writeFileSync(join(bin, 'git'), '#!/bin/bash\ncase "$1 $2" in\n  "rev-parse HEAD") echo "$TEST_LOCAL_HEAD";;\n  "rev-parse FETCH_HEAD") echo "$TEST_TARGET_TIP";;\n  "check-ref-format "*) exit 0;;\n  "fetch --no-tags") [[ "$4" == "refs/heads/$TARGET_BRANCH" ]] || exit 2; exit "${TEST_FETCH_STATUS:-0}";;\n  "ls-remote --exit-code") [[ "$5" == "refs/heads/$TARGET_BRANCH" ]] || exit 1; exit "${TEST_READBACK_STATUS:-0}";;\n  *) exit 2;;\nesac\n', { mode: 0o755 });
  const output = join(cwd, 'outputs');
  writeFileSync(output, '');
  const env = { ...process.env, PATH: `${bin}:${process.env.PATH}`, GITHUB_OUTPUT: output,
    GITHUB_SHA: expected, GITHUB_REPOSITORY: 'jussray/founder-control-room', GITHUB_RUN_ID: '1',
    GITHUB_RUN_ATTEMPT: '1', GITHUB_EVENT_NAME: 'workflow_dispatch', REPO_CYCLE_OPERATION: 'verify',
    TARGET_BRANCH: 'main', EXPECTED_HEAD_SHA: expected, FOUNDER_APPROVAL_ID: 'old-approval',
    TEST_LOCAL_HEAD: expected, TEST_TARGET_TIP: successor, CYCLE_OUTCOME: 'skipped', ...overrides };
  return { cwd, run(name, extra = {}) { return spawnSync('bash', ['-e', '-o', 'pipefail', '-c', step(name)], { cwd, env: { ...env, ...extra }, encoding: 'utf8' }); },
    outputs() { return Object.fromEntries(readFileSync(output, 'utf8').trim().split('\n').filter(Boolean).map(line => line.split('='))); },
    result() { return JSON.parse(readFileSync(join(cwd, 'repo-cycle-result.json'), 'utf8')); } };
}

function assertBlocked(result, classification, reverify) {
  assert.equal(result.ok, false);
  assert.equal(result.merge_authorized, false);
  assert.equal(result.approval.id, null);
  assert.equal(result.approval_carried_forward, false);
  assert.equal(result.classification, classification);
  assert.equal(result.reverify_required, reverify);
}

test('stale dispatch fails before checkout and requests a fresh head readback', t => {
  const f = fixture(t, { GITHUB_SHA: successor });
  assert.equal(f.run(dispatch).status, 1);
  const outputs = f.outputs();
  assert.equal(outputs.classification, 'STALE_DISPATCH');
  assert.equal(f.run(receipt, { DISPATCH_CLASSIFICATION: outputs.classification }).status, 0);
  const result = f.result();
  assertBlocked(result, 'STALE_DISPATCH', true);
  assert.equal(result.dispatch_head_sha, successor);
  assert.equal(result.target_tip_sha, null);
  assert.equal(result.reverify_request.observed_head_sha, null);
  assert.equal(result.reverify_request.requires_live_head_readback, true);
});

test('target branch movement fails closed and records predecessor and observed successor', t => {
  const f = fixture(t, { REPO_CYCLE_OPERATION: 'merge_gate' });
  assert.equal(f.run(guard).status, 1);
  const outputs = f.outputs();
  assert.equal(outputs.classification, 'STALE_EXACT_HEAD');
  assert.equal(f.run(receipt, { HEAD_CLASSIFICATION: outputs.classification, LOCAL_HEAD_SHA: outputs.local_head_sha, TARGET_TIP_SHA: outputs.target_tip_sha }).status, 0);
  const result = f.result();
  assertBlocked(result, 'STALE_EXACT_HEAD', true);
  assert.equal(result.expected_head_sha, expected);
  assert.equal(result.local_head_sha, expected);
  assert.equal(result.target_tip_sha, successor);
  assert.equal(result.reverify_request.observed_head_sha, successor);
  assert.equal(result.reverify_request.operation, 'verify');
  assert.equal(result.reverify_request.requires_fresh_merge_approval, true);
});

test('matching exact head passes guard and dependency failure remains non-authorizing', t => {
  const f = fixture(t, { TEST_TARGET_TIP: expected });
  assert.equal(f.run(dispatch).status, 0);
  assert.equal(f.run(guard).status, 0);
  const outputs = f.outputs();
  assert.equal(outputs.classification, undefined);
  assert.equal(f.run(receipt, { LOCAL_HEAD_SHA: outputs.local_head_sha, TARGET_TIP_SHA: outputs.target_tip_sha }).status, 0);
  assertBlocked(f.result(), 'WORKFLOW_BLOCKED', false);
  assert.equal(f.result().reverify_request, null);
});

test('checkout mismatch is not mistaken for a new approved branch head', t => {
  const f = fixture(t, { TEST_LOCAL_HEAD: successor });
  assert.equal(f.run(guard).status, 1);
  const outputs = f.outputs();
  assert.equal(outputs.classification, 'CHECKOUT_HEAD_MISMATCH');
  assert.equal(f.run(receipt, { HEAD_CLASSIFICATION: outputs.classification, LOCAL_HEAD_SHA: outputs.local_head_sha, TARGET_TIP_SHA: outputs.target_tip_sha }).status, 0);
  assertBlocked(f.result(), 'CHECKOUT_HEAD_MISMATCH', false);
});

test('valid cycle failure receipt is preserved; skipped cycle cannot reuse a prior green receipt', t => {
  const f = fixture(t);
  const file = join(f.cwd, 'repo-cycle-result.json');
  const failure = { ok: false, merge_authorized: false, blocker: 'test failed' };
  writeFileSync(file, JSON.stringify(failure));
  assert.equal(f.run(receipt, { CYCLE_OUTCOME: 'failure' }).status, 0);
  assert.deepEqual(f.result(), failure);
  writeFileSync(file, JSON.stringify({ ok: true, merge_authorized: true }));
  assert.equal(f.run(receipt).status, 0);
  assertBlocked(f.result(), 'WORKFLOW_BLOCKED', false);
});

test('successful cycle without a valid receipt fails the receipt step', t => {
  const f = fixture(t);
  assert.equal(f.run(receipt, { CYCLE_OUTCOME: 'success' }).status, 1);
  assertBlocked(f.result(), 'WORKFLOW_BLOCKED', false);
});

test('post-cycle branch movement invalidates a previously successful merge receipt', t => {
  const f = fixture(t, { REPO_CYCLE_OPERATION: 'merge_gate', CYCLE_OUTCOME: 'success' });
  const file = join(f.cwd, 'repo-cycle-result.json');
  writeFileSync(file, JSON.stringify({ ok: true, merge_authorized: true }));
  assert.equal(f.run('Revalidate exact head after repository cycle').status, 1);
  const outputs = f.outputs();
  assert.equal(outputs.classification, 'STALE_EXACT_HEAD');
  assert.equal(f.run(receipt, {
    FINAL_CLASSIFICATION: outputs.classification, FINAL_GUARD_OUTCOME: 'failure',
    FINAL_LOCAL_HEAD_SHA: outputs.local_head_sha, FINAL_TARGET_TIP_SHA: outputs.target_tip_sha
  }).status, 1);
  const result = f.result();
  assertBlocked(result, 'STALE_EXACT_HEAD', true);
  assert.equal(result.target_tip_sha, successor);
});

test('post-cycle readback failure cannot preserve a successful merge receipt', t => {
  const f = fixture(t, { CYCLE_OUTCOME: 'success' });
  writeFileSync(join(f.cwd, 'repo-cycle-result.json'), JSON.stringify({ ok: true, merge_authorized: true }));
  assert.equal(f.run(receipt, { FINAL_GUARD_OUTCOME: 'failure' }).status, 1);
  assertBlocked(f.result(), 'WORKFLOW_BLOCKED', false);
});

test('recovery dispatch is isolated, bounded and verify-only', () => {
  const job = workflow.split('\n  recover-stale-verify:\n')[1];
  assert.ok(job, 'missing recovery job');
  assert.match(job, /github\.ref == 'refs\/heads\/main'/);
  assert.match(job, /github\.run_attempt == 1/);
  assert.match(job, /inputs\.recovery_attempt != true/);
  assert.match(job, /inputs\.operation == 'verify'/);
  assert.match(job, /inputs\.target_branch == 'main'/);
  assert.match(job, /actions: write/);
  assert.doesNotMatch(job, /uses: actions\/checkout|contents: write/);
  assert.match(job, /-f operation=verify/);
  assert.match(job, /-f founder_approval_id=/);
  assert.match(job, /-F recovery_attempt=true/);
  assert.match(job, /repos\/\$GITHUB_REPOSITORY\/git\/ref\/heads\/main/);
});

for (const [status, classification] of [[2, 'TARGET_REF_MISSING'], [128, 'TARGET_REF_READBACK_FAILED'], [0, 'TARGET_REF_READBACK_FAILED']]) {
  for (const final of [false, true]) {
    test(`ref fetch failure ${status} is fail-closed (${final ? 'final' : 'initial'} guard)`, t => {
      const f = fixture(t, { TEST_FETCH_STATUS: '128', TEST_READBACK_STATUS: String(status), CYCLE_OUTCOME: final ? 'success' : 'skipped' });
      if (final) writeFileSync(join(f.cwd, 'repo-cycle-result.json'), JSON.stringify({ ok: true, merge_authorized: true }));
      assert.equal(f.run(final ? 'Revalidate exact head after repository cycle' : guard).status, 1);
      const outputs = f.outputs();
      assert.equal(outputs.classification, classification);
      assert.equal(f.run(receipt, final ? { FINAL_CLASSIFICATION: classification, FINAL_GUARD_OUTCOME: 'failure', FINAL_LOCAL_HEAD_SHA: outputs.local_head_sha } : { HEAD_CLASSIFICATION: classification, LOCAL_HEAD_SHA: outputs.local_head_sha }).status, final ? 1 : 0);
      assertBlocked(f.result(), classification, false);
      assert.equal(f.result().target_tip_sha, null);
      assert.equal(f.result().reverify_request, null);
    });
  }
}

test('repo-cycle pins the supported browser runner without removing mandatory Chromium installation', () => {
  const job = workflow.split('\n  repo-cycle:\n')[1]?.split(/\n  [a-z][\w-]*:\n/)[0];
  assert.ok(job, 'missing repo-cycle job');
  assert.match(job, /^    runs-on: ubuntu-22\.04$/m);
  assert.doesNotMatch(job, /^    runs-on: ubuntu-latest$/m);
  assert.match(job, /^      - name: Install Playwright Chromium\n        run: npx playwright install --with-deps chromium$/m);
});
