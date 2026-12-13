import type { WorkflowAttemptObservation } from '../providers/RepositoryProvider.js';

export type WorkflowAttemptClassification =
  | 'success'
  | 'executed_failure'
  | 'zero_step_failure'
  | 'interrupted'
  | 'conditional'
  | 'unknown';

export interface WorkflowAttemptSummary {
  classification: WorkflowAttemptClassification;
  completeEvidence: boolean;
  jobCount: number;
  failedJobCount: number;
  skippedJobCount: number;
  executedStepCount: number;
  zeroStepFailedJobCount: number;
}

const INTERRUPTED = new Set(['cancelled', 'timed_out', 'stale']);

export function summarizeWorkflowAttempt(
  attempt: WorkflowAttemptObservation,
): WorkflowAttemptSummary {
  const failedJobs = attempt.jobs.filter((job) => job.conclusion === 'failure');
  const skippedJobs = attempt.jobs.filter((job) => job.conclusion === 'skipped' || job.conclusion === 'neutral');
  const executedStepCount = failedJobs.reduce(
    (count, job) => count + job.steps.filter((step) => step.status === 'completed' && step.conclusion !== 'skipped').length,
    0,
  );
  const zeroStepFailedJobCount = failedJobs.filter((job) => job.steps.length === 0).length;

  let classification: WorkflowAttemptClassification = 'unknown';
  if (!attempt.jobEvidenceComplete) {
    classification = 'unknown';
  } else if (attempt.conclusion === 'success') {
    classification = 'success';
  } else if (INTERRUPTED.has(attempt.conclusion ?? '')) {
    classification = 'interrupted';
  } else if (attempt.conclusion === 'failure' && failedJobs.length > 0) {
    classification = executedStepCount > 0 ? 'executed_failure' : 'zero_step_failure';
  } else if (
    attempt.conclusion === 'skipped'
    || (attempt.jobs.length > 0 && skippedJobs.length === attempt.jobs.length)
  ) {
    classification = 'conditional';
  }

  return {
    classification,
    completeEvidence: attempt.jobEvidenceComplete,
    jobCount: attempt.jobs.length,
    failedJobCount: failedJobs.length,
    skippedJobCount: skippedJobs.length,
    executedStepCount,
    zeroStepFailedJobCount,
  };
}
