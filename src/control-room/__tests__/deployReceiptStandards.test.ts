import { describe, expect, it } from 'vitest';
import {
  GRAPHICS_PILOT,
  evaluateDeployStranding,
  evaluateEntitlementAccess,
  evaluateReceiptPost,
  validatePublicEvidence,
} from '../deployReceiptStandards.js';

describe('deploy stranded sentinel', () => {
  it('flags live behind main as STRANDED and blocks deployed claims', () => {
    const v = evaluateDeployStranding({ liveSha: '7faf968467fe68558b4037afac5bcd53b7e0491f', mainSha: '43e233d368c89bd09664f4d1c7d028d9a4ad976c' });
    expect(v.state).toBe('STRANDED');
    expect(v.mayClaimDeployed).toBe(false);
    expect(v.alert).toBe(true);
  });
  it('allows deployed claim only on exact match', () => {
    expect(evaluateDeployStranding({ liveSha: '43e233d368c89bd09664f4d1c7d028d9a4ad976c', mainSha: '43e233d368c89bd09664f4d1c7d028d9a4ad976c' }).mayClaimDeployed).toBe(true);
    expect(evaluateDeployStranding({ liveSha: '43e233d3', mainSha: '43e233d368c89bd09664f4d1c7d028d9a4ad976c' }).state).toBe('UNKNOWN');
    expect(evaluateDeployStranding({ liveSha: '43e233d368c89bd09664f4d1c7d028d9a4ad976c', mainSha: '43e233d3' }).state).toBe('UNKNOWN');
    expect(evaluateDeployStranding({ liveSha: null, mainSha: '43e233d368c89bd09664f4d1c7d028d9a4ad976c' }).state).toBe('UNKNOWN');
  });
});

describe('public evidence contract', () => {
  const source = { name: 'Founder Control Room', repo: 'jussray/founder-control-room', sha: '43e233d368c89bd09664f4d1c7d028d9a4ad976c', committedAt: '2026-12-31T00:00:00Z', kind: 'public_source_commit_only' };
  const payload = { schema: 'jussco/public-evidence@v1', observedAt: '2026-12-31T00:00:00.000Z', limitation: 'Public source commits only. Not deployment, availability, purchase, or launch verification.', sources: [source] };
  it('accepts the existing Worker schema as source-only evidence', () => {
    expect(validatePublicEvidence(200, payload).ok).toBe(true);
  });
  it('rejects 404, malformed bodies and the legacy abbreviated-SHA false positive', () => {
    expect(validatePublicEvidence(404, null).ok).toBe(false);
    expect(validatePublicEvidence(200, { service: 'x' }).ok).toBe(false);
    expect(validatePublicEvidence(200, { service: 'x', gitSha: '43e233d3', generatedAt: '2026-12-31T00:00:00Z', receipts: [] }).ok).toBe(false);
  });
  it('rejects empty coverage, malformed rows, duplicates and missing source-only limitation', () => {
    for (const body of [{ ...payload, sources: [] }, { ...payload, sources: [{ ...source, sha: '43e233d3' }] }, { ...payload, sources: [source, source] }, { ...payload, observedAt: 'not-a-date' }, { ...payload, sources: [{ ...source, kind: 'deployment' }] }, { ...payload, limitation: '' }]) {
      expect(validatePublicEvidence(200, body).ok).toBe(false);
    }
  });
});

describe('receipt-synced posts', () => {
  const good = { channel: 'gossip' as const, status: 'VERIFIED' as const, contentHash: 'abc123', approvedHash: 'abc123', liveWitnessUrl: 'https://www.jussco.company/', moneyDoorUrl: 'https://www.jussco.company/services', mediaViewed: true };
  it('publishes only verified + exact-hash tap + viewed media + money door', () => {
    expect(evaluateReceiptPost(good).mayPublish).toBe(true);
    const { approvedHash: _omit, ...noTap } = good;
    expect(evaluateReceiptPost(noTap).mayPublish).toBe(false);
    expect(evaluateReceiptPost({ ...good, approvedHash: 'changed' }).mayPublish).toBe(false);
    expect(evaluateReceiptPost({ ...good, status: 'INFERRED' }).mayPublish).toBe(false);
    expect(evaluateReceiptPost({ ...good, mediaViewed: false }).mayDraft).toBe(true);
  });
});

describe('entitlement take-back', () => {
  it('is external-only and never gates crisis or founder', () => {
    expect(evaluateEntitlementAccess('none').allowed).toBe(false);
    expect(evaluateEntitlementAccess('paid', { killSwitchOn: true }).allowed).toBe(false);
    expect(evaluateEntitlementAccess('founder', { killSwitchOn: true }).allowed).toBe(true);
    expect(evaluateEntitlementAccess('publisher', { killSwitchOn: true }).allowed).toBe(true);
    expect(evaluateEntitlementAccess('none', { killSwitchOn: true, crisisPath: true }).allowed).toBe(true);
    expect(evaluateEntitlementAccess('intro_1', { expired: true }).allowed).toBe(false);
  });
});

describe('graphics pilot spec', () => {
  it('is pilot-first with per-product faces', () => {
    expect(GRAPHICS_PILOT.genres.length).toBeGreaterThanOrEqual(5);
    expect(GRAPHICS_PILOT.rules.join(' ')).toContain('pilot-first');
    expect(GRAPHICS_PILOT.rules.join(' ')).toContain('mermaid-lake is jussco pages only');
  });
});
