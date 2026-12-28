import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const FULL_SHA = /^[0-9a-f]{40}$/i;
const MAIN_REF = 'refs/heads/main';

function normalized(value) {
  return String(value || '').trim();
}

function ownerDirectMainProvenance(directMainContext) {
  if (!directMainContext || typeof directMainContext !== 'object') return null;

  const eventName = normalized(directMainContext.eventName);
  const ref = normalized(directMainContext.ref);
  const actor = normalized(directMainContext.actor);
  const repositoryOwner = normalized(directMainContext.repositoryOwner);

  if (
    eventName !== 'push'
    || ref !== MAIN_REF
    || !actor
    || !repositoryOwner
    || actor.toLowerCase() !== repositoryOwner.toLowerCase()
  ) {
    return null;
  }

  return {
    ok: true,
    reason: 'founder_owner_direct_main_provenance',
    directMainActor: actor,
  };
}

function mergedMainPullsForCommit(associatedPulls, commitSha) {
  if (!Array.isArray(associatedPulls)) return null;
  return associatedPulls.filter((pull) => {
    if (!pull || typeof pull !== 'object') return false;
    const mergeSha = String(pull.merge_commit_sha || '').trim().toLowerCase();
    return Boolean(pull.merged_at)
      && String(pull.base?.ref || '').trim() === 'main'
      && mergeSha === commitSha;
  });
}


const HISTORICAL_DIRECT_MAIN_EXCEPTION_PATHS = Object.freeze([
  'public/assets/fcr-atmosphere.css',
  'public/assets/welcome-door.js',
  'public/welcome.html',
  'scripts/welcome-door-session-evidence.node-test.mjs',
  'tests/fcr-welcome-glass-contract.test.mjs',
]);

function isExactNonAuthorizingHistoricalDirectMainRatification(record, sha) {
  const paths = Array.isArray(record?.affectedFiles) ? [...record.affectedFiles].sort() : [];
  const expectedPaths = [...HISTORICAL_DIRECT_MAIN_EXCEPTION_PATHS].sort();
  return sha === 'fefc246f5c0fd17d57a8cecaa0ea6015ea0f0c8b'
    && record?.kind === 'fcr/non-authorizing-historical-direct-main@v1'
    && record.id === 'welcome-glass-historical-direct-main-fefc246f'
    && record.anchorCommit === 'b7e8fb708d319256a8bec950801b92e3f739ca73'
    && record.anchorTree === 'e8d1fcbc48b9666c99530e270d0499bc8ae7afcd'
    && record.incidentTip === sha
    && record.incidentTree === '74882c2aab0a54a64c77ea7e20dd3bf345d16ae6'
    && record.directParentCommit === record.anchorCommit
    && Array.isArray(record.firstParentCommits)
    && record.firstParentCommits.length === 1
    && record.firstParentCommits[0] === sha
    && record.verificationScope === 'exact-single-first-parent-tree-and-path-set'
    && paths.length === expectedPaths.length
    && paths.every((path, index) => path === expectedPaths[index])
    && record.historicalCiReceiptAvailable === false
    && record.historicalCiClassification === 'historical_ci_missing'
    && record.historicalProvenanceRelabeled === false
    && record.mergeAuthorityGranted === false
    && record.deployAuthorityGranted === false;
}

export function classifyReviewedFirstParentSuccessors({
  terminalRatifiedTip,
  targetSha,
  successorCommits,
  directTargetProvenance = null,
}) {
  const terminal = String(terminalRatifiedTip || '').trim().toLowerCase();
  const target = String(targetSha || '').trim().toLowerCase();

  if (!FULL_SHA.test(terminal) || !FULL_SHA.test(target)) {
    return { ok: false, reason: 'invalid_successor_chain_sha' };
  }
  if (!Array.isArray(successorCommits)) {
    return { ok: false, reason: 'successor_pr_provenance_unavailable', terminalRatifiedTip: terminal, targetSha: target };
  }
  if (terminal === target) {
    if (successorCommits.length !== 0) {
      return { ok: false, reason: 'unexpected_successor_commits_at_terminal_tip', terminalRatifiedTip: terminal, targetSha: target };
    }
    return { ok: true, reason: 'ratified_tip_is_current_main', terminalRatifiedTip: terminal, targetSha: target, successorCount: 0, successors: [] };
  }
  if (successorCommits.length === 0) {
    return { ok: false, reason: 'successor_chain_missing', terminalRatifiedTip: terminal, targetSha: target };
  }

  const seen = new Set();
  const successors = [];
  const blockers = [];
  let observedTip = null;
  for (const successor of successorCommits) {
    const sha = String(successor?.sha || '').trim().toLowerCase();
    if (!FULL_SHA.test(sha) || sha === terminal || seen.has(sha)) {
      return { ok: false, reason: 'invalid_successor_chain', terminalRatifiedTip: terminal, targetSha: target, successorSha: sha || null };
    }
    seen.add(sha);
    observedTip = sha;

    const matches = mergedMainPullsForCommit(successor?.associatedPulls, sha);
    if (matches === null) {
      blockers.push({ reason: 'successor_pr_provenance_unavailable', successorSha: sha });
      continue;
    }
    if (matches.length === 0) {
      if (isExactNonAuthorizingHistoricalDirectMainRatification(successor?.historicalRatification, sha)) {
        const receipt = successor.historicalRatification;
        successors.push({
          sha,
          provenance: 'non_authorizing_historical_ratification',
          incidentId: receipt.id,
          incidentTree: receipt.incidentTree,
          historicalCiReceiptAvailable: false,
          historicalCiClassification: 'historical_ci_missing',
          historicalProvenanceRelabeled: false,
          mergeAuthorityGranted: false,
          deployAuthorityGranted: false,
        });
        continue;
      }
      if (sha === target && directTargetProvenance?.ok === true) {
        successors.push({ sha, provenance: 'owner_direct_main_push', directMainActor: directTargetProvenance.directMainActor });
        continue;
      }
      if (successor?.trustedRun?.ok === true && successor.trustedRun.verifierStepObserved === true && successor.trustedRun.targetSha === sha) {
        successors.push({ sha, provenance: 'trusted_direct_main_run', workflowRunId: successor.trustedRun.workflowRunId });
        continue;
      }
      const evidence = successor?.trustedRun;
      const trustedRunReason = evidence?.targetSha === sha && evidence.ok === false &&
        ['trusted_run_unobserved', 'trusted_verifier_step_unobserved',
          'missing_trusted_direct_main_provenance_receipt', 'provenance_runs_unavailable',
          'invalid_trusted_run_identity'].includes(evidence.reason) ? evidence.reason : null;
      blockers.push({ reason: 'unreviewed_first_parent_successor', successorSha: sha,
        ...(trustedRunReason ? { trustedRunReason } : {}) });
      continue;
    }
    if (matches.length !== 1) {
      blockers.push({
        reason: 'ambiguous_successor_pr_provenance',
        successorSha: sha,
        matchingPullRequestNumbers: matches.map((pull) => pull.number),
      });
      continue;
    }

    successors.push({
      sha,
      pullRequestNumber: matches[0].number,
      mergedAt: matches[0].merged_at,
    });
  }

  if (observedTip !== target) {
    return {
      ok: false,
      reason: 'successor_chain_not_bound_to_target',
      terminalRatifiedTip: terminal,
      targetSha: target,
      observedTip,
    };
  }

  if (blockers.length > 0) {
    // Preserve the first failure's original reason and SHA for existing consumers.
    // An inventory is diagnostic only: every unresolved successor blocks release.
    return {
      ok: false,
      ...blockers[0],
      terminalRatifiedTip: terminal,
      targetSha: target,
      blockerCount: blockers.length,
      blockers,
    };
  }

  return {
    ok: true,
    reason: 'reviewed_first_parent_successor_chain',
    terminalRatifiedTip: terminal,
    targetSha: target,
    successorCount: successors.length,
    successors,
  };
}

export function classifyMainReleaseProvenance({
  targetSha,
  currentMainSha,
  associatedPulls,
  terminalRatifiedTip = null,
  successorCommits = null,
  directMainContext = null,
}) {
  const target = normalized(targetSha).toLowerCase();
  const current = normalized(currentMainSha).toLowerCase();

  if (!FULL_SHA.test(target) || !FULL_SHA.test(current)) {
    return { ok: false, reason: 'invalid_sha' };
  }
  if (target !== current) {
    return { ok: false, reason: 'stale_target', targetSha: target, currentMainSha: current };
  }
  if (!Array.isArray(associatedPulls)) {
    return { ok: false, reason: 'associated_pulls_unavailable', targetSha: target };
  }

  const matches = associatedPulls.filter((pull) => {
    if (!pull || typeof pull !== 'object') return false;
    const baseRef = String(pull.base?.ref || '').trim();
    const mergeSha = String(pull.merge_commit_sha || '').trim().toLowerCase();
    return Boolean(pull.merged_at)
      && baseRef === 'main'
      && FULL_SHA.test(mergeSha)
      && mergeSha === target;
  });

  if (matches.length > 1) {
    return {
      ok: false,
      reason: 'ambiguous_pr_provenance',
      targetSha: target,
      matchingPullRequestNumbers: matches.map((pull) => pull.number),
    };
  }

  if (matches.length === 1) {
    const [pull] = matches;
    let successorChain = null;
    if (terminalRatifiedTip !== null) {
      successorChain = classifyReviewedFirstParentSuccessors({
        terminalRatifiedTip,
        targetSha: target,
        successorCommits,
      });
      if (!successorChain.ok) return successorChain;
    }
    return {
      ok: true,
      reason: 'reviewed_pr_merge_provenance',
      targetSha: target,
      pullRequestNumber: pull.number,
      mergedAt: pull.merged_at,
      ...(successorChain ? { successorChain } : {}),
    };
  }

  // Terminal-ratified mode: an owner direct-push tip is admitted only when every
  // first-parent successor after the terminal tip is PR-reviewed or carries its own
  // exact-head trusted run. The ratified terminal commit is never re-admitted by push context.
  if (terminalRatifiedTip !== null) {
    const direct = ownerDirectMainProvenance(directMainContext);
    if (!direct || normalized(terminalRatifiedTip).toLowerCase() === target) {
      return { ok: false, reason: 'direct_or_unproven_main_commit', targetSha: target };
    }
    const successorChain = classifyReviewedFirstParentSuccessors({
      terminalRatifiedTip,
      targetSha: target,
      successorCommits,
      directTargetProvenance: direct,
    });
    if (!successorChain.ok) return successorChain;
    return { ...direct, targetSha: target, successorChain };
  }

  const direct = ownerDirectMainProvenance(directMainContext);
  if (direct) {
    return {
      ...direct,
      targetSha: target,
    };
  }

  return { ok: false, reason: 'direct_or_unproven_main_commit', targetSha: target };
}

function readJsonInput(fileEnvName, inlineEnvName) {
  try {
    const filePath = process.env[fileEnvName]?.trim();
    const source = filePath
      ? readFileSync(filePath, 'utf8')
      : process.env[inlineEnvName] || 'null';
    return JSON.parse(source);
  } catch {
    return null;
  }
}

function cli() {
  const targetSha = process.env.TARGET_SHA;
  const currentMainSha = process.env.CURRENT_MAIN_SHA;
  const terminalRatifiedTip = process.env.TERMINAL_RATIFIED_TIP?.trim() || null;
  const associatedPulls = readJsonInput('ASSOCIATED_PULLS_PATH', 'ASSOCIATED_PULLS_JSON');
  const successorCommits = terminalRatifiedTip !== null
    ? readJsonInput('SUCCESSOR_COMMITS_PATH', 'SUCCESSOR_COMMITS_JSON')
    : null;

  const result = classifyMainReleaseProvenance({
    targetSha,
    currentMainSha,
    associatedPulls,
    terminalRatifiedTip,
    successorCommits,
    directMainContext: {
      eventName: process.env.MAIN_RELEASE_EVENT_NAME,
      ref: process.env.MAIN_RELEASE_REF,
      actor: process.env.MAIN_RELEASE_ACTOR,
      repositoryOwner: process.env.MAIN_RELEASE_REPOSITORY_OWNER,
    },
  });
  mkdirSync('artifacts', { recursive: true });
  writeFileSync('artifacts/main-release-provenance.json', `${JSON.stringify(result, null, 2)}\n`, 'utf8');
  process.stdout.write(`${JSON.stringify(result)}\n`);
  if (!result.ok) process.exitCode = 1;
}

if (import.meta.url === `file://${process.argv[1]}`) cli();
