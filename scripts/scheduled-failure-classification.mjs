const validSha = value => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);
export function classify(run, currentHead) {
  const receipt = disposition => ({disposition, mutationAuthorized:false});
  if (!run || run.event !== 'schedule' || run.conclusion !== 'failure' || run.head_branch !== 'main' || run.head_repository?.full_name !== 'jussray/founder-control-room') return receipt('ignored');
  if (!validSha(currentHead) || !validSha(run.head_sha)) return receipt('unknown');
  if (run.head_sha !== currentHead) return receipt('historical');
  return receipt('review-required');
}

const REPO = 'jussray/founder-control-room';
const positiveInteger = value => Number.isSafeInteger(value) && value > 0;
const MAX_OBSERVATION_AGE_MS = 120_000;

function providerTime(value) {
  return typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(value)
    ? Date.parse(value) : NaN;
}

function isRun(run) {
  return run?.head_repository?.full_name === REPO && run.head_branch === 'main'
    && run.event === 'schedule' && run.status === 'completed' && validSha(run.head_sha)
    && positiveInteger(run.workflow_id) && positiveInteger(run.id) && positiveInteger(run.run_attempt);
}

/**
 * An internal decision over trusted provider adapter readbacks, never inputs
 * copied from email, PR comments, CI output text, or a caller's browser.
 * Matching workflow recovery is not issue closure, deployment, or runtime proof.
 */
export function observeScheduledRecovery({ failure, recovery, before, after, requiredJobs, jobs, nowMs } = {}) {
  const unverified = reason => ({ recovery: 'unverified', reason, issueClosureAuthorized: false, mutationAuthorized: false });
  if (!isRun(failure) || failure.conclusion !== 'failure' || !isRun(recovery)
    || recovery.conclusion !== 'success' || failure.workflow_id !== recovery.workflow_id) return unverified('run_identity_mismatch');
  const failedAt = providerTime(failure.updated_at);
  const started = providerTime(recovery.run_started_at);
  const completed = providerTime(recovery.updated_at);
  const sameRun = recovery.id === failure.id;
  if (!Number.isSafeInteger(nowMs) || !(failedAt < started && started <= completed && completed <= nowMs)
    || (sameRun && (recovery.run_attempt <= failure.run_attempt || recovery.head_sha !== failure.head_sha))) {
    return unverified('not_a_later_completed_attempt');
  }

  const seen = [before, after];
  if (!seen.every(v => v?.repository === REPO && v.branch === 'main' && validSha(v.headSha)
    && Number.isSafeInteger(v.observedAtMs) && v.observedAtMs >= completed && v.observedAtMs <= nowMs
    && nowMs - v.observedAtMs <= MAX_OBSERVATION_AGE_MS)
    || before.headSha !== recovery.head_sha || after.headSha !== before.headSha
    || before.observedAtMs > after.observedAtMs) return unverified('current_head_not_verified');

  if (!Array.isArray(requiredJobs) || requiredJobs.length === 0 || new Set(requiredJobs).size !== requiredJobs.length
    || requiredJobs.some(name => typeof name !== 'string' || !name.trim())
    || !Array.isArray(jobs) || jobs.length === 0
    || jobs.some(j => j?.run_id !== recovery.id || j.run_attempt !== recovery.run_attempt
      || j.head_sha !== recovery.head_sha || j.status !== 'completed' || !['success', 'skipped'].includes(j.conclusion)
      || !(started <= providerTime(j.completed_at) && providerTime(j.completed_at) <= completed))) {
    return unverified('job_evidence_incomplete');
  }
  for (const name of requiredJobs) {
    const matches = jobs.filter(job => job.name === name);
    if (matches.length !== 1 || matches[0].conclusion !== 'success') return unverified('required_job_not_successful');
  }
  return {
    recovery: 'verified_workflow_recovery', repository: REPO, workflowId: recovery.workflow_id,
    headSha: recovery.head_sha, failedRunId: failure.id, failedRunAttempt: failure.run_attempt,
    recoveryRunId: recovery.id, recoveryRunAttempt: recovery.run_attempt,
    issueClosureAuthorized: false, mutationAuthorized: false,
  };
}
