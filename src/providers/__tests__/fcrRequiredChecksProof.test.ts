import { describe, expect, it, vi } from 'vitest';
import { evaluateFcrRequiredChecks } from '../fcrRequiredChecksProof.js';
import { GitHubProvider } from '../GitHubProvider.js';

const { readRules, readRuns } = vi.hoisted(() => ({ readRules: vi.fn(), readRuns: vi.fn() }));
vi.mock('@octokit/rest', () => ({
  Octokit: class {
    repos = { getBranchRules: readRules };
    checks = { listForRef: readRuns };
  },
}));

const sha = 'a'.repeat(40);
const gates = [
  { context: 'Required Gate', integration_id: 10 },
  { context: 'Verify test-ledger contract', integration_id: 20 },
  { context: 'Additional live check', integration_id: 30 },
];
const rules = [{
  type: 'required_status_checks', ruleset_id: 42, parameters: { required_status_checks: gates },
}];
const checks = gates.map(({ context, integration_id }, i) => ({
  name: context, head_sha: sha, id: i + 10, app: { id: integration_id },
  status: 'completed', conclusion: 'success',
}));

describe('live FCR required checks', () => {
  it('requires every distinct policy context and its assigned GitHub App', () => {
    const proof = evaluateFcrRequiredChecks(rules, checks, sha);
    expect(proof).toMatchObject({ status: 'verified', total: 3, passed: 3 });
    expect(proof?.references).toContain('check-run:12');
    expect(evaluateFcrRequiredChecks(rules, checks.slice(0, 2), sha))
      .toMatchObject({ status: 'unknown', total: 3, passed: 2 });
  });

  it.each([
    { ...checks[2], app: { id: 90 } },
    { ...checks[2], head_sha: 'b'.repeat(40) },
    { ...checks[2], conclusion: 'neutral' },
    { ...checks[2], conclusion: 'skipped' },
    { ...checks[2], status: 'in_progress', conclusion: null },
  ])('does not accept foreign, stale, skipped or pending proof', (item) => {
    expect(evaluateFcrRequiredChecks(rules, [...checks.slice(0, 2), item], sha)?.status)
      .not.toBe('verified');
  });

  it('distinguishes red and conflicting observations from all green', () => {
    expect(evaluateFcrRequiredChecks(rules, [...checks.slice(0, 2), { ...checks[2], conclusion: 'failure' }], sha)?.status)
      .toBe('blocked');
    expect(evaluateFcrRequiredChecks(rules, [...checks, { ...checks[2], id: 99 }], sha)?.status)
      .toBe('unknown');
  });

  it('rejects an empty, issuer-less or weakened policy', () => {
    expect(evaluateFcrRequiredChecks([], checks, sha)).toBeNull();
    expect(evaluateFcrRequiredChecks([{ ...rules[0], parameters: { required_status_checks: gates.slice(1) } }], checks, sha)).toBeNull();
    expect(evaluateFcrRequiredChecks([{ ...rules[0], parameters: { required_status_checks: [{ context: 'Required Gate' }, ...gates.slice(1)] } }], checks, sha)).toBeNull();
  });
});

it('uses paginated GitHub evidence on the canonical repository and rejects incomplete reads', async () => {
  readRules.mockResolvedValue({ headers: {}, data: rules });
  const first = [...checks.slice(0, 2), ...Array.from({ length: 98 }, (_, i) => ({
    ...checks[0], id: 1000 + i, name: 'unrelated-' + i,
  }))];
  readRuns.mockReset().mockResolvedValueOnce({ data: { total_count: 101, check_runs: first } })
    .mockResolvedValueOnce({ data: { total_count: 101, check_runs: [checks[2]] } });
  const gh = new GitHubProvider({ token: 'test-token',
    projectMap: { 'founder-control-room': 'jussray/founder-control-room' } });
  await expect(gh.readFcrRequiredChecks('founder-control-room', sha)).resolves.toMatchObject({ status: 'verified' });
  expect(readRuns).toHaveBeenLastCalledWith(expect.objectContaining({ ref: sha, page: 2, filter: 'latest' }));
  readRuns.mockResolvedValueOnce({ data: { total_count: 101, check_runs: first } })
    .mockResolvedValueOnce({ data: { total_count: 101, check_runs: [] } });
  await expect(gh.readFcrRequiredChecks('founder-control-room', sha)).resolves.toBeNull();
});
