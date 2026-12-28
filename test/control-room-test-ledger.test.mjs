import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {
  aggregateTestLedger,
  CheckSnapshotUnstableError,
  observeExactHeadChecks,
  fetchAllCheckRuns,
  fetchExactHeadEvidence,
  workflowStartupFailureChecks,
  githubJson,
  buildTestLedger,
  mapCheckState,
  selectLatestChecks,
  selectCheckAttemptHistory,
  aggregateCheckAttemptHistory,
} from '../scripts/control-room-test-ledger.mjs';

const SHA = '019f405030af7d79cde420cc504a060fdcaea29b';

function check(overrides = {}) {
  return {
    id: 1,
    name: 'Quality Gate',
    status: 'completed',
    conclusion: 'success',
    head_sha: SHA,
    started_at: '2026-08-04T20:00:00Z',
    completed_at: '2026-08-04T20:01:00Z',
    details_url: 'https://github.com/jussray/founder-control-room/actions/runs/1',
    app: {slug: 'github-actions', name: 'GitHub Actions'},
    ...overrides,
  };
}

test('maps provider check states without false green', () => {
  assert.equal(mapCheckState(check()), 'passed');
  assert.equal(mapCheckState(check({conclusion: 'skipped'})), 'skipped');
  assert.equal(mapCheckState(check({conclusion: 'neutral'})), 'skipped');
  assert.equal(mapCheckState(check({conclusion: 'failure'})), 'failed');
  assert.equal(mapCheckState(check({status: 'in_progress', conclusion: null})), 'running');
  assert.equal(mapCheckState(check({status: 'queued', conclusion: null})), 'queued');
  assert.equal(mapCheckState(check({status: 'completed', conclusion: null})), 'unknown');
});

test('keeps every latest exact-head check lane and excludes the observer', () => {
  const checks = selectLatestChecks([
    check({id: 1, name: 'Quality Gate', completed_at: '2026-08-04T20:01:00Z'}),
    check({id: 2, name: 'Quality Gate', conclusion: 'failure', completed_at: '2026-08-04T20:02:00Z'}),
    check({id: 3, name: 'Playwright', app: {slug: 'github-actions'}}),
    check({id: 4, name: 'Cloudflare Pages', app: {slug: 'cloudflare-pages'}}),
    check({id: 5, name: 'Publish exact-head test ledger'}),
    check({id: 6, name: 'Foreign SHA', head_sha: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'}),
  ], SHA, 'Publish exact-head test ledger');

  assert.deepEqual(checks.map((item) => item.name), ['Cloudflare Pages', 'Playwright', 'Quality Gate']);
  assert.equal(checks.find((item) => item.name === 'Quality Gate')?.state, 'failed');
  assert.equal(checks.every((item) => item.headSha === SHA), true);
});

test('aggregates failed, pending, warning, unknown, and passed distinctly', () => {
  assert.equal(aggregateTestLedger([]).state, 'unknown');
  assert.equal(aggregateTestLedger([{state: 'passed'}]).state, 'passed');
  assert.equal(aggregateTestLedger([{state: 'passed'}, {state: 'skipped'}]).state, 'warning');
  assert.equal(aggregateTestLedger([{state: 'running'}]).state, 'pending');
  assert.equal(aggregateTestLedger([{state: 'failed'}, {state: 'passed'}]).state, 'failed');
});

test('builds a sanitized exact-SHA control-room ledger', () => {
  const checks = selectLatestChecks([check()], SHA);
  const ledger = buildTestLedger({
    repository: 'jussray/founder-control-room',
    sha: SHA.toUpperCase(),
    branch: 'main',
    runId: '30950000000',
    checks,
    observerState: 'stable',
    observedAt: new Date('2026-08-04T20:05:00Z'),
  });

  assert.equal(ledger.commitSha, SHA);
  assert.equal(ledger.aggregate.state, 'passed');
  assert.equal(ledger.source.includesAllDiscoveredChecks, true);
  assert.equal(ledger.source.excludesObserverCheck, true);
  assert.equal(ledger.runner.observerState, 'stable');
  assert.equal(ledger.runner.authoritativeForMerge, false);
  assert.equal(ledger.checks[0].detailsUrl.includes('github.com'), true);
  assert.equal(JSON.stringify(ledger).includes('token'), false);
});

test('reports failed native checks without becoming a duplicate merge authority', () => {
  const checks = selectLatestChecks([
    check({name: 'Cloudflare Pages', conclusion: 'failure', app: {slug: 'cloudflare-pages'}}),
    check({name: 'Unit Tests'}),
  ], SHA);
  const ledger = buildTestLedger({
    repository: 'jussray/founder-control-room',
    sha: SHA,
    branch: 'feature/test-ledger',
    runId: '30950000001',
    checks,
    observerState: 'stable',
  });

  assert.equal(ledger.aggregate.state, 'failed');
  assert.equal(ledger.aggregate.counts.failed, 1);
  assert.equal(ledger.runner.authoritativeForMerge, false);
});

// These event-gated jobs appear as skipped on unrelated PR checks.
// Verify the exact trigger gates without triggering production or cleanup.
test('workflow skip guards preserve PR audit, release witness, and cleanup authority', () => {
  const cases = [
    ['pr-continuity.yml', 'exact-head-audit', ["if: github.event_name == 'pull_request'"]],
    ['pr-continuity.yml', 'metadata-receipt', ["if: github.event_name == 'pull_request_target'"]],
    ['pr-continuity.yml', 'rollover', ["if: github.ref == 'refs/heads/main'", "github.event_name == 'workflow_dispatch' || github.event_name == 'push'"]],
    ['main-release-provenance.yml', 'provenance', ["if: ${{ github.event_name != 'pull_request' }}"]],
    ['neon-pr-branches.yml', 'delete_neon_branch', ["github.event.action == 'closed'", 'github.event.pull_request.head.repo.full_name == github.repository']],
    ['playwright.yml', 'production-release-witness', ["github.event_name == 'workflow_run'", "github.event.workflow_run.event == 'workflow_dispatch'", "github.event.workflow_run.head_branch == 'main'", "github.event.workflow_run.conclusion == 'success'", 'environment: production']],
  ];
  for (const [workflow, jobName, guards] of cases) {
    const source = readFileSync(new URL('../.github/workflows/' + workflow, import.meta.url), 'utf8');
    const marker = '\n  ' + jobName + ':\n';
    const start = source.indexOf(marker);
    assert.notEqual(start, -1, 'Missing ' + workflow + ' job ' + jobName);
    const jobIntro = source.slice(start + marker.length, start + marker.length + 750);
    for (const guard of guards) {
      assert.ok(jobIntro.includes(guard), workflow + ' / ' + jobName + ' missing trigger guard: ' + guard);
    }
  }
});

test('newer queued check attempt supersedes an older completed check on the same exact head', () => {
  const checks = selectLatestChecks([
    check({ id: 101, name: 'Required Gate', completed_at: '2026-08-04T20:10:00Z' }),
    check({ id: 102, name: 'Required Gate', status: 'queued', conclusion: null, started_at: null, completed_at: null }),
  ], SHA);
  assert.equal(checks.length, 1);
  assert.equal(checks[0].state, 'queued');
  assert.equal(checks[0].id, '102');
});

test('paginates complete check-run snapshots and preserves all provider IDs', async () => {
  const runs = Array.from({ length: 101 }, (_, i) => check({ id: i + 1 }));
  const fetched = await fetchAllCheckRuns({
    repository: 'jussray/founder-control-room', sha: SHA, token: 'test-token',
    getJson: async (url) => ({
      total_count: runs.length,
      check_runs: url.searchParams.get('page') === '1' ? runs.slice(0, 100) : runs.slice(100),
    }),
  });
  assert.equal(fetched.length, 101);
  assert.equal(new Set(fetched.map(({ id }) => id)).size, 101);
});

test('refuses partial, duplicate, malformed, and saturated check-run snapshots', async () => {
  const base = { repository: 'jussray/founder-control-room', sha: SHA, token: 'test-token', sleepImpl: async () => {} };
  await assert.rejects(fetchAllCheckRuns({
    ...base, getJson: async () => ({ total_count: 3, check_runs: [check({ id: 1 })] }),
  }), /incomplete/u);
  await assert.rejects(fetchAllCheckRuns({
    ...base, getJson: async () => ({ check_runs: [check({ id: 1 })] }),
  }), /invalid or incomplete shape/u);
  const first = Array.from({ length: 100 }, (_, i) => check({ id: i + 1 }));
  await assert.rejects(fetchAllCheckRuns({
    ...base,
    getJson: async (url) => ({
      total_count: 101,
      check_runs: url.searchParams.get('page') === '1' ? first : [check({ id: 1 })],
    }),
  }), /duplicate IDs/u);
  await assert.rejects(fetchAllCheckRuns({
    ...base, getJson: async () => ({
      total_count: 1000, check_runs: first,
    }),
  }), /1000-record limit/u);
});

test('re-enumerates all pages after a transient duplicate from a moving GitHub check set', async () => {
  const first = Array.from({length: 100}, (_, i) => check({id: i + 1}));
  let snapshot = 0;
  const delays = [];
  const fetched = await fetchAllCheckRuns({
    repository: 'jussray/founder-control-room', sha: SHA, token: 'test-token',
    getJson: async (url) => {
      if (url.searchParams.get('page') === '1') {
        snapshot += 1;
        return {total_count: 101, check_runs: first};
      }
      return {total_count: 101, check_runs: [check({id: snapshot === 1 ? 100 : 101})]};
    },
    sleepImpl: async (ms) => { delays.push(ms); },
  });
  assert.equal(snapshot, 2);
  assert.deepEqual(delays, [250]);
  assert.equal(fetched.length, 101);
  assert.equal(new Set(fetched.map(({id}) => id)).size, 101);
});

test('does not accept changing provider totals across pages as an exact-head snapshot', async () => {
  const first = Array.from({length: 100}, (_, i) => check({id: i + 1}));
  let snapshot = 0;
  const delays = [];
  const fetched = await fetchAllCheckRuns({
    repository: 'jussray/founder-control-room', sha: SHA, token: 'test-token',
    getJson: async (url) => {
      if (url.searchParams.get('page') === '1') {
        snapshot += 1;
        return {total_count: 101, check_runs: first};
      }
      return {total_count: snapshot === 1 ? 102 : 101, check_runs: [check({id: 101})]};
    },
    sleepImpl: async (ms) => { delays.push(ms); },
  });
  assert.equal(snapshot, 2);
  assert.deepEqual(delays, [250]);
  assert.equal(fetched.length, 101);
});

function fakeResponse(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    text: async () => JSON.stringify(body),
  };
}

test('retries transient GitHub 5xx and network faults, then returns the observed page', async () => {
  const replies = [
    () => fakeResponse(502, {message: 'Server Error'}),
    () => { throw new Error('socket hang up'); },
    () => fakeResponse(503, {message: 'Unavailable'}),
    () => fakeResponse(200, {total_count: 0, check_runs: []}),
  ];
  const delays = [];
  const payload = await githubJson('https://api.github.com/x', 'token', {
    fetchImpl: async () => replies.shift()(),
    sleepImpl: async (ms) => { delays.push(ms); },
    baseDelayMs: 10,
  });
  assert.deepEqual(payload, {total_count: 0, check_runs: []});
  assert.deepEqual(delays, [10, 20, 40]);
  assert.equal(replies.length, 0);
});

test('fails closed after the transient retry budget and never retries a 4xx', async () => {
  let calls = 0;
  await assert.rejects(githubJson('https://api.github.com/x', 'token', {
    fetchImpl: async () => { calls += 1; return fakeResponse(502, {message: 'Server Error'}); },
    sleepImpl: async () => {},
  }), /GitHub check lookup failed \(502\)/);
  assert.equal(calls, 4);

  calls = 0;
  await assert.rejects(githubJson('https://api.github.com/x', 'token', {
    fetchImpl: async () => { calls += 1; return fakeResponse(404, {message: 'Not Found'}); },
    sleepImpl: async () => {},
  }), /GitHub check lookup failed \(404\)/);
  assert.equal(calls, 1);
});

test('quota responses stop immediately and expose only a sanitized quota classification', async () => {
  for (const [status, headers, message] of [
    [429, {}, 'provider details must not leak'],
    [403, {'x-ratelimit-remaining': '0'}, 'provider details must not leak'],
    [403, {'retry-after': '60'}, 'provider details must not leak'],
    [403, {}, 'API rate limit exceeded for installation: provider details must not leak'],
  ]) {
    let calls = 0;
    const sleeps = [];
    await assert.rejects(githubJson('https://api.github.com/x', 'token', {
      fetchImpl: async () => {
        calls += 1;
        return {...fakeResponse(status, {message}), headers: {get: key => headers[key] ?? null}};
      },
      sleepImpl: async ms => sleeps.push(ms),
    }), error => /GITHUB_RATE_LIMITED/.test(error.message) && !error.message.includes('provider details'));
    assert.equal(calls, 1);
    assert.deepEqual(sleeps, []);
  }
});

test('ordinary forbidden response is not reclassified as rate exhaustion', async () => {
  let calls = 0;
  await assert.rejects(githubJson('https://api.github.com/x', 'token', {
    fetchImpl: async () => { calls += 1; return fakeResponse(403, {message: 'Resource not accessible'}); },
    sleepImpl: async () => assert.fail('Permission failure must not retry'),
  }), error => /Resource not accessible/.test(error.message) && !error.message.includes('GITHUB_RATE_LIMITED'));
  assert.equal(calls, 1);
});

test('observer recovers from exhausted moving-page retries without reusing stale green', async () => {
  let clock = 0;
  let reads = 0;
  const receipts = [];
  const env = {
    GITHUB_REPOSITORY: 'jussray/founder-control-room', EXPECTED_HEAD_SHA: SHA,
    GITHUB_TOKEN: 'fixture', CONTROL_ROOM_LEDGER_TIMEOUT_MS: '100',
    CONTROL_ROOM_LEDGER_POLL_MS: '10', CONTROL_ROOM_LEDGER_MINIMUM_MS: '0',
  };
  const result = await observeExactHeadChecks(env, {
    now: () => clock,
    sleepImpl: async (ms) => { clock += ms; },
    writeLedgerImpl: (_path, ledger) => { receipts.push(ledger); },
    readRequiredRule: async () => null,
    fetchRuns: async () => {
      reads += 1;
      if (reads === 2) throw new CheckSnapshotUnstableError('moving page boundary');
      return [check({id: 1})];
    },
  });
  assert.equal(reads, 4);
  assert.equal(receipts[1].aggregate.state, 'unknown');
  assert.equal(receipts[1].source.includesAllDiscoveredChecks, false);
  assert.equal(result.runner.observerState, 'stable');
  assert.equal(result.aggregate.state, 'passed');
});

test('observer expires closed when the latest snapshot remains incomplete', async () => {
  let clock = 0;
  let reads = 0;
  const receipts = [];
  const env = {
    GITHUB_REPOSITORY: 'jussray/founder-control-room', EXPECTED_HEAD_SHA: SHA,
    GITHUB_TOKEN: 'fixture', CONTROL_ROOM_LEDGER_TIMEOUT_MS: '30',
    CONTROL_ROOM_LEDGER_POLL_MS: '10', CONTROL_ROOM_LEDGER_MINIMUM_MS: '0',
  };
  await assert.rejects(observeExactHeadChecks(env, {
    now: () => clock,
    sleepImpl: async (ms) => { clock += ms; },
    writeLedgerImpl: (_path, ledger) => { receipts.push(ledger); },
    readRequiredRule: async () => null,
    fetchRuns: async () => {
      if (++reads === 1) return [check({id: 1})];
      throw new CheckSnapshotUnstableError('moving page boundary');
    },
  }), /No complete current exact-head snapshot/u);
  assert.equal(receipts.at(-1).aggregate.state, 'unknown');
  assert.equal(receipts.at(-1).source.includesAllDiscoveredChecks, false);
  assert.equal(receipts.at(-1).checks.length, 0);
});

test('same-state replacement attempts reset the exact-head stability window', async () => {
  let clock = 0;
  let reads = 0;
  const result = await observeExactHeadChecks({
    GITHUB_REPOSITORY: 'jussray/founder-control-room', EXPECTED_HEAD_SHA: SHA,
    GITHUB_TOKEN: 'fixture', CONTROL_ROOM_LEDGER_TIMEOUT_MS: '100',
    CONTROL_ROOM_LEDGER_POLL_MS: '10', CONTROL_ROOM_LEDGER_MINIMUM_MS: '0',
  }, {
    now: () => clock,
    sleepImpl: async ms => { clock += ms; },
    writeLedgerImpl: () => {},
    fetchRuns: async () => [check({id: ++reads === 1 ? 1 : 2})],
  });
  assert.equal(reads, 3);
  assert.equal(result.checks[0].id, '2');
  assert.equal(result.remediation.observation, 'stable-exact-head');
});

test('receipt routes each outstanding conclusion without inventing cause or authority', () => {
  const checks = selectLatestChecks([
    check({id: 1, name: 'A', conclusion: 'failure'}),
    check({id: 2, name: 'B', conclusion: 'cancelled'}),
    check({id: 3, name: 'C', conclusion: 'skipped'}),
    check({id: 4, name: 'D', conclusion: null}),
    check({id: 5, name: 'E', status: 'queued', conclusion: null}),
    check({id: 6, name: 'F'}),
    check({id: 7, name: 'G', conclusion: 'startup_failure'}),
    check({id: 8, name: 'H', conclusion: 'timed_out'}),
  ], SHA);
  const ledger = buildTestLedger({repository:'jussray/founder-control-room', sha:SHA, checks, observerState:'stable'});
  assert.deepEqual(ledger.remediation.lanes.map(lane => lane.disposition), [
    'retrieve-failure-evidence-and-reproduce', 'inspect-cancellation-and-current-attempt',
    'inspect-skip-condition-and-requiredness', 'reconcile-provider-evidence', 'await-current-attempt',
    'inspect-workflow-startup-and-job-existence', 'inspect-timeout-and-execution-evidence',
  ]);
  assert.ok(ledger.remediation.lanes.every(lane => lane.headSha === SHA && lane.rootCause === 'unverified'
    && lane.requiredness === 'unverified' && lane.automaticRetryAuthorized === false));
  assert.equal(ledger.remediation.mergeAuthorized, false);
  assert.equal(ledger.remediation.deployAuthorized, false);
  assert.equal(ledger.remediation.mutationAuthorized, false);
  assert.equal(buildTestLedger({repository:'jussray/founder-control-room', sha:SHA, checks, observerState:'window-expired'}).remediation.observation, 'incomplete-or-unstable');
  assert.equal(buildTestLedger({repository:'jussray/founder-control-room', sha:SHA, checks, observerState:'stable', snapshotComplete:false}).remediation.observation, 'incomplete-or-unstable');
  assert.equal(ledger.runner.authoritativeForMerge, false);
});

test('retains failed, successful and skipped provider attempts after a successful retry', () => {
  const input = [
    check({ id: 201, name: 'Cloudflare Worker', conclusion: 'failure', app: {slug: 'cloudflare'}, started_at: '2026-08-04T20:00:00Z' }),
    check({ id: 202, name: 'Cloudflare Worker', conclusion: 'success', app: {slug: 'cloudflare'}, started_at: '2026-08-04T20:03:00Z' }),
    check({ id: 203, name: 'Delete Neon Branch', conclusion: 'skipped', started_at: '2026-08-04T20:04:00Z' }),
    check({ id: 204, name: 'Observer', conclusion: 'success' }),
    check({ id: 205, name: 'Other head', head_sha: 'b'.repeat(40) }),
  ];
  const attempts = selectCheckAttemptHistory(input, SHA, 'Observer');
  assert.deepEqual(attempts.map((item) => item.id), ['201', '202', '203']);
  assert.deepEqual(aggregateCheckAttemptHistory(attempts), {
    total: 3, passed: 1, failed: 1, skipped: 1, pending: 0, unknown: 0,
  });
  const current = selectLatestChecks(input, SHA, 'Observer');
  assert.equal(current.find((item) => item.name === 'Cloudflare Worker')?.state, 'passed');
  const ledger = buildTestLedger({
    repository: 'jussray/founder-control-room', sha: SHA,
    branch: 'fix/example', runId: '7', checks: current, checkAttempts: attempts,
  });
  assert.equal(ledger.aggregate.counts.failed, 0);
  assert.equal(ledger.checkAttemptHistory.aggregate.failed, 1);
  assert.equal(ledger.checkAttemptHistory.attempts.find((item) => item.id === '201')?.state, 'failed');
  assert.equal(ledger.source.priorCommitHistoryIncluded, false);
  assert.equal(ledger.runner.authoritativeForMerge, false);
});

test('does not silently drop duplicate or missing provider identities', () => {
  const initial = check({id: 300});
  assert.throws(() => selectCheckAttemptHistory([initial, {...initial}], SHA), /Duplicate check attempt ID/);
  assert.throws(() => selectCheckAttemptHistory([check({id: null})], SHA), /missing provider ID/);
  assert.equal(selectCheckAttemptHistory([check({id: 3, head_sha: 'b'.repeat(40)})], SHA).length, 0);
});

test('nonretryable fetch and identity failures invalidate current checks without erasing historical attempts', async () => {
  for (const mode of ['fetch-error', 'invalid-shape', 'identity-drift']) {
    let clock = 0;
    let reads = 0;
    const receipts = [];
    await assert.rejects(observeExactHeadChecks({
      GITHUB_REPOSITORY: 'jussray/founder-control-room', EXPECTED_HEAD_SHA: SHA,
      GITHUB_TOKEN: 'fixture', CONTROL_ROOM_LEDGER_TIMEOUT_MS: '100',
      CONTROL_ROOM_LEDGER_POLL_MS: '10', CONTROL_ROOM_LEDGER_MINIMUM_MS: '0',
    }, {
      now: () => clock, sleepImpl: async ms => { clock += ms; },
      readRequiredRule: async () => null,
      writeLedgerImpl: (_path, ledger) => receipts.push(ledger),
      fetchRuns: async () => {
        if (++reads === 1) return [check({id: 1})];
        if (mode === 'fetch-error') throw new Error('fixture fetch failed');
        if (mode === 'invalid-shape') return null;
        return [check({id: 2, name: 'New lane'}), check({id: 1, name: 'Changed identity'})];
      },
    }), /fixture fetch failed|CONTROL_ROOM_CHECK_SNAPSHOT_INVALID|Provider check attempt identity changed/);
    const latest = receipts.at(-1);
    assert.equal(latest.aggregate.state, 'unknown');
    assert.equal(latest.source.includesAllDiscoveredChecks, false);
    assert.equal(latest.runner.observerState, 'observing');
    assert.deepEqual(latest.checks, []);
    assert.deepEqual(latest.checkAttemptHistory.attempts.map(x => x.id), ['1']);
    assert.equal(latest.checkAttemptHistory.attempts[0].name, check().name);
    assert.equal(latest.runner.authoritativeForMerge, false);
  }
});

test('a successful replacement attempt must obtain a new stable observation', async () => {
  let clock = 0;
  let reads = 0;
  const receipts = [];
  const result = await observeExactHeadChecks({
    GITHUB_REPOSITORY: 'jussray/founder-control-room', EXPECTED_HEAD_SHA: SHA,
    GITHUB_TOKEN: 'fixture', CONTROL_ROOM_LEDGER_TIMEOUT_MS: '100',
    CONTROL_ROOM_LEDGER_POLL_MS: '10', CONTROL_ROOM_LEDGER_MINIMUM_MS: '0',
  }, {
    now: () => clock, sleepImpl: async ms => { clock += ms; },
    readRequiredRule: async () => null,
    writeLedgerImpl: (_path, ledger) => receipts.push(ledger),
    fetchRuns: async () => [check({id: ++reads === 1 ? 1 : 2})],
  });
  assert.equal(reads, 3);
  assert.equal(result.runner.observerState, 'stable');
  assert.equal(result.checks[0].id, '2');
  assert.deepEqual(result.checkAttemptHistory.attempts.map(x => x.id), ['1', '2']);
});

test('jobless startup failure is not hidden by successful checks or a different workflow event', async () => {
  const startup = {id: 1, workflow_id: 10, name: 'PR Continuity', event: 'pull_request_target',
    path: '.github/workflows/pr-continuity.yml', head_branch: 'fix/proof', head_sha: SHA,
    status: 'completed', conclusion: 'startup_failure', run_attempt: 1};
  const green = {...startup, id: 2, event: 'pull_request', conclusion: 'success'};
  const rows = await fetchExactHeadEvidence({repository: 'jussray/founder-control-room', sha: SHA,
    token: 'synthetic', getJson: async url => url.pathname.endsWith('/check-runs')
      ? {total_count: 1, check_runs: [check()]}
      : {total_count: 2, workflow_runs: [startup, green]}});
  const checks = selectLatestChecks(rows, SHA);
  const failure = checks.find(row => row.evidenceKind === 'workflow-startup');
  assert.equal(failure.state, 'failed');
  assert.equal(failure.workflowRunId, '1');
  assert.equal(failure.appId, null);
  assert.equal(aggregateTestLedger(checks).counts.failed, 1);
  assert.equal(selectCheckAttemptHistory(rows, SHA).length, 2, 'check ID and workflow run ID occupy different namespaces');
  const ledger = buildTestLedger({repository: 'jussray/founder-control-room', sha: SHA, checks, observerState: 'stable'});
  const lane = ledger.remediation.lanes.find(row => row.workflowRunId === '1');
  assert.equal(lane.checkId, null);
  assert.equal(lane.disposition, 'inspect-workflow-startup-and-job-existence');
  assert.equal(ledger.runner.authoritativeForMerge, false);
  for (const conclusion of ['skipped', 'cancelled', 'failure']) {
    assert.equal(workflowStartupFailureChecks([startup, {...startup, id: 3, conclusion}], SHA, 'jussray/founder-control-room').length, 1);
  }
  assert.deepEqual(workflowStartupFailureChecks([startup, {...startup, id: 3, conclusion: 'success'}], SHA, 'jussray/founder-control-room'), []);
  const pending = {...startup, run_attempt: 2, status: 'queued', conclusion: null};
  assert.equal(mapCheckState(workflowStartupFailureChecks([pending], SHA, 'jussray/founder-control-room')[0]), 'queued');
  assert.deepEqual(workflowStartupFailureChecks([{...startup, path: '.github/workflows/control-room-test-ledger.yml'}], SHA, 'jussray/founder-control-room'), []);
});

test('incomplete or wrong-head workflow enumeration invalidates current check evidence', async () => {
  for (const workflowPayload of [
    {total_count: 1, workflow_runs: []},
    {total_count: 1, workflow_runs: [{id: 1, head_sha: 'b'.repeat(40)}]},
  ]) {
    await assert.rejects(fetchExactHeadEvidence({repository: 'jussray/founder-control-room', sha: SHA,
      token: 'synthetic', getJson: async url => url.pathname.endsWith('/check-runs')
        ? {total_count: 1, check_runs: [check()]} : workflowPayload}), /Incomplete, duplicate or mismatched/);
  }
});

test('preserves startup failures on distinct branches of the same exact SHA', () => {
  const first = {id: 1, workflow_id: 10, name: 'PR Continuity', event: 'pull_request_target',
    head_branch: 'fix/first', head_sha: SHA, status: 'completed', conclusion: 'startup_failure', run_attempt: 1};
  const pending = {...first, id: 2, head_branch: 'fix/second', status: 'queued', conclusion: null, run_attempt: 2};
  const checks = selectLatestChecks(workflowStartupFailureChecks([first, pending], SHA, 'jussray/founder-control-room'), SHA);
  assert.equal(checks.length, 2);
  assert.deepEqual(checks.map(row => row.state).sort(), ['failed', 'queued']);
  assert.equal(aggregateTestLedger(checks).counts.failed, 1);
  assert.equal(new Set(checks.map(row => row.name)).size, 2);
});

test('jobless startup failure retains history while a newer recovery is pending', () => {
  const startup = {id: 10, workflow_id: 42, name: 'PR Continuity', event: 'pull_request_target',
    head_branch: 'fix/proof', head_sha: SHA, status: 'completed', conclusion: 'startup_failure', run_attempt: 1};
  for (const status of ['queued', 'in_progress']) {
    for (const run_attempt of [1, 2]) {
      const pending = {...startup, id: 11, status, conclusion: null, run_attempt};
      for (const inputs of [[startup, pending], [pending, startup]]) {
        const rows = workflowStartupFailureChecks(inputs, SHA, 'jussray/founder-control-room');
        const current = selectLatestChecks(rows, SHA);
        const history = selectCheckAttemptHistory(rows, SHA);
        assert.equal(current.length, 1);
        assert.equal(current[0].workflowRunId, '11');
        assert.equal(current[0].state, status === 'queued' ? 'queued' : 'running');
        assert.equal(history.length, 2);
        assert.ok(history.some(row => row.workflowRunId === '10' && row.state === 'failed'));
        assert.equal(history.find(row => row.workflowRunId === '11').workflowRunAttempt, run_attempt);
      }
    }
  }
});

test('observer waits for jobless startup recovery before stabilizing', async () => {
  const startup = {id: 10, workflow_id: 42, name: 'PR Continuity', event: 'pull_request_target',
    head_branch: 'fix/proof', head_sha: SHA, status: 'completed', conclusion: 'startup_failure', run_attempt: 1};
  const pending = {...startup, id: 11, status: 'queued', conclusion: null};
  const recovered = {...pending, status: 'completed', conclusion: 'success'};
  let clock = 0, reads = 0;
  const result = await observeExactHeadChecks({
    GITHUB_REPOSITORY: 'jussray/founder-control-room', EXPECTED_HEAD_SHA: SHA,
    GITHUB_TOKEN: 'fixture', CONTROL_ROOM_LEDGER_TIMEOUT_MS: '100',
    CONTROL_ROOM_LEDGER_POLL_MS: '10', CONTROL_ROOM_LEDGER_MINIMUM_MS: '0',
  }, {
    now: () => clock, sleepImpl: async ms => { clock += ms; },
    readRequiredRule: async () => null, writeLedgerImpl: () => {},
    fetchRuns: async () => [check(), ...workflowStartupFailureChecks([startup, ++reads <= 3 ? pending : recovered], SHA, 'jussray/founder-control-room')],
  });
  assert.ok(reads >= 5, 'must observe recovery and a stable successor snapshot');
  assert.equal(result.runner.observerState, 'stable');
  assert.ok(result.checkAttemptHistory.attempts.some(row => row.workflowRunId === '10' && row.state === 'failed'));
  assert.ok(result.checkAttemptHistory.attempts.some(row => row.workflowRunId === '11' && row.state === 'queued'));
});

test('successful same-lane recovery cannot be undone by later non-startup outcomes', () => {
  const repo = 'jussray/founder-control-room';
  const startup = {id: 10, workflow_id: 42, name: 'PR Continuity', event: 'pull_request_target',
    head_branch: 'fix/proof', head_sha: SHA, status: 'completed', conclusion: 'startup_failure', run_attempt: 1};
  const success = {...startup, id: 11, conclusion: 'success'};
  for (const conclusion of ['cancelled', 'skipped', 'failure']) {
    const later = {...startup, id: 12, conclusion};
    for (const rows of [[startup, success, later], [later, success, startup]]) {
      assert.deepEqual(workflowStartupFailureChecks(rows, SHA, repo), []);
    }
  }
  assert.deepEqual(workflowStartupFailureChecks([startup, success, {...startup, id: 12}], SHA, repo).map(x => x.id), ['12']);
  assert.deepEqual(workflowStartupFailureChecks([startup, success, {...startup, id: 12, status: 'queued', conclusion: null, run_attempt: 2}], SHA, repo).map(x => x.id), ['12']);
  assert.deepEqual(workflowStartupFailureChecks([startup, {...success, head_branch: 'other'}], SHA, repo).map(x => x.id), ['10']);
});

test('startup recovery uses attempt chronology rather than original run ID', () => {
  const repo = 'jussray/founder-control-room';
  const at = minute => `2026-12-12T00:${String(minute).padStart(2, '0')}:00Z`;
  const startup = {id: 11, workflow_id: 42, name: 'PR Continuity', event: 'pull_request_target',
    head_branch: 'fix/proof', head_sha: SHA, status: 'completed', conclusion: 'startup_failure',
    run_attempt: 1, created_at: at(10), run_started_at: at(10), updated_at: at(11)};
  const recovery = {...startup, id: 10, run_attempt: 2, created_at: at(1), run_started_at: at(20),
    updated_at: at(21), conclusion: 'success'};
  const later = {...startup, id: 12, created_at: at(30), run_started_at: at(30), updated_at: at(31),
    conclusion: 'cancelled'};
  for (const rows of [[startup, recovery, later], [later, recovery, startup]]) {
    assert.deepEqual(workflowStartupFailureChecks(rows, SHA, repo), []);
  }
  const pending = {...recovery, status: 'queued', conclusion: null};
  for (const rows of [[startup, pending], [pending, startup]]) {
    const evidence = workflowStartupFailureChecks(rows, SHA, repo);
    assert.equal(evidence.length, 2);
    assert.equal(selectLatestChecks(evidence, SHA)[0].workflowRunId, '10');
    assert.equal(selectLatestChecks(evidence, SHA)[0].state, 'queued');
    assert.ok(selectCheckAttemptHistory(evidence, SHA).some(row => row.workflowRunId === '11' && row.state === 'failed'));
  }
  const early = {...recovery, run_started_at: at(5), updated_at: at(25)};
  assert.deepEqual(workflowStartupFailureChecks([startup, early, later], SHA, repo).map(r => r.id), ['11']);
  assert.deepEqual(workflowStartupFailureChecks([startup, recovery, {...later, conclusion: 'startup_failure'}], SHA, repo).map(r => r.id), ['12']);
});

test('first exact-head snapshot retains all recovered startup failures only in history', async () => {
  const repository = 'jussray/founder-control-room';
  const failed = {id: 10, workflow_id: 42, name: 'PR Continuity', event: 'pull_request_target',
    head_branch: 'fix/proof', head_sha: SHA, status: 'completed', conclusion: 'startup_failure', run_attempt: 1};
  const laterFailure = {...failed, id: 11};
  const recovered = {...failed, id: 12, conclusion: 'success'};
  for (const workflow_runs of [[failed, laterFailure, recovered], [recovered, laterFailure, failed], [failed, laterFailure]]) {
    const evidence = await fetchExactHeadEvidence({repository, sha: SHA, token: 'fixture',
      getJson: async url => url.pathname.endsWith('/check-runs')
        ? {total_count: 1, check_runs: [check()]}
        : {total_count: workflow_runs.length, workflow_runs}});
    const history = selectCheckAttemptHistory(evidence, SHA);
    const checks = selectLatestChecks(evidence, SHA);
    assert.deepEqual(history.filter(row => row.evidenceKind === 'workflow-startup').map(row => row.workflowRunId).sort(), ['10', '11']);
    assert.deepEqual(checks.filter(row => row.evidenceKind === 'workflow-startup').map(row => row.workflowRunId),
      workflow_runs.length === 2 ? ['11'] : []);
    assert.equal(aggregateTestLedger(checks).counts.failed, workflow_runs.length === 2 ? 1 : 0);
    const ledger = buildTestLedger({repository, sha: SHA, checks, checkAttempts: history, observerState: 'stable'});
    assert.equal(ledger.remediation.lanes.filter(row => row.workflowRunId).length, workflow_runs.length === 2 ? 1 : 0);
    assert.equal(ledger.checkAttemptHistory.attempts.filter(row => row.evidenceKind === 'workflow-startup').length, 2);
  }
});

test('observer retains startup failure when a same-run retry is cancelled without jobs', async () => {
  const repository = 'jussray/founder-control-room';
  const failed = {id: 11, workflow_id: 42, name: 'PR Continuity', event: 'pull_request_target',
    head_branch: 'fix/proof', head_sha: SHA, status: 'completed', conclusion: 'startup_failure', run_attempt: 1};
  for (const conclusion of ['cancelled', 'skipped', 'failure', 'success']) {
    let clock = 0, reads = 0;
    const result = await observeExactHeadChecks({
      GITHUB_REPOSITORY: repository, EXPECTED_HEAD_SHA: SHA, GITHUB_TOKEN: 'fixture',
      CONTROL_ROOM_LEDGER_TIMEOUT_MS: '100', CONTROL_ROOM_LEDGER_POLL_MS: '10', CONTROL_ROOM_LEDGER_MINIMUM_MS: '0',
    }, {
      now: () => clock, sleepImpl: async ms => { clock += ms; },
      readRequiredRule: async () => null, writeLedgerImpl: () => {},
      fetchRuns: args => {
        const current = ++reads === 1 ? failed : reads === 2
          ? {...failed, run_attempt: 2, status: 'queued', conclusion: null}
          : {...failed, run_attempt: 2, conclusion};
        return fetchExactHeadEvidence({...args, getJson: async url => url.pathname.endsWith('/check-runs')
          ? {total_count: 1, check_runs: [check()]}
          : {total_count: 1, workflow_runs: [current]}});
      },
    });
    assert.equal(result.runner.observerState, 'stable');
    assert.ok(reads >= 4);
    const failure = result.checks.find(row => row.evidenceKind === 'workflow-startup');
    assert.equal(failure?.conclusion, conclusion === 'success' ? undefined : 'startup_failure');
    assert.equal(result.aggregate.counts.failed, conclusion === 'success' ? 0 : 1);
    assert.ok(result.checkAttemptHistory.attempts.some(row => row.workflowRunId === '11' && row.workflowRunAttempt === 1 && row.state === 'failed'));
    assert.equal(result.runner.authoritativeForMerge, false);
  }
});

test('recovery boundary survives subsequent replacement of successful retry', async () => {
  const repository = 'jussray/founder-control-room';
  const failed = {id: 11, workflow_id: 42, name: 'PR Continuity', event: 'pull_request_target',
    head_branch: 'fix/proof', head_sha: SHA, status: 'completed', conclusion: 'startup_failure', run_attempt: 1};
  const workflowAttemptHistory = new Map();
  const snapshot = current => fetchExactHeadEvidence({repository, sha: SHA, token: 'fixture',
    workflowAttemptHistory, getJson: async url => url.pathname.endsWith('/check-runs')
      ? {total_count: 1, check_runs: [check()]}
      : {total_count: 1, workflow_runs: [current]}});
  await snapshot(failed);
  await assert.rejects(snapshot({...failed, conclusion: 'success'}), /terminal workflow attempt changed/);
  for (const current of [{...failed, run_attempt: 2, conclusion: 'success'},
    {...failed, run_attempt: 3, conclusion: 'cancelled'}]) {
    const rows = await snapshot(current);
    assert.equal(selectLatestChecks(rows, SHA).filter(row => row.evidenceKind === 'workflow-startup').length, 0);
    assert.ok(selectCheckAttemptHistory(rows, SHA).some(row => row.workflowRunId === '11' && row.workflowRunAttempt === 1 && row.state === 'failed'));
  }
});
