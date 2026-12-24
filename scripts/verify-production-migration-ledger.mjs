#!/usr/bin/env node

import { execFileSync } from 'node:child_process';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { classifyMainReleaseProvenance, classifyReviewedFirstParentSuccessors } from './verify-main-release-provenance.mjs';

const VERSION_PATTERN = /^\d{14}$/;
const FULL_SHA = /^[0-9a-f]{40}$/;
const REPOSITORY_PATTERN = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const GITHUB_API_BASE = 'https://api.github.com';

// This is the immutable terminal tip of the currently ratified direct-main
// history. Keep it bound to verify-main-release-ratification-extension.mjs.
// Founder-approved baseline on 2026-12-22 (config/main-release-baseline-ratification.json).
// Everything after this commit must earn live reviewed-PR provenance.
export const TERMINAL_RATIFIED_MAIN_TIP = '772e674f41371bc803fc17c42a2cbe6e25128fb3';

const MAIN_RELEASE_PROVENANCE_WORKFLOW_PATH = '.github/workflows/main-release-provenance.yml';
export const CONSTITUTIONAL_REQUIRED_MIGRATIONS = Object.freeze([
  '20260809072500',
]);

export function parseLocalVersion(fileName) {
  const match = /^(\d{14})_.+\.sql$/.exec(fileName);
  return match?.[1] ?? null;
}

export function parseRemoteVersions(text) {
  const versions = new Set();

  for (const line of String(text).split(/\r?\n/)) {
    const columns = line.split(/[│|]/).map((value) => value.trim());
    const remoteVersion = columns[1] ?? '';
    if (VERSION_PATTERN.test(remoteVersion)) versions.add(remoteVersion);
  }

  return [...versions].sort();
}

export function requiredMigrationVersions(configuredVersions = []) {
  return [...new Set([
    ...configuredVersions,
    ...CONSTITUTIONAL_REQUIRED_MIGRATIONS,
  ])].sort();
}

export function buildReceipt({
  phase,
  localVersions,
  remoteVersions,
  requiredVersions,
  remoteListSource,
}) {
  const localSet = new Set(localVersions);
  const remoteSet = new Set(remoteVersions);

  return {
    phase,
    generatedAt: new Date().toISOString(),
    localMigrationCount: localVersions.length,
    remoteMigrationCount: remoteVersions.length,
    localOnly: localVersions.filter((version) => !remoteSet.has(version)),
    remoteOnly: remoteVersions.filter((version) => !localSet.has(version)),
    requiredVersions,
    missingRequiredLocal: requiredVersions.filter((version) => !localSet.has(version)),
    missingRequiredRemote: requiredVersions.filter((version) => !remoteSet.has(version)),
    remoteListSource,
  };
}

export function shouldEnforceMainReleaseProvenance({
  phase,
  githubActions = process.env.GITHUB_ACTIONS,
  githubWorkflow = process.env.GITHUB_WORKFLOW,
  githubEventName = process.env.GITHUB_EVENT_NAME,
} = {}) {
  return phase === 'preflight'
    && githubActions === 'true'
    && githubWorkflow === 'Deploy'
    && githubEventName === 'workflow_dispatch';
}

async function fetchGithubJson(fetchImpl, url, token) {
  if (typeof fetchImpl !== 'function') {
    throw new Error('GitHub provider observation requires fetch support');
  }

  const headers = {
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'founder-control-room-production-provenance-gate',
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const response = await fetchImpl(url, { headers });
  if (!response?.ok) {
    throw new Error(`GitHub provider observation failed with HTTP ${response?.status ?? 'unknown'}`);
  }
  return response.json();
}

export async function observeTrustedRunForSha({ repository, targetSha, fetchImpl = globalThis.fetch, evidenceReadToken = '' }) {
  if (!REPOSITORY_PATTERN.test(String(repository || '')) || !FULL_SHA.test(String(targetSha || ''))) {
    return { ok: false, reason: 'invalid_trusted_run_identity', targetSha };
  }
  const query = new URLSearchParams({
    head_sha: targetSha,
    event: 'push',
    status: 'success',
    per_page: '100',
  });
  try {
    // The read-only provenance workflow may supply its own Actions token.
    // Deploy callers continue to omit it; never widen the Deploy token.
    const runs = await fetchGithubJson(
      fetchImpl,
      `${GITHUB_API_BASE}/repos/${repository}/actions/runs?${query.toString()}`,
      evidenceReadToken,
    );
    const candidate = classifyTrustedMainReleaseProvenanceRun({
      repository,
      targetSha,
      workflowRuns: runs?.workflow_runs,
    });
    if (!candidate.ok) return candidate;
    const run = runs.workflow_runs.find(item => item.id === candidate.workflowRunId);
    const attempt = run?.run_attempt;
    if (!Number.isSafeInteger(run?.id) || run.id < 1 || !Number.isSafeInteger(attempt) || attempt < 1) {
      return { ok: false, reason: 'trusted_verifier_step_unobserved', targetSha };
    }
    const observed = await fetchGithubJson(fetchImpl,
      `${GITHUB_API_BASE}/repos/${repository}/actions/runs/${run.id}/attempts/${attempt}/jobs?per_page=100`, evidenceReadToken);
    const jobs = observed?.jobs;
    if (!Array.isArray(jobs) || observed.total_count !== jobs.length) {
      return { ok: false, reason: 'trusted_verifier_step_unobserved', targetSha };
    }
    const matched = jobs.filter(job => job.name === 'Main release provenance' && job.head_sha === targetSha &&
      job.run_id === run.id && job.run_attempt === attempt && job.status === 'completed' && job.conclusion === 'success');
    const steps = matched.length === 1 && Array.isArray(matched[0].steps)
      ? matched[0].steps.filter(step => step.name === 'Verify release provenance against live GitHub state') : [];
    if (steps.length !== 1 || steps[0].status !== 'completed' || steps[0].conclusion !== 'success') {
      return { ok: false, reason: 'trusted_verifier_step_unobserved', targetSha };
    }
    return { ...candidate, verifierStepObserved: true, workflowRunAttempt: attempt };
  } catch {
    // An unobservable receipt is not a receipt: the successor stays unreviewed.
    return { ok: false, reason: 'trusted_run_unobserved', targetSha };
  }
}

// Diagnostic only. Identity comes from the exact checked-out Git history, not
// from an arbitrary historical script or a claimed CI result.
function localHistoricalIdentity(sha) {
  const [observed, tree, parentLine] = execFileSync('git',
    ['show', '-s', '--format=%H%n%T%n%P', sha], { encoding: 'utf8' }).trim().split('\n');
  const parents = parentLine ? parentLine.split(' ') : [];
  if (observed !== sha || !FULL_SHA.test(tree) || !parents.length ||
      !parents.every(parent => FULL_SHA.test(parent))) throw new Error('historical identity mismatch');
  const paths = execFileSync('git',
    ['diff', '--name-only', '-z', parents[0], sha, '--'], { encoding: 'utf8' })
    .split('\0').filter(Boolean).sort();
  return { sha, tree, parents, paths };
}

export async function auditHistoricalRecoveryBatch({
  repository, receipt, expectedTargetSha, offset = 0, limit = 25,
  evidenceReadToken = '', fetchImpl = globalThis.fetch, readIdentity = localHistoricalIdentity,
  stopOnUnavailable = false,
} = {}) {
  if (repository !== 'jussray/founder-control-room' || !FULL_SHA.test(String(expectedTargetSha || '')) ||
      receipt?.ok !== false || receipt.targetSha !== expectedTargetSha ||
      !FULL_SHA.test(String(receipt.terminalRatifiedTip || '')) ||
      !Array.isArray(receipt.blockers) || receipt.blockerCount !== receipt.blockers.length ||
      receipt.blockers.some(b => !FULL_SHA.test(String(b?.successorSha || '')) ||
        b.successorSha === receipt.terminalRatifiedTip ||
        !['unreviewed_first_parent_successor', 'successor_pr_provenance_unavailable',
          'ambiguous_successor_pr_provenance'].includes(b.reason)) ||
      new Set(receipt.blockers.map(b => b.successorSha)).size !== receipt.blockers.length) {
    throw new Error('invalid historical recovery receipt');
  }
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > receipt.blockerCount ||
      !Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    throw new Error('invalid historical recovery batch');
  }
  const records = [];
  const selected = receipt.blockers.slice(offset, offset + limit);
  const concurrency = 5;
  const observe = async blocker => {
    const sha = blocker.successorSha;
    const record = { sha, provenanceReason: blocker.reason,
      trustedRunReason: blocker.trustedRunReason || null, identity: null,
      ciRuns: [], provenanceRuns: [], classification: 'historical_evidence_unavailable' };
    try {
      const identity = await readIdentity(sha);
      if (identity?.sha !== sha || !FULL_SHA.test(String(identity.tree || '')) ||
          !Array.isArray(identity.parents) || !identity.parents.length ||
          !identity.parents.every(parent => FULL_SHA.test(parent)) ||
          !Array.isArray(identity.paths) || !identity.paths.every(p => typeof p === 'string' && p.length > 0)) {
        throw new Error('invalid historical identity');
      }
      record.identity = identity;
      const query = new URLSearchParams({ head_sha: sha, event: 'push', per_page: '100' });
      const observed = await fetchGithubJson(fetchImpl,
        `${GITHUB_API_BASE}/repos/${repository}/actions/runs?${query}`, evidenceReadToken);
      const runs = observed?.workflow_runs;
      if (!Array.isArray(runs) || observed.total_count !== runs.length ||
          !runs.every(run => run?.head_sha === sha && run.event === 'push' &&
            Number.isSafeInteger(run.id) && run.id > 0 &&
            Number.isSafeInteger(run.run_attempt) && run.run_attempt > 0) ||
          new Set(runs.map(run => run.id)).size !== runs.length) {
        throw new Error('incomplete or mismatched historical workflow observation');
      }
      const select = path => runs.filter(run => run.path === path && run.head_branch === 'main')
        .sort((a, b) => b.id - a.id)
        .map(run => ({ id: run.id, attempt: run.run_attempt, status: run.status, conclusion: run.conclusion }));
      record.ciRuns = select('.github/workflows/ci.yml');
      record.provenanceRuns = select(MAIN_RELEASE_PROVENANCE_WORKFLOW_PATH);
      const ci = record.ciRuns[0];
      record.classification = !ci ? 'historical_ci_missing'
        : ci.status !== 'completed' ? 'historical_ci_incomplete'
        : ci.conclusion === 'failure' ? 'historical_ci_failed'
        : ci.conclusion === 'success' ? 'historical_ci_passed_provenance_unproven'
        : 'historical_ci_nonpassing';
    } catch {
      // Missing or throttled provider evidence never becomes an accepted review.
      record.classification = 'historical_evidence_unavailable';
    }
    return record;
  };
  // Sweep mode must stop before issuing another provider read on unavailable evidence.
  if (stopOnUnavailable) {
    for (const blocker of selected) {
      const record = await observe(blocker);
      records.push(record);
      if (record.classification === 'historical_evidence_unavailable') break;
    }
  } else {
    for (let index = 0; index < selected.length; index += concurrency) {
      records.push(...await Promise.all(selected.slice(index, index + concurrency).map(observe)));
    }
  }
  const end = offset + records.length;
  return { kind: 'fcr/historical-recovery-batch@v1', targetSha: expectedTargetSha,
    terminalRatifiedTip: receipt.terminalRatifiedTip, totalBlockers: receipt.blockerCount,
    offset, limit, records, nextOffset: end < receipt.blockerCount ? end : null,
    historicalProvenanceRelabeled: false, mergeAuthorityGranted: false,
    deployAuthorityGranted: false };
}

// Audit multiple bounded slices of one immutable blocker receipt. Checkpoint
// before advancing so a failed provider observation is never counted as resolved.
export async function auditHistoricalRecoverySweep({
  repository, receipt, expectedTargetSha, offset = 0, batchSize = 25,
  maxRecords = 1000, evidenceReadToken = '', fetchImpl = globalThis.fetch,
  readIdentity = localHistoricalIdentity, auditBatch = auditHistoricalRecoveryBatch,
  checkpoint = async () => {},
} = {}) {
  if (repository !== 'jussray/founder-control-room' ||
      receipt?.ok !== false || receipt.targetSha !== expectedTargetSha ||
      !FULL_SHA.test(String(expectedTargetSha || '')) ||
      !FULL_SHA.test(String(receipt.terminalRatifiedTip || '')) ||
      !Array.isArray(receipt.blockers) || receipt.blockerCount !== receipt.blockers.length ||
      receipt.blockers.some(b => !FULL_SHA.test(String(b?.successorSha || '')) ||
        b.successorSha === receipt.terminalRatifiedTip ||
        !['unreviewed_first_parent_successor', 'successor_pr_provenance_unavailable',
          'ambiguous_successor_pr_provenance'].includes(b.reason)) ||
      new Set(receipt.blockers.map(b => b.successorSha)).size !== receipt.blockerCount ||
      !Number.isSafeInteger(offset) || offset < 0 || offset > receipt.blockerCount ||
      !Number.isSafeInteger(batchSize) || batchSize < 1 || batchSize > 25 ||
      !Number.isSafeInteger(maxRecords) || maxRecords < 1 || maxRecords > 1000) {
    throw new Error('invalid historical recovery sweep');
  }
  const classifications = {};
  let cursor = offset;
  let observed = 0;
  let stopReason = 'budget_reached';
  while (cursor < receipt.blockerCount && observed < maxRecords) {
    const limit = Math.min(batchSize, maxRecords - observed, receipt.blockerCount - cursor);
    const batch = await auditBatch({ repository, receipt, expectedTargetSha,
      offset: cursor, limit, evidenceReadToken, fetchImpl, readIdentity, stopOnUnavailable: true });
    const length = Array.isArray(batch?.records) ? batch.records.length : 0;
    const end = cursor + length;
    if (batch?.targetSha !== expectedTargetSha ||
        batch.terminalRatifiedTip !== receipt.terminalRatifiedTip ||
        batch.totalBlockers !== receipt.blockerCount ||
        batch.offset !== cursor || batch.limit !== limit ||
        !Array.isArray(batch.records) || length < 1 || length > limit ||
        (length < limit && batch.records[length - 1]?.classification !== 'historical_evidence_unavailable') ||
        batch.nextOffset !== (end < receipt.blockerCount ? end : null) ||
        batch.mergeAuthorityGranted !== false || batch.deployAuthorityGranted !== false ||
        batch.historicalProvenanceRelabeled !== false ||
        batch.records.some((record, index) =>
          record?.sha !== receipt.blockers[cursor + index].successorSha ||
          !['historical_evidence_unavailable', 'historical_ci_missing',
            'historical_ci_incomplete', 'historical_ci_failed',
            'historical_ci_passed_provenance_unproven', 'historical_ci_nonpassing'].includes(record.classification))) {
      throw new Error('invalid historical recovery batch receipt');
    }
    await checkpoint(batch);
    observed += batch.records.length;
    for (const record of batch.records) {
      classifications[record.classification] = (classifications[record.classification] || 0) + 1;
    }
    const unavailableIndex = batch.records.findIndex(record =>
      record.classification === 'historical_evidence_unavailable');
    if (unavailableIndex !== -1) {
      // Earlier observations in this batch have already been checkpointed.
      // Retry the unavailable record itself, never a later record.
      cursor += unavailableIndex;
      stopReason = 'evidence_unavailable';
      break;
    }
    cursor = end;
  }
  const complete = cursor === receipt.blockerCount;
  return { kind: 'fcr/historical-recovery-sweep@v1',
    targetSha: expectedTargetSha, terminalRatifiedTip: receipt.terminalRatifiedTip,
    totalBlockers: receipt.blockerCount, offset, observed, classifications,
    nextOffset: complete ? null : cursor, complete,
    stopReason: complete ? 'end_of_inventory' : stopReason,
    historicalProvenanceRelabeled: false, mergeAuthorityGranted: false,
    deployAuthorityGranted: false };
}


const HISTORICAL_DIRECT_MAIN_EXCEPTION_PATHS = Object.freeze([
  'public/assets/fcr-atmosphere.css',
  'public/assets/welcome-door.js',
  'public/welcome.html',
  'scripts/welcome-door-session-evidence.node-test.mjs',
  'tests/fcr-welcome-glass-contract.test.mjs',
]);

export async function observeNonAuthorizingHistoricalDirectMainException({
  repository,
  targetSha,
  fetchImpl = globalThis.fetch,
  token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '',
} = {}) {
  const repo = String(repository || '').trim();
  const target = String(targetSha || '').trim().toLowerCase();
  const anchorCommit = 'b7e8fb708d319256a8bec950801b92e3f739ca73';
  const anchorTree = 'e8d1fcbc48b9666c99530e270d0499bc8ae7afcd';
  const incidentTip = 'fefc246f5c0fd17d57a8cecaa0ea6015ea0f0c8b';
  const incidentTree = '74882c2aab0a54a64c77ea7e20dd3bf345d16ae6';
  if (!REPOSITORY_PATTERN.test(repo) || !FULL_SHA.test(target)) {
    throw new Error('Invalid repository or target for historical direct-main exception');
  }

  const [commit, baselineToAnchor, anchorToIncident, incidentToTarget] = await Promise.all([
    fetchGithubJson(fetchImpl, `${GITHUB_API_BASE}/repos/${repo}/commits/${incidentTip}`, token),
    fetchGithubJson(fetchImpl, `${GITHUB_API_BASE}/repos/${repo}/compare/${TERMINAL_RATIFIED_MAIN_TIP}...${anchorCommit}`, token),
    fetchGithubJson(fetchImpl, `${GITHUB_API_BASE}/repos/${repo}/compare/${anchorCommit}...${incidentTip}`, token),
    fetchGithubJson(fetchImpl, `${GITHUB_API_BASE}/repos/${repo}/compare/${incidentTip}...${target}`, token),
  ]);

  const commitFiles = Array.isArray(commit?.files) ? commit.files.map(file => file.filename).sort() : [];
  const compareFiles = Array.isArray(anchorToIncident?.files) ? anchorToIncident.files.map(file => file.filename).sort() : [];
  const expectedFiles = [...HISTORICAL_DIRECT_MAIN_EXCEPTION_PATHS].sort();
  const samePaths = (actual) => actual.length === expectedFiles.length
    && actual.every((path, index) => path === expectedFiles[index]);

  if (String(commit?.sha || '').toLowerCase() !== incidentTip
    || String(commit?.commit?.tree?.sha || '').toLowerCase() !== incidentTree
    || !Array.isArray(commit?.parents)
    || commit.parents.length !== 1
    || String(commit.parents[0]?.sha || '').toLowerCase() !== anchorCommit
    || baselineToAnchor?.status !== 'ahead'
    || String(baselineToAnchor?.merge_base_commit?.sha || '').toLowerCase() !== TERMINAL_RATIFIED_MAIN_TIP
    || anchorToIncident?.status !== 'ahead'
    || anchorToIncident?.ahead_by !== 1
    || anchorToIncident?.total_commits !== 1
    || String(anchorToIncident?.merge_base_commit?.sha || '').toLowerCase() !== anchorCommit
    || !samePaths(commitFiles)
    || !samePaths(compareFiles)) {
    throw new Error('Historical direct-main exception failed exact live GitHub identity checks');
  }

  if (!['ahead', 'identical'].includes(incidentToTarget?.status)
    || String(incidentToTarget?.merge_base_commit?.sha || '').toLowerCase() !== incidentTip) {
    return null;
  }

  return {
    kind: 'fcr/non-authorizing-historical-direct-main@v1',
    id: 'welcome-glass-historical-direct-main-fefc246f',
    anchorCommit,
    anchorTree,
    incidentTip,
    incidentTree,
    directParentCommit: anchorCommit,
    firstParentCommits: [incidentTip],
    verificationScope: 'exact-single-first-parent-tree-and-path-set',
    affectedFiles: [...HISTORICAL_DIRECT_MAIN_EXCEPTION_PATHS],
    historicalCiReceiptAvailable: false,
    historicalCiClassification: 'historical_ci_missing',
    historicalProvenanceRelabeled: false,
    mergeAuthorityGranted: false,
    deployAuthorityGranted: false,
  };
}

async function observeReviewedFirstParentSuccessors({
  repository,
  targetSha,
  terminalRatifiedTip,
  fetchImpl,
  token,
  trustedTargetRun = null,
  ratifiedDirectMainSuccessors = [],
}) {
  const target = String(targetSha || '').trim().toLowerCase();
  const terminal = String(terminalRatifiedTip || '').trim().toLowerCase();

  if (!FULL_SHA.test(target) || !FULL_SHA.test(terminal)) {
    throw new Error('Invalid target or terminal ratification SHA');
  }
  if (target === terminal) return [];

  const newestFirst = [];
  const visited = new Set();
  let cursor = target;

  while (cursor !== terminal) {
    if (visited.has(cursor)) {
      throw new Error(`First-parent history cycle detected at ${cursor}`);
    }
    visited.add(cursor);

    const [commit, associatedPulls] = await Promise.all([
      fetchGithubJson(fetchImpl, `${GITHUB_API_BASE}/repos/${repository}/commits/${cursor}`, token),
      fetchGithubJson(fetchImpl, `${GITHUB_API_BASE}/repos/${repository}/commits/${cursor}/pulls`, token),
    ]);

    const observedSha = String(commit?.sha || '').trim().toLowerCase();
    if (observedSha !== cursor) {
      throw new Error(`GitHub commit identity mismatch for ${cursor}`);
    }

    const reviewedByPullRequest = Array.isArray(associatedPulls) && associatedPulls.some((pull) => Boolean(pull)
      && Boolean(pull.merged_at)
      && String(pull.base?.ref || '').trim() === 'main'
      && String(pull.merge_commit_sha || '').trim().toLowerCase() === cursor);
    // A PR-less successor is admissible only with its own exact-head trusted run.
    const trustedRun = reviewedByPullRequest
      ? null
      : cursor === target && trustedTargetRun ? trustedTargetRun : await observeTrustedRunForSha({ repository, targetSha: cursor, fetchImpl });

    const historicalRatification = ratifiedDirectMainSuccessors.find(record => record?.incidentTip === cursor) || null;
    newestFirst.push({ sha: cursor, associatedPulls, trustedRun,
      ...(historicalRatification ? { historicalRatification } : {}) });

    const parentSha = String(commit?.parents?.[0]?.sha || '').trim().toLowerCase();
    if (!FULL_SHA.test(parentSha)) {
      throw new Error(`First-parent history ended before terminal ratified tip ${terminal}`);
    }
    cursor = parentSha;
  }

  return newestFirst.reverse();
}

export function classifyTrustedMainReleaseProvenanceRun({
  repository,
  targetSha,
  workflowRuns,
} = {}) {
  const repo = String(repository || '').trim();
  const target = String(targetSha || '').trim().toLowerCase();
  const owner = repo.split('/')[0]?.toLowerCase() || '';

  if (!REPOSITORY_PATTERN.test(repo)) {
    return { ok: false, reason: 'invalid_repository', targetSha: target || null };
  }
  if (!FULL_SHA.test(target)) {
    return { ok: false, reason: 'invalid_sha', targetSha: target || null };
  }
  if (!Array.isArray(workflowRuns)) {
    return { ok: false, reason: 'provenance_runs_unavailable', targetSha: target };
  }

  const trusted = workflowRuns
    .filter((run) => {
      if (!run || typeof run !== 'object') return false;
      const actor = String(run.actor?.login || '').trim().toLowerCase();
      return String(run.path || '').trim() === MAIN_RELEASE_PROVENANCE_WORKFLOW_PATH
        && String(run.head_sha || '').trim().toLowerCase() === target
        && String(run.head_branch || '').trim() === 'main'
        && String(run.event || '').trim() === 'push'
        && String(run.status || '').trim() === 'completed'
        && String(run.conclusion || '').trim() === 'success'
        && actor === owner;
    })
    .sort((left, right) => Number(right.id || 0) - Number(left.id || 0));

  if (trusted.length === 0) {
    return {
      ok: false,
      reason: 'missing_trusted_direct_main_provenance_receipt',
      targetSha: target,
    };
  }

  const [run] = trusted;
  return {
    ok: true,
    reason: 'verified_main_release_provenance_workflow',
    targetSha: target,
    workflowRunId: run.id,
    workflowActor: run.actor?.login,
    workflowPath: MAIN_RELEASE_PROVENANCE_WORKFLOW_PATH,
  };
}

export async function observeMainReleaseProvenance({
  repository,
  targetSha,
  terminalRatifiedTip = TERMINAL_RATIFIED_MAIN_TIP,
  fetchImpl = globalThis.fetch,
  token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '',
  historicalRatificationReceipt = null,
} = {}) {
  const repo = String(repository || '').trim();
  const target = String(targetSha || '').trim().toLowerCase();
  const terminal = String(terminalRatifiedTip || '').trim().toLowerCase();

  if (!REPOSITORY_PATTERN.test(repo)) {
    return { ok: false, reason: 'invalid_repository', targetSha: target || null };
  }
  if (!FULL_SHA.test(target)) {
    return { ok: false, reason: 'invalid_sha', targetSha: target || null };
  }
  if (!FULL_SHA.test(terminal)) {
    return { ok: false, reason: 'invalid_terminal_ratified_tip', targetSha: target, terminalRatifiedTip: terminal || null };
  }

  try {
    const [initialMainBranch, associatedPulls] = await Promise.all([
      fetchGithubJson(fetchImpl, `${GITHUB_API_BASE}/repos/${repo}/branches/main`, token),
      fetchGithubJson(fetchImpl, `${GITHUB_API_BASE}/repos/${repo}/commits/${target}/pulls`, token),
    ]);

    const tipResult = classifyMainReleaseProvenance({
      targetSha: target,
      currentMainSha: initialMainBranch?.commit?.sha,
      associatedPulls,
    });

    if (!tipResult.ok && tipResult.reason !== 'direct_or_unproven_main_commit') {
      return { ...tipResult, repository: repo, provider: 'github' };
    }

    const ratifiedDirectMainSuccessors = historicalRatificationReceipt?.ratifiedDirectMainSuccessors
      ?? (process.env.MIGRATION_LEDGER_PHASE === 'preflight'
        ? [await observeNonAuthorizingHistoricalDirectMainException({ repository: repo, targetSha: target, fetchImpl, token })].filter(Boolean)
        : []);

    if (!tipResult.ok) {
      // Direct tip: admitted only by its own exact-head trusted push run.
      // The run is public provider evidence, observed without widening the Deploy token.
      const directResult = await observeTrustedRunForSha({ repository: repo, targetSha: target, fetchImpl });
      if (!directResult.ok) {
        return {
          ...directResult,
          repository: repo,
          provider: 'github',
          reviewedProvenanceReason: tipResult.reason,
        };
      }
      if (target === terminal) return { ok: false, reason: 'direct_or_unproven_main_commit', targetSha: target, repository: repo, provider: 'github' };
      const successorCommits = await observeReviewedFirstParentSuccessors({
        repository: repo, targetSha: target, terminalRatifiedTip: terminal, fetchImpl, token,
        trustedTargetRun: directResult, ratifiedDirectMainSuccessors,
      });
      const successorChain = classifyReviewedFirstParentSuccessors({ terminalRatifiedTip: terminal, targetSha: target, successorCommits });
      if (!successorChain.ok) return { ...successorChain, repository: repo, provider: 'github' };
      // Re-read mutable main at the decision boundary. A receipt for a commit
      // that is no longer main is stale.
      const finalMainBranch = await fetchGithubJson(
        fetchImpl,
        `${GITHUB_API_BASE}/repos/${repo}/branches/main`,
        token,
      );
      const currentMainSha = String(finalMainBranch?.commit?.sha || '').trim().toLowerCase();
      if (currentMainSha !== target) {
        return {
          ok: false,
          reason: 'stale_target',
          targetSha: target,
          currentMainSha: currentMainSha || null,
          repository: repo,
          provider: 'github',
          reviewedProvenanceReason: tipResult.reason,
        };
      }
      return {
        ...directResult,
        successorChain,
        repository: repo,
        provider: 'github',
        reviewedProvenanceReason: tipResult.reason,
      };
    }

    // PR-reviewed tip: walk every first-parent successor back to the terminal tip.
    const successorCommits = await observeReviewedFirstParentSuccessors({
      repository: repo,
      targetSha: target,
      terminalRatifiedTip: terminal,
      fetchImpl,
      token,
      ratifiedDirectMainSuccessors,
    });

    const finalMainBranch = await fetchGithubJson(
      fetchImpl,
      `${GITHUB_API_BASE}/repos/${repo}/branches/main`,
      token,
    );

    const reviewedResult = classifyMainReleaseProvenance({
      targetSha: target,
      currentMainSha: finalMainBranch?.commit?.sha,
      associatedPulls,
      terminalRatifiedTip: terminal,
      successorCommits,
    });

    return {
      ...reviewedResult,
      repository: repo,
      provider: 'github',
    };
  } catch (error) {
    return {
      ok: false,
      reason: 'provider_unavailable',
      targetSha: target,
      repository: repo,
      provider: 'github',
      detail: error instanceof Error ? error.message.slice(0, 200) : 'unknown provider failure',
    };
  }
}

function checkedOutHeadSha() {
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim().toLowerCase();
  } catch {
    return '';
  }
}

export async function main() {
  const migrationsDir = resolve(process.cwd(), 'supabase/migrations');
  const remoteListPath = process.env.REMOTE_MIGRATION_LIST_PATH
    ? resolve(process.cwd(), process.env.REMOTE_MIGRATION_LIST_PATH)
    : null;
  const receiptPath = process.env.MIGRATION_LEDGER_RECEIPT_PATH
    ? resolve(process.cwd(), process.env.MIGRATION_LEDGER_RECEIPT_PATH)
    : resolve(process.cwd(), 'test-results/production-migration-ledger.json');
  const phase = process.env.MIGRATION_LEDGER_PHASE || 'preflight';
  const configuredRequiredVersions = String(process.env.REQUIRED_MIGRATION_VERSIONS || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);

  if (!remoteListPath) {
    throw new Error('REMOTE_MIGRATION_LIST_PATH is required');
  }
  if (!['preflight', 'post-push'].includes(phase)) {
    throw new Error('MIGRATION_LEDGER_PHASE must be preflight or post-push');
  }
  if (configuredRequiredVersions.some((version) => !VERSION_PATTERN.test(version))) {
    throw new Error('REQUIRED_MIGRATION_VERSIONS must contain comma-separated 14-digit versions');
  }

  let releaseProvenance = null;
  if (shouldEnforceMainReleaseProvenance({ phase })) {
    releaseProvenance = await observeMainReleaseProvenance({
      repository: process.env.GITHUB_REPOSITORY,
      targetSha: checkedOutHeadSha(),
      terminalRatifiedTip: TERMINAL_RATIFIED_MAIN_TIP,
    });
  }

  const requiredVersions = requiredMigrationVersions(configuredRequiredVersions);
  const localFiles = (await readdir(migrationsDir))
    .filter((name) => name.endsWith('.sql'))
    .sort();
  const localVersions = localFiles.map(parseLocalVersion).filter(Boolean);
  const remoteText = await readFile(remoteListPath, 'utf8');
  const remoteVersions = parseRemoteVersions(remoteText);
  const receipt = {
    ...buildReceipt({
      phase,
      localVersions,
      remoteVersions,
      requiredVersions,
      remoteListSource: basename(remoteListPath),
    }),
    ...(releaseProvenance ? { releaseProvenance } : {}),
  };

  await mkdir(dirname(receiptPath), { recursive: true });
  await writeFile(receiptPath, `${JSON.stringify(receipt, null, 2)}\n`, 'utf8');
  console.log(JSON.stringify(receipt, null, 2));

  const failures = [];
  if (releaseProvenance && !releaseProvenance.ok) {
    failures.push(`main release provenance blocked: ${releaseProvenance.reason}`);
  }
  if (receipt.missingRequiredLocal.length > 0) {
    failures.push(`required migrations absent locally: ${receipt.missingRequiredLocal.join(', ')}`);
  }
  if (receipt.remoteOnly.length > 0) {
    failures.push(`remote migrations absent locally: ${receipt.remoteOnly.join(', ')}`);
  }
  if (phase === 'post-push' && receipt.localOnly.length > 0) {
    failures.push(`local migrations absent remotely after push: ${receipt.localOnly.join(', ')}`);
  }
  if (phase === 'post-push' && receipt.missingRequiredRemote.length > 0) {
    failures.push(`required migrations absent remotely: ${receipt.missingRequiredRemote.join(', ')}`);
  }

  if (failures.length > 0) {
    for (const failure of failures) console.error(failure);
    process.exitCode = 1;
  } else {
    console.log(`Migration ledger verification passed for ${phase}.`);
  }
}

const invokedPath = process.argv[1] ? pathToFileURL(resolve(process.argv[1])).href : null;
if (invokedPath === import.meta.url) {
  await main();
}
