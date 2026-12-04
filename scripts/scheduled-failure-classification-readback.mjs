import {observeScheduledRecovery} from './scheduled-failure-classification.mjs';

const REPO = 'jussray/founder-control-room';
const WORKFLOW = 'Juss & Co portfolio evidence sync';
const JOB = 'Observe aggregate portfolio evidence (read-only)';
const safePositive = n => Number.isSafeInteger(n) && n > 0;
const unverified = reason => ({recovery:'unverified',reason,issueClosureAuthorized:false,mutationAuthorized:false});

// Runs against a trusted read-only GitHub REST client. Never call from PR code,
// email, logs or an untrusted payload. Deliberately accepts one monitored workflow.
export async function readScheduledRetryEvidence({eventRun, read, clock = Date.now} = {}) {
  if (eventRun?.head_repository?.full_name !== REPO || eventRun.head_branch !== 'main'
    || eventRun.name !== WORKFLOW || eventRun.event !== 'schedule'
    || eventRun.status !== 'completed' || eventRun.conclusion !== 'success'
    || !safePositive(eventRun.id) || !safePositive(eventRun.workflow_id)
    || !safePositive(eventRun.run_attempt) || eventRun.run_attempt < 2
    || typeof read !== 'function') return unverified('unsupported_recovery_event');
  const runPath = '/repos/' + REPO + '/actions/runs/' + eventRun.id;
  const branchPath = '/repos/' + REPO + '/branches/main';
  const snapshot = async () => {
    const data = await read(branchPath);
    return {repository:REPO,branch:data?.name,headSha:data?.commit?.sha,observedAtMs:clock()};
  };
  try {
    const before = await snapshot();
    const [failure,recovery,result] = await Promise.all([
      read(runPath + '/attempts/' + (eventRun.run_attempt - 1)),
      read(runPath + '/attempts/' + eventRun.run_attempt),
      read(runPath + '/attempts/' + eventRun.run_attempt + '/jobs?per_page=100'),
    ]);
    if (failure?.id !== eventRun.id || recovery?.id !== eventRun.id
      || failure.workflow_id !== eventRun.workflow_id || recovery.workflow_id !== eventRun.workflow_id
      || failure.name !== WORKFLOW || recovery.name !== WORKFLOW
      || failure.run_attempt !== eventRun.run_attempt - 1 || recovery.run_attempt !== eventRun.run_attempt
      || recovery.head_sha !== eventRun.head_sha) return unverified('attempt_readback_mismatch');
    if (!Array.isArray(result?.jobs) || result.total_count !== result.jobs.length
      || result.total_count >= 100) return unverified('job_readback_incomplete');
    // GitHub's attempt-scoped jobs API can omit run_attempt. The endpoint
    // binds the attempt; preserve and reject any contradictory attempt field.
    const jobs = result.jobs.map(job => job && Object.hasOwn(job, 'run_attempt')
      ? job : job && {...job,run_attempt:recovery.run_attempt});
    const after = await snapshot();
    return observeScheduledRecovery({failure,recovery,before,after,jobs,requiredJobs:[JOB],nowMs:clock()});
  } catch {
    return unverified('provider_readback_unavailable');
  }
}
