import { describe, expect, it } from 'vitest';
import { FOUNDER_OS_LAB_PROJECT_ADAPTERS } from '../projectAdapters.js';
import { assessProjectAdapterFreshness } from '../projectAdapterFreshness.js';

const foundAdapter = FOUNDER_OS_LAB_PROJECT_ADAPTERS.find(
  (candidate) => candidate.id === 'sekret-bip',
);
if (!foundAdapter) throw new Error('sekret-bip adapter missing');
const ADAPTER = foundAdapter;

function assess(overrides: Partial<Parameters<typeof assessProjectAdapterFreshness>[0]> = {}) {
  return assessProjectAdapterFreshness({
    repository: ADAPTER.repository,
    auditedHead: ADAPTER.auditedSourceHead,
    currentHead: ADAPTER.auditedSourceHead,
    auditedContractBlobs: ADAPTER.auditedContractBlobs,
    observedContractBlobs: { ...ADAPTER.auditedContractBlobs },
    ...overrides,
  });
}

describe('project adapter freshness', () => {
  it('fails closed when an adapter has no audited contract paths', () => {
    const result = assess({ auditedContractBlobs: {}, observedContractBlobs: {} });
    expect(result.state).toBe('unknown');
    expect(result.freshness).toBe('missing');
    expect(result.blocker).toContain('no required contract blobs');
    expect(result.promotionAllowed).toBe(false);
    expect(result.mutationAuthorized).toBe(false);
  });

  it('verifies every checked-in adapter only when current main and every required contract blob match', () => {
    for (const adapter of FOUNDER_OS_LAB_PROJECT_ADAPTERS) {
      const result = assessProjectAdapterFreshness({
        repository: adapter.repository,
        auditedHead: adapter.auditedSourceHead,
        currentHead: adapter.auditedSourceHead,
        auditedContractBlobs: adapter.auditedContractBlobs,
        observedContractBlobs: { ...adapter.auditedContractBlobs },
      });

      expect(result).toMatchObject({
        state: 'verified',
        freshness: 'fresh',
        recommendation: 'candidate-promote',
        sourceHeadMatchesAudited: true,
        contractPathsMissing: [],
        contractPathsDrifted: [],
        founderReviewRequired: true,
        promotionAllowed: true,
        mutationAuthorized: false,
        blocker: null,
      });
      expect(result.contractPathsRequired).toEqual(Object.keys(adapter.auditedContractBlobs));
      expect(result.nextAction).not.toContain('Se’kret Bip');
    }
  });

  it('stays verified when authoritative main advances but required project contracts are unchanged', () => {
    const result = assess({
      currentHead: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
    });

    expect(result.state).toBe('verified');
    expect(result.freshness).toBe('fresh');
    expect(result.sourceHeadMatchesAudited).toBe(false);
    expect(result.promotionAllowed).toBe(false);
    expect(result.mutationAuthorized).toBe(false);
    expect(result.contractPathsMissing).toEqual([]);
    expect(result.contractPathsDrifted).toEqual([]);
    expect(result.blocker).toBeNull();
    expect(result.reasons).toContain(
      'Repository main advanced, but every required project contract blob still matches the audited adapter snapshot.',
    );
  });

  it('requires review when authoritative main advances and a required project contract drifts', () => {
    const observed = {
      ...ADAPTER.auditedContractBlobs,
      'app/index.tsx': 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
    };
    const result = assess({
      currentHead: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa',
      observedContractBlobs: observed,
    });

    expect(result.state).toBe('attention');
    expect(result.freshness).toBe('stale');
    expect(result.recommendation).toBe('review');
    expect(result.sourceHeadMatchesAudited).toBe(false);
    expect(result.contractPathsDrifted).toEqual(['app/index.tsx']);
    expect(result.promotionAllowed).toBe(false);
    expect(result.blocker).toContain('Repository main advanced and required project contract blobs drifted');
    expect(result.mutationAuthorized).toBe(false);
  });

  it('requires every audited contract blob from the exact head', () => {
    const observed = { ...ADAPTER.auditedContractBlobs } as Record<string, string>;
    delete observed['screens/WebWelcomeScreen.tsx'];
    const result = assess({ observedContractBlobs: observed });

    expect(result.state).toBe('unknown');
    expect(result.freshness).toBe('missing');
    expect(result.contractPathsMissing).toEqual(['screens/WebWelcomeScreen.tsx']);
    expect(result.promotionAllowed).toBe(false);
  });

  it('requires semantic review when a required blob differs at the audited head', () => {
    const observed = {
      ...ADAPTER.auditedContractBlobs,
      'app/index.tsx': 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
    };
    const result = assess({ observedContractBlobs: observed });

    expect(result.state).toBe('attention');
    expect(result.freshness).toBe('fresh');
    expect(result.recommendation).toBe('review');
    expect(result.contractPathsDrifted).toEqual(['app/index.tsx']);
    expect(result.promotionAllowed).toBe(false);
    expect(result.mutationAuthorized).toBe(false);
  });

  it('does not allow promotion without the audited exact head even when contract blobs match', () => {
    const result = assess({ auditedHead: 'not-a-sha' });
    expect(result.state).toBe('unknown');
    expect(result.promotionAllowed).toBe(false);
    expect(result.mutationAuthorized).toBe(false);
  });

  it('does not convert malformed Git evidence into a freshness claim', () => {
    const result = assess({ currentHead: 'not-a-sha' });

    expect(result.state).toBe('unknown');
    expect(result.freshness).toBe('invalid');
    expect(result.blocker).toContain('current repository head is invalid');
    expect(result.promotionAllowed).toBe(false);
  });

  it('blocks TruthWeaver report-catalog drift until its exact source contract is re-audited', () => {
    const truthWeaver = FOUNDER_OS_LAB_PROJECT_ADAPTERS.find(
      (candidate) => candidate.id === 'truth-weaver',
    );
    if (!truthWeaver) throw new Error('truth-weaver adapter missing');

    const catalogPath = 'src/lib/commerce/report-catalog.ts';
    // Provider-observed December 13 snapshot: public preview copy added; paid-order authority unchanged.
    expect(truthWeaver.auditedSourceHead).toBe('b714a9f2ae3d2ce1740babc086a4d08e6c5e7b8d');
    expect(truthWeaver.auditedContractBlobs[catalogPath]).toBe(
      '42e503d3a1a02724359980ed7447ca2249a55a60',
    );

    const result = assessProjectAdapterFreshness({
      repository: truthWeaver.repository,
      auditedHead: truthWeaver.auditedSourceHead,
      currentHead: truthWeaver.auditedSourceHead,
      auditedContractBlobs: truthWeaver.auditedContractBlobs,
      observedContractBlobs: {
        ...truthWeaver.auditedContractBlobs,
        [catalogPath]: 'ffffffffffffffffffffffffffffffffffffffff',
      },
    });

    expect(result.state).toBe('attention');
    expect(result.contractPathsDrifted).toEqual([catalogPath]);
    expect(result.promotionAllowed).toBe(false);
    expect(result.mutationAuthorized).toBe(false);
  });

});
