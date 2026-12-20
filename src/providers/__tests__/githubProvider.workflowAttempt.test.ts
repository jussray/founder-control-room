import { beforeEach, describe, expect, it, vi } from 'vitest';

const { mockGetAttempt, mockListJobs, mockRuns } = vi.hoisted(() => ({
  mockGetAttempt: vi.fn(),
  mockListJobs: vi.fn(),
  mockRuns: vi.fn(),
}));

vi.mock('@octokit/rest', () => ({
  Octokit: class MockOctokit {
    actions = {
      listWorkflowRuns: mockRuns,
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

describe('canonical main release provenance', () => {
  const sha = 'a'.repeat(40);
  const slug = 'founder-control-room';
  const run = {
    id: 42, run_attempt: 2, path: '.github/workflows/main-release-provenance.yml',
    event: 'push', head_branch: 'main', head_sha: sha, status: 'completed', conclusion: 'success',
    repository: { full_name: 'jussray/founder-control-room' },
    head_repository: { full_name: 'jussray/founder-control-room' },
  };
  beforeEach(() => {
    vi.resetAllMocks();
    mockRuns.mockResolvedValue({ data: { workflow_runs: [run] } });
    mockGetAttempt.mockResolvedValue({ data: run });
    mockListJobs.mockResolvedValue({ data: { total_count: 1, jobs: [{
      id: 73, name: 'Main release provenance', status: 'completed', conclusion: 'success',
      steps: [{ number: 4, name: 'Verify release provenance against live GitHub state',
        status: 'completed', conclusion: 'success' }],
    }] } });
  });

  it('accepts only the actual verifier in the exact main push attempt', async () => {
    await expect(provider().readMainReleaseProvenance(slug, sha))
      .resolves.toEqual({ status: 'verified', runId: '42', attempt: 2, jobId: '73' });
    expect(mockRuns).toHaveBeenCalledWith(expect.objectContaining({
      workflow_id: 'main-release-provenance.yml', branch: 'main', event: 'push', head_sha: sha,
    }));
  });

  it.each([
    { ...run, conclusion: 'cancelled' }, { ...run, status: 'in_progress', conclusion: null },
    { ...run, path: '.github/workflows/another.yml' }, { ...run, event: 'workflow_dispatch' },
    { ...run, head_sha: 'b'.repeat(40) }, { ...run, head_repository: { full_name: 'other/fork' } },
  ])('never certifies an untrusted, moved or incomplete run', async (candidate) => {
    mockRuns.mockResolvedValue({ data: { workflow_runs: [candidate, run] } });
    const proof = await provider().readMainReleaseProvenance(slug, sha);
    expect(proof?.status).not.toBe('verified');
    expect(mockGetAttempt).not.toHaveBeenCalled();
  });

  it('records red provenance and rejects a green run with a skipped verifier', async () => {
    const red = { ...run, conclusion: 'failure' };
    mockRuns.mockResolvedValueOnce({ data: { workflow_runs: [red] } });
    mockGetAttempt.mockResolvedValueOnce({ data: red });
    await expect(provider().readMainReleaseProvenance(slug, sha)).resolves.toMatchObject({ status: 'blocked' });
    mockListJobs.mockResolvedValue({ data: { total_count: 1, jobs: [{
      id: 73, name: 'Main release provenance', status: 'completed', conclusion: 'success',
      steps: [{ number: 4, name: 'Verify release provenance against live GitHub state',
        status: 'completed', conclusion: 'skipped' }],
    }] } });
    await expect(provider().readMainReleaseProvenance(slug, sha)).resolves.toMatchObject({ status: 'unknown' });
  });
});

describe('exact-main production browser witness', () => {
  const sha = 'a'.repeat(40);
  const slug = 'founder-control-room';
  const startedAt = '2026-12-09T22:00:00Z';
  const run = {
    id: 42, run_attempt: 2, run_started_at: startedAt, path: '.github/workflows/exact-sha-production-witness.yml',
    event: 'workflow_dispatch', head_branch: 'main', head_sha: sha, status: 'completed', conclusion: 'success',
    repository: { full_name: 'jussray/founder-control-room' },
    head_repository: { full_name: 'jussray/founder-control-room' },
  };
  const goodJob = {
    id: 73, name: 'Read-only production exact-SHA witness', status: 'completed', conclusion: 'success',
    steps: ['Bind requested release identity to current main', 'Prove Worker, public proxy, and browser share current-main SHA']
      .map((name, i) => ({ number: i + 1, name, status: 'completed', conclusion: 'success' })),
  };

  beforeEach(() => {
    vi.resetAllMocks();
    mockRuns.mockResolvedValue({ data: { workflow_runs: [run] } });
    mockGetAttempt.mockResolvedValue({ data: run });
    mockListJobs.mockResolvedValue({ data: { total_count: 1, jobs: [goodJob] } });
  });

  it('requires the canonical workflow and both successful exact-attempt steps', async () => {
    await expect(provider().readFcrBrowserWitness(slug, sha)).resolves.toEqual({
      status: 'verified', runId: '42', attempt: 2, jobId: '73', startedAt,
    });
    expect(mockRuns).toHaveBeenCalledWith(expect.objectContaining({
      workflow_id: 'exact-sha-production-witness.yml', head_sha: sha, branch: 'main', event: 'workflow_dispatch', per_page: 1,
    }));
  });

  it.each([
    { path: '.github/workflows/playwright.yml' },
    { head_sha: 'b'.repeat(40) },
    { head_repository: { full_name: 'jussray/unrelated' } },
  ])('rejects a foreign workflow or release subject: %o', async (override) => {
    mockRuns.mockResolvedValue({ data: { workflow_runs: [{ ...run, ...override }] } });
    await expect(provider().readFcrBrowserWitness(slug, sha)).resolves.toBeNull();
    expect(mockGetAttempt).not.toHaveBeenCalled();
  });

  it('rejects skipped, missing or duplicate job evidence even when workflow says success', async () => {
    for (const jobs of [[{ ...goodJob, steps: [{ ...goodJob.steps[0], conclusion: 'skipped' }, goodJob.steps[1]] }],
      [{ ...goodJob, steps: [goodJob.steps[0]] }], [goodJob, goodJob]]) {
      mockListJobs.mockResolvedValue({ data: { total_count: jobs.length, jobs } });
      expect((await provider().readFcrBrowserWitness(slug, sha))?.status).toBe('unknown');
    }
  });
});

describe('critical production journey evidence', () => {
  const sha = 'a'.repeat(40);
  const slug = 'founder-control-room';
  const run = {
    id: 42, run_attempt: 1, run_started_at: '2026-12-09T22:00:00Z',
    path: '.github/workflows/exact-sha-production-journeys.yml', event: 'workflow_dispatch',
    head_branch: 'main', head_sha: sha, status: 'completed', conclusion: 'success',
    repository: { full_name: 'jussray/founder-control-room' },
    head_repository: { full_name: 'jussray/founder-control-room' },
  };
  const steps = ['Bind production journey to current main', 'Verify production founder and member journeys',
    'Confirm exact main after production browser']
    .map((name, i) => ({ name, number: i + 1, status: 'completed', conclusion: 'success' }));

  beforeEach(() => {
    vi.resetAllMocks();
    mockRuns.mockResolvedValue({ data: { workflow_runs: [run] } });
    mockGetAttempt.mockResolvedValue({ data: run });
  });
  it('requires all production authentication and exact-main witness steps', async () => {
    mockListJobs.mockResolvedValue({ data: { total_count: 1, jobs: [{
      id: 73, name: 'Production critical browser journeys', status: 'completed', conclusion: 'success', steps,
    }] } });
    expect((await provider().readFcrBrowserWitness(slug, sha, 'critical-journeys'))?.status).toBe('verified');
    expect(mockRuns).toHaveBeenCalledWith(expect.objectContaining({ workflow_id: 'exact-sha-production-journeys.yml' }));
  });
  it('cannot count a partial journey run or public browser result', async () => {
    mockListJobs.mockResolvedValue({ data: { total_count: 1, jobs: [{
      id: 73, name: 'Production critical browser journeys', status: 'completed', conclusion: 'success', steps: steps.slice(0, 2),
    }] } });
    expect((await provider().readFcrBrowserWitness(slug, sha, 'critical-journeys'))?.status).toBe('unknown');
    mockRuns.mockResolvedValue({ data: { workflow_runs: [{ ...run, path: '.github/workflows/exact-sha-production-witness.yml' }] } });
    expect(await provider().readFcrBrowserWitness(slug, sha, 'critical-journeys')).toBeNull();
  });
});
