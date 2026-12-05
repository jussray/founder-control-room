import { describe, expect, it } from 'vitest';
import { createReviewPlan, runReleaseChecks, buildReviewPacket, reviewWithCloudflareBuild } from './portfolioReleaseReview.js';

const registry = Object.freeze({ studio: 'example/studio', fcr: 'example/control' });
const head = 'a'.repeat(40);
const artifact = 'b'.repeat(64);
const plan = (project = 'studio') => ({ project, head, artifact });
const observedAt = '2026-12-02T12:00:00.000Z';
const witness = (p: ReturnType<typeof createReviewPlan>) => ({
  repo: p.repo, head: p.head, artifact: p.artifact,
  phase: 'local_test', outcome: 'pass', observedAt, evidence: 'c'.repeat(64),
});

describe('portfolio release review', () => {
  it('rejects unknown projects, mutable refs, and injected metadata', () => {
    expect(() => createReviewPlan(registry, plan('unknown'))).toThrow();
    expect(() => createReviewPlan(registry, { ...plan(), head: 'main' })).toThrow();
    expect(() => createReviewPlan(registry, { ...plan(), repo: 'attacker/repo' })).toThrow();
    expect(createReviewPlan(registry, plan()).repo).toBe('example/studio');
  });
  it('validates the entire batch before making any adapter call', async () => {
    let calls = 0;
    await expect(runReleaseChecks(registry, [plan(), plan()], async () => { calls++; })).rejects.toThrow();
    expect(calls).toBe(0);
  });
  it('isolates adapter failure and rejects cross-revision or extra data', async () => {
    const result = await runReleaseChecks(registry, [plan(), plan('fcr')], async p =>
      p.project === 'studio' ? witness(p) : { ...witness(p), head: 'd'.repeat(40) });
    expect(result[0]?.status).toBe('adapter_reported_only');
    expect(result[1]?.status).toBe('blocked');
    const extra = await runReleaseChecks(registry, [plan()], async p => ({ ...witness(p), privateData: 'not allowed' }));
    expect(extra[0]?.status).toBe('blocked');
  });
  it('bounds independent calls and sanitizes failures', async () => {
    let active = 0;
    let peak = 0;
    const rows = await runReleaseChecks(registry, [plan(), plan('fcr')], async p => {
      active++; peak = Math.max(peak, active);
      await new Promise(resolve => setTimeout(resolve, 5)); active--;
      if (p.project === 'fcr') throw new Error('private error');
      return witness(p);
    }, 1);
    expect(peak).toBe(1);
    expect(JSON.stringify(rows)).not.toContain('private error');
    expect(rows[1]?.status).toBe('blocked');
  });
  it('keeps local, CI, deployment and runtime distinct, with no action authority', () => {
    const p = createReviewPlan(registry, plan());
    const packet = buildReviewPacket(p, [witness(p), { ...witness(p), phase: 'ci_check', head: 'd'.repeat(40) }]);
    expect(packet.gates.local_test).toBe('pass');
    expect(packet.gates.ci_check).toBe('unknown');
    expect(packet.gates.runtime_observation).toBe('unknown');
    expect(packet.authority).toBe('none');
    expect(packet.activation).toBe(false);
  });
  it('blocks tied conflicting results and prioritizes a newer failure', () => {
    const p = createReviewPlan(registry, plan());
    const first = witness(p);
    const conflict = { ...first, outcome: 'fail', evidence: 'd'.repeat(64) };
    expect(buildReviewPacket(p, [first, conflict]).gates.local_test).toBe('blocked');
    expect(buildReviewPacket(p, [first, { ...conflict, observedAt: '2026-12-02T12:01:00.000Z' }]).gates.local_test).toBe('fail');
  });
});

describe('Cloudflare provider build integration', () => {
  const subject = createReviewPlan(registry, plan());
  const target = { accountId: 'b'.repeat(32), workerTag: 'c'.repeat(32), branch: 'main', buildUuid: '9844b06a-67e4-4b78-bad7-049a4b965bfd' };
  const metadata = { provider_type: 'github', provider_account_name: 'example', repo_name: 'studio', branch: 'main', commit_hash: head, environment_variables: { SECRET: 'private-value' } };
  const build = { build_uuid: target.buildUuid, status: 'stopped', build_outcome: 'success', trigger: { external_script_id: target.workerTag }, build_trigger_metadata: metadata };
  const response = (result: unknown, success = true) => new Response(JSON.stringify({ success, result }));
  const run = (result: unknown = build) => reviewWithCloudflareBuild(subject, [], target, 'test-token', async () => response(result));
  it('reads only the fixed GET origin and keeps a successful build separate from other gates', async () => {
    const r = await reviewWithCloudflareBuild(subject, [], target, 'test-token', async (url, opts) => {
      expect(url).toBe('https://api.cloudflare.com/client/v4/accounts/' + target.accountId + '/builds/builds/' + target.buildUuid);
      expect(opts?.method).toBe('GET');
      expect(opts?.redirect).toBe('error');
      expect(new Headers(opts?.headers).get('Authorization')).toBe('Bearer test-token');
      return response(build);
    });
    expect(r.providerBuild.outcome).toBe('pass');
    expect(r.providerBuild.evidence).toMatch(/^[a-f0-9]{64}$/);
    expect(r.providerBuild.authorizationGranted).toBe(false);
    expect(r.providerBuild.artifactVerified).toBe(false);
    expect(r.providerBuild.deploymentVerified).toBe(false);
    expect(r.providerBuild.runtimeVerified).toBe(false);
    expect(r.gates.ci_check).toBe('unknown');
    expect(r.gates.deployment_observation).toBe('unknown');
    expect(r.gates.runtime_observation).toBe('unknown');
    expect(r.authority).toBe('none');
    expect(r.activation).toBe(false);
    expect(JSON.stringify(r)).not.toContain('private-value');
    expect(JSON.stringify(r)).not.toContain('test-token');
  });
  const mismatches: [string, Record<string, unknown>][] = [
    ['wrong UUID', { build_uuid: 'bad' }],
    ['wrong worker', { trigger: { external_script_id: 'd'.repeat(32) } }],
    ['wrong repo', { build_trigger_metadata: { ...metadata, repo_name: 'other' } }],
    ['wrong branch', { build_trigger_metadata: { ...metadata, branch: 'dev' } }],
    ['wrong head', { build_trigger_metadata: { ...metadata, commit_hash: 'e'.repeat(40) } }],
    ['wrong provider', { build_trigger_metadata: { ...metadata, provider_type: 'gitlab' } }],
    ['missing metadata', { build_trigger_metadata: null }],
    ['skipped', { build_outcome: 'skipped' }],
  ];
  for (const [name, patch] of mismatches) it('blocks ' + name, async () => {
    expect((await run({ ...build, ...patch })).providerBuild.outcome).toBe('blocked');
  });
  it('distinguishes failed and pending builds', async () => {
    expect((await run({ ...build, build_outcome: 'fail' })).providerBuild.outcome).toBe('fail');
    expect((await run({ ...build, status: 'running', build_outcome: null })).providerBuild.outcome).toBe('unknown');
  });
  it('redacts provider errors', async () => {
    const r = await reviewWithCloudflareBuild(subject, [], target, 'test-token', async () => { throw new Error('private-value'); });
    expect(r.providerBuild.outcome).toBe('blocked');
    expect(JSON.stringify(r)).not.toContain('private-value');
  });
  it('rejects invalid configuration before fetching', async () => {
    let calls = 0;
    const r = await reviewWithCloudflareBuild(subject, [], { ...target, accountId: '../bad' }, 'test-token', async () => { calls++; return response(build); });
    expect(r.providerBuild.outcome).toBe('blocked');
    expect(calls).toBe(0);
  });
  it('blocks failed envelopes', async () => {
    expect((await reviewWithCloudflareBuild(subject, [], target, 'test-token', async () => response(build, false))).providerBuild.outcome).toBe('blocked');
  });
});
