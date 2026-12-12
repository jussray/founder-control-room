import { createHash } from 'node:crypto';
import type { RequiredChecksObservation } from './RepositoryProvider.js';

const minimum = ['Required Gate', 'Verify test-ledger contract'];
const red = new Set(['failure', 'timed_out', 'action_required', 'startup_failure', 'cancelled']);
const exactSha = /^[0-9a-f]{40}$/;

interface LiveRule {
  type: string;
  ruleset_id?: number;
  parameters?: { required_status_checks?: Array<{ context: string; integration_id?: number | null }> };
}
interface LiveCheck {
  id: number;
  name: string;
  head_sha: string;
  app?: { id: number } | null;
  status: string;
  conclusion: string | null;
}

export function evaluateFcrRequiredChecks(
  rules: readonly LiveRule[],
  checks: readonly LiveCheck[],
  sha: string,
): RequiredChecksObservation | null {
  if (!exactSha.test(sha)) return null;
  const expected = new Map<string, number>();
  const rulesetIds = new Set<number>();
  for (const rule of rules) {
    if (rule.type !== 'required_status_checks') continue;
    const entries = rule.parameters?.required_status_checks;
    const rulesetId = rule.ruleset_id;
    if (!rulesetId || !Number.isSafeInteger(rulesetId) || rulesetId < 1 || !Array.isArray(entries) || !entries.length) return null;
    rulesetIds.add(rulesetId);
    for (const { context, integration_id: appId } of entries) {
      if (!context?.trim() || !appId || !Number.isSafeInteger(appId) || appId < 1) return null;
      if (expected.has(context) && expected.get(context) !== appId) return null;
      expected.set(context, appId);
    }
  }
  if (!minimum.every(context => expected.has(context))) return null;
  const matches = new Map<string, LiveCheck[]>();
  for (const check of checks) {
    if (expected.get(check.name) !== check.app?.id || !expected.has(check.name)
        || check.head_sha !== sha || !Number.isSafeInteger(check.id) || check.id < 1) continue;
    const found = matches.get(check.name) ?? [];
    found.push(check);
    matches.set(check.name, found);
  }
  let passed = 0, failed = 0;
  const rows = [...expected.keys()].sort().map(context => {
    const candidates = matches.get(context);
    const observed = candidates?.length === 1 ? candidates[0] : null;
    if (observed?.status === 'completed' && observed.conclusion === 'success') passed++;
    if (observed?.status === 'completed' && red.has(observed.conclusion ?? '')) failed++;
    return [context, expected.get(context), observed?.id ?? null, observed?.status ?? null, observed?.conclusion ?? null] as const;
  });
  const total = rows.length;
  const ids = [...rulesetIds].sort((a, b) => a - b);
  const fingerprint = createHash('sha256').update(JSON.stringify({ sha, ids, rows })).digest('hex');
  return {
    status: passed === total ? 'verified' : failed ? 'blocked' : 'unknown',
    passed, failed, total,
    references: [
      `required-check-observation:sha256:${fingerprint}`,
      `required-check-count:${passed}/${total}`,
      ...ids.slice(0, 4).map(id => `ruleset:${id}`),
      ...rows.filter(row => row[2] != null).slice(0, 12).map(row => `check-run:${row[2]}`),
    ],
  };
}
