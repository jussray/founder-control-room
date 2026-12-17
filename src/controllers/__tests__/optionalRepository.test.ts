import { beforeEach, describe, expect, it, vi } from 'vitest';

const { providerForProjectMock, supabaseMock } = vi.hoisted(() => ({
  providerForProjectMock: vi.fn(),
  supabaseMock: { from: vi.fn() },
}));

vi.mock('../../lib/supabaseClient.js', () => ({ supabase: supabaseMock }));
vi.mock('../../providers/providerFactory.js', () => ({
  providerForProject: providerForProjectMock,
}));

import { ManifestController } from '../ManifestController.js';
import { ProjectController } from '../ProjectController.js';
import type { ReconcileRequest, ReconcileResult } from '../../reconciliation/types.js';

type DirectController = {
  reconcile(req: ReconcileRequest): Promise<ReconcileResult>;
};

const request: ReconcileRequest = {
  projectId: 'project-1',
  controller: 'test',
  reason: 'founder_triggered',
};

function projectLookup(project: Record<string, unknown>) {
  return {
    select: () => ({
      eq: () => ({
        maybeSingle: () => Promise.resolve({ data: project, error: null }),
      }),
    }),
  };
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('optional repository capability', () => {
  it('keeps an active project converged when no repository is connected', async () => {
    supabaseMock.from.mockImplementation((table: string) => {
      if (table === 'projects') {
        return projectLookup({
          id: 'project-1',
          slug: 'offline-first-project',
          name: 'Offline First Project',
          repo_provider: 'none',
          repo_identifier: null,
          status: 'active',
        });
      }
      return {};
    });

    const controller = new ProjectController() as unknown as DirectController;
    const result = await controller.reconcile(request);

    expect(result.status).toBe('converged');
    expect(result.message).toMatch(/active without a repository connection/);
    expect(providerForProjectMock).not.toHaveBeenCalled();
  });

  it('treats repository verification as not applicable when no repository is connected', async () => {
    supabaseMock.from.mockImplementation((table: string) => {
      if (table === 'projects') {
        return projectLookup({
          id: 'project-1',
          slug: 'offline-first-project',
          name: 'Offline First Project',
          repo_provider: 'none',
          repo_identifier: null,
          status: 'active',
          verification_enabled: true,
        });
      }
      return {};
    });

    const controller = new ManifestController() as unknown as DirectController;
    const result = await controller.reconcile(request);

    expect(result.status).toBe('converged');
    expect(result.message).toMatch(/not applicable/);
    expect(providerForProjectMock).not.toHaveBeenCalled();
  });
});

describe('canonical FCR main-head evidence', () => {
  const sha = 'a'.repeat(40);
  const slug = 'founder-control-room';
  const repo = 'jussray/founder-control-room';
  function fixture(overrides: { locator: string; secondSha: string; errorCode: string; provenance?: 'blocked' } = { locator: repo, secondSha: sha, errorCode: '' }) {
    const insert = vi.fn().mockResolvedValue({
      error: overrides.errorCode ? { code: overrides.errorCode } : null,
    });
    const upsert = vi.fn().mockResolvedValue({ error: null });
    const getRef = vi.fn()
      .mockResolvedValueOnce({ name: 'main', commitSha: sha })
      .mockResolvedValueOnce({ name: 'main', commitSha: overrides.secondSha });
    providerForProjectMock.mockReturnValue({
      getProject: vi.fn().mockResolvedValue({ projectId: slug, name: 'FCR', provider: 'github',
        defaultBranch: 'main', locator: overrides.locator, isActive: true }),
      getRef,
      ...(overrides.provenance ? { readFcrRequiredChecks: vi.fn().mockResolvedValue({
        status: 'unknown', passed: 1, failed: 0, total: 2, references: ['required-check-count:1/2'],
      }) } : {}),
      ...(overrides.provenance ? { readMainReleaseProvenance: vi.fn().mockResolvedValue({
        status: overrides.provenance, runId: '42', attempt: 2, jobId: '73',
      }) } : {}),
      listVerificationSignals: vi.fn().mockResolvedValue([]),
    });
    supabaseMock.from.mockImplementation((table: string) => {
      if (table === 'projects') return projectLookup({
        id: 'project-1', slug, name: 'FCR', repo_provider: 'github', repo_identifier: repo, status: 'active',
      });
      if (table === 'provider_observations') return { upsert };
      if (table === 'project_events') return { insert };
      throw new Error('Unexpected table: ' + table);
    });
    const controller = new ProjectController() as unknown as DirectController;
    return { insert, upsert, getRef, run: () => controller.reconcile({ ...request, sourceEventId: 'delivery-1' }) };
  }

  it('publishes only source evidence after two stable reads', async () => {
    const f = fixture();
    expect((await f.run()).status).toBe('converged');
    expect(f.getRef.mock.calls).toEqual([[slug, 'main'], [slug, 'main']]);
    expect(f.insert).toHaveBeenNthCalledWith(1, expect.objectContaining({
      project_id: 'project-1', source_event_id: 'proof:github:main-head:delivery-1:' + sha,
      event_type: 'proof_signal',
      metadata: expect.objectContaining({
        id: 'github:main-head', status: 'verified',
        evidence: ['commit:' + sha, 'repository:' + repo, 'ref:refs/heads/main'],
      }),
    }));
    expect(f.insert).toHaveBeenNthCalledWith(4, expect.objectContaining({
      provider: 'cloudflare',
      metadata: expect.objectContaining({ id: 'cloudflare:deployed-version', status: 'unknown' }),
    }));
    expect(f.insert).toHaveBeenNthCalledWith(5, expect.objectContaining({
      provider: 'playwright',
      metadata: expect.objectContaining({ id: 'playwright:live-version', status: 'unknown', checkedAt: null }),
    }));
    expect(f.insert).toHaveBeenNthCalledWith(6, expect.objectContaining({
      provider: 'playwright',
      metadata: expect.objectContaining({ id: 'playwright:critical-journeys', status: 'unknown', checkedAt: null }),
    }));
  });

  it.each([
    { locator: 'jussray/other-project', secondSha: sha, errorCode: '' },
    { locator: repo, secondSha: 'b'.repeat(40), errorCode: '' },
  ])('does not persist a mismatched or moving observation', async (overrides) => {
    const f = fixture(overrides);
    expect((await f.run()).status).toBe('retry');
    expect(f.upsert).not.toHaveBeenCalled();
    expect(f.insert).not.toHaveBeenCalled();
  });

  it('records the failed workflow separately from the exact source observation', async () => {
    const f = fixture({ locator: repo, secondSha: sha, errorCode: '', provenance: 'blocked' });
    expect((await f.run()).status).toBe('converged');
    expect(f.insert).toHaveBeenNthCalledWith(2, expect.objectContaining({
      metadata: expect.objectContaining({ id: 'github:release-provenance', status: 'blocked',
        evidence: ['commit:' + sha, 'workflow:42:attempt:2', 'job:73'] }),
    }));
    expect(f.insert).toHaveBeenNthCalledWith(3, expect.objectContaining({
      metadata: expect.objectContaining({ id: 'github:required-checks', status: 'unknown',
        evidence: ['commit:' + sha, 'required-check-count:1/2'] }),
    }));
  });

  it('accepts a duplicate delivery but retries unrelated persistence errors', async () => {
    expect((await fixture({ locator: repo, secondSha: sha, errorCode: '23505' }).run()).status).toBe('converged');
    expect((await fixture({ locator: repo, secondSha: sha, errorCode: '08006' }).run()).status).toBe('retry');
  });
});
