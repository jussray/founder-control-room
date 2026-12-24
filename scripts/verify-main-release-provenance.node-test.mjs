import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import {
  classifyMainReleaseProvenance,
  classifyReviewedFirstParentSuccessors,
} from './verify-main-release-provenance.mjs';
import {
  classifyTrustedMainReleaseProvenanceRun,
  observeTrustedRunForSha,
  auditHistoricalRecoveryBatch,
  auditHistoricalRecoverySweep,
  observeMainReleaseProvenance,
  observeNonAuthorizingHistoricalDirectMainException,
  shouldEnforceMainReleaseProvenance,
  TERMINAL_RATIFIED_MAIN_TIP,
} from './verify-production-migration-ledger.mjs';

const SHA = 'a'.repeat(40);
const OTHER = 'b'.repeat(40);
const TERMINAL = 'c'.repeat(40);
const DIRECT = 'd'.repeat(40);
const HISTORICAL_DIRECT_SHA = 'fefc246f5c0fd17d57a8cecaa0ea6015ea0f0c8b';
const HISTORICAL_DIRECT_RATIFICATION = {
  kind: 'fcr/non-authorizing-historical-direct-main@v1',
  id: 'welcome-glass-historical-direct-main-fefc246f',
  anchorCommit: 'b7e8fb708d319256a8bec950801b92e3f739ca73',
  anchorTree: 'e8d1fcbc48b9666c99530e270d0499bc8ae7afcd',
  incidentTip: HISTORICAL_DIRECT_SHA,
  incidentTree: '74882c2aab0a54a64c77ea7e20dd3bf345d16ae6',
  directParentCommit: 'b7e8fb708d319256a8bec950801b92e3f739ca73',
  firstParentCommits: [HISTORICAL_DIRECT_SHA],
  verificationScope: 'exact-single-first-parent-tree-and-path-set',
  affectedFiles: [
    'public/assets/fcr-atmosphere.css',
    'public/assets/welcome-door.js',
    'public/welcome.html',
    'scripts/welcome-door-session-evidence.node-test.mjs',
    'tests/fcr-welcome-glass-contract.test.mjs',
  ],
  historicalCiReceiptAvailable: false,
  historicalCiClassification: 'historical_ci_missing',
  historicalProvenanceRelabeled: false,
  mergeAuthorityGranted: false,
  deployAuthorityGranted: false,
};

function pr(overrides = {}) {
  return {
    number: 42,
    merged_at: '2026-08-25T12:00:00Z',
    merge_commit_sha: SHA,
    base: { ref: 'main' },
    ...overrides,
  };
}

function ownerPush(overrides = {}) {
  return {
    eventName: 'push',
    ref: 'refs/heads/main',
    actor: 'jussray',
    repositoryOwner: 'jussray',
    ...overrides,
  };
}

function provenanceRun(overrides = {}) {
  return {
    id: 123456,
    path: '.github/workflows/main-release-provenance.yml',
    head_sha: SHA,
    head_branch: 'main',
    event: 'push',
    status: 'completed',
    conclusion: 'success',
    actor: { login: 'jussray' },
    ...overrides,
  };
}

function response(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    async json() {
      return body;
    },
  };
}

test('accepts exactly one merged PR bound to current main SHA', () => {
  assert.deepEqual(classifyMainReleaseProvenance({
    targetSha: SHA,
    currentMainSha: SHA,
    associatedPulls: [pr()],
  }), {
    ok: true,
    reason: 'reviewed_pr_merge_provenance',
    targetSha: SHA,
    pullRequestNumber: 42,
    mergedAt: '2026-08-25T12:00:00Z',
  });
});

test('accepts an exact current-main push performed by the repository owner', () => {
  assert.deepEqual(classifyMainReleaseProvenance({
    targetSha: SHA,
    currentMainSha: SHA,
    associatedPulls: [],
    directMainContext: ownerPush(),
  }), {
    ok: true,
    reason: 'founder_owner_direct_main_provenance',
    directMainActor: 'jussray',
    targetSha: SHA,
  });
});

test('rejects a direct main push from a non-owner actor', () => {
  assert.equal(classifyMainReleaseProvenance({
    targetSha: SHA,
    currentMainSha: SHA,
    associatedPulls: [],
    directMainContext: ownerPush({ actor: 'automation-bot' }),
  }).reason, 'direct_or_unproven_main_commit');
});

test('rejects owner identity outside an actual main push', () => {
  assert.equal(classifyMainReleaseProvenance({
    targetSha: SHA,
    currentMainSha: SHA,
    associatedPulls: [],
    directMainContext: ownerPush({ eventName: 'workflow_dispatch' }),
  }).reason, 'direct_or_unproven_main_commit');
  assert.equal(classifyMainReleaseProvenance({
    targetSha: SHA,
    currentMainSha: SHA,
    associatedPulls: [],
    directMainContext: ownerPush({ ref: 'refs/heads/feature' }),
  }).reason, 'direct_or_unproven_main_commit');
});

test('rejects a direct or otherwise unproven main commit without trusted push context', () => {
  assert.deepEqual(classifyMainReleaseProvenance({
    targetSha: SHA,
    currentMainSha: SHA,
    associatedPulls: [],
  }), {
    ok: false,
    reason: 'direct_or_unproven_main_commit',
    targetSha: SHA,
  });
});

test('rejects stale target even when founder direct-main context is valid', () => {
  assert.equal(classifyMainReleaseProvenance({
    targetSha: SHA,
    currentMainSha: OTHER,
    associatedPulls: [],
    directMainContext: ownerPush(),
  }).reason, 'stale_target');
});

test('rejects stale target even when a PR association exists', () => {
  assert.equal(classifyMainReleaseProvenance({
    targetSha: SHA,
    currentMainSha: OTHER,
    associatedPulls: [pr()],
  }).reason, 'stale_target');
});

test('rejects merged PR provenance for the wrong base branch', () => {
  assert.equal(classifyMainReleaseProvenance({
    targetSha: SHA,
    currentMainSha: SHA,
    associatedPulls: [pr({ base: { ref: 'develop' } })],
  }).reason, 'direct_or_unproven_main_commit');
});

test('rejects a PR whose provider merge SHA does not equal the release SHA', () => {
  assert.equal(classifyMainReleaseProvenance({
    targetSha: SHA,
    currentMainSha: SHA,
    associatedPulls: [pr({ merge_commit_sha: OTHER })],
  }).reason, 'direct_or_unproven_main_commit');
});

test('rejects ambiguous release provenance even with valid direct-main context', () => {
  const result = classifyMainReleaseProvenance({
    targetSha: SHA,
    currentMainSha: SHA,
    associatedPulls: [pr(), pr({ number: 43 })],
    directMainContext: ownerPush(),
  });
  assert.equal(result.reason, 'ambiguous_pr_provenance');
  assert.deepEqual(result.matchingPullRequestNumbers, [42, 43]);
});


test('accepts only the exact non-authorizing historical direct-main exception and still checks later PR successors', () => {
  const result = classifyReviewedFirstParentSuccessors({
    terminalRatifiedTip: TERMINAL,
    targetSha: SHA,
    successorCommits: [
      {
        sha: HISTORICAL_DIRECT_SHA,
        associatedPulls: [],
        trustedRun: { ok: false, reason: 'missing_trusted_direct_main_provenance_receipt', targetSha: HISTORICAL_DIRECT_SHA },
        historicalRatification: HISTORICAL_DIRECT_RATIFICATION,
      },
      { sha: SHA, associatedPulls: [pr({ number: 52 })] },
    ],
  });

  assert.equal(result.ok, true);
  assert.equal(result.reason, 'reviewed_first_parent_successor_chain');
  assert.deepEqual(result.successors.map(entry => entry.sha), [HISTORICAL_DIRECT_SHA, SHA]);
  assert.equal(result.successors[0].provenance, 'non_authorizing_historical_ratification');
  assert.equal(result.successors[0].historicalCiReceiptAvailable, false);
  assert.equal(result.successors[0].mergeAuthorityGranted, false);
  assert.equal(result.successors[0].deployAuthorityGranted, false);
});

test('rejects a historical direct-main exception if its tree, paths, or authority flags are changed', () => {
  const invalidReceipts = [
    { ...HISTORICAL_DIRECT_RATIFICATION, incidentTree: OTHER },
    { ...HISTORICAL_DIRECT_RATIFICATION, affectedFiles: HISTORICAL_DIRECT_RATIFICATION.affectedFiles.slice(1) },
    { ...HISTORICAL_DIRECT_RATIFICATION, mergeAuthorityGranted: true },
  ];
  for (const historicalRatification of invalidReceipts) {
    const result = classifyReviewedFirstParentSuccessors({
      terminalRatifiedTip: TERMINAL,
      targetSha: SHA,
      successorCommits: [
        { sha: HISTORICAL_DIRECT_SHA, associatedPulls: [], historicalRatification },
        { sha: SHA, associatedPulls: [pr({ number: 52 })] },
      ],
    });
    assert.equal(result.ok, false);
    assert.equal(result.reason, 'unreviewed_first_parent_successor');
    assert.equal(result.successorSha, HISTORICAL_DIRECT_SHA);
  }
});

test('accepts a fully reviewed first-parent successor chain after the terminal ratified tip', () => {
  const result = classifyReviewedFirstParentSuccessors({
    terminalRatifiedTip: TERMINAL,
    targetSha: SHA,
    successorCommits: [
      { sha: OTHER, associatedPulls: [pr({ number: 51, merge_commit_sha: OTHER })] },
      { sha: SHA, associatedPulls: [pr({ number: 52 })] },
    ],
  });

  assert.equal(result.ok, true);
  assert.equal(result.reason, 'reviewed_first_parent_successor_chain');
  assert.equal(result.successorCount, 2);
  assert.deepEqual(result.successors.map((entry) => entry.pullRequestNumber), [51, 52]);
});

test('rejects an unreviewed direct commit hidden before a later reviewed main merge', () => {
  const result = classifyMainReleaseProvenance({
    targetSha: SHA,
    currentMainSha: SHA,
    associatedPulls: [pr({ number: 52 })],
    terminalRatifiedTip: TERMINAL,
    successorCommits: [
      { sha: DIRECT, associatedPulls: [] },
      { sha: SHA, associatedPulls: [pr({ number: 52 })] },
    ],
  });

  assert.equal(result.ok, false);
  assert.equal(result.reason, 'unreviewed_first_parent_successor');
  assert.equal(result.successorSha, DIRECT);
});

test('rejects a successor whose merged PR names a different merge commit', () => {
  const result = classifyReviewedFirstParentSuccessors({
    terminalRatifiedTip: TERMINAL,
    targetSha: OTHER,
    successorCommits: [
      { sha: OTHER, associatedPulls: [pr({ number: 51, merge_commit_sha: SHA })] },
    ],
  });

  assert.equal(result.ok, false);
  assert.equal(result.reason, 'unreviewed_first_parent_successor');
  assert.equal(result.successorSha, OTHER);
});

test('rejects a successor observation that does not terminate at the release target', () => {
  const result = classifyReviewedFirstParentSuccessors({
    terminalRatifiedTip: TERMINAL,
    targetSha: SHA,
    successorCommits: [
      { sha: OTHER, associatedPulls: [pr({ number: 51, merge_commit_sha: OTHER })] },
    ],
  });

  assert.equal(result.ok, false);
  assert.equal(result.reason, 'successor_chain_not_bound_to_target');
  assert.equal(result.observedTip, OTHER);
});

test('requires successor PR evidence whenever a terminal ratified tip is supplied', () => {
  const result = classifyMainReleaseProvenance({
    targetSha: SHA,
    currentMainSha: SHA,
    associatedPulls: [pr()],
    terminalRatifiedTip: TERMINAL,
    successorCommits: null,
  });

  assert.equal(result.ok, false);
  assert.equal(result.reason, 'successor_pr_provenance_unavailable');
});

test('accepts durable exact-head provenance run only when GitHub actor is repository owner', () => {
  assert.deepEqual(classifyTrustedMainReleaseProvenanceRun({
    repository: 'jussray/founder-control-room',
    targetSha: SHA,
    workflowRuns: [provenanceRun()],
  }), {
    ok: true,
    reason: 'verified_main_release_provenance_workflow',
    targetSha: SHA,
    workflowRunId: 123456,
    workflowActor: 'jussray',
    workflowPath: '.github/workflows/main-release-provenance.yml',
  });
});

test('rejects provenance workflow run from non-owner actor', () => {
  assert.equal(classifyTrustedMainReleaseProvenanceRun({
    repository: 'jussray/founder-control-room',
    targetSha: SHA,
    workflowRuns: [provenanceRun({ actor: { login: 'automation-bot' } })],
  }).reason, 'missing_trusted_direct_main_provenance_receipt');
});

test('rejects wrong SHA branch event status conclusion and workflow path receipts', () => {
  const invalidRuns = [
    provenanceRun({ head_sha: OTHER }),
    provenanceRun({ head_branch: 'feature' }),
    provenanceRun({ event: 'workflow_dispatch' }),
    provenanceRun({ status: 'in_progress' }),
    provenanceRun({ conclusion: 'failure' }),
    provenanceRun({ path: '.github/workflows/ci.yml' }),
  ];
  assert.equal(classifyTrustedMainReleaseProvenanceRun({
    repository: 'jussray/founder-control-room',
    targetSha: SHA,
    workflowRuns: invalidRuns,
  }).reason, 'missing_trusted_direct_main_provenance_receipt');
});

test('enforces provenance only in the canonical manual Deploy preflight', () => {
  assert.equal(shouldEnforceMainReleaseProvenance({
    phase: 'preflight',
    githubActions: 'true',
    githubWorkflow: 'Deploy',
    githubEventName: 'workflow_dispatch',
  }), true);
  assert.equal(shouldEnforceMainReleaseProvenance({
    phase: 'post-push',
    githubActions: 'true',
    githubWorkflow: 'Deploy',
    githubEventName: 'workflow_dispatch',
  }), false);
  assert.equal(shouldEnforceMainReleaseProvenance({
    phase: 'preflight',
    githubActions: 'true',
    githubWorkflow: 'CI',
    githubEventName: 'push',
  }), false);
});

test('observes durable owner-direct provenance without widening Deploy actions permission', async () => {
  let actionsAuthorization = 'not-observed';
  const fetchImpl = async (url, options = {}) => {
    const href = String(url);
    if (href.endsWith('/branches/main')) return response({ commit: { sha: SHA } });
    if (href.endsWith(`/commits/${SHA}/pulls`)) return response([]);
    if (href.includes('/actions/runs?')) {
      actionsAuthorization = options.headers?.Authorization ?? null;
      return response({ workflow_runs: [provenanceRun({ run_attempt: 1 })] });
    }
    if (href.endsWith('/commits/' + SHA)) return response({ sha: SHA, parents: [{ sha: TERMINAL }] });
    if (href.includes('/actions/runs/123456/attempts/1/jobs')) return response({ total_count: 1, jobs: [{
      name: 'Main release provenance', head_sha: SHA, run_id: 123456, run_attempt: 1, status: 'completed', conclusion: 'success',
      steps: [{ name: 'Verify release provenance against live GitHub state', status: 'completed', conclusion: 'success' }],
    }] });
    return response({}, 404);
  };

  const result = await observeMainReleaseProvenance({
    repository: 'jussray/founder-control-room',
    targetSha: SHA,
    terminalRatifiedTip: TERMINAL,
    fetchImpl,
    token: 'scoped-deploy-token',
  });
  assert.equal(result.ok, true);
  assert.equal(result.reason, 'verified_main_release_provenance_workflow');
  assert.equal(result.workflowRunId, 123456);
  assert.equal(result.reviewedProvenanceReason, 'direct_or_unproven_main_commit');
  assert.equal(actionsAuthorization, null);
});

test('observes provider state and rejects missing trusted direct-main receipt', async () => {
  const fetchImpl = async (url) => {
    const href = String(url);
    if (href.endsWith('/branches/main')) return response({ commit: { sha: SHA } });
    if (href.endsWith(`/commits/${SHA}/pulls`)) return response([]);
    if (href.includes('/actions/runs?')) return response({ workflow_runs: [] });
    return response({}, 404);
  };

  const result = await observeMainReleaseProvenance({
    repository: 'jussray/founder-control-room',
    targetSha: SHA,
    fetchImpl,
    token: '',
  });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'missing_trusted_direct_main_provenance_receipt');
});

test('provider observation failure blocks instead of manufacturing green', async () => {
  const result = await observeMainReleaseProvenance({
    repository: 'jussray/founder-control-room',
    targetSha: SHA,
    fetchImpl: async () => response({ message: 'unavailable' }, 503),
    token: '',
  });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'provider_unavailable');
});

test('deploy observer rejects a direct first-parent successor before a reviewed release tip', async () => {
  const fetchImpl = async (url) => {
    const value = String(url);
    if (value.endsWith('/branches/main')) return response({ commit: { sha: SHA } });
    if (value.endsWith(`/commits/${SHA}/pulls`)) return response([pr({ number: 52 })]);
    if (value.endsWith(`/commits/${SHA}`)) {
      return response({ sha: SHA, parents: [{ sha: DIRECT }] });
    }
    if (value.endsWith(`/commits/${DIRECT}/pulls`)) return response([]);
    if (value.endsWith(`/commits/${DIRECT}`)) {
      return response({ sha: DIRECT, parents: [{ sha: TERMINAL_RATIFIED_MAIN_TIP }] });
    }
    return response({}, 404);
  };

  const result = await observeMainReleaseProvenance({
    repository: 'jussray/founder-control-room',
    targetSha: SHA,
    terminalRatifiedTip: TERMINAL_RATIFIED_MAIN_TIP,
    fetchImpl,
    token: '',
  });

  assert.equal(result.ok, false);
  assert.equal(result.reason, 'unreviewed_first_parent_successor');
  assert.equal(result.successorSha, DIRECT);
});

test('deploy observer walks a first-parent successor chain longer than 256 commits', async () => {
  const chain = Array.from({ length: 301 }, (_, index) => index.toString(16).padStart(40, '0'));
  const terminal = chain[0];
  const target = chain[300];
  const fetchImpl = async (url) => {
    const value = String(url);
    if (value.endsWith('/branches/main')) return response({ commit: { sha: target } });
    const match = value.match(/\/commits\/([0-9a-f]{40})(\/pulls)?$/);
    if (!match) return response({}, 404);
    const sha = match[1];
    const index = chain.indexOf(sha);
    if (index < 0) return response({}, 404);
    if (match[2]) return response([pr({ number: index, merge_commit_sha: sha })]);
    return response({ sha, parents: index > 0 ? [{ sha: chain[index - 1] }] : [] });
  };

  const result = await observeMainReleaseProvenance({
    repository: 'jussray/founder-control-room',
    targetSha: target,
    terminalRatifiedTip: terminal,
    fetchImpl,
    token: '',
  });

  assert.equal(result.ok, true);
  assert.equal(result.reason, 'reviewed_pr_merge_provenance');
  assert.equal(result.successorChain.reason, 'reviewed_first_parent_successor_chain');
  assert.equal(result.successorChain.successorCount, 300);
});

test('deploy observer re-reads mutable main after the successor walk', async () => {
  let mainReads = 0;
  const fetchImpl = async (url) => {
    const value = String(url);
    if (value.endsWith('/branches/main')) {
      mainReads += 1;
      return response({ commit: { sha: mainReads === 1 ? SHA : OTHER } });
    }
    if (value.endsWith(`/commits/${SHA}/pulls`)) return response([pr()]);
    if (value.endsWith(`/commits/${SHA}`)) {
      return response({ sha: SHA, parents: [{ sha: TERMINAL_RATIFIED_MAIN_TIP }] });
    }
    return response({}, 404);
  };

  const result = await observeMainReleaseProvenance({
    repository: 'jussray/founder-control-room',
    targetSha: SHA,
    terminalRatifiedTip: TERMINAL_RATIFIED_MAIN_TIP,
    fetchImpl,
    token: '',
  });

  assert.equal(mainReads, 2);
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'stale_target');
  assert.equal(result.currentMainSha, OTHER);
});

test('deploy ratification boundary stays bound to the extended ratification verifier', () => {
  const extension = readFileSync(new URL('./verify-main-release-ratification-extension.mjs', import.meta.url), 'utf8');
  assert.match(
    extension,
    new RegExp(`const BASELINE_INCIDENT_TIP = '${TERMINAL_RATIFIED_MAIN_TIP}'`),
  );
});



test('builds the historical exception receipt from exact live GitHub commit and compare evidence', async () => {
  const fetchImpl = async (url) => {
    const value = String(url);
    if (value.endsWith(`/commits/${HISTORICAL_DIRECT_SHA}`)) {
      return response({
        sha: HISTORICAL_DIRECT_SHA,
        commit: { tree: { sha: HISTORICAL_DIRECT_RATIFICATION.incidentTree } },
        parents: [{ sha: HISTORICAL_DIRECT_RATIFICATION.anchorCommit }],
        files: HISTORICAL_DIRECT_RATIFICATION.affectedFiles.map(filename => ({ filename })),
      });
    }
    if (value.includes(`/compare/${TERMINAL_RATIFIED_MAIN_TIP}...${HISTORICAL_DIRECT_RATIFICATION.anchorCommit}`)) {
      return response({ status: 'ahead', ahead_by: 15, merge_base_commit: { sha: TERMINAL_RATIFIED_MAIN_TIP } });
    }
    if (value.includes(`/compare/${HISTORICAL_DIRECT_RATIFICATION.anchorCommit}...${HISTORICAL_DIRECT_SHA}`)) {
      return response({
        status: 'ahead',
        ahead_by: 1,
        total_commits: 1,
        merge_base_commit: { sha: HISTORICAL_DIRECT_RATIFICATION.anchorCommit },
        files: HISTORICAL_DIRECT_RATIFICATION.affectedFiles.map(filename => ({ filename })),
      });
    }
    if (value.includes(`/compare/${HISTORICAL_DIRECT_SHA}...${SHA}`)) {
      return response({ status: 'ahead', ahead_by: 7, merge_base_commit: { sha: HISTORICAL_DIRECT_SHA } });
    }
    return response({}, 404);
  };

  const receipt = await observeNonAuthorizingHistoricalDirectMainException({
    repository: 'jussray/founder-control-room',
    targetSha: SHA,
    fetchImpl,
    token: '',
  });

  assert.equal(receipt.incidentTip, HISTORICAL_DIRECT_SHA);
  assert.equal(receipt.historicalCiReceiptAvailable, false);
  assert.equal(receipt.historicalProvenanceRelabeled, false);
  assert.equal(receipt.mergeAuthorityGranted, false);
  assert.equal(receipt.deployAuthorityGranted, false);
});

test('deploy observer consumes the same exact non-authorizing historical receipt without skipping later PR checks', async () => {
  const fetchImpl = async (url) => {
    const value = String(url);
    if (value.endsWith('/branches/main')) return response({ commit: { sha: SHA } });
    if (value.endsWith(`/commits/${SHA}/pulls`)) return response([pr({ number: 52 })]);
    if (value.endsWith(`/commits/${HISTORICAL_DIRECT_SHA}/pulls`)) return response([]);
    if (value.endsWith(`/commits/${SHA}`)) return response({ sha: SHA, parents: [{ sha: HISTORICAL_DIRECT_SHA }] });
    if (value.endsWith(`/commits/${HISTORICAL_DIRECT_SHA}`)) return response({ sha: HISTORICAL_DIRECT_SHA, parents: [{ sha: TERMINAL }] });
    if (value.includes('/actions/runs?')) return response({ workflow_runs: [] });
    return response({}, 404);
  };

  const result = await observeMainReleaseProvenance({
    repository: 'jussray/founder-control-room',
    targetSha: SHA,
    terminalRatifiedTip: TERMINAL,
    historicalRatificationReceipt: { ratifiedDirectMainSuccessors: [HISTORICAL_DIRECT_RATIFICATION] },
    fetchImpl,
    token: '',
  });

  assert.equal(result.ok, true);
  assert.equal(result.successorChain.reason, 'reviewed_first_parent_successor_chain');
  assert.deepEqual(result.successorChain.successors.map(entry => entry.sha), [HISTORICAL_DIRECT_SHA, SHA]);
  assert.equal(result.successorChain.successors[0].provenance, 'non_authorizing_historical_ratification');
});

test('preflight verifier is load-bearing before the first production mutation', () => {
  const deploy = readFileSync(new URL('../.github/workflows/deploy.yml', import.meta.url), 'utf8');
  const preflight = deploy.indexOf('MIGRATION_LEDGER_PHASE: preflight');
  const verifier = deploy.indexOf('node scripts/verify-production-migration-ledger.mjs', preflight);
  const mutationStep = deploy.indexOf('- name: Push migrations', verifier);
  const mutationYes = deploy.indexOf('--yes', mutationStep);
  const worker = deploy.indexOf('worker-deploy:');
  const workerDependency = deploy.indexOf('needs: supabase-migrate', worker);
  const pages = deploy.indexOf('pages-release:');
  const pagesDependency = deploy.indexOf('needs: worker-deploy', pages);

  assert.ok(preflight >= 0, 'preflight phase must exist');
  assert.ok(verifier > preflight, 'preflight verifier must execute in the preflight step');
  assert.ok(mutationStep > verifier, 'Supabase mutation step must remain downstream of provenance enforcement');
  assert.ok(mutationYes > mutationStep, 'Supabase mutation step must remain an acknowledged --yes mutation');
  assert.ok(workerDependency > worker, 'Worker deploy must remain dependent on the Supabase job');
  assert.ok(pagesDependency > pages, 'Pages release must remain dependent on Worker deploy');
  assert.doesNotMatch(deploy, /^\s+actions:\s+(?:read|write)\s*$/m);
});

test('main provenance workflow cancels stale push runs without weakening provenance semantics', () => {
  const workflow = readFileSync(new URL('../.github/workflows/main-release-provenance.yml', import.meta.url), 'utf8');

  assert.match(
    workflow,
    /concurrency:\n\s+group: main-release-provenance-\$\{\{ github\.event_name \}\}-\$\{\{ github\.ref \}\}\n\s+cancel-in-progress: true/,
  );

  const supersession = workflow.indexOf('- name: Classify superseded push run');
  const pushOnly = workflow.indexOf('"${GITHUB_EVENT_NAME}" == "push"', supersession);
  const staleOnly = workflow.indexOf('"${TARGET_SHA}" != "${CURRENT_MAIN_SHA}"', supersession);
  const receipt = workflow.indexOf("reason: 'superseded_push'", supersession);
  const unenforced = workflow.indexOf('enforced: false', supersession);
  const verifier = workflow.indexOf('- name: Verify release provenance against live GitHub state', supersession);
  const verifierGuard = workflow.indexOf("if: ${{ steps.supersession.outputs.superseded != 'true' }}", verifier);

  assert.ok(supersession >= 0, 'workflow must classify superseded push runs');
  assert.ok(pushOnly > supersession, 'supersession must be limited to push events');
  assert.ok(staleOnly > pushOnly, 'supersession must require target/main mismatch');
  assert.ok(receipt > staleOnly, 'superseded runs must emit an explicit receipt');
  assert.ok(unenforced > receipt, 'superseded receipt must not claim provenance enforcement');
  assert.ok(verifier > unenforced, 'current candidates must still reach the provenance verifier');
  assert.ok(verifierGuard > verifier, 'the verifier may be skipped only for an explicitly superseded push');
});


test('main provenance workflow observes every first-parent successor after historical ratification', () => {
  const workflow = readFileSync(new URL('../.github/workflows/main-release-provenance.yml', import.meta.url), 'utf8');

  assert.match(workflow, /fetch-depth: 0/);
  assert.match(workflow, /verify-main-release-ratification-extension\.mjs > historical-ratification\.json/);
  assert.match(workflow, /git rev-list --reverse --first-parent "\$\{terminal_tip\}\.\.\$\{TARGET_SHA\}"/);
  assert.match(workflow, /SUCCESSOR_COMMITS_PATH: successor-commits\.json/);
  assert.match(workflow, /TERMINAL_RATIFIED_TIP/);
});

test('main provenance workflow re-reads mutable main at the final decision boundary', () => {
  const workflow = readFileSync(new URL('../.github/workflows/main-release-provenance.yml', import.meta.url), 'utf8');
  const verifier = workflow.indexOf('- name: Verify release provenance against live GitHub state');
  const liveRead = workflow.indexOf('CURRENT_MAIN_SHA="$(fcr_provenance_get main-ref "repos/${GITHUB_REPOSITORY}/branches/main" --jq', verifier);
  const exported = workflow.indexOf('export CURRENT_MAIN_SHA', liveRead);
  const classifier = workflow.indexOf('node scripts/verify-main-release-provenance.mjs', verifier);

  assert.ok(verifier >= 0, 'live provenance verifier step must exist');
  assert.ok(liveRead > verifier, 'verifier must re-read current main after successor observation');
  assert.ok(exported > liveRead && classifier > exported, 'classifier must consume the final current-main read');
});

test('main provenance workflow binds founder direct-main authority to trusted GitHub context', () => {
  const workflow = readFileSync(new URL('../.github/workflows/main-release-provenance.yml', import.meta.url), 'utf8');
  assert.match(workflow, /MAIN_RELEASE_EVENT_NAME: \$\{\{ github\.event_name \}\}/);
  assert.match(workflow, /MAIN_RELEASE_REF: \$\{\{ github\.ref \}\}/);
  assert.match(workflow, /MAIN_RELEASE_ACTOR: \$\{\{ github\.actor \}\}/);
  assert.match(workflow, /MAIN_RELEASE_REPOSITORY_OWNER: \$\{\{ github\.repository_owner \}\}/);
});

test('historical main release audit uses full commit history and cannot replace current release gates', () => {
  const workflow = readFileSync('.github/workflows/main-release-provenance.yml', 'utf8');
  assert.match(workflow, /fetch-depth: 0/);
  assert.match(workflow, /node scripts\/verify-main-release-historical-ratification\.mjs/);
  assert.match(workflow, /node scripts\/verify-main-release-ratification-extension\.mjs/);
  assert.match(workflow, /node --test scripts\/verify-main-release-provenance\.node-test\.mjs/);
});


test('a direct-main tip does not excuse an unreviewed first-parent predecessor', async () => {
  const fetchImpl = async (url) => {
    const value = String(url);
    if (value.endsWith('/branches/main')) return response({ commit: { sha: SHA } });
    if (value.endsWith('/commits/' + SHA + '/pulls') || value.endsWith('/commits/' + DIRECT + '/pulls')) return response([]);
    if (value.endsWith('/commits/' + SHA)) return response({ sha: SHA, parents: [{ sha: DIRECT }] });
    if (value.endsWith('/commits/' + DIRECT)) return response({ sha: DIRECT, parents: [{ sha: TERMINAL }] });
    if (value.includes('/actions/runs?')) return response({ workflow_runs: value.includes('head_sha=' + SHA) ? [provenanceRun({ run_attempt: 1 })] : [] });
    if (value.includes('/actions/runs/123456/attempts/1/jobs')) return response({ total_count: 1, jobs: [{
      name: 'Main release provenance', head_sha: SHA, run_id: 123456, run_attempt: 1, status: 'completed', conclusion: 'success',
      steps: [{ name: 'Verify release provenance against live GitHub state', status: 'completed', conclusion: 'success' }],
    }] });
    return response({}, 404);
  };
  const result = await observeMainReleaseProvenance({ repository: 'jussray/founder-control-room', targetSha: SHA, terminalRatifiedTip: TERMINAL, fetchImpl, token: '' });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'unreviewed_first_parent_successor');
  assert.equal(result.successorSha, DIRECT);
});

test('a successful workflow with skipped release verification is not direct-main proof', async () => {
  const fetchImpl = async (url) => {
    const value = String(url);
    if (value.endsWith('/branches/main')) return response({ commit: { sha: SHA } });
    if (value.endsWith('/commits/' + SHA + '/pulls')) return response([]);
    if (value.endsWith('/commits/' + SHA)) return response({ sha: SHA, parents: [{ sha: TERMINAL }] });
    if (value.includes('/actions/runs?')) return response({ workflow_runs: [provenanceRun({ run_attempt: 1 })] });
    if (value.includes('/actions/runs/123456/attempts/1/jobs')) return response({ total_count: 1, jobs: [{
      name: 'Main release provenance', head_sha: SHA, run_id: 123456, run_attempt: 1, status: 'completed', conclusion: 'success',
      steps: [{ name: 'Verify release provenance against live GitHub state', status: 'completed', conclusion: 'skipped' }],
    }] });
    return response({}, 404);
  };
  const result = await observeMainReleaseProvenance({ repository: 'jussray/founder-control-room', targetSha: SHA, terminalRatifiedTip: TERMINAL, fetchImpl, token: '' });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'trusted_verifier_step_unobserved');
});

test('provenance retains a failed observation receipt and reuses the target lookup', () => {
  const workflow = readFileSync(new URL('../.github/workflows/main-release-provenance.yml', import.meta.url), 'utf8');
  const preserve = workflow.indexOf('- name: Preserve failed provenance observation receipt');
  const upload = workflow.indexOf('- name: Upload provenance receipt');
  assert.ok(preserve >= 0 && upload > preserve);
  const fallback = workflow.slice(preserve, upload);
  assert.ok(fallback.includes('if: ${{ failure() }}'));
  assert.ok(fallback.includes('if [[ ! -f artifacts/main-release-provenance.json ]]'));
  assert.ok(fallback.includes('ok: false'));
  assert.ok(fallback.includes("'provider_unavailable'"));
  assert.ok(fallback.includes('targetSha: process.env.TARGET_SHA'));
  assert.ok(workflow.includes('if [[ "$sha" == "$TARGET_SHA" ]]; then'));
  assert.ok(workflow.includes('cp associated-pulls.json successor-pulls.json'));
});

test('large provenance payloads are read from files, not shell environment arguments', () => {
  const directory = mkdtempSync(join(tmpdir(), 'fcr-provenance-input-'));
  try {
    const associatedPullsPath = join(directory, 'associated-pulls.json');
    const successorCommitsPath = join(directory, 'successor-commits.json');
    const associatedPulls = Array.from({ length: 2500 }, (_, index) => ({
      number: index + 1,
      merged_at: '2026-01-01T00:00:00Z',
      base: { ref: 'main' },
      merge_commit_sha: index === 2499 ? SHA : OTHER,
      description: 'bounded file-backed fixture '.repeat(8),
    }));
    writeFileSync(associatedPullsPath, JSON.stringify(associatedPulls));
    writeFileSync(successorCommitsPath, '[]\n');

    const verifierPath = fileURLToPath(new URL('./verify-main-release-provenance.mjs', import.meta.url));
    const result = spawnSync(process.execPath, [verifierPath], {
      cwd: directory,
      encoding: 'utf8',
      env: {
        ...process.env,
        TARGET_SHA: SHA,
        CURRENT_MAIN_SHA: SHA,
        TERMINAL_RATIFIED_TIP: SHA,
        ASSOCIATED_PULLS_PATH: associatedPullsPath,
        SUCCESSOR_COMMITS_PATH: successorCommitsPath,
        MAIN_RELEASE_EVENT_NAME: 'pull_request',
        MAIN_RELEASE_REF: 'refs/pull/775/merge',
        MAIN_RELEASE_ACTOR: 'contributor',
        MAIN_RELEASE_REPOSITORY_OWNER: 'jussray',
      },
    });

    assert.equal(result.status, 0, result.stderr || result.stdout);
    const receipt = JSON.parse(readFileSync(join(directory, 'artifacts/main-release-provenance.json'), 'utf8'));
    assert.equal(receipt.ok, true);
    assert.equal(receipt.reason, 'reviewed_pr_merge_provenance');
    assert.equal(receipt.successorChain.reason, 'ratified_tip_is_current_main');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('provenance workflow passes JSON file paths and never exports whole JSON payloads', () => {
  const workflow = readFileSync(new URL('../.github/workflows/main-release-provenance.yml', import.meta.url), 'utf8');
  const verifier = readFileSync(new URL('./verify-main-release-provenance.mjs', import.meta.url), 'utf8');

  assert.match(workflow, /ASSOCIATED_PULLS_PATH: associated-pulls\.json/);
  assert.match(workflow, /SUCCESSOR_COMMITS_PATH: successor-commits\.json/);
  assert.doesNotMatch(workflow, /export ASSOCIATED_PULLS_JSON=/);
  assert.doesNotMatch(workflow, /export SUCCESSOR_COMMITS_JSON=/);
  assert.match(verifier, /readFileSync\(filePath, 'utf8'\)/);
});

test('visual-wonder historical recovery is exact, append-only, and non-authorizing', () => {
  const extension = readFileSync(new URL('./verify-main-release-ratification-extension.mjs', import.meta.url), 'utf8');
  assert.equal(TERMINAL_RATIFIED_MAIN_TIP, '772e674f41371bc803fc17c42a2cbe6e25128fb3');
  assert.match(extension, /const INCIDENT_TIP = 'f12ac6025f534c65cabaf612d4ceaa284d796b0d'/);
  assert.match(extension, /equalList\(baselineCommits, baseline\.firstParentCommits/);
  assert.match(extension, /equalList\(baselineFiles, baseline\.affectedFiles/);
  assert.match(extension, /const VISUAL_WONDER_INCIDENT_TIP = '9324ec906dd3294740983555c2a6071572e40cb1'/);
  assert.match(extension, /const BRIEF_IDENTITY_INCIDENT_TREE = '960fb385619c89acc1879547a76c6b70c1b8a877'/);
  assert.match(extension, /equalList\(briefIdentityCommits, \[INCIDENT_TIP\]/);
  assert.match(extension, /equalList\(briefIdentityFiles, BRIEF_IDENTITY_AFFECTED_FILES/);
  assert.match(extension, /const PRIOR_INCIDENT_TIP = '0f8e2efec63eee9f31db6e64c1d9ca1ff6b3c2f8'/);
  assert.match(extension, /const VISUAL_WONDER_INCIDENT_TREE = '2019d58fab5d7f1ed27aef43ee2aa0d4066b3385'/);
  assert.match(extension, /equalList\(visualWonderCommits, \[VISUAL_WONDER_INCIDENT_TIP\]/);
  assert.match(extension, /equalList\(visualWonderFiles, VISUAL_WONDER_AFFECTED_FILES/);
  assert.match(extension, /historicalProvenanceRelabeled: false/);
  assert.match(extension, /mergeAuthorityGranted: false/);
  assert.match(extension, /deployAuthorityGranted: false/);
});

test('one provenance receipt reports every unresolved successor without granting release authority', () => {
  const another = 'e'.repeat(40);
  const missing = 'f'.repeat(40);
  const ambiguous = '1'.repeat(40);
  const trusted = '2'.repeat(40);
  const result = classifyReviewedFirstParentSuccessors({
    terminalRatifiedTip: TERMINAL,
    targetSha: SHA,
    successorCommits: [
      { sha: DIRECT, associatedPulls: [] },
      { sha: another, associatedPulls: [] },
      { sha: missing, associatedPulls: null },
      { sha: ambiguous, associatedPulls: [pr({ merge_commit_sha: ambiguous }), pr({ number: 43, merge_commit_sha: ambiguous })] },
      { sha: trusted, associatedPulls: [], trustedRun: { ok: true, verifierStepObserved: true, targetSha: trusted, workflowRunId: 123 } },
      { sha: SHA, associatedPulls: [pr()] },
    ],
  });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'unreviewed_first_parent_successor');
  assert.equal(result.successorSha, DIRECT);
  assert.equal(result.blockerCount, 4);
  assert.deepEqual(result.blockers.map(b => [b.successorSha, b.reason]), [
    [DIRECT, 'unreviewed_first_parent_successor'],
    [another, 'unreviewed_first_parent_successor'],
    [missing, 'successor_pr_provenance_unavailable'],
    [ambiguous, 'ambiguous_successor_pr_provenance'],
  ]);
  assert.deepEqual(result.blockers[3].matchingPullRequestNumbers, [42, 43]);
});

test('unbound or malformed successor history cannot become a successful inventory', () => {
  const result = classifyReviewedFirstParentSuccessors({
    terminalRatifiedTip: TERMINAL, targetSha: SHA,
    successorCommits: [{ sha: DIRECT, associatedPulls: [] }, { sha: DIRECT, associatedPulls: [] }],
  });
  assert.equal(result.ok, false);
  assert.equal(result.reason, 'invalid_successor_chain');
});

test('trusted-run evidence can use an explicitly scoped read token without widening Deploy permissions', async () => {
  const headers = [];
  const result = await observeTrustedRunForSha({
    repository: 'jussray/founder-control-room', targetSha: SHA,
    evidenceReadToken: 'synthetic-actions-read-token',
    fetchImpl: async (url, options) => {
      headers.push(options.headers.Authorization);
      if (String(url).includes('/actions/runs?')) return response({
        workflow_runs: [provenanceRun({ run_attempt: 1 })],
      });
      return response({ total_count: 1, jobs: [{
        name: 'Main release provenance', head_sha: SHA, run_id: 123456,
        run_attempt: 1, status: 'completed', conclusion: 'success',
        steps: [{ name: 'Verify release provenance against live GitHub state', status: 'completed', conclusion: 'success' }],
      }] });
    },
  });
  assert.equal(result.ok, true);
  assert.deepEqual(headers, ['Bearer synthetic-actions-read-token', 'Bearer synthetic-actions-read-token']);
  const unavailable = await observeTrustedRunForSha({
    repository: 'jussray/founder-control-room', targetSha: SHA,
    evidenceReadToken: 'synthetic-actions-read-token',
    fetchImpl: async () => response({}, 429),
  });
  assert.equal(unavailable.ok, false);
  assert.equal(unavailable.reason, 'trusted_run_unobserved');
});

test('aggregate provenance failure retains exact trusted-run observation reason', () => {
  const result = classifyReviewedFirstParentSuccessors({
    terminalRatifiedTip: TERMINAL, targetSha: SHA,
    successorCommits: [
      { sha: DIRECT, associatedPulls: [], trustedRun: { ok: false, targetSha: DIRECT, reason: 'trusted_run_unobserved' } },
      { sha: SHA, associatedPulls: [pr()] },
    ],
  });
  assert.equal(result.ok, false);
  assert.equal(result.blockers[0].trustedRunReason, 'trusted_run_unobserved');
});

test('bounded historical recovery separates failed CI from missing evidence without authorizing release', async () => {
  const blockers = [DIRECT, OTHER, SHA].map(successorSha => ({ successorSha, reason: 'unreviewed_first_parent_successor' }));
  const receipt = { ok: false, targetSha: SHA, terminalRatifiedTip: TERMINAL, blockerCount: 3, blockers };
  const reads = [];
  const identity = sha => ({ sha, tree: TERMINAL, parents: [OTHER], paths: ['src/example.ts'] });
  const fetchImpl = async (url, options) => {
    const sha = new URL(url).searchParams.get('head_sha');
    reads.push(sha);
    assert.equal(options.headers.Authorization, 'Bearer synthetic-actions-read-token');
    const runs = sha === DIRECT ? [
      provenanceRun({ id: 7, head_sha: sha, path: '.github/workflows/ci.yml', conclusion: 'failure', run_attempt: 1 }),
      provenanceRun({ id: 8, head_sha: sha, conclusion: 'failure', run_attempt: 1 }),
    ] : [];
    return response({ total_count: runs.length, workflow_runs: runs });
  };
  const result = await auditHistoricalRecoveryBatch({
    repository: 'jussray/founder-control-room', receipt, expectedTargetSha: SHA,
    offset: 0, limit: 2, evidenceReadToken: 'synthetic-actions-read-token', fetchImpl, readIdentity: identity,
  });
  assert.equal(result.totalBlockers, 3);
  assert.equal(result.nextOffset, 2);
  assert.deepEqual(reads, [DIRECT, OTHER]);
  assert.deepEqual(result.records.map(r => r.classification), ['historical_ci_failed', 'historical_ci_missing']);
  assert.equal(result.records[0].identity.tree, TERMINAL);
  assert.equal(result.records[0].ciRuns[0].id, 7);
  assert.equal(result.mergeAuthorityGranted, false);
  assert.equal(result.deployAuthorityGranted, false);
  assert.equal(result.historicalProvenanceRelabeled, false);
});

test('historical recovery rejects moved receipts, duplicate identities, and oversized requests', async () => {
  const receipt = { ok: false, targetSha: SHA, terminalRatifiedTip: TERMINAL, blockerCount: 1,
    blockers: [{ successorSha: DIRECT, reason: 'unreviewed_first_parent_successor' }] };
  const args = { repository: 'jussray/founder-control-room', receipt, expectedTargetSha: SHA,
    evidenceReadToken: 'synthetic-token', fetchImpl: async () => { throw new Error('must not fetch'); } };
  await assert.rejects(auditHistoricalRecoveryBatch({ ...args, expectedTargetSha: OTHER }), /receipt/);
  await assert.rejects(auditHistoricalRecoveryBatch({ ...args, limit: 101 }), /batch/);
  await assert.rejects(auditHistoricalRecoveryBatch({ ...args, receipt: { ...receipt, blockerCount: 2, blockers: [receipt.blockers[0], receipt.blockers[0]] } }), /receipt/);
});

test('obsolete main push avoids historical scan while current and manual runs remain enforced', () => {
  const workflow = readFileSync(new URL('../.github/workflows/main-release-provenance.yml', import.meta.url), 'utf8');
  const provider = workflow.indexOf('- name: Read current main and reviewed first-parent successor chain');
  const start = workflow.indexOf('          source scripts/main-release-provenance-provider-read.sh', provider);
  const end = workflow.indexOf('          fcr_provenance_get target-pulls ', start);
  assert.ok(start >= 0 && end > start, 'provider preflight must be isolated before the historical scan');
  const preflight = workflow.slice(start, end);
  const dir = mkdtempSync(join(tmpdir(), 'provenance-preflight-'));
  try {
    for (const [event, observed, ref, shouldScan, status] of [
      ['push', OTHER, 'refs/heads/main', false, 0],
      ['push', SHA, 'refs/heads/main', true, 0],
      ['workflow_dispatch', OTHER, 'refs/heads/main', true, 0],
      ['push', OTHER, 'refs/heads/other', true, 0],
      ['push', 'invalid', 'refs/heads/main', false, 1],
    ]) {
      const output = join(dir, 'output');
      writeFileSync(output, '');
      const result = spawnSync('bash', ['-c',
        'set -euo pipefail\nfunction gh() { printf "%s\\n" "$OBSERVED_MAIN"; }\n' +
        preflight + '\nprintf "scan-started\\n"\n'], {
        cwd: new URL('../', import.meta.url),
        encoding: 'utf8',
        env: { ...process.env, GITHUB_EVENT_NAME: event, GITHUB_REF: ref,
          GITHUB_REPOSITORY: 'jussray/founder-control-room', TARGET_SHA: SHA,
          OBSERVED_MAIN: observed, GITHUB_OUTPUT: output },
      });
      assert.equal(result.status, status, result.stderr);
      assert.equal(result.stdout.includes('scan-started'), shouldScan);
      assert.equal(readFileSync(output, 'utf8'), !shouldScan && status === 0
        ? 'current_main_sha=' + observed + '\n' : '');
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('historical recovery bounds parallel reads and preserves ordered failure receipts', async () => {
  const shas = Array.from({ length: 12 }, (_, i) => (i + 1).toString(16).padStart(40, '0'));
  const receipt = { ok: false, targetSha: SHA, terminalRatifiedTip: TERMINAL,
    blockerCount: shas.length, blockers: shas.map(successorSha => ({
      successorSha, reason: 'unreviewed_first_parent_successor',
    })) };
  let active = 0;
  let peak = 0;
  const reads = [];
  const result = await auditHistoricalRecoveryBatch({
    repository: 'jussray/founder-control-room', receipt, expectedTargetSha: SHA,
    offset: 1, limit: 10, evidenceReadToken: 'synthetic-token',
    readIdentity: sha => ({ sha, tree: TERMINAL, parents: [OTHER], paths: [] }),
    fetchImpl: async url => {
      const sha = new URL(url).searchParams.get('head_sha');
      reads.push(sha);
      peak = Math.max(peak, ++active);
      try {
        await new Promise(resolve => setImmediate(resolve));
        if (sha === shas[3]) return response({}, 429);
        return response({ total_count: 0, workflow_runs: [] });
      } finally { active--; }
    },
  });
  assert.equal(peak, 5);
  assert.equal(active, 0);
  assert.deepEqual(reads, shas.slice(1, 11));
  assert.deepEqual(result.records.map(record => record.sha), shas.slice(1, 11));
  assert.equal(result.records[2].classification, 'historical_evidence_unavailable');
  assert.equal(result.records.filter(record => record.classification === 'historical_ci_missing').length, 9);
  assert.equal(result.nextOffset, 11);
  assert.equal(result.mergeAuthorityGranted, false);
  assert.equal(result.deployAuthorityGranted, false);
  assert.equal(result.historicalProvenanceRelabeled, false);
});

test('historical sweep covers successive batches once, checkpoints each, and never authorizes a release', async () => {
  const receipt = { ok: false, targetSha: SHA, terminalRatifiedTip: TERMINAL,
    blockerCount: 3, blockers: [DIRECT, OTHER, SHA].map(successorSha => ({
      successorSha, reason: 'unreviewed_first_parent_successor',
    })) };
  const saved = [], offsets = [];
  const auditBatch = async ({ offset, limit, receipt }) => {
    offsets.push(offset);
    const records = receipt.blockers.slice(offset, offset + limit).map(b => ({
      sha: b.successorSha, classification: 'historical_ci_missing',
    }));
    return { targetSha: receipt.targetSha, terminalRatifiedTip: receipt.terminalRatifiedTip,
      totalBlockers: receipt.blockerCount, offset, limit, records,
      nextOffset: offset + records.length < receipt.blockerCount ? offset + records.length : null,
      mergeAuthorityGranted: false, deployAuthorityGranted: false, historicalProvenanceRelabeled: false };
  };
  const result = await auditHistoricalRecoverySweep({ repository: 'jussray/founder-control-room',
    receipt, expectedTargetSha: SHA, batchSize: 2, maxRecords: 3,
    auditBatch, checkpoint: async (batch) => saved.push(batch.offset) });
  assert.deepEqual(offsets, [0, 2]);
  assert.deepEqual(saved, [0, 2]);
  assert.equal(result.observed, 3);
  assert.equal(result.nextOffset, null);
  assert.equal(result.complete, true);
  assert.deepEqual(result.classifications, { historical_ci_missing: 3 });
  assert.equal(result.deployAuthorityGranted, false);
  assert.equal(result.historicalProvenanceRelabeled, false);
});

test('historical sweep respects budget and refuses nonadvancing or mismatched batch receipts', async () => {
  const receipt = { ok: false, targetSha: SHA, terminalRatifiedTip: TERMINAL,
    blockerCount: 3, blockers: [DIRECT, OTHER, SHA].map(successorSha => ({
      successorSha, reason: 'unreviewed_first_parent_successor',
    })) };
  const args = { repository: 'jussray/founder-control-room', receipt, expectedTargetSha: SHA,
    batchSize: 2, maxRecords: 2, readIdentity: sha => ({ sha, tree: TERMINAL,
      parents: [DIRECT], paths: ['src/example.ts'] }),
    fetchImpl: async () => response({ total_count: 0, workflow_runs: [] }) };
  const result = await auditHistoricalRecoverySweep(args);
  assert.equal(result.observed, 2);
  assert.equal(result.nextOffset, 2);
  assert.equal(result.complete, false);
  await assert.rejects(auditHistoricalRecoverySweep({ ...args, maxRecords: 1001 }), /sweep/);
  await assert.rejects(auditHistoricalRecoverySweep({ ...args, auditBatch: async () => ({
    targetSha: OTHER, records: [], nextOffset: 0,
  }) }), /batch receipt/);
});

test('historical sweep halts after an unavailable evidence batch instead of hammering the provider', async () => {
  const receipt = { ok: false, targetSha: SHA, terminalRatifiedTip: TERMINAL,
    blockerCount: 3, blockers: [DIRECT, OTHER, SHA].map(successorSha => ({
      successorSha, reason: 'unreviewed_first_parent_successor',
    })) };
  let calls = 0;
  const result = await auditHistoricalRecoverySweep({ repository: 'jussray/founder-control-room',
    receipt, expectedTargetSha: SHA, batchSize: 3, maxRecords: 3,
    readIdentity: sha => ({ sha, tree: TERMINAL, parents: [DIRECT], paths: [] }),
    fetchImpl: async () => { calls++; return response({}, 429); } });
  assert.equal(calls, 1);
  assert.equal(result.observed, 1);
  assert.equal(result.nextOffset, 0);
  assert.equal(result.complete, false);
  assert.equal(result.stopReason, 'evidence_unavailable');
  assert.equal(result.deployAuthorityGranted, false);
});

test('historical sweep preserves partial checkpoint and resumes at the first unavailable commit after rate limiting', async () => {
  const receipt = { ok: false, targetSha: SHA, terminalRatifiedTip: TERMINAL,
    blockerCount: 3, blockers: [DIRECT, OTHER, SHA].map(successorSha => ({
      successorSha, reason: 'unreviewed_first_parent_successor',
    })) };
  let calls = 0;
  const saved = [];
  const result = await auditHistoricalRecoverySweep({ repository: 'jussray/founder-control-room',
    receipt, expectedTargetSha: SHA, batchSize: 3, maxRecords: 3,
    readIdentity: sha => ({ sha, tree: TERMINAL, parents: [DIRECT], paths: [] }),
    fetchImpl: async () => ++calls === 2 ? response({}, 429) : response({ total_count: 0, workflow_runs: [] }),
    checkpoint: async batch => saved.push(batch) });
  assert.equal(calls, 2);
  assert.equal(result.observed, 2);
  assert.equal(result.nextOffset, 1);
  assert.equal(result.complete, false);
  assert.equal(result.stopReason, 'evidence_unavailable');
  assert.equal(saved.length, 1);
  assert.deepEqual(saved[0].records.map(record => record.sha), [DIRECT, OTHER]);
  assert.equal(saved[0].records[1].classification, 'historical_evidence_unavailable');
  assert.equal(result.deployAuthorityGranted, false);

  const resumed = [];
  const retry = await auditHistoricalRecoverySweep({ repository: 'jussray/founder-control-room',
    receipt, expectedTargetSha: SHA, offset: result.nextOffset, batchSize: 3, maxRecords: 3,
    readIdentity: sha => {
      resumed.push(sha);
      return { sha, tree: TERMINAL, parents: [DIRECT], paths: ['src/example.ts'] };
    },
    fetchImpl: async () => response({ total_count: 0, workflow_runs: [] }) });
  assert.deepEqual(resumed, [OTHER, SHA]);
  assert.equal(retry.complete, true);
  assert.equal(retry.deployAuthorityGranted, false);
});


test('welcome glass direct-main exception is exact, non-authorizing, and separate from the terminal baseline', () => {
  const extension = readFileSync(new URL('./verify-main-release-ratification-extension.mjs', import.meta.url), 'utf8');
  assert.equal(TERMINAL_RATIFIED_MAIN_TIP, '772e674f41371bc803fc17c42a2cbe6e25128fb3');
  assert.match(extension, /const NON_AUTHORIZING_HISTORICAL_DIRECT_MAIN_EXCEPTION = Object\.freeze/);
  assert.match(extension, /ratifiedDirectMainSuccessors: \[ratifiedDirectMainSuccessor\]/);
  assert.match(extension, /historicalCiReceiptAvailable: false/);
  assert.match(extension, /historicalProvenanceRelabeled: false/);
  assert.match(extension, /mergeAuthorityGranted: false/);
  assert.match(extension, /deployAuthorityGranted: false/);
});

