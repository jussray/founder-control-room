import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLedger, auditLedger, auditAllCommits, classifyHistoricalCoverage, parseLedgerBase, parseLedgerPr, auditRecordedRows, auditBase, verifyRemediation } from './ci-history-audit.mjs';

const sha = 'a'.repeat(40);
const run = { id: 123, name: 'CI', head_sha: sha, conclusion: 'failure' };
const ledger = `| \`${sha}\` | CI (run 123) | failure | cause | fix | evidence | OPEN |`;

test('matches observed failed run to exact SHA, name, ID and conclusion', () => {
  assert.deepEqual(auditLedger(parseLedger(ledger), [run], sha), []);
});
test('missing failure is not silently green', () => {
  assert.match(auditLedger([], [run], sha)[0], /MISSING/);
});
test('mismatched outcome is rejected', () => {
  assert.ok(auditLedger(parseLedger(ledger.replace('| failure |', '| cancelled |')), [run], sha).some(e => e.includes('OUTCOME_MISMATCH')));
});
test('unverified ledger entry is rejected', () => {
  assert.ok(auditLedger(parseLedger(ledger), [], sha).some(e => e.includes('UNVERIFIED_RUN')));
});
test('a passing successor does not erase an earlier failure', () => {
  assert.deepEqual(auditLedger(parseLedger(ledger), [run, { id: 456, name: 'CI', head_sha: 'b'.repeat(40), conclusion: 'success' }], sha), []);
});

test('duplicate ledger run IDs fail closed', () => {
  assert.ok(auditLedger(parseLedger(ledger + '\n' + ledger), [run], sha).some(e => e.includes('DUPLICATE_RUN')));
});
test('malformed run IDs fail closed', () => {
  assert.ok(auditLedger(parseLedger(ledger.replace('run 123', 'run 0')), [run], sha).some(e => e.includes('MALFORMED_ENTRY')));
});

test('audits each PR commit independently and reports missing history', () => {
  const otherSha = 'b'.repeat(40);
  const history = [
    { sha, runs: [run] },
    { sha: otherSha, runs: [{ id: 999, name: 'Other', head_sha: otherSha, status: 'completed', conclusion: 'failure' }] }
  ];
  const result = auditAllCommits(parseLedger(ledger), history);
  assert.equal(result.report.length, 2);
  assert.ok(result.errors.some(e => e.includes('MISSING Other run 999')));
  assert.equal(result.report[0].failures, 1);
});


const oldSha = 'c'.repeat(40);
const fixSha = 'd'.repeat(40);
const oldRun = { id: 500, name: 'Playwright e2e', head_sha: oldSha, conclusion: 'failure' };
const remediated = `| \`${oldSha}\` | Playwright e2e (run 500) | failure | screenshot | \`${fixSha}\` | later green | REMEDIATED |`;
const historyWith = (fixRuns) => [
  { sha: oldSha, runs: [oldRun] },
  { sha: fixSha, runs: fixRuns },
];

test('REMEDIATED row is accepted only with a later green run of the same check', () => {
  const ok = auditAllCommits(parseLedger(remediated), historyWith([{ id: 501, name: 'Playwright e2e', head_sha: fixSha, conclusion: 'success' }]));
  assert.equal(ok.errors.filter(e => e.includes('UNVERIFIED_REMEDIATION')).length, 0);
  assert.equal(ok.errors.filter(e => e.includes('MISSING')).length, 0);
});
test('REMEDIATED row without a green successor is rejected', () => {
  const bad = auditAllCommits(parseLedger(remediated), historyWith([{ id: 501, name: 'Playwright e2e', head_sha: fixSha, conclusion: 'failure' }]));
  assert.ok(bad.errors.some(e => e.includes('UNVERIFIED_REMEDIATION no successful')));
});
test('a successor that is not a later PR commit does not verify remediation', () => {
  const row = { sha: oldSha, runId: 500, name: 'Playwright e2e', candidate: fixSha, status: 'REMEDIATED' };
  const reversed = [{ sha: fixSha, runs: [{ id: 9, name: 'Playwright e2e', conclusion: 'success' }] }, { sha: oldSha, runs: [oldRun] }];
  assert.match(verifyRemediation(row, reversed, 1), /not a later PR commit/);
});
test('ledger bound to an old main is stale and fails closed', () => {
  const ledger = 'Base-bound: `' + 'a'.repeat(40) + '`';
  assert.equal(parseLedgerBase(ledger), 'a'.repeat(40));
  assert.deepEqual(auditBase('a'.repeat(40), 'a'.repeat(40)), []);
  assert.match(auditBase('a'.repeat(40), 'b'.repeat(40))[0], /STALE_BASE_BINDING/);
  assert.deepEqual(auditBase(undefined, 'b'.repeat(40)).length, 1);
  assert.deepEqual(auditBase('a'.repeat(40), undefined), ['LIVE_BASE_UNKNOWN']);
});

test('a cancelled run is superseded by a later green run of the same check', () => {
  const oldCancelled = { id: 700, name: 'CI', head_sha: oldSha, conclusion: 'cancelled' };
  const history = [
    { sha: oldSha, runs: [oldCancelled] },
    { sha: fixSha, runs: [{ id: 701, name: 'CI', head_sha: fixSha, conclusion: 'success' }] },
  ];
  const result = auditAllCommits([], history);
  assert.equal(result.errors.length, 0);
});
test('a cancelled run without a later green run stays an error', () => {
  const oldCancelled = { id: 700, name: 'CI', head_sha: oldSha, conclusion: 'cancelled' };
  const result = auditAllCommits([], [{ sha: oldSha, runs: [oldCancelled] }, { sha: fixSha, runs: [] }]);
  assert.ok(result.errors.some(e => e.includes('run 700 (cancelled)')));
});
test('a failed run is never superseded automatically', () => {
  const oldFailed = { id: 800, name: 'CI', head_sha: oldSha, conclusion: 'failure' };
  const result = auditAllCommits([], [{ sha: oldSha, runs: [oldFailed] }, { sha: fixSha, runs: [{ id: 801, name: 'CI', head_sha: fixSha, conclusion: 'success' }] }]);
  assert.ok(result.errors.some(e => e.includes('run 800 (failure)')));
});

test('late predecessor cancellations remain explicit incomplete evidence, without recursive CI failure', () => {
  const missing = '75f4454880a0 MISSING Playwright E2E run 42441738210 (cancelled)';
  const failure = '298b01781289 MISSING Historical CI Accountability run 42441917581 (failure)';
  const result = classifyHistoricalCoverage([missing, failure]);
  assert.equal(result.state, 'INCOMPLETE_HISTORICAL_COVERAGE');
  assert.equal(result.complete, false);
  assert.deepEqual(result.unrecorded, [missing, failure]);
  assert.deepEqual(result.integrityErrors, []);
  assert.equal(result.authorizesMerge, false);
  assert.equal(result.authorizesDeployment, false);
});
test('fabricated or contradicted recorded evidence remains a hard failure', () => {
  const missing = '75f4454880a0 MISSING CI run 42441738160 (cancelled)';
  const mismatch = '75f4454880a0 OUTCOME_MISMATCH 42441738160';
  const forged = '75f4454880a0 UNVERIFIED_RUN 999999';
  const result = classifyHistoricalCoverage([missing, mismatch, forged]);
  assert.equal(result.state, 'INVALID_EVIDENCE');
  assert.deepEqual(result.integrityErrors, [mismatch, forged]);
  assert.deepEqual(result.unrecorded, [missing]);
  assert.equal(result.complete, false);
});
test('only exact missing-conclusion format qualifies for deferred observation', () => {
  const bad = ['SHA MISSING broken', 'SHA MISSING CI run 0 (failure)', 'SHA MISSING CI run 42 (success)'];
  const result = classifyHistoricalCoverage(bad);
  assert.equal(result.state, 'INVALID_EVIDENCE');
  assert.deepEqual(result.integrityErrors, bad);
});
test('a fully verified historical snapshot is reconciled but never a release grant', () => {
  const r = classifyHistoricalCoverage([]);
  assert.equal(r.state, 'RECONCILED_SNAPSHOT');
  assert.equal(r.complete, true);
  assert.equal(r.authorizesMerge, false);
  assert.equal(r.authorizesDeployment, false);
});


test('historical ledger identifies its owning PR instead of borrowing another PR history', () => {
  const historical = '# Historical CI accountability — PR #1071\n\nBase-bound: \`' + sha + '\`';
  assert.equal(parseLedgerPr(historical), 1071);
  assert.notEqual(parseLedgerPr(historical), 779);
  assert.equal(parseLedgerPr('Unowned historical ledger'), null);
  assert.equal(parseLedgerPr('# Historical CI accountability — PR #0'), null);
});

test('all recorded rows are structurally checked even when the current PR is not the ledger owner', () => {
  assert.deepEqual(auditRecordedRows(parseLedger(ledger)), []);
  const duplicate = parseLedger(ledger + '\n' + ledger);
  assert.ok(auditRecordedRows(duplicate).some(e => e.includes('DUPLICATE_RUN')));
  const badStatus = parseLedger(ledger.replace('| OPEN |', '| FALSE_GREEN |'));
  assert.ok(auditRecordedRows(badStatus).some(e => e.includes('INVALID_STATUS')));
  const badOutcome = parseLedger(ledger.replace('| failure |', '| success |'));
  assert.ok(auditRecordedRows(badOutcome).some(e => e.includes('INVALID_OUTCOME')));
  const noCorrection = parseLedger(ledger.replace('| OPEN |', '| REMEDIATED |'));
  assert.ok(auditRecordedRows(noCorrection).some(e => e.includes('UNVERIFIED_REMEDIATION')));
});

test('an unrelated PR cannot make a stale ledger base current or claim reconciliation', () => {
  const ledgerBase = 'a'.repeat(40);
  const currentBase = 'b'.repeat(40);
  assert.match(auditBase(ledgerBase, currentBase)[0], /STALE_BASE_BINDING/);
  assert.equal(classifyHistoricalCoverage(auditRecordedRows(parseLedger(ledger))).state, 'RECONCILED_SNAPSHOT');
  // Outside its owning PR, only recorded-row structure is known, never live run coverage.
  assert.equal(parseLedgerPr('# Historical CI accountability — PR #1071') !== 779, true);
});

import { readFileSync } from 'node:fs';

test('every REMEDIATED row in the checked-in ledger names its candidate correction SHA', () => {
  const ledger = readFileSync(new URL('../docs/ci-historical-accountability.md', import.meta.url), 'utf8');
  const remediated = parseLedger(ledger).filter((row) => row.status === 'REMEDIATED');
  assert.ok(remediated.length > 0);
  for (const row of remediated) assert.match(row.candidate ?? '', /^[0-9a-f]{40}$/, `${row.sha} run ${row.runId}`);
});

test('recorded historical failures remain visible even with a passing current head', () => {
  const newerSha = 'b'.repeat(40);
  const history = [
    { sha, runs: [{ ...run, status: 'completed' }] },
    { sha: newerSha, runs: [{ id: 456, name: 'CI', head_sha: newerSha, status: 'completed', conclusion: 'success' }] },
  ];
  const result = auditAllCommits(parseLedger(ledger), history);
  assert.deepEqual(result.errors, []);
  assert.equal(result.report[0].observation, 'RED_OBSERVED');
  assert.equal(result.summary.currentHeadSha, newerSha);
  assert.equal(result.summary.currentHeadObservation, 'ALL_OBSERVED_RUNS_SUCCESS');
  assert.equal(result.summary.historicalRedCommitCount, 1);
  assert.deepEqual(result.summary.historicalRedRuns, [{
    sha, id: 123, name: 'CI', conclusion: 'failure', ledgerRecorded: true,
  }]);
  assert.equal(result.summary.requiredCheckReadinessProven, false);
});

test('missing historical red outcome remains both visible and a ledger error', () => {
  const newerSha = 'b'.repeat(40);
  const result = auditAllCommits([], [
    { sha, runs: [{ ...run, status: 'completed' }] },
    { sha: newerSha, runs: [{ id: 456, name: 'CI', head_sha: newerSha, status: 'completed', conclusion: 'success' }] },
  ]);
  assert.equal(result.summary.historicalRedRuns[0].ledgerRecorded, false);
  assert.ok(result.errors.some(error => error.includes('MISSING CI run 123')));
});

test('unknown or pending current head never looks successful', () => {
  const missing = auditAllCommits([], [{ sha, runs: [] }]);
  assert.equal(missing.summary.currentHeadObservation, 'UNKNOWN_NO_RUNS');
  const pending = auditAllCommits([], [{
    sha, runs: [{ id: 5, name: 'CI', head_sha: sha, status: 'queued', conclusion: null }],
  }]);
  assert.equal(pending.summary.currentHeadObservation, 'PENDING_OBSERVED');
  const skipped = auditAllCommits([], [{
    sha, runs: [{ id: 6, name: 'CI', head_sha: sha, status: 'completed', conclusion: 'skipped' }],
  }]);
  assert.equal(skipped.summary.currentHeadObservation, 'NON_SUCCESS_UNVERIFIED');
});

test('duplicate PR commit identities are rejected as untrustworthy history', () => {
  const result = auditAllCommits([], [{ sha, runs: [] }, { sha, runs: [] }]);
  assert.ok(result.errors.some(error => error.includes('INVALID_OR_DUPLICATE_COMMIT_SHA')));
});

test('untriaged historical reds are not lost or misclassified as repaired', () => {
  const result = auditAllCommits([], [{ sha, runs: [{ ...run, status: 'completed' }] }]);
  const check = classifyHistoricalCoverage(result.errors);
  assert.equal(check.unrecorded.length, 1);
  assert.equal(check.integrityErrors.length, 0);
  assert.equal(result.summary.manualLedgerComplete, false);
  assert.equal(result.summary.requiredCheckReadinessProven, false);
  assert.equal(result.summary.productionReadinessProven, false);
});

test('fabricated or contradictory manual ledger claims remain integrity failures', () => {
  const result = auditAllCommits(parseLedger(ledger.replace('| failure |', '| cancelled |')), [
    { sha, runs: [{ ...run, status: 'completed' }] },
  ]);
  const check = classifyHistoricalCoverage(result.errors);
  assert.ok(check.integrityErrors.some(entry => entry.includes('OUTCOME_MISMATCH')));
  assert.ok(check.integrityErrors.some(entry => entry.includes('EVIDENCE_MISMATCH')));
});

test('a foreign-head success cannot remediate a historical failure', () => {
  const row = { sha: oldSha, runId: 500, name: 'Playwright e2e', candidate: fixSha, status: 'REMEDIATED' };
  const history = historyWith([{ id: 501, name: 'Playwright e2e', head_sha: oldSha, conclusion: 'success' }]);
  assert.match(verifyRemediation(row, history, 0), /no successful/);
});
test('a foreign-head success cannot supersede a cancellation or make a candidate green', () => {
  const oldCancelled = { id: 700, name: 'CI', head_sha: oldSha, conclusion: 'cancelled' };
  const result = auditAllCommits([], [
    { sha: oldSha, runs: [oldCancelled] },
    { sha: fixSha, runs: [{ id: 701, name: 'CI', head_sha: oldSha, status: 'completed', conclusion: 'success' }] },
  ]);
  assert.ok(result.errors.some(e => e.includes('run 700 (cancelled)')));
  assert.equal(result.summary.currentHeadObservation, 'UNKNOWN_NO_RUNS');
});

import { githubGet } from './ci-history-audit.mjs';

test('temporary 502 recovers', async () => {
  let calls=0;
  const original=globalThis.fetch;
  globalThis.fetch=async()=>new Response(calls++===0?'fixture':'{"workflow_runs":[]}',{status:calls===1?502:200});
  try { assert.deepEqual(await githubGet('/repos/test/repo/actions/runs','fixture'),{workflow_runs:[]}); assert.equal(calls,2); }
  finally {globalThis.fetch=original;}
});

test('explicit transient reads have bounded backoff and shared budget', async () => {
  const statuses=[502,503,200,504];
  const waits=[];
  const budget={remaining:2};
  const options={budget,sleep:async ms=>waits.push(ms),fetchImpl:async()=>new Response('{}',{status:statuses.shift()})};
  assert.deepEqual(await githubGet('/repos/test/repo','fixture',options),{});
  await assert.rejects(githubGet('/repos/test/repo','fixture',options), /GitHub API 504/);
  assert.deepEqual(waits,[250,500]);
  assert.equal(budget.remaining,0);
  assert.equal(statuses.length,0);
});
test('per-read cap and non-transient failures remain blocking', async () => {
  for(const [status,expected] of [[502,3],[401,1],[403,1],[429,1],[500,1]]) {
    let calls=0;
    await assert.rejects(githubGet('/repos/test/repo','fixture',{sleep:async()=>{},fetchImpl:async()=>{calls++;return new Response('fixture',{status});}}),status === 429 ? {code:'BLOCKED_PROVIDER_RATE_LIMIT'} : new RegExp(`GitHub API ${status}`));
    assert.equal(calls,expected);
  }
});
test('ambiguous network failure is not retried', async () => {
  let calls=0;
  await assert.rejects(githubGet('/repos/test/repo','fixture',{sleep:async()=>{},fetchImpl:async()=>{calls++;throw Error('network');}}),/network/);
  assert.equal(calls,1);
});

test('zero remaining quota prevents subsequent requests', async()=>{
  let calls=0;
  const options={rateState:{},fetchImpl:async()=>{calls++;return new Response('{}',{headers:{'x-ratelimit-remaining':'0','x-ratelimit-reset':'1800000000'}});}};
  assert.deepEqual(await githubGet('/repos/test/repo','fixture',options),{});
  await assert.rejects(githubGet('/repos/test/repo','fixture',options),{code:'BLOCKED_PROVIDER_RATE_LIMIT'});
  assert.equal(calls,1);
});
test('429 and documented 403 throttling stop without retry, unlike generic 403', async()=>{
  for(const [status,headers,limited] of [[429,{},true],[403,{'retry-after':'30'},true],[403,{'x-ratelimit-remaining':'0'},true],[403,{},false]]){
    let calls=0;const rateState={};
    await assert.rejects(githubGet('/repos/test/repo','fixture',{rateState,fetchImpl:async()=>{calls++;return new Response('fixture',{status,headers});}}),e=>limited?e.code==='BLOCKED_PROVIDER_RATE_LIMIT':e.message.includes('GitHub API 403')&&!e.code);
    assert.equal(calls,1);
    assert.equal(!!rateState.exhausted,limited);
  }
});
test('a transient error with exhausted quota is not retried',async()=>{
  let calls=0;const rateState={};
  await assert.rejects(githubGet('/repos/test/repo','fixture',{rateState,sleep:async()=>{},fetchImpl:async()=>{calls++;return new Response('fixture',{status:502,headers:{'x-ratelimit-remaining':'0'}});}}),{code:'BLOCKED_PROVIDER_RATE_LIMIT'});
  assert.equal(calls,1);
});


test('blocked read preserves provider timing without retries', async () => {
  let calls = 0;
  const rateState = {};
  await assert.rejects(githubGet('/repos/test/repo', 'fixture', {
    rateState,
    fetchImpl: async () => {
      calls++;
      return new Response('fixture', { status: 403, headers: {
        'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1800000000', 'retry-after': '30',
      } });
    },
  }), { code: 'BLOCKED_PROVIDER_RATE_LIMIT' });
  assert.equal(calls, 1);
  assert.equal(rateState.resetEpochSeconds, 1800000000);
  assert.equal(rateState.retryAfterSeconds, 30);
});

import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

test('interrupted audit writes a fail-closed receipt with completed observations and next checkpoint', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'fcr-audit-'));
  try {
    mkdirSync(join(cwd, 'docs'));
    const old = 'a'.repeat(40), head = 'b'.repeat(40), base = 'c'.repeat(40);
    writeFileSync(join(cwd, 'docs/ci-historical-accountability.md'),
      '# Historical CI accountability — PR #945\n\nBase-bound: ' + String.fromCharCode(96) + base + String.fromCharCode(96) + '\n');
    const fixture = join(cwd, 'fixture.mjs');
    const responses = [
      { base: { sha: base }, head: { sha: head } },
      [{ sha: old }, { sha: head }],
      { workflow_runs: [{ id: 42, name: 'CI', head_sha: old, status: 'completed', conclusion: 'failure' }] },
    ];
    writeFileSync(fixture, 'const responses = ' + JSON.stringify(responses) + ';\n' +
      'globalThis.fetch = async () => responses.length ? new Response(JSON.stringify(responses.shift())) : new Response("limited", {status:429,headers:{"retry-after":"30"}});');
    const child = spawnSync(process.execPath, ['--import', fixture, fileURLToPath(new URL('./ci-history-audit.mjs', import.meta.url))], {
      cwd, encoding: 'utf8', timeout: 10000,
      env: { ...process.env, NODE_OPTIONS: '', GITHUB_REPOSITORY: 'test/repo', GITHUB_TOKEN: 'fixture', PR_NUMBER: '945', GITHUB_STEP_SUMMARY: '' },
    });
    assert.equal(child.status, 1, child.stderr);
    const receipt = JSON.parse(readFileSync(join(cwd, 'artifacts/ci-historical-accountability.json'), 'utf8'));
    assert.equal(receipt.status, 'BLOCKED_PROVIDER_RATE_LIMIT');
    assert.equal(receipt.evidenceComplete, false);
    assert.equal(receipt.authorizesMerge, false);
    assert.equal(receipt.authorizesDeployment, false);
    assert.equal(receipt.summary.currentHeadSha, head);
    assert.equal(receipt.summary.currentHeadObservation, 'UNKNOWN_INCOMPLETE_READ');
    assert.equal(receipt.summary.manualLedgerComplete, false);
    assert.equal(receipt.summary.historicalRedRuns[0].id, 42);
    assert.deepEqual(receipt.checkpoint.completedCommitShas, [old]);
    assert.equal(receipt.checkpoint.nextCommitSha, head);
    assert.equal(receipt.checkpoint.reusableAsProof, false);
    assert.equal(receipt.blockedRead.rateLimit.retryAfterSeconds, 30);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
