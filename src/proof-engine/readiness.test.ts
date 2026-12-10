import { describe, expect, it } from 'vitest';
import assert from 'node:assert/strict';
import { FCR_REQUIRED_PROOF_IDS, buildProofEngineSnapshot, type ProofSignal } from './readiness.js';

const signal = (status: ProofSignal['status'], provider: ProofSignal['provider']): ProofSignal => ({
  id: `${provider}-${status}`,
  provider,
  label: `${provider} ${status}`,
  status,
  evidence: [`${provider}:${status}`],
  checkedAt: '2026-08-01T00:00:00.000Z',
});

describe('buildProofEngineSnapshot', () => {
  it('marks all verified signals ready', () => {
    const snapshot = buildProofEngineSnapshot(
      'unconfigured-project',
      [signal('verified', 'github'), signal('verified', 'supabase')],
      new Date('2026-08-01T01:00:00.000Z'),
    );

    expect(snapshot.score).toBe(100);
    expect(snapshot.status).toBe('ready');
    expect(snapshot.blockers).toEqual([]);
  });

  it('keeps warnings conditional instead of pretending green', () => {
    const snapshot = buildProofEngineSnapshot('unconfigured-project', [
      signal('verified', 'github'),
      signal('warning', 'supabase'),
      signal('unknown', 'cloudflare'),
    ], new Date('2026-08-01T01:00:00.000Z'));

    expect(snapshot.score).toBe(58);
    expect(snapshot.status).toBe('conditional');
  });

  it('makes any blocked provider block launch readiness', () => {
    const snapshot = buildProofEngineSnapshot('unconfigured-project', [
      signal('verified', 'github'),
      signal('blocked', 'playwright'),
    ], new Date('2026-08-01T01:00:00.000Z'));

    expect(snapshot.status).toBe('blocked');
    expect(snapshot.blockers).toEqual(['playwright: playwright blocked']);
  });
});

describe('readiness evidence freshness (fail closed)', () => {
  const checkedAt = '2026-11-21T09:50:00.000Z';
  const now = new Date('2026-11-21T10:00:00.000Z');
  const verified: ProofSignal = {
    id: 'github-head',
    provider: 'github',
    label: 'Exact-head proof',
    status: 'verified',
    evidence: ['github:run:123'],
    checkedAt,
  };

  it('accepts a fresh source-observed proof signal within the lease', () => {
    const snapshot = buildProofEngineSnapshot('fcr', [verified], now);
    expect(snapshot.status).toBe('ready');
    expect(snapshot.score).toBe(100);
  });

  it('blocks a stale verified signal rather than calling the release ready', () => {
    const snapshot = buildProofEngineSnapshot('fcr', [
      { ...verified, checkedAt: '2026-11-20T00:00:00.000Z' },
    ], now);
    expect(snapshot.status).toBe('blocked');
    expect(snapshot.score).toBe(0);
    expect(snapshot.blockers).toContain('github: Exact-head proof (stale verification)');
  });

  it('blocks verified claims without evidence, including whitespace-only refs', () => {
    const snapshot = buildProofEngineSnapshot('fcr', [
      { ...verified, evidence: ['', '   '] },
    ], now);
    expect(snapshot.status).toBe('blocked');
    expect(snapshot.blockers).toContain('github: Exact-head proof (missing evidence)');
  });

  it('blocks missing, invalid, and future timestamps', () => {
    for (const timestamp of [null, 'not-a-date', '2026-11-21T11:00:00.000Z']) {
      const snapshot = buildProofEngineSnapshot('fcr', [{ ...verified, checkedAt: timestamp }], now);
      expect(snapshot.status).toBe('blocked');
    }
  });

  it('blocks readiness with no proof signals', () => {
    const snapshot = buildProofEngineSnapshot('fcr', [], now);
    expect(snapshot.status).toBe('blocked');
    expect(snapshot.blockers).toContain('proof-engine: no proof signals observed');
  });

  it('preserves an explicit blocked signal after its check time ages', () => {
    const snapshot = buildProofEngineSnapshot('fcr', [
      { ...verified, status: 'blocked', checkedAt: '2026-01-01T00:00:00.000Z' },
    ], now);
    expect(snapshot.status).toBe('blocked');
    expect(snapshot.blockers).toContain('github: Exact-head proof');
  });

  it('accepts an exact one-hour-old verified signal but rejects an older one', () => {
    const atBoundary = buildProofEngineSnapshot('fcr', [
      { ...verified, checkedAt: '2026-11-21T09:00:00.000Z' },
    ], now);
    const pastBoundary = buildProofEngineSnapshot('fcr', [
      { ...verified, checkedAt: '2026-11-21T08:59:59.999Z' },
    ], now);
    expect(atBoundary.status).toBe('ready');
    expect(pastBoundary.status).toBe('blocked');
  });
});

describe('Bip mandatory exact-head release criteria', () => {
  const now = new Date('2026-12-05T09:00:00Z');
  const sha = 'a'.repeat(40);
  const ids = [
    'github:main-head', 'github:required-checks', 'cloudflare:deployed-version',
    'playwright:live-version', 'playwright:critical-journeys', 'supabase:privacy-acceptance',
    'atlassian:release-acceptance', 'atlassian:no-unresolved-blockers',
  ];
  const signals: ProofSignal[] = ids.map(id => ({
    id, provider: id.split(':')[0] as ProofSignal['provider'], label: id,
    status: 'verified', evidence: [`commit:${sha}`, `receipt:${id}`],
    checkedAt: now.toISOString(),
  }));
  const run = (input: ProofSignal[]) => buildProofEngineSnapshot('sekret-bip', input, now);

  it('does not promote a partial set of green signals', () => {
    expect(run([signals[0]]).status).toBe('blocked');
    expect(run([signals[0]]).score).toBe(13);
  });

  it('requires all eight mandatory criteria at the same commit', () => {
    expect(run(signals).status).toBe('ready');
    expect(run(signals).score).toBe(100);
    for (let i = 0; i < signals.length; i++) {
      expect(run(signals.filter((_, j) => i !== j)).status).toBe('blocked');
    }
  });

  it('blocks mismatched, ambiguous, stale, unknown and incorrectly sourced proof', () => {
    expect(run(signals.map((s, i) => i === 1 ? { ...s, evidence: ['commit:' + 'b'.repeat(40)] } : s)).status).toBe('blocked');
    expect(run(signals.map((s, i) => i === 1 ? { ...s, status: 'unknown' } : s)).status).toBe('blocked');
    expect(run(signals.map((s, i) => i === 1 ? { ...s, checkedAt: '2026-12-05T06:00:00Z' } : s)).status).toBe('blocked');
    expect(run([...signals, signals[0]]).status).toBe('blocked');
    expect(run(signals.map((s, i) => i === 1 ? { ...s, provider: 'cloudflare' } : s)).status).toBe('blocked');
  });
});


const ids = ['github:main-head','github:required-checks','github:release-provenance','cloudflare:deployed-version','playwright:live-version','playwright:critical-journeys'];
const fcrNow = new Date('2026-12-10T01:05:00Z');
const fcrSha = 'e558ecc01c0f691207496534ff162220548f8926';
const make = (id: string): ProofSignal => ({id,provider:id.split(':')[0] as ProofSignal['provider'],label:id,status:'verified',checkedAt:fcrNow.toISOString(),evidence:['commit:'+fcrSha,'receipt:fixture:'+id]});
const check = (signals: ProofSignal[]) => buildProofEngineSnapshot('founder-control-room',signals,fcrNow);
it('source alone cannot mark FCR ready',()=>{assert.equal(check([make(ids[0])]).status,'blocked');});
it('all FCR criteria at one exact revision may be ready',()=>{assert.deepEqual(FCR_REQUIRED_PROOF_IDS,ids);assert.equal(check(ids.map(make)).status,'ready');});
it('rejects API earlier than main, stale Playwright and missing provenance',()=>{const rows=ids.map(make);rows[3].evidence[0]='commit:'+'9'.repeat(40);rows[4].checkedAt='2026-12-09T20:05:00Z';rows.splice(2,1);const r=check(rows);assert.equal(r.status,'blocked');for(const k of [ids[2],ids[3],ids[4]])assert.ok(r.blockers.some(b=>b.includes(k)));});
it('does not change Bip or unrelated projects',()=>{assert.equal(buildProofEngineSnapshot('sekret-bip',[make(ids[0])],fcrNow).status,'blocked');assert.equal(buildProofEngineSnapshot('another-project',[make(ids[0])],fcrNow).status,'ready');});
