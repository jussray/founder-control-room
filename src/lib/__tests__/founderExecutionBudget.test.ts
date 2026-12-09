import { describe, expect, it } from 'vitest';
import { auditFounderUsage, planFounderExecutionBudget, evaluateCouncilCallBudget } from '../founderExecutionBudget.js';

const usage = { provider: 'anthropic', inputTokens: 10, outputTokens: 3, cacheCreationInputTokens: 4, cacheReadInputTokens: 5 };

describe('founder execution budget', () => {
  it('keeps economy mode deterministic-first even with deep adversarial requests', () => {
    expect(planFounderExecutionBudget(['brokefounder','ultrathink','devil','godmode'], 'write')).toMatchObject({
      mode: 'economy', depth: 'deep', recommendedNewModelPasses: 0,
      preserveRequiredVerification: true, tokenLimitEnforced: false, executionAuthorized: false,
    });
  });
  it('defaults to an audit-required advisory budget without granting new execution', () => {
    expect(planFounderExecutionBudget([], 'inspect')).toMatchObject({ mode: 'adaptive', depth: 'focused', recommendedNewModelPasses: 1, usageAuditRequired: true, executionAuthorized: false });
    expect(planFounderExecutionBudget([], 'deploy').depth).toBe('deep');
  });
  it('counts disjoint Anthropic token components once', () => {
    expect(auditFounderUsage([{ id: 'a', usage }])).toMatchObject({ measuredAttempts: 1, unknownAttempts: 0, totalTokens: 22, actualCostUsd: null, savingsVerified: false });
  });
  it('retains partial known totals without presenting missing attempts as zero', () => {
    expect(auditFounderUsage([{ id: 'a', usage }, { id: 'b' }], 1)).toMatchObject({ knownTokens: 22, measuredAttempts: 1, unknownAttempts: 2, totalTokens: null, accountUsage: 'UNKNOWN' });
    expect(auditFounderUsage([]).totalTokens).toBeNull();
  });
  it('does not guess unsupported or invalid token accounting', () => {
    expect(auditFounderUsage([{ id: 'a', usage: { ...usage, provider: 'other' } }, { id: 'b', usage: { ...usage, outputTokens: -1 } }])).toMatchObject({ totalTokens: null, unknownAttempts: 2, measuredAttempts: 0 });
  });
  it('rejects duplicated receipts and invalid missing-attempt counts', () => {
    expect(() => auditFounderUsage([{ id: 'a', usage }, { id: 'a', usage }])).toThrow();
    expect(() => auditFounderUsage([], -1)).toThrow();
  });
});

describe('Council pre-dispatch model-call budget', () => {
  it('holds all model calls in economy mode even when the host cap is larger', () => {
    expect(evaluateCouncilCallBudget(planFounderExecutionBudget(['brokefounder','godmode'], 'review'), 2, '5', 5)).toMatchObject({ state:'HELD', maxNewModelPasses:0, requestedModelPasses:2, providerCallsAuthorized:false });
  });
  it('enforces an optional server-owned ceiling without treating it as authority', () => {
    const p=planFounderExecutionBudget([], 'review');
    expect(evaluateCouncilCallBudget(p,3,'2',5)).toMatchObject({state:'HELD',maxNewModelPasses:2,providerCallsAuthorized:false});
    expect(evaluateCouncilCallBudget(p,2,'2',5)).toMatchObject({state:'WITHIN_BUDGET',maxNewModelPasses:2,providerCallsAuthorized:false});
    expect(evaluateCouncilCallBudget(p,3,undefined,5)).toMatchObject({state:'WITHIN_BUDGET',maxNewModelPasses:5});
  });
  it('rejects malformed host budgets instead of silently permitting more calls', () => {
    const p=planFounderExecutionBudget([], 'review');
    for(const invalid of ['','-1','1.2','2e0','6',' 2','NaN']){
      expect(evaluateCouncilCallBudget(p,1,invalid,5)).toMatchObject({state:'INVALID_HOST_BUDGET',maxNewModelPasses:null,providerCallsAuthorized:false});
    }
  });
});
