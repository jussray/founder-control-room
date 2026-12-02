import { describe, expect, it } from 'vitest';
import { createReviewPlan, runReleaseChecks, buildReviewPacket } from './portfolioReleaseReview.js';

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
