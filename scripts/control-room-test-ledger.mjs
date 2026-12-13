import fs from 'node:fs';
import { readFcrRequiredRuleset, assessRequiredGate, summarizeSkippedEvidence } from './required-gate-evidence.mjs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

export const CONTROL_ROOM_TEST_LEDGER_SCHEMA_VERSION = 1;

const FAILURE_CONCLUSIONS = new Set([
  'action_required',
  'cancelled',
  'failure',
  'startup_failure',
  'stale',
  'timed_out',
]);

function clean(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function normalizeSha(value) {
  return clean(value).toLowerCase();
}

function timestamp(value) {
  const time = Date.parse(value ?? '');
  return Number.isFinite(time) ? time : 0;
}

function checkKey(run) {
  const app = clean(run?.app?.slug) || clean(run?.app?.name) || 'unknown-app';
  return `${app}\u0000${clean(run?.name)}`;
}

export function mapCheckState(run) {
  const status = clean(run?.status);
  const conclusion = clean(run?.conclusion);
  if (['queued', 'requested', 'waiting'].includes(status)) return 'queued';
  if (['in_progress', 'pending'].includes(status)) return 'running';
  if (status !== 'completed') return 'unknown';
  if (conclusion === 'success') return 'passed';
  if (conclusion === 'neutral' || conclusion === 'skipped') return 'skipped';
  if (FAILURE_CONCLUSIONS.has(conclusion)) return 'failed';
  return 'unknown';
}

export function selectLatestChecks(checkRuns, expectedSha, observerCheckName = '') {
  const exactSha = normalizeSha(expectedSha);
  const selected = new Map();

  for (const run of Array.isArray(checkRuns) ? checkRuns : []) {
    if (!run || normalizeSha(run.head_sha) !== exactSha) continue;
    if (run._workflowHistoryOnly === true && Number.isSafeInteger(run._workflowRunAttempt)) continue;
    if (observerCheckName && clean(run.name) === observerCheckName) continue;
    if (!clean(run.name)) continue;

    const key = checkKey(run);
    const current = selected.get(key);
    // Check-run IDs are allocated at creation; completion timestamps can make an
    // older completed attempt look newer than a just-queued replacement.
    const currentId = /^\d+$/.test(String(current?.id ?? '')) ? BigInt(current.id) : null;
    const candidateId = /^\d+$/.test(String(run.id ?? '')) ? BigInt(run.id) : null;
    const currentTime = timestamp(current?.started_at ?? current?.completed_at);
    const candidateTime = timestamp(run.started_at ?? run.completed_at);
    const newer = currentId !== null && candidateId !== null
      ? candidateId > currentId || (candidateId === currentId && candidateTime >= currentTime)
      : candidateTime >= currentTime;
    const workflowAttempts = current && Number.isSafeInteger(run._workflowRunAttempt) &&
      Number.isSafeInteger(current._workflowRunAttempt) && currentId !== null && candidateId !== null;
    if (!current || (workflowAttempts ? compareWorkflowAttempts(run, current) >= 0 : newer)) selected.set(key, run);
  }

  return [...selected.values()]
    .map((run) => ({
      id: String(run.id ?? ''),
      name: clean(run.name),
      app: clean(run?.app?.slug) || clean(run?.app?.name) || 'unknown-app',
      appId: Number.isSafeInteger(run?.app?.id) ? String(run.app.id) : null,
      state: mapCheckState(run),
      status: clean(run.status) || 'unknown',
      conclusion: clean(run.conclusion) || null,
      headSha: normalizeSha(run.head_sha),
      startedAt: clean(run.started_at) || null,
      completedAt: clean(run.completed_at) || null,
      detailsUrl: clean(run.details_url) || clean(run.html_url) || null,
      externalId: clean(run.external_id) || null,
      ...(Number.isSafeInteger(run._workflowRunAttempt) ? {
        evidenceKind: 'workflow-startup', workflowRunId: String(run.id), workflowRunAttempt: run._workflowRunAttempt,
      } : {}),
    }))
    .sort((left, right) => left.name.localeCompare(right.name) || left.app.localeCompare(right.app));
}

/**
 * Preserve every provider-visible attempt for this exact commit by check-run ID.
 * A later green retry never erases an earlier red/skipped receipt.
 */
function attemptIdentity(row) {
  return row.evidenceKind === 'workflow-startup'
    ? `workflow:${row.workflowRunId}:${row.workflowRunAttempt}` : `check:${row.id}`;
}

export function selectCheckAttemptHistory(checkRuns, expectedSha, observerCheckName = '') {
  const exactSha = normalizeSha(expectedSha);
  const attempts = new Map();
  for (const run of Array.isArray(checkRuns) ? checkRuns : []) {
    if (!run || normalizeSha(run.head_sha) !== exactSha || !clean(run.name)
      || (observerCheckName && clean(run.name) === observerCheckName)) continue;
    const id = String(run.id ?? '');
    if (!/^\d+$/.test(id)) throw new Error('Check attempt missing provider ID.');
    const normalized = selectLatestChecks([{...run, _workflowHistoryOnly: false}], exactSha)[0];
    if (!normalized) throw new Error('Provider check attempt could not be normalized.');
    const identity = attemptIdentity(normalized);
    if (attempts.has(identity)) throw new Error('Duplicate check attempt ID; refusing incomplete evidence.');
    attempts.set(identity, normalized);
  }
  return [...attempts.values()].sort((a, b) => {
    const diff = timestamp(a.startedAt ?? a.completedAt) - timestamp(b.startedAt ?? b.completedAt);
    return diff || (BigInt(a.id) < BigInt(b.id) ? -1 : BigInt(a.id) > BigInt(b.id) ? 1 : 0);
  });
}

export function aggregateCheckAttemptHistory(attempts) {
  const list = Array.isArray(attempts) ? attempts : [];
  return {
    total: list.length,
    passed: list.filter((item) => item.state === 'passed').length,
    failed: list.filter((item) => item.state === 'failed').length,
    skipped: list.filter((item) => item.state === 'skipped').length,
    pending: list.filter((item) => item.state === 'queued' || item.state === 'running').length,
    unknown: list.filter((item) => item.state === 'unknown').length,
  };
}

export function aggregateTestLedger(checks) {
  const list = Array.isArray(checks) ? checks : [];
  const counts = {
    total: list.length,
    passed: list.filter((check) => check.state === 'passed').length,
    failed: list.filter((check) => check.state === 'failed').length,
    queued: list.filter((check) => check.state === 'queued').length,
    running: list.filter((check) => check.state === 'running').length,
    skipped: list.filter((check) => check.state === 'skipped').length,
    unknown: list.filter((check) => check.state === 'unknown').length,
  };

  let state = 'passed';
  if (counts.total === 0) state = 'unknown';
  else if (counts.failed > 0) state = 'failed';
  else if (counts.queued > 0 || counts.running > 0) state = 'pending';
  else if (counts.skipped > 0 || counts.unknown > 0) state = 'warning';

  return {state, counts};
}

export function checkAttemptFingerprint(checks) {
  return JSON.stringify(checks.map(check => [check.app, check.name, check.id, check.state, check.status, check.conclusion, check.startedAt, check.completedAt]));
}

export function buildRemediationPlan(checks, observerState, snapshotComplete) {
  const lanes = checks.filter(check => check.state !== 'passed').map(check => ({
    app: check.app,
    name: check.name,
    checkId: check.evidenceKind === 'workflow-startup' ? null : check.id,
    ...(check.evidenceKind === 'workflow-startup' ? {
      workflowRunId: check.workflowRunId, workflowRunAttempt: check.workflowRunAttempt,
    } : {}),
    headSha: check.headSha,
    conclusion: check.conclusion,
    disposition: check.state === 'skipped' ? 'inspect-skip-condition-and-requiredness'
      : ['queued', 'running'].includes(check.state) ? 'await-current-attempt'
      : check.conclusion === 'cancelled' ? 'inspect-cancellation-and-current-attempt'
      : check.conclusion === 'startup_failure' ? 'inspect-workflow-startup-and-job-existence'
      : check.conclusion === 'timed_out' ? 'inspect-timeout-and-execution-evidence'
      : check.state === 'failed' ? 'retrieve-failure-evidence-and-reproduce'
      : 'reconcile-provider-evidence',
    rootCause: 'unverified',
    requiredness: 'unverified',
    automaticRetryAuthorized: false,
  }));
  return {
    observation: snapshotComplete && observerState === 'stable' ? 'stable-exact-head' : 'incomplete-or-unstable',
    lanes,
    mutationAuthorized: false,
    mergeAuthorized: false,
    deployAuthorized: false,
  };
}

export function buildTestLedger({runtimeState = null,
  requiredRule = null,
  repository,
  sha,
  branch,
  runId,
  checks,
  checkAttempts = [],
  observerState = 'observing',
  observedAt = new Date(),
  snapshotComplete = true,
}) {
  const aggregate = aggregateTestLedger(checks);
  return {
    schemaVersion: CONTROL_ROOM_TEST_LEDGER_SCHEMA_VERSION,
    repository,
    commitSha: normalizeSha(sha),
    branch: clean(branch) || null,
    generatedAt: observedAt.toISOString(),
    ...(runtimeState ? { runtimeState } : {}),
    source: {
      provider: 'github-check-runs',
      additionalProvider: 'github-workflow-runs',
      exactRef: 'commit-sha',
      dedupe: 'latest-by-app-and-name',
      includesAllDiscoveredChecks: snapshotComplete,
      excludesObserverCheck: true,
      attemptHistory: 'all-observed-exact-head-provider-check-ids',
      workflowRunHistory: 'observed-startup-failures-and-pending-retries',
      priorCommitHistoryIncluded: false,
      providerRetentionMayLimitHistory: true,
    },
    runner: {
      provider: 'github-actions',
      runId: clean(runId) || null,
      observerState,
      authoritativeForMerge: false,
    },
    aggregate,
    remediation: buildRemediationPlan(checks, observerState, snapshotComplete),
    requiredGate: assessRequiredGate(requiredRule, checks, normalizeSha(sha)),
    skippedEvidence: summarizeSkippedEvidence(checks),
    checkAttemptHistory: {
      aggregate: aggregateCheckAttemptHistory(checkAttempts),
      attempts: checkAttempts,
    },
    checks,
  };
}

const GITHUB_TRANSIENT_ATTEMPTS = 4;
const GITHUB_TRANSIENT_BASE_DELAY_MS = 2_000;

function isTransientGithubStatus(status) {
  return status >= 500 && status <= 599;
}

// One check-run read inside a ~20-minute observation window. A transient
// provider fault (5xx or network error) is retried with backoff instead of
// killing the whole window. A quota response stops this observer rather than
// amplifying installation-wide pressure; any 4xx or final failure throws, so a
// partial or failed read is never treated as an observation.
export async function githubJson(url, token, {
  fetchImpl = fetch,
  sleepImpl = sleep,
  attempts = GITHUB_TRANSIENT_ATTEMPTS,
  baseDelayMs = GITHUB_TRANSIENT_BASE_DELAY_MS,
} = {}) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    let response;
    try {
      response = await fetchImpl(url, {
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${token}`,
          'User-Agent': 'control-room-test-ledger',
          'X-GitHub-Api-Version': '2022-11-28',
        },
      });
    } catch (error) {
      lastError = new Error(`GitHub check lookup failed (network): ${error instanceof Error ? error.message : String(error)}`);
      if (attempt < attempts) await sleepImpl(baseDelayMs * 2 ** (attempt - 1));
      continue;
    }
    if (response.ok) return response.json();
    const body = await response.text();
    const quotaExhausted = response.status === 429 || (response.status === 403 &&
      (response.headers?.get?.('x-ratelimit-remaining') === '0' ||
       response.headers?.get?.('retry-after') != null ||
       /rate limit exceeded|secondary rate limit/i.test(body)));
    if (quotaExhausted) {
      throw new Error(`GitHub check lookup failed (${response.status}): GITHUB_RATE_LIMITED; reacquire after provider quota reset`);
    }
    lastError = new Error(`GitHub check lookup failed (${response.status}): ${body.slice(0, 500)}`);
    if (!isTransientGithubStatus(response.status)) throw lastError;
    if (attempt < attempts) await sleepImpl(baseDelayMs * 2 ** (attempt - 1));
  }
  throw lastError;
}

// GitHub check runs can arrive while pages are being read. Re-enumerate the
// complete set when an offset-based page boundary moves; never dedupe away
// missing runs or treat an incomplete snapshot as a passing observation.
const CHECK_SNAPSHOT_RETRY_DELAYS_MS = [250, 500];

export class CheckSnapshotUnstableError extends Error {
  constructor(message) {
    super(message);
    this.name = 'CheckSnapshotUnstableError';
  }
}

export async function fetchAllCheckRuns({
  repository, sha, token, getJson = githubJson, sleepImpl = sleep,
}) {
  const [owner, repo] = clean(repository).split('/');
  if (!owner || !repo) throw new Error('GITHUB_REPOSITORY must use owner/repo format.');

  let lastError;
  for (let attempt = 0; attempt <= CHECK_SNAPSHOT_RETRY_DELAYS_MS.length; attempt += 1) {
    const runs = [];
    let providerTotal = null;
    let countMoved = false;
    for (let page = 1; page <= 10; page += 1) {
      const url = new URL(`https://api.github.com/repos/${owner}/${repo}/commits/${sha}/check-runs`);
      url.searchParams.set('filter', 'all');
      url.searchParams.set('per_page', '100');
      url.searchParams.set('page', String(page));
      const payload = await getJson(url, token);
      if (!Array.isArray(payload?.check_runs) || !Number.isSafeInteger(payload.total_count) || payload.total_count < 0) {
        throw new Error('GitHub check-run page has an invalid or incomplete shape.');
      }
      const pageRuns = payload.check_runs;
      if (providerTotal === null) providerTotal = payload.total_count;
      else if (payload.total_count !== providerTotal) countMoved = true;
      runs.push(...pageRuns);
      if (page === 10 && pageRuns.length === 100) {
        throw new Error('GitHub check-run enumeration reached the 1000-record limit; refusing partial ledger.');
      }
      if (pageRuns.length < 100) break;
    }
    const ids = runs.map((run) => String(run?.id ?? ''));
    const invalidIds = ids.some((id) => !/^\d+$/.test(id)) || new Set(ids).size !== runs.length;
    if (!invalidIds && !countMoved && providerTotal === runs.length) return runs;

    lastError = invalidIds
      ? new CheckSnapshotUnstableError('GitHub check-run pagination returned missing or duplicate IDs; refusing partial ledger.')
      : new CheckSnapshotUnstableError(`GitHub check-run enumeration incomplete: fetched ${runs.length} of ${providerTotal}; refusing partial ledger.`);
    if (attempt < CHECK_SNAPSHOT_RETRY_DELAYS_MS.length) {
      await sleepImpl(CHECK_SNAPSHOT_RETRY_DELAYS_MS[attempt]);
    }
  }
  throw lastError;
}

function sleep(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function writeLedger(outputPath, ledger) {
  fs.mkdirSync(path.dirname(outputPath), {recursive: true});
  fs.writeFileSync(outputPath, `${JSON.stringify(ledger, null, 2)}\n`, 'utf8');
}

// Workflow startup failures may have no job or check-run record. Preserve the
// failed startup by workflow identity and event until that same lane succeeds.
// Workflow IDs identify the original run, not the execution of a rerun.
function compareWorkflowAttempts(left, right) {
  const leftId = BigInt(left.id);
  const rightId = BigInt(right.id);
  if (leftId === rightId) {
    const attempt = (left.run_attempt ?? left._workflowRunAttempt ?? 1) - (right.run_attempt ?? right._workflowRunAttempt ?? 1);
    if (attempt) return attempt;
  }
  const leftTime = timestamp(left.run_started_at ?? left.started_at ?? left.created_at);
  const rightTime = timestamp(right.run_started_at ?? right.started_at ?? right.created_at);
  if (leftTime && rightTime && leftTime !== rightTime) return leftTime - rightTime;
  return leftId > rightId ? 1 : leftId < rightId ? -1 : 0;
}

export function workflowStartupFailureChecks(runs, sha, repository, {includeHistory = false} = {}) {
  const historicalFailures = [];
  const latest = new Map();
  const latestStartupFailure = new Map();
  const latestSuccess = new Map();
  for (const run of runs) {
    if (run?.head_sha !== sha) continue;
    if (String(run.path ?? '').split('@')[0] === '.github/workflows/control-room-test-ledger.yml') continue;
    if (!/^\d+$/.test(String(run.id ?? '')) || !/^\d+$/.test(String(run.workflow_id ?? '')) ||
        !run.event || !run.name || !run.head_branch) {
      throw new Error('Invalid exact-head workflow-run identity.');
    }
    const key = JSON.stringify([String(run.workflow_id), run.event, run.head_branch]);
    const old = latest.get(key);
    if (!old || compareWorkflowAttempts(run, old) > 0) latest.set(key, run);
    const oldSuccess = latestSuccess.get(key);
    if (run.status === 'completed' && run.conclusion === 'success' &&
        (!oldSuccess || compareWorkflowAttempts(run, oldSuccess) > 0)) {
      latestSuccess.set(key, run);
    }
    if (includeHistory && run.status === 'completed' && run.conclusion === 'startup_failure') historicalFailures.push(run);
    const oldFailure = latestStartupFailure.get(key);
    if (run.status === 'completed' && run.conclusion === 'startup_failure' &&
        (!oldFailure || compareWorkflowAttempts(run, oldFailure) > 0)) {
      latestStartupFailure.set(key, run);
    }
  }
  const current = [...latest].flatMap(([key, newest]) => {
    if (newest.status === 'completed' && newest.conclusion === 'success') return [];
    // GitHub may return only the newer state of the same run ID on a rerun.
    // A rerun pending before its first job must not vanish from the ledger.
    const lastFailure = latestStartupFailure.get(key);
    const recovery = latestSuccess.get(key);
    const failure = lastFailure && (!recovery || compareWorkflowAttempts(lastFailure, recovery) >= 0)
      ? lastFailure : undefined;
    const pendingRecovery = ['queued', 'running'].includes(mapCheckState(newest)) &&
      (failure || (Number.isSafeInteger(newest.run_attempt) && newest.run_attempt > 1));
    // Preserve the failed attempt as history, while the newer pending run
    // occupies the current lane and prevents premature terminal observation.
    const selected = failure ? [failure] : [];
    if (pendingRecovery) selected.push(newest);
    return selected;
  });
  // Preserve provider-visible failures without reintroducing resolved lanes into current checks.
  const currentSet = new Set(current);
  return [...current, ...historicalFailures.filter(run => !currentSet.has(run))].map(run => ({
      ...(currentSet.has(run) ? {} : {_workflowHistoryOnly: true}),
      id: String(run.id),
      name: `Workflow startup: ${run.name} (${run.event}, workflow ${run.workflow_id}, branch ${JSON.stringify(run.head_branch)})`,
      app: {slug: 'github-actions-workflow'},
      _workflowRunAttempt: Number.isSafeInteger(run.run_attempt) && run.run_attempt > 0 ? run.run_attempt : 1,
      head_sha: sha,
      status: run.status,
      conclusion: run.conclusion ?? null,
      started_at: run.run_started_at ?? run.created_at,
      completed_at: run.updated_at,
      details_url: `https://github.com/${repository}/actions/runs/${run.id}`,
    }));
}

// Retain terminal startup and recovery evidence when the provider replaces a
// run ID with a later attempt. Never retain obsolete pending rows as current.
function reconcileWorkflowAttempts(workflows, history, sha) {
  const attemptKey = run => `${run.id}:${Number.isSafeInteger(run.run_attempt) && run.run_attempt > 0 ? run.run_attempt : 1}`;
  const rows = new Map(history);
  for (const run of workflows) {
    const key = attemptKey(run);
    const prior = rows.get(key);
    if (prior && (run.head_sha !== prior.head_sha || run.workflow_id !== prior.workflow_id ||
        run.event !== prior.event || run.head_branch !== prior.head_branch ||
        run.status !== prior.status || run.conclusion !== prior.conclusion)) {
      throw new CheckSnapshotUnstableError('Previously observed terminal workflow attempt changed.');
    }
    rows.set(key, run);
  }
  const evidence = [...rows.values()];
  if (evidence.some(run => run.head_sha !== sha)) {
    throw new CheckSnapshotUnstableError('Workflow attempt history has mismatched head.');
  }
  for (const [key, run] of rows) {
    if (run.status === 'completed' && ['startup_failure', 'success'].includes(run.conclusion)) history.set(key, run);
  }
  return evidence;
}

export async function fetchExactHeadEvidence({repository, sha, token, getJson = githubJson, sleepImpl = sleep, workflowAttemptHistory = new Map()}) {
  const [owner, repo] = repository.split('/');
  const [checks, workflows] = await Promise.all([
    fetchAllCheckRuns({repository, sha, token, getJson, sleepImpl}),
    (async () => {
      const runs = [];
      let total = null;
      for (let page = 1; page <= 10; page += 1) {
        const url = new URL(`https://api.github.com/repos/${owner}/${repo}/actions/runs`);
        url.searchParams.set('head_sha', sha);
        url.searchParams.set('per_page', '100');
        url.searchParams.set('page', String(page));
        const payload = await getJson(url, token);
        if (!Array.isArray(payload?.workflow_runs) || !Number.isSafeInteger(payload.total_count) ||
            payload.total_count < 0 || (total !== null && total !== payload.total_count)) {
          throw new CheckSnapshotUnstableError('Incomplete or moving exact-head workflow-run snapshot.');
        }
        total = payload.total_count;
        runs.push(...payload.workflow_runs);
        if (payload.workflow_runs.length < 100) break;
      }
      const ids = runs.map(run => String(run?.id ?? ''));
      if (runs.length !== total || ids.some(id => !/^\d+$/.test(id)) ||
          new Set(ids).size !== ids.length || runs.some(run => run.head_sha !== sha)) {
        throw new CheckSnapshotUnstableError('Incomplete, duplicate or mismatched exact-head workflow-run snapshot.');
      }
      return runs;
    })(),
  ]);
  const reconciled = reconcileWorkflowAttempts(workflows, workflowAttemptHistory, sha);
  return [...checks, ...workflowStartupFailureChecks(reconciled, sha, repository, {includeHistory: true})];
}

export async function observeExactHeadChecks(env = process.env, {
  now = Date.now, sleepImpl = sleep, fetchRuns = fetchExactHeadEvidence, writeLedgerImpl = writeLedger,
  readRequiredRule = readFcrRequiredRuleset,
} = {}) {
  const repository = clean(env.GITHUB_REPOSITORY);
  const sha = normalizeSha(env.EXPECTED_HEAD_SHA || env.GITHUB_SHA);
  const branch = clean(env.GITHUB_HEAD_REF || env.GITHUB_REF_NAME);
  const token = clean(env.GITHUB_TOKEN);
  const runId = clean(env.GITHUB_RUN_ID);
  const observerCheckName = clean(env.CONTROL_ROOM_LEDGER_SELF_CHECK || 'Publish exact-head test ledger');
  const outputPath = clean(env.CONTROL_ROOM_TEST_LEDGER_PATH) || 'artifacts/control-room-test-ledger.json';
  const runtimeStatePath = clean(env.CONTROL_ROOM_RUNTIME_STATE_PATH);
  const runtimeState = runtimeStatePath
    ? JSON.parse(fs.readFileSync(runtimeStatePath, 'utf8'))
    : null;
  if (runtimeState) {
    if (clean(runtimeState.repository) !== repository) throw new Error('Runtime-state receipt repository does not match the ledger repository.');
    if (normalizeSha(runtimeState.sourceSha) !== sha) throw new Error('Runtime-state receipt sourceSha does not match the exact ledger head.');
    if (!/^sha256:[0-9a-f]{64}$/u.test(clean(runtimeState?.trackedConfig?.sha256))) throw new Error('Runtime-state receipt is missing a valid tracked-config fingerprint.');
  }
  const timeoutMs = Number(env.CONTROL_ROOM_LEDGER_TIMEOUT_MS || 20 * 60 * 1000);
  // The exact-head ledger is an observer, not an unrestricted polling loop.
  // Keep the explicit override for deterministic tests and approved environments.
  const pollMs = Number(env.CONTROL_ROOM_LEDGER_POLL_MS || 30_000);
  const minimumObservationMs = Number(env.CONTROL_ROOM_LEDGER_MINIMUM_MS || 30_000);

  if (!repository || !sha || !token) {
    throw new Error('GITHUB_REPOSITORY, EXPECTED_HEAD_SHA/GITHUB_SHA, and GITHUB_TOKEN are required.');
  }

  let requiredRule = null;
  if (repository === 'jussray/founder-control-room') {
    try { requiredRule = await readRequiredRule({ repository, token, getJson: githubJson }); }
    catch { requiredRule = null; }
  }

  const startedAt = now();
  let stableTerminalPolls = 0;
  let previousFingerprint = '';
  let checks = [];
  const observedAttempts = new Map();
  let workflowAttemptHistory = new Map();
  let reachedStableTerminal = false;
  let snapshotComplete = false;

  while (now() - startedAt < timeoutMs) {
    try {
      const nextWorkflowAttemptHistory = new Map(workflowAttemptHistory);
      const runs = await fetchRuns({repository, sha, token, workflowAttemptHistory: nextWorkflowAttemptHistory});
      if (!Array.isArray(runs)) throw new Error('CONTROL_ROOM_CHECK_SNAPSHOT_INVALID');
      const nextChecks = selectLatestChecks(runs, sha, observerCheckName);
      const attempts = selectCheckAttemptHistory(runs, sha, observerCheckName);
      // Validate the entire poll before modifying historical attempt evidence.
      for (const attempt of attempts) {
        const previous = observedAttempts.get(attemptIdentity(attempt));
        if (previous && (previous.name !== attempt.name || previous.app !== attempt.app || previous.headSha !== attempt.headSha)) {
          throw new Error('Provider check attempt identity changed between observations.');
        }
      }
      for (const attempt of attempts) observedAttempts.set(attemptIdentity(attempt), attempt);
      workflowAttemptHistory = nextWorkflowAttemptHistory;
      checks = nextChecks;
    } catch (error) {
      // Invalid polls are never current evidence. Retain history separately.
      snapshotComplete = false;
      stableTerminalPolls = 0;
      previousFingerprint = '';
      checks = [];
      const checkAttempts = [...observedAttempts.values()].sort((a, b) =>
        BigInt(a.id) < BigInt(b.id) ? -1 : BigInt(a.id) > BigInt(b.id) ? 1 : 0);
      writeLedgerImpl(outputPath, buildTestLedger({runtimeState, requiredRule, repository, sha, branch, runId, checks,
        checkAttempts, observerState: 'observing', snapshotComplete: false, observedAt: new Date(now())}));
      if (!(error instanceof CheckSnapshotUnstableError)) throw error;
      console.warn('CONTROL_ROOM_CHECK_SNAPSHOT_UNSTABLE');
      await sleepImpl(pollMs);
      continue;
    }
    snapshotComplete = true;
    const checkAttempts = [...observedAttempts.values()].sort((a, b) =>
      BigInt(a.id) < BigInt(b.id) ? -1 : BigInt(a.id) > BigInt(b.id) ? 1 : 0);
    const ledger = buildTestLedger({runtimeState, requiredRule, repository, sha, branch, runId, checks, checkAttempts});
    writeLedgerImpl(outputPath, ledger);

    const fingerprint = checkAttemptFingerprint(checks);
    const terminal = !checks.some((check) => check.state === 'queued' || check.state === 'running');
    const oldEnough = now() - startedAt >= minimumObservationMs;
    stableTerminalPolls = terminal && oldEnough && fingerprint === previousFingerprint
      ? stableTerminalPolls + 1
      : 0;
    previousFingerprint = fingerprint;

    if (stableTerminalPolls >= 1) {
      reachedStableTerminal = true;
      break;
    }
    await sleepImpl(pollMs);
  }

  const finalCheckAttempts = [...observedAttempts.values()].sort((a, b) =>
    BigInt(a.id) < BigInt(b.id) ? -1 : BigInt(a.id) > BigInt(b.id) ? 1 : 0);
  const ledger = buildTestLedger({runtimeState, requiredRule,
    repository,
    sha,
    branch,
    runId,
    checks,
    checkAttempts: finalCheckAttempts,
    observerState: reachedStableTerminal ? 'stable' : 'window-expired',
    snapshotComplete,
  });
  writeLedgerImpl(outputPath, ledger);

  if (!snapshotComplete) {
    throw new Error(`No complete current exact-head snapshot. Evidence: ${outputPath}`);
  }

  if (ledger.aggregate.counts.total === 0) {
    throw new Error(`No exact-head checks were discovered. Evidence: ${outputPath}`);
  }

  console.log(JSON.stringify(ledger, null, 2));
  return ledger;
}

const isDirectExecution = process.argv[1]
  && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isDirectExecution) {
  observeExactHeadChecks().catch((error) => {
    console.error(error instanceof Error ? error.stack ?? error.message : String(error));
    process.exit(1);
  });
}