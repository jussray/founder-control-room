import { describe, expect, it } from 'vitest';
import { canLaunch, evaluateReadiness, gateFromProofSignal, type ReleaseGate } from './readiness.js';
import { discoverInventory, launchScope } from './inventory.js';
import { buildDependencyGraph, dependenciesOf } from './dependencyGraph.js';
import { auditChecks } from './checkAuditor.js';
import { classifyFailure, summarizeFailures } from './failureClassifier.js';
import { fingerprintFailure, requiredGuards } from './regressionGuard.js';
import { batchRepairs } from './repairQueue.js';
import { deploymentGate } from './deploymentVerifier.js';
import { authGate } from './authVerifier.js';
import { paymentGate } from './paymentVerifier.js';
import { appendEvidence, verifyLedger } from './evidenceLedger.js';
import { ecosystemCard } from './ecosystemSync.js';

const HEAD = 'a'.repeat(40);
const OTHER = 'b'.repeat(40);
const pass = (id: string): ReleaseGate => ({ id, required: true, status: 'PASS', verifiedSha: HEAD, evidenceId: `ev-${id}` });

describe('canLaunch fail-closed', () => {
  it('passes only exact-head PASS with evidence', () => {
    expect(canLaunch(HEAD, [pass('ci'), pass('deploy')])).toBe(true);
  });
  it('blocks FAIL, UNKNOWN, SKIPPED, stale sha, missing evidence, no gates', () => {
    for (const status of ['FAIL', 'UNKNOWN', 'SKIPPED'] as const) {
      expect(canLaunch(HEAD, [{ ...pass('ci'), status }])).toBe(false);
    }
    expect(canLaunch(HEAD, [{ ...pass('ci'), verifiedSha: OTHER }])).toBe(false);
    expect(canLaunch(HEAD, [{ ...pass('ci'), evidenceId: '' }])).toBe(false);
    expect(canLaunch(HEAD, [])).toBe(false);
    expect(canLaunch('', [pass('ci')])).toBe(false);
    expect(evaluateReadiness(HEAD, []).blockers.join()).toContain('UNKNOWN');
  });
  it('maps proof-engine signals without re-scoring', () => {
    const gate = gateFromProofSignal({
      id: 'github:required-checks', provider: 'github', label: 'checks', status: 'verified',
      evidence: [`commit:${HEAD}`, 'run:1'], checkedAt: '2026-12-17T00:00:00.000Z',
    });
    expect(gate).toMatchObject({ status: 'PASS', verifiedSha: HEAD, evidenceId: 'run:1' });
  });
});

describe('inventory and dependencies', () => {
  it('paginates all owners and dedupes', async () => {
    const inventory = await discoverInventory(['jussray', 'JussAndCo'], async (owner, page) => ({
      repos: page === 1
        ? [{ owner, name: 'a', archived: false, classification: 'launch-critical' as const, defaultBranch: 'main' }]
        : [{ owner, name: 'b', archived: true, classification: 'retired' as const, defaultBranch: 'main' }],
      nextPage: page === 1 ? 2 : null,
    }));
    expect(inventory.complete).toBe(true);
    expect(inventory.repos).toHaveLength(4);
    expect(launchScope(inventory)).toHaveLength(2);
  });
  it('unreadable page makes inventory incomplete, never complete', async () => {
    const inventory = await discoverInventory(['jussray'], async () => { throw new Error('x'); });
    expect(inventory.complete).toBe(false);
  });
  it('transitive dependencies and cycle detection', () => {
    const graph = buildDependencyGraph(['story', 'jusspay', 'stripe'], [
      { from: 'story', to: 'jusspay', kind: 'service' },
      { from: 'jusspay', to: 'stripe', kind: 'service' },
    ]);
    expect(dependenciesOf(graph, 'story')).toEqual(['jusspay', 'stripe']);
    const cyclic = buildDependencyGraph(['a', 'b'], [
      { from: 'a', to: 'b', kind: 'repo' }, { from: 'b', to: 'a', kind: 'repo' },
    ]);
    expect(cyclic.blockers.join()).toContain('cycle');
  });
});

describe('check auditor skipped is not proven', () => {
  const run = (over: object) => ({
    name: 'CI', headSha: HEAD, conclusion: 'success' as const, completedAt: '2026-12-17T01:00:00Z', ...over,
  });
  it('success on exact head passes; stale head does not transfer', () => {
    expect(auditChecks(HEAD, ['CI'], [run({})], 'ev').gate.status).toBe('PASS');
    expect(auditChecks(HEAD, ['CI'], [run({ headSha: OTHER })], 'ev').gate.status).toBe('UNKNOWN');
  });
  it('needs-chain skip and unreplaced cancellation block; condition skip classifies', () => {
    expect(auditChecks(HEAD, ['CI'], [run({ conclusion: 'skipped', skipKind: 'needs-chain' })], 'ev').gate.status).toBe('UNKNOWN');
    expect(auditChecks(HEAD, ['CI'], [run({ conclusion: 'cancelled' })], 'ev').gate.status).toBe('UNKNOWN');
    const conditional = auditChecks(HEAD, ['CI'], [run({
      conclusion: 'skipped', skipKind: 'condition', skipCondition: 'paths filter', diffTriggersCondition: false,
    })], 'ev');
    expect(conditional.classified.CI).toBe('SKIPPED');
    expect(conditional.gate.status).toBe('PASS');
  });
});

describe('failure classification', () => {
  it('provenance blockers are evidence-recovery, not failed tests', () => {
    expect(classifyFailure({ kind: 'missing_trusted_direct_main_provenance_receipt' }))
      .toMatchObject({ class: 'provenance-blocker', lane: 'evidence-recovery' });
    expect(classifyFailure({ kind: 'test failure' }).class).toBe('failed-test');
    expect(classifyFailure({ kind: 'blank secret' }).lane).toBe('founder-credential');
    const summary = summarizeFailures([
      { kind: 'provenance' }, { kind: 'provenance' }, { kind: 'failure' },
    ]);
    expect(summary['provenance-blocker']).toBe(2);
    expect(summary['failed-test']).toBe(1);
  });
});

describe('guards, queue, verifiers, ledger, cards', () => {
  it('recurring failure requires a named guard', () => {
    const fp = fingerprintFailure('FCR', 'CI', 'stale base');
    const occ = [{ fingerprint: fp, headSha: HEAD, seenAt: 't' }, { fingerprint: fp, headSha: OTHER, seenAt: 't' }];
    expect(requiredGuards(occ, {})[0].satisfied).toBe(false);
    expect(requiredGuards(occ, { [fp]: 'exact-base preflight' })[0].satisfied).toBe(true);
  });
  it('batches of ten oldest first without duplicates', () => {
    const items = Array.from({ length: 25 }, (_, i) => ({
      repo: 'fcr', pr: i, title: `t${i}`, createdAt: `2026-12-${String(i + 1).padStart(2, '0')}`, lane: 'repair' as const,
    }));
    const batches = batchRepairs([...items, items[0]]);
    expect(batches.map((b) => b.length)).toEqual([10, 10, 5]);
  });
  it('deployment identity: null sha UNKNOWN, mismatch FAIL, exact PASS', () => {
    expect(deploymentGate(HEAD, { productionSha: null, observedAt: 't', evidenceId: 'e' }).status).toBe('UNKNOWN');
    expect(deploymentGate(HEAD, { productionSha: OTHER, observedAt: 't', evidenceId: 'e' }).status).toBe('FAIL');
    expect(deploymentGate(HEAD, { productionSha: HEAD, observedAt: 't', evidenceId: 'e' }).status).toBe('PASS');
  });
  it('auth and payment unproven stay UNKNOWN; disabled checkout is not PASS', () => {
    expect(authGate(HEAD, {
      signupProven: true, loginProven: true, isolationProven: false,
      anonymousAccessDenied: true, headSha: HEAD, evidenceId: 'e',
    }).status).toBe('UNKNOWN');
    expect(paymentGate(HEAD, {
      sandboxCheckoutProven: false, entitlementProven: false, duplicateChargePrevented: false,
      liveChargesEnabled: false, headSha: HEAD, evidenceId: 'e',
    }).status).toBe('UNKNOWN');
  });
  it('ledger rejects fabricated PASS and detects tampering', () => {
    expect(() => appendEvidence([], {
      id: '1', gateId: 'ci', headSha: HEAD, status: 'PASS', evidenceId: '', recordedAt: 't',
    })).toThrow();
    const ledger = appendEvidence([], {
      id: '1', gateId: 'ci', headSha: HEAD, status: 'PASS', evidenceId: 'ev', recordedAt: 't',
    });
    expect(verifyLedger(ledger)).toBe(true);
    expect(verifyLedger([{ ...ledger[0], status: 'FAIL' }])).toBe(false);
  });
  it('eco card honest hold until every gate passes', () => {
    expect(ecosystemCard('StoryEngine', HEAD, [pass('ci')]).label).toBe('Production verified');
    expect(ecosystemCard('FCR', HEAD, [{ ...pass('ci'), status: 'UNKNOWN' }]).label).toContain('launch hold');
  });
});
