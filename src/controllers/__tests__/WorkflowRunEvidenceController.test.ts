import { beforeEach, describe, expect, it, vi } from 'vitest';

const { providerForProjectMock, supabaseMock, upsertObservation, upsertEvent } = vi.hoisted(() => ({
  providerForProjectMock: vi.fn(),
  upsertObservation: vi.fn(),
  upsertEvent: vi.fn(),
  supabaseMock: { from: vi.fn() },
}));

vi.mock('../../lib/supabaseClient.js', () => ({ supabase: supabaseMock }));
vi.mock('../../providers/providerFactory.js', () => ({ providerForProject: providerForProjectMock }));

import { WorkflowRunEvidenceController } from '../WorkflowRunEvidenceController.js';
import type { ReconcileRequest, ReconcileResult } from '../../reconciliation/types.js';

type DirectController = { reconcile(req: ReconcileRequest): Promise<ReconcileResult> };

const request: ReconcileRequest = {
  projectId: 'project-1',
  controller: 'WorkflowRunEvidenceController',
  resourceId: '42',
  reason: 'provider_event',
  sourceEventId: 'event-1',
};

function maybeSingleQuery(data: unknown) {
  const q: any = {};
  q.select = vi.fn(() => q);
  q.eq = vi.fn(() => q);
  q.maybeSingle = vi.fn(async () => ({ data, error: null }));
  return q;
}

beforeEach(() => {
  vi.clearAllMocks();
  upsertObservation.mockResolvedValue({ error: null });
  upsertEvent.mockResolvedValue({ error: null });

  const providerEvent = {
    id: 'event-1',
    provider: 'github',
    event_type: 'workflow_run',
    project_id: 'project-1',
    payload: {
      repository: { full_name: 'jussray/founder-control-room' },
      action: 'completed',
      workflow_run: {
        id: 42,
        run_attempt: 1,
        name: 'CI',
        event: 'push',
        status: 'completed',
        conclusion: 'failure',
        head_sha: 'a'.repeat(40),
        head_branch: 'main',
      },
    },
  };
  const project = {
    id: 'project-1',
    slug: 'founder-control-room',
    repo_provider: 'github',
    repo_identifier: 'jussray/founder-control-room',
    status: 'active',
  };

  supabaseMock.from.mockImplementation((table: string) => {
    if (table === 'provider_events') return maybeSingleQuery(providerEvent);
    if (table === 'projects') return maybeSingleQuery(project);
    if (table === 'provider_observations') return { upsert: upsertObservation };
    if (table === 'project_events') return { upsert: upsertEvent };
    return {};
  });
});

describe('WorkflowRunEvidenceController', () => {
  it('persists exact attempt evidence and classifies executed failures without proposing a mutation', async () => {
    providerForProjectMock.mockReturnValue({
      readWorkflowAttempt: vi.fn().mockResolvedValue({
        runId: '42', runAttempt: 1, name: 'CI', event: 'push', status: 'completed',
        conclusion: 'failure', headSha: 'a'.repeat(40), headBranch: 'main', jobEvidenceComplete: true,
        jobs: [{ id: 'job-1', name: 'Test', status: 'completed', conclusion: 'failure',
          steps: [{ number: 1, name: 'Run tests', status: 'completed', conclusion: 'failure' }] }],
      }),
    });

    const controller = new WorkflowRunEvidenceController() as unknown as DirectController;
    const result = await controller.reconcile(request);

    expect(result.status).toBe('drifted');
    expect(result.requiresApproval).toBe(false);
    expect(result.proposedActions).toEqual([]);
    expect(result.message).toContain('executed_failure');
    expect(upsertObservation).toHaveBeenCalledWith(expect.objectContaining({
      project_id: 'project-1',
      provider: 'github',
      resource_type: 'workflow_attempt',
      resource_id: 'jussray/founder-control-room:42:1',
      observed_state: expect.objectContaining({
        classification: 'executed_failure',
        headSha: 'a'.repeat(40),
      }),
    }), { onConflict: 'project_id,provider,resource_type,resource_id' });
    expect(upsertEvent).toHaveBeenCalledWith(expect.objectContaining({
      project_id: 'project-1',
      source_event_id: 'github:workflow_attempt:42:1:' + 'a'.repeat(40),
      event_type: 'workflow_attempt_observed',
      severity: 'error',
      decision: 'executed_failure',
      metadata: expect.objectContaining({ repair_authorized: false }),
    }), { onConflict: 'project_id,source_event_id' });
  });

  it('classifies a zero-step failure separately and does not blame source code', async () => {
    providerForProjectMock.mockReturnValue({
      readWorkflowAttempt: vi.fn().mockResolvedValue({
        runId: '42', runAttempt: 1, name: 'CI', event: 'push', status: 'completed',
        conclusion: 'failure', headSha: 'a'.repeat(40), headBranch: 'main', jobEvidenceComplete: true,
        jobs: [{ id: 'job-1', name: 'Test', status: 'completed', conclusion: 'failure', steps: [] }],
      }),
    });

    const controller = new WorkflowRunEvidenceController() as unknown as DirectController;
    const result = await controller.reconcile(request);
    expect(result.status).toBe('drifted');
    expect(result.message).toContain('zero_step_failure');
    expect(result.proposedActions).toEqual([]);
  });

  it('fails closed when exact job evidence is unavailable', async () => {
    providerForProjectMock.mockReturnValue({});

    const controller = new WorkflowRunEvidenceController() as unknown as DirectController;
    const result = await controller.reconcile(request);
    expect(result.status).toBe('blocked');
    expect(result.message).toMatch(/exact workflow-attempt evidence/i);
    expect(upsertObservation).not.toHaveBeenCalled();
  });

  it('rejects provider evidence that does not match the authenticated webhook SHA', async () => {
    providerForProjectMock.mockReturnValue({
      readWorkflowAttempt: vi.fn().mockResolvedValue({
        runId: '42', runAttempt: 1, name: 'CI', event: 'push', status: 'completed',
        conclusion: 'failure', headSha: 'b'.repeat(40), headBranch: 'main', jobEvidenceComplete: true, jobs: [],
      }),
    });

    const controller = new WorkflowRunEvidenceController() as unknown as DirectController;
    const result = await controller.reconcile(request);
    expect(result.status).toBe('blocked');
    expect(result.message).toMatch(/does not match webhook/i);
    expect(upsertObservation).not.toHaveBeenCalled();
  });
});
