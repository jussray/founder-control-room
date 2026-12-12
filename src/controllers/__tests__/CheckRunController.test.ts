import { describe, expect, it, vi } from 'vitest';
import type { ReconcileRequest } from '../../reconciliation/types.js';

const { from, enqueueReconcile } = vi.hoisted(() => ({ from: vi.fn(), enqueueReconcile: vi.fn() }));
vi.mock('../../lib/supabaseClient.js', () => ({ supabase: { from } }));
vi.mock('../../events/outbox.js', () => ({ enqueueReconcile }));

import { CheckRunController } from '../CheckRunController.js';

class TestCheckRunController extends CheckRunController {
  check(req: ReconcileRequest) { return this.reconcile(req); }
}

const req: ReconcileRequest = {
  projectId: 'project-1', controller: 'CheckRunController',
  reason: 'provider_event', resourceId: '42', sourceEventId: 'event-1',
};

describe('CheckRunController persisted identity', () => {
  it.each([43, undefined])('blocks a persisted check with identity %s before evidence or dispatch', async (checkId) => {
    from.mockReset();
    enqueueReconcile.mockReset();
    from.mockImplementation((table: string) => {
      if (table !== 'provider_events') throw new Error('unexpected database read or write');
      return { select: () => ({ eq: () => ({ single: async () => ({
        data: { project_id: req.projectId, provider: 'github', event_type: 'check_run',
          payload: { check_run: { id: checkId, name: 'CI', conclusion: 'failure' } } },
      }) }) }) };
    });
    const result = await new TestCheckRunController().check(req);
    expect(result).toMatchObject({ status: 'blocked', evidenceIds: [], proposedActions: [], requiresApproval: false });
    expect(from).toHaveBeenCalledTimes(1);
    expect(enqueueReconcile).not.toHaveBeenCalled();
  });

  it.each(['failure', 'cancelled'])('accepts matching %s evidence while keeping any review proposal approval-gated', async (conclusion) => {
    from.mockReset();
    enqueueReconcile.mockReset();
    const insert = vi.fn(() => ({ select: () => ({
      single: async () => ({ data: { id: 'evidence-1' }, error: null }),
    }) }));
    const missionQuery = { eq: () => missionQuery, in: () => missionQuery,
      order: () => missionQuery, limit: () => missionQuery,
      maybeSingle: async () => ({ data: null, error: null }) };
    from.mockImplementation((table: string) => {
      if (table === 'missions') return { select: () => missionQuery };
      if (table === 'evidence') return { insert };
      if (table !== 'provider_events') throw new Error('unexpected table');
      return { select: () => ({ eq: () => ({ single: async () => ({
        data: { project_id: req.projectId, provider: 'github', event_type: 'check_run',
          payload: { action: 'completed', repository: { full_name: 'jussray/example' },
            check_run: { id: 42, name: 'CI', status: 'completed', conclusion,
              head_sha: 'a'.repeat(40), remediation_pr_number: 7 } } },
      }) }) }) };
    });
    const result = await new TestCheckRunController().check(req);
    expect(insert).toHaveBeenCalledOnce();
    expect(result).toMatchObject({
      status: 'converged', evidenceIds: ['evidence-1'], requiresApproval: true,
      proposedActions: [{ actionType: 'remediation_review', requiresApproval: true,
        payload: { kind: conclusion === 'cancelled' ? 'ci_cancelled' : 'ci_failed' } }],
    });
    expect(enqueueReconcile).not.toHaveBeenCalled();
  });
});
