/** Deterministic, non-authorizing budget guidance and observed usage aggregation. */
export interface FounderExecutionBudget {
  contract: 'juss/founder-execution-budget@v1';
  mode: 'economy' | 'adaptive';
  depth: 'focused' | 'deep';
  deterministicFirst: true;
  recommendedNewModelPasses: number;
  maxUnchangedRetries: 0;
  reuseExactHeadEvidence: true;
  preserveRequiredVerification: true;
  usageAuditRequired: true;
  tokenLimitEnforced: false;
  executionAuthorized: false;
}

export function planFounderExecutionBudget(explicitCommandIds: readonly string[], action: string): FounderExecutionBudget {
  const economy = explicitCommandIds.includes('brokefounder');
  const deep = explicitCommandIds.some(id => ['ultrathink', 'devil', 'godmode', 'attack'].includes(id))
    || ['merge', 'deploy', 'migrate', 'rollback', 'publish', 'delete'].includes(action);
  return {
    contract: 'juss/founder-execution-budget@v1',
    mode: economy ? 'economy' : 'adaptive',
    depth: deep ? 'deep' : 'focused',
    deterministicFirst: true,
    recommendedNewModelPasses: economy ? 0 : deep ? 2 : 1,
    maxUnchangedRetries: 0,
    reuseExactHeadEvidence: true,
    preserveRequiredVerification: true,
    usageAuditRequired: true,
    tokenLimitEnforced: false,
    executionAuthorized: false,
  };
}

export interface ReportedUsageAttempt {
  id: string;
  usage?: unknown;
}

function count(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

// Relay usage currently supports Anthropic only. Its cache counts are separate
// from uncached input. Other providers and missing/invalid counts stay unknown.
function normalizedTokens(usage: unknown): number | null {
  if (!usage || typeof usage !== 'object' || Array.isArray(usage)) return null;
  const u = usage as Record<string, unknown>;
  if (u.provider !== 'anthropic') return null;
  const values = [u.inputTokens, u.outputTokens, u.cacheCreationInputTokens, u.cacheReadInputTokens];
  if (!values.every(count)) return null;
  const total = values.reduce((sum, value) => sum + value, 0);
  return count(total) ? total : null;
}

export function auditFounderUsage(attempts: readonly ReportedUsageAttempt[], unobservedAttempts = 0) {
  if (!count(unobservedAttempts)) throw new Error('invalid usage coverage');
  const ids = new Set<string>();
  let knownTokens = 0, measuredAttempts = 0, unknownAttempts = unobservedAttempts;
  for (const attempt of attempts) {
    if (!attempt.id || ids.has(attempt.id)) throw new Error('duplicate or missing usage receipt identity');
    ids.add(attempt.id);
    const tokens = normalizedTokens(attempt.usage);
    if (tokens === null || !count(knownTokens + tokens)) { unknownAttempts++; continue; }
    knownTokens += tokens;
    measuredAttempts++;
  }
  return {
    contract: 'juss/founder-usage-audit@v1' as const,
    scope: 'supplied_relay_receipts_only' as const,
    provenance: 'provider_reported_not_independently_metered' as const,
    measuredAttempts,
    unknownAttempts,
    knownTokens,
    totalTokens: unknownAttempts === 0 && measuredAttempts > 0 ? knownTokens : null,
    actualCostUsd: null,
    accountUsage: 'UNKNOWN' as const,
    savingsVerified: false,
    executionAuthorized: false,
  };
}

/** A ceiling on proposed Council seats for a single route invocation, not tokens, costs or account quotas. */
export function evaluateCouncilCallBudget(plan: FounderExecutionBudget, requestedModelPasses: number, configuredLimit: string | undefined, hostMaximum: number) {
  const validCount = count(requestedModelPasses) && requestedModelPasses > 0 && count(hostMaximum) && hostMaximum > 0 && requestedModelPasses <= hostMaximum;
  const validConfig = configuredLimit === undefined || (/^(0|[1-9][0-9]*)$/.test(configuredLimit) && count(Number(configuredLimit)) && Number(configuredLimit) <= hostMaximum);
  const ceiling = validCount && validConfig ? Math.min(plan.mode === 'economy' ? 0 : hostMaximum, configuredLimit === undefined ? hostMaximum : Number(configuredLimit)) : null;
  const state = ceiling === null ? 'INVALID_HOST_BUDGET' : requestedModelPasses > ceiling ? 'HELD' : 'WITHIN_BUDGET';
  return {
    contract: 'juss/council-call-budget@v1' as const,
    mode: plan.mode,
    state,
    requestedModelPasses,
    maxNewModelPasses: ceiling,
    scope: 'single_council_run_request' as const,
    tokenLimitEnforced: false,
    providerCallsAuthorized: false,
    preserveRequiredVerification: true,
  };
}
