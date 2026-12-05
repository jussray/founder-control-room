import { describe, expect, it } from 'vitest';
import { summarizeWorkflowAttempt } from '../workflowAttemptObservation.js';
import type { WorkflowAttemptObservation } from '../../providers/RepositoryProvider.js';

const base: WorkflowAttemptObservation = {
  runId: '42',
  runAttempt: 1,
  name: 'CI',
  event: 'push',
  status: 'completed',
  conclusion: 'failure',
  headSha: 'a'.repeat(40),
  headBranch: 'main',
  jobEvidenceComplete: true,
  jobs: [],
};

describe('summarizeWorkflowAttempt', () => {
  it('distinguishes an executed code failure from a zero-step infrastructure failure', () => {
    const executed = summarizeWorkflowAttempt({
      ...base,
      jobs: [{
        id: 'job-1',
        name: 'Test',
        status: 'completed',
        conclusion: 'failure',
        steps: [{ number: 1, name: 'Run tests', status: 'completed', conclusion: 'failure' }],
      }],
    });
    expect(executed.classification).toBe('executed_failure');
    expect(executed.executedStepCount).toBe(1);

    const zeroStep = summarizeWorkflowAttempt({
      ...base,
      jobs: [{
        id: 'job-2',
        name: 'Test',
        status: 'completed',
        conclusion: 'failure',
        steps: [],
      }],
    });
    expect(zeroStep.classification).toBe('zero_step_failure');
    expect(zeroStep.executedStepCount).toBe(0);
  });

  it('fails closed when provider job evidence is incomplete', () => {
    const result = summarizeWorkflowAttempt({
      ...base,
      jobEvidenceComplete: false,
      jobs: [],
    });
    expect(result.classification).toBe('unknown');
    expect(result.completeEvidence).toBe(false);
  });

  it('keeps success, interruption, and conditional outcomes distinct', () => {
    expect(summarizeWorkflowAttempt({
      ...base,
      conclusion: 'success',
      jobs: [{ id: 'job-1', name: 'Test', status: 'completed', conclusion: 'success', steps: [] }],
    }).classification).toBe('success');

    expect(summarizeWorkflowAttempt({
      ...base,
      conclusion: 'cancelled',
      jobs: [],
    }).classification).toBe('interrupted');

    expect(summarizeWorkflowAttempt({
      ...base,
      conclusion: 'skipped',
      jobs: [{ id: 'job-1', name: 'Conditional', status: 'completed', conclusion: 'skipped', steps: [] }],
    }).classification).toBe('conditional');
  });
});
