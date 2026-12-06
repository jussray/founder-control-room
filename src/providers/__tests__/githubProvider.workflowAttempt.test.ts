import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockGetAttempt, mockListJobs } = vi.hoisted(() => ({
  mockGetAttempt: vi.fn(),
  mockListJobs: vi.fn(),
}));

vi.mock('@octokit/rest', () => ({
  Octokit: class MockOctokit {
    actions = {
      getWorkflowRunAttempt: mockGetAttempt,
      listJobsForWorkflowRunAttempt: mockListJobs,
    };
  },
}));

const { GitHubProvider } = await import('../GitHubProvider.js');

function provider() {
  return new GitHubProvider({
    token: 'test-token',
    projectMap: { 'founder-control-room': 'jussray/founder-control-room' },
  });
}

describe('GitHubProvider.readWorkflowAttempt', () => {
  beforeEach(() => vi.clearAllMocks());

  it('returns bounded exact-attempt job and step evidence', async () => {
    mockGetAttempt.mockResolvedValue({ data: {
      id: 42,
      run_attempt: 2,
      name: 'CI',
      event: 'push',
      status: 'completed',
      conclusion: 'failure',
      head_sha: 'a'.repeat(40),
      head_branch: 'main',
    } });
    mockListJobs.mockResolvedValue({ data: {
      total_count: 1,
      jobs: [{
        id: 99,
        name: 'Test',
        status: 'completed',
        conclusion: 'failure',
        steps: [{ number: 3, name: 'Run tests', status: 'completed', conclusion: 'failure' }],
      }],
    } });

    const result = await provider().readWorkflowAttempt?.('founder-control-room', '42', 2);

    expect(mockGetAttempt).toHaveBeenCalledWith(expect.objectContaining({
      owner: 'jussray', repo: 'founder-control-room', run_id: 42, attempt_number: 2,
    }));
    expect(mockListJobs).toHaveBeenCalledWith(expect.objectContaining({
      owner: 'jussray', repo: 'founder-control-room', run_id: 42, attempt_number: 2, per_page: 100,
    }));
    expect(result).toMatchObject({
      runId: '42',
      runAttempt: 2,
      name: 'CI',
      event: 'push',
      status: 'completed',
      conclusion: 'failure',
      headSha: 'a'.repeat(40),
      headBranch: 'main',
      jobEvidenceComplete: true,
      jobs: [{
        id: '99',
        name: 'Test',
        conclusion: 'failure',
        steps: [{ number: 3, name: 'Run tests', conclusion: 'failure' }],
      }],
    });
  });

  it('marks job evidence incomplete instead of silently truncating over 100 jobs', async () => {
    mockGetAttempt.mockResolvedValue({ data: {
      id: 42, run_attempt: 1, name: 'CI', event: 'push', status: 'completed',
      conclusion: 'failure', head_sha: 'a'.repeat(40), head_branch: 'main',
    } });
    mockListJobs.mockResolvedValue({ data: { total_count: 101, jobs: [] } });

    const result = await provider().readWorkflowAttempt?.('founder-control-room', '42', 1);
    expect(result?.jobEvidenceComplete).toBe(false);
  });

  it('rejects non-numeric GitHub run identities before provider access', async () => {
    await expect(provider().readWorkflowAttempt?.('founder-control-room', 'not-a-run', 1))
      .rejects.toThrow(/workflow run id/i);
    expect(mockGetAttempt).not.toHaveBeenCalled();
  });
});
